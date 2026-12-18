// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EMPTY_ORG_CONTRIBUTIONS_QUERY } from '@lfx-one/shared/constants';
import type { OrgContributionsQuery } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, withOrgCache, resolveOrgScope } = vi.hoisted(() => ({
  execute: vi.fn(),
  withOrgCache: vi.fn(),
  resolveOrgScope: vi.fn(),
}));

// The `@lfx-one/shared/utils` barrel pulls Angular; the service only needs these modules
// (vi.mock factories are hoisted, so they load dynamically).
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-commit-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-team-members.utils')),
  ...(await import('../../../../../packages/shared/src/utils/github-url.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
  ...(await import('../../../../../packages/shared/src/utils/object.utils')),
}));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./valkey.service', () => ({ withOrgCache }));
// The scope served (lfx-self-serve-ops#1219): `all` unless a test grants the account an Insights organization.
vi.mock('../helpers/org-scope.helper', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../helpers/org-scope.helper')>()),
  resolveOrgScope,
}));
vi.mock('./logger.service', () => ({ logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));

import { SYNTHETIC_ORG_ACCOUNT_ID } from '../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { OrgContributionsService } from './org-contributions.service';

const ACCOUNT = SYNTHETIC_ORG_ACCOUNT_ID;
const COMMITS_TABLE = 'ORG_CODE_CONTRIBUTIONS';
const CODE_TABLE = 'ORG_CODE_ACTIVITY_DAILY';

function query(overrides: Partial<OrgContributionsQuery> = {}): OrgContributionsQuery {
  return { ...EMPTY_ORG_CONTRIBUTIONS_QUERY, ...overrides };
}

/** Every Snowflake call of the last request as `{ sql, binds }`. */
function calls(): { sql: string; binds: unknown[] }[] {
  return execute.mock.calls.map(([sql, binds]) => ({ sql: sql as string, binds: binds as unknown[] }));
}

/** The one call whose SQL selects the given column alias (each read has a distinctive one). */
function callSelecting(marker: string): { sql: string; binds: unknown[] } {
  const match = calls().find((call) => call.sql.includes(marker));
  if (!match) {
    throw new Error(`no query selects ${marker}`);
  }
  return match;
}

const kpiCall = () => callSelecting('PROJECTS_WITH_ACTIVITY');
const repoCall = () => callSelecting('repository_path,');
const feedCall = () => callSelecting('commit_message,');
const foundationOptionCall = () => callSelecting('GROUP BY foundation_id');
const projectOptionCall = () => callSelecting('GROUP BY project_id');
const employeeOptionCall = () => callSelecting('ANY_VALUE(member_display_name)');
/** Every read but the foundation options, which always read code activity. */
const commitReads = () => calls().filter((call) => !call.sql.includes('GROUP BY foundation_id'));

let service: OrgContributionsService;

beforeEach(() => {
  vi.clearAllMocks();
  execute.mockResolvedValue({ rows: [] });
  withOrgCache.mockImplementation(async (_account: string, _key: string, _ttl: number, factory: () => Promise<unknown>) => factory());
  resolveOrgScope.mockResolvedValue('all');
  service = new OrgContributionsService();
});

describe('OrgContributionsService — GitHub username search', () => {
  it('keeps the handle searchable on Commits and returns it for the Username column', async () => {
    execute.mockImplementation(async (sql: string) => ({
      rows: sql.includes('commit_message,')
        ? [
            {
              COMMIT_SHA: 'abc123',
              MEMBER_ID: 'member-one',
              PERSON_KEY: 'person-one',
              PROJECT_NAME: 'Widgets',
              MEMBER_DISPLAY_NAME: 'Mary Somerville',
              MEMBER_LOGO: null,
              GITHUB_USERNAME: 'example-gh-user',
              SOURCE: 'github',
              ACTIVITY_TS: '2026-10-01T00:00:00Z',
              COMMIT_MESSAGE: 'Fix widget',
              COMMIT_URL: 'https://github.com/example/widgets/commit/abc123',
            },
          ]
        : [],
    }));

    const response = await service.getContributions(ACCOUNT, query({ view: 'commits', search: 'example-gh-user' }));
    const { sql, binds } = feedCall();

    for (const column of ['commit_message', 'project_name', 'member_display_name', 'github_username']) {
      expect(sql).toContain(`${column} ILIKE ?`);
    }
    expect(binds.filter((value) => value === '%example-gh-user%')).toHaveLength(4);
    expect(response.commits[0]).toMatchObject({ committerName: 'Mary Somerville', username: 'example-gh-user' });
  });
});

describe('OrgContributionsService — all employee view (epic #5845)', () => {
  it.each(['commits', 'code'] as const)(
    'never reads the commits feed or the employee options, and keeps them out of the cache key, with metric=%s',
    async (metric) => {
      const response = await service.getContributions(ACCOUNT, query({ metric }), true);

      expect(calls().some((call) => call.sql.includes('commit_message,'))).toBe(false);
      expect(calls().some((call) => call.sql.includes('ANY_VALUE(member_display_name)'))).toBe(false);
      expect(() => kpiCall()).not.toThrow();
      expect(() => repoCall()).not.toThrow();
      expect(response.commits).toEqual([]);
      expect(response.employeeOptions).toEqual([]);
      expect(withOrgCache.mock.calls[0][1]).toContain(':ev:');
    }
  );

  it('still reads the feed and employee options in the full view', async () => {
    await service.getContributions(ACCOUNT, query());

    expect(() => feedCall()).not.toThrow();
    expect(() => employeeOptionCall()).not.toThrow();
    expect(withOrgCache.mock.calls[0][1]).not.toContain(':ev:');
  });
});

describe('OrgContributionsService — commit filters', () => {
  it.each([
    ['all', null],
    ['lf', 'is_lf_project = TRUE'],
    ['non_lf', 'is_lf_project = FALSE'],
  ] as const)('projectScope=%s narrows every commit read', async (projectScope, predicate) => {
    await service.getContributions(ACCOUNT, query({ projectScope }));

    expect(execute).toHaveBeenCalledTimes(6);
    for (const { sql } of calls()) {
      if (predicate) {
        expect(sql).toContain(predicate);
      } else {
        expect(sql).not.toContain('is_lf_project');
      }
    }
  });

  it('adds is_merged = TRUE to every commit read only when commitScope=merged', async () => {
    await service.getContributions(ACCOUNT, query());
    expect(calls().some(({ sql }) => sql.includes('is_merged'))).toBe(false);

    execute.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'commits', commitScope: 'merged' }));
    expect(execute).toHaveBeenCalledTimes(6);
    for (const { sql } of commitReads()) {
      expect(sql).toContain('is_merged = TRUE');
    }
  });

  it('reads every surface but the foundation options from the commits table with metric=commits', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits' }));

    expect(commitReads()).toHaveLength(5);
    for (const { sql } of commitReads()) {
      expect(sql).toContain(COMMITS_TABLE);
      expect(sql).not.toContain(CODE_TABLE);
    }
  });
});

