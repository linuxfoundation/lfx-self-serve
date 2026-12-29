// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPARED_RANGES,
  HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED,
  HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP,
  HEALTH_METRICS_EVENTS_GEOGRAPHY_CODES,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_PAST_EVENT_CAP,
  HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD,
  HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR,
  HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP,
  HEALTH_METRICS_EVENTS_REVENUE_COMPARED_RANGES,
  HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP,
  HEALTH_METRICS_EVENTS_SNAPSHOT_UNMEASURED,
  HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_SPEAKERS_COMPARED_RANGES,
  HEALTH_METRICS_EVENTS_SPEAKERS_INDIVIDUAL,
  HEALTH_METRICS_EVENTS_SPEAKERS_RECENT_PROPOSALS,
  HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS,
  HEALTH_METRICS_EVENTS_SPEAKERS_TOP_ORGANIZATIONS,
  HEALTH_METRICS_EVENTS_SPONSORSHIP_PROGRESS_RANGES,
  HEALTH_METRICS_EVENTS_VIRTUAL_PLACE_TERMS,
  HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX,
  HEALTH_METRICS_L2_RANGES,
  HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS,
  MAX_SNOWFLAKE_PAGINATION_PAGE,
} from '@lfx-one/shared/constants';
// Deep import, as across the server: the `utils` barrel loads `@angular/forms`, which throws in the Node spec runtime.
import { formatHealthMetricsCountryName } from '@lfx-one/shared/utils/health-metrics-world-map.utils';

import { isHealthMetricsL2Range } from '../helpers/health-metrics-l2.helper';
import { healthMetricsAccountLogoJoinSql, healthMetricsAccountLogoSql } from '../helpers/health-metrics-logo.helper';
import { buildHealthMetricsSortOrderBy, healthMetricsTierRankSql, healthMetricsTrimSql } from '../helpers/health-metrics-sort.helper';
import { HEALTH_METRICS_FORECAST_ROW_PER_EVENT, HEALTH_METRICS_REGISTRATION_FORECAST_VIEW } from '../helpers/health-metrics-forecast-sql.helper';
import { executeSnowflakeViewRead } from '../helpers/snowflake-view-read.helper';
import { clampInteger, escapeSqlLikePattern } from '../helpers/validation.helper';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

