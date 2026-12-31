// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The import graph transitively reaches Angular's partially-compiled @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for #6720: the guard, the flag and the service run in that order for the real route, so a
 * dropped or reordered `requireDashboardAccess` fails here, which a middleware unit test would not notice.
 */

const getPersonas = vi.fn();
const isFlagEnabled = vi.fn();
const getWorkspace = vi.fn();
const checkProjectWriter = vi.fn();
const listCompanyCodes = vi.fn();
const createCompanyCode = vi.fn();
const addCompanyCodeUses = vi.fn();
const extendCompanyCodeExpiry = vi.fn();

vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: { getPersonas, checkProjectWriter },
}));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled }) },
}));
vi.mock('../services/event-workspace.service', () => ({
  EventWorkspaceService: class {
    public getWorkspace = getWorkspace;
  },
}));
vi.mock('../services/event-company-codes.service', () => ({
  EventCompanyCodesService: class {
    public list = listCompanyCodes;
    public create = createCompanyCode;
    public addUses = addCompanyCodeUses;
    public extendExpiry = extendCompanyCodeExpiry;
  },
}));
vi.mock('../services/project.service', () => ({ ProjectService: class {} }));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => Date.now()),
    success: vi.fn(),
    getLastOperation: vi.fn(),
  },
}));

const eventWorkspaceRouter = (await import('./event-workspace.route')).default;
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');
const { ResourceNotFoundError } = await import('../errors');

const emptyBlock = { data: null, reason: 'not-applicable' };
const workspace = {
  event: { eventId: 'evt-1', eventName: 'Acme Con', isPastEvent: false },
  pacing: emptyBlock,
  sponsorship: emptyBlock,
  afterEvent: emptyBlock,
  asOf: '2026-12-05T12:00:00.000Z',
};

function edFor(slug: string) {
  return {
    personas: ['executive-director'],
    personaProjects: { 'executive-director': [{ projectUid: `uid-${slug}`, projectSlug: slug, projectName: slug }] },
    isRootWriter: false,
    isLFStaff: false,
  };
}

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.impersonationActive = req.headers['x-test-impersonating'] === 'true';
    next();
  });
  app.use('/api/foundations', eventWorkspaceRouter);
  app.use(apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  getPersonas.mockResolvedValue(edFor('acme'));
  isFlagEnabled.mockResolvedValue(true);
  getWorkspace.mockResolvedValue(workspace);
});

const get = (slug: string, eventId: string) => fetch(`${baseUrl}/api/foundations/${slug}/events/${eventId}/workspace`);

describe('GET /api/foundations/:foundationSlug/events/:eventId/workspace', () => {
  it('serves the workspace to an ED of the foundation, uncacheable', async () => {
    const response = await get('acme', 'evt-1');

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual(workspace);
    expect(getWorkspace).toHaveBeenCalledWith(expect.anything(), { foundationSlug: 'acme', eventId: 'evt-1' }, { servedOnly: true });
  });

  it('does not open an event-service-only event with the company codes flag off', async () => {
    isFlagEnabled.mockImplementation(async (_req: unknown, flag: string) => flag !== 'event-company-codes');

    expect((await get('acme', 'evt-1')).status).toBe(200);
    expect(getWorkspace).toHaveBeenCalledWith(expect.anything(), { foundationSlug: 'acme', eventId: 'evt-1' }, { servedOnly: false });
  });

  it('serves LF staff', async () => {
    getPersonas.mockResolvedValue({ personas: [], personaProjects: {}, isRootWriter: false, isLFStaff: true });

    expect((await get('acme', 'evt-1')).status).toBe(200);
  });

  it('403s a caller without the ED persona, before the flag or the service is touched', async () => {
    getPersonas.mockResolvedValue({ personas: ['contributor'], personaProjects: {}, isRootWriter: false, isLFStaff: false });

    const response = await get('acme', 'evt-1');

    expect(response.status).toBe(403);
    expect(isFlagEnabled).not.toHaveBeenCalled();
    expect(getWorkspace).not.toHaveBeenCalled();
  });

  it('403s an ED of another foundation', async () => {
    getPersonas.mockResolvedValue(edFor('other'));

    const response = await get('acme', 'evt-1');

    expect(response.status).toBe(403);
    expect(getWorkspace).not.toHaveBeenCalled();
  });

  it('404s when the flag is off, and never reads the workspace', async () => {
    isFlagEnabled.mockResolvedValue(false);

    const response = await get('acme', 'evt-1');

    expect(response.status).toBe(404);
    expect(getWorkspace).not.toHaveBeenCalled();
  });

  it('404s when the service says the event is not in the foundation', async () => {
    getWorkspace.mockRejectedValue(new ResourceNotFoundError('Event', 'evt-1'));

    expect((await get('acme', 'evt-1')).status).toBe(404);
  });

  it('400s a malformed event id without reading the workspace', async () => {
    const response = await get('acme', 'evt%201');

    expect(response.status).toBe(400);
    expect(getWorkspace).not.toHaveBeenCalled();
  });
});

