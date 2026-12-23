// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_COHORT,
  HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_TREND_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_GROUP_ATTENDANCE_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_FILTERS,
  HEALTH_METRICS_ENGAGEMENT_GROUP_PAGE_SIZE,
  HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_LABELS,
  HEALTH_METRICS_ENGAGEMENT_LOW_ATTENDANCE_THRESHOLD,
  HEALTH_METRICS_ENGAGEMENT_MEETING_PARTICIPATION_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_MIN_MEETINGS_FOR_RATE,
  HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_RECIPIENTS_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_ORG_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_GOVERNANCE_GROUPS,
  HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_GROUP_ORDER,
  HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_LEVELS,
  HEALTH_METRICS_ENGAGEMENT_RANGES,
  HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_REPRESENTATIVES_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP,
  HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX,
  HEALTH_METRICS_NEWSLETTER_VIEWS,
} from '@lfx-one/shared/constants';
import type {
  HealthMetricsEngagementAttendanceMonth,
  HealthMetricsEngagementAttendanceMonthRow,
  HealthMetricsEngagementAttendanceTrend,
  HealthMetricsEngagementAttendanceTrendQuery,
  HealthMetricsEngagementGroupAttendance,
  HealthMetricsEngagementGroupPeriod,
  HealthMetricsEngagementGroupQuery,
  HealthMetricsEngagementGroupRow,
  HealthMetricsEngagementGroupSortKey,
  HealthMetricsEngagementMeetingParticipation,
  HealthMetricsEngagementNewsletter,
  HealthMetricsEngagementNewsletterPerformance,
  HealthMetricsEngagementNewsletterPeriod,
  HealthMetricsEngagementNewsletterQuery,
  HealthMetricsEngagementNewsletterRecipients,
  HealthMetricsEngagementNonMemberParticipation,
  HealthMetricsEngagementNonMemberPeriod,
  HealthMetricsEngagementNonMemberPeriodCounts,
  HealthMetricsEngagementNonMemberQuery,
  HealthMetricsEngagementNonMemberRow,
  HealthMetricsEngagementOrgCounts,
  HealthMetricsEngagementOrgParticipation,
  HealthMetricsEngagementOrgPeriod,
  HealthMetricsEngagementOrgQuery,
  HealthMetricsEngagementOrgRow,
  HealthMetricsEngagementParticipationPeriod,
  HealthMetricsEngagementParticipationQuery,
  HealthMetricsEngagementParticipationRow,
  HealthMetricsEngagementRecipient,
  HealthMetricsEngagementRecipientQuery,
  HealthMetricsEngagementRepPeriod,
  HealthMetricsEngagementRepPeriodCounts,
  HealthMetricsEngagementRepQuery,
  HealthMetricsEngagementRepresentatives,
  HealthMetricsEngagementRepRow,
  HealthMetricsSqlSortColumn,
} from '@lfx-one/shared/interfaces';

import { isHealthMetricsL2Range } from '../helpers/health-metrics-l2.helper';
import { healthMetricsAccountLogoJoinSql, healthMetricsAccountLogoSql } from '../helpers/health-metrics-logo.helper';
import { buildHealthMetricsSortOrderBy } from '../helpers/health-metrics-sort.helper';
import { executeSnowflakeViewRead } from '../helpers/snowflake-view-read.helper';
import { clampInteger } from '../helpers/validation.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

import type { Request } from 'express';
import type { Bind } from 'snowflake-sdk';

const ATTENDANCE_MONTHLY_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ATTENDANCE_MONTHLY';
const GROUP_ATTENDANCE_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_GROUP_ATTENDANCE';
const MEETING_PARTICIPATION_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_MEETING_PARTICIPATION';
const ORG_PARTICIPATION_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ORG_PARTICIPATION';
const NON_MEMBER_PARTICIPATION_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_NON_MEMBER_PARTICIPATION';
const REPRESENTATIVES_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_REPRESENTATIVES';

/** The summary's per-period columns this section reads, each suffixed by period. */
const NEWSLETTER_SUMMARY_COLUMNS = [
  'subscribers_count',
  'subscribers_growth_pct',
  'subscribers_growth_baseline_date',
  'newsletters_sent_count',
  'avg_open_rate',
  'avg_click_rate',
  'avg_click_to_open_rate',
  'avg_delivery_rate',
] as const;

/** The ranges this view has columns for — `COMPLETED_YEAR_4` is not one of them. */
type SupportedEngagementRange = (typeof HEALTH_METRICS_ENGAGEMENT_RANGES)[number];

/**
 * The period each range is compared against. Every delta is derived from these columns rather than
 * the view's own `*_CHANGE_*` columns: those exist only for YTD, and deriving keeps the delta in
 * the same unit as the value it came from. `COMPLETED_YEAR_3` has no prior period in the view.
 */
const RANGE_PRIOR_COLUMN_SUFFIX: Partial<Record<SupportedEngagementRange, string>> = {
  YTD: 'prev_ytd',
  COMPLETED_YEAR: 'prev_completed_year',
  COMPLETED_YEAR_2: '3rd_last_completed_year',
};

/**
 * The optional project scope on views that denormalize an all-projects roll-up row (the page no longer sends one):
 * a null slug reads the roll-up, since summing per-project rows would double-count shared meetings and people.
 */
const PROJECT_SCOPE_PREDICATE = '((? IS NULL AND is_all_projects = TRUE) OR project_slug = ?)';

/** True when this service can serve the range — the controller uses it to validate before binding. */
export function isSupportedEngagementRange(range: string): range is SupportedEngagementRange {
  return isHealthMetricsL2Range(range);
}

interface GroupAttendanceRow {
  COMMITTEE_ID: string | null;
  COMMITTEE_NAME: string | null;
  PROJECT_ID: string | null;
  PROJECT_SLUG: string | null;
  PROJECT_NAME: string | null;
  GROUP_TYPE_LABEL: string | null;
  MEETING_TYPE_GROUP: string | null;
  LAST_MET_DATE: Date | string | null;
  SCOPE_GROUPS: number | null;
  TOTAL_RECORDS: number | null;
  DORMANT_GROUPS: number | null;
  LOW_ATTENDANCE_GROUPS: number | null;
  IS_PAGE_ROW: boolean | null;
  [periodColumn: string]: unknown;
}

/** Identifies one capped read: where it cuts, and the two log lines it writes. */
interface CapContext {
  cap: number;
  operation: string;
  subject: string;
  noun: string;
  foundationSlug: string;
}