import type {
  HealthMetricsEventsAtAGlance,
  HealthMetricsEventsEventSponsorship,
  HealthMetricsEventsAtAGlancePeriod,
  HealthMetricsEventsAtAGlanceQuery,
  HealthMetricsEventsForecast,
  HealthMetricsEventsForecastCurve,
  HealthMetricsEventsForecastCurveQuery,
  HealthMetricsEventsForecastCurveSeries,
  HealthMetricsEventsForecastEvent,
  HealthMetricsEventsForecastQuery,
  HealthMetricsEventsGeography,
  HealthMetricsEventsGeographyCountry,
  HealthMetricsEventsGeographyPeriod,
  HealthMetricsEventsGeographyQuery,
  HealthMetricsEventsOrganization,
  HealthMetricsEventsOrganizations,
  HealthMetricsEventsOrganizationsQuery,
  HealthMetricsEventsOrganizationsSortKey,
  HealthMetricsEventsPast,
  HealthMetricsEventsPastEvent,
  HealthMetricsEventsPastPeriod,
  HealthMetricsEventsPastQuery,
  HealthMetricsEventsRegistrationsGrowth,
  HealthMetricsEventsRegistrationsGrowthQuery,
  HealthMetricsEventsRegistrationsGrowthYear,
  HealthMetricsEventsRevenue,
  HealthMetricsEventsRevenueEvent,
  HealthMetricsEventsRevenuePeriod,
  HealthMetricsEventsRevenueQuery,
  HealthMetricsEventsSnapshot,
  HealthMetricsEventsSnapshotPackage,
  HealthMetricsEventsSnapshotQuery,
  HealthMetricsEventsSnapshotWeek,
  HealthMetricsEventsSpeakerProposals,
  HealthMetricsEventsSpeakerProposalsEvent,
  HealthMetricsEventsSpeakerProposalSortKey,
  HealthMetricsEventsSpeakerProposalsQuery,
  HealthMetricsEventsSpeakers,
  HealthMetricsEventsSpeakersOrganization,
  HealthMetricsEventsSpeakersPeriod,
  HealthMetricsEventsSpeakersProposal,
  HealthMetricsEventsSpeakersQuery,
  HealthMetricsEventsSpeakersStatusGroup,
  HealthMetricsEventsSponsorship,
  HealthMetricsEventsSponsorshipPeriod,
  HealthMetricsEventsSponsorshipQuery,
  HealthMetricsL2Range,
  HealthMetricsSqlSortColumn,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

const PAST_EVENTS_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_PAST_EVENTS';
const REGISTRATION_HISTORY_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_PREDICTIONS';
const AT_A_GLANCE_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_AT_A_GLANCE';
const REGISTRATIONS_GROWTH_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS_GROWTH';
const REVENUE_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REVENUE';
const EVENTS_DIM_VIEW = 'ANALYTICS.SILVER_DIM.EVENTS';
const PROJECTS_DIM_VIEW = 'ANALYTICS.SILVER_DIM.PROJECTS';
const OVERVIEW_REVENUE_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.HEALTH_OVERVIEW_REVENUE';
const SPEAKERS_DRILLDOWN_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPEAKER_PROPOSALS_ORG_DRILLDOWN';
const SPEAKERS_LIST_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPEAKER_PROPOSALS_LIST';
const ORGANIZATIONS_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS_ORG_OVERVIEW';
const SPONSORSHIP_SUMMARY_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPONSORSHIP_SUMMARY';
const REGISTRATION_COUNTRY_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_COUNTRY';
const WEEK_OVER_WEEK_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS_WEEK_OVER_WEEK';
const SPONSORSHIPS_BY_TIER_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPONSORSHIPS_BY_TIER';
const EVENT_REGISTRATIONS_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS';
/** Each company's current membership tier; the events views carry membership but no tier. */
const MEMBERSHIP_TIER_VIEW = 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ORG_PARTICIPATION';

/**
 * The forecast view `f` holds closed events and has no end date or past flag of its own; until it does, its reads keep an
 * event until it ends through the registrations view's past flag, the one the Overview events list reads.
 */
const FORECAST_EVENT_NOT_ENDED = `EXISTS (
          SELECT 1
          FROM ${EVENT_REGISTRATIONS_VIEW} r
          WHERE r.event_id = f.event_id
            AND r.event_is_past = FALSE
        )`;

/**
 * Each event's city, location and last day, which the registrations view repeats on every project row; joined as `p` on
 * `event_id`. It reads only the foundation's events in `view`, so it binds the slug once, ahead of the outer query's own binds.
 */
function eventDetails(view: string): string {
  return `(
        SELECT
          event_id,
          MAX(NULLIF(TRIM(event_city), '')) AS event_city,
          MAX(NULLIF(TRIM(event_location), '')) AS event_location,
          MAX(event_end_date) AS event_end_date
        FROM ${EVENT_REGISTRATIONS_VIEW}
        WHERE event_id IN (SELECT event_id FROM ${view} WHERE foundation_slug = ?)
        GROUP BY event_id
      ) p`;
}

/**
 * Mirrors dbt's `health_metrics_period_filter`, which the headline totals use. The view has no
 * per-event period flags yet; once it does, read those columns and delete this.
 */
const REVENUE_PERIOD_PREDICATES: Record<HealthMetricsL2Range, string> = {
  YTD: "event_start_date >= DATE_TRUNC('YEAR', CURRENT_DATE()) AND event_start_date < CURRENT_DATE()",
  COMPLETED_YEAR: completedYearPredicate(1),
  COMPLETED_YEAR_2: completedYearPredicate(2),
  COMPLETED_YEAR_3: completedYearPredicate(3),
};

/** Revenue headline metrics, each suffixed per period; the change columns reuse them. */
const REVENUE_METRICS = ['total', 'registration', 'sponsorship'] as const;

/** At-a-glance count prefixes, each suffixed per period; the change columns reuse them. */
const AT_A_GLANCE_COUNT_PREFIXES = ['registrations', 'attendees', 'organizations', 'speakers', 'countries', 'events', 'past_events'] as const;

/** Speakers count prefixes, each suffixed per period. */
const SPEAKERS_COUNT_PREFIXES = ['proposals_submitted', 'proposals_accepted', 'proposals_in_review', 'proposals_declined', 'speakers'] as const;

/** Organization counts, each suffixed per period; any one above zero makes the organization active. */
const ORGANIZATIONS_ACTIVITY_COLUMNS = ['registrations_count', 'sponsorship_revenue', 'proposals_count', 'speakers_count', 'events_count'] as const;

/** Label for a curve row the view left without a registration type. */
const UNTYPED_FORMAT_LABEL = 'All formats';

/** True when the Events views carry columns for the range; for a controller to check before binding. */
export function isSupportedEventsRange(range: string): range is HealthMetricsL2Range {
  return isHealthMetricsL2Range(range);
}

interface ForecastEventRow {
  EVENT_ID: string | null;
  EVENT_NAME: string | null;
  EVENT_START_DATE: Date | string | null;
  EVENT_END_DATE: Date | string | null;
  FORECAST_AVG: number | null;
  FORECAST_LOW: number | null;
  FORECAST_HIGH: number | null;
  REGISTRATIONS_NOW: number | null;
  PRIOR_YEAR_SAME_POINT: number | null;
  GOAL: number | null;
  DAYS_LEFT: number | null;
  IS_NEW_EVENT: boolean | null;
  EVENT_CITY: string | null;
  EVENT_LOCATION: string | null;
}

interface RegistrationHistoryRow {
  DAYS_TO_EVENT: number | null;
  EVENT_REGISTRATION_TYPE: string | null;
  REGISTRATIONS: number | null;
  PRIOR_YEAR: number | null;
  IS_NEW_EVENT: boolean | null;
}

interface SnapshotWeekRow {
  WEEK_START_DATE: string | null;
  WEEK_END_DATE: string | null;
  REGISTRATIONS: number | null;
  REGISTRATIONS_DELTA: number | null;
  REGISTRATION_REVENUE_USD: number | null;
  REGISTRATION_REVENUE_DELTA_USD: number | null;
  IN_7D: boolean | null;
  IN_30D: boolean | null;
  IN_90D: boolean | null;
  TODAY: string | null;
}

interface SnapshotTierRow {
  SPONSORSHIP_TIER: string | null;
  SOLD: number | null;
  SOLD_7D: number | null;
  SOLD_30D: number | null;
  SOLD_90D: number | null;
  REVENUE_USD: number | null;
  REVENUE_7D_USD: number | null;
  REVENUE_30D_USD: number | null;
  REVENUE_90D_USD: number | null;
  TODAY: string | null;
}

interface ForecastCurveRow {
  DAYS_TO_EVENT: number | null;
  EVENT_REGISTRATION_TYPE: string | null;
  PRED_TYPE: string | null;
  FORECAST_AVG: number | null;
  FORECAST_LOW: number | null;
  FORECAST_HIGH: number | null;
  PRIOR_YEAR: number | null;
  IS_NEW_EVENT: boolean | null;
}

/** Per-period columns (`IS_IN_PERIOD_<SUFFIX>`, `SCOPE_*_<SUFFIX>`) are read by name off the suffix map. */
interface PastEventRow {
  EVENT_ID: string | null;
  EVENT_NAME: string | null;
  EVENT_START_DATE: Date | string | null;
  REGISTRATIONS: number | null;
  GOAL: number | null;
  HAS_GOAL: boolean | null;
  REGISTRATION_REVENUE_USD: number | null;
  EVENT_CITY: string | null;
  EVENT_LOCATION: string | null;
  EVENT_END_DATE: Date | string | null;
  [periodColumn: string]: unknown;
}

/** One foundation's rollup row; every column is period-suffixed except the two upcoming counts (this year's, and any year's). */
interface AtAGlanceRow {
  UPCOMING_EVENTS_COUNT_CURRENT_YEAR: number | null;
  UPCOMING_EVENTS_COUNT: number | null;
  [periodColumn: string]: unknown;
}

interface RegistrationsGrowthRow {
  YEAR: number | null;
  IS_PARTIAL_YEAR: boolean | null;
  TOTAL_REGISTRATIONS: number | null;
  IN_PERSON_REGISTRATIONS: number | null;
  VIRTUAL_REGISTRATIONS: number | null;
  TOTAL_ATTENDEES: number | null;
  IN_PERSON_ATTENDEES: number | null;
  VIRTUAL_ATTENDEES: number | null;
}

/** Per-event revenue plus the foundation headline, which repeats on every row; `IN_PERIOD_<SUFFIX>` is computed in the read. */
interface RevenueRow {
  EVENT_ID: string | null;
  EVENT_NAME: string | null;
  EVENT_START_DATE: Date | string | null;
  REGISTRATION_REVENUE_USD: number | null;
  SPONSORSHIP_REVENUE_USD: number | null;
  REGISTRATION_REVENUE_GOAL: number | null;
  SPONSORSHIP_REVENUE_GOAL: number | null;
  HAS_UNCONVERTED_REGISTRATION_REVENUE: boolean | null;
  HAS_UNCONVERTED_REVENUE_GOAL: boolean | null;
  COMBINED_REVENUE_GOAL: number | null;
  IS_PAST_EVENT: boolean | null;
  IS_REVENUE_GOAL_MET: boolean | null;
  EVENT_CITY: string | null;
  EVENT_LOCATION: string | null;
  [periodColumn: string]: unknown;
}

/** The foundation scope row or a ranked company; every count is period-suffixed. */
interface SpeakersDrilldownRow {
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  IS_ALL_ORGANIZATIONS: boolean | null;
  IS_UNAFFILIATED_ORGANIZATION: boolean | null;
  LOGO_URL: string | null;
  [periodColumn: string]: unknown;
}

/** One proposal; `PERIOD` is computed in the read. The job title is personal data, so it is never logged. */
interface SpeakerProposalRow {
  PROPOSAL_KEY: string | null;
  PERIOD: HealthMetricsL2Range | null;
  ACCOUNT_NAME: string | null;
  JOB_TITLE: string | null;
  EVENT_NAME: string | null;
  SESSION_TITLE: string | null;
  SUBMISSION_DATE: Date | string | null;
  SUBMISSION_STATUS_ORIGINAL: string | null;
  PROPOSAL_STATUS_GROUP: string | null;
  IS_UNAFFILIATED_PROPOSAL: boolean | null;
  LOGO_URL: string | null;
}

/** A drawer page row joined onto the filtered total; the period is the request's, so the read leaves it out. */
interface SpeakerProposalPageRow extends Omit<SpeakerProposalRow, 'PERIOD'> {
  /** Joins the logo; the mapper does not read it. */
  ACCOUNT_ID: string | null;
  TOTAL_RECORDS: number | null;
  IS_PAGE_ROW: boolean | null;
  /** Keeps the page's order after the joins; the mapper does not read it. */
  PAGE_POSITION: number | null;
}

/** An event with proposals in the period. */
interface SpeakerProposalEventRow {
  EVENT_ID: string | null;
  EVENT_NAME: string | null;
}

/** One page row joined onto the totals; the period columns are aliased unsuffixed in the read. */
interface OrganizationRow {
  SCOPE_TOTAL: number | null;
  TOTAL_RECORDS: number | null;
  IS_PAGE_ROW: boolean | null;
  ACCOUNT_ID: string | null;
  ACCOUNT_NAME: string | null;
  LOGO_URL: string | null;
  IS_MEMBER: boolean | null;
  MEMBERSHIP_TIER: string | null;
  REGISTRATIONS_COUNT: number | null;
  SPONSORSHIP_REVENUE: number | null;
  PROPOSALS_COUNT: number | null;
  SPEAKERS_COUNT: number | null;
  EVENTS_COUNT: number | null;
  SORT_RANK: number | null;
}

/** The foundation's all-tiers row or one tier's row; every figure is period-suffixed. */
interface SponsorshipSummaryRow {
  IS_ALL_TIERS: boolean | null;
  NORMALIZED_TIER_NAME: string | null;
  [periodColumn: string]: unknown;
}

/** The foundation's rollup row; the country view keys foundations by this id, not by slug. */
interface GeographyScopeRow {
  FOUNDATION_ID: string | null;
  [periodColumn: string]: unknown;
}

/** One country's registrations per period, summed over the rows it is recorded under. */
interface GeographyCountryRow {
  COUNTRY_CODE: string | null;
  COUNTRY: string | null;
  [periodColumn: string]: unknown;
}

/** The foundation's Events revenue from the overview view, which carries no split. */
type OverviewRevenueRow = Record<string, unknown>;

/** The Events tab's view reads, one method per section, each through `executeSnowflakeViewRead`. */
export class HealthMetricsEventsService {
  private readonly snowflakeService: SnowflakeService;

  public constructor() {
    this.snowflakeService = SnowflakeService.getInstance();
  }

  /**
   * Every event's event-wide headline until the event ends. The headline columns repeat on every curve row, so
   * one modeled row per event is read; the model is a snapshot of now, so no period applies.
   */
  public async getRegistrationForecast(req: Request, query: HealthMetricsEventsForecastQuery): Promise<HealthMetricsEventsForecast> {
    // First edition is flagged per format, so an event is new only when all of its formats are; an unknown flag is not new.
    const sql = `
      SELECT
        f.event_id,
        f.event_name,
        f.event_start_date,
        p.event_end_date,
        f.event_forecast_registrations_avg AS forecast_avg,
        f.event_forecast_registrations_low AS forecast_low,
        f.event_forecast_registrations_high AS forecast_high,
        f.final_current_cumulative_registrations AS registrations_now,
        f.event_registrations_prior_year_same_point AS prior_year_same_point,
        f.event_registrations_goal AS goal,
        f.days_left,
        BOOLAND_AGG(COALESCE(f.is_new_event, FALSE)) OVER (PARTITION BY f.event_id) AS is_new_event,
        p.event_city,
        p.event_location
      FROM ${HEALTH_METRICS_REGISTRATION_FORECAST_VIEW} f
      LEFT JOIN ${eventDetails(HEALTH_METRICS_REGISTRATION_FORECAST_VIEW)} ON p.event_id = f.event_id
      WHERE f.foundation_slug = ?
        AND f.is_all_projects = TRUE
        AND ${FORECAST_EVENT_NOT_ENDED}
      ${HEALTH_METRICS_FORECAST_ROW_PER_EVENT}
      ORDER BY f.event_start_date ASC, f.event_name ASC NULLS LAST, f.event_id ASC
      LIMIT ${HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP + 1}
    `;

    // The place join's slug comes first, as its subquery precedes the outer WHERE.
    const result = await executeSnowflakeViewRead<ForecastEventRow>(this.snowflakeService, req, sql, [query.foundationSlug, query.foundationSlug], {
      view: HEALTH_METRICS_REGISTRATION_FORECAST_VIEW,
      operation: 'get_events_registration_forecast',
      clientMessage: 'The registration forecast is unavailable right now.',
    });

    // Reading one past the cap is what separates a scope of exactly the cap from a truncated one.
    if (result.rows.length > HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP) {
      logger.warning(req, 'get_events_registration_forecast', 'Forecast event rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP,
      });
    }

    const events = result.rows
      .slice(0, HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP)
      .map(mapForecastEvent)
      .filter((event): event is HealthMetricsEventsForecastEvent => event !== null);

    return { events };
  }

  /**
   * One event's pacing curve, one series per registration format — In Person and Virtual need not
   * cover the same days, so summing them per day would understate any day one side has no row.
   */
  public async getRegistrationForecastCurve(req: Request, query: HealthMetricsEventsForecastCurveQuery): Promise<HealthMetricsEventsForecastCurve> {
    // One event under the all-projects cut is one row per format, `pred_type` and day, so no roll-up.
    const sql = `
      SELECT
        days_to_event,
        event_registration_type,
        pred_type,
        cumulative_avg_predicted_registrations AS forecast_avg,
        cumulative_low_predicted_registrations AS forecast_low,
        cumulative_high_predicted_registrations AS forecast_high,
        prior_event_cumulative_registrations AS prior_year,
        is_new_event
      FROM ${HEALTH_METRICS_REGISTRATION_FORECAST_VIEW} f
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
        AND event_id = ?
        AND ${FORECAST_EVENT_NOT_ENDED}
      ORDER BY event_registration_type ASC NULLS LAST, days_to_event ASC
    `;

    const result = await executeSnowflakeViewRead<ForecastCurveRow>(this.snowflakeService, req, sql, [query.foundationSlug, query.eventId], {
      view: HEALTH_METRICS_REGISTRATION_FORECAST_VIEW,
      operation: 'get_events_registration_forecast_curve',
      clientMessage: 'The registration forecast curve is unavailable right now.',
    });

    if (result.rows.length === 0) return HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED;

    return { eventId: query.eventId, formats: groupCurveRows(result.rows), isNewEvent: everyRowNew(result.rows) };
  }

  /**
   * One past event's registrations per format over the trend's window, with last year's beside it. A closed event's
   * modelled columns hold what it drew, and the view repeats some days, so each day is read once.
   */
  public async getRegistrationHistory(req: Request, query: HealthMetricsEventsForecastCurveQuery): Promise<HealthMetricsEventsForecastCurve> {
    // The view carries no foundation, so the past-events view scopes the event to it.
    const sql = `
      SELECT
        h.days_to_event,
        NULLIF(TRIM(h.event_registration_type), '') AS event_registration_type,
        MAX(h.cumulative_avg_predicted_registrations) AS registrations,
        MAX(h.prior_event_cumulative_registrations) AS prior_year,
        BOOLAND_AGG(COALESCE(h.is_new_event, FALSE)) AS is_new_event
      FROM ${REGISTRATION_HISTORY_VIEW} h
      WHERE h.event_id = ?
        AND h.days_to_event BETWEEN ? AND 0
        AND EXISTS (
          SELECT 1
          FROM ${PAST_EVENTS_VIEW} p
          WHERE p.foundation_slug = ?
            AND p.is_all_projects = TRUE
            AND p.event_id = h.event_id
        )
      GROUP BY NULLIF(TRIM(h.event_registration_type), ''), h.days_to_event
      ORDER BY event_registration_type ASC NULLS LAST, h.days_to_event ASC
    `;

    const result = await executeSnowflakeViewRead<RegistrationHistoryRow>(
      this.snowflakeService,
      req,
      sql,
      [query.eventId, -HEALTH_METRICS_OVERVIEW_TREND_WINDOW_DAYS, query.foundationSlug],
      {
        view: REGISTRATION_HISTORY_VIEW,
        operation: 'get_events_registration_history',
        clientMessage: 'The registration history is unavailable right now.',
      }
    );

    if (result.rows.length === 0) return HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED;

    return { eventId: query.eventId, formats: groupHistoryRows(result.rows), isNewEvent: everyRowNew(result.rows) };
  }

  /**
   * One event's Snapshot: its registration weeks over the last 90 days and its sponsorship packages with the counts
   * and revenue sold in each trailing period. The tier view carries no foundation, so the week view scopes the event.
   */
  public async getSnapshot(req: Request, query: HealthMetricsEventsSnapshotQuery): Promise<HealthMetricsEventsSnapshot> {
    const weeksSql = `
      SELECT
        TO_VARCHAR(week_start_date, 'YYYY-MM-DD') AS week_start_date,
        TO_VARCHAR(week_end_date, 'YYYY-MM-DD') AS week_end_date,
        registrations_count AS registrations,
        registrations_count_delta AS registrations_delta,
        registration_revenue_usd,
        registration_revenue_usd_delta AS registration_revenue_delta_usd,
        is_in_trailing_7_days AS in_7d,
        is_in_trailing_30_days AS in_30d,
        is_in_trailing_90_days AS in_90d,
        TO_VARCHAR(CURRENT_DATE(), 'YYYY-MM-DD') AS today
      FROM ${WEEK_OVER_WEEK_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
        AND event_id = ?
      ORDER BY week_start_date ASC
    `;

    const [weeks, tiers] = await Promise.all([
      executeSnowflakeViewRead<SnapshotWeekRow>(this.snowflakeService, req, weeksSql, [query.foundationSlug, query.eventId], {
        view: WEEK_OVER_WEEK_VIEW,
        operation: 'get_events_snapshot_weeks',
        clientMessage: 'The event snapshot is unavailable right now.',
      }),
      this.readSnapshotTiers(req, query),
    ]);

    if (weeks.rows.length === 0 && tiers.rows.length === 0) return HEALTH_METRICS_EVENTS_SNAPSHOT_UNMEASURED;

    logger.debug(req, 'get_events_snapshot', 'Read snapshot rows', { event_id: query.eventId, weeks: weeks.rows.length, tiers: tiers.rows.length });

    const sum = (pick: (row: SnapshotTierRow) => number | null): number => tiers.rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0);

    return {
      today: weeks.rows[0]?.TODAY ?? tiers.rows[0]?.TODAY ?? null,
      weeks: weeks.rows.filter((row) => row.WEEK_START_DATE && row.WEEK_END_DATE).map(mapSnapshotWeek),
      packages: groupSnapshotPackages(tiers.rows),
      sponsorshipRevenueUsd: sum((row) => row.REVENUE_USD),
      sponsorshipRevenueInPeriodUsd: {
        '7d': sum((row) => row.REVENUE_7D_USD),
        '30d': sum((row) => row.REVENUE_30D_USD),
        '90d': sum((row) => row.REVENUE_90D_USD),
      },
    };
  }

  /**
   * One event's sponsorship totals: revenue and lines sold summed over the tiers Snapshot reads, so the workspace
   * and Health Metrics > Events > Snapshot agree. Null when the event has no tier rows, or is another foundation's.
   */
  public async getEventSponsorship(req: Request, query: HealthMetricsEventsSnapshotQuery): Promise<HealthMetricsEventsEventSponsorship | null> {
    const tiers = await this.readSnapshotTiers(req, query);
    if (tiers.rows.length === 0) return null;

    const sum = (pick: (row: SnapshotTierRow) => number | null): number => tiers.rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0);

    return { revenueUsd: sum((row) => row.REVENUE_USD), count: sum((row) => row.SOLD) };
  }

  /**
   * An event's last day, from the events table the events list reads (the Health Metrics views carry no end date), so
   * the workspace header and the list write the same range. Null when the event has no end date.
   */
  public async getEventEndDate(req: Request, query: HealthMetricsEventsSnapshotQuery): Promise<string | null> {
    const sql = `
      SELECT MAX(event_end_date) AS event_end_date
      FROM ${EVENTS_DIM_VIEW}
      WHERE event_id = ?
    `;
    const result = await executeSnowflakeViewRead<{ EVENT_END_DATE: Date | string | null }>(this.snowflakeService, req, sql, [query.eventId], {
      operation: 'get_events_event_end_date',
      view: EVENTS_DIM_VIEW,
      clientMessage: 'The event dates are unavailable right now.',
    });

    return toIsoDate(result.rows[0]?.EVENT_END_DATE ?? null);
  }

  /**
   * One event from the events table the events list reads, for an event the revenue view does not list (#7809). Null
   * unless it is the foundation's own: the list shows a foundation's project only, never its child projects. No money
   * figure: those come from the Health Metrics views alone.
   */
  public async getFoundationEvent(req: Request, query: HealthMetricsEventsSnapshotQuery): Promise<HealthMetricsEventsRevenueEvent | null> {
    const sql = `
      SELECT event_id, event_name, event_start_date, event_is_past AS is_past_event, event_city, event_location
      FROM ${EVENTS_DIM_VIEW}
      WHERE event_id = ?
        AND event_status IN ('Planned', 'Pending', 'Completed', 'Active')
        AND project_id IN (SELECT project_id FROM ${PROJECTS_DIM_VIEW} WHERE LOWER(slug) = LOWER(?))
      LIMIT 1
    `;
    const result = await executeSnowflakeViewRead<RevenueRow>(this.snowflakeService, req, sql, [query.eventId, query.foundationSlug], {
      operation: 'get_events_foundation_event',
      view: EVENTS_DIM_VIEW,
      clientMessage: 'This event is unavailable right now.',
    });

    const row = result.rows[0];
    return row ? mapRevenueEvent(row) : null;
  }

  /**
   * Every closed event in the four periods, with each period's header totals. The headers repeat on
   * every row, so they come off the first; the client picks the period, so one read serves all four.
   * Registration revenue comes from the revenue view (one row per event and foundation), as the dialog's
   * metric reads it; the past-events view only carries total revenue.
   */
  public async getPastEvents(req: Request, query: HealthMetricsEventsPastQuery): Promise<HealthMetricsEventsPast> {
    // Suffixes come from a constant map, never from the request, so interpolating them is safe.
    const suffixes = HEALTH_METRICS_L2_RANGES.map((range) => HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]);
    const periodColumns = suffixes
      .map((suffix) => `e.is_in_period_${suffix}, e.scope_past_events_count_${suffix}, e.scope_registrations_count_${suffix}`)
      .join(',\n        ');
    const inAnyPeriod = suffixes.map((suffix) => `e.is_in_period_${suffix}`).join(' OR ');

    const sql = `
      SELECT
        e.event_id,
        e.event_name,
        e.event_start_date,
        e.registrations_count AS registrations,
        e.event_registrations_goal AS goal,
        e.has_registrations_goal AS has_goal,
        v.registration_revenue_usd,
        p.event_city,
        p.event_location,
        p.event_end_date,
        ${periodColumns}
      FROM ${PAST_EVENTS_VIEW} e
      LEFT JOIN ${eventDetails(PAST_EVENTS_VIEW)} ON p.event_id = e.event_id
      LEFT JOIN ${REVENUE_VIEW} v
        ON v.event_id = e.event_id
        AND v.foundation_slug = e.foundation_slug
      WHERE e.foundation_slug = ?
        AND e.is_all_projects = TRUE
        AND (${inAnyPeriod})
      ORDER BY e.event_start_date DESC NULLS LAST, e.event_name ASC NULLS LAST, e.event_id ASC
      LIMIT ${HEALTH_METRICS_EVENTS_PAST_EVENT_CAP + 1}
    `;

    // The place join's slug comes first, as its subquery precedes the outer WHERE.
    const result = await executeSnowflakeViewRead<PastEventRow>(this.snowflakeService, req, sql, [query.foundationSlug, query.foundationSlug], {
      view: PAST_EVENTS_VIEW,
      operation: 'get_events_past',
      clientMessage: 'Past events are unavailable right now.',
    });

    // A read that succeeds with no rows is a measured zero in every period, not an unmeasured one.
    if (result.rows.length === 0) {
      return { periods: HEALTH_METRICS_L2_RANGES.map((range) => ({ range, eventCount: 0, registrations: 0 })), events: [] };
    }

    if (result.rows.length > HEALTH_METRICS_EVENTS_PAST_EVENT_CAP) {
      logger.warning(req, 'get_events_past', 'Past event rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_EVENTS_PAST_EVENT_CAP,
      });
    }

    const events = result.rows
      .slice(0, HEALTH_METRICS_EVENTS_PAST_EVENT_CAP)
      .map(mapPastEvent)
      .filter((event): event is HealthMetricsEventsPastEvent => event !== null);

    return { periods: HEALTH_METRICS_L2_RANGES.map((range) => mapPastPeriod(result.rows[0], range)), events };
  }

  /** The foundation's reach in each of the four periods, off its one precomputed rollup row; a rollup with no events falls back to `hasAnyEvent`. */
  public async getAtAGlance(req: Request, query: HealthMetricsEventsAtAGlanceQuery): Promise<HealthMetricsEventsAtAGlance> {
    // Prefixes and suffixes come from constants, never from the request, so interpolating them is safe.
    const periodColumns = HEALTH_METRICS_L2_RANGES.flatMap((range) => {
      const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range];
      const columns = [...AT_A_GLANCE_COUNT_PREFIXES.map((prefix) => `${prefix}_count_${suffix}`), `show_up_rate_${suffix}`];
      if (!HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPARED_RANGES.includes(range)) return columns;

      const changes = AT_A_GLANCE_COUNT_PREFIXES.filter((prefix) => prefix !== 'past_events').map((prefix) => `${prefix}_change_pct_${suffix}`);
      return [...columns, ...changes, `show_up_rate_change_pts_${suffix}`];
    }).join(',\n        ');

    const sql = `
      SELECT
        upcoming_events_count_current_year,
        upcoming_events_count,
        ${periodColumns}
      FROM ${AT_A_GLANCE_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
      LIMIT 1
    `;

    const result = await executeSnowflakeViewRead<AtAGlanceRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: AT_A_GLANCE_VIEW,
      operation: 'get_events_at_a_glance',
      clientMessage: 'Events at a glance is unavailable right now.',
    });

    const row = result.rows[0];
    // No row is a slug the rollup does not seed, a measured zero; the event check still decides.
    if (!row) {
      logger.debug(req, 'get_events_at_a_glance', 'No at-a-glance row for the foundation', { foundation_slug: query.foundationSlug });
      const hasEvents = await this.hasAnyEvent(req, query);
      return { periods: HEALTH_METRICS_L2_RANGES.map(buildZeroAtAGlancePeriod), upcomingEvents: 0, upcomingEventsAnyYear: 0, hasEvents };
    }

    const periods = HEALTH_METRICS_L2_RANGES.map((range) => mapAtAGlancePeriod(row, range));
    const upcomingEvents = toNullableNumber(row.UPCOMING_EVENTS_COUNT_CURRENT_YEAR);
    const upcomingEventsAnyYear = toNullableNumber(row.UPCOMING_EVENTS_COUNT);
    // An unmeasured count could hide an event, so only measured zeros everywhere read as none held. The any-year count
    // keeps a foundation whose only events are next year's, which the forecast fallback can miss.
    const eventCounts = [upcomingEvents, upcomingEventsAnyYear, ...periods.map((period) => period.events)];

    const hasEvents = eventCounts.some((value) => value !== 0) || (await this.hasAnyEvent(req, query));

    return { periods, upcomingEvents, upcomingEventsAnyYear, hasEvents };
  }

  /**
   * Each period's revenue headline, every past event in the four periods and every upcoming event. Older
   * events sort last so the headline still has a row to come off, and are dropped before the table sees them.
   */
  public async getRevenue(req: Request, query: HealthMetricsEventsRevenueQuery): Promise<HealthMetricsEventsRevenue> {
    // Metrics, suffixes and predicates come from constants, never from the request, so interpolating them is safe.
    const periodColumns = HEALTH_METRICS_L2_RANGES.flatMap((range) => {
      const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range];
      const columns = [
        ...REVENUE_METRICS.map((metric) => `foundation_${metric}_revenue_usd_${suffix}`),
        `foundation_registration_revenue_share_pct_${suffix}`,
        `foundation_sponsorship_revenue_share_pct_${suffix}`,
        `foundation_has_unconverted_registration_revenue_${suffix}`,
        `(${REVENUE_PERIOD_PREDICATES[range]}) AS in_period_${suffix}`,
      ];
      if (!HEALTH_METRICS_EVENTS_REVENUE_COMPARED_RANGES.includes(range)) return columns;

      return [...columns, ...REVENUE_METRICS.map((metric) => `foundation_${metric}_revenue_change_pct_${suffix}`)];
    }).join(',\n        ');
    const listed = ['is_past_event = FALSE', ...HEALTH_METRICS_L2_RANGES.map((range) => `(${REVENUE_PERIOD_PREDICATES[range]})`)].join(' OR ');

    const sql = `
      SELECT
        e.event_id,
        event_name,
        event_start_date,
        registration_revenue_usd,
        sponsorship_revenue_usd,
        registration_revenue_goal,
        sponsorship_revenue_goal,
        has_unconverted_registration_revenue,
        has_unconverted_revenue_goal,
        combined_revenue_goal,
        is_past_event,
        is_revenue_goal_met,
        p.event_city,
        p.event_location,
        ${periodColumns}
      FROM ${REVENUE_VIEW} e
      LEFT JOIN ${eventDetails(REVENUE_VIEW)} ON p.event_id = e.event_id
      WHERE foundation_slug = ?
      -- Past events in a period fill the cap before upcoming ones, so history never gives way to upcoming events.
      ORDER BY IFF(${listed}, 0, 1), IFF(is_past_event = FALSE, 1, 0), event_start_date DESC NULLS LAST, event_name ASC NULLS LAST, e.event_id ASC
      LIMIT ${HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP + 1}
    `;

    // The place join's slug comes first, as its subquery precedes the outer WHERE.
    const result = await executeSnowflakeViewRead<RevenueRow>(this.snowflakeService, req, sql, [query.foundationSlug, query.foundationSlug], {
      view: REVENUE_VIEW,
      operation: 'get_events_revenue',
      clientMessage: 'Event revenue is unavailable right now.',
    });

    const row = result.rows[0];
    if (!row) {
      logger.debug(req, 'get_events_revenue', 'No event revenue rows for the foundation', { foundation_slug: query.foundationSlug });
      return { periods: await this.getOverviewRevenuePeriods(req, query), events: [], eventsMeasured: false };
    }

    // Listed events sort first, so the list lost one only when the first row past the cap is listed.
    const dropped = result.rows[HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP];
    if (dropped && (dropped.IS_PAST_EVENT === false || HEALTH_METRICS_L2_RANGES.some((range) => dropped[periodColumn('IN_PERIOD', range)] === true))) {
      logger.warning(req, 'get_events_revenue', 'Event revenue rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP,
      });
    }

    const events = result.rows
      .slice(0, HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP)
      .map(mapRevenueEvent)
      .filter((event): event is HealthMetricsEventsRevenueEvent => event !== null && (!event.isPastEvent || event.ranges.length > 0));

    return { periods: HEALTH_METRICS_L2_RANGES.map((range) => mapRevenuePeriod(row, range)), events, eventsMeasured: true };
  }

  /** Each period's proposal pipeline, the top companies and the latest proposals per period. */
  public async getSpeakers(req: Request, query: HealthMetricsEventsSpeakersQuery): Promise<HealthMetricsEventsSpeakers> {
    const [drilldown, proposals] = await Promise.all([this.getSpeakersDrilldown(req, query), this.getSpeakerProposals(req, query)]);
    const scope = drilldown.find((row) => row.IS_ALL_ORGANIZATIONS === true);
    if (!scope) {
      logger.debug(req, 'get_events_speakers', 'No speaker proposals scope row for the foundation', { foundation_slug: query.foundationSlug });
    }

    return {
      periods: scope ? HEALTH_METRICS_L2_RANGES.map((range) => mapSpeakersPeriod(scope, range)) : [],
      organizations: drilldown
        .filter((row) => row.IS_ALL_ORGANIZATIONS !== true && row.IS_UNAFFILIATED_ORGANIZATION !== true)
        .map(mapSpeakersOrganization)
        .filter((organization): organization is HealthMetricsEventsSpeakersOrganization => organization !== null),
      proposals: proposals.map(mapSpeakerProposal).filter((proposal): proposal is HealthMetricsEventsSpeakersProposal => proposal !== null),
    };
  }

  /**
   * One page of the period's proposals for the All speaker proposals drawer, most recent first, cut by event and status
   * group. With `includeEvents`, it also lists the period's events for the drawer's event filter.
   */
  public async getSpeakerProposalsPage(req: Request, query: HealthMetricsEventsSpeakerProposalsQuery): Promise<HealthMetricsEventsSpeakerProposals> {
    // The flag and the page bounds come from constants or clamps, never from the request, so interpolating them is safe.
    const inPeriod = `p.is_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range]} = TRUE`;
    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE, HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);

    const binds: string[] = [query.foundationSlug];
    const predicates: string[] = [];
    if (query.eventId) {
      predicates.push('p.event_id = ?');
      binds.push(query.eventId);
    }
    if (query.status) {
      predicates.push('p.proposal_status_group = ?');
      binds.push(HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS[query.status].viewValue);
    }
    const matchClause = predicates.map((predicate) => `AND ${predicate}`).join(' ');
    // A column the reader picked, over the whole period; with none, the most recent first. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, speakerProposalSortColumns(), 'TO_DATE(submission_date) DESC NULLS LAST, proposal_key ASC');

    // The total is joined onto the page rather than read as `COUNT(*) OVER()`, so a page past the end still reports it.
    const sql = `
      WITH matched AS (
        SELECT
          p.proposal_key,
          p.account_name,
          p.account_id,
          p.job_title,
          p.event_name,
          p.session_title,
          p.submission_date,
          p.submission_status_original,
          p.proposal_status_group,
          p.is_unaffiliated_proposal
        FROM ${SPEAKERS_LIST_VIEW} p
        WHERE p.foundation_slug = ?
          AND p.is_all_projects = TRUE
          AND ${inPeriod}
          AND p.proposal_key IS NOT NULL
          ${matchClause}
      ),
      totals AS (
        SELECT COUNT(*) AS total_records FROM matched
      ),
      page AS (
        -- The row's place in the page's order, which the outer select keeps after the joins.
        SELECT *, TRUE AS is_page_row, ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM matched
        -- Day first, then key, as the recent proposals table sorts, unless the reader picked a column.
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      SELECT totals.*, page.*, ${healthMetricsAccountLogoSql('logos')} AS logo_url
      FROM totals
      LEFT JOIN page ON TRUE
      ${healthMetricsAccountLogoJoinSql('logos', 'page.account_id')}
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const [result, events] = await Promise.all([
      executeSnowflakeViewRead<SpeakerProposalPageRow>(this.snowflakeService, req, sql, binds, {
        view: SPEAKERS_LIST_VIEW,
        operation: 'get_events_speaker_proposals',
        clientMessage: 'Speaker proposals are unavailable right now.',
      }),
      query.includeEvents ? this.getSpeakerProposalEvents(req, query) : Promise.resolve(null),
    ]);

    return {
      rows: result.rows
        .filter((row) => row.IS_PAGE_ROW === true)
        .map((row) => mapSpeakerProposal({ ...row, PERIOD: query.range }))
        .filter((proposal): proposal is HealthMetricsEventsSpeakersProposal => proposal !== null),
      totalRecords: Number(result.rows[0]?.TOTAL_RECORDS ?? 0),
      events,
    };
  }

  /**
   * One page of the companies active in the period, ranked by the view's `sort_rank_<period>` (registrations first) so
   * the ranking survives pagination. The page joins each company's mapped logo and its current tier.
   */
  public async getOrganizations(req: Request, query: HealthMetricsEventsOrganizationsQuery): Promise<HealthMetricsEventsOrganizations> {
    // The suffix and column names come from constants, never from the request, so interpolating them is safe.
    const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range];
    const active = ORGANIZATIONS_ACTIVITY_COLUMNS.map((column) => `${column}_${suffix} > 0`).join(' OR ');
    // The tier lookup's slug comes first in the text, then the scope's, then the search.
    const binds: string[] = [query.foundationSlug, query.foundationSlug];

    const predicates: string[] = [];
    if (query.segment === 'members') predicates.push('is_member = TRUE');
    if (query.segment === 'non-members') predicates.push('COALESCE(is_member, FALSE) = FALSE');
    if (query.search) {
      predicates.push("account_name ILIKE ? ESCAPE '!'");
      binds.push(`%${escapeSqlLikePattern(query.search)}%`);
    }
    const matchClause = predicates.length ? `WHERE ${predicates.join(' AND ')}` : '';

    const pageSize = clampInteger(query.pageSize, 1, HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE, HEALTH_METRICS_EVENTS_ORGANIZATIONS_PAGE_SIZE);
    const offset = clampInteger(query.offset, 0, MAX_SNOWFLAKE_PAGINATION_PAGE * pageSize, 0);

    // A column the reader picked, over every page; with none, the view's rank. Only these expressions reach the SQL.
    const orderBy = buildHealthMetricsSortOrderBy(query.sort, organizationSortColumns(), 'sort_rank ASC NULLS LAST, account_id ASC');

    // Totals are joined onto the page rather than read as `COUNT(*) OVER()`, so a page past the end still reports them.
    // The tier joins before the cut, so Membership can sort every page.
    const sql = `
      WITH tiers AS (
        -- One row per company at the foundation's all-projects grain, as the Engagement read takes it; MAX only drops repeats.
        SELECT account_id, MAX(NULLIF(TRIM(membership_tier), '')) AS membership_tier
        FROM ${MEMBERSHIP_TIER_VIEW}
        WHERE foundation_slug = ?
          AND is_all_projects = TRUE
        GROUP BY account_id
      ),
      scoped AS (
        SELECT
          account_id,
          account_name,
          logo_url,
          is_member_${suffix} AS is_member,
          registrations_count_${suffix} AS registrations_count,
          sponsorship_revenue_${suffix} AS sponsorship_revenue,
          proposals_count_${suffix} AS proposals_count,
          speakers_count_${suffix} AS speakers_count,
          events_count_${suffix} AS events_count,
          sort_rank_${suffix} AS sort_rank
        FROM ${ORGANIZATIONS_VIEW}
        WHERE foundation_slug = ?
          AND is_all_projects = TRUE
          AND account_id IS NOT NULL
          AND (${active})
      ),
      matched AS (
        SELECT * FROM (SELECT scoped.*, tiers.membership_tier FROM scoped LEFT JOIN tiers ON tiers.account_id = scoped.account_id) ${matchClause}
      ),
      totals AS (
        SELECT (SELECT COUNT(*) FROM scoped) AS scope_total, (SELECT COUNT(*) FROM matched) AS total_records
      ),
      page AS (
        -- The row's place in the page's order, which the outer select keeps after the joins.
        SELECT *, TRUE AS is_page_row, ROW_NUMBER() OVER (ORDER BY ${orderBy}) AS page_position
        FROM matched
        -- account_id breaks any tie, and NULLS LAST pins placement against the session's null ordering.
        ORDER BY ${orderBy}
        LIMIT ${pageSize} OFFSET ${offset}
      )
      SELECT
        totals.scope_total,
        totals.total_records,
        page.is_page_row,
        page.account_id,
        page.account_name,
        -- The mapped logo first; the view's own is the fallback.
        ${healthMetricsAccountLogoSql('logos', 'page.logo_url')} AS logo_url,
        page.is_member,
        page.membership_tier,
        page.registrations_count,
        page.sponsorship_revenue,
        page.proposals_count,
        page.speakers_count,
        page.events_count,
        page.sort_rank
      FROM totals
      LEFT JOIN page ON TRUE
      ${healthMetricsAccountLogoJoinSql('logos', 'page.account_id')}
      ORDER BY page.page_position ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<OrganizationRow>(this.snowflakeService, req, sql, binds, {
      view: ORGANIZATIONS_VIEW,
      operation: 'get_events_organizations',
      clientMessage: 'Companies at events are unavailable right now.',
    });

    const first = result.rows[0];
    return {
      rows: result.rows
        .filter((row) => row.IS_PAGE_ROW === true)
        .map(mapOrganization)
        .filter((organization): organization is HealthMetricsEventsOrganization => organization !== null),
      totalRecords: Number(first?.TOTAL_RECORDS ?? 0),
      scopeTotal: Number(first?.SCOPE_TOTAL ?? 0),
    };
  }

  /** Each period's sponsorship revenue, goal, package and add-on counts and tier breakdown, with the revenue change beside it. */
  public async getSponsorship(req: Request, query: HealthMetricsEventsSponsorshipQuery): Promise<HealthMetricsEventsSponsorship> {
    const summary = await this.getSponsorshipSummary(req, query);
    const scope = summary.find((row) => row.IS_ALL_TIERS === true);
    if (!scope) {
      logger.debug(req, 'get_events_sponsorship', 'No sponsorship scope row for the foundation', { foundation_slug: query.foundationSlug });
      return { periods: [] };
    }

    const tierRows = summary.filter((row) => row.IS_ALL_TIERS !== true && row.NORMALIZED_TIER_NAME);
    return { periods: HEALTH_METRICS_L2_RANGES.map((range) => mapSponsorshipPeriod(scope, tierRows, range)) };
  }

  /** Each period's countries represented, from the rollup, and every country's registrations, most first. */
  public async getGeography(req: Request, query: HealthMetricsEventsGeographyQuery): Promise<HealthMetricsEventsGeography> {
    const scope = await this.getGeographyScope(req, query);
    if (!scope?.FOUNDATION_ID) {
      logger.debug(req, 'get_events_geography', 'No at-a-glance row for the foundation', { foundation_slug: query.foundationSlug });
      return { periods: [] };
    }

    const countries = await this.getGeographyCountries(req, scope.FOUNDATION_ID);
    if (countries.length === 0) {
      logger.debug(req, 'get_events_geography', 'No country rows for the foundation', { foundation_slug: query.foundationSlug });
      return { periods: [] };
    }

    return { periods: HEALTH_METRICS_L2_RANGES.map((range) => mapGeographyPeriod(scope, countries, range)) };
  }

  /** Every year the foundation held events, oldest first; the section always shows the full history, so no period applies. */
  public async getRegistrationsGrowth(req: Request, query: HealthMetricsEventsRegistrationsGrowthQuery): Promise<HealthMetricsEventsRegistrationsGrowth> {
    const sql = `
      SELECT
        year,
        is_partial_year,
        total_registrations,
        in_person_registrations,
        virtual_registrations,
        total_attendees,
        in_person_attendees,
        virtual_attendees
      FROM ${REGISTRATIONS_GROWTH_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
      ORDER BY year ASC
      LIMIT ${HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP + 1}
    `;

    const result = await executeSnowflakeViewRead<RegistrationsGrowthRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: REGISTRATIONS_GROWTH_VIEW,
      operation: 'get_events_registrations_growth',
      clientMessage: 'Registrations and growth are unavailable right now.',
    });

    if (result.rows.length > HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP) {
      logger.warning(req, 'get_events_registrations_growth', 'Registrations growth rows hit the read cap', {
        foundation_slug: query.foundationSlug,
        row_cap: HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP,
      });
    }

    const kept = result.rows.slice(0, HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP);
    const years = kept.map(mapRegistrationsGrowthYear).filter((year): year is HealthMetricsEventsRegistrationsGrowthYear => year !== null);

    // A dropped year would otherwise vanish from the chart without a trace of the bad row.
    if (years.length < kept.length) {
      logger.warning(req, 'get_events_registrations_growth', 'Registrations growth rows dropped for a missing or implausible year', {
        foundation_slug: query.foundationSlug,
        dropped_count: kept.length - years.length,
        min_year: HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR,
        max_year: new Date().getUTCFullYear() + HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD,
      });
    }

    return { years };
  }

  /** The USD sponsorship tier rows for one event; the tier view carries no foundation, so the week view scopes the event. */
  private readSnapshotTiers(req: Request, query: HealthMetricsEventsSnapshotQuery) {
    // Every tier in the view is USD; a line in another currency would be summed as if it were.
    const tiersSql = `
      SELECT
        t.sponsorship_tier,
        t.total_sponsorship_count AS sold,
        t.sponsorship_count_last_7_days AS sold_7d,
        t.sponsorship_count_last_30_days AS sold_30d,
        t.sponsorship_count_last_90_days AS sold_90d,
        t.total_sponsorship_revenue AS revenue_usd,
        t.sponsorship_rev_last_7_days AS revenue_7d_usd,
        t.sponsorship_rev_last_30_days AS revenue_30d_usd,
        t.sponsorship_rev_last_90_days AS revenue_90d_usd,
        TO_VARCHAR(CURRENT_DATE(), 'YYYY-MM-DD') AS today
      FROM ${SPONSORSHIPS_BY_TIER_VIEW} t
      WHERE t.event_id = ?
        AND t.currency_code = 'USD'
        AND EXISTS (
          SELECT 1
          FROM ${WEEK_OVER_WEEK_VIEW} w
          WHERE w.foundation_slug = ?
            AND w.is_all_projects = TRUE
            AND w.event_id = t.event_id
        )
      ORDER BY t.sponsorship_tier ASC
    `;

    return executeSnowflakeViewRead<SnapshotTierRow>(this.snowflakeService, req, tiersSql, [query.eventId, query.foundationSlug], {
      view: SPONSORSHIPS_BY_TIER_VIEW,
      operation: 'get_events_snapshot_tiers',
      clientMessage: 'The event snapshot is unavailable right now.',
    });
  }

  /** The foundation's all-tiers row and one row per tier, with every period's figures, and the compared periods' revenue change, on each. */
  private async getSponsorshipSummary(req: Request, query: HealthMetricsEventsSponsorshipQuery): Promise<SponsorshipSummaryRow[]> {
    // Suffixes come from constants, never from the request, so interpolating them is safe.
    const periodColumns = HEALTH_METRICS_L2_RANGES.flatMap((range) => {
      const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range];
      const columns = [
        `sponsorship_revenue_usd_${suffix}`,
        `sponsorship_revenue_goal_${suffix}`,
        `tier_package_count_${suffix}`,
        `add_on_count_${suffix}`,
        `sort_rank_${suffix}`,
      ];
      if (HEALTH_METRICS_EVENTS_SPONSORSHIP_PROGRESS_RANGES.includes(range)) columns.push(`progress_to_goal_pct_${suffix}`);
      if (HEALTH_METRICS_EVENTS_REVENUE_COMPARED_RANGES.includes(range)) columns.push(`sponsorship_revenue_change_pct_${suffix}`);
      return columns;
    }).join(',\n        ');

    const sql = `
      SELECT
        is_all_tiers,
        normalized_tier_name,
        ${periodColumns}
      FROM ${SPONSORSHIP_SUMMARY_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
    `;

    const result = await executeSnowflakeViewRead<SponsorshipSummaryRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: SPONSORSHIP_SUMMARY_VIEW,
      operation: 'get_events_sponsorship',
      clientMessage: 'Sponsorship is unavailable right now.',
    });
    return result.rows;
  }

  /** The foundation's all-projects rollup row: countries represented per period, and its id for the country read. */
  private async getGeographyScope(req: Request, query: HealthMetricsEventsGeographyQuery): Promise<GeographyScopeRow | undefined> {
    // Suffixes come from constants, never from the request, so interpolating them is safe.
    const columns = [
      ...HEALTH_METRICS_L2_RANGES.map((range) => `countries_count_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}`),
      ...HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPARED_RANGES.map((range) => `countries_change_pct_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}`),
    ].join(',\n        ');

    const sql = `
      SELECT
        foundation_id,
        ${columns}
      FROM ${AT_A_GLANCE_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
      LIMIT 1
    `;

    const result = await executeSnowflakeViewRead<GeographyScopeRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: AT_A_GLANCE_VIEW,
      operation: 'get_events_geography',
      clientMessage: 'Geographic distribution is unavailable right now.',
    });
    return result.rows[0];
  }

  /**
   * One row per country. Rows first fold by name, taking the assigned code the name carries; names that share a code then
   * fold into one, so neither a country under several codes nor a code under several names splits.
   */
  private async getGeographyCountries(req: Request, foundationId: string): Promise<GeographyCountryRow[]> {
    // Suffixes come from constants, never from the request, so interpolating them is safe.
    const columns = HEALTH_METRICS_L2_RANGES.map((range) => `registration_count_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}`);
    const sums = (source: string) => columns.map((column) => `SUM(${source}${column}) AS ${column}`).join(',\n          ');

    // Only a code that can key a country is kept, before either fold, so a placeholder code never merges two countries or
    // outranks a real one. The list comes from constants, never from the request, so interpolating it is safe.
    const codes = [...HEALTH_METRICS_EVENTS_GEOGRAPHY_CODES].map((code) => `'${code}'`).join(', ');
    // A spelling's registrations across every period, so a group is labelled by its most common spelling. Qualified, so
    // it reads the source's columns, never the SUM aliases of the same name beside it.
    const total = (source: string) => columns.map((column) => `COALESCE(${source}${column}, 0)`).join(' + ');
    // A name read as words: underscores as spaces, runs of whitespace as one, trimmed after both, case ignored.
    const nameKey = "LOWER(TRIM(REGEXP_REPLACE(REPLACE(country, '_', ' '), '[[:space:]]+', ' ')))";
    const sql = `
      WITH spellings AS (
        SELECT
          NULLIF(TRIM(country), '') AS country,
          ${nameKey} AS name_key,
          MAX(CASE WHEN UPPER(TRIM(country_code)) IN (${codes}) THEN UPPER(TRIM(country_code)) END) AS country_code,
          ${sums('')}
        FROM ${REGISTRATION_COUNTRY_VIEW}
        WHERE project_id = ?
          AND NULLIF(TRIM(country), '') IS NOT NULL
        GROUP BY NULLIF(TRIM(country), ''), ${nameKey}
      ),
      -- Spellings that read as the same words fold first, taking any code one of them carries, so "united_kingdom" with
      -- no code joins "United Kingdom" under GB.
      by_name AS (
        SELECT
          name_key,
          MAX(country_code) AS country_code,
          MAX_BY(spellings.country, ${total('spellings.')}) AS country,
          ${sums('spellings.')}
        FROM spellings
        GROUP BY name_key
      )
      SELECT
        MAX(country_code) AS country_code,
        MAX_BY(by_name.country, ${total('by_name.')}) AS country,
        ${sums('by_name.')}
      FROM by_name
      -- Names under one code fold into one row; a code names its country, and a name with no code keeps its most common spelling.
      GROUP BY COALESCE(country_code, name_key)
    `;

    const result = await executeSnowflakeViewRead<GeographyCountryRow>(this.snowflakeService, req, sql, [foundationId], {
      view: REGISTRATION_COUNTRY_VIEW,
      operation: 'get_events_geography',
      clientMessage: 'Geographic distribution is unavailable right now.',
    });
    return result.rows;
  }

  /** The scope row and every company ranked in the top few for any period; individual speakers are no company. */
  private async getSpeakersDrilldown(req: Request, query: HealthMetricsEventsSpeakersQuery): Promise<SpeakersDrilldownRow[]> {
    // Prefixes, suffixes and the cap come from constants, never from the request, so interpolating them is safe.
    const periodColumns = HEALTH_METRICS_L2_RANGES.flatMap((range) => {
      const suffix = HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range];
      const columns = [...SPEAKERS_COUNT_PREFIXES.map((prefix) => `d.${prefix}_count_${suffix}`), `d.acceptance_rate_${suffix}`, `d.sort_rank_${suffix}`];
      return HEALTH_METRICS_EVENTS_SPEAKERS_COMPARED_RANGES.includes(range) ? [...columns, `d.speakers_count_change_pct_${suffix}`] : columns;
    }).join(',\n        ');
    const ranked = HEALTH_METRICS_L2_RANGES.map(
      (range) => `d.sort_rank_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]} <= ${HEALTH_METRICS_EVENTS_SPEAKERS_TOP_ORGANIZATIONS}`
    ).join(' OR ');

    // The view carries no logo, so each company's comes from the account mapping; a company without one shows its first letter.
    const sql = `
      SELECT
        d.account_id,
        d.account_name,
        d.is_all_organizations,
        d.is_unaffiliated_organization,
        ${healthMetricsAccountLogoSql('logos')} AS logo_url,
        ${periodColumns}
      FROM ${SPEAKERS_DRILLDOWN_VIEW} d
      ${healthMetricsAccountLogoJoinSql('logos', 'd.account_id')}
      WHERE d.foundation_slug = ?
        AND d.is_all_projects = TRUE
        AND (d.is_all_organizations = TRUE OR ${ranked})
      -- One read serves every period, so SQL gives a stable order; each period then sorts by its own sort_rank.
      ORDER BY d.is_all_organizations DESC, d.is_unaffiliated_organization DESC, d.account_name ASC NULLS LAST, d.account_id ASC NULLS LAST
    `;

    const result = await executeSnowflakeViewRead<SpeakersDrilldownRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: SPEAKERS_DRILLDOWN_VIEW,
      operation: 'get_events_speakers',
      clientMessage: 'Speakers and proposals are unavailable right now.',
    });
    return result.rows;
  }

  /** The latest few proposals per period, each with its company's logo. */
  private async getSpeakerProposals(req: Request, query: HealthMetricsEventsSpeakersQuery): Promise<SpeakerProposalRow[]> {
    // Flags, ranges and the cap come from constants, never from the request, so interpolating them is safe.
    const periodCase = HEALTH_METRICS_L2_RANGES.map((range) => `WHEN p.is_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]} THEN '${range}'`).join(' ');
    const inAnyPeriod = HEALTH_METRICS_L2_RANGES.map((range) => `p.is_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}`).join(' OR ');
    const cap = HEALTH_METRICS_EVENTS_SPEAKERS_RECENT_PROPOSALS;
    // Day first, then key, as the client sorts; a raw timestamp would break same-day ties by time of day.
    const recency = 'TO_DATE(p.submission_date) DESC NULLS LAST, p.proposal_key';

    const sql = `
      SELECT
        p.proposal_key,
        CASE ${periodCase} END AS period,
        p.account_name,
        p.job_title,
        p.event_name,
        p.session_title,
        p.submission_date,
        p.submission_status_original,
        p.proposal_status_group,
        p.is_unaffiliated_proposal,
        ${healthMetricsAccountLogoSql('logos')} AS logo_url
      FROM ${SPEAKERS_LIST_VIEW} p
      ${healthMetricsAccountLogoJoinSql('logos', 'p.account_id')}
      WHERE p.foundation_slug = ?
        AND p.is_all_projects = TRUE
        AND (${inAnyPeriod})
        -- A key-less row is dropped by the mapper, so it must not take a slot under the cap.
        AND p.proposal_key IS NOT NULL
      QUALIFY ROW_NUMBER() OVER (PARTITION BY period ORDER BY ${recency}) <= ${cap}
    `;

    const result = await executeSnowflakeViewRead<SpeakerProposalRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: SPEAKERS_LIST_VIEW,
      operation: 'get_events_speakers',
      clientMessage: 'Speakers and proposals are unavailable right now.',
    });
    return result.rows;
  }

  /** Every event with a proposal in the period, latest start first, whatever the drawer's filters. */
  private async getSpeakerProposalEvents(req: Request, query: HealthMetricsEventsSpeakerProposalsQuery): Promise<HealthMetricsEventsSpeakerProposalsEvent[]> {
    const inPeriod = `is_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[query.range]} = TRUE`;
    const sql = `
      SELECT event_id, MAX(event_name) AS event_name
      FROM ${SPEAKERS_LIST_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
        AND ${inPeriod}
        AND proposal_key IS NOT NULL
        AND event_id IS NOT NULL
      GROUP BY event_id
      ORDER BY MAX(event_start_date) DESC NULLS LAST, MAX(event_name) ASC, event_id ASC
    `;

    const result = await executeSnowflakeViewRead<SpeakerProposalEventRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: SPEAKERS_LIST_VIEW,
      operation: 'get_events_speaker_proposals',
      clientMessage: 'Speaker proposals are unavailable right now.',
    });
    return result.rows.flatMap((row) => (row.EVENT_ID ? [{ id: row.EVENT_ID, name: row.EVENT_NAME?.trim() || row.EVENT_ID }] : []));
  }

  /** The headline totals alone, for a foundation the revenue view has no row for; no overview row either is unmeasured. */
  private async getOverviewRevenuePeriods(req: Request, query: HealthMetricsEventsRevenueQuery): Promise<HealthMetricsEventsRevenuePeriod[]> {
    const columns = HEALTH_METRICS_L2_RANGES.map((range) => `revenue_usd_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}`).join(',\n        ');
    const sql = `
      SELECT
        ${columns}
      FROM ${OVERVIEW_REVENUE_VIEW}
      WHERE foundation_slug = ?
        AND LOWER(revenue_domain) = 'events'
      LIMIT 1
    `;

    const result = await executeSnowflakeViewRead<OverviewRevenueRow>(this.snowflakeService, req, sql, [query.foundationSlug], {
      view: OVERVIEW_REVENUE_VIEW,
      operation: 'get_events_revenue',
      clientMessage: 'Event revenue is unavailable right now.',
    });

    const row = result.rows[0];
    // Matches the Overview tab, which reads a missing row as no data rather than zero revenue.
    if (!row) return [];

    // A null total is no data for that period, as on the Overview tab, so the period is left out.
    return HEALTH_METRICS_L2_RANGES.flatMap((range) => {
      const totalUsd = toNullableNumber(row[periodColumn('REVENUE_USD', range)]);
      if (totalUsd === null) return [];

      return [
        { range, totalUsd, registrationUsd: null, sponsorshipUsd: null, registrationShare: null, sponsorshipShare: null, hasUnconverted: false, changes: null },
      ];
    });
  }

  /** Whether the foundation has ever held an event, has one that has not ended in any year, or has event revenue recorded. */
  private async hasAnyEvent(req: Request, query: HealthMetricsEventsAtAGlanceQuery): Promise<boolean> {
    // The past view keeps every closed event whatever its age; the rollup only covers four periods.
    const pastSql = `
      SELECT 1 AS has_event
      FROM ${PAST_EVENTS_VIEW}
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
      LIMIT 1
    `;
    if (await this.hasRow(req, PAST_EVENTS_VIEW, pastSql, [query.foundationSlug])) return true;

    const notEndedSql = `
      SELECT 1 AS has_event
      FROM ${HEALTH_METRICS_REGISTRATION_FORECAST_VIEW} f
      WHERE foundation_slug = ?
        AND is_all_projects = TRUE
        AND ${FORECAST_EVENT_NOT_ENDED}
      LIMIT 1
    `;
    if (await this.hasRow(req, HEALTH_METRICS_REGISTRATION_FORECAST_VIEW, notEndedSql, [query.foundationSlug])) return true;

    // Revenue can outlive the events views' rows; hiding the tab would hide the revenue section with it.
    const revenueSql = `
      SELECT 1 AS has_event
      FROM ${REVENUE_VIEW}
      WHERE foundation_slug = ?
      LIMIT 1
    `;
    if (await this.hasRow(req, REVENUE_VIEW, revenueSql, [query.foundationSlug])) return true;

    // The overview zero-fills every foundation, so only a non-zero total is revenue recorded.
    const recorded = HEALTH_METRICS_L2_RANGES.map((range) => `revenue_usd_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]} <> 0`).join(' OR ');
    const overviewSql = `
      SELECT 1 AS has_event
      FROM ${OVERVIEW_REVENUE_VIEW}
      WHERE foundation_slug = ?
        AND LOWER(revenue_domain) = 'events'
        AND (${recorded})
      LIMIT 1
    `;
    return this.hasRow(req, OVERVIEW_REVENUE_VIEW, overviewSql, [query.foundationSlug]);
  }

  /** One guarded existence read, so a missing object is logged under the one view it names. */
  private async hasRow(req: Request, view: string, sql: string, binds: string[]): Promise<boolean> {
    const result = await executeSnowflakeViewRead<{ HAS_EVENT: number }>(this.snowflakeService, req, sql, binds, {
      view,
      operation: 'get_events_at_a_glance',
      clientMessage: 'Events at a glance is unavailable right now.',
    });

    return result.rows.length > 0;
  }
}

