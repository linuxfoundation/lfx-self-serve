// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REGISTRATION_QUESTION_GROUPS, REGISTRATION_QUESTION_SOURCES, REGISTRATION_QUESTION_VISIBILITIES } from '../constants/event-registration.constants';
import { RateLimiter } from './rate-limiter.interface';

// ---- Cvent read side (#6527). Field names follow the live responses recorded in #6525. ----

/** A Cvent event, reduced to what registration setup needs. */
export interface CventEvent {
  id: string;
  name: string;
  code: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string | null;
  /** The event's time zone as Cvent names it (an IANA id or a common name); null when Cvent sends none. */
  timezone: string | null;
  /** The venue name Cvent lists for the event; null when it lists none. */
  venueName: string | null;
  /** The venue city; null when absent. */
  venueCity: string | null;
}

/** A Cvent contact, with only what matching a person needs. `sourceId` is the LFID username for contacts LFX created. */
export interface CventContact {
  id: string;
  firstName: string | null;
  lastName: string | null;
  sourceId: string | null;
  /** ISO 8601, used to order contacts that share an email. */
  lastModified: string | null;
}

/** A Cvent attendee (a registration): status, confirmation number, and the ids of the contact, admission item and registration type. */
export interface CventAttendee {
  id: string;
  status: string | null;
  confirmationNumber: string | null;
  contactId: string | null;
  admissionItemId: string | null;
  registrationTypeId: string | null;
}

/** A Cvent registration type. `pathId` is `registrationPath.id`, absent on most types; a type without one cannot register. */
export interface CventRegistrationType {
  id: string;
  name: string;
  code: string;
  pathId: string | null;
  openForRegistration: boolean;
}

/** A Cvent admission item. Cvent links no registration type to it. */
export interface CventAdmissionItem {
  id: string;
  name: string;
}

/** A Cvent fee item: the price of one product (an admission item). */
export interface CventFeeItem {
  id: string;
  name: string;
  amount: number;
  currency: string;
  productId: string;
  active: boolean;
  isDefault: boolean;
}

/**
 * The fee read: the rows that mapped, plus the product of every row that did not (null when the row names none). A product
 * with an unreadable row has an unknown price, because the lost row may be the one that applies.
 */
export interface CventFeeItems {
  items: CventFeeItem[];
  unreadable: { productId: string | null }[];
}

export interface CventQuestionChoice {
  /** Absent on the "Other" choice. */
  id: string | null;
  text: string;
}

/** A Cvent event question. `code` is optional and unreliable (#6525), so LFX maps by `id`; there is no required flag. */
export interface CventQuestion {
  id: string;
  code: string | null;
  text: string;
  type: string;
  choices: CventQuestionChoice[];
}

/** Why a Cvent read produced no data. None of these reasons carries a secret, token or contact detail. */
export type CventUnavailableReason = 'not_configured' | 'unauthorized' | 'not_found' | 'rate_limited' | 'server_error' | 'network' | 'bad_response';

/** A Cvent read never throws: it returns data or the reason it is unavailable. */
export type CventReadResult<T> = { status: 'ok'; data: T } | { status: 'unavailable'; reason: CventUnavailableReason };

/** A parsed JSON object from Cvent, before it is mapped to a typed shape. */
export type CventRawRecord = Record<string, unknown>;

/** Per-call options for a Cvent read. */
export interface CventReadOptions {
  /** Skip the 10-minute cache and read from Cvent again. */
  refresh?: boolean;
}

/** The cached OAuth2 access token. */
export interface CventCachedToken {
  token: string;
  /** Epoch milliseconds, already reduced by the renewal buffer. */
  expiresAt: number;
}

/** One cached Cvent read. */
export interface CventCachedRead {
  /** Epoch milliseconds. */
  expiresAt: number;
  value: unknown;
}

