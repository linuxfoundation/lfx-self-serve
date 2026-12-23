// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

// The utils barrel pulls Angular into this plain-Node run; the real range helpers are what run here.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-events-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
}));
const { withOrgCache } = vi.hoisted(() => ({
  withOrgCache: vi.fn<
    (accountId: string, key: string, ttl: number, fetcher: () => Promise<unknown>, accept?: unknown, storable?: (value: unknown) => boolean) => Promise<unknown>
  >(async (...args) => args[3]()),
}));
vi.mock('./valkey.service', () => ({ withOrgCache }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
// The scope read is its own spec's concern; here it answers the pick, or `all` for an account without an Insights org.
const { resolveOrgScope, readOrgLensFamilyOrgScopes } = vi.hoisted(() => ({
  resolveOrgScope: vi.fn(async (_snowflake: unknown, _accountId: string, scope: string) => scope),
  readOrgLensFamilyOrgScopes: vi.fn(async (_snowflake: unknown, _rollUpKey: string, accounts: readonly string[]) =>
    accounts.map((accountId) => ({ accountId, hasInsightsOrg: false, insightsOrgId: null, insightsOrgName: null, relatedOrgCount: 0 }))
  ),
}));
vi.mock('../helpers/org-scope.helper', async (importOriginal) => ({ ...(await importOriginal<object>()), resolveOrgScope, readOrgLensFamilyOrgScopes }));
vi.mock('./logger.service', () => ({ logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));

/** Snowflake's answer to a column lf-dbt has not built yet. */
const invalidIdentifier = (column: string): Error =>
  Object.assign(new Error(`SQL compilation error: error line 7 at position 16\ninvalid identifier '${column}'`), { code: '000904' });

const { OrgInvolvementService } = await import('./org-involvement.service');

// The trend read is the one selecting ACTIVE_ROLES (ORG_MAINTAINER_ROLES_MONTHLY); the headline selects MAINTAINER_ROLES.
const isRolesTrend = (sql: string): boolean => sql.includes('ACTIVE_ROLES');
const missing = (object: string): Error => new Error(`SQL compilation error:\nObject 'ANALYTICS.PLATINUM_LFX_ONE.${object}' does not exist or not authorized.`);

describe('OrgInvolvementService.getMaintainersMonthly (lfx-self-serve#4482, #4685, #4694)', () => {
  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation(async (sql: string) =>
      isRolesTrend(sql)
        ? {
            rows: [
              { METRIC_MONTH: new Date(2030, 0, 15), ACTIVE_ROLES: 12 },
              { METRIC_MONTH: new Date(2030, 1, 15), ACTIVE_ROLES: null },
            ],
          }
        : { rows: [{ MAINTAINER_ROLES: 764 }] }
    );
  });

  it('counts roles overlapping the last 2 years as the headline and the roles held per month as the trend', async () => {
    const response = await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    expect(response).toEqual({
      accountId: 'acc-1',
      maintainerRoles: 764,
      monthlyData: [12, 0],
      monthlyLabels: ['Jan 2030', 'Feb 2030'],
    });
  });

  it('reads the headline with the shared overlap rule over all projects, binding the account then 730 days', async () => {
    await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    const [sql, binds] = execute.mock.calls.find(([query]) => !isRolesTrend(String(query)))!;
    expect(sql).toContain('COUNT(DISTINCT MEMBER_ID, SEGMENT_ID)');
    expect(sql).toContain('ROLE_START_DATE <= CURRENT_DATE() AND (ROLE_END_DATE IS NULL OR ROLE_END_DATE >= DATEADD(day, 0 - ?, CURRENT_DATE()))');
    expect(sql).not.toContain('IS_LF_PROJECT');
    expect(binds).toEqual(['acc-1', 730]);
    expect(withOrgCache.mock.calls.at(-1)?.[1]).toBe('maintainer-roles:v4');
  });

  // lfx-self-serve#4685: Insights leaves team members' roles unattributed, so the company's count never has them.
  it("leaves CDP team members' roles out of the headline and the trend", async () => {
    await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    const [sql, , options] = execute.mock.calls.find(([query]) => !isRolesTrend(String(query)))!;
    expect(sql).toContain('AND NOT COALESCE(IS_CDP_TEAM_MEMBER, FALSE)');
    expect(options).toMatchObject({ expectMissingObject: 'ORG_MAINTAINER_ROLES', expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER' });
    const [trendSql, , trendOptions] = execute.mock.calls.find(([query]) => isRolesTrend(String(query)))!;
    expect(trendSql).toContain('SELECT METRIC_MONTH, ACTIVE_ROLES_EXCLUDING_TEAM_MEMBERS AS ACTIVE_ROLES');
    expect(trendOptions).toMatchObject({
      expectMissingObject: 'ORG_MAINTAINER_ROLES_MONTHLY',
      expectInvalidIdentifier: 'ACTIVE_ROLES_EXCLUDING_TEAM_MEMBERS',
    });
  });

  it('counts team members, and does not store the card, while the roles table has no team-member flag yet', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('IS_CDP_TEAM_MEMBER')) throw invalidIdentifier('IS_CDP_TEAM_MEMBER');
      return isRolesTrend(sql) ? { rows: [{ METRIC_MONTH: new Date(2030, 0, 15), ACTIVE_ROLES: 12 }] } : { rows: [{ MAINTAINER_ROLES: 770 }] };
    });

    const response = await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', maintainerRoles: 770, monthlyData: [12], monthlyLabels: ['Jan 2030'] });
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it("reads the trend's inclusive column, and does not store the card, while the view has no team-member count yet", async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ACTIVE_ROLES_EXCLUDING_TEAM_MEMBERS')) throw invalidIdentifier('ACTIVE_ROLES_EXCLUDING_TEAM_MEMBERS');
      return isRolesTrend(sql) ? { rows: [{ METRIC_MONTH: new Date(2030, 0, 15), ACTIVE_ROLES: 13 }] } : { rows: [{ MAINTAINER_ROLES: 764 }] };
    });

    const response = await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', maintainerRoles: 764, monthlyData: [13], monthlyLabels: ['Jan 2030'] });
    const trendReads = execute.mock.calls.filter(([query]) => isRolesTrend(String(query)));
    expect(trendReads.at(-1)?.[0]).toContain('SELECT METRIC_MONTH, ACTIVE_ROLES\n');
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('stores the card when every read answers', async () => {
    const response = await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(true);
  });

  // The trend view lists only accounts holding a role in its window, so an account without any has no rows.
  it('answers zero roles and an empty trend for an account without any', async () => {
    execute.mockResolvedValue({ rows: [] });

    expect(await new OrgInvolvementService().getMaintainersMonthly('acc-1')).toEqual({
      accountId: 'acc-1',
      maintainerRoles: 0,
      monthlyData: [],
      monthlyLabels: [],
    });
  });

  it("selects the trend from lf-dbt's view, binding only the account", async () => {
    await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    const [sql, binds] = execute.mock.calls.find(([query]) => isRolesTrend(String(query)))!;
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_MAINTAINER_ROLES_MONTHLY');
    expect(sql).not.toContain('COUNT(');
    expect(binds).toEqual(['acc-1']);
  });

  it('keeps the headline and answers an empty trend when the trend view is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isRolesTrend(sql)) throw missing('ORG_MAINTAINER_ROLES_MONTHLY');
      return { rows: [{ MAINTAINER_ROLES: 764 }] };
    });

    const response = await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', maintainerRoles: 764, monthlyData: [], monthlyLabels: [] });
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('answers an unavailable (null) headline, not zero, when the roles table is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isRolesTrend(sql)) return { rows: [{ METRIC_MONTH: new Date(2030, 0, 15), ACTIVE_ROLES: 12 }] };
      throw missing('ORG_MAINTAINER_ROLES');
    });

    const response = await new OrgInvolvementService().getMaintainersMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', maintainerRoles: null, monthlyData: [12], monthlyLabels: ['Jan 2030'] });
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });
});

