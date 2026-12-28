// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createRequire } from 'node:module';

import type { OrgLensProject, OrgLensProjectsResponse } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
  ...(await import('../../../../../packages/shared/src/utils/compact-cache.utils')),
  normalizeHealthScoreCategoryV2: (await import('../../../../../packages/shared/src/utils/insights.utils')).normalizeHealthScoreCategoryV2,
}));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./valkey.service', () => ({
  withOrgCache: vi.fn(async (_org: string, _key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()),
  withOrgCompactCache: vi.fn(async (_org: string, _key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()),
}));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('./logger.service', () => ({ logger: { debug: vi.fn(), warning: vi.fn() } }));

import { OrgLensProjectsService } from './org-lens-projects.service';

interface SqlDatabase {
  exec(sql: string): void;
  prepare(sql: string): {
    run(...values: (string | number | null)[]): unknown;
    all(...values: (string | number | null)[]): Record<string, unknown>[];
  };
  close(): void;
}

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as { DatabaseSync: new (path: string) => SqlDatabase };

const ACME = '0014100000AcmeAAAA';
const LABS = '0014100000LabsAAAA';
const ROLL_UP_KEY = 'family-0014100000AcmeAAAA';

function toSqlite(sql: string): string {
  return sql
    .replaceAll('ANALYTICS.PLATINUM_LFX_ONE.', '')
    .replace(
      /SELECT([\s\S]*?)FROM (\S+)\s+WHERE ([\s\S]*?)QUALIFY (ROW_NUMBER\(\) OVER \([^)]*\)) <= (\d+)/,
      'SELECT * FROM (SELECT$1, PROJECT_NAME, ORG_PROJECT_RANK, $4 AS rn FROM $2 WHERE $3) WHERE rn <= $5'
    )
    .replaceAll('DATEADD(day, 0 - ?, CURRENT_DATE())', "date('now', (0 - ?) || ' days')")
    .replaceAll('CURRENT_DATE()', "date('now')");
}

function toSnowflakeRow(row: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, key === 'HAS_INSIGHTS_ORG' ? value === 1 : value]));
}

const SCHEMA = `
  CREATE TABLE ORG_LENS_PROJECTS (
    ACCOUNT_ID TEXT, PROJECT_ID TEXT, PROJECT_SLUG TEXT, PROJECT_NAME TEXT, PROJECT_LOGO_URL TEXT,
    FOUNDATION_ID TEXT, FOUNDATION_SLUG TEXT, FOUNDATION_NAME TEXT, FOUNDATION_LOGO_URL TEXT,
    TECHNICAL_INFLUENCE TEXT, ECOSYSTEM_INFLUENCE TEXT, INFLUENCE_SCORE REAL, PRIOR_YEAR_SCORE REAL,
    DELTA_PCT REAL, TECHNICAL_DELTA_PCT REAL, ECOSYSTEM_DELTA_PCT REAL, TREND_DIRECTION TEXT, COMBINED_SCORE_SERIES TEXT,
    DBT_RUN_AT TEXT, HEALTH_SCORE_CATEGORY_V2 TEXT, COVERED_CATEGORY_COUNT_V2 INTEGER, HEALTH_MAX_SCORE_V2 INTEGER,
    HEALTH_OVERALL_SCORE_V2 INTEGER, HEALTH_MAINTAINER_V2 INTEGER, HEALTH_SECURITY_V2 INTEGER, HEALTH_DEVELOPMENT_V2 INTEGER,
    DESCRIPTION TEXT, ORG_PROJECT_RANK INTEGER
  );
  CREATE TABLE ORG_LENS_PROJECT_PEOPLE (
    ACCOUNT_ID TEXT, PROJECT_SLUG TEXT, PARTICIPANT_ID TEXT, INVOLVEMENT_ROLE TEXT, PARTICIPANT_NAME TEXT,
    PARTICIPANT_AVATAR_URL TEXT, IS_INSIGHTS_SCOPE INTEGER, IS_CDP_TEAM_MEMBER INTEGER
  );
  CREATE TABLE ORG_MAINTAINER_ROLES (
    ACCOUNT_ID TEXT, INSIGHTS_PROJECT_SLUG TEXT, MEMBER_ID TEXT, MAINTAINER_NAME TEXT, ROLE_START_DATE TEXT, ROLE_END_DATE TEXT
  );
  CREATE TABLE ORG_LENS_ACCOUNT_CONTEXT (ACCOUNT_ID TEXT, CDEV_ORG_ID TEXT, CDEV_ORG_NAME TEXT, RELATED_ORG_COUNT INTEGER, HAS_INSIGHTS_ORG INTEGER);
`;

interface ProjectFixture {
  account: string;
  slug: string;
  rank: number;
  technical: string;
}

