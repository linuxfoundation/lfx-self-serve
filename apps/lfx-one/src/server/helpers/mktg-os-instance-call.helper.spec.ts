// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { postMktgOsInstanceTicket, readBoundedBody } from './mktg-os-instance-call.helper';

const INSTANCE_URL = 'https://aaif.marketing.example.org/api/auth/embed/check-access';

/** A body served `chunk` bytes at a time, up to `chunks` times (bounded so a broken byte cap fails fast instead of spinning). */
function trackedBody(chunk: number, chunks = 200): { stream: ReadableStream<Uint8Array>; pulled: () => number; cancelled: () => boolean } {
  let pulled = 0;
  let served = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (served >= chunks) {
        controller.close();
        return;
      }
      served += 1;
      pulled += chunk;
      controller.enqueue(new TextEncoder().encode('a'.repeat(chunk)));
    },
    cancel() {
      cancelled = true;
    },
  });
  return { stream, pulled: () => pulled, cancelled: () => cancelled };
}

describe('readBoundedBody', () => {
  it('reads a body at or under the cap whole', async () => {
    await expect(readBoundedBody(new Response('{"status":"active"}'), 19)).resolves.toBe('{"status":"active"}');
    await expect(readBoundedBody(new Response(trackedBody(10, 3).stream), 30)).resolves.toBe('a'.repeat(30));
  });

  it('reads an empty or missing body as no text', async () => {
    await expect(readBoundedBody(new Response(null, { status: 204 }), 10)).resolves.toBe('');
    await expect(readBoundedBody(new Response(''), 10)).resolves.toBe('');
  });

  it('counts bytes, not characters', async () => {
    // Four characters, eight bytes.
    await expect(readBoundedBody(new Response('éééé'), 7)).resolves.toBeNull();
    await expect(readBoundedBody(new Response('éééé'), 8)).resolves.toBe('éééé');
  });

  it('refuses a body whose declared length is over the cap before reading any of it', async () => {
    const body = trackedBody(1);
    const response = new Response(body.stream, { headers: { 'content-length': '11' } });

    await expect(readBoundedBody(response, 10)).resolves.toBeNull();
    expect(body.cancelled()).toBe(true);
    expect(body.pulled()).toBeLessThanOrEqual(1);
  });

  it('stops an oversized streamed body as soon as it passes the cap, whatever length it declares, and cancels the rest', async () => {
    const body = trackedBody(100, 100);
    const response = new Response(body.stream, { headers: { 'content-length': '5' } });

    await expect(readBoundedBody(response, 1_000)).resolves.toBeNull();
    expect(body.cancelled()).toBe(true);
    expect(body.pulled()).toBeLessThanOrEqual(1_000 + 3 * 100);
  });

  it('throws when the body fails part way', async () => {
    const failing = new ReadableStream<Uint8Array>({ pull: (controller) => controller.error(new Error('socket hang up')) });
    await expect(readBoundedBody(new Response(failing), 10)).rejects.toThrow('socket hang up');
  });
});

describe('postMktgOsInstanceTicket', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('posts the ticket and nothing else, never following a redirect, within the timeout', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue(new Response('{"status":"none"}', { status: 200 }));

    await expect(postMktgOsInstanceTicket(INSTANCE_URL, 'a.b.c', { timeoutMs: 1_234, maxBytes: 100 })).resolves.toEqual({
      outcome: 'answered',
      status: 200,
      body: '{"status":"none"}',
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(INSTANCE_URL);
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error', body: '{"ticket":"a.b.c"}' });
    expect(timeout).toHaveBeenCalledWith(1_234);
  });

  it('answers with the status of a refusal, and its body', async () => {
    fetchMock.mockResolvedValue(new Response('{"code":"ticket-refused"}', { status: 401 }));
    await expect(postMktgOsInstanceTicket(INSTANCE_URL, 't', { timeoutMs: 10, maxBytes: 100 })).resolves.toEqual({
      outcome: 'answered',
      status: 401,
      body: '{"code":"ticket-refused"}',
    });
  });

  it('says the answer was oversized, with its status and no body, when it is over the cap', async () => {
    fetchMock.mockResolvedValue(new Response(`{"status":"active"}${' '.repeat(200)}`, { status: 200 }));
    await expect(postMktgOsInstanceTicket(INSTANCE_URL, 't', { timeoutMs: 10, maxBytes: 100 })).resolves.toEqual({
      outcome: 'oversized',
      status: 200,
      body: '',
    });
  });

  it.each([
    ['timeout', Object.assign(new Error('timed out'), { name: 'TimeoutError' })],
    ['timeout', Object.assign(new Error('aborted'), { name: 'AbortError' })],
    ['network', new TypeError('fetch failed')],
  ])('says %s, never throwing, when no answer comes', async (outcome, error) => {
    fetchMock.mockRejectedValue(error);
    await expect(postMktgOsInstanceTicket(INSTANCE_URL, 't', { timeoutMs: 10, maxBytes: 100 })).resolves.toEqual({ outcome, status: 0, body: '', error });
  });

  it('says network when the body fails part way', async () => {
    const failing = new ReadableStream<Uint8Array>({ pull: (controller) => controller.error(new Error('socket hang up')) });
    fetchMock.mockResolvedValue(new Response(failing, { status: 200 }));
    await expect(postMktgOsInstanceTicket(INSTANCE_URL, 't', { timeoutMs: 10, maxBytes: 100 })).resolves.toMatchObject({
      outcome: 'network',
      status: 0,
      body: '',
    });
  });
});
