// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_PROJECTS_OUTSIDE_LF_WAREHOUSE_SLUG, ORG_PROJECTS_OUTSIDE_LF_WIRE_SLUG } from '@lfx-one/shared/constants';
import { normalizeHealthScoreCategoryV2 } from '@lfx-one/shared/utils';
import type { InfluenceBand, OrgLensProject, OrgLensProjectFoundation, OrgLensProjectPerson, OrgLensProjectRow } from '@lfx-one/shared/interfaces';

import { logger } from '../services/logger.service';

/**
 * The project columns `mapOrgLensProjectRow` reads, in a Projects table's select list after its company key: the same
 * names in `ORG_LENS_PROJECTS` (keyed by account) and `CDP_PROJECTS` (keyed by CDP id).
 */
export const ORG_LENS_PROJECT_ROW_COLUMNS_SQL = `
  PROJECT_ID,
  PROJECT_SLUG,
  PROJECT_NAME,
  PROJECT_LOGO_URL,
  FOUNDATION_ID,
  FOUNDATION_SLUG,
  FOUNDATION_NAME,
  FOUNDATION_LOGO_URL,
  TECHNICAL_INFLUENCE,
  ECOSYSTEM_INFLUENCE,
  INFLUENCE_SCORE,
  PRIOR_YEAR_SCORE,
  DELTA_PCT,
  TECHNICAL_DELTA_PCT,
  ECOSYSTEM_DELTA_PCT,
  TREND_DIRECTION,
  COMBINED_SCORE_SERIES,
  DBT_RUN_AT,
  HEALTH_SCORE_CATEGORY_V2,
  COVERED_CATEGORY_COUNT_V2,
  HEALTH_MAX_SCORE_V2,
  HEALTH_OVERALL_SCORE_V2,
  HEALTH_MAINTAINER_V2,
  HEALTH_SECURITY_V2,
  HEALTH_DEVELOPMENT_V2,
  DESCRIPTION`;

/** The project columns of a Projects row, whatever company key the table carries (`ACCOUNT_ID` or `CDP_ID`). */
export type OrgLensProjectRowColumns = Omit<OrgLensProjectRow, 'ACCOUNT_ID'>;

/** The people of one project row, already resolved by the caller: real people for an account, placeholders otherwise. */
export interface OrgLensProjectRowPeople {
  maintainers: OrgLensProjectPerson[];
  contributors: OrgLensProjectPerson[];
  participants: OrgLensProjectPerson[];
}

/**
 * One Projects table row from its warehouse columns and its people. Shared by the account Projects read and the CDP
 * Projects read, so both answer the same project, foundation, health, influence and trend fields from the same columns.
 */
