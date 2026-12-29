// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';

import { MKTG_OS_MCP_DEV_API, MKTG_OS_MCP_DEV_AUDIENCE, MKTG_OS_MCP_DEV_ISSUER, MKTG_OS_MCP_PROTOCOL_VERSION } from '@lfx-one/shared/constants';
import type { MktgOsEmbedPerson } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MktgOsMemberService } from './mktg-os-member.service';

describe('MktgOsMemberService', () => {
  const service = new MktgOsMemberService();
  const person: MktgOsEmbedPerson = {
    username: 'demo',
    legacySub: 'auth0|demo',
    email: 'demo@example.com',
    name: 'Demo User',
  };

  let rsaPrivateKey: KeyObject;
  let jwksBody: string;

  const makeReq = (overrides: Partial<Request> = {}): Request =>
    ({
      bearerToken: 'oidc-bearer',
      appSession: { refresh_token: 'rt-fixture' },
      ...overrides,
    }) as unknown as Request;

  const makeMcpToken = (): string => {
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'k1' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        iss: MKTG_OS_MCP_DEV_ISSUER,
        sub: person.legacySub,
        aud: MKTG_OS_MCP_DEV_AUDIENCE,
        azp: 'client-id',
        scope: 'read:all',
        exp: Math.floor(Date.now() / 1000) + 300,
      })
    ).toString('base64url');
    const signature = sign('sha256', Buffer.from(`${header}.${payload}`), rsaPrivateKey).toString('base64url');
    return `${header}.${payload}.${signature}`;
  };

  beforeEach(() => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    rsaPrivateKey = privateKey;
    jwksBody = JSON.stringify({
      keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' }],
    });

    vi.stubEnv('MKTG_OS_MCP_DEV_ENABLED', 'true');
    vi.stubEnv('PCC_AUTH0_ISSUER_BASE_URL', MKTG_OS_MCP_DEV_ISSUER);
    vi.stubEnv('PCC_AUTH0_AUDIENCE', MKTG_OS_MCP_DEV_API);
    vi.stubEnv('PCC_AUTH0_CLIENT_ID', 'client-id');
    vi.stubEnv('PCC_AUTH0_CLIENT_SECRET', 'client-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('enabled', () => {
    it('returns true only when dev flag, issuer, and API audience all match', () => {
      expect(service.enabled()).toBe(true);

      vi.stubEnv('MKTG_OS_MCP_DEV_ENABLED', 'false');
      expect(service.enabled()).toBe(false);

      vi.stubEnv('MKTG_OS_MCP_DEV_ENABLED', 'true');
      vi.stubEnv('PCC_AUTH0_ISSUER_BASE_URL', 'https://other.auth0.com/');
      expect(service.enabled()).toBe(false);
    });
  });

  describe('search', () => {
    it('returns ok: false when disabled or for non-pilot slugs', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      expect(await service.search(makeReq(), person, 'pytorch', 'Acme', new AbortController().signal)).toEqual({ ok: false });
      vi.stubEnv('MKTG_OS_MCP_DEV_ENABLED', 'false');
      expect(await service.search(makeReq(), person, 'tlf', 'Acme', new AbortController().signal)).toEqual({ ok: false });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('cancels the resolver body and returns ok: false when slug-to-uid fails', async () => {
      const cancel = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 502,
          body: { cancel },
        })
      );

      expect(await service.search(makeReq(), person, 'tlf', 'Acme', new AbortController().signal)).toEqual({ ok: false });
      expect(cancel).toHaveBeenCalledOnce();
    });

    it('returns allowlisted member companies on happy path', async () => {
      const accessToken = makeMcpToken();
      const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === `${MKTG_OS_MCP_DEV_API}projects/slug-to-uid/tlf`) {
          return Response.json({ uid: 'proj-tlf-uid' });
        }
        if (url === `${MKTG_OS_MCP_DEV_ISSUER}oauth/token`) {
          return Response.json({ access_token: accessToken });
        }
        if (url === `${MKTG_OS_MCP_DEV_ISSUER}.well-known/jwks.json`) {
          return new Response(jwksBody, { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        if (url === MKTG_OS_MCP_DEV_AUDIENCE) {
          const payload = JSON.parse(String(init?.body ?? '{}'));
          if (payload.method === 'initialize') {
            return Response.json({ jsonrpc: '2.0', id: 1, result: { protocolVersion: MKTG_OS_MCP_PROTOCOL_VERSION } });
          }
          if (payload.method === 'notifications/initialized') {
            return new Response(null, { status: 202 });
          }
          if (payload.method === 'tools/call') {
            return Response.json({
              jsonrpc: '2.0',
              id: 2,
              result: {
                structuredContent: {
                  resources: [
                    {
                      data: {
                        project_uid: 'proj-tlf-uid',
                        status: 'Active',
                        company_name: 'Acme Corp',
                        tier_name: 'Platinum',
                        contact_email: 'private@acme.test',
                      },
                    },
                  ],
                },
              },
            });
          }
        }
        return new Response('unexpected', { status: 500 });
      });
      vi.stubGlobal('fetch', fetchMock);

      const result = await service.search(makeReq(), person, 'tlf', 'Acme', new AbortController().signal);
      expect(result).toEqual({
        ok: true,
        companies: [{ name: 'Acme Corp', tier: 'Platinum' }],
        hasMore: false,
      });
    });
  });

  describe('summary', () => {
    it('returns ok: false when disabled or bearer token is missing', async () => {
      const request = {
        type: 'lfx-member-summary' as const,
        project: 'tlf' as const,
        username: 'demo',
        days: 30 as const,
        challenge: 'a'.repeat(32),
      };

      expect(await service.summary(makeReq({ bearerToken: undefined }), person, request, new AbortController().signal)).toEqual({ ok: false });

      vi.stubEnv('MKTG_OS_MCP_DEV_ENABLED', 'false');
      expect(await service.summary(makeReq(), person, request, new AbortController().signal)).toEqual({ ok: false });
    });
  });
});
