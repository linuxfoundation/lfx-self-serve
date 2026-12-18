// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import type { OrgLensTimeRange, OrgPeopleSource, OrgTrainingGroupBy, OrgTrainingStatsQuery, OrgTrainingTabId } from '@lfx-one/shared/interfaces';
import { orgLensTimeRangeDays } from '@lfx-one/shared/utils';

import { orgPeopleKeyColumn, orgPeopleTable } from './org-people-source.helper';

export const ORG_TRAINING_PAIRS_TABLE = 'ANALYTICS.PLATINUM_LFX_ONE.ORG_PEOPLE_TRAINING_PAIRS';

/** Pair attribute column each filter narrows (all bound as params, never inlined). */
const FILTER_COLUMNS = {
  foundation: 'FOUNDATION_ID',
  project: 'PROJECT_ID',
  course: 'COURSE_NAME',
  level: 'COURSE_LEVEL',
  format: 'COURSE_FORMAT',
} as const;

/** Key / label SQL expressions of each group-by (over the `f` pairs). */
export const ORG_TRAINING_GROUP_SQL: Readonly<Record<OrgTrainingGroupBy, { key: string; label: string }>> = {
  course: { key: "COALESCE(COURSE_NAME, '')", label: 'MAX(COURSE_NAME)' },
  foundation: { key: "COALESCE(FOUNDATION_ID, '')", label: 'MAX(FOUNDATION_NAME)' },
  project: { key: "COALESCE(PROJECT_ID, '')", label: 'MAX(PROJECT_NAME)' },
  level: { key: "COALESCE(COURSE_LEVEL, '')", label: 'MAX(COURSE_LEVEL)' },
  format: { key: "COALESCE(COURSE_FORMAT, '')", label: 'MAX(COURSE_FORMAT)' },
};

export function orgTrainingBuildRangePredicate(
  range: OrgLensTimeRange,
  accountId: string,
  source: OrgPeopleSource = 'account'
): { sql: string; binds: string[] } {
  if (range === 'all') return { sql: '', binds: [] };
  return {
    sql: `AND ACTIVITY_TS >= DATEADD(day, -${orgLensTimeRangeDays(range)}, TO_DATE((SELECT MAX(DBT_RUN_AT) FROM ${orgPeopleTable(source, 'ORG_PEOPLE_TRAINING_PAIRS')} WHERE ${orgPeopleKeyColumn(source)} = ?)))`,
    binds: [accountId],
  };
}

export function orgTrainingTabPredicate(tab: OrgTrainingTabId): string {
  return tab === 'certifications' ? "TRAINING_TAB = 'certifications'" : "TRAINING_TAB = 'trainings'";
}

/** Pair status predicate of the drawers: completed = certified pairs, in-progress = enrolled pairs. */
export function orgTrainingStatusPredicate(status: 'completed' | 'in-progress'): string {
  return status === 'completed' ? 'IS_CERTIFIED' : 'NOT IS_CERTIFIED';
}

/** `ACCOUNT_ID = ?` for one account, `ACCOUNT_ID IN (?, …)` for a family's (`CDP_ID` for a CDP company); the ids are bound, in order. */
export function orgTrainingAccountPredicate(accounts: readonly string[], source: OrgPeopleSource = 'account'): string {
  const key = orgPeopleKeyColumn(source);
  return accounts.length === 1 ? `${key} = ?` : `${key} IN (${accounts.map(() => '?').join(', ')})`;
}

/**
 * The warehouse-resolved pairs of the people lists of one account or of a family's accounts as CTE `f`, narrowed to the
 * range and the set filters; one row per account and pair. `PAIR_KEY` and `PERSON_KEY` are the same in every account, so a
 * distinct count over a family counts each pair and each person once. A CDP company's pairs carry its id as `ACCOUNT_ID`.
 * Binds: `[...accounts, range, ...set filter values in foundation, project, course, level, format order]`.
 */
export function buildOrgTrainingPairsCte(
  accounts: string | readonly string[],
  query: OrgTrainingStatsQuery,
  source: OrgPeopleSource = 'account'
): { cte: string; binds: string[] } {
  const accountIds = typeof accounts === 'string' ? [accounts] : [...accounts];
  const binds: string[] = [...accountIds, query.range];
  const conditions: string[] = [];
  for (const key of Object.keys(FILTER_COLUMNS) as (keyof typeof FILTER_COLUMNS)[]) {
    const value = query[key];
    if (value !== null) {
      conditions.push(`AND ${FILTER_COLUMNS[key]} = ?`);
      binds.push(value);
    }
  }

  const cte = `
    f AS (
      SELECT
        ${source === 'account' ? 'ACCOUNT_ID' : `${orgPeopleKeyColumn(source)} AS ACCOUNT_ID`},
        PERSON_KEY,
        PAIR_KEY,
        IS_CERTIFIED,
        LAST_ACTIVITY_TS AS ACTIVITY_TS,
        TRAINING_TAB,
        FOUNDATION_ID,
        FOUNDATION_NAME,
        PROJECT_ID,
        PROJECT_NAME,
        COURSE_NAME,
        COURSE_LEVEL,
        COURSE_FORMAT
      FROM ${orgPeopleTable(source, 'ORG_PEOPLE_TRAINING_PAIRS')}
      WHERE ${orgTrainingAccountPredicate(accountIds, source)}
        AND TIME_RANGE = ?
        AND IS_ON_PEOPLE_LIST
        ${conditions.join('\n        ')}
    )
  `;

  return { cte, binds };
}

/** Number of calendar months (the current one included, counted to date) the Overview's Education charts plot. */
export const ORG_TRAINING_MONTHLY_WINDOW_MONTHS = 24;

/**
 * Monthly grouping of the pairs CTE `f` for the Overview's Education charts: distinct people, certified people (certification products only, as the headline counts them) and
 * person-course pairs per calendar month of `ACTIVITY_TS`, for the last {@link ORG_TRAINING_MONTHLY_WINDOW_MONTHS} months to date.
 * Run it after `WITH <cte>` from {@link buildOrgTrainingPairsCte}, so it shares the headline's people-list scope, roll-up
 * handling and filters. Months with no activity have no row (the caller zero-fills).
 */
export const ORG_TRAINING_MONTHLY_SQL = `
  SELECT
    TO_CHAR(DATE_TRUNC('month', ACTIVITY_TS), 'YYYY-MM')                 AS MONTH_KEY,
    COUNT(DISTINCT PERSON_KEY)                                           AS PEOPLE,
    COUNT(DISTINCT IFF(IS_CERTIFIED AND ${orgTrainingTabPredicate('certifications')}, PERSON_KEY, NULL)) AS CERTIFIED_PEOPLE,
    COUNT(DISTINCT PAIR_KEY)                                             AS COURSES
  FROM f
  WHERE ACTIVITY_TS IS NOT NULL
    AND ACTIVITY_TS >= DATEADD(month, -${ORG_TRAINING_MONTHLY_WINDOW_MONTHS - 1}, DATE_TRUNC('month', CURRENT_DATE()))
  GROUP BY 1
`;

/** Key-safe sub-resource suffix for result-changing params (base64url JSON, only `[A-Za-z0-9_-]`). */
export function orgTrainingParamSignature(parts: readonly (string | number | boolean | null)[]): string {
  return Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url');
}