function mapAtAGlancePeriod(row: AtAGlanceRow, range: HealthMetricsL2Range): HealthMetricsEventsAtAGlancePeriod {
  const count = (prefix: string): number | null => toNullableNumber(row[periodColumn(`${prefix}_count`, range)]);
  const change = (prefix: string): number | null => toNullableNumber(row[periodColumn(`${prefix}_change_pct`, range)]);

  return {
    range,
    registrations: count('registrations'),
    attendees: count('attendees'),
    organizations: count('organizations'),
    speakers: count('speakers'),
    countries: count('countries'),
    events: count('events'),
    pastEvents: count('past_events'),
    showUpRate: toNullableNumber(row[periodColumn('show_up_rate', range)]),
    changes: HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPARED_RANGES.includes(range)
      ? {
          registrations: change('registrations'),
          attendees: change('attendees'),
          organizations: change('organizations'),
          speakers: change('speakers'),
          countries: change('countries'),
          events: change('events'),
          showUpRatePts: toNullableNumber(row[periodColumn('show_up_rate_change_pts', range)]),
        }
      : null,
  };
}

function mapPastEvent(row: PastEventRow): HealthMetricsEventsPastEvent | null {
  if (!row.EVENT_ID) return null;

  // The view's own flag decides "no goal", so a zero or negative goal never reads as missed.
  const hasGoal = row.HAS_GOAL === true;

  return {
    eventId: row.EVENT_ID,
    eventName: row.EVENT_NAME ?? row.EVENT_ID,
    eventStartDate: toIsoDate(row.EVENT_START_DATE),
    eventEndDate: toIsoDate(row.EVENT_END_DATE),
    registrations: toNullableNumber(row.REGISTRATIONS),
    goal: hasGoal ? toNullableNumber(row.GOAL) : null,
    registrationRevenueUsd: toNullableNumber(row.REGISTRATION_REVENUE_USD),
    ranges: HEALTH_METRICS_L2_RANGES.filter((range) => row[periodColumn('IS_IN_PERIOD', range)] === true),
    ...mapEventPlace(row.EVENT_CITY, row.EVENT_LOCATION),
  };
}