// The trend read is the one selecting UNIQUE_CONTRIBUTORS (ORG_CONTRIBUTORS_MONTHLY); the headline selects ACTIVE_CONTRIBUTORS.
const isContributorsTrend = (sql: string): boolean => sql.includes('UNIQUE_CONTRIBUTORS');

describe('OrgInvolvementService.getContributorsMonthly — the People -> Contributors default count', () => {
  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
    // An account without an Insights organization: the default scope falls back to every related organization.
    resolveOrgScope.mockResolvedValue('all');
    execute.mockImplementation(async (sql: string) =>
      isContributorsTrend(sql)
        ? {
            rows: [
              { MONTH_START_DATE: new Date(2030, 0, 15), UNIQUE_CONTRIBUTORS: 310 },
              { MONTH_START_DATE: new Date(2030, 1, 15), UNIQUE_CONTRIBUTORS: null },
            ],
          }
        : { rows: [{ ACTIVE_CONTRIBUTORS: 883 }] }
    );
  });

  it('answers the live count as the headline and the modeled monthly counts as the trend, and stores the card', async () => {
    const response = await new OrgInvolvementService().getContributorsMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', totalActiveContributors: 883, monthlyData: [310, 0], monthlyLabels: ['Jan 2030', 'Feb 2030'] });
    expect(withOrgCache.mock.calls.at(-1)?.[1]).toBe('contributors:v5:all');
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(true);
  });

  it('counts distinct people with code in all projects over the last 2 years, team members left out, the Contributors default rule, binding only the account', async () => {
    await new OrgInvolvementService().getContributorsMonthly('acc-1');

    const [sql, binds] = execute.mock.calls.find(([query]) => !isContributorsTrend(String(query)))!;
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_PEOPLE_CONTRIBUTORS_DAILY');
    expect(sql).toContain('COUNT(DISTINCT person_key) AS ACTIVE_CONTRIBUTORS');
    expect(sql).toContain('WHERE account_id = ?');
    expect(sql).toContain('AND activity_date >= DATEADD(day, -730, CURRENT_DATE())');
    expect(sql).not.toContain('is_lf_project');
    // CDP team members are left out, as on the People -> Contributors default (lfx-self-serve#4685).
    expect(sql).toContain('AND NOT COALESCE(is_cdp_team_member, FALSE)');
    expect(execute.mock.calls.find(([query]) => !isContributorsTrend(String(query)))?.[2]).toEqual({ expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER' });
    expect(binds).toEqual(['acc-1']);
  });

  it("selects the trend's count without team members, so it agrees with the headline", async () => {
    await new OrgInvolvementService().getContributorsMonthly('acc-1');

    const [sql, , options] = execute.mock.calls.find(([query]) => isContributorsTrend(String(query)))!;
    expect(sql).toContain('SELECT MONTH_START_DATE, UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS AS UNIQUE_CONTRIBUTORS');
    expect(options).toEqual({
      expectMissingObject: 'ORG_CONTRIBUTORS_MONTHLY',
      expectInvalidIdentifier: 'UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS',
    });
  });

  it('counts team members, and does not store the card, while the warehouse has no team-member flag yet', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('is_cdp_team_member')) throw invalidIdentifier('IS_CDP_TEAM_MEMBER');
      return isContributorsTrend(sql) ? { rows: [] } : { rows: [{ ACTIVE_CONTRIBUTORS: 890 }] };
    });

    const response = await new OrgInvolvementService().getContributorsMonthly('acc-1');

    expect(response.totalActiveContributors).toBe(890);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it("reads the trend's inclusive column, and does not store the card, while the view has no team-member count yet", async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS')) throw invalidIdentifier('UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS');
      return isContributorsTrend(sql)
        ? { rows: [{ MONTH_START_DATE: new Date(2030, 0, 15), UNIQUE_CONTRIBUTORS: 312 }] }
        : { rows: [{ ACTIVE_CONTRIBUTORS: 883 }] };
    });

    const response = await new OrgInvolvementService().getContributorsMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', totalActiveContributors: 883, monthlyData: [312], monthlyLabels: ['Jan 2030'] });
    const trendReads = execute.mock.calls.filter(([query]) => isContributorsTrend(String(query)));
    expect(trendReads.at(-1)?.[0]).toContain('SELECT MONTH_START_DATE, UNIQUE_CONTRIBUTORS\n');
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it("selects the trend from lf-dbt's view, binding only the account", async () => {
    await new OrgInvolvementService().getContributorsMonthly('acc-1');

    const [sql, binds] = execute.mock.calls.find(([query]) => isContributorsTrend(String(query)))!;
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_CONTRIBUTORS_MONTHLY');
    expect(sql).not.toContain('COUNT(');
    expect(binds).toEqual(['acc-1']);
  });

  it('keeps the headline and answers an empty trend when the trend view is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isContributorsTrend(sql)) throw missing('ORG_CONTRIBUTORS_MONTHLY');
      return { rows: [{ ACTIVE_CONTRIBUTORS: 883 }] };
    });

    const response = await new OrgInvolvementService().getContributorsMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', totalActiveContributors: 883, monthlyData: [], monthlyLabels: [] });
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  // The trend view lists only accounts with code in its window, so an account without any has no rows.
  it('answers zero and an empty trend for an account without code', async () => {
    execute.mockResolvedValue({ rows: [] });

    expect(await new OrgInvolvementService().getContributorsMonthly('acc-1')).toEqual({
      accountId: 'acc-1',
      totalActiveContributors: 0,
      monthlyData: [],
      monthlyLabels: [],
    });
  });

  it.each([
    ['headline', (sql: string) => !isContributorsTrend(sql)],
    ['trend', isContributorsTrend],
  ])('fails the card when the %s read fails', async (_name, failing) => {
    execute.mockImplementation(async (sql: string) => {
      if (failing(sql)) throw new Error('Warehouse timeout');
      return { rows: [] };
    });

    await expect(new OrgInvolvementService().getContributorsMonthly('acc-1')).rejects.toThrow('Warehouse timeout');
  });
});

