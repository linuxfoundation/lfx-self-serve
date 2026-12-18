// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as require-executive-director.middleware.spec.ts: the import graph transitively
// reaches Angular's partially-compiled @angular/common, which needs the JIT compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for the Org Lens read gate.
 *
 * The middleware has its own unit tests, but those call it directly — they would keep passing if the
 * `router.use('/:orgUid/lens', …)` registration were deleted, moved below a route, or scoped so
 * narrowly that it missed the `:accountId` routes. Since that registration *is* the fix for the
 * cross-org exposure, these tests drive real HTTP requests through the assembled router.
 *
 * Only the gate is asserted. A blocked request must be refused with 403; an admitted one only has to
 * get *past* the gate — whatever the downstream handler then does with no upstreams configured is
 * irrelevant here and deliberately not stubbed, which keeps this test from re-encoding every
 * controller's wiring.
 */

const getAccessAwareOrgs = vi.fn();
const getRollUpSet = vi.fn();
const checkSingleAccessStrict = vi.fn();
const proxyRequest = vi.fn();
const proxyRequestWithResponse = vi.fn();
const resolveOrgLensEdit = vi.fn();
let lfStaffStub = false;
const checkLFStaff = vi.fn(async () => lfStaffStub);

// The read gate asks the authorizer for `b2b_org:<uid>#auditor` alongside the roster; unmocked, the
// real service would hit the bare `proxyRequest` stub and turn every ungranted case into a 503.
const checkAccessStrict = vi.fn();
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = checkSingleAccessStrict;
    // The CDP audience check of the Overview key resolver (`team:lf-staff#member`).
    public checkAccessStrict = checkAccessStrict;
  },
}));
vi.mock('../services/org-role-grants.service', () => ({
  OrgRoleGrantsService: class {
    public getAccessAwareOrgs = getAccessAwareOrgs;
    public getRollUpSet = getRollUpSet;
  },
}));
// Epic #5845: the employee-view verdict is the only thing the profile-hiding tests vary; its own spec covers the proofs.
const resolveEmployeeView = vi.fn();
vi.mock('../services/org-employee-view.service', () => ({
  OrgEmployeeViewService: class {
    public resolve = resolveEmployeeView;
  },
}));
vi.mock('../services/microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
    public proxyRequestWithResponse = proxyRequestWithResponse;
  },
}));
// #3136: the edit decision has its own unit spec; here only the route's wiring and mapping are asserted.
vi.mock('../helpers/org-lens-edit-access.helper', () => ({ resolveOrgLensEdit }));

// The all employee view's route guard is covered by its own spec; here only that the right routes mount it matters.
let employeeViewStub = false;
vi.mock('../middleware/block-employee-view.middleware', () => ({
  blockEmployeeView: (_req: unknown, res: { status: (code: number) => { json: (body: unknown) => void } }, next: () => void) =>
    employeeViewStub ? res.status(403).json({ code: 'EMPLOYEE_VIEW_FORBIDDEN' }) : next(),
}));
// `isImpersonating` is needed because the LFXV2-3288 logo route now runs `blockDuringImpersonation`
// before its raw body parser (mirrors profile.route.ts's picture-upload gate). A partial mock that
// omitted it would make the middleware call `undefined(req)` and 500 every test in this file.
// Toggled via `impersonatingStub` so the impersonation-blocked scenario can flip it per test.
let impersonatingStub = false;
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: () => 'jdoe', isImpersonating: () => impersonatingStub }));
// No route in this file asks `lf-staff#member` any more — the ROI gate that did was removed with #6682.
// The mock stays so the ROI suite can assert the check is never reached, and so a reinstated gate fails loudly
// here rather than reaching the real persona service.
vi.mock('../utils/persona-helper', () => ({ personaDetectionService: { checkLFStaff: () => checkLFStaff() } }));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => Date.now()),
    success: vi.fn(),
  },
}));

const orgsRouter = (await import('./orgs.route')).default;

const GRANTED = '0014100000Te2ovAAB';
const UNGRANTED = '0014100000BetaAAAA';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use('/api/orgs', orgsRouter);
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
  impersonatingStub = false;
  employeeViewStub = false;
  lfStaffStub = false;
  getAccessAwareOrgs.mockResolvedValue({ resolved: new Map([[GRANTED, { roleSource: 'direct-writer' }]]), upstreamFailed: false });
  checkSingleAccessStrict.mockResolvedValue(false);
  checkAccessStrict.mockImplementation(
    async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, false]))
  );
  resolveEmployeeView.mockResolvedValue({ eligible: false, reason: 'no-employer' });
  delete process.env['LFX_ORG_LENS_EMPLOYEE_VIEW_ENABLED'];
});

