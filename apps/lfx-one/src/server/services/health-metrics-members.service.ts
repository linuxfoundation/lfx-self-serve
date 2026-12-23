// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX,
  HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS,
  HEALTH_METRICS_MEMBERS_AT_RISK_CHURN_RISKS,
  HEALTH_METRICS_MEMBERS_AT_RISK_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_AT_RISK_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_BOARD_COHORTS,
  HEALTH_METRICS_MEMBERS_BOARD_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_BOARD_MEETING_FALLBACKS,
  HEALTH_METRICS_MEMBERS_BOARD_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_BOARD_TREND_MEETINGS,
  HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_CHURN_ROW_CAP,
  HEALTH_METRICS_MEMBERS_DIRECTORY_ENGAGEMENT_LEVELS,
  HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_DIRECTORY_NPS_CATEGORIES,
  HEALTH_METRICS_MEMBERS_DIRECTORY_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_DIRECTORY_TIER_OPTION_CAP,
  HEALTH_METRICS_MEMBERS_GROWTH_FIRST_YEAR,
  HEALTH_METRICS_MEMBERS_GROWTH_ROW_CAP,
  HEALTH_METRICS_MEMBERS_NPS_LEADING_AUDIENCES,
  HEALTH_METRICS_MEMBERS_RENEWALS_MAX_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_RENEWALS_PAGE_SIZE,
  HEALTH_METRICS_MEMBERS_TIERS_ROW_CAP,
  MAX_SNOWFLAKE_PAGINATION_PAGE,
} from '@lfx-one/shared/constants';

import { toIsoDate } from '../helpers/date-format.helper';
import { healthMetricsL2PeriodEndPredicate, healthMetricsL2PeriodPredicate, isHealthMetricsL2Range } from '../helpers/health-metrics-l2.helper';
import { healthMetricsAccountLogoJoinSql, healthMetricsAccountLogoSql } from '../helpers/health-metrics-logo.helper';
import { buildHealthMetricsSortOrderBy } from '../helpers/health-metrics-sort.helper';
import { executeSnowflakeViewRead } from '../helpers/snowflake-view-read.helper';
import { clampInteger, escapeSqlLikePattern } from '../helpers/validation.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

