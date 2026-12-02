// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** LaunchDarkly Boolean flag: native (in-LFX) event registration on or off as a whole (epic #6524, D2). */
export const EVENT_REGISTRATION_FLAG = 'event-registration';

/**
 * LaunchDarkly JSON flag, server-side SDKs only: per-event settings keyed by event slug (epic #6524, D2). Default is an
 * empty object, so a missing flag, an unset `LD_SDK_KEY` or LaunchDarkly not answering keeps every event non-native.
 */
export const EVENT_REGISTRATION_CONFIG_FLAG = 'event-registration-config';

/** How an answer to a question may be reused. `profile` fills from the LFX profile, `event-only` is remembered for this event, `never` is asked every time. */
export const REGISTRATION_QUESTION_REUSE_MODES = ['profile', 'event-only', 'never'] as const;

/** The all-zero id Cvent gives the default registration type of every event; it is never offered. */
export const CVENT_DEFAULT_REGISTRATION_TYPE_ID = '00000000-0000-0000-0000-000000000000';

/** Cvent REST API base (path prefix included) and OAuth2 token endpoint, confirmed by live reads (#6525). Env overrides both. */
export const CVENT_DEFAULT_API_BASE_URL = 'https://api-platform.cvent.com/ea';
export const CVENT_DEFAULT_TOKEN_URL = 'https://api-platform.cvent.com/ea/oauth2/token';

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
