// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { computed, inject, Injectable, PLATFORM_ID, Signal, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MARKETING_OS_ACCESS_ENDED_CODES,
  MARKETING_OS_AG_UI_EVENTS,
  MARKETING_OS_CMO_BOT_ID,
  MARKETING_OS_EMPTY_TRANSCRIPT,
  MARKETING_OS_RECONNECT_DELAYS_MS,
} from '@lfx-one/shared/constants';
import {
  MarketingOsAgUiEvent,
  MarketingOsApproval,
  MarketingOsBot,
  MarketingOsBrandBuildIntent,
  MarketingOsBrandBookSaveDraftRequest,
  MarketingOsBrandBookState,
  MarketingOsChatDisclosure,
  MarketingOsChatInfo,
  MarketingOsChatMessage,
  MarketingOsChatRunRequest,
  MarketingOsChatStopResponse,
  MarketingOsConversation,
  MarketingOsConversationsResponse,
  MarketingOsErrorBody,
  MarketingOsFailure,
  MarketingOsRunStatus,
  MarketingOsTranscriptState,
} from '@lfx-one/shared/interfaces';
import {
  isMarketingOsRevisionReviewable,
  isUuid,
  marketingOsSafeUrl,
  marketingOsBotCharacter,
  marketingOsHasApprovals,
  parseMarketingOsStream,
  reduceMarketingOsEvent,
} from '@lfx-one/shared/utils';
import { marketingOsCanAskAboutEvent } from '@lfx-one/shared/utils/marketing-os-event-access.utils';
import { firstValueFrom, fromEvent, takeUntil } from 'rxjs';

import { MarketingOsService } from './marketing-os.service';

/**
 * The chat of the open project. Lives outside the chat page, so a reply keeps arriving while another page is on screen.
 *
 * A message is sent once. When its stream breaks, the page never sends it again: `connect` returns the saved
 * conversation and rejoins a reply that is still being written. The service ends every stream after a few minutes, so
 * a long reply goes through several of them.
 *
 * Everything here belongs to one session of `MarketingOsService`. It is dropped the moment that session ends, and every
 * answer is checked against the session it was asked in.
 */
@Injectable({ providedIn: 'root' })
export class MarketingOsChatService {
  private readonly marketingOs = inject(MarketingOsService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly transcriptState = signal<MarketingOsTranscriptState>(MARKETING_OS_EMPTY_TRANSCRIPT);

  public readonly bots = signal<MarketingOsBot[] | null>(null);
  public readonly botId = signal<string | null>(null);
  public readonly threadId = signal<string | null>(null);
  public readonly conversations = signal<MarketingOsConversation[]>([]);
  public readonly historyCursor = signal<string | null>(null);
  public readonly historyLoading = signal(false);
  public readonly historyFailed = signal(false);
  private historyRequest = 0;
  public readonly status = signal<MarketingOsRunStatus>('idle');
  public readonly failure = signal<MarketingOsFailure | null>(null);
  /** Whether messages go to an outside service. `null` until the service has said. The composer names the destination when ready to send. */
  public readonly outside = signal<boolean | null>(null);
  /** Whether files already in this conversation go there too, which the same note then says. */
  public readonly filesOutside = signal(false);
  /** Approvals this conversation waits for. */
  public readonly pendingApprovals = signal<MarketingOsApproval[]>([]);
  /** A message that was not sent, for the composer to take back. */
  public readonly returnedText = signal<string | null>(null);
  /** Only the ID travels with an unsent question. The picker must check the current list again. */
  public readonly returnedEventId = signal<string | null>(null);
  public readonly stopping = signal(false);

  public readonly transcript = this.transcriptState.asReadonly();
  public readonly busy: Signal<boolean> = computed(() => this.status() !== 'idle' && this.status() !== 'disconnected');

  /** The stream being read. Replaced when the chat moves on, which makes the old one stop changing anything. */
  private active: AbortController | null = null;
  /** A lost request may still have arrived. Keep it in this chat until a saved snapshot settles delivery. */
  private pendingSend: { messageId: string; content: string; eventId?: string } | null = null;
  /** A thread issued ahead of the first message, so the page can say where that message goes before it is sent. */
  private spareThread: Promise<string | null> | null = null;
  /** Asked for before the Bots were known. */
  private wantsBrandManager = false;
  /** Kept only for this session. Neither the prompt nor the guide goes into browser history or another Bot’s chat. */
  private queuedBuild: MarketingOsBrandBuildIntent | null = null;
  private readonly build = signal<MarketingOsBrandBuildIntent | null>(null);
  public readonly brandBuild = this.build.asReadonly();
  public readonly buildProgress = signal('');
  public readonly draftSaved = signal(false);
  /** A failed write can be retried without another model call. */
  private saveRetry: { message: string; request: MarketingOsBrandBookSaveDraftRequest } | null = null;

  public constructor() {
    this.marketingOs.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.reset());
  }