interface OrgParticipationRow {
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  MEMBERSHIP_TIER: string | null;
  IS_MEMBER: boolean | null;
  LAST_ENGAGED_DATE: Date | string | null;
  DAYS_SINCE_LAST_ENGAGED: number | null;
  IS_LAPSED_180D: boolean | null;
  LOGO_URL: string | null;
  SCOPE_ORGS_COUNT: number | null;
  SCOPE_LAPSED_ORGS_COUNT: number | null;
  [periodColumn: string]: unknown;
}

interface NonMemberParticipationRow {
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  LOGO_URL: string | null;
  [periodColumn: string]: unknown;
}

interface RepresentativesRow {
  REP_KEY: string | null;
  PERSON_DISPLAY_NAME: string | null;
  IS_IDENTITY_UNRESOLVED: boolean | null;
  ACCOUNT_NAME: string | null;
  PERSON_JOB_TITLE: string | null;
  COMMITTEE_NAME: string | null;
  LAST_ATTENDED_DATE: Date | string | null;
  [periodColumn: string]: unknown;
}

interface NewsletterRow {
  NEWSLETTER_KEY: string | null;
  NEWSLETTER_NAME: string | null;
  SENT_DATE: Date | string | null;
  HAS_ENGAGEMENT_DATA: boolean | null;
  [figureColumn: string]: unknown;
}

interface NewsletterRecipientRow {
  NEWSLETTER_KEY: string | null;
  NEWSLETTER_NAME: string | null;
  SENT_AT: string | null;
  ENGAGEMENT_RANK: number | string | null;
  RECIPIENT_NAME: string | null;
  ORGANIZATION_NAME: string | null;
  DELIVERY_STATUS: string | null;
  ENGAGEMENT_SEGMENT: string | null;
  IS_CLICKED: boolean | null;
  OPEN_COUNT: number | string | null;
  LAST_OPENED_AT: string | null;
  CLICK_COUNT: number | string | null;
  LAST_CLICKED_AT: string | null;
}

interface MeetingParticipationRow {
  MEETING_TYPE_LEVEL: string | null;
  MEETING_TYPE_GROUP: string | null;
  MEETING_TYPE_LABEL: string | null;
  TOTAL_GROUPS_COUNT: number | null;
  [periodColumn: string]: unknown;
}

export class HealthMetricsEngagementService {
  private readonly snowflakeService: SnowflakeService;

  public constructor() {
    this.snowflakeService = SnowflakeService.getInstance();
  }

  /**
   * One page of Group attendance. The view precomputes `SORT_RANK_<period>` (dormant first, then
   * ascending attendance), so the product's ranking is applied in SQL and survives pagination —
   * sorting a single page client-side would rank only that page.
   */
  public async getGroupAttendance(req: Request, query: HealthMetricsEngagementGroupQuery): Promise<HealthMetricsEngagementGroupAttendance> {
    if (!isSupportedEngagementRange(query.range)) {
      return HEALTH_METRICS_ENGAGEMENT_GROUP_ATTENDANCE_UNMEASURED;
    }

    const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range];

    const binds: Bind[] = [query.foundationSlug];

    let projectPredicate = '';
    if (query.projectSlug) {
      projectPredicate = 'AND project_slug = ?';
      binds.push(query.projectSlug);
    }

    // The sub-nav's "below 50%": not dormant and rated, so a "No data" row never counts. A null
    // dormancy flag reads as not dormant, as `mapGroupPeriod` does; bound here, in SQL order.
    // Compared on the whole percent the bars show, so a group reading "50%" is never counted below it.
    const lowAttendanceColumn = `COUNT_IF(NOT COALESCE(is_dormant_${suffix}, FALSE) AND ROUND(attendance_pct_${suffix} * 100) < ? AND meetings_count_${suffix} >= ?) AS low_attendance_groups`;
    binds.push(Math.round(HEALTH_METRICS_ENGAGEMENT_LOW_ATTENDANCE_THRESHOLD * 100), HEALTH_METRICS_ENGAGEMENT_MIN_MEETINGS_FOR_RATE);

    // The per-type counts and the header stay on the whole scope, so the type cut applies to the page
    // and its paginator total only; each type's labels are bound where they are counted.
    const typeChips = HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_FILTERS.flatMap(({ key }) => {
      const labels = HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_LABELS[key];
      return labels?.length ? [{ key, labels }] : [];
    });
    const typeCountColumns = typeChips.flatMap(({ labels }, index) => {
      const inList = `group_type_label IN (${labels.map(() => '?').join(', ')})`;
      binds.push(...labels, ...labels);
      return [`COUNT_IF(${inList}) AS type_groups_${index}`, `COUNT_IF(${inList} AND is_dormant_${suffix}) AS type_dormant_groups_${index}`];
    });

    const typeLabels = HEALTH_METRICS_ENGAGEMENT_GROUP_TYPE_LABELS[query.groupType];
    const typeCondition = typeLabels?.length ? `group_type_label IN (${typeLabels.map(() => '?').join(', ')})` : null;
    // Bound twice in SQL order: the paginator total in `totals`, then the page's own cut.
    if (typeLabels?.length) binds.push(...typeLabels, ...typeLabels);
    const typePredicate = typeCondition ? `WHERE ${typeCondition}` : '';
    const totalsColumns = [
      'COUNT(*) AS scope_groups',
      // The view's own dormancy flag. Prefer new metric definitions in dbt; the "below 50%" count below is
      // an app-side exception, kept here so its threshold stays in step with the rate tone.
      `COUNT_IF(is_dormant_${suffix}) AS dormant_groups`,
      lowAttendanceColumn,
      ...typeCountColumns,
      `${typeCondition ? `COUNT_IF(${typeCondition})` : 'COUNT(*)'} AS total_records`,
    ];

    // The reader's column first, over every page; with none, the view's rank. Only these trusted expressions reach the SQL.
    const sortColumns: Record<HealthMetricsEngagementGroupSortKey, HealthMetricsSqlSortColumn> = {
      group: { expression: 'committee_name', kind: 'text' },
      // A group that held no meetings reads "—", so it sorts as empty.
      meetings: { expression: `NULLIF(meetings_count_${suffix}, 0)`, kind: 'number' },
      last: { expression: 'last_met_date', kind: 'date' },
      // Dormant sorts below every rate; a group with too few meetings to rate reads "—", so it is empty.
      attendance: {
        expression: `CASE WHEN COALESCE(is_dormant_${suffix}, FALSE) THEN -1 WHEN meetings_count_${suffix} >= ${HEALTH_METRICS_ENGAGEMENT_MIN_MEETINGS_FOR_RATE} THEN attendance_pct_${suffix} END`,
        kind: 'number',
      },
    };
    const orderBy = buildHealthMetricsSortOrderBy(
      query.sort,
      sortColumns,
      `sort_rank_${suffix} ASC NULLS LAST, committee_name ASC NULLS LAST, committee_id ASC NULLS LAST, project_slug ASC NULLS LAST, group_type_label ASC NULLS LAST`
    );

