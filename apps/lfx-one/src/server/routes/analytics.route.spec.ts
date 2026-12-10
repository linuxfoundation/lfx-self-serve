// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as orgs.route.spec.ts: the import graph transitively reaches Angular's
// partially-compiled @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { ServerFeatureFlag } from '../helpers/server-feature-flag.helper';

import type * as AuthHelper from '../utils/auth-helper';

/**
 * Router-level coverage for the authorization gates on the analytics rows: `requireDashboardAccess`
 * on the Health Metrics rows (LFXV2-3365), `requireNorthStarAccess` on the North Star rows
 * (linuxfoundation/lfx-self-serve-ops#43), and `requireOrgAnalyticsAccess` / `filterReadableAccountIds`
 * on the org-scoped rows (linuxfoundation/lfx-self-serve-ops#44). `requireNorthStarAccess` is stricter
 * than the sibling `requireMarketingAuditorOrLfStaff`: it refuses a project-scoped grant on the `tlf` umbrella.
 *
 * Middleware unit tests (where a gate has them) call it directly — they would keep passing if
 * `router.get('/overview-board', requireDashboardAccess, ...)` had the middleware
 * dropped or reordered. Since that registration *is* the fix, these tests drive real HTTP requests
 * through the assembled router.
 *
 * Only the gate is asserted, but the admitted path still runs the real controller/service code,
 * so Snowflake is mocked to return empty rows (the documented missing-object/no-data default
 * path) rather than left as a real client that could attempt a network connection.
 */

const getPersonas = vi.fn();
const checkAccessStrict = vi.fn();
const checkRootMarketingAuditor = vi.fn();
const execute = vi.fn();
const getAccessAwareOrgs = vi.fn();
const resolveEmployeeView = vi.fn();
const checkSingleAccessStrict = vi.fn();
const resolveOrgLensRollUp = vi.fn();

vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: { getPersonas, checkRootMarketingAuditor },
}));
// The org gate delegates to the real `assertOrgLensRead`; these mock what that helper consumes (the
// caller's grant roster and the `b2b_org#auditor` authorizer), so the real decision logic runs.
vi.mock('../services/org-role-grants.service', () => ({
  OrgRoleGrantsService: class {
    public getAccessAwareOrgs = getAccessAwareOrgs;
  },
}));
vi.mock('../helpers/org-lens-roll-up.helper', () => ({ resolveOrgLensRollUp: (...args: unknown[]) => resolveOrgLensRollUp(...args) }));
vi.mock('../services/org-employee-view.service', () => ({
  OrgEmployeeViewService: class {
    public resolve = resolveEmployeeView;
  },
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = checkSingleAccessStrict;
    public checkAccessStrict = checkAccessStrict;

    // The marketing gates' per-project check. A prototype method (not a field) so a test can
    // `vi.spyOn(AccessCheckService.prototype, 'checkSingleAccess')` to stub a project grant.
    public async checkSingleAccess(): Promise<boolean> {
      return false;
    }
  },
}));
vi.mock('../utils/auth-helper', async (importOriginal) => ({
  ...(await importOriginal<typeof AuthHelper>()),
  getEffectiveUsername: () => 'caller',
}));
vi.mock('../services/snowflake.service', () => ({
  SnowflakeService: {
    getInstance: () => ({ execute }),
    isMissingObjectError: () => false,
  },
}));
// Upstream lookups some handlers make before Snowflake (e.g. project slug resolution) fail fast
// instead of attempting a real broker connection that would stall the route sweep.
vi.mock('../services/nats.service', () => ({
  NatsService: class {
    public request = vi.fn().mockRejectedValue(new Error('NATS is not available in route tests'));
    public shutdown = vi.fn();
    public getCodec = () => ({ encode: () => new Uint8Array(), decode: () => ({}) });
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
    // Read by the production `apiErrorHandler` mounted below.
    getLastOperation: vi.fn(),
  },
}));

const analyticsRouter = (await import('./analytics.route')).default;
const { ProjectService } = await import('../services/project.service');
const { AccessCheckService } = await import('../services/access-check.service');
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use('/api/analytics', analyticsRouter);
  // The production error handler, so tests observe the error body a real client receives.
  app.use(apiErrorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  vi.clearAllMocks();
  execute.mockResolvedValue({ rows: [] });
  // Default: a caller with no grant roster entries whom the authorizer does not admit.
  getAccessAwareOrgs.mockResolvedValue({ resolved: new Map(), upstreamFailed: false, degraded: false });
  checkSingleAccessStrict.mockResolvedValue(false);
  checkAccessStrict.mockImplementation(
    async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, false]))
  );
  resolveEmployeeView.mockResolvedValue({ eligible: false, reason: 'no-employer' });
});

