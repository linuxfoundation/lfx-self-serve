// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi, beforeEach } from 'vitest';

const { execute, isMissingObjectError, warning, loggerError } = vi.hoisted(() => ({
  execute: vi.fn(),
  isMissingObjectError: vi.fn(() => false),
  warning: vi.fn(),
  loggerError: vi.fn(),
}));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static isMissingObjectError = isMissingObjectError;
    public static getInstance() {
      return { execute };
    }
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning, error: loggerError, debug: vi.fn(), info: vi.fn() },
}));
// validation.helper (clampInteger) imports `@lfx-one/shared/utils`, whose barrel pulls Angular and cannot
// load outside a test bed; see validation.helper.spec.ts. The real clampInteger is what runs here.
vi.mock('@lfx-one/shared/utils', () => ({}));

import {
  HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_COHORT,
  HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_TREND_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_GROUP_ATTENDANCE_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_LOW_ATTENDANCE_THRESHOLD,
  HEALTH_METRICS_ENGAGEMENT_MEETING_PARTICIPATION_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_MIN_MEETINGS_FOR_RATE,
  HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_RECIPIENTS_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_ORG_UNMEASURED,
  HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP,
  HEALTH_METRICS_ENGAGEMENT_REPRESENTATIVES_UNMEASURED,
  SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
} from '@lfx-one/shared/constants';

import { MicroserviceError } from '../errors/microservice.error';

import { HealthMetricsEngagementService, isSupportedEngagementRange } from './health-metrics-engagement.service';

import type { Request } from 'express';
import type { HealthMetricsEngagementGroupQuery } from '@lfx-one/shared/interfaces';

function query(overrides: Partial<HealthMetricsEngagementGroupQuery> = {}): HealthMetricsEngagementGroupQuery {
  return { foundationSlug: 'acme', projectSlug: null, groupType: 'all', range: 'YTD', page: 1, size: 25, sort: null, ...overrides };
}

/** The logger only reads request metadata off this, so a bare cast is enough for the service call. */
const req = {} as Request;

/** One warehouse row, every period column populated so the four-period mapping is exercised. */
function warehouseRow(overrides: Record<string, unknown> = {}) {
  return {
    COMMITTEE_ID: 'c-1',
    COMMITTEE_NAME: 'Technical Steering Committee',
    PROJECT_ID: 'p-1',
    PROJECT_SLUG: 'acme-core',
    PROJECT_NAME: 'Acme Core',
    GROUP_TYPE_LABEL: 'Governance',
    MEETING_TYPE_GROUP: 'Board',
    LAST_MET_DATE: new Date('2026-08-14T00:00:00.000Z'),
    SCOPE_GROUPS: 34,
    TOTAL_RECORDS: 34,
    DORMANT_GROUPS: 3,
    LOW_ATTENDANCE_GROUPS: 4,
    // Chip counts in filter order: Governance, SIG / TAG, Working groups.
    TYPE_GROUPS_0: 6,
    TYPE_DORMANT_GROUPS_0: 1,
    TYPE_GROUPS_1: 20,
    TYPE_DORMANT_GROUPS_1: 2,
    TYPE_GROUPS_2: 8,
    TYPE_DORMANT_GROUPS_2: 0,
    IS_PAGE_ROW: true,
    MEETINGS_COUNT_3RD_LAST_COMPLETED_YEAR: 10,
    INVITED_COUNT_3RD_LAST_COMPLETED_YEAR: 100,
    ATTENDED_COUNT_3RD_LAST_COMPLETED_YEAR: 54,
    ATTENDANCE_PCT_3RD_LAST_COMPLETED_YEAR: 0.54,
    IS_DORMANT_3RD_LAST_COMPLETED_YEAR: false,
    MEETINGS_COUNT_PREV_COMPLETED_YEAR: 11,
    INVITED_COUNT_PREV_COMPLETED_YEAR: 110,
    ATTENDED_COUNT_PREV_COMPLETED_YEAR: 64,
    ATTENDANCE_PCT_PREV_COMPLETED_YEAR: 0.58,
    IS_DORMANT_PREV_COMPLETED_YEAR: false,
    MEETINGS_COUNT_LAST_COMPLETED_YEAR: 12,
    INVITED_COUNT_LAST_COMPLETED_YEAR: 120,
    ATTENDED_COUNT_LAST_COMPLETED_YEAR: 71,
    ATTENDANCE_PCT_LAST_COMPLETED_YEAR: 0.59,
    IS_DORMANT_LAST_COMPLETED_YEAR: false,
    MEETINGS_COUNT_YTD: 8,
    INVITED_COUNT_YTD: 80,
    ATTENDED_COUNT_YTD: 50,
    ATTENDANCE_PCT_YTD: 0.62,
    IS_DORMANT_YTD: false,
    ...overrides,
  };
}

/** Last call's SQL with runs of whitespace collapsed, so assertions read like the query does. */
function lastSql(): string {
  return String(execute.mock.calls.at(-1)?.[0]).replace(/\s+/g, ' ').trim();
}

function lastBinds(): unknown[] {
  return execute.mock.calls.at(-1)?.[1] as unknown[];
}