describe('/api/foundations/:foundationSlug/events/:eventId/company-codes (#7720)', () => {
  const ask = (method: 'GET' | 'POST', headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/foundations/acme/events/evt-1/company-codes`, { method, headers });
  const untouched = () => {
    expect(listCompanyCodes).not.toHaveBeenCalled();
    expect(createCompanyCode).not.toHaveBeenCalled();
  };

  beforeEach(() => {
    listCompanyCodes.mockResolvedValue({ codes: [] });
  });

  it.each(['GET', 'POST'] as const)('answers %s with 404 without the flag, before the access guard', async (method) => {
    isFlagEnabled.mockResolvedValue(false);
    getPersonas.mockResolvedValue({ personas: ['contributor'], personaProjects: {}, isRootWriter: false, isLFStaff: false });

    const response = await ask(method);

    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(getPersonas).not.toHaveBeenCalled();
    untouched();
  });

  it.each(['GET', 'POST'] as const)('403s %s from a caller the workspace does not admit', async (method) => {
    getPersonas.mockResolvedValue(edFor('other'));

    expect((await ask(method)).status).toBe(403);
    untouched();
  });

  it('403s a director of another foundation whose POST body names their own', async () => {
    getPersonas.mockResolvedValue(edFor('other'));

    const response = await fetch(`${baseUrl}/api/foundations/acme/events/evt-1/company-codes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ foundationSlug: 'other' }),
    });

    expect(response.status).toBe(403);
    untouched();
  });

  it.each(['GET', 'POST'] as const)('403s %s from an impersonated session', async (method) => {
    expect((await ask(method, { 'x-test-impersonating': 'true' })).status).toBe(403);
    untouched();
  });

  it('lists for an ED of the foundation, uncacheable', async () => {
    const response = await ask('GET');

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ codes: [] });
  });
});

describe('/api/foundations/:foundationSlug/events/:eventId/company-codes/:codeUid/capacity (#7832)', () => {
  const raise = (headers: Record<string, string> = {}, body: Record<string, unknown> = { capacity: 12 }) =>
    fetch(`${baseUrl}/api/foundations/acme/events/evt-1/company-codes/0b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b/capacity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': '1b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b', ...headers },
      body: JSON.stringify(body),
    });

  it('404s without the flag', async () => {
    isFlagEnabled.mockResolvedValue(false);

    expect((await raise()).status).toBe(404);
    expect(addCompanyCodeUses).not.toHaveBeenCalled();
  });

  it('403s another foundation, whatever the body names, and an impersonated session', async () => {
    expect((await raise({ 'x-test-impersonating': 'true' })).status).toBe(403);
    getPersonas.mockResolvedValue(edFor('other'));
    expect((await raise({}, { capacity: 12, foundationSlug: 'other' })).status).toBe(403);
    expect(addCompanyCodeUses).not.toHaveBeenCalled();
  });

  it('adds uses for an ED of the foundation', async () => {
    addCompanyCodeUses.mockResolvedValue({ uid: 'c1', capacity: 12 });

    expect((await raise()).status).toBe(200);
    expect(addCompanyCodeUses).toHaveBeenCalled();
  });
});

describe('/api/foundations/:foundationSlug/events/:eventId/company-codes/:codeUid/expiry (#7866)', () => {
  const extend = (headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}/api/foundations/acme/events/evt-1/company-codes/0b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b/expiry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': '1b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b', ...headers },
      body: JSON.stringify({ expiresOn: '2027-04-30' }),
    });

  it('404s without the flag', async () => {
    isFlagEnabled.mockResolvedValue(false);

    expect((await extend()).status).toBe(404);
    expect(extendCompanyCodeExpiry).not.toHaveBeenCalled();
  });

  it('403s another foundation and an impersonated session', async () => {
    expect((await extend({ 'x-test-impersonating': 'true' })).status).toBe(403);
    getPersonas.mockResolvedValue(edFor('other'));
    expect((await extend()).status).toBe(403);
    expect(extendCompanyCodeExpiry).not.toHaveBeenCalled();
  });

  it('extends for an ED of the foundation', async () => {
    extendCompanyCodeExpiry.mockResolvedValue({ uid: 'c1', expiresOn: '2027-04-30' });

    expect((await extend()).status).toBe(200);
    expect(extendCompanyCodeExpiry).toHaveBeenCalled();
  });
});