describe('orgs router — all employee view event panels (#5851)', () => {
  it.each(['attendees', 'speakers'])('answers 403 on the per-event %s route in the employee view, past or upcoming alike', async (panel) => {
    employeeViewStub = true;

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/events/evt-1/${panel}`);

    expect(res.status).toBe(403);
  });

  it.each(['attendees', 'speakers'])('lets the full view past the block on the per-event %s route', async (panel) => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/events/evt-1/${panel}`);

    expect(res.status).not.toBe(403);
  });

  it('keeps the events list, summary and foundations readable in the employee view', async () => {
    employeeViewStub = true;

    for (const path of ['', '/summary', '/foundations']) {
      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/events${path}`);
      expect(res.status).not.toBe(403);
    }
  });
});

describe('orgs router — Org Lens read gate', () => {
  // `:orgUid` and `:accountId` name the same SFID; both must be gated, which is why the mount sits on
  // the shared `/lens` prefix rather than on individual routes.
  it.each([
    ['people roster (:orgUid)', `/lens/people/all`],
    ['events (:accountId)', `/lens/events`],
    ['memberships', `/lens/memberships/active`],
    ['contributions', `/lens/contributions/summary`],
    ['the read-check probe (#2961)', `/lens/read-check`],
  ])('refuses %s for an org the caller holds no grant on', async (_label, path) => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}${path}`);

    expect(res.status).toBe(403);
  });

  // #2961: the page reads this probe as the server's verdict — 403 when refused, 204 when admitted (by
  // the roster, or by the authorizer alone, e.g. a key contact that no roster lists). The FORBIDDEN code
  // on the body is the gate helper's own contract, covered by its spec.
  it('answers the read-check probe with 403 when refused and 204 when admitted', async () => {
    expect((await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/read-check`)).status).toBe(403);

    const admitted = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/read-check`);
    expect(admitted.status).toBe(204);
    // A per-user verdict must never be reused from a cache after the grant changes.
    expect(admitted.headers.get('cache-control')).toBe('no-store');

    checkSingleAccessStrict.mockResolvedValue(true);
    expect((await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/read-check`)).status).toBe(204);
  });

  // #3136: the edit-affordance probe sits behind the same read gate and reports the edit decision as a
  // fail-closed boolean — an unverifiable decision must not show controls.
  it('answers the edit-check probe only past the read gate, mapping the edit decision to canEdit', async () => {
    expect((await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/edit-check`)).status).toBe(403);
    expect(resolveOrgLensEdit).not.toHaveBeenCalled();

    resolveOrgLensEdit.mockResolvedValue({ kind: 'allowed' });
    const allowed = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/edit-check`);
    expect(allowed.status).toBe(200);
    expect(await allowed.json()).toEqual({ canEdit: true });
    expect(allowed.headers.get('cache-control')).toBe('no-store');

    for (const decision of [{ kind: 'denied' }, { kind: 'unverifiable', path: '/access-check' }]) {
      resolveOrgLensEdit.mockResolvedValue(decision);
      expect(await (await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/edit-check`)).json()).toEqual({ canEdit: false });
    }
  });

  it('admits a granted org past the gate', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/people/all`);

    expect(res.status).not.toBe(403);
    // The gate must have run and allowed it — without this the assertion above also holds when the
    // gate is absent entirely, which is exactly the regression these tests exist to catch.
    expect(getAccessAwareOrgs).toHaveBeenCalled();
  });

  it('admits an org the roster does not list when the authorizer confirms auditor (LF team, cascade, key contact)', async () => {
    // Spec 044 / DR-001: the gate asks `b2b_org:<uid>#auditor` instead of consulting a team list.
    checkSingleAccessStrict.mockResolvedValue(true);
    // Asserted as a real 200 rather than `not 403`, which a 503 from the gate's fail-closed branch
    // would also satisfy. This route's only upstream is the query-service employee search, so an
    // empty page is a complete happy path.
    proxyRequest.mockResolvedValue({ resources: [] });

    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/key-contacts/employees`);

    expect(res.status).toBe(200);
    expect(checkSingleAccessStrict).toHaveBeenCalledWith(expect.anything(), { resource: 'b2b_org', id: UNGRANTED, access: 'auditor' });
  });

  it('refuses with 503, not 403, when the grant lookup cannot be completed', async () => {
    getAccessAwareOrgs.mockResolvedValue({ resolved: new Map(), upstreamFailed: true });

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/people/all`);

    // Asserted together: a downstream failure can also surface as 503, so the status alone does not
    // prove the gate produced it.
    expect(res.status).toBe(503);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
  });

  it('does not gate the non-lens identity routes', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/me/role-grants`);

    expect(res.status).not.toBe(403);
  });
});

describe('orgs router — GET /me/roll-up-set (#4126)', () => {
  it('serves the roll-up set from its own handler, not the canonical-record catch-all', async () => {
    const rollUpSet = { families: [], degraded: false, lookupOutcome: 'ok' };
    getRollUpSet.mockResolvedValue(rollUpSet);

    const res = await fetch(`${baseUrl}/api/orgs/me/roll-up-set?refresh=1`);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(rollUpSet);
    expect(getRollUpSet).toHaveBeenCalledWith(expect.anything(), 'jdoe', true, null);
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });
});

// #6682 — the LF-staff gate is gone; `assertOrgLensRead` inside each handler is the only barrier.
describe('orgs router — ROI Metrics access', () => {
  const ROI_PATHS = [
    '/lens/roi/summary',
    '/lens/roi/coverage',
    '/lens/roi/annual',
    '/lens/roi/investment-breakdown',
    '/lens/roi/value-drivers',
    '/lens/roi/projects',
    '/lens/roi/projects/synthetic-project/annual',
    '/lens/roi/projects/synthetic-project',
  ];

  it.each(ROI_PATHS)('admits a caller who is not LF staff to %s', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}${path}`);

    expect(res.status).not.toBe(403);
    expect(checkLFStaff).not.toHaveBeenCalled();
  });

  it.each(ROI_PATHS)('refuses %s to a caller without company read access', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}${path}`);

    expect(res.status).toBe(403);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
  });

  it('admits a session acting as another user, as any other read does', async () => {
    impersonatingStub = true;

    expect((await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/roi/summary`)).status).not.toBe(403);
  });
});