describe('HealthMetricsEngagementService', () => {
  const service = new HealthMetricsEngagementService();

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({ rows: [warehouseRow()] });
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    warning.mockReset();
    loggerError.mockReset();
  });

  it('maps every period onto the row, oldest first', async () => {
    const response = await service.getGroupAttendance(req, query());

    expect(response.rows).toHaveLength(1);
    expect(response.rows[0]?.committeeId).toBe('c-1');
    expect(response.rows[0]?.projectId).toBe('p-1');
    expect(response.rows[0]?.lastMetDate).toBe('2026-08-14');
    // The board split under Governance reads the view's meeting type group.
    expect(response.rows[0]).toMatchObject({ groupTypeLabel: 'Governance', meetingTypeGroup: 'Board' });
    expect(lastSql()).toContain('group_type_label, meeting_type_group,');
    expect(response.rows[0]?.periods.map((period) => period.range)).toEqual(['COMPLETED_YEAR_3', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR', 'YTD']);
    expect(response.rows[0]?.periods.map((period) => period.attendancePct)).toEqual([0.54, 0.58, 0.59, 0.62]);
    expect(response.rows[0]?.periods[3]).toMatchObject({ meetingsHeld: 8, invitedCount: 80, attendedCount: 50, dormant: false });
  });

  it('keeps a null attendance null rather than folding it into a real zero', async () => {
    execute.mockResolvedValue({ rows: [warehouseRow({ ATTENDANCE_PCT_YTD: null, INVITED_COUNT_YTD: 0, IS_DORMANT_YTD: true })] });

    const response = await service.getGroupAttendance(req, query());

    expect(response.rows[0]?.periods[3]).toMatchObject({ attendancePct: null, dormant: true });
  });

  it('reads the joined totals off the first row, so the counts cover the whole scope', async () => {
    const response = await service.getGroupAttendance(req, query());

    expect(response.totalRecords).toBe(34);
    expect(response.counts).toEqual({ groups: 34, dormantGroups: 3, lowAttendanceGroups: 4 });
    expect(response.typeCounts).toEqual([
      { groupType: 'all', groups: 34, dormantGroups: 3 },
      { groupType: 'gov', groups: 6, dormantGroups: 1 },
      { groupType: 'sigtag', groups: 20, dormantGroups: 2 },
      { groupType: 'wg', groups: 8, dormantGroups: 0 },
    ]);
  });

  // The header and the chips describe the scope; only the paginator follows the selected chip.
  it('keeps the header and chip counts on the whole scope when a chip is selected', async () => {
    execute.mockResolvedValue({ rows: [warehouseRow({ TOTAL_RECORDS: 8 })] });

    const response = await service.getGroupAttendance(req, query({ groupType: 'wg' }));

    expect(response.totalRecords).toBe(8);
    expect(response.counts).toEqual({ groups: 34, dormantGroups: 3, lowAttendanceGroups: 4 });
    expect(response.typeCounts.find((count) => count.groupType === 'gov')?.groups).toBe(6);
  });

  it('reports unmeasured counts, not a real zero, when the unfiltered scope has no rows', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await service.getGroupAttendance(req, query());

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_GROUP_ATTENDANCE_UNMEASURED);
    expect(response.counts).toBeNull();
  });

  // A chip with zero matches keeps the scope's counts, so "No groups of this type" can show.
  it('keeps the scope counts, not unmeasured, when a chip matches nothing', async () => {
    const totalsOnly = Object.fromEntries(
      Object.entries(warehouseRow({ TOTAL_RECORDS: 0, TYPE_GROUPS_2: 0 })).map(([column, value]) => [column, column === 'IS_PAGE_ROW' ? null : value])
    );
    execute.mockResolvedValue({ rows: [totalsOnly] });

    const response = await service.getGroupAttendance(req, query({ groupType: 'wg' }));

    expect(response.rows).toEqual([]);
    expect(response.counts).toEqual({ groups: 34, dormantGroups: 3, lowAttendanceGroups: 4 });
    expect(response.totalRecords).toBe(0);
  });

  // A project-scoped read with no rows is likewise a real measured zero, not an unmeasured foundation.
  it('reports real zero counts, not unmeasured, when a project-scoped read matches nothing', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await service.getGroupAttendance(req, query({ projectSlug: 'acme-core' }));

    expect(response.counts).toEqual({ groups: 0, dormantGroups: 0, lowAttendanceGroups: 0 });
    expect(response.typeCounts.map((count) => count.groups)).toEqual([0, 0, 0, 0]);
  });

  // The totals join keeps one row when the page selects nothing, so a page past the end still
  // reports the real totals instead of collapsing the section into its empty state.
  it('keeps the totals for a page past the end of the filtered set', async () => {
    const totalsOnly = Object.fromEntries(
      Object.entries(warehouseRow()).map(([column, value]) => [
        column,
        column === 'IS_PAGE_ROW' || column.startsWith('PROJECT_') || column.startsWith('COMMITTEE_') ? null : value,
      ])
    );
    execute.mockResolvedValue({ rows: [totalsOnly] });

    const response = await service.getGroupAttendance(req, query({ page: 9 }));

    expect(response.rows).toEqual([]);
    expect(response.totalRecords).toBe(34);
    expect(response.counts).toEqual({ groups: 34, dormantGroups: 3, lowAttendanceGroups: 4 });
  });

  // The totals-filler row is identified by the marker column, so a group whose committee_id is null
  // stays on the page instead of being dropped while still counting toward totalRecords.
  it('keeps a page row whose committee id is null', async () => {
    execute.mockResolvedValue({ rows: [warehouseRow({ COMMITTEE_ID: null })] });

    const response = await service.getGroupAttendance(req, query());

    expect(response.rows).toHaveLength(1);
    expect(response.rows[0]?.committeeId).toBe('');
    expect(response.totalRecords).toBe(34);
  });

  it("sorts every page by the reader's column, empty values last, then the view's rank, and keeps that order after the join", async () => {
    await service.getGroupAttendance(req, query({ sort: { key: 'attendance', direction: 'desc' } }));

    const sql = lastSql();
    const rank =
      'sort_rank_ytd ASC NULLS LAST, committee_name ASC NULLS LAST, committee_id ASC NULLS LAST, project_slug ASC NULLS LAST, group_type_label ASC NULLS LAST';
    // Dormant below every rate; a group with too few meetings to rate is empty, as its "—" cell shows.
    const attendance = `CASE WHEN COALESCE(is_dormant_ytd, FALSE) THEN -1 WHEN meetings_count_ytd >= ${HEALTH_METRICS_ENGAGEMENT_MIN_MEETINGS_FOR_RATE} THEN attendance_pct_ytd END`;
    expect(sql).toContain(`ORDER BY ${attendance} DESC NULLS LAST, ${rank} LIMIT`);
    expect(sql).toContain(`ROW_NUMBER() OVER (ORDER BY ${attendance} DESC NULLS LAST, ${rank}) AS page_position`);
    expect(sql).toContain('ORDER BY page.page_position ASC NULLS LAST');

    await service.getGroupAttendance(req, query({ sort: { key: 'meetings', direction: 'asc' } }));
    expect(lastSql()).toContain(`ORDER BY NULLIF(meetings_count_ytd, 0) ASC NULLS LAST, ${rank}`);
  });

  it('selects, ranks and aggregates on the requested period suffix', async () => {
    await service.getGroupAttendance(req, query({ range: 'COMPLETED_YEAR_2' }));

    const sql = lastSql();
    // The whole tie-breaker chain, and NULLS LAST on every key: the session default ordering would
    // otherwise let a pooled connection drift a null row between pages.
    expect(sql).toContain(
      'ORDER BY sort_rank_prev_completed_year ASC NULLS LAST, committee_name ASC NULLS LAST, committee_id ASC NULLS LAST, project_slug ASC NULLS LAST, group_type_label ASC NULLS LAST'
    );
    expect(sql).toContain('COUNT_IF(is_dormant_prev_completed_year) AS dormant_groups');
    expect(sql).toContain('COUNT_IF(group_type_label IN (?) AND is_dormant_prev_completed_year) AS type_dormant_groups_0');
    expect(sql).toContain(
      'COUNT_IF(NOT COALESCE(is_dormant_prev_completed_year, FALSE) AND ROUND(attendance_pct_prev_completed_year * 100) < ? AND meetings_count_prev_completed_year >= ?) AS low_attendance_groups'
    );
    expect(sql).toContain('project_id, project_slug');
    // Totals come from an aggregate over the scoped set joined onto the page, never a window over it.
    expect(sql).toContain('LEFT JOIN page ON TRUE');
    expect(sql).toContain('TRUE AS is_page_row');
    expect(sql).not.toContain('OVER()');
    // Every period's columns ship regardless of the selected one, so the row carries all four.
    expect(sql).toContain('attendance_pct_ytd');
    expect(sql).toContain('attendance_pct_3rd_last_completed_year');
  });

  // The below-50% count binds its threshold and meeting floor ahead of the chip columns, as in SQL.
  const lowAttendanceBinds = [Math.round(HEALTH_METRICS_ENGAGEMENT_LOW_ATTENDANCE_THRESHOLD * 100), HEALTH_METRICS_ENGAGEMENT_MIN_MEETINGS_FOR_RATE];
  // Every chip's labels are bound twice in SQL order: its group count, then its dormant count.
  const chipBinds = ['Governance', 'Governance', 'SIG / TAG', 'SIG / TAG', 'Working groups', 'Working groups'];

  it('binds only the scope, the below-50% thresholds and the chip labels in all-projects scope', async () => {
    await service.getGroupAttendance(req, query());

    expect(lastBinds()).toEqual(['acme', ...lowAttendanceBinds, ...chipBinds]);
    expect(lastSql()).not.toContain('project_slug = ?');
    expect(lastBinds()).toHaveLength((lastSql().match(/\?/g) ?? []).length);
  });

  it('binds a project slug, and the selected cut once for its total and once for the page', async () => {
    await service.getGroupAttendance(req, query({ projectSlug: 'acme-core', groupType: 'wg' }));

    // 'Working groups' is the label the view emits; the cut binds that, not the committee category.
    expect(lastBinds()).toEqual(['acme', 'acme-core', ...lowAttendanceBinds, ...chipBinds, 'Working groups', 'Working groups']);
    expect(lastBinds()).toHaveLength((lastSql().match(/\?/g) ?? []).length);
    const sql = lastSql();
    expect(sql).toContain('WHERE foundation_slug = ? AND project_slug = ? )');
    expect(sql).toContain('COUNT_IF(group_type_label IN (?)) AS total_records');
    // The cut narrows the page only; the scope the totals count is never filtered by type.
    expect(sql).toContain('FROM scoped WHERE group_type_label IN (?)');
  });

  // The sub-nav's "below 50%" note: its count sits right after the dormant one, so its two binds
  // follow the scope binds and precede every chip label.
  it('counts below-50% groups only when not dormant and rated, with both thresholds bound', async () => {
    await service.getGroupAttendance(req, query());

    const sql = lastSql();
    const lowColumn =
      'COUNT_IF(NOT COALESCE(is_dormant_ytd, FALSE) AND ROUND(attendance_pct_ytd * 100) < ? AND meetings_count_ytd >= ?) AS low_attendance_groups';
    expect(sql).toContain(`COUNT_IF(is_dormant_ytd) AS dormant_groups, ${lowColumn}, COUNT_IF(group_type_label IN (?)) AS type_groups_0`);
    // Whole percent, as the bars round it: 49.6% reads "50%" and must not count as below 50%.
    expect(lastBinds().slice(1, 3)).toEqual([50, 3]);
  });

  it('reads the below-50% count as zero when the totals row leaves it null', async () => {
    execute.mockResolvedValue({ rows: [warehouseRow({ LOW_ATTENDANCE_GROUPS: null })] });

    const response = await service.getGroupAttendance(req, query());

    expect(response.counts?.lowAttendanceGroups).toBe(0);
  });

  it('adds no type predicate for the all-types cut, which has no label list', async () => {
    await service.getGroupAttendance(req, query({ groupType: 'all' }));

    expect(lastSql()).toContain('COUNT(*) AS total_records');
    expect(lastSql()).not.toContain('FROM scoped WHERE');
  });

  it('interpolates page and size only after clamping them to a safe integer range', async () => {
    await service.getGroupAttendance(req, query({ page: 3, size: 25 }));
    expect(lastSql()).toContain('LIMIT 25 OFFSET 50');

    // A hostile or malformed page/size can never reach the SQL — these are interpolated, not bound.
    await service.getGroupAttendance(req, query({ page: Number.NaN, size: 5000 }));
    expect(lastSql()).toContain('LIMIT 100 OFFSET 0');
  });

  it('returns the default response for a range the view has no columns for', async () => {
    const response = await service.getGroupAttendance(req, query({ range: 'COMPLETED_YEAR_4' }));

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_GROUP_ATTENDANCE_UNMEASURED);
    expect(execute).not.toHaveBeenCalled();
  });

  it('propagates a missing or unauthorized view rather than reporting no groups', async () => {
    execute.mockRejectedValue(new Error('Object does not exist'));
    isMissingObjectError.mockReturnValue(true);

    // `expectMissingObject` keeps the fault out of the shared circuit breaker without defaulting:
    // the zero-filled response would render the same empty state as a foundation that has none.
    await expect(service.getGroupAttendance(req, query())).rejects.toThrow('Object does not exist');
    expect(execute.mock.calls[0][2]).toEqual({ expectMissingObject: true });
    expect(warning).not.toHaveBeenCalled();
  });

  // The SDK names the fully-qualified view in its message, and the handler sends a bare
  // `BaseApiError`'s message to the client.
  it('keeps the warehouse object name out of the client response', async () => {
    // Thrown the way `SnowflakeService` throws it: a provider name and a vendor code to drop.
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_GROUP_ATTENDANCE' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service.getGroupAttendance(req, query()).catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Group attendance is unavailable right now.');
    // The raw text is what the log line records, so it must survive the wrap.
    expect(error.message).toContain('ENGAGEMENT_GROUP_ATTENDANCE');
    expect(error.statusCode).toBe(500);
    // A provider name and its vendor error code would put the warehouse back in the response.
    expect(error.toResponse()).not.toHaveProperty('service');
    expect(error.code).toBe('INTERNAL_ERROR');
  });

  // The breaker treats this as expected and logs it at `warning`, but the same SDK message covers a
  // revoked GRANT — an access-control event that has to be alertable on its own.
  it('records an alertable error for a view that is missing or no longer granted', async () => {
    execute.mockRejectedValue(new Error('Object does not exist or not authorized'));
    isMissingObjectError.mockReturnValue(true);

    await expect(service.getGroupAttendance(req, query())).rejects.toThrow('not authorized');
    // Its own operation key, so the controller's entry survives for `apiErrorHandler`.
    expect(loggerError).toHaveBeenCalledWith(req, 'get_engagement_group_attendance_missing_object', expect.any(Number), expect.any(Error), {
      snowflake_expected_missing_object: 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_GROUP_ATTENDANCE',
    });
  });

  it('leaves an ordinary Snowflake failure out of the missing-object signal', async () => {
    execute.mockRejectedValue(new Error('connection reset'));

    await expect(service.getGroupAttendance(req, query())).rejects.toThrow('connection reset');
    expect(loggerError).not.toHaveBeenCalled();
  });

  it('leaves an error that already carries a client message alone', async () => {
    execute.mockRejectedValue(new MicroserviceError('upstream said no', 503, 'SERVICE_UNAVAILABLE', { clientMessage: 'Try again shortly.' }));

    const error = (await service.getGroupAttendance(req, query()).catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Try again shortly.');
  });

  // An open circuit throws before the query runs, with no client message of its own.
  it('rewraps a Snowflake error that carries no client message, such as an open circuit', async () => {
    execute.mockRejectedValue(
      new MicroserviceError('Snowflake circuit breaker OPEN — retrying in 42s', 503, 'SNOWFLAKE_CIRCUIT_OPEN', {
        operation: 'circuit_breaker_check',
        service: 'snowflake',
      })
    );

    const error = (await service.getGroupAttendance(req, query()).catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Group attendance is unavailable right now.');
    expect(error.code).toBe('SERVICE_UNAVAILABLE');
    expect(error.toResponse()).not.toHaveProperty('service');
  });

  it('rethrows any other Snowflake failure rather than reporting an empty foundation', async () => {
    execute.mockRejectedValue(new Error('connection reset'));

    await expect(service.getGroupAttendance(req, query())).rejects.toThrow('connection reset');
    expect(warning).not.toHaveBeenCalled();
  });
});