import type {
  HealthMetricsL2Range,
  HealthMetricsMembersAtRisk,
  HealthMetricsMembersAtRiskBucket,
  HealthMetricsMembersAtRiskMember,
  HealthMetricsMembersAtRiskQuery,
  HealthMetricsMembersAtRiskSortKey,
  HealthMetricsMembersBoardAttendance,
  HealthMetricsMembersBoardAttendanceQuery,
  HealthMetricsMembersBoardCohort,
  HealthMetricsMembersBoardCohortSummary,
  HealthMetricsMembersBoardMeeting,
  HealthMetricsMembersBoardSortKey,
  HealthMetricsMembersChurn,
  HealthMetricsMembersChurnDeparture,
  HealthMetricsMembersChurnDepartures,
  HealthMetricsMembersChurnDeparturesQuery,
  HealthMetricsMembersChurnDeparturesSortKey,
  HealthMetricsMembersChurnQuery,
  HealthMetricsMembersChurnRisk,
  HealthMetricsMembersChurnTier,
  HealthMetricsMembersChurnYear,
  HealthMetricsMembersDirectory,
  HealthMetricsMembersDirectoryMember,
  HealthMetricsMembersDirectoryQuery,
  HealthMetricsMembersDirectorySortKey,
  HealthMetricsMembersDirectoryTiers,
  HealthMetricsMembersDirectoryTiersQuery,
  HealthMetricsMembersEngagementLevel,
  HealthMetricsMembersGrowth,
  HealthMetricsMembersGrowthMonth,
  HealthMetricsMembersGrowthQuery,
  HealthMetricsMembersNps,
  HealthMetricsMembersNpsAudience,
  HealthMetricsMembersNpsCategory,
  HealthMetricsMembersNpsQuarter,
  HealthMetricsMembersNpsQuery,
  HealthMetricsMembersRenewal,
  HealthMetricsMembersRenewals,
  HealthMetricsMembersRenewalsQuery,
  HealthMetricsMembersRenewalsSortKey,
  HealthMetricsMembersRenewalsWindow,
  HealthMetricsMembersTierYear,
  HealthMetricsMembersTiers,
  HealthMetricsMembersTiersQuery,
  HealthMetricsSqlSortColumn,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

const MEMBERSHIP_TIER_YEAR_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_TIER_YEAR';
const MEMBERSHIP_GROWTH_MONTHLY_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_GROWTH_MONTHLY';
const MEMBERSHIP_MOVEMENT_DETAIL_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_MOVEMENT_DETAIL';
const MEMBERSHIP_DIRECTORY_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_DIRECTORY';
const MEMBERSHIP_AT_RISK_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_AT_RISK';
const MEMBERSHIP_RENEWALS_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_RENEWALS';
const MEMBERSHIP_BOARD_ATTENDANCE_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_BOARD_ATTENDANCE';
const MEMBERSHIP_BOARD_ATTENDANCE_BY_MEETING_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_BOARD_ATTENDANCE_BY_MEETING';
const MEMBERSHIP_NPS_BY_AUDIENCE_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_NPS_BY_AUDIENCE';
const MEMBERSHIP_NPS_QUARTERLY_TREND_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_NPS_QUARTERLY_TREND';
const MEMBERSHIP_CHURN_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_CHURN';
const MEMBERSHIP_CHURNED_MEMBERS_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MEMBERSHIP_CHURNED_MEMBERS';

const NPS_CATEGORIES: ReadonlySet<string> = new Set<HealthMetricsMembersNpsCategory>(HEALTH_METRICS_MEMBERS_DIRECTORY_NPS_CATEGORIES);
const ENGAGEMENT_LEVELS: ReadonlySet<string> = new Set<HealthMetricsMembersEngagementLevel>(HEALTH_METRICS_MEMBERS_DIRECTORY_ENGAGEMENT_LEVELS);
const CHURN_RISKS: ReadonlySet<string> = new Set<HealthMetricsMembersChurnRisk>(HEALTH_METRICS_MEMBERS_AT_RISK_CHURN_RISKS);
const AT_RISK_BUCKETS: ReadonlySet<string> = new Set<HealthMetricsMembersAtRiskBucket>(HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS);

/** Each renewals window's `is_renewing_*` flag and the prefix of its foundation totals; never built from input. */
const RENEWALS_WINDOW_COLUMNS: Record<HealthMetricsMembersRenewalsWindow, { flag: string; totals: string }> = {
  '90_days': { flag: 'is_renewing_within_90_days', totals: 'foundation_within_90_days' },
  '180_days': { flag: 'is_renewing_within_180_days', totals: 'foundation_within_180_days' },
  this_year: { flag: 'is_renewing_this_year', totals: 'foundation_this_year' },
};

interface GrowthMonthRow {
  YEAR: number | null;
  MONTH: number | null;
  CUMULATIVE_NEW_MEMBERS: number | null;
}

interface TierYearRow {
  YEAR: number;
  MEMBERSHIP_TIER: string | null;
  TIER_SORT_RANK: number | null;
  MEMBER_COUNT: number | null;
  TIER_REVENUE_USD: number | null;
}

interface DirectoryRow {
  SCOPE_TOTAL: number | null;
  TOTAL_RECORDS: number | null;
  IS_PAGE_ROW: boolean | null;
  /** The row's place in the picked order, which the outer select keeps after the logo join. */
  PAGE_POSITION: number | null;
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  LOGO_URL: string | null;
  MEMBERSHIP_TIER: string | null;
  ANNUAL_DUES_USD: number | null;
  ENGAGEMENT_LEVEL: string | null;
  ENGAGEMENT_SCORE: number | null;
  NPS_CATEGORY: string | null;
  NPS_SCORE: number | null;
  IS_AT_RISK: boolean | null;
  RENEWAL_DATE: Date | string | null;
  RENEWAL_DUES_USD: number | null;
  LAST_ENGAGED_DATE: Date | string | null;
  CONTRIBUTION_COUNT: number | null;
  SPONSORSHIP_USD: number | null;
  TRAINING_ENROLLMENT_COUNT: number | null;
  EVENT_REGISTRATION_COUNT: number | null;
}

/** The model's per-bucket totals, one pair per `HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS` entry. */
type AtRiskBucketTotals = Record<`FOUNDATION_${Uppercase<HealthMetricsMembersAtRiskBucket>}_${'MEMBERS_COUNT' | 'OUTSTANDING_BALANCE_USD'}`, number | null>;

interface AtRiskRow extends AtRiskBucketTotals {
  TOTAL_RECORDS: number | null;
  SCOPED_RECORDS: number | null;
  IS_PAGE_ROW: boolean | null;
  /** The row's place in the picked order, which the outer select keeps after the logo join. */
  PAGE_POSITION: number | null;
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  LOGO_URL: string | null;
  MEMBERSHIP_TIER: string | null;
  OUTSTANDING_BALANCE_USD: number | null;
  DAYS_OVERDUE: number | null;
  AGING_BUCKET: string | null;
  CHURN_RISK: string | null;
  LAST_ENGAGED_DATE: Date | string | null;
  SORT_RANK: number | null;
}

interface RenewalRow {
  SCOPE_RECORDS: number | null;
  TOTAL_RECORDS: number | null;
  RENEWALS_COUNT: number | null;
  VALUE_USD: number | null;
  IS_PAGE_ROW: boolean | null;
  /** The row's place in the picked order, which the outer select keeps after the logo join. */
  PAGE_POSITION: number | null;
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  LOGO_URL: string | null;
  MEMBERSHIP_TIER: string | null;
  RENEWAL_DATE: Date | string | null;
  DUES_USD: number | null;
}

interface BoardCohortRow {
  ATTENDANCE_COHORT: string | null;
  LATEST_ATTENDANCE_PCT: number | null;
  LATEST_ATTENDED_COUNT: number | null;
  LATEST_INVITED_COUNT: number | null;
  MEETINGS_IN_RANGE_COUNT: number | null;
  NEVER_ATTENDED_COUNT: number | null;
}

interface BoardMeetingRow {
  MEETING_AND_OCCURRENCE_ID: string | null;
  COMMITTEE_NAME: string | null;
  MEETING_DATE: Date | string | null;
  ATTENDED_COUNT: number | null;
  INVITED_COUNT: number | null;
  ATTENDANCE_PCT: number | null;
  IS_LATEST_MEETING: boolean | null;
}

interface BoardMeetingPageRow extends BoardMeetingRow {
  TOTAL_RECORDS: number | null;
  IS_PAGE_ROW: boolean | null;
  PAGE_POSITION: number | null;
}

interface NpsAudienceRow {
  AUDIENCE_TYPE: string | null;
  NPS_SCORE: number | null;
  NPS_SCORE_CHANGE_PP: number | null;
  RECIPIENTS_COUNT: number | null;
  RESPONSES_COUNT: number | null;
  RESPONSE_RATE_PCT: number | null;
  PROMOTERS_COUNT: number | null;
  PASSIVES_COUNT: number | null;
  DETRACTORS_COUNT: number | null;
  NO_RESPONSE_COUNT: number | null;
  IS_SAMPLE_TOO_SMALL: boolean | null;
  LAST_UPDATED_QUARTER: string | null;
}

interface NpsQuarterRow {
  QUARTER_START_DATE: Date | string | null;
  QUARTER_LABEL: string | null;
  NPS_SCORE: number | null;
  RESPONSE_RATE_PCT: number | null;
  IS_SAMPLE_TOO_SMALL: boolean | null;
}

interface DirectoryTierRow {
  MEMBERSHIP_TIER: string | null;
}

interface ChurnRow {
  YEAR: number | null;
  IS_PARTIAL_YEAR: boolean | null;
  IS_ALL_TIERS: boolean | null;
  MEMBERSHIP_TIER: string | null;
  TIER_SORT_RANK: number | null;
  MEMBERSHIPS_LOST_COUNT: number | null;
  MEMBERSHIPS_OPENING_COUNT: number | null;
  DUES_LOST_USD: number | null;
  VALUE_LOST_USD: number | null;
  VALUE_LOST_PRIOR_USD: number | null;
  REVENUE_NOT_RENEWED_RATE: number | null;
  TIER_CHURN_RATE: number | null;
  SHARE_OF_LOSS_PCT: number | null;
  LOGO_CHURN_RATE: number | null;
}

interface ChurnDepartureRow {
  TOTAL_RECORDS: number | null;
  IS_PAGE_ROW: boolean | null;
  /** The row's place in the picked order, which the outer select keeps after the logo join. */
  PAGE_POSITION: number | null;
  CHURN_KEY: string | null;
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  LOGO_URL: string | null;
  MEMBERSHIP_TIER: string | null;
  REVENUE_LOST_USD: number | null;
  LAPSED_DATE: Date | string | null;
  LAST_ENGAGED_DATE: Date | string | null;
  REVENUE_LOST_SORT_RANK: number | null;
}

/** True when the Members views carry columns for the range; for a controller to check before binding. */
export function isSupportedMembersRange(range: string): range is HealthMetricsL2Range {
  return isHealthMetricsL2Range(range);
}

/** The Members tab's view reads; each section adds its query through `executeSnowflakeViewRead`. */
export class HealthMetricsMembersService {
  private readonly snowflakeService: SnowflakeService;

  public constructor() {
    this.snowflakeService = SnowflakeService.getInstance();
  }

  /** Every month's running total of new members, from the first year drawn; one read serves both chart views. */
  public async getGrowth(req: Request, query: HealthMetricsMembersGrowthQuery): Promise<HealthMetricsMembersGrowth> {
    const sql = `
      SELECT
        year,
        month,
        cumulative_new_members
      FROM ${MEMBERSHIP_GROWTH_MONTHLY_VIEW}
      WHERE foundation_slug = ?
        AND year >= ?
        AND month IS NOT NULL
      ORDER BY year DESC, month ASC
      LIMIT ${HEALTH_METRICS_MEMBERS_GROWTH_ROW_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<GrowthMonthRow>(
      this.snowflakeService,
      req,
      sql,
      [query.foundationSlug, HEALTH_METRICS_MEMBERS_GROWTH_FIRST_YEAR],
      {
        view: MEMBERSHIP_GROWTH_MONTHLY_VIEW,
        operation: 'get_members_growth',
        clientMessage: 'Member growth is unavailable right now.',
      }
    );

    let rows = result.rows;
    if (rows.length > HEALTH_METRICS_MEMBERS_GROWTH_ROW_CAP) {
      logger.warning(req, 'get_members_growth', 'Member growth rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_MEMBERS_GROWTH_ROW_CAP,
      });
      rows = capWholeYears(rows, HEALTH_METRICS_MEMBERS_GROWTH_ROW_CAP);
    }

    return { months: rows.map(mapGrowthMonth).filter((row): row is HealthMetricsMembersGrowthMonth => row !== null) };
  }

  /** Every year's members and revenue per tier; all years come back at once, so a period change never re-reads. */
  public async getTiers(req: Request, query: HealthMetricsMembersTiersQuery): Promise<HealthMetricsMembersTiers> {
    return { rows: await this.getTierYears(req, query) };
  }

  /**
   * One page of the foundation's members, in the view's own `sort_rank` order (highest dues first, then least
   * engaged) or a column the reader picked, with the activity counts for the period.
   */
  public async getDirectory(req: Request, query: HealthMetricsMembersDirectoryQuery): Promise<HealthMetricsMembersDirectory> {
    // The suffix comes from a constant keyed by the validated range, never from the request, so interpolating it is safe.
    const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range];
    const binds: string[] = [query.foundationSlug];

    const predicates: string[] = [];
    if (query.tier) {
      predicates.push('TRIM(membership_tier) = ?');
      binds.push(query.tier);
    }
    if (query.nps) {
      predicates.push('nps_category = ?');
      binds.push(query.nps);
    }
    if (query.search) {
      predicates.push("account_name ILIKE ? ESCAPE '!'");
      binds.push(`%${escapeSqlLikePattern(query.search)}%`);
    }
    const matchClause = predicates.length ? `WHERE ${predicates.join(' AND ')}` : '';

    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_MEMBERS_DIRECTORY_MAX_PAGE_SIZE, HEALTH_METRICS_MEMBERS_DIRECTORY_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);

    // A column the reader picked, over every page; with none, the view's rank. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, directorySortColumns(), 'sort_rank ASC NULLS LAST, account_id ASC');

    const sql = `
      WITH scoped AS (
        SELECT
          account_id,
          account_name,
          membership_tier,
          annual_dues_usd,
          engagement_level,
          engagement_score,
          nps_category,
          nps_score,
          is_at_risk,
          renewal_date,
          renewal_dues_usd,
          last_engaged_date,
          sort_rank,
          contribution_count_${suffix} AS contribution_count,
          sponsorship_usd_${suffix} AS sponsorship_usd,
          training_enrollment_count_${suffix} AS training_enrollment_count,
          event_registration_count_${suffix} AS event_registration_count
        FROM ${MEMBERSHIP_DIRECTORY_VIEW}
        WHERE foundation_slug = ?
          -- Rows the mapper cannot show must not count, or the totals and the page window drift apart.
          AND account_id IS NOT NULL
          AND account_id <> ''
      ),
      matched AS (
        SELECT * FROM scoped ${matchClause}
      ),
      totals AS (
        SELECT (SELECT COUNT(*) FROM scoped) AS scope_total, (SELECT COUNT(*) FROM matched) AS total_records
      ),
      page AS (
        -- The row's place in the page's order, which the outer select keeps after the logo join.
        SELECT *, TRUE AS is_page_row, ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM matched
        -- account_id breaks any tie, and NULLS LAST pins placement against the session's null ordering.
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      -- ON TRUE keeps the single totals row when the page selected nothing.
      SELECT totals.*, page.*, ${healthMetricsAccountLogoSql('logos')} AS logo_url
      FROM totals
      LEFT JOIN page ON TRUE
      ${healthMetricsAccountLogoJoinSql('logos', 'page.account_id')}
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<DirectoryRow>(this.snowflakeService, req, sql, binds, {
      view: MEMBERSHIP_DIRECTORY_VIEW,
      operation: 'get_members_directory',
      clientMessage: 'The members directory is unavailable right now.',
    });

    const first = result.rows[0];
    return {
      rows: result.rows.filter((row) => row.IS_PAGE_ROW === true).flatMap(mapDirectoryMember),
      totalRecords: Number(first?.TOTAL_RECORDS ?? 0),
      scopeTotal: Number(first?.SCOPE_TOTAL ?? 0),
    };
  }

  /** The foundation's tiers, highest-paying first, for the directory's tier filter. */
  public async getDirectoryTiers(req: Request, query: HealthMetricsMembersDirectoryTiersQuery): Promise<HealthMetricsMembersDirectoryTiers> {
    const sql = `
      -- Trimmed so a padded value neither splits into its own option nor misses the trimmed filter.
      SELECT NULLIF(TRIM(membership_tier), '') AS membership_tier
      FROM ${MEMBERSHIP_DIRECTORY_VIEW}
      WHERE foundation_slug = ?
        AND account_id IS NOT NULL
        AND account_id <> ''
        AND NULLIF(TRIM(membership_tier), '') IS NOT NULL
      GROUP BY NULLIF(TRIM(membership_tier), '')
      ORDER BY MAX(annual_dues_usd) DESC NULLS LAST, membership_tier ASC
      LIMIT ${HEALTH_METRICS_MEMBERS_DIRECTORY_TIER_OPTION_CAP}
    `;

    const result = await executeSnowflakeViewRead<DirectoryTierRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: MEMBERSHIP_DIRECTORY_VIEW,
      operation: 'get_members_directory_tiers',
      clientMessage: 'The members directory is unavailable right now.',
    });

    return { tiers: result.rows.flatMap((row) => (row.MEMBERSHIP_TIER ? [row.MEMBERSHIP_TIER] : [])) };
  }

  /**
   * One page of the foundation's members whose balance is 60+ days overdue, in the view's `sort_rank` order or a
   * column the reader picked, with the balance and each bucket's totals over every such member whatever the switch.
   */
  public async getAtRisk(req: Request, query: HealthMetricsMembersAtRiskQuery): Promise<HealthMetricsMembersAtRisk> {
    const binds: string[] = [query.foundationSlug, ...HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS];
    let matchClause = '';
    if (query.bucket !== 'all') {
      matchClause = 'WHERE aging_bucket = ?';
      binds.push(query.bucket);
    }

    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_MEMBERS_AT_RISK_MAX_PAGE_SIZE, HEALTH_METRICS_MEMBERS_AT_RISK_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);
    // A column the reader picked, over every page; with none, the view's rank. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, atRiskSortColumns(), 'sort_rank ASC NULLS LAST, account_id ASC');
    const bucketPlaceholders = HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS.map(() => '?').join(', ');
    // The model repeats its foundation totals on every row, so any one row carries them; bucket ids are constants.
    const bucketColumns = HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS.flatMap((bucket) => [
      `foundation_${bucket}_members_count`,
      `foundation_${bucket}_outstanding_balance_usd`,
    ]);

    const sql = `
      WITH scoped AS (
        SELECT
          account_id,
          account_name,
          NULLIF(TRIM(membership_tier), '') AS membership_tier,
          outstanding_balance_usd,
          days_overdue,
          aging_bucket,
          churn_risk,
          last_engaged_date,
          sort_rank,
          ${bucketColumns.join(',\n          ')}
        FROM ${MEMBERSHIP_AT_RISK_VIEW}
        WHERE foundation_slug = ?
          AND account_id IS NOT NULL
          AND account_id <> ''
          -- Balances under 60 days are not yet at risk, so they stay out of the metrics and the table.
          AND aging_bucket IN (${bucketPlaceholders})
      ),
      matched AS (
        SELECT * FROM scoped ${matchClause}
      ),
      totals AS (
        SELECT
          (SELECT COUNT(*) FROM matched) AS total_records,
          COUNT(*) AS scoped_records,
          ${bucketColumns.map((column) => `ANY_VALUE(${column}) AS ${column}`).join(',\n          ')}
        FROM scoped
      ),
      page AS (
        SELECT
          account_id,
          account_name,
          membership_tier,
          outstanding_balance_usd,
          days_overdue,
          aging_bucket,
          churn_risk,
          last_engaged_date,
          sort_rank,
          TRUE AS is_page_row,
          -- The row's place in the page's order, which the outer select keeps after the logo join.
          ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM matched
        -- account_id breaks any tie, and NULLS LAST pins placement against the session's null ordering.
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      -- ON TRUE keeps the single totals row when the page selected nothing.
      SELECT totals.*, page.*, ${healthMetricsAccountLogoSql('logos')} AS logo_url
      FROM totals
      LEFT JOIN page ON TRUE
      ${healthMetricsAccountLogoJoinSql('logos', 'page.account_id')}
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<AtRiskRow>(this.snowflakeService, req, sql, binds, {
      view: MEMBERSHIP_AT_RISK_VIEW,
      operation: 'get_members_at_risk',
      clientMessage: 'At-risk members are unavailable right now.',
    });

    const first = result.rows[0];
    // No member 60+ days overdue is a measured zero; an unset total on a foundation with some stays null.
    const total = (value: number | null | undefined): number | null => (Number(first?.SCOPED_RECORDS ?? 0) > 0 ? toNullableNumber(value) : 0);
    const aging = HEALTH_METRICS_MEMBERS_AT_RISK_BUCKETS.map((bucket) => {
      const column = bucket.toUpperCase() as Uppercase<HealthMetricsMembersAtRiskBucket>;
      return {
        bucket,
        memberCount: total(first?.[`FOUNDATION_${column}_MEMBERS_COUNT`]),
        balanceUsd: total(first?.[`FOUNDATION_${column}_OUTSTANDING_BALANCE_USD`]),
      };
    });
    return {
      rows: result.rows.filter((row) => row.IS_PAGE_ROW === true).flatMap(mapAtRiskMember),
      totalRecords: Number(first?.TOTAL_RECORDS ?? 0),
      // The model's foundation-wide total counts balances under 60 days too, so the balance adds up the buckets shown.
      summary: {
        outstandingBalanceUsd: sumMeasured(aging.map((bucket) => bucket.balanceUsd)),
        memberCount: sumMeasured(aging.map((bucket) => bucket.memberCount)),
      },
      aging,
    };
  }

  /**
   * Renewals in the window, highest dues first or in a column the reader picked, with the model's own window totals. A
   * renewal already done stays in, since those totals count it; `renewal_status` has no source and is never read.
   */
  public async getRenewals(req: Request, query: HealthMetricsMembersRenewalsQuery): Promise<HealthMetricsMembersRenewals> {
    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_MEMBERS_RENEWALS_MAX_PAGE_SIZE, HEALTH_METRICS_MEMBERS_RENEWALS_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);
    const columns = RENEWALS_WINDOW_COLUMNS[query.window];
    // A column the reader picked, over every page; with none, the highest dues first. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, renewalsSortColumns(), 'dues_usd DESC NULLS LAST, renewal_date ASC NULLS LAST, account_id ASC');

    const sql = `
      WITH scoped AS (
        SELECT
          account_id,
          account_name,
          NULLIF(TRIM(membership_tier), '') AS membership_tier,
          renewal_date,
          dues_usd,
          COALESCE(${columns.flag}, FALSE) AS in_window,
          ${columns.totals}_renewals_count AS renewals_count,
          ${columns.totals}_dues_usd AS window_dues_usd
        FROM ${MEMBERSHIP_RENEWALS_VIEW}
        WHERE foundation_slug = ?
          AND account_id IS NOT NULL
          AND account_id <> ''
      ),
      totals AS (
        SELECT
          COUNT(*) AS scope_records,
          COUNT_IF(in_window) AS total_records,
          -- The model repeats its foundation totals on every row, so an empty window still reads them off the others.
          ANY_VALUE(renewals_count) AS renewals_count,
          ANY_VALUE(window_dues_usd) AS value_usd
        FROM scoped
      ),
      page AS (
        SELECT
          account_id,
          account_name,
          membership_tier,
          renewal_date,
          dues_usd,
          TRUE AS is_page_row,
          -- The row's place in the page's order, which the outer select keeps after the logo join.
          ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM scoped
        WHERE in_window
        -- account_id breaks any tie, and NULLS LAST pins placement against the session's null ordering.
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      -- ON TRUE keeps the single totals row when the page selected nothing.
      SELECT totals.*, page.*, ${healthMetricsAccountLogoSql('logos')} AS logo_url
      FROM totals
      LEFT JOIN page ON TRUE
      ${healthMetricsAccountLogoJoinSql('logos', 'page.account_id')}
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<RenewalRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: MEMBERSHIP_RENEWALS_VIEW,
      operation: 'get_members_renewals',
      clientMessage: 'Upcoming renewals are unavailable right now.',
    });

    const first = result.rows[0];
    const modelled = Number(first?.SCOPE_RECORDS ?? 0) > 0;
    return {
      rows: result.rows.filter((row) => row.IS_PAGE_ROW === true).flatMap(mapRenewal),
      totalRecords: Number(first?.TOTAL_RECORDS ?? 0),
      // An unset model total stays null; a foundation with no renewal rows at all has nothing due, a measured zero.
      summary: {
        renewalCount: modelled ? toNullableNumber(first?.RENEWALS_COUNT) : 0,
        valueUsd: modelled ? toNullableNumber(first?.VALUE_USD) : 0,
      },
    };
  }

  /**
   * Board attendance for the period: both cohorts' figures, one page of the selected cohort's meetings,
   * newest first, and its latest meetings oldest first for the chart. The three reads run in parallel.
   */
  public async getBoardAttendance(req: Request, query: HealthMetricsMembersBoardAttendanceQuery): Promise<HealthMetricsMembersBoardAttendance> {
    const [cohorts, page, trend] = await Promise.all([this.getBoardCohorts(req, query), this.getBoardMeetingsPage(req, query), this.getBoardTrend(req, query)]);
    return { cohorts, trend, ...page };
  }

  /**
   * Member satisfaction for the period: every audience surveyed in it, and the selected audience's survey
   * waves up to the period's end. The trend resolves the audience itself, so both reads run in parallel.
   */
  public async getNps(req: Request, query: HealthMetricsMembersNpsQuery): Promise<HealthMetricsMembersNps> {
    const [audiences, trend] = await Promise.all([this.getNpsAudiences(req, query), this.getNpsTrend(req, query)]);
    const requested = audiences.find((audience) => audience.audience === query.audience);
    return { audiences, selectedAudience: requested?.audience ?? audiences[0]?.audience ?? null, trend };
  }

  /**
   * Every year's churn off `MEMBERSHIP_CHURN`: the all-tiers row and each tier's row. All years come back
   * at once, so a period change re-projects without a re-read.
   */
  public async getChurn(req: Request, query: HealthMetricsMembersChurnQuery): Promise<HealthMetricsMembersChurn> {
    const sql = `
      SELECT
        year,
        is_partial_year,
        is_all_tiers,
        membership_tier,
        tier_sort_rank,
        memberships_lost_count,
        memberships_opening_count,
        dues_lost_usd,
        value_lost_usd,
        value_lost_prior_usd,
        -- The view's revenue_churn_rate is now net of upgrades; the headline is the share of dues that did not renew.
        -- Derived here until MEMBERSHIP_CHURN carries the column (#4048).
        IFF(opening_arr_usd > 0, dues_lost_usd / opening_arr_usd * 100, NULL) AS revenue_not_renewed_rate,
        tier_churn_rate,
        share_of_loss_pct,
        logo_churn_rate
      FROM ${MEMBERSHIP_CHURN_VIEW}
      WHERE foundation_slug = ?
        AND year IS NOT NULL
      ORDER BY year DESC, is_all_tiers DESC NULLS LAST, tier_sort_rank ASC NULLS LAST, membership_tier ASC NULLS LAST
      LIMIT ${HEALTH_METRICS_MEMBERS_CHURN_ROW_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<ChurnRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: MEMBERSHIP_CHURN_VIEW,
      operation: 'get_members_churn',
      clientMessage: 'Membership churn is unavailable right now.',
    });

    let rows = result.rows;
    if (rows.length > HEALTH_METRICS_MEMBERS_CHURN_ROW_CAP) {
      logger.warning(req, 'get_members_churn', 'Membership churn rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_MEMBERS_CHURN_ROW_CAP,
      });
      rows = capWholeYears(rows, HEALTH_METRICS_MEMBERS_CHURN_ROW_CAP);
    }

    return {
      years: rows.filter((row) => row.IS_ALL_TIERS === true).flatMap(mapChurnYear),
      tiers: rows.filter((row) => row.IS_ALL_TIERS === false).flatMap(mapChurnTier),
    };
  }

  /**
   * One page of the memberships lost in a year, non-renewals and downgrades, highest revenue lost first or in a column
   * the reader picked. Each row takes its lapse and last engagement from the same organization's movement row.
   */
  public async getChurnDepartures(req: Request, query: HealthMetricsMembersChurnDeparturesQuery): Promise<HealthMetricsMembersChurnDepartures> {
    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_MAX_PAGE_SIZE, HEALTH_METRICS_MEMBERS_CHURN_DEPARTURES_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);
    // A column the reader picked, over every page; with none, the view's rank. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, churnDepartureSortColumns(), 'revenue_lost_sort_rank ASC NULLS LAST, churn_key ASC');

    // `pageSize`/`offset` are clamped above, never taken raw from the request, so interpolating them is safe.
    const sql = `
      WITH movements AS (
        SELECT account_id, movement_type, COALESCE(lapsed_date, movement_date) AS lapsed_date, last_engaged_date
        FROM ${MEMBERSHIP_MOVEMENT_DETAIL_VIEW}
        WHERE foundation_slug = ?
          AND year = ?
          AND movement_type IN ('churned', 'downgrade')
        -- One row per organization and movement, so the join cannot multiply a lost membership; dates are therefore
        -- per organization, and two lost terms of one type share them until the churned-members view carries its own.
        QUALIFY ROW_NUMBER() OVER (PARTITION BY account_id, movement_type ORDER BY movement_date DESC NULLS LAST) = 1
      ),
      scoped AS (
        SELECT
          lost._key AS churn_key,
          lost.account_id,
          lost.account_name,
          lost.membership_tier,
          lost.revenue_lost_usd,
          lost.revenue_lost_sort_rank,
          movements.lapsed_date,
          movements.last_engaged_date
        FROM ${MEMBERSHIP_CHURNED_MEMBERS_VIEW} lost
        LEFT JOIN movements
          ON movements.account_id = lost.account_id
          AND movements.movement_type = IFF(LOWER(lost.churn_type) = 'downgrade', 'downgrade', 'churned')
        WHERE lost.foundation_slug = ?
          AND lost.year = ?
          -- Rows the mapper cannot show must not count, or the total and the page window drift apart.
          AND lost._key IS NOT NULL
          AND lost.account_id IS NOT NULL
          AND lost.account_id <> ''
      ),
      totals AS (
        SELECT COUNT(*) AS total_records
        FROM scoped
      ),
      page AS (
        SELECT
          *,
          -- Distinguishes a real page row from the totals-only row the LEFT JOIN keeps below.
          TRUE AS is_page_row,
          -- The row's place in the page's order, which the outer select keeps after the logo join.
          ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM scoped
        -- NULLS LAST pins null placement, so a pooled session's null ordering cannot drift rows between pages.
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      -- ON TRUE keeps the single totals row when the page selected nothing.
      SELECT totals.*, page.*, ${healthMetricsAccountLogoSql('logos')} AS logo_url
      FROM totals
      LEFT JOIN page ON TRUE
      ${healthMetricsAccountLogoJoinSql('logos', 'page.account_id')}
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const binds = [query.foundationSlug, query.year, query.foundationSlug, query.year];
    const result = await executeSnowflakeViewRead<ChurnDepartureRow>(this.snowflakeService, req, sql, binds, {
      view: MEMBERSHIP_CHURNED_MEMBERS_VIEW,
      operation: 'get_members_churn_departures',
      clientMessage: 'The list of departed members is unavailable right now.',
    });

    return {
      rows: result.rows.filter((row) => row.IS_PAGE_ROW === true).flatMap(mapChurnDeparture),
      totalRecords: Number(result.rows[0]?.TOTAL_RECORDS ?? 0),
    };
  }

  private async getTierYears(req: Request, query: HealthMetricsMembersTiersQuery): Promise<HealthMetricsMembersTierYear[]> {
    const sql = `
      SELECT
        year,
        membership_tier,
        tier_sort_rank,
        member_count,
        tier_revenue_usd
      FROM ${MEMBERSHIP_TIER_YEAR_VIEW}
      WHERE foundation_slug = ?
        AND year IS NOT NULL
        AND membership_tier IS NOT NULL
      ORDER BY year DESC, tier_sort_rank ASC NULLS LAST, membership_tier ASC
      LIMIT ${HEALTH_METRICS_MEMBERS_TIERS_ROW_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<TierYearRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: MEMBERSHIP_TIER_YEAR_VIEW,
      operation: 'get_members_tiers',
      clientMessage: 'Membership by tier is unavailable right now.',
    });

    let rows = result.rows;
    if (rows.length > HEALTH_METRICS_MEMBERS_TIERS_ROW_CAP) {
      logger.warning(req, 'get_members_tiers', 'Membership tier rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_MEMBERS_TIERS_ROW_CAP,
      });
      rows = capWholeYears(rows, HEALTH_METRICS_MEMBERS_TIERS_ROW_CAP);
    }

    return rows.map(mapTierYear).filter((row): row is HealthMetricsMembersTierYear => row !== null);
  }

  private async getBoardCohorts(
    req: Request,
    query: HealthMetricsMembersBoardAttendanceQuery
  ): Promise<Record<HealthMetricsMembersBoardCohort, HealthMetricsMembersBoardCohortSummary | null>> {
    // The suffix comes from constants, never from the request, so interpolating it is safe.
    const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range];
    const sql = `
      SELECT
        attendance_cohort,
        latest_meeting_attendance_pct_${suffix} AS latest_attendance_pct,
        latest_meeting_attended_count_${suffix} AS latest_attended_count,
        latest_meeting_invited_count_${suffix} AS latest_invited_count,
        meetings_in_range_count_${suffix} AS meetings_in_range_count,
        never_attended_count_${suffix} AS never_attended_count
      FROM ${MEMBERSHIP_BOARD_ATTENDANCE_VIEW}
      WHERE foundation_slug = ?
        AND attendance_cohort IN (${HEALTH_METRICS_MEMBERS_BOARD_COHORTS.map(() => '?').join(', ')})
    `;

    const result = await executeSnowflakeViewRead<BoardCohortRow>(
      this.snowflakeService,
      req,
      sql,
      [query.foundationSlug, ...HEALTH_METRICS_MEMBERS_BOARD_COHORTS],
      {
        view: MEMBERSHIP_BOARD_ATTENDANCE_VIEW,
        operation: 'get_members_board_attendance',
        clientMessage: 'Board attendance is unavailable right now.',
      }
    );

    const byCohort = new Map(result.rows.map((row) => [row.ATTENDANCE_COHORT, row]));
    return {
      board: mapBoardCohort(byCohort.get('board')),
      voting_members: mapBoardCohort(byCohort.get('voting_members')),
    };
  }

  private async getBoardMeetingsPage(
    req: Request,
    query: HealthMetricsMembersBoardAttendanceQuery
  ): Promise<Pick<HealthMetricsMembersBoardAttendance, 'rows' | 'totalRecords'>> {
    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_MEMBERS_BOARD_MAX_PAGE_SIZE, HEALTH_METRICS_MEMBERS_BOARD_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);
    // A column the reader picked, over every page; with none, the newest meeting first. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, boardSortColumns(query.cohort), 'meeting_date DESC NULLS LAST, meeting_and_occurrence_id ASC');

    const sql = `
      WITH scoped AS (${boardMeetingsSql(query.range)}),
      totals AS (
        SELECT COUNT(*) AS total_records FROM scoped
      ),
      page AS (
        SELECT
          scoped.*,
          TRUE AS is_page_row,
          -- The row's place in the page's order, which the outer select keeps.
          ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM scoped
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      -- ON TRUE keeps the single totals row when the page selected nothing.
      SELECT totals.*, page.*
      FROM totals
      LEFT JOIN page ON TRUE
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<BoardMeetingPageRow>(this.snowflakeService, req, sql, [query.foundationSlug, query.cohort], {
      view: MEMBERSHIP_BOARD_ATTENDANCE_BY_MEETING_VIEW,
      operation: 'get_members_board_attendance',
      clientMessage: 'Board attendance is unavailable right now.',
    });

    return {
      rows: result.rows.filter((row) => row.IS_PAGE_ROW === true).flatMap(mapBoardMeeting),
      totalRecords: Number(result.rows[0]?.TOTAL_RECORDS ?? 0),
    };
  }

  private async getBoardTrend(req: Request, query: HealthMetricsMembersBoardAttendanceQuery): Promise<HealthMetricsMembersBoardMeeting[]> {
    const sql = `
      ${boardMeetingsSql(query.range)}
      ORDER BY meeting_date DESC NULLS LAST, meeting_and_occurrence_id ASC
      LIMIT ${HEALTH_METRICS_MEMBERS_BOARD_TREND_MEETINGS}
    `;

    const result = await executeSnowflakeViewRead<BoardMeetingRow>(this.snowflakeService, req, sql, [query.foundationSlug, query.cohort], {
      view: MEMBERSHIP_BOARD_ATTENDANCE_BY_MEETING_VIEW,
      operation: 'get_members_board_attendance',
      clientMessage: 'Board attendance is unavailable right now.',
    });

    // Read newest first so the cap keeps the latest meetings, then plot them oldest first.
    return result.rows.flatMap(mapBoardMeeting).reverse();
  }

  private async getNpsAudiences(req: Request, query: HealthMetricsMembersNpsQuery): Promise<HealthMetricsMembersNpsAudience[]> {
    // The suffix comes from constants, never from the request, so interpolating it is safe.
    const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range];
    const columns = `
      TRIM(audience_type) AS audience_type,
      nps_score_${suffix} AS nps_score,
      nps_score_change_pp_${suffix} AS nps_score_change_pp,
      recipients_count_${suffix} AS recipients_count,
      responses_count_${suffix} AS responses_count,
      response_rate_pct_${suffix} AS response_rate_pct,
      promoters_count_${suffix} AS promoters_count,
      passives_count_${suffix} AS passives_count,
      detractors_count_${suffix} AS detractors_count,
      no_response_count_${suffix} AS no_response_count,
      is_sample_too_small_${suffix} AS is_sample_too_small,
      NULLIF(TRIM(last_updated_quarter_${suffix}), '') AS last_updated_quarter
    `;

    const result = await executeSnowflakeViewRead<NpsAudienceRow>(this.snowflakeService, req, npsAudiencesSql(query.range, columns), [query.foundationSlug], {
      view: MEMBERSHIP_NPS_BY_AUDIENCE_VIEW,
      operation: 'get_members_nps',
      clientMessage: 'Member satisfaction is unavailable right now.',
    });

    return result.rows.flatMap(mapNpsAudience);
  }

  private async getNpsTrend(req: Request, query: HealthMetricsMembersNpsQuery): Promise<HealthMetricsMembersNpsQuarter[]> {
    // The requested audience wins when it was surveyed in the period; otherwise the first in read order.
    const sql = `
      WITH chosen AS (
        ${npsAudiencesSql(query.range, 'TRIM(audience_type) AS audience_type', 'IFF(TRIM(audience_type) = ?, 0, 1)')}
        LIMIT 1
      )
      SELECT
        trend.quarter_start_date,
        NULLIF(TRIM(trend.quarter_label), '') AS quarter_label,
        trend.nps_score,
        trend.response_rate_pct,
        trend.is_sample_too_small
      FROM ${MEMBERSHIP_NPS_QUARTERLY_TREND_VIEW} trend
      JOIN chosen ON chosen.audience_type = TRIM(trend.audience_type)
      WHERE trend.foundation_slug = ?
        -- A wave that surveyed nobody has no rate or score to plot.
        AND trend.recipients_count > 0
        AND ${healthMetricsL2PeriodEndPredicate('trend.quarter_start_date', query.range)}
      ORDER BY trend.quarter_start_date ASC
    `;

    const result = await executeSnowflakeViewRead<NpsQuarterRow>(
      this.snowflakeService,
      req,
      sql,
      [query.foundationSlug, query.audience ?? '', query.foundationSlug],
      {
        view: MEMBERSHIP_NPS_QUARTERLY_TREND_VIEW,
        operation: 'get_members_nps',
        clientMessage: 'Member satisfaction is unavailable right now.',
      }
    );

    return result.rows.flatMap(mapNpsQuarter);
  }
}