/**
 * #3136 — the Org Lens Access write gate and the list's `canManage` both follow the edit decision. Driven
 * over HTTP so the service mapping (`assertCanManage`) and the controller envelope are covered together:
 * reconnecting the gate to the roster alone, or folding "unverifiable" into a 403/502, fails here.
 */
describe('orgs router — Org Lens Access follows the edit decision', () => {
  const TARGET = encodeURIComponent('member@example.com');
  const writes = (): unknown[][] => proxyRequest.mock.calls.filter((call) => call[3] !== 'GET');

  beforeEach(() => {
    proxyRequest.mockImplementation(async (_req: unknown, _service: unknown, _path: unknown, method: unknown) =>
      method === 'GET' ? { writers: [], auditors: [] } : undefined
    );
  });

  it('lets an allowed caller remove a principal', async () => {
    resolveOrgLensEdit.mockResolvedValue({ kind: 'allowed' });

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/access/users/${TARGET}`, { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect((await res.json()).canManage).toBe(true);
    expect(writes()).toHaveLength(1);
    expect(writes()[0][3]).toBe('DELETE');
  });

  it('refuses a denied caller with 403 FORBIDDEN before any write', async () => {
    resolveOrgLensEdit.mockResolvedValue({ kind: 'denied' });

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/access/users/${TARGET}`, { method: 'DELETE' });

    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('FORBIDDEN');
    expect(writes()).toHaveLength(0);
  });

  it('answers an unverifiable decision with a retriable 503, not a 403 or a 502, before any write', async () => {
    resolveOrgLensEdit.mockResolvedValue({ kind: 'unverifiable', path: '/access-check' });

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/access/users/${TARGET}`, { method: 'DELETE' });

    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('ROLE_GRANTS_UNAVAILABLE');
    expect(writes()).toHaveLength(0);
  });

  it('reports canManage only for an allowed decision', async () => {
    for (const [decision, expected] of [
      [{ kind: 'allowed' }, true],
      [{ kind: 'denied' }, false],
      [{ kind: 'unverifiable', path: '/access-check' }, false],
    ] as const) {
      resolveOrgLensEdit.mockResolvedValue(decision);
      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/access/users`);
      expect(res.status).toBe(200);
      expect((await res.json()).canManage).toBe(expected);
    }
  });
});

