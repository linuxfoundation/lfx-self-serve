// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createRequire } from 'node:module';

import { EMPTY_ORG_CONTRIBUTIONS_QUERY } from '@lfx-one/shared/constants';
import type { OrgContributionsQuery, OrgContributionsResponse } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-commit-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-team-members.utils')),
  ...(await import('../../../../../packages/shared/src/utils/github-url.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
}));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./valkey.service', () => ({
  withOrgCache: vi.fn(async (_org: string, _key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()),
}));
vi.mock('./logger.service', () => ({ logger: { debug: vi.fn(), warning: vi.fn() } }));

import { OrgContributionsService } from './org-contributions.service';

interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: (string | number | null)[]): unknown;
    all(...values: (string | number | null)[]): Record<string, unknown>[];
  };
  close(): void;
}

// node:sqlite needs Node >= 22.13; this app's Node typings predate the module, hence the local shape.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => SqlDatabase };

const ACME = '0014100000AcmeAAAA';
const LABS = '0014100000LabsAAAA';
const ROLL_UP_KEY = 'family-0014100000AcmeAAAA';

/** The Snowflake statements this service builds, in SQLite: no schema, `ANY_VALUE` as `MAX`, `QUALIFY` as a subquery. */
function toSqlite(sql: string): string {
  return sql
    .replaceAll('ANALYTICS.PLATINUM_LFX_ONE.', '')
    .replaceAll('ANY_VALUE(', 'MAX(')
    .replace(/FROM served\s+QUALIFY (ROW_NUMBER\(\) OVER \([^)]*\)) = 1/, 'FROM (SELECT *, $1 AS rn FROM served) WHERE rn = 1');
}

/** Snowflake answers unquoted aliases in upper case, and booleans as booleans. */
function toSnowflakeRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.toUpperCase(), key.toUpperCase() === 'HAS_INSIGHTS_ORG' ? value === 1 : value]));
}

// Columns as the platinum models publish them. ACME has an Insights organization and LABS has none. Commit `shared` and
// person m1 are credited to both companies; project p3 has no project id, so its key is its slug.
const SCHEMA = `
  CREATE TABLE ORG_CODE_CONTRIBUTIONS (
    account_id TEXT, commit_id TEXT, repository_url TEXT, repository_path TEXT, source TEXT,
    project_id TEXT, project_key TEXT, project_slug TEXT, project_name TEXT, project_logo TEXT,
    foundation_id TEXT, foundation_name TEXT, member_id TEXT, member_display_name TEXT, github_username TEXT,
    member_logo TEXT, person_key TEXT, activity_ts TEXT, commit_message TEXT, commit_url TEXT,
    org_repo_first_commit_ts TEXT, org_repo_first_non_team_commit_ts TEXT,
    insights_org_repo_first_commit_ts TEXT, insights_org_repo_first_non_team_commit_ts TEXT,
    is_lf_project INTEGER, is_merged INTEGER, insights_is_merged INTEGER, is_cdp_team_member INTEGER, is_insights_scope INTEGER
  );
  CREATE TABLE ORG_CODE_ACTIVITY_DAILY (
    account_id TEXT, repository_url TEXT, repository_path TEXT, source TEXT,
    project_id TEXT, project_key TEXT, project_slug TEXT, project_name TEXT, project_logo TEXT,
    foundation_id TEXT, foundation_name TEXT, member_id TEXT, member_display_name TEXT, person_key TEXT,
    activity_date TEXT, is_lf_project INTEGER, code_activities INTEGER, insights_code_activities INTEGER, is_cdp_team_member INTEGER,
    org_repo_first_code_contribution_date TEXT, org_repo_first_non_team_code_contribution_date TEXT,
    insights_org_repo_first_code_contribution_date TEXT, insights_org_repo_first_non_team_code_contribution_date TEXT
  );
  CREATE TABLE ORG_LENS_ACCOUNT_CONTEXT (ACCOUNT_ID TEXT, CDEV_ORG_ID TEXT, CDEV_ORG_NAME TEXT, RELATED_ORG_COUNT INTEGER, HAS_INSIGHTS_ORG INTEGER);
`;

interface CommitFixture {
  account: string;
  commit: string;
  repo: string;
  project: string | null;
  slug: string;
  member: string;
  insights: boolean;
  day: string;
}

const COMMITS: CommitFixture[] = [
  { account: ACME, commit: 'c1', repo: 'r1', project: 'p1', slug: 'p1-slug', member: 'm1', insights: true, day: '2026-03-01' },
  { account: ACME, commit: 'c2', repo: 'r2', project: 'p2', slug: 'p2-slug', member: 'm2', insights: false, day: '2026-03-02' },
  { account: ACME, commit: 'shared', repo: 'r1', project: 'p1', slug: 'p1-slug', member: 'm1', insights: true, day: '2026-03-03' },
  { account: LABS, commit: 'shared', repo: 'r1', project: 'p1', slug: 'p1-slug', member: 'm1', insights: false, day: '2026-03-03' },
  { account: LABS, commit: 'c3', repo: 'r3', project: null, slug: 'p3-slug', member: 'm4', insights: false, day: '2026-03-04' },
];