/**
 * Audiences surveyed in the period, All, Board and Maintainers first, then the rest; binds the foundation slug, then
 * any `leadingOrder` binds. `leadingOrder` is interpolated, so pass trusted SQL only.
 */
function npsAudiencesSql(range: HealthMetricsL2Range, columns: string, leadingOrder = ''): string {
  const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range];
  // The leading names are constants, never request input, so interpolating them is safe.
  const leading = HEALTH_METRICS_MEMBERS_NPS_LEADING_AUDIENCES.map((name, index) => `WHEN '${name}' THEN ${index}`).join(' ');
  return `
    SELECT ${columns}
    FROM ${MEMBERSHIP_NPS_BY_AUDIENCE_VIEW}
    WHERE foundation_slug = ?
      AND recipients_count_${suffix} > 0
      AND NULLIF(TRIM(audience_type), '') IS NOT NULL
    ORDER BY ${leadingOrder ? `${leadingOrder}, ` : ''}CASE TRIM(audience_type) ${leading} ELSE ${HEALTH_METRICS_MEMBERS_NPS_LEADING_AUDIENCES.length} END, TRIM(audience_type) ASC
  `;
}

/** The cohort's meetings in the period; binds the foundation slug, then the cohort. */
function boardMeetingsSql(range: HealthMetricsL2Range): string {
  return `
    SELECT
      meeting_and_occurrence_id,
      NULLIF(TRIM(committee_name), '') AS committee_name,
      meeting_date,
      attended_count,
      invited_count,
      attendance_pct,
      is_latest_meeting_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]} AS is_latest_meeting
    FROM ${MEMBERSHIP_BOARD_ATTENDANCE_BY_MEETING_VIEW}
    WHERE foundation_slug = ?
      AND attendance_cohort = ?
      -- Blank ids are dropped by the mapper, so they must not count toward the total or take a page slot.
      AND NULLIF(TRIM(meeting_and_occurrence_id), '') IS NOT NULL
      -- The view has no per-row period flags, so the period is read off the meeting date.
      AND ${healthMetricsL2PeriodPredicate('meeting_date', range)}
  `;
}