function mapPastPeriod(row: PastEventRow, range: HealthMetricsL2Range): HealthMetricsEventsPastPeriod {
  return {
    range,
    eventCount: toNullableNumber(row[periodColumn('SCOPE_PAST_EVENTS_COUNT', range)]),
    registrations: toNullableNumber(row[periodColumn('SCOPE_REGISTRATIONS_COUNT', range)]),
  };
}

/** A measured-zero period for a foundation the view has no row for; with nothing held, nothing changed. */
function buildZeroAtAGlancePeriod(range: HealthMetricsL2Range): HealthMetricsEventsAtAGlancePeriod {
  return {
    range,
    registrations: 0,
    attendees: 0,
    organizations: 0,
    speakers: 0,
    countries: 0,
    events: 0,
    pastEvents: 0,
    showUpRate: null,
    changes: null,
  };
}

function mapRevenuePeriod(row: RevenueRow, range: HealthMetricsL2Range): HealthMetricsEventsRevenuePeriod {
  const usd = (metric: string): number | null => toNullableNumber(row[periodColumn(`foundation_${metric}_revenue_usd`, range)]);
  const change = (metric: string): number | null => toNullableNumber(row[periodColumn(`foundation_${metric}_revenue_change_pct`, range)]);

  return {
    range,
    totalUsd: usd('total'),
    registrationUsd: usd('registration'),
    sponsorshipUsd: usd('sponsorship'),
    registrationShare: toNullableNumber(row[periodColumn('foundation_registration_revenue_share_pct', range)]),
    sponsorshipShare: toNullableNumber(row[periodColumn('foundation_sponsorship_revenue_share_pct', range)]),
    hasUnconverted: row[periodColumn('foundation_has_unconverted_registration_revenue', range)] === true,
    changes: HEALTH_METRICS_EVENTS_REVENUE_COMPARED_RANGES.includes(range)
      ? { total: change('total'), registration: change('registration'), sponsorship: change('sponsorship') }
      : null,
  };
}

