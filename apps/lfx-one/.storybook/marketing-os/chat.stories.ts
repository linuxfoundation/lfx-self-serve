// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { MARKETING_OS_CMO_BOT_ID, MARKETING_OS_EMPTY_TRANSCRIPT } from '@lfx-one/shared/constants';
import type { MarketingOsFailure, MarketingOsRunStatus, MarketingOsTranscriptEntry, MarketingOsTranscriptState } from '@lfx-one/shared/interfaces';
import { reduceMarketingOsEvent } from '@lfx-one/shared/utils';
import { MarketingOsChatComponent } from '@modules/marketing-os/components/marketing-os-chat/marketing-os-chat.component';
import { AppService } from '@services/app.service';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { UserService } from '@services/user.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { NEVER, of } from 'rxjs';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import type {} from '../../src/types/window';

type Scene =
  | keyof ReturnType<typeof figureScenes>
  | 'checkpoint'
  | 'pickEvent'
  | 'eventAccessChanged'
  | 'history'
  | 'historyNotice'
  | 'historyError'
  | 'welcome'
  | 'brand'
  | 'working'
  | 'interrupted'
  | 'answer'
  | 'card'
  | 'waiting';

// Canonical summit sample. Never loaded by the application.
function figureScenes() {
  // Storybook and tests only. Made-up figures for a made-up summit.
  const period = { start: '2026-11-02', end: '2026-12-13' },
    before = { start: '2026-09-21', end: '2026-11-01' };
  const shared = {
    source: 'Sample registration records',
    asOf: '2026-12-14',
    unit: { one: 'registration', many: 'registrations' },
    period,
    coverage: 'complete',
  } as const;
  const weekly = { values: [29, 36, 51, 48, 64, 84], previous: { ...before, values: [25, 34, 38, 44, 52, 67] } };

  const headline = { ...shared, kind: 'headline', title: 'Community summit registrations', value: 312, goal: 400, previous: { ...before, value: 260 } };
  const trend = { ...shared, kind: 'trend', title: 'Weekly summit registrations', ...weekly };
  const bars = { ...shared, kind: 'bars', title: 'Weekly registrations by period', ...weekly };
  const channels = {
    ...shared,
    kind: 'table',
    title: 'Registrations by channel',
    rowLabel: 'Channel',
    previous: before,
    rows: [
      { id: 'email', name: 'Email', current: 132, previous: 100 },
      { id: 'community', name: 'Community', current: 84, previous: 70 },
      { id: 'partners', name: 'Partners', current: 62, previous: 54 },
      { id: 'search', name: 'Search', current: 34, previous: 36 },
    ],
  };

  const answers = {
    headline: 'The summit has 312 registrations, 88 short of its goal of 400.',
    trend: 'Registrations grew in every week but one, and reached 84 in the last week.',
    bars: 'Every week had more registrations than the matching week in the previous period.',
    table: 'Email led with 132 registrations, up 32. Search was the only channel to decline, down 2.',
  };

  const ready = (data: unknown, answer: string | null = null) => ({ status: 'ready', data, answer });
  return {
    goal: ['How close are we to our summit goal?', ready(headline, answers.headline)],
    trend: ['How have weekly registrations changed?', ready(trend, answers.trend)],
    comparison: ['Compare the last six weeks with the previous six.', ready(bars, answers.bars)],
    zeroBars: ['Did anyone register in either period?', ready({ ...bars, values: [0, 0, 0, 0, 0, 0], previous: { ...before, values: [0, 0, 0, 0, 0, 0] } })],
    partialBars: [
      'Which weeks had zero registrations, and which are missing?',
      ready({
        ...bars,
        coverage: 'partial',
        values: [29, 0, null, 1, 0, 84],
        previous: { ...before, values: [25, null, 0, 0, 1, 67] },
      }),
    ],
    channels: ['Which channels brought in the most registrations?', ready(channels, answers.table)],
    partial: [
      'Which weeks have reported so far?',
      ready({
        ...trend,
        coverage: 'partial',
        title: 'Registrations for the community summit, contributor breakfast and maintainer round tables across every region',
        values: [29, 0, null, 48, 64, 84],
      }),
    ],
    empty: ['Any registrations for this period?', ready({ ...channels, rows: [] })],
    pending: ['How many registrations so far?', { status: 'loading' }],
    failed: ['How many registrations so far?', { status: 'failed' }],
    revoked: ['Show me the registration figures.', { status: 'revoked' }],
  } as const;
}