  public async loadBots(): Promise<void> {
    if (!this.isBrowser || this.bots()) return;
    const generation = this.marketingOs.generation();
    try {
      const info = await firstValueFrom(this.marketingOs.get<MarketingOsChatInfo>('/chat/info'));
      if (this.isOver(generation) || this.bots()) return;
      const bots = Object.entries(info.agents).map(([id, agent]) => ({ id, name: agent.name, description: agent.description ?? '' }));
      this.bots.set(bots);
      this.failure.set(null);
      const brand = this.wantsBrandManager ? this.brandManager(bots) : undefined;
      this.wantsBrandManager = false;
      const first = brand ?? bots.find(({ id }) => id === MARKETING_OS_CMO_BOT_ID) ?? bots[0];
      if (first) this.selectBot(first.id);
      this.activateBuild(brand);
    } catch (error) {
      if (!this.isOver(generation)) this.failure.set(this.marketingOs.failure(error, 'Chat couldn’t be loaded.'));
    }
  }

  public selectBot(botId: string): void {
    if (botId === this.botId()) return;
    this.botId.set(botId);
    this.newChat();
    this.clearHistory();
    void this.loadConversations();
  }

  public async loadMoreConversations(): Promise<void> {
    const cursor = this.historyCursor();
    if (this.historyLoading() || (!cursor && !this.historyFailed())) return;
    await this.loadConversations(cursor);
  }

  /** Makes the Brand Manager the Bot the chat opens with. Without one, the person's first Bot answers. */
  public chooseBrandManager(): void {
    const bots = this.bots();
    this.wantsBrandManager = !bots;
    const brand = bots && this.brandManager(bots);
    if (brand) this.selectBot(brand.id);
    if (bots) this.activateBuild(brand ?? undefined);
  }

  public prepareBrandBuild(intent: MarketingOsBrandBuildIntent): void {
    this.queuedBuild = intent;
    this.wantsBrandManager = true;
  }

  public newChat(): void {
    this.leaveThread();
    this.threadId.set(null);
    this.prepareThread();
  }

  /** Opens a saved conversation and rejoins its reply if one is being written. */
  public async openThread(threadId: string): Promise<void> {
    if (!this.isBrowser || !this.botId() || threadId === this.threadId()) return;
    this.leaveThread();
    this.threadId.set(threadId);
    void this.loadDisclosure(threadId);
    await this.rejoin(this.begin());
  }

