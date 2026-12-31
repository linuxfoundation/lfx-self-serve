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

  it('follows a broken reply with connect and does not send the message again', async () => {
    fetchMock.mockResolvedValueOnce(stream(...reply('Hel').slice(0, 3))).mockResolvedValueOnce(
      stream(
        {
          type: 'MESSAGES_SNAPSHOT',
          messages: [
            { id: 'u', role: 'user', content: 'Hi' },
            { id: 'answer', role: 'assistant', content: 'Hello' },
          ],
        },
        { type: 'RUN_FINISHED', threadId: 'thread-1', runId: 'run-1' }
      )
    );
    await chat.send('Hi');
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/chat/agent/cmo/run', '/chat/agent/cmo/connect']);
    expect(texts()).toEqual(['user: Hi', 'assistant: Hello']);
  });

  it('gives up after a few tries, reads the saved messages for this Bot, and offers to reconnect', async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const opened = chat.openThread('thread-9');
    await vi.runAllTimersAsync();
    await opened;
    expect(chat.status()).toBe('disconnected');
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
