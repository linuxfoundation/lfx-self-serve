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
  HealthMetricsEventsForecastEvent,
  HealthMetricsEventsPastEvent,
  HealthMetricsEventsRevenueEvent,
} from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { HealthMetricsEventsService } from './health-metrics-events.service';
import { logger } from './logger.service';
import { withEventWorkspaceCache } from './valkey.service';

function filled<T>(data: T): EventWorkspaceBlock<T> {
  return { data, reason: null };
}

function empty<T>(reason: EventWorkspaceBlockReason): EventWorkspaceBlock<T> {
  return { data: null, reason };
}

function isWorkspace(value: unknown): boolean {
  return typeof value === 'object' && value !== null && 'event' in value && 'asOf' in value;
}

/**
 * The Foundation lens event workspace (#6720). Every number is read through `HealthMetricsEventsService`, the one
 * reader behind Health Metrics > Events, so the two pages cannot disagree; nothing here queries a view of its own.
 * A block the data layer cannot fill is null with a reason, so one gap never fails the page.
 */
export class EventWorkspaceService {
  private readonly healthMetricsEventsService = new HealthMetricsEventsService();
  /** Workspaces built with at least one failed block read; they are served but never cached. */
  private readonly degraded = new WeakSet<EventWorkspace>();

  public getWorkspace(req: Request, query: EventWorkspaceQuery): Promise<EventWorkspace> {
    return withEventWorkspaceCache(
      query.foundationSlug,
      query.eventId,
      () => this.buildWorkspace(req, query),
      isWorkspace,
      (workspace) => !this.degraded.has(workspace)
    );
  }

  private async buildWorkspace(req: Request, query: EventWorkspaceQuery): Promise<EventWorkspace> {
    const { foundationSlug, eventId } = query;

    // The revenue read is the foundation's event list in Health Metrics; an id outside it is another foundation's or unknown.
    const revenue = await this.healthMetricsEventsService.getRevenue(req, { foundationSlug });
    const revenueEvent = revenue.events.find((event) => event.eventId === eventId);
    if (!revenueEvent) {
      throw new ResourceNotFoundError('Event', eventId, {
        operation: 'get_event_workspace',
        service: 'event_workspace',
        path: `/foundations/${foundationSlug}/events/${eventId}/workspace`,
      });
    }

    const isPast = revenueEvent.isPastEvent;
    const [forecastEvent, pastEvent, eventSponsorship] = await Promise.all([
      isPast ? Promise.resolve(null) : this.readBlock(req, 'forecast', eventId, () => this.readForecastEvent(req, foundationSlug, eventId)),
      isPast ? this.readBlock(req, 'past_event', eventId, () => this.readPastEvent(req, foundationSlug, eventId)) : Promise.resolve(null),
      this.readBlock(req, 'sponsorship', eventId, () => this.healthMetricsEventsService.getEventSponsorship(req, { foundationSlug, eventId })),
    ]);

    const workspace: EventWorkspace = {
      event: this.mapEvent(revenueEvent, forecastEvent && 'value' in forecastEvent ? forecastEvent.value : null),
      pacing: this.buildPacing(isPast, forecastEvent),
      sponsorship: this.buildSponsorship(revenueEvent, eventSponsorship),
      // No per-event company-by-sponsorship join exists in the views Health Metrics reads.
      unsponsoredCompanies: empty('not-available-in-data-layer'),
      // Plausible has no server-side reader yet; the panel waits for one (and a share-kit slug to event id mapping).
      shareKit: empty('not-yet-integrated'),
      speakers: empty('not-yet-integrated'),
      afterEvent: this.buildAfterEvent(isPast, pastEvent, eventSponsorship),
      asOf: new Date().toISOString(),
    };
    if ([forecastEvent, pastEvent, eventSponsorship].some((read) => read !== null && 'failed' in read)) this.degraded.add(workspace);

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

  private mapEvent(event: HealthMetricsEventsRevenueEvent, forecast: HealthMetricsEventsForecastEvent | null): EventWorkspaceEvent {
    return {
      eventId: event.eventId,
      eventName: event.eventName,
      eventStartDate: event.eventStartDate ?? '',
      city: event.city,
      isVirtual: event.isVirtual,
      isPastEvent: event.isPastEvent,
      daysOut: event.isPastEvent ? null : (forecast?.daysLeft ?? this.daysUntil(event.eventStartDate)),
    };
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
    if (!forecast || forecast.registrationsNow === null) return empty('not-measured');

    // A zero (or absent) prior-year point is how the data layer says it has no earlier edition to compare; never matched by name.
    const prior = forecast.priorYearSamePoint !== null && forecast.priorYearSamePoint > 0 ? forecast.priorYearSamePoint : null;

    return filled({
      registered: forecast.registrationsNow,
      goal: forecast.goal,
      forecastAvg: forecast.forecastAvg,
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

  private buildAfterEvent(
    isPast: boolean,
    pastRead: { value: HealthMetricsEventsPastEvent | null } | { failed: true } | null,
    sponsorshipRead: { value: HealthMetricsEventsEventSponsorship | null } | { failed: true }
  ): EventWorkspaceBlock<EventWorkspaceAfterEvent> {
    if (!isPast) return empty('not-applicable');
    if (!pastRead || 'failed' in pastRead) return empty('source-unavailable');
    const past = pastRead.value;
    if (!past || past.registrations === null) return empty('not-measured');

    const sponsorship = 'failed' in sponsorshipRead ? null : sponsorshipRead.value;

    return filled({
      registered: past.registrations,
      // No view Health Metrics reads carries a per-event check-in count; it is added to the shared service once a column is confirmed.
      checkedIn: null,
      checkedInReason: 'not-available-in-data-layer',
      sponsorshipUsd: sponsorship?.revenueUsd ?? null,
      sponsorshipCount: sponsorship?.count ?? null,
    });
  }
}