describe('OrgContributionsService — range window', () => {
  it('windows Past 365 days as 365 calendar days, on every commit read', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits', dateRange: '365d' }));

    expect(execute).toHaveBeenCalledTimes(6);
    for (const { sql } of commitReads()) {
      expect(sql).toContain('activity_ts::date >= DATEADD(day, -365, CURRENT_DATE())');
      expect(sql).not.toContain('CURRENT_TIMESTAMP');
      expect(sql).not.toContain('month');
    }
  });

  it('windows Past 365 days code activity on activity_date', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code', dateRange: '365d' }));

    expect(kpiCall().sql).toContain('activity_date >= DATEADD(day, -365, CURRENT_DATE())');
  });

  it('windows Past 2 years as 730 calendar days on the commit reads and on code activity', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits', dateRange: '730d' }));

    for (const { sql } of commitReads()) {
      expect(sql).toContain('activity_ts::date >= DATEADD(day, -730, CURRENT_DATE())');
    }

    execute.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'code', dateRange: '730d' }));

    expect(kpiCall().sql).toContain('activity_date >= DATEADD(day, -730, CURRENT_DATE())');
    expect(feedCall().sql).toContain('activity_ts::date >= DATEADD(day, -730, CURRENT_DATE())');
  });

  it('reads all time without a date predicate', async () => {
    await service.getContributions(ACCOUNT, query({ dateRange: 'all' }));

    for (const { sql } of calls()) {
      expect(sql).not.toContain('DATEADD');
    }
  });
});

describe('OrgContributionsService — metric=code', () => {
  it('reads KPI, repositories and options from the daily code-activity table; the feed stays on commits', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code', projectScope: 'lf', commitScope: 'merged' }));

    for (const call of [kpiCall(), repoCall(), foundationOptionCall(), projectOptionCall(), employeeOptionCall()]) {
      expect(call.sql).toContain(CODE_TABLE);
      expect(call.sql).toContain('is_lf_project = TRUE');
      // Commit scope has no meaning for code activity.
      expect(call.sql).not.toContain('is_merged');
    }
    for (const call of [kpiCall(), repoCall(), projectOptionCall(), employeeOptionCall()]) {
      expect(call.sql).toContain('code_activities');
    }
    expect(kpiCall().sql).toContain(`FROM ANALYTICS.PLATINUM_LFX_ONE.${CODE_TABLE}`);

    const feed = feedCall();
    expect(feed.sql).toContain(COMMITS_TABLE);
    expect(feed.sql).not.toContain(CODE_TABLE);
    expect(feed.sql).toContain('is_lf_project = TRUE');
    expect(feed.sql).toContain('is_merged = TRUE');
  });

  it('windows code activity and the Commits feed on the same calendar-day boundary', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code', dateRange: '90d' }));

    expect(kpiCall().sql).toContain('activity_date >= DATEADD(day, -90, CURRENT_DATE())');
    expect(feedCall().sql).toContain('activity_ts::date >= DATEADD(day, -90, CURRENT_DATE())');
  });

  it('drops the search from the code KPI on the Commits tab but keeps it on the feed', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code', view: 'commits', search: 'fix' }));

    expect(kpiCall().sql).not.toContain('ILIKE');
    expect(kpiCall().binds).toEqual([ACCOUNT]);
    expect(feedCall().sql).toContain('commit_message ILIKE ?');
  });

  it('maps the activity total onto the commits KPI field', async () => {
    execute.mockImplementation(async (sql: string) =>
      sql.includes('PROJECTS_WITH_ACTIVITY') ? { rows: [{ PROJECTS_WITH_ACTIVITY: 3, REPOSITORIES: 7, COMMITS: 120 }] } : { rows: [] }
    );

    const response = await service.getContributions(ACCOUNT, query({ metric: 'code' }));

    expect(response.kpis).toEqual({ projectsWithActivity: 3, repositories: 7, commits: 120 });
  });
});

