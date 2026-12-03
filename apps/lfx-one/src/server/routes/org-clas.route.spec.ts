// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  listClaGroups,
  getPdfUrl,
  getCclaPreview,
  getClaGroupCatalogue,
  getSignOptions,
  requestCorporateSignature,
  getApprovalList,
  updateApprovalList,
  checkPermission,
  listManagers,
  claimInitialManager,
  addManager,
  removeManager,
  getContributorAcknowledgments,
  invalidateAcknowledgment,
  getActivityLog,
  updateEclaAutoCreate,
  assignDesignee,
  nominateDesignee,
} = vi.hoisted(() => ({
  assignDesignee: vi.fn(),
  nominateDesignee: vi.fn(),
  listClaGroups: vi.fn(),
  getPdfUrl: vi.fn(),
  getCclaPreview: vi.fn(),
  getClaGroupCatalogue: vi.fn(),
  getSignOptions: vi.fn(),
  requestCorporateSignature: vi.fn(),
  getApprovalList: vi.fn(),
  updateApprovalList: vi.fn(),
  checkPermission: vi.fn(),
  listManagers: vi.fn(),
  claimInitialManager: vi.fn(),
  addManager: vi.fn(),
  removeManager: vi.fn(),
  getContributorAcknowledgments: vi.fn(),
  invalidateAcknowledgment: vi.fn(),
  getActivityLog: vi.fn(),
  updateEclaAutoCreate: vi.fn(),
}));

vi.mock('../controllers/org-clas.controller', () => ({
  OrgClasController: class {
    public listClaGroups = listClaGroups;
    public getPdfUrl = getPdfUrl;
    public getCclaPreview = getCclaPreview;
    public getClaGroupCatalogue = getClaGroupCatalogue;
    public getSignOptions = getSignOptions;
    public requestCorporateSignature = requestCorporateSignature;
    public getApprovalList = getApprovalList;
    public updateApprovalList = updateApprovalList;
    public checkPermission = checkPermission;
    public listManagers = listManagers;
    public claimInitialManager = claimInitialManager;
    public addManager = addManager;
    public removeManager = removeManager;
    public getContributorAcknowledgments = getContributorAcknowledgments;
    public invalidateAcknowledgment = invalidateAcknowledgment;
    public getActivityLog = getActivityLog;
    public updateEclaAutoCreate = updateEclaAutoCreate;
    public assignDesignee = assignDesignee;
    public nominateDesignee = nominateDesignee;
  },
}));

const getAccessAwareOrgs = vi.fn();
const checkSingleAccessStrict = vi.fn();
// Epic #5845: the all employee view is the read gate's last qualification, asked only when the roster and the
// authorizer both refuse. Default "not an employee" leaves every pre-existing case unchanged.
const resolveEmployeeView = vi.fn();
vi.mock('../services/org-employee-view.service', () => ({
  OrgEmployeeViewService: class {
    public resolve = resolveEmployeeView;
  },
}));

// `requireOrgLensAccess` also asks the authorizer for `b2b_org:<uid>#auditor`; default "not an auditor"
// keeps the ungranted cases answering 403 rather than 503 from an unmocked upstream.
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: class {
    public checkSingleAccessStrict = checkSingleAccessStrict;
  },
}));
vi.mock('../services/org-role-grants.service', () => ({
  OrgRoleGrantsService: class {
    public getAccessAwareOrgs = getAccessAwareOrgs;
  },
}));
// The CLA gate's second question: the caller's own `cla-manager` companies. Default "manages
// nothing", so every pre-existing ungranted case still answers 403.
const getClaManagerCompanySfids = vi.fn();
vi.mock('../services/org-cla-manager-scopes.service', () => ({
  OrgClaManagerScopesService: class {
    public getCompanySfids = getClaManagerCompanySfids;
  },
}));
// `isImpersonating` is a spy rather than a literal so the write route's guard can be driven from
// a test. `blockDuringImpersonation` reads it, and it is the only input that guard has.
const isImpersonating = vi.fn(() => false);
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: () => 'alice', isImpersonating: () => isImpersonating() }));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    getLastOperation: vi.fn(() => undefined),
  },
}));