    const size = clampInteger(query.size, 1, 100, HEALTH_METRICS_ENGAGEMENT_GROUP_PAGE_SIZE);
    const offset = (clampInteger(query.page, 1, 10_000, 1) - 1) * size;
    const periodColumns = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => periodSelectList(HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range])).join(',\n        ');

    // The totals are a separate aggregate joined onto the page, not a window over it: read as
    // `COUNT(*) OVER()` off the first row they vanish whenever the page is empty, so an out-of-range
    // page would report a foundation with zero groups and collapse the table into its empty state.
    // Each committee row belongs to exactly one project, so all-projects scope drops the project
    // predicate rather than selecting a denormalized roll-up row — this view has no `is_all_projects`.
    const sql = `
      WITH scoped AS (
        SELECT *
        FROM ${GROUP_ATTENDANCE_VIEW}
        WHERE foundation_slug = ?
          ${projectPredicate}
      ),
      totals AS (
        SELECT
          ${totalsColumns.join(',\n          ')}
        FROM scoped
      ),
      page AS (
        SELECT
          committee_id,
          committee_name,
          project_id,
          project_slug,
          project_name,
          last_met_date,
          group_type_label,
          meeting_type_group,
          ${periodColumns},
          sort_rank_${suffix} AS sort_rank,
          -- The row's place in the page's order, which the outer select keeps after the join.
          ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position,
          -- Distinguishes a real page row from the totals-only row the LEFT JOIN keeps below.
          -- committee_id cannot serve: it is nullable, so a null-id group would be dropped silently.
          TRUE AS is_page_row
        FROM scoped
        ${typePredicate}
        -- The trailing keys narrow the tie so paging rarely repeats or skips a same-named group.
        -- None of them is guaranteed unique — committee_id is nullable — so identical rows under a
        -- null id still tie; a hard guarantee needs a non-null row key on the view itself.
        -- Every key is nullable, and NULLS LAST pins their placement: the session's
        -- DEFAULT_NULL_ORDERING would otherwise let a pooled connection drift a null between pages.
        ORDER BY ${orderBy}
        LIMIT ${size} OFFSET ${offset}
      )
      -- ON TRUE keeps the single totals row when the page selected nothing.
      SELECT totals.*, page.*
      FROM totals
      LEFT JOIN page ON TRUE
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<GroupAttendanceRow>(this.snowflakeService, req, sql, binds, {
      view: GROUP_ATTENDANCE_VIEW,
      operation: 'get_engagement_group_attendance',
      clientMessage: 'Group attendance is unavailable right now.',
    });

    logger.debug(req, 'get_engagement_group_attendance', 'Fetched group attendance page', {
      foundation_slug: query.foundationSlug,
      project_slug: query.projectSlug,
      group_type: query.groupType,
      range: query.range,
      row_count: result.rows.length,
    });

    const first = result.rows[0];
    // A page past the end still returns one row — the totals, with every page column null.
    const pageRows = result.rows.filter((row) => row.IS_PAGE_ROW === true);
    const scopeGroups = Number(first?.SCOPE_GROUPS ?? 0);

    // A foundation with no groups gets its own empty state and null counts, not "0 groups"; a project
    // or a chip with zero matches keeps its counts so the narrower empty state can show.
    if (!query.projectSlug && scopeGroups === 0) {
      return { ...HEALTH_METRICS_ENGAGEMENT_GROUP_ATTENDANCE_UNMEASURED, rows: pageRows.map(mapGroupRow) };
    }

    return {
      rows: pageRows.map(mapGroupRow),
      totalRecords: Number(first?.TOTAL_RECORDS ?? 0),
      counts: { groups: scopeGroups, dormantGroups: Number(first?.DORMANT_GROUPS ?? 0), lowAttendanceGroups: Number(first?.LOW_ATTENDANCE_GROUPS ?? 0) },
      typeCounts: [
        { groupType: 'all', groups: scopeGroups, dormantGroups: Number(first?.DORMANT_GROUPS ?? 0) },
        ...typeChips.map(({ key }, index) => ({
          groupType: key,
          groups: Number(first?.[`TYPE_GROUPS_${index}`] ?? 0),
          dormantGroups: Number(first?.[`TYPE_DORMANT_GROUPS_${index}`] ?? 0),
        })),
      ],
    };
  }

  /**
   * The hero's roll-up and the meeting-type table in one read. The view carries both as rows of the
   * same shape, distinguished by `meeting_type_level`, so splitting them client-side costs nothing
   * and a second round trip would only re-read the same grain.
   */
  public async getMeetingParticipation(req: Request, query: HealthMetricsEngagementParticipationQuery): Promise<HealthMetricsEngagementMeetingParticipation> {
    if (!isSupportedEngagementRange(query.range)) {
      return HEALTH_METRICS_ENGAGEMENT_MEETING_PARTICIPATION_UNMEASURED;
    }

    const periodColumns = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => participationSelectList(HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range])).join(
      ',\n        '
    );
    const levels = HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_LEVELS;

    const sql = `
      SELECT
        meeting_type_level,
        meeting_type_group,
        meeting_type_label,
        total_groups_count,
        ${periodColumns},
        attendance_pct_prev_ytd,
        meetings_held_count_prev_ytd
      FROM ${MEETING_PARTICIPATION_VIEW}
      WHERE foundation_slug = ?
        AND ${PROJECT_SCOPE_PREDICATE}
        AND attendance_cohort = ?
        AND meeting_type_level IN (${levels.map(() => '?').join(', ')})
      ORDER BY meeting_type_level ASC, meeting_type_group ASC
    `;

    const result = await executeSnowflakeViewRead<MeetingParticipationRow>(
      this.snowflakeService,
      req,
      sql,
      [query.foundationSlug, query.projectSlug ?? null, query.projectSlug ?? null, HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_COHORT, ...levels],
      {
        view: MEETING_PARTICIPATION_VIEW,
        operation: 'get_engagement_meeting_participation',
        clientMessage: 'Meeting participation is unavailable right now.',
      }
    );

    logger.debug(req, 'get_engagement_meeting_participation', 'Fetched meeting participation', {
      foundation_slug: query.foundationSlug,
      project_slug: query.projectSlug,
      range: query.range,
      row_count: result.rows.length,
    });

    const total = result.rows.find((row) => row.MEETING_TYPE_LEVEL === 'all');
    const groups = result.rows.filter((row) => row.MEETING_TYPE_LEVEL === 'group');

    return {
      total: total ? mapParticipationRow(total) : null,
      rows: groups.map(mapParticipationRow).sort((a, b) => participationOrder(a.group) - participationOrder(b.group)),
    };
  }

  /**
   * Every month of all-meeting attendance the view holds, oldest first; the client cuts the selected year out of
   * it. The view zero-fills its window, so a quiet month arrives as a row with a null rate rather than a missing one.
   */
  public async getAttendanceTrend(req: Request, query: HealthMetricsEngagementAttendanceTrendQuery): Promise<HealthMetricsEngagementAttendanceTrend> {
    const sql = `
      SELECT
        month_start_date,
        meetings_held_count,
        invited_count,
        attended_count,
        attendance_pct,
        attendance_pct_change_pp
      FROM ${ATTENDANCE_MONTHLY_VIEW}
      WHERE foundation_slug = ?
        AND ${PROJECT_SCOPE_PREDICATE}
        AND attendance_cohort = ?
      ORDER BY month_start_date ASC
    `;

    const result = await executeSnowflakeViewRead<HealthMetricsEngagementAttendanceMonthRow>(
      this.snowflakeService,
      req,
      sql,
      [query.foundationSlug, query.projectSlug ?? null, query.projectSlug ?? null, HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_COHORT],
      {
        view: ATTENDANCE_MONTHLY_VIEW,
        operation: 'get_engagement_attendance_trend',
        clientMessage: 'Attendance trend is unavailable right now.',
      }
    );

    logger.debug(req, 'get_engagement_attendance_trend', 'Fetched attendance trend', {
      foundation_slug: query.foundationSlug,
      project_slug: query.projectSlug,
      row_count: result.rows.length,
    });

    const months = result.rows.map(mapAttendanceMonth).filter((month): month is HealthMetricsEngagementAttendanceMonth => month !== null);
    return months.length > 0 ? { months } : HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_TREND_UNMEASURED;
  }

  /**
   * Every organization in one read, with all four periods on each row: search, the lapsed cut and
   * the period pill all resolve client-side, so none of them costs a request.
   */
  public async getOrgParticipation(req: Request, query: HealthMetricsEngagementOrgQuery): Promise<HealthMetricsEngagementOrgParticipation> {
    const periodColumns = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => orgSelectList(HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range])).join(',\n        ');
    // A capped read has to keep the ranked head, so the cut runs on the best rank across the
    // periods; the sentinel parks an org the view left unranked behind every ranked one.
    const bestSortRank = `LEAST(${HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => `IFNULL(sort_rank_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}, 2147483647)`).join(', ')})`;

    // The scope counts are denormalized onto every row and cover the whole scope, so they are
    // read off a row rather than counted here — a `COUNT(*)` would only ever match the row count.
    // The mapping shares `account_id`, `account_name` and `is_member`, so the view's own columns are qualified.
    // The view also publishes per-meeting-type and per-committee slices of each org; the section lists
    // each org once, so the read keeps only the row that covers every meeting type and committee.
    const sql = `
      SELECT
        v.account_id,
        v.account_name,
        v.membership_tier,
        v.is_member,
        v.last_engaged_date,
        v.days_since_last_engaged,
        v.is_lapsed_180d,
        v.scope_orgs_count,
        v.scope_lapsed_orgs_count,
        ${healthMetricsAccountLogoSql('logos')} AS logo_url,
        ${periodColumns}
      FROM ${ORG_PARTICIPATION_VIEW} v
      ${healthMetricsAccountLogoJoinSql('logos', 'v.account_id')}
      WHERE v.foundation_slug = ?
        AND ${PROJECT_SCOPE_PREDICATE}
        AND v.is_all_meeting_types = TRUE
        AND v.is_all_committees = TRUE
      ORDER BY ${bestSortRank} ASC, v.account_name ASC NULLS LAST, v.account_id ASC NULLS LAST
      LIMIT ${HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<OrgParticipationRow>(
      this.snowflakeService,
      req,
      sql,
      [query.foundationSlug, query.projectSlug ?? null, query.projectSlug ?? null],
      {
        view: ORG_PARTICIPATION_VIEW,
        operation: 'get_engagement_org_participation',
        clientMessage: 'Company participation is unavailable right now.',
      }
    );

    const rows = this.capRows(req, result.rows, {
      cap: HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP,
      operation: 'get_engagement_org_participation',
      subject: 'organization participation',
      noun: 'Organization',
      foundationSlug: query.foundationSlug,
    });

    const first = rows[0];
    if (!first) return HEALTH_METRICS_ENGAGEMENT_ORG_UNMEASURED;

    return {
      rows: rows.map(mapOrgRow),
      counts: mapOrgCounts(first),
    };
  }

  /**
   * Every non-member organization in one read, with all four periods on each row — this view has no
   * project key, so the section is foundation-scoped and the period pill resolves client-side.
   */
  public async getNonMemberParticipation(req: Request, query: HealthMetricsEngagementNonMemberQuery): Promise<HealthMetricsEngagementNonMemberParticipation> {
    const periodColumns = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => nonMemberSelectList(HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range])).join(
      ',\n        '
    );
    // A capped read has to keep the ranked head, so the cut runs on the best rank across the
    // periods; the sentinel parks an org the view left unranked behind every ranked one.
    const bestSortRank = `LEAST(${HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => `IFNULL(sort_rank_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}, 2147483647)`).join(', ')})`;

    // `scope_orgs_count_<period>` is denormalized onto every row and covers the whole scope, so it is
    // read off a row rather than counted here — the unsuffixed column is all time, not a period count.
    // The mapping shares `account_id` and `account_name`, so the view's own columns are qualified.
    const sql = `
      SELECT
        v.account_id,
        v.account_name,
        ${healthMetricsAccountLogoSql('logos')} AS logo_url,
        ${periodColumns}
      FROM ${NON_MEMBER_PARTICIPATION_VIEW} v
      ${healthMetricsAccountLogoJoinSql('logos', 'v.account_id')}
      WHERE v.foundation_slug = ?
      ORDER BY ${bestSortRank} ASC, v.account_name ASC NULLS LAST, v.account_id ASC NULLS LAST
      LIMIT ${HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<NonMemberParticipationRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: NON_MEMBER_PARTICIPATION_VIEW,
      operation: 'get_engagement_non_member_participation',
      clientMessage: 'Non-member participation is unavailable right now.',
    });

    const rows = this.capRows(req, result.rows, {
      cap: HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP,
      operation: 'get_engagement_non_member_participation',
      subject: 'non-member participation',
      noun: 'Non-member',
      foundationSlug: query.foundationSlug,
    });

    const first = rows[0];
    if (!first) return HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_UNMEASURED;

    return {
      rows: rows.map(mapNonMemberRow),
      counts: mapNonMemberCounts(first),
    };
  }

  /**
   * Every representative in one read, with all four periods on each row. The view publishes
   * project-grain rows and its own per-period flags; the read takes both as published rather than
   * regrouping, because re-deriving them here would restate metrics dbt already owns.
   */
  public async getRepresentatives(req: Request, query: HealthMetricsEngagementRepQuery): Promise<HealthMetricsEngagementRepresentatives> {
    const periodColumns = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => repSelectList(HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range])).join(',\n        ');
    // A capped read has to keep the ranked head, so the cut runs on the best rank across the
    // periods; the sentinel parks a rep the view left unranked behind every ranked one.
    const bestSortRank = `LEAST(${HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => `IFNULL(sort_rank_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}, 2147483647)`).join(', ')})`;

    // Caption counts are deduped to (person, committee) upstream while project rows are per project,
    // so a rep on one committee under two projects is two rows the scope count treats as one.
    const sql = `
      SELECT
        _key AS rep_key,
        person_display_name,
        is_identity_unresolved,
        account_name,
        person_job_title,
        committee_name,
        last_attended_date,
        ${periodColumns}
      FROM ${REPRESENTATIVES_VIEW}
      WHERE foundation_slug = ?
        AND ${PROJECT_SCOPE_PREDICATE}
      ORDER BY ${bestSortRank} ASC, person_display_name ASC NULLS LAST, committee_name ASC NULLS LAST, rep_key ASC
      LIMIT ${HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP + 1}
    `;

    const binds = [query.foundationSlug, query.projectSlug ?? null, query.projectSlug ?? null];
    const result = await executeSnowflakeViewRead<RepresentativesRow>(this.snowflakeService, req, sql, binds, {
      view: REPRESENTATIVES_VIEW,
      operation: 'get_engagement_representatives',
      clientMessage: 'Representatives are unavailable right now.',
    });

    const rows = this.capRows(req, result.rows, {
      cap: HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP,
      operation: 'get_engagement_representatives',
      subject: 'representatives',
      noun: 'Representative',
      foundationSlug: query.foundationSlug,
    });

    const first = rows[0];
    if (!first) return HEALTH_METRICS_ENGAGEMENT_REPRESENTATIVES_UNMEASURED;

    return {
      rows: rows.map(mapRepRow),
      counts: mapRepCounts(first),
    };
  }

  /**
   * Every period's newsletter summary and every newsletter the foundation sent, latest first by the view's rank; the
   * period pill picks a summary and the newsletters sent in its year client-side.
   */
  public async getNewsletterPerformance(req: Request, query: HealthMetricsEngagementNewsletterQuery): Promise<HealthMetricsEngagementNewsletterPerformance> {
    const summaryColumns = HEALTH_METRICS_ENGAGEMENT_RANGES.flatMap((range) =>
      NEWSLETTER_SUMMARY_COLUMNS.map((column) => `${column}_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]} AS ${column}_${range}`)
    );
    const summarySql = `
      SELECT
        ${summaryColumns.join(',\n        ')}
      FROM ${HEALTH_METRICS_NEWSLETTER_VIEWS.summary}
      WHERE foundation_slug = ?
      -- One row per foundation_slug, so LIMIT 1 has nothing to pick between.
      LIMIT 1
    `;
    const newslettersSql = `
      SELECT
        newsletter_key,
        newsletter_name,
        sent_date,
        has_engagement_data,
        audience_count,
        failed_count,
        unique_opens_count,
        total_opens_count,
        unique_clicks_count,
        total_clicks_count,
        open_rate,
        click_rate,
        click_to_open_rate
      FROM ${HEALTH_METRICS_NEWSLETTER_VIEWS.byNewsletter}
      WHERE foundation_slug = ?
      -- sort_rank 1 is the latest send, so a capped read keeps the newest.
      ORDER BY sort_rank ASC NULLS LAST, newsletter_key ASC
      LIMIT ${HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP + 1}
    `;
    const read = { operation: 'get_engagement_newsletter_performance', clientMessage: 'Newsletter performance is unavailable right now.' };

    const [summary, newsletters] = await Promise.all([
      executeSnowflakeViewRead<Record<string, unknown>>(this.snowflakeService, req, summarySql, [query.foundationSlug], {
        ...read,
        view: HEALTH_METRICS_NEWSLETTER_VIEWS.summary,
      }),
      executeSnowflakeViewRead<NewsletterRow>(this.snowflakeService, req, newslettersSql, [query.foundationSlug], {
        ...read,
        view: HEALTH_METRICS_NEWSLETTER_VIEWS.byNewsletter,
      }),
    ]);

    const row = summary.rows[0];
    if (!row) return HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_UNMEASURED;

    const rows = this.capRows(req, newsletters.rows, {
      cap: HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP,
      operation: 'get_engagement_newsletter_performance',
      subject: 'newsletters',
      noun: 'Newsletter',
      foundationSlug: query.foundationSlug,
    });

    return {
      measured: true,
      periods: {
        YTD: mapNewsletterPeriod(row, 'YTD'),
        COMPLETED_YEAR: mapNewsletterPeriod(row, 'COMPLETED_YEAR'),
        COMPLETED_YEAR_2: mapNewsletterPeriod(row, 'COMPLETED_YEAR_2'),
        COMPLETED_YEAR_3: mapNewsletterPeriod(row, 'COMPLETED_YEAR_3'),
      },
      newsletters: rows.map(mapNewsletter).filter((newsletter): newsletter is HealthMetricsEngagementNewsletter => newsletter !== null),
    };
  }

  /**
   * Every recipient of the foundation's latest newsletter, most engaged first. The view ranks newsletters and
   * recipients itself, so search and the segment cut resolve client-side. The recipient's email is never read.
   */
  public async getNewsletterRecipients(req: Request, query: HealthMetricsEngagementRecipientQuery): Promise<HealthMetricsEngagementNewsletterRecipients> {
    // NTZ times are stored in UTC, so they leave as UTC ISO strings rather than through the driver's local-time Date.
    const sql = `
      SELECT
        newsletter_key,
        newsletter_name,
        TO_VARCHAR(sent_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS sent_at,
        engagement_rank,
        recipient_name,
        organization_name,
        delivery_status,
        engagement_segment,
        is_clicked,
        open_count,
        TO_VARCHAR(last_opened_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_opened_at,
        click_count,
        TO_VARCHAR(last_clicked_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last_clicked_at
      FROM ${HEALTH_METRICS_NEWSLETTER_VIEWS.recipients}
      WHERE foundation_slug = ?
        AND newsletter_sort_rank = 1
      -- _key only breaks ties, so a capped read keeps the same people; it is never selected.
      ORDER BY engagement_rank ASC NULLS LAST, _key ASC
      LIMIT ${HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<NewsletterRecipientRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: HEALTH_METRICS_NEWSLETTER_VIEWS.recipients,
      operation: 'get_engagement_newsletter_recipients',
      clientMessage: 'Newsletter recipient engagement is unavailable right now.',
    });

    const rows = this.capRows(req, result.rows, {
      cap: HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP,
      operation: 'get_engagement_newsletter_recipients',
      subject: 'newsletter recipients',
      noun: 'Newsletter recipient',
      foundationSlug: query.foundationSlug,
    });

    const first = rows[0];
    const key = first?.NEWSLETTER_KEY?.trim();
    if (!first || !key) return HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_RECIPIENTS_UNMEASURED;

    return {
      newsletter: { key, name: first.NEWSLETTER_NAME?.trim() || 'Untitled newsletter', sentDate: first.SENT_AT?.slice(0, 10) ?? null },
      recipients: rows.map(mapRecipient).filter((recipient): recipient is HealthMetricsEngagementRecipient => recipient !== null),
      // Read one past the cap, so a longer list is told apart from one of exactly the cap.
      truncated: result.rows.length > HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP,
    };
  }

  /** One cap rule for every engagement read, so a new capped section cannot log or cut differently. */
  private capRows<T>(req: Request, rows: T[], context: CapContext): T[] {
    // Reading one past the cap is what separates a scope of exactly the cap from a truncated one.
    const truncated = rows.length > context.cap;
    const capped = truncated ? rows.slice(0, context.cap) : rows;

    logger.debug(req, context.operation, `Fetched ${context.subject}`, {
      foundation_slug: context.foundationSlug,
      row_count: capped.length,
    });

    // Truncating leaves the table short of the view's own scope count, so say so out loud.
    if (truncated) {
      logger.warning(req, context.operation, `${context.noun} rows hit the read cap`, {
        foundation_slug: context.foundationSlug,
        row_cap: context.cap,
      });
    }

    return capped;
  }
}

