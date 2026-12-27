// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The event service's `EventDetails`: what Cvent says about an event. Any field may be absent. */
export interface EventServiceEventDetails {
  name?: string;
  /** ISO 8601 instant. */
  start_date?: string;
  end_date?: string;
  timezone?: string;
  venue_name?: string;
  venue_city?: string;
  status?: string;
}

/** One entry of `GET /events?project_uid=`. */
export interface EventServiceListedEvent {
  event_uid: string;
  /** The event's aliases, such as its page slug. */
  keys?: string[];
  details?: EventServiceEventDetails;
}

export interface EventServiceEventList {
  events: EventServiceListedEvent[];
}

/** An event's details as this app shows them; dates are `YYYY-MM-DD` in the event's own time zone. */
export interface EventServiceEventSummary {
  name?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  /** The event's time zone, in which its days are read. */
  timezone?: string;
}

/** What the foundation events list narrows event-service rows by. */
export interface ServedEventFilters {
  /** The list's project names: a warehouse row outside them is not on the list. */
  projectNames: string[];
  isPast?: boolean;
  searchQuery?: string;
  /** A warehouse sort column; the rows are ordered among themselves by the matching field. */
  sortField?: string;
  sortOrder: 'ASC' | 'DESC';
}