// lfx-self-serve-ops#1219: the Overview has no scope picker, so the card always reads the default scope.
describe('OrgInvolvementService.getContributorsMonthly — the default organization scope', () => {
  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
    resolveOrgScope.mockReset();
    resolveOrgScope.mockImplementation(async (_snowflake: unknown, _accountId: string, scope: string) => scope);
    execute.mockImplementation(async (sql: string) =>
      isContributorsTrend(sql) ? { rows: [{ MONTH_START_DATE: new Date(2030, 0, 15), UNIQUE_CONTRIBUTORS: 40 }] } : { rows: [{ ACTIVE_CONTRIBUTORS: 55 }] }
    );
  });

  const headlineSql = (): string => String(execute.mock.calls.find(([query]) => !isContributorsTrend(String(query)))![0]);
  const trendCall = (): unknown[] => execute.mock.calls.find(([query]) => isContributorsTrend(String(query)))!;

  it('asks for the Insights organization, keeps only rows with its code and reads the Insights trend column, keyed per scope', async () => {
    const response = await new OrgInvolvementService().getContributorsMonthly('acc-1');

    expect(response).toEqual({ accountId: 'acc-1', totalActiveContributors: 55, monthlyData: [40], monthlyLabels: ['Jan 2030'] });
    expect(resolveOrgScope).toHaveBeenCalledWith(expect.anything(), 'acc-1', 'insights');
    expect(headlineSql()).toContain('AND INSIGHTS_DAILY_CODE_ACTIVITIES > 0');
    const [sql, binds, options] = trendCall();
    expect(sql).toContain('SELECT MONTH_START_DATE, INSIGHTS_UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS AS UNIQUE_CONTRIBUTORS');
    expect(binds).toEqual(['acc-1']);
    expect(options).toEqual({
      expectMissingObject: 'ORG_CONTRIBUTORS_MONTHLY',
      expectInvalidIdentifier: 'INSIGHTS_UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS',
    });
    expect(withOrgCache.mock.calls.at(-1)?.[1]).toBe('contributors:v5:insights');
  });

  it('reads the Insights inclusive twin while the view has no Insights team-member count yet', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS')) throw invalidIdentifier('INSIGHTS_UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS');
      return isContributorsTrend(sql) ? { rows: [] } : { rows: [{ ACTIVE_CONTRIBUTORS: 55 }] };
    });

    await new OrgInvolvementService().getContributorsMonthly('acc-1');

    const trendReads = execute.mock.calls.filter(([query]) => isContributorsTrend(String(query)));
    expect(trendReads.at(-1)?.[0]).toContain('SELECT MONTH_START_DATE, INSIGHTS_UNIQUE_CONTRIBUTORS AS UNIQUE_CONTRIBUTORS\n');
  });

  it('serves and keys the all-organizations read when the account has no Insights org', async () => {
    resolveOrgScope.mockResolvedValueOnce('all');

    await new OrgInvolvementService().getContributorsMonthly('acc-1');

    expect(headlineSql()).not.toMatch(/insights/i);
    expect(String(trendCall()[0])).toContain('SELECT MONTH_START_DATE, UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS AS UNIQUE_CONTRIBUTORS');
    expect(withOrgCache.mock.calls.at(-1)?.[1]).toBe('contributors:v5:all');
  });
});