function periodSelectList(suffix: string): string {
  return ['meetings_count', 'invited_count', 'attended_count', 'attendance_pct', 'is_dormant'].map((column) => `${column}_${suffix}`).join(', ');
}

function mapGroupRow(row: GroupAttendanceRow): HealthMetricsEngagementGroupRow {
  return {
    committeeId: row.COMMITTEE_ID ?? '',
    committeeName: row.COMMITTEE_NAME ?? '',
    projectId: row.PROJECT_ID,
    projectSlug: row.PROJECT_SLUG,
    projectName: row.PROJECT_NAME,
    groupTypeLabel: row.GROUP_TYPE_LABEL,
    meetingTypeGroup: row.MEETING_TYPE_GROUP,
    lastMetDate: toIsoDate(row.LAST_MET_DATE),
    periods: HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => mapGroupPeriod(row, range)),
  };
}

function mapGroupPeriod(row: GroupAttendanceRow, range: SupportedEngagementRange): HealthMetricsEngagementGroupPeriod {
  const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase();
  const attendance = row[`ATTENDANCE_PCT_${suffix}`];

  return {
    range,
    meetingsHeld: toNullableNumber(row[`MEETINGS_COUNT_${suffix}`]),
    invitedCount: toNullableNumber(row[`INVITED_COUNT_${suffix}`]),
    attendedCount: toNullableNumber(row[`ATTENDED_COUNT_${suffix}`]),
    // A null share means nobody was invited at all, which the table renders as an em dash — keep it
    // distinct from a real 0%.
    attendancePct: attendance === null || attendance === undefined ? null : Number(attendance),
    dormant: row[`IS_DORMANT_${suffix}`] === true,
  };
}

