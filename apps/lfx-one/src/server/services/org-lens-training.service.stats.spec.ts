// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgLensTimeRange, OrgTrainingStats, OrgTrainingStatsQuery } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, withOrgCache } = vi.hoisted(() => ({
  execute: vi.fn(),
  withOrgCache: vi.fn(),
}));

// The service and this spec import `@lfx-one/shared/utils`, whose barrel pulls Angular; only the view-state and range utils are needed.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-training-view-state.utils')),
}));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./valkey.service', () => ({ withOrgCache }));
vi.mock('./logger.service', () => ({ logger: { debug: vi.fn() } }));

import { orgTrainingTabPredicate } from '../helpers/org-training-pairs.sql';
import { orgTrainingFiltersSignature } from '../../../../../packages/shared/src/utils/org-training-view-state.utils';
import { SYNTHETIC_ORG_ACCOUNT_ID } from '../../../e2e/fixtures/mock-data/synthetic-org.mock';
import { OrgLensTrainingService } from './org-lens-training.service';

const ACCOUNT = SYNTHETIC_ORG_ACCOUNT_ID;
const NO_FILTERS = { foundation: null, project: null, course: null, level: null, format: null };
const QUERY: OrgTrainingStatsQuery = { range: '730d', ...NO_FILTERS };

interface StatsRows {
  pairs?: Record<string, unknown>[];
  outside?: Record<string, unknown>[];
  asOf?: Record<string, unknown>[];
  roster?: Record<string, unknown>[];
  known?: Record<string, unknown>[];
}

const HOSTILE = "x' OR 1=1 --";
const known = (filterKey: string, values: string[]): Record<string, unknown>[] => values.map((value) => ({ FILTER_KEY: filterKey, FILTER_VALUE: value }));
/** The distinct raw row values of the organization: every value the specs below filter by. */
const KNOWN_VALUES = [
  ...known('foundation', ['f-1']),
  ...known('project', ['p-1']),
  ...known('course', [HOSTILE, 'A', 'B', 'Course A']),
  ...known('level', ['Beginner']),
  ...known('format', ['E-Learning', 'A']),
];

/** Answers each stats statement by the relation it reads, like Snowflake would for one account. */
function mockStatsRows(rows: StatsRows): void {
  execute.mockImplementation(async (sql: string) => {
    if (sql.includes('AS FILTER_KEY')) return { rows: rows.known ?? KNOWN_VALUES };
    if (sql.includes('ORG_TRAINING_ROSTER_MEMBERS')) return { rows: rows.roster ?? [] };
    if (sql.includes('AS AS_OF')) return { rows: rows.asOf ?? [] };
    if (sql.includes('NOT IS_ON_PEOPLE_LIST')) return { rows: rows.outside ?? [] };
    return { rows: rows.pairs ?? [] };
  });
}

function pairsCall(): [string, string[]] {
  const call = execute.mock.calls.find(([sql]) => (sql as string).includes('f AS (') && !(sql as string).includes('AS FILTER_KEY'));
  if (!call) throw new Error('no pairs statement');
  return call as [string, string[]];
}

function outsideCalls(): number {
  return execute.mock.calls.filter(([sql]) => (sql as string).includes('NOT IS_ON_PEOPLE_LIST')).length;
}

const PAIR_ROW = {
  PEOPLE: 10,
  COURSES_TAKEN: 20,
  CERTIFICATIONS: 5,
  CERTIFIED_PEOPLE: 4,
  TRAININGS_COMPLETED: 6,
  CERTIFIED_PAIRS: 11,
  PEOPLE_IN_TRAINING: 7,
};

let service: OrgLensTrainingService;

beforeEach(() => {
  vi.clearAllMocks();
  withOrgCache.mockImplementation(async (_account: string, _key: string, _ttl: number, factory: () => Promise<unknown>) => factory());
  service = new OrgLensTrainingService();
});