/**
 * LFXV2-3288 — the logo upload route's `express.raw()` middleware and its 413-conversion handler.
 * Router-level (real HTTP, real body-size enforcement) because the size limit and content-type
 * filter are configured on the route registration, not inside the controller — a unit test that
 * calls the controller directly would keep passing even if the raw-parser wiring were removed.
 */
describe('orgs router — POST /uid/:uid/logo', () => {
  const UID = '0014100000Te2ovAAB';
  const rawOrg = { uid: UID, name: 'Acme', logo_url: 'https://cdn.example.com/logo.png?v=1' };

  it('parses an allowed content type as a raw buffer and proxies it', async () => {
    proxyRequestWithResponse.mockResolvedValue({ data: rawOrg, status: 200, statusText: 'OK', headers: { etag: 'W/"etag-1"' } });
    proxyRequest.mockResolvedValue(rawOrg);
    const body = Buffer.from('fake-svg-bytes');

    const res = await fetch(`${baseUrl}/api/orgs/uid/${UID}/logo`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/svg+xml' },
      body,
    });

    expect(res.status).toBe(200);
    expect(proxyRequest).toHaveBeenCalledWith(expect.anything(), 'LFX_V2_SERVICE', `/b2b_orgs/${UID}/logo`, 'POST', undefined, expect.any(Buffer), {
      'Content-Type': 'image/svg+xml',
      'If-Match': 'W/"etag-1"',
    });
  });

  it('rejects a disallowed content type with a 400 and never forwards it upstream', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/uid/${UID}/logo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: Buffer.from('not-an-image'),
    });

    // express.raw()'s type filter skips parsing for a non-matching content-type, so req.body is
    // never populated as a Buffer; the controller's own empty-body check then rejects it (400),
    // rather than ever forwarding to member-service.
    expect(res.status).toBe(400);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it.each(['image/png', 'image/jpeg'])('rejects %s with a 400 now that logos are SVG-only', async (contentType) => {
    const res = await fetch(`${baseUrl}/api/orgs/uid/${UID}/logo`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: Buffer.from('raster-bytes'),
    });

    expect(res.status).toBe(400);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('converts an oversized body to 413 rather than a generic 500', async () => {
    // MAX_ORG_LOGO_SIZE_BYTES is enforced by express.raw({ limit }); one byte over it must trip
    // handleLogoUploadParseError's entity.too.large branch.
    const { MAX_ORG_LOGO_SIZE_BYTES } = await import('@lfx-one/shared/constants');
    const oversized = Buffer.alloc(MAX_ORG_LOGO_SIZE_BYTES + 1);

    const res = await fetch(`${baseUrl}/api/orgs/uid/${UID}/logo`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/svg+xml' },
      body: oversized,
    });

    expect(res.status).toBe(413);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  /**
   * PR #1583 — pins that `blockDuringImpersonation` is wired on this route (not just imported).
   * Without a router-level assertion, a future refactor could drop the middleware and every other
   * test in this file would still pass, since they exercise the raw parser + proxy path with
   * impersonation off. The middleware's own unit tests can't catch a wiring regression here.
   */
  it('refuses the upload with 403 while impersonating and never forwards it upstream', async () => {
    impersonatingStub = true;

    const res = await fetch(`${baseUrl}/api/orgs/uid/${UID}/logo`, {
      method: 'POST',
      headers: { 'Content-Type': 'image/svg+xml' },
      body: Buffer.from('fake-svg-bytes'),
    });

    expect(res.status).toBe(403);
    expect(proxyRequest).not.toHaveBeenCalled();
    expect(proxyRequestWithResponse).not.toHaveBeenCalled();
  });
});

describe('orgs router — Training & Certification in the all employee view', () => {
  const learnerDrillDown = `/lens/training/groups/employees?groupBy=course&groupValue=x&tab=certifications&status=completed`;

  it('answers 403 on the learner drill-down (it lists names) in the employee view', async () => {
    employeeViewStub = true;

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}${learnerDrillDown}`);

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: 'EMPLOYEE_VIEW_FORBIDDEN' });
  });

  it('leaves the drill-down open to a full-view caller', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}${learnerDrillDown}`);

    expect(res.status).not.toBe(403);
  });
});