function orgSelectList(suffix: string): string {
  return [
    'scope_meetings_held_count',
    'meetings_org_total_count',
    'meetings_invited_count',
    'meetings_attended_count',
    'attendance_pct',
    'avg_reps_per_meeting',
    'sort_rank',
  ]
    .map((column) => `${column}_${suffix}`)
    .join(', ');
}

function mapOrgRow(row: OrgParticipationRow): HealthMetricsEngagementOrgRow {
  return {
    accountId: row.ACCOUNT_ID ?? '',
    accountName: row.ACCOUNT_NAME ?? '',
    // Rendered as the view reports it: this view is not member-only, so `Non-Member` is a real tier
    // here and filtering it out would desync the view's own denormalized org count.
    membershipTier: row.MEMBERSHIP_TIER ?? '',
    isMember: row.IS_MEMBER === true,
    lastEngagedDate: toIsoDate(row.LAST_ENGAGED_DATE),
    daysSinceLastEngaged: toNullableNumber(row.DAYS_SINCE_LAST_ENGAGED),
    lapsed: row.IS_LAPSED_180D === true,
    logoUrl: row.LOGO_URL ?? '',
    periods: HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => mapOrgPeriod(row, range)),
  };
}

function mapOrgPeriod(row: OrgParticipationRow, range: SupportedEngagementRange): HealthMetricsEngagementOrgPeriod {
  const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase();

  return {
    range,
    meetingsHeld: toNullableNumber(row[`SCOPE_MEETINGS_HELD_COUNT_${suffix}`]),
    meetingsTotal: toNullableNumber(row[`MEETINGS_ORG_TOTAL_COUNT_${suffix}`]),
    invitedCount: toNullableNumber(row[`MEETINGS_INVITED_COUNT_${suffix}`]),
    attendedCount: toNullableNumber(row[`MEETINGS_ATTENDED_COUNT_${suffix}`]),
    // Null means no meeting concerned this org at all, which renders as an em dash — keep it
    // distinct from a real 0%.
    attendancePct: toNullableNumber(row[`ATTENDANCE_PCT_${suffix}`]),
    avgReps: toNullableNumber(row[`AVG_REPS_PER_MEETING_${suffix}`]),
    sortRank: toNullableNumber(row[`SORT_RANK_${suffix}`]),
  };
}