const orgClasRouter = (await import('./org-clas.route')).default;
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

const GRANTED = '0014100000Te2ovAAB';
const UNGRANTED = '0014100000BetaAAAA';

let server: Server;
let baseUrl: string;

function ok(_req: express.Request, res: express.Response): void {
  res.json({ orgUid: GRANTED, claGroups: [] });
}

// Mirrors orgsRouter's `router.use('/:orgUid/lens', requireOrgLensAccess)`, which shares the
// /api/orgs mount and matches the CLA path without owning a route for it. Mounted here in the
// same order as server.ts so the sibling-path case below asserts against the real arrangement.
const genericLensGuard = vi.fn((_req: express.Request, _res: express.Response, next: express.NextFunction) => next());

beforeAll(async () => {
  const app = express();
  app.use('/api/orgs', orgClasRouter);
  const orgsLike = express.Router();
  orgsLike.use('/:orgUid/lens', genericLensGuard);
  app.use('/api/orgs', orgsLike);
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
  isImpersonating.mockReturnValue(false);
  listClaGroups.mockImplementation(ok);
  getPdfUrl.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ url: 'https://s3.example.org/ccla.pdf' });
  });
  getCclaPreview.mockImplementation((_req: express.Request, res: express.Response) => {
    res.type('application/pdf').send(Buffer.from('%PDF-1.4'));
  });
  getClaGroupCatalogue.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ claGroupId: '7c1a9000-0000-4000-8000-000000000001', matchTypes: [], organizations: [] });
  });
  getApprovalList.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signatureId: 'signature-uuid-1', entries: [], canEdit: true });
  });
  updateApprovalList.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signatureId: 'signature-uuid-1', entries: [], canEdit: true });
  });
  getSignOptions.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ searchTerm: 'cascade', resultCount: 0, truncated: false, results: [] });
  });
  requestCorporateSignature.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signUrl: 'https://signing.example.org/session/1' });
  });
  getSignOptions.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ searchTerm: 'cascade', resultCount: 0, truncated: false, results: [] });
  });
  requestCorporateSignature.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signUrl: 'https://docusign.example.org/session/1' });
  });
  checkPermission.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ allowed: true });
  });
  listManagers.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signatureId: 'signature-uuid-1', managers: [] });
  });
  claimInitialManager.mockImplementation((_req: express.Request, res: express.Response) => {
    res.status(201).json({ lfUsername: 'aporter', isViewer: true });
  });
  addManager.mockImplementation((_req: express.Request, res: express.Response) => {
    res.status(201).json({ lfUsername: 'aporter' });
  });
  removeManager.mockImplementation((_req: express.Request, res: express.Response) => {
    res.status(204).send();
  });
  getContributorAcknowledgments.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signatureId: 'signature-uuid-1', list: [], canEdit: true, resultCount: 0, totalCount: 0, nextKey: null });
  });
  invalidateAcknowledgment.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signatureId: 'ack-signature-uuid-1' });
  });
  getActivityLog.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ signatureId: 'signature-uuid-1', list: [], resultCount: 0, nextKey: null });
  });
  updateEclaAutoCreate.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ autoCreateEcla: true });
  });
  assignDesignee.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ assigned: true });
  });
  nominateDesignee.mockImplementation((_req: express.Request, res: express.Response) => {
    res.json({ outcome: 'assigned', email: 'contributor@example.org' });
  });
  getAccessAwareOrgs.mockResolvedValue({ resolved: new Map([[GRANTED, { roleSource: 'direct-writer' }]]), upstreamFailed: false });
  checkSingleAccessStrict.mockResolvedValue(false);
  getClaManagerCompanySfids.mockResolvedValue(new Set());
  resolveEmployeeView.mockResolvedValue({ eligible: false, reason: 'no-employer' });
});

