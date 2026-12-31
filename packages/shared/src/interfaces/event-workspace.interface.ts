// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { HealthMetricsEventsForecastEvent, HealthMetricsEventsRevenueEvent } from './health-metrics-events.interface';

/** Why a workspace block carries no data; the page renders it as an empty state, never as an error for the whole page. */
export type EventWorkspaceBlockReason =
  | 'not-available-in-data-layer'
  | 'editions-not-linked'
  | 'not-measured'
  | 'not-applicable'
  | 'source-unavailable'
  | 'not-yet-integrated';

/** A block that could not be filled, with the reason the page shows. */
export interface EventWorkspaceNullBlock {
  data: null;
  reason: EventWorkspaceBlockReason;
}

/** A block that was filled. */
export interface EventWorkspaceFilledBlock<T> {
  data: T;
  reason: null;
}

export type EventWorkspaceBlock<T> = EventWorkspaceFilledBlock<T> | EventWorkspaceNullBlock;

/** The event header: from Health Metrics' record, else the events table, else the event service. */
export interface EventWorkspaceEvent {
  eventId: string;
  eventName: string;
  /** `YYYY-MM-DD`. */
  eventStartDate: string;
  /** `YYYY-MM-DD` last day, from the events table (the event service for an event only it knows); null when there is none. */
  eventEndDate: string | null;
  city: string | null;
  isVirtual: boolean;
  isPastEvent: boolean;
  /** Whole days until the event starts; null for a past event. */
  daysOut: number | null;
}

/** Registration pacing for an event that has not happened yet. */
export interface EventWorkspacePacing {
  /** Registrations now; null when the data layer has no current count (the forecast still renders, as in Health Metrics). */
  registered: number | null;
  goal: number | null;
  /**
   * Health Metrics > Events' own forecast record for the event, passed through untouched: the page builds the Predicted
   * figure, its range and the verdict from it with the same function Health Metrics uses, so the two cannot differ.
   */
  forecast: HealthMetricsEventsForecastEvent;
  /** The previous edition's registrations at the same days out, as Health Metrics > Events reads it; null when the data layer has none. */
  lastEditionSameDaysOut: number | null;
  /** Why `lastEditionSameDaysOut` is null; null when it is set. */
  lastEditionReason: EventWorkspaceBlockReason | null;
  /** Null until the data layer exposes the previous edition's final; never matched by event name. */
  lastEditionFinal: number | null;
  lastEditionCheckedIn: number | null;
}

/** Sponsorship booked for the event, read the way Health Metrics > Events reads it. */
export interface EventWorkspaceSponsorship {
  bookedUsd: number;
  /** Sponsorship lines sold, summed over tiers; null when the tier view has no rows for the event. */
  count: number | null;
  goalUsd: number | null;
  lastEditionBookedUsd: number | null;
  lastEditionCount: number | null;
}

/** The numbers after a past event. */
export interface EventWorkspaceAfterEvent {
  registered: number;
  /** The registration goal Health Metrics holds for the event; null when none is set. */
  goal: number | null;
  /** The previous edition's final registrations, summed over formats at the event's last day; null when editions are not linked. */
  lastEditionRegistered: number | null;
  /** Null with `checkedInReason` until a per-event check-in column is confirmed in the data layer. */
  checkedIn: number | null;
  checkedInReason: EventWorkspaceBlockReason | null;
  sponsorshipUsd: number | null;
  /** Why `sponsorshipUsd` is null: unmeasured, or a read that failed. */
  sponsorshipReason: EventWorkspaceBlockReason | null;
  sponsorshipCount: number | null;
}

/** Where the workspace page is in loading its numbers. */
export type EventWorkspaceStatus = 'loading' | 'ready' | 'unavailable';

/** The full workspace payload. Every block but `event` can be null with a reason. */
export interface EventWorkspace {
  event: EventWorkspaceEvent;
  pacing: EventWorkspaceBlock<EventWorkspacePacing>;
  sponsorship: EventWorkspaceBlock<EventWorkspaceSponsorship>;
  /** Company-level counts only; never the names of people. */
  unsponsoredCompanies: EventWorkspaceBlock<{ count: number; top: { company: string; registrants: number }[] }>;
  shareKit: EventWorkspaceBlock<{ pageViews: number; linkClicks: number; postsCopied: number | null }>;
  speakers: EventWorkspaceBlock<{ proposals: number; accepted: number }>;
  afterEvent: EventWorkspaceBlock<EventWorkspaceAfterEvent>;
  /** When the numbers were read, ISO 8601. */
  asOf: string;
}

/** What the workspace service reads for one event. */
export interface EventWorkspaceQuery {
  foundationSlug: string;
  eventId: string;
}

/** Which sources a workspace read may fall back to. */
export interface EventWorkspaceOptions {
  /** Whether an event the warehouse does not give the foundation may open from the event service (the `event-company-codes` flag). */
  servedOnly: boolean;
}

/** The event a workspace is built from. */
export interface EventWorkspaceRecord {
  event: HealthMetricsEventsRevenueEvent;
  /** Set for an event taken from the event service, for the end date it gives. */
  endDate?: string;
  /** Health Metrics could not be read, so the sponsorship figure is unknown rather than unmeasured. */
  revenueFailed?: boolean;
}

/** An event's sponsorship totals from the tier view that backs Health Metrics > Events > Snapshot. */
export interface HealthMetricsEventsEventSponsorship {
  revenueUsd: number;
  /** Sponsorship lines sold, summed over tiers; the `Snapshot` package counts add up to this. */
  count: number;
}