interface ActivityFixture {
  account: string;
  repo: string;
  project: string;
  member: string;
  code: number;
  insights: number;
  /** The warehouse's lifetime first day for the account and repository: earlier than any row here, as a long history is. */
  first: string;
}

const ACTIVITY: ActivityFixture[] = [
  { account: ACME, repo: 'r1', project: 'p1', member: 'm1', code: 3, insights: 3, first: '2024-01-10' },
  { account: ACME, repo: 'r2', project: 'p2', member: 'm2', code: 2, insights: 0, first: '2024-02-10' },
  { account: LABS, repo: 'r1', project: 'p1', member: 'm1', code: 4, insights: 0, first: '2025-05-05' },
  { account: LABS, repo: 'r3', project: 'p3', member: 'm4', code: 1, insights: 0, first: '2025-06-06' },
];

let database: SqlDatabase;
let service: OrgContributionsService;
const req = {} as Request;

function seed(): void {
  database.exec(SCHEMA);
  const commit = database.prepare(`INSERT INTO ORG_CODE_CONTRIBUTIONS VALUES (${Array(29).fill('?').join(', ')})`);
  for (const row of COMMITS) {
    const ts = `${row.day} 10:00:00`;
    commit.run(
      ...[row.account, row.commit, row.repo, `org/${row.repo}`, 'github'],
      ...[row.project, row.project ?? row.slug, row.slug, `Project ${row.slug}`, null],
      ...['f1', 'Foundation One', row.member, `Person ${row.member}`, `gh-${row.member}`],
      ...[null, `person-${row.member}`, ts, `message ${row.commit}`, null],
      ...['2024-01-01 00:00:00', '2024-01-01 00:00:00', row.insights ? '2024-01-01 00:00:00' : null, row.insights ? '2024-01-01 00:00:00' : null],
      ...[1, 1, row.insights ? 1 : 0, 0, row.insights ? 1 : 0]
    );
  }
  const activity = database.prepare(`INSERT INTO ORG_CODE_ACTIVITY_DAILY VALUES (${Array(23).fill('?').join(', ')})`);
  for (const row of ACTIVITY) {
    activity.run(
      ...[row.account, row.repo, `org/${row.repo}`, 'github'],
      ...[row.project, row.project, `${row.project}-slug`, `Project ${row.project}`, null],
      ...['f1', 'Foundation One', row.member, `Person ${row.member}`, `person-${row.member}`],
      ...['2026-03-05', 1, row.code, row.insights, 0],
      ...[row.first, row.first, row.insights > 0 ? row.first : null, row.insights > 0 ? row.first : null]
    );
  }
  database.prepare('INSERT INTO ORG_LENS_ACCOUNT_CONTEXT VALUES (?, ?, ?, ?, ?)').run(ACME, 'cdev-acme', 'Acme Insights', 3, 1);
  database.prepare('INSERT INTO ORG_LENS_ACCOUNT_CONTEXT VALUES (?, ?, ?, ?, ?)').run(LABS, null, null, 2, 0);
}

function query(overrides: Partial<OrgContributionsQuery> = {}): OrgContributionsQuery {
  return { ...EMPTY_ORG_CONTRIBUTIONS_QUERY, dateRange: 'all', size: 50, ...overrides };
}

function family(company?: string) {
  return service.familyScope(
    {
      rollUpKey: ROLL_UP_KEY,
      rootUid: ACME,
      members: [
        { uid: LABS, accountId: LABS, name: 'Acme Labs', logoUrl: null },
        { uid: ACME, accountId: ACME, name: 'Acme', logoUrl: null },
      ],
      complete: true,
      excludedCount: 0,
    },
    company
  );
}

const figures = (response: OrgContributionsResponse) => ({ ...response.kpis, totalRecords: response.totalRecords });
const repoRows = (response: OrgContributionsResponse) =>
  response.repositories.map((row) => [row.organization?.name, row.repositoryPath, row.commits, row.firstCommitTs?.slice(0, 10)]);

beforeEach(() => {
  database = new DatabaseSync(':memory:');
  seed();
  execute.mockImplementation(async (sql: string, binds: (string | number)[] = []) => ({
    rows: database
      .prepare(toSqlite(sql))
      .all(...binds)
      .map(toSnowflakeRow),
  }));
  service = new OrgContributionsService();
});

afterEach(() => {
  database.close();
});