describe.each([
  ['/engagement-attendance-trend', 'foundationSlug'],
  ['/engagement-group-attendance', 'foundationSlug'],
  ['/engagement-meeting-participation', 'foundationSlug'],
  ['/engagement-newsletter-performance', 'foundationSlug'],
  ['/engagement-newsletter-recipients', 'foundationSlug'],
  ['/engagement-non-member-participation', 'foundationSlug'],
  ['/engagement-org-participation', 'foundationSlug'],
  ['/engagement-representatives', 'foundationSlug'],
  ['/events-registration-forecast', 'foundationSlug'],
  // The event id rides ahead of the slug so the gate still reads the foundation it is testing.
  ['/events-registration-forecast-curve', 'eventId=evt-1&foundationSlug'],
  ['/events-registration-history', 'eventId=evt-1&foundationSlug'],
  ['/events-past', 'foundationSlug'],
  ['/events-at-a-glance', 'foundationSlug'],
  ['/events-registrations-growth', 'foundationSlug'],
  ['/events-revenue', 'foundationSlug'],
  ['/events-speakers', 'foundationSlug'],
  ['/events-organizations', 'foundationSlug'],
  ['/events-speaker-proposals', 'foundationSlug'],
  ['/events-sponsorship', 'foundationSlug'],
  ['/events-geography', 'foundationSlug'],
  ['/members-growth', 'foundationSlug'],
  ['/members-tiers', 'foundationSlug'],
  ['/members-directory', 'foundationSlug'],
  ['/members-directory-tiers', 'foundationSlug'],
  ['/members-at-risk', 'foundationSlug'],
  ['/members-renewals', 'foundationSlug'],
  ['/members-board-attendance', 'foundationSlug'],
  ['/members-nps', 'foundationSlug'],
  ['/members-churn', 'foundationSlug'],
  ['/members-churn-departures', 'year=2025&foundationSlug'],
  ['/non-members-orgs', 'foundationSlug'],
  ['/non-members-people', 'foundationSlug'],
  ['/non-members-conversion', 'foundationSlug'],
  ['/training-enrollment', 'foundationSlug'],
  ['/training-courses', 'foundationSlug'],
  ['/overview-participating-orgs', 'foundationSlug'],
  ['/overview-nps', 'foundationSlug'],
  ['/overview-churn', 'foundationSlug'],
  ['/overview-outstanding-balance', 'foundationSlug'],
  ['/overview-events', 'foundationSlug'],
  ['/overview-board', 'foundationSlug'],
  ['/overview-code', 'foundationSlug'],
  ['/overview-newsletters', 'foundationSlug'],
])('analytics router — dashboard access gate on %s', (path, slugParam) => {
  it('refuses a caller without ED or LF Staff access', async () => {
    getPersonas.mockResolvedValue({ personas: [], isLFStaff: false, isRootWriter: false, personaProjects: {} });

    const res = await fetch(`${baseUrl}/api/analytics${path}?${slugParam}=cncf`);

    expect(res.status).toBe(403);
  });

  it('admits LF Staff past the gate', async () => {
    getPersonas.mockResolvedValue({ personas: [], isLFStaff: true, isRootWriter: false, personaProjects: {} });

    const res = await fetch(`${baseUrl}/api/analytics${path}?${slugParam}=cncf`);

    expect(res.status).toBe(200);
    expect(getPersonas).toHaveBeenCalled();
  });

  it('refuses an ED scoped to a different foundation', async () => {
    getPersonas.mockResolvedValue({
      personas: ['executive-director'],
      isLFStaff: false,
      isRootWriter: false,
      personaProjects: { 'executive-director': [{ projectSlug: 'kubernetes' }] },
    });

    const res = await fetch(`${baseUrl}/api/analytics${path}?${slugParam}=cncf`);

    expect(res.status).toBe(403);
  });

  it('admits an ED scoped to the requested foundation', async () => {
    getPersonas.mockResolvedValue({
      personas: ['executive-director'],
      isLFStaff: false,
      isRootWriter: false,
      personaProjects: { 'executive-director': [{ projectSlug: 'cncf' }] },
    });

    const res = await fetch(`${baseUrl}/api/analytics${path}?${slugParam}=cncf`);

    expect(res.status).toBe(200);
    expect(getPersonas).toHaveBeenCalled();
  });
});

