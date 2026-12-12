// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CventAdmissionItem, CventAttendee, CventContact, CventEvent, CventReadResult, CventRegistrationType } from './event-registration.interface';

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
   * request slug, so one event's details can never be written onto another's shared Google class. Absent for sources that have none (Cvent interim, dev).
   */
  eventUid?: string;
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
   * Whether this source can serve the event at all (it is a Cvent event the source knows how to read). Decides whether "Your pass" is offered,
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

/**
 * What the interim registration lookup reads from Cvent, declared structurally so a spec can replace it. `req` is the Express request, opaque here, for
 * logging and credentials selection.
 */
export interface InterimCventReads {
  events: {
    getEvent(req: unknown, eventId: string): Promise<CventReadResult<CventEvent>>;
    getAdmissionItems(req: unknown, eventId: string): Promise<CventReadResult<CventAdmissionItem[]>>;
    getRegistrationTypes(req: unknown, eventId: string): Promise<CventReadResult<CventRegistrationType[]>>;
  };
  /** Contacts and attendees need the write pair (the read app has no scope for them); only GETs are issued. */
  people: {
    listContactsByEmail(req: unknown, email: string): Promise<CventReadResult<CventContact[]>>;
    listContactsBySourceId(req: unknown, sourceId: string): Promise<CventReadResult<CventContact[]>>;
    listAttendeesForContact(req: unknown, eventId: string, contactId: string): Promise<CventReadResult<CventAttendee[]>>;
  };
}

/** The feature flags the interim lookup reads (server-side LaunchDarkly). */
export interface InterimCventLookupFlags {
  isFlagEnabled(req: unknown, flagKey: string, defaultValue?: boolean): Promise<boolean>;
  getJsonFlag<T>(req: unknown, flagKey: string, defaultValue: T): Promise<T>;
}

export interface InterimCventLookupDeps extends Partial<InterimCventReads> {
  flags?: InterimCventLookupFlags;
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
export type WarehouseEventUidAnswer = { kind: 'found'; value: ResolvedEventUid } | { kind: 'none' } | { kind: 'ambiguous' };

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
}
