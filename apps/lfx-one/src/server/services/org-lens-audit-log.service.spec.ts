// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgAuditLogQuery, OrgAuditLogRow, OrgAuditLogScope } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, logger } = vi.hoisted(() => ({
  execute: vi.fn(),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static getInstance() {
      return { execute };
    }
  },
}));
vi.mock('./logger.service', () => ({ logger }));
vi.mock('../helpers/snowflake-schema.helper', () => ({ resolveLfxOnePlatinumSchema: () => 'PLATINUM_TEST' }));
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/marketing-impact.utils')),
}));

import { MicroserviceError } from '../errors';
import { OrgLensAuditLogService } from './org-lens-audit-log.service';

const ORG_UID = '0016100000ACMEAAA1';
const SISTER_UID = '0016100000ACMEAAA2';
const OPERATION = 'get_org_lens_audit_log';
const REQ = {} as Request;

const SINGLE: OrgAuditLogScope = { accountIds: [ORG_UID], familyAccountId: null, complete: true, excludedCount: 0 };
const FAMILY: OrgAuditLogScope = { accountIds: [ORG_UID, SISTER_UID], familyAccountId: ORG_UID, complete: false, excludedCount: 2 };

const BASE_QUERY: OrgAuditLogQuery = {
  from: '2026-11-29',
  to: '2026-12-29',
  performedBy: null,
  types: [],
  highImpactOnly: false,
  search: '',
  sort: 'date',
  direction: 'desc',
  page: 1,
  pageSize: 50,
};

const ROW: OrgAuditLogRow = {
  ID: 'key-1',
  HISTORY_ENTRY_KEY: 'entry-1',
  ACCOUNT_ID: ORG_UID,
  OCCURRED_AT: '2026-12-09T15:42:00.000Z',
  CHANGE_KIND: 'member_updated',
  CHANGED_FIELDS: 'role,voting_status',
  GROUP_TYPE: 'board',
  COMMITTEE_UID: 'committee-1',
  COMMITTEE_NAME: 'Governing Board',
  PROJECT_UID: 'project-1',
  BEFORE_MEMBER_NAME: 'Sam Example',
  AFTER_MEMBER_NAME: 'Sam Example',
  BEFORE_ROLE_NAME: 'Alternate',
  AFTER_ROLE_NAME: 'Representative',
  BEFORE_VOTING_STATUS: 'Observer',
  AFTER_VOTING_STATUS: 'Voting Rep',
  BEFORE_ORGANIZATION_NAME: null,
  AFTER_ORGANIZATION_NAME: 'Acme Cloud',
  IS_BEFORE_COMPANY: true,
  IS_AFTER_COMPANY: true,
  ACTOR_NAME: 'Alex Example',
  ACTOR_TYPE: 'lf_staff',
  IS_IMPERSONATED: false,
  IS_HIGH_IMPACT: true,
  HIGH_IMPACT_REASON: 'committee_change',
};

const SUMMARY = { TOTAL: 7, COMPANY_EMPLOYEE: 3, LF_STAFF: 2, AUTOMATED: 2, HIGH_IMPACT: 5 };

function stubRead(rows: OrgAuditLogRow[] = [ROW], summary: Record<string, number> = SUMMARY): void {
  execute.mockImplementation(async (sql: string) => (sql.includes('COUNT_IF') ? { rows: [summary] } : { rows }));
}

function pageCall(): { sql: string; binds: unknown[]; options: unknown } {
  const call = execute.mock.calls.find(([sql]) => !String(sql).includes('COUNT_IF'));
  return { sql: call?.[0], binds: call?.[1], options: call?.[2] };
}

function summaryCall(): { sql: string; binds: unknown[] } {
  const call = execute.mock.calls.find(([sql]) => String(sql).includes('COUNT_IF'));
  return { sql: call?.[0], binds: call?.[1] };
}

function placeholders(sql: string): number {
  return (sql.match(/\?/g) ?? []).length;
}

