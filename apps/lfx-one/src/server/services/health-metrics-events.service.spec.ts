// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, isMissingObjectError, loggerError, warning } = vi.hoisted(() => ({
  execute: vi.fn(),
  loggerError: vi.fn(),
  isMissingObjectError: vi.fn(() => false),
  warning: vi.fn(),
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
// validation.helper imports `@lfx-one/shared/utils`, whose barrel pulls Angular and cannot load outside a test bed.
vi.mock('@lfx-one/shared/utils', () => ({}));

import {
  HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED,
  HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP,
  HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_PAST_EVENT_CAP,
  HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD,
  HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR,
  HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP,
  HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP,
  HEALTH_METRICS_EVENTS_SNAPSHOT_UNMEASURED,
  HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE,
  HEALTH_METRICS_EVENTS_SPEAKERS_RECENT_PROPOSALS,
  HEALTH_METRICS_L2_RANGES,
  MAX_SNOWFLAKE_PAGINATION_PAGE,
} from '@lfx-one/shared/constants';

import { healthMetricsTrimSql } from '../helpers/health-metrics-sort.helper';
import { HealthMetricsEventsService, isSupportedEventsRange } from './health-metrics-events.service';

import type { HealthMetricsEventsOrganizationsQuery, HealthMetricsEventsSpeakerProposalsQuery } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

/** The logger only reads request metadata off this, so a bare cast is enough for the service call. */
const req = {} as Request;
// The forecast view keeps closed events, so its reads take the registrations view's past flag.
const NOT_ENDED_SCOPE =
  /EXISTS \(\s*SELECT 1\s*FROM ANALYTICS\.PLATINUM_LFX_ONE\.MARKETING_EVENT_REGISTRATIONS r\s*WHERE r\.event_id = f\.event_id\s*AND r\.event_is_past = FALSE\s*\)/;

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    EVENT_ID: 'evt-1',
    EVENT_NAME: 'Acme Summit',
    EVENT_START_DATE: new Date('2026-11-04T00:00:00.000Z'),
    EVENT_END_DATE: new Date('2026-11-06T00:00:00.000Z'),
    FORECAST_AVG: 812.4,
    FORECAST_LOW: 700,
    FORECAST_HIGH: 900,
    REGISTRATIONS_NOW: 410,
    PRIOR_YEAR_SAME_POINT: 380,
    GOAL: 1000,
    // The model counts days left from yesterday, negative before the event.
    DAYS_LEFT: -41,
    IS_NEW_EVENT: false,
    EVENT_CITY: 'Springfield',
    EVENT_LOCATION: null,
    ...overrides,
  };
}

function curveRow(overrides: Record<string, unknown> = {}) {
  return {
    DAYS_TO_EVENT: -41,
    EVENT_REGISTRATION_TYPE: 'In Person',
    PRED_TYPE: 'known',
    FORECAST_AVG: 400,
    FORECAST_LOW: 400,
    FORECAST_HIGH: 400,
    PRIOR_YEAR: 370,
    ...overrides,
  };
}

function pastRow(overrides: Record<string, unknown> = {}) {
  return {
    EVENT_ID: 'past-1',
    EVENT_NAME: 'Acme Summit',
    EVENT_START_DATE: new Date('2026-03-10T00:00:00.000Z'),
    REGISTRATIONS: 900,
    GOAL: 1000,
    HAS_GOAL: true,
    REGISTRATION_REVENUE_USD: 0,
    EVENT_CITY: 'Springfield',
    EVENT_LOCATION: null,
    EVENT_END_DATE: new Date('2026-03-12T00:00:00.000Z'),
    IS_IN_PERIOD_YTD: true,
    SCOPE_PAST_EVENTS_COUNT_YTD: 4,
    SCOPE_REGISTRATIONS_COUNT_YTD: 2400,
    IS_IN_PERIOD_LAST_COMPLETED_YEAR: false,
    SCOPE_PAST_EVENTS_COUNT_LAST_COMPLETED_YEAR: 7,
    SCOPE_REGISTRATIONS_COUNT_LAST_COMPLETED_YEAR: 5100,
    IS_IN_PERIOD_PREV_COMPLETED_YEAR: false,
    SCOPE_PAST_EVENTS_COUNT_PREV_COMPLETED_YEAR: 0,
    SCOPE_REGISTRATIONS_COUNT_PREV_COMPLETED_YEAR: 0,
    IS_IN_PERIOD_3RD_LAST_COMPLETED_YEAR: false,
    SCOPE_PAST_EVENTS_COUNT_3RD_LAST_COMPLETED_YEAR: null,
    SCOPE_REGISTRATIONS_COUNT_3RD_LAST_COMPLETED_YEAR: null,
    ...overrides,
  };
}

describe('isSupportedEventsRange', () => {
  it('accepts the four periods the views carry and rejects the fourth completed year', () => {
    expect(HEALTH_METRICS_L2_RANGES.every(isSupportedEventsRange)).toBe(true);
    expect(isSupportedEventsRange('COMPLETED_YEAR_4')).toBe(false);
    expect(isSupportedEventsRange('toString')).toBe(false);
  });
});

describe('HealthMetricsEventsService.getRegistrationForecast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ rows: [eventRow()] });
  });

  it('binds only the foundation, twice, keeps events that have not ended, and reads one past the cap', async () => {
    await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[0];
    // The place join binds the slug ahead of the outer query.
    expect(binds).toEqual(['acme', 'acme']);
    expect(sql).toContain('is_all_projects = TRUE');
    expect(sql).toMatch(NOT_ENDED_SCOPE);
    expect(sql).not.toContain('event_start_date >= CURRENT_DATE()');
    expect(sql).toContain(`LIMIT ${HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP + 1}`);
    expect(sql).toContain('QUALIFY ROW_NUMBER() OVER (PARTITION BY f.event_id');
    // An unknown flag reads as not new, so it never makes an event a first edition.
    expect(sql).toContain('BOOLAND_AGG(COALESCE(f.is_new_event, FALSE)) OVER (PARTITION BY f.event_id)');
  });

  it("joins the registrations view's city, location and last day, one row per event so the headline never repeats", async () => {
    await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    const [sql] = execute.mock.calls[0];
    expect(sql).toContain('LEFT JOIN (');
    expect(sql).toContain("MAX(NULLIF(TRIM(event_city), '')) AS event_city");
    expect(sql).toContain("MAX(NULLIF(TRIM(event_location), '')) AS event_location");
    expect(sql).toContain('MAX(event_end_date) AS event_end_date');
    expect(sql).toContain('p.event_end_date,');
    expect(sql).toContain('GROUP BY event_id');
    expect(sql).toContain(') p ON p.event_id = f.event_id');
  });

  it.each([
    [
      { EVENT_CITY: ' Toronto ', EVENT_LOCATION: 'Metro Toronto Convention Centre' },
      { city: 'Toronto', isVirtual: false },
    ],
    [
      { EVENT_CITY: null, EVENT_LOCATION: 'Virtual Event' },
      { city: null, isVirtual: true },
    ],
    [
      { EVENT_CITY: 'Online', EVENT_LOCATION: null },
      { city: null, isVirtual: true },
    ],
    [
      { EVENT_CITY: 'Toronto', EVENT_LOCATION: 'Toronto + online' },
      { city: 'Toronto', isVirtual: true },
    ],
    [
      { EVENT_CITY: null, EVENT_LOCATION: null },
      { city: null, isVirtual: false },
    ],
  ])("reads %o as %o, calling an event virtual by dbt's rule", async (place, expected) => {
    execute.mockResolvedValue({ rows: [eventRow(place)] });

    const { events } = await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    expect(events[0]).toMatchObject(expected);
  });

  it('maps a row to the event headline', async () => {
    const response = await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    expect(response.events).toEqual([
      {
        eventId: 'evt-1',
        eventName: 'Acme Summit',
        eventStartDate: '2026-11-04',
        eventEndDate: '2026-11-06',
        forecastAvg: 812.4,
        forecastLow: 700,
        forecastHigh: 900,
        registrationsNow: 410,
        priorYearSamePoint: 380,
        goal: 1000,
        daysLeft: 40,
        isNewEvent: false,
        city: 'Springfield',
        isVirtual: false,
      },
    ]);
  });

  it('counts days left from today, reading 0 on the event day and null when unmeasured', async () => {
    execute.mockResolvedValue({ rows: [eventRow({ EVENT_ID: 'today', DAYS_LEFT: -1 }), eventRow({ EVENT_ID: 'unknown', DAYS_LEFT: null })] });

    const { events } = await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    expect(events.map((event) => event.daysLeft)).toEqual([0, null]);
  });

  it('shows no days left once a running event is past its start day, rather than counting the elapsed days up', async () => {
    execute.mockResolvedValue({
      rows: [eventRow({ EVENT_ID: 'day-2', DAYS_LEFT: 0 }), eventRow({ EVENT_ID: 'day-4', DAYS_LEFT: 2 }), eventRow({ EVENT_ID: 'ahead', DAYS_LEFT: -41 })],
    });

    const { events } = await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    expect(events.map((event) => event.daysLeft)).toEqual([null, null, 40]);
  });

  it('keeps nulls as unmeasured and drops an event with no id', async () => {
    execute.mockResolvedValue({ rows: [eventRow({ GOAL: null, FORECAST_AVG: null, EVENT_NAME: null, IS_NEW_EVENT: null }), eventRow({ EVENT_ID: null })] });

    const { events } = await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventName: 'evt-1', goal: null, forecastAvg: null, isNewEvent: false });
  });

  it('warns and truncates when the read hits the cap', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP + 1 }, (_, i) => eventRow({ EVENT_ID: `evt-${i}` })) });

    const { events } = await new HealthMetricsEventsService().getRegistrationForecast(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(HEALTH_METRICS_EVENTS_FORECAST_EVENT_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_events_registration_forecast', expect.any(String), expect.objectContaining({ foundation_slug: 'acme' }));
  });
});

describe('HealthMetricsEventsService.getRegistrationForecastCurve', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('binds foundation then event, and splits the curve by format without summing', async () => {
    execute.mockResolvedValue({
      rows: [curveRow(), curveRow({ EVENT_REGISTRATION_TYPE: 'Virtual', FORECAST_AVG: 90, PRIOR_YEAR: null })],
    });

    const curve = await new HealthMetricsEventsService().getRegistrationForecastCurve(req, { foundationSlug: 'acme', eventId: 'evt-1' });

    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['acme', 'evt-1']);
    expect(sql).toMatch(NOT_ENDED_SCOPE);
    expect(sql).not.toContain('event_start_date >= CURRENT_DATE()');
    expect(sql).toContain('pred_type');
    expect(sql).not.toContain('GROUP BY');
    expect(curve.eventId).toBe('evt-1');
    expect(curve.formats.map((series) => series.format)).toEqual(['In Person', 'Virtual']);
    expect(curve.formats[1].points[0]).toMatchObject({ actual: 90, priorYear: null });
  });

  it('reads the event as a first edition only when every format is one', async () => {
    const read = async (flags: (boolean | null)[]) => {
      execute.mockResolvedValueOnce({ rows: flags.map((isNew, index) => curveRow({ EVENT_REGISTRATION_TYPE: `F${index}`, IS_NEW_EVENT: isNew })) });
      return (await new HealthMetricsEventsService().getRegistrationForecastCurve(req, { foundationSlug: 'acme', eventId: 'evt-1' })).isNewEvent;
    };

    expect(await read([true, true])).toBe(true);
    expect(await read([true, false])).toBe(false);
    expect(await read([true, null])).toBe(false);
    expect(execute.mock.calls[0][0]).toContain('is_new_event');
  });

  it('draws known days as this year and predicted days as the forecast, joined at the last known day', async () => {
    execute.mockResolvedValue({
      rows: [
        curveRow({ DAYS_TO_EVENT: -41 }),
        curveRow({ DAYS_TO_EVENT: -40, FORECAST_AVG: 410, FORECAST_LOW: 410, FORECAST_HIGH: 410 }),
        curveRow({ DAYS_TO_EVENT: -20, PRED_TYPE: 'predicted', FORECAST_AVG: 600, FORECAST_LOW: 500, FORECAST_HIGH: 700 }),
      ],
    });

    const { formats } = await new HealthMetricsEventsService().getRegistrationForecastCurve(req, { foundationSlug: 'acme', eventId: 'evt-1' });

    expect(formats[0].points).toEqual([
      { daysToEvent: -41, actual: 400, forecastAvg: null, forecastLow: null, forecastHigh: null, priorYear: 370 },
      { daysToEvent: -40, actual: 410, forecastAvg: 410, forecastLow: 410, forecastHigh: 410, priorYear: 370 },
      { daysToEvent: -20, actual: null, forecastAvg: 600, forecastLow: 500, forecastHigh: 700, priorYear: 370 },
    ]);
  });

  it('returns the unmeasured curve when the event has no rows', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(new HealthMetricsEventsService().getRegistrationForecastCurve(req, { foundationSlug: 'acme', eventId: 'evt-9' })).resolves.toBe(
      HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED
    );
  });
});