const PROJECTS: ProjectFixture[] = [
  { account: ACME, slug: 'shared', rank: 1, technical: 'leading' },
  ...Array.from({ length: 51 }, (_, index) => ({ account: ACME, slug: `acme-${String(index + 2).padStart(2, '0')}`, rank: index + 2, technical: 'silent' })),
  { account: LABS, slug: 'labs-only', rank: 1, technical: 'contributing' },
  { account: LABS, slug: 'shared', rank: 2, technical: 'participating' },
];

interface PersonFixture {
  account: string;
  slug: string;
  id: string;
  role: 'contributor' | 'participant' | 'maintainer';
  insights: boolean | null;
  team: boolean | null;
}

const PEOPLE: PersonFixture[] = [
  { account: ACME, slug: 'shared', id: 'm1', role: 'contributor', insights: true, team: false },
  { account: ACME, slug: 'shared', id: 'm2', role: 'contributor', insights: false, team: false },
  { account: ACME, slug: 'shared', id: 'm3', role: 'participant', insights: null, team: null },
  { account: ACME, slug: 'shared', id: 'm9', role: 'contributor', insights: true, team: true },
  { account: LABS, slug: 'shared', id: 'm1', role: 'contributor', insights: false, team: false },
  { account: LABS, slug: 'shared', id: 'm4', role: 'contributor', insights: false, team: false },
  { account: LABS, slug: 'labs-only', id: 'm4', role: 'contributor', insights: false, team: null },
];

let database: SqlDatabase;
let service: OrgLensProjectsService;
const req = {} as Request;

