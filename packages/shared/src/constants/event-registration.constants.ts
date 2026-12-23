// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** LaunchDarkly Boolean flag: native (in-LFX) event registration on or off as a whole (epic #6524, D2). */
export const EVENT_REGISTRATION_FLAG = 'event-registration';

/** LaunchDarkly boolean USER flag (default false): who sees the discount code box on the register page (#6555). Evaluated by the BFF. */
export const EVENT_REGISTRATION_DISCOUNTS_FLAG = 'event-registration-discounts';

/**
 * LaunchDarkly JSON flag, server-side SDKs only: the Stripe CHECKOUT config, per-event and keyed by event slug (price, ticket types and questions are
 * event-specific). The one deliberate exception to "LaunchDarkly decides who, never which events" (#7136); moving it to the event service is tracked in
 * #7131. Default is an empty object, so a missing flag, an unset `LD_SDK_KEY` or LaunchDarkly not answering means no event can be checked out.
 * The flag key keeps its historical name.
 */
export const EVENT_CHECKOUT_CONFIG_FLAG = 'event-registration-config';

/** Logger operation names for the Cvent read client and for registration setup. */
export const CVENT_READ_OPERATION = 'cvent_read';
export const REGISTRATION_SETUP_OPERATION = 'get_registration_setup';

/** File name of the LF-wide registration template inside `apps/lfx-one/content/registration`. */
export const REGISTRATION_TEMPLATE_FILE = 'registration-template.json';

/** Whether the register page shows a matched question. `hide` questions are never returned by registration setup (D3). */
export const REGISTRATION_QUESTION_VISIBILITIES = ['show', 'hide'] as const;

/**
 * Where the answer comes from (D4): `profile` is the LFX profile, `remembered` is saved from the person's last LF registration
 * (profile Events section, #6592), `derived` is worked out by LFX (attendance, interests, LF-wide email preferences), `ask` is
 * event specific and asked fresh.
 */
export const REGISTRATION_QUESTION_SOURCES = ['profile', 'remembered', 'derived', 'ask'] as const;

/** Page group a question is rendered under. */
export const REGISTRATION_QUESTION_GROUPS = ['about-you', 'private', 'event', 'agreements'] as const;

/** Cvent question type LFX cannot render natively; a shown question of this type hands the registration to Cvent (D3). */
export const CVENT_FILE_UPLOAD_QUESTION_TYPE = 'FileUpload';

/** The all-zero id Cvent gives the default registration type of every event; it is never offered. */
export const CVENT_DEFAULT_REGISTRATION_TYPE_ID = '00000000-0000-0000-0000-000000000000';

/** Cvent REST API base (path prefix included) and OAuth2 token endpoint, confirmed by live reads (#6525). Env overrides both. */
export const CVENT_DEFAULT_API_BASE_URL = 'https://api-platform.cvent.com/ea';
export const CVENT_DEFAULT_TOKEN_URL = 'https://api-platform.cvent.com/ea/oauth2/token';

/** Cvent ids (events, questions, registration types, ...) are UUIDs; anything else never reaches a URL or a filter. */
export const CVENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Renew the OAuth2 token this long before Cvent says it expires. */
export const CVENT_TOKEN_EXPIRY_BUFFER_MS = 60_000;

/** First retry delay after a 429 or 5xx; doubles per attempt up to CVENT_MAX_RETRY_DELAY_MS. */
export const CVENT_RETRY_BASE_DELAY_MS = 250;

/** How long Cvent reads for one event are reused before they are fetched again. */
export const CVENT_READ_CACHE_TTL_MS = 10 * 60 * 1000;

/** Outbound Cvent request budget (Cvent allows 10 requests per second; stay under it). */
export const CVENT_MAX_REQUESTS_PER_SECOND = 8;

/** Retries after a 5xx or network failure before the read is reported unavailable. */
export const CVENT_SERVER_ERROR_MAX_RETRIES = 3;

/** Retries after a 429 before the read is reported unavailable. */
export const CVENT_RATE_LIMIT_MAX_RETRIES = 3;

/** Upper bound on a single wait before a retry, whatever `Retry-After` asks for. */
export const CVENT_MAX_RETRY_DELAY_MS = 5_000;

/** Per-request timeout for Cvent calls. */
export const CVENT_REQUEST_TIMEOUT_MS = 10_000;

/** Safety bound on pages followed for one list read. */
export const CVENT_MAX_PAGES = 10;

/** UTM tags added to a Cvent registration link when the link has none (#6530). Existing tags are never overwritten. */
export const REGISTRATION_DEFAULT_UTM_SOURCE = 'lfx-one';
export const REGISTRATION_DEFAULT_UTM_MEDIUM = 'register';

/** Hosts (and their subdomains) that count as Cvent. Any other host is `other`. */
export const CVENT_REGISTRATION_HOSTS = ['cvent.com', 'cvent.me'] as const;

/** Query keys kept on the deep link beyond utm_*: referral and ad click ids. */
export const REGISTRATION_PASSTHROUGH_PARAMS = ['ref', 'gclid', 'fbclid', 'msclkid', 'li_fat_id', 'twclid', 'ttclid', 'dclid'] as const;

/** Where an event with no usable registration link sends the Register deep link visitor. */
export const EVENTS_REGISTER_FALLBACK_PATH = '/events';

/** How long a list waits for registration modes before falling back to the legacy registration URL (live Cvent reads can be slow). */
export const REGISTRATION_RESOLVE_TIMEOUT_MS = 2000;

/** Each event's own deadline inside a list (#7288): a slow event falls back alone. A quarter shorter than the whole-list cap, which stays the outer safety net. */
export const REGISTRATION_RESOLVE_PER_EVENT_TIMEOUT_MS = Math.floor(REGISTRATION_RESOLVE_TIMEOUT_MS * 0.75);

/** Log operation for the per-event Register in LFX check on lists (#7288). */
export const EVENT_REGISTRATION_MODE_OPERATION = 'event_registration_mode_check';

/** How long one event's `GET /events/{event_uid}/settings` answer is kept for the list check: five minutes, like the `event_uid` resolve answer (#7288). */
export const EVENT_REGISTRATION_SETTINGS_CACHE_TTL_MS = 5 * 60 * 1000;

/** Most events whose settings the list check keeps at once. */
export const EVENT_REGISTRATION_SETTINGS_CACHE_MAX_ENTRIES = 1000;

/** Longest incoming tracking value copied onto a registration URL; longer values are dropped. */
export const REGISTRATION_TRACKING_VALUE_MAX_LENGTH = 256;
