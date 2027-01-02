// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { OverlayContainer } from '@angular/cdk/overlay';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MARKETING_OS_EMPTY_TRANSCRIPT } from '@lfx-one/shared/constants';
import {
  MarketingOsApproval,
  MarketingOsBot,
  MarketingOsBrandBuildIntent,
  MarketingOsConversation,
  MarketingOsFailure,
  MarketingOsRunStatus,
  MarketingOsTranscriptState,
} from '@lfx-one/shared/interfaces';
import { reduceMarketingOsEvent } from '@lfx-one/shared/utils';
import { AppService } from '@services/app.service';
import { MarketingOsChatService } from '@services/marketing-os-chat.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { UserService } from '@services/user.service';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsChatComponent } from './marketing-os-chat.component';

describe('MarketingOsChatComponent', () => {
  const bots = signal<MarketingOsBot[] | null>(null);
  const status = signal<MarketingOsRunStatus>('idle');
  const transcript = signal<MarketingOsTranscriptState>(MARKETING_OS_EMPTY_TRANSCRIPT);
  const outside = signal<boolean | null>(null);
  const filesOutside = signal(false);
  const returnedText = signal<string | null>(null);
  const failure = signal<MarketingOsFailure | null>(null);
  const pendingApprovals = signal<MarketingOsApproval[]>([]);
  const conversations = signal<MarketingOsConversation[]>([]);
  const threadId = signal<string | null>(null);
  const botId = signal('general-assistant');
  const releaseFooter = vi.fn();
  const ended$ = new Subject<void>();
  const generation = signal(1);
  const access = signal('ready');
  const canUnload = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
  const chat = {
    bots,
    botId,
    threadId,
    conversations,
    historyCursor: signal<string | null>(null),
    historyLoading: signal(false),
    historyFailed: signal(false),
    loadMoreConversations: vi.fn(),
    status,
    transcript,
    outside,
    filesOutside,
    returnedText,
    returnedEventId: signal<string | null>(null),
    failure,
    pendingApprovals,
    brandBuild: signal<MarketingOsBrandBuildIntent | null>(null),
    buildProgress: signal(''),
    draftSaved: signal(false),
    stopping: signal(false),
    loadBots: vi.fn(),
    selectBot: vi.fn(),
    newChat: vi.fn(),
    openThread: vi.fn(),
    send: vi.fn(),
    stop: vi.fn(),
    reconnect: vi.fn(),
  };
  let fixture: ComponentFixture<MarketingOsChatComponent>;

  // Drawers, menus and popovers are drawn in the overlay, outside the component.
  const find = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const all = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  const click = async (element: HTMLElement | null | undefined) => {
    (element?.querySelector('button') ?? element)?.click();
    await fixture.whenStable();
  };
  const composer = () => find('marketing-os-composer')?.querySelector('textarea') as HTMLTextAreaElement;
  const type = async (text: string) => {
    composer().value = text;
    composer().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  /** Returns whether the browser still handles the key itself, which is what makes a new line. */
  const press = async (init: KeyboardEventInit) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, ...init });
    const handled = composer().dispatchEvent(event);
    await fixture.whenStable();
    return handled;
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    generation.set(1);
    access.set('ready');
    chat.send.mockImplementation(() => status.set('sending'));
    bots.set([{ id: 'general-assistant', name: 'Assistant', description: 'Plans' }]);
    botId.set('general-assistant');
    threadId.set(null);
    conversations.set([]);
    chat.historyCursor.set(null);
    chat.historyLoading.set(false);
    chat.historyFailed.set(false);
    status.set('idle');
    transcript.set(MARKETING_OS_EMPTY_TRANSCRIPT);
    outside.set(null);
    filesOutside.set(false);
    returnedText.set(null);
    chat.returnedEventId.set(null);
    chat.brandBuild.set(null);
    chat.buildProgress.set('');
    chat.draftSaved.set(false);
    failure.set(null);
    pendingApprovals.set([]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MarketingOsChatService, useValue: chat },
        {
          provide: MarketingOsService,
          useValue: { generation, status: access, session: signal({ features: { brand: true, files: true, documents: false } }), ended$ },
        },
        { provide: UserService, useValue: { user: signal({ given_name: 'Sam', name: 'Sam Example' }) } },
        { provide: AppService, useValue: { claimFooter: () => releaseFooter } },
      ],
    });
    fixture = TestBed.createComponent(MarketingOsChatComponent);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.inject(OverlayContainer).ngOnDestroy();
  });

  const conversation = async () => {
    transcript.set({
      ...MARKETING_OS_EMPTY_TRANSCRIPT,
      entries: [
        { kind: 'message', id: 'u', role: 'user', text: 'Plan the launch', streaming: false },
        { kind: 'tool', id: 's1', call: { id: 's1', name: 'web_fetch', args: '{"url":"https://www.example/about"}', result: 'Text', status: 'done' } },
        { kind: 'tool', id: 's2', call: { id: 's2', name: 'web_fetch', args: '{"url":"https://refused.example/"}', result: 'Refused.', status: 'done' } },
        { kind: 'message', id: 'a', role: 'assistant', text: 'Here it is', streaming: false },
      ],
    });
    await fixture.whenStable();
  };

  it('sends with Enter and empties the composer', async () => {
    await type('Hello');
    expect(await press({})).toBe(false);
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('Hello');
    expect(composer().value).toBe('');
  });

  it('clears a pasted message sent before the next render and keeps the next draft', async () => {
    composer().value = 'Pasted question';
    composer().dispatchEvent(new Event('input'));
    await press({});
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('Pasted question');
    expect(composer().value).toBe('');

    await type('Next draft');
    returnedText.set('Pasted question');
    await fixture.whenStable();
    expect(composer().value).toBe('Pasted question\n\nNext draft');
  });

  it('makes a new line with Shift+Enter', async () => {
    await type('Hello');
    expect(await press({ shiftKey: true })).toBe(true);
    expect(chat.send).not.toHaveBeenCalled();
    expect(composer().value).toBe('Hello');
  });

  it('leaves the Enter that picks a word in an input method alone', async () => {
    await type('こんに');
    expect(await press({ isComposing: true })).toBe(true);
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('sends one message for two quick presses, and nothing while a reply is on its way', async () => {
    await type('Hello');
    composer().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    find('marketing-os-composer')
      ?.closest('form')
      ?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(chat.send).toHaveBeenCalledTimes(1);

    await type('Another');
    await press({});
    expect(chat.send).toHaveBeenCalledTimes(1);
    expect(composer().value).toBe('Another');
    expect((find('marketing-os-send')?.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('does not send blank text', async () => {
    await type('   ');
    await press({});
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('keeps the provider paragraph out of welcome and history and names the destination at send time', async () => {
    outside.set(true);
    await fixture.whenStable();
    expect(find('marketing-os-outside-note')).toBeNull();
    expect(find('marketing-os-send-destination')).toBeNull();
    await conversation();
    expect(find('marketing-os-outside-note')).toBeNull();
    await type('Hello');
    expect(find('marketing-os-send-destination')?.textContent).toContain('Send via OpenRouter');
    filesOutside.set(true);
    await fixture.whenStable();
    expect(find('marketing-os-send-destination')?.textContent).toContain('chat files');
    outside.set(false);
    await fixture.whenStable();
    expect(find('marketing-os-send-destination')).toBeNull();
  });

  it('shows MOS-105 work in the header and active reply, with completion only on the live reply', async () => {
    const face = () => find('marketing-os-reply')?.querySelector('svg[data-expression]');
    const header = () => find('marketing-os-bot-identity')?.querySelector('svg[data-expression]');
    expect(find('marketing-os-welcome')?.querySelector('svg')?.getAttribute('data-motion')).toBe('welcome');
    expect(header()?.getAttribute('data-motion')).toBeNull();
    await conversation();
    expect(face()?.getAttribute('data-expression')).toBe('idle');
    expect(face()?.getAttribute('data-motion')).toBeNull();
    status.set('running');
    await fixture.whenStable();
    expect(header()?.getAttribute('data-motion')).toBe('working');
    expect(face()?.getAttribute('data-motion')).toBe('working');
    transcript.update((state) => ({ ...state, settled: true }));
    status.set('idle');
    await fixture.whenStable();
    expect(face()?.getAttribute('data-motion')).toBe('done');
    expect(header()?.getAttribute('data-motion')).toBeNull();
    pendingApprovals.set([
      { id: 'a', title: 'Review copy', digest: 'd', status: 'pending', details: [], note: null, result: null, createdAt: '', expiresAt: '', decidedAt: null },
    ]);
    await fixture.whenStable();
    expect(face()?.getAttribute('data-expression')).toBe('waiting');
    expect(header()?.getAttribute('data-motion')).toBeNull();
  });

  it('puts a message that was not sent back, before words typed since', async () => {
    await type('More');
    returnedText.set('Not sent');
    await fixture.whenStable();
    expect(composer().value).toBe('Not sent\n\nMore');
    expect(returnedText()).toBeNull();
  });

  it('prefills the Brand Manager composer, names the destination and waits for the edited message', async () => {
    bots.set([{ id: 'brand-manager', name: 'Brand Manager', description: 'Edits brand guidance' }]);
    botId.set('brand-manager');
    const prompt = 'Build the brand book from https://www.example.org/';
    chat.brandBuild.set({ prompt, provider: 'openrouter', model: 'example/model', expectedCurrentId: null });
    returnedText.set(prompt);
    await fixture.whenStable();
    expect(chat.send).not.toHaveBeenCalled();
    expect(composer().value).toBe(prompt);
    expect(find('marketing-os-outside-note')?.textContent).toContain('example/model at OpenRouter');
    expect(document.activeElement).toBe(composer());
    await type(prompt + 'about');
    await press({});
    expect(chat.send).toHaveBeenCalledExactlyOnceWith(prompt + 'about');
    chat.buildProgress.set('Reading the website…');
    await fixture.whenStable();
    expect(find('marketing-os-chat-status')?.textContent).toContain('Reading the website…');
    expect(find('marketing-os-brand-draft-saved')).toBeNull();
    transcript.set({ ...MARKETING_OS_EMPTY_TRANSCRIPT, entries: [{ kind: 'message', role: 'user', text: prompt + 'about', id: 'build', streaming: false }] });
    status.set('idle');
    chat.draftSaved.set(true);
    await fixture.whenStable();
    expect(find('marketing-os-brand-draft-saved')?.querySelector('a')?.getAttribute('href')).toContain('spaces/brand-manager');
  });

  it('keeps a draft on cancel and allows leaving only after confirmation without sending', async () => {
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(canUnload()).toBe(true);
    await type('Private notes');
    expect(canUnload()).toBe(false);
    const first = fixture.componentInstance.canLeave();
    await fixture.whenStable();
    expect(await fixture.componentInstance.canLeave()).toBe(false);
    await click(find('marketing-os-keep-writing'));
    expect(await first).toBe(false);
    expect(composer().value).toBe('Private notes');
    const second = fixture.componentInstance.canLeave();
    await fixture.whenStable();
    await click(find('marketing-os-discard-message'));
    expect(await second).toBe(true);
    expect(chat.send).not.toHaveBeenCalled();
    fixture.destroy();
    expect(canUnload()).toBe(true);
  });

  it('does not carry a draft into another agent, new conversation or saved chat', async () => {
    await type('Keep me');
    const page = fixture.componentInstance;
    await page['selectBot'](botId());
    expect(find('marketing-os-discard-message')).toBeNull();
    for (const go of [() => page['selectBot']('brand-manager'), () => page['newChat'](), () => page['openThread']('other')]) {
      const opening = go();
      await fixture.whenStable();
      await click(find('marketing-os-keep-writing'));
      await opening;
      expect(composer().value).toBe('Keep me');
    }
    expect(chat.newChat).not.toHaveBeenCalled();
    expect(chat.openThread).not.toHaveBeenCalled();
    expect(chat.selectBot).not.toHaveBeenCalled();
    const switching = page['selectBot']('brand-manager');
    await fixture.whenStable();
    await click(find('marketing-os-discard-message'));
    await switching;
    expect(chat.selectBot).toHaveBeenCalledExactlyOnceWith('brand-manager');
    expect(composer().value).toBe('');
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('does not discard a returned question or act after the session changes', async () => {
    await type('Next');
    const leave = fixture.componentInstance.canLeave();
    await fixture.whenStable();
    returnedText.set('Unsent');
    await fixture.whenStable();
    await click(find('marketing-os-discard-message'));
    expect(await leave).toBe(false);
    expect(composer().value).toBe('Unsent\n\nNext');
    const switching = fixture.componentInstance['newChat']();
    await fixture.whenStable();
    generation.set(2);
    ended$.next();
    await switching;
    await fixture.whenStable();
    expect(find('marketing-os-discard-message')).toBeNull();
    expect(chat.newChat).not.toHaveBeenCalled();
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(canUnload()).toBe(true);
  });

  it('drops the returned event on confirmed departure only', async () => {
    await type('Returned question');
    chat.returnedEventId.set('event');
    const leaving = fixture.componentInstance.canLeave();
    await fixture.whenStable();
    await click(find('marketing-os-discard-message'));
    expect(await leaving).toBe(true);
    expect(chat.returnedEventId()).toBe('event');
    fixture.destroy();
    expect(chat.returnedEventId()).toBeNull();
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('does not restore a discarded Brand Manager setup on a different page', async () => {
    const prompt = 'Build the brand book from https://example.org/';
    chat.brandBuild.set({ prompt, provider: 'openrouter', model: 'example/model', expectedCurrentId: null });
    await type(prompt);
    const leaving = fixture.componentInstance.canLeave(false);
    await fixture.whenStable();
    await click(find('marketing-os-discard-message'));
    expect(await leaving).toBe(true);
    fixture.destroy();
    expect(chat.newChat).toHaveBeenCalledOnce();
    expect(chat.returnedText()).toBeNull();
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('retains unsent setup edits when returning to the Brand Book within the session', async () => {
    const prompt = 'Build the brand book from https://example.org/';
    chat.brandBuild.set({ prompt, provider: 'openrouter', model: 'example/model', expectedCurrentId: null });
    await type(prompt + 'about');
    expect(fixture.componentInstance.canLeave(true)).toBe(true);
    fixture.destroy();
    expect(chat.returnedText()).toBe(prompt + 'about');
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('offers Details for an output even when there are no tool steps', async () => {
    transcript.set({ ...MARKETING_OS_EMPTY_TRANSCRIPT, entries: [{ kind: 'card', id: 'c', card: { title: 'Review draft', body: 'Draft text' } }] });
    await fixture.whenStable();
    expect(find('marketing-os-steps-toggle')).toBeNull();
    await click(find('marketing-os-reply-details'));
    await vi.waitFor(() => expect(find('marketing-os-details-outputs')?.textContent).toContain('Review draft'));
  });

  it('draws replies and cards as restricted Markdown, and the person’s own words as text', async () => {
    const risky = '**Bold** <img src="https://tracker.example/x.png" onerror="alert(1)"><script>alert(1)</script> ![x](https://tracker.example/y.png)';
    transcript.set({
      ...MARKETING_OS_EMPTY_TRANSCRIPT,
      entries: [
        { kind: 'message', id: 'u', role: 'user', text: '<b>mine</b>', streaming: false },
        { kind: 'message', id: 'a', role: 'assistant', text: risky, streaming: false },
        { kind: 'card', id: 'c', card: { title: '<i>Plan</i>', body: risky } },
      ],
    });
    await fixture.whenStable();
    expect(find('marketing-os-message-user')?.textContent).toContain('<b>mine</b>');
    await vi.waitFor(() => expect(find('marketing-os-card')?.querySelector('strong')?.textContent).toBe('Bold'));
    expect(find('marketing-os-message-assistant')?.querySelector('strong')?.textContent).toBe('Bold');
    expect(find('marketing-os-card')?.textContent).toContain('<i>Plan</i>');
    expect(find('marketing-os-transcript')?.querySelector('img, script, [onerror]')).toBeNull();
  });

  it('offers to reconnect only after the connection was given up', async () => {
    failure.set({ code: 'DISCONNECTED', message: 'Lost', status: 0 });
    await fixture.whenStable();
    expect(find('marketing-os-reconnect')).toBeNull();
    status.set('disconnected');
    await fixture.whenStable();
    find('marketing-os-reconnect')?.querySelector('button')?.click();
    expect(chat.reconnect).toHaveBeenCalledTimes(1);
  });

  describe('the suggested prompt', () => {
    const suggestion = () => find('marketing-os-starter')?.querySelector('span')?.textContent ?? '';

    it('goes into an empty box with Tab, for editing, and is not sent', async () => {
      expect(await press({ key: 'Tab' })).toBe(false);
      expect(composer().value).toBe(suggestion());
      expect(composer().value).not.toBe('');
      expect(chat.send).not.toHaveBeenCalled();
      // The box is no longer empty, so the next Tab moves on.
      expect(await press({ key: 'Tab' })).toBe(true);
    });

    it('goes into an empty box with a click', async () => {
      await click(find('marketing-os-starter'));
      expect(composer().value).toBe(suggestion());
      expect(document.activeElement).toBe(composer());
      expect(chat.send).not.toHaveBeenCalled();
    });

    it('never replaces words already there', async () => {
      await type('Mine');
      expect(await press({ key: 'Tab' })).toBe(true);
      expect((find('marketing-os-starter') as HTMLButtonElement).disabled).toBe(true);
      fixture.componentInstance['insert']('Another');
      await fixture.whenStable();
      expect(composer().value).toBe('Mine');
    });

    it('is dismissed with Escape, and Tab then moves on', async () => {
      expect(await press({ key: 'Escape' })).toBe(false);
      expect(find('marketing-os-starter')).toBeNull();
      expect(find('marketing-os-chat')?.textContent).not.toContain('Tab to insert');
      expect(await press({ key: 'Tab' })).toBe(true);
      expect(composer().value).toBe('');

      fixture.componentInstance['newChat']();
      await fixture.whenStable();
      expect(find('marketing-os-starter')).not.toBeNull();
    });

    it('comes from the CMO Agent only', async () => {
      bots.set([...bots()!, { id: 'brand-manager', name: 'Brand Manager', description: 'Keeps the brand' }]);
      botId.set('brand-manager');
      await fixture.whenStable();
      expect(find('marketing-os-starter')).toBeNull();
      expect(find('marketing-os-chat')?.textContent).not.toContain('Tab to insert');
      expect(await press({ key: 'Tab' })).toBe(true);
      expect(composer().value).toBe('');
      await conversation();
      expect(composer().placeholder).toBe('Ask Brand Manager anything');
    });

    it('leaves the keys of an input method, and Shift+Tab, alone', async () => {
      expect(await press({ key: 'Tab', isComposing: true })).toBe(true);
      expect(await press({ key: 'Escape', isComposing: true })).toBe(true);
      expect(await press({ key: 'Tab', keyCode: 229 })).toBe(true);
      expect(await press({ key: 'Tab', shiftKey: true })).toBe(true);
      // Words being composed are in the box before they are in the draft.
      composer().value = 'に';
      expect(await press({ key: 'Tab' })).toBe(true);
      expect(composer().value).toBe('に');
    });
  });

  it('greets by first name with the CMO identity, then names the page after the conversation', async () => {
    expect(find('marketing-os-greeting')?.textContent?.trim()).toMatch(/^Good .+, Sam$/);
    expect(find('marketing-os-bot-identity')?.textContent?.trim()).toBe('CMO Agent');
    expect(find('marketing-os-welcome')?.querySelector('p')).toBeNull();
    expect(composer().placeholder).toBe('What would you like to work on?');
    expect(find('marketing-os-starter')?.textContent).toContain('Plan a member recruitment campaign');
    expect(find('marketing-os-bot-switcher')).toBeNull();
    expect(document.querySelector('[data-testid="marketing-os-chat"] select')).toBeNull();
    const box = composer();

    await conversation();
    expect(find('marketing-os-welcome')).toBeNull();
    expect(find('marketing-os-chat-title')?.textContent?.trim()).toBe('Plan the launch');
    expect(composer()).toBe(box);
    await click(find('marketing-os-new-chat'));
    expect(chat.newChat).toHaveBeenCalledTimes(1);
  });

  it('switches the Bot from a menu', async () => {
    bots.set([...bots()!, { id: 'brand-manager', name: 'Brand Manager', description: 'Keeps the brand' }]);
    await fixture.whenStable();
    await click(find('marketing-os-bot-switcher'));
    expect(all('marketing-os-bot-option')).toHaveLength(2);
    await click(all('marketing-os-bot-option')[1]);
    expect(chat.selectBot).toHaveBeenCalledExactlyOnceWith('brand-manager');
  });

  it('shows the saved title and relative time, with a fallback title and no time for an undated chat', async () => {
    const recent = new Date(Date.now() - 10 * 60_000).toISOString();
    conversations.set([
      { id: 'c1', threadId: 't1', name: 'First', summary: '  Launch plan  ', lastMessageAt: recent, botIds: ['general-assistant'] },
      { id: 'c2', threadId: 't2', name: 'Second', summary: '  ', lastMessageAt: null, botIds: ['general-assistant'] },
    ]);
    await click(find('marketing-os-history-button'));
    const [dated, undated] = all('marketing-os-history-item');
    expect(dated.textContent).toContain('Launch plan');
    expect(dated.textContent).toContain('10 min ago');
    expect(undated.textContent?.trim()).toBe('New chat');
  });

  it('masks the History overlay and keeps search active when loading older chats', async () => {
    chat.historyCursor.set('next');
    await click(find('marketing-os-history-button'));
    expect(find('marketing-os-history')?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(find('marketing-os-history')?.getAttribute('data-dd-action-name')).toBe('Marketing OS chat history');
    const search = find('marketing-os-history-search')?.querySelector('input') as HTMLInputElement;
    search.value = 'older';
    search.dispatchEvent(new Event('input'));
    await click(find('marketing-os-history-more'));
    expect(chat.loadMoreConversations).toHaveBeenCalledOnce();
    conversations.set([
      { threadId: 't1', summary: 'Another', lastMessageAt: null, botIds: ['general-assistant'] },
      { threadId: 't2', summary: 'Older reply', lastMessageAt: null, botIds: ['general-assistant'] },
    ] as MarketingOsConversation[]);
    chat.historyCursor.set(null);
    await vi.waitFor(() => expect(all('marketing-os-history-item')).toHaveLength(1));
    expect(find('marketing-os-history-item')?.textContent).toContain('Older reply');
    expect(find('marketing-os-history-more')).toBeNull();
  });

  it('finds a saved chat in the history and opens it, and takes the drawer away with the page', async () => {
    const now = new Date().toISOString();
    conversations.set([
      { threadId: 't1', summary: 'Launch plan', lastMessageAt: now, botIds: ['general-assistant'] },
      { threadId: 't2', summary: 'Member email', lastMessageAt: '2020-01-01T00:00:00Z', botIds: ['general-assistant'] },
    ] as MarketingOsConversation[]);
    await click(find('marketing-os-history-button'));
    expect(find('marketing-os-history-today')?.textContent).toContain('Launch plan');
    expect(find('marketing-os-history-earlier')?.textContent).toContain('Member email');

    const search = find('marketing-os-history-search')?.querySelector('input') as HTMLInputElement;
    search.value = 'EMAIL';
    search.dispatchEvent(new Event('input'));
    await vi.waitFor(() => expect(all('marketing-os-history-item')).toHaveLength(1));
    await click(find('marketing-os-history-item'));
    expect(chat.openThread).toHaveBeenCalledExactlyOnceWith('t2');
    await vi.waitFor(() => expect(find('marketing-os-history')).toBeNull());

    await click(find('marketing-os-history-button'));
    expect(find('marketing-os-history')).not.toBeNull();
    fixture.destroy();
    await vi.waitFor(() => expect(find('marketing-os-history')).toBeNull());
    expect(releaseFooter).toHaveBeenCalled();
  });

  it('has four icons at the top, with no Brand tools and nothing extra on the welcome', async () => {
    const icons = () =>
      [...(find('marketing-os-chat-actions')?.querySelectorAll('button') ?? [])].map((button) => [button.getAttribute('aria-label'), button.disabled]);
    const expected = [
      ['Agent Computer — coming soon', true],
      ['Properties', false],
      ['History', false],
      ['Library', false],
    ];
    expect(icons()).toEqual(expected);
    expect(find('marketing-os-properties-button')?.querySelector('svg path:last-child')?.getAttribute('d')).toBe('M8 9h8M8 12h8M8 15h8');
    expect(find('marketing-os-new-chat')).toBeNull();
    expect(find('marketing-os-chat')?.textContent).not.toContain('Brand tools');

    await conversation();
    expect(icons()).toEqual(expected);
    expect(find('marketing-os-new-chat')).not.toBeNull();
    expect(all('marketing-os-history-button')).toHaveLength(1);
    expect(find('marketing-os-chat')?.textContent).not.toContain('Brand tools');
  });

  it('says why the Agent Computer is off to a keyboard, which cannot reach the button itself', async () => {
    const wrapper = find('marketing-os-computer') as HTMLElement;
    expect(wrapper.tabIndex).toBe(0);
    const described = wrapper.getAttribute('aria-describedby');
    expect(document.getElementById(described ?? '')?.textContent).toContain('coming soon');
  });

  it('offers Files without mounting the conversation documents endpoint in a files-only workspace', async () => {
    threadId.set('f593d89c-3757-45b7-992a-df482eb20a12');
    await click(find('marketing-os-library-button'));
    const library = find('marketing-os-library-drawer');
    expect(library?.querySelector('lfx-marketing-os-saved-outputs')).toBeNull();
    expect(library?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(library?.getAttribute('data-dd-action-name')).toBe('Marketing OS Library');
    expect(library?.textContent).toContain('Library');
    expect(library?.textContent).toContain('No replies yet');
    const content = library?.querySelector('lfx-marketing-os-chat-library');
    expect(content?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(content?.getAttribute('data-dd-action-name')).toBe('Marketing OS Library');
    expect(find('marketing-os-library-brand-manager')?.querySelector('a')?.getAttribute('href')).toContain('spaces/brand-manager');
    expect(find('marketing-os-library-files')?.querySelector('a')?.getAttribute('href')).toContain('files');
  });

  it('does not move a reader who scrolled away or mark an earlier answer as the latest reply', async () => {
    await conversation();
    const scroller = find('marketing-os-transcript')!;
    expect(scroller.querySelector('[data-latest-reply]')).toBeTruthy();
    Object.defineProperties(scroller, { scrollHeight: { value: 1000 }, clientHeight: { value: 300 } });
    scroller.scrollTop = 127;
    scroller.dispatchEvent(new Event('scroll'));
    transcript.update((state) => ({ ...state, notice: 'Source unavailable.' }));
    await fixture.whenStable();
    expect(scroller.scrollTop).toBe(127);
    await click(find('marketing-os-scroll-end'));
    expect(scroller.scrollTop).toBe(1000);
    transcript.update((state) => ({
      ...state,
      entries: [...state.entries, { kind: 'message', id: 'next', role: 'user', text: 'What next?', streaming: false }],
    }));
    await fixture.whenStable();
    expect(scroller.querySelector('[data-latest-reply]')).toBeNull();
  });

  it.each(['button', 'gradual scroll'])('follows a tall figure after reaching the end by %s until the reader leaves or a new turn starts', async (method) => {
    const figure = (id: string) =>
      reduceMarketingOsEvent(MARKETING_OS_EMPTY_TRANSCRIPT, {
        type: 'MESSAGES_SNAPSHOT',
        messages: [
          { id, role: 'user', content: 'Registrations?' },
          { id: 'answer', role: 'assistant', figure: { status: 'loading' } },
        ],
      });
    transcript.set(figure('first'));
    await fixture.whenStable();
    const scroller = find('marketing-os-transcript')!;
    const reply = scroller.querySelector<HTMLElement>('[data-latest-reply]')!;
    expect(reply.querySelector('lfx-marketing-os-chat-figure')).toBeTruthy();
    Object.defineProperties(scroller, { scrollHeight: { value: 1000, writable: true }, clientHeight: { value: 300 } });
    Object.defineProperty(reply, 'clientHeight', { value: 800 });
    vi.spyOn(reply, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 100 - scroller.scrollTop, 350, 800));
    transcript.update((state) => ({ ...state, notice: 'Reading records' }));
    await fixture.whenStable();
    expect(scroller.scrollTop).toBe(100);
    scroller.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    if (method === 'button') {
      await click(find('marketing-os-scroll-end'));
    } else {
      scroller.scrollTop = 670;
      scroller.dispatchEvent(new Event('scroll'));
      transcript.update((state) => ({ ...state, notice: 'Reading the last records' }));
      await fixture.whenStable();
      expect(scroller.scrollTop).toBe(670);
      scroller.scrollTop = 699.5;
      scroller.dispatchEvent(new Event('scroll'));
      await fixture.whenStable();
      expect(find('marketing-os-scroll-end')).toBeNull();
    }
    Object.defineProperty(scroller, 'scrollHeight', { value: 1200 });
    transcript.update((state) => ({ ...state, notice: 'More records' }));
    await fixture.whenStable();
    expect(scroller.scrollTop).toBe(1200);
    scroller.scrollTop = 140;
    scroller.dispatchEvent(new Event('scroll'));
    status.set('running');
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'RUN_STARTED', runId: 'reading' }));
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'TEXT_MESSAGE_START', messageId: 'details', role: 'assistant' }));
    for (const delta of ['The registration count', ' is still being checked.']) {
      transcript.update((state) => reduceMarketingOsEvent(state, { type: 'TEXT_MESSAGE_CONTENT', messageId: 'details', delta }));
      await fixture.whenStable();
      expect(scroller.scrollTop).toBe(140);
    }
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'RUN_FINISHED' }));
    status.set('idle');
    await fixture.whenStable();
    expect(scroller.textContent).toContain('The registration count is still being checked.');
    expect(scroller.scrollTop).toBe(140);
    await click(find('marketing-os-scroll-end'));
    transcript.set(figure('second'));
    await fixture.whenStable();
    const next = scroller.querySelector<HTMLElement>('[data-latest-reply]')!;
    Object.defineProperty(next, 'clientHeight', { value: 800 });
    vi.spyOn(next, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 300 - scroller.scrollTop, 350, 800));
    transcript.update((state) => ({ ...state, notice: 'Another reply' }));
    await fixture.whenStable();
    expect(scroller.scrollTop).toBe(300);
  });

  it('hides event tool answers and their Library excerpts and previews from replay', async () => {
    const answer = 'The sample summit has 312 registrations.';
    const result = JSON.stringify({ event: 'Sample summit', goal: 400, lastCount: { on: '2026-12-13', confirmed: 312 } });
    transcript.set(
      reduceMarketingOsEvent(MARKETING_OS_EMPTY_TRANSCRIPT, {
        type: 'MESSAGES_SNAPSHOT',
        messages: [
          { id: 'question', role: 'user', content: 'Registrations?' },
          { id: 'read', role: 'assistant', toolCalls: [{ id: 'event', function: { name: 'read_initiative_event', arguments: '{}' } }] },
          { id: 'result', role: 'tool', toolCallId: 'event', content: result },
          { id: 'answer', role: 'assistant', content: answer },
        ],
      })
    );
    await fixture.whenStable();
    const message = find('marketing-os-message-assistant')!;
    expect(message.textContent).toContain(answer);
    const reply = message.closest('[data-dd-privacy="hidden"]');
    expect(reply?.getAttribute('data-dd-action-name')).toBe('Marketing OS figure reply');
    expect(reply?.querySelector('lfx-marketing-os-chat-figure')).toBeTruthy();
    await click(find('marketing-os-library-button'));
    const item = find('marketing-os-library-item')!;
    expect(item.textContent).toContain(answer);
    const row = item.closest('[data-dd-privacy="hidden"]');
    expect(row?.getAttribute('data-dd-action-name')).toBe('Marketing OS Library figure');
    await click(item);
    expect(find('marketing-os-library-preview')?.closest('[data-dd-privacy="hidden"]')).toBe(row);
  });

  it('lets me reuse a finished reply without sending it or replacing a draft', async () => {
    await conversation();
    await click(find('marketing-os-library-button'));
    await click(find('marketing-os-library-item'));
    expect(find('marketing-os-library-preview')?.textContent).toContain('Here it is');
    await click(find('marketing-os-library-reuse'));
    await vi.waitFor(() => expect(find('marketing-os-library-drawer')).toBeNull());
    expect(composer().value).toBe('Here it is');
    expect(chat.send).not.toHaveBeenCalled();
    await click(find('marketing-os-library-button'));
    await click(find('marketing-os-library-item'));
    expect(find('marketing-os-library-reuse')?.querySelector('button')?.disabled).toBe(true);
  });

  it.each([
    { type: 'RUN_FINISHED', outcome: { type: 'cancelled' } },
    { type: 'RUN_ERROR', message: 'Reply failed.' },
  ])('keeps informational notices but excludes an incomplete reply after $type and a later success', async (event) => {
    await conversation();
    transcript.update((state) => ({ ...state, settled: true, notice: 'Source unavailable.' }));
    await click(find('marketing-os-library-button'));
    expect(find('marketing-os-library-item')?.textContent).toContain('Here it is');
    transcript.update((state) => reduceMarketingOsEvent(state, event));
    await fixture.whenStable();
    expect(find('marketing-os-library-item')).toBeNull();

    transcript.update((state) => ({
      ...state,
      entries: [...state.entries, { kind: 'message', id: 'next', role: 'user', text: 'Next request', streaming: false }],
    }));
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'RUN_STARTED', runId: 'next-run' }));
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'TEXT_MESSAGE_START', messageId: 'next-reply', role: 'assistant' }));
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'TEXT_MESSAGE_CONTENT', messageId: 'next-reply', delta: 'Completed answer' }));
    transcript.update((state) => reduceMarketingOsEvent(state, { type: 'RUN_FINISHED' }));
    await fixture.whenStable();
    expect(find('marketing-os-library-item')?.textContent).toContain('Completed answer');
    expect(find('marketing-os-library-drawer')?.textContent).not.toContain('Here it is');
  });

  describe('an open drawer', () => {
    /** Keeps the slide-out pending for as long as the test needs. The styles that slide it out are the drawer's own. */
    const holdOpen = () => {
      const finished = new Promise<never>(() => undefined);
      const host = document.querySelector('lfx-ui-drawer') as HTMLElement;
      host.getAnimations = () => [{ finished } as unknown as Animation];
      host.style.animationDuration = '5s';
      return host;
    };
    const openHistory = async () => {
      conversations.set([{ threadId: 't1', summary: 'Secret plan', lastMessageAt: null, botIds: ['general-assistant'] }] as MarketingOsConversation[]);
      await click(find('marketing-os-history-button'));
      const search = find('marketing-os-history-search')?.querySelector('input') as HTMLInputElement;
      search.value = 'secret';
      search.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      holdOpen();
      return search;
    };

    it.each([
      ['the session ends', () => ended$.next()],
      ['the page is taken away', () => fixture.destroy()],
    ])('is gone at once when %s, with no time to slide out', async (_name, end) => {
      const search = await openHistory();
      end();
      // Nothing is awaited here: this is the same task.
      expect(search.isConnected).toBe(false);
      expect(find('marketing-os-history')).toBeNull();
      expect(document.body.textContent).not.toContain('Secret plan');
    });

    it.each([
      ['the session ends', () => ended$.next()],
      ['the page is taken away', () => fixture.destroy()],
    ])('takes the Library off at once when %s', async (_name, end) => {
      await click(find('marketing-os-library-button'));
      const host = holdOpen();
      end();
      // Nothing is awaited here: this is the same task.
      expect(host.isConnected).toBe(false);
      expect(find('marketing-os-library-drawer')).toBeNull();
    });

    it('takes the Library off at once when the session ends while it already slides out', async () => {
      await click(find('marketing-os-library-button'));
      const host = holdOpen();
      await click(find('ui-drawer-close'));
      expect(host.isConnected).toBe(true);
      ended$.next();
      expect(host.isConnected).toBe(false);
    });

    it('is gone at once when the session ends while it already slides out', async () => {
      const search = await openHistory();
      await click(find('marketing-os-history-close'));
      expect(search.isConnected).toBe(true);
      ended$.next();
      expect(search.isConnected).toBe(false);
    });
  });

  it('masks the portalled Details drawer on a narrow screen', async () => {
    fixture.destroy();
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
    try {
      fixture = TestBed.createComponent(MarketingOsChatComponent);
      document.body.appendChild(fixture.nativeElement);
      await conversation();
      await click(find('marketing-os-reply-details'));
      const drawer = await vi.waitFor(() => find('marketing-os-details-drawer') ?? expect.fail('no drawer'));
      expect(drawer.getAttribute('data-dd-privacy')).toBe('mask');
      expect(drawer.getAttribute('data-dd-action-name')).toBe('Marketing OS reply details');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('counts only steps that worked, and lists what they read in Details', async () => {
    await conversation();
    expect(find('marketing-os-steps-toggle')?.textContent).toContain('1 step completed');
    await click(find('marketing-os-reply-details'));
    const details = await vi.waitFor(() => find('marketing-os-details') ?? expect.fail('no details'));
    expect(details.textContent).toContain('example/about');
    expect(details.textContent).not.toContain('refused.example');
  });

  it('opens Properties, and puts a chosen prompt in the box without sending it', async () => {
    await click(find('marketing-os-properties-button'));
    expect(find('marketing-os-properties-card')?.textContent).toContain('Strategy');
    await click(find('marketing-os-properties-starter'));
    expect(composer().value).not.toBe('');
    expect(chat.send).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(find('marketing-os-properties-card')).toBeNull());

    await click(find('marketing-os-properties-button'));
    expect((find('marketing-os-properties-starter') as HTMLButtonElement).disabled).toBe(true);
    expect(find('marketing-os-properties-drafting')).not.toBeNull();
  });

  it('shows Stop in the place of Send while a reply is written, and keeps Copy for a complete one', async () => {
    await conversation();
    expect(find('marketing-os-copy')).not.toBeNull();
    status.set('running');
    transcript.update((state) => ({ ...state, running: true }));
    await fixture.whenStable();
    expect(find('marketing-os-send')).toBeNull();
    expect(find('marketing-os-activity')?.textContent).toContain('Writing…');
    expect(find('marketing-os-copy')).toBeNull();
    await click(find('marketing-os-stop'));
    expect(chat.stop).toHaveBeenCalledTimes(1);
  });

  it('offers authorized events only on request and explains the provider and overlap before sending once', async () => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    const get = vi.fn(() => of({ events: [{ id, title: 'Community day', date: '2027-03-01' }] }));
    const workspace = TestBed.inject(MarketingOsService);
    Object.assign(workspace, { get, session: signal({ role: 'marketing_admin', features: { journeys: true, askPane: true } }) });
    outside.set(true);
    await fixture.whenStable();
    expect(get).not.toHaveBeenCalled();
    await click(find('marketing-os-event-load'));
    expect(get).toHaveBeenCalledWith('/journeys');
    expect(find('marketing-os-outside-note')).toBeNull();
    const select = find('marketing-os-event-select');
    expect(select?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(select?.getAttribute('data-dd-action-name')).toBe('Marketing OS event picker');
    await click(find('ui-select-trigger'));
    const option = find('ui-option');
    expect(option?.getAttribute('data-dd-privacy')).toBe('mask');
    expect(option?.getAttribute('data-dd-action-name')).toBe('Marketing OS event option');
    await click(option);
    expect(find('marketing-os-outside-note')?.textContent).toContain('OpenRouter and its model provider');
    expect(find('marketing-os-outside-note')?.textContent).toContain('names and invitation dates of overlapping events');
    expect(chat.send).not.toHaveBeenCalled();
    await type('Are we on track?');
    await press({});
    expect(chat.send).toHaveBeenCalledWith('Are we on track?', id);
    status.set('idle');
    await fixture.whenStable();
    expect(find('marketing-os-event-select')).toBeNull();
    expect(find('marketing-os-outside-note')).toBeNull();
  });

  it('rechecks a returned question’s event before an explicit retry and clears it on success', async () => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    const response = new Subject<unknown>();
    const get = vi.fn(() => response);
    Object.assign(TestBed.inject(MarketingOsService), { get, session: signal({ role: 'admin', features: { journeys: true, askPane: true } }) });
    outside.set(true);
    status.set('sending');
    await fixture.whenStable();
    chat.returnedEventId.set(id);
    returnedText.set('How many?');
    status.set('idle');
    await fixture.whenStable();
    expect(composer().value).toBe('How many?');
    expect(get).toHaveBeenCalledExactlyOnceWith('/journeys');
    await press({});
    expect(chat.send).not.toHaveBeenCalled();
    response.next({ events: [{ id, title: 'Updated summit', date: '2027-04-01' }] });
    await fixture.whenStable();
    expect(find('marketing-os-event-select')?.textContent).toContain('Updated summit');
    expect(find('marketing-os-outside-note')?.textContent).toContain('OpenRouter');
    await press({});
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('How many?', id);
    status.set('idle');
    await fixture.whenStable();
    expect(chat.returnedEventId()).toBeNull();
    expect(find('marketing-os-event-select')).toBeNull();
  });

  it('replaces an in-flight check when a different event is returned and waits for explicit send', async () => {
    const first = new Subject<unknown>();
    const latest = new Subject<unknown>();
    const get = vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(latest);
    Object.assign(TestBed.inject(MarketingOsService), { get, session: signal({ role: 'admin', features: { journeys: true, askPane: true } }) });
    const id = '00e33680-64b5-4d00-9842-adec74197e92';
    outside.set(false);
    returnedText.set('How many?');
    chat.returnedEventId.set('00e33680-64b5-4d00-9842-adec74197e91');
    await fixture.whenStable();
    expect(first.observed).toBe(true);
    chat.returnedEventId.set(id);
    await fixture.whenStable();
    expect(first.observed).toBe(false);
    expect(latest.observed).toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
    first.next({ events: [{ id, title: 'Stale event', date: '2027-03-01' }] });
    await press({});
    expect(chat.send).not.toHaveBeenCalled();
    latest.next({ events: [{ id, title: 'Current event', date: '2027-04-01' }] });
    await fixture.whenStable();
    expect(find('marketing-os-event-select')?.textContent).toContain('Current event');
    expect(chat.send).not.toHaveBeenCalled();
    await press({});
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('How many?', id);
  });

  it('stops a pending retry check when the picker closes and rechecks only once when it returns', async () => {
    const response = new Subject<unknown>();
    const get = vi.fn(() => response);
    const session = signal({ role: 'admin', features: { journeys: true, askPane: true } });
    Object.assign(TestBed.inject(MarketingOsService), { get, session });
    outside.set(false);
    chat.returnedEventId.set('00e33680-64b5-4d00-9842-adec74197e91');
    returnedText.set('How many?');
    await fixture.whenStable();
    expect(response.observed).toBe(true);
    session.set({ role: 'admin', features: { journeys: true, askPane: false } });
    await fixture.whenStable();
    expect(response.observed).toBe(false);
    session.set({ role: 'admin', features: { journeys: true, askPane: true } });
    await fixture.whenStable();
    expect(response.observed).toBe(true);
    expect(get).toHaveBeenCalledTimes(2);
    await click(find('marketing-os-event-remove'));
    expect(response.observed).toBe(false);
    expect(composer().value).toBe('How many?');
    expect(chat.send).not.toHaveBeenCalled();
  });

  it('lets the reader detach a returned event when access changes without sending or discarding their question', async () => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    const session = signal({ role: 'admin', features: { journeys: true, askPane: true } });
    const get = vi.fn(() => of({ events: [{ id, title: 'Sample summit', date: '2027-04-01' }] }));
    Object.assign(TestBed.inject(MarketingOsService), { get, session });
    outside.set(false);
    chat.returnedEventId.set(id);
    returnedText.set('How many?');
    await fixture.whenStable();
    expect(find('marketing-os-event-select')?.textContent).toContain('Sample summit');
    session.set({ role: 'viewer', features: { journeys: true, askPane: false } });
    await fixture.whenStable();
    expect(find('marketing-os-event-select')).toBeNull();
    expect(find('marketing-os-event-unavailable')).toBeTruthy();
    expect(fixture.nativeElement.textContent).not.toContain('Sample summit');
    await press({});
    expect(chat.send).not.toHaveBeenCalled();
    await click(find('marketing-os-event-remove'));
    expect(chat.returnedEventId()).toBeNull();
    expect(composer().value).toBe('How many?');
    expect(chat.send).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
    await press({});
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('How many?');
  });

  it('requires removal or a new choice if a returned event is no longer available', async () => {
    Object.assign(TestBed.inject(MarketingOsService), {
      get: () => of({ events: [] }),
      session: signal({ role: 'admin', features: { journeys: true, askPane: true } }),
    });
    outside.set(false);
    chat.returnedEventId.set('00e33680-64b5-4d00-9842-adec74197e91');
    returnedText.set('How many?');
    await fixture.whenStable();
    await press({});
    expect(chat.send).not.toHaveBeenCalled();
    await click(find('marketing-os-event-remove'));
    await press({});
    expect(chat.send).toHaveBeenCalledExactlyOnceWith('How many?');
  });

  it('allows an ordinary message when the project has no events', async () => {
    Object.assign(TestBed.inject(MarketingOsService), {
      get: () => of({ events: [] }),
      session: signal({ role: 'admin', features: { journeys: true, askPane: true } }),
    });
    outside.set(false);
    await fixture.whenStable();
    await click(find('marketing-os-event-load'));
    expect(fixture.nativeElement.textContent).toContain('No events available for this project.');
    expect(find('marketing-os-event-select')).toBeNull();
    await type('Help me plan');
    await press({});
    expect(chat.send).toHaveBeenCalledWith('Help me plan');
  });

  it('cancels an event list on access loss and never offers it to another agent', async () => {
    const response = new Subject<unknown>();
    const workspace = TestBed.inject(MarketingOsService);
    Object.assign(workspace, { get: () => response, session: signal({ role: 'admin', features: { journeys: true, askPane: true } }) });
    outside.set(false);
    await fixture.whenStable();
    await click(find('marketing-os-event-load'));
    expect(response.observed).toBe(true);
    ended$.next();
    expect(response.observed).toBe(false);
    botId.set('brand-manager');
    await fixture.whenStable();
    expect(find('marketing-os-event-load')).toBeNull();
  });
});