describe('orgs router — the Overview key resolver runs first on every Overview read', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  // The Overview reads the orgs router serves; each is registered twice, the resolver's route first.
  const OVERVIEW_PATHS = ['/:orgUid/lens/foundations-and-projects', '/:orgUid/lens/training/stats'];
  interface RouteLayer {
    route?: { path: string; methods: Record<string, boolean>; stack: { handle: { name: string } }[] };
  }
  const getRoutes = (orgsRouter.stack as RouteLayer[]).map((layer) => layer.route).filter((route) => !!route?.methods['get']);

  const askedForLfStaff = () =>
    checkAccessStrict.mock.calls.some(([, resources]) =>
      (resources as { resource: string; id: string }[]).some((r) => r.resource === 'team' && r.id === 'lf-staff')
    );

  it.each(OVERVIEW_PATHS)('%s answers first through the resolver', (path) => {
    const first = getRoutes.find((route) => route?.path === path);

    expect(first?.stack[0]?.handle.name).toBe('cdpCompanyKeyResolver');
  });

  it.each(OVERVIEW_PATHS)('%s refuses a CDP id to a caller who is not LF staff, before the org gate', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs${path.replace(':orgUid', CDP_ID)}`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
    expect(askedForLfStaff()).toBe(true);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it.each(OVERVIEW_PATHS)('%s refuses a CDP id to an LF staff member in a "view as" session, without asking', async (path) => {
    impersonatingStub = true;
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, true]))
    );

    const res = await fetch(`${baseUrl}/api/orgs${path.replace(':orgUid', CDP_ID)}`);

    expect(res.status).toBe(404);
    expect(askedForLfStaff()).toBe(false);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it.each(OVERVIEW_PATHS)('%s keeps the org gate for an account id, without the LF-staff check', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs${path.replace(':orgUid', UNGRANTED)}`);

    expect(res.status).toBe(403);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
    expect(askedForLfStaff()).toBe(false);
  });
});

describe('orgs router — the Projects list takes a CDP id; the rest of Projects stays account-only', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  interface RouteLayer {
    route?: { path: string; methods: Record<string, boolean>; stack: { handle: { name: string } }[] };
  }
  const getRoutes = (orgsRouter.stack as RouteLayer[]).map((layer) => layer.route).filter((route) => !!route?.methods['get']);
  const askedForLfStaff = () =>
    checkAccessStrict.mock.calls.some(([, resources]) =>
      (resources as { resource: string; id: string }[]).some((r) => r.resource === 'team' && r.id === 'lf-staff')
    );

  it('answers the Projects list first through the resolver', () => {
    const first = getRoutes.find((route) => route?.path === '/:orgUid/lens/projects');

    expect(first?.stack[0]?.handle.name).toBe('cdpCompanyKeyResolver');
  });

  it('refuses a CDP id on the Projects list to a caller who is not LF staff, before the org gate', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${CDP_ID}/lens/projects`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
    expect(askedForLfStaff()).toBe(true);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it('keeps the org gate for an account id on the Projects list, without the LF-staff check', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/projects`);

    expect(res.status).toBe(403);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
    expect(askedForLfStaff()).toBe(false);
  });

  it.each(['/lens/workspaces', '/lens/projects/search?q=kube', '/lens/projects/kubernetes/hero'])(
    'refuses a CDP id on %s through the org gate, even to LF staff, without reaching the CDP resolver',
    async (path) => {
      checkAccessStrict.mockImplementation(
        async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, true]))
      );

      const res = await fetch(`${baseUrl}/api/orgs/${CDP_ID}${path}`);

      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(askedForLfStaff()).toBe(false);
    }
  );
});