describe('HealthMetricsEventsService.getRegistrationHistory', () => {
  const historyRow = (overrides: Record<string, unknown> = {}) => ({
    DAYS_TO_EVENT: -30,
    EVENT_REGISTRATION_TYPE: 'In Person',
    REGISTRATIONS: 300,
    PRIOR_YEAR: 260,
    ...overrides,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('binds event, window and foundation, scopes the event through the past-events view and reads each day once', async () => {
    execute.mockResolvedValue({ rows: [historyRow()] });

    await new HealthMetricsEventsService().getRegistrationHistory(req, { foundationSlug: 'acme', eventId: 'evt-1' });

    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['evt-1', -180, 'acme']);
    expect(sql).toContain('MARKETING_EVENT_REGISTRATION_PREDICTIONS');
    // The past-events view alone decides that the event has ended; no start-date rule of its own.
    expect(sql).not.toContain('event_start_date < CURRENT_DATE()');
    expect(sql).toMatch(/EXISTS \(\s*SELECT 1\s*FROM ANALYTICS\.PLATINUM_LFX_ONE\.MARKETING_EVENT_PAST_EVENTS p\s*WHERE p\.foundation_slug = \?/);
    // Blank or padded formats fold into one series rather than splitting the curve.
    expect(sql).toContain("NULLIF(TRIM(h.event_registration_type), '') AS event_registration_type");
    expect(sql).toContain("GROUP BY NULLIF(TRIM(h.event_registration_type), ''), h.days_to_event");
    // An unknown flag reads as not new, so a null never makes an event a first edition.
    expect(sql).toContain('BOOLAND_AGG(COALESCE(h.is_new_event, FALSE)) AS is_new_event');
  });

  it('reads a past event as a first edition only when every format and day is one', async () => {
    execute.mockResolvedValueOnce({ rows: [historyRow({ IS_NEW_EVENT: true }), historyRow({ DAYS_TO_EVENT: 0, IS_NEW_EVENT: true })] });
    execute.mockResolvedValueOnce({ rows: [historyRow({ IS_NEW_EVENT: true }), historyRow({ EVENT_REGISTRATION_TYPE: 'Virtual', IS_NEW_EVENT: false })] });
    const service = new HealthMetricsEventsService();

    expect((await service.getRegistrationHistory(req, { foundationSlug: 'acme', eventId: 'evt-1' })).isNewEvent).toBe(true);
    expect((await service.getRegistrationHistory(req, { foundationSlug: 'acme', eventId: 'evt-1' })).isNewEvent).toBe(false);
  });

  it('maps every day as measured, by format, with no forecast', async () => {
    execute.mockResolvedValue({
      rows: [
        historyRow(),
        historyRow({ DAYS_TO_EVENT: 0, REGISTRATIONS: 480, PRIOR_YEAR: 410 }),
        historyRow({ EVENT_REGISTRATION_TYPE: 'Virtual', PRIOR_YEAR: null }),
      ],
    });

    const curve = await new HealthMetricsEventsService().getRegistrationHistory(req, { foundationSlug: 'acme', eventId: 'evt-1' });

    expect(curve.eventId).toBe('evt-1');
    expect(curve.formats.map((series) => series.format)).toEqual(['In Person', 'Virtual']);
    expect(curve.formats[0].points).toEqual([
      { daysToEvent: -30, actual: 300, forecastAvg: null, forecastLow: null, forecastHigh: null, priorYear: 260 },
      { daysToEvent: 0, actual: 480, forecastAvg: null, forecastLow: null, forecastHigh: null, priorYear: 410 },
    ]);
    expect(curve.formats[1].points[0].priorYear).toBeNull();
  });

  it('returns the unmeasured curve for an event with no history, or another foundation’s', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(new HealthMetricsEventsService().getRegistrationHistory(req, { foundationSlug: 'acme', eventId: 'evt-9' })).resolves.toBe(
      HEALTH_METRICS_EVENTS_FORECAST_CURVE_UNMEASURED
    );
  });
});

describe('HealthMetricsEventsService.getSnapshot', () => {
  const weekRow = (overrides: Record<string, unknown> = {}) => ({
    WEEK_START_DATE: '2026-10-26',
    WEEK_END_DATE: '2026-11-01',
    REGISTRATIONS: 6969,
    REGISTRATIONS_DELTA: 713,
    REGISTRATION_REVENUE_USD: 4575877.26,
    REGISTRATION_REVENUE_DELTA_USD: 630511.58,
    IN_7D: true,
    IN_30D: true,
    IN_90D: true,
    TODAY: '2026-11-05',
    ...overrides,
  });
  const tierRow = (overrides: Record<string, unknown> = {}) => ({
    SPONSORSHIP_TIER: 'Gold',
    SOLD: 37,
    SOLD_7D: 0,
    SOLD_30D: 1,
    SOLD_90D: 5,
    REVENUE_USD: 2952895,
    REVENUE_7D_USD: 0,
    REVENUE_30D_USD: 80000,
    REVENUE_90D_USD: 446040,
    TODAY: '2026-11-05',
    ...overrides,
  });
  const read = () => new HealthMetricsEventsService().getSnapshot(req, { foundationSlug: 'acme', eventId: 'evt-1' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the event’s all-projects weeks and its USD tiers, scoping the tiers to the foundation through the week view', async () => {
    execute.mockResolvedValue({ rows: [] });

    await read();

    const [weeksSql, weekBinds] = execute.mock.calls[0];
    expect(weekBinds).toEqual(['acme', 'evt-1']);
    expect(weeksSql).toContain('EVENT_REGISTRATIONS_WEEK_OVER_WEEK');
    expect(weeksSql).toContain('is_all_projects = TRUE');

    const [tiersSql, tierBinds] = execute.mock.calls[1];
    expect(tierBinds).toEqual(['evt-1', 'acme']);
    expect(tiersSql).toContain('MARKETING_EVENT_SPONSORSHIPS_BY_TIER');
    expect(tiersSql).toContain("t.currency_code = 'USD'");
    expect(tiersSql).toMatch(/EXISTS \(\s*SELECT 1\s*FROM ANALYTICS\.PLATINUM_LFX_ONE\.EVENT_REGISTRATIONS_WEEK_OVER_WEEK w\s*WHERE w\.foundation_slug = \?/);
  });

  it('maps the weeks and folds tiers into packages, priciest per package first, an unnamed tier as Other and fee lines in the revenue only', async () => {
    execute
      .mockResolvedValueOnce({ rows: [weekRow({ WEEK_START_DATE: '2026-10-19', WEEK_END_DATE: '2026-10-25', REGISTRATIONS: 5759, IN_7D: false }), weekRow()] })
      .mockResolvedValueOnce({
        rows: [
          tierRow(),
          tierRow({ SPONSORSHIP_TIER: 'Diamond', SOLD: 10, SOLD_90D: 1, REVENUE_USD: 2114350, REVENUE_90D_USD: 246600 }),
          tierRow({ SPONSORSHIP_TIER: 'Gold ', SOLD: 1, SOLD_30D: 0, SOLD_90D: 0, REVENUE_USD: 80000, REVENUE_30D_USD: 0, REVENUE_90D_USD: 0 }),
          tierRow({ SPONSORSHIP_TIER: 'Sales Tax', SOLD: 0, SOLD_30D: 0, SOLD_90D: 0, REVENUE_USD: 13289, REVENUE_30D_USD: 1732, REVENUE_90D_USD: 4897 }),
          tierRow({ SPONSORSHIP_TIER: null, SOLD: 2, SOLD_30D: 0, SOLD_90D: 0, REVENUE_USD: 2000, REVENUE_30D_USD: 0, REVENUE_90D_USD: 0 }),
        ],
      });

    const snapshot = await read();

    expect(snapshot.today).toBe('2026-11-05');
    expect(snapshot.weeks[0]).toEqual({
      weekStartDate: '2026-10-19',
      weekEndDate: '2026-10-25',
      registrations: 5759,
      registrationsDelta: 713,
      registrationRevenueUsd: 4575877.26,
      registrationRevenueDeltaUsd: 630511.58,
      inPeriod: { '7d': false, '30d': true, '90d': true },
    });
    expect(snapshot.packages).toEqual([
      { tier: 'Diamond', sold: 10, soldInPeriod: { '7d': 0, '30d': 1, '90d': 1 }, revenueUsd: 2114350 },
      { tier: 'Gold', sold: 38, soldInPeriod: { '7d': 0, '30d': 1, '90d': 5 }, revenueUsd: 3032895 },
      { tier: 'Other', sold: 2, soldInPeriod: { '7d': 0, '30d': 0, '90d': 0 }, revenueUsd: 2000 },
    ]);
    expect(snapshot.sponsorshipRevenueUsd).toBe(2952895 + 2114350 + 80000 + 13289 + 2000);
    expect(snapshot.sponsorshipRevenueInPeriodUsd).toEqual({ '7d': 0, '30d': 80000 * 2 + 1732, '90d': 446040 + 246600 + 4897 });
  });

  it('returns the unmeasured snapshot for an event with no rows, or another foundation’s', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(read()).resolves.toBe(HEALTH_METRICS_EVENTS_SNAPSHOT_UNMEASURED);
  });
});

describe('HealthMetricsEventsService.getPastEvents', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ rows: [pastRow()] });
  });

  it('binds only the foundation, twice, keeps events in some period, newest first, and reads one past the cap', async () => {
    await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[0];
    // The place join binds the slug ahead of the outer query.
    expect(binds).toEqual(['acme', 'acme']);
    expect(sql).toContain('MARKETING_EVENT_PAST_EVENTS');
    expect(sql).toContain('e.is_all_projects = TRUE');
    expect(sql).toContain(
      'e.is_in_period_3rd_last_completed_year OR e.is_in_period_prev_completed_year OR e.is_in_period_last_completed_year OR e.is_in_period_ytd'
    );
    expect(sql).toContain('e.scope_registrations_count_3rd_last_completed_year');
    expect(sql).toContain('ORDER BY e.event_start_date DESC');
    expect(sql).toContain(`LIMIT ${HEALTH_METRICS_EVENTS_PAST_EVENT_CAP + 1}`);
  });

  it("joins each event's city and location from the registrations view, one row per event", async () => {
    await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    const [sql] = execute.mock.calls[0];
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_PAST_EVENTS e');
    expect(sql).toContain('WHERE event_id IN (SELECT event_id FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_PAST_EVENTS WHERE foundation_slug = ?)');
    expect(sql).toContain('GROUP BY event_id\n      ) p ON p.event_id = e.event_id');
    expect(sql).toContain('p.event_city,');
    // The event dialog's header reads the end date the same join carries.
    expect(sql).toContain('p.event_end_date,');
  });

  it('reads registration revenue from the revenue view, one row per event and foundation, not the total the past-events view carries', async () => {
    await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    const [sql] = execute.mock.calls[0];
    expect(sql).toContain('v.registration_revenue_usd,');
    expect(sql).not.toContain('total_event_revenue_usd');
    expect(sql).toMatch(
      /LEFT JOIN ANALYTICS\.PLATINUM_LFX_ONE\.MARKETING_EVENT_REVENUE v\s+ON v\.event_id = e\.event_id\s+AND v\.foundation_slug = e\.foundation_slug/
    );
    // The revenue view shares column names with the past-events view, so the outer filters name theirs.
    expect(sql).toContain('WHERE e.foundation_slug = ?');
  });

  it('maps an event with the periods it closed in, keeping $0 registration revenue as measured', async () => {
    const { events } = await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    expect(events).toEqual([
      {
        eventId: 'past-1',
        eventName: 'Acme Summit',
        eventStartDate: '2026-03-10',
        eventEndDate: '2026-03-12',
        registrations: 900,
        goal: 1000,
        registrationRevenueUsd: 0,
        ranges: ['YTD'],
        city: 'Springfield',
        isVirtual: false,
      },
    ]);
  });

  it('reads the period headers off the view, keeping a null header unmeasured', async () => {
    const { periods } = await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    expect(periods).toEqual([
      { range: 'COMPLETED_YEAR_3', eventCount: null, registrations: null },
      { range: 'COMPLETED_YEAR_2', eventCount: 0, registrations: 0 },
      { range: 'COMPLETED_YEAR', eventCount: 7, registrations: 5100 },
      { range: 'YTD', eventCount: 4, registrations: 2400 },
    ]);
  });

  it('clears the goal when the view flags no goal, and drops an event with no id', async () => {
    execute.mockResolvedValue({
      rows: [pastRow({ HAS_GOAL: false, GOAL: 0, REGISTRATION_REVENUE_USD: null }), pastRow({ EVENT_ID: null })],
    });

    const { events } = await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ goal: null, registrationRevenueUsd: null });
  });

  it('returns measured zeros for every period when the foundation has no closed events', async () => {
    execute.mockResolvedValue({ rows: [] });

    const past = await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    expect(past.events).toEqual([]);
    expect(past.periods).toEqual(HEALTH_METRICS_L2_RANGES.map((range) => ({ range, eventCount: 0, registrations: 0 })));
  });

  it('warns and truncates when the read hits the cap', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_EVENTS_PAST_EVENT_CAP + 1 }, (_, i) => pastRow({ EVENT_ID: `past-${i}` })) });

    const { events } = await new HealthMetricsEventsService().getPastEvents(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(HEALTH_METRICS_EVENTS_PAST_EVENT_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_events_past', expect.any(String), expect.objectContaining({ foundation_slug: 'acme' }));
  });
});