function mapRevenueEvent(row: RevenueRow): HealthMetricsEventsRevenueEvent | null {
  if (!row.EVENT_ID) return null;

  // Both goals share one goal currency, so an unconverted one withholds every goal set.
  const hasUnconvertedGoal = row.HAS_UNCONVERTED_REVENUE_GOAL === true;
  const registrationGoal = toRevenueGoal(row.REGISTRATION_REVENUE_GOAL);
  const sponsorshipGoal = toRevenueGoal(row.SPONSORSHIP_REVENUE_GOAL);
  // The model leaves the flag unset for upcoming events and a zero goal; a withheld goal has no USD to meet.
  const isPastEvent = row.IS_PAST_EVENT !== false;
  const hasCombinedGoal = (toNullableNumber(row.COMBINED_REVENUE_GOAL) ?? 0) > 0;
  const goalMet = isPastEvent && hasCombinedGoal && !hasUnconvertedGoal && typeof row.IS_REVENUE_GOAL_MET === 'boolean' ? row.IS_REVENUE_GOAL_MET : null;

  return {
    eventId: row.EVENT_ID,
    eventName: row.EVENT_NAME ?? row.EVENT_ID,
    eventStartDate: toIsoDate(row.EVENT_START_DATE),
    registrationUsd: toNullableNumber(row.REGISTRATION_REVENUE_USD),
    sponsorshipUsd: toNullableNumber(row.SPONSORSHIP_REVENUE_USD),
    registrationGoal: hasUnconvertedGoal ? null : registrationGoal,
    sponsorshipGoal: hasUnconvertedGoal ? null : sponsorshipGoal,
    hasUnconverted: row.HAS_UNCONVERTED_REGISTRATION_REVENUE === true,
    registrationGoalWithheld: hasUnconvertedGoal && registrationGoal !== null,
    sponsorshipGoalWithheld: hasUnconvertedGoal && sponsorshipGoal !== null,
    isPastEvent,
    goalMet,
    ranges: HEALTH_METRICS_L2_RANGES.filter((range) => row[periodColumn('IN_PERIOD', range)] === true),
    ...mapEventPlace(row.EVENT_CITY, row.EVENT_LOCATION),
  };
}