/**
 * Both counts are period-agnostic and identical on every row, so any row answers for the scope.
 * A null count over rows that exist is unmeasured — reporting 0 there would call a full table empty.
 */
function mapOrgCounts(row: OrgParticipationRow): HealthMetricsEngagementOrgCounts | null {
  const orgs = toNullableNumber(row.SCOPE_ORGS_COUNT);
  const lapsedOrgs = toNullableNumber(row.SCOPE_LAPSED_ORGS_COUNT);
  if (orgs === null || lapsedOrgs === null) return null;

  return { orgs, lapsedOrgs };
}

function nonMemberSelectList(suffix: string): string {
  return ['scope_orgs_count', 'meetings_attended_count', 'distinct_people_count', 'sort_rank'].map((column) => `${column}_${suffix}`).join(', ');
}

function mapNonMemberRow(row: NonMemberParticipationRow): HealthMetricsEngagementNonMemberRow {
  return {
    accountId: row.ACCOUNT_ID ?? '',
    accountName: row.ACCOUNT_NAME ?? '',
    logoUrl: row.LOGO_URL ?? '',
    periods: HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => mapNonMemberPeriod(row, range)),
  };
}

function mapNonMemberPeriod(row: NonMemberParticipationRow, range: SupportedEngagementRange): HealthMetricsEngagementNonMemberPeriod {
  const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase();

  return {
    range,
    meetingsAttended: toNullableNumber(row[`MEETINGS_ATTENDED_COUNT_${suffix}`]),
    distinctPeople: toNullableNumber(row[`DISTINCT_PEOPLE_COUNT_${suffix}`]),
    sortRank: toNullableNumber(row[`SORT_RANK_${suffix}`]),
  };
}