describe('org-clas router — CLA Manager without an Org Lens grant', () => {
  beforeEach(() => {
    getAccessAwareOrgs.mockResolvedValue({ resolved: new Map(), upstreamFailed: false });
    getClaManagerCompanySfids.mockResolvedValue(new Set([UNGRANTED]));
  });

  it('admits the list for the company their cla-manager scope names', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups`);

    expect(res.status).toBe(200);
    expect(listClaGroups).toHaveBeenCalled();
  });

  it('admits an approval-list write, leaving the action to EasyCLA', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/signature-uuid-1/approval-list`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ add: [{ kind: 'domain', value: 'example.com' }], remove: [] }),
    });

    expect(res.status).toBe(200);
    expect(updateApprovalList).toHaveBeenCalled();
  });

  it('refuses that write while impersonating, before the scopes are asked', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/signature-uuid-1/approval-list`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ add: [{ kind: 'domain', value: 'example.com' }], remove: [] }),
    });

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
    expect(updateApprovalList).not.toHaveBeenCalled();
    expect(getClaManagerCompanySfids).not.toHaveBeenCalled();
  });

  it('refuses a company their scopes do not name', async () => {
    getClaManagerCompanySfids.mockResolvedValue(new Set(['0014100000GammaAAA']));

    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups`);

    expect(res.status).toBe(403);
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  it('does not widen the lens routes this router does not own', async () => {
    await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/memberships`);

    expect(genericLensGuard).toHaveBeenCalled();
    expect(getClaManagerCompanySfids).not.toHaveBeenCalled();
  });
});

describe('org-clas router', () => {
  it('refuses the list for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups`);

    expect(res.status).toBe(403);
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  it('admits the list for an org the caller holds a grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups`);

    expect(res.status).toBe(200);
    expect(listClaGroups).toHaveBeenCalled();
    expect(await res.json()).toEqual({ orgUid: GRANTED, claGroups: [] });
  });

  // This router mounts on the shared /api/orgs prefix ahead of orgsRouter, so it must claim the
  // CLA paths and nothing else. If it ever widened, sibling lens paths would stop reaching the
  // router that owns them.
  it('leaves sibling org-lens paths to the router that owns them', async () => {
    await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/memberships`);

    expect(genericLensGuard).toHaveBeenCalled();
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  it('refuses the signed-document url for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/signature-uuid-1/pdf-url`);

    expect(res.status).toBe(403);
    expect(getPdfUrl).not.toHaveBeenCalled();
  });

  it('admits the signed-document url for a granted org', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/pdf-url`);

    expect(res.status).toBe(200);
    expect(getPdfUrl).toHaveBeenCalled();
    expect(await res.json()).toEqual({ url: 'https://s3.example.org/ccla.pdf' });
  });

  it('refuses the CCLA review copy for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/7c1a9000-0000-4000-8000-000000000001/ccla-preview`);

    expect(res.status).toBe(403);
    expect(getCclaPreview).not.toHaveBeenCalled();
  });

  it('admits the CCLA review copy for a granted org', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/7c1a9000-0000-4000-8000-000000000001/ccla-preview`);

    expect(res.status).toBe(200);
    expect(getCclaPreview).toHaveBeenCalled();
  });

  it('refuses the CLA Group catalogue read for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/7c1a9000-0000-4000-8000-000000000001/catalogue`);

    expect(res.status).toBe(403);
    expect(getClaGroupCatalogue).not.toHaveBeenCalled();
  });

  it('admits the CLA Group catalogue read for a granted org', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/7c1a9000-0000-4000-8000-000000000001/catalogue`);

    expect(res.status).toBe(200);
    expect(getClaGroupCatalogue).toHaveBeenCalled();
  });

  it('refuses the approval list for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/signature-uuid-1/approval-list`);

    expect(res.status).toBe(403);
    expect(getApprovalList).not.toHaveBeenCalled();
  });

  it('admits the approval list for a granted org', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/approval-list`);

    expect(res.status).toBe(200);
    expect(getApprovalList).toHaveBeenCalled();
  });

  /**
   * The corporate signing routes (#1983), asserted at the layer where their guards are wired. A
   * controller test cannot see any of this: it is handed a request that has already passed
   * everything the router put in front of it, so a guard deleted from a route line would leave
   * every controller test green.
   *
   * There is no environment gate to assert. What stands in front of these two routes is exactly
   * what is asserted below: the Org Lens grant on both, the impersonation guard on the write, and
   * the CLA service's own signing-authority check past them.
   */

  /**
   * Choosing a CLA Group to sign for. A read, so impersonation stays allowed — exactly as on the
   * Me-lens picker, and unlike the write next door.
   *
   * The literal `sign-options` segment also has to beat the `:signatureId` route declared after
   * it; if the declaration order ever flipped, this would arrive at `getPdfUrl` instead.
   */
  describe('sign-options', () => {
    it('refuses a search for an org the caller holds no grant on', async () => {
      const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/sign-options?search=cascade`);

      expect(res.status).toBe(403);
      expect(getSignOptions).not.toHaveBeenCalled();
    });

    it('admits a search for a granted org, and not as a signature id', async () => {
      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/sign-options?search=cascade`);

      expect(res.status).toBe(200);
      expect(getSignOptions).toHaveBeenCalled();
      expect(getPdfUrl).not.toHaveBeenCalled();
    });

    it('stays available while impersonating, because it reads nothing and writes nothing', async () => {
      isImpersonating.mockReturnValue(true);

      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/sign-options?search=cascade`);

      expect(res.status).toBe(200);
      expect(getSignOptions).toHaveBeenCalled();
    });
  });

  /**
   * Opening the signing session: the one write in this router, and the one that creates a
   * signature record and a DocuSign envelope against a company's legal position.
   *
   * Each guard is asserted to run *before* the next thing, not merely to be present. The payload
   * below is a valid one throughout, so nothing here can pass by being rejected for its shape.
   */
  describe('sign', () => {
    const body = {
      projectSfid: 'a09410000182dD2AAI',
      claGroupId: '11111111-1111-4111-8111-111111111111',
      authorityAcked: true,
      embargoAcked: true,
    };

    function sign(orgUid: string): Promise<Response> {
      return fetch(`${baseUrl}/api/orgs/${orgUid}/lens/cla-groups/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    it('refuses a signing request for an org the caller holds no grant on', async () => {
      const res = await sign(UNGRANTED);

      expect(res.status).toBe(403);
      expect(requestCorporateSignature).not.toHaveBeenCalled();
    });

    it('admits a signing request for a granted org', async () => {
      const res = await sign(GRANTED);

      expect(res.status).toBe(200);
      expect(requestCorporateSignature).toHaveBeenCalled();
    });

    /**
     * The payload carries no caller identity — the signatory is whoever the gateway token names.
     * Under impersonation that is the wrong person, on a corporate agreement, and there is nothing
     * in the record afterwards to say so. Refused before the controller runs, so no part of the
     * request is acted on.
     */
    it('refuses a signing request while impersonating, before the controller runs', async () => {
      isImpersonating.mockReturnValue(true);

      const res = await sign(GRANTED);

      expect(res.status).toBe(403);
      expect(requestCorporateSignature).not.toHaveBeenCalled();
    });
  });
});

/**
 * Router-level coverage for the read-only-impersonation gate on the approval-list write (#1985).
 *
 * The middleware has its own behaviour; what these tests protect is the *registration*. A unit
 * test of the controller keeps passing if the middleware is dropped from the route — and that is
 * the regression that matters here, because an approval-list change revokes contributors'
 * acknowledgements, emails them, and is recorded in the agreement's activity log against the
 * impersonated CLA manager rather than the administrator who caused it.
 *
 * The read is asserted alongside it: impersonated *viewing* of an approval list must keep
 * working, so a blanket `router.use` would be a bug rather than a safer default.
 */
describe('org-clas router — approval-list write during impersonation', () => {
  function put(): Promise<Response> {
    return fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/approval-list`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ add: [{ kind: 'domain', value: 'example.com' }], remove: [] }),
    });
  }

  it('applies the change when not impersonating', async () => {
    const res = await put();

    expect(res.status).toBe(200);
    expect(updateApprovalList).toHaveBeenCalled();
  });

  it('refuses to change the approval list while impersonating', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await put();

    expect(res.status).toBe(403);
    // Asserted together with the status: the grant check also answers 403, so the status alone
    // would not prove the impersonation gate is what produced it.
    expect(updateApprovalList).not.toHaveBeenCalled();
  });

  it('reports the read-only impersonation code, so the UI can explain it', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await put();

    expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
  });

  it('still serves the approval list while impersonating', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/approval-list`);

    expect(res.status).toBe(200);
    expect(getApprovalList).toHaveBeenCalled();
  });
});

/**
 * Contributor Acknowledgments read route (#1986). The list carries every listed contributor's
 * identity attributes, so a caller without an Org Lens grant on the organization must not reach
 * it — otherwise the signature id alone would select the list. Impersonation is allowed on the
 * read, matching every other read on this router: a support engineer viewing as the target sees
 * exactly what the target sees.
 */
describe('org-clas router — acknowledgments read', () => {
  it('refuses the list for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/signature-uuid-1/acknowledgments`);

    expect(res.status).toBe(403);
    expect(getContributorAcknowledgments).not.toHaveBeenCalled();
  });

  it('admits the list for an org the caller holds a grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/acknowledgments`);

    expect(res.status).toBe(200);
    expect(getContributorAcknowledgments).toHaveBeenCalled();
  });

  it('stays available while impersonating, because it reads nothing that a write would', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/acknowledgments`);

    expect(res.status).toBe(200);
    expect(getContributorAcknowledgments).toHaveBeenCalled();
  });
});

/**
 * Activity log read route (#1987).
 *
 * Read-only. The middleware chain is deliberately `requireOrgLensAccess` only — no
 * `blockDuringImpersonation`, no CLA-manager check — because the log is a broader grant than the
 * write tabs on this router: an org-lens caller who is not a CLA manager on this CCLA still
 * reads it (auditors, program leads). Widening the read to force a manager check would refuse
 * legitimate viewers; narrowing the read to block impersonation would prevent a support engineer
 * from seeing what the target sees.
 */
describe('org-clas router — activity log read', () => {
  it('refuses the read for an org the caller holds no grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/lens/cla-groups/signature-uuid-1/activity`);

    expect(res.status).toBe(403);
    expect(getActivityLog).not.toHaveBeenCalled();
  });

  it('admits the read for an org the caller holds a grant on', async () => {
    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/activity`);

    expect(res.status).toBe(200);
    expect(getActivityLog).toHaveBeenCalled();
  });

  it('stays available while impersonating, because it reads nothing that a write would', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/activity`);

    expect(res.status).toBe(200);
    expect(getActivityLog).toHaveBeenCalled();
  });
});