describe.each(['/member-retention', '/member-acquisition', '/engaged-community', '/flywheel-conversion'])(
  'analytics router — North Star gate on %s',
  (path) => {
    // Vitest auto-loads apps/lfx-one/.env, so an ambient LFX_MARKETING_OPS_FGA_ENABLED=true would send
    // the denial tests down the flag-on path; clearAllMocks also keeps mockResolvedValue implementations.
    beforeEach(() => {
      delete process.env[ServerFeatureFlag.MarketingOpsFga];
      checkRootMarketingAuditor.mockReset();
    });

    afterEach(() => {
      delete process.env[ServerFeatureFlag.MarketingOpsFga];
    });

    it('refuses a caller without ED, LF Staff or marketing access', async () => {
      getPersonas.mockResolvedValue({ personas: [], isLFStaff: false, isRootWriter: false, personaProjects: {} });

      const res = await fetch(`${baseUrl}/api/analytics${path}?foundationSlug=cncf`);

      expect(res.status).toBe(403);
      expect(execute).not.toHaveBeenCalled();
    });

    it('refuses an ED scoped to a different foundation', async () => {
      getPersonas.mockResolvedValue({
        personas: ['executive-director'],
        isLFStaff: false,
        isRootWriter: false,
        personaProjects: { 'executive-director': [{ projectSlug: 'kubernetes' }] },
      });

      const res = await fetch(`${baseUrl}/api/analytics${path}?foundationSlug=cncf`);

      expect(res.status).toBe(403);
      expect(execute).not.toHaveBeenCalled();
    });

    it('admits an ED scoped to the requested foundation', async () => {
      getPersonas.mockResolvedValue({
        personas: ['executive-director'],
        isLFStaff: false,
        isRootWriter: false,
        personaProjects: { 'executive-director': [{ projectSlug: 'cncf' }] },
      });

      const res = await fetch(`${baseUrl}/api/analytics${path}?foundationSlug=cncf`);

      expect(res.status).toBe(200);
    });

    it('admits LF Staff past the gate', async () => {
      getPersonas.mockResolvedValue({ personas: [], isLFStaff: true, isRootWriter: false, personaProjects: {} });

      const res = await fetch(`${baseUrl}/api/analytics${path}?foundationSlug=cncf`);

      expect(res.status).toBe(200);
    });

    it('admits a root marketing_auditor grantee when marketing-ops FGA is on', async () => {
      process.env[ServerFeatureFlag.MarketingOpsFga] = 'true';
      getPersonas.mockResolvedValue({ personas: [], isLFStaff: false, isRootWriter: false, personaProjects: {} });
      checkRootMarketingAuditor.mockResolvedValue(true);

      const res = await fetch(`${baseUrl}/api/analytics${path}?foundationSlug=cncf`);

      expect(res.status).toBe(200);
      expect(checkRootMarketingAuditor).toHaveBeenCalled();
    });

    it('refuses a project-scoped grant on the tlf umbrella aggregate when marketing-ops FGA is on', async () => {
      process.env[ServerFeatureFlag.MarketingOpsFga] = 'true';
      getPersonas.mockResolvedValue({ personas: [], isLFStaff: false, isRootWriter: false, personaProjects: {} });
      checkRootMarketingAuditor.mockResolvedValue(false);
      const projectLookup = vi.spyOn(ProjectService.prototype, 'getProjectIdBySlug').mockResolvedValue({ uid: 'uid-tlf', slug: 'tlf', exists: true });
      const projectGrant = vi.spyOn(AccessCheckService.prototype, 'checkSingleAccess').mockResolvedValue(true);

      try {
        const res = await fetch(`${baseUrl}/api/analytics${path}?foundationSlug=tlf`);

        expect(res.status).toBe(403);
        expect(execute).not.toHaveBeenCalled();
      } finally {
        projectLookup.mockRestore();
        projectGrant.mockRestore();
      }
    });
  }
);

