// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  EventWorkspace,
  EventWorkspaceAfterEvent,
  EventWorkspaceBlock,
  EventWorkspaceBlockReason,
  EventServiceListedEvent,
  EventWorkspaceEvent,
  EventWorkspaceOptions,
  EventWorkspacePacing,
  EventWorkspaceQuery,
  EventWorkspaceRecord,
  EventWorkspaceSponsorship,
  HealthMetricsEventsEventSponsorship,
  HealthMetricsEventsForecastCurve,
  HealthMetricsEventsForecastEvent,
  HealthMetricsEventsPastEvent,
  HealthMetricsEventsRevenueEvent,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { EVENT_WORKSPACE_NOT_LISTED_CODE } from '@lfx-one/shared/constants';

import { eventServiceToday, toEventServiceSummary } from '@lfx-one/shared/utils/event-service-event.utils';
import { hasHealthMetricsEventsGoal } from '@lfx-one/shared/utils/health-metrics-event-status.utils';
import { ResourceNotFoundError } from '../errors';
import { EventServiceEventsService } from './event-service-events.service';
import { HealthMetricsEventsService } from './health-metrics-events.service';
import { logger } from './logger.service';

function filled<T>(data: T): EventWorkspaceBlock<T> {
  return { data, reason: null };
}

function empty<T>(reason: EventWorkspaceBlockReason): EventWorkspaceBlock<T> {
  return { data: null, reason };
}

/**
 * The Foundation lens event workspace (#6720). Every number is read through `HealthMetricsEventsService`, the one
 * reader behind Health Metrics > Events, so the two pages cannot disagree; nothing here queries a view of its own.
 * Every event in the foundation's events list opens one (#7809), with or without Health Metrics data.
 * A block the data layer cannot fill is null with a reason, so one gap never fails the page.
 */
export class EventWorkspaceService {
  private readonly healthMetricsEventsService = new HealthMetricsEventsService();
  private readonly eventServiceEventsService = new EventServiceEventsService();

  /** Read uncached, like Health Metrics > Events, so the two pages always show the same numbers. */
  public async getWorkspace(req: Request, query: EventWorkspaceQuery, options: EventWorkspaceOptions = { servedOnly: false }): Promise<EventWorkspace> {
    const { foundationSlug, eventId } = query;

    const { event: revenueEvent, endDate: servedEndDate, revenueFailed } = await this.findEvent(req, query, options);

    const isPast = revenueEvent.isPastEvent;
    const [forecastEvent, pastEvent, eventSponsorship, endDate, history] = await Promise.all([
      isPast ? Promise.resolve(null) : this.readBlock(req, 'forecast', eventId, () => this.readForecastEvent(req, foundationSlug, eventId)),
      isPast ? this.readBlock(req, 'past_event', eventId, () => this.readPastEvent(req, foundationSlug, eventId)) : Promise.resolve(null),
      this.readBlock(req, 'sponsorship', eventId, () => this.healthMetricsEventsService.getEventSponsorship(req, { foundationSlug, eventId })),
      this.readBlock(req, 'event_end_date', eventId, () => this.healthMetricsEventsService.getEventEndDate(req, { foundationSlug, eventId })),
      isPast
        ? this.readBlock(req, 'registration_history', eventId, () => this.healthMetricsEventsService.getRegistrationHistory(req, { foundationSlug, eventId }))
        : Promise.resolve(null),
    ]);

    const workspace: EventWorkspace = {
      event: this.mapEvent(
        revenueEvent,
        forecastEvent && 'value' in forecastEvent ? forecastEvent.value : null,
        servedEndDate ?? ('value' in endDate ? endDate.value : null)
      ),
      pacing: this.buildPacing(isPast, forecastEvent),
      sponsorship: revenueFailed ? empty('source-unavailable') : this.buildSponsorship(revenueEvent, eventSponsorship),
      // No per-event company-by-sponsorship join exists in the views Health Metrics reads.
      unsponsoredCompanies: empty('not-available-in-data-layer'),
      // Plausible has no server-side reader yet; the panel waits for one (and a share-kit slug to event id mapping).
      shareKit: empty('not-yet-integrated'),
      speakers: empty('not-yet-integrated'),
      afterEvent: this.buildAfterEvent(isPast, pastEvent, eventSponsorship, revenueEvent.sponsorshipUsd, history, revenueFailed),
      asOf: new Date().toISOString(),
    };

    return workspace;
  }