describe('OrgContributionsService — binds', () => {
  it.each(['commits', 'code'] as const)('binds one value per placeholder with foundation, projects, employees and search (metric=%s)', async (metric) => {
    for (const view of ['repositories', 'commits'] as const) {
      execute.mockClear();
      await service.getContributions(
        ACCOUNT,
        query({ metric, view, foundation: 'f-cncf', projects: ['cncf', 'k8s'], employees: ['m-1', 'm-2', 'm-3'], search: 'api' })
      );

      expect(execute).toHaveBeenCalledTimes(6);
      for (const { sql, binds } of calls()) {
        expect(binds).toHaveLength((sql.match(/\?/g) ?? []).length);
      }
    }
  });

  it("filters code activity on the daily table's own project and member columns, with no commits-table subquery", async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code', projects: ['cncf'], employees: ['m-1'], search: 'api' }));

    expect(kpiCall().sql).toContain('project_slug IN (?) OR project_id IN (?)');
    expect(kpiCall().sql).toContain('member_id IN (?)');
    for (const call of [kpiCall(), repoCall(), foundationOptionCall(), projectOptionCall(), employeeOptionCall()]) {
      expect(call.sql).not.toContain(COMMITS_TABLE);
    }
    expect(kpiCall().binds).toEqual([ACCOUNT, 'cncf', 'cncf', 'm-1', '%api%']);
    // The lifetime first contribution is the warehouse's column, so the account is bound once.
    expect(repoCall().binds).toEqual([ACCOUNT, 'cncf', 'cncf', 'm-1', '%api%']);
  });

  it('counts projects by the warehouse project key and reads the first contribution from its lifetime column, on code activity', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code' }));

    expect(kpiCall().sql).toContain('COUNT(DISTINCT project_key) AS projects');
    expect(kpiCall().sql).not.toContain('COALESCE(project_id');
    expect(repoCall().sql).toContain('org_repo_first_non_team_code_contribution_date AS first_commit_ts');
    expect(repoCall().sql).not.toContain('MIN(activity_date)');

    execute.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'code', teamMembers: 'include' }));
    expect(repoCall().sql).toContain('org_repo_first_code_contribution_date AS first_commit_ts');
  });

  it('counts projects by the warehouse project key on commits too', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits' }));

    expect(kpiCall().sql).toContain('COUNT(DISTINCT project_key) AS projects');
    expect(kpiCall().sql).not.toContain('COALESCE(project_id');
  });
});

// lfx-self-serve#4559 — the Project and Foundation filters mean what they mean on People → Contributors.
describe('OrgContributionsService — exact project and foundation filters', () => {
  it.each(['commits', 'code'] as const)(
    'matches a picked project by slug or id only, so a parent no longer pulls in its sub-projects (metric=%s)',
    async (metric) => {
      await service.getContributions(ACCOUNT, query({ metric, projects: ['cncf'] }));

      for (const call of [kpiCall(), repoCall(), feedCall()]) {
        expect(call.sql).toContain('AND (project_slug IN (?) OR project_id IN (?))');
        expect(call.sql).not.toContain('parent_slug');
      }
    }
  );

  it.each([
    // Both metrics read lf-dbt's lifetime first commit or contribution column, so each binds the account once.
    ['commits', [ACCOUNT]],
    ['code', [ACCOUNT]],
  ] as const)(
    'adds foundation_id = ? to every data read and the employee options, bound before the project, employee and search binds (metric=%s)',
    async (metric, repoAccountBinds) => {
      await service.getContributions(ACCOUNT, query({ metric, foundation: 'f-cncf', projects: ['k8s', 'helm'], employees: ['m-1'], search: 'api' }));

      for (const call of [kpiCall(), repoCall(), feedCall(), employeeOptionCall()]) {
        expect(call.sql).toContain('AND foundation_id = ?');
      }
      const picks = ['f-cncf', 'k8s', 'helm', 'k8s', 'helm', 'm-1'];
      expect(kpiCall().binds).toEqual([ACCOUNT, ...picks, '%api%']);
      expect(repoCall().binds).toEqual([...repoAccountBinds, ...picks, '%api%']);
      expect(feedCall().binds).toEqual([ACCOUNT, ...picks, '%api%', '%api%', '%api%', '%api%']);
      // Employee options skip the project and employee picks but narrow to the foundation.
      expect(employeeOptionCall().binds).toEqual([ACCOUNT, 'f-cncf']);
    }
  );

  it.each(['commits', 'code'] as const)('builds project options from the window and project type alone, whatever is picked (metric=%s)', async (metric) => {
    await service.getContributions(ACCOUNT, query({ metric, projectScope: 'lf', foundation: 'f-cncf', projects: ['k8s'], employees: ['m-1'] }));

    const { sql, binds } = projectOptionCall();
    expect(sql).toContain('is_lf_project = TRUE');
    expect(sql).toContain('ANY_VALUE(foundation_id) AS foundation_id');
    expect(sql).not.toContain('foundation_id = ?');
    expect(sql).not.toContain('project_slug IN');
    expect(sql).not.toContain('member_id IN');
    expect(binds).toEqual([ACCOUNT]);
  });

  it.each([
    ['commits', 'all'],
    ['commits', 'merged'],
    ['code', 'all'],
  ] as const)(
    'builds foundation options from code activity in the window and project type alone, whatever is picked (metric=%s, commitScope=%s)',
    async (metric, commitScope) => {
      await service.getContributions(
        ACCOUNT,
        query({ metric, commitScope, projectScope: 'lf', dateRange: '90d', foundation: 'f-cncf', projects: ['k8s'], employees: ['m-1'] })
      );

      const { sql, binds } = foundationOptionCall();
      expect(sql).toContain(`FROM ANALYTICS.PLATINUM_LFX_ONE.${CODE_TABLE}`);
      expect(sql).toContain('activity_date >= DATEADD(day, -90, CURRENT_DATE())');
      expect(sql).toContain('is_lf_project = TRUE');
      expect(sql).not.toContain('is_merged');
      expect(sql).not.toContain('foundation_id = ?');
      expect(sql).not.toContain('project_slug IN');
      expect(sql).not.toContain('member_id IN');
      expect(binds).toEqual([ACCOUNT]);
    }
  );

  it('leaves the foundation out of every read when none is picked', async () => {
    await service.getContributions(ACCOUNT, query());

    for (const { sql } of calls()) {
      expect(sql).not.toContain('foundation_id = ?');
    }
  });

  it('returns foundation options and each project option with its foundation', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('GROUP BY foundation_id')) {
        return { rows: [{ FOUNDATION_ID: 'f-cncf', FOUNDATION_NAME: 'CNCF' }] };
      }
      if (sql.includes('GROUP BY project_id')) {
        return { rows: [{ PROJECT_ID: 'p-k8s', PROJECT_SLUG: 'k8s', PROJECT_NAME: 'Kubernetes', FOUNDATION_ID: 'f-cncf', COMMITS: 4 }] };
      }
      return { rows: [] };
    });

    const response = await service.getContributions(ACCOUNT, query());

    expect(response.foundationOptions).toEqual([{ foundationId: 'f-cncf', foundationName: 'CNCF' }]);
    expect(response.projectOptions).toEqual([{ slug: 'k8s', projectId: 'p-k8s', name: 'Kubernetes', commits: 4, foundationId: 'f-cncf' }]);
  });
});

