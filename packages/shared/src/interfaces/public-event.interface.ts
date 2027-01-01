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
  /** The event's banner on the events website. */
  cover_url?: string;
  /** The events website's white logo of the event, for a dark background. */
  logo_url?: string;
  /** The event's brand colour on the events website, as `#rrggbb`. */
  menu_color?: string;
  /** The events website's image for link previews. */
  share_image_url?: string;
  /** The event's slug on the events website, which the page names as its canonical address (#8000). */
  preferred_slug?: string;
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

/** A company code that applies to the event shown. */
export interface PublicEventOffer {
  companyName: string;
  /** "100% off", or the amount off. */
  discountLabel: string;
  /** The ticket's price before and after the code, as shown; only when the event service says the code applies to it. */
  originalPrice?: string;
  price?: string;
  /** Carries the code: used for a full page load only, never put in the page or a log. */
  registerPath: string;
}

/** The signed-in visitor's own registration for the event shown. */
export interface PublicEventTicket {
  ticketName?: string;
  canCancel: boolean;
  registerOthers: boolean;
  /** Which wallets the pass read offers; neither when it does not answer. */
  appleWallet: boolean;
  googleWallet: boolean;
  /** The pass is keyed by event ID, not slug: the page was opened on the event's ID. */
  passByEventId?: boolean;
}

/** What the page adds for a signed-in visitor. Each part is there only when the read behind it answered. */
export interface PublicEventViewer {
  ticket: PublicEventTicket | null;
  offer: PublicEventOffer | null;
  /** The reads are still out, so Register does not yet know whether to carry a company code. */
  pending?: boolean;
}
