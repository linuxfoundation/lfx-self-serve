// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getRevenue, getRegistrationForecast, getPastEvents, getEventSponsorship, getEventEndDate, getRegistrationHistory, getFoundationEvent, find, warning } =
  vi.hoisted(() => ({
    getFoundationEvent: vi.fn(),
    find: vi.fn(),
    getRevenue: vi.fn(),
    getRegistrationForecast: vi.fn(),
    getPastEvents: vi.fn(),
    getEventSponsorship: vi.fn(),
    getEventEndDate: vi.fn(),
    getRegistrationHistory: vi.fn(),
    warning: vi.fn(),
  }));

vi.mock('./health-metrics-events.service', () => ({
  HealthMetricsEventsService: class {
    public getRevenue = getRevenue;
    public getFoundationEvent = getFoundationEvent;
    public getRegistrationForecast = getRegistrationForecast;
    public getPastEvents = getPastEvents;
    public getEventSponsorship = getEventSponsorship;
    public getEventEndDate = getEventEndDate;
    public getRegistrationHistory = getRegistrationHistory;
  },
}));
vi.mock('./event-service-events.service', () => ({
  EventServiceEventsService: class {
    public find = find;
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning, error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import type { Request } from 'express';

import { EventWorkspaceService } from './event-workspace.service';

const req = {} as Request;
const query = { foundationSlug: 'acme', eventId: 'evt-2027' };

const revenueEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: 'evt-2027',
  eventName: 'Acme Con 2027',
  eventStartDate: '2027-04-28',
  registrationUsd: 15545.2,
  sponsorshipUsd: 756210,
  registrationGoal: 900000,
  sponsorshipGoal: 3500000,
  hasUnconverted: false,
  registrationGoalWithheld: false,
  sponsorshipGoalWithheld: false,
  isPastEvent: false,
  goalMet: null,
  ranges: [],
  city: 'San Francisco',
  isVirtual: false,
  ...overrides,
});
const forecastEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: 'evt-2027',
  eventName: 'Acme Con 2027',
  eventStartDate: '2027-04-28',
  eventEndDate: '2027-04-30',
  forecastAvg: 4339,
  forecastLow: 3905,
  forecastHigh: 4773,
  registrationsNow: 50,
  priorYearSamePoint: 0,
  goal: 8000,
  daysLeft: 145,
  isNewEvent: false,
  city: 'San Francisco',
  isVirtual: false,
  ...overrides,
});
const pastEvent = (overrides: Record<string, unknown> = {}) => ({
  eventId: 'evt-2026',
  eventName: 'Acme Con 2026',
  eventStartDate: '2026-10-22',
  registrations: 4369,
  goal: 5000,
  registrationRevenueUsd: 4063739.02,
  ranges: ['YTD'],
  city: 'San Jose',
  isVirtual: false,
  ...overrides,
});