function glanceRow(overrides: Record<string, unknown> = {}) {
  return {
    UPCOMING_EVENTS_COUNT_CURRENT_YEAR: 3,
    UPCOMING_EVENTS_COUNT: 9,
    REGISTRATIONS_COUNT_YTD: 2000,
    ATTENDEES_COUNT_YTD: 1500,
    ORGANIZATIONS_COUNT_YTD: 400,
    SPEAKERS_COUNT_YTD: 90,
    COUNTRIES_COUNT_YTD: 30,
    EVENTS_COUNT_YTD: 4,
    PAST_EVENTS_COUNT_YTD: 4,
    SHOW_UP_RATE_YTD: 0.75,
    REGISTRATIONS_CHANGE_PCT_YTD: -0.1,
    ATTENDEES_CHANGE_PCT_YTD: -0.35,
    ORGANIZATIONS_CHANGE_PCT_YTD: 0,
    SPEAKERS_CHANGE_PCT_YTD: null,
    COUNTRIES_CHANGE_PCT_YTD: 0.2,
    EVENTS_CHANGE_PCT_YTD: 0.5,
    SHOW_UP_RATE_CHANGE_PTS_YTD: -0.02,
    EVENTS_COUNT_LAST_COMPLETED_YEAR: 6,
    EVENTS_COUNT_PREV_COMPLETED_YEAR: 5,
    SHOW_UP_RATE_PREV_COMPLETED_YEAR: null,
    EVENTS_COUNT_3RD_LAST_COMPLETED_YEAR: 0,
    ...overrides,
  };
}

describe('HealthMetricsEventsService.getAtAGlance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ rows: [glanceRow()] });
  });

  it('binds only the foundation and reads its rollup row, asking for change columns only where the view has them', async () => {
    await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['acme']);
    expect(sql).toContain('MARKETING_EVENT_AT_A_GLANCE');
    expect(sql).toContain('is_all_projects = TRUE');
    expect(sql).toContain('upcoming_events_count,');
    expect(sql).toContain('show_up_rate_change_pts_last_completed_year');
    expect(sql).toContain('past_events_count_3rd_last_completed_year');
    expect(sql).not.toContain('change_pct_prev_completed_year');
    expect(sql).not.toContain('past_events_change_pct');
  });

  it('maps a compared period, keeping a null change not available and a zero change measured', async () => {
    const { periods, upcomingEvents, upcomingEventsAnyYear, hasEvents } = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    // This year's upcoming events, and every one that hasn't ended in any year.
    expect([upcomingEvents, upcomingEventsAnyYear]).toEqual([3, 9]);
    expect(hasEvents).toBe(true);
    expect(periods.find((period) => period.range === 'YTD')).toEqual({
      range: 'YTD',
      registrations: 2000,
      attendees: 1500,
      organizations: 400,
      speakers: 90,
      countries: 30,
      events: 4,
      pastEvents: 4,
      showUpRate: 0.75,
      changes: { registrations: -0.1, attendees: -0.35, organizations: 0, speakers: null, countries: 0.2, events: 0.5, showUpRatePts: -0.02 },
    });
  });

  it('leaves an uncompared period without changes and keeps its unmeasured show-up rate null', async () => {
    const { periods } = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });
    const period = periods.find((candidate) => candidate.range === 'COMPLETED_YEAR_2');

    expect(period).toMatchObject({ events: 5, showUpRate: null, changes: null });
    expect(periods.map((candidate) => candidate.range)).toEqual(HEALTH_METRICS_L2_RANGES);
  });

  it('reads a foundation with no rollup row and no event ever held or to come as having none', async () => {
    execute.mockResolvedValue({ rows: [] });

    const glance = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    expect(glance.hasEvents).toBe(false);
    expect([glance.upcomingEvents, glance.upcomingEventsAnyYear]).toEqual([0, 0]);
    expect(glance.periods.map((period) => period.events)).toEqual([0, 0, 0, 0]);
  });

  it('reads only measured zeros everywhere as no events, never an unmeasured count', async () => {
    const none = {
      UPCOMING_EVENTS_COUNT_CURRENT_YEAR: 0,
      UPCOMING_EVENTS_COUNT: 0,
      EVENTS_COUNT_YTD: 0,
      EVENTS_COUNT_LAST_COMPLETED_YEAR: 0,
      EVENTS_COUNT_PREV_COMPLETED_YEAR: 0,
    };
    execute
      .mockResolvedValueOnce({ rows: [glanceRow(none)] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [glanceRow({ ...none, EVENTS_COUNT_3RD_LAST_COMPLETED_YEAR: null })] });
    const service = new HealthMetricsEventsService();

    expect((await service.getAtAGlance(req, { foundationSlug: 'acme' })).hasEvents).toBe(false);
    expect((await service.getAtAGlance(req, { foundationSlug: 'acme' })).hasEvents).toBe(true);
    expect(execute).toHaveBeenCalledTimes(6);
  });

  it.each([
    ['no rollup row', { rows: [] }],
    [
      'an all-zero rollup row',
      {
        rows: [
          glanceRow({
            UPCOMING_EVENTS_COUNT_CURRENT_YEAR: 0,
            UPCOMING_EVENTS_COUNT: 0,
            EVENTS_COUNT_YTD: 0,
            EVENTS_COUNT_LAST_COMPLETED_YEAR: 0,
            EVENTS_COUNT_PREV_COMPLETED_YEAR: 0,
            EVENTS_COUNT_3RD_LAST_COMPLETED_YEAR: 0,
          }),
        ],
      },
    ],
  ])('keeps the tab for %s when an older event exists, without reading the forecast', async (_case, rollup) => {
    execute.mockResolvedValueOnce(rollup).mockResolvedValueOnce({ rows: [{ HAS_EVENT: 1 }] });

    const glance = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[1];
    expect(glance.hasEvents).toBe(true);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(binds).toEqual(['acme']);
    // Past events carry no period filter, so an event older than the four periods still counts.
    expect(sql).toMatch(/FROM ANALYTICS\.PLATINUM_LFX_ONE\.MARKETING_EVENT_PAST_EVENTS\s+WHERE foundation_slug = \?\s+AND is_all_projects = TRUE\s+LIMIT 1/);
  });

  it("keeps the tab, reading nothing more, when the only events are next year's", async () => {
    const nextYearOnly = {
      UPCOMING_EVENTS_COUNT_CURRENT_YEAR: 0,
      UPCOMING_EVENTS_COUNT: 2,
      EVENTS_COUNT_YTD: 0,
      EVENTS_COUNT_LAST_COMPLETED_YEAR: 0,
      EVENTS_COUNT_PREV_COMPLETED_YEAR: 0,
      EVENTS_COUNT_3RD_LAST_COMPLETED_YEAR: 0,
    };
    execute.mockResolvedValueOnce({ rows: [glanceRow(nextYearOnly)] });

    const glance = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    expect([glance.hasEvents, glance.upcomingEventsAnyYear]).toEqual([true, 2]);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('keeps the tab when the only event has not ended, reading the forecast after past events', async () => {
    execute
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ HAS_EVENT: 1 }] });

    const glance = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[2];
    expect(glance.hasEvents).toBe(true);
    expect(binds).toEqual(['acme']);
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_FORECAST f');
    expect(sql).toMatch(NOT_ENDED_SCOPE);
  });

  it('keeps the tab for a foundation with revenue rows but no event in the events views', async () => {
    execute
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ HAS_EVENT: 1 }] });

    const glance = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[3];
    expect(glance.hasEvents).toBe(true);
    expect(execute).toHaveBeenCalledTimes(4);
    expect(binds).toEqual(['acme']);
    expect(sql).toMatch(/FROM ANALYTICS\.PLATINUM_LFX_ONE\.MARKETING_EVENT_REVENUE\s+WHERE foundation_slug = \?\s+LIMIT 1/);
  });

  it('keeps the tab when only the overview records event revenue, so the fallback headline shows', async () => {
    execute
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ HAS_EVENT: 1 }] });

    const glance = await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[4];
    expect(glance.hasEvents).toBe(true);
    expect(binds).toEqual(['acme']);
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.HEALTH_OVERVIEW_REVENUE');
    expect(sql).toContain("LOWER(revenue_domain) = 'events'");
    // The overview zero-fills every foundation, so a zero row must not keep the tab.
    expect(sql).toContain('revenue_usd_ytd <> 0');
    expect(sql).toContain('revenue_usd_3rd_last_completed_year <> 0');
  });

  it('logs a missing view under the one view the failed read names', async () => {
    const missing = new Error('Object does not exist');
    isMissingObjectError.mockReturnValueOnce(true);
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [] }).mockRejectedValueOnce(missing);

    await expect(new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' })).rejects.toBe(missing);

    expect(loggerError).toHaveBeenCalledWith(req, 'get_events_at_a_glance_missing_object', expect.any(Number), missing, {
      snowflake_expected_missing_object: 'ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATION_FORECAST',
    });
  });

  it('skips the event check for a foundation whose rollup already shows events', async () => {
    await new HealthMetricsEventsService().getAtAGlance(req, { foundationSlug: 'acme' });

    expect(execute).toHaveBeenCalledTimes(1);
  });
});

