// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The provider's import graph reaches Angular's partially-compiled @angular/common through the
// shared logging chain; under vitest that needs the JIT compiler loaded first.
import '@angular/compiler';

import { generateKeyPairSync, verify } from 'node:crypto';

import { MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES, MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS } from '@lfx-one/shared/constants';
import type { MktgOsEmbedMembershipQuery } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MktgOsEmbedCheckAccessProvider } from './mktg-os-embed-check-access.provider';

const ORIGIN = 'https://aaif.marketing.example.org';
const OTHER = 'https://lf.marketing.example.org';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const PRIVATE_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const QUERY: MktgOsEmbedMembershipQuery = {
  org: { slug: 'aaif', origin: ORIGIN },
  person: { username: 'jdoe', legacySub: 'auth0|jdoe', email: 'jdoe@example.org', name: 'Jane Doe' },
  project: 'aaif-labs',
};

function buildReq(): Request {
  const log = { warn: vi.fn(), debug: vi.fn(), info: vi.fn(), error: vi.fn() };
  return { path: '/api/mktg-os-embed/access', log } as unknown as Request;
}

/** A `fetch` answer with a status and a body, as the instance sends it. */
function answer(status: number, body: string): Response {
  return new Response([204, 205, 304].includes(status) ? null : body, { status });
}

/** A body that never ends, `chunk` bytes at a time, saying how much was pulled and whether it was cancelled. */
function endlessBody(chunk: number): { stream: ReadableStream<Uint8Array>; pulled: () => number; cancelled: () => boolean } {
  let pulled = 0;
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled += chunk;
      controller.enqueue(new TextEncoder().encode(' '.repeat(chunk)));
    },
    cancel() {
      cancelled = true;
    },
  });
  return { stream, pulled: () => pulled, cancelled: () => cancelled };
}