describe('EventWorkspaceService.getWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    getRevenue.mockResolvedValue({ periods: [], events: [revenueEvent()], eventsMeasured: true });
    getRegistrationForecast.mockResolvedValue({ events: [forecastEvent()] });
    getPastEvents.mockResolvedValue({ periods: [], events: [] });
    getEventSponsorship.mockResolvedValue({ revenueUsd: 756210, count: 14 });
    getEventEndDate.mockResolvedValue('2027-04-29');
    getRegistrationHistory.mockResolvedValue({ eventId: 'evt-2026', formats: [] });
    getFoundationEvent.mockResolvedValue(null);
    find.mockResolvedValue(undefined);
  });

  it('reads every number through the Health Metrics events service, scoped to the foundation', async () => {
    await new EventWorkspaceService().getWorkspace(req, query);

    expect(getRevenue).toHaveBeenCalledWith(req, { foundationSlug: 'acme' });
    expect(getRegistrationForecast).toHaveBeenCalledWith(req, { foundationSlug: 'acme' });
    expect(getEventSponsorship).toHaveBeenCalledWith(req, { foundationSlug: 'acme', eventId: 'evt-2027' });
  });

  it('fills an upcoming event: header, pacing and sponsorship equal what Health Metrics reports', async () => {
    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.event).toEqual({
      eventId: 'evt-2027',
      eventName: 'Acme Con 2027',
      eventStartDate: '2027-04-28',
      eventEndDate: '2027-04-29',
      city: 'San Francisco',
      isVirtual: false,
      isPastEvent: false,
      daysOut: 145,
    });
    expect(workspace.pacing.data).toMatchObject({ registered: 50, goal: 8000 });
    // Health Metrics' own record, untouched, so the page's forecast, range and verdict are Health Metrics'.
    expect(workspace.pacing.data?.forecast).toEqual(forecastEvent());
    expect(workspace.sponsorship.data).toMatchObject({ bookedUsd: 756210, count: 14, goalUsd: 3500000 });
    expect(workspace.afterEvent).toEqual({ data: null, reason: 'not-applicable' });
    expect(workspace.asOf).toBe('2026-12-05T12:00:00.000Z');
  });

  it('leaves the end date empty, not an error, when the events table cannot be read', async () => {
    getEventEndDate.mockRejectedValue(new Error('snowflake down'));

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.event.eventEndDate).toBeNull();
    expect(workspace.event.eventStartDate).toBe('2027-04-28');
  });

  it('does not invent a last edition: a zero prior-year point, or none, reads as editions not linked', async () => {
    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.pacing.data).toMatchObject({
      lastEditionSameDaysOut: null,
      lastEditionReason: 'editions-not-linked',
      lastEditionFinal: null,
      lastEditionCheckedIn: null,
    });
    expect(workspace.sponsorship.data).toMatchObject({ lastEditionBookedUsd: null, lastEditionCount: null });
  });

  it('passes through the prior-year point Health Metrics reports when it is positive', async () => {
    getRegistrationForecast.mockResolvedValue({ events: [forecastEvent({ priorYearSamePoint: 12 })] });

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.pacing.data).toMatchObject({ lastEditionSameDaysOut: 12, lastEditionReason: null });
  });

  it('fills a past event’s after-event block, with checked in null and why', async () => {
    getRevenue.mockResolvedValue({
      periods: [],
      events: [
        revenueEvent({
          eventId: 'evt-2026',
          eventName: 'Acme Con 2026',
          eventStartDate: '2026-10-22',
          isPastEvent: true,
          sponsorshipUsd: 3610730,
          ranges: ['YTD'],
        }),
      ],
      eventsMeasured: true,
    });
    getPastEvents.mockResolvedValue({ periods: [], events: [pastEvent()] });
    getEventSponsorship.mockResolvedValue({ revenueUsd: 3610730, count: 123 });

    const workspace = await new EventWorkspaceService().getWorkspace(req, { foundationSlug: 'acme', eventId: 'evt-2026' });

    expect(workspace.event).toMatchObject({ isPastEvent: true, daysOut: null });
    expect(workspace.pacing).toEqual({ data: null, reason: 'not-applicable' });
    expect(workspace.afterEvent.data).toEqual({
      registered: 4369,
      goal: 5000,
      lastEditionRegistered: null,
      checkedIn: null,
      checkedInReason: 'not-available-in-data-layer',
      sponsorshipUsd: 3610730,
      sponsorshipReason: null,
      sponsorshipCount: 123,
    });
  });

  describe('a past event against its last edition', () => {
    const pastWorkspace = async () => {
      getRevenue.mockResolvedValue({
        periods: [],
        events: [
          revenueEvent({
            eventId: 'evt-2026',
            eventName: 'Acme Con 2026',
            eventStartDate: '2026-10-22',
            isPastEvent: true,
            sponsorshipUsd: 3610730,
            ranges: ['YTD'],
          }),
        ],
        eventsMeasured: true,
      });
      getPastEvents.mockResolvedValue({ periods: [], events: [pastEvent()] });
      getEventSponsorship.mockResolvedValue({ revenueUsd: 3610730, count: 123 });
      return new EventWorkspaceService().getWorkspace(req, { foundationSlug: 'acme', eventId: 'evt-2026' });
    };
    const series = (format: string, priorYears: (number | null)[]) => ({
      format,
      points: priorYears.map((priorYear, index) => ({
        daysToEvent: index - priorYears.length + 1,
        actual: 1,
        forecastAvg: null,
        forecastLow: null,
        forecastHigh: null,
        priorYear,
      })),
    });

    it('sums the last edition’s final over the formats, read at the event’s last day', async () => {
      getRegistrationHistory.mockResolvedValue({ eventId: 'evt-2026', formats: [series('In Person', [100, 4000]), series('Virtual', [10, 800])] });

      const workspace = await pastWorkspace();

      expect(getRegistrationHistory).toHaveBeenCalledWith(req, { foundationSlug: 'acme', eventId: 'evt-2026' });
      expect(workspace.afterEvent.data).toMatchObject({ registered: 4369, goal: 5000, lastEditionRegistered: 4800 });
    });

    it.each([
      ['no earlier edition is linked (every prior point is zero)', [series('In Person', [0, 0])]],
      ['a format has no prior point', [series('In Person', [100, 4000]), series('Virtual', [10, null])]],
      [
        'a format stops before the event’s last day',
        [{ ...series('In Person', [4000]), points: [{ ...series('In Person', [4000]).points[0], daysToEvent: -30 }] }, series('Virtual', [10, 800])],
      ],
      ['there is no history at all', []],
    ])('has no comparison when %s', async (_label, formats) => {
      getRegistrationHistory.mockResolvedValue({ eventId: 'evt-2026', formats });

      expect((await pastWorkspace()).afterEvent.data?.lastEditionRegistered).toBeNull();
    });

    it('keeps the measured sponsorship dollars from the revenue view when the tier read fails', async () => {
      getRegistrationHistory.mockResolvedValue({ eventId: 'evt-2026', formats: [] });
      getEventSponsorship.mockRejectedValue(new Error('tier view down'));
      getRevenue.mockResolvedValue({
        periods: [],
        events: [revenueEvent({ eventId: 'evt-2026', isPastEvent: true, sponsorshipUsd: 3610730 })],
        eventsMeasured: true,
      });
      getPastEvents.mockResolvedValue({ periods: [], events: [pastEvent()] });

      const workspace = await new EventWorkspaceService().getWorkspace(req, { foundationSlug: 'acme', eventId: 'evt-2026' });

      expect(workspace.afterEvent.data).toMatchObject({ sponsorshipUsd: 3610730, sponsorshipCount: null });
    });

    it('has no comparison, and still fills the block, when the history cannot be read', async () => {
      getRegistrationHistory.mockRejectedValue(new Error('snowflake down'));

      expect((await pastWorkspace()).afterEvent.data).toMatchObject({ registered: 4369, lastEditionRegistered: null });
    });

    it('does not read the history for an upcoming event', async () => {
      await new EventWorkspaceService().getWorkspace(req, query);

      expect(getRegistrationHistory).not.toHaveBeenCalled();
    });
  });

  it('keeps the forecast, with a null count, when Health Metrics has no current registration count', async () => {
    getRegistrationForecast.mockResolvedValue({ events: [forecastEvent({ registrationsNow: null })] });

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.pacing.reason).toBeNull();
    expect(workspace.pacing.data).toMatchObject({ registered: null, forecast: { forecastAvg: 4339 } });
  });

  it.each([0, -5])('reads a goal of %s as no goal, as Health Metrics does', async (goal) => {
    getRegistrationForecast.mockResolvedValue({ events: [forecastEvent({ goal })] });

    expect((await new EventWorkspaceService().getWorkspace(req, query)).pacing.data?.goal).toBeNull();
  });

  it('keeps the forecast’s explicit null countdown for a running event, never a negative one', async () => {
    getRegistrationForecast.mockResolvedValue({ events: [forecastEvent({ daysLeft: null })] });

    expect((await new EventWorkspaceService().getWorkspace(req, query)).event.daysOut).toBeNull();
  });

  it('answers not found for an event outside the foundation, without reading its other blocks', async () => {
    getRevenue.mockResolvedValue({ periods: [], events: [revenueEvent({ eventId: 'other' })], eventsMeasured: true });

    await expect(new EventWorkspaceService().getWorkspace(req, query)).rejects.toMatchObject({ statusCode: 404, code: 'EVENT_NOT_LISTED' });
    expect(getEventSponsorship).not.toHaveBeenCalled();
  });

  it('nulls one block with a reason when its read fails, and keeps the rest', async () => {
    getEventSponsorship.mockRejectedValue(new Error('snowflake down'));

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.sponsorship.data).toMatchObject({ bookedUsd: 756210, count: null });
    expect(workspace.pacing.data).toMatchObject({ registered: 50 });
    expect(warning).toHaveBeenCalled();
  });

  it('nulls pacing as source-unavailable when the forecast read fails', async () => {
    getRegistrationForecast.mockRejectedValue(new Error('snowflake down'));

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.pacing).toEqual({ data: null, reason: 'source-unavailable' });
    expect(workspace.sponsorship.data).not.toBeNull();
  });

  it('ships the panels without a data source as null blocks with their reasons, never an error', async () => {
    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.unsponsoredCompanies).toEqual({ data: null, reason: 'not-available-in-data-layer' });
    expect(workspace.shareKit).toEqual({ data: null, reason: 'not-yet-integrated' });
    expect(workspace.speakers).toEqual({ data: null, reason: 'not-yet-integrated' });
  });

  it('serves a workspace with a failed block read, null with source-unavailable, never an error', async () => {
    getEventSponsorship.mockRejectedValue(new Error('snowflake down'));

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.event.eventId).toBe(query.eventId);
    expect(warning).toHaveBeenCalled();
  });

  it('carries no personal data: the payload holds only event, count and company-level fields', async () => {
    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(JSON.stringify(workspace)).not.toMatch(/email|firstName|lastName|@/i);
  });
});

