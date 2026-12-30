// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAuditLog, assertOrgLensRead, resolveOrgLensRollUp, logger } = vi.hoisted(() => ({
  getAuditLog: vi.fn(),
  assertOrgLensRead: vi.fn(),
  resolveOrgLensRollUp: vi.fn(),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../services/org-lens-audit-log.service', () => ({
  OrgLensAuditLogService: class {
    public getAuditLog = getAuditLog;
  },
}));
vi.mock('../helpers/org-lens-read-access.helper', () => ({ assertOrgLensRead }));
vi.mock('../helpers/org-lens-roll-up.helper', () => ({ resolveOrgLensRollUp }));
vi.mock('../services/logger.service', () => ({ logger }));

import { MicroserviceError, ServiceValidationError } from '../errors';
import { OrgLensAuditLogController } from './org-lens-audit-log.controller';

const ORG_UID = '0016100000ACMEAAA1';
const SISTER_UID = '0016100000ACMEAAA2';
const ROLL_UP_KEY = `family-${ORG_UID}`;
const RESPONSE = {
  data: [],
  total: 0,
  page: 1,
  pageSize: 50,
  summary: { companyEmployee: 0, lfStaff: 0, automated: 0, highImpact: 0 },
  complete: true,
  excludedCount: 0,
};

function buildReq(orgUid: string | undefined, query: Record<string, unknown> = {}): Request {
  return { params: { orgUid }, query, path: '/test' } as unknown as Request;
}

function buildRes(): Response {
  return { setHeader: vi.fn(), json: vi.fn() } as unknown as Response;
}

const forbidden = (): MicroserviceError => new MicroserviceError('No access', 403, 'FORBIDDEN', { operation: 'test', service: 'LFX_V2_SERVICE' });
const unavailable = (): MicroserviceError =>
  new MicroserviceError('Cannot verify', 503, 'ROLE_GRANTS_UNAVAILABLE', { operation: 'test', service: 'LFX_V2_SERVICE' });

describe('OrgLensAuditLogController', () => {
  const controller = new OrgLensAuditLogController();

  beforeEach(() => {
    vi.clearAllMocks();
    assertOrgLensRead.mockResolvedValue('org-grant');
    getAuditLog.mockResolvedValue(RESPONSE);
  });

  describe('one company', () => {
    it.each([
      ['an Editor or Viewer', 'org-grant'],
      ['LF staff', 'auditor-entitlement'],
    ])('serves %s the company log, uncached', async (_label, qualification) => {
      assertOrgLensRead.mockResolvedValue(qualification);
      const res = buildRes();
      const next = vi.fn();

      await controller.getAuditLog(buildReq(ORG_UID), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(getAuditLog).toHaveBeenCalledWith(
        expect.anything(),
        { accountIds: [ORG_UID], familyAccountId: null, complete: true, excludedCount: 0 },
        expect.objectContaining({ sort: 'date', direction: 'desc', page: 1, pageSize: 50 }),
        'get_org_lens_audit_log'
      );
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(res.json).toHaveBeenCalledWith(RESPONSE);
    });

    it('asks the read gate with the all employee view refused', async () => {
      await controller.getAuditLog(buildReq(ORG_UID), buildRes(), vi.fn());

      expect(assertOrgLensRead).toHaveBeenCalledWith(expect.anything(), ORG_UID, 'get_org_lens_audit_log', undefined, undefined, { employeeView: false });
    });

    it.each([
      ['403 for a caller with no grant on this company', forbidden],
      ['503 when access cannot be verified', unavailable],
    ])('answers %s and never reads the log', async (_label, error) => {
      const denial = error();
      assertOrgLensRead.mockRejectedValue(denial);
      const res = buildRes();
      const next = vi.fn();

      await controller.getAuditLog(buildReq(ORG_UID), res, next);

      expect(next).toHaveBeenCalledWith(denial);
      expect(getAuditLog).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it.each([undefined, 'not-a-company-id'])('rejects the company id %s before any access check', async (orgUid) => {
      const next = vi.fn();

      await controller.getAuditLog(buildReq(orgUid), buildRes(), next);

      expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
      expect(assertOrgLensRead).not.toHaveBeenCalled();
      expect(getAuditLog).not.toHaveBeenCalled();
    });
  });

  describe('corporate family roll-up', () => {
    it('reads only the family companies the caller may read, under the family key', async () => {
      resolveOrgLensRollUp.mockResolvedValue({
        rollUpKey: ROLL_UP_KEY,
        rootUid: ORG_UID,
        members: [{ accountId: ORG_UID }, { accountId: SISTER_UID }],
        complete: false,
        excludedCount: 1,
      });
      const next = vi.fn();

      await controller.getAuditLog(buildReq(ROLL_UP_KEY), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(resolveOrgLensRollUp).toHaveBeenCalledWith(expect.anything(), ROLL_UP_KEY, 'get_org_lens_audit_log');
      expect(assertOrgLensRead).not.toHaveBeenCalled();
      expect(getAuditLog.mock.calls[0][1]).toEqual({ accountIds: [ORG_UID, SISTER_UID], familyAccountId: ORG_UID, complete: false, excludedCount: 1 });
    });

    it('answers 403 to a caller from outside the family', async () => {
      const denial = forbidden();
      resolveOrgLensRollUp.mockRejectedValue(denial);
      const next = vi.fn();

      await controller.getAuditLog(buildReq(ROLL_UP_KEY), buildRes(), next);

      expect(next).toHaveBeenCalledWith(denial);
      expect(getAuditLog).not.toHaveBeenCalled();
    });
  });

  describe('query', () => {
    it('passes every filter, the sort and the page to the service', async () => {
      await controller.getAuditLog(
        buildReq(ORG_UID, {
          from: '2026-01-01',
          to: '2026-01-31',
          performedBy: 'company_employee',
          types: 'board',
          highImpact: 'true',
          search: 'seat',
          sort: 'change',
          direction: 'asc',
          page: '2',
          pageSize: '25',
        }),
        buildRes(),
        vi.fn()
      );

      expect(getAuditLog.mock.calls[0][2]).toEqual({
        from: '2026-01-01',
        to: '2026-01-31',
        performedBy: 'company_employee',
        types: ['board'],
        highImpactOnly: true,
        search: 'seat',
        sort: 'change',
        direction: 'asc',
        page: 2,
        pageSize: 25,
      });
    });

    it.each([
      ['pageSize', { pageSize: '1000' }],
      ['sort', { sort: 'ACTOR_NAME; DROP' }],
      ['types', { types: 'access' }],
      ['from', { from: '2026-02-01', to: '2026-01-01' }],
    ])('answers 400 on %s and never reads the log', async (field, query) => {
      const next = vi.fn();

      await controller.getAuditLog(buildReq(ORG_UID, query), buildRes(), next);

      const error = next.mock.calls[0][0];
      expect(error).toBeInstanceOf(ServiceValidationError);
      expect((error as Error).message).toBe(`Validation failed for ${field}`);
      expect(getAuditLog).not.toHaveBeenCalled();
    });
  });

  it('passes a service failure to the error handler', async () => {
    const failure = new MicroserviceError('Unavailable', 503, 'AUDIT_LOG_UNAVAILABLE', { operation: 'test', service: 'snowflake' });
    getAuditLog.mockRejectedValue(failure);
    const next = vi.fn();

    await controller.getAuditLog(buildReq(ORG_UID), buildRes(), next);

    expect(next).toHaveBeenCalledWith(failure);
  });
});