  /**
   * The event behind the page (#7809): Health Metrics' record when it has one; else the foundation's row in the events
   * table; else, with `servedOnly`, what the event service lists for the foundation, even where the events table has the
   * ID under another project or status. An ID none of them has is a 404.
   * Each source is scoped to the path's foundation. A failed Health Metrics read is thrown only when the events table
   * has no row either.
   */
  private async findEvent(req: Request, query: EventWorkspaceQuery, options: EventWorkspaceOptions): Promise<EventWorkspaceRecord> {
    const { foundationSlug, eventId } = query;
    let revenueError: unknown;

    try {
      const revenue = await this.healthMetricsEventsService.getRevenue(req, { foundationSlug });
      const listed = revenue.events.find((event) => event.eventId === eventId);
      if (listed) return { event: listed };
    } catch (error) {
      revenueError = error;
      logger.warning(req, 'get_event_workspace', 'A workspace block could not be read', { block: 'revenue', event_id: eventId, err: error });
    }

    const row = await this.healthMetricsEventsService.getFoundationEvent(req, query);
    if (row) return { event: row, revenueFailed: !!revenueError };
    if (revenueError) throw revenueError;

    const served = options.servedOnly ? await this.eventServiceEventsService.find(req, foundationSlug, eventId) : undefined;
    if (served) return this.servedRecord(eventId, served);

    // `served_lookup` false means the company codes flag kept the event service from being asked (#7893).
    logger.info(req, 'get_event_workspace', 'Event not listed for this foundation', { event_id: eventId, served_lookup: options.servedOnly });

    throw new ResourceNotFoundError('Event', eventId, {
      code: EVENT_WORKSPACE_NOT_LISTED_CODE,
      operation: 'get_event_workspace',
      service: 'event_workspace',
      path: `/foundations/${foundationSlug}/events/${eventId}/workspace`,
    });
  }

  /** An event taken from the event service, in the shape the page's blocks are built from. Undated reads as upcoming. */
  private servedRecord(eventId: string, served: EventServiceListedEvent): EventWorkspaceRecord {
    const summary = toEventServiceSummary(served.details);
    const lastDay = summary?.endDate ?? summary?.startDate;

    return {
      endDate: summary?.endDate,
      event: {
        eventId,
        eventName: summary?.name ?? served.keys?.[0] ?? eventId,
        eventStartDate: summary?.startDate ?? null,
        registrationUsd: null,
        sponsorshipUsd: null,
        registrationGoal: null,
        sponsorshipGoal: null,
        hasUnconverted: false,
        registrationGoalWithheld: false,
        sponsorshipGoalWithheld: false,
        isPastEvent: !!lastDay && lastDay < eventServiceToday(summary?.timezone),
        goalMet: null,
        ranges: [],
        city: summary?.location ?? null,
        isVirtual: false,
      },
    };
  }

  /** One block's read: a failure is logged (the error's message can name a view) and reads as unavailable. */
  private async readBlock<T>(req: Request, block: string, eventId: string, read: () => Promise<T>): Promise<{ value: T } | { failed: true }> {
    try {
      return { value: await read() };
    } catch (error) {
      logger.warning(req, 'get_event_workspace', 'A workspace block could not be read', { block, event_id: eventId, err: error });
      return { failed: true };
    }
  }

  private async readForecastEvent(req: Request, foundationSlug: string, eventId: string): Promise<HealthMetricsEventsForecastEvent | null> {
    const forecast = await this.healthMetricsEventsService.getRegistrationForecast(req, { foundationSlug });
    return forecast.events.find((event) => event.eventId === eventId) ?? null;
  }

  private async readPastEvent(req: Request, foundationSlug: string, eventId: string): Promise<HealthMetricsEventsPastEvent | null> {
    const past = await this.healthMetricsEventsService.getPastEvents(req, { foundationSlug });
    return past.events.find((event) => event.eventId === eventId) ?? null;
  }

  private mapEvent(event: HealthMetricsEventsRevenueEvent, forecast: HealthMetricsEventsForecastEvent | null, endDate: string | null): EventWorkspaceEvent {
    return {
      eventId: event.eventId,
      eventName: event.eventName,
      eventStartDate: event.eventStartDate ?? '',
      eventEndDate: endDate,
      city: event.city,
      isVirtual: event.isVirtual,
      isPastEvent: event.isPastEvent,
      daysOut: event.isPastEvent ? null : this.daysOut(forecast, event.eventStartDate),
    };
  }

  /**
   * The countdown: the forecast's own `daysLeft` wins, including its explicit null (Health Metrics returns null once a
   * multi-day event has started), so both pages agree. Without a forecast record the start date decides; a start already
   * passed is no countdown.
   */
  private daysOut(forecast: HealthMetricsEventsForecastEvent | null, startDate: string | null): number | null {
    if (forecast) return forecast.daysLeft !== null && forecast.daysLeft >= 0 ? forecast.daysLeft : null;
    const days = this.daysUntil(startDate);
    return days !== null && days >= 0 ? days : null;
  }

