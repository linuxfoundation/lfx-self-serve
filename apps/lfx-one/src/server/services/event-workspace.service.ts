// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  EventWorkspace,
  EventWorkspaceAfterEvent,
  EventWorkspaceBlock,
  EventWorkspaceBlockReason,
  EventWorkspaceEvent,
  EventWorkspacePacing,
  EventWorkspaceQuery,
  EventWorkspaceSponsorship,
  HealthMetricsEventsEventSponsorship,
  HealthMetricsEventsForecastCurve,
  HealthMetricsEventsForecastEvent,
  HealthMetricsEventsPastEvent,
  HealthMetricsEventsRevenueEvent,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { EVENT_WORKSPACE_NOT_LISTED_CODE } from '@lfx-one/shared/constants';

import { hasHealthMetricsEventsGoal } from '@lfx-one/shared/utils/health-metrics-event-status.utils';
import { ResourceNotFoundError } from '../errors';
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
 * A block the data layer cannot fill is null with a reason, so one gap never fails the page.
 */
export class EventWorkspaceService {
  private readonly healthMetricsEventsService = new HealthMetricsEventsService();

  /**
   * The ids the workspace can open for, in one read: the foundation's event list in Health Metrics, the very list
   * `getWorkspace` checks an id against, so a row marked here never opens the unavailable page. A failed read is
   * an empty set (no row links), not an error for the events list.
   */
  public async listWorkspaceEventIds(req: Request, foundationSlug: string): Promise<ReadonlySet<string>> {
    try {
      const revenue = await this.healthMetricsEventsService.getRevenue(req, { foundationSlug });
      return new Set(revenue.events.map((event) => event.eventId));
    } catch (error) {
      logger.warning(req, 'list_workspace_event_ids', 'The workspace event list could not be read; no row will link', { err: error });
      return new Set();
    }
  }

  /** Read uncached, like Health Metrics > Events, so the two pages always show the same numbers. */
  public async getWorkspace(req: Request, query: EventWorkspaceQuery): Promise<EventWorkspace> {
    const { foundationSlug, eventId } = query;

    // The revenue read is the foundation's event list in Health Metrics; an id outside it is another foundation's or unknown.
    const revenue = await this.healthMetricsEventsService.getRevenue(req, { foundationSlug });
    const revenueEvent = revenue.events.find((event) => event.eventId === eventId);
    if (!revenueEvent) {
      throw new ResourceNotFoundError('Event', eventId, {
        code: EVENT_WORKSPACE_NOT_LISTED_CODE,
        operation: 'get_event_workspace',
        service: 'event_workspace',
        path: `/foundations/${foundationSlug}/events/${eventId}/workspace`,
      });
    }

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
      event: this.mapEvent(revenueEvent, forecastEvent && 'value' in forecastEvent ? forecastEvent.value : null, 'value' in endDate ? endDate.value : null),
      pacing: this.buildPacing(isPast, forecastEvent),
      sponsorship: this.buildSponsorship(revenueEvent, eventSponsorship),
      // No per-event company-by-sponsorship join exists in the views Health Metrics reads.
      unsponsoredCompanies: empty('not-available-in-data-layer'),
      // Plausible has no server-side reader yet; the panel waits for one (and a share-kit slug to event id mapping).
      shareKit: empty('not-yet-integrated'),
      speakers: empty('not-yet-integrated'),
      afterEvent: this.buildAfterEvent(isPast, pastEvent, eventSponsorship, revenueEvent.sponsorshipUsd, history),
      asOf: new Date().toISOString(),
    };

    return workspace;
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
    historyRead: { value: HealthMetricsEventsForecastCurve } | { failed: true } | null
  ): EventWorkspaceBlock<EventWorkspaceAfterEvent> {
    if (!isPast) return empty('not-applicable');
    if (!pastRead || 'failed' in pastRead) return empty('source-unavailable');
    const past = pastRead.value;
    if (!past || past.registrations === null) return empty('not-measured');

    const sponsorship = 'failed' in sponsorshipRead ? null : sponsorshipRead.value;

    return filled({
      registered: past.registrations,
      goal: past.goal !== null && hasHealthMetricsEventsGoal(past.goal) ? past.goal : null,
      lastEditionRegistered: historyRead && 'value' in historyRead ? this.lastEditionFinal(historyRead.value) : null,
      // No view Health Metrics reads carries a per-event check-in count; it is added to the shared service once a column is confirmed.
      checkedIn: null,
      checkedInReason: 'not-available-in-data-layer',
      sponsorshipUsd,
      sponsorshipCount: sponsorship?.count ?? null,
    });
  }
}