describe('OrgLensTrainingService — stats over person-course pairs', () => {
  it('maps the pair counts, roster and as-of, and keeps the identity coursesTaken = certifications + trainingsCompleted + coursesInProgress', async () => {
    mockStatsRows({
      pairs: [PAIR_ROW],
      outside: [{ PEOPLE: 3 }],
      asOf: [{ AS_OF: new Date('2026-10-30T09:48:21.094Z') }],
      roster: [{ ROSTER_MEMBERS: 40, AS_OF_TS: new Date('2026-10-29T23:00:00.000Z') }],
    });

    const stats = await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');

    expect(stats).toEqual({
      range: '730d',
      asOf: '2026-10-30T09:48:21.094Z',
      rosterMembers: 40,
      rosterMembersAsOf: '2026-10-29T23:00:00.000Z',
      peopleWithTrainingActivity: 10,
      learnersOutsidePeopleList: 3,
      coursesTaken: 20,
      certifications: 5,
      certifiedPeople: 4,
      trainingsCompleted: 6,
      completionRatePct: 55,
      coursesInProgress: 9,
      peopleInTraining: 7,
    });
    expect(stats.certifications + stats.trainingsCompleted + stats.coursesInProgress).toBe(stats.coursesTaken);
  });

  it('counts distinct pair keys split by the modeled tab, and in progress as the pairs without a certificate in range', async () => {
    mockStatsRows({});

    await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');

    const [sql] = pairsCall();
    expect(sql).toMatch(/COUNT\(DISTINCT PAIR_KEY\)\s+AS COURSES_TAKEN/);
    expect(sql).toMatch(/COUNT\(DISTINCT IFF\(IS_CERTIFIED AND TRAINING_TAB = 'certifications', PAIR_KEY, NULL\)\)\s+AS CERTIFICATIONS/);
    expect(sql).toMatch(/COUNT\(DISTINCT IFF\(IS_CERTIFIED AND TRAINING_TAB = 'trainings', PAIR_KEY, NULL\)\)\s+AS TRAININGS_COMPLETED/);
    expect(sql).toMatch(/COUNT\(DISTINCT IFF\(IS_CERTIFIED, PAIR_KEY, NULL\)\)\s+AS CERTIFIED_PAIRS/);
    expect(sql).not.toContain('COUNT(*)');
    expect(sql).not.toContain('GROUP BY');
    expect(sql).not.toContain('PRODUCT_TYPE');
  });

  it.each(['30d', '90d', '365d', '730d', 'all'] as const)('reads the pairs of the %s range by binding it, with no date arithmetic', async (range) => {
    mockStatsRows({});

    await service.getTrainingStats(ACCOUNT, { ...QUERY, range }, 'org-grant');

    const [sql, binds] = pairsCall();
    expect(sql).toContain('AND TIME_RANGE = ?');
    expect(sql).not.toContain('DATEADD');
    expect(binds).toEqual([ACCOUNT, range]);
  });

  it('binds every filter as a param, never inlined, in a fixed order', async () => {
    mockStatsRows({});
    const hostile = HOSTILE;

    await service.getTrainingStats(
      ACCOUNT,
      { range: '90d', foundation: 'f-1', project: 'p-1', course: hostile, level: 'Beginner', format: 'E-Learning' },
      'org-grant'
    );

    const [sql, binds] = pairsCall();
    expect(binds).toEqual([ACCOUNT, '90d', 'f-1', 'p-1', hostile, 'Beginner', 'E-Learning']);
    expect(sql).not.toContain(hostile);
    expect(sql).toContain('AND FOUNDATION_ID = ?');
    expect(sql).toContain('AND PROJECT_ID = ?');
    expect(sql).toContain('AND COURSE_NAME = ?');
    expect(sql).toContain('AND COURSE_LEVEL = ?');
    expect(sql).toContain('AND COURSE_FORMAT = ?');
  });

  it('counts learners outside the people list only when no filter is set', async () => {
    mockStatsRows({ pairs: [PAIR_ROW], outside: [{ PEOPLE: 3 }] });

    const unfiltered = await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');
    expect(unfiltered.learnersOutsidePeopleList).toBe(3);
    // People are the people-list pairs only: the outside learners are never added.
    expect(unfiltered.peopleWithTrainingActivity).toBe(PAIR_ROW.PEOPLE);
    expect(unfiltered.peopleWithTrainingActivity).not.toBe(PAIR_ROW.PEOPLE + 3);
    expect(outsideCalls()).toBe(1);

    execute.mockClear();
    mockStatsRows({ pairs: [PAIR_ROW], outside: [{ PEOPLE: 3 }] });
    const filtered = await service.getTrainingStats(ACCOUNT, { ...QUERY, level: 'Beginner' }, 'org-grant');
    expect(filtered.learnersOutsidePeopleList).toBeNull();
    expect(filtered.peopleWithTrainingActivity).toBe(PAIR_ROW.PEOPLE);
    expect(outsideCalls()).toBe(0);
  });

  it('reads every strip metric from the people-list pairs and the outside rows only for the outside tile', async () => {
    mockStatsRows({ pairs: [PAIR_ROW], outside: [{ PEOPLE: 3 }] });

    await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');

    const [pairsSql] = pairsCall();
    expect(pairsSql).toContain('AND IS_ON_PEOPLE_LIST');
    expect(pairsSql).not.toContain('NOT IS_ON_PEOPLE_LIST');
    expect(pairsSql).toMatch(/FROM f\s*$/);
    const outsideStatements = execute.mock.calls.map(([statement]) => statement as string).filter((statement) => statement.includes('NOT IS_ON_PEOPLE_LIST'));
    expect(outsideStatements).toHaveLength(1);
    expect(outsideStatements[0]).toMatch(/SELECT COUNT\(DISTINCT PERSON_KEY\) AS PEOPLE\s+FROM ANALYTICS/);
  });

  it('reads the outside learners without people-list pairs of the same key, in the same range', async () => {
    mockStatsRows({});

    await service.getTrainingStats(ACCOUNT, { ...QUERY, range: '90d' }, 'org-grant');

    const [sql, binds] = execute.mock.calls.find(([statement]) => (statement as string).includes('NOT IS_ON_PEOPLE_LIST')) as [string, string[]];
    expect(sql).toContain('PERSON_KEY NOT IN (');
    expect(sql.match(/FROM ANALYTICS\.PLATINUM_LFX_ONE\.ORG_PEOPLE_TRAINING_PAIRS/g)).toHaveLength(2);
    expect(sql.match(/AND TIME_RANGE = \?/g)).toHaveLength(2);
    expect(binds).toEqual([ACCOUNT, '90d', ACCOUNT, '90d']);
  });

  it('reports no roster (null, not zero) without a training client row, and a roster of zero as zero', async () => {
    mockStatsRows({ pairs: [PAIR_ROW], roster: [] });
    const none = await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');
    expect(none.rosterMembers).toBeNull();
    expect(none.rosterMembersAsOf).toBeNull();

    mockStatsRows({ roster: [{ ROSTER_MEMBERS: 0, AS_OF_TS: '2026-10-29 23:00:00.000' }] });
    const zero = await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');
    expect(zero.rosterMembers).toBe(0);
    expect(zero.rosterMembersAsOf).toBe('2026-10-29T23:00:00.000Z');
  });

  it('returns zeros and no as-of time for an org without training rows', async () => {
    mockStatsRows({});

    const stats = await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');

    expect(stats).toMatchObject({ asOf: null, peopleWithTrainingActivity: 0, coursesTaken: 0, completionRatePct: 0, coursesInProgress: 0 });
  });

  it('scopes every statement to the account', async () => {
    mockStatsRows({});

    await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');

    for (const [sql, binds] of execute.mock.calls as [string, string[]][]) {
      expect(sql).toContain('ACCOUNT_ID = ?');
      expect(binds[0]).toBe(ACCOUNT);
      expect(binds.every((bind) => bind === ACCOUNT || bind === QUERY.range)).toBe(true);
    }
  });

  it('caches per range and filter set under v6, and rejects a stored entry of the old shape', async () => {
    mockStatsRows({});
    const keyOf = async (query: OrgTrainingStatsQuery): Promise<string> => {
      withOrgCache.mockClear();
      await service.getTrainingStats(ACCOUNT, query, 'org-grant');
      return withOrgCache.mock.calls.find(([, key]) => (key as string).startsWith('training-stats:'))![1] as string;
    };

    const base = await keyOf(QUERY);
    const keys = new Set([
      base,
      await keyOf({ ...QUERY, range: '30d' as OrgLensTimeRange }),
      await keyOf({ ...QUERY, course: 'A' }),
      await keyOf({ ...QUERY, course: 'B' }),
      await keyOf({ ...QUERY, format: 'A' }),
    ]);

    expect(base).toBe(`training-stats:v7:${orgTrainingFiltersSignature(QUERY)}`);
    expect(keys.size).toBe(5);
    expect(base).toMatch(/^training-stats:v7:[A-Za-z0-9_-]+$/);
  });

  describe('cache guard', () => {
    const FULL: OrgTrainingStats = {
      range: '730d',
      asOf: null,
      rosterMembers: null,
      rosterMembersAsOf: null,
      peopleWithTrainingActivity: 1,
      learnersOutsidePeopleList: 0,
      coursesTaken: 2,
      certifications: 1,
      certifiedPeople: 1,
      trainingsCompleted: 0,
      completionRatePct: 50,
      coursesInProgress: 1,
      peopleInTraining: 1,
    };
    const acceptOf = async (): Promise<(value: unknown) => boolean> => {
      mockStatsRows({});
      await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');
      return withOrgCache.mock.calls.find(([, key]) => (key as string).startsWith('training-stats:'))![4] as (value: unknown) => boolean;
    };

    it('serves a hit of the full shape, with nullable roster and as-of fields', async () => {
      const accept = await acceptOf();

      expect(accept(FULL)).toBe(true);
      expect(accept({ ...FULL, asOf: '2026-10-30T09:48:21.094Z', rosterMembers: 40, rosterMembersAsOf: '2026-10-29T23:00:00.000Z' })).toBe(true);
    });

    it('rejects an entry of the old shape and a partial payload', async () => {
      const accept = await acceptOf();

      expect(accept({ certRows: [], trainingRows: [], activityRows: [], rosterRows: [] })).toBe(false);
      expect(accept({ range: '730d', coursesTaken: 0, coursesInProgress: 0 })).toBe(false);
      expect(accept(null)).toBe(false);
      for (const key of Object.keys(FULL)) {
        const partial: Partial<OrgTrainingStats> = { ...FULL };
        delete partial[key as keyof OrgTrainingStats];
        expect(accept(partial), `without ${key}`).toBe(false);
      }
    });

    it('rejects a wrongly typed field', async () => {
      const accept = await acceptOf();

      expect(accept({ ...FULL, certifications: '5' })).toBe(false);
      expect(accept({ ...FULL, rosterMembers: undefined })).toBe(false);
      expect(accept({ ...FULL, range: '12d' })).toBe(false);
      expect(accept({ ...FULL, asOf: 12 })).toBe(false);
    });
  });
});