function growthRow(overrides: Record<string, unknown> = {}) {
  return {
    YEAR: 2025,
    IS_PARTIAL_YEAR: false,
    TOTAL_REGISTRATIONS: 1200,
    IN_PERSON_REGISTRATIONS: 1000,
    VIRTUAL_REGISTRATIONS: 200,
    TOTAL_ATTENDEES: 900,
    IN_PERSON_ATTENDEES: 800,
    VIRTUAL_ATTENDEES: 0,
    ...overrides,
  };
}

describe('HealthMetricsEventsService.getRegistrationsGrowth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ rows: [growthRow()] });
  });

  it('binds only the foundation, reads the all-projects rollup oldest first, and one past the cap', async () => {
    await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['acme']);
    expect(sql).toContain('MARKETING_EVENT_REGISTRATIONS_GROWTH');
    expect(sql).toContain('is_all_projects = TRUE');
    expect(sql).toContain('ORDER BY year ASC');
    expect(sql).toContain(`LIMIT ${HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP + 1}`);
  });

  it('maps a year, keeping a zero count as measured', async () => {
    const { years } = await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' });

    expect(years).toEqual([
      {
        year: 2025,
        isPartialYear: false,
        totalRegistrations: 1200,
        inPersonRegistrations: 1000,
        virtualRegistrations: 200,
        totalAttendees: 900,
        inPersonAttendees: 800,
        virtualAttendees: 0,
      },
    ]);
  });

  it('keeps a null count unmeasured, reads a null partial flag as complete, and drops a row with no year', async () => {
    execute.mockResolvedValue({ rows: [growthRow({ TOTAL_ATTENDEES: null, IS_PARTIAL_YEAR: null }), growthRow({ YEAR: null })] });

    const { years } = await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' });

    expect(years).toHaveLength(1);
    expect(years[0]).toMatchObject({ totalAttendees: null, isPartialYear: false });
  });

  it('drops and reports a year outside the plausible window, so one stray row cannot stretch the gap fill', async () => {
    const maxYear = new Date().getUTCFullYear() + HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD;
    execute.mockResolvedValue({
      rows: [
        growthRow({ YEAR: 0 }),
        growthRow({ YEAR: HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR - 1 }),
        growthRow(),
        growthRow({ YEAR: maxYear + 1 }),
      ],
    });

    const { years } = await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' });

    expect(years.map((year) => year.year)).toEqual([2025]);
    expect(warning).toHaveBeenCalledWith(
      req,
      'get_events_registrations_growth',
      expect.any(String),
      expect.objectContaining({ foundation_slug: 'acme', dropped_count: 3, min_year: HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR, max_year: maxYear })
    );
  });

  it('keeps the first and last years of the plausible window without warning', async () => {
    const maxYear = new Date().getUTCFullYear() + HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MAX_YEARS_AHEAD;
    execute.mockResolvedValue({ rows: [growthRow({ YEAR: HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR }), growthRow({ YEAR: maxYear })] });

    const { years } = await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' });

    expect(years.map((year) => year.year)).toEqual([HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_MIN_YEAR, maxYear]);
    expect(warning).not.toHaveBeenCalled();
  });

  it('returns no years when the foundation has none', async () => {
    execute.mockResolvedValue({ rows: [] });

    expect(await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' })).toEqual({ years: [] });
  });

  it('warns and truncates when the read hits the cap', async () => {
    execute.mockResolvedValue({
      rows: Array.from({ length: HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP + 1 }, () => growthRow()),
    });

    const { years } = await new HealthMetricsEventsService().getRegistrationsGrowth(req, { foundationSlug: 'acme' });

    expect(years).toHaveLength(HEALTH_METRICS_EVENTS_REGISTRATIONS_GROWTH_YEAR_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_events_registrations_growth', expect.any(String), expect.objectContaining({ foundation_slug: 'acme' }));
  });
});

function revenueRow(overrides: Record<string, unknown> = {}) {
  return {
    EVENT_ID: 'rev-1',
    EVENT_NAME: 'Acme Summit',
    EVENT_START_DATE: new Date('2026-03-10T00:00:00.000Z'),
    REGISTRATION_REVENUE_USD: 180000,
    SPONSORSHIP_REVENUE_USD: 78000,
    REGISTRATION_REVENUE_GOAL: 200000,
    SPONSORSHIP_REVENUE_GOAL: 0,
    HAS_UNCONVERTED_REGISTRATION_REVENUE: false,
    HAS_UNCONVERTED_REVENUE_GOAL: false,
    COMBINED_REVENUE_GOAL: 200000,
    IS_PAST_EVENT: true,
    IS_REVENUE_GOAL_MET: false,
    EVENT_CITY: null,
    EVENT_LOCATION: 'Virtual',
    FOUNDATION_TOTAL_REVENUE_USD_YTD: 258000,
    FOUNDATION_REGISTRATION_REVENUE_USD_YTD: 180000,
    FOUNDATION_SPONSORSHIP_REVENUE_USD_YTD: 78000,
    FOUNDATION_REGISTRATION_REVENUE_SHARE_PCT_YTD: 0.7,
    FOUNDATION_SPONSORSHIP_REVENUE_SHARE_PCT_YTD: 0.3,
    FOUNDATION_HAS_UNCONVERTED_REGISTRATION_REVENUE_YTD: false,
    FOUNDATION_TOTAL_REVENUE_CHANGE_PCT_YTD: 0.06,
    FOUNDATION_REGISTRATION_REVENUE_CHANGE_PCT_YTD: 0,
    FOUNDATION_SPONSORSHIP_REVENUE_CHANGE_PCT_YTD: null,
    IN_PERIOD_YTD: true,
    FOUNDATION_TOTAL_REVENUE_USD_LAST_COMPLETED_YEAR: 400000,
    FOUNDATION_REGISTRATION_REVENUE_USD_LAST_COMPLETED_YEAR: 300000,
    FOUNDATION_SPONSORSHIP_REVENUE_USD_LAST_COMPLETED_YEAR: 100000,
    FOUNDATION_REGISTRATION_REVENUE_SHARE_PCT_LAST_COMPLETED_YEAR: null,
    FOUNDATION_SPONSORSHIP_REVENUE_SHARE_PCT_LAST_COMPLETED_YEAR: null,
    FOUNDATION_HAS_UNCONVERTED_REGISTRATION_REVENUE_LAST_COMPLETED_YEAR: true,
    IN_PERIOD_LAST_COMPLETED_YEAR: false,
    FOUNDATION_TOTAL_REVENUE_USD_3RD_LAST_COMPLETED_YEAR: 0,
    FOUNDATION_REGISTRATION_REVENUE_USD_3RD_LAST_COMPLETED_YEAR: 0,
    FOUNDATION_SPONSORSHIP_REVENUE_USD_3RD_LAST_COMPLETED_YEAR: 0,
    FOUNDATION_HAS_UNCONVERTED_REGISTRATION_REVENUE_3RD_LAST_COMPLETED_YEAR: false,
    IN_PERIOD_3RD_LAST_COMPLETED_YEAR: false,
    ...overrides,
  };
}

describe('HealthMetricsEventsService.getRevenue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ rows: [revenueRow()] });
  });

  it("joins each event's city and location, reading a location that says virtual as a virtual event", async () => {
    const { events } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    const [sql] = execute.mock.calls[0];
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REVENUE e');
    expect(sql).toContain(') p ON p.event_id = e.event_id');
    expect(events[0]).toMatchObject({ city: null, isVirtual: true });
  });

  it('binds only the foundation, twice, sorts older events and those outside every period last, and reads one past the cap', async () => {
    await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[0];
    // The place join binds the slug ahead of the outer query.
    expect(binds).toEqual(['acme', 'acme']);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(sql).toContain('MARKETING_EVENT_REVENUE');
    expect(sql).toContain("event_start_date >= DATE_TRUNC('YEAR', CURRENT_DATE()) AND event_start_date < CURRENT_DATE()) AS in_period_ytd");
    expect(sql).toContain(
      "event_start_date >= DATEADD(YEAR, -1, DATE_TRUNC('YEAR', CURRENT_DATE())) AND event_start_date < DATE_TRUNC('YEAR', CURRENT_DATE())) AS in_period_last_completed_year"
    );
    expect(sql).toContain('foundation_total_revenue_change_pct_prev_completed_year');
    expect(sql).not.toContain('change_pct_3rd_last_completed_year');
    expect(sql).toContain('is_past_event,');
    expect(sql).toContain('is_revenue_goal_met,');
    expect(sql).toContain('combined_revenue_goal,');
    expect(sql).toContain('ORDER BY IFF(is_past_event = FALSE OR (');
    expect(sql).toContain('), IFF(is_past_event = FALSE, 1, 0), event_start_date DESC NULLS LAST');
    expect(sql).toContain(`LIMIT ${HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP + 1}`);
  });

  it('maps an event with the periods it falls in, withholding a zero goal', async () => {
    const { events } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(events).toEqual([
      {
        eventId: 'rev-1',
        eventName: 'Acme Summit',
        eventStartDate: '2026-03-10',
        registrationUsd: 180000,
        sponsorshipUsd: 78000,
        registrationGoal: 200000,
        sponsorshipGoal: null,
        hasUnconverted: false,
        registrationGoalWithheld: false,
        sponsorshipGoalWithheld: false,
        isPastEvent: true,
        goalMet: false,
        ranges: ['YTD'],
        city: null,
        isVirtual: true,
      },
    ]);
  });

  it('keeps an upcoming event outside every period, and reads attainment only for a past event with a goal in USD', async () => {
    execute.mockResolvedValue({
      rows: [
        revenueRow({ IS_REVENUE_GOAL_MET: true }),
        revenueRow({ EVENT_ID: 'no-goal', COMBINED_REVENUE_GOAL: 0, IS_REVENUE_GOAL_MET: null }),
        revenueRow({ EVENT_ID: 'withheld', HAS_UNCONVERTED_REVENUE_GOAL: true, IS_REVENUE_GOAL_MET: true }),
        revenueRow({ EVENT_ID: 'upcoming', IS_PAST_EVENT: false, IN_PERIOD_YTD: false, IS_REVENUE_GOAL_MET: true }),
      ],
    });

    const { events } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(events.map(({ eventId, isPastEvent, goalMet, ranges }) => ({ eventId, isPastEvent, goalMet, ranges }))).toEqual([
      { eventId: 'rev-1', isPastEvent: true, goalMet: true, ranges: ['YTD'] },
      { eventId: 'no-goal', isPastEvent: true, goalMet: null, ranges: ['YTD'] },
      { eventId: 'withheld', isPastEvent: true, goalMet: null, ranges: ['YTD'] },
      { eventId: 'upcoming', isPastEvent: false, goalMet: null, ranges: [] },
    ]);
  });

  it('reads each period headline off the first row, with changes only for the compared periods', async () => {
    const { periods } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(periods.find((period) => period.range === 'YTD')).toEqual({
      range: 'YTD',
      totalUsd: 258000,
      registrationUsd: 180000,
      sponsorshipUsd: 78000,
      registrationShare: 0.7,
      sponsorshipShare: 0.3,
      hasUnconverted: false,
      changes: { total: 0.06, registration: 0, sponsorship: null },
    });
    expect(periods.find((period) => period.range === 'COMPLETED_YEAR')).toMatchObject({ registrationShare: null, hasUnconverted: true });
    expect(periods.find((period) => period.range === 'COMPLETED_YEAR_3')).toMatchObject({ totalUsd: 0, changes: null });
  });

  it('withholds each goal set in local currency apart from the revenue, dropping one outside every period or with no id', async () => {
    execute.mockResolvedValue({
      rows: [
        revenueRow({ HAS_UNCONVERTED_REVENUE_GOAL: true, SPONSORSHIP_REVENUE_GOAL: 60000 }),
        revenueRow({ EVENT_ID: 'rev-3', HAS_UNCONVERTED_REVENUE_GOAL: true, SPONSORSHIP_REVENUE_GOAL: null }),
        revenueRow({ EVENT_ID: 'rev-2', IN_PERIOD_YTD: false }),
        revenueRow({ EVENT_ID: null }),
      ],
    });

    const { events } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      eventId: 'rev-1',
      registrationGoal: null,
      sponsorshipGoal: null,
      hasUnconverted: false,
      registrationGoalWithheld: true,
      sponsorshipGoalWithheld: true,
    });
    expect(events[1]).toMatchObject({ eventId: 'rev-3', registrationGoalWithheld: true, sponsorshipGoalWithheld: false });
  });

  it('keeps the headline when no event falls in any period', async () => {
    execute.mockResolvedValue({ rows: [revenueRow({ IN_PERIOD_YTD: false })] });

    const revenue = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(revenue.events).toEqual([]);
    expect(revenue.eventsMeasured).toBe(true);
    expect(revenue.periods.find((period) => period.range === 'YTD')?.totalUsd).toBe(258000);
  });

  it('falls back to the overview total alone when the revenue view has no row for the foundation', async () => {
    execute.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [{ REVENUE_USD_YTD: 1200, REVENUE_USD_LAST_COMPLETED_YEAR: null, REVENUE_USD_PREV_COMPLETED_YEAR: 0, REVENUE_USD_3RD_LAST_COMPLETED_YEAR: 5 }],
    });

    const revenue = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    const [sql, binds] = execute.mock.calls[1];
    expect(sql).toContain('HEALTH_OVERVIEW_REVENUE');
    expect(sql).toContain("LOWER(revenue_domain) = 'events'");
    expect(binds).toEqual(['acme']);
    expect(revenue.events).toEqual([]);
    expect(revenue.eventsMeasured).toBe(false);
    expect(revenue.periods.find((period) => period.range === 'YTD')).toEqual({
      range: 'YTD',
      totalUsd: 1200,
      registrationUsd: null,
      sponsorshipUsd: null,
      registrationShare: null,
      sponsorshipShare: null,
      hasUnconverted: false,
      changes: null,
    });
    expect(revenue.periods.map((period) => period.range).sort()).toEqual(['COMPLETED_YEAR_2', 'COMPLETED_YEAR_3', 'YTD']);
  });

  it('reads a foundation with no row in either view as unmeasured, never as zero revenue', async () => {
    execute.mockResolvedValue({ rows: [] });

    const revenue = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(revenue).toEqual({ periods: [], events: [], eventsMeasured: false });
  });

  it('warns and truncates when the read hits the cap', async () => {
    execute.mockResolvedValue({ rows: Array.from({ length: HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP + 1 }, (_, i) => revenueRow({ EVENT_ID: `rev-${i}` })) });

    const { events } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP);
    expect(warning).toHaveBeenCalledWith(req, 'get_events_revenue', expect.any(String), expect.objectContaining({ foundation_slug: 'acme' }));
  });

  it('warns when the in-period row past the cap has no event id', async () => {
    const rows = Array.from({ length: HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP + 1 }, (_, i) =>
      revenueRow({ EVENT_ID: i < HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP ? `rev-${i}` : null })
    );
    execute.mockResolvedValue({ rows });

    await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(warning).toHaveBeenCalledWith(req, 'get_events_revenue', expect.any(String), expect.objectContaining({ foundation_slug: 'acme' }));
  });

  it('warns when an upcoming event falls past the cap', async () => {
    const rows = Array.from({ length: HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP + 1 }, (_, i) =>
      revenueRow({ EVENT_ID: `rev-${i}`, ...(i === HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP ? { IS_PAST_EVENT: false, IN_PERIOD_YTD: false } : {}) })
    );
    execute.mockResolvedValue({ rows });

    await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(warning).toHaveBeenCalledWith(req, 'get_events_revenue', expect.any(String), expect.objectContaining({ foundation_slug: 'acme' }));
  });

  it('does not warn when only events outside every period fall past the cap', async () => {
    const rows = Array.from({ length: HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP + 1 }, (_, i) =>
      revenueRow({ EVENT_ID: `rev-${i}`, IN_PERIOD_YTD: i < HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP })
    );
    execute.mockResolvedValue({ rows });

    const { events } = await new HealthMetricsEventsService().getRevenue(req, { foundationSlug: 'acme' });

    expect(events).toHaveLength(HEALTH_METRICS_EVENTS_REVENUE_EVENT_CAP);
    expect(warning).not.toHaveBeenCalledWith(req, 'get_events_revenue', expect.any(String), expect.anything());
  });
});

