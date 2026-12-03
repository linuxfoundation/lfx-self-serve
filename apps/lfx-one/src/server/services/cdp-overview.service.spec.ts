// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The shared `@lfx-one/shared/utils` barrel reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withCache, execute, viewableProjectSlugs } = vi.hoisted(() => ({ withCache: vi.fn(), execute: vi.fn(), viewableProjectSlugs: vi.fn() }));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static getInstance() {
      return { execute };
    }
  },
}));
vi.mock('./cdp-company.service', () => ({
  CdpCompanyService: class {
    public viewableProjectSlugs = (...args: unknown[]) => viewableProjectSlugs(...args);
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('./valkey.service', () => ({
  buildCdpCompanyCacheKey: (cdpId: string, section: string) => `cdp-company:v1:${cdpId}:${section}`,
  valkeyService: { withCache },
}));

import { CdpOverviewService } from './cdp-overview.service';

import type { Request } from 'express';

const req = {} as Request;
const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

/** Every key a CDP Overview response may carry on the wire, per response type: the allow-list of counts and labels. */
const ALLOWED = {
  coverage: ['accountId', 'foundationCount', 'foundations'],
  coverageFoundation: ['foundationId', 'foundationSlug', 'foundationName'],
  contributors: ['accountId', 'totalActiveContributors', 'monthlyData', 'monthlyLabels'],
  maintainers: ['accountId', 'maintainerRoles', 'monthlyData', 'monthlyLabels'],
  events: ['accountId', 'accountName', 'totalAttended', 'totalSpeakers', 'attendeesMonthlyData', 'speakersMonthlyData', 'monthlyLabels'],
  training: [
    'range',
    'asOf',
    'rosterMembers',
    'rosterMembersAsOf',
    'peopleWithTrainingActivity',
    'learnersOutsidePeopleList',
    'coursesTaken',
    'certifications',
    'certifiedPeople',
    'trainingsCompleted',
    'completionRatePct',
    'coursesInProgress',
    'peopleInTraining',
  ],
  foundations: ['accountId', 'accountName', 'membership', 'statStrip', 'rows'],
  foundationRow: [
    'foundationId',
    'foundationSlug',
    'foundationName',
    'foundationLogoUrl',
    'rowKind',
    'membershipTierClass',
    'membershipTierDisplayName',
    'projectCount',
    'badges',
    'governanceSeats',
    'projects',
  ],
  project: ['projectId', 'projectSlug', 'projectName', 'isLfProject', 'influence', 'maintainers', 'contributors', 'collaborators', 'commits'],
} as const;

/** Every key of every object in `value`, flattened: a person-level key anywhere fails the allow-list. */
function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, child]) => [key, ...keysOf(child)]);
  return [];
}

/** Keys the pattern would match by name only: a count of learners outside the people list (always null here) and a tier label. */
const NOT_PERSON_KEYS = new Set(['learnersOutsidePeopleList', 'membershipTierDisplayName']);

const PERSON_KEY_PATTERN = /person|email|member_?id|learner|user|lfid|display_?name|first_?name|last_?name|avatar|title/i;

function rawFoundationRow(overrides: Record<string, unknown> = {}) {
  return {
    ACCOUNT_ID: CDP_ID,
    ACCOUNT_NAME: 'Acme',
    FOUNDATION_ID: 'f1',
    FOUNDATION_SLUG: 'f-one',
    FOUNDATION_NAME: 'Foundation One',
    FOUNDATION_LOGO_URL: null,
    IS_MEMBER: null,
    IS_OUTSIDE_LF: false,
    MEMBERSHIP_TIER_CLASS: null,
    MEMBERSHIP_TIER_DISPLAY_NAME: null,
    TIER_RANK: null,
    PROJECT_COUNT_LF: 2,
    INFLUENCE_LEADING_COUNT: 0,
    INFLUENCE_CONTRIBUTING_COUNT: 1,
    INFLUENCE_PARTICIPATING_COUNT: 1,
    INFLUENCE_SILENT_COUNT: 0,
    BOARD_MEMBER_SEAT_COUNT: 1,
    COMMITTEE_MEMBER_SEAT_COUNT: 0,
    MEETINGS_THIS_WEEK_TOTAL: 1,
    MEETINGS_THIS_WEEK_BOARD: 1,
    MEETINGS_THIS_WEEK_TECHNICAL: 0,
    MEETINGS_THIS_WEEK_MARKETING: 0,
    MEETINGS_THIS_WEEK_WORKING_GROUP: 0,
    MEETINGS_THIS_WEEK_OTHER: 0,
    GOVERNANCE_ATTENDANCE_PCT: 0.5,
    GOVERNANCE_PARTICIPATION_BUCKET: 'Partial',
    ORG_ROLE: null,
    VOTING_STATUS: null,
    ROW_KIND: 'lf_membership_unknown',
    PROJECT_ID: 'p1',
    PROJECT_SLUG: 'visible',
    PROJECT_NAME: 'Visible',
    PROJECT_IS_LF_PROJECT: true,
    PROJECT_INFLUENCE_MAX_BUCKET: 'Contributing',
    PROJECT_CONTRIBUTORS_COUNT: 4,
    PROJECT_COLLABORATORS_COUNT: 2,
    PROJECT_COMMITS_COUNT: 30,
    ...overrides,
  };
}