describe('OrgLensTrainingService — Training and Trainees read the same numbers', () => {
  it('emits identical SQL and binds for the same query, whichever page asks', async () => {
    mockStatsRows({ pairs: [PAIR_ROW] });
    const query: OrgTrainingStatsQuery = { range: '365d', foundation: 'f-1', project: null, course: 'Course A', level: null, format: 'E-Learning' };

    // Training page and People › Trainees both call getTrainingStats with the query their URL parses to.
    const training = await service.getTrainingStats(ACCOUNT, { ...query }, 'org-grant');
    const trainingCalls = execute.mock.calls.map((call) => [...call]);
    execute.mockClear();
    const trainees = await new OrgLensTrainingService().getTrainingStats(ACCOUNT, { ...query }, 'org-grant');

    expect(trainees).toEqual(training);
    expect(execute.mock.calls).toEqual(trainingCalls);
  });
});

describe('OrgLensTrainingService — family roll-up cache entries', () => {
  const SIBLING = '001410000000000SIB';
  const OTHER = '001410000000000OTH';
  const familyOf = (accounts: string[]) =>
    service.familyScope({
      rollUpKey: 'family-001410000000000TOP',
      rootUid: '001410000000000TOP',
      members: accounts.map((accountId) => ({ uid: accountId, accountId, name: accountId, logoUrl: null })),
      complete: true,
      excludedCount: 0,
    });
  const statsKeys = () =>
    withOrgCache.mock.calls.filter(([, key]) => (key as string).startsWith('training-stats:')).map(([org, key]) => [org as string, key as string]);

  it('keys an entry by the roll-up and the exact account set it counts, so callers who read different organizations never share one', async () => {
    mockStatsRows({ pairs: [PAIR_ROW] });
    const req = {} as Parameters<OrgLensTrainingService['getFamilyTrainingStats']>[0];

    await service.getFamilyTrainingStats(req, familyOf([ACCOUNT, SIBLING]), QUERY);
    await service.getFamilyTrainingStats(req, familyOf([SIBLING, ACCOUNT]), QUERY);
    await service.getFamilyTrainingStats(req, familyOf([ACCOUNT, SIBLING, OTHER]), QUERY);

    const [first, reordered, wider] = statsKeys();
    expect(first[0]).toBe('family-001410000000000TOP');
    expect(reordered).toEqual(first);
    expect(wider[1]).not.toBe(first[1]);
  });

  it('binds every account of the family into the pairs statement, and leaves the single-organization key as it was', async () => {
    mockStatsRows({ pairs: [PAIR_ROW] });

    await service.getFamilyTrainingStats({} as never, familyOf([ACCOUNT, SIBLING]), QUERY);
    expect(pairsCall()[0]).toContain('ACCOUNT_ID IN (?, ?)');
    expect([...pairsCall()[1].slice(0, 2)].sort()).toEqual([ACCOUNT, SIBLING].sort());

    withOrgCache.mockClear();
    execute.mockClear();
    await service.getTrainingStats(ACCOUNT, QUERY, 'org-grant');
    expect(statsKeys()).toEqual([[ACCOUNT, `training-stats:v7:${orgTrainingFiltersSignature(QUERY)}`]]);
    expect(pairsCall()[0]).toContain('ACCOUNT_ID = ?');
  });
});