describe('OrgInvolvementService.getEventAttendanceMonthly (lfx-self-serve#4598)', () => {
  const monthlyRow = (month: Date): Record<string, unknown> => ({
    ACCOUNT_ID: 'acc-1',
    ACCOUNT_NAME: 'Account One',
    MONTH_START_DATE: month,
    ATTENDEES_ALL_ALL: 400,
    SPEAKERS_ALL: 100,
    TOTAL_ATTENDEES_ALL_ALL: 600,
    TOTAL_SPEAKERS_ALL: 200,
    ATTENDEES_ALL_COMPANY_EMAIL: 80,
    SPEAKERS_COMPANY_EMAIL: 15,
    TOTAL_ATTENDEES_ALL_COMPANY_EMAIL: 120,
    TOTAL_SPEAKERS_COMPANY_EMAIL: 25,
  });

  beforeEach(() => {
    execute.mockReset();
  });

  it('reads the company-email, registered-or-attended columns: monthly distinct people as the sparkline, the distinct total as the headline', async () => {
    execute.mockResolvedValue({ rows: [monthlyRow(new Date(2030, 0, 15)), monthlyRow(new Date(2030, 1, 15))] });

    const response = await new OrgInvolvementService().getEventAttendanceMonthly('acc-1');

    expect(response).toEqual({
      accountId: 'acc-1',
      accountName: 'Account One',
      // The headline is the distinct total, not the sum of the two monthly points (80 + 80).
      totalAttended: 120,
      totalSpeakers: 25,
      attendeesMonthlyData: [80, 80],
      speakersMonthlyData: [15, 15],
      monthlyLabels: ['Jan 2030', 'Feb 2030'],
    });
  });

  it('selects only the company-email columns: no Employee match, Self-reported only, All or coverage columns', async () => {
    execute.mockResolvedValue({ rows: [] });

    await new OrgInvolvementService().getEventAttendanceMonthly('acc-1');

    const [sql] = execute.mock.calls[0] as [string];
    expect(sql).not.toMatch(/SELF_REPORTED|_ALL_ALL|SPEAKERS_ALL|_VERIFIED|_ACCOUNT\b|COVERAGE/);
  });

  it('selects the dbt columns and binds only the account', async () => {
    execute.mockResolvedValue({ rows: [] });

    await new OrgInvolvementService().getEventAttendanceMonthly('acc-1');

    const [sql, binds] = execute.mock.calls[0] as [string, string[]];
    expect(sql).toContain('ORG_EVENT_PARTICIPATION_MONTHLY');
    expect(sql).toContain('ATTENDEES_ALL_COMPANY_EMAIL');
    expect(sql).toContain('TOTAL_ATTENDEES_ALL_COMPANY_EMAIL');
    expect(sql).toContain('TOTAL_SPEAKERS_COMPANY_EMAIL');
    expect(sql).not.toMatch(/REGISTRATION_COUNT|TOTAL_REGISTRATIONS|TOTAL_ATTENDED/);
    expect(binds).toEqual(['acc-1']);
  });

  it('returns the zero response for an account with no rows', async () => {
    execute.mockResolvedValue({ rows: [] });

    expect(await new OrgInvolvementService().getEventAttendanceMonthly('acc-1')).toEqual({
      accountId: 'acc-1',
      accountName: '',
      totalAttended: 0,
      totalSpeakers: 0,
      attendeesMonthlyData: [],
      speakersMonthlyData: [],
      monthlyLabels: [],
    });
  });

  it('caches under the versioned key', async () => {
    execute.mockResolvedValue({ rows: [] });

    await new OrgInvolvementService().getEventAttendanceMonthly('acc-1');

    expect(withOrgCache.mock.calls.at(-1)?.[1]).toBe('events:v6');
  });
});

const ROLL_UP_KEY = 'family-001000000000001AAA';
const FAMILY_ACCOUNT_ID = '001000000000001AAA';
const ALPHA = { uid: '001000000000002AAA', accountId: '001000000000002AAA', name: 'Alpha Inc', logoUrl: null };
const ZETA = { uid: '001000000000003AAA', accountId: '001000000000003AAA', name: 'Zeta Corp', logoUrl: null };

