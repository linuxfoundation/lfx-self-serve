// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MarketingOsAgUiEvent, MarketingOsFailure, MarketingOsSession } from '@lfx-one/shared/interfaces';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MarketingOsChatService } from './marketing-os-chat.service';
import { MarketingOsService } from './marketing-os.service';

describe('MarketingOsChatService', () => {
  const session = signal<Partial<MarketingOsSession> | null>({ features: { approvals: true } });
  const generation = signal(1);
  const ended$ = new Subject<void>();
  let outside: boolean;
  let approvals: { id: string; status: string }[];
  let get: ReturnType<typeof vi.fn>;
  let post: ReturnType<typeof vi.fn>;
  let accessRefused: ReturnType<typeof vi.fn>;
  let checkAccess: ReturnType<typeof vi.fn>;
  let loadApprovals: ReturnType<typeof vi.fn>;
  let getThreadApprovals: ReturnType<typeof vi.fn>;
  let fetchMock: ReturnType<typeof vi.fn>;
  let chat: MarketingOsChatService;
  const getBrandBook = vi.fn();
  const generateFromWebsite = vi.fn();
  const saveDraft = vi.fn();

  const stream = (...events: MarketingOsAgUiEvent[]) =>
    new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
  const reply = (text: string): MarketingOsAgUiEvent[] => [
    { type: 'RUN_STARTED', threadId: 'thread-1', runId: 'run-1' },
    { type: 'TEXT_MESSAGE_START', messageId: 'answer', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'answer', delta: text },
    { type: 'TEXT_MESSAGE_END', messageId: 'answer' },
    { type: 'RUN_FINISHED', threadId: 'thread-1', runId: 'run-1' },
  ];
  const refused = (status: number, code: string) => new Response(JSON.stringify({ code }), { status });
  const texts = () => chat.transcript().entries.map((entry) => (entry.kind === 'message' ? `${entry.role}: ${entry.text}` : entry.kind));
  const call = (at: number) => ({ url: fetchMock.mock.calls[at][0] as string, body: JSON.parse(fetchMock.mock.calls[at][1].body as string) });

  beforeEach(async () => {
    outside = false;
    approvals = [];
    get = vi.fn((path: string): Observable<unknown> => {
      if (path === '/chat/info') return of({ agents: { cmo: { name: 'CMO' }, writer: { name: 'Writer', description: 'Writes' } } });
      if (path === '/chat/disclosure') return of({ outside });
      if (path === '/chat/conversations') return of({ conversations: [] });
      return of({ messages: [{ id: 'saved', role: 'assistant', content: 'Saved reply' }] });
    });
    post = vi.fn((path: string): Observable<unknown> => (path === '/chat/threads' ? of({ threadId: 'thread-1' }) : of({ stopped: true })));
    accessRefused = vi.fn();
    checkAccess = vi.fn();
    session.set({ features: { approvals: true } });
    loadApprovals = vi.fn();
    getThreadApprovals = vi.fn(() => of(approvals));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MarketingOsService,
          useValue: {
            session,
            getBrandBook,
            generateFromWebsite,
            saveDraft,
            get,
            post,
            generation,
            ended$,
            accessRefused,
            checkAccess,
            loadApprovals,
            getThreadApprovals,
            streamTarget: (path: string) => ({ url: path, headers: { 'MOS-Account': 'grant-1' } }),
            failure: (_error: unknown, message: string): MarketingOsFailure => ({ code: 'UNKNOWN', message, status: 0 }),
            failureFrom: (status: number, body: { code: string } | null, message: string): MarketingOsFailure => ({
              code: body?.code ?? 'UNKNOWN',
              message,
              status,
            }),
          },
        },
      ],
    });
    chat = TestBed.inject(MarketingOsChatService);
    await chat.loadBots();
    await vi.waitFor(() => expect(chat.outside()).toBe(false));
  });

  afterEach(() => {
    chat.reset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('selects the first Bot and gets one thread ahead of the first message', () => {
    expect(chat.botId()).toBe('cmo');
    chat.selectBot('writer');
    expect(post).toHaveBeenCalledTimes(1);
    expect(chat.threadId()).toBeNull();
  });

  it('appends older single-agent chats once, keeping the cursor available after an error', async () => {
    const recent = { threadId: 'recent', botIds: ['writer'] };
    get.mockReturnValueOnce(of({ conversations: [recent], nextCursor: 'older' }));
    chat.selectBot('writer');
    await vi.waitFor(() => expect(chat.historyCursor()).toBe('older'));
    get.mockReturnValueOnce(throwError(() => new Error('offline')));
    await chat.loadMoreConversations();
    expect(chat.historyFailed()).toBe(true);
    expect(chat.conversations()).toEqual([recent]);
    const page = new Subject<unknown>();
    get.mockReturnValueOnce(page);
    const loading = chat.loadMoreConversations();
    await chat.loadMoreConversations();
    expect(chat.historyLoading()).toBe(true);
    expect(get).toHaveBeenLastCalledWith('/chat/conversations', { botId: 'writer', cursor: 'older' });
    const older = { threadId: 'old', botIds: ['writer'] };
    page.next({
      conversations: [recent, older, { threadId: 'group', botIds: ['writer'], group: true }, { threadId: 'other', botIds: ['cmo'] }],
      nextCursor: null,
    });
    await loading;
    expect(chat.conversations()).toEqual([recent, older]);
    expect(chat.historyCursor()).toBeNull();
    expect(chat.historyFailed()).toBe(false);
    expect(chat.historyLoading()).toBe(false);
  });

  it('discards an old History page when returning to the same agent after switching', async () => {
    get.mockReturnValueOnce(of({ conversations: [], nextCursor: 'older' }));
    chat.selectBot('writer');
    await vi.waitFor(() => expect(chat.historyCursor()).toBe('older'));
    const page = new Subject<unknown>();
    get.mockReturnValueOnce(page);
    const loading = chat.loadMoreConversations();
    chat.selectBot('cmo');
    chat.selectBot('writer');
    page.next({ conversations: [{ threadId: 'stale', botIds: ['writer'] }], nextCursor: 'stale' });
    await loading;
    expect(chat.conversations()).toEqual([]);
    expect(chat.historyCursor()).toBeNull();
    expect(chat.historyLoading()).toBe(false);
  });

  it('opens with the CMO Agent, or with the Brand Manager when that was asked for', async () => {
    const agents = { writer: { name: 'Writer' }, 'brand-manager': { name: 'Brand Manager' }, 'general-assistant': { name: 'CMO' } };
    get.mockImplementation((path: string) => of(path === '/chat/info' ? { agents } : { outside, conversations: [] }));
    chat.reset();
    await chat.loadBots();
    expect(chat.botId()).toBe('general-assistant');
    chat.chooseBrandManager();
    expect(chat.botId()).toBe('brand-manager');

    chat.reset();
    chat.chooseBrandManager();
    await chat.loadBots();
    expect(chat.botId()).toBe('brand-manager');

    chat.reset();
    chat.chooseBrandManager();
    chat.reset();
    await chat.loadBots();
    expect(chat.botId()).toBe('general-assistant');
  });

  describe('prepared Brand Book request', () => {
    const intent = { prompt: 'Build the brand book from https://www.example.org/', model: 'example/model', provider: 'openrouter', expectedCurrentId: null };
    const book = {
      current: null,
      revisions: [],
      canManage: true,
      canGenerateFromWebsite: true,
      draftModel: { models: ['example/model'], provider: 'openrouter' },
    };
    const result = { source: { text: 'Source' }, draft: { kit: {}, framework: {} } };
    beforeEach(() => {
      getBrandBook.mockReset().mockReturnValue(of(book));
      generateFromWebsite.mockReset().mockReturnValue(of(result));
      saveDraft.mockReset().mockReturnValue(of({ privateDraft: { id: 'draft' } }));
      chat.reset();
      get.mockImplementation((path: string) =>
        of(
          path === '/chat/info'
            ? { agents: { 'general-assistant': { name: 'CMO' }, 'brand-manager': { name: 'Brand Manager' } } }
            : { outside, conversations: [] }
        )
      );
      chat.prepareBrandBuild(intent);
      chat.chooseBrandManager();
    });
    it('uses only the edited website and notes, on Send, and saves privately once', async () => {
      await chat.loadBots();
      expect(chat.botId()).toBe('brand-manager');
      expect(chat.returnedText()).toBe(intent.prompt);
      expect(getBrandBook).not.toHaveBeenCalled();
      expect(generateFromWebsite).not.toHaveBeenCalled();
      const edited =
        'Build the brand book from https://new.example.org/, and use our existing messaging document below for the messaging framework (vision, mission, positioning, tagline and pillars).\n\n--- Messaging document ---\nOur new mission';
      await Promise.all([chat.send(edited), chat.send(edited)]);
      expect(generateFromWebsite).toHaveBeenCalledExactlyOnceWith({
        url: 'https://new.example.org/',
        notes: 'Our new mission',
        requestId: expect.any(String),
        generate: true,
        model: 'example/model',
      });
      expect(saveDraft).toHaveBeenCalledExactlyOnceWith({
        ...result,
        requestId: expect.any(String),
        previous: null,
        expectedCurrentId: null,
        origin: 'source',
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(chat.draftSaved()).toBe(true);
      expect(chat.status()).toBe('idle');
      chat.newChat();
      expect(chat.draftSaved()).toBe(false);
    });
    it('never puts a guide into a fallback Bot’s message box', async () => {
      get.mockImplementation((path: string) =>
        of(path === '/chat/info' ? { agents: { 'general-assistant': { name: 'CMO' } } } : { outside, conversations: [] })
      );
      await chat.loadBots();
      expect(chat.returnedText()).toBeNull();
      expect(chat.failure()?.code).toBe('NO_BRAND_MANAGER');
      expect(chat.brandBuild()).toBeNull();
    });
    it.each([
      { privateDraft: { id: 'mine' } },
      { revisions: [{ baseId: null }] },
      { current: { id: 'new' } },
      { canManage: false },
      { draftModel: { models: ['another'], provider: 'openrouter' } },
    ])('keeps the prompt on changed state %j', async (changed) => {
      await chat.loadBots();
      getBrandBook.mockReturnValue(of({ ...book, ...changed }));
      await chat.send(intent.prompt);
      expect(chat.returnedText()).toBe(intent.prompt);
      expect(chat.status()).toBe('idle');
      expect(generateFromWebsite).not.toHaveBeenCalled();
      expect(saveDraft).not.toHaveBeenCalled();
    });
    it('retries the same save without a second model request', async () => {
      await chat.loadBots();
      saveDraft.mockReturnValueOnce(throwError(() => new Error('Response lost')));
      await chat.send(intent.prompt);
      expect(chat.draftSaved()).toBe(false);
      await chat.send(intent.prompt);
      expect(generateFromWebsite).toHaveBeenCalledTimes(1);
      expect(saveDraft.mock.calls[1][0]).toEqual(saveDraft.mock.calls[0][0]);
      expect(chat.draftSaved()).toBe(true);
    });
    it('drops the prompt and abandons unsaved work on ending the session', async () => {
      await chat.loadBots();
      const response = new Subject();
      generateFromWebsite.mockReturnValue(response);
      const task = chat.send(intent.prompt);
      await vi.waitFor(() => expect(generateFromWebsite).toHaveBeenCalledTimes(1));
      ended$.next();
      response.next(result);
      await task;
      expect(chat.brandBuild()).toBeNull();
      expect(chat.returnedText()).toBeNull();
      expect(saveDraft).not.toHaveBeenCalled();
    });
  });

  it('sends a message in the thread the service issued and shows the reply', async () => {
    fetchMock.mockResolvedValue(stream(...reply('Hello')));
    await chat.send('  Hi  ');

    const { url, body } = call(0);
    expect(url).toBe('/chat/agent/cmo/run');
    expect(fetchMock.mock.calls[0][1].headers['MOS-Account']).toBe('grant-1');
    expect(body).toMatchObject({ threadId: 'thread-1', messages: [{ role: 'user', content: 'Hi' }], forwardedProps: { outsideShown: false } });
    expect(texts()).toEqual(['user: Hi', 'assistant: Hello']);
    expect(chat.status()).toBe('idle');
  });

  it('says the outside note was shown only when it was on screen', async () => {
    fetchMock.mockResolvedValueOnce(refused(409, 'CHAT_GOES_OUTSIDE')).mockResolvedValueOnce(stream(...reply('Hello')));
    await chat.send('Hi');
    expect(texts()).toEqual([]);
    expect(chat.returnedText()).toBe('Hi');
    expect(chat.outside()).toBe(true);

    await chat.send('Hi');
    expect(call(0).body.forwardedProps.outsideShown).toBe(false);
    expect(call(1).body.forwardedProps.outsideShown).toBe(true);
  });

  it('returns a lost send when only an older message has the same text', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Offline'))
      .mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'older', role: 'user', content: 'Hi' }] }));
    await chat.send('Hi');
    expect(chat.returnedText()).toBe('Hi');
    expect(chat.failure()?.code).toBe('NOT_SENT');
    expect(texts()).toEqual(['user: Hi']);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/chat/agent/cmo/run', '/chat/agent/cmo/connect']);
  });

  it('keeps a recovered send delivered even when a later message follows it', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Offline')).mockImplementationOnce(async () =>
      stream({
        type: 'MESSAGES_SNAPSHOT',
        messages: [call(0).body.messages[0], { id: 'later', role: 'user', content: 'Next' }],
      })
    );
    await chat.send('Hi');
    expect(texts()).toEqual(['user: Hi', 'user: Next']);
    expect(chat.returnedText()).toBeNull();
    expect(chat.failure()).toBeNull();
  });

  it.each(['trend', 'bars', 'table'])('keeps a structured %s through stream and reopen, then clears it on revocation', async (kind) => {
    const earlier = { start: '2026-10-19', end: '2026-11-01' };
    const measurements =
      kind === 'table'
        ? { rowLabel: 'Channel', rows: [{ id: 'a', name: 'Email', current: 0, previous: null }], previous: earlier }
        : { values: [0, null], previous: { ...earlier, values: [4, 5] } };
    const value = {
      status: 'ready',
      answer: 'Sample comparison',
      data: {
        kind,
        title: 'Sample summit',
        source: 'Sample records',
        asOf: '2026-11-16',
        period: { start: '2026-11-02', end: '2026-11-15' },
        unit: { one: 'registration', many: 'registrations' },
        coverage: 'partial',
        ...measurements,
      },
    };
    const saved = (figure: unknown) => stream({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', content: 'Stale answer', figure }] });
    fetchMock
      .mockResolvedValueOnce(
        stream(
          { type: 'RUN_STARTED', threadId: 'thread-1', runId: 'run-1' },
          { type: 'CUSTOM', name: 'lfx.chat-data', messageId: 'a', value },
          { type: 'RUN_FINISHED', threadId: 'thread-1', runId: 'run-1' }
        )
      )
      .mockResolvedValueOnce(saved(value))
      .mockResolvedValueOnce(saved({ status: 'revoked' }))
      .mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'a', role: 'assistant', content: 'Another project' }] }));
    await chat.send('Compare these records.');
    expect(chat.transcript().entries.at(-1)).toMatchObject({ id: 'a', text: value.answer, figure: value });
    chat.newChat();
    await chat.openThread('thread-1');
    expect(chat.transcript().entries).toMatchObject([{ id: 'a', text: value.answer, figure: value }]);
    chat.newChat();
    await chat.openThread('thread-1');
    expect(chat.transcript().entries).toEqual([{ id: 'a', kind: 'message', role: 'assistant', text: '', streaming: false, figure: { status: 'revoked' } }]);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/chat/agent/cmo/run', '/chat/agent/cmo/connect', '/chat/agent/cmo/connect']);
    ended$.next();
    expect(chat.transcript().entries).toEqual([]);
    await chat.loadBots();
    await chat.openThread('thread-2');
    expect(texts()).toEqual(['assistant: Another project']);
    expect(chat.transcript().entries[0]).not.toHaveProperty('figure');
  });

  it('follows a broken reply with connect and does not send the message again', async () => {
    fetchMock.mockResolvedValueOnce(stream(...reply('Hel').slice(0, 3))).mockImplementationOnce(async () =>
      stream(
        {
          type: 'MESSAGES_SNAPSHOT',
          messages: [call(0).body.messages[0], { id: 'answer', role: 'assistant', content: 'Hello' }],
        },
        { type: 'RUN_FINISHED', threadId: 'thread-1', runId: 'run-1' }
      )
    );
    await chat.send('Hi');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/chat/agent/cmo/run', '/chat/agent/cmo/connect']);
    expect(texts()).toEqual(['user: Hi', 'assistant: Hello']);
    expect(chat.returnedText()).toBeNull();
    expect(chat.failure()).toBeNull();
  });

  it('gives up after a few tries, reads the saved messages for this Bot, and offers to reconnect', async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const opened = chat.openThread('thread-9');
    await vi.runAllTimersAsync();
    await opened;
    expect(chat.status()).toBe('disconnected');
    expect(chat.failure()?.message).toContain('The reply is still saved.');
    expect(get).toHaveBeenCalledWith('/chat/threads/thread-9/messages', { agentId: 'cmo' });
    expect(texts()).toEqual(['assistant: Saved reply']);
  });

  it('stops the run on screen by its ID', async () => {
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const encode = (event: MarketingOsAgUiEvent) => new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`);
    fetchMock.mockResolvedValue(new Response(new ReadableStream<Uint8Array>({ start: (value) => void (controller = value) })));
    const sent = chat.send('Hi');
    await vi.waitFor(() => expect(controller).toBeDefined());
    controller.enqueue(encode(reply('')[0]));
    await vi.waitFor(() => expect(chat.status()).toBe('running'));

    await chat.stop();
    expect(post).toHaveBeenCalledWith('/chat/agent/cmo/stop/thread-1', { runId: 'run-1' });
    controller.enqueue(encode(reply('')[4]));
    controller.close();
    await sent;
    expect(chat.status()).toBe('idle');
  });

  it('ignores a reply that arrives after the person moved to another chat', async () => {
    let answer!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    const sent = chat.send('Hi');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    chat.newChat();
    answer(stream(...reply('Late')));
    await sent;
    expect(texts()).toEqual([]);
    expect(chat.threadId()).toBeNull();
  });

  it('shows the approvals this conversation waits for', async () => {
    approvals = [
      { id: '1', status: 'pending' },
      { id: '2', status: 'done' },
    ];
    fetchMock.mockResolvedValue(stream(...reply('Done')));
    await chat.send('Publish it');
    await vi.waitFor(() => expect(chat.pendingApprovals().map(({ id }) => id)).toEqual(['1']));
  });

  it.each([
    ['false', { approvals: false }],
    ['missing', { brand: true }],
  ])('never asks for approvals when the feature is %s', async (_name, features) => {
    session.set({ features });
    fetchMock.mockResolvedValue(stream(...reply('Done')));
    await chat.send('Publish it');
    expect(chat.status()).toBe('idle');
    expect(loadApprovals).not.toHaveBeenCalled();
    expect(getThreadApprovals).not.toHaveBeenCalled();
  });

  it('reports a refused stream with the session it belonged to', async () => {
    fetchMock.mockResolvedValue(refused(403, 'ACCOUNT_CHANGED'));
    await chat.send('Hi');
    expect(accessRefused).toHaveBeenCalledExactlyOnceWith(1, 403, 'ACCOUNT_CHANGED');
  });

  it('reports lost access inside a stream, and draws nothing that follows it', async () => {
    accessRefused.mockImplementation(() => ended$.next());
    fetchMock.mockResolvedValue(
      stream(...reply('Private').slice(0, 3), { type: 'RUN_ERROR', code: 'ACCESS_ENDED', message: 'Ended' }, { type: 'TEXT_MESSAGE_START', messageId: 'more' })
    );
    await chat.send('Hi');
    expect(accessRefused).toHaveBeenCalledExactlyOnceWith(1, 403, 'ACCESS_ENDED');
    expect(chat.transcript().entries).toEqual([]);
    expect(chat.bots()).toBeNull();
    expect(chat.threadId()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the chat when a run fails for another reason', async () => {
    fetchMock.mockResolvedValue(stream({ type: 'RUN_ERROR', code: 'MODEL_FAILED', message: 'The model failed.' }));
    await chat.send('Hi');
    expect(accessRefused).not.toHaveBeenCalled();
    expect(chat.transcript().error?.message).toBe('The model failed.');
  });

  it('checks the access whenever a stream ends or breaks', async () => {
    fetchMock.mockResolvedValue(stream(...reply('Hello')));
    await chat.send('Hi');
    expect(checkAccess).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    checkAccess.mockClear();
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const opened = chat.openThread('thread-9');
    await vi.runAllTimersAsync();
    await opened;
    expect(checkAccess).toHaveBeenCalledTimes(4);
  });

  it('returns the message when no thread could be started', async () => {
    chat.reset();
    post.mockReturnValue(throwError(() => new Error('down')));
    await chat.loadBots();
    await chat.send('Hi');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(chat.returnedText()).toBe('Hi');
    expect(chat.status()).toBe('idle');
  });

  it('returns the event ID with an unsent question after thread creation fails or the briefing is refused', async () => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    session.set({ role: 'admin', features: { journeys: true, askPane: true } });
    chat.reset();
    post.mockReturnValueOnce(throwError(() => new Error('down'))).mockReturnValueOnce(throwError(() => new Error('down')));
    chat.selectBot('general-assistant');
    chat.outside.set(false);
    await chat.send('Progress?', id);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(chat.returnedText()).toBe('Progress?');
    expect(chat.returnedEventId()).toBe(id);
    fetchMock.mockResolvedValueOnce(refused(409, 'PAGE_NOT_AVAILABLE'));
    await chat.send('Progress?', id);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(chat.returnedText()).toBe('Progress?');
    expect(chat.returnedEventId()).toBe(id);
    fetchMock.mockResolvedValueOnce(stream(...reply('Confirmed')));
    await chat.send('Progress?', id);
    expect(call(1).body.forwardedProps.page.id).toBe(id);
    expect(chat.returnedEventId()).toBeNull();
    expect(chat.returnedText()).toBeNull();
  });

  it('returns the event with a lost question when only an older identical question was saved', async () => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    session.set({ role: 'admin', features: { journeys: true, askPane: true } });
    chat.selectBot('general-assistant');
    chat.outside.set(false);
    fetchMock
      .mockRejectedValueOnce(new TypeError('Offline'))
      .mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'older', role: 'user', content: 'Progress?' }] }));

    await chat.send('Progress?', id);

    expect(call(0).body.forwardedProps.page.id).toBe(id);
    expect(chat.failure()?.code).toBe('NOT_SENT');
    expect(chat.returnedText()).toBe('Progress?');
    expect(chat.returnedEventId()).toBe(id);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(['empty', 'broken'])('recovers an unconfirmed event question without posting twice (%s response body)', async (kind) => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    session.set({ role: 'admin', features: { journeys: true, askPane: true } });
    chat.selectBot('general-assistant');
    chat.outside.set(false);
    const interrupted = new ReadableStream<Uint8Array>({ start: (controller) => controller.error(new TypeError('Disconnected')) });
    fetchMock
      .mockResolvedValueOnce(kind === 'empty' ? stream() : new Response(interrupted))
      .mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'older', role: 'user', content: 'Progress?' }] }));
    await chat.send('Progress?', id);
    expect(chat.failure()?.code).toBe('NOT_SENT');
    expect(chat.returnedText()).toBe('Progress?');
    expect(chat.returnedEventId()).toBe(id);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/chat/agent/general-assistant/run', '/chat/agent/general-assistant/connect']);
  });

  it('keeps an interrupted question delivered when the saved snapshot confirms its ID', async () => {
    fetchMock.mockResolvedValueOnce(stream()).mockImplementationOnce(async () => stream({ type: 'MESSAGES_SNAPSHOT', messages: [call(0).body.messages[0]] }));
    await chat.send('Hi');
    expect(texts()).toEqual(['user: Hi']);
    expect(chat.returnedText()).toBeNull();
    expect(chat.failure()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  describe('manual recovery after a lost send', () => {
    const eventId = '00e33680-64b5-4d00-9842-adec74197e91';

    beforeEach(async () => {
      vi.useFakeTimers();
      session.set({ role: 'admin', features: { journeys: true, askPane: true } });
      chat.selectBot('general-assistant');
      chat.outside.set(false);
      fetchMock.mockRejectedValue(new TypeError('offline'));
      const sending = chat.send('Progress?', eventId);
      await vi.runAllTimersAsync();
      await sending;
      expect(chat.status()).toBe('disconnected');
      expect(chat.failure()?.message).toContain('Reconnect to check whether your message was sent.');
      expect(chat.returnedText()).toBeNull();
      expect(chat.returnedEventId()).toBeNull();
      expect(call(0).body.forwardedProps.page.id).toBe(eventId);
    });

    afterEach(() => {
      expect(fetchMock.mock.calls.filter(([url]) => url.endsWith('/run'))).toHaveLength(1);
    });

    it('keeps the question through another failed reconnect and returns it once when its ID is missing', async () => {
      const reconnecting = chat.reconnect();
      await vi.runAllTimersAsync();
      await reconnecting;
      expect(chat.status()).toBe('disconnected');
      expect(chat.returnedText()).toBeNull();
      expect(chat.returnedEventId()).toBeNull();

      fetchMock.mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'older', role: 'user', content: 'Progress?' }] }));
      await chat.reconnect();
      expect(chat.status()).toBe('idle');
      expect(chat.failure()?.code).toBe('NOT_SENT');
      expect(chat.returnedText()).toBe('Progress?');
      expect(chat.returnedEventId()).toBe(eventId);
      expect(texts()).toEqual(['user: Progress?']);
    });

    it('waits for saved history when a reconnect ends without a snapshot', async () => {
      fetchMock.mockResolvedValueOnce(stream({ type: 'RUN_ERROR', code: 'UNAVAILABLE', message: 'Try again' }));
      const reconnecting = chat.reconnect();
      await vi.runAllTimersAsync();
      await reconnecting;
      expect(chat.status()).toBe('disconnected');
      expect(chat.returnedText()).toBeNull();
      fetchMock.mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [] }));
      await chat.reconnect();
      expect(chat.returnedText()).toBe('Progress?');
      expect(chat.returnedEventId()).toBe(eventId);
    });

    it('leaves a delivered question in history when the original ID is present before a later turn', async () => {
      fetchMock.mockResolvedValueOnce(
        stream({ type: 'MESSAGES_SNAPSHOT', messages: [call(0).body.messages[0], { id: 'next', role: 'user', content: 'Next' }] })
      );
      await chat.reconnect();
      expect(chat.status()).toBe('idle');
      expect(chat.failure()).toBeNull();
      expect(chat.returnedText()).toBeNull();
      expect(chat.returnedEventId()).toBeNull();
      expect(texts()).toEqual(['user: Progress?', 'user: Next']);
    });

    it('rechecks event access before returning the question', async () => {
      session.set({ features: { journeys: false } });
      fetchMock.mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [] }));
      await chat.reconnect();
      expect(chat.returnedText()).toBe('Progress?');
      expect(chat.returnedEventId()).toBeNull();
    });

    it.each(['thread', 'session'])('forgets the pending question on a %s change', async (change) => {
      if (change === 'session') {
        ended$.next();
        await chat.loadBots();
        chat.selectBot('general-assistant');
      }
      fetchMock.mockResolvedValueOnce(stream({ type: 'MESSAGES_SNAPSHOT', messages: [] }));
      await chat.openThread(change === 'session' ? 'thread-1' : 'thread-2');
      expect(chat.status()).toBe('idle');
      expect(chat.failure()).toBeNull();
      expect(chat.returnedText()).toBeNull();
      expect(chat.returnedEventId()).toBeNull();
    });
  });

  it('discards a returned event when leaving its conversation', () => {
    chat.returnedEventId.set('00e33680-64b5-4d00-9842-adec74197e91');
    chat.newChat();
    expect(chat.returnedEventId()).toBeNull();
  });

  it('forwards only the selected event ID and briefing scope to the CMO Agent for a single question', async () => {
    const id = '00e33680-64b5-4d00-9842-adec74197e91';
    const agents = { 'general-assistant': { name: 'CMO' } };
    session.set({ role: 'admin', features: { journeys: true, askPane: true } });
    get.mockImplementation((path: string) => of(path === '/chat/info' ? { agents } : { outside: true, conversations: [] }));
    chat.reset();
    await chat.loadBots();
    await vi.waitFor(() => expect(chat.outside()).toBe(true));
    fetchMock.mockResolvedValueOnce(stream(...reply('Hello'))).mockResolvedValueOnce(stream(...reply('Next')));
    await chat.send('Progress?', id);
    expect(call(0).body.forwardedProps).toEqual({
      outsideShown: true,
      filesOutside: { message: false, chat: false },
      page: { kind: 'initiative-event', id, section: 'briefing' },
    });
    await chat.send('Next question');
    expect(call(1).body.forwardedProps.page).toBeUndefined();
    session.set({ role: 'viewer', features: { journeys: true, askPane: true } });
    await chat.send('Another event?', id);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(chat.returnedText()).toBe('Another event?');
    expect(chat.returnedEventId()).toBeNull();
  });
});

describe('MarketingOsChatService between two foundations with the same Bots', () => {
  const at = (project: string) => `/api/marketing-os/projects/${project}`;
  let http: HttpTestingController;
  let marketingOs: MarketingOsService;
  let chat: MarketingOsChatService;

  const open = (project: string) => {
    marketingOs.open(project);
    http.expectOne(`${at(project)}/session`).flush({ foundation: { id: project } }, { headers: { 'MOS-Account': `grant-${project}` } });
  };
  /** Answers the Bots, then returns what the chat asks for because of them. */
  const start = async (project: string) => {
    void chat.loadBots();
    http.expectOne(`${at(project)}/chat/info`).flush({ agents: { 'general-assistant': { name: `CMO of ${project}` } } });
    await vi.waitFor(() => expect(chat.botId()).toBe('general-assistant'));
    return {
      conversations: http.expectOne((request) => request.url === `${at(project)}/chat/conversations`),
      thread: http.expectOne(`${at(project)}/chat/threads`),
    };
  };
  const saved = (project: string) => ({ conversations: [{ threadId: `thread-${project}`, name: project, botIds: ['general-assistant'], summary: project }] });
  /** What a transport that ignores a cancelled request would do. */
  const deliverLate = (request: TestRequest, body: object) => {
    if (!request.cancelled) request.flush(body);
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    marketingOs = TestBed.inject(MarketingOsService);
    chat = TestBed.inject(MarketingOsChatService);
  });

  afterEach(() => {
    marketingOs.close();
    vi.unstubAllGlobals();
  });

  it('never shows the conversations of one under the other', async () => {
    open('tlf');
    const first = await start('tlf');
    open('pytorch');
    expect(first.conversations.cancelled).toBe(true);
    expect(first.thread.cancelled).toBe(true);

    const second = await start('pytorch');
    second.conversations.flush(saved('pytorch'));
    await vi.waitFor(() => expect(chat.conversations().map((item) => item.name)).toEqual(['pytorch']));
    deliverLate(first.conversations, saved('tlf'));
    deliverLate(first.thread, { threadId: 'thread-tlf' });
    await settle();
    expect(chat.conversations().map((item) => item.name)).toEqual(['pytorch']);
  });

  it('discards an answer that arrived just before the switch and was not handled yet', async () => {
    open('tlf');
    const first = await start('tlf');
    first.conversations.flush(saved('tlf'));
    first.thread.flush({ threadId: 'thread-tlf' });
    // No await in between: both answers wait in the microtask queue while the project changes.
    open('pytorch');
    void chat.loadBots();
    await settle();
    expect(chat.conversations()).toEqual([]);
    http.expectNone((request) => request.url.endsWith('/chat/disclosure'));
  });

  it('aborts the reply of one, and draws nothing of it under the other', async () => {
    open('tlf');
    const first = await start('tlf');
    first.thread.flush({ threadId: 'thread-tlf' });
    let answer!: (response: Response) => void;
    const fetchMock = vi.mocked(fetch).mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
    const sent = chat.send('Private question');
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());

    open('pytorch');
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal?.aborted).toBe(true);
    answer(new Response('{"code":"ACCESS_ENDED"}', { status: 403 }));
    await sent;
    expect(marketingOs.status()).toBe('ready');
    expect(chat.transcript().entries).toEqual([]);
    expect(chat.returnedText()).toBeNull();
  });

  it('clears the whole chat when membership ends', async () => {
    open('tlf');
    const first = await start('tlf');
    first.conversations.flush(saved('tlf'));
    await vi.waitFor(() => expect(chat.conversations()).toHaveLength(1));
    marketingOs.loadApprovals();
    http.expectOne(`${at('tlf')}/approvals`).flush({ code: 'MEMBERSHIP_REQUIRED' }, { status: 403, statusText: 'x' });
    expect(marketingOs.status()).toBe('denied');
    expect(chat.conversations()).toEqual([]);
    expect(chat.bots()).toBeNull();
    expect(chat.botId()).toBeNull();
  });
});