describe('OrgContributionsService — team members', () => {
  it.each(['commits', 'code'] as const)('leaves team members in every read under include (metric=%s)', async (metric) => {
    await service.getContributions(ACCOUNT, query({ metric, teamMembers: 'include' }));

    expect(calls().some(({ sql }) => sql.includes('is_cdp_team_member'))).toBe(false);
  });

  it.each(['commits', 'code'] as const)('drops team members from every read by default (metric=%s)', async (metric) => {
    await service.getContributions(ACCOUNT, query({ metric }));

    expect(execute).toHaveBeenCalledTimes(6);
    for (const { sql } of calls()) {
      expect(sql).toContain('NOT COALESCE(is_cdp_team_member, FALSE)');
    }
  });

  it('keys include and exclude apart in the cache', async () => {
    await service.getContributions(ACCOUNT, query({ teamMembers: 'include' }));
    await service.getContributions(ACCOUNT, query({ teamMembers: 'exclude' }));
    const [include, exclude] = withOrgCache.mock.calls.map((call) => call[1] as string);

    expect(include).not.toBe(exclude);
  });

  it.each(['commits', 'code'] as const)(
    'tells Snowflake a missing flag column is expected on every read under exclude, and nothing under include (metric=%s)',
    async (metric) => {
      await service.getContributions(ACCOUNT, query({ metric }));
      // The commits metric's repository read also expects lf-dbt's non-team first commit column (lfx-self-serve#4685).
      const repoSql = repoCall().sql;
      for (const [sql, , options] of execute.mock.calls as [string, unknown, { expectInvalidIdentifier?: string | string[] } | undefined][]) {
        expect(options?.expectInvalidIdentifier).toEqual(
          metric === 'commits' && sql === repoSql ? ['IS_CDP_TEAM_MEMBER', 'ORG_REPO_FIRST_NON_TEAM_COMMIT_TS'] : 'IS_CDP_TEAM_MEMBER'
        );
      }

      execute.mockClear();
      await service.getContributions(ACCOUNT, query({ metric, teamMembers: 'include' }));
      expect(execute.mock.calls.every((call) => call[2] === undefined)).toBe(true);
    }
  );

  it("reads lf-dbt's lifetime first commit without team members under the commits metric, with no first-commit CTE", async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits', projectScope: 'lf', commitScope: 'merged' }));

    const { sql, binds } = repoCall();
    expect(sql).toContain('ORG_REPO_FIRST_NON_TEAM_COMMIT_TS AS first_commit_ts');
    expect(sql).not.toContain('org_repo_first_commit_ts');
    expect(sql).not.toContain('repo_first');
    expect(binds[0]).toBe(ACCOUNT);
    expect(binds.filter((bind) => bind === ACCOUNT)).toHaveLength(1);
  });

  it("keeps the warehouse's lifetime first commit under include", async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits', teamMembers: 'include' }));

    expect(repoCall().sql).toContain('org_repo_first_commit_ts AS first_commit_ts');
    expect(repoCall().sql).not.toContain('FIRST_NON_TEAM');
  });

  it('reads the inclusive first commit without the counts note, and never stores the payload, while the non-team column is not built yet', async () => {
    const missingFirstCommit = Object.assign(
      new Error("SQL compilation error: error line 11 at position 14\ninvalid identifier 'ORG_REPO_FIRST_NON_TEAM_COMMIT_TS'"),
      {
        code: '000904',
      }
    );
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_REPO_FIRST_NON_TEAM_COMMIT_TS')) throw missingFirstCommit;
      return { rows: [] };
    });

    const response = await service.getContributions(ACCOUNT, query({ metric: 'commits' }));

    // Only the First Commit falls back: team members stay out of the counts, so the counts note stays off.
    expect(response.teamMembersUnavailable).toBeUndefined();
    const repoReads = execute.mock.calls.filter(([sql]) => String(sql).includes('first_commit_ts'));
    expect(repoReads.at(-1)?.[0]).toContain('org_repo_first_commit_ts AS first_commit_ts');
    expect(repoReads.at(-1)?.[0]).toContain('NOT COALESCE(is_cdp_team_member, FALSE)');
    // The payload the service built is flagged, so `storable` keeps it out of the cache.
    const raw = await (withOrgCache.mock.results[0].value as Promise<{ firstCommitUnavailable?: true }>);
    expect(raw.firstCommitUnavailable).toBe(true);
    const storable = withOrgCache.mock.calls[0][5] as (value: unknown) => boolean;
    expect(storable(raw)).toBe(false);
    expect(storable({ teamMembersUnavailable: true })).toBe(false);
    expect(storable({})).toBe(true);
  });

  describe('while the warehouse has no team-member flag yet', () => {
    const missingColumn = Object.assign(new Error("SQL compilation error: error line 9 at position 18\ninvalid identifier 'IS_CDP_TEAM_MEMBER'"), {
      code: '000904',
    });

    beforeEach(() => {
      execute.mockImplementation(async (sql: string) => {
        if (sql.includes('is_cdp_team_member')) throw missingColumn;
        return { rows: [] };
      });
    });

    it('serves every read with team members, says so, and never stores the payload', async () => {
      const response = await service.getContributions(ACCOUNT, query());

      expect(response.teamMembersUnavailable).toBe(true);
      const unfiltered = execute.mock.calls.filter(([sql]) => !String(sql).includes('is_cdp_team_member'));
      expect(unfiltered).toHaveLength(6);
      const storable = withOrgCache.mock.calls[0][5] as (value: unknown) => boolean;
      expect(storable({ teamMembersUnavailable: true })).toBe(false);
      expect(storable({})).toBe(true);
    });

    it('still rejects any other warehouse error', async () => {
      execute.mockRejectedValue(new Error('Warehouse timeout'));

      await expect(service.getContributions(ACCOUNT, query())).rejects.toThrow('Warehouse timeout');
    });
  });
});

