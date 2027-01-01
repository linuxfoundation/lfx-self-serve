// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Same reason as orgs.route.spec.ts / require-executive-director.middleware.spec.ts: the import
// graph transitively reaches Angular's partially-compiled @angular/common, which needs the JIT
// compiler under vitest.
import '@angular/compiler';

import express from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Router-level coverage for the GH-2328 read-only lifecycle gate.
 *
 * `requireLiveFormation`'s own unit tests (none yet — it's thin enough that its behavior is
 * fully exercised here) would keep passing if `router.use('/formations/:projectUid/items/:itemKey',
 * requireLiveFormation)` in `formations.route.ts` were deleted, reordered below the item routes, or
 * scoped so narrowly it missed one of the three write sub-paths (GH-2576 Phase 2 replaced the
 * earlier six-route/`awaiting_acceptance` model with these three). Since that registration IS the
 * fix, these tests drive real HTTP requests through the assembled router — one gate test (a non-live
 * lifecycle refuses with 409 CHECKLIST_READ_ONLY) plus one wiring test asserting every one of the
 * three write routes is actually admitted through the same shared middleware, and that the
 * read-only item GET is not.
 */

const assertFormationMutable = vi.fn();
const getFormationItemDetail = vi.fn();
const updateFormationItemStatus = vi.fn();
const updateFormationItemAssignment = vi.fn();
const updateFormationItem = vi.fn();
const getProjectFormation = vi.fn();
const updateSources = vi.fn();
const isImpersonating = vi.fn(() => false);

vi.mock('../services/formation-companies.service', () => ({ formationCompaniesService: { getCompanies: vi.fn() } }));
vi.mock('../services/formation-status-brief.service', () => ({ formationStatusBriefService: { getStatusBrief: vi.fn() } }));
vi.mock('../services/formation-sources.service', () => ({ formationSourcesService: { getSources: vi.fn(), updateSources } }));
vi.mock('../services/formation.service', () => ({
  formationService: {
    assertFormationMutable,
    getFormationItemDetail,
    updateFormationItemStatus,
    updateFormationItemAssignment,
    updateFormationItem,
    getProjectFormation,
  },
}));

// `@lfx-one/shared/*` path aliases aren't wired into the server-side vitest config — mocked
// wholesale, matching formation.controller.spec.ts's precedent. `validateUidParameter` /
// `validateItemKeyParameter` always accept: every path segment
// below is a real, well-formed string, so their own validation is out of scope for this
// router-level gate test.
vi.mock('@lfx-one/shared/constants', () => ({}));
vi.mock('@lfx-one/shared/interfaces', () => ({}));
vi.mock('../helpers/validation.helper', () => ({
  validateUidParameter: vi.fn(() => true),
  validateItemKeyParameter: vi.fn(() => true),
}));
vi.mock('../services/my-formations.service', () => ({ myFormationsService: { getMyFormations: vi.fn() } }));
vi.mock('../utils/auth-helper', () => ({ getUsernameFromAuth: vi.fn(), isImpersonating: () => isImpersonating() }));
vi.mock('../utils/persona-helper', () => ({
  personaDetectionService: { checkRootAuditor: vi.fn(async () => true), checkRootWriter: vi.fn(async () => false) },
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    startOperation: vi.fn(() => Date.now()),
    success: vi.fn(),
    getLastOperation: vi.fn(() => undefined),
  },
}));

const formationsRouter = (await import('./formations.route')).default;
const { logger } = await import('../services/logger.service');
const { apiErrorHandler } = await import('../middleware/error-handler.middleware');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { appSession: { impersonator: { sub: 'auth0|staff' }, impersonationUser: { sub: 'auth0|target' } } });
    next();
  });
  app.use('/api', formationsRouter);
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
  getFormationItemDetail.mockResolvedValue({ uid: 'formation-item:test' });
  for (const fn of [updateFormationItemStatus, updateFormationItemAssignment, updateFormationItem]) {
    fn.mockResolvedValue({ item: { uid: 'formation-item:test' }, etag: '2' });
  }
});

