// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { generateKeyPairSync } from 'node:crypto';
import type { Request, Response as ServerResponse } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MktgOsEmbedController } from './mktg-os-embed.controller';

const { flag, project } = vi.hoisted(() => ({ flag: vi.fn(), project: vi.fn() }));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: flag }) },
}));
vi.mock('../services/project.service', () => ({
  ProjectService: class {
    public getProjectBySlug = project;
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(), success: vi.fn(), warning: vi.fn(), debug: vi.fn() },
}));

const origins = {
  tlf: 'https://tlf.example.org',
  pytorch: 'https://pytorch.example.org',
  'agentic-ai-foundation': 'https://aaif.example.org',
};
const key = generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
const requestMembership = vi.fn();

async function requestTicket(slug: string, impersonationActive = false) {
  const req = {
    query: { project: slug },
    path: '/ticket',
    impersonationActive,
    oidc: { user: { sub: 'auth0|example', 'https://sso.linuxfoundation.org/claims/username': 'Example' } },
  } as unknown as Request;
  const json = vi.fn();
  const next = vi.fn();
  await new MktgOsEmbedController().ticket(req, { json } as unknown as ServerResponse, next);
  return { next, json };
}

describe('Marketing OS foundation tickets', () => {
  beforeEach(() => {
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify(origins));
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', key);
    vi.stubGlobal('fetch', requestMembership);
    flag.mockResolvedValue(true);
    project.mockImplementation(async (_req, slug) => ({ slug }));
    requestMembership.mockImplementation(async () => Response.json({ status: 'active' }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it.each(Object.entries(origins))('signs only for the selected project %s after both checks', async (slug, origin) => {
    const { next, json } = await requestTicket(slug);
    expect(next).not.toHaveBeenCalled();
    expect(project).toHaveBeenCalledWith(expect.anything(), slug);
    expect(requestMembership).toHaveBeenCalledWith(origin + '/api/auth/embed/check-access', expect.objectContaining({ redirect: 'error' }));
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ audience: origin, ticket: expect.any(String) }));
    const claims = JSON.parse(Buffer.from(json.mock.calls[0][0].ticket.split('.')[1], 'base64url').toString());
    expect(claims).toMatchObject({ ver: 2, use: 'sign-in', sub: 'example', org: slug, project: slug, aud: origin });
    expect(claims).not.toHaveProperty('role');
  });

  it.each(['none', 'removed', 'unknown'])('denies %s membership', async (status) => {
    requestMembership.mockImplementationOnce(async () => Response.json({ status }));
    const { next, json } = await requestTicket('tlf');
    expect(json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });

  it('denies a mismatched project and never contacts the instance', async () => {
    project.mockResolvedValueOnce({ slug: 'pytorch' });
    expect((await requestTicket('tlf')).json).not.toHaveBeenCalled();
    expect(requestMembership).not.toHaveBeenCalled();
  });

  it('never asks an instance while impersonating, with no match, or with a disabled gate', async () => {
    expect((await requestTicket('tlf', true)).json).not.toHaveBeenCalled();
    expect((await requestTicket('other')).json).not.toHaveBeenCalled();
    flag.mockResolvedValue(false);
    expect((await requestTicket('pytorch')).json).not.toHaveBeenCalled();
    expect(requestMembership).not.toHaveBeenCalled();
  });

  it('requires LFX project access in /access even when impersonating or missing a username', async () => {
    project.mockResolvedValueOnce(null);
    const req = {
      query: { project: 'tlf' },
      path: '/access',
      impersonationActive: true,
      oidc: { user: { sub: 'auth0|example', 'https://sso.linuxfoundation.org/claims/username': 'Example' } },
    } as unknown as Request;
    const json = vi.fn();
    const next = vi.fn();
    await new MktgOsEmbedController().access(req, { json } as unknown as ServerResponse, next);
    expect(next).not.toHaveBeenCalled();
    expect(project).toHaveBeenCalledWith(expect.anything(), 'tlf');
    expect(json).toHaveBeenCalledWith({ member: false, reachable: true, org: null, origin: null });
    expect(requestMembership).not.toHaveBeenCalled();
  });

  it('returns no-instance access when getProjectBySlug throws during /access (including impersonation)', async () => {
    project.mockRejectedValueOnce(new Error('Forbidden'));
    const req = {
      query: { project: 'tlf' },
      path: '/access',
      impersonationActive: true,
      oidc: { user: { sub: 'auth0|example', 'https://sso.linuxfoundation.org/claims/username': 'Example' } },
    } as unknown as Request;
    const json = vi.fn();
    const next = vi.fn();
    await new MktgOsEmbedController().access(req, { json } as unknown as ServerResponse, next);
    expect(next).not.toHaveBeenCalled();
    expect(json).toHaveBeenCalledWith({ member: false, reachable: true, org: null, origin: null });
    expect(requestMembership).not.toHaveBeenCalled();
  });

  it('returns IDENTITY_REQUIRED when /ticket is called without an accepted LFID username', async () => {
    const req = {
      query: { project: 'tlf' },
      path: '/ticket',
      impersonationActive: false,
      oidc: { user: { sub: 'auth0|example' } },
    } as unknown as Request;
    const json = vi.fn();
    const next = vi.fn();
    await new MktgOsEmbedController().ticket(req, { json } as unknown as ServerResponse, next);
    expect(json).not.toHaveBeenCalled();
    expect(requestMembership).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ code: 'MKTG_OS_EMBED_IDENTITY_REQUIRED' }));
  });
});