function answer(): MarketingOsTranscriptEntry[] {
  return [
    { kind: 'tool', id: 'read', call: { id: 'read', name: 'drive_read', args: '{"path":"events/forum-brief.txt"}', result: 'Forum brief', status: 'done' } },
    { kind: 'tool', id: 'skip', call: { id: 'skip', name: 'web_fetch', args: '{"url":"https://skipped.example/"}', result: 'Refused.', status: 'done' } },
    {
      kind: 'tool',
      id: 'write',
      call: {
        id: 'write',
        name: 'create_document',
        args: '{}',
        result: 'openbot-document:events/community-forum-first-time-contributor-invitation.md',
        status: 'done',
      },
    },
    {
      kind: 'message',
      id: 'reply',
      role: 'assistant',
      text: 'The invitation is ready for review. I led with the **first contribution workshop** from the brief.',
      streaming: false,
    },
    {
      kind: 'card',
      id: 'card',
      card: {
        title: 'Community forum invitation',
        body: 'Bring your first pull request to the community forum. A maintainer will help you get it ready for review.',
      },
    },
  ];
}

// A new service per canvas. No HTTP, account state, file access, timers or model calls.
function chatFixture(scene: Scene, refuseFirstEvent: boolean) {
  const botId = signal(scene === 'brand' ? 'brand-manager' : MARKETING_OS_CMO_BOT_ID);
  const threadId = signal<string | null>(null);
  const transcript = signal<MarketingOsTranscriptState>(MARKETING_OS_EMPTY_TRANSCRIPT);
  const status = signal<MarketingOsRunStatus>('idle');
  const failure = signal<MarketingOsFailure | null>(null);
  const returnedText = signal<string | null>(null);
  const returnedEventId = signal<string | null>(null);
  const pendingApprovals = signal<{ title: string }[]>([]);
  const question = 'Draft a short invitation for first-time contributors using the forum brief.';

  function show(next: Scene, text = question): void {
    const entries: MarketingOsTranscriptEntry[] = [];
    const running = next === 'working';
    const empty = next === 'welcome' || next === 'brand' || next === 'pickEvent';
    threadId.set(empty ? null : 'forum');
    failure.set(null);
    pendingApprovals.set([]);
    status.set(running ? 'running' : 'idle');
    if (next === 'checkpoint' || next === 'history' || next === 'historyNotice' || next === 'historyError') {
      const lastCount = { on: '2026-12-13', confirmed: 312, target: 350 };
      const result = JSON.stringify({
        event: 'Sample community summit',
        goal: 400,
        lastCount,
        ...(next !== 'checkpoint' && {
          registrationCheckpoints: [
            { on: '2026-11-22', confirmed: 120 },
            { on: '2026-11-29', confirmed: 205 },
            { on: '2026-12-13', confirmed: 312 },
          ],
        }),
      });
      transcript.set(
        reduceMarketingOsEvent(MARKETING_OS_EMPTY_TRANSCRIPT, {
          type: 'MESSAGES_SNAPSHOT',
          messages: [
            { id: 'question', role: 'user', content: scene === 'pickEvent' ? text : 'How close are we to the sample summit registration goal?' },
            { id: 'read', role: 'assistant', toolCalls: [{ id: 'event', function: { name: 'read_initiative_event', arguments: '{}' } }] },
            { id: 'result', role: 'tool', toolCallId: 'event', content: result },
            { id: 'answer', role: 'assistant', content: 'The last confirmed count was 312. We need 88 more registrations to reach 400.' },
          ],
        })
      );
      if (next === 'historyNotice') transcript.update((state) => ({ ...state, notice: 'The next count is not available yet.' }));
      if (next === 'historyError')
        transcript.update((state) => ({ ...state, error: { code: 'DISCONNECTED', message: 'Connection lost. Reconnect to continue.' } }));
      return;
    }
    const scenes = figureScenes();
    if (Object.hasOwn(scenes, next)) {
      const [prompt, value] = scenes[next as keyof typeof scenes];
      const questionState = reduceMarketingOsEvent(MARKETING_OS_EMPTY_TRANSCRIPT, {
        type: 'MESSAGES_SNAPSHOT',
        messages: [{ id: 'question', role: 'user', content: prompt }],
      });
      transcript.set(reduceMarketingOsEvent(questionState, { type: 'CUSTOM', name: 'lfx.chat-data', messageId: 'answer', value }));
      return;
    }
    if (!empty) entries.push({ kind: 'message', id: 'question', role: 'user', text, streaming: false });
    if (next === 'answer') entries.push(...answer());
    if (next === 'card') entries.push(...answer().filter((entry) => entry.kind === 'card'));
    if (running || next === 'interrupted') {
      entries.push({ kind: 'message', id: 'writing', role: 'assistant', text: 'Join us at the community forum for a hands-on workshop', streaming: running });
    }
    if (next === 'interrupted') {
      status.set('disconnected');
      failure.set({ status: 0, code: 'DISCONNECTED', message: 'Connection lost. Reconnect to see the rest of the reply.' });
    }
    if (next === 'waiting') {
      pendingApprovals.set([{ title: 'Send the forum invitation' }]);
      entries.push({ kind: 'message', id: 'proposal', role: 'assistant', text: 'I prepared the invitation for your review.', streaming: false });
    }
    transcript.set({ ...MARKETING_OS_EMPTY_TRANSCRIPT, entries, running, settled: !running && !empty && next !== 'interrupted' });
  }

  if (scene === 'eventAccessChanged') {
    show('welcome');
    returnedEventId.set('eeeeeeee-1111-4222-8333-444444444444');
    returnedText.set('How many registrations do we need to reach our goal?');
  } else {
    show(scene);
  }
  return {
    botId,
    threadId,
    transcript,
    status,
    failure,
    pendingApprovals,
    historyCursor: signal<string | null>(null),
    historyLoading: signal(false),
    historyFailed: signal(false),
    loadMoreConversations: () => Promise.resolve(),
    bots: signal([
      { id: MARKETING_OS_CMO_BOT_ID, name: 'CMO Agent', description: '' },
      { id: 'brand-manager', name: 'Brand Manager', description: 'Check wording against the Brand Book.' },
    ]),
    conversations: signal([
      {
        id: 'forum',
        threadId: 'forum',
        botIds: [MARKETING_OS_CMO_BOT_ID],
        name: 'Forum',
        summary:
          ['checkpoint', 'pickEvent', 'history', 'historyNotice', 'historyError'].includes(scene) || Object.hasOwn(figureScenes(), scene)
            ? 'Sample summit'
            : 'Community forum invitation',
        lastMessageAt: null,
      },
    ]),
    outside: signal(false),
    filesOutside: signal(false),
    returnedText,
    returnedEventId,
    brandBuild: signal(null),
    buildProgress: signal(''),
    draftSaved: signal(false),
    stopping: signal(false),
    loadBots: () => undefined,
    selectBot: (id: string) => {
      botId.set(id);
      show('welcome');
    },
    newChat: () => show('welcome'),
    openThread: () => show('answer'),
    send: (text: string, eventId?: string) => {
      if (refuseFirstEvent && eventId) {
        refuseFirstEvent = false;
        failure.set({ code: 'NOT_SENT', status: 0, message: 'Your message wasn’t sent. Check your connection and send it again.' });
        returnedEventId.set(eventId);
        returnedText.set(text);
        return;
      }
      show(eventId ? 'history' : 'working', text);
    },
    stop: () => {
      status.set('idle');
      transcript.update((value) => ({ ...value, running: false, settled: true, notice: 'Stopped.' }));
    },
    reconnect: () => show('answer'),
  };
}