describe('formations router — requireLiveFormation gate (GH-2328)', () => {
  const PROJECT_UID = 'project:test-1';
  const ITEM_KEY = 'legal_entity';

  it('refuses a mutation with 409 CHECKLIST_READ_ONLY when the formation is not live', async () => {
    const { ConflictError } = await import('../errors');
    assertFormationMutable.mockRejectedValue(new ConflictError('This formation is read-only and cannot be modified', 'CHECKLIST_READ_ONLY'));

    const res = await fetch(`${baseUrl}/api/formations/${PROJECT_UID}/items/${ITEM_KEY}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': '1' },
      body: '{"note":"x"}',
    });
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.code).toBe('CHECKLIST_READ_ONLY');
    expect(updateFormationItem).not.toHaveBeenCalled();
  });

  // Every one of the three write routes must run through the SAME shared gate — not three
  // individually-wired checks a future fourth route could forget. Each request carries a valid
  // If-Match header so the gate (not the controller's own header validation) is what's under test.
  it.each([
    ['status', 'POST', `/formations/${PROJECT_UID}/items/${ITEM_KEY}/status`, '{"status":"done"}', updateFormationItemStatus],
    ['assignment', 'POST', `/formations/${PROJECT_UID}/items/${ITEM_KEY}/assignment`, '{"assignee":"sam.chen"}', updateFormationItemAssignment],
    ['bare PATCH', 'PATCH', `/formations/${PROJECT_UID}/items/${ITEM_KEY}`, '{"note":"x"}', updateFormationItem],
  ] as const)('admits %s past the gate (calling assertFormationMutable) when the formation is live', async (_label, method, path, body, controllerFn) => {
    assertFormationMutable.mockResolvedValue(undefined);

    const res = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'If-Match': '1' },
      body,
    });

    expect(assertFormationMutable).toHaveBeenCalledWith(expect.anything(), PROJECT_UID);
    expect(res.status).not.toBe(409);
    expect(controllerFn).toHaveBeenCalled();
  });

  // Regression guard for the plan's "no ninth route silently skips the gate" requirement, restated
  // from the other direction: the read-only item GET must NOT be gated (`requireLiveFormation`
  // skips non-mutating methods), so a non-live formation's checklist stays readable.
  it('does not run the gate for the read-only item GET', async () => {
    assertFormationMutable.mockRejectedValue(new Error('should not be called'));

    const res = await fetch(`${baseUrl}/api/formations/${PROJECT_UID}/items/${ITEM_KEY}`);

    expect(res.status).not.toBe(409);
    expect(assertFormationMutable).not.toHaveBeenCalled();
    expect(getFormationItemDetail).toHaveBeenCalled();
  });
});

describe('formations router — settings write while impersonating', () => {
  const put = () =>
    fetch(`${baseUrl}/api/formations/project:test-1/sources`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ formation_lead: { name: 'Pat Lead', email: 'pat.lead@example.test' } }),
    });

  it('reaches the service and logs the write while impersonating', async () => {
    isImpersonating.mockReturnValueOnce(true);
    updateSources.mockResolvedValue({ formation_committee_uid: null, formation_mailing_list_uid: null, formation_lead: null });

    const res = await put();

    expect(res.status).toBe(200);
    expect(updateSources).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(expect.anything(), 'impersonation_write', expect.any(String), {
      route: '/api/formations/:projectUid/sources',
      project_uid: 'project:test-1',
      method: 'PUT',
      action: 'sources',
      outcome: 'allowed',
      impersonator_sub: 'auth0|staff',
      target_sub: 'auth0|target',
    });
  });

  it('reaches the service otherwise', async () => {
    updateSources.mockResolvedValue({ formation_committee_uid: null, formation_mailing_list_uid: null, formation_lead: null });

    expect((await put()).status).toBe(200);
    expect(updateSources).toHaveBeenCalledOnce();
  });
});

describe('formations router — checklist item writes while impersonating', () => {
  const WRITES = [
    ['POST', '/status', updateFormationItemStatus],
    ['POST', '/assignment', updateFormationItemAssignment],
    ['PATCH', '', updateFormationItem],
  ] as const;
  const send = (method: string, suffix: string) =>
    fetch(`${baseUrl}/api/formations/project:test-1/items/legal_entity${suffix}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'If-Match': '1' },
      body: '{"status":"done","assignee":"sam.chen","note":"x"}',
    });

  beforeEach(() => assertFormationMutable.mockResolvedValue(undefined));

  it.each(WRITES)('%s %s reaches the service and logs the write while impersonating', async (method, suffix, serviceFn) => {
    isImpersonating.mockReturnValueOnce(true);

    await send(method, suffix);

    expect(serviceFn).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith(
      expect.anything(),
      'impersonation_write',
      expect.any(String),
      expect.objectContaining({ project_uid: 'project:test-1', method, outcome: 'allowed', impersonator_sub: 'auth0|staff', target_sub: 'auth0|target' })
    );
  });

  it.each(WRITES)('%s %s reaches the service otherwise', async (method, suffix, serviceFn) => {
    await send(method, suffix);

    expect(serviceFn).toHaveBeenCalledOnce();
  });
});