describe('HealthMetricsEventsService.getSpeakers', () => {
  function drilldownRow(overrides: Record<string, unknown> = {}) {
    return {
      ACCOUNT_ID: null,
      ACCOUNT_NAME: null,
      IS_ALL_ORGANIZATIONS: true,
      IS_UNAFFILIATED_ORGANIZATION: false,
      PROPOSALS_SUBMITTED_COUNT_YTD: 6283,
      PROPOSALS_ACCEPTED_COUNT_YTD: 348,
      PROPOSALS_IN_REVIEW_COUNT_YTD: 3447,
      PROPOSALS_DECLINED_COUNT_YTD: 2488,
      SPEAKERS_COUNT_YTD: 3559,
      ACCEPTANCE_RATE_YTD: '0.055388',
      SORT_RANK_YTD: null,
      SPEAKERS_COUNT_CHANGE_PCT_YTD: '-0.143029',
      PROPOSALS_SUBMITTED_COUNT_3RD_LAST_COMPLETED_YEAR: 8017,
      ...overrides,
    };
  }

  function proposalRow(overrides: Record<string, unknown> = {}) {
    return {
      PROPOSAL_KEY: 'p-1',
      PERIOD: 'YTD',
      ACCOUNT_NAME: 'Acme Motors',
      JOB_TITLE: 'Staff Engineer',
      EVENT_NAME: 'Acme Summit',
      SESSION_TITLE: 'A talk',
      SUBMISSION_DATE: new Date('2026-03-10T00:00:00.000Z'),
      SUBMISSION_STATUS_ORIGINAL: 'Waitlisted',
      PROPOSAL_STATUS_GROUP: 'In review',
      IS_UNAFFILIATED_PROPOSAL: false,
      ...overrides,
    };
  }

  function mockReads(drilldown: Record<string, unknown>[], proposals: Record<string, unknown>[]) {
    execute.mockImplementation(async (sql: string) => ({ rows: sql.includes('ORG_DRILLDOWN') ? drilldown : proposals }));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockReads(
      [
        drilldownRow(),
        drilldownRow({ IS_ALL_ORGANIZATIONS: false, IS_UNAFFILIATED_ORGANIZATION: true, PROPOSALS_SUBMITTED_COUNT_YTD: 1351 }),
        drilldownRow({
          IS_ALL_ORGANIZATIONS: false,
          ACCOUNT_ID: 'org-a',
          ACCOUNT_NAME: 'Acme Motors',
          LOGO_URL: 'https://logos.example/acme.png',
          PROPOSALS_SUBMITTED_COUNT_YTD: 324,
          SORT_RANK_YTD: 1,
        }),
        drilldownRow({ IS_ALL_ORGANIZATIONS: false, ACCOUNT_ID: 'org-b', ACCOUNT_NAME: 'Beta Coastal', SORT_RANK_YTD: 12, SORT_RANK_LAST_COMPLETED_YEAR: 4 }),
      ],
      [proposalRow()]
    );
  });

  it('binds only the foundation in both reads, joins company logos, and keeps the top ten and the latest few per period', async () => {
    await new HealthMetricsEventsService().getSpeakers(req, { foundationSlug: 'acme' });

    expect(execute).toHaveBeenCalledTimes(2);
    const [drilldownSql, drilldownBinds] = execute.mock.calls.find(([sql]) => sql.includes('ORG_DRILLDOWN')) ?? [];
    const [listSql, listBinds] = execute.mock.calls.find(([sql]) => sql.includes('PROPOSALS_LIST')) ?? [];
    expect(drilldownBinds).toEqual(['acme']);
    expect(listBinds).toEqual(['acme']);
    expect(drilldownSql).toContain('d.sort_rank_3rd_last_completed_year <= 10');
    expect(drilldownSql).toContain('d.speakers_count_change_pct_last_completed_year');
    expect(drilldownSql).not.toContain('change_pct_prev_completed_year');
    expect(drilldownSql).toContain('LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ACCOUNT_TO_CDEV_ORG_MAPPING logos ON logos.account_id = d.account_id');
    expect(drilldownSql).toContain(
      'ORDER BY d.is_all_organizations DESC, d.is_unaffiliated_organization DESC, d.account_name ASC NULLS LAST, d.account_id ASC NULLS LAST'
    );
    expect(listSql).toContain("WHEN p.is_ytd THEN 'YTD'");
    expect(listSql).toContain('LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ACCOUNT_TO_CDEV_ORG_MAPPING logos ON logos.account_id = p.account_id');
    expect(listSql).toContain(
      `QUALIFY ROW_NUMBER() OVER (PARTITION BY period ORDER BY TO_DATE(p.submission_date) DESC NULLS LAST, p.proposal_key) <= ${HEALTH_METRICS_EVENTS_SPEAKERS_RECENT_PROPOSALS}`
    );
    expect(listSql).not.toContain('proposal_status_group IN');
    // The speaker is shown by job title; the name never leaves the warehouse.
    expect(listSql).toContain('job_title');
    expect(listSql).not.toContain('speaker_name');
  });

  it('maps the scope row per period, with the speakers change only where compared', async () => {
    const { periods } = await new HealthMetricsEventsService().getSpeakers(req, { foundationSlug: 'acme' });

    expect(periods).toHaveLength(HEALTH_METRICS_L2_RANGES.length);
    expect(periods.find((period) => period.range === 'YTD')).toEqual({
      range: 'YTD',
      submitted: 6283,
      accepted: 348,
      inReview: 3447,
      declined: 2488,
      speakers: 3559,
      acceptanceRate: 0.055388,
      changes: { speakers: -0.143029 },
    });
    expect(periods.find((period) => period.range === 'COMPLETED_YEAR_3')).toMatchObject({ submitted: 8017, changes: null });
  });

  it('keeps companies to the periods they rank in, leaving the unaffiliated row out of the ranking', async () => {
    const { organizations } = await new HealthMetricsEventsService().getSpeakers(req, { foundationSlug: 'acme' });

    expect(organizations).toEqual([
      { accountId: 'org-a', accountName: 'Acme Motors', logoUrl: 'https://logos.example/acme.png', periods: [{ range: 'YTD', rank: 1, submitted: 324 }] },
      { accountId: 'org-b', accountName: 'Beta Coastal', logoUrl: '', periods: [{ range: 'COMPLETED_YEAR', rank: 4, submitted: null }] },
    ]);
  });

  it('maps a proposal with its status group and drops one with no key or period', async () => {
    mockReads([drilldownRow()], [proposalRow(), proposalRow({ PROPOSAL_KEY: null }), proposalRow({ PROPOSAL_KEY: 'p-2', PERIOD: null })]);

    const { proposals } = await new HealthMetricsEventsService().getSpeakers(req, { foundationSlug: 'acme' });
    const [listSql] = execute.mock.calls.find(([sql]) => sql.includes('PROPOSALS_LIST')) ?? [];

    // Filtered before the cap, so a key-less row cannot crowd a real one out of the list.
    expect(listSql.indexOf('AND p.proposal_key IS NOT NULL')).toBeGreaterThan(-1);
    expect(listSql.indexOf('AND p.proposal_key IS NOT NULL')).toBeLessThan(listSql.indexOf('QUALIFY'));

    expect(proposals).toEqual([
      {
        proposalKey: 'p-1',
        range: 'YTD',
        jobTitle: 'Staff Engineer',
        organizationName: 'Acme Motors',
        logoUrl: '',
        unaffiliated: false,
        eventName: 'Acme Summit',
        sessionTitle: 'A talk',
        submissionDate: '2026-03-10',
        status: 'Waitlisted',
        statusGroup: 'in-review',
      },
    ]);
  });

  it('reads a blank job title as none', async () => {
    mockReads([drilldownRow()], [proposalRow({ JOB_TITLE: '  ' }), proposalRow({ PROPOSAL_KEY: 'p-2', JOB_TITLE: null })]);

    const { proposals } = await new HealthMetricsEventsService().getSpeakers(req, { foundationSlug: 'acme' });

    expect(proposals.map((proposal) => proposal.jobTitle)).toEqual([null, null]);
  });

  it('returns no periods when the foundation has no scope row', async () => {
    mockReads([], []);

    await expect(new HealthMetricsEventsService().getSpeakers(req, { foundationSlug: 'acme' })).resolves.toEqual({
      periods: [],
      organizations: [],
      proposals: [],
    });
  });
});