describe('OrgContributionsService — cache key', () => {
  it('is versioned and differs per projectScope, commitScope, metric and foundation', async () => {
    const variants: Partial<OrgContributionsQuery>[] = [
      {},
      { projectScope: 'lf' },
      { projectScope: 'non_lf' },
      { commitScope: 'merged' },
      { metric: 'commits' },
      { foundation: 'f-cncf' },
      { foundation: 'f-lfai' },
    ];
    for (const overrides of variants) {
      await service.getContributions(ACCOUNT, query(overrides));
    }
    const keys = withOrgCache.mock.calls.map((call) => call[1] as string);

    for (const key of keys) {
      expect(key).toMatch(/^contributions:v5:[0-9a-f]{64}$/);
    }
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps a value holding a comma apart from two values', async () => {
    await service.getContributions(ACCOUNT, query({ projects: ['a,b'] }));
    await service.getContributions(ACCOUNT, query({ projects: ['a', 'b'] }));
    const [joined, split] = withOrgCache.mock.calls.map((call) => call[1] as string);

    expect(joined).not.toBe(split);
  });

  it('stays the same length however long the search is', async () => {
    await service.getContributions(ACCOUNT, query({ search: 'x' }));
    await service.getContributions(ACCOUNT, query({ search: 'x'.repeat(5000) }));
    const [shortKey, longKey] = withOrgCache.mock.calls.map((call) => call[1] as string);

    expect(longKey).not.toBe(shortKey);
    expect(longKey.length).toBe(shortKey.length);
  });
});

