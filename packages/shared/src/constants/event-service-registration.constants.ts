// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EventRegisterContactField, EventRegisterStep } from '../interfaces/event-service-registration.interface';

/** Event service the native registration flow talks to (a `MicroserviceUrls` key) and the log operation name. */
export const EVENT_SERVICE_REGISTRATION_SERVICE = 'LFX_V2_EVENT_SERVICE';
export const EVENT_SERVICE_REGISTRATION_OPERATION = 'event_service_registration';

/** `GET /events/resolve` of lfx-v2-event-service (README "Frontend integration guide", step 0). Exactly one of its query keys is sent per call. */
export const EVENT_SERVICE_RESOLVE_PATH = '/events/resolve';

/** The code after `/d/` in a `register.linuxfoundation.org/d/<code>` link; the event service's `link_code` pattern is `^[A-Za-z0-9]{1,32}$`. */
export const EVENT_SERVICE_LINK_CODE_PATTERN = /^[A-Za-z0-9]{1,32}$/;

/** Host of Cvent's LFX-branded registration links, whose `/d/<code>` path carries the `link_code`. */
export const EVENT_SERVICE_LINK_CODE_HOST = 'register.linuxfoundation.org';

/** BFF input checks for the register endpoints. */
export const EVENT_REGISTER_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9-]{16,64}$/;
export const EVENT_REGISTER_REGISTRATION_UID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** Event-service error fields the page may branch on. Everything else (message, internals) stays server-side. */
export const EVENT_REGISTER_PASS_THROUGH_FIELDS = ['code', 'reason', 'fallback_url', 'registration_uid', 'error_code', 'next_action'] as const;

/** Client-safe copy per upstream HTTP status; anything else is the generic outage text. */
export const EVENT_REGISTER_ERROR_MESSAGES: Record<number, string> = {
  400: 'Please check your answers and try again.',
  401: 'Please sign in again to register.',
  403: 'You cannot register for this event here.',
  404: 'Registration is not available for this event.',
  409: 'This registration cannot be completed as submitted.',
  422: 'Your registration could not be completed.',
  429: 'Too many attempts. Please wait a moment and try again.',
};
export const EVENT_REGISTER_DEFAULT_ERROR_MESSAGE = 'Registration is temporarily unavailable. Please try again.';

/** Longest answer value the event service accepts, in Unicode code points (its `maxAnswerValueLength`, Cvent's own limit). */
export const EVENT_REGISTER_ANSWER_MAX_LENGTH = 2000;

/** Marketing keys the page forwards as `attribution` (the service drops anything else). */
export const EVENT_REGISTER_TRACKING_KEY = /^(utm_[a-z0-9_]+|ref|gclid|fbclid|msclkid|li_fat_id|twclid|ttclid|dclid)$/i;

/** Status polling: every 2s for the first 30s, then every 10s up to 5 minutes (event service Frontend integration guide, step 4). */
export const EVENT_REGISTER_POLL_FAST_MS = 2000;
export const EVENT_REGISTER_POLL_FAST_WINDOW_MS = 30_000;
export const EVENT_REGISTER_POLL_SLOW_MS = 10_000;
export const EVENT_REGISTER_POLL_TOTAL_MS = 300_000;

/** "Your details": the contact fields the page shows, with the event service's length limits. All are editable and submitted when set. */
export const EVENT_REGISTER_CONTACT_FIELDS: EventRegisterContactField[] = [
  { key: 'first_name', label: 'First name', required: true, max: 30 },
  { key: 'last_name', label: 'Last name', required: true, max: 50 },
  { key: 'company', label: 'Company', max: 100 },
  { key: 'job_title', label: 'Job title', max: 100 },
  { key: 'address1', label: 'Address line 1', max: 40 },
  { key: 'address2', label: 'Address line 2', max: 40 },
  { key: 'city', label: 'City', max: 40 },
  { key: 'region_code', label: 'State or region code (US state, e.g. TX)', max: 3 },
  { key: 'postal_code', label: 'Postal code', max: 25 },
  { key: 'country_code', label: 'Country', max: 2 },
];

/** The contact fields the register page shows in its "Address and contact" card, in the order shown. */
export const EVENT_REGISTER_ADDRESS_FIELD_KEYS: string[] = ['country_code', 'region_code', 'city', 'postal_code', 'address1', 'address2'];

/** Text for a use_fallback outcome, by the service's error_code. */
export const EVENT_REGISTER_USE_FALLBACK_MESSAGES: Record<string, string> = {
  already_registered: 'You are already registered for this event.',
  profile_incomplete: 'Your profile is missing details needed to register here. Please complete your registration on the event site.',
  contact_incomplete: 'Your contact details are incomplete. Please complete your registration on the event site.',
};

/** Text for a refused or unconfirmed cancellation, by the service's error `code`. Anything else uses the BFF's message for the status. */
export const EVENT_REGISTER_CANCEL_ERROR_MESSAGES: Record<string, string> = {
  cancel_in_cvent: 'This registration can only be cancelled on the event site.',
  not_cancellable: 'This registration cannot be cancelled here.',
  cancellation_unconfirmed: 'We could not confirm the cancellation yet. Please try again in a moment.',
  edit_in_progress: 'Your registration is being updated. Please try again in a moment.',
};

