// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The real service, used below, reaches Angular's partially-compiled @angular/common through the
// shared chain; under vitest that needs the JIT compiler loaded first.
import '@angular/compiler';

import { generateKeyPairSync, verify } from 'node:crypto';

import { MKTG_OS_EMBED_SIGN_OUT_LOGOUT_WAIT_MS } from '@lfx-one/shared/constants';
import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const signOutEverywhere = vi.fn();

vi.mock('../services/mktg-os-embed.service', () => ({
  MktgOsEmbedService: vi.fn().mockImplementation(function () {
    return { signOutEverywhere: (...args: unknown[]) => signOutEverywhere(...args) };
  }),
}));

const warning = vi.fn();
vi.mock('../services/logger.service', () => ({
  logger: { warning: (...args: unknown[]) => warning(...args), debug: vi.fn() },
}));

// Nothing the sign-out path reads; kept off the network and out of Valkey.
vi.mock('../services/project.service', () => ({ ProjectService: vi.fn() }));
vi.mock('../services/valkey.service', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../services/valkey.service')>()),
  ValkeyService: { getInstance: () => ({ getJson: vi.fn(), setJson: vi.fn(), del: vi.fn() }) },
}));

const { endMktgOsEmbedSessionsOnLogout } = await import('./end-mktg-os-embed-sessions-on-logout.middleware');
const { MktgOsEmbedService: RealMktgOsEmbedService } =
  await vi.importActual<typeof import('../services/mktg-os-embed.service')>('../services/mktg-os-embed.service');

describe('endMktgOsEmbedSessionsOnLogout', () => {
  const req = {} as Request;
  const res = {} as Response;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tells the instances, then lets the logout carry on', async () => {
    signOutEverywhere.mockResolvedValue({ instances: 2, reached: 2 });
    const next = vi.fn();

    await endMktgOsEmbedSessionsOnLogout(req, res, next);

    expect(signOutEverywhere).toHaveBeenCalledWith(req);
    expect(next).toHaveBeenCalledTimes(1);
    expect(warning).not.toHaveBeenCalled();
  });

  it('lets the logout carry on when telling the instances throws', async () => {
    signOutEverywhere.mockRejectedValue(new Error('boom'));
    const next = vi.fn();

    await endMktgOsEmbedSessionsOnLogout(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it('stops waiting for slow instances and lets the logout carry on', async () => {
    signOutEverywhere.mockReturnValue(new Promise(() => undefined));
    const next = vi.fn();

    const running = endMktgOsEmbedSessionsOnLogout(req, res, next);
    await vi.advanceTimersByTimeAsync(MKTG_OS_EMBED_SIGN_OUT_LOGOUT_WAIT_MS - 1);
    expect(next).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await running;

    expect(next).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledTimes(1);
  });

  describe('with the real service', () => {
    const ORIGIN = 'https://aaif.marketing.example.org';
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const fetchMock = vi.fn();

    beforeEach(() => {
      vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
      vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify({ aaif: ORIGIN }));
      fetchMock.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
      vi.stubGlobal('fetch', fetchMock);
      const real = new RealMktgOsEmbedService();
      signOutEverywhere.mockImplementation((request: Request) => real.signOutEverywhere(request));
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    it('sends each instance a version 2 sign-out ticket naming the person by LFID username and old key', async () => {
      const user = { sub: 'auth0|jane', 'https://sso.linuxfoundation.org/claims/username': 'JaneDoe', email: 'jane@example.org', email_verified: true };
      const next = vi.fn();

      await endMktgOsEmbedSessionsOnLogout({ oidc: { user }, log: { warn: vi.fn(), debug: vi.fn() } } as unknown as Request, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(`${ORIGIN}/api/auth/embed/sign-out`);
      const { ticket } = JSON.parse(init.body as string) as { ticket: string };
      const [header, payload, signature] = ticket.split('.');
      expect(verify(null, Buffer.from(`${header}.${payload}`), publicKey, Buffer.from(signature, 'base64url'))).toBe(true);
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Record<string, number | string>;
      expect(claims).toEqual({
        ver: 2,
        use: 'sign-out',
        iss: 'lfx-one',
        aud: ORIGIN,
        sub: 'janedoe',
        legacy_sub: 'auth0|jane',
        jti: expect.any(String),
        iat: expect.any(Number),
        exp: expect.any(Number),
      });
      expect((claims['exp'] as number) - (claims['iat'] as number)).toBe(60);
    });

    it('tells nobody, and still lets the logout carry on, for a session with no LFID username', async () => {
      const next = vi.fn();

      await endMktgOsEmbedSessionsOnLogout({ oidc: { user: { sub: 'auth0|jane' } }, log: { warn: vi.fn(), debug: vi.fn() } } as unknown as Request, res, next);

      expect(fetchMock).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledTimes(1);
    });
  });
});