describe('OrgLensTrainingService — monthly trend for the Overview Education charts', () => {
  function monthlyCall(): [string, string[]] {
    const call = execute.mock.calls.find(([sql]) => (sql as string).includes("DATE_TRUNC('month', ACTIVITY_TS)"));
    if (!call) throw new Error('no monthly statement');
    return call as [string, string[]];
  }

  it('reads the same pairs CTE as the headline, grouped by activity month, with the same binds', async () => {
    mockStatsRows({ pairs: [] });

    await service.getTrainingMonthly(ACCOUNT, QUERY, 'org-grant');

    const [sql, binds] = monthlyCall();
    expect(sql).toContain('f AS (');
    expect(sql).toContain('IS_ON_PEOPLE_LIST');
    expect(sql).toContain('TIME_RANGE = ?');
    expect(sql).toContain('COUNT(DISTINCT PERSON_KEY)');
    expect(sql).toContain(`COUNT(DISTINCT IFF(IS_CERTIFIED AND ${orgTrainingTabPredicate('certifications')}, PERSON_KEY, NULL))`);
    expect(sql).toContain('COUNT(DISTINCT PAIR_KEY)');
    expect(sql).toContain('GROUP BY 1');
    expect(binds).toEqual([ACCOUNT, '730d']);
  });

  it('returns 24 zero-filled, oldest-first month labels ending with the current month, placing each row in its month', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-17T10:00:00Z'));
    try {
      mockStatsRows({});
      execute.mockImplementation(async (sql: string) =>
        sql.includes("DATE_TRUNC('month', ACTIVITY_TS)")
          ? {
              rows: [
                { MONTH_KEY: '2026-12', PEOPLE: 12, CERTIFIED_PEOPLE: 3, COURSES: 20 },
                { MONTH_KEY: '2025-01', PEOPLE: 4, CERTIFIED_PEOPLE: 1, COURSES: 6 },
                { MONTH_KEY: '2024-12', PEOPLE: 99, CERTIFIED_PEOPLE: 99, COURSES: 99 },
              ],
            }
          : { rows: [] }
      );

      const monthly = await service.getTrainingMonthly(ACCOUNT, QUERY, 'org-grant');

      expect(monthly.monthlyLabels).toHaveLength(24);
      expect(monthly.monthlyLabels[0]).toBe('Jan 2025');
      expect(monthly.monthlyLabels[23]).toBe('Dec 2026');
      expect(monthly.peopleMonthly[0]).toBe(4);
      expect(monthly.peopleMonthly[23]).toBe(12);
      expect(monthly.certifiedPeopleMonthly[23]).toBe(3);
      expect(monthly.coursesMonthly[0]).toBe(6);
      // Empty months are zero, and a row outside the 24-month window is dropped.
      expect(monthly.peopleMonthly.slice(1, 23).every((value) => value === 0)).toBe(true);
      expect(monthly.peopleMonthly).not.toContain(99);
    } finally {
      vi.useRealTimers();
    }
  });

  it('answers zeros without a monthly statement for a filter value the org never carries', async () => {
    mockStatsRows({});

    const monthly = await service.getTrainingMonthly(ACCOUNT, { ...QUERY, course: 'No Such Course' }, 'org-grant');

    expect(monthly.peopleMonthly).toHaveLength(24);
    expect(monthly.peopleMonthly.every((value) => value === 0)).toBe(true);
    expect(execute.mock.calls.some(([sql]) => (sql as string).includes("DATE_TRUNC('month', ACTIVITY_TS)"))).toBe(false);
  });

  it('keys the cache by the filters and the account, apart from the stats entry', async () => {
    mockStatsRows({});

    await service.getTrainingMonthly(ACCOUNT, QUERY, 'org-grant');

    expect(withOrgCache.mock.calls.map(([org, key]) => [org, key])).toContainEqual([
      ACCOUNT,
      expect.stringMatching(new RegExp(`^training-monthly:v2:\\d{4}-\\d{2}:${orgTrainingFiltersSignature(QUERY)}$`)),
    ]);
  });

  it('counts a family roll-up over every served account in one statement', async () => {
    mockStatsRows({});
    const family = service.familyScope({
      rollUpKey: 'family-001410000000000TOP',
      rootUid: '001410000000000TOP',
      members: [ACCOUNT, '001410000000000SIB'].map((accountId) => ({ uid: accountId, accountId, name: accountId, logoUrl: null })),
      complete: true,
      excludedCount: 0,
    });

    await service.getFamilyTrainingMonthly(family, QUERY);

    expect(monthlyCall()[0]).toContain('ACCOUNT_ID IN (?, ?)');
  });
});