describe('HealthMetricsEventsService.getOrganizations', () => {
  const baseQuery: HealthMetricsEventsOrganizationsQuery = {
    foundationSlug: 'acme',
    range: 'YTD',
    segment: 'all',
    search: '',
    offset: 0,
    pageSize: 25,
    sort: null,
  };

  function organizationRow(overrides: Record<string, unknown> = {}) {
    return {
      SCOPE_TOTAL: 120,
      TOTAL_RECORDS: 40,
      IS_PAGE_ROW: true,
      ACCOUNT_ID: '0014100000AcmeAAAA',
      ACCOUNT_NAME: 'Acme Motors',
      LOGO_URL: 'https://acme-motors.example/logo.png',
      IS_MEMBER: true,
      MEMBERSHIP_TIER: ' Gold ',
      REGISTRATIONS_COUNT: 420,
      SPONSORSHIP_REVENUE: 150000,
      PROPOSALS_COUNT: 12,
      SPEAKERS_COUNT: 4,
      EVENTS_COUNT: 3,
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockResolvedValue({ rows: [organizationRow()] });
  });

  it('reads the period columns of the active all-projects rows for the foundation', async () => {
    await new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, range: 'COMPLETED_YEAR_3' });

    const [sql, binds] = execute.mock.calls[0];
    expect(sql).toContain('ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_REGISTRATIONS_ORG_OVERVIEW');
    expect(sql).toContain('registrations_count_3rd_last_completed_year AS registrations_count');
    expect(sql).not.toContain('registrations_share');
    expect(sql).toContain('sort_rank_3rd_last_completed_year AS sort_rank');
    expect(sql).toContain('AND is_all_projects = TRUE');
    // The mapper drops a row with no account id, so the counts must not include it either.
    expect(sql).toContain('AND account_id IS NOT NULL');
    expect(sql).toContain('events_count_3rd_last_completed_year > 0');
    expect(sql).toContain('ORDER BY sort_rank ASC NULLS LAST, account_id ASC');
    expect(sql).not.toContain('ILIKE');
    expect(binds).toEqual(['acme', 'acme']);
  });

  it("joins the mapped logo over the view's own, and the company's current tier from the foundation's all-projects rows", async () => {
    await new HealthMetricsEventsService().getOrganizations(req, baseQuery);

    const [sql] = execute.mock.calls[0];
    expect(sql).toContain('LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ACCOUNT_TO_CDEV_ORG_MAPPING logos ON logos.account_id = page.account_id');
    expect(sql).toContain("COALESCE(NULLIF(TRIM(logos.logo_url), ''), NULLIF(TRIM(page.logo_url), '')) AS logo_url");
    expect(sql).toContain('FROM ANALYTICS.PLATINUM_LFX_ONE.ENGAGEMENT_ORG_PARTICIPATION');
    // The tier joins before the page is cut, so a Membership sort covers every page.
    expect(sql).toMatch(
      /WITH tiers AS \(\s+--[^\n]*\n\s+SELECT account_id, MAX\(NULLIF\(TRIM\(membership_tier\), ''\)\) AS membership_tier\s+FROM ANALYTICS\.PLATINUM_LFX_ONE\.ENGAGEMENT_ORG_PARTICIPATION\s+WHERE foundation_slug = \?\s+AND is_all_projects = TRUE\s+GROUP BY account_id/
    );
    expect(sql).toContain('SELECT scoped.*, tiers.membership_tier FROM scoped LEFT JOIN tiers ON tiers.account_id = scoped.account_id');
    expect(sql).toContain('page.membership_tier,');
  });

  it("sorts every page by the reader's column, empty values last, then the view's rank, and keeps that order after the joins", async () => {
    await new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, sort: { key: 'sponsorship', direction: 'desc' } });

    const [sql] = execute.mock.calls[0];
    const order = 'NULLIF(sponsorship_revenue, 0) DESC NULLS LAST, sort_rank ASC NULLS LAST, account_id ASC';
    expect(sql).toContain(`ROW_NUMBER() OVER (ORDER BY ${order}) AS page_position`);
    // The page cut follows the same order as its row positions.
    expect((sql as string).replace(/\s+/g, ' ')).toContain(`ORDER BY ${order} LIMIT`);
    expect(sql).toContain('ORDER BY page.page_position ASC NULLS LAST');

    execute.mockClear();
    await new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, sort: { key: 'membership', direction: 'desc' } });
    // A non-member ranks lowest; a member with no tier or a "Non-Member" one reads "Member", an unnamed tier.
    expect(execute.mock.calls[0][0]).toContain('CASE WHEN NOT COALESCE(is_member, FALSE) THEN 0 ELSE COALESCE(NULLIF(CASE WHEN');
  });

  it('binds the search once, with its wildcards escaped', async () => {
    await new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, search: '50%_off' });

    const [sql, binds] = execute.mock.calls[0];
    expect(sql).toContain("account_name ILIKE ? ESCAPE '!'");
    expect((sql as string).match(/\?/g)).toHaveLength(binds.length);
    // The tier lookup's slug comes first in the text, then the scope's, then the search.
    expect(binds).toEqual(['acme', 'acme', '%50!%!_off%']);
  });

  it.each([
    ['members', 'is_member = TRUE'],
    ['non-members', 'COALESCE(is_member, FALSE) = FALSE'],
  ] as const)('filters the %s segment', async (segment, predicate) => {
    await new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, segment });

    expect(execute.mock.calls[0][0]).toContain(`WHERE ${predicate}`);
  });

  it('clamps the page size and offset it interpolates', async () => {
    await new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, pageSize: 5000, offset: Number.MAX_SAFE_INTEGER });

    const maxOffset = MAX_SNOWFLAKE_PAGINATION_PAGE * HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE;
    expect(execute.mock.calls[0][0]).toContain(`LIMIT ${HEALTH_METRICS_EVENTS_ORGANIZATIONS_MAX_PAGE_SIZE} OFFSET ${maxOffset}`);
  });

  it('maps the page rows and reads the totals off the first row', async () => {
    execute.mockResolvedValue({
      rows: [
        organizationRow(),
        organizationRow({ ACCOUNT_ID: 'org-b', ACCOUNT_NAME: null, LOGO_URL: '', IS_MEMBER: null, MEMBERSHIP_TIER: '  ', SPONSORSHIP_REVENUE: null }),
      ],
    });

    await expect(new HealthMetricsEventsService().getOrganizations(req, baseQuery)).resolves.toEqual({
      rows: [
        {
          accountId: '0014100000AcmeAAAA',
          accountName: 'Acme Motors',
          logoUrl: 'https://acme-motors.example/logo.png',
          isMember: true,
          membershipTier: 'Gold',
          registrations: 420,
          sponsorshipUsd: 150000,
          proposals: 12,
          speakers: 4,
          events: 3,
        },
        {
          accountId: 'org-b',
          accountName: 'org-b',
          logoUrl: null,
          isMember: false,
          membershipTier: null,
          registrations: 420,
          sponsorshipUsd: null,
          proposals: 12,
          speakers: 4,
          events: 3,
        },
      ],
      totalRecords: 40,
      scopeTotal: 120,
    });
  });

  it('keeps the totals when the page is past the end', async () => {
    execute.mockResolvedValue({ rows: [organizationRow({ IS_PAGE_ROW: null, ACCOUNT_ID: null })] });

    await expect(new HealthMetricsEventsService().getOrganizations(req, { ...baseQuery, offset: 500 })).resolves.toEqual({
      rows: [],
      totalRecords: 40,
      scopeTotal: 120,
    });
  });

  it('drops a page row without an account id', async () => {
    execute.mockResolvedValue({ rows: [organizationRow({ ACCOUNT_ID: null })] });

    const { rows } = await new HealthMetricsEventsService().getOrganizations(req, baseQuery);

    expect(rows).toEqual([]);
  });
});