describe('Code Contributions family roll-up reads run against SQLite (lfx-self-serve#6367)', () => {
  it('counts a commit credited to two companies once, lists it for each in the feed, and adds up repositories and projects', async () => {
    const repositories = await service.getFamilyContributions(req, family(), query({ metric: 'commits', orgScope: 'all' }));
    const feed = await service.getFamilyContributions(req, family(), query({ metric: 'commits', orgScope: 'all', view: 'commits' }));

    // Commits c1, c2, shared and c3; Acme's repositories r1, r2 and Labs' r1, r3; projects likewise, p3 by its slug key.
    expect(figures(repositories)).toEqual({ commits: 4, repositories: 4, projectsWithActivity: 4, totalRecords: 4 });
    expect(repositories.kpis.repositories).toBe(repositories.repositories.length);
    expect(feed.commitsTotalRecords).toBe(5);
    expect(feed.commits.filter((row) => row.commitSha === 'shared').map((row) => row.organization?.name)).toEqual(['Acme', 'Acme Labs']);
  });

  it('adds up code contributions, which equal the sum of the repositories table rows, first contribution from the warehouse column', async () => {
    const response = await service.getFamilyContributions(req, family(), query({ metric: 'code', orgScope: 'all', sort: 'company', dir: 1 }));

    expect(figures(response)).toEqual({ commits: 10, repositories: 4, projectsWithActivity: 4, totalRecords: 4 });
    expect(response.repositories.reduce((total, row) => total + row.commits, 0)).toBe(response.kpis.commits);
    expect(repoRows(response)).toEqual([
      ['Acme', 'org/r1', 3, '2024-01-10'],
      ['Acme', 'org/r2', 2, '2024-02-10'],
      ['Acme Labs', 'org/r1', 4, '2025-05-05'],
      ['Acme Labs', 'org/r3', 1, '2025-06-06'],
    ]);
  });

  it('applies the organization scope per company: Insights for Acme, and all related organizations for Labs, which has none', async () => {
    const commits = await service.getFamilyContributions(req, family(), query({ metric: 'commits', orgScope: 'insights' }));
    const code = await service.getFamilyContributions(req, family(), query({ metric: 'code', orgScope: 'insights' }));

    // Acme keeps its Insights-scoped c1 and shared; Labs keeps everything.
    expect(figures(commits)).toEqual({ commits: 3, repositories: 3, projectsWithActivity: 3, totalRecords: 3 });
    expect(figures(code)).toEqual({ commits: 8, repositories: 3, projectsWithActivity: 3, totalRecords: 3 });

    const single = async (accountId: string, metric: 'commits' | 'code') =>
      figures(await service.getContributions(accountId, query({ metric, orgScope: 'insights' })));
    const sum = (a: ReturnType<typeof figures>, b: ReturnType<typeof figures>) => ({
      repositories: a.repositories + b.repositories,
      projectsWithActivity: a.projectsWithActivity + b.projectsWithActivity,
    });
    expect(sum(await single(ACME, 'commits'), await single(LABS, 'commits'))).toEqual({ repositories: 3, projectsWithActivity: 3 });
    expect(sum(await single(ACME, 'code'), await single(LABS, 'code'))).toEqual({ repositories: 3, projectsWithActivity: 3 });

    const scope = await service.getFamilyOrgScope(req, family());
    expect(scope).toMatchObject({ hasInsightsOrg: true, relatedOrgCount: 5, organizationsWithoutInsightsOrg: [{ accountId: LABS, name: 'Acme Labs' }] });
  });

  it('lists each person once in the Employee options, and every foundation and project once', async () => {
    const response = await service.getFamilyContributions(req, family(), query({ metric: 'commits', orgScope: 'all' }));

    expect(response.employeeOptions.map((option) => [option.id, option.commits])).toEqual([
      ['m1', 2],
      ['m2', 1],
      ['m4', 1],
    ]);
    expect(response.foundationOptions).toEqual([{ foundationId: 'f1', foundationName: 'Foundation One' }]);
    expect(response.projectOptions.map((option) => option.projectId)).toEqual(['p1', 'p2']);
  });

  it.each(['commits', 'code'] as const)(
    'narrows every figure to one company under the Company filter, which then equals its single-organization read (metric=%s)',
    async (metric) => {
      for (const accountId of [ACME, LABS]) {
        const narrowed = await service.getFamilyContributions(req, family(accountId), query({ metric }));
        const single = await service.getContributions(accountId, query({ metric }));

        expect({
          ...narrowed,
          accountId: undefined,
          organizations: undefined,
          rollUp: undefined,
          repositories: narrowed.repositories.map((row) => ({ ...row, organization: undefined })),
        }).toEqual({
          ...single,
          accountId: undefined,
        });
        expect(narrowed.repositories.every((row) => row.organization?.accountId === accountId)).toBe(true);
        expect(narrowed.organizations).toHaveLength(2);
      }
    }
  );
});