function seed(): void {
  database.exec(SCHEMA);
  const project = database.prepare(`INSERT INTO ORG_LENS_PROJECTS VALUES (${Array(28).fill('?').join(', ')})`);
  for (const row of PROJECTS) {
    project.run(
      ...[row.account, `id-${row.slug}`, row.slug, `Project ${row.slug}`, null],
      ...['f1', 'foundation-one', 'Foundation One', null],
      ...[row.technical, 'non-lf', 10, 8, 25, 20, 30, 'up', '[1,2,3]'],
      ...['2026-11-30T00:00:00.000Z', 'healthy', 3, 100, 80, 30, 30, 20],
      ...[null, row.rank]
    );
  }
  const person = database.prepare('INSERT INTO ORG_LENS_PROJECT_PEOPLE VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const row of PEOPLE) {
    const flag = (value: boolean | null): number | null => {
      if (value === null) {
        return null;
      }
      return value ? 1 : 0;
    };
    person.run(row.account, row.slug, row.id, row.role, `Person ${row.id}`, null, flag(row.insights), flag(row.team));
  }
  const role = database.prepare('INSERT INTO ORG_MAINTAINER_ROLES VALUES (?, ?, ?, ?, ?, ?)');
  role.run(ACME, 'shared', 'm5', 'Person m5', '2025-01-01', null);
  role.run(LABS, 'shared', 'm6', 'Person m6', '2015-01-01', '2016-01-01');
  role.run(LABS, 'labs-only', 'm7', 'Person m7', '2025-06-01', null);
  database.prepare('INSERT INTO ORG_LENS_ACCOUNT_CONTEXT VALUES (?, ?, ?, ?, ?)').run(ACME, 'cdev-acme', 'Acme Insights', 3, 1);
  database.prepare('INSERT INTO ORG_LENS_ACCOUNT_CONTEXT VALUES (?, ?, ?, ?, ?)').run(LABS, null, null, 2, 0);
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

const rowsOf = (response: OrgLensProjectsResponse, accountId: string): OrgLensProject[] =>
  response.projects.filter((project) => project.organization?.accountId === accountId);
const ids = (people: { id: string }[]): string[] => people.map((person) => person.id);

beforeEach(() => {
  database = new DatabaseSync(':memory:');
  seed();
  execute.mockImplementation(async (sql: string, binds: (string | number)[] = []) => ({
    rows: database
      .prepare(toSqlite(sql))
      .all(...binds)
      .map(toSnowflakeRow),
  }));
  service = new OrgLensProjectsService();
});

afterEach(() => {
  database.close();
});

describe('Projects family roll-up reads run against SQLite (lfx-self-serve#5396)', () => {
  it('lists each company on its own row for a shared project, with its own figures and the project health on both', async () => {
    const response = await service.getFamilyProjects(req, family(), 'All Acme Companies', 'all', 'exclude');

    const shared = response.projects.filter((project) => project.slug === 'shared');
    expect(shared.map((project) => [project.organization?.name, project.technicalInfluence, project.health, project.healthOverallScore])).toEqual([
      ['Acme', 'leading', 'healthy', 80],
      ['Acme Labs', 'participating', 'healthy', 80],
    ]);
    expect(shared.map((project) => ids(project.contributors))).toEqual([
      ['m1', 'm2'],
      ['m1', 'm4'],
    ]);
    expect(shared.map((project) => ids(project.maintainers))).toEqual([['m5'], []]);
    expect(response.projects.every((project) => project.participants.length === 0)).toBe(true);
  });

  it('lists the top 50 projects by rank for each company, in company order', async () => {
    const response = await service.getFamilyProjects(req, family(), '', 'all', 'exclude');

    expect(rowsOf(response, ACME)).toHaveLength(50);
    expect(rowsOf(response, ACME).at(-1)?.slug).toBe('acme-50');
    expect(rowsOf(response, LABS).map((project) => project.slug)).toEqual(['labs-only', 'shared']);
    expect(response.projects.map((project) => project.organization?.name)).toEqual([...Array(50).fill('Acme'), 'Acme Labs', 'Acme Labs']);
  });

  it('applies the organization scope per company: Insights for Acme, all related organizations for Labs, which has none', async () => {
    const response = await service.getFamilyProjects(req, family(), '', 'insights', 'include');

    const shared = response.projects.filter((project) => project.slug === 'shared');
    expect(shared.map((project) => ids(project.contributors))).toEqual([
      ['m1', 'm9'],
      ['m1', 'm4'],
    ]);
  });

  it.each([
    ['all', 'exclude'],
    ['insights', 'exclude'],
    ['insights', 'include'],
  ] as const)('narrows to one company under the Company filter, matching its own page row for row (%s, %s)', async (orgScope, teamMembers) => {
    for (const accountId of [ACME, LABS]) {
      const narrowed = await service.getFamilyProjects(req, family(accountId), '', orgScope, teamMembers);
      const single = await service.getProjects(accountId, '', null, orgScope, teamMembers);

      expect(narrowed.projects.every((project) => project.organization?.accountId === accountId)).toBe(true);
      expect(narrowed.projects.map((project) => ({ ...project, organization: undefined }))).toEqual(
        single.projects.map((project) => ({ ...project, participants: [], organization: undefined }))
      );
      expect(narrowed.organizations).toHaveLength(2);
      expect(narrowed.dataUpdatedAt).toBe(single.dataUpdatedAt);
    }
  });
});

describe('Default workspace projects run against SQLite (lfx-self-serve-ops#2615)', () => {
  const TOP_50 = PROJECTS.filter((project) => project.account === ACME && project.rank <= 50).map((project) => project.slug);

  function addPerson(slug: string, role: PersonFixture['role'], { insights = true, team = false }: { insights?: boolean; team?: boolean } = {}): void {
    database
      .prepare('INSERT INTO ORG_LENS_PROJECT_PEOPLE VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(ACME, slug, `${slug}-${role}`, role, 'Person', null, Number(insights), Number(team));
  }

  function addProject(slug: string, rank: number): void {
    database
      .prepare('INSERT INTO ORG_LENS_PROJECTS (ACCOUNT_ID, PROJECT_SLUG, PROJECT_NAME, ORG_PROJECT_RANK) VALUES (?, ?, ?, ?)')
      .run(ACME, slug, `Project ${slug}`, rank);
  }

  const defaultSlugs = async (accountId: string): Promise<string[]> => (await service.getEmployeeViewWorkspaces(accountId)).workspaces[0]!.projectSlugs;

  it('adds a project below the top 50 that has a contributor, after the top 50', async () => {
    addPerson('acme-52', 'contributor');

    expect(await defaultSlugs(ACME)).toEqual([...TOP_50, 'acme-52']);
  });

  it.each([
    ['only participants', () => addPerson('acme-52', 'participant')],
    ['only maintainers', () => addPerson('acme-52', 'maintainer')],
    ['only team member contributors', () => addPerson('acme-52', 'contributor', { team: true })],
    ['only contributors outside the Insights organization', () => addPerson('acme-52', 'contributor', { insights: false })],
  ])('leaves out a project below the top 50 with %s', async (_case, arrange) => {
    arrange();

    expect(await defaultSlugs(ACME)).toEqual(TOP_50);
  });

  it("does not add a project for another company's contributor", async () => {
    addProject('labs-only', 60);

    expect(await defaultSlugs(ACME)).toEqual(TOP_50);
  });

  it('counts contributors of all related organizations for a company without an Insights organization', async () => {
    database.exec('UPDATE ORG_LENS_ACCOUNT_CONTEXT SET HAS_INSIGHTS_ORG = 0');
    addPerson('acme-52', 'contributor', { insights: false });

    expect(await defaultSlugs(ACME)).toEqual([...TOP_50, 'acme-52']);
  });

  it('stops at 200 projects, keeping the top 50 and then the best-ranked contributor projects', async () => {
    const extra = Array.from({ length: 160 }, (_, index) => `extra-${String(index).padStart(3, '0')}`);
    extra.forEach((slug, index) => {
      addProject(slug, 100 + index);
      addPerson(slug, 'contributor');
    });

    expect(await defaultSlugs(ACME)).toEqual([...TOP_50, ...extra.slice(0, 150)]);
  });
});