function mapGrowthMonth(row: GrowthMonthRow): HealthMetricsMembersGrowthMonth | null {
  const year = toNullableNumber(row.YEAR);
  const month = toNullableNumber(row.MONTH);
  if (year === null || month === null) return null;

  return { year, month, cumulative: toNullableNumber(row.CUMULATIVE_NEW_MEMBERS) };
}

function mapTierYear(row: TierYearRow): HealthMetricsMembersTierYear | null {
  const year = toNullableNumber(row.YEAR);
  if (year === null || !row.MEMBERSHIP_TIER) return null;

  return {
    year,
    tier: row.MEMBERSHIP_TIER,
    // An unranked tier sorts after every ranked one.
    sortRank: toNullableNumber(row.TIER_SORT_RANK) ?? Number.MAX_SAFE_INTEGER,
    memberCount: toNullableNumber(row.MEMBER_COUNT),
    revenueUsd: toNullableNumber(row.TIER_REVENUE_USD),
  };
}

/**
 * Rows arrive newest year first, so the cap drops the oldest; a year the extra row shows was split goes
 * too, unless it is the only one. `rows` holds one more row than `cap`.
 */
function capWholeYears<T extends { YEAR: number | null }>(rows: T[], cap: number): T[] {
  const cutYear = rows[cap - 1].YEAR;
  const yearWasSplit = rows[cap].YEAR === cutYear;
  const capped = rows.slice(0, cap);
  return yearWasSplit && capped.some((row) => row.YEAR !== cutYear) ? capped.filter((row) => row.YEAR !== cutYear) : capped;
}