const meta: Meta<MarketingOsChatComponent> = {
  title: 'Marketing OS/Chat',
  component: MarketingOsChatComponent,
  parameters: {
    docs: {
      story: { inline: false, height: '680px' },
      description: {
        component:
          'Native chat with local sample data. Send starts a sample reply. Stop ends it. Reconnect loads a completed example. No message leaves Storybook.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<MarketingOsChatComponent>;

function chat(scene: Scene, refuseFirstEvent = false): Story {
  return {
    decorators: [
      applicationConfig({
        providers: [
          provideRouter([{ path: '**', children: [] }]),
          provideLocationMocks(),
          { provide: MarketingOsChatService, useFactory: () => chatFixture(scene, refuseFirstEvent) },
          {
            provide: MarketingOsService,
            useFactory: () => ({
              session: signal({ role: 'admin', features: { brand: true, journeys: scene === 'pickEvent', askPane: scene === 'pickEvent' } }),
              generation: signal(1),
              status: signal('ready'),
              ended$: NEVER,
              get: (path: string) =>
                path === '/journeys'
                  ? of({ events: [{ id: 'eeeeeeee-1111-4222-8333-444444444444', title: 'Sample community summit', date: '2027-01-28' }] })
                  : NEVER,
            }),
          },
          { provide: UserService, useFactory: () => ({ user: signal({ given_name: 'Sam' }) }) },
          { provide: AppService, useValue: { claimFooter: () => () => undefined } },
        ],
      }),
    ],
  };
}

export const Welcome: Story = chat('welcome');
export const BrandManager: Story = chat('brand');
export const Writing: Story = chat('working');
export const WaitingForApproval: Story = chat('waiting');
export const ConnectionLost: Story = chat('interrupted');
export const Completed: Story = chat('answer');
export const CardWithoutTools: Story = chat('card');

/** The standalone canvas has one local conversation and no further pages. */
export const ChatHistory: Story = {
  ...chat('answer'),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'History' }));
    const history = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-history'));
    await expect(await history.findByTestId('marketing-os-history-item')).toHaveTextContent('Community forum invitation');
    await expect(history.queryByTestId('marketing-os-history-more')).toBeNull();
  },
};