  /** Whole days from today (UTC) to a `YYYY-MM-DD` start; the forecast's own `daysLeft` wins when present so both pages agree. */
  private daysUntil(startDate: string | null): number | null {
    if (!startDate) return null;
    const start = Date.parse(`${startDate}T00:00:00Z`);
    if (Number.isNaN(start)) return null;
    const now = new Date();
    return Math.round((start - Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())) / (24 * 60 * 60 * 1000));
  }

  private buildPacing(
    isPast: boolean,
    read: { value: HealthMetricsEventsForecastEvent | null } | { failed: true } | null
  ): EventWorkspaceBlock<EventWorkspacePacing> {
    if (isPast) return empty('not-applicable');
    if (!read || 'failed' in read) return empty('source-unavailable');
    const forecast = read.value;
    if (!forecast) return empty('not-measured');
    // Health Metrics renders a missing current count as a dash and keeps the forecast, so a null count is not "not measured".
    const goal = forecast.goal !== null && hasHealthMetricsEventsGoal(forecast.goal) ? forecast.goal : null;

    // A zero (or absent) prior-year point is how the data layer says it has no earlier edition to compare; never matched by name.
    const prior = forecast.priorYearSamePoint !== null && forecast.priorYearSamePoint > 0 ? forecast.priorYearSamePoint : null;

    return filled({
      registered: forecast.registrationsNow,
      goal,
      forecast,
      lastEditionSameDaysOut: prior,
      lastEditionReason: prior === null ? 'editions-not-linked' : null,
      lastEditionFinal: null,
      lastEditionCheckedIn: null,
    });
  }

  private buildSponsorship(
    event: HealthMetricsEventsRevenueEvent,
    read: { value: HealthMetricsEventsEventSponsorship | null } | { failed: true }
  ): EventWorkspaceBlock<EventWorkspaceSponsorship> {
    if (event.sponsorshipUsd === null) return empty('not-measured');

    return filled({
      bookedUsd: event.sponsorshipUsd,
      count: 'failed' in read ? null : (read.value?.count ?? null),
      goalUsd: event.sponsorshipGoalWithheld ? null : event.sponsorshipGoal,
      lastEditionBookedUsd: null,
      lastEditionCount: null,
    });
  }

  /**
   * The previous edition's final registrations: its cumulative count on the event's last day, summed over the formats
   * Health Metrics > Events draws as separate lines. Null unless every format has one and the total is above zero,
   * which is how the data layer says editions are not linked.
   */
  private lastEditionFinal(curve: HealthMetricsEventsForecastCurve): number | null {
    // Only the event's last day (day 0) is a final; a format whose history stops earlier has no final, so no total.
    const finals = curve.formats.map((series) => series.points.find((point) => point.daysToEvent === 0)?.priorYear ?? null);
    if (finals.length === 0 || finals.some((value) => value === null)) return null;
    const total = finals.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    return total > 0 ? total : null;
  }

  private buildAfterEvent(
    isPast: boolean,
    pastRead: { value: HealthMetricsEventsPastEvent | null } | { failed: true } | null,
    sponsorshipRead: { value: HealthMetricsEventsEventSponsorship | null } | { failed: true },
    sponsorshipUsd: number | null,
    historyRead: { value: HealthMetricsEventsForecastCurve } | { failed: true } | null,
    revenueFailed?: boolean
  ): EventWorkspaceBlock<EventWorkspaceAfterEvent> {
    if (!isPast) return empty('not-applicable');
    if (!pastRead || 'failed' in pastRead) return empty('source-unavailable');
    const past = pastRead.value;
    if (!past || past.registrations === null) return empty('not-measured');

    const sponsorship = 'failed' in sponsorshipRead ? null : sponsorshipRead.value;

    let sponsorshipReason: EventWorkspaceBlockReason | null = null;
    if (sponsorshipUsd === null) sponsorshipReason = revenueFailed ? 'source-unavailable' : 'not-measured';

    return filled({
      registered: past.registrations,
      goal: past.goal !== null && hasHealthMetricsEventsGoal(past.goal) ? past.goal : null,
      lastEditionRegistered: historyRead && 'value' in historyRead ? this.lastEditionFinal(historyRead.value) : null,
      // No view Health Metrics reads carries a per-event check-in count; it is added to the shared service once a column is confirmed.
      checkedIn: null,
      checkedInReason: 'not-available-in-data-layer',
      sponsorshipUsd,
      sponsorshipReason,
      sponsorshipCount: sponsorship?.count ?? null,
    });
  }
}