/** Every `cachedRows` read runs its fetcher against `execute`, answered by the table the SQL names. */
function stubWarehouse(tables: Record<string, unknown[] | Error>): void {
  withCache.mockImplementation(async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher());
  execute.mockImplementation(async (sql: string) => {
    // The longest table name wins: CDP_OVERVIEW_CONTRIBUTORS is a prefix of CDP_OVERVIEW_CONTRIBUTORS_MONTHLY.
    const table = Object.keys(tables)
      .filter((name) => sql.includes(name))
      .sort((a, b) => b.length - a.length)[0];
    const answer = table ? tables[table] : [];
    if (answer instanceof Error) throw answer;
    return { rows: answer };
  });
}

describe('CdpOverviewService answers the response types of the account Overview', () => {
  const service = new CdpOverviewService();

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    viewableProjectSlugs.mockReset();
  });

  it('every field of every CDP Overview response is on the allow-list, and no person-level key appears', async () => {
    stubWarehouse({
      CDP_OVERVIEW_FOUNDATION_COVERAGE: [{ FOUNDATION_ID: 'f1', FOUNDATION_SLUG: 'f-one', FOUNDATION_NAME: 'Foundation One', FOUNDATION_COUNT: 1 }],
      CDP_OVERVIEW_CONTRIBUTORS_MONTHLY: [{ MONTH_START_DATE: new Date('2026-11-01'), UNIQUE_CONTRIBUTORS: 7 }],
      CDP_OVERVIEW_CONTRIBUTORS: [{ ACTIVE_CONTRIBUTORS: 12 }],
      CDP_OVERVIEW_MAINTAINER_ROLES_MONTHLY: [{ METRIC_MONTH: new Date('2026-11-01'), ACTIVE_ROLES: 2 }],
      CDP_OVERVIEW_MAINTAINER_ROLES: [{ PROJECT_ID: 'p1', IS_LF_PROJECT: true, MAINTAINER_ROLES: 2 }],
      CDP_OVERVIEW_EVENT_PARTICIPATION_MONTHLY: [
        { MONTH_START_DATE: new Date('2026-10-01'), ATTENDEES: 3, SPEAKERS: 1, TOTAL_ATTENDEES: 5, TOTAL_SPEAKERS: 1 },
      ],
      CDP_OVERVIEW_TRAINING_STATS: [
        {
          PEOPLE_WITH_TRAINING_ACTIVITY: 4,
          COURSES_TAKEN: 6,
          CERTIFICATIONS: 1,
          CERTIFIED_PEOPLE: 1,
          TRAININGS_COMPLETED: 2,
          PEOPLE_IN_TRAINING: 3,
          AS_OF_TS: new Date('2026-12-01T00:00:00Z'),
        },
      ],
      CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS: [rawFoundationRow()],
    });
    viewableProjectSlugs.mockResolvedValue(new Set(['visible']));

    const coverage = await service.getFoundationCoverage(CDP_ID);
    const contributors = await service.getContributorsMonthly(CDP_ID);
    const maintainers = await service.getMaintainersMonthly(CDP_ID);
    const events = await service.getEventAttendanceMonthly(CDP_ID, 'Acme');
    const training = await service.getTrainingStats(CDP_ID);
    const foundations = await service.getFoundationsAndProjects(req, CDP_ID, 'Acme');

    expect(Object.keys(coverage).sort()).toEqual([...ALLOWED.coverage].sort());
    expect(Object.keys(coverage.foundations[0]).sort()).toEqual([...ALLOWED.coverageFoundation].sort());
    expect(Object.keys(contributors).sort()).toEqual([...ALLOWED.contributors].sort());
    expect(Object.keys(maintainers).sort()).toEqual([...ALLOWED.maintainers].sort());
    expect(Object.keys(events).sort()).toEqual([...ALLOWED.events].sort());
    expect(training.ok && Object.keys(training.value).sort()).toEqual([...ALLOWED.training].sort());
    if (!foundations.ok) throw new Error('expected an ok foundations answer');
    expect(Object.keys(foundations.value).sort()).toEqual([...ALLOWED.foundations].sort());
    expect(Object.keys(foundations.value.rows[0]).sort()).toEqual([...ALLOWED.foundationRow].sort());
    expect(Object.keys(foundations.value.rows[0].projects[0]).sort()).toEqual([...ALLOWED.project].sort());

    const everyKey = [coverage, contributors, maintainers, events, training.ok ? training.value : null, foundations.value].flatMap(keysOf);
    expect(everyKey.filter((key) => PERSON_KEY_PATTERN.test(key) && !NOT_PERSON_KEYS.has(key))).toEqual([]);
  });

  it('reads only the CDP tables, bound to the id, and never an account table', async () => {
    stubWarehouse({});
    viewableProjectSlugs.mockResolvedValue(new Set());

    await service.getFoundationCoverage(CDP_ID);
    await service.getContributorsMonthly(CDP_ID);
    await service.getMaintainersMonthly(CDP_ID);
    await service.getEventAttendanceMonthly(CDP_ID, 'Acme');
    await service.getTrainingStats(CDP_ID);
    await service.getFoundationsAndProjects(req, CDP_ID, 'Acme');

    for (const [sql, binds] of execute.mock.calls) {
      expect(sql).toMatch(/\.CDP_OVERVIEW_/);
      expect(sql).not.toMatch(/PLATINUM_LFX_ONE\.(?!CDP_OVERVIEW_)/);
      expect(binds).toEqual([CDP_ID]);
    }
    for (const [key] of withCache.mock.calls) {
      expect(key).toMatch(new RegExp(`^cdp-company:v1:${CDP_ID}:overview:`));
    }
  });

  it('membership is unknown, never "Non-member": null figures, the reason, and no "Non-Member" on the wire', async () => {
    stubWarehouse({
      CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS: [
        rawFoundationRow(),
        rawFoundationRow({
          FOUNDATION_ID: '__outside_lf__',
          ROW_KIND: 'outside_lf',
          IS_OUTSIDE_LF: true,
          PROJECT_ID: 'x1',
          PROJECT_SLUG: 'x',
          PROJECT_IS_LF_PROJECT: false,
        }),
      ],
    });
    viewableProjectSlugs.mockResolvedValue(new Set(['visible']));

    const result = await service.getFoundationsAndProjects(req, CDP_ID, 'Acme');

    if (!result.ok) throw new Error('expected an ok foundations answer');
    expect(result.value.membership).toEqual({ available: false, reason: 'no-linked-account' });
    expect(result.value.statStrip.foundations.total).toBeNull();
    expect(result.value.rows.map((row) => [row.rowKind, row.badges.orgRole, row.badges.votingStatus])).toEqual([
      ['lf_membership_unknown', null, null],
      ['outside_lf', null, null],
    ]);
    expect(JSON.stringify(result.value)).not.toMatch(/non[-_ ]?member/i);
  });

  it('drops an LF project the caller cannot view, and the foundation left with none; non-LF projects stay', async () => {
    stubWarehouse({
      CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS: [
        rawFoundationRow({ FOUNDATION_ID: 'f1', PROJECT_ID: 'p1', PROJECT_SLUG: 'visible' }),
        rawFoundationRow({ FOUNDATION_ID: 'f2', FOUNDATION_SLUG: 'f-two', FOUNDATION_NAME: 'Foundation Two', PROJECT_ID: 'p2', PROJECT_SLUG: 'hidden' }),
        rawFoundationRow({
          FOUNDATION_ID: '__outside_lf__',
          ROW_KIND: 'outside_lf',
          IS_OUTSIDE_LF: true,
          PROJECT_ID: 'x1',
          PROJECT_SLUG: 'x',
          PROJECT_IS_LF_PROJECT: false,
        }),
      ],
    });
    viewableProjectSlugs.mockResolvedValue(new Set(['visible']));

    const result = await service.getFoundationsAndProjects(req, CDP_ID, 'Acme');

    if (!result.ok) throw new Error('expected an ok foundations answer');
    expect(result.value.rows.map((row) => row.foundationId)).toEqual(['f1', '__outside_lf__']);
    // The viewer check is asked about LF project slugs only.
    expect(viewableProjectSlugs.mock.calls[0][1]).toEqual(['visible', 'hidden']);
  });

  it('answers 503 SECTION_COULD_NOT_VERIFY when the viewer check fails, and serves nothing', async () => {
    stubWarehouse({ CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS: [rawFoundationRow()] });
    viewableProjectSlugs.mockRejectedValue(new Error('authorizer down'));

    const result = await service.getFoundationsAndProjects(req, CDP_ID, 'Acme');

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });
  });

  describe('never serves a zero it did not read (DR-017, the display rule)', () => {
    const missing = (table: string) => new Error(`SQL compilation error: Object 'ANALYTICS.PLATINUM_LFX_ONE.${table}' does not exist or not authorized.`);
    const COUNT_TABLES = [
      'CDP_OVERVIEW_FOUNDATION_COVERAGE',
      'CDP_OVERVIEW_CONTRIBUTORS',
      'CDP_OVERVIEW_CONTRIBUTORS_MONTHLY',
      'CDP_OVERVIEW_MAINTAINER_ROLES',
      'CDP_OVERVIEW_MAINTAINER_ROLES_MONTHLY',
      'CDP_OVERVIEW_EVENT_PARTICIPATION_MONTHLY',
    ];
    const READS = {
      'a missing table': (table: string) => missing(table),
      'a failed read': () => new Error('Snowflake: connection reset'),
    };

    it.each(Object.entries(READS))('answers every headline unknown (null), never 0, on %s, and stores nothing', async (_label, failure) => {
      stubWarehouse(Object.fromEntries(COUNT_TABLES.map((table) => [table, failure(table)])));

      expect(await service.getFoundationCoverage(CDP_ID)).toEqual({ accountId: CDP_ID, foundationCount: null, foundations: [] });
      expect(await service.getContributorsMonthly(CDP_ID)).toEqual({ accountId: CDP_ID, totalActiveContributors: null, monthlyData: [], monthlyLabels: [] });
      expect(await service.getMaintainersMonthly(CDP_ID)).toEqual({ accountId: CDP_ID, maintainerRoles: null, monthlyData: [], monthlyLabels: [] });
      expect(await service.getEventAttendanceMonthly(CDP_ID, 'Acme')).toMatchObject({ totalAttended: null, totalSpeakers: null, monthlyLabels: [] });

      // `storable` refuses an unknown answer: it is served, never kept for the TTL.
      for (const call of withCache.mock.calls) {
        const storable = call[4] as (value: unknown) => boolean;
        expect(storable({ rows: null })).toBe(false);
      }
    });

    it('answers a measured 0 when the read succeeds with no rows', async () => {
      stubWarehouse(Object.fromEntries(COUNT_TABLES.map((table) => [table, []])));

      expect(await service.getFoundationCoverage(CDP_ID)).toEqual({ accountId: CDP_ID, foundationCount: 0, foundations: [] });
      expect(await service.getContributorsMonthly(CDP_ID)).toEqual({ accountId: CDP_ID, totalActiveContributors: 0, monthlyData: [], monthlyLabels: [] });
      expect(await service.getMaintainersMonthly(CDP_ID)).toEqual({ accountId: CDP_ID, maintainerRoles: 0, monthlyData: [], monthlyLabels: [] });
      expect(await service.getEventAttendanceMonthly(CDP_ID, 'Acme')).toMatchObject({ totalAttended: 0, totalSpeakers: 0 });
    });

    it.each(Object.entries(READS))(
      'training stats answer 503 SECTION_COULD_NOT_LOAD on %s, so the Education tiles show their dash',
      async (_label, failure) => {
        stubWarehouse({ CDP_OVERVIEW_TRAINING_STATS: failure('CDP_OVERVIEW_TRAINING_STATS') });

        expect(await service.getTrainingStats(CDP_ID)).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD', outcome: 'could_not_load' });
      }
    );

    it('training stats answer measured zeros when the read succeeds with no row', async () => {
      stubWarehouse({ CDP_OVERVIEW_TRAINING_STATS: [] });

      expect(await service.getTrainingStats(CDP_ID)).toMatchObject({ ok: true, value: { peopleWithTrainingActivity: 0, certifiedPeople: 0, coursesTaken: 0 } });
    });

    it('foundations answer 503 SECTION_COULD_NOT_LOAD while the table is missing, never an empty table', async () => {
      stubWarehouse({ CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS: missing('CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS') });

      expect(await service.getFoundationsAndProjects(req, CDP_ID, 'Acme')).toEqual({
        ok: false,
        status: 503,
        code: 'SECTION_COULD_NOT_LOAD',
        outcome: 'could_not_load',
      });
    });

    it('foundations answer no rows, membership still unknown, when the read succeeds empty', async () => {
      stubWarehouse({ CDP_OVERVIEW_FOUNDATIONS_AND_PROJECTS: [] });

      const result = await service.getFoundationsAndProjects(req, CDP_ID, 'Acme');

      expect(result).toMatchObject({ ok: true, value: { rows: [], membership: { available: false, reason: 'no-linked-account' } } });
    });
  });
});