/** Preserve a draft when opening the agent's Properties. */
export const PropertiesWithDraft: Story = {
  ...chat('welcome'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByRole('textbox');
    await userEvent.type(input, 'Keep this invitation');
    await userEvent.click(canvas.getByRole('button', { name: 'Properties' }));
    const panel = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-properties-card'));
    await waitFor(() => expect(panel.getByTestId('marketing-os-properties-drafting')).toBeVisible());
    await expect(panel.getByTestId('marketing-os-properties-wording')).toBeDisabled();
    await expect(input).toHaveValue('Keep this invitation');
  },
};

/** The card can be reused. The document has a name only. */
export const Library: Story = {
  ...chat('answer'),
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole('button', { name: 'Library' }));
    const drawer = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-library-drawer'));
    const documents = drawer.getByTestId('marketing-os-library-documents');
    await expect(documents).toHaveTextContent('community-forum-first-time-contributor-invitation.md');
    await expect(within(documents).queryByRole('link')).toBeNull();
    await expect(drawer.getByTestId('marketing-os-library-replies')).not.toHaveTextContent('**');
    await userEvent.click(drawer.getByRole('button', { name: /Community forum invitation/ }));
    await expect(await drawer.findByTestId('marketing-os-library-preview')).toHaveTextContent('A maintainer will help');
  },
};

/** A card is reusable even without a completed tool step. Inserting the card leaves an editable, unsent draft. */
export const ReuseCard: Story = {
  ...chat('card'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Library' }));
    const drawer = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-library-drawer'));
    await userEvent.click(drawer.getByRole('button', { name: /Community forum invitation/ }));
    await userEvent.click(await drawer.findByRole('button', { name: 'Use in chat' }));
    const box = await canvas.findByRole('textbox');
    await waitFor(() => expect(box).toHaveFocus());
    await expect(box).toHaveValue(
      'Community forum invitation\n\nBring your first pull request to the community forum. A maintainer will help you get it ready for review.'
    );
    await expect(canvas.queryByTestId('marketing-os-stop')).toBeNull();
  },
};

/** A refused step must not appear in the count or the list of sources. Details opens in a drawer on narrow screens. */
export const ReplyDetails: Story = {
  ...chat('answer'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const steps = await canvas.findByTestId('marketing-os-steps-toggle');
    await expect(steps).toHaveTextContent('2 steps completed');
    await userEvent.click(steps);
    await expect(await canvas.findByTestId('marketing-os-steps-list')).toBeVisible();
    await userEvent.click(canvas.getByTestId('marketing-os-reply-details'));
    const details = within(await within(canvasElement.ownerDocument.body).findByTestId('marketing-os-details'));
    await expect(details.getByTestId('marketing-os-details-outputs')).toHaveTextContent('community-forum-first-time-contributor-invitation.md');
    await expect(details.getByTestId('marketing-os-details-outputs')).toHaveTextContent('Community forum invitation');
    await expect(details.getByTestId('marketing-os-details-sources')).toHaveTextContent('forum-brief.txt');
    await expect(details.getByTestId('marketing-os-details-sources')).not.toHaveTextContent('skipped.example');
  },
};

