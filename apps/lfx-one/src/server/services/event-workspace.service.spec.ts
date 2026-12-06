// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getRevenue, getRegistrationForecast, getPastEvents, getEventSponsorship, warning, storableVerdicts } = vi.hoisted(() => ({
  storableVerdicts: [] as (boolean | undefined)[],
  getRevenue: vi.fn(),
  getRegistrationForecast: vi.fn(),
  getPastEvents: vi.fn(),
  getEventSponsorship: vi.fn(),
  warning: vi.fn(),
}));

vi.mock('./health-metrics-events.service', () => ({
  HealthMetricsEventsService: class {
    public getRevenue = getRevenue;
    public getRegistrationForecast = getRegistrationForecast;
    public getPastEvents = getPastEvents;
    public getEventSponsorship = getEventSponsorship;
  },
}));
vi.mock('./valkey.service', () => ({
  // A pass-through that records whether the service would let the fresh result be stored (`storable`); the cache
  // itself is covered with the Valkey service.
  withEventWorkspaceCache: async (_slug: string, _id: string, fetcher: () => Promise<unknown>, _accept: unknown, storable?: (value: unknown) => boolean) => {
    const workspace = await fetcher();
    storableVerdicts.push(storable?.(workspace));
    return workspace;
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
    storableVerdicts.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    getRevenue.mockResolvedValue({ periods: [], events: [revenueEvent()], eventsMeasured: true });
    getRegistrationForecast.mockResolvedValue({ events: [forecastEvent()] });
    getPastEvents.mockResolvedValue({ periods: [], events: [] });
    getEventSponsorship.mockResolvedValue({ revenueUsd: 756210, count: 14 });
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
      city: 'San Francisco',
      isVirtual: false,
      isPastEvent: false,
      daysOut: 145,
    });
    expect(workspace.pacing.data).toMatchObject({ registered: 50, goal: 8000, forecastAvg: 4339 });
    expect(workspace.sponsorship.data).toMatchObject({ bookedUsd: 756210, count: 14, goalUsd: 3500000 });
    expect(workspace.afterEvent).toEqual({ data: null, reason: 'not-applicable' });
    expect(workspace.asOf).toBe('2026-12-05T12:00:00.000Z');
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
      checkedIn: null,
      checkedInReason: 'not-available-in-data-layer',
      sponsorshipUsd: 3610730,
      sponsorshipCount: 123,
    });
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

  it('lets a healthy workspace be cached', async () => {
    await new EventWorkspaceService().getWorkspace(req, query);

    expect(storableVerdicts).toEqual([true]);
  });

  it('serves a workspace with a failed block read but never lets it be cached', async () => {
    getEventSponsorship.mockRejectedValue(new Error('snowflake down'));

    await new EventWorkspaceService().getWorkspace(req, query);

    expect(storableVerdicts).toEqual([false]);
  });

  it('does not treat an absent measurement as a failure: no tier rows is cacheable', async () => {
    getEventSponsorship.mockResolvedValue(null);

    await new EventWorkspaceService().getWorkspace(req, query);

    expect(storableVerdicts).toEqual([true]);
  });

  it('carries no personal data: the payload holds only event, count and company-level fields', async () => {
    const workspace = await new EventWorkspaceService().getWorkspace(req, query);

    expect(JSON.stringify(workspace)).not.toMatch(/email|firstName|lastName|@/i);
  });
});
