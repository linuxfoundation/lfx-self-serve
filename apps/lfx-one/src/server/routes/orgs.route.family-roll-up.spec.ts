// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as AuthHelper from '../utils/auth-helper';

const GATE_OPERATION = 'require_org_lens_access';
const MEMBER_ID = '0014100000BetaAAAA';
const ROLL_UP_KEY = `family-${MEMBER_ID}`;
const MEMBER = { uid: MEMBER_ID, accountId: MEMBER_ID, name: 'Beta Co', logoUrl: null };

let server: Server;
let baseUrl: string;

const resolveOrgLensRollUp = vi.fn();
const execute = vi.fn();
const proxyRequest = vi.fn();
const proxyRequestWithResponse = vi.fn();

vi.mock('../helpers/org-lens-roll-up.helper', () => ({ resolveOrgLensRollUp: (...args: unknown[]) => resolveOrgLensRollUp(...args) }));
vi.mock('../services/snowflake.service', () => ({
  SnowflakeService: {
    getInstance: () => ({ execute }),
    isMissingObjectError: () => false,
  },
}));
vi.mock('../services/microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));
// The company event codes routes answer 404 without their flag (#7721); on, they must refuse a family key like the rest.
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: vi.fn().mockResolvedValue(true) }) },
}));
vi.mock('../services/nats.service', () => ({
  NatsService: class {
    public request = vi.fn().mockRejectedValue(new Error('NATS is not available in route tests'));
    public shutdown = vi.fn();
    public getCodec = () => ({ encode: () => new Uint8Array(), decode: () => ({}) });
  },
}));
vi.mock('../services/org-role-grants.service', () => ({
  OrgRoleGrantsService: class {
    public getAccessAwareOrgs = vi
      .fn()
      .mockResolvedValue({ resolved: new Map([[MEMBER_ID, { roleSource: 'direct-writer' }]]), upstreamFailed: false, degraded: false });
    public getRollUpSet = vi.fn();
  },
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = vi.fn().mockResolvedValue(false);
    public checkAccessStrict = vi.fn(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, false]))
    );
    public async checkSingleAccess(): Promise<boolean> {
      return false;
    }
  },
}));
vi.mock('../services/org-employee-view.service', () => ({
  OrgEmployeeViewService: class {
    public resolve = vi.fn().mockResolvedValue({ eligible: false, reason: 'no-employer' });
  },
}));
vi.mock('../utils/auth-helper', async (importOriginal) => ({
  ...(await importOriginal<typeof AuthHelper>()),
  getEffectiveUsername: () => 'caller',
  getEffectiveEmail: () => 'caller@example.org',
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

const orgsRouter = (await import('./orgs.route')).default;
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

const FAMILY_READ_ROUTES = new Set([
  '/:orgUid/lens/memberships/active',
  '/:orgUid/lens/memberships/expired',
  '/:orgUid/lens/projects',
  '/:orgUid/lens/contributions',
  '/:orgUid/lens/org-scope',
  '/:orgUid/lens/training/stats',
  '/:orgUid/lens/training/monthly',
  '/:orgUid/lens/training/filter-options',
  '/:orgUid/lens/training/groups',
  '/:orgUid/lens/training/groups/employees',
  '/:accountId/lens/events/summary',
  '/:accountId/lens/events/foundations',
  '/:accountId/lens/events',
  '/:orgUid/lens/events/:eventId/attendees',
  '/:orgUid/lens/events/:eventId/speakers',
  '/:orgUid/lens/people/all',
  '/:orgUid/lens/people/former',
  '/:orgUid/lens/audit-log',
]);

const GATE_VERDICT_ROUTES = new Set(['/:orgUid/lens/read-check']);

const PATH_PARAMS: Record<string, string> = {
  orgUid: ROLL_UP_KEY,
  accountId: ROLL_UP_KEY,
  foundationId: 'cncf',
  foundationSlug: 'cncf',
  eventId: 'evt-1',
  personKey: 'person-key-1',
  username: 'someone',
  projectSlug: 'kubernetes',
  cardKey: 'board-members',
  organizationId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
};

interface RouteLayer {
  route?: { path: unknown; methods: Record<string, boolean> };
}

const lensReadPaths = [
  ...new Set(
    (orgsRouter.stack as RouteLayer[])
      .map((layer) => layer.route)
      .filter((route): route is { path: string; methods: Record<string, boolean> } => typeof route?.path === 'string' && !!route.methods['get'])
      .map((route) => route.path)
      .filter((path) => /^\/:(orgUid|accountId)\/lens\//.test(path))
  ),
];
const refusingPaths = lensReadPaths.filter((path) => !FAMILY_READ_ROUTES.has(path) && !GATE_VERDICT_ROUTES.has(path));

const urlFor = (path: string): string =>
  `${baseUrl}/api/orgs${path.replace(/:([A-Za-z]+)/g, (_match, name: string) => encodeURIComponent(PATH_PARAMS[name] ?? 'value'))}` +
  `?company=${MEMBER_ID}&groupValue=value&status=completed`;

const handlerRollUpCalls = () => resolveOrgLensRollUp.mock.calls.filter(([, , operation]) => operation !== GATE_OPERATION);
const sentFamilyKeyDownstream = () =>
  [...execute.mock.calls, ...proxyRequest.mock.calls, ...proxyRequestWithResponse.mock.calls].some((args) => JSON.stringify(args).includes(ROLL_UP_KEY));

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/orgs', orgsRouter);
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
  resolveOrgLensRollUp.mockResolvedValue({ rollUpKey: ROLL_UP_KEY, rootUid: MEMBER_ID, members: [MEMBER], complete: true, excludedCount: 0 });
  execute.mockImplementation(async (sql: string) => ({ rows: sql.includes('AS GROUP_KEY') ? [{ GROUP_KEY: 'value' }] : [] }));
  proxyRequest.mockRejectedValue(new Error('upstream is not available in route tests'));
  proxyRequestWithResponse.mockRejectedValue(new Error('upstream is not available in route tests'));
});

describe('orgs router — every Company Lens read accepts a family roll-up key or refuses it with a 400 (#4131)', () => {
  it('lists only lens reads the router actually serves', () => {
    expect(lensReadPaths).toEqual(expect.arrayContaining([...FAMILY_READ_ROUTES, ...GATE_VERDICT_ROUTES]));
    expect(refusingPaths.length).toBeGreaterThan(0);
  });

  it.each([...FAMILY_READ_ROUTES])('%s resolves the roll-up in its handler and never reads the family key as a company', async (path) => {
    const res = await fetch(urlFor(path));
    await res.arrayBuffer();

    expect(res.status).toBe(200);
    expect(resolveOrgLensRollUp).toHaveBeenCalledWith(expect.anything(), ROLL_UP_KEY, GATE_OPERATION);
    expect(handlerRollUpCalls().length).toBeGreaterThan(0);
    expect(handlerRollUpCalls().every(([, key]) => key === ROLL_UP_KEY)).toBe(true);
    expect(sentFamilyKeyDownstream()).toBe(false);
  });

  it.each([...GATE_VERDICT_ROUTES])('%s answers the gate verdict with no body', async (path) => {
    const res = await fetch(urlFor(path));

    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(refusingPaths)('%s refuses a family key with a 400 before any read', async (path) => {
    const res = await fetch(urlFor(path));
    const body = (await res.json()) as { errors?: { field: string }[] };

    expect(res.status).toBe(400);
    expect(body.errors?.map((error) => error.field)).toEqual(['orgUid']);
    expect(handlerRollUpCalls()).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
    expect(proxyRequest).not.toHaveBeenCalled();
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });
});