// lfx-self-serve-ops#1219
describe('OrgContributionsService — organization scope', () => {
  const grantInsights = () => resolveOrgScope.mockImplementation(async (_snowflake: unknown, _account: string, scope: string) => scope);

  it('resolves the requested scope for the account before reading', async () => {
    await service.getContributions(ACCOUNT, query({ orgScope: 'insights' }));

    expect(resolveOrgScope).toHaveBeenCalledWith(expect.anything(), ACCOUNT, 'insights');
  });

  it('reads exactly the all-organizations SQL and key when an insights request resolves to all', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'commits', commitScope: 'merged', orgScope: 'all' }));
    const allSql = calls().map(({ sql }) => sql);
    const allKey = withOrgCache.mock.calls[0][1];

    execute.mockClear();
    withOrgCache.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'commits', commitScope: 'merged', orgScope: 'insights' }));

    expect(calls().map(({ sql }) => sql)).toEqual(allSql);
    expect(withOrgCache.mock.calls[0][1]).toBe(allKey);
    for (const sql of allSql) {
      expect(sql).not.toContain('insights');
    }
  });

  it("keeps only Insights-scoped commits under insights, with the Insights scope's merged flag", async () => {
    grantInsights();

    await service.getContributions(ACCOUNT, query({ metric: 'commits', commitScope: 'merged', orgScope: 'insights' }));

    expect(commitReads()).toHaveLength(5);
    for (const { sql } of commitReads()) {
      expect(sql).toContain('AND COALESCE(is_insights_scope, FALSE)');
      expect(sql).toContain('AND insights_is_merged = TRUE');
    }
    expect(foundationOptionCall().sql).toContain('AND insights_code_activities > 0');
  });

  it("reads the first commit's insights_ twin under insights, with and without team members", async () => {
    grantInsights();

    await service.getContributions(ACCOUNT, query({ metric: 'commits', orgScope: 'insights' }));
    expect(repoCall().sql).toContain('INSIGHTS_ORG_REPO_FIRST_NON_TEAM_COMMIT_TS AS first_commit_ts');

    execute.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'commits', teamMembers: 'include', orgScope: 'insights' }));
    expect(repoCall().sql).toContain('insights_org_repo_first_commit_ts AS first_commit_ts');
  });

  it("reads the first contribution's insights_ twin under insights, with and without team members", async () => {
    grantInsights();

    await service.getContributions(ACCOUNT, query({ metric: 'code', orgScope: 'insights' }));
    expect(repoCall().sql).toContain('insights_org_repo_first_non_team_code_contribution_date AS first_commit_ts');

    execute.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'code', teamMembers: 'include', orgScope: 'insights' }));
    expect(repoCall().sql).toContain('insights_org_repo_first_code_contribution_date AS first_commit_ts');
  });

  it('falls back to the inclusive insights_ first commit while the Insights non-team twin is not built yet', async () => {
    grantInsights();
    const missingTwin = Object.assign(new Error("SQL compilation error:\ninvalid identifier 'INSIGHTS_ORG_REPO_FIRST_NON_TEAM_COMMIT_TS'"), {
      code: '000904',
    });
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('INSIGHTS_ORG_REPO_FIRST_NON_TEAM_COMMIT_TS')) throw missingTwin;
      return { rows: [] };
    });

    await service.getContributions(ACCOUNT, query({ metric: 'commits', orgScope: 'insights' }));

    const repoReads = execute.mock.calls.filter(([sql]) => String(sql).includes('first_commit_ts'));
    expect(repoReads.at(-1)?.[0]).toContain('insights_org_repo_first_commit_ts AS first_commit_ts');
  });

  it('sums and gates on the Insights-scoped code activities under insights; the feed keeps Insights-scoped commits', async () => {
    grantInsights();

    await service.getContributions(ACCOUNT, query({ metric: 'code', orgScope: 'insights' }));

    // Each read takes the Insights-scoped count under the all-organizations name, then sums that.
    for (const call of [kpiCall(), repoCall(), projectOptionCall(), employeeOptionCall()]) {
      expect(call.sql).toContain('insights_code_activities AS code_activities');
      expect(call.sql).not.toMatch(/[^_]code_activities AS code_activities/);
    }
    expect(kpiCall().sql).toContain('COALESCE(SUM(code_activities), 0) FROM served) AS COMMITS');
    for (const call of [kpiCall(), repoCall(), foundationOptionCall(), projectOptionCall(), employeeOptionCall()]) {
      expect(call.sql).toContain('AND insights_code_activities > 0');
    }
    expect(feedCall().sql).toContain('AND COALESCE(is_insights_scope, FALSE)');
    for (const { binds, sql } of calls()) {
      expect(binds).toHaveLength((sql.match(/\?/g) ?? []).length);
    }
  });

  it('keys insights and all apart in the cache', async () => {
    grantInsights();

    await service.getContributions(ACCOUNT, query({ orgScope: 'insights' }));
    await service.getContributions(ACCOUNT, query({ orgScope: 'all' }));
    const [insights, all] = withOrgCache.mock.calls.map((call) => call[1] as string);

    expect(insights).toMatch(/^contributions:v5:[0-9a-f]{64}$/);
    expect(insights).not.toBe(all);
  });
});