/**
 * Contributor Acknowledgments invalidate route (#2807).
 *
 * The guards live on the route line, so this is the only layer that can see them: a controller
 * test is handed a request that already passed everything the router put in front of it, and
 * would stay green with `blockDuringImpersonation` deleted from the route.
 *
 * What makes that deletion expensive here is what the producer does with the caller's identity —
 * it stamps the acting user on the invalidated signature as `invalidatedBy`, permanently, on a
 * record that is part of a legal audit trail. An impersonated write attributes a support
 * engineer's action to the CLA manager being impersonated, with nothing afterwards to say so.
 */
describe('org-clas router — acknowledgment invalidate', () => {
  function invalidate(orgUid: string, ackId = 'ack-signature-uuid-1'): Promise<Response> {
    return fetch(`${baseUrl}/api/orgs/${orgUid}/lens/cla-groups/signature-uuid-1/acknowledgments/${ackId}/invalidate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'signed-in-error' }),
    });
  }

  it('admits an invalidate for a granted org when not impersonating', async () => {
    const res = await invalidate(GRANTED);

    expect(res.status).toBe(200);
    expect(invalidateAcknowledgment).toHaveBeenCalled();
  });

  it('refuses an invalidate for an org the caller holds no grant on', async () => {
    const res = await invalidate(UNGRANTED);

    expect(res.status).toBe(403);
    // Asserted alongside the status: the impersonation guard also answers 403, so the status
    // alone would not prove the grant check is what produced it.
    expect(invalidateAcknowledgment).not.toHaveBeenCalled();
  });

  it('refuses an invalidate while impersonating, before the controller runs', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await invalidate(GRANTED);

    expect(res.status).toBe(403);
    expect(invalidateAcknowledgment).not.toHaveBeenCalled();
  });

  /**
   * The ORDER of the two guards, not merely their presence.
   *
   * Both answer 403, so on a granted org the two orderings are indistinguishable. The case that
   * separates them is an impersonated caller on an org they hold *no* grant on: whichever guard
   * runs first is the one that writes the body. `IMPERSONATION_READ_ONLY` in the response proves
   * `blockDuringImpersonation` ran first — swap the two middleware on the route line and this
   * body becomes the grant check's instead.
   *
   * It is not a cosmetic ordering. A CLA manager impersonating gets told the truth about why the
   * button did nothing, rather than being sent to chase a grant they already hold.
   */
  it('runs the impersonation block before the grant check', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await invalidate(UNGRANTED);

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
  });

  /**
   * The read next door must stay reachable while impersonating. A blanket `router.use` would
   * satisfy every case above and break this one, so it is what stops the guard being widened
   * into a safer-looking default.
   */
  it('still serves the acknowledgments list while impersonating', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/lens/cla-groups/signature-uuid-1/acknowledgments`);

    expect(res.status).toBe(200);
    expect(getContributorAcknowledgments).toHaveBeenCalled();
  });

  // The invalidate path is declared under `:signatureId`, so its two trailing literal segments
  // have to beat the read declared before it. If they ever stopped matching, this POST would fall
  // through to the list handler and answer 200 without writing anything.
  it('routes the invalidate to its own handler, not to the list read', async () => {
    await invalidate(GRANTED);

    expect(invalidateAcknowledgment).toHaveBeenCalled();
    expect(getContributorAcknowledgments).not.toHaveBeenCalled();
  });
});