function mapSpeakersPeriod(row: SpeakersDrilldownRow, range: HealthMetricsL2Range): HealthMetricsEventsSpeakersPeriod {
  const count = (prefix: string): number | null => toNullableNumber(row[periodColumn(`${prefix}_count`, range)]);

  return {
    range,
    submitted: count('proposals_submitted'),
    accepted: count('proposals_accepted'),
    inReview: count('proposals_in_review'),
    declined: count('proposals_declined'),
    speakers: count('speakers'),
    acceptanceRate: toNullableNumber(row[periodColumn('acceptance_rate', range)]),
    changes: HEALTH_METRICS_EVENTS_SPEAKERS_COMPARED_RANGES.includes(range)
      ? { speakers: toNullableNumber(row[periodColumn('speakers_count_change_pct', range)]) }
      : null,
  };
}

/** Tiers with no package sold in the period drop out; the rest follow the view's rank (most packages, then name). */
function mapSponsorshipPeriod(
  scope: SponsorshipSummaryRow,
  tierRows: SponsorshipSummaryRow[],
  range: HealthMetricsL2Range
): HealthMetricsEventsSponsorshipPeriod {
  // The view ranks the tiers; the name breaks ties so the order is stable.
  const tiers = tierRows
    .map((row) => ({
      name: row.NORMALIZED_TIER_NAME ?? '',
      packages: toNullableNumber(row[periodColumn('tier_package_count', range)]) ?? 0,
      rank: toNullableNumber(row[periodColumn('sort_rank', range)]) ?? Number.MAX_SAFE_INTEGER,
    }))
    .filter((tier) => tier.packages > 0)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .map(({ name, packages }) => ({ name, packages }));
  const goalUsd = toRevenueGoal(scope[periodColumn('sponsorship_revenue_goal', range)]);

  return {
    range,
    revenueUsd: toNullableNumber(scope[periodColumn('sponsorship_revenue_usd', range)]),
    goalUsd,
    tierPackages: toNullableNumber(scope[periodColumn('tier_package_count', range)]),
    addOns: toNullableNumber(scope[periodColumn('add_on_count', range)]),
    progressToGoal:
      goalUsd !== null && HEALTH_METRICS_EVENTS_SPONSORSHIP_PROGRESS_RANGES.includes(range)
        ? toNullableNumber(scope[periodColumn('progress_to_goal_pct', range)])
        : null,
    changes: HEALTH_METRICS_EVENTS_REVENUE_COMPARED_RANGES.includes(range)
      ? { revenue: toNullableNumber(scope[periodColumn('sponsorship_revenue_change_pct', range)]) }
      : null,
    tiers,
  };
}