describe('HealthMetricsEngagementService.getMeetingParticipation', () => {
  const service = new HealthMetricsEngagementService();

  /** The roll-up row the hero reads, plus the prior-period columns every delta is derived from. */
  function participationRow(overrides: Record<string, unknown> = {}) {
    return {
      MEETING_TYPE_LEVEL: 'all',
      MEETING_TYPE_GROUP: null,
      MEETING_TYPE_LABEL: 'All meetings',
      TOTAL_GROUPS_COUNT: 8,
      MEETINGS_HELD_COUNT_YTD: 12,
      INVITED_COUNT_YTD: 120,
      ATTENDED_COUNT_YTD: 84,
      ATTENDANCE_PCT_YTD: 0.7,
      ACTIVE_GROUPS_COUNT_YTD: 6,
      NEVER_ATTENDED_COUNT_YTD: 3,
      MEETINGS_HELD_COUNT_LAST_COMPLETED_YEAR: 20,
      INVITED_COUNT_LAST_COMPLETED_YEAR: 200,
      ATTENDED_COUNT_LAST_COMPLETED_YEAR: 130,
      ATTENDANCE_PCT_LAST_COMPLETED_YEAR: 0.65,
      ACTIVE_GROUPS_COUNT_LAST_COMPLETED_YEAR: 7,
      NEVER_ATTENDED_COUNT_LAST_COMPLETED_YEAR: 2,
      MEETINGS_HELD_COUNT_PREV_COMPLETED_YEAR: 16,
      ATTENDANCE_PCT_PREV_COMPLETED_YEAR: 0.6,
      MEETINGS_HELD_COUNT_3RD_LAST_COMPLETED_YEAR: 14,
      ATTENDANCE_PCT_3RD_LAST_COMPLETED_YEAR: 0.55,
      MEETINGS_HELD_COUNT_PREV_YTD: 10,
      ATTENDANCE_PCT_PREV_YTD: 0.66,
      ...overrides,
    };
  }

  beforeEach(() => {
    execute.mockReset();
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    warning.mockReset();
    loggerError.mockReset();
  });

  it('reads the all-projects roll-up and the group rows in a single query', async () => {
    execute.mockResolvedValue({ rows: [participationRow()] });

    await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(execute).toHaveBeenCalledTimes(1);
    expect(lastSql()).toContain('AND ((? IS NULL AND is_all_projects = TRUE) OR project_slug = ?) AND attendance_cohort = ? AND meeting_type_level IN (?, ?)');
    expect(execute.mock.calls[0]?.[1]).toEqual(['acme', null, null, 'total_members', 'all', 'group']);
  });

  // The view publishes one roll-up row per cohort; without the cohort the hero took whichever came back first.
  it('reads one attendance cohort in a fixed order', async () => {
    execute.mockResolvedValue({ rows: [participationRow()] });

    await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(lastBinds()).toContain(HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_COHORT);
    expect(lastSql()).toContain('ORDER BY meeting_type_level ASC, meeting_type_group ASC');
    expect(lastBinds()).toHaveLength((lastSql().match(/\?/g) ?? []).length);
  });

  // A project reads that project's own rows; the roll-up row is the all-projects scope only.
  it('binds the selected project into the scope predicate', async () => {
    execute.mockResolvedValue({ rows: [participationRow()] });

    await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: 'acme-core', range: 'YTD' });

    expect(lastBinds()).toEqual(['acme', 'acme-core', 'acme-core', 'total_members', 'all', 'group']);
    expect(lastBinds()).toHaveLength((lastSql().match(/\?/g) ?? []).length);
  });

  // The mapper reads its columns by name off the row, so a column missing from the SELECT reads
  // `undefined` and maps to a silent zero rather than failing — this is what catches that.
  it('selects every column the period mapper reads, for all four periods and their priors', () => {
    const suffixes = ['ytd', 'last_completed_year', 'prev_completed_year', '3rd_last_completed_year'];
    const columns = ['meetings_held_count', 'invited_count', 'attended_count', 'attendance_pct', 'active_groups_count', 'never_attended_count'];
    execute.mockResolvedValue({ rows: [participationRow()] });

    return service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' }).then(() => {
      const sql = lastSql();

      for (const suffix of suffixes) {
        for (const column of columns) {
          expect(sql).toContain(`${column}_${suffix}`);
        }
      }
      // YTD's prior is the only one that is not itself a selected period.
      expect(sql).toContain('attendance_pct_prev_ytd');
      expect(sql).toContain('meetings_held_count_prev_ytd');
    });
  });

  // Derived from the prior-period value columns, not the view's own `*_CHANGE_*` columns: those
  // exist for YTD only and are not in the same unit as the 0-1 shares beside them.
  it('derives each delta from the matching prior period', async () => {
    execute.mockResolvedValue({ rows: [participationRow()] });

    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });
    const periods = response.total?.periods ?? [];

    expect(periods.map((period) => period.range)).toEqual(['COMPLETED_YEAR_3', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR', 'YTD']);
    // YTD 0.70 against prev-YTD 0.66, and 12 meetings against 10.
    expect(periods[3]?.attendanceChangePp).toBeCloseTo(0.04, 10);
    expect(periods[3]?.meetingsChangePct).toBeCloseTo(0.2, 10);
    // The oldest period has no prior in the view, so it reports no movement rather than a zero.
    expect(periods[0]).toMatchObject({ attendanceChangePp: null, meetingsChangePct: null });
  });

  it('splits the roll-up from the type rows and orders the types for display', async () => {
    execute.mockResolvedValue({
      rows: [
        participationRow({ MEETING_TYPE_LEVEL: 'group', MEETING_TYPE_GROUP: 'Marketing', MEETING_TYPE_LABEL: 'Marketing' }),
        participationRow({ MEETING_TYPE_LEVEL: 'group', MEETING_TYPE_GROUP: 'Board', MEETING_TYPE_LABEL: 'Board' }),
        participationRow(),
      ],
    });

    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(response.total?.level).toBe('all');
    expect(response.rows.map((row) => row.label)).toEqual(['Board', 'Marketing']);
    // Only the board's detail belongs to the Members tab today.
    expect(response.rows.map((row) => row.governance)).toEqual([true, false]);
  });

  it('sorts an unknown group after every known one rather than dropping it', async () => {
    execute.mockResolvedValue({
      rows: [
        participationRow({ MEETING_TYPE_LEVEL: 'group', MEETING_TYPE_GROUP: 'Ambassadors', MEETING_TYPE_LABEL: 'Ambassadors' }),
        participationRow({ MEETING_TYPE_LEVEL: 'group', MEETING_TYPE_GROUP: 'Board', MEETING_TYPE_LABEL: 'Board' }),
      ],
    });

    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(response.rows.map((row) => row.label)).toEqual(['Board', 'Ambassadors']);
  });

  it('keeps a null attendance null rather than folding it into a real zero', async () => {
    execute.mockResolvedValue({ rows: [participationRow({ ATTENDANCE_PCT_YTD: null })] });

    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(response.total?.periods[3]).toMatchObject({ attendancePct: null, attendanceChangePp: null });
  });

  it('returns the empty shape for a range the view carries no columns for', async () => {
    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'COMPLETED_YEAR_4' });

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_MEETING_PARTICIPATION_UNMEASURED);
    expect(execute).not.toHaveBeenCalled();
  });

  // A null column is unmeasured, not zero — coercing it would report a real "no meetings held".
  it('keeps a null meetings-held column null rather than coercing it to zero', async () => {
    execute.mockResolvedValue({ rows: [participationRow({ MEETINGS_HELD_COUNT_YTD: null, TOTAL_GROUPS_COUNT: null })] });

    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(response.total?.periods[3]).toMatchObject({ meetingsHeld: null, meetingsChangePct: null });
    expect(response.total?.totalGroups).toBeNull();
  });

  it('reports a null total when the foundation has no roll-up row', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' });

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_MEETING_PARTICIPATION_UNMEASURED);
  });

  it('sends its own client message for a missing view rather than the warehouse object name', async () => {
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_MEETING_PARTICIPATION' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service
      .getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' })
      .catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Meeting participation is unavailable right now.');
    expect(loggerError).toHaveBeenCalledWith(req, 'get_engagement_meeting_participation_missing_object', expect.any(Number), expect.any(Error), {
      snowflake_expected_missing_object: 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_MEETING_PARTICIPATION',
    });
  });

  it('rethrows any other Snowflake failure', async () => {
    execute.mockRejectedValue(new Error('connection reset'));

    await expect(service.getMeetingParticipation(req, { foundationSlug: 'acme', projectSlug: null, range: 'YTD' })).rejects.toThrow('connection reset');
  });
});