/** Each column as the cell shows it, so the server's order matches what the reader sees. */
function directorySortColumns(): Record<HealthMetricsMembersDirectorySortKey, HealthMetricsSqlSortColumn> {
  return {
    // A member with no name shows its account id, so it sorts by that.
    name: { expression: "COALESCE(NULLIF(account_name, ''), account_id)", kind: 'text' },
    // The column shows the tier but sorts by the dues the table opens in, so its arrow can reverse that order.
    membership: { expression: 'annual_dues_usd', kind: 'number' },
    renewal: { expression: 'renewal_date', kind: 'date' },
    // $0 reads "—", so it is empty.
    sponsorship: { expression: 'NULLIF(sponsorship_usd, 0)', kind: 'number' },
    // The badge's one-decimal score. A level the mapper drops reads "—", so it is empty too; the levels are constants.
    engagement: {
      expression: `IFF(engagement_level IN (${HEALTH_METRICS_MEMBERS_DIRECTORY_ENGAGEMENT_LEVELS.map((level) => `'${level}'`).join(', ')}), ROUND(engagement_score, 1), NULL)`,
      kind: 'number',
    },
  };
}

/** Each column as the cell shows it: a company with no name shows its account id, and the tier sorts by rank. */
function atRiskSortColumns(): Record<HealthMetricsMembersAtRiskSortKey, HealthMetricsSqlSortColumn> {
  return {
    company: { expression: "COALESCE(NULLIF(account_name, ''), account_id)", kind: 'text' },
    membership: { expression: 'membership_tier', kind: 'tier' },
    overdue: { expression: 'outstanding_balance_usd', kind: 'number' },
    age: { expression: 'days_overdue', kind: 'number' },
  };
}

