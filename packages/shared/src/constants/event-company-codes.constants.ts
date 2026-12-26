// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { EventCompanyCodeMethod } from '../interfaces/event-company-codes.interface';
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

/** Company view copy (#7721). */
export const ORG_COMPANY_CODES_EMPTY_MESSAGE = 'Your company has no event codes yet.';
export const ORG_COMPANY_CODES_LIST_ERROR_MESSAGE = "We couldn't load your codes. Try again.";
export const ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE = "This code isn't available to you.";
export const ORG_COMPANY_CODE_COPY_FAILED_MESSAGE = "We couldn't copy it. Select the text below and copy it yourself.";

/** lfx-v2-event-service `GET /events?project_uid=` and `GET /events/{event_uid}/settings`. */
export const EVENT_SERVICE_EVENTS_PATH = '/events';
export const EVENT_SERVICE_EVENTS_OPERATION = 'event_service_events';
