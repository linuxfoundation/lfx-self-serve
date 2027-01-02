// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { MarketingOsStreamOutcome } from '@lfx-one/shared/interfaces';
import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { closeMarketingOsStreams, relayMarketingOsStream } from './marketing-os-sse.helper';

type Upstream = ReadableStreamDefaultController<Uint8Array>;

/** A real HTTP server, because headers, broken connections and backpressure are what is being tested. */
describe('relayMarketingOsStream', () => {
  let server: Server | undefined;

  async function serve(open: (signal: AbortSignal) => Promise<Response>, timeoutMs?: number) {
    const app = express();
    const outcome = new Promise<MarketingOsStreamOutcome | Error>((resolve) => {
      app.post('/', (req, res, next) => {
        relayMarketingOsStream(req, res, open, timeoutMs).then(resolve, (error: Error) => {
          resolve(error);
          next(error);
        });
      });
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express tells error handlers apart by their four parameters
      app.use((error: { statusCode?: number; code?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        res.status(error.statusCode ?? 500).json({ code: error.code });
      });
    });
    server = createServer(app);
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, outcome };
  }

  function upstream(): { response: Response; controller: Upstream; cancelled: ReturnType<typeof vi.fn> } {
    let controller!: Upstream;
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({ start: (value) => void (controller = value), cancel: cancelled });
    return { response: new Response(body), controller, cancelled };
  }

  const bytes = (text: string) => new TextEncoder().encode(text);

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    server = undefined;
  });

  it('sends the stream headers and passes each piece on at once, heartbeats included', async () => {
    const { response, controller } = upstream();
    const { url, outcome } = await serve(async () => response);
    const answer = await fetch(url, { method: 'POST' });

    expect(answer.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(answer.headers.get('content-encoding')).toBe('identity');
    expect(answer.headers.get('x-accel-buffering')).toBe('no');
    expect(answer.headers.get('cache-control')).toBe('private, no-store, no-transform');

    const reader = answer.body!.getReader();
    for (const piece of [': beat\n\n', 'data: {"type":"RUN_FIN', 'ISHED"}\n\n']) {
      controller.enqueue(bytes(piece));
      expect(new TextDecoder().decode((await reader.read()).value)).toBe(piece);
    }
    controller.close();
    expect((await reader.read()).done).toBe(true);
    expect(await outcome).toBe('completed');
  });

  it('breaks the connection when the service breaks, adding nothing', async () => {
    const { response, controller } = upstream();
    const { url, outcome } = await serve(async () => response);
    const reader = (await fetch(url, { method: 'POST' })).body!.getReader();
    controller.enqueue(bytes('data: 1\n\n'));
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('data: 1\n\n');
    controller.error(new Error('socket hang up'));
    await expect(reader.read()).rejects.toThrow();
    expect(await outcome).toBe('broken');
  });

  it('cancels the upstream read when the browser leaves', async () => {
    const { response, controller, cancelled } = upstream();
    let signal: AbortSignal | undefined;
    const { url, outcome } = await serve(async (given) => {
      signal = given;
      return response;
    });
    const page = new AbortController();
    const reader = (await fetch(url, { method: 'POST', signal: page.signal })).body!.getReader();
    controller.enqueue(bytes('data: 1\n\n'));
    await reader.read();
    page.abort();
    expect(await outcome).toBe('client_closed');
    expect(signal?.aborted).toBe(true);
    expect(cancelled).toHaveBeenCalled();
  });

  it('breaks a stream that outlasts the limit', async () => {
    const { response, cancelled } = upstream();
    const { url, outcome } = await serve(async () => response, 60);
    const reader = (await fetch(url, { method: 'POST' })).body!.getReader();
    await expect(reader.read()).rejects.toThrow();
    expect(await outcome).toBe('timed_out');
    expect(cancelled).toHaveBeenCalled();
  });

  it('answers 504 when the service never starts the stream', async () => {
    const { url } = await serve((signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))), 60);
    const answer = await fetch(url, { method: 'POST' });
    expect(answer.status).toBe(504);
    expect(await answer.json()).toEqual({ code: 'UPSTREAM_TIMEOUT' });
  });

  it('leaves a refusal before the stream to the error handler', async () => {
    const refusal = Object.assign(new Error('busy'), { statusCode: 409, code: 'THREAD_ALREADY_RUNNING' });
    const open = vi.fn().mockRejectedValue(refusal);
    const { url } = await serve(open);
    const answer = await fetch(url, { method: 'POST' });
    expect(answer.status).toBe(409);
    expect(answer.headers.get('content-type')).toContain('application/json');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('breaks open streams at shutdown, so the page rejoins elsewhere', async () => {
    const { response } = upstream();
    const { url, outcome } = await serve(async () => response);
    const reader = (await fetch(url, { method: 'POST' })).body!.getReader();
    closeMarketingOsStreams();
    await expect(reader.read()).rejects.toThrow();
    expect(await outcome).toBe('shutdown');
  });

  it('stops reading from the service while the browser is not reading', async () => {
    const piece = new Uint8Array(1024 * 1024);
    let pulled = 0;
    const total = 200;
    const body = new ReadableStream<Uint8Array>(
      {
        pull: (controller) => {
          pulled += 1;
          controller.enqueue(piece);
          if (pulled === total) controller.close();
        },
      },
      { highWaterMark: 0 }
    );
    const { url, outcome } = await serve(async () => new Response(body));
    const reader = (await fetch(url, { method: 'POST' })).body!.getReader();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(pulled).toBeLessThan(total);

    let received = 0;
    for (let next = await reader.read(); !next.done; next = await reader.read()) received += next.value.byteLength;
    expect(received).toBe(total * piece.byteLength);
    expect(await outcome).toBe('completed');
  });
});
