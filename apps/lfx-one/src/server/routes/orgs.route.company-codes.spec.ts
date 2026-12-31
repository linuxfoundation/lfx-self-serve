// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * #7721 — company event codes. Router-level, with the real flag gate, admin check, controller and service: the lens read
 * gate is stubbed to pass, as it does for viewers, key contacts and a caller with no grant on the company, so a route that relied on it fails here.
 */
const mocks = vi.hoisted(() => ({
  isFlagEnabled: vi.fn(),
  proxyRequest: vi.fn(),
  getRoleGrants: vi.fn(),
  checkWriter: vi.fn(),
  employeeView: { on: false },
}));

vi.mock('../middleware/require-org-lens-access.middleware', () => ({
  requireOrgLensAccess: (_req: Request, _res: Response, next: NextFunction) => next(),
}));
vi.mock('../middleware/block-employee-view.middleware', () => ({
  blockEmployeeView: (_req: Request, res: Response, next: NextFunction) => {
    if (mocks.employeeView.on) {
      res.sendStatus(403);
      return;
    }
    next();
  },
}));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: mocks.isFlagEnabled }) },
}));
vi.mock('../services/org-role-grants.service', () => ({
  OrgRoleGrantsService: class {
    public getRoleGrants = mocks.getRoleGrants;
    public static hasEditorAccess(grants: { editors: string[] }, orgUid: string): boolean {
      return grants.editors.includes(orgUid);
    }
  },
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = mocks.checkWriter;
  },
}));
vi.mock('../utils/auth-helper', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getEffectiveUsername: () => 'person-one',
}));
vi.mock('../services/microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = mocks.proxyRequest;
    public proxyRequestWithResponse = vi.fn().mockResolvedValue({});
  },
}));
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

const { logger } = await import('../services/logger.service');
const { MicroserviceError } = await import('../errors');
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');
const orgsRouter = (await import('./orgs.route')).default;

const ORG = '001SYNTHETIC000AAA';
const OTHER_ORG = '001SYNTHETIC000BBB';
const CODE_UID = '0b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b';
const OTHER_UID = '1b5a9f3e-2c4d-4e6f-8a1b-3c5d7e9f1a2b';
const SECRET = 'LFX-SECRETSECRET1';
const LIST = `/${ORG}/lens/events/company-codes`;
const REVEAL = `${LIST}/${CODE_UID}/code`;
const SHARES = `${LIST}/${CODE_UID}/shares`;
const ADDRESS = 'dana@example.com';

function document(overrides: Record<string, unknown> = {}) {
  return {
    uid: CODE_UID,
    event_uid: 'event-uid-one',
    event_slug: 'example-summit-2027',
    event_name: 'Example Summit 2027',
    company_uid: ORG,
    company_name: 'Example Corp',
    method: 'percent',
    value: 100,
    currency: '',
    capacity: 5,
    used: 2,
    expires_on: '2027-03-31',
    active: true,
    created_at: '2026-12-01T00:00:00Z',
    code_hint: 'AB12',
    ...overrides,
  };
}

function upstream(status: number): InstanceType<typeof MicroserviceError> {
  return MicroserviceError.fromMicroserviceResponse(status, 'upstream', { code: 'x', message: `upstream ${SECRET}` }, 'api_client_service', '/p', 'op');
}

let documents: ReturnType<typeof document>[];
let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.impersonationActive = req.headers['x-test-impersonating'] === 'true';
    next();
  });
  app.use('/api/orgs', orgsRouter);
  app.use(apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/api/orgs`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.employeeView.on = false;
  mocks.isFlagEnabled.mockResolvedValue(true);
  mocks.getRoleGrants.mockResolvedValue({ editors: [ORG], degraded: false, lookupOutcome: 'ok' });
  mocks.checkWriter.mockResolvedValue(false);
  documents = [document()];
  mocks.proxyRequest.mockImplementation(async (_req: unknown, _service: string, path: string, method: string) => upstreamAnswer(path, method));
});

function upstreamAnswer(path: string, method: string): unknown {
  if (path === '/query/resources') return { resources: documents.map((data) => ({ data })) };
  if (path.startsWith('/b2b_orgs/')) return { primary_domain: 'example.com' };
  if (path.endsWith('/shares')) {
    return method === 'POST'
      ? { sent: [ADDRESS], refused: [] }
      : { shares: [{ email: ADDRESS, sent_at: '2026-12-20T10:00:00Z', sent_by_name: 'Person One', status: 'sent' }] };
  }
  if (path.includes('/company-codes/')) return { ...documents[0], code: SECRET };
  throw upstream(404);
}

/** Calls to the event service's company code routes. */
const codeCalls = () => mocks.proxyRequest.mock.calls.filter((call) => String(call[2]).includes('/company-codes'));

function viewer(): void {
  mocks.getRoleGrants.mockResolvedValue({ editors: [], degraded: false, lookupOutcome: 'ok' });
  mocks.checkWriter.mockImplementation(async (_req: unknown, resource: { access: string }) => resource.access === 'auditor');
}

const share = (headers: Record<string, string> = {}, body: unknown = { emails: [ADDRESS], message: 'Come along' }) =>
  fetch(`${baseUrl}${SHARES}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Idempotency-Key': OTHER_UID, ...headers },
    body: JSON.stringify(body),
  });