describe('org-clas router — auto ecla toggle', () => {
  function put(orgUid: string): Promise<Response> {
    return fetch(`${baseUrl}/api/orgs/${orgUid}/lens/cla-groups/signature-uuid-1/ecla-auto-create`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ autoCreateEcla: true }),
    });
  }

  it('admits a granted org when not impersonating', async () => {
    const res = await put(GRANTED);

    expect(res.status).toBe(200);
    expect(updateEclaAutoCreate).toHaveBeenCalled();
  });

  it('refuses an org the caller holds no grant on', async () => {
    const res = await put(UNGRANTED);

    expect(res.status).toBe(403);
    expect(updateEclaAutoCreate).not.toHaveBeenCalled();
  });

  it('refuses an impersonated write before the controller, with the read-only code', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await put(GRANTED);

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
    expect(updateEclaAutoCreate).not.toHaveBeenCalled();
  });

  it('runs the impersonation block before the grant check', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await put(UNGRANTED);

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
    expect(updateEclaAutoCreate).not.toHaveBeenCalled();
  });
});

describe('permissions/checks', () => {
  function check(orgUid: string): Promise<Response> {
    return fetch(`${baseUrl}/api/orgs/${orgUid}/lens/cla-groups/permissions/checks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'sign' }),
    });
  }

  it('refuses a check for an org the caller holds no grant on', async () => {
    const res = await check(UNGRANTED);

    expect(res.status).toBe(403);
    expect(checkPermission).not.toHaveBeenCalled();
  });

  it('admits a check for a granted org, and not as a signature id', async () => {
    const res = await check(GRANTED);

    expect(res.status).toBe(200);
    expect(checkPermission).toHaveBeenCalled();
    expect(getPdfUrl).not.toHaveBeenCalled();
  });

  it('stays available while impersonating, because it writes nothing', async () => {
    isImpersonating.mockReturnValue(true);

    const res = await check(GRANTED);

    expect(res.status).toBe(200);
    expect(checkPermission).toHaveBeenCalled();
  });
});

const MANAGERS = 'lens/cla-groups/signature-uuid-1/managers';

describe('org-clas router — CLA managers', () => {
  describe.each([
    ['read', 'GET', MANAGERS, () => listManagers],
    ['claim initial', 'POST', `${MANAGERS}/self`, () => claimInitialManager],
    ['add', 'POST', MANAGERS, () => addManager],
    ['remove', 'DELETE', `${MANAGERS}/aporter`, () => removeManager],
  ] as const)('%s', (_name, method, path, handler) => {
    it('refuses an org the caller holds no grant on', async () => {
      const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/${path}`, { method });

      expect(res.status).toBe(403);
      expect(handler()).not.toHaveBeenCalled();
    });

    it('admits a granted org', async () => {
      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/${path}`, { method });

      expect(res.status).toBeLessThan(400);
      expect(handler()).toHaveBeenCalled();
    });
  });

  describe('while impersonating', () => {
    it('still allows the read', async () => {
      isImpersonating.mockReturnValue(true);

      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/${MANAGERS}`);

      expect(res.status).toBe(200);
      expect(listManagers).toHaveBeenCalled();
    });

    it.each([
      ['claim initial', 'POST', `${MANAGERS}/self`, () => claimInitialManager],
      ['add', 'POST', MANAGERS, () => addManager],
      ['remove', 'DELETE', `${MANAGERS}/aporter`, () => removeManager],
    ] as const)('blocks the %s before it reaches the controller', async (_name, method, path, handler) => {
      isImpersonating.mockReturnValue(true);

      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/${path}`, { method });

      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
      expect(handler()).not.toHaveBeenCalled();
    });

    it.each([
      ['claim initial', 'POST', `${MANAGERS}/self`],
      ['add', 'POST', MANAGERS],
      ['remove', 'DELETE', `${MANAGERS}/aporter`],
    ] as const)('names impersonation, not a missing grant, on the %s of an org the caller cannot see', async (_name, method, path) => {
      isImpersonating.mockReturnValue(true);

      const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/${path}`, { method });

      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
    });
  });
});