  /** Sends one message. Returns when its reply ended, or when the page gave up following it. */
  public async send(text: string, eventId?: string): Promise<void> {
    const botId = this.botId();
    const content = text.trim();
    if (!this.isBrowser || !botId || !content || this.status() !== 'idle') return;

    const intent = this.build();
    if (eventId !== undefined && (intent || !isUuid(eventId) || !this.canUseBriefing())) {
      this.refuseBriefing(content);
      return;
    }
    if (intent) {
      if (marketingOsBotCharacter(botId) !== 'brand' || this.threadId()) return;
      return this.sendBuild(content, intent);
    }
    const signal = this.begin();
    // What the note on screen said when the person pressed Send, not what is learned after it.
    const told = this.outside() === true;
    const filesTold = this.filesOutside();
    this.failure.set(null);
    this.returnedText.set(null);
    this.returnedEventId.set(null);
    this.status.set('sending');

    const threadId = this.threadId() ?? (await this.takeThread(signal));
    if (signal.aborted) return;
    if (!threadId) {
      this.returnMessage(content, eventId);
      return;
    }

    if (eventId !== undefined && (!this.canUseBriefing() || this.outside() !== told)) {
      this.refuseBriefing(content, eventId);
      return;
    }
    const messageId = crypto.randomUUID();
    const before = this.transcriptState();
    this.transcriptState.set({
      ...before,
      entries: [...before.entries, { kind: 'message', id: messageId, role: 'user', text: content, streaming: false }],
      settled: false,
      notice: null,
      error: null,
    });

    const body: MarketingOsChatRunRequest = {
      threadId,
      runId: crypto.randomUUID(),
      messages: [{ id: messageId, role: 'user', content }],
      forwardedProps: {
        outsideShown: told,
        filesOutside: { message: false, chat: filesTold },
        ...(eventId && { page: { kind: 'initiative-event', id: eventId, section: 'briefing' } }),
      },
    };
    const result = await this.stream(`/chat/agent/${encodeURIComponent(botId)}/run`, body, signal);
    if (signal.aborted) return;

    if (result !== 'streamed' && result !== 'lost') {
      // Refused before anything was saved: the message goes back to the composer.
      this.transcriptState.set({ ...before, settled: true });
      this.returnMessage(content, eventId);
      this.failure.set(result);
      if (result.code === 'CHAT_GOES_OUTSIDE' || result.code === 'FILES_GO_OUTSIDE') this.outside.set(true);
      if (result.code === 'FILES_GO_OUTSIDE') this.filesOutside.set(true);
      this.status.set('idle');
      if (result.code === 'THREAD_ALREADY_RUNNING') await this.rejoin(signal);
      return;
    }

    // Even a 200 response can end before the gateway confirms delivery. Check the saved ID without posting again.
    if (!this.transcriptState().settled) {
      this.pendingSend = { messageId, content, eventId };
      await this.rejoin(signal);
    }
    if (!signal.aborted) void this.loadConversations();
  }

  /** Asks the service to stop the reply. The open stream then says how it ended. */
  public async stop(): Promise<void> {
    const { runId, running } = this.transcriptState();
    const botId = this.botId();
    const threadId = this.threadId();
    if (!running || !botId || !threadId || this.stopping()) return;
    const stream = this.active;
    this.stopping.set(true);
    try {
      const path = `/chat/agent/${encodeURIComponent(botId)}/stop/${encodeURIComponent(threadId)}`;
      await firstValueFrom(this.marketingOs.post<MarketingOsChatStopResponse>(path, runId ? { runId } : {}));
    } catch (error) {
      if (stream === this.active) this.failure.set(this.marketingOs.failure(error, 'The reply couldn’t be stopped.'));
    } finally {
      if (stream === this.active) this.stopping.set(false);
    }
  }

  /** Follows the conversation again after the automatic tries ran out. */
  public async reconnect(): Promise<void> {
    if (this.status() !== 'disconnected') return;
    this.failure.set(null);
    await this.rejoin(this.begin());
  }

  /** Forgets everything, when the session ends. A reply being written goes on and is saved. */
  public reset(): void {
    this.leaveThread();
    this.threadId.set(null);
    this.spareThread = null;
    this.queuedBuild = null;
    this.wantsBrandManager = false;
    this.outside.set(null);
    this.bots.set(null);
    this.botId.set(null);
    this.clearHistory();
  }

  private activateBuild(brand: MarketingOsBot | undefined): void {
    const intent = this.queuedBuild;
    if (!intent) return;
    this.queuedBuild = null;
    if (!brand) {
      this.failure.set({ code: 'NO_BRAND_MANAGER', status: 0, message: 'Brand Manager isn’t available here. Your request was not sent.' });
      return;
    }
    this.newChat();
    this.build.set(intent);
    this.returnedText.set(intent.prompt);
  }

