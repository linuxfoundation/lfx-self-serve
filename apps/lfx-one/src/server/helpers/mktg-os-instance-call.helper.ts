// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MktgOsInstanceCallOptions, MktgOsInstanceCallResult } from '@lfx-one/shared/interfaces';

/**
 * Every call LFX One makes to a foundation's Marketing OS instance, server to server: `POST <url>`
 * with `{ ticket }` and nothing else, no redirect followed, the whole exchange (answer and body)
 * within `timeoutMs`, and at most `maxBytes` of body read.
 *
 * The body is never read whole and then measured. A `content-length` over the cap is refused
 * before a byte is read, and otherwise the body is read chunk by chunk with a byte count and
 * cancelled the moment it passes the cap, so an instance that answers with an endless or enormous
 * body costs LFX One `maxBytes` of memory and no more.
 *
 * Never throws. The caller decides what each outcome means and logs it: `answered` with the status
 * and body, `oversized` (the instance answered, with more than `maxBytes`), `timeout` or `network`.
 * Only call this for an origin `MKTG_OS_EMBED_INSTANCES` lists; the caller checks that.
 */
export async function postMktgOsInstanceTicket(url: string, ticket: string, options: MktgOsInstanceCallOptions): Promise<MktgOsInstanceCallResult> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket }),
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs),
    });
    const body = await readBoundedBody(response, options.maxBytes);
    return body === null ? { outcome: 'oversized', status: response.status, body: '' } : { outcome: 'answered', status: response.status, body };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return { outcome: timedOut ? 'timeout' : 'network', status: 0, body: '', error };
  }
}

/**
 * The body of `response` as text when it is at most `maxBytes` bytes, `null` when it is longer (the
 * rest is cancelled, not read). Throws when reading fails, including on the request's own timeout.
 */
export async function readBoundedBody(response: Response, maxBytes: number): Promise<string | null> {
  const declared = response.headers.get('content-length');
  if (declared !== null && Number(declared) > maxBytes) {
    await cancelQuietly(response.body);
    return null;
  }

  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function cancelQuietly(body: ReadableStream<Uint8Array> | null): Promise<void> {
  try {
    await body?.cancel();
  } catch {
    // Nothing more is read from it either way.
  }
}