function renewalsSortColumns(): Record<HealthMetricsMembersRenewalsSortKey, HealthMetricsSqlSortColumn> {
  return {
    company: { expression: "COALESCE(NULLIF(account_name, ''), account_id)", kind: 'text' },
    membership: { expression: 'membership_tier', kind: 'tier' },
    date: { expression: 'renewal_date', kind: 'date' },
    dues: { expression: 'dues_usd', kind: 'number' },
  };
}

/**
 * Each meetings column as its cell shows it: the name with the cohort's fallback, the date, and attendance as the shown
 * percent (whole from 1%, one decimal under it). The fallback is a constant, never request input.
 */
function boardSortColumns(cohort: HealthMetricsMembersBoardCohort): Record<HealthMetricsMembersBoardSortKey, HealthMetricsSqlSortColumn> {
  const fallback = HEALTH_METRICS_MEMBERS_BOARD_MEETING_FALLBACKS[cohort];
  const shown = 'LEAST(GREATEST(attendance_pct * 100, 0), 100)';
  return {
    meeting: { expression: fallback === null ? 'committee_name' : `COALESCE(committee_name, '${fallback}')`, kind: 'text' },
    date: { expression: 'meeting_date', kind: 'date' },
    attendance: { expression: `IFF(${shown} > 0 AND ${shown} < 1, LEAST(1, GREATEST(0.1, ROUND(${shown}, 1))), ROUND(${shown}))`, kind: 'number' },
  };
}

