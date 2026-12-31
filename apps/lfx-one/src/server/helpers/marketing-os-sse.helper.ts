// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { once } from 'node:events';

import { MARKETING_OS_STREAM_TIMEOUT_MS } from '@lfx-one/shared/constants';
import type { FlushableResponse, MarketingOsStreamOutcome } from '@lfx-one/shared/interfaces';
import type { Request, Response as ExpressResponse } from 'express';

import { MicroserviceError } from '../errors';

/** Streams open now, so a shutdown can break them. The browser then rejoins through `connect` on another pod. */
const openStreams = new Set<AbortController>();

/** The reason given to a stream's signal when it is ended from here, as opposed to a network failure. */
class StreamEnd extends Error {
  public constructor(public readonly outcome: Exclude<MarketingOsStreamOutcome, 'completed' | 'broken'>) {
    super(outcome);
  }
}

export function closeMarketingOsStreams(): void {
  for (const controller of openStreams) controller.abort(new StreamEnd('shutdown'));
}

/**
 * Opens an upstream event stream and passes its bytes to the browser as they arrive, heartbeats included. Nothing is
 * parsed, joined or added.
 *
 * Before the headers are sent, a failure is thrown, so the caller can answer with an ordinary error. After that the
 * only honest report of a break is a broken connection: the socket is destroyed rather than ended, and the page rejoins
 * the reply with `connect`. Leaving the page cancels the upstream read, which does not stop the reply itself.
 *
 * @param open starts the upstream request with the signal it is given; it is called once and never retried
 */
export async function relayMarketingOsStream(
  req: Request,
  res: ExpressResponse,
  open: (signal: AbortSignal) => Promise<Response>,
  timeoutMs: number = MARKETING_OS_STREAM_TIMEOUT_MS
): Promise<MarketingOsStreamOutcome> {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => controller.abort(new StreamEnd('timed_out')), timeoutMs);
  const onClose = (): void => {
    if (!res.writableFinished) controller.abort(new StreamEnd('client_closed'));
  };
  res.once('close', onClose);
  openStreams.add(controller);

  let upstream: Response | undefined;
  try {
    // The browser may have left while the flag and the session were checked.
    if (res.destroyed) controller.abort(new StreamEnd('client_closed'));
    signal.throwIfAborted();
    upstream = await open(signal);
    signal.throwIfAborted();

    writeStreamHeaders(req, res);
    if (upstream.body) await pipe(upstream.body, res, signal);
    res.end();
    return 'completed';
  } catch (error) {
    const outcome = signal.reason instanceof StreamEnd ? signal.reason.outcome : 'broken';
    if (res.headersSent) {
      res.destroy();
      return outcome;
    }
    if (outcome === 'client_closed') return outcome;
    if (outcome === 'broken') throw error;
    throw new MicroserviceError(
      'Marketing OS stream did not start',
      outcome === 'timed_out' ? 504 : 503,
      outcome === 'timed_out' ? 'UPSTREAM_TIMEOUT' : 'SERVICE_UNAVAILABLE',
      {
        operation: 'marketing_os_stream',
        service: 'LFX_V2_MARKETING_OS_SERVICE',
      }
    );
  } finally {
    clearTimeout(timer);
    res.off('close', onClose);
    openStreams.delete(controller);
    // Covers an upstream that answered after the page had already gone.
    if (upstream?.body && !upstream.body.locked) await upstream.body.cancel().catch(() => undefined);
  }
}

function writeStreamHeaders(req: Request, res: ExpressResponse): void {
  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  // `identity` keeps the compression middleware from holding events back; X-Accel-Buffering does the same for the ingress.
  res.setHeader('Content-Encoding', 'identity');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'private, no-store, no-transform');
  req.socket?.setNoDelay(true);
  res.flushHeaders();
}

async function pipe(body: ReadableStream<Uint8Array>, res: ExpressResponse, signal: AbortSignal): Promise<void> {
  const reader = body.getReader();
  // The upstream signal already ends a real fetch body; this also covers a read that ignores it.
  const cancel = (): void => void reader.cancel(signal.reason).catch(() => undefined);
  signal.addEventListener('abort', cancel, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return;
      const ready = res.write(value);
      (res as unknown as FlushableResponse).flush?.();
      // A slow browser holds the upstream read back instead of filling this server's memory.
      if (!ready) await once(res, 'drain', { signal });
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