// Synthetic 18-char account ids — fixtures never carry a real customer's id (lfx-self-serve-ops#35).
const OWN = '001EXAMPLEOWN00AAA';
const VICTIM = '001EXAMPLEOTHER0AA';

/**
 * A caller who is a board member of `boardMemberOf` (a persona, never an access grant) and holds an
 * org permission on `grants` — seen by both the grant roster and the batched `b2b_org#auditor` check.
 */
function caller({ boardMemberOf = [], grants = [] }: { boardMemberOf?: string[]; grants?: string[] }): void {
  const organizations = boardMemberOf.map((accountId) => ({ accountId, accountName: 'Org', uid: accountId }));
  getPersonas.mockResolvedValue({
    personas: boardMemberOf.length > 0 ? ['board-member'] : ['contributor'],
    isLFStaff: false,
    isRootWriter: false,
    personaProjects: {},
    organizations,
    error: null,
  });
  getAccessAwareOrgs.mockResolvedValue({
    resolved: new Map(grants.map((uid) => [uid, { roleSource: 'direct-writer' }])),
    upstreamFailed: false,
    degraded: false,
  });
  checkAccessStrict.mockImplementation(
    async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, grants.includes(r.id)]))
  );
}

/** Whether any Snowflake query ran with this account id among its binds. */
function queried(accountId: string): boolean {
  return JSON.stringify(execute.mock.calls).includes(accountId);
}

// Discovered from the assembled router, so a row added later is swept without editing a list — the
// gap the org rows fell into when the Org Lens prefix was gated but these were not.
const routePaths = analyticsRouter.stack.flatMap((layer) => (typeof layer.route?.path === 'string' ? [layer.route.path] : []));

// Every row that reads an organization's Snowflake data by the caller-supplied account id. The sweep
// pins this set from both sides: each listed row must actually reach Snowflake for an admitted
// account (so its "never for an ungranted one" assertion is not vacuous), and any other row that
// starts querying by account id fails until it is added here — and therefore gated.
const ORG_SCOPED_ROWS = new Set([
  '/certified-employees',
  '/membership-tier',
  '/organization-maintainers',
  '/organization-contributors',
  '/training-enrollments',
  '/event-attendance-monthly',
  '/org-contributors-monthly',
  '/org-contributors-project-distribution',
  '/org-maintainers-monthly',
  '/org-maintainers-distribution',
  '/org-maintainers-key-members',
  '/org-event-attendees-monthly',
  '/org-event-speakers-monthly',
  '/org-training-enrollments-monthly',
  '/org-training-enrollments-distribution',
  '/org-certified-employees-monthly',
  '/org-certified-employees-distribution',
  '/org-foundation-coverage',
  '/org-involvement-contributors-monthly',
  '/org-involvement-maintainers-monthly',
  '/org-involvement-event-attendance-monthly',
  '/org-lens-account-context',
]);

describe('analytics router — no row reads an organization the caller holds no access to', () => {
  const request = (path: string, accountId: string): Promise<Response> =>
    fetch(`${baseUrl}/api/analytics${path}?accountId=${accountId}&accountIds=${accountId}&foundationSlug=cncf&projectSlug=cncf&slugs=cncf`);

  it('lists only rows the router actually serves', () => {
    expect(routePaths).toEqual(expect.arrayContaining([...ORG_SCOPED_ROWS]));
  });

  it.each(routePaths)('%s never queries Snowflake with an ungranted account id', async (path) => {
    caller({ grants: [OWN] });

    await (await request(path, OWN)).arrayBuffer();
    expect(queried(OWN)).toBe(ORG_SCOPED_ROWS.has(path));

    execute.mockClear();
    await (await request(path, VICTIM)).arrayBuffer();
    expect(queried(VICTIM)).toBe(false);
  });
});