describe('HealthMetricsEngagementService.getOrgParticipation', () => {
  const service = new HealthMetricsEngagementService();

  /** One warehouse row: the caption counts and the lapsed flag carry no period suffix. */
  function orgWarehouseRow(overrides: Record<string, unknown> = {}) {
    return {
      ACCOUNT_ID: 'a-1',
      ACCOUNT_NAME: 'Acme Motors',
      MEMBERSHIP_TIER: 'Platinum',
      IS_MEMBER: true,
      LAST_ENGAGED_DATE: new Date('2026-08-14T00:00:00.000Z'),
      DAYS_SINCE_LAST_ENGAGED: 39,
      IS_LAPSED_180D: false,
      LOGO_URL: 'https://logo.example/acme.png',
      SCOPE_ORGS_COUNT: 136,
      SCOPE_LAPSED_ORGS_COUNT: 54,
      SCOPE_MEETINGS_HELD_COUNT_YTD: 30,
      MEETINGS_ORG_TOTAL_COUNT_YTD: 27,
      MEETINGS_INVITED_COUNT_YTD: 27,
      MEETINGS_ATTENDED_COUNT_YTD: 21,
      ATTENDANCE_PCT_YTD: 0.78,
      AVG_REPS_PER_MEETING_YTD: 1.75,
      SORT_RANK_YTD: 1,
      SCOPE_MEETINGS_HELD_COUNT_LAST_COMPLETED_YEAR: 30,
      MEETINGS_ORG_TOTAL_COUNT_LAST_COMPLETED_YEAR: 26,
      MEETINGS_INVITED_COUNT_LAST_COMPLETED_YEAR: 26,
      MEETINGS_ATTENDED_COUNT_LAST_COMPLETED_YEAR: 20,
      ATTENDANCE_PCT_LAST_COMPLETED_YEAR: 0.77,
      AVG_REPS_PER_MEETING_LAST_COMPLETED_YEAR: 1.6,
      SORT_RANK_LAST_COMPLETED_YEAR: 2,
      ...overrides,
    };
  }

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({ rows: [orgWarehouseRow()] });
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    loggerError.mockReset();
    warning.mockReset();
  });

  // Search, the lapsed cut and the period pill all project these rows, so one read serves them all.
  it('reads every period in one pass, scoped to the all-projects rows', async () => {
    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastBinds()).toEqual(['acme', null, null]);
    expect(lastSql()).toContain('WHERE v.foundation_slug = ? AND ((? IS NULL AND is_all_projects = TRUE) OR project_slug = ?)');
    expect(response.rows[0]?.periods.map((period) => period.range)).toEqual(['COMPLETED_YEAR_3', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR', 'YTD']);
    expect(response.rows[0]?.periods[3]).toMatchObject({ meetingsTotal: 27, attendedCount: 21, attendancePct: 0.78, avgReps: 1.75, sortRank: 1 });
  });

  // The mapping has one row per account, so the left join adds the logo without adding or dropping orgs.
  it('joins each company to its logo, and reads no logo as empty', async () => {
    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).toContain('LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ACCOUNT_TO_CDEV_ORG_MAPPING logos ON logos.account_id = v.account_id');
    expect(lastSql()).toContain('v.account_id, v.account_name, v.membership_tier, v.is_member,');
    expect(response.rows[0]?.logoUrl).toBe('https://logo.example/acme.png');

    execute.mockResolvedValue({ rows: [orgWarehouseRow({ LOGO_URL: null })] });
    expect((await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null })).rows[0]?.logoUrl).toBe('');
  });

  it('keeps the view tier as-is, because this view is not member-only', async () => {
    execute.mockResolvedValue({ rows: [orgWarehouseRow({ MEMBERSHIP_TIER: 'Non-Member', IS_MEMBER: false })] });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows[0]).toMatchObject({ membershipTier: 'Non-Member', isMember: false });
  });

  // A `COUNT(*)` here would only ever match the row count, which is the same number by accident.
  it('reads the denormalized caption counts off a row rather than counting the rows', async () => {
    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).not.toContain('COUNT(');
    expect(response.counts).toEqual({ orgs: 136, lapsedOrgs: 54 });
  });

  it('keeps an unmeasured rate and rank null rather than folding them into a real zero', async () => {
    execute.mockResolvedValue({ rows: [orgWarehouseRow({ ATTENDANCE_PCT_YTD: null, AVG_REPS_PER_MEETING_YTD: null, SORT_RANK_YTD: null })] });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows[0]?.periods[3]).toMatchObject({ attendancePct: null, avgReps: null, sortRank: null });
  });

  // A null attended/total column is unmeasured, not zero — coercing it would report a real "no attendance".
  it('keeps a null attended-count and meetings-total column null rather than coercing it to zero', async () => {
    execute.mockResolvedValue({ rows: [orgWarehouseRow({ MEETINGS_ATTENDED_COUNT_YTD: null, MEETINGS_ORG_TOTAL_COUNT_YTD: null })] });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows[0]?.periods[3]).toMatchObject({ attendedCount: null, meetingsTotal: null });
  });

  it('reports no counts at all when the view leaves the scope count null on rows that exist', async () => {
    execute.mockResolvedValue({ rows: [orgWarehouseRow({ SCOPE_ORGS_COUNT: null })] });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows).toHaveLength(1);
    expect(response.counts).toBeNull();
  });

  // The view also publishes per-meeting-type and per-committee slices, so without this an org was listed once per slice.
  it('reads only the row that covers every meeting type and committee', async () => {
    await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).toContain(
      'AND ((? IS NULL AND is_all_projects = TRUE) OR project_slug = ?) AND v.is_all_meeting_types = TRUE AND v.is_all_committees = TRUE ORDER BY'
    );
    expect(lastBinds()).toEqual(['acme', null, null]);
  });

  // The client sorts and searches this payload in memory, so the read carries its own ceiling.
  it('caps the read rather than letting warehouse cardinality size the response', async () => {
    await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    // One past the cap: a scope of exactly the cap must not be reported as truncated.
    expect(lastSql()).toContain(`LIMIT ${HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP + 1}`);
  });

  // A capped read keeps the ranked head, so the cut runs on the best rank across the periods.
  it('orders the cut by the best rank across periods rather than alphabetically', async () => {
    await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).toContain('ORDER BY LEAST(');
    expect(lastSql()).toContain('IFNULL(sort_rank_ytd, 2147483647)');
    // Two accounts can share a name, and a tie at the cap boundary would drop a different org per read.
    expect(lastSql()).toContain('v.account_name ASC NULLS LAST, v.account_id ASC NULLS LAST');
  });

  it('truncates to the cap and says so out loud when the scope overruns it', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP + 1 }, () => orgWarehouseRow()) });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows).toHaveLength(HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_engagement_org_participation', 'Organization rows hit the read cap', {
      foundation_slug: 'acme',
      row_cap: HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP,
    });
  });

  it('stays quiet for a scope of exactly the cap, which is complete rather than truncated', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP }, () => orgWarehouseRow()) });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows).toHaveLength(HEALTH_METRICS_ENGAGEMENT_ORG_ROW_CAP);
    expect(warning).not.toHaveBeenCalled();
  });

  it('reports the zeroed default for an empty scope instead of reading an absent first row', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_ORG_UNMEASURED);
  });

  it('sends its own client message for a missing view rather than the warehouse object name', async () => {
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ORG_PARTICIPATION' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service
      .getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null })
      .catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Company participation is unavailable right now.');
  });

  it('rethrows any other Snowflake failure', async () => {
    execute.mockRejectedValue(new Error('connection reset'));

    await expect(service.getOrgParticipation(req, { foundationSlug: 'acme', projectSlug: null })).rejects.toThrow('connection reset');
  });
});

