// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgEventShareSummary, EventCompanyCodeMethod } from '../interfaces/event-company-codes.interface';
import { EVENT_SERVICE_REGISTRATION_SERVICE } from './event-service-registration.constants';

/**
 * LaunchDarkly flag (boolean, default off) for company codes: issuing them from the event workspace (#7720) and the
 * company admins' view (#7721). The BFF
 * evaluates it by LFID username and every company code route answers 404 without it.
 */
export const EVENT_COMPANY_CODES_FLAG = 'event-company-codes';

/** The event service's limits for a company code (`design/design.go`, `create-company-code`). */
export const EVENT_COMPANY_CODE_MAX_CAPACITY = 32767;
export const EVENT_COMPANY_CODE_MAX_AMOUNT = 1_000_000;
export const EVENT_COMPANY_CODE_MAX_NAME_LENGTH = 200;

/** lfx-v2-event-service `GET /me/company-codes` (#168 D13). */
export const EVENT_SERVICE_MY_COMPANY_CODES_PATH = '/me/company-codes';

/** Share by email (#7814). The event service is the authority on both caps. */
export const ORG_COMPANY_CODE_SHARE_MAX_RECIPIENTS = 20;
/** The email service refuses a longer part before the `@`, counted in UTF-8 bytes. */
export const ORG_COMPANY_CODE_SHARE_MAX_LOCAL_BYTES = 64;
export const ORG_COMPANY_CODE_SHARE_MAX_MESSAGE_LENGTH = 500;
/** The event service may take up to 50 seconds to send to a full list. */
export const ORG_COMPANY_CODE_SHARE_TIMEOUT_MS = 60_000;
export const ORG_COMPANY_CODE_SHARE_ERROR_MESSAGES: Record<number, string> = {
  400: 'Check the email addresses and the message.',
  403: "You don't have permission to share this code.",
  404: "Sharing isn't available for this code.",
  409: 'This code can no longer be shared.',
  429: 'Too many tries. Wait a minute and try again.',
};
/** Sharing an event without a code (#7832), per upstream status. */
export const ORG_EVENT_SHARE_ERROR_MESSAGES: Record<number, string> = {
  400: 'Check the email addresses and the message.',
  403: "You don't have permission to share this event.",
  404: "Sharing isn't available for this event.",
  409: 'This was already sent with different details. Close and try again.',
  429: 'Too many tries. Wait a minute and try again.',
};
/** lfx-v2-event-service `GET /events/company-shares/{company_uid}` (#170). */
export const EVENT_SERVICE_COMPANY_SHARES_PATH = '/events/company-shares';
/** The event service's error code for a second code of one company for one event; it names the first (lfx-v2-event-service#173). */
export const EVENT_COMPANY_CODE_EXISTS_ERROR = 'company_code_exists';
/** Why a code could not be issued or changed, per the event service's error code (lfx-v2-event-service#170, #173). */
export const EVENT_COMPANY_CODE_REASON_MESSAGES: Record<string, string> = {
  company_code_exists: 'This company already has a code for this event.',
  expiry_not_later: 'Pick a date after the current expiry date.',
  expiry_after_event_end: "The code can't expire after the event ends.",
  capacity_below_in_use: "That's fewer than the uses already taken or held.",
  capacity_not_increased: 'Enter more uses than the code has now.',
  code_expired: "This code has expired, so uses can't be added.",
};
export const ORG_COMPANY_CODE_SHARE_REFUSAL_MESSAGES = {
  not_company_domain: "isn't a company address",
  over_capacity: 'is more than the uses left',
  invalid: "isn't a valid email address",
} as const;

/** UI copy per status, from lfx-v2-event-service#145. */
export const EVENT_COMPANY_CODE_ERROR_MESSAGES: Record<number, string> = {
  400: "Check the expiry date: it can't be earlier than today in the event's time zone. Also check the discount and number of uses.",
  403: "You don't have permission to issue codes for this event.",
  404: "Company codes aren't available for this event.",
  409: 'This code was already requested with different details.',
  429: 'Too many tries. Wait a minute and try again.',
  502: "We couldn't reach the registration system. Try again shortly.",
  503: "We couldn't reach the registration system. Try again shortly.",
};

/**
 * `MicroserviceError.service` values that mean the event service answered (the HTTP client names itself on an upstream
 * answer or a transport failure; the proxy names the service). Anything else is not mapped to company code copy.
 */
export const EVENT_COMPANY_CODE_ERROR_SOURCES: readonly string[] = ['api_client_service', EVENT_SERVICE_REGISTRATION_SERVICE];

/** Log operation and error `service` name for company codes. */
export const EVENT_COMPANY_CODES_OPERATION = 'event_company_codes';

export const EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE = "We couldn't reach the registration system. Try again shortly.";

export const EVENT_COMPANY_CODE_METHOD_OPTIONS: { label: string; value: EventCompanyCodeMethod }[] = [
  { label: 'Percent', value: 'percent' },
  { label: 'Amount', value: 'amount' },
];

export const ORG_COMPANY_CODES_LIST_ERROR_MESSAGE = "We couldn't load your codes. Try again.";
export const ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE = "This code isn't available to you.";
export const ORG_COMPANY_CODE_COPY_FAILED_MESSAGE = "We couldn't copy it. Select the text below and copy it yourself.";

/** lfx-v2-event-service `GET /events?project_uid=` and `GET /events/{event_uid}/settings`. */
export const EVENT_SERVICE_EVENTS_PATH = '/events';
export const EVENT_SERVICE_EVENTS_OPERATION = 'event_service_events';

/** A code with this many days or fewer left "expires soon" (#7832). */
export const ORG_COMPANY_CODE_EXPIRES_SOON_DAYS = 14;

export const ORG_EVENT_CODE_ACTION_LABELS = {
  show: 'Show code',
  'copy-code': 'Copy code',
  'copy-link': 'Copy register link',
  register: 'Register a colleague',
  history: 'Shared with',
} as const;

export const ORG_EVENT_CODE_TONE_CLASSES = {
  success: 'bg-emerald-100 text-emerald-800',
  warn: 'bg-amber-100 text-amber-800',
  neutral: 'bg-gray-100 text-gray-700',
} as const;

/** No share counts, and no share without a code, until the service answers. */
export const ORG_EVENT_NO_SHARE_SUMMARY: OrgEventShareSummary = { sharingAvailable: false, events: [] };
/** A share history is kept under its code's UID, or for a share without a code under this and the event ID. */
export const ORG_EVENT_SHARE_HISTORY_KEY_PREFIX = 'event:';