function familyScope(members = [ALPHA, ZETA], organizations = [ALPHA, ZETA]) {
  return { rollUpKey: ROLL_UP_KEY, members, organizations, coverage: { complete: true, excludedCount: 0 } };
}

describe('OrgInvolvementService.getFamilyContributorsMonthly — a person counts once across the family', () => {
  const isTrend = (sql: string): boolean => sql.includes('family_companies');

  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
    resolveOrgScope.mockClear();
    readOrgLensFamilyOrgScopes.mockClear();
    execute.mockImplementation(async (sql: string) =>
      isTrend(sql)
        ? {
            rows: [
              { MONTH_START_DATE: new Date(2030, 0, 15), UNIQUE_CONTRIBUTORS: 7 },
              { MONTH_START_DATE: new Date(2030, 1, 15), UNIQUE_CONTRIBUTORS: 0 },
            ],
          }
        : { rows: [{ ACTIVE_CONTRIBUTORS: 42 }] }
    );
  });

  it('answers the distinct headline and per-month counts for the family, with the companies it served', async () => {
    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    expect(response).toEqual({
      accountId: ROLL_UP_KEY,
      totalActiveContributors: 42,
      monthlyData: [7, 0],
      monthlyLabels: ['Jan 2030', 'Feb 2030'],
      organizations: [
        { accountId: ALPHA.accountId, name: ALPHA.name },
        { accountId: ZETA.accountId, name: ZETA.name },
      ],
      rollUp: { complete: true, excludedCount: 0 },
    });
  });

  it('counts distinct person keys over every served company of the warehouse family at once, never adding company counts', async () => {
    await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    const [sql, binds] = execute.mock.calls.find(([query]) => !isTrend(String(query)))!;
    expect(sql).toContain('SELECT COUNT(DISTINCT person_key) AS ACTIVE_CONTRIBUTORS');
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_PEOPLE_CONTRIBUTORS_DAILY');
    expect(sql).toContain('WHERE account_id IN (?, ?)');
    expect(sql).toContain('AND family_account_id = ?');
    expect(sql).toContain('AND activity_date >= DATEADD(day, -730, CURRENT_DATE())');
    expect(sql).toContain('AND NOT COALESCE(is_cdp_team_member, FALSE)');
    expect(sql).not.toContain('SUM(');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID]);
  });

  it("reads the trend from the per-person monthly view, counting each person once per month over the companies' months", async () => {
    await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    const [sql, binds, options] = execute.mock.calls.find(([query]) => isTrend(String(query)))!;
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_CONTRIBUTORS_MONTHLY_PEOPLE');
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_CONTRIBUTORS_MONTHLY');
    expect(sql).toContain('COUNT(DISTINCT p.person_key) AS UNIQUE_CONTRIBUTORS');
    expect(sql).toContain('LEFT JOIN people AS p ON p.month_start_date = m.MONTH_START_DATE');
    expect(sql).toContain('AND NOT COALESCE(is_cdp_team_member, FALSE)');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID, FAMILY_ACCOUNT_ID]);
    expect(options).toEqual({
      expectMissingObject: ['ORG_CONTRIBUTORS_MONTHLY_PEOPLE', 'ORG_CONTRIBUTORS_MONTHLY'],
      expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER',
    });
  });

  it("limits the trend's person rows to the roll-up's warehouse family, as the headline does", async () => {
    await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    const [sql] = execute.mock.calls.find(([query]) => isTrend(String(query)))!;
    const people = String(sql).slice(String(sql).indexOf('people AS ('));
    expect(people).toContain('AND family_account_id = ?');
  });

  it("reads every served company's organization scope in one family read, never one read per company", async () => {
    await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    expect(readOrgLensFamilyOrgScopes).toHaveBeenCalledTimes(1);
    expect(readOrgLensFamilyOrgScopes).toHaveBeenCalledWith(expect.anything(), ROLL_UP_KEY, [ALPHA.accountId, ZETA.accountId]);
    expect(resolveOrgScope).not.toHaveBeenCalled();
  });

  it("keeps an Insights-scoped company to its Insights organization's code while the other companies keep every row", async () => {
    readOrgLensFamilyOrgScopes.mockImplementationOnce(async (_snowflake: unknown, _rollUpKey: string, accounts: readonly string[]) =>
      accounts.map((accountId) => ({ accountId, hasInsightsOrg: accountId === ZETA.accountId, insightsOrgId: null, insightsOrgName: null, relatedOrgCount: 0 }))
    );

    await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    const [sql, binds] = execute.mock.calls.find(([query]) => !isTrend(String(query)))!;
    expect(sql).toContain('AND ((account_id IN (?) AND insights_daily_code_activities > 0) OR account_id IN (?))');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID, ZETA.accountId, ALPHA.accountId]);
    const [trendSql, trendBinds] = execute.mock.calls.find(([query]) => isTrend(String(query)))!;
    expect(trendSql).toContain('AND ((account_id IN (?) AND is_insights_scope) OR account_id IN (?))');
    expect(trendBinds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID, FAMILY_ACCOUNT_ID, ZETA.accountId, ALPHA.accountId]);
  });

  it('reads one company, keeping every served organization, when the Company filter names it', async () => {
    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope([ZETA]));

    const [sql, binds] = execute.mock.calls.find(([query]) => !isTrend(String(query)))!;
    expect(sql).toContain('WHERE account_id IN (?)');
    expect(binds).toEqual([ZETA.accountId, FAMILY_ACCOUNT_ID]);
    expect(response.organizations).toHaveLength(2);
  });

  it('caches per roll-up key and company set, so a different set of companies never shares an answer', async () => {
    const service = new OrgInvolvementService();
    await service.getFamilyContributorsMonthly(familyScope());
    await service.getFamilyContributorsMonthly(familyScope([ZETA]));

    const [first, second] = withOrgCache.mock.calls;
    expect(first[0]).toBe(ROLL_UP_KEY);
    expect(first[1]).toMatch(/^contributors-family:v1:[0-9a-f]{16}$/);
    expect(second[1]).toMatch(/^contributors-family:v1:[0-9a-f]{16}$/);
    expect(second[1]).not.toBe(first[1]);
  });

  it('keeps the headline and answers an empty trend when the per-person view is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isTrend(sql)) throw missing('ORG_CONTRIBUTORS_MONTHLY_PEOPLE');
      return { rows: [{ ACTIVE_CONTRIBUTORS: 42 }] };
    });

    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    expect(response.totalActiveContributors).toBe(42);
    expect(response.monthlyData).toEqual([]);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('keeps the headline and answers an empty trend when the monthly view is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isTrend(sql)) throw missing('ORG_CONTRIBUTORS_MONTHLY');
      return { rows: [{ ACTIVE_CONTRIBUTORS: 42 }] };
    });

    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    expect(response.totalActiveContributors).toBe(42);
    expect(response.monthlyData).toEqual([]);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('reads the trend with team members included when the team-member column is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isTrend(sql) && sql.includes('is_cdp_team_member')) throw invalidIdentifier('IS_CDP_TEAM_MEMBER');
      return isTrend(sql) ? { rows: [{ MONTH_START_DATE: new Date(2030, 0, 15), UNIQUE_CONTRIBUTORS: 9 }] } : { rows: [{ ACTIVE_CONTRIBUTORS: 42 }] };
    });

    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    expect(response.totalActiveContributors).toBe(42);
    expect(response.monthlyData).toEqual([9]);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('stores the card when every read answers', async () => {
    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope());

    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(true);
  });

  it('answers zero without reading the warehouse when the scope serves no company', async () => {
    const response = await new OrgInvolvementService().getFamilyContributorsMonthly(familyScope([], [ALPHA]));

    expect(execute).not.toHaveBeenCalled();
    expect(response.totalActiveContributors).toBe(0);
    expect(response.organizations).toEqual([{ accountId: ALPHA.accountId, name: ALPHA.name }]);
  });
});

