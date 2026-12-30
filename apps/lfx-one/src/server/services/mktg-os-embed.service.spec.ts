// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import type { Request } from 'express';
import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MktgOsEmbedService } from './mktg-os-embed.service';

const flag = vi.hoisted(() => vi.fn());
const getProjectBySlug = vi.hoisted(() => vi.fn());
vi.mock('./launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: flag }) },
}));
vi.mock('./project.service', () => ({
  ProjectService: class {
    public getProjectBySlug = getProjectBySlug;
  },
}));
vi.mock('./logger.service', () => ({ logger: { warning: vi.fn(), debug: vi.fn() } }));

const origins = { tlf: 'https://tlf.example.org', pytorch: 'https://pytorch.example.org', 'agentic-ai-foundation': 'https://aaif.example.org' };
function request(username = 'Example', impersonationActive = false): Request {
  return { impersonationActive, oidc: { user: { sub: 'auth0|example', 'https://sso.linuxfoundation.org/claims/username': username } } } as unknown as Request;
}

describe('MktgOsEmbedService', () => {
  const service = new MktgOsEmbedService();
  beforeEach(() => {
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify(origins));
    flag.mockResolvedValue(true);
    getProjectBySlug.mockImplementation(async (_req: Request, slug: string) => ({ slug }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('refuses impersonation and missing or invalid usernames', () => {
    expect(service.person(request('Example', true))).toBeNull();
    expect(service.person(request(''))).toBeNull();
    expect(service.person(request('bad name'))).toBeNull();
    expect(service.person(request())).toMatchObject({ legacySub: 'auth0|example' });
  });

  it('requires an exact mapping, an enabled flag, and LFX project access', async () => {
    await expect(service.resolveOrg(request(), 'tlf-child')).resolves.toBeNull();
    expect(flag).not.toHaveBeenCalled();
    expect(getProjectBySlug).not.toHaveBeenCalled();
    flag.mockResolvedValueOnce(false);
    await expect(service.resolveOrg(request(), 'tlf')).resolves.toBeNull();
    expect(getProjectBySlug).not.toHaveBeenCalled();
    getProjectBySlug.mockResolvedValueOnce(null);
    await expect(service.resolveOrg(request(), 'tlf')).resolves.toBeNull();
    await expect(service.resolveOrg(request(), 'TLF')).resolves.toEqual({ slug: 'tlf', origin: origins.tlf });
  });

  it('counts only successful sign-outs when one instance refuses and one is offline', async () => {
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString());
    const post = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', post);
    await expect(service.signOutEverywhere(request())).resolves.toEqual({ instances: 3, reached: 1 });
    expect(post).toHaveBeenCalledTimes(3);
  });
});