describe.each([
  ['/membership-tier', 'projectSlug'],
  ['/org-maintainers-key-members', 'foundationSlug'],
])('analytics router — org analytics gate on %s', (path, slugParam) => {
  // Admission is proven by the handler querying Snowflake for the account; with the mocked empty
  // rows the handler then answers its own no-data status, which is not what these tests pin.
  const request = (accountId: string): Promise<Response> => fetch(`${baseUrl}/api/analytics${path}?accountId=${accountId}&${slugParam}=cncf`);

  it('refuses an organization the caller holds no access to (the reported exposure)', async () => {
    caller({ grants: [OWN] });

    const res = await request(VICTIM);

    expect(res.status).toBe(403);
    expect(execute).not.toHaveBeenCalled();
  });

  // Personas shape presentation only; access comes from a permission on the organization.
  it('refuses a board member of the organization who holds no permission on it', async () => {
    caller({ boardMemberOf: [OWN] });

    const res = await request(OWN);

    expect(res.status).toBe(403);
    expect(execute).not.toHaveBeenCalled();
  });

  it('admits an org-grant holder who is not a board member', async () => {
    caller({ grants: [OWN] });

    await request(OWN);

    expect(queried(OWN)).toBe(true);
  });

  it('admits an ungranted caller the authorizer confirms as b2b_org auditor (LF team, cascade)', async () => {
    caller({});
    checkSingleAccessStrict.mockResolvedValue(true);

    await request(OWN);

    expect(queried(OWN)).toBe(true);
    expect(checkSingleAccessStrict).toHaveBeenCalledWith(expect.anything(), { resource: 'b2b_org', id: OWN, access: 'auditor' });
  });

  it('answers 503, not 403, when the grant lookup failed and the authorizer does not admit the caller', async () => {
    caller({});
    getAccessAwareOrgs.mockResolvedValue({ resolved: new Map(), upstreamFailed: true, degraded: false });

    const res = await request(OWN);

    expect(res.status).toBe(503);
    expect(execute).not.toHaveBeenCalled();
  });

  // The id authorized must be the id queried: the non-canonical 15-char form is refused outright.
  it('rejects the 15-char form of an organization the caller can read', async () => {
    caller({ grants: [OWN] });

    const res = await request(OWN.slice(0, 15));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ errors: [expect.objectContaining({ field: 'accountId' })] });
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('analytics router — org-lens-account-context resolves only accounts the caller may read', () => {
  it('resolves only the accounts the caller holds a permission on', async () => {
    caller({ grants: [OWN] });

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${OWN},${VICTIM}`);

    expect(res.status).toBe(200);
    expect(queried(OWN)).toBe(true);
    expect(queried(VICTIM)).toBe(false);
  });

  it('returns an empty list without querying when no requested account is readable', async () => {
    caller({ boardMemberOf: [VICTIM] });

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${VICTIM}`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  });

  // A batch of made-up ids must not become one authorizer round-trip per id.
  it('checks the whole batch with one authorizer call', async () => {
    caller({ grants: [OWN] });
    const madeUp = Array.from({ length: 49 }, (_, index) => `001EXAMPLEZZ${String(index).padStart(3, '0')}AAA`);

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${[OWN, ...madeUp].join(',')}`);

    expect(res.status).toBe(200);
    expect(queried(OWN)).toBe(true);
    expect(madeUp.some(queried)).toBe(false);
    expect(checkAccessStrict).toHaveBeenCalledTimes(1);
    expect(checkSingleAccessStrict).not.toHaveBeenCalled();
  });

  // Same two independent sources as the single-org gate (assertOrgLensRead): either one admits.
  it('includes an org the caller holds only a roster grant on, without asking the authorizer for it', async () => {
    caller({ grants: [OWN] });
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, false]))
    );

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${OWN},${VICTIM}`);

    expect(res.status).toBe(200);
    expect(queried(OWN)).toBe(true);
    expect(queried(VICTIM)).toBe(false);
    expect(checkAccessStrict).toHaveBeenCalledWith(expect.anything(), [{ resource: 'b2b_org', id: VICTIM, access: 'auditor' }]);
  });

  it('includes an org only the authorizer admits (LF team, cascade, key contact)', async () => {
    caller({});
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, r.id === OWN]))
    );

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${OWN},${VICTIM}`);

    expect(res.status).toBe(200);
    expect(queried(OWN)).toBe(true);
    expect(queried(VICTIM)).toBe(false);
  });

  it('fails closed with 503 when the authorizer cannot answer for an id the roster did not resolve', async () => {
    caller({ grants: [OWN] });
    checkAccessStrict.mockRejectedValue(new Error('authorizer down'));

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${OWN},${VICTIM}`);

    expect(res.status).toBe(503);
    expect(execute).not.toHaveBeenCalled();
  });

  // A denial is only verified once the roster loaded: with it down, "no" could be a missed grant.
  it('fails closed with 503 when the roster failed and the authorizer does not admit an id', async () => {
    caller({});
    getAccessAwareOrgs.mockResolvedValue({ resolved: new Map(), upstreamFailed: true, degraded: false });

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${OWN}`);

    expect(res.status).toBe(503);
    expect(execute).not.toHaveBeenCalled();
  });
});

const FAMILY_READ_ROWS = new Set<string>([
  '/org-foundation-coverage',
  '/org-involvement-contributors-monthly',
  '/org-involvement-maintainers-monthly',
  '/org-involvement-event-attendance-monthly',
]);

// The all employee view (epic #5845): an employee with no grant on the company. Only the four Overview involvement rows
// return aggregate counts and opt in; every other org-scoped analytics row must keep refusing them (it would answer unredacted).
const EMPLOYEE_VIEW_ROWS = new Set([
  '/org-foundation-coverage',
  '/org-involvement-contributors-monthly',
  '/org-involvement-maintainers-monthly',
  '/org-involvement-event-attendance-monthly',
]);

describe('analytics router — the all employee view is admitted only on the Overview involvement rows', () => {
  beforeEach(() => {
    process.env[ServerFeatureFlag.OrgLensEmployeeView] = 'true';
    caller({});
    resolveEmployeeView.mockResolvedValue({ eligible: true });
  });

  afterEach(() => {
    delete process.env[ServerFeatureFlag.OrgLensEmployeeView];
  });

  it('lists only rows the router actually serves', () => {
    expect(routePaths).toEqual(expect.arrayContaining([...EMPLOYEE_VIEW_ROWS]));
  });

  it.each(routePaths.filter((path) => ORG_SCOPED_ROWS.has(path) && path !== '/org-lens-account-context'))('%s: employee view', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${OWN}&foundationSlug=cncf&projectSlug=cncf`);
    await res.arrayBuffer();

    if (EMPLOYEE_VIEW_ROWS.has(path)) {
      expect(res.status).not.toBe(403);
      expect(queried(OWN)).toBe(true);
    } else {
      expect(res.status).toBe(403);
      expect(queried(OWN)).toBe(false);
    }
  });
});