  /** A prepared request uses the complete website generator once, without a second model turn. */
  private async sendBuild(message: string, intent: MarketingOsBrandBuildIntent): Promise<void> {
    const input = this.buildInput(message);
    this.returnedText.set(null);
    this.failure.set(null);
    if (!input) {
      this.returnBuild(
        message,
        'Use “Build the brand book from https://example.org/” and up to 6,000 characters of notes. Open a new chat for other questions.'
      );
      return;
    }
    const signal = this.begin();
    const cancelled = fromEvent(signal, 'abort');
    this.status.set('sending');
    this.buildProgress.set('Checking the current Brand Book…');
    this.transcriptState.set({
      ...MARKETING_OS_EMPTY_TRANSCRIPT,
      entries: [{ kind: 'message', id: crypto.randomUUID(), role: 'user', text: message, streaming: false }],
      settled: false,
    });
    try {
      const book = await firstValueFrom(this.marketingOs.getBrandBook().pipe(takeUntil(cancelled)));
      if (signal.aborted) return;
      if (
        !book.canManage ||
        book.canGenerateFromWebsite !== true ||
        book.draftModel?.provider !== intent.provider ||
        !book.draftModel.models.includes(intent.model) ||
        book.draftModel.modelError ||
        book.modelError ||
        (book.current?.id ?? null) !== intent.expectedCurrentId ||
        book.privateDraft ||
        book.revisions.some((item) => isMarketingOsRevisionReviewable(item, book.current))
      ) {
        this.returnBuild(message, 'The book, your access or the model changed. Open the Brand Book to review it before trying again.');
        return;
      }
      if (this.saveRetry?.message !== message) {
        this.buildProgress.set(input.url ? 'Reading the website and drafting your Brand Book…' : 'Drafting from your notes…');
        const result = await this.generateBuild(input, intent.model, book, signal);
        if (signal.aborted) return;
        if (!result.source?.text || !result.draft || (input.url && (!result.draft.framework || !result.draft.kit))) {
          this.returnBuild(message, 'The source didn’t return a complete draft. Check the address and try again.');
          return;
        }
        this.saveRetry = {
          message,
          request: {
            previous: null,
            expectedCurrentId: intent.expectedCurrentId,
            requestId: crypto.randomUUID(),
            origin: 'source',
            source: result.source,
            draft: result.draft,
          },
        };
      }
      this.buildProgress.set('Saving your private draft…');
      await firstValueFrom(this.marketingOs.saveDraft(this.saveRetry.request).pipe(takeUntil(cancelled)));
      if (signal.aborted) return;
      this.saveRetry = null;
      this.build.set(null);
      this.transcriptState.update((state) => ({ ...state, settled: true }));
      this.draftSaved.set(true);
    } catch (error) {
      if (!signal.aborted) {
        const fallback =
          this.saveRetry?.message === message
            ? 'Couldn’t confirm the save. Check the Brand Book for your draft or send again to retry.'
            : 'Couldn’t prepare the draft. Check the source and try again.';
        this.returnBuild(message, this.marketingOs.failure(error, fallback).message);
      }
    } finally {
      if (!signal.aborted) {
        this.buildProgress.set('');
        this.status.set('idle');
      }
    }
  }