/** The permanent cancel refusals (asking again here is refused again): the person is sent to the event site, with the warehouse link when the service sent none. */
export const EVENT_REGISTER_CANCEL_REFUSAL_CODES: readonly string[] = ['cancel_in_cvent', 'not_cancellable'];

/** Field key of the register form's one confirmation box, which stands for every required consent on the form. */
export const EVENT_REGISTER_CONSENT_KEY = 'consent';
/** Shown under the form when a field on it needs a correction. */
export const EVENT_REGISTER_INVALID_FIELDS_MESSAGE = 'Please complete or shorten the highlighted fields.';
export const EVENT_REGISTER_CONSENT_REQUIRED_MESSAGE = "Please agree to the event's terms to register.";

/** Text for a submit_again outcome, by the service's error_code. */
export const EVENT_REGISTER_SUBMIT_AGAIN_MESSAGES: Record<string, string> = {
  upstream_unavailable: 'Registration is temporarily unavailable. Please try again.',
  cvent_rejected: 'The registration was not accepted. Please check your details and try again.',
};

/** The service's attribution limits (design.go): at most 20 entries, 40-character keys, 200-character values. */
export const EVENT_REGISTER_ATTRIBUTION_MAX_ENTRIES = 20;
export const EVENT_REGISTER_ATTRIBUTION_MAX_KEY_LENGTH = 40;
export const EVENT_REGISTER_ATTRIBUTION_MAX_VALUE_LENGTH = 200;

/** Longest discount code the event service accepts. */
export const EVENT_REGISTER_DISCOUNT_CODE_MAX_LENGTH = 64;

/** The query parameter of the register link that pre-fills the discount code. */
export const EVENT_REGISTER_DISCOUNT_CODE_PARAM = 'code';

export const EVENT_REGISTER_DISCOUNT_INVALID_MESSAGE = "That code isn't valid for this ticket.";
export const EVENT_REGISTER_DISCOUNT_RATE_LIMITED_MESSAGE = 'Too many tries, wait a minute.';
export const EVENT_REGISTER_DISCOUNT_UNAVAILABLE_MESSAGE = 'Registration is unavailable right now';
export const EVENT_REGISTER_DISCOUNT_FREE_TICKET_MESSAGE = 'This ticket is already free.';

/** How long a confirmation with a code waits before saying the code is still being applied (the service's discount steps and Cvent's order total lag). */
export const EVENT_REGISTER_DISCOUNT_SETTLE_NOTICE_MS = 15_000;

/** The register page's steps, in order (#7745). */
export const EVENT_REGISTER_STEPS: readonly EventRegisterStep[] = [
  { id: 'ticket', label: 'Ticket', icon: 'fa-light fa-ticket' },
  { id: 'details', label: 'Your details', icon: 'fa-light fa-user' },
  { id: 'questions', label: 'Questions and consents', icon: 'fa-light fa-clipboard-check' },
];

/** Register someone else (#7006). The setup query value that asks for the form without the caller's own registration or profile contact. */
export const EVENT_REGISTER_FOR_OTHER = 'other';
/** The page query parameter that opens the form for someone else (#7814). */
export const EVENT_REGISTER_FOR_PARAM = 'for';
/** The attendee email limit and shape the BFF and page check before the event service is asked, so its refusal never echoes the address. */
export const EVENT_REGISTER_EMAIL_MAX_LENGTH = 254;
export const EVENT_REGISTER_EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
export const EVENT_REGISTER_EMAIL_INVALID_MESSAGE = 'Enter a valid email address.';
export const EVENT_REGISTER_ATTENDEE_NOT_FOUND_MESSAGE = "We couldn't find an LFX account for that email.";
export const EVENT_REGISTER_ALREADY_REGISTERED_MESSAGE = "They're already registered for this event.";
export const EVENT_REGISTER_ON_BEHALF_INVALID_MESSAGE = 'Please check their details and try again.';
/** Added while "Myself" is on offer: the service refuses the caller's own email here. */
export const EVENT_REGISTER_ON_BEHALF_SELF_HINT = 'To register yourself, choose Myself.';
export const EVENT_REGISTER_ON_BEHALF_UNCONFIRMED_MESSAGE = "We could not confirm the registration yet. They'll get a confirmation email once it goes through.";

/** How many characters of a confirmation number stay readable until "Show full number" (#8130). */
export const EVENT_REGISTER_CONFIRMATION_VISIBLE_CHARS = 3;

/** White text on the event's colour needs at least this contrast; below it the header keeps the default colour (#8130). */
export const EVENT_REGISTER_HEADER_MIN_CONTRAST = 4.5;

/** How long the register page's header waits for the public event read before showing without it. */
export const EVENT_REGISTER_LOOK_TIMEOUT_MS = 5_000;

/** Autofill (`autocomplete`) names for "Your details", by contact field (#8130 M4). */
export const EVENT_REGISTER_CONTACT_AUTOFILL: Record<string, string> = {
  first_name: 'given-name',
  last_name: 'family-name',
  company: 'organization',
  job_title: 'organization-title',
  address1: 'address-line1',
  address2: 'address-line2',
  city: 'address-level2',
  // Browsers fill a state's full name here, and the field takes only its short code.
  region_code: 'off',
  postal_code: 'postal-code',
  country_code: 'country',
};