/**
 * Each period's count is identical on every row, so any row answers for the scope. A null count
 * over rows that exist is unmeasured — reporting 0 there would call a full table empty.
 */
function mapNonMemberCounts(row: NonMemberParticipationRow): HealthMetricsEngagementNonMemberPeriodCounts[] | null {
  const counts = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => ({
    range,
    orgs: toNullableNumber(row[`SCOPE_ORGS_COUNT_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase()}`]),
  }));

  if (counts.some((count) => count.orgs === null)) return null;

  return counts.map((count) => ({ range: count.range, orgs: count.orgs ?? 0 }));
}

function participationSelectList(suffix: string): string {
  return ['meetings_held_count', 'invited_count', 'attended_count', 'attendance_pct', 'active_groups_count', 'never_attended_count']
    .map((column) => `${column}_${suffix}`)
    .join(', ');
}

function mapParticipationRow(row: MeetingParticipationRow): HealthMetricsEngagementParticipationRow {
  const group = row.MEETING_TYPE_GROUP;

  return {
    level: row.MEETING_TYPE_LEVEL === 'all' ? 'all' : 'group',
    group,
    label: row.MEETING_TYPE_LABEL ?? group ?? '',
    totalGroups: toNullableNumber(row.TOTAL_GROUPS_COUNT),
    governance: group !== null && HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_GOVERNANCE_GROUPS.includes(group),
    periods: HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => mapParticipationPeriod(row, range)),
  };
}

function mapParticipationPeriod(row: MeetingParticipationRow, range: SupportedEngagementRange): HealthMetricsEngagementParticipationPeriod {
  const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase();
  const priorSuffix = RANGE_PRIOR_COLUMN_SUFFIX[range]?.toUpperCase();
  const attendance = toNullableNumber(row[`ATTENDANCE_PCT_${suffix}`]);
  const meetingsHeld = toNullableNumber(row[`MEETINGS_HELD_COUNT_${suffix}`]);
  const priorAttendance = priorSuffix ? toNullableNumber(row[`ATTENDANCE_PCT_${priorSuffix}`]) : null;
  const priorMeetings = priorSuffix ? toNullableNumber(row[`MEETINGS_HELD_COUNT_${priorSuffix}`]) : null;

  return {
    range,
    meetingsHeld,
    invitedCount: toNullableNumber(row[`INVITED_COUNT_${suffix}`]),
    attendedCount: toNullableNumber(row[`ATTENDED_COUNT_${suffix}`]),
    // A null share means nobody was invited at all, which renders as an em dash — keep it distinct
    // from a real 0%.
    attendancePct: attendance,
    activeGroups: toNullableNumber(row[`ACTIVE_GROUPS_COUNT_${suffix}`]),
    neverAttended: toNullableNumber(row[`NEVER_ATTENDED_COUNT_${suffix}`]),
    // Derived rather than read from the view's `*_CHANGE_*` columns: those cover YTD only, and
    // deriving keeps each delta in the same unit as the value it came from.
    attendanceChangePp: attendance === null || priorAttendance === null ? null : attendance - priorAttendance,
    meetingsChangePct: meetingsHeld === null || priorMeetings === null || priorMeetings === 0 ? null : (meetingsHeld - priorMeetings) / priorMeetings,
  };
}

/** Unknown groups sort after every known one rather than being dropped from the table. */
function participationOrder(group: string | null): number {
  const index = group === null ? -1 : HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_GROUP_ORDER.indexOf(group);
  return index === -1 ? HEALTH_METRICS_ENGAGEMENT_PARTICIPATION_GROUP_ORDER.length : index;
}

/**
 * One period's columns as the view publishes them. A roll-up row counts the whole foundation and
 * a project row its project, so the counts read whichever scope the row belongs to.
 */
function repSelectList(suffix: string): string {
  return [
    `meetings_invited_count_${suffix}`,
    `meetings_attended_count_${suffix}`,
    `has_never_attended_${suffix}`,
    `is_lapsed_${suffix}`,
    `sort_rank_${suffix}`,
    `IFF(is_all_projects, scope_reps_count_all_projects_${suffix}, scope_reps_count_${suffix}) AS scope_reps_count_${suffix}`,
    `IFF(is_all_projects, scope_never_attended_reps_count_all_projects_${suffix}, scope_never_attended_reps_count_${suffix}) AS scope_never_attended_reps_count_${suffix}`,
  ].join(', ');
}

