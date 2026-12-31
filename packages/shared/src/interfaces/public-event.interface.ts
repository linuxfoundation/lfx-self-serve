// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** The public project an event belongs to. */
export interface PublicEventHost {
  name: string;
  logo_url?: string;
  /** Parent project name. */
  parent?: string;
}

/** `GET /public/api/events/:slug`, mirroring event-service's `GET /events/{slug}/public`. Only `slug` and `name` are always present. */
export interface PublicEvent {
  slug: string;
  name: string;
  start?: string;
  end?: string;
  timezone?: string;
  city?: string;
  country?: string;
  venue_name?: string;
  venue_address?: string;
  cover_url?: string;
  /** Plain text, lines separated by newlines. */
  description?: string;
  host?: PublicEventHost;
  /** Lowest public ticket price in major units; 0 is free. */
  price_from?: number;
  currency?: string;
  registration_closes?: string;
  website_url?: string;
  /** The event's Cvent registration page, sent only for an event LFX has no registration of its own for. */
  registration_url?: string;
}

/** What the public event page shows while and after it loads an event. */
export interface PublicEventPageState {
  slug: string | null;
  loading: boolean;
  notFound: boolean;
  error: boolean;
  event: PublicEvent | null;
}

/** An event's date, formatted in the event's own time zone. */
export interface PublicEventDateRow {
  day: string;
  /** The start and end times with the zone name, in the event's timezone. */
  time: string;
}