describe('HealthMetricsEngagementService.getNonMemberParticipation', () => {
  const service = new HealthMetricsEngagementService();

  /** One warehouse row: the caption count and the measures all carry a period suffix. */
  function nonMemberWarehouseRow(overrides: Record<string, unknown> = {}) {
    return {
      ACCOUNT_ID: 'a-1',
      ACCOUNT_NAME: 'Acme Motors',
      LOGO_URL: 'https://logo.example/acme.png',
      SCOPE_ORGS_COUNT_3RD_LAST_COMPLETED_YEAR: 41,
      SCOPE_ORGS_COUNT_PREV_COMPLETED_YEAR: 37,
      SCOPE_ORGS_COUNT_LAST_COMPLETED_YEAR: 33,
      SCOPE_ORGS_COUNT_YTD: 19,
      MEETINGS_ATTENDED_COUNT_YTD: 12,
      DISTINCT_PEOPLE_COUNT_YTD: 4,
      SORT_RANK_YTD: 1,
      MEETINGS_ATTENDED_COUNT_LAST_COMPLETED_YEAR: 8,
      DISTINCT_PEOPLE_COUNT_LAST_COMPLETED_YEAR: 3,
      SORT_RANK_LAST_COMPLETED_YEAR: 2,
      ...overrides,
    };
  }

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({ rows: [nonMemberWarehouseRow()] });
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    loggerError.mockReset();
    warning.mockReset();
  });

  // The period pill projects these rows client-side, so one read has to serve every period.
  it('reads every period in one pass, scoped to the foundation', async () => {
    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    // The table shows no dates, so the read selects none.
    expect(lastSql()).toContain('scope_orgs_count_ytd, meetings_attended_count_ytd');
    expect(lastSql()).not.toContain('first_seen_date');
    expect(lastSql()).not.toContain('last_attended_date');

    expect(lastBinds()).toEqual(['acme']);
    expect(response.rows[0]?.periods.map((period) => period.range)).toEqual(['COMPLETED_YEAR_3', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR', 'YTD']);
    expect(response.rows[0]?.periods[3]).toMatchObject({ meetingsAttended: 12, distinctPeople: 4, sortRank: 1 });
  });

  // The view has no project key at all, so a project predicate would filter on a column that is absent.
  it('sends no project predicate, because the view is foundation-scoped', async () => {
    await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(lastSql()).not.toContain('project_slug');
    expect(lastSql()).not.toContain('is_all_projects');
  });

  // The unsuffixed count is all time; a `COUNT(*)` here would count rows, not active organizations.
  it('reads each period caption count off a row rather than the all-time count or a row count', async () => {
    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(lastSql()).not.toContain('COUNT(');
    expect(lastSql()).not.toMatch(/scope_orgs_count,/);
    expect(response.counts).toEqual([
      { range: 'COMPLETED_YEAR_3', orgs: 41 },
      { range: 'COMPLETED_YEAR_2', orgs: 37 },
      { range: 'COMPLETED_YEAR', orgs: 33 },
      { range: 'YTD', orgs: 19 },
    ]);
  });

  it('keeps an unranked row null rather than folding it into a real zero', async () => {
    execute.mockResolvedValue({ rows: [nonMemberWarehouseRow({ SORT_RANK_YTD: null })] });

    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(response.rows[0]?.periods[3]).toMatchObject({ sortRank: null, meetingsAttended: 12 });
  });

  // A null attended/people column is unmeasured, not zero — coercing it would report a real "no attendance".
  it('keeps a null attended-count and distinct-people column null rather than coercing it to zero', async () => {
    execute.mockResolvedValue({ rows: [nonMemberWarehouseRow({ MEETINGS_ATTENDED_COUNT_YTD: null, DISTINCT_PEOPLE_COUNT_YTD: null })] });

    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(response.rows[0]?.periods[3]).toMatchObject({ meetingsAttended: null, distinctPeople: null });
  });

  it('reports no counts at all when the view leaves any period scope count null on rows that exist', async () => {
    execute.mockResolvedValue({ rows: [nonMemberWarehouseRow({ SCOPE_ORGS_COUNT_PREV_COMPLETED_YEAR: null })] });

    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(response.rows).toHaveLength(1);
    expect(response.counts).toBeNull();
  });

  // The client sorts and pages this payload in memory, so the read carries its own ceiling.
  it('caps the read and orders the cut by the best rank across periods', async () => {
    await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    // One past the cap: a scope of exactly the cap must not be reported as truncated.
    expect(lastSql()).toContain(`LIMIT ${HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP + 1}`);
    expect(lastSql()).toContain('ORDER BY LEAST(');
    expect(lastSql()).toContain('IFNULL(sort_rank_ytd, 2147483647)');
    // Two accounts can share a name, and a tie at the cap boundary would drop a different org per read.
    expect(lastSql()).toContain('v.account_name ASC NULLS LAST, v.account_id ASC NULLS LAST');
  });

  it('joins each company to its logo, and reads no logo as empty', async () => {
    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(lastSql()).toContain(
      'LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ACCOUNT_TO_CDEV_ORG_MAPPING logos ON logos.account_id = v.account_id WHERE v.foundation_slug = ?'
    );
    expect(response.rows[0]?.logoUrl).toBe('https://logo.example/acme.png');

    execute.mockResolvedValue({ rows: [nonMemberWarehouseRow({ LOGO_URL: null })] });
    expect((await service.getNonMemberParticipation(req, { foundationSlug: 'acme' })).rows[0]?.logoUrl).toBe('');
  });

  it('truncates to the cap and says so out loud when the scope overruns it', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP + 1 }, () => nonMemberWarehouseRow()) });

    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(response.rows).toHaveLength(HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_engagement_non_member_participation', 'Non-member rows hit the read cap', {
      foundation_slug: 'acme',
      row_cap: HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP,
    });
  });

  it('stays quiet for a scope of exactly the cap, which is complete rather than truncated', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP }, () => nonMemberWarehouseRow()) });

    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(response.rows).toHaveLength(HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_ROW_CAP);
    expect(warning).not.toHaveBeenCalled();
  });

  it('reports the zeroed default for an empty scope instead of reading an absent first row', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await service.getNonMemberParticipation(req, { foundationSlug: 'acme' });

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_NON_MEMBER_UNMEASURED);
  });

  it('sends its own client message for a missing view rather than the warehouse object name', async () => {
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_NON_MEMBER_PARTICIPATION' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service.getNonMemberParticipation(req, { foundationSlug: 'acme' }).catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Non-member participation is unavailable right now.');
  });

  it('rethrows any other Snowflake failure', async () => {
    execute.mockRejectedValue(new Error('connection reset'));

    await expect(service.getNonMemberParticipation(req, { foundationSlug: 'acme' })).rejects.toThrow('connection reset');
  });
});