function mapRepRow(row: RepresentativesRow): HealthMetricsEngagementRepRow {
  return {
    key: row.REP_KEY ?? '',
    personName: row.PERSON_DISPLAY_NAME ?? '',
    identityUnresolved: row.IS_IDENTITY_UNRESOLVED === true,
    accountName: row.ACCOUNT_NAME ?? '',
    jobTitle: row.PERSON_JOB_TITLE,
    committeeName: row.COMMITTEE_NAME ?? '',
    lastAttendedDate: toIsoDate(row.LAST_ATTENDED_DATE),
    periods: HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => mapRepPeriod(row, range)),
  };
}

function mapRepPeriod(row: RepresentativesRow, range: SupportedEngagementRange): HealthMetricsEngagementRepPeriod {
  const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase();

  return {
    range,
    meetingsInvited: toNullableNumber(row[`MEETINGS_INVITED_COUNT_${suffix}`]),
    meetingsAttended: toNullableNumber(row[`MEETINGS_ATTENDED_COUNT_${suffix}`]),
    neverAttended: row[`HAS_NEVER_ATTENDED_${suffix}`] === true,
    lapsed: row[`IS_LAPSED_${suffix}`] === true,
    sortRank: toNullableNumber(row[`SORT_RANK_${suffix}`]),
  };
}

/**
 * Unlike the org counts, this view counts its scope per period, so every period ships its own pair.
 * A null anywhere is unmeasured — reporting 0 there would call a full table empty.
 */
function mapRepCounts(row: RepresentativesRow): HealthMetricsEngagementRepPeriodCounts[] | null {
  const counts = HEALTH_METRICS_ENGAGEMENT_RANGES.map((range) => {
    const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range].toUpperCase();

    return {
      range,
      reps: toNullableNumber(row[`SCOPE_REPS_COUNT_${suffix}`]),
      neverAttendedReps: toNullableNumber(row[`SCOPE_NEVER_ATTENDED_REPS_COUNT_${suffix}`]),
    };
  });

  if (counts.some((count) => count.reps === null || count.neverAttendedReps === null)) return null;

  return counts.map((count) => ({ range: count.range, reps: count.reps ?? 0, neverAttendedReps: count.neverAttendedReps ?? 0 }));
}

/** A row without a month cannot be placed on the axis, so it is dropped rather than guessed. */
function mapAttendanceMonth(row: HealthMetricsEngagementAttendanceMonthRow): HealthMetricsEngagementAttendanceMonth | null {
  const monthStartDate = toIsoDate(row.MONTH_START_DATE);
  if (!monthStartDate) return null;

  return {
    monthStartDate,
    meetingsHeld: toNullableNumber(row.MEETINGS_HELD_COUNT),
    invited: toNullableNumber(row.INVITED_COUNT),
    attended: toNullableNumber(row.ATTENDED_COUNT),
    attendancePct: toNullableNumber(row.ATTENDANCE_PCT),
    attendanceChangePp: toNullableNumber(row.ATTENDANCE_PCT_CHANGE_PP),
  };
}

function mapNewsletterPeriod(row: Record<string, unknown>, range: SupportedEngagementRange): HealthMetricsEngagementNewsletterPeriod {
  const column = (name: (typeof NEWSLETTER_SUMMARY_COLUMNS)[number]): unknown => row[`${name}_${range}`.toUpperCase()];

  return {
    subscribers: toNullableNumber(column('subscribers_count')),
    subscribersGrowth: toNullableNumber(column('subscribers_growth_pct')),
    growthBaselineDate: toIsoDate(column('subscribers_growth_baseline_date') as Date | string | null),
    newslettersSent: toNullableNumber(column('newsletters_sent_count')),
    avgOpenRate: toNullableNumber(column('avg_open_rate')),
    avgClickRate: toNullableNumber(column('avg_click_rate')),
    avgClickToOpenRate: toNullableNumber(column('avg_click_to_open_rate')),
    avgDeliveryRate: toNullableNumber(column('avg_delivery_rate')),
  };
}

/** A row without a key cannot be told apart from another, so it is dropped; an unnamed one still shows. */
function mapNewsletter(row: NewsletterRow): HealthMetricsEngagementNewsletter | null {
  const key = row.NEWSLETTER_KEY?.trim() ?? '';
  if (!key) return null;

  return {
    key,
    name: row.NEWSLETTER_NAME?.trim() || 'Untitled newsletter',
    sentDate: toIsoDate(row.SENT_DATE),
    hasEngagementData: row.HAS_ENGAGEMENT_DATA === true,
    recipients: toNullableNumber(row['AUDIENCE_COUNT']),
    failed: toNullableNumber(row['FAILED_COUNT']),
    uniqueOpens: toNullableNumber(row['UNIQUE_OPENS_COUNT']),
    totalOpens: toNullableNumber(row['TOTAL_OPENS_COUNT']),
    uniqueClicks: toNullableNumber(row['UNIQUE_CLICKS_COUNT']),
    totalClicks: toNullableNumber(row['TOTAL_CLICKS_COUNT']),
    openRate: toNullableNumber(row['OPEN_RATE']),
    clickRate: toNullableNumber(row['CLICK_RATE']),
    clickToOpenRate: toNullableNumber(row['CLICK_TO_OPEN_RATE']),
  };
}

/** A row without a rank has no place in the order and nothing to key it by, so it is dropped. */
function mapRecipient(row: NewsletterRecipientRow): HealthMetricsEngagementRecipient | null {
  const rank = toNullableNumber(row.ENGAGEMENT_RANK);
  if (rank === null) return null;

  return {
    rank,
    name: row.RECIPIENT_NAME?.trim() || null,
    organization: row.ORGANIZATION_NAME?.trim() || null,
    deliveryStatus: row.DELIVERY_STATUS,
    segment: row.ENGAGEMENT_SEGMENT,
    clicked: row.IS_CLICKED === true,
    opens: toNullableNumber(row.OPEN_COUNT),
    lastOpenedAt: row.LAST_OPENED_AT,
    clicks: toNullableNumber(row.CLICK_COUNT),
    lastClickedAt: row.LAST_CLICKED_AT,
  };
}

function toNullableNumber(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function toIsoDate(value: Date | string | null): string | null {
  if (!value) return null;

  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}