describe('OrgInvolvementService.getFamilyMaintainersMonthly — a role counts once across the family', () => {
  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
    execute.mockImplementation(async (sql: string) =>
      isRolesTrend(sql)
        ? {
            rows: [
              { METRIC_MONTH: new Date(2030, 0, 15), ACTIVE_ROLES: 9 },
              { METRIC_MONTH: new Date(2030, 1, 15), ACTIVE_ROLES: 0 },
            ],
          }
        : { rows: [{ MAINTAINER_ROLES: 31 }] }
    );
  });

  it('answers the family roles headline and trend, with the companies it served', async () => {
    const response = await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    expect(response).toEqual({
      accountId: ROLL_UP_KEY,
      maintainerRoles: 31,
      monthlyData: [9, 0],
      monthlyLabels: ['Jan 2030', 'Feb 2030'],
      organizations: [
        { accountId: ALPHA.accountId, name: ALPHA.name },
        { accountId: ZETA.accountId, name: ZETA.name },
      ],
      rollUp: { complete: true, excludedCount: 0 },
    });
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(true);
  });

  it('counts each member record on each project once over the served companies of the warehouse family, with the single-company overlap rule', async () => {
    await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    const [sql, binds, options] = execute.mock.calls.find(([query]) => !isRolesTrend(String(query)))!;
    expect(sql).toContain('SELECT COUNT(DISTINCT MEMBER_ID, SEGMENT_ID) AS MAINTAINER_ROLES');
    expect(sql).toContain('WHERE ACCOUNT_ID IN (?, ?)');
    expect(sql).toContain('AND FAMILY_ACCOUNT_ID = ?');
    expect(sql).toContain('ROLE_START_DATE <= CURRENT_DATE() AND (ROLE_END_DATE IS NULL OR ROLE_END_DATE >= DATEADD(day, 0 - ?, CURRENT_DATE()))');
    expect(sql).toContain('AND NOT COALESCE(IS_CDP_TEAM_MEMBER, FALSE)');
    expect(sql).not.toContain('SUM(');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID, 730]);
    expect(options).toEqual({ expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER', expectMissingObject: 'ORG_MAINTAINER_ROLES' });
  });

  it("counts the role months once per month over the companies' months, team members' roles left out", async () => {
    await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    const [sql, binds, options] = execute.mock.calls.find(([query]) => isRolesTrend(String(query)))!;
    expect(sql).toContain('LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ORG_MAINTAINER_ROLE_MONTHS AS r');
    expect(sql).toContain('COUNT(DISTINCT r.MEMBER_ID, r.SEGMENT_ID) AS ACTIVE_ROLES');
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_MAINTAINER_ROLES_MONTHLY');
    expect(sql).toContain('AND NOT COALESCE(r.IS_CDP_TEAM_MEMBER, FALSE)');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID, FAMILY_ACCOUNT_ID]);
    expect(options).toEqual({
      expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER',
      expectMissingObject: ['ORG_MAINTAINER_ROLE_MONTHS', 'ORG_MAINTAINER_ROLES_MONTHLY'],
    });
  });

  it("limits the trend's role rows to the roll-up's warehouse family, as the headline does", async () => {
    await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    const [sql] = execute.mock.calls.find(([query]) => isRolesTrend(String(query)))!;
    const joined = String(sql).slice(String(sql).indexOf('LEFT JOIN'));
    expect(joined).toContain('AND r.FAMILY_ACCOUNT_ID = ?');
  });

  it('keeps the headline and answers an empty trend when the monthly roles view is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isRolesTrend(sql)) throw missing('ORG_MAINTAINER_ROLES_MONTHLY');
      return { rows: [{ MAINTAINER_ROLES: 31 }] };
    });

    const response = await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    expect(response.maintainerRoles).toBe(31);
    expect(response.monthlyData).toEqual([]);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it("reads with team members' roles included when the team-member column is missing, and does not store the card", async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('IS_CDP_TEAM_MEMBER')) throw invalidIdentifier('IS_CDP_TEAM_MEMBER');
      return isRolesTrend(sql) ? { rows: [{ METRIC_MONTH: new Date(2030, 0, 15), ACTIVE_ROLES: 4 }] } : { rows: [{ MAINTAINER_ROLES: 33 }] };
    });

    const response = await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    expect(response.maintainerRoles).toBe(33);
    expect(response.monthlyData).toEqual([4]);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('caches per roll-up key and company set', async () => {
    const service = new OrgInvolvementService();
    await service.getFamilyMaintainersMonthly(familyScope());
    await service.getFamilyMaintainersMonthly(familyScope([ALPHA]));

    const [first, second] = withOrgCache.mock.calls;
    expect(first[0]).toBe(ROLL_UP_KEY);
    expect(first[1]).toMatch(/^maintainer-roles-family:v1:[0-9a-f]{16}$/);
    expect(second[1]).not.toBe(first[1]);
  });

  it('answers an unavailable (null) headline, not zero, when the roles table is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (!isRolesTrend(sql)) throw missing('ORG_MAINTAINER_ROLES');
      return { rows: [] };
    });

    const response = await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    expect(response.maintainerRoles).toBeNull();
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('keeps the headline and answers an empty trend when the role-months view is missing, and does not store the card', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (isRolesTrend(sql)) throw missing('ORG_MAINTAINER_ROLE_MONTHS');
      return { rows: [{ MAINTAINER_ROLES: 31 }] };
    });

    const response = await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope());

    expect(response.maintainerRoles).toBe(31);
    expect(response.monthlyData).toEqual([]);
    expect(withOrgCache.mock.calls.at(-1)?.[5]?.(response)).toBe(false);
  });

  it('answers zero without reading the warehouse when the scope serves no company', async () => {
    const response = await new OrgInvolvementService().getFamilyMaintainersMonthly(familyScope([], [ALPHA]));

    expect(execute).not.toHaveBeenCalled();
    expect(response.maintainerRoles).toBe(0);
  });
});