  /** Re-read the editable URL and notes on Send. Never use a hidden address from the original form. */
  private buildInput(message: string): { url: string; notes: string } | null {
    const match = /^Build the brand book from (https:\/\/\S+|our existing messaging document below)([\s\S]*)$/i.exec(message);
    if (!match) return null;
    const address = match[1].replace(/,$/, '');
    const url = /^our /i.test(address) ? '' : marketingOsSafeUrl(address);
    if (url === null || url.length > 2000 || /[?#@\\]/.test(address)) return null;
    const notes = match[2]
      .replace(
        /^,?\s*(?:and use our existing messaging document below for|including) the messaging framework \(vision, mission, positioning, tagline and pillars\)\.\s*/i,
        ''
      )
      .trim()
      .replace(/^--- Messaging document ---\s*/, '')
      .trim();
    return notes.length <= 6000 && (url || notes) ? { url, notes } : null;
  }

  private async generateBuild(input: { url: string; notes: string }, model: string, book: MarketingOsBrandBookState, signal: AbortSignal) {
    const { url, notes } = input;
    const cancelled = fromEvent(signal, 'abort');
    if (url) {
      return firstValueFrom(
        this.marketingOs.generateFromWebsite({ url, ...(notes && { notes }), requestId: crypto.randomUUID(), generate: true, model }).pipe(takeUntil(cancelled))
      );
    }
    const source = { title: 'Messaging document', text: notes };
    const { draft } = await firstValueFrom(this.marketingOs.generateDraft({ source, model }).pipe(takeUntil(cancelled)));
    const guidance = book.current?.guidance;
    return { source, draft: { ...draft, ...(guidance?.framework && { framework: guidance.framework }), ...(guidance?.kit && { kit: guidance.kit }) } };
  }

  private returnBuild(message: string, reason: string): void {
    this.transcriptState.set(MARKETING_OS_EMPTY_TRANSCRIPT);
    this.failure.set({ code: 'BRAND_BUILD', message: reason, status: 0 });
    this.returnedText.set(message);
  }

  private brandManager(bots: MarketingOsBot[]): MarketingOsBot | undefined {
    return bots.find(({ id }) => marketingOsBotCharacter(id) === 'brand');
  }

  private isOver(generation: number): boolean {
    return generation !== this.marketingOs.generation();
  }

  private canUseBriefing(): boolean {
    return this.outside() !== null && marketingOsCanAskAboutEvent(this.marketingOs.session(), this.botId());
  }

  private returnMessage(text: string, eventId?: string): void {
    this.returnedEventId.set(eventId && this.canUseBriefing() ? eventId : null);
    this.returnedText.set(text);
  }

  private refuseBriefing(text: string, eventId?: string): void {
    this.returnMessage(text, eventId);
    this.failure.set({ status: 0, code: 'EVENT_CONTEXT_CHANGED', message: 'Message not sent. Check your access and choose the event again.' });
    this.status.set('idle');
  }

  private leaveThread(): void {
    this.active?.abort();
    this.active = null;
    this.pendingSend = null;
    this.build.set(null);
    this.buildProgress.set('');
    this.draftSaved.set(false);
    this.saveRetry = null;
    this.transcriptState.set(MARKETING_OS_EMPTY_TRANSCRIPT);
    this.status.set('idle');
    this.failure.set(null);
    this.filesOutside.set(false);
    this.pendingApprovals.set([]);
    this.returnedText.set(null);
    this.returnedEventId.set(null);
    this.stopping.set(false);
  }

  private begin(): AbortSignal {
    this.active?.abort();
    this.active = new AbortController();
    return this.active.signal;
  }

  private prepareThread(): void {
    if (!this.isBrowser || this.spareThread) return;
    this.spareThread = this.issueThread().catch(() => null);
  }

  /** The thread issued ahead, or a new one when that failed. */
  private async takeThread(signal: AbortSignal): Promise<string | null> {
    const spare = this.spareThread;
    this.spareThread = null;
    try {
      const threadId = (await spare) ?? (signal.aborted ? null : await this.issueThread());
      if (signal.aborted) return null;
      this.threadId.set(threadId);
      return threadId;
    } catch (error) {
      if (!signal.aborted) {
        this.failure.set(this.marketingOs.failure(error, 'The chat couldn’t be started.'));
        this.status.set('idle');
      }
      return null;
    }
  }

  /** Thread IDs come from the service; it refuses one the page made up. */
  private async issueThread(): Promise<string> {
    const generation = this.marketingOs.generation();
    const { threadId } = await firstValueFrom(this.marketingOs.post<{ threadId: string }>('/chat/threads', {}));
    if (this.isOver(generation)) throw new Error('The session ended.');
    void this.loadDisclosure(threadId);
    return threadId;
  }

  /** Reads `connect` until the service has said how the conversation stands, waiting longer after each empty try. */
  private async rejoin(signal: AbortSignal): Promise<void> {
    const threadId = this.threadId();
    const botId = this.botId();
    if (!threadId || !botId) return;

    let failed = 0;
    let most = 0;
    while (!signal.aborted) {
      this.status.set('reconnecting');
      // Only this stream may say that a reply is still being written.
      this.transcriptState.update((state) => ({ ...state, running: false, settled: false }));
      const result = await this.stream(`/chat/agent/${encodeURIComponent(botId)}/connect`, { threadId }, signal);
      if (signal.aborted || this.transcriptState().settled) return;

      if (typeof result === 'object' && result.status >= 400 && result.status < 500 && result.status !== 429) {
        this.failure.set(result);
        this.status.set('disconnected');
        return;
      }
      // A stream that brought nothing new counts as a failed try, even if it opened.
      const received = this.receivedLength();
      failed = received > most ? 0 : failed + 1;
      most = Math.max(most, received);
      if (failed > MARKETING_OS_RECONNECT_DELAYS_MS.length) break;
      await this.wait(MARKETING_OS_RECONNECT_DELAYS_MS[Math.max(0, failed - 1)], signal);
    }
    if (signal.aborted) return;
    const message = this.pendingSend
      ? 'Connection lost. Reconnect to check whether your message was sent.'
      : 'The connection to your reply was lost. The reply is still saved.';
    this.failure.set({ code: 'DISCONNECTED', message, status: 0 });
    this.status.set('disconnected');
    await this.loadHistory(threadId, botId, signal);
  }

  /** The saved messages alone, for a page that cannot open a stream. */
  private async loadHistory(threadId: string, botId: string, signal: AbortSignal): Promise<void> {
    try {
      const { messages } = await firstValueFrom(
        this.marketingOs.get<{ messages: MarketingOsChatMessage[] }>(`/chat/threads/${encodeURIComponent(threadId)}/messages`, { agentId: botId })
      );
      if (!signal.aborted) this.apply({ type: MARKETING_OS_AG_UI_EVENTS.messagesSnapshot, messages });
    } catch {
      // The transcript on screen stays, and the page already offers to reconnect.
    }
  }

  /**
   * Reads one stream to its end. `streamed` means the service answered with one, however it ended. `lost` means no
   * answer arrived, so nobody can say whether the request did. A failure is the service's refusal.
   */
  private async stream(path: string, body: unknown, signal: AbortSignal): Promise<'streamed' | 'lost' | MarketingOsFailure> {
    const generation = this.marketingOs.generation();
    const { url, headers } = this.marketingOs.streamTarget(path);
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(body),
        signal,
      });
    } catch {
      if (!signal.aborted) this.marketingOs.checkAccess();
      return 'lost';
    }
    if (!response.ok || !response.body) {
      const error = (await response.json().catch(() => null)) as MarketingOsErrorBody | null;
      if (!signal.aborted) this.marketingOs.accessRefused(generation, response.status, error?.code);
      // A gateway that timed out may have passed the message on, so this counts as no answer.
      if (response.status >= 502) return 'lost';
      return this.marketingOs.failureFrom(response.status, error, 'Chat is unavailable. Try again.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let sawSnapshot = false;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (signal.aborted) break;
        const { events, remaining } = parseMarketingOsStream(buffer + (done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true })));
        buffer = remaining;
        for (const event of events) {
          if (event.type === MARKETING_OS_AG_UI_EVENTS.runError && MARKETING_OS_ACCESS_ENDED_CODES.includes(event.code ?? '')) {
            // Closes the session, which clears this chat and aborts `signal`.
            this.marketingOs.accessRefused(generation, 403, event.code);
            return 'streamed';
          }
          if (event.type === MARKETING_OS_AG_UI_EVENTS.messagesSnapshot && Array.isArray(event.messages)) sawSnapshot = true;
          this.apply(event);
        }
        if (done) break;
      }
    } catch {
      // A broken stream shows as a transcript that is not settled.
    } finally {
      void reader.cancel().catch(() => undefined);
    }
    if (signal.aborted) return 'streamed';
    // Neither an optimistic row nor the offline history fallback proves what happened to a lost send.
    if (this.pendingSend && !sawSnapshot) this.transcriptState.update((state) => ({ ...state, settled: false }));
    if (this.transcriptState().settled) this.finish();
    this.marketingOs.checkAccess();
    return 'streamed';
  }

  private apply(event: MarketingOsAgUiEvent): void {
    this.transcriptState.update((state) => reduceMarketingOsEvent(state, event));
    if (event.type === MARKETING_OS_AG_UI_EVENTS.runStarted) this.status.set('running');
    // A step can ask for approval while the reply is still being written.
    if (event.type === MARKETING_OS_AG_UI_EVENTS.toolResult) void this.loadApprovals();
  }

  private finish(): void {
    const pending = this.pendingSend;
    this.pendingSend = null;
    if (pending && !this.hasUserMessage(pending.messageId)) {
      this.returnMessage(pending.content, pending.eventId);
      this.failure.set({ code: 'NOT_SENT', message: 'Your message wasn’t sent. Check your connection and send it again.', status: 0 });
    }
    this.status.set('idle');
    this.stopping.set(false);
    void this.loadApprovals();
  }

  private clearHistory(): void {
    this.historyRequest++;
    this.conversations.set([]);
    this.historyCursor.set(null);
    this.historyLoading.set(false);
    this.historyFailed.set(false);
  }

  private async loadConversations(cursor: string | null = null): Promise<void> {
    const botId = this.botId();
    if (!botId) return;
    const generation = this.marketingOs.generation();
    const request = ++this.historyRequest;
    // A person can switch projects or leave and reopen the same Bot before a page returns.
    const current = () => !this.isOver(generation) && botId === this.botId() && request === this.historyRequest;
    this.historyLoading.set(true);
    this.historyFailed.set(false);
    try {
      const { conversations, nextCursor } = await firstValueFrom(
        this.marketingOs.get<MarketingOsConversationsResponse>('/chat/conversations', { botId, ...(cursor && { cursor }) })
      );
      if (!current()) return;
      const rows = new Map((cursor ? this.conversations() : []).map((item) => [item.threadId, item]));
      for (const item of conversations) {
        if (!item.group && item.botIds.length === 1 && item.botIds[0] === botId) rows.set(item.threadId, item);
      }
      this.conversations.set([...rows.values()]);
      this.historyCursor.set(nextCursor && nextCursor !== cursor ? nextCursor : null);
    } catch {
      if (current()) this.historyFailed.set(true);
    } finally {
      if (current()) this.historyLoading.set(false);
    }
  }

  /** Where messages go is a setting of the foundation, so any thread's answer holds for the whole chat. */
  private async loadDisclosure(threadId: string): Promise<void> {
    const generation = this.marketingOs.generation();
    try {
      const { outside } = await firstValueFrom(this.marketingOs.get<MarketingOsChatDisclosure>('/chat/disclosure', { threadId }));
      if (!this.isOver(generation)) this.outside.set(outside === true);
    } catch {
      // Unknown stays unknown, and the service refuses a message that needed the notice.
    }
  }

  private async loadApprovals(): Promise<void> {
    const threadId = this.threadId();
    if (!threadId || !marketingOsHasApprovals(this.marketingOs.session())) return;
    const generation = this.marketingOs.generation();
    this.marketingOs.loadApprovals();
    try {
      const approvals = await firstValueFrom(this.marketingOs.getThreadApprovals(threadId));
      if (!this.isOver(generation) && threadId === this.threadId()) this.pendingApprovals.set(approvals.filter((item) => item.status === 'pending'));
    } catch {
      // The Inbox shows its own error.
    }
  }

  private receivedLength(): number {
    return this.transcriptState().entries.reduce((sum, entry) => {
      if (entry.kind === 'message') return sum + entry.text.length + 1;
      return sum + (entry.kind === 'tool' ? entry.call.args.length + (entry.call.result?.length ?? 0) + 1 : 1);
    }, 0);
  }

  private hasUserMessage(messageId: string): boolean {
    return this.transcriptState().entries.some((entry) => entry.kind === 'message' && entry.role === 'user' && entry.id === messageId);
  }

  private wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const done = (): void => {
        clearTimeout(timer);
        signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      signal.addEventListener('abort', done, { once: true });
    });
  }
}