describe('org-clas router — CLA manager designee (#2780)', () => {
  const DESIGNEE = 'lens/cla-groups/designee';
  const NOMINATIONS = 'lens/cla-groups/designee/nominations';

  describe.each([
    ['assign', DESIGNEE, () => assignDesignee],
    ['nominate', NOMINATIONS, () => nominateDesignee],
  ] as const)('%s', (_name, path, handler) => {
    it('refuses an org the caller holds no grant on', async () => {
      const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/${path}`, { method: 'POST' });

      expect(res.status).toBe(403);
      expect(handler()).not.toHaveBeenCalled();
    });

    it('admits a granted org', async () => {
      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/${path}`, { method: 'POST' });

      expect(res.status).toBe(200);
      expect(handler()).toHaveBeenCalled();
    });

    it('blocks the write while impersonating before it reaches the controller', async () => {
      isImpersonating.mockReturnValue(true);

      const res = await fetch(`${baseUrl}/api/orgs/${GRANTED}/${path}`, { method: 'POST' });

      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
      expect(handler()).not.toHaveBeenCalled();
    });

    it('names impersonation, not a missing grant, on an org the caller cannot see', async () => {
      isImpersonating.mockReturnValue(true);

      const res = await fetch(`${baseUrl}/api/orgs/${UNGRANTED}/${path}`, { method: 'POST' });

      expect(res.status).toBe(403);
      expect(JSON.stringify(await res.json())).toContain('IMPERSONATION_READ_ONLY');
    });
  });
});