/** Each Members lost column as its cell shows it; the tier sorts by rank. */
function churnDepartureSortColumns(): Record<HealthMetricsMembersChurnDeparturesSortKey, HealthMetricsSqlSortColumn> {
  return {
    company: { expression: "COALESCE(NULLIF(account_name, ''), account_id)", kind: 'text' },
    membership: { expression: 'membership_tier', kind: 'tier' },
    dues: { expression: 'revenue_lost_usd', kind: 'number' },
    lapsed: { expression: 'lapsed_date', kind: 'date' },
    engaged: { expression: 'last_engaged_date', kind: 'date' },
  };
}

function mapDirectoryMember(row: DirectoryRow): HealthMetricsMembersDirectoryMember[] {
  if (!row.ACCOUNT_ID) return [];

  return [
    {
      accountId: row.ACCOUNT_ID,
      accountName: row.ACCOUNT_NAME || row.ACCOUNT_ID,
      logoUrl: row.LOGO_URL ?? '',
      membershipTier: row.MEMBERSHIP_TIER || null,
      annualDuesUsd: toNullableNumber(row.ANNUAL_DUES_USD),
      engagementLevel:
        row.ENGAGEMENT_LEVEL && ENGAGEMENT_LEVELS.has(row.ENGAGEMENT_LEVEL) ? (row.ENGAGEMENT_LEVEL as HealthMetricsMembersEngagementLevel) : null,
      engagementScore: toNullableNumber(row.ENGAGEMENT_SCORE),
      npsCategory: row.NPS_CATEGORY && NPS_CATEGORIES.has(row.NPS_CATEGORY) ? (row.NPS_CATEGORY as HealthMetricsMembersNpsCategory) : null,
      npsScore: toNullableNumber(row.NPS_SCORE),
      isAtRisk: row.IS_AT_RISK === true,
      renewalDate: toIsoDate(row.RENEWAL_DATE),
      renewalDuesUsd: toNullableNumber(row.RENEWAL_DUES_USD),
      lastEngagedDate: toIsoDate(row.LAST_ENGAGED_DATE),
      contributionCount: toNullableNumber(row.CONTRIBUTION_COUNT),
      sponsorshipUsd: toNullableNumber(row.SPONSORSHIP_USD),
      trainingEnrollmentCount: toNullableNumber(row.TRAINING_ENROLLMENT_COUNT),
      eventRegistrationCount: toNullableNumber(row.EVENT_REGISTRATION_COUNT),
    },
  ];
}