describe('EventWorkspaceService.getWorkspace without Health Metrics data (#7809)', () => {
  const row = (overrides: Record<string, unknown> = {}) =>
    revenueEvent({
      eventName: 'Acme Member Summit 2027',
      registrationUsd: null,
      sponsorshipUsd: null,
      registrationGoal: null,
      sponsorshipGoal: null,
      ...overrides,
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    getRevenue.mockResolvedValue({ periods: [], events: [], eventsMeasured: false });
    getFoundationEvent.mockResolvedValue(row());
    getRegistrationForecast.mockResolvedValue({ events: [] });
    getPastEvents.mockResolvedValue({ periods: [], events: [] });
    getEventSponsorship.mockResolvedValue(null);
    getEventEndDate.mockResolvedValue('2027-04-29');
    getRegistrationHistory.mockResolvedValue({ eventId: 'evt-2027', formats: [] });
    find.mockResolvedValue(undefined);
  });

  it('opens an upcoming event from the events table, with every panel empty rather than failed', async () => {
    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(getFoundationEvent).toHaveBeenCalledWith(req, query);
    expect(workspace.event).toMatchObject({ eventName: 'Acme Member Summit 2027', eventEndDate: '2027-04-29', daysOut: 144 });
    expect(workspace.pacing).toEqual({ data: null, reason: 'not-measured' });
    expect(workspace.sponsorship).toEqual({ data: null, reason: 'not-measured' });
    expect(find).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
  });

  it('opens a past one with an empty after-event panel', async () => {
    getFoundationEvent.mockResolvedValue(row({ isPastEvent: true, eventStartDate: '2026-10-22' }));

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.afterEvent).toEqual({ data: null, reason: 'not-measured' });
    expect(workspace.pacing).toEqual({ data: null, reason: 'not-applicable' });
  });

  it('opens from the events table when the revenue read fails, sponsorship unavailable rather than unmeasured', async () => {
    getRevenue.mockRejectedValue(new Error('snowflake down'));

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.sponsorship).toEqual({ data: null, reason: 'source-unavailable' });
  });

  it.each([
    ['unavailable when the revenue read failed', true, 'source-unavailable'],
    ['unmeasured when there is none', false, 'not-measured'],
  ])("marks a past event's after-event sponsorship %s", async (_name, revenueFails, sponsorshipReason) => {
    if (revenueFails) getRevenue.mockRejectedValue(new Error('snowflake down'));
    getFoundationEvent.mockResolvedValue(row({ isPastEvent: true, eventStartDate: '2026-10-22' }));
    getPastEvents.mockResolvedValue({ periods: [], events: [{ eventId: query.eventId, registrations: 10, goal: null }] });

    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(workspace.afterEvent.data).toMatchObject({ sponsorshipUsd: null, sponsorshipReason });
  });

  it('fails when the revenue read fails and the events table has no row either', async () => {
    getRevenue.mockRejectedValue(new Error('snowflake down'));
    getFoundationEvent.mockResolvedValue(null);

    await expect(new EventWorkspaceService().getWorkspace(req, query, { servedOnly: true })).rejects.toThrow('snowflake down');
  });

  it('opens an event-service-only event with the service’s details', async () => {
    getFoundationEvent.mockResolvedValue(null);
    getEventEndDate.mockResolvedValue(null);
    find.mockResolvedValue({ event_uid: 'evt-2027', details: { name: 'Test Event', start_date: '2027-02-01', end_date: '2027-02-02', venue_city: 'Lisbon' } });

    const workspace = await new EventWorkspaceService().getWorkspace(req, query, { servedOnly: true });

    expect(find).toHaveBeenCalledWith(req, 'acme', 'evt-2027');
    expect(workspace.event).toMatchObject({ eventName: 'Test Event', eventStartDate: '2027-02-01', eventEndDate: '2027-02-02', city: 'Lisbon', daysOut: 58 });
    expect(workspace.sponsorship.reason).toBe('not-measured');
  });

  it('opens an event the events table has under another project when the event service lists it for this foundation', async () => {
    getFoundationEvent.mockResolvedValue(null);
    find.mockResolvedValue({ event_uid: 'evt-2027', details: { name: 'Test Event', start_date: '2027-02-01' } });

    const workspace = await new EventWorkspaceService().getWorkspace(req, query, { servedOnly: true });

    expect(find).toHaveBeenCalledWith(req, 'acme', 'evt-2027');
    expect(workspace.event).toMatchObject({ eventId: 'evt-2027', eventName: 'Test Event' });
  });

  it.each([
    ['the foundation has no such event anywhere', { servedOnly: true }],
    ['event-service events are not offered', { servedOnly: false }],
  ])('answers not found when %s', async (_label, options) => {
    getFoundationEvent.mockResolvedValue(null);

    await expect(new EventWorkspaceService().getWorkspace(req, query, options)).rejects.toMatchObject({ statusCode: 404, code: 'EVENT_NOT_LISTED' });
    expect(find).toHaveBeenCalledTimes(options.servedOnly ? 1 : 0);
  });
});
