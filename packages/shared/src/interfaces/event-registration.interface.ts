// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REGISTRATION_QUESTION_REUSE_MODES } from '../constants/event-registration.constants';

// ---- Cvent read side (#6527). Field names follow the live responses recorded in #6525. ----

/** A Cvent event, reduced to what registration setup needs. */
export interface CventEvent {
  id: string;
  name: string;
  code: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string | null;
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

// ---- Question template (#6526) ----

export type RegistrationQuestionReuse = (typeof REGISTRATION_QUESTION_REUSE_MODES)[number];

/** Template rule for one LFX question key. */
export interface RegistrationTemplateQuestion {
  /** LFX profile field that pre-fills the answer, or null. */
  profileField: string | null;
  required: boolean;
  reuse: RegistrationQuestionReuse;
  /** Sensitive answers (for example accessibility needs) are never pre-filled into logs or analytics. */
  sensitive?: boolean;
}

/** Rule for a question the event's question map does not cover. */
export interface RegistrationTemplateUnmapped {
  required: boolean;
  reuse: RegistrationQuestionReuse;
}

/** `apps/lfx-one/content/events/registration-template.json`: one LF-wide file, keyed by LFX question key. */
export interface RegistrationTemplate {
  questions: Record<string, RegistrationTemplateQuestion>;
  unmapped: RegistrationTemplateUnmapped;
}

export interface RegistrationTemplateValidationResult {
  ok: boolean;
  template?: RegistrationTemplate;
  problems: string[];
}

// ---- Per-event settings: the `event-registration-config` flag (#6526) ----

/** One event's entry in the `event-registration-config` flag. Unknown keys (for example `memberCodes`, parked with #6555) are ignored. */
export interface EventRegistrationConfigEntry {
  enabled: boolean;
  /** Informational: testers are targeted in LaunchDarkly, which serves everyone else the flag's default, an empty object. */
  testersOnly?: boolean;
  /** Required for every native event: the warehouse carries no Cvent event id. */
  cventEventId?: string;
  /** Registration types offered natively, matched case-insensitively on Cvent `code` or `name`. */
  registrationTypes: string[];
  /** Cvent question id -> template question key. */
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
}

export interface RegistrationQuestion {
  /** Cvent question id. */
  id: string;
  code: string | null;
  text: string;
  type: string;
  choices: CventQuestionChoice[];
  /** Template question key, or null when the event's question map does not cover this question. */
  key: string | null;
  required: boolean;
  reuse: RegistrationQuestionReuse;
  profileField: string | null;
  sensitive: boolean;
}

export interface RegistrationSetup {
  eventSlug: string;
  cventEventId: string;
  event: CventEvent;
  tickets: RegistrationTicket[];
  questions: RegistrationQuestion[];
}

export type RegistrationSetupDisabledReason = 'feature_off' | 'not_configured' | 'event_off';

export type RegistrationSetupUnavailableReason = 'template_invalid' | 'config_invalid' | 'event_id_unresolved' | 'no_tickets' | CventUnavailableReason;

/** `getSetup` never throws: it returns a setup, `disabled` (a switch is off) or `unavailable` with a reason. */
export type RegistrationSetupResult =
  | { status: 'ready'; setup: RegistrationSetup }
  | { status: 'disabled'; reason: RegistrationSetupDisabledReason }
  | { status: 'unavailable'; reason: RegistrationSetupUnavailableReason };

// ---- Registration write side (#6529) ----

/** One answer to send to Cvent: choice ids for choice questions, text otherwise. */
export interface CventAttendeeAnswer {
  questionId: string;
  /** Sent as Cvent's `value`: `[text]` for a text question, the chosen choice text(s) for a choice question (Cvent matches choices by text). */
  values: string[];
}

export interface CventAttendeeCreate {
  eventId: string;
  contactId: string;
  admissionItemId: string;
  registrationTypeId: string;
  pathId: string;
  answers: CventAttendeeAnswer[];
  /** Compact UTM + ref string, at most CVENT_REFERENCE_ID_MAX_LENGTH characters. */
  referenceId: string;
}

/** A Cvent attendee, reduced to what registration needs. */
export interface CventAttendee {
  id: string;
  confirmationNumber: string | null;
  contactId: string | null;
  referenceId: string | null;
  status: string | null;
}

/** How `findOrCreateContact` chose between the Cvent contacts for one email (logged on every pick). */
export type CventContactPickRule = 'single' | 'source_id' | 'most_recent';

/** Marketing attribution carried from the deep link into Cvent's referenceId. Only allow-listed keys are kept. */
export type RegistrationTracking = Record<string, string>;

export interface RegistrationAnswerInput {
  questionId: string;
  /** Choice id(s) for choice questions. */
  choiceIds?: string[];
  text?: string;
}

/** POST /api/events/:slug/register body. The email comes from the session, never from here; optional name edits override the session's names. */
export interface RegistrationSubmitRequest {
  firstName?: string;
  lastName?: string;
  answers: RegistrationAnswerInput[];
  tracking?: RegistrationTracking;
}

export interface RegistrationSubmitResponse {
  confirmationNumber: string;
  attendeeId: string;
}

/** What the page shows before submit: ready tickets and questions, no secrets, no Cvent ids beyond question and choice ids. */
export interface RegistrationPageSetup {
  eventName: string;
  ticketName: string;
  questions: Array<Pick<RegistrationQuestion, 'id' | 'text' | 'type' | 'choices' | 'required' | 'profileField' | 'sensitive'>>;
}

// ---- Server wiring and page state (#6529) ----

export type CventCredentialProfile = 'read' | 'write';

export interface CventRequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  /** Which OAuth2 client to use. Defaults to the read pair; only write methods pass `write`. */
  profile?: CventCredentialProfile;
}

export interface RegistrantIdentity {
  email: string;
  firstName: string;
  lastName: string;
  /** LFID username, used to pick between several Cvent contacts that share the email (the one whose sourceId matches). */
  username?: string | null;
}

export interface RegisterInput {
  answers: RegistrationAnswerInput[];
  tracking?: RegistrationTracking;
}

/** The slice of `CventService` that registration uses. Structural, so tests pass a plain object and the shared package stays free of server classes. */
export interface EventRegistrationCventClient {
  getFeeItems(req: unknown, eventId: string, options?: CventReadOptions): Promise<CventReadResult<CventFeeItem[]>>;
  findOrCreateContact(req: unknown, contact: RegistrantIdentity): Promise<CventReadResult<string>>;
  findAttendeeForContact(req: unknown, eventId: string, contactId: string): Promise<CventReadResult<CventAttendee | null>>;
  findAttendeeForEmail(req: unknown, eventId: string, email: string): Promise<CventReadResult<CventAttendee | null>>;
  createAttendee(req: unknown, attendee: CventAttendeeCreate): Promise<CventReadResult<string>>;
  getAttendee(req: unknown, attendeeId: string): Promise<CventReadResult<CventAttendee>>;
}

/** The slice of `RegistrationSetupService` that registration uses. */
export interface EventRegistrationSetupProvider {
  getSetup(req: unknown, slug: string): Promise<RegistrationSetupResult>;
}

export interface EventRegistrationDeps {
  cvent?: EventRegistrationCventClient;
  setup?: EventRegistrationSetupProvider;
  /** Waits between confirmation read-backs; tests pass an instant one. */
  sleep?: (ms: number) => Promise<void>;
}

export interface CventReadOptions {
  /** Skip the 10-minute cache and read from Cvent again. */
  refresh?: boolean;
}

/** Page states of the registration page. */
export type RegistrationPageState = 'loading' | 'form' | 'unavailable' | 'submitting' | 'done';