// lfx-self-serve#6367
describe('OrgContributionsService — family roll-up reads', () => {
  const ROLL_UP_KEY = 'family-001410000000000TOP';
  const SIBLING = '001410000000000SIB';
  const OTHER = '001410000000000OTH';
  const req = {} as Parameters<OrgContributionsService['getFamilyContributions']>[0];
  const NAMES: Record<string, string> = { [ACCOUNT]: 'Acme', [SIBLING]: 'Acme Labs', [OTHER]: 'Acme Systems' };
  const familyOf = (accounts: string[], company?: string) =>
    service.familyScope(
      {
        rollUpKey: ROLL_UP_KEY,
        rootUid: '001410000000000TOP',
        members: accounts.map((accountId) => ({ uid: accountId, accountId, name: NAMES[accountId], logoUrl: null })),
        complete: false,
        excludedCount: 2,
      },
      company
    );
  const contributionsKeys = () =>
    withOrgCache.mock.calls.filter(([, key]) => (key as string).startsWith('contributions')).map(([org, key]) => [org as string, key as string]);
  /** Accounts with an Insights organization, as their account context rows answer the family scope read. */
  const withInsightsOrgs = (...accounts: string[]) =>
    execute.mockImplementation(async (sql: string) =>
      sql.includes('ORG_LENS_ACCOUNT_CONTEXT')
        ? {
            rows: accounts.map((accountId) => ({
              ACCOUNT_ID: accountId,
              CDEV_ORG_ID: `cdev-${accountId}`,
              CDEV_ORG_NAME: 'Insights org',
              RELATED_ORG_COUNT: 2,
              HAS_INSIGHTS_ORG: true,
            })),
          }
        : { rows: [] }
    );

  it('keys an entry by the roll-up and the exact account set it counts, so callers who read different organizations never share one', async () => {
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query());
    await service.getFamilyContributions(req, familyOf([SIBLING, ACCOUNT]), query());
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING, OTHER]), query());
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING], SIBLING), query());

    const [first, reordered, wider, narrowed] = contributionsKeys();
    expect(first[0]).toBe(ROLL_UP_KEY);
    expect(first[1]).toMatch(/^contributions-family:v1:[0-9a-f]{64}:family:[0-9a-f]{64}:insights:[0-9a-f]{64}$/);
    expect(reordered).toEqual(first);
    expect(wider[1]).not.toBe(first[1]);
    expect(narrowed[1]).not.toBe(first[1]);
  });

  it('keys an insights entry apart when a company gains or loses its Insights organization', async () => {
    withInsightsOrgs(ACCOUNT);
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ orgScope: 'insights' }));
    withInsightsOrgs(ACCOUNT, SIBLING);
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ orgScope: 'insights' }));

    const [before, after] = contributionsKeys();
    expect(after[1]).not.toBe(before[1]);
  });

  it.each([
    ['all-organizations', /(?<!INSIGHTS_)ORG_REPO_FIRST_NON_TEAM_COMMIT_TS/, 'ORG_REPO_FIRST_NON_TEAM_COMMIT_TS'],
    ['Insights', /INSIGHTS_ORG_REPO_FIRST_NON_TEAM_COMMIT_TS/, 'INSIGHTS_ORG_REPO_FIRST_NON_TEAM_COMMIT_TS'],
  ])('falls back to the inclusive first commit when a mixed-scope family meets a missing %s non-team column', async (_name, column, identifier) => {
    const missing = Object.assign(new Error(`SQL compilation error:\ninvalid identifier '${identifier}'`), { code: '000904' });
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_LENS_ACCOUNT_CONTEXT')) {
        return { rows: [{ ACCOUNT_ID: ACCOUNT, CDEV_ORG_ID: `cdev-${ACCOUNT}`, CDEV_ORG_NAME: 'Insights org', RELATED_ORG_COUNT: 2, HAS_INSIGHTS_ORG: true }] };
      }
      if (column.test(sql)) throw missing;
      return { rows: [] };
    });

    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ metric: 'commits', orgScope: 'insights' }));

    const repoReads = execute.mock.calls.filter(([sql]) => String(sql).includes('first_commit_ts'));
    expect(repoReads.at(-1)?.[0]).toContain('insights_org_repo_first_commit_ts AS first_commit_ts');
    expect(repoReads.at(-1)?.[0]).not.toContain('NON_TEAM');
  });

  it('binds every served account, and leaves the single-organization key and binds as they were', async () => {
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ metric: 'commits' }));
    expect(kpiCall().sql).toContain('account_id IN (?, ?)');
    expect(kpiCall().binds).toEqual([ACCOUNT, SIBLING]);

    execute.mockClear();
    withOrgCache.mockClear();
    await service.getContributions(ACCOUNT, query({ metric: 'commits' }));
    expect(contributionsKeys()).toEqual([[ACCOUNT, expect.stringMatching(/^contributions:v5:[0-9a-f]{64}$/)]]);
    expect(kpiCall().sql).toContain('account_id = ?');
    expect(kpiCall().binds).toEqual([ACCOUNT]);
  });

  it('serves each company under its own organization scope: insights where it has an Insights organization, all where it has none', async () => {
    withInsightsOrgs(ACCOUNT);

    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ metric: 'code', orgScope: 'insights' }));

    const { sql, binds } = kpiCall();
    const [insightsBranch, allBranch] = sql.split('UNION ALL');
    expect(insightsBranch).toContain('insights_code_activities AS code_activities');
    expect(insightsBranch).toContain('AND insights_code_activities > 0');
    expect(insightsBranch).toContain('account_id = ?');
    expect(allBranch).toContain(' code_activities AS code_activities');
    expect(allBranch).not.toContain('insights_');
    expect(binds).toEqual([ACCOUNT, SIBLING]);

    execute.mockClear();
    await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ metric: 'code', orgScope: 'all' }));
    expect(kpiCall().sql).not.toContain('UNION ALL');
    expect(kpiCall().sql).not.toContain('insights_');
  });

  it('carries each row organization, the family organizations and its coverage', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('repository_path,'))
        return { rows: [{ ACCOUNT_ID: SIBLING, REPOSITORY_URL: 'https://github.com/o/r', REPOSITORY_PATH: 'o/r', TOTAL_RECORDS: 1 }] };
      if (sql.includes('commit_message,')) return { rows: [{ ACCOUNT_ID: ACCOUNT, COMMIT_ID: 'c1', TOTAL_RECORDS: 1 }] };
      return { rows: [] };
    });

    const repositories = await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query());
    const commits = await service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query({ view: 'commits' }));

    expect(repositories.accountId).toBe(ROLL_UP_KEY);
    expect(repositories.repositories[0].organization).toEqual({ accountId: SIBLING, name: NAMES[SIBLING] });
    expect(commits.commits[0].organization).toEqual({ accountId: ACCOUNT, name: NAMES[ACCOUNT] });
    expect(repositories.organizations?.map((organization) => organization.accountId)).toEqual([ACCOUNT, SIBLING]);
    expect(repositories.rollUp).toEqual({ complete: false, excludedCount: 2 });

    const single = await service.getContributions(ACCOUNT, query());
    expect(single.repositories[0]).not.toHaveProperty('organization');
    expect(single).not.toHaveProperty('rollUp');
  });

  it('orders by company position under the Company sort, binding the accounts in company-name order', async () => {
    await service.getFamilyContributions(req, familyOf([SIBLING, ACCOUNT]), query({ sort: 'company', dir: 1, commitSort: 'company' }));

    expect(repoCall().sql).toContain('ORDER BY CASE account_id WHEN ? THEN 0 WHEN ? THEN 1 END ASC, repository_url ASC, account_id ASC');
    expect(feedCall().sql).toContain('ORDER BY CASE account_id WHEN ? THEN 0 WHEN ? THEN 1 END DESC, commit_id ASC, account_id ASC');
    for (const { sql, binds } of [repoCall(), feedCall()]) {
      expect(binds).toHaveLength((sql.match(/\?/g) ?? []).length);
      expect(binds.slice(-2)).toEqual([ACCOUNT, SIBLING]);
    }
  });

  it('reports the family organization scope: any Insights organization, the companies with none, and the related organizations added up', async () => {
    withInsightsOrgs(SIBLING);

    const scope = await service.getFamilyOrgScope(req, familyOf([ACCOUNT, SIBLING]));
    expect(scope).toEqual({
      accountId: ROLL_UP_KEY,
      hasInsightsOrg: true,
      insightsOrgId: null,
      insightsOrgName: null,
      relatedOrgCount: 2,
      organizationsWithoutInsightsOrg: [{ accountId: ACCOUNT, name: NAMES[ACCOUNT] }],
      rollUp: { complete: false, excludedCount: 2 },
    });

    const narrowed = await service.getFamilyOrgScope(req, familyOf([ACCOUNT, SIBLING], SIBLING));
    expect(narrowed).toMatchObject({ hasInsightsOrg: true, insightsOrgId: `cdev-${SIBLING}`, organizationsWithoutInsightsOrg: [] });
  });

  it('passes a failed read on as an error', async () => {
    execute.mockRejectedValue(new Error('Warehouse timeout'));

    await expect(service.getFamilyContributions(req, familyOf([ACCOUNT, SIBLING]), query())).rejects.toThrow('Warehouse timeout');
  });
});