describe('OrgLensAuditLogService', () => {
  const service = new OrgLensAuditLogService();

  beforeEach(() => {
    vi.clearAllMocks();
    stubRead();
  });

  it('maps rows and summary counts into the response', async () => {
    const response = await service.getAuditLog(REQ, SINGLE, BASE_QUERY, OPERATION);

    expect(response).toEqual({
      data: [
        {
          id: 'key-1',
          historyEntryKey: 'entry-1',
          accountId: ORG_UID,
          occurredAt: '2026-12-09T15:42:00.000Z',
          changeKind: 'member_updated',
          changedFields: ['role', 'voting_status'],
          groupType: 'board',
          committeeUid: 'committee-1',
          committeeName: 'Governing Board',
          projectUid: 'project-1',
          beforeMemberName: 'Sam Example',
          afterMemberName: 'Sam Example',
          beforeRoleName: 'Alternate',
          afterRoleName: 'Representative',
          beforeVotingStatus: 'Observer',
          afterVotingStatus: 'Voting Rep',
          beforeOrganizationName: null,
          afterOrganizationName: 'Acme Cloud',
          isBeforeCompany: true,
          isAfterCompany: true,
          actorName: 'Alex Example',
          actorType: 'lf_staff',
          isImpersonated: false,
          isHighImpact: true,
          highImpactReason: 'committee_change',
        },
      ],
      total: 7,
      page: 1,
      pageSize: 50,
      summary: { companyEmployee: 3, lfStaff: 2, automated: 2, highImpact: 5 },
      complete: true,
      excludedCount: 0,
    });
  });

  it('keeps a row whose codes it does not know, with those codes left empty', async () => {
    stubRead([{ ...ROW, CHANGE_KIND: 'renamed', CHANGED_FIELDS: 'role,unknown', GROUP_TYPE: null, ACTOR_TYPE: null, ACTOR_NAME: null }]);

    const { data } = await service.getAuditLog(REQ, SINGLE, BASE_QUERY, OPERATION);

    expect(data).toHaveLength(1);
    expect(data[0]).toMatchObject({ changeKind: null, changedFields: ['role'], groupType: null, actorType: null, actorName: null });
  });

  it('reads one company by account id over the date range, from the platinum audit log table', async () => {
    await service.getAuditLog(REQ, SINGLE, BASE_QUERY, OPERATION);

    const { sql, binds, options } = pageCall();
    expect(sql).toContain('FROM PLATINUM_TEST.ORG_LENS_AUDIT_LOG AS AUDIT_LOG');
    expect(sql).toContain('ACCOUNT_ID IN (?)');
    expect(sql).not.toContain('FAMILY_ACCOUNT_ID');
    expect(binds).toEqual([ORG_UID, '2026-11-29', '2026-12-29']);
    expect(placeholders(sql)).toBe(binds.length);
    expect(options).toEqual({ expectMissingObject: 'ORG_LENS_AUDIT_LOG' });
  });

  it('reads a family by its family key and only the companies the caller may read, never merging rows', async () => {
    await service.getAuditLog(REQ, FAMILY, BASE_QUERY, OPERATION);

    const { sql, binds } = pageCall();
    expect(sql).toContain('FAMILY_ACCOUNT_ID = ?');
    expect(sql).toContain('ACCOUNT_ID IN (?, ?)');
    expect(sql).not.toMatch(/DISTINCT|GROUP BY/);
    expect(binds.slice(0, 3)).toEqual([ORG_UID, ORG_UID, SISTER_UID]);
    expect(placeholders(sql)).toBe(binds.length);
  });

  it('answers the family coverage the roll-up gate resolved', async () => {
    const response = await service.getAuditLog(REQ, FAMILY, BASE_QUERY, OPERATION);

    expect(response).toMatchObject({ complete: false, excludedCount: 2 });
  });

  it('applies every filter with bound values only', async () => {
    const query: OrgAuditLogQuery = {
      ...BASE_QUERY,
      performedBy: 'company_employee',
      types: ['board', 'committee'],
      highImpactOnly: true,
      search: "50%_off!'",
    };

    await service.getAuditLog(REQ, SINGLE, query, OPERATION);

    const { sql, binds } = pageCall();
    expect(sql).toContain('GROUP_TYPE IN (?, ?)');
    expect(sql).toContain('ACTOR_TYPE = ?');
    expect(sql).toContain('IS_HIGH_IMPACT');
    expect(sql).toContain("ACTOR_NAME ILIKE ? ESCAPE '!'");
    expect(sql).toContain("COMMITTEE_NAME ILIKE ? ESCAPE '!'");
    expect(sql).not.toContain('50%');
    expect(binds).toContain("%50!%!_off!!'%");
    expect(binds).toContain('company_employee');
    expect(binds.filter((bind) => bind === "%50!%!_off!!'%")).toHaveLength(10);
    expect(placeholders(sql)).toBe(binds.length);
  });

  it('counts the summary cards so actor cards ignore Performed by and High impact ignores its own filter', async () => {
    const query: OrgAuditLogQuery = { ...BASE_QUERY, performedBy: 'lf_staff', highImpactOnly: true };

    await service.getAuditLog(REQ, SINGLE, query, OPERATION);

    const { sql, binds } = summaryCall();
    expect(sql).toContain('COUNT_IF(ACTOR_TYPE = ? AND IS_HIGH_IMPACT) AS TOTAL');
    expect(sql).toContain('COUNT_IF(ACTOR_TYPE = ? AND IS_HIGH_IMPACT) AS COMPANY_EMPLOYEE');
    expect(sql).toContain('COUNT_IF(IS_HIGH_IMPACT AND ACTOR_TYPE = ?) AS HIGH_IMPACT');
    expect(binds.slice(0, 5)).toEqual(['lf_staff', 'company_employee', 'lf_staff', 'automated', 'lf_staff']);
    expect(binds.slice(5)).toEqual([ORG_UID, '2026-11-29', '2026-12-29']);
    expect(placeholders(sql)).toBe(binds.length);
  });

  it('counts the summary without Performed by or High impact filters when neither is set', async () => {
    await service.getAuditLog(REQ, SINGLE, BASE_QUERY, OPERATION);

    const { sql, binds } = summaryCall();
    expect(sql).toContain('COUNT_IF(TRUE AND TRUE) AS TOTAL');
    expect(sql).toContain('COUNT_IF(IS_HIGH_IMPACT AND TRUE) AS HIGH_IMPACT');
    expect(binds.slice(0, 3)).toEqual(['company_employee', 'lf_staff', 'automated']);
    expect(placeholders(sql)).toBe(binds.length);
  });

  it.each([
    ['date', 'desc', 'ORDER BY OCCURRED_TS DESC, HISTORY_ENTRY_KEY ASC, ACCOUNT_ID ASC'],
    ['date', 'asc', 'ORDER BY OCCURRED_TS ASC, HISTORY_ENTRY_KEY ASC, ACCOUNT_ID ASC'],
    ['change', 'asc', "ORDER BY CHANGE_KIND ASC NULLS LAST, ARRAY_TO_STRING(AUDIT_LOG.CHANGED_FIELDS, ',') ASC, OCCURRED_TS DESC"],
    ['type', 'desc', 'ORDER BY GROUP_TYPE DESC NULLS LAST, OCCURRED_TS DESC'],
    ['performedBy', 'asc', 'ORDER BY ACTOR_NAME ASC NULLS LAST, ACTOR_TYPE ASC NULLS LAST, OCCURRED_TS DESC'],
  ] as const)('sorts by %s %s', async (sort, direction, expected) => {
    await service.getAuditLog(REQ, SINGLE, { ...BASE_QUERY, sort, direction }, OPERATION);

    expect(pageCall().sql.replace(/\s+/g, ' ')).toContain(expected);
  });

  it.each([
    [1, 50, 'LIMIT 50 OFFSET 0'],
    [3, 25, 'LIMIT 25 OFFSET 50'],
    [2, 100, 'LIMIT 100 OFFSET 100'],
  ] as const)('pages %i of size %i', async (page, pageSize, expected) => {
    const response = await service.getAuditLog(REQ, SINGLE, { ...BASE_QUERY, page, pageSize }, OPERATION);

    expect(pageCall().sql).toContain(expected);
    expect(response).toMatchObject({ page, pageSize });
  });

  it('answers 503 AUDIT_LOG_UNAVAILABLE when the table is not built, rather than an empty log', async () => {
    execute.mockRejectedValue(new Error("SQL compilation error:\nObject 'PLATINUM_TEST.ORG_LENS_AUDIT_LOG' does not exist or not authorized."));

    const failure = await service.getAuditLog(REQ, SINGLE, BASE_QUERY, OPERATION).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(MicroserviceError);
    expect(failure).toMatchObject({ statusCode: 503, code: 'AUDIT_LOG_UNAVAILABLE' });
    expect(logger.warning).toHaveBeenCalled();
  });

  it('passes any other failure through', async () => {
    const boom = new Error('connection reset');
    execute.mockRejectedValue(boom);

    await expect(service.getAuditLog(REQ, SINGLE, BASE_QUERY, OPERATION)).rejects.toBe(boom);
  });
});