/** Countries with no registration in the period drop out; the rest rank by registrations, then name. */
function mapGeographyPeriod(scope: GeographyScopeRow, rows: GeographyCountryRow[], range: HealthMetricsL2Range): HealthMetricsEventsGeographyPeriod {
  const ranked = rows
    .map((row): HealthMetricsEventsGeographyCountry => {
      // Only an assigned ISO code (or Kosovo's XK) keys the map and the flag, and names the country.
      const code = row.COUNTRY_CODE && HEALTH_METRICS_EVENTS_GEOGRAPHY_CODES.has(row.COUNTRY_CODE) ? row.COUNTRY_CODE : null;
      return {
        code,
        country: formatHealthMetricsCountryName(code, row.COUNTRY ?? ''),
        registrations: toNullableNumber(row[periodColumn('registration_count', range)]) ?? 0,
      };
    })
    .filter((country) => country.country !== '' && country.registrations > 0)
    .sort((a, b) => b.registrations - a.registrations || a.country.localeCompare(b.country));

  return {
    range,
    countries: toNullableNumber(scope[periodColumn('countries_count', range)]),
    changes: HEALTH_METRICS_EVENTS_AT_A_GLANCE_COMPARED_RANGES.includes(range)
      ? { countries: toNullableNumber(scope[periodColumn('countries_change_pct', range)]) }
      : null,
    registrationsByCountry: ranked,
  };
}

/** Keeps only the periods the organization ranks in the top few for; `null` when it has no id or no such period. */
function mapSpeakersOrganization(row: SpeakersDrilldownRow): HealthMetricsEventsSpeakersOrganization | null {
  if (!row.ACCOUNT_ID) return null;

  const periods = HEALTH_METRICS_L2_RANGES.flatMap((range) => {
    const rank = toNullableNumber(row[periodColumn('sort_rank', range)]);
    if (rank === null || rank > HEALTH_METRICS_EVENTS_SPEAKERS_TOP_ORGANIZATIONS) return [];
    return [{ range, rank, submitted: toNullableNumber(row[periodColumn('proposals_submitted_count', range)]) }];
  });
  if (periods.length === 0) return null;

  return { accountId: row.ACCOUNT_ID, accountName: row.ACCOUNT_NAME ?? row.ACCOUNT_ID, logoUrl: row.LOGO_URL ?? '', periods };
}

function mapSpeakerProposal(row: SpeakerProposalRow): HealthMetricsEventsSpeakersProposal | null {
  if (!row.PROPOSAL_KEY || !row.PERIOD) return null;

  return {
    proposalKey: row.PROPOSAL_KEY,
    range: row.PERIOD,
    jobTitle: row.JOB_TITLE?.trim() || null,
    organizationName: row.ACCOUNT_NAME,
    logoUrl: row.LOGO_URL ?? '',
    unaffiliated: row.IS_UNAFFILIATED_PROPOSAL === true,
    eventName: row.EVENT_NAME ?? '',
    sessionTitle: row.SESSION_TITLE ?? '',
    submissionDate: toIsoDate(row.SUBMISSION_DATE),
    status: row.SUBMISSION_STATUS_ORIGINAL ?? row.PROPOSAL_STATUS_GROUP ?? '',
    statusGroup: toSpeakersStatusGroup(row.PROPOSAL_STATUS_GROUP),
  };
}

function mapOrganization(row: OrganizationRow): HealthMetricsEventsOrganization | null {
  if (!row.ACCOUNT_ID) return null;

  return {
    accountId: row.ACCOUNT_ID,
    accountName: row.ACCOUNT_NAME ?? row.ACCOUNT_ID,
    logoUrl: row.LOGO_URL || null,
    isMember: row.IS_MEMBER === true,
    membershipTier: row.MEMBERSHIP_TIER?.trim() || null,
    registrations: toNullableNumber(row.REGISTRATIONS_COUNT),
    sponsorshipUsd: toNullableNumber(row.SPONSORSHIP_REVENUE),
    proposals: toNullableNumber(row.PROPOSALS_COUNT),
    speakers: toNullableNumber(row.SPEAKERS_COUNT),
    events: toNullableNumber(row.EVENTS_COUNT),
  };
}

/** The recent proposals table's columns as the server sorts them, each as its cell reads. Constants only, never request text. */
function speakerProposalSortColumns(): Record<HealthMetricsEventsSpeakerProposalSortKey, HealthMetricsSqlSortColumn> {
  const quote = (value: string): string => `'${value.replace(/'/g, "''")}'`;
  const statusLabels = Object.values(HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS)
    .map((group) => `WHEN proposal_status_group = ${quote(group.viewValue)} THEN ${quote(group.label)}`)
    .join(' ');
  return {
    // The speaker reads as the job title, or the session title without one.
    speaker: { expression: `COALESCE(NULLIF(${healthMetricsTrimSql('job_title')}, ''), session_title)`, kind: 'text' },
    company: {
      expression: `CASE WHEN is_unaffiliated_proposal = TRUE THEN ${quote(HEALTH_METRICS_EVENTS_SPEAKERS_INDIVIDUAL)} ELSE account_name END`,
      kind: 'text',
    },
    event: { expression: 'event_name', kind: 'text' },
    submitted: { expression: 'TO_DATE(submission_date)', kind: 'date' },
    status: { expression: `CASE ${statusLabels} ELSE COALESCE(submission_status_original, proposal_status_group) END`, kind: 'text' },
  };
}