describe('HealthMetricsEngagementService.getRepresentatives', () => {
  const service = new HealthMetricsEngagementService();

  /** The column suffix each period is read under, newest first as the fixture writes them. */
  const SUFFIXES = ['YTD', 'LAST_COMPLETED_YEAR', 'PREV_COMPLETED_YEAR', '3RD_LAST_COMPLETED_YEAR'];

  /** One warehouse row: unlike the other views, every caption count here carries a period suffix. */
  function repWarehouseRow(overrides: Record<string, unknown> = {}) {
    const periods = SUFFIXES.reduce<Record<string, unknown>>(
      (columns, suffix, index) => ({
        ...columns,
        [`MEETINGS_INVITED_COUNT_${suffix}`]: 6,
        [`MEETINGS_ATTENDED_COUNT_${suffix}`]: 2 + index,
        [`HAS_NEVER_ATTENDED_${suffix}`]: false,
        [`IS_LAPSED_${suffix}`]: false,
        [`SCOPE_REPS_COUNT_${suffix}`]: 486 + index,
        [`SCOPE_NEVER_ATTENDED_REPS_COUNT_${suffix}`]: 112,
        [`SORT_RANK_${suffix}`]: index + 1,
      }),
      {}
    );

    return {
      REP_KEY: 'r-1',
      PERSON_DISPLAY_NAME: 'Dana Fields',
      IS_IDENTITY_UNRESOLVED: false,
      ACCOUNT_NAME: 'Acme Motors',
      PERSON_JOB_TITLE: 'Head of OSPO',
      COMMITTEE_NAME: 'Technical Steering Committee',
      LAST_ATTENDED_DATE: new Date('2026-08-14T00:00:00.000Z'),
      ...periods,
      ...overrides,
    };
  }

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({ rows: [repWarehouseRow()] });
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    loggerError.mockReset();
    warning.mockReset();
  });

  // The period pill projects these rows client-side, so one read has to serve every period.
  it('reads every period in one pass, scoped to the foundation', async () => {
    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastBinds()).toEqual(['acme', null, null]);
    expect(lastSql()).toContain('WHERE foundation_slug = ? AND ((? IS NULL AND is_all_projects = TRUE) OR project_slug = ?)');
    expect(response.rows[0]?.periods.map((period) => period.range)).toEqual(['COMPLETED_YEAR_3', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR', 'YTD']);
    expect(response.rows[0]).toMatchObject({
      key: 'r-1',
      personName: 'Dana Fields',
      identityUnresolved: false,
      accountName: 'Acme Motors',
      jobTitle: 'Head of OSPO',
      committeeName: 'Technical Steering Committee',
      lastAttendedDate: '2026-08-14',
    });
    expect(lastSql()).toContain('account_name, person_job_title, committee_name,');
    expect(response.rows[0]?.periods[3]).toEqual({ range: 'YTD', meetingsInvited: 6, meetingsAttended: 2, neverAttended: false, lapsed: false, sortRank: 1 });
  });

  // Without the roll-up guard, all-projects scope would read the roll-up and every project row together.
  it('binds the selected project, and reads each row caption for the scope that row belongs to', async () => {
    execute.mockResolvedValue({ rows: [repWarehouseRow({ IS_IDENTITY_UNRESOLVED: true })] });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: 'acme-core' });

    expect(lastBinds()).toEqual(['acme', 'acme-core', 'acme-core']);
    expect(lastBinds()).toHaveLength((lastSql().match(/\?/g) ?? []).length);
    expect(lastSql()).toContain('IFF(is_all_projects, scope_reps_count_all_projects_ytd, scope_reps_count_ytd) AS scope_reps_count_ytd');
    expect(lastSql()).toContain(
      'IFF(is_all_projects, scope_never_attended_reps_count_all_projects_ytd, scope_never_attended_reps_count_ytd) AS scope_never_attended_reps_count_ytd'
    );
    expect(response.rows[0]).toMatchObject({ identityUnresolved: true });
  });

  // A null invited/attended column is unmeasured, not zero — coercing it would report a real "never invited".
  it('keeps a null invited-count and attended-count column null rather than coercing it to zero', async () => {
    execute.mockResolvedValue({ rows: [repWarehouseRow({ MEETINGS_INVITED_COUNT_YTD: null, MEETINGS_ATTENDED_COUNT_YTD: null })] });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows[0]?.periods[3]).toMatchObject({ meetingsInvited: null, meetingsAttended: null });
  });

  // The view owns these metrics. Re-deriving never-attended or lapsed from rolled-up project rows
  // restates a definition dbt publishes, and OR-ing the per-project flags gets it wrong outright:
  // someone who attended under one project and no-showed under another has attended.
  it('reads the published rows and flags rather than aggregating them', async () => {
    await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).not.toContain('GROUP BY');
    expect(lastSql()).not.toContain('BOOLOR_AGG(');
    expect(lastSql()).not.toContain('SUM(');
    expect(lastSql()).not.toContain('MAX(');
    expect(lastSql()).toContain('has_never_attended_ytd');
  });

  // The person key may hold a lowercased email, so it is never read and never mapped. Asserting on
  // the value, not the column name: the name alone could not appear whatever the SELECT asked for.
  it('never reads the person key into the response', async () => {
    execute.mockResolvedValueOnce({ rows: [repWarehouseRow({ PERSON_KEY: 'dana.fields@acme-motors.example' })] });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).not.toContain('person_key');
    expect(JSON.stringify(response)).not.toContain('dana.fields@acme-motors.example');
    expect(Object.keys(response.rows[0] ?? {})).not.toContain('personKey');
  });

  // Unlike the org and non-member captions, this view counts its scope per period.
  it('reads a caption count pair for every period off a row rather than counting the rows', async () => {
    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).not.toContain('COUNT(');
    expect(response.counts).toEqual([
      { range: 'COMPLETED_YEAR_3', reps: 489, neverAttendedReps: 112 },
      { range: 'COMPLETED_YEAR_2', reps: 488, neverAttendedReps: 112 },
      { range: 'COMPLETED_YEAR', reps: 487, neverAttendedReps: 112 },
      { range: 'YTD', reps: 486, neverAttendedReps: 112 },
    ]);
  });

  // A zero in one period would caption a full table as empty, so a single null drops the whole set.
  it('reports no counts at all when any period leaves its scope count null', async () => {
    execute.mockResolvedValue({ rows: [repWarehouseRow({ SCOPE_REPS_COUNT_PREV_COMPLETED_YEAR: null })] });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows).toHaveLength(1);
    expect(response.counts).toBeNull();
  });

  it('carries the view flags through rather than re-deriving them from the last attended date', async () => {
    execute.mockResolvedValue({ rows: [repWarehouseRow({ LAST_ATTENDED_DATE: null, HAS_NEVER_ATTENDED_YTD: true, IS_LAPSED_LAST_COMPLETED_YEAR: true })] });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows[0]?.lastAttendedDate).toBeNull();
    expect(response.rows[0]?.periods[3]).toMatchObject({ neverAttended: true, lapsed: false });
    expect(response.rows[0]?.periods[2]).toMatchObject({ neverAttended: false, lapsed: true });
  });

  // The client sorts, filters and pages this payload in memory, so the read carries its own ceiling.
  it('caps the read and orders the cut by the best rank across periods', async () => {
    await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    // One past the cap: a scope of exactly the cap must not be reported as truncated.
    expect(lastSql()).toContain(`LIMIT ${HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP + 1}`);
    // The capped head has to hold every period's top ranks; the client re-sorts per period.
    expect(lastSql()).toContain(
      'ORDER BY LEAST(IFNULL(sort_rank_3rd_last_completed_year, 2147483647), IFNULL(sort_rank_prev_completed_year, 2147483647), IFNULL(sort_rank_last_completed_year, 2147483647), IFNULL(sort_rank_ytd, 2147483647)) ASC'
    );
    // Two people can share a name, and a tie at the cap boundary would drop a different one per read.
    expect(lastSql()).toContain('rep_key ASC');
  });

  it('truncates to the cap and says so out loud when the scope overruns it', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP + 1 }, () => repWarehouseRow()) });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows).toHaveLength(HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_engagement_representatives', 'Representative rows hit the read cap', {
      foundation_slug: 'acme',
      row_cap: HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP,
    });
  });

  it('stays quiet for a scope of exactly the cap, which is complete rather than truncated', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP }, () => repWarehouseRow()) });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.rows).toHaveLength(HEALTH_METRICS_ENGAGEMENT_REP_ROW_CAP);
    expect(warning).not.toHaveBeenCalled();
  });

  it('reports the zeroed default for an empty scope instead of reading an absent first row', async () => {
    execute.mockResolvedValue({ rows: [] });

    const response = await service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response).toEqual(HEALTH_METRICS_ENGAGEMENT_REPRESENTATIVES_UNMEASURED);
  });

  it('sends its own client message for a missing view rather than the warehouse object name', async () => {
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_REPRESENTATIVES' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service
      .getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null })
      .catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Representatives are unavailable right now.');
  });

  it('rethrows any other Snowflake failure', async () => {
    execute.mockRejectedValue(new Error('connection reset'));

    await expect(service.getRepresentatives(req, { foundationSlug: 'acme', projectSlug: null })).rejects.toThrow('connection reset');
  });
});