const get = (path: string) => fetch(`${baseUrl}${path}`);

/** Every argument of every log call but the request, as one string. */
function logged(): string {
  return JSON.stringify(Object.values(logger).flatMap((fn) => vi.mocked(fn).mock.calls.map((args: unknown[]) => args.slice(1))));
}

describe('company event codes routes (#7721)', () => {
  it.each([LIST, REVEAL])('answers 404 without the flag, before any access or upstream read, on %s', async (path) => {
    mocks.isFlagEnabled.mockResolvedValue(false);

    const res = await get(path);

    expect(res.status).toBe(404);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(mocks.getRoleGrants).not.toHaveBeenCalled();
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  // Each passes the lens read gate and is not a writer of this company.
  it.each([
    ['a lens reader who is not a company Viewer', []],
    ['a caller with no grant', []],
    ['a caller with no grant on the company without the Admin role', []],
    ['an admin of another company', [OTHER_ORG]],
  ])('refuses %s with 403 on both routes', async (_role, editors) => {
    mocks.getRoleGrants.mockResolvedValue({ editors, degraded: false, lookupOutcome: 'ok' });

    for (const path of [LIST, REVEAL]) {
      expect((await get(path)).status).toBe(403);
    }
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it('refuses the all employee view', async () => {
    mocks.employeeView.on = true;

    expect((await get(LIST)).status).toBe(403);
    expect((await get(REVEAL)).status).toBe(403);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it('gives an impersonated session no code', async () => {
    const res = await fetch(`${baseUrl}${REVEAL}`, { headers: { 'x-test-impersonating': 'true' } });

    expect(res.status).toBe(403);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it('answers 503, not 403, when the admin check cannot be made', async () => {
    mocks.getRoleGrants.mockResolvedValue({ editors: [], degraded: false, lookupOutcome: 'ok' });
    mocks.checkWriter.mockRejectedValue(new Error('down'));

    expect((await get(LIST)).status).toBe(503);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it.each(['family-001SYNTHETIC000AAA', 'short'])('refuses %s, which names no single company', async (orgUid) => {
    expect((await get(`/${orgUid}/lens/events/company-codes`)).status).toBe(400);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it("lists this company's codes, newest first, without any code", async () => {
    documents = [
      document({ uid: OTHER_UID, created_at: '2026-11-01T00:00:00Z' }),
      document({ code: SECRET }),
      document({ uid: 'another', company_uid: OTHER_ORG }),
    ];

    const res = await get(LIST);
    const text = await res.text();

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(JSON.parse(text).codes.map((row: { uid: string }) => row.uid)).toEqual([CODE_UID, OTHER_UID]);
    expect(JSON.parse(text).codes[0]).toEqual({
      uid: CODE_UID,
      eventUid: 'event-uid-one',
      eventName: 'Example Summit 2027',
      eventSlug: 'example-summit-2027',
      method: 'percent',
      value: 100,
      currency: '',
      capacity: 5,
      used: 2,
      expiresOn: '2027-03-31',
      active: true,
      codeHint: 'AB12',
    });
    expect(JSON.parse(text)).toMatchObject({ canShare: true, domains: ['example.com'] });
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('issued');
    expect(mocks.proxyRequest).toHaveBeenCalledWith(expect.anything(), 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      v: '1',
      type: 'company_event_code',
      tags: `b2b_org_uid:${ORG}`,
      page_size: 200,
    });
  });

  it('reveals one code from the event the index names, uncached and unlogged', async () => {
    const res = await get(REVEAL);

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ code: SECRET });
    expect(mocks.proxyRequest).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.any(String),
      `/events/event-uid-one/companies/${ORG}/company-codes/${CODE_UID}`,
      'GET'
    );
    expect(logged()).not.toContain(SECRET);
  });

  it.each([
    ['a code the company does not have', () => (documents = [])],
    ["another company's code", () => (documents = [document({ company_uid: OTHER_ORG })])],
  ])('answers 404 for %s, without asking the event service', async (_case, arrange) => {
    arrange();

    expect((await get(REVEAL)).status).toBe(404);
    expect(codeCalls()).toEqual([]);
  });

  it('refuses a code uid that is not a UUID', async () => {
    expect((await get(`${LIST}/nope/code`)).status).toBe(400);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it.each([
    [403, "This code isn't available to you."],
    [404, "This code isn't available to you."],
    [503, "We couldn't reach the registration system. Try again shortly."],
  ])('answers an upstream %i with its own copy, never the upstream error', async (status, message) => {
    mocks.proxyRequest.mockImplementation(async (_req: unknown, _service: string, path: string) => {
      if (path === '/query/resources') return { resources: documents.map((data) => ({ data })) };
      throw upstream(status);
    });

    const res = await get(REVEAL);

    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: message });
    expect(logged()).not.toContain(SECRET);
  });

  it('lets a Company Admin Viewer read the list and the history, and neither reveal nor share', async () => {
    viewer();

    const list = await get(LIST);
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({ canShare: false });
    expect((await get(SHARES)).status).toBe(200);
    expect((await get(REVEAL)).status).toBe(403);
    expect((await share()).status).toBe(403);
    expect(codeCalls().map((call) => call[3])).toEqual(['GET']);
  });

  it('gives an impersonated admin no share', async () => {
    expect((await share({ 'x-test-impersonating': 'true' })).status).toBe(403);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
    const list = await fetch(`${baseUrl}${LIST}`, { headers: { 'x-test-impersonating': 'true' } });
    expect(await list.json()).toMatchObject({ canShare: false });
  });

  it('shares under the caller’s key, and logs no address or message', async () => {
    const res = await share();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ sent: [ADDRESS], refused: [] });
    expect(codeCalls().at(-1)!.slice(3)).toEqual([
      'POST',
      undefined,
      { emails: [ADDRESS], message: 'Come along' },
      { 'Idempotency-Key': OTHER_UID },
      { timeoutMs: 60_000 },
    ]);
    expect(logged()).not.toContain(ADDRESS);
    expect(logged()).not.toContain('Come along');
  });

  it.each([
    ['no addresses', {}, { emails: [] }],
    ['a message over the limit', {}, { emails: [ADDRESS], message: 'x'.repeat(501) }],
    ['no idempotency key', { 'Idempotency-Key': '' }, { emails: [ADDRESS] }],
  ])('refuses a share with %s', async (_case, headers, body) => {
    expect((await share(headers as Record<string, string>, body)).status).toBe(400);
    expect(codeCalls()).toEqual([]);
  });

  it('passes on the 404 of a share route that is not released', async () => {
    mocks.proxyRequest.mockImplementation(async (_req: unknown, _service: string, path: string, method: string) => {
      if (path.endsWith('/shares')) throw upstream(404);
      return upstreamAnswer(path, method);
    });

    const res = await get(SHARES);

    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(SECRET);
    expect(logged()).not.toContain(SECRET);
  });
});

describe('event share routes (#7832)', () => {
  const PATHS = [`/${ORG}/lens/events/shares`, `/${ORG}/lens/events/event-1/shares`];
  const post = (headers: Record<string, string> = {}) =>
    fetch(`${baseUrl}${PATHS[1]}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': OTHER_UID, ...headers },
      body: JSON.stringify({ emails: [ADDRESS] }),
    });
  const statuses = async () => [...(await Promise.all(PATHS.map(async (path) => (await get(path)).status))), (await post()).status];

  it('answers 404 without the flag, before any access or upstream read', async () => {
    mocks.isFlagEnabled.mockResolvedValue(false);

    expect(await statuses()).toEqual([404, 404, 404]);
    expect(mocks.getRoleGrants).not.toHaveBeenCalled();
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it('refuses a caller who is neither admin nor Viewer, and the all employee view', async () => {
    mocks.getRoleGrants.mockResolvedValue({ editors: [OTHER_ORG], degraded: false, lookupOutcome: 'ok' });
    expect(await statuses()).toEqual([403, 403, 403]);

    mocks.getRoleGrants.mockResolvedValue({ editors: [ORG], degraded: false, lookupOutcome: 'ok' });
    mocks.employeeView.on = true;
    expect(await statuses()).toEqual([403, 403, 403]);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });

  it('lets no Viewer and no impersonated session send', async () => {
    expect((await post({ 'x-test-impersonating': 'true' })).status).toBe(403);
    viewer();
    expect((await post()).status).toBe(403);
    expect(mocks.proxyRequest).not.toHaveBeenCalled();
  });
});