/** Companies at events' columns as the server sorts them, each as its cell reads. Constants only, never request text. */
function organizationSortColumns(): Record<HealthMetricsEventsOrganizationsSortKey, HealthMetricsSqlSortColumn> {
  return {
    // A company with no name shows its account id, so it sorts by that.
    company: { expression: 'COALESCE(account_name, account_id)', kind: 'text' },
    // A non-member ranks lowest; a member with no tier, or a "Non-Member" one, reads "Member", an unnamed tier.
    membership: {
      expression: `CASE WHEN NOT COALESCE(is_member, FALSE) THEN 0 ELSE COALESCE(NULLIF(${healthMetricsTierRankSql('membership_tier')}, 0), 1) END`,
      kind: 'number',
    },
    registrations: { expression: 'registrations_count', kind: 'number' },
    // A zero sponsorship or proposal count reads "—", so it is empty.
    sponsorship: { expression: 'NULLIF(sponsorship_revenue, 0)', kind: 'number' },
    proposals: { expression: 'NULLIF(proposals_count, 0)', kind: 'number' },
    speakers: { expression: 'speakers_count', kind: 'number' },
    events: { expression: 'events_count', kind: 'number' },
  };
}

function toSpeakersStatusGroup(value: string | null): HealthMetricsEventsSpeakersStatusGroup | null {
  const groups = Object.keys(HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS) as HealthMetricsEventsSpeakersStatusGroup[];
  return groups.find((group) => HEALTH_METRICS_EVENTS_SPEAKERS_STATUS_GROUPS[group].viewValue === value) ?? null;
}

/** A goal of zero or less is no goal set, the same rule the view's goal-met flag uses. */
function toRevenueGoal(value: unknown): number | null {
  const goal = toNullableNumber(value);
  return goal !== null && goal > 0 ? goal : null;
}

/** The whole calendar year `yearsBack` years before this one, as the view's completed-year windows read it. */
function completedYearPredicate(yearsBack: number): string {
  const yearStart = "DATE_TRUNC('YEAR', CURRENT_DATE())";
  const start = `DATEADD(YEAR, -${yearsBack}, ${yearStart})`;
  const nextStart = yearsBack === 1 ? yearStart : `DATEADD(YEAR, -${yearsBack - 1}, ${yearStart})`;
  return `event_start_date >= ${start} AND event_start_date < ${nextStart}`;
}

/** Snowflake returns unquoted identifiers upper-cased. */
function periodColumn(prefix: string, range: HealthMetricsL2Range): string {
  return `${prefix}_${HEALTH_METRICS_L2_RANGE_COLUMN_SUFFIX[range]}`.toUpperCase();
}

function mapForecastEvent(row: ForecastEventRow): HealthMetricsEventsForecastEvent | null {
  // An event with no id cannot be selected or deep-linked, so it is dropped rather than shown.
  if (!row.EVENT_ID) return null;

  return {
    eventId: row.EVENT_ID,
    eventName: row.EVENT_NAME ?? row.EVENT_ID,
    eventStartDate: toIsoDate(row.EVENT_START_DATE),
    eventEndDate: toIsoDate(row.EVENT_END_DATE),
    forecastAvg: toNullableNumber(row.FORECAST_AVG),
    forecastLow: toNullableNumber(row.FORECAST_LOW),
    forecastHigh: toNullableNumber(row.FORECAST_HIGH),
    registrationsNow: toNullableNumber(row.REGISTRATIONS_NOW),
    priorYearSamePoint: toNullableNumber(row.PRIOR_YEAR_SAME_POINT),
    goal: toNullableNumber(row.GOAL),
    daysLeft: toDaysLeft(row.DAYS_LEFT),
    isNewEvent: row.IS_NEW_EVENT === true,
    ...mapEventPlace(row.EVENT_CITY, row.EVENT_LOCATION),
  };
}

/** dbt's virtual rule: a city or location naming online or virtual. Such a city is no place, so it is dropped. */
function mapEventPlace(city: string | null, location: string | null): Pick<HealthMetricsEventsPastEvent, 'city' | 'isVirtual'> {
  const trimmed = city?.trim() || null;
  const virtualCity = trimmed !== null && HEALTH_METRICS_EVENTS_VIRTUAL_PLACE_TERMS.includes(trimmed.toLowerCase());
  const place = (location ?? '').toLowerCase();
  const virtualLocation = HEALTH_METRICS_EVENTS_VIRTUAL_PLACE_TERMS.some((term) => place.includes(term));

  return { city: virtualCity ? null : trimmed, isVirtual: virtualCity || virtualLocation };
}

function groupCurveRows(rows: ForecastCurveRow[]): HealthMetricsEventsForecastCurveSeries[] {
  const byFormat = new Map<string, HealthMetricsEventsForecastCurveSeries>();

  for (const row of rows) {
    if (row.DAYS_TO_EVENT === null) continue;

    const format = row.EVENT_REGISTRATION_TYPE ?? UNTYPED_FORMAT_LABEL;
    const series = byFormat.get(format) ?? { format, points: [] };
    // The model marks a measured day `known`; every later day is `predicted`.
    const known = row.PRED_TYPE === 'known';
    series.points.push({
      daysToEvent: Number(row.DAYS_TO_EVENT),
      actual: known ? toNullableNumber(row.FORECAST_AVG) : null,
      forecastAvg: known ? null : toNullableNumber(row.FORECAST_AVG),
      forecastLow: known ? null : toNullableNumber(row.FORECAST_LOW),
      forecastHigh: known ? null : toNullableNumber(row.FORECAST_HIGH),
      priorYear: toNullableNumber(row.PRIOR_YEAR),
    });
    byFormat.set(format, series);
  }

  const series = [...byFormat.values()];
  series.forEach(joinForecastToToday);
  return series;
}

/** An event is a first edition only when every format is, as the headline's `BOOLAND_AGG` reads it. */
function everyRowNew(rows: { IS_NEW_EVENT: boolean | null }[]): boolean {
  return rows.length > 0 && rows.every((row) => row.IS_NEW_EVENT === true);
}

/** A closed event has no forecast, so every day is measured. */
function groupHistoryRows(rows: RegistrationHistoryRow[]): HealthMetricsEventsForecastCurveSeries[] {
  const byFormat = new Map<string, HealthMetricsEventsForecastCurveSeries>();

  for (const row of rows) {
    if (row.DAYS_TO_EVENT === null) continue;

    const format = row.EVENT_REGISTRATION_TYPE ?? UNTYPED_FORMAT_LABEL;
    const series = byFormat.get(format) ?? { format, points: [] };
    series.points.push({
      daysToEvent: Number(row.DAYS_TO_EVENT),
      actual: toNullableNumber(row.REGISTRATIONS),
      forecastAvg: null,
      forecastLow: null,
      forecastHigh: null,
      priorYear: toNullableNumber(row.PRIOR_YEAR),
    });
    byFormat.set(format, series);
  }

  return [...byFormat.values()];
}

/** Starts the forecast and its band at the last measured day, so the dashed line meets the solid one. */
function joinForecastToToday(series: HealthMetricsEventsForecastCurveSeries): void {
  const todayIndex = series.points.map((point) => point.actual !== null).lastIndexOf(true);
  if (todayIndex < 0 || todayIndex === series.points.length - 1) return;

  const today = series.points[todayIndex];

  today.forecastAvg = today.actual;
  today.forecastLow = today.actual;
  today.forecastHigh = today.actual;
}

/** The model counts days left from yesterday, negative before the event; the UI counts from today and, once a running event is past its start day, shows none. */
function toDaysLeft(value: unknown): number | null {
  const daysLeft = toNullableNumber(value);
  if (daysLeft === null || daysLeft >= 0) return null;
  return -daysLeft - 1;
}

/** A row without a year cannot be placed on the chart, so it is dropped rather than guessed. */
function mapRegistrationsGrowthYear(row: RegistrationsGrowthRow): HealthMetricsEventsRegistrationsGrowthYear | null {
  const year = toNullableNumber(row.YEAR);
  const maxYear = new Date().getUTCFullYear() + HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD;
  if (year === null || !Number.isInteger(year) || year < HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR || year > maxYear) return null;

  return {
    year,
    isPartialYear: row.IS_PARTIAL_YEAR === true,
    totalRegistrations: toNullableNumber(row.TOTAL_REGISTRATIONS),
    inPersonRegistrations: toNullableNumber(row.IN_PERSON_REGISTRATIONS),
    virtualRegistrations: toNullableNumber(row.VIRTUAL_REGISTRATIONS),
    totalAttendees: toNullableNumber(row.TOTAL_ATTENDEES),
    inPersonAttendees: toNullableNumber(row.IN_PERSON_ATTENDEES),
    virtualAttendees: toNullableNumber(row.VIRTUAL_ATTENDEES),
  };
}

function mapSnapshotWeek(row: SnapshotWeekRow): HealthMetricsEventsSnapshotWeek {
  return {
    weekStartDate: row.WEEK_START_DATE ?? '',
    weekEndDate: row.WEEK_END_DATE ?? '',
    registrations: Number(row.REGISTRATIONS ?? 0),
    registrationsDelta: Number(row.REGISTRATIONS_DELTA ?? 0),
    registrationRevenueUsd: Number(row.REGISTRATION_REVENUE_USD ?? 0),
    registrationRevenueDeltaUsd: Number(row.REGISTRATION_REVENUE_DELTA_USD ?? 0),
    inPeriod: { '7d': row.IN_7D === true, '30d': row.IN_30D === true, '90d': row.IN_90D === true },
  };
}

/**
 * One package per tier name, its lines across projects added up, and an unnamed tier as Other; tax and fee lines sell
 * no package, so they drop out here and stay in the revenue. Priciest per package first, so Diamond leads.
 */
function groupSnapshotPackages(rows: SnapshotTierRow[]): HealthMetricsEventsSnapshotPackage[] {
  const byTier = new Map<string, HealthMetricsEventsSnapshotPackage>();
  for (const row of rows) {
    const tier = row.SPONSORSHIP_TIER?.trim() || 'Other';

    const current = byTier.get(tier) ?? { tier, sold: 0, soldInPeriod: { '7d': 0, '30d': 0, '90d': 0 }, revenueUsd: 0 };
    current.sold += Number(row.SOLD ?? 0);
    current.revenueUsd += Number(row.REVENUE_USD ?? 0);
    current.soldInPeriod['7d'] += Number(row.SOLD_7D ?? 0);
    current.soldInPeriod['30d'] += Number(row.SOLD_30D ?? 0);
    current.soldInPeriod['90d'] += Number(row.SOLD_90D ?? 0);
    byTier.set(tier, current);
  }

  const unitPrice = (item: HealthMetricsEventsSnapshotPackage): number => item.revenueUsd / item.sold;
  return [...byTier.values()].filter((item) => item.sold > 0).sort((a, b) => unitPrice(b) - unitPrice(a) || a.tier.localeCompare(b.tier));
}

function toNullableNumber(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function toIsoDate(value: Date | string | null): string | null {
  if (!value) return null;

  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}