describe('HealthMetricsEventsService.getSpeakerProposalsPage', () => {
  const baseQuery: HealthMetricsEventsSpeakerProposalsQuery = {
    foundationSlug: 'acme',
    range: 'YTD',
    eventId: '',
    status: null,
    offset: 0,
    pageSize: 25,
    includeEvents: false,
    sort: null,
  };
  const PAGE_SQL = /WITH matched AS/;

  function proposalRow(overrides: Record<string, unknown> = {}) {
    return {
      TOTAL_RECORDS: 42,
      IS_PAGE_ROW: true,
      PROPOSAL_KEY: 'p-1',
      ACCOUNT_NAME: 'Acme Motors',
      JOB_TITLE: ' Staff Engineer ',
      EVENT_NAME: 'Acme Summit',
      SESSION_TITLE: 'Scaling builds',
      SUBMISSION_DATE: new Date('2026-03-02T00:00:00.000Z'),
      SUBMISSION_STATUS_ORIGINAL: 'Accepted',
      PROPOSAL_STATUS_GROUP: 'Accepted',
      IS_UNAFFILIATED_PROPOSAL: false,
      LOGO_URL: 'https://acme-motors.example/logo.png',
      ...overrides,
    };
  }

  function respond(pageRows: unknown[], eventRows: unknown[] = []): void {
    execute.mockImplementation(async (sql: string) => ({ rows: PAGE_SQL.test(sql) ? pageRows : eventRows }));
  }

  function pageCall() {
    return execute.mock.calls.find(([sql]) => PAGE_SQL.test(sql as string)) ?? [];
  }

  beforeEach(() => {
    vi.clearAllMocks();
    respond([proposalRow()]);
  });

  it('reads the period flag of the all-projects proposals, newest day first, with no filter bound', async () => {
    await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, range: 'COMPLETED_YEAR_2' });

    const [sql, binds] = pageCall();
    expect(sql).toContain('ANALYTICS.PLATINUM_LFX_ONE.MARKETING_EVENT_SPEAKER_PROPOSALS_LIST');
    expect(sql).toContain('AND p.is_all_projects = TRUE');
    expect(sql).toContain('AND p.is_prev_completed_year = TRUE');
    expect(sql).toContain('AND p.proposal_key IS NOT NULL');
    expect(sql).toContain('ORDER BY TO_DATE(submission_date) DESC NULLS LAST, proposal_key ASC');
    expect(sql).toContain('LEFT JOIN ANALYTICS.PLATINUM_LFX_ONE.ACCOUNT_TO_CDEV_ORG_MAPPING logos ON logos.account_id = page.account_id');
    expect(sql).not.toContain('event_id = ?');
    expect(binds).toEqual(['acme']);
  });

  it('sorts the whole period by a picked column, each as its cell reads, then the most recent first, and keeps the order', async () => {
    await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, sort: { key: 'status', direction: 'asc' } });

    const [sql, binds] = pageCall();
    const status =
      "CASE WHEN proposal_status_group = 'Accepted' THEN 'Accepted' WHEN proposal_status_group = 'In review' THEN 'In review' WHEN proposal_status_group = 'Declined' THEN 'Declined' ELSE COALESCE(submission_status_original, proposal_status_group) END";
    expect(sql).toContain(`ROW_NUMBER() OVER (ORDER BY COLLATE(NULLIF(NULLIF(TRIM(${status}`);
    expect(sql).toContain("'en-ci-ai') ASC NULLS LAST, TO_DATE(submission_date) DESC NULLS LAST, proposal_key ASC");
    expect(sql).toContain('ORDER BY page.page_position ASC NULLS LAST');
    expect(binds).toEqual(['acme']);

    // The speaker's job title is blank after the same trim the cell uses, so a whitespace-only one falls to the session title.
    execute.mockClear();
    await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, sort: { key: 'speaker', direction: 'asc' } });
    expect(pageCall()[0]).toContain(`COALESCE(NULLIF(${healthMetricsTrimSql('job_title')}, ''), session_title)`);
    expect(healthMetricsTrimSql('job_title')).toContain('\\u00a0');

    execute.mockClear();
    await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, sort: { key: 'company', direction: 'desc' } });
    // An unaffiliated speaker reads "Individual", as the Company cell shows it.
    expect(pageCall()[0]).toContain("CASE WHEN is_unaffiliated_proposal = TRUE THEN 'Individual' ELSE account_name END");
  });

  it('binds the event and the status group the view names', async () => {
    await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, eventId: 'evt-1', status: 'in-review' });

    const [sql, binds] = pageCall();
    expect(sql).toContain('AND p.event_id = ?');
    expect(sql).toContain('AND p.proposal_status_group = ?');
    expect((sql as string).match(/\?/g)).toHaveLength(binds.length);
    expect(binds).toEqual(['acme', 'evt-1', 'In review']);
  });

  it('clamps the page size and offset it interpolates', async () => {
    await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, pageSize: 5000, offset: Number.MAX_SAFE_INTEGER });

    const maxOffset = MAX_SNOWFLAKE_PAGINATION_PAGE * HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE;
    expect(pageCall()[0]).toContain(`LIMIT ${HEALTH_METRICS_EVENTS_SPEAKER_PROPOSALS_MAX_PAGE_SIZE} OFFSET ${maxOffset}`);
  });

  it('maps the page rows to the requested period and lists the period events when asked', async () => {
    respond(
      [proposalRow(), proposalRow({ PROPOSAL_KEY: 'p-2', JOB_TITLE: null, IS_UNAFFILIATED_PROPOSAL: true, PROPOSAL_STATUS_GROUP: 'Other', LOGO_URL: null })],
      [
        { EVENT_ID: 'evt-2', EVENT_NAME: ' Acme Summit 2026 ' },
        { EVENT_ID: 'evt-1', EVENT_NAME: null },
        { EVENT_ID: null, EVENT_NAME: 'Orphan' },
      ]
    );

    const page = await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, includeEvents: true });

    expect(page.totalRecords).toBe(42);
    expect(page.rows.map((row) => [row.proposalKey, row.range, row.jobTitle, row.unaffiliated, row.statusGroup, row.logoUrl])).toEqual([
      ['p-1', 'YTD', 'Staff Engineer', false, 'accepted', 'https://acme-motors.example/logo.png'],
      ['p-2', 'YTD', null, true, null, ''],
    ]);
    expect(page.events).toEqual([
      { id: 'evt-2', name: 'Acme Summit 2026' },
      { id: 'evt-1', name: 'evt-1' },
    ]);
    const eventsCall = execute.mock.calls.find(([sql]) => !PAGE_SQL.test(sql as string));
    expect(eventsCall?.[0]).toContain('GROUP BY event_id');
    expect(eventsCall?.[0]).toContain('ORDER BY MAX(event_start_date) DESC NULLS LAST');
    expect(eventsCall?.[0]).toContain('AND is_ytd = TRUE');
    expect(eventsCall?.[1]).toEqual(['acme']);
  });

  it('skips the events read unless asked, as filter changes keep the list', async () => {
    const page = await new HealthMetricsEventsService().getSpeakerProposalsPage(req, baseQuery);

    expect(page.events).toBeNull();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('keeps the total when the page is past the end', async () => {
    respond([proposalRow({ IS_PAGE_ROW: null, PROPOSAL_KEY: null })]);

    const page = await new HealthMetricsEventsService().getSpeakerProposalsPage(req, { ...baseQuery, offset: 500 });

    expect(page).toEqual({ rows: [], totalRecords: 42, events: null });
  });
});

describe('HealthMetricsEventsService.getSponsorship', () => {
  function summaryRow(overrides: Record<string, unknown> = {}) {
    return {
      IS_ALL_TIERS: true,
      NORMALIZED_TIER_NAME: null,
      SPONSORSHIP_REVENUE_USD_YTD: 750000,
      SPONSORSHIP_REVENUE_GOAL_YTD: 1000000,
      TIER_PACKAGE_COUNT_YTD: 12,
      ADD_ON_COUNT_YTD: 3,
      PROGRESS_TO_GOAL_PCT_YTD: 0.75,
      SPONSORSHIP_REVENUE_USD_LAST_COMPLETED_YEAR: 600000,
      SPONSORSHIP_REVENUE_GOAL_LAST_COMPLETED_YEAR: 0,
      TIER_PACKAGE_COUNT_LAST_COMPLETED_YEAR: 9,
      ADD_ON_COUNT_LAST_COMPLETED_YEAR: 0,
      SPONSORSHIP_REVENUE_GOAL_PREV_COMPLETED_YEAR: null,
      SPONSORSHIP_REVENUE_CHANGE_PCT_YTD: '0.25',
      SPONSORSHIP_REVENUE_CHANGE_PCT_LAST_COMPLETED_YEAR: null,
      ...overrides,
    };
  }

  function tierRow(name: string, ytd: number | null, ytdRank: number | null, lastYear: number | null = 0) {
    return {
      IS_ALL_TIERS: false,
      NORMALIZED_TIER_NAME: name,
      TIER_PACKAGE_COUNT_YTD: ytd,
      SORT_RANK_YTD: ytdRank,
      TIER_PACKAGE_COUNT_LAST_COMPLETED_YEAR: lastYear,
      SPONSORSHIP_REVENUE_CHANGE_PCT_YTD: '0.9',
    };
  }

  function mockSummary(summary: Record<string, unknown>[]) {
    execute.mockResolvedValue({ rows: summary });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockSummary([
      summaryRow(),
      tierRow('Gold', 5, 2),
      tierRow('Platinum', 2, 3, 9),
      tierRow('Silver', 5, 1),
      tierRow('Bronze', 0, 4),
      tierRow('Startup', null, 5),
    ]);
  });

  it('reads every period, and the change, from the summary view alone, binding only the foundation', async () => {
    await new HealthMetricsEventsService().getSponsorship(req, { foundationSlug: 'acme' });

    expect(execute).toHaveBeenCalledTimes(1);
    const [summarySql, summaryBinds] = execute.mock.calls[0];
    expect(summarySql).toContain('MARKETING_EVENT_SPONSORSHIP_SUMMARY');
    expect(summarySql).not.toContain('MARKETING_EVENT_REVENUE');
    expect(summaryBinds).toEqual(['acme']);
    expect(summarySql).toContain('is_all_projects = TRUE');
    for (const suffix of ['ytd', 'last_completed_year', 'prev_completed_year', '3rd_last_completed_year']) {
      expect(summarySql).toContain(`sponsorship_revenue_goal_${suffix}`);
      expect(summarySql).toContain(`add_on_count_${suffix}`);
      expect(summarySql).toContain(`sort_rank_${suffix}`);
    }
    expect(summarySql).toContain('progress_to_goal_pct_ytd');
    expect(summarySql).toContain('progress_to_goal_pct_last_completed_year');
    expect(summarySql).not.toContain('progress_to_goal_pct_prev_completed_year');
    for (const suffix of ['ytd', 'last_completed_year', 'prev_completed_year']) {
      expect(summarySql).toContain(`sponsorship_revenue_change_pct_${suffix}`);
    }
    expect(summarySql).not.toContain('change_pct_3rd_last_completed_year');
    expect(summarySql).not.toContain('foundation_sponsorship_revenue_change_pct');
  });

  it("maps each period in the view's tier order, treating a zero or missing goal as not set", async () => {
    const { periods } = await new HealthMetricsEventsService().getSponsorship(req, { foundationSlug: 'acme' });

    const byRange = (range: string) => periods.find((period) => period.range === range);
    expect(periods.map((period) => period.range)).toEqual(HEALTH_METRICS_L2_RANGES);
    expect(byRange('YTD')).toEqual({
      range: 'YTD',
      revenueUsd: 750000,
      goalUsd: 1000000,
      tierPackages: 12,
      addOns: 3,
      progressToGoal: 0.75,
      changes: { revenue: 0.25 },
      tiers: [
        { name: 'Silver', packages: 5 },
        { name: 'Gold', packages: 5 },
        { name: 'Platinum', packages: 2 },
      ],
    });
    expect(byRange('COMPLETED_YEAR')).toMatchObject({
      goalUsd: null,
      progressToGoal: null,
      addOns: 0,
      changes: { revenue: null },
      tiers: [{ name: 'Platinum', packages: 9 }],
    });
    expect(byRange('COMPLETED_YEAR_2')).toMatchObject({ revenueUsd: null, goalUsd: null, changes: { revenue: null }, tiers: [] });
    expect(byRange('COMPLETED_YEAR_3')?.changes).toBeNull();
  });

  it("takes the change from the all-tiers row, never a tier's", async () => {
    mockSummary([tierRow('Gold', 5, 1), summaryRow({ SPONSORSHIP_REVENUE_CHANGE_PCT_YTD: '-0.1' })]);

    const { periods } = await new HealthMetricsEventsService().getSponsorship(req, { foundationSlug: 'acme' });

    expect(periods.find((period) => period.range === 'YTD')?.changes).toEqual({ revenue: -0.1 });
  });

  it('reads a missing change as no change', async () => {
    mockSummary([summaryRow({ SPONSORSHIP_REVENUE_CHANGE_PCT_YTD: undefined })]);

    const { periods } = await new HealthMetricsEventsService().getSponsorship(req, { foundationSlug: 'acme' });

    expect(periods.find((period) => period.range === 'YTD')?.changes).toEqual({ revenue: null });
  });

  it('returns no periods without a scope row', async () => {
    mockSummary([tierRow('Gold', 5, 1)]);

    await expect(new HealthMetricsEventsService().getSponsorship(req, { foundationSlug: 'acme' })).resolves.toEqual({ periods: [] });
  });
});