describe('HealthMetricsEngagementService.getAttendanceTrend', () => {
  const service = new HealthMetricsEngagementService();

  /** One warehouse month; Snowflake returns NUMBER(38,6) columns as strings. */
  function monthRow(overrides: Record<string, unknown> = {}) {
    return {
      MONTH_START_DATE: '2026-09-01',
      MEETINGS_HELD_COUNT: 70,
      INVITED_COUNT: 2946,
      ATTENDED_COUNT: 460,
      ATTENDANCE_PCT: '0.156144',
      ATTENDANCE_PCT_CHANGE_PP: '0.014512',
      ...overrides,
    };
  }

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({ rows: [monthRow()] });
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
  });

  // A null slug reads the foundation roll-up; summing project rows would double-count shared meetings.
  it('reads the foundation roll-up oldest first when no project is selected', async () => {
    await service.getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ATTENDANCE_MONTHLY');
    expect(lastSql()).toContain('((? IS NULL AND is_all_projects = TRUE) OR project_slug = ?)');
    expect(lastSql()).toContain('ORDER BY month_start_date ASC');
    expect(lastBinds()).toEqual(['acme', null, null, 'total_members']);
  });

  // The view publishes one row per month per cohort; without the cohort each month got three candidates.
  it('reads one attendance cohort', async () => {
    await service.getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: null });

    expect(lastSql()).toContain('AND attendance_cohort = ? ORDER BY month_start_date ASC');
    expect(lastBinds()).toHaveLength((lastSql().match(/\?/g) ?? []).length);
  });

  it('scopes to the selected project', async () => {
    await service.getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: 'acme-core' });

    expect(lastBinds()).toEqual(['acme', 'acme-core', 'acme-core', 'total_members']);
  });

  it('maps each month, converting the string decimals and keeping a null rate null', async () => {
    execute.mockResolvedValue({
      rows: [
        monthRow({
          MONTH_START_DATE: new Date('2026-08-01T00:00:00Z'),
          MEETINGS_HELD_COUNT: 0,
          INVITED_COUNT: 0,
          ATTENDED_COUNT: 0,
          ATTENDANCE_PCT: null,
          ATTENDANCE_PCT_CHANGE_PP: null,
        }),
        monthRow(),
      ],
    });

    const response = await service.getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.months).toEqual([
      { monthStartDate: '2026-08-01', meetingsHeld: 0, invited: 0, attended: 0, attendancePct: null, attendanceChangePp: null },
      { monthStartDate: '2026-09-01', meetingsHeld: 70, invited: 2946, attended: 460, attendancePct: 0.156144, attendanceChangePp: 0.014512 },
    ]);
  });

  it('drops a row with no month rather than placing it on the axis', async () => {
    execute.mockResolvedValue({ rows: [monthRow({ MONTH_START_DATE: null }), monthRow()] });

    const response = await service.getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: null });

    expect(response.months.map((month) => month.monthStartDate)).toEqual(['2026-09-01']);
  });

  it('reports the unmeasured shape for a scope the view has no rows for', async () => {
    execute.mockResolvedValue({ rows: [] });

    expect(await service.getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: 'unknown' })).toEqual(
      HEALTH_METRICS_ENGAGEMENT_ATTENDANCE_TREND_UNMEASURED
    );
  });

  it('sends its own client message for a missing view rather than the warehouse object name', async () => {
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ATTENDANCE_MONTHLY' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service
      .getAttendanceTrend(req, { foundationSlug: 'acme', projectSlug: null })
      .catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Attendance trend is unavailable right now.');
  });
});