describe('OrgInvolvementService.getFamilyEventAttendanceMonthly — a person counts once across the family', () => {
  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
    execute.mockResolvedValue({
      rows: [
        { MONTH_START_DATE: new Date(2030, 0, 15), ATTENDEES: 12, SPEAKERS: 2, TOTAL_ATTENDEES: 20, TOTAL_SPEAKERS: 3 },
        { MONTH_START_DATE: new Date(2030, 1, 15), ATTENDEES: 9, SPEAKERS: null, TOTAL_ATTENDEES: 20, TOTAL_SPEAKERS: 3 },
      ],
    });
  });

  it('answers the distinct totals as headlines and the distinct people per month as the charts, with the companies it served', async () => {
    const response = await new OrgInvolvementService().getFamilyEventAttendanceMonthly(familyScope());

    expect(response).toEqual({
      accountId: ROLL_UP_KEY,
      accountName: '',
      totalAttended: 20,
      totalSpeakers: 3,
      attendeesMonthlyData: [12, 9],
      speakersMonthlyData: [2, 0],
      monthlyLabels: ['Jan 2030', 'Feb 2030'],
      organizations: [
        { accountId: ALPHA.accountId, name: ALPHA.name },
        { accountId: ZETA.accountId, name: ZETA.name },
      ],
      rollUp: { complete: true, excludedCount: 0 },
    });
  });

  it('counts the family participant key over the served companies of the warehouse family, with the single-company company-email rule', async () => {
    await new OrgInvolvementService().getFamilyEventAttendanceMonthly(familyScope());

    const [sql, binds] = execute.mock.calls[0];
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_EVENT_PARTICIPATION');
    expect(sql).not.toContain('ORG_EVENT_PARTICIPATION_MONTHLY');
    expect(sql).toContain('CROSS_ACCOUNT_PARTICIPANT_REF AS PARTICIPANT');
    expect(sql).toContain('IS_COUNTED_ALL_COMPANY_EMAIL = TRUE AS IS_ATTENDEE');
    expect(sql).toContain('IS_COUNTED_SPEAKER_COMPANY_EMAIL = TRUE AS IS_SPEAKER');
    expect(sql).toContain('WHERE ACCOUNT_ID IN (?, ?)');
    expect(sql).toContain('AND FAMILY_ACCOUNT_ID = ?');
    expect(sql).toContain('AND EVENT_DATE < CURRENT_DATE()');
    expect(sql).toContain('AND EVENT_DATE >= DATEADD(day, -730, CURRENT_DATE())');
    expect(sql).toContain('COUNT(DISTINCT IFF(p.IS_ATTENDEE, p.PARTICIPANT, NULL)) AS ATTENDEES');
    expect(sql).toContain('(SELECT COUNT(DISTINCT IFF(IS_SPEAKER, PARTICIPANT, NULL)) FROM participants) AS TOTAL_SPEAKERS');
    expect(sql).not.toContain('SUM(');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId, FAMILY_ACCOUNT_ID]);
  });

  it('caches per roll-up key and company set', async () => {
    const service = new OrgInvolvementService();
    await service.getFamilyEventAttendanceMonthly(familyScope());
    await service.getFamilyEventAttendanceMonthly(familyScope([ZETA]));

    const [first, second] = withOrgCache.mock.calls;
    expect(first[0]).toBe(ROLL_UP_KEY);
    expect(first[1]).toMatch(/^events-family:v2:[0-9a-f]{16}$/);
    expect(second[1]).not.toBe(first[1]);
  });

  it('answers zero headlines and empty charts for a family without participants', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await new OrgInvolvementService().getFamilyEventAttendanceMonthly(familyScope());

    expect(response.totalAttended).toBe(0);
    expect(response.totalSpeakers).toBe(0);
    expect(response.monthlyLabels).toEqual([]);
  });

  it('answers zero without reading the warehouse when the scope serves no company', async () => {
    const response = await new OrgInvolvementService().getFamilyEventAttendanceMonthly(familyScope([], [ALPHA]));

    expect(execute).not.toHaveBeenCalled();
    expect(response.totalAttended).toBe(0);
  });
});