describe('orgs router — the People reads take a CDP id; key contacts, access and addresses stay account-only', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const PEOPLE_PATHS = [
    '/:orgUid/lens/governance-roles',
    '/:orgUid/lens/people/all',
    '/:orgUid/lens/people/former',
    '/:orgUid/lens/people/board-members',
    '/:orgUid/lens/people/committee-members',
    '/:orgUid/lens/people/contributors',
    '/:orgUid/lens/people/event-attendees',
    '/:orgUid/lens/people/trainees',
    '/:orgUid/lens/people/:personKey/detail',
    '/:orgUid/lens/training/filter-options',
  ];
  interface RouteLayer {
    route?: { path: string; methods: Record<string, boolean>; stack: { handle: { name: string } }[] };
  }
  const getRoutes = (orgsRouter.stack as RouteLayer[]).map((layer) => layer.route).filter((route) => !!route?.methods['get']);
  const askedForLfStaff = () =>
    checkAccessStrict.mock.calls.some(([, resources]) =>
      (resources as { resource: string; id: string }[]).some((r) => r.resource === 'team' && r.id === 'lf-staff')
    );
  const pathFor = (path: string, orgUid: string) => path.replace(':orgUid', orgUid).replace(':personKey', 'abc123');

  it.each(PEOPLE_PATHS)('%s answers first through the resolver', (path) => {
    const first = getRoutes.find((route) => route?.path === path);

    expect(first?.stack[0]?.handle.name).toBe('cdpCompanyKeyResolver');
  });

  it.each([...PEOPLE_PATHS, '/:orgUid/lens/training/stats?view=people'])(
    '%s refuses a CDP id to a caller who is not LF staff, before the org gate',
    async (path) => {
      const res = await fetch(`${baseUrl}/api/orgs${pathFor(path, CDP_ID)}`);

      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
      expect(askedForLfStaff()).toBe(true);
      expect(getAccessAwareOrgs).not.toHaveBeenCalled();
    }
  );

  it.each(PEOPLE_PATHS)('%s refuses a CDP id to an LF staff member in a "view as" session, without asking', async (path) => {
    impersonatingStub = true;
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, true]))
    );

    const res = await fetch(`${baseUrl}/api/orgs${pathFor(path, CDP_ID)}`);

    expect(res.status).toBe(404);
    expect(askedForLfStaff()).toBe(false);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it.each(PEOPLE_PATHS)('%s keeps the org gate for an account id, without the LF-staff check', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs${pathFor(path, UNGRANTED)}`);

    expect(res.status).toBe(403);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
    expect(askedForLfStaff()).toBe(false);
  });

  it.each([
    '/lens/people/key-contacts',
    '/lens/access/users',
    '/lens/people/abc123/company-emails',
    '/lens/people/abc123/key-contacts',
    '/lens/people/by-username/jdoe/detail',
  ])('refuses a CDP id on %s through the org gate, even to LF staff, without reaching the CDP resolver', async (path) => {
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, true]))
    );

    const res = await fetch(`${baseUrl}/api/orgs/${CDP_ID}${path}`);

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(askedForLfStaff()).toBe(false);
  });
});

describe('orgs router — the Meetings and Groups reads take a CDP id', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
  const ENGAGEMENT_PATHS = ['/:orgUid/lens/meetings/kpi', '/:orgUid/lens/meetings/spend', '/:orgUid/lens/meetings/influence', '/:orgUid/lens/groups'];
  interface RouteLayer {
    route?: { path: string; methods: Record<string, boolean>; stack: { handle: { name: string } }[] };
  }
  const getRoutes = (orgsRouter.stack as RouteLayer[]).map((layer) => layer.route).filter((route) => !!route?.methods['get']);
  const askedForLfStaff = () =>
    checkAccessStrict.mock.calls.some(([, resources]) =>
      (resources as { resource: string; id: string }[]).some((r) => r.resource === 'team' && r.id === 'lf-staff')
    );

  it.each(ENGAGEMENT_PATHS)('%s answers first through the resolver', (path) => {
    const first = getRoutes.find((route) => route?.path === path);

    expect(first?.stack[0]?.handle.name).toBe('cdpCompanyKeyResolver');
  });

  it.each(ENGAGEMENT_PATHS)('%s refuses a CDP id to a caller who is not LF staff, before the org gate', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs${path.replace(':orgUid', CDP_ID)}`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ code: 'NOT_FOUND' });
    expect(askedForLfStaff()).toBe(true);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it.each(ENGAGEMENT_PATHS)('%s refuses a CDP id to an LF staff member in a "view as" session, without asking', async (path) => {
    impersonatingStub = true;
    checkAccessStrict.mockImplementation(
      async (_req: unknown, resources: { id: string; access: string }[]) => new Map(resources.map((r) => [`${r.id}#${r.access}`, true]))
    );

    const res = await fetch(`${baseUrl}/api/orgs${path.replace(':orgUid', CDP_ID)}`);

    expect(res.status).toBe(404);
    expect(askedForLfStaff()).toBe(false);
    expect(getAccessAwareOrgs).not.toHaveBeenCalled();
  });

  it.each(ENGAGEMENT_PATHS)('%s keeps the org gate for an account id, without the LF-staff check', async (path) => {
    const res = await fetch(`${baseUrl}/api/orgs${path.replace(':orgUid', UNGRANTED)}`);

    expect(res.status).toBe(403);
    expect(getAccessAwareOrgs).toHaveBeenCalled();
    expect(askedForLfStaff()).toBe(false);
  });
});
