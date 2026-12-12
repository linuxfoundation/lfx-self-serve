// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getRevenue, getRegistrationForecast, getPastEvents, getEventSponsorship, getEventEndDate, getRegistrationHistory, warning } = vi.hoisted(() => ({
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
    public getRegistrationForecast = getRegistrationForecast;
    public getPastEvents = getPastEvents;
    public getEventSponsorship = getEventSponsorship;
    public getEventEndDate = getEventEndDate;
    public getRegistrationHistory = getRegistrationHistory;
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
  goalMet: false,
  revenueUsd: 4063739.02,
  paceStatus: 'needs_attention',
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

    await expect(new EventWorkspaceService().getWorkspace(req, query)).rejects.toMatchObject({ statusCode: 404 });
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

describe('EventWorkspaceService.listWorkspaceEventIds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRevenue.mockResolvedValue({ periods: [], events: [revenueEvent(), revenueEvent({ eventId: '-5' })], eventsMeasured: true });
  });

  it('is the foundation’s Health Metrics event list, read once: the same list getWorkspace checks an id against', async () => {
    const ids = await new EventWorkspaceService().listWorkspaceEventIds(req, 'acme');

    expect(getRevenue).toHaveBeenCalledTimes(1);
    expect(getRevenue).toHaveBeenCalledWith(req, { foundationSlug: 'acme' });
    expect([...ids].sort()).toEqual(['-5', 'evt-2027']);
  });

  it('is empty, not an error, when the read fails, and says so in the log', async () => {
    getRevenue.mockRejectedValue(new Error('snowflake down'));

    const ids = await new EventWorkspaceService().listWorkspaceEventIds(req, 'acme');

    expect(ids.size).toBe(0);
    expect(warning).toHaveBeenCalled();
  });
});
