// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** An Accepted event registration, as the pass needs it. The confirmation number is the QR payload and nothing else goes in the QR. */
export interface WalletPassRegistration {
  confirmationNumber: string;
  attendeeName: string;
  ticketName: string;
  status: 'Accepted';
  eventName: string;
  /** ISO 8601 */
  startDate: string;
  /** ISO 8601 */
  endDate: string;
  /** Absent or blank for virtual events; the pass then leaves the venue out. */
  venue?: string;
  /** Optional detail the pass design uses when the source returns it; the pass leaves the field out when absent. */
  venueCity?: string;
  venueAddress?: string;
  /** IANA time zone of the event (for example "America/Los_Angeles"); absent means the pass keeps UTC. */
  timezone?: string;
  /** Short name for the pass header, for example "AGNTCon NA"; falls back to the event name. */
  eventShortName?: string;
  /** Foundation slug that picks the pass brand; falls back to the default brand. */
  foundation?: string;
  /**
   * The event service's key the registration was read for. Pass identities (Apple serial, Google class and object ids) are keyed on it rather than on the
   * request slug, so one event's details can never be written onto another's shared Google class. Absent for sources that have none (dev).
   */
  eventUid?: string;
  /** What the event's public page says it looks like; absent when that is not known. */
  look?: WalletPassEventLook;
}

/** The event's own look on its Google Wallet pass (#8049), from the public read only. */
export interface WalletPassEventLook {
  /** The event's banner, already checked to be on the events website. */
  coverUrl?: string;
  /** The event's brand colour, `#rrggbb`. */
  color?: string;
}

/** Per-foundation pass branding. Colors are `#RRGGBB`; the logo is a public HTTPS image (Google fetches it). */
export interface WalletPassBrand {
  issuerName: string;
  backgroundColor: string;
  labelColor: string;
  valueColor: string;
  logoUrl: string;
  codeOfConductUrl: string;
}

/**
 * Proposed contract for the real registration lookup (lfx-v2-event-service endpoint or the platform Postgres; never the warehouse).
 * `email` is the verified LFID email from the session, never a client value. Resolves `null` when the person has no Accepted
 * registration for the event, and rejects when the source is unavailable.
 */
export interface RegistrationLookup {
  /**
   * `slug` is '' when the event is keyed by its event id alone (a row with no usable slug); `context.eventUid` is then the only key, and a source that
   * can only read by slug serves nothing. A source that reads by event id returns the registration with its `eventUid` set.
   */
  findAcceptedRegistration(slug: string, verifiedEmail: string, context?: RegistrationLookupContext): Promise<WalletPassRegistration | null>;
  /**
   * Whether this source can serve the event at all (the event service answers for it). Decides whether "Your pass" is offered,
   * so no event shows a button that opens to "unavailable". Absent means false. It must not read anything personal.
   */
  canServe?(slug: string, context?: Pick<RegistrationLookupContext, 'req' | 'eventUid'>): Promise<boolean>;
}

/** What else the session knows about the person, for sources that can match on more than the email. Never from the client. */
export interface RegistrationLookupContext {
  /** The IdP-asserted LFID username, or null when the session has none. */
  username: string | null;
  /** The Express request, opaque here, for logging and flag evaluation. */
  req?: unknown;
  /**
   * The event service's key for the event, taken from the `EVENT_ID` of the person's own registration row (My Events), already checked to be one the
   * event service keys on (`usableEventUid`). Absent means the source may look the slug up itself. The event service reads only the caller's own
   * registration with their token, so a tampered id can at most miss.
   */
  eventUid?: string;
}

/** An event to check for pass availability: its slug and the `EVENT_ID` of the person's registration row, when the caller has it. */
export interface WalletPassEventRef {
  slug: string | null | undefined;
  eventId?: string | null;
}

/** `GET /api/events/:slug/my-pass` response. */
export interface MyPassResponse {
  status: 'Accepted';
  confirmationNumber: string;
  eventName: string;
  startDate: string;
  endDate: string;
  /** IANA time zone of the event, when the registration has one. */
  timezone?: string;
  venue: string;
  ticketName: string;
  /** A platform is null when its signing config is absent; the in-app QR is the fallback. */
  passUrls: { apple: string | null; google: string | null };
}