// Epic #5845 (#5857): EasyCLA is hidden in the all employee view, so every route on this router answers 403 to an employee: the CLA
// gate tells the read gate not to try the employee view, so the answer is the read gate's own FORBIDDEN, and the employee lookup is
// never run. Enforced by `requireOrgLensClaAccess` (on every route), not `blockEmployeeView`: see the note in org-clas.route.ts.
describe('org-clas router — all employee view', () => {
  const EMPLOYEE_ORG = '0014100000EmpAAAAA';
  const FLAG = 'LFX_ORG_LENS_EMPLOYEE_VIEW_ENABLED';
  const SIG = 'signature-uuid-1';
  const GROUP = '7c1a9000-0000-4000-8000-000000000001';
  const base = `lens/cla-groups`;
  const routes: [string, string, string][] = [
    ['GET', 'list', base],
    ['GET', 'sign options', `${base}/sign-options`],
    ['POST', 'sign', `${base}/sign`],
    ['POST', 'permission checks', `${base}/permissions/checks`],
    ['POST', 'designee', `${base}/designee`],
    ['POST', 'designee nominations', `${base}/designee/nominations`],
    ['GET', 'pdf url', `${base}/${SIG}/pdf-url`],
    ['GET', 'ccla preview', `${base}/${GROUP}/ccla-preview`],
    ['GET', 'catalogue', `${base}/${GROUP}/catalogue`],
    ['GET', 'approval list', `${base}/${SIG}/approval-list`],
    ['PUT', 'approval list write', `${base}/${SIG}/approval-list`],
    ['GET', 'acknowledgments', `${base}/${SIG}/acknowledgments`],
    ['GET', 'activity', `${base}/${SIG}/activity`],
    ['PUT', 'auto ecla', `${base}/${SIG}/ecla-auto-create`],
    ['GET', 'managers', `${base}/${SIG}/managers`],
    ['POST', 'claim initial manager', `${base}/${SIG}/managers/self`],
    ['POST', 'add manager', `${base}/${SIG}/managers`],
    ['DELETE', 'remove manager', `${base}/${SIG}/managers/aporter`],
    ['POST', 'invalidate acknowledgment', `${base}/${SIG}/acknowledgments/ack-1/invalidate`],
  ];
  const controllers = () => [
    listClaGroups,
    getSignOptions,
    requestCorporateSignature,
    checkPermission,
    assignDesignee,
    nominateDesignee,
    getPdfUrl,
    getCclaPreview,
    getClaGroupCatalogue,
    getApprovalList,
    updateApprovalList,
    getContributorAcknowledgments,
    getActivityLog,
    updateEclaAutoCreate,
    listManagers,
    claimInitialManager,
    addManager,
    removeManager,
    invalidateAcknowledgment,
  ];

  beforeEach(() => {
    process.env[FLAG] = 'true';
    getAccessAwareOrgs.mockResolvedValue({ resolved: new Map(), upstreamFailed: false });
    resolveEmployeeView.mockResolvedValue({ eligible: true, org: { orgUid: EMPLOYEE_ORG, orgName: 'Acme' } });
  });

  afterAll(() => {
    delete process.env[FLAG];
  });

  const call = (method: string, path: string) =>
    fetch(`${baseUrl}/api/orgs/${EMPLOYEE_ORG}/${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: method === 'GET' ? undefined : '{}',
    });

  it('covers every route the router declares', () => {
    expect(routes).toHaveLength(controllers().length);
  });

  it.each(routes)('answers 403 FORBIDDEN on %s %s without running the employee lookup, and never reaches the controller', async (method, _name, path) => {
    const res = await call(method, path);

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).toContain('FORBIDDEN');
    expect(resolveEmployeeView).not.toHaveBeenCalled();
    controllers().forEach((controller) => expect(controller).not.toHaveBeenCalled());
  });

  it('asks the CLA manager scopes before refusing, and an employee who is also a CLA Manager of the company keeps the CLA-only flow', async () => {
    getClaManagerCompanySfids.mockResolvedValue(new Set([EMPLOYEE_ORG]));

    const res = await call('GET', base);

    expect(res.status).toBe(200);
    expect(listClaGroups).toHaveBeenCalled();
  });

  it('leaves a full-view caller unchanged', async () => {
    getAccessAwareOrgs.mockResolvedValue({ resolved: new Map([[EMPLOYEE_ORG, { roleSource: 'direct-writer' }]]), upstreamFailed: false });

    const res = await call('GET', base);

    expect(res.status).toBe(200);
    expect(listClaGroups).toHaveBeenCalled();
  });

  it('is a no-op while the rollout flag is off (the caller is then refused by the read gate as before)', async () => {
    delete process.env[FLAG];

    const res = await call('GET', base);

    expect(res.status).toBe(403);
    expect(JSON.stringify(await res.json())).not.toContain('EMPLOYEE_VIEW_FORBIDDEN');
    expect(resolveEmployeeView).not.toHaveBeenCalled();
  });
});