function mapAtRiskMember(row: AtRiskRow): HealthMetricsMembersAtRiskMember[] {
  if (!row.ACCOUNT_ID) return [];

  return [
    {
      accountId: row.ACCOUNT_ID,
      accountName: row.ACCOUNT_NAME || row.ACCOUNT_ID,
      logoUrl: row.LOGO_URL ?? '',
      membershipTier: row.MEMBERSHIP_TIER || null,
      outstandingBalanceUsd: toNullableNumber(row.OUTSTANDING_BALANCE_USD),
      daysOverdue: toNullableNumber(row.DAYS_OVERDUE),
      lastEngagedDate: toIsoDate(row.LAST_ENGAGED_DATE),
      churnRisk: row.CHURN_RISK && CHURN_RISKS.has(row.CHURN_RISK) ? (row.CHURN_RISK as HealthMetricsMembersChurnRisk) : null,
      agingBucket: row.AGING_BUCKET && AT_RISK_BUCKETS.has(row.AGING_BUCKET) ? (row.AGING_BUCKET as HealthMetricsMembersAtRiskBucket) : null,
    },
  ];
}

function mapRenewal(row: RenewalRow): HealthMetricsMembersRenewal[] {
  if (!row.ACCOUNT_ID) return [];

  return [
    {
      accountId: row.ACCOUNT_ID,
      accountName: row.ACCOUNT_NAME || row.ACCOUNT_ID,
      logoUrl: row.LOGO_URL ?? '',
      membershipTier: row.MEMBERSHIP_TIER || null,
      renewalDate: toIsoDate(row.RENEWAL_DATE),
      duesUsd: toNullableNumber(row.DUES_USD),
    },
  ];
}

function mapBoardCohort(row: BoardCohortRow | undefined): HealthMetricsMembersBoardCohortSummary | null {
  if (!row) return null;

  return {
    latestAttendancePct: toNullableNumber(row.LATEST_ATTENDANCE_PCT),
    latestAttendedCount: toNullableNumber(row.LATEST_ATTENDED_COUNT),
    latestInvitedCount: toNullableNumber(row.LATEST_INVITED_COUNT),
    meetingsInRangeCount: toNullableNumber(row.MEETINGS_IN_RANGE_COUNT),
    neverAttendedCount: toNullableNumber(row.NEVER_ATTENDED_COUNT),
  };
}

function mapBoardMeeting(row: BoardMeetingRow): HealthMetricsMembersBoardMeeting[] {
  if (!row.MEETING_AND_OCCURRENCE_ID?.trim()) return [];

  return [
    {
      meetingId: row.MEETING_AND_OCCURRENCE_ID,
      committeeName: row.COMMITTEE_NAME || null,
      meetingDate: toIsoDate(row.MEETING_DATE),
      attendedCount: toNullableNumber(row.ATTENDED_COUNT),
      invitedCount: toNullableNumber(row.INVITED_COUNT),
      attendancePct: toNullableNumber(row.ATTENDANCE_PCT),
      isLatestMeeting: row.IS_LATEST_MEETING === true,
    },
  ];
}

function mapNpsAudience(row: NpsAudienceRow): HealthMetricsMembersNpsAudience[] {
  // Trimmed in SQL, as every read that resolves an audience compares it, so the id round-trips unchanged.
  const audience = row.AUDIENCE_TYPE;
  if (!audience?.trim()) return [];

  // A flagged sample keeps its score; the flag rides along so the section marks it as low confidence.
  return [
    {
      audience,
      npsScore: toNullableNumber(row.NPS_SCORE),
      scoreChangePp: toNullableNumber(row.NPS_SCORE_CHANGE_PP),
      recipientsCount: toNullableNumber(row.RECIPIENTS_COUNT),
      responsesCount: toNullableNumber(row.RESPONSES_COUNT),
      responseRatePct: toNullableNumber(row.RESPONSE_RATE_PCT),
      promotersCount: toNullableNumber(row.PROMOTERS_COUNT),
      passivesCount: toNullableNumber(row.PASSIVES_COUNT),
      detractorsCount: toNullableNumber(row.DETRACTORS_COUNT),
      noResponseCount: toNullableNumber(row.NO_RESPONSE_COUNT),
      isSampleTooSmall: row.IS_SAMPLE_TOO_SMALL === true,
      lastUpdatedQuarter: row.LAST_UPDATED_QUARTER || null,
    },
  ];
}

function mapNpsQuarter(row: NpsQuarterRow): HealthMetricsMembersNpsQuarter[] {
  const quarterStartDate = toIsoDate(row.QUARTER_START_DATE);
  if (!quarterStartDate) return [];

  return [
    {
      quarterStartDate,
      quarterLabel: row.QUARTER_LABEL || null,
      npsScore: toNullableNumber(row.NPS_SCORE),
      responseRatePct: toNullableNumber(row.RESPONSE_RATE_PCT),
      isSampleTooSmall: row.IS_SAMPLE_TOO_SMALL === true,
    },
  ];
}

function mapChurnYear(row: ChurnRow): HealthMetricsMembersChurnYear[] {
  const year = toNullableNumber(row.YEAR);
  if (year === null) return [];

  return [
    {
      year,
      isPartialYear: row.IS_PARTIAL_YEAR === true,
      lostCount: toNullableNumber(row.MEMBERSHIPS_LOST_COUNT),
      openingCount: toNullableNumber(row.MEMBERSHIPS_OPENING_COUNT),
      duesLostUsd: toNullableNumber(row.DUES_LOST_USD),
      valueLostUsd: toNullableNumber(row.VALUE_LOST_USD),
      valueLostPriorUsd: toNullableNumber(row.VALUE_LOST_PRIOR_USD),
      revenueNotRenewedRate: toNullableNumber(row.REVENUE_NOT_RENEWED_RATE),
      logoChurnRate: toNullableNumber(row.LOGO_CHURN_RATE),
    },
  ];
}

function mapChurnTier(row: ChurnRow): HealthMetricsMembersChurnTier[] {
  const year = toNullableNumber(row.YEAR);
  if (year === null || !row.MEMBERSHIP_TIER) return [];

  return [
    {
      year,
      tier: row.MEMBERSHIP_TIER,
      // An unranked tier sorts after every ranked one.
      tierSortRank: toNullableNumber(row.TIER_SORT_RANK) ?? Number.MAX_SAFE_INTEGER,
      lostCount: toNullableNumber(row.MEMBERSHIPS_LOST_COUNT),
      churnRate: toNullableNumber(row.TIER_CHURN_RATE),
      duesLostUsd: toNullableNumber(row.DUES_LOST_USD),
      shareOfLossPct: toNullableNumber(row.SHARE_OF_LOSS_PCT),
    },
  ];
}

function mapChurnDeparture(row: ChurnDepartureRow): HealthMetricsMembersChurnDeparture[] {
  if (!row.CHURN_KEY || !row.ACCOUNT_ID) return [];

  return [
    {
      key: row.CHURN_KEY,
      accountId: row.ACCOUNT_ID,
      accountName: row.ACCOUNT_NAME || row.ACCOUNT_ID,
      logoUrl: row.LOGO_URL ?? '',
      membershipTier: row.MEMBERSHIP_TIER || null,
      duesLostUsd: toNullableNumber(row.REVENUE_LOST_USD),
      lapsedDate: toIsoDate(row.LAPSED_DATE),
      lastEngagedDate: toIsoDate(row.LAST_ENGAGED_DATE),
    },
  ];
}

function toNullableNumber(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

/** A sum with any unset part is itself unset, so a partial total never reads as the whole. */
function sumMeasured(values: (number | null)[]): number | null {
  return values.some((value) => value === null) ? null : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}