describe('OrgContributionsService — CDP company (lfx-self-serve#6612)', () => {
  const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

  it('reads the CDP tables by cdp_id with the Commits feed but no employee options, keeping only the allowed projects in every read', async () => {
    const cdp = new OrgContributionsService('cdp');
    await cdp.getCdpContributions(CDP_ID, query({ metric: 'code' }), ['envoy', 'envoy', 'cilium']);

    expect(feedCall().sql).toContain('CDP_CODE_CONTRIBUTIONS');
    expect(() => employeeOptionCall()).toThrow();
    for (const call of calls()) {
      expect(call.sql).toMatch(/CDP_CODE_(ACTIVITY_DAILY|CONTRIBUTIONS)/);
      expect(call.sql).toContain('t.cdp_id AS account_id');
      expect(call.sql).not.toContain(CODE_TABLE);
      // An allowlist, so a project the tables gained after the caller's check is never read.
      expect(call.sql).toContain('AND project_slug IN (?, ?)');
      expect(call.sql).not.toContain('NOT IN');
      expect(call.binds).toEqual(expect.arrayContaining([CDP_ID, 'cilium', 'envoy']));
    }
    expect(resolveOrgScope).not.toHaveBeenCalled();
  });

  it('applies no team-member filter: the CDP tables already leave team members out', async () => {
    const cdp = new OrgContributionsService('cdp');
    await cdp.getCdpContributions(CDP_ID, query({ metric: 'code', teamMembers: 'exclude' }), ['envoy']);

    for (const call of calls()) {
      expect(call.sql).not.toContain('is_cdp_team_member');
      expect(call.sql).not.toMatch(/first_non_team/i);
    }
  });

  it('lists only non-blank slugs, counting an unclassified row as not outside the LF', async () => {
    const cdp = new OrgContributionsService('cdp');
    await cdp.getCdpProjectSlugs(CDP_ID);

    const [{ sql, binds }] = calls();
    expect(sql).toContain('BOOLAND_AGG(COALESCE(is_outside_lf, FALSE))');
    expect(sql).toContain("NULLIF(TRIM(project_slug), '') IS NOT NULL");
    expect(binds).toEqual([CDP_ID]);
  });

  it('reads nothing for an empty allowlist', async () => {
    const cdp = new OrgContributionsService('cdp');
    await cdp.getCdpContributions(CDP_ID, query({ metric: 'code' }), []);

    expect(calls().length).toBeGreaterThan(0);
    for (const call of calls()) {
      expect(call.sql).toContain('AND FALSE');
      expect(call.sql).not.toMatch(/project_slug (NOT )?IN/);
    }
  });

  it('keeps the account reads free of any project allowlist', async () => {
    await service.getContributions(ACCOUNT, query({ metric: 'code' }));

    for (const call of calls()) {
      expect(call.sql).not.toMatch(/project_slug (NOT )?IN|AND FALSE/);
    }
  });

  it('reads the CDP commits table under the commits metric', async () => {
    const cdp = new OrgContributionsService('cdp');
    await cdp.getCdpContributions(CDP_ID, query({ metric: 'commits' }), []);

    expect(kpiCall().sql).toContain('CDP_CODE_CONTRIBUTIONS');
    expect(repoCall().sql).toContain('CDP_CODE_CONTRIBUTIONS');
    expect(kpiCall().sql).not.toContain(`PLATINUM_LFX_ONE.${COMMITS_TABLE}`);
  });

  it('keys the cache by the allowed projects, whatever their order', async () => {
    const cdp = new OrgContributionsService('cdp');
    await cdp.getCdpContributions(CDP_ID, query(), ['b', 'a']);
    await cdp.getCdpContributions(CDP_ID, query(), ['a', 'b']);
    await cdp.getCdpContributions(CDP_ID, query(), ['a']);

    const keys = withOrgCache.mock.calls.map(([, key]) => key as string);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