/** What `CventService` needs from its environment; every part is replaceable in tests. */
export interface CventServiceDeps {
  /**
   * Which OAuth client pair the instance uses for every call: the read pair (`CVENT_CLIENT_*`, the default) or the write pair
   * (`CVENT_WRITE_CLIENT_*`). The read app has no contacts or attendees scope, so those GETs need the write pair. Either way the class only issues GETs.
   */
  credentials?: 'read' | 'write';
  limiter?: RateLimiter;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/**
 * The Cvent reads registration setup uses, declared structurally (method syntax, `req` opaque) so this package imports nothing from
 * the app and `CventService` satisfies it as it is.
 */
export interface CventReader {
  getEvent(req: unknown, eventId: string, options?: CventReadOptions): Promise<CventReadResult<CventEvent>>;
  getRegistrationTypes(req: unknown, eventId: string, options?: CventReadOptions): Promise<CventReadResult<CventRegistrationType[]>>;
  getAdmissionItems(req: unknown, eventId: string, options?: CventReadOptions): Promise<CventReadResult<CventAdmissionItem[]>>;
  getFeeItems(req: unknown, eventId: string, options?: CventReadOptions): Promise<CventReadResult<CventFeeItems>>;
  getQuestions(req: unknown, eventId: string, options?: CventReadOptions): Promise<CventReadResult<CventQuestion[]>>;
}

/** The two flag reads registration setup uses, declared structurally; `LaunchDarklyServerService` satisfies it as it is. */
export interface RegistrationFlagReader {
  isFlagEnabled(req: unknown, flagKey: string, defaultValue?: boolean): Promise<boolean>;
  getJsonFlag<T>(req: unknown, flagKey: string, defaultValue: T): Promise<T>;
}

// ---- Question template (#6526) ----

export type RegistrationQuestionVisibility = (typeof REGISTRATION_QUESTION_VISIBILITIES)[number];
export type RegistrationQuestionSource = (typeof REGISTRATION_QUESTION_SOURCES)[number];
export type RegistrationQuestionGroup = (typeof REGISTRATION_QUESTION_GROUPS)[number];

/**
 * How a template key finds its Cvent question. Codes are tried first, across every key, then text; a question that matches
 * neither is unmatched. Text is compared normalized (lower case, punctuation and merge tags reduced to single spaces).
 */
export interface RegistrationTemplateMatch {
  /** Cvent question codes, compared case-insensitively and exactly. */
  codes: string[];
  /** The normalized question text must equal one of these. */
  textExact: string[];
  /** The normalized question text must contain one of these. */
  textContains: string[];
}

/** Template rule for one LFX question key (D2). */
export interface RegistrationTemplateQuestion {
  visibility: RegistrationQuestionVisibility;
  source: RegistrationQuestionSource;
  /** Whether the question must be answered. The Cvent API has no required flag, so this is the only source (D5); only the two agreements set it. */
  required: boolean;
  order: number;
  group: RegistrationQuestionGroup;
  /** LFX wording shown instead of Cvent's. */
  label: string;
  /** Shared with the event only when the person ticks it for that event (dietary, accessibility, emergency contact). */
  sensitive?: boolean;
  match: RegistrationTemplateMatch;
  /** Placeholder for the LF legal text of a consent (never inline legal text). Only agreements carry one. */
  legalTextRef?: string;
  /** The question cannot be completed natively (for example an upload); registration types listed under `registrationTypes.handoff` go to Cvent. */
  handoff?: boolean;
  /** Registration type names or codes (matched like public types) the question is shown for; absent means every type. */
  showForTypes?: string[];
}

/** Rule for a Cvent question no template key matches. */
export interface RegistrationTemplateUnmapped {
  visibility: RegistrationQuestionVisibility;
  required: boolean;
  source: RegistrationQuestionSource;
}

/**
 * Registration type names or codes (D6). A `public` entry matches a type's name or code, case-insensitively and ignoring a
 * parenthetical, when it equals the entry or starts with the entry and a space ("Day Pass Thursday" matches "Day Pass"). An
 * `internal` entry matches as whole words anywhere in the name or code ("Attendee Speaker" matches "Speaker"), so a restricted
 * type is never offered because it begins with a public word. `internal` wins over `public`; a type in neither list is never
 * offered by the template.
 */
export interface RegistrationTemplateTypes {
  public: string[];
  internal: string[];
  /** Public types whose registration continues on Cvent when the event carries a handoff question (Academic proof). */
  handoff: string[];
}

export type RegistrationTypeClass = 'public' | 'internal' | 'unlisted';

/** `apps/lfx-one/content/registration/registration-template.json`: one LF-wide file, keyed by LFX question key. */
export interface RegistrationTemplate {
  questions: Record<string, RegistrationTemplateQuestion>;
  unmapped: RegistrationTemplateUnmapped;
  registrationTypes: RegistrationTemplateTypes;
}

export interface RegistrationTemplateValidationResult {
  ok: boolean;
  template?: RegistrationTemplate;
  problems: string[];
}

// ---- Per-event settings: the `event-registration-config` flag (#6526) ----

/** One event's entry in the `event-registration-config` flag. Unknown keys (for example `memberCodes`, parked with #6555) are ignored. */
export interface EventRegistrationConfigEntry {
  /** The public event slug this entry answers for, when the entry's flag key is not itself the slug (for example `test-one-page-form-2027`). Optional. */
  slug?: string;
  enabled: boolean;
  /** Informational: testers are targeted in LaunchDarkly, which serves everyone else the flag's default, an empty object. */
  testersOnly?: boolean;
  /** Required for every native event: the warehouse carries no Cvent event id. */
  cventEventId?: string;
  /**
   * The event's LFX event ID (the key the event service uses), matching `ANALYTICS.SILVER_DIM.EVENTS.EVENT_ID` for a warehouse event. Optional.
   * The Me lens "Recommended for you" card reads it to pin a `testersOnly` entry: from the warehouse row when one exists, otherwise from the
   * entry's own display fields (`name`, `startDate`, ...).
   */
  lfxEventId?: string;
  /**
   * Display fields for an event that has no warehouse row (the test event), so the Me lens "Recommended for you" card can still show a pinned
   * `testersOnly` entry. They are read only when no `SILVER_DIM.EVENTS` row carries this entry's `lfxEventId`; `name` and `startDate` are required for that.
   */
  name?: string;
  /** ISO 8601 start; a past date (or past `endDate`) hides the entry. */
  startDate?: string;
  endDate?: string;
  location?: string;
  /** Per-event exceptions: registration types offered even though the template does not list them as public, matched on Cvent `code` or `name`. */
  registrationTypes: string[];
  /** Per-event exceptions: Cvent question id -> template question key, tried before template matching. */
  questions: Record<string, string>;
}

/** The flag value: entries keyed by event slug. */
export type EventRegistrationConfigFlag = Record<string, EventRegistrationConfigEntry>;

// ---- Registration setup (#6526) ----

export interface RegistrationTicket {
  registrationTypeId: string;
  registrationTypeCode: string;
  registrationTypeName: string;
  pathId: string;
  /** The event's only admission item; null when the event has none or several (Cvent links none to a type, so LFX does not guess). */
  admissionItemId: string | null;
  admissionItemName: string | null;
  /** Price from the admission item's default active fee item; null when it cannot be read. Never defaults to free. */
  price: number | null;
  currency: string | null;
  /** True only when the price is exactly 0: Phase 1 completes natively only for these (D4). */
  isFree: boolean;
  /** True when this type continues on Cvent because the event asks a question LFX cannot render (Academic proof). */
  handoff: boolean;
}

export interface RegistrationQuestion {
  /** Cvent question id. */
  id: string;
  code: string | null;
  text: string;
  type: string;
  choices: CventQuestionChoice[];
  /** Template question key, or null when no key matched and the `unmapped` default applies. */
  key: string | null;
  /** LFX wording from the template; the Cvent text when unmatched. */
  label: string;
  required: boolean;
  source: RegistrationQuestionSource;
  group: RegistrationQuestionGroup | null;
  order: number | null;
  sensitive: boolean;
  legalTextRef: string | null;
  /** True when LFX cannot render the question natively (the template says so, or Cvent says FileUpload). */
  handoff: boolean;
  /** Registration types (names or codes) the question applies to; empty means every type. */
  showForTypes: string[];
}

/** Which tickets continue on Cvent: the Academic types only (`academic`), or every ticket (`all`, an upload LFX does not know). */
export interface HandoffScope {
  academic: boolean;
  all: boolean;
}

export interface RegistrationSetup {
  eventSlug: string;
  cventEventId: string;
  event: CventEvent;
  tickets: RegistrationTicket[];
  questions: RegistrationQuestion[];
}

/** What `RegistrationSetupService` needs from its environment; every part is replaceable in tests. */
export interface RegistrationSetupDeps {
  cvent?: CventReader;
  flags?: RegistrationFlagReader;
  /** `null` means the template is invalid or missing. Omit to load it from the content folder. */
  template?: RegistrationTemplate | null;
}

export type RegistrationSetupDisabledReason = 'feature_off' | 'not_configured' | 'event_off';

export type RegistrationSetupUnavailableReason = 'template_invalid' | 'config_invalid' | 'event_id_unresolved' | 'no_tickets' | CventUnavailableReason;

/** `getSetup` never throws: it returns a setup, `disabled` (a switch is off) or `unavailable` with a reason. */
export type RegistrationSetupResult =
  | { status: 'ready'; setup: RegistrationSetup }
  | { status: 'disabled'; reason: RegistrationSetupDisabledReason }
  | { status: 'unavailable'; reason: RegistrationSetupUnavailableReason };

/** How an event's Register action works (epic #6524, #6530). The BFF decides; the UI only renders. */
export type RegistrationMode = 'native' | 'mixed' | 'cvent' | 'other' | 'none';

/** Resolved registration for one event: the mode and the single URL to open (or route to). `url` is null for `none`. */
export interface EventRegistration {
  mode: RegistrationMode;
  url: string | null;
}

/** What the native-registration check says about one event slug. `unavailable` = the switch is on but setup could not be resolved (Cvent read failed). */
export type NativeRegistrationStatus = 'native' | 'mixed' | 'off' | 'unavailable';

/** The ONE seam the resolver uses to ask "is this event native?". Backed today by `RegistrationSetupService`; swappable for an events service. */
export interface RegistrationModeSource {
  getNativeStatus(req: unknown, slug: string): Promise<NativeRegistrationStatus>;
}

/** Event facts the resolver needs; slug is derived from `eventUrl` by the caller. */
export interface RegistrationResolverInput {
  slug: string | null;
  eventUrl: string | null;
  registrationUrl: string | null;
}

/** Where a Register action goes: an in-app route (`internal`) or an external URL. */
export interface RegisterTarget {
  href: string;
  internal: boolean;
}

/** The one thing the setup-backed mode source needs from setup; lets tests (and a future events service) stand in. */
export interface RegistrationSetupReader {
  getSetup(req: unknown, slug: string): Promise<RegistrationSetupResult>;
}

/** A `testersOnly` entry of `event-registration-config` pinned on the Me lens "Recommended for you" card: its `lfxEventId` is set and `slug` is the entry's validated slug. */
export interface PinnedEventRegistrationEntry extends EventRegistrationConfigEntry {
  lfxEventId: string;
}