describe('HealthMetricsEventsService.getGeography', () => {
  const scopeRow = {
    FOUNDATION_ID: 'fdn-acme',
    COUNTRIES_COUNT_YTD: 7,
    COUNTRIES_CHANGE_PCT_YTD: '0.4',
    COUNTRIES_COUNT_LAST_COMPLETED_YEAR: 6,
    COUNTRIES_CHANGE_PCT_LAST_COMPLETED_YEAR: null,
    COUNTRIES_COUNT_PREV_COMPLETED_YEAR: 2,
    COUNTRIES_COUNT_3RD_LAST_COMPLETED_YEAR: null,
  };

  function countryRow(country: string | null, ytd: number | null, lastYear: number | null = 0, code: string | null = null) {
    return { COUNTRY_CODE: code, COUNTRY: country, REGISTRATION_COUNT_YTD: ytd, REGISTRATION_COUNT_LAST_COMPLETED_YEAR: lastYear };
  }

  function mockReads(scope: Record<string, unknown>[], countries: Record<string, unknown>[]) {
    execute.mockImplementation(async (sql: string) => ({ rows: sql.includes('REGISTRATION_COUNTRY') ? countries : scope }));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockReads(
      [scopeRow],
      [
        countryRow('Japan', 50, 0, 'JP'),
        countryRow('Canada', 300, 10, 'CA'),
        countryRow('Germany', 50, 0, 'DE'),
        countryRow('Brazil', 20, 0, 'BR'),
        countryRow('Kenya', 10, 0, 'KE'),
        // A malformed or unassigned code keys nothing.
        countryRow('Norway', 5, 0, 'NOR'),
        countryRow('Britain', 2, 0, 'UK'),
        countryRow('Atlantis', 1),
        countryRow('Chile', 0),
        countryRow('Peru', null),
        countryRow(null, 99),
      ]
    );
  });

  it('reads the rollup by slug, then the countries by its foundation id', async () => {
    await new HealthMetricsEventsService().getGeography(req, { foundationSlug: 'acme' });

    expect(execute).toHaveBeenCalledTimes(2);
    const [scopeSql, scopeBinds] = execute.mock.calls.find(([sql]) => sql.includes('MARKETING_EVENT_AT_A_GLANCE')) ?? [];
    const [countrySql, countryBinds] = execute.mock.calls.find(([sql]) => sql.includes('REGISTRATION_COUNTRY')) ?? [];
    expect(scopeBinds).toEqual(['acme']);
    expect(scopeSql).toContain('is_all_projects = TRUE');
    expect(scopeSql).toContain('countries_change_pct_last_completed_year');
    expect(scopeSql).not.toContain('countries_change_pct_prev_completed_year');
    expect(countryBinds).toEqual(['fdn-acme']);
    expect(countrySql).toContain("AND NULLIF(TRIM(country), '') IS NOT NULL");
    // Rows fold by name first, keeping any valid two-letter code, then names sharing a code fold into one.
    // Only an assigned code (or XK) survives the first fold, so a placeholder code can neither merge countries nor outrank a real one.
    const kept = /UPPER\(TRIM\(country_code\)\) IN \(([^)]*)\)/.exec(countrySql as string)?.[1] ?? '';
    expect(kept).toContain("'US'");
    expect(kept).toContain("'GB'");
    expect(kept).toContain("'XK'");
    expect(kept).not.toContain("'UK'");
    expect(kept).not.toContain("'ZZ'");
    expect(countrySql).toContain("GROUP BY NULLIF(TRIM(country), '')");
    // Spellings fold by their words first, taking any code one carries, then by code; each group keeps its most common spelling.
    // Trimmed after the underscores turn to spaces, so "_united_kingdom_" reads as the same words as "United Kingdom".
    const nameKey = "LOWER(TRIM(REGEXP_REPLACE(REPLACE(country, '_', ' '), '[[:space:]]+', ' ')))";
    expect(countrySql).toContain(`${nameKey} AS name_key`);
    // The label's weights read the source's columns, qualified, never the SUM aliases of the same name.
    expect(countrySql).toMatch(
      /by_name AS \(\s+SELECT\s+name_key,\s+MAX\(country_code\) AS country_code,\s+MAX_BY\(spellings\.country, COALESCE\(spellings\.registration_count_/
    );
    expect(countrySql).toContain('COALESCE(spellings.registration_count_ytd, 0)');
    expect(countrySql).toContain('MAX_BY(by_name.country, COALESCE(by_name.registration_count_');
    expect(countrySql).toContain('GROUP BY name_key');
    expect(countrySql).toContain('GROUP BY COALESCE(country_code, name_key)');
    expect(countrySql).not.toContain('MAX(country) AS country');
    for (const suffix of ['ytd', 'last_completed_year', 'prev_completed_year', '3rd_last_completed_year']) {
      expect(scopeSql).toContain(`countries_count_${suffix}`);
      expect(countrySql).toContain(`SUM(registration_count_${suffix}) AS registration_count_${suffix}`);
      expect(countrySql).toContain(`SUM(by_name.registration_count_${suffix}) AS registration_count_${suffix}`);
    }
  });

  it('ranks every country in each period by registrations, then name, keeping only assigned codes', async () => {
    const { periods } = await new HealthMetricsEventsService().getGeography(req, { foundationSlug: 'acme' });

    const byRange = (range: string) => periods.find((period) => period.range === range);
    expect(periods.map((period) => period.range)).toEqual(HEALTH_METRICS_L2_RANGES);
    expect(byRange('YTD')).toEqual({
      range: 'YTD',
      countries: 7,
      changes: { countries: 0.4 },
      registrationsByCountry: [
        { code: 'CA', country: 'Canada', registrations: 300 },
        { code: 'DE', country: 'Germany', registrations: 50 },
        { code: 'JP', country: 'Japan', registrations: 50 },
        { code: 'BR', country: 'Brazil', registrations: 20 },
        { code: 'KE', country: 'Kenya', registrations: 10 },
        { code: null, country: 'Norway', registrations: 5 },
        { code: null, country: 'Britain', registrations: 2 },
        { code: null, country: 'Atlantis', registrations: 1 },
      ],
    });
    expect(byRange('COMPLETED_YEAR')).toMatchObject({
      countries: 6,
      changes: { countries: null },
      registrationsByCountry: [{ code: 'CA', country: 'Canada', registrations: 10 }],
    });
    expect(byRange('COMPLETED_YEAR_2')).toMatchObject({ countries: 2, changes: null, registrationsByCountry: [] });
    expect(byRange('COMPLETED_YEAR_3')).toMatchObject({ countries: null, changes: null });
  });

  it("names a country by its code, never by the data's own spelling, and reads a name with no code as words", async () => {
    mockReads(
      [scopeRow],
      [countryRow('us', 30, 0, 'US'), countryRow('united_kingdom', 20, 0, 'GB'), countryRow('kosovo', 5, 0, 'XK'), countryRow('north_atlantis', 3)]
    );

    const { periods } = await new HealthMetricsEventsService().getGeography(req, { foundationSlug: 'acme' });
    expect(periods.find((period) => period.range === 'YTD')?.registrationsByCountry.map((country) => country.country)).toEqual([
      'United States',
      'United Kingdom',
      'Kosovo',
      'North Atlantis',
    ]);
  });

  it('returns no periods without a rollup row, skipping the country read', async () => {
    mockReads([], []);

    await expect(new HealthMetricsEventsService().getGeography(req, { foundationSlug: 'acme' })).resolves.toEqual({ periods: [] });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('returns no periods for a rolled-up foundation with no country rows', async () => {
    mockReads([scopeRow], []);

    await expect(new HealthMetricsEventsService().getGeography(req, { foundationSlug: 'acme' })).resolves.toEqual({ periods: [] });
    expect(execute).toHaveBeenCalledTimes(2);
  });
});

describe('HealthMetricsEventsService.getEventSponsorship', () => {
  const tierRow = (overrides: Record<string, unknown> = {}) => ({
    SPONSORSHIP_TIER: 'Gold',
    SOLD: 16,
    SOLD_7D: 0,
    SOLD_30D: 0,
    SOLD_90D: 3,
    REVENUE_USD: 702000,
    REVENUE_7D_USD: 0,
    REVENUE_30D_USD: 0,
    REVENUE_90D_USD: 0,
    TODAY: '2026-12-05',
    ...overrides,
  });
  const read = () => new HealthMetricsEventsService().getEventSponsorship(req, { foundationSlug: 'acme', eventId: 'evt-1' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads only the USD tier view, scoped to the foundation through the week view, the way Snapshot does', async () => {
    execute.mockResolvedValue({ rows: [] });

    await read();

    expect(execute).toHaveBeenCalledTimes(1);
    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['evt-1', 'acme']);
    expect(sql).toContain('MARKETING_EVENT_SPONSORSHIPS_BY_TIER');
    expect(sql).toContain("t.currency_code = 'USD'");
    expect(sql).toContain('EVENT_REGISTRATIONS_WEEK_OVER_WEEK');
  });

  it('sums revenue (fee lines included) and sold counts (fee lines add none) over the tiers', async () => {
    execute.mockResolvedValue({
      rows: [
        tierRow(),
        tierRow({ SPONSORSHIP_TIER: 'Diamond', SOLD: 10, REVENUE_USD: 879150 }),
        tierRow({ SPONSORSHIP_TIER: 'Sales Tax', SOLD: 0, REVENUE_USD: 13289 }),
      ],
    });

    await expect(read()).resolves.toEqual({ revenueUsd: 702000 + 879150 + 13289, count: 26 });
  });

  it('returns null for an event with no tier rows, or another foundation’s', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(read()).resolves.toBeNull();
  });

  it('agrees with Snapshot on the same rows', async () => {
    const rows = [
      tierRow(),
      tierRow({ SPONSORSHIP_TIER: 'Gold ', SOLD: 1, REVENUE_USD: 80000 }),
      tierRow({ SPONSORSHIP_TIER: null, SOLD: 2, REVENUE_USD: 2000 }),
    ];
    execute
      .mockResolvedValueOnce({ rows })
      .mockResolvedValueOnce({ rows: [{ WEEK_START_DATE: '2026-10-19', WEEK_END_DATE: '2026-10-25', TODAY: '2026-12-05' }] });
    const sponsorship = await read();

    execute.mockReset();
    execute
      .mockResolvedValueOnce({ rows: [{ WEEK_START_DATE: '2026-10-19', WEEK_END_DATE: '2026-10-25', TODAY: '2026-12-05' }] })
      .mockResolvedValueOnce({ rows });
    const snapshot = await new HealthMetricsEventsService().getSnapshot(req, { foundationSlug: 'acme', eventId: 'evt-1' });

    expect(sponsorship?.revenueUsd).toBe(snapshot.sponsorshipRevenueUsd);
    expect(sponsorship?.count).toBe(snapshot.packages.reduce((total, p) => total + p.sold, 0));
  });
});

describe('HealthMetricsEventsService.getEventEndDate', () => {
  const read = () => new HealthMetricsEventsService().getEventEndDate(req, { foundationSlug: 'acme', eventId: 'evt-1' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reads the end date of the one event from the events table the list reads', async () => {
    execute.mockResolvedValue({ rows: [{ EVENT_END_DATE: '2027-04-29' }] });

    await expect(read()).resolves.toBe('2027-04-29');
    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['evt-1']);
    expect(sql).toContain('SILVER_DIM.EVENTS');
  });

  it('is null when the event has no end date or no row', async () => {
    execute.mockResolvedValue({ rows: [{ EVENT_END_DATE: null }] });
    await expect(read()).resolves.toBeNull();

    execute.mockResolvedValue({ rows: [] });
    await expect(read()).resolves.toBeNull();
  });
});

describe('HealthMetricsEventsService.getFoundationEvent', () => {
  const read = () => new HealthMetricsEventsService().getFoundationEvent(req, { foundationSlug: 'acme', eventId: 'evt-1' });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reads one listed-status event of the foundation's own project, with no money figure", async () => {
    execute.mockResolvedValue({
      rows: [{ EVENT_ID: 'evt-1', EVENT_NAME: 'Acme Summit', EVENT_START_DATE: '2027-04-28', IS_PAST_EVENT: false, EVENT_CITY: 'Lisbon' }],
    });

    await expect(read()).resolves.toMatchObject({
      eventId: 'evt-1',
      eventName: 'Acme Summit',
      eventStartDate: '2027-04-28',
      isPastEvent: false,
      city: 'Lisbon',
      sponsorshipUsd: null,
      registrationUsd: null,
    });
    const [sql, binds] = execute.mock.calls[0];
    expect(binds).toEqual(['evt-1', 'acme']);
    expect(sql).toMatch(/project_id IN \(SELECT project_id FROM ANALYTICS\.SILVER_DIM\.PROJECTS WHERE LOWER\(slug\) = LOWER\(\?\)\)/);
    expect(sql).toContain("event_status IN ('Planned', 'Pending', 'Completed', 'Active')");
  });

  it('is null when the foundation has no such event', async () => {
    execute.mockResolvedValue({ rows: [] });

    await expect(read()).resolves.toBeNull();
  });
});