describe('OrgInvolvementService.getFamilyFoundationCoverage — a foundation counts once across the family', () => {
  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
    execute.mockResolvedValue({ rows: [{ FOUNDATION_COUNT: 6 }] });
  });

  it('counts distinct foundations over the served companies, with the companies it served', async () => {
    const response = await new OrgInvolvementService().getFamilyFoundationCoverage(familyScope());

    const [sql, binds] = execute.mock.calls[0];
    expect(sql).toContain('SELECT COUNT(DISTINCT FOUNDATION_ID) AS FOUNDATION_COUNT');
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_FOUNDATION_COVERAGE');
    expect(sql).toContain('WHERE ACCOUNT_ID IN (?, ?)');
    expect(sql).not.toContain('SUM(');
    expect(binds).toEqual([ALPHA.accountId, ZETA.accountId]);
    expect(response).toEqual({
      accountId: ROLL_UP_KEY,
      foundationCount: 6,
      foundations: [],
      organizations: [
        { accountId: ALPHA.accountId, name: ALPHA.name },
        { accountId: ZETA.accountId, name: ZETA.name },
      ],
      rollUp: { complete: true, excludedCount: 0 },
    });
  });

  it("answers a family of one with that company's own count, read from the same rows as the single-company subtitle", async () => {
    const service = new OrgInvolvementService();
    execute.mockImplementation(async (sql: string, binds: string[]) =>
      sql.includes('COUNT(DISTINCT FOUNDATION_ID)')
        ? { rows: [{ FOUNDATION_COUNT: binds.length === 1 && binds[0] === ZETA.accountId ? 2 : 0 }] }
        : {
            rows: [
              { ACCOUNT_ID: ZETA.accountId, FOUNDATION_ID: 'cncf', FOUNDATION_SLUG: 'cncf', FOUNDATION_NAME: 'CNCF', FOUNDATION_COUNT: 2 },
              { ACCOUNT_ID: ZETA.accountId, FOUNDATION_ID: 'lfai', FOUNDATION_SLUG: 'lfai', FOUNDATION_NAME: 'LF AI', FOUNDATION_COUNT: 2 },
            ],
          }
    );

    const family = await service.getFamilyFoundationCoverage(familyScope([ZETA], [ZETA]));
    const single = await service.getFoundationCoverage(ZETA.accountId);

    expect(family.foundationCount).toBe(single.foundationCount);
    const [familySql] = execute.mock.calls[0];
    const [singleSql] = execute.mock.calls[1];
    expect(familySql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_FOUNDATION_COVERAGE');
    expect(singleSql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ORG_FOUNDATION_COVERAGE');
  });

  it('caches per roll-up key and company set', async () => {
    const service = new OrgInvolvementService();
    await service.getFamilyFoundationCoverage(familyScope());
    await service.getFamilyFoundationCoverage(familyScope([ALPHA]));

    const [first, second] = withOrgCache.mock.calls;
    expect(first[0]).toBe(ROLL_UP_KEY);
    expect(first[1]).toMatch(/^coverage-family:v1:[0-9a-f]{16}$/);
    expect(second[1]).not.toBe(first[1]);
  });

  it('answers zero without reading the warehouse when the scope serves no company', async () => {
    const response = await new OrgInvolvementService().getFamilyFoundationCoverage(familyScope([], [ALPHA]));

    expect(execute).not.toHaveBeenCalled();
    expect(response.foundationCount).toBe(0);
  });
});