/** The ticket a call carried, read the way the instance reads it: signature checked with the public key first. */
function sentClaims(init: RequestInit): Record<string, unknown> {
  const sent = JSON.parse(init.body as string) as Record<string, unknown>;
  // The body carries the ticket and nothing else: every parameter is a claim inside it.
  expect(Object.keys(sent)).toEqual(['ticket']);
  const [header, payload, signature] = (sent['ticket'] as string).split('.');
  expect(verify(null, Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
  return JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, unknown>;
}

describe('MktgOsEmbedCheckAccessProvider', () => {
  const provider = new MktgOsEmbedCheckAccessProvider();
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue(answer(200, '{"status":"active"}'));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', PRIVATE_PEM);
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify({ aaif: ORIGIN, tlf: OTHER }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(['active', 'none', 'removed'] as const)('answers %s when the instance does, ignoring unknown additive fields', async (status) => {
    fetchMock.mockResolvedValue(answer(200, JSON.stringify({ status, futureField: true })));
    await expect(provider.membership(buildReq(), QUERY)).resolves.toBe(status);
  });

  it("calls the org's configured instance, server to server, with one check-access ticket and never follows a redirect", async () => {
    await provider.membership(buildReq(), QUERY);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/api/auth/embed/check-access`);
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' }, redirect: 'error' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('signs exactly the check-access claims of the contract: username, old key, verified email, org and project, and no role', async () => {
    const before = Math.floor(Date.now() / 1000);
    await provider.membership(buildReq(), QUERY);

    const claims = sentClaims((fetchMock.mock.calls[0] as [string, RequestInit])[1]);
    expect(claims).toEqual({
      ver: 2,
      use: 'check-access',
      iss: 'lfx-one',
      aud: ORIGIN,
      sub: 'jdoe',
      legacy_sub: 'auth0|jdoe',
      email: 'jdoe@example.org',
      org: 'aaif',
      project: 'aaif-labs',
      jti: expect.any(String),
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect((claims['exp'] as number) - (claims['iat'] as number)).toBe(60);
    expect(claims['iat'] as number).toBeGreaterThanOrEqual(before);
  });

  it('leaves email out when the session has no verified one', async () => {
    await provider.membership(buildReq(), { ...QUERY, person: { ...QUERY.person, email: null } });
    expect(sentClaims((fetchMock.mock.calls[0] as [string, RequestInit])[1])).not.toHaveProperty('email');
  });

  it('signs a new ticket for every call, never one twice', async () => {
    await provider.membership(buildReq(), QUERY);
    await provider.membership(buildReq(), QUERY);
    const [first, second] = (fetchMock.mock.calls as [string, RequestInit][]).map(([, init]) => sentClaims(init)['jti']);
    expect(first).not.toBe(second);
  });

  describe('only configured origins', () => {
    it.each([
      ['an origin no instance has', { slug: 'aaif', origin: 'https://attacker.example.org' }],
      ["another instance's origin", { slug: 'aaif', origin: OTHER }],
      ['an internal address', { slug: 'aaif', origin: 'http://169.254.169.254' }],
      ['a slug nothing lists', { slug: 'cncf', origin: ORIGIN }],
      ['no origin', { slug: 'aaif', origin: '' }],
    ])('calls nobody for %s, and answers no access', async (_what, org) => {
      await expect(provider.membership(buildReq(), { ...QUERY, org })).resolves.toBe('unavailable');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('calls nobody when no instance is configured', async () => {
      vi.stubEnv('MKTG_OS_EMBED_INSTANCES', '');
      await expect(provider.membership(buildReq(), QUERY)).resolves.toBe('unavailable');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['no signing key', () => vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', ''), QUERY],
    ['a username no instance accepts', () => undefined, { ...QUERY, person: { ...QUERY.person, username: 'auth0|jdoe' } }],
    ['no old key', () => undefined, { ...QUERY, person: { ...QUERY.person, legacySub: '' } }],
  ])('calls nobody with %s, and answers no access', async (_why, arrange, query) => {
    arrange();
    await expect(provider.membership(buildReq(), query)).resolves.toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe('fails closed', () => {
    it('answers no access when the instance is down, and logs it without the person', async () => {
      fetchMock.mockRejectedValue(new TypeError('fetch failed: connect ECONNREFUSED'));
      const req = buildReq();
      await expect(provider.membership(req, QUERY)).resolves.toBe('unavailable');
      expect(req.log.warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify((req.log.warn as ReturnType<typeof vi.fn>).mock.calls)).not.toContain('jdoe');
    });

    it(`answers no access when the instance is slower than ${MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS} ms`, async () => {
      vi.useFakeTimers();
      // The real AbortSignal.timeout runs on a timer the fake clock cannot move; this one runs on the fake clock.
      const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms: number) => {
        const controller = new AbortController();
        setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), ms);
        return controller.signal;
      });
      fetchMock.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true }))
      );

      const pending = provider.membership(buildReq(), QUERY);
      await vi.advanceTimersByTimeAsync(MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS - 1);
      let settled = false;
      void pending.then(() => (settled = true));
      await Promise.resolve();
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toBe('unavailable');
      expect(timeout).toHaveBeenCalledWith(MKTG_OS_EMBED_CHECK_ACCESS_REQUEST_MS);
    });

    it.each([
      ['a refused ticket', 401, '{"error":"signature does not verify","code":"ticket-refused"}'],
      ['a version refusal', 401, '{"error":"unknown ticket version","code":"ticket-version"}'],
      ['bad claims', 400, '{"error":"legacy_sub","code":"bad-claims"}'],
      ['an instance that cannot answer', 503, '{"error":"database","code":"unavailable"}'],
      ['a not-found page', 404, '<html>Not found</html>'],
      ['a redirect', 302, ''],
      ['a 201 with a status', 201, '{"status":"active"}'],
      ['a 204', 204, ''],
    ])('answers no access for %s (%i), even with an active-looking body', async (_what, status, body) => {
      fetchMock.mockResolvedValue(answer(status, body));
      const req = buildReq();
      await expect(provider.membership(req, QUERY)).resolves.toBe('unavailable');
      expect(req.log.warn).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['text that is not JSON', 'OK'],
      ['an empty body', ''],
      ['an unknown status', '{"status":"admin"}'],
      ['a status in another case', '{"status":"ACTIVE"}'],
      ['a role without status', '{"role":"admin"}'],
      ['an array', '[{"status":"active"}]'],
    ])('answers no access for %s', async (_what, body) => {
      fetchMock.mockResolvedValue(answer(200, body));
      await expect(provider.membership(buildReq(), QUERY)).resolves.toBe('unavailable');
    });

    it(`answers no access for an active answer padded past ${MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES} bytes, which would parse as active`, async () => {
      const padded = `{"status":"active"}${' '.repeat(2_000)}`;
      expect(JSON.parse(padded)).toEqual({ status: 'active' });
      fetchMock.mockResolvedValue(answer(200, padded));
      const req = buildReq();

      await expect(provider.membership(req, QUERY)).resolves.toBe('unavailable');
      expect(req.log.warn).toHaveBeenCalledTimes(1);
    });

    it('accepts an active answer padded to exactly the cap', async () => {
      const body = '{"status":"active"}';
      fetchMock.mockResolvedValue(answer(200, body.padEnd(MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES, ' ')));
      await expect(provider.membership(buildReq(), QUERY)).resolves.toBe('active');
    });

    it('reads nothing of a body whose declared length is over the cap', async () => {
      const body = endlessBody(64);
      fetchMock.mockResolvedValue(
        new Response(body.stream, { status: 200, headers: { 'content-length': String(MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES + 1) } })
      );

      await expect(provider.membership(buildReq(), QUERY)).resolves.toBe('unavailable');
      expect(body.cancelled()).toBe(true);
    });

    it('stops reading an endless body as soon as it passes the cap, and cancels the rest', async () => {
      const body = endlessBody(256);
      fetchMock.mockResolvedValue(new Response(body.stream, { status: 200 }));

      await expect(provider.membership(buildReq(), QUERY)).resolves.toBe('unavailable');
      expect(body.cancelled()).toBe(true);
      // The stream may queue a chunk or two ahead of the reader, never the whole of an endless body.
      expect(body.pulled()).toBeLessThanOrEqual(MKTG_OS_EMBED_CHECK_ACCESS_MAX_BODY_BYTES + 3 * 256);
    });

    it('answers no access when reading the body fails', async () => {
      const failing = new ReadableStream<Uint8Array>({ pull: (controller) => controller.error(new Error('socket hang up')) });
      fetchMock.mockResolvedValue(new Response(failing, { status: 200 }));
      const req = buildReq();
      await expect(provider.membership(req, QUERY)).resolves.toBe('unavailable');
      expect(req.log.warn).toHaveBeenCalledTimes(1);
    });
  });
});