describe('analytics router — the Overview key resolver runs first on every Overview row', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const ACCOUNT_ID = '0014100000BetaAAAA';
  interface RouteLayer {
    route?: { path: string; methods: Record<string, boolean>; stack: { handle: { name: string } }[] };
  }

  // Every Overview row follows the `/org-involvement-*` / `/org-foundation-*` naming, so a new one is enumerated here
  // whether or not it mounts the resolver, and fails below if it does not.
  const overviewPaths = (analyticsRouter.stack as RouteLayer[])
    .map((layer) => layer.route)
    .filter((route): route is NonNullable<RouteLayer['route']> => !!route?.methods['get'] && /^\/org-(involvement|foundation)-/.test(route.path))
    .map((route) => route);

  const askedForLfStaff = () =>
    checkAccessStrict.mock.calls.some(([, resources]) =>
      (resources as { resource: string; id: string }[]).some((r) => r.resource === 'team' && r.id === 'lf-staff')
    );

  beforeEach(() => {
    vi.stubEnv('LFX_ORG_LENS_CDP_OVERVIEW', 'true');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('finds the four Overview rows the page reads', () => {
    expect(overviewPaths.map((route) => route.path).sort()).toEqual(
      expect.arrayContaining([
        '/org-foundation-coverage',
        '/org-involvement-contributors-monthly',
        '/org-involvement-event-attendance-monthly',
        '/org-involvement-maintainers-monthly',
      ])
    );
  });

  it.each(overviewPaths.map((route) => [route.path, route] as const))('%s mounts the resolver as its first handler', (_path, route) => {
    expect(route.stack[0]?.handle.name).toBe('cdpCompanyKeyResolver');
  });

  it.each(overviewPaths.map((route) => route.path))('%s refuses a CDP id to a caller who is not LF staff, before the account check', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${CDP_ID}`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
    expect(askedForLfStaff()).toBe(true);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(overviewPaths.map((route) => route.path))('%s refuses a CDP id to a global org admin who is not LF staff', async (path) => {
    // Admitted to every team but lf-staff: the former global org admins audience gains nothing.
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, r.id !== 'lf-staff']))
    );

    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${CDP_ID}`);

    expect(res.status).toBe(404);
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(overviewPaths.map((route) => route.path))('%s keeps the account check for an account id, without the LF-staff check', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${ACCOUNT_ID}`);

    expect(res.status).toBe(403);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
    expect(askedForLfStaff()).toBe(false);
  });
});

describe('analytics router — a family roll-up key on the Overview rows goes through the roll-up gate', () => {
  const ROLL_UP_KEY = 'family-0014100000BetaAAAA';
  const MEMBER = { uid: '0014100000BetaAAAA', accountId: '0014100000BetaAAAA', name: 'Beta Co', logoUrl: null };
  interface RouteLayer {
    route?: { path: string; methods: Record<string, boolean>; stack: { handle: { name: string } }[] };
  }

  const overviewRoutes = (analyticsRouter.stack as RouteLayer[])
    .map((layer) => layer.route)
    .filter((route): route is NonNullable<RouteLayer['route']> => !!route?.methods['get'] && /^\/org-(involvement|foundation)-/.test(route.path));
  const overviewPaths = overviewRoutes.map((route) => route.path);

  beforeEach(() => {
    resolveOrgLensRollUp.mockResolvedValue({ rollUpKey: ROLL_UP_KEY, rootUid: MEMBER.uid, members: [MEMBER], complete: true, excludedCount: 0 });
  });

  it.each(overviewRoutes.map((route) => [route.path, route] as const))('%s runs the roll-up resolver right after the CDP resolver', (_path, route) => {
    expect(route.stack[1]?.handle.name).toBe('overviewRollUpKeyResolver');
  });

  it.each(overviewPaths)('%s refuses a caller the roll-up gate refuses, before any warehouse read', async (path) => {
    const { MicroserviceError } = await import('../errors');
    resolveOrgLensRollUp.mockRejectedValue(new MicroserviceError('refused', 403, 'FORBIDDEN', { operation: 'test', service: 'LFX_V2_SERVICE' }));

    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${ROLL_UP_KEY}`);

    expect(res.status).toBe(403);
    expect(execute).not.toHaveBeenCalled();
  });

  it.each(overviewPaths)('%s never sends a family key to the single-company account check', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${ROLL_UP_KEY}`);
    await res.arrayBuffer();

    expect(resolveOrgLensRollUp).toHaveBeenCalledWith(expect.anything(), ROLL_UP_KEY, 'require_overview_roll_up');
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it.each(overviewPaths)('%s refuses a company outside the roll-up with a 400', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${ROLL_UP_KEY}&company=0014100000GammaAAA`);

    expect(res.status).toBe(400);
    expect(execute).not.toHaveBeenCalled();
  });

  it('serves a family read on every Overview row', () => {
    expect([...FAMILY_READ_ROWS].sort()).toEqual([...overviewPaths].sort());
  });

  it.each([...FAMILY_READ_ROWS])('%s answers the family from the served companies, uncached by the browser', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${ROLL_UP_KEY}`);
    const body = (await res.json()) as { accountId: string; organizations: unknown };

    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(body.accountId).toBe(ROLL_UP_KEY);
    expect(body.organizations).toEqual([{ accountId: MEMBER.accountId, name: MEMBER.name }]);
    expect(execute.mock.calls.some(([, binds]) => Array.isArray(binds) && binds.includes(MEMBER.accountId))).toBe(true);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });
});

describe('analytics router — a company row with no family read refuses a family roll-up key with a 400', () => {
  const ROLL_UP_KEY = 'family-0014100000BetaAAAA';
  const refusingRows = [...ORG_SCOPED_ROWS].filter((path) => !FAMILY_READ_ROWS.has(path) && path !== '/org-lens-account-context');

  it.each(refusingRows)('%s answers 400 before any read', async (path) => {
    const res = await fetch(`${baseUrl}/api/analytics${path}?accountId=${ROLL_UP_KEY}&foundationSlug=cncf&projectSlug=cncf`);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ errors: [expect.objectContaining({ field: 'accountId' })] });
    expect(resolveOrgLensRollUp).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it('/org-lens-account-context answers 400 for a family key among the accountIds before any read', async () => {
    caller({ grants: [OWN] });

    const res = await fetch(`${baseUrl}/api/analytics/org-lens-account-context?accountIds=${OWN},${ROLL_UP_KEY}`);

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ errors: [expect.objectContaining({ field: 'accountIds' })] });
    expect(resolveOrgLensRollUp).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
});