/** The signed claims behind a short-lived Apple pass download URL. The user is bound into the MAC, not carried in the token. */
export interface WalletPassTokenPayload {
  slug: string;
  /** Epoch ms */
  exp: number;
}

/** Signing material, read from config by name. Apple certificates are PEM text; the Google key is the service-account PEM. */
export interface WalletPassSigningConfig {
  apple: { passTypeIdentifier: string; teamIdentifier: string; wwdr: string; signerCert: string; signerKey: string; signerKeyPassphrase?: string } | null;
  google: { issuerId: string; serviceAccountEmail: string; privateKey: string } | null;
}

/**
 * What the wallet pass drawer is opened with (`UiDrawerService` `data`): the event slug to read the pass for (null when the row has no usable slug, then the
 * event id is the only key), the `EVENT_ID` of the registration row (the server decides whether it is usable) and the event name for the subtitle.
 */
export interface WalletPassDrawerData {
  slug: string | null;
  eventId: string;
  eventName: string;
}

/** The one flag read the wallet pass availability rule needs; the server LaunchDarkly service satisfies it. */
export interface WalletPassFlags {
  isFlagEnabled(req: unknown, flagKey: string, defaultValue?: boolean): Promise<boolean>;
}

/**
 * The event service's key for an event. `foundation` is optional and currently never set by `EventUidResolver` (the events table has no project
 * slug column), so wallet passes use the default brand until a real source for it exists.
 */
export interface ResolvedEventUid {
  eventUid: string;
  foundation?: string;
}

/** What the warehouse says about a slug: `none` (no event has it; the config may name it) or `ambiguous` (more than one does, so nothing may). */
export type WarehouseEventUidAnswer =
  | { kind: 'found'; value: ResolvedEventUid; linkCode?: string }
  | { kind: 'none'; linkCode?: undefined }
  | { kind: 'ambiguous'; linkCode?: string };

/**
 * What `EventUidResolver` knows about a slug. `not_served`: the event service knows the event is live in Cvent but does not serve it natively, and
 * may carry its Cvent registration page. `none`: no event_uid from any source.
 */
export type EventUidResolution =
  | { kind: 'found'; value: ResolvedEventUid }
  | { kind: 'not_served'; cventEventId?: string; registrationUrl?: string }
  | { kind: 'none' };

/** Cached outcome of one `GET /events/resolve` call: only answers that say something about the event (never an outage or a client bug). */
export type EventServiceResolveAnswer =
  | { kind: 'found'; eventUid: string }
  | { kind: 'not_served'; cventEventId?: string; registrationUrl?: string }
  | { kind: 'not_found' };

/** One remembered answer of `EventUidResolver`, valid until `expires` (epoch ms). */
export interface EventUidCacheEntry<T> {
  expires: number;
  value: T;
}

/** The columns `EventUidResolver` reads from `ANALYTICS.SILVER_DIM.EVENTS`. */
export interface WarehouseEventRow {
  EVENT_ID: string | null;
  EVENT_URL: string | null;
  EVENT_REGISTRATION_URL: string | null;
}

/** `GET /events/{event_uid}/settings` of lfx-v2-event-service. */
export interface EventServiceSettingsResponse {
  native_registration?: boolean;
  registration_lookup?: boolean;
}

/** `GET /events/{event_uid}/registration` of lfx-v2-event-service. Optional values are present only when Cvent has them. */
export interface EventServiceRegistrationResponse {
  status?: string;
  confirmation_number?: string;
  attendee_name?: string;
  ticket_name?: string;
  event_name?: string;
  start_date?: string;
  end_date?: string;
  timezone?: string;
  venue?: string;
  venue_city?: string;
  venue_address?: string;
  /** The person's own confirmed registration made in LFX: what `DELETE /registrations/{uid}` cancels. Absent for one made on Cvent's site. */
  registration_uid?: string;
  /** Whether to offer cancelling it in LFX; sent with `registration_uid`. */
  can_cancel?: boolean;
}

/** Whether a value is an LFX event ID the event service serves. `unknown` means it could not be asked, so the value must not be rewritten (#7822). */
export type EventIdLookup = 'served' | 'not_id' | 'unknown';