export function mapOrgLensProjectRow(row: OrgLensProjectRowColumns, people: OrgLensProjectRowPeople): OrgLensProject {
  const category = normalizeHealthScoreCategoryV2(row.HEALTH_SCORE_CATEGORY_V2);
  if (row.HEALTH_SCORE_CATEGORY_V2 != null && !category) {
    logger.warning(undefined, 'map_org_project_health', 'Unrecognized warehouse health_score_category_v2; treating as unavailable', {
      slug: row.PROJECT_SLUG,
      category: row.HEALTH_SCORE_CATEGORY_V2,
    });
  }
  // Availability rule: see OrgLensProject.health. When unavailable every health field is null so the badge,
  // popup, accessible name and CSV can never disagree.
  const available = category != null && row.HEALTH_OVERALL_SCORE_V2 != null;
  const foundation = mapOrgLensProjectFoundation(row);
  return {
    slug: row.PROJECT_SLUG,
    name: row.PROJECT_NAME,
    logoUrl: row.PROJECT_LOGO_URL ?? '',
    foundation,
    health: available ? category : 'unavailable',
    // Sourced straight from the same warehouse snapshot row as the label — never recomputed. Covered
    // breakdowns render off their own null-ness (missing → `-/N`), matching the Insights breakdown port.
    healthOverallScore: available ? row.HEALTH_OVERALL_SCORE_V2 : null,
    healthMaxScore: available ? (row.HEALTH_MAX_SCORE_V2 ?? null) : null,
    healthCoveredCategoryCount: available ? (row.COVERED_CATEGORY_COUNT_V2 ?? null) : null,
    healthMaintainer: available ? (row.HEALTH_MAINTAINER_V2 ?? null) : null,
    healthSecurity: available ? (row.HEALTH_SECURITY_V2 ?? null) : null,
    healthDevelopment: available ? (row.HEALTH_DEVELOPMENT_V2 ?? null) : null,
    // These 'silent'/'non-lf' fallbacks are only user-visible for real (activity) rows. For no-activity rows the
    // UI shows "Unavailable" and compareInfluenceAvailability sinks them past measured rows, so the fallback band
    // is never compared against a measured one — it only affects the (tied) ordering of two no-activity rows.
    technicalInfluence: mapInfluence(row.TECHNICAL_INFLUENCE, 'silent'),
    ecosystemInfluence: mapInfluence(row.ECOSYSTEM_INFLUENCE, 'non-lf'),
    influenceScore: round1(row.INFLUENCE_SCORE ?? 0),
    priorYearScore: round1(row.PRIOR_YEAR_SCORE ?? 0),
    trend: {
      deltaPct: round1(row.DELTA_PCT ?? 0),
      technicalDeltaPct: round1(row.TECHNICAL_DELTA_PCT ?? 0),
      ecosystemDeltaPct: round1(row.ECOSYSTEM_DELTA_PCT ?? 0),
      direction: row.TREND_DIRECTION === 'up' || row.TREND_DIRECTION === 'down' || row.TREND_DIRECTION === 'flat' ? row.TREND_DIRECTION : 'flat',
      series: parseNumberArray(row.COMBINED_SCORE_SERIES),
    },
    maintainers: people.maintainers,
    contributors: people.contributors,
    participants: people.participants,
    // Wire-contract placeholders until warehouse supplies commits1y / changeDriver.
    commits1y: 0,
    changeDriver: { label: 'Not calculated yet', direction: 'flat' },
    description: row.DESCRIPTION ?? `${row.PROJECT_NAME} is an open source project in the ${foundation.name} ecosystem.`,
    // Real org-scoped row (org-dashboard parity): every metric is genuine, including participating
    // projects with activity_count = 0. The no-activity fallback overrides this for its rows.
    metricsState: 'full',
  };
}

/** A project's foundation pill; the warehouse's outside-LF sentinel becomes the wire slug the page filters on. */
export function mapOrgLensProjectFoundation(
  row: Pick<OrgLensProjectRow, 'FOUNDATION_SLUG' | 'FOUNDATION_ID' | 'FOUNDATION_NAME' | 'FOUNDATION_LOGO_URL'>
): OrgLensProjectFoundation {
  const rawSlug = row.FOUNDATION_SLUG ?? row.FOUNDATION_ID ?? ORG_PROJECTS_OUTSIDE_LF_WAREHOUSE_SLUG;
  const slug = rawSlug === ORG_PROJECTS_OUTSIDE_LF_WAREHOUSE_SLUG ? ORG_PROJECTS_OUTSIDE_LF_WIRE_SLUG : rawSlug;
  return {
    slug,
    name: row.FOUNDATION_NAME ?? 'Outside LF',
    logoUrl: row.FOUNDATION_LOGO_URL ?? '',
  };
}

/**
 * `count` anonymous people of one role on a project: an opaque id (`slug:role:i`), no name and no avatar. The page only
 * reads how many there are, so a count travels as an array of that length.
 */
export function anonymousProjectPeople(slug: string, role: 'maintainer' | 'contributor' | 'participant', count: number): OrgLensProjectPerson[] {
  return Array.from({ length: count }, (_, index) => ({ id: `${slug}:${role}:${index}`, name: '', avatarUrl: '' }));
}

/** The newest `DBT_RUN_AT` of the rows, as an ISO timestamp; `null` when none carries one. */
export function latestOrgLensProjectsTimestamp(rows: readonly Pick<OrgLensProjectRow, 'DBT_RUN_AT'>[]): string | null {
  const timestamps = rows
    .map((row) => (row.DBT_RUN_AT instanceof Date ? row.DBT_RUN_AT.toISOString() : row.DBT_RUN_AT))
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .sort();
  return timestamps.at(-1) ?? null;
}

function mapInfluence(value: string | null, fallback: InfluenceBand): InfluenceBand {
  switch (value) {
    case 'leading':
    case 'contributing':
    case 'participating':
    case 'silent':
    case 'non-lf':
      return value;
    default:
      return fallback;
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function parseNumberArray(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value
      .map(Number)
      .filter(Number.isFinite)
      .map((item) => round1(item));
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed)
        ? parsed
            .map(Number)
            .filter(Number.isFinite)
            .map((item) => round1(item))
        : [];
    } catch {
      return [];
    }
  }
  return [];
}