export const RegistrationGoal: Story = chat('goal');
export const WeeklyTrend: Story = chat('trend');
export const CompareWeeks: Story = chat('comparison');
export const AllZeroBars: Story = {
  ...chat('zeroBars'),
  play: async ({ canvasElement }) => {
    const weeks = await within(canvasElement).findAllByRole('button', { name: /Week of .* · 0, compared with .* · 0$/ });
    await expect(weeks).toHaveLength(6);
    for (const week of weeks) {
      const marks = week.querySelectorAll('[data-zero]');
      await expect(Array.from(marks, (mark) => mark.getBoundingClientRect().height)).toEqual([2, 2]);
    }
  },
};
export const ZeroAndMissingBars: Story = {
  ...chat('partialBars'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = await canvas.findByRole('button', { name: /Week of Nov 23, 2026 · 1, compared with Oct 12, 2026 · 0/ });
    const previous = canvas.getByRole('button', { name: /Week of Nov 30, 2026 · 0, compared with Oct 19, 2026 · 1/ });
    const heights = (week: HTMLElement) => Array.from(week.querySelectorAll('span[style]'), (bar) => bar.getBoundingClientRect().height);
    const one = current.getBoundingClientRect().height / 84;
    await expect(heights(current)[0] - heights(current)[1]).toBeCloseTo(one, 1);
    await expect(heights(previous)[1] - heights(previous)[0]).toBeCloseTo(one, 1);
    for (const name of [
      /Week of Nov 9, 2026 · 0, compared with Sep 28, 2026 · Not reported/,
      /Week of Nov 16, 2026 · Not reported, compared with Oct 5, 2026 · 0/,
    ]) {
      const week = await canvas.findByRole('button', { name });
      await expect(week).toHaveAttribute('aria-pressed', 'false');
      await expect(week.querySelector('[data-zero]')?.getBoundingClientRect().height).toBe(2);
      await expect(week).toHaveTextContent('–');
      await userEvent.click(week);
      await expect(week).toHaveAttribute('aria-pressed', 'true');
      await expect(week.querySelector('[data-zero]')?.getBoundingClientRect().height).toBe(2);
    }
    await userEvent.click(canvas.getByText('Exact values'));
    await expect(canvas.getByRole('row', { name: /Nov 9, 2026 · 0 Sep 28, 2026 · Not reported/ })).toBeVisible();
    await expect(canvas.getByRole('row', { name: /Nov 16, 2026 · Not reported Oct 5, 2026 · 0/ })).toBeVisible();
  },
};
export const RegistrationChannels: Story = chat('channels');
export const PartialFigures: Story = chat('partial');
export const NoFigures: Story = {
  ...chat('empty'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('marketing-os-figure-empty')).toHaveTextContent('No records for this period.');
    await expect(canvas.queryByRole('table')).toBeNull();
  },
};
export const LoadingFigures: Story = chat('pending');
export const FailedFigures: Story = chat('failed');
export const RevokedFigures: Story = chat('revoked');
export const ExploreWeeks: Story = {
  ...chat('comparison'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const first = await canvas.findByRole('button', { name: /Week of Nov 2,/ });
    await userEvent.click(first);
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await userEvent.tab();
    await expect(canvas.getByRole('button', { name: /Week of Nov 9,/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByText('Exact values'));
    await expect(canvas.getAllByRole('row')).toHaveLength(7);
  },
};
export const SortChannels: Story = {
  ...chat('channels'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const current = await canvas.findByRole('button', { name: 'Current' });
    await userEvent.click(current);
    await userEvent.click(current);
    await expect(canvas.getAllByRole('rowheader')[0]).toHaveTextContent('Search');
  },
};

/** Select the sample event and send a question to see its saved registration counts. */
export const AskAboutEvent: Story = chat('pickEvent');
/** The first send returns the question. The next explicit send uses the rechecked event. */
export const RetryEventQuestion: Story = chat('pickEvent', true);
export const EventAccessChanged: Story = chat('eventAccessChanged');
export const CheckpointHistory: Story = chat('history');

async function checkHistoryPosition(canvasElement: HTMLElement, message: string) {
  const canvas = within(canvasElement);
  const scroller = await canvas.findByTestId('marketing-os-transcript');
  const reply = await canvas.findByTestId('marketing-os-reply');
  await canvas.findByTestId(message);
  await canvas.findByTestId('marketing-os-figure');
  if (reply.clientHeight > scroller.clientHeight) {
    await waitFor(() => expect(Math.abs(reply.getBoundingClientRect().top - scroller.getBoundingClientRect().top)).toBeLessThan(2));
  }
}

export const HistoryWithNotice: Story = {
  ...chat('historyNotice'),
  play: ({ canvasElement }) => checkHistoryPosition(canvasElement, 'marketing-os-chat-notice'),
};
export const HistoryWithError: Story = {
  ...chat('historyError'),
  play: ({ canvasElement }) => checkHistoryPosition(canvasElement, 'marketing-os-run-error'),
};

export const EventCheckpoint: Story = {
  ...chat('checkpoint'),
  play: async ({ canvasElement }) => {
    const meter = await within(canvasElement).findByRole('progressbar');
    await expect(meter).toHaveAttribute('max', '400');
    await expect(meter).toHaveAttribute('value', '312');
  },
};