describe('HealthMetricsEngagementService.getNewsletterPerformance', () => {
  const service = new HealthMetricsEngagementService();
  const summaryRow = {
    SUBSCRIBERS_COUNT_YTD: '1490.0000000000',
    SUBSCRIBERS_GROWTH_PCT_YTD: '0.2074554295',
    SUBSCRIBERS_GROWTH_BASELINE_DATE_YTD: '2026-08-10',
    NEWSLETTERS_SENT_COUNT_YTD: 11,
    AVG_OPEN_RATE_YTD: '0.446491661709',
    AVG_CLICK_RATE_YTD: '0.056694394491',
    AVG_CLICK_TO_OPEN_RATE_YTD: '0.127973100791',
    AVG_DELIVERY_RATE_YTD: '0.964348951627',
    NEWSLETTERS_SENT_COUNT_COMPLETED_YEAR: 0,
  };
  const newsletterRow = {
    NEWSLETTER_KEY: 'lfx_v2_n1',
    NEWSLETTER_NAME: 'Monthly: Latest',
    SENT_DATE: '2026-10-26',
    HAS_ENGAGEMENT_DATA: true,
    AUDIENCE_COUNT: '1490.0000000000',
    FAILED_COUNT: 61,
    UNIQUE_OPENS_COUNT: 647,
    TOTAL_OPENS_COUNT: 997,
    UNIQUE_CLICKS_COUNT: 76,
    TOTAL_CLICKS_COUNT: 1462,
    OPEN_RATE: '0.4342281879',
    CLICK_RATE: '0.0510067114',
    CLICK_TO_OPEN_RATE: '0.1174652241',
  };

  /** Answers each of the two reads by the view it names. */
  function respond(summary: unknown[], newsletters: unknown[]): void {
    execute.mockImplementation(async (sql: string) => ({ rows: sql.includes('NEWSLETTER_ENGAGEMENT_SUMMARY') ? summary : newsletters }));
  }

  function sqlFor(view: string): string {
    return String(execute.mock.calls.find((call) => String(call[0]).includes(view))?.[0]).replace(/\s+/g, ' ');
  }

  beforeEach(() => {
    execute.mockReset();
    respond([summaryRow], [newsletterRow]);
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    warning.mockReset();
  });

  it('reads every period of the summary and every newsletter, latest first, scoped to the foundation', async () => {
    const response = await service.getNewsletterPerformance(req, { foundationSlug: 'acme' });

    expect(execute.mock.calls.map((call) => call[1])).toEqual([['acme'], ['acme']]);
    expect(sqlFor('NEWSLETTER_ENGAGEMENT_SUMMARY')).toContain('avg_delivery_rate_3rd_last_completed_year AS avg_delivery_rate_COMPLETED_YEAR_3');
    expect(sqlFor('NEWSLETTER_ENGAGEMENT_BY_NEWSLETTER')).toContain(
      `ORDER BY sort_rank ASC NULLS LAST, newsletter_key ASC LIMIT ${HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP + 1}`
    );
    expect(response.measured).toBe(true);
    expect(response.periods.YTD).toEqual({
      subscribers: 1490,
      subscribersGrowth: 0.2074554295,
      growthBaselineDate: '2026-08-10',
      newslettersSent: 11,
      avgOpenRate: 0.446491661709,
      avgClickRate: 0.056694394491,
      avgClickToOpenRate: 0.127973100791,
      avgDeliveryRate: 0.964348951627,
    });
    expect(response.periods.COMPLETED_YEAR).toMatchObject({ newslettersSent: 0, subscribers: null });
    expect(response.newsletters).toEqual([
      {
        key: 'lfx_v2_n1',
        name: 'Monthly: Latest',
        sentDate: '2026-10-26',
        hasEngagementData: true,
        recipients: 1490,
        failed: 61,
        uniqueOpens: 647,
        totalOpens: 997,
        uniqueClicks: 76,
        totalClicks: 1462,
        openRate: 0.4342281879,
        clickRate: 0.0510067114,
        clickToOpenRate: 0.1174652241,
      },
    ]);
  });

  it('drops a newsletter without a key, names an unnamed one, and keeps nulls where there is no engagement data', async () => {
    respond(
      [summaryRow],
      [
        { ...newsletterRow, NEWSLETTER_KEY: ' ' },
        { NEWSLETTER_KEY: 'n2', NEWSLETTER_NAME: null, SENT_DATE: '2026-09-01', HAS_ENGAGEMENT_DATA: false, AUDIENCE_COUNT: 900, OPEN_RATE: null },
      ]
    );

    const response = await service.getNewsletterPerformance(req, { foundationSlug: 'acme' });

    expect(response.newsletters).toHaveLength(1);
    expect(response.newsletters[0]).toMatchObject({
      key: 'n2',
      name: 'Untitled newsletter',
      hasEngagementData: false,
      recipients: 900,
      openRate: null,
      failed: null,
    });
  });

  it('answers unmeasured for a foundation without a summary row', async () => {
    respond([], [newsletterRow]);

    await expect(service.getNewsletterPerformance(req, { foundationSlug: 'acme' })).resolves.toEqual(HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_UNMEASURED);
  });

  it('keeps the latest newsletters and warns when the read hits its cap', async () => {
    respond(
      [summaryRow],
      Array.from({ length: HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP + 1 }, (_, index) => ({ ...newsletterRow, NEWSLETTER_KEY: `n${index}` }))
    );

    const response = await service.getNewsletterPerformance(req, { foundationSlug: 'acme' });

    expect(response.newsletters).toHaveLength(HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_ROW_CAP);
    expect(response.newsletters[0]?.key).toBe('n0');
    expect(warning).toHaveBeenCalledWith(req, 'get_engagement_newsletter_performance', 'Newsletter rows hit the read cap', expect.anything());
  });

  it('names the section when a view is missing', async () => {
    execute.mockRejectedValue(
      new MicroserviceError("Object 'ANALYTICS.PLATINUM_LFX_ONE.NEWSLETTER_ENGAGEMENT_SUMMARY' does not exist", 500, 'SNOWFLAKE_QUERY_ERROR', {
        operation: 'snowflake_execute',
        service: 'snowflake',
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
      })
    );
    isMissingObjectError.mockReturnValue(true);

    const error = (await service.getNewsletterPerformance(req, { foundationSlug: 'acme' }).catch((thrown: unknown) => thrown)) as MicroserviceError;

    expect(error.toResponse()['error']).toBe('Newsletter performance is unavailable right now.');
  });
});

describe('HealthMetricsEngagementService.getNewsletterRecipients', () => {
  const service = new HealthMetricsEngagementService();
  // Synthetic recipients: the names are placeholders and the organizations come from the synthetic-org fixtures.
  const recipientRow = (overrides: Record<string, unknown> = {}) => ({
    NEWSLETTER_KEY: 'lfx_v2_n1',
    NEWSLETTER_NAME: 'Monthly: Latest',
    SENT_AT: '2026-10-26T16:31:37Z',
    ENGAGEMENT_RANK: 1,
    RECIPIENT_NAME: 'Recipient Alpha',
    ORGANIZATION_NAME: 'Acme Motors',
    DELIVERY_STATUS: 'Delivered',
    ENGAGEMENT_SEGMENT: 'opened',
    IS_CLICKED: true,
    OPEN_COUNT: 1,
    LAST_OPENED_AT: '2026-10-26T16:31:41Z',
    CLICK_COUNT: '545',
    LAST_CLICKED_AT: '2026-10-26T16:35:58Z',
    ...overrides,
  });

  beforeEach(() => {
    execute.mockReset();
    execute.mockResolvedValue({ rows: [recipientRow()] });
    isMissingObjectError.mockReset();
    isMissingObjectError.mockReturnValue(false);
    warning.mockReset();
  });

  it('reads the latest newsletter’s recipients, most engaged first, scoped to the foundation and without their email', async () => {
    const response = await service.getNewsletterRecipients(req, { foundationSlug: 'acme' });

    expect(lastBinds()).toEqual(['acme']);
    expect(lastSql()).toContain('AND newsletter_sort_rank = 1');
    expect(lastSql()).toContain(`ORDER BY engagement_rank ASC NULLS LAST, _key ASC LIMIT ${HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP + 1}`);
    // Neither the email nor the row key is selected; the key only breaks ties in the order.
    const selectList = lastSql().slice(0, lastSql().indexOf(' FROM '));
    expect(selectList).not.toMatch(/email|\b_key\b/i);
    expect(lastSql()).not.toMatch(/email/i);
    expect(response).toEqual({
      newsletter: { key: 'lfx_v2_n1', name: 'Monthly: Latest', sentDate: '2026-10-26' },
      recipients: [
        {
          rank: 1,
          name: 'Recipient Alpha',
          organization: 'Acme Motors',
          deliveryStatus: 'Delivered',
          segment: 'opened',
          clicked: true,
          opens: 1,
          lastOpenedAt: '2026-10-26T16:31:41Z',
          clicks: 545,
          lastClickedAt: '2026-10-26T16:35:58Z',
        },
      ],
      truncated: false,
    });
  });

  it('keeps a recipient without a name or organization, and drops one without a rank', async () => {
    execute.mockResolvedValue({ rows: [recipientRow({ RECIPIENT_NAME: ' ', ORGANIZATION_NAME: null }), recipientRow({ ENGAGEMENT_RANK: null })] });

    const response = await service.getNewsletterRecipients(req, { foundationSlug: 'acme' });

    expect(response.recipients).toHaveLength(1);
    expect(response.recipients[0]).toMatchObject({ name: null, organization: null });
  });

  it('answers with no newsletter for a foundation that has sent none', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(service.getNewsletterRecipients(req, { foundationSlug: 'acme' })).resolves.toEqual(HEALTH_METRICS_ENGAGEMENT_NEWSLETTER_RECIPIENTS_UNMEASURED);
  });

  it('keeps the most engaged recipients and warns when the read hits its cap', async () => {
    execute.mockResolvedValue({
      rows: Array.from({ length: HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP + 1 }, (_, index) => recipientRow({ ENGAGEMENT_RANK: index + 1 })),
    });

    const response = await service.getNewsletterRecipients(req, { foundationSlug: 'acme' });

    expect(response.recipients).toHaveLength(HEALTH_METRICS_ENGAGEMENT_RECIPIENT_ROW_CAP);
    expect(response.truncated).toBe(true);
    expect(warning).toHaveBeenCalledWith(req, 'get_engagement_newsletter_recipients', 'Newsletter recipient rows hit the read cap', expect.anything());
  });
});

describe('isSupportedEngagementRange', () => {
  it('accepts the four periods the view carries and rejects the fourth completed year', () => {
    expect(['YTD', 'COMPLETED_YEAR', 'COMPLETED_YEAR_2', 'COMPLETED_YEAR_3'].every(isSupportedEngagementRange)).toBe(true);
    expect(isSupportedEngagementRange('COMPLETED_YEAR_4')).toBe(false);
    expect(isSupportedEngagementRange('toString')).toBe(false);
  });
});
