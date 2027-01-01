// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideLocationMocks } from '@angular/common/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { MARKETING_OS_CMO_BOT_ID, MARKETING_OS_EMPTY_TRANSCRIPT } from '@lfx-one/shared/constants';
import type { MarketingOsFailure, MarketingOsRunStatus, MarketingOsTranscriptEntry, MarketingOsTranscriptState } from '@lfx-one/shared/interfaces';
import { MarketingOsChatComponent } from '@modules/marketing-os/components/marketing-os-chat/marketing-os-chat.component';
import { AppService } from '@services/app.service';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { UserService } from '@services/user.service';
import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { NEVER } from 'rxjs';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import type {} from '../../src/types/window';

type Scene = 'welcome' | 'brand' | 'working' | 'interrupted' | 'answer' | 'card' | 'waiting';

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
function chatFixture(scene: Scene) {
  const botId = signal(scene === 'brand' ? 'brand-manager' : MARKETING_OS_CMO_BOT_ID);
  const threadId = signal<string | null>(null);
  const transcript = signal<MarketingOsTranscriptState>(MARKETING_OS_EMPTY_TRANSCRIPT);
  const status = signal<MarketingOsRunStatus>('idle');
  const failure = signal<MarketingOsFailure | null>(null);
  const pendingApprovals = signal<{ title: string }[]>([]);
  const question = 'Draft a short invitation for first-time contributors using the forum brief.';

  function show(next: Scene, text = question): void {
    const entries: MarketingOsTranscriptEntry[] = [];
    const running = next === 'working';
    const empty = next === 'welcome' || next === 'brand';
    threadId.set(empty ? null : 'forum');
    failure.set(null);
    pendingApprovals.set([]);
    status.set(running ? 'running' : 'idle');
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

  show(scene);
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
      { id: 'forum', threadId: 'forum', botIds: [MARKETING_OS_CMO_BOT_ID], name: 'Forum', summary: 'Community forum invitation', lastMessageAt: null },
    ]),
    outside: signal(false),
    filesOutside: signal(false),
    returnedText: signal<string | null>(null),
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
    send: (text: string) => show('working', text),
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

function chat(scene: Scene): Story {
  return {
    decorators: [
      applicationConfig({
        providers: [
          provideRouter([{ path: '**', children: [] }]),
          provideLocationMocks(),
          { provide: MarketingOsChatService, useFactory: () => chatFixture(scene) },
          { provide: MarketingOsService, useFactory: () => ({ session: signal({ features: { brand: true } }), ended$: NEVER }) },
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
