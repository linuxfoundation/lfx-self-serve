// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ChangelogSectionBadge, ChangelogSectionKind } from '../interfaces/changelog.interface';

/**
 * Default query parameters for API requests to microservices
 * @description These parameters are automatically included in API requests and cannot be overridden by callers
 * @readonly
 * @example
 * // Automatically included in all API requests
 * const params = { ...DEFAULT_QUERY_PARAMS, customParam: 'value' };
 */
export const DEFAULT_QUERY_PARAMS: Record<string, string> = {
  /** API version parameter */
  v: '1',
};

/**
 * Request header carrying a meeting passcode to public endpoints.
 * @description Keeps the passcode out of GET query strings, where it would land in
 * access logs and caches (CodeQL js/sensitive-get-query). Lowercase to match
 * Express's normalized req.headers keys.
 */
export const MEETING_PASSWORD_HEADER = 'x-meeting-password';

/**
 * Request header naming the UI surface that triggered a self-removal from a meeting.
 * @description Telemetry only: the BFF logs it so removals can be broken down by where they came from.
 * Never used for authorization. Lowercase to match Express's normalized req.headers keys.
 */
export const MEETING_REMOVAL_SOURCE_HEADER = 'x-lfx-removal-source';

/**
 * Request header carrying the route-config pattern of the page that asked for the sidebar lens list (#6981).
 * @description Telemetry only: the BFF records it on the request span so lens-items searches can be broken down by
 * page. Never used for authorization. Lowercase to match Express's normalized req.headers keys.
 */
export const NAV_LENS_ITEMS_ROUTE_HEADER = 'x-lfx-nav-route';

/**
 * Request header naming what started a sidebar lens-list request (#6981), one of `NAV_LENS_ITEMS_TRIGGERS`.
 * @description Telemetry only: recorded beside the route header. Never used for authorization. Lowercase to match
 * Express's normalized req.headers keys.
 */
export const NAV_LENS_ITEMS_TRIGGER_HEADER = 'x-lfx-nav-trigger';

/** Request header that, sent as `'false'`, makes LF v1 services skip their Redis read cache for that request. */
export const LFX_CACHE_BYPASS_HEADER = 'X-LFX-CACHE';

/**
 * Maximum number of `filters_or` clauses per query-service request.
 * @description URL-length guard for batched lookups on `/query/resources`. When the caller has
 * more than this many IDs/values to OR together, split into chunks of this size to keep each
 * request URL under OpenSearch/query-service limits.
 */
export const QUERY_SERVICE_FILTERS_OR_BATCH_SIZE = 100;

/**
 * Matches the query service's "unsatisfiable filter" 400 message.
 * @description With `UNSATISFIABLE_FILTER_REJECTION` on (the default), the query service answers a
 * zero-result query with a 400 when its filter names a dimension that no indexed document of the type
 * carries: `<date_field|parent kind|tag prefix|filter field|group_by prefix|metric prefix> "<x>" is not
 * carried by any indexed <type> document`. It probes only after the public and authorized private
 * counts are both zero, so a match means a genuine empty result, not a failed or partial one (#6184).
 * See `lfx-v2-query-service/docs/query-service-contract.md` § "Unsatisfiable filters".
 */
export const QUERY_SERVICE_UNSATISFIABLE_FILTER_PATTERN = /is not carried by any indexed [a-z0-9_]+ document/;

/**
 * Upstream ceiling for `page_size` on query-service `/query/resources` requests.
 * @description The query-service rejects `page_size` above 1000 (`InvalidRangeError`). Passing
 * this on every paginated walk (registrant rosters, RSVP lists) fetches the fewest possible pages
 * per walk instead of relying on the service's smaller unstated default.
 */
export const QUERY_SERVICE_MAX_PAGE_SIZE = 1000;

/**
 * Maximum number of query-service `/query/resources` pages one drain follows.
 * @description Bounds `fetchAllQueryResources` and `resolveCreatedByForMeetings` so a runaway
 * `page_token` chain cannot accumulate rows until the SSR server exhausts its heap (#4964). A drain
 * that is still handed a token after this many pages stops: strict callers throw, others keep the
 * rows fetched so far and log a `max_pages` warning.
 */
export const QUERY_SERVICE_MAX_PAGES = 100;

/**
 * Maximum number of access-check tuples per POST request to the access-check service.
 * @description Bounds OpenFGA payload size and latency. When the caller has more than this many
 * tuples to check, split into chunks of this size and fan out with Promise.allSettled.
 */
export const ACCESS_CHECK_BATCH_SIZE = 100;

/** Overall budget (ms), connection included, for the best-effort formation team check on a group roster read (#7742). */
export const FORMATION_TEAM_ROSTER_CHECK_TIMEOUT_MS = 2000;

/** Longest roster username sent to the formation team check; anything longer is not a real account name. */
export const FORMATION_TEAM_ROSTER_MAX_USERNAME_LENGTH = 256;

/**
 * Ceiling (ms) for the browser's organization-search typeahead request (`GET /api/organizations/search`).
 * @description PrimeNG's autocomplete only clears its own internal loading spinner when the bound
 * `[suggestions]` array is reassigned — nothing clears it if the HTTP call itself never settles.
 * Without a client-side bound here, an upstream hang anywhere in the request path (not just
 * CDP/Clearbit) leaves the spinner rotating indefinitely with no recovery.
 */
export const ORG_SEARCH_TIMEOUT_MS = 10000;

/**
 * How long the propose-a-project form waits for the submitter's current employer before leaving the
 * organization blank (#5251). Short on purpose: the prefill is a convenience and must never hold the form.
 */
export const CURRENT_EMPLOYER_LOOKUP_TIMEOUT_MS = 2000;

/**
 * How long the meeting guest editors wait for each of the signed-in user's profile and meeting-invite
 * email lookups before giving up on it for "Add myself" (#5798). Short on purpose: the action is a
 * convenience, and a lookup that never settles must not leave it pending.
 */
export const MEETING_SELF_GUEST_LOOKUP_TIMEOUT_MS = 2000;

/**
 * Ceiling (ms) for a single CDP organization lookup (by name or by domain) inside
 * `searchOrganizationsWithCdp`.
 * @description CDP token generation and the lookup request each carry their own independent
 * 10s `AbortSignal.timeout` inside `CdpService`, so an unbounded await can take up to ~20s to
 * settle. `Promise.allSettled` in `searchOrganizationsWithCdp` waits for the slowest of these
 * before returning even an already-fulfilled Clearbit result, which can exceed
 * {@link ORG_SEARCH_TIMEOUT_MS} on the client and cause a fully successful search to be discarded.
 * Racing each CDP lookup against this shorter budget lets a stalled CDP call degrade to
 * "no CDP hit" (identical to a rejection) instead of blocking the whole response.
 */
export const CDP_LOOKUP_TIMEOUT_MS = 3000;

/**
 * NATS configuration constants
 * @description Configuration for NATS messaging system used for inter-service communication
 * @readonly
 * @example
 * // Using NATS config in service
 * const connection = await connect({
 *   servers: [process.env['NATS_URL'] || NATS_CONFIG.DEFAULT_SERVER_URL],
 *   timeout: NATS_CONFIG.CONNECTION_TIMEOUT,
 * });
 */
export const NATS_CONFIG = {
  /**
   * Default NATS server URL for Kubernetes cluster
   */
  DEFAULT_SERVER_URL: 'nats://lfx-platform-nats.lfx.svc.cluster.local:4222',

  /**
   * Connection timeout in milliseconds
   */
  CONNECTION_TIMEOUT: 5000,

  /**
   * Request timeout in milliseconds
   */
  REQUEST_TIMEOUT: 5000,

  /**
   * Wall-clock budget, in milliseconds, for the best-effort stored-name lookup done on every
   * authenticated SSR render. It covers the connection attempt as well as the request, so an
   * unreachable NATS can never hold up a page for CONNECTION_TIMEOUT.
   */
  SSR_DISPLAY_NAME_TIMEOUT: 750,

  /**
   * Request timeout for the meeting-service `preferred_email.set` RPC, in milliseconds.
   *
   * Deliberately longer than REQUEST_TIMEOUT: the responder gives its downstream SET call a
   * 15s deadline (`preferredEmailCallTimeout` in lfx-v2-meeting-service). Giving up first
   * would return 503 to the browser while the mutation still lands upstream.
   */
  MEETING_PREFERENCE_SET_TIMEOUT: 20000,

  /**
   * Max concurrent request/reply round trips when resolving a batch of IDs (e.g.
   * resolveCommitteeV2UidsToV1Ids) — a caller with a large N (LF staff visible on hundreds of
   * committees) shouldn't fire hundreds of concurrent NATS requests at once.
   */
  LOOKUP_BATCH_CONCURRENCY: 10,

  /**
   * Wall-clock budget (ms) for a whole batched lookup (e.g. resolveCommitteeV2UidsToV1Ids), not
   * any single request. Batching trades an unbounded concurrent burst for a worst case of
   * `ceil(N / LOOKUP_BATCH_CONCURRENCY)` sequential timeouts if the responder is down — for a
   * large N that's minutes, not seconds. This caps the total wait: once exceeded, the caller stops
   * issuing further batches and returns whatever resolved so far, letting the caller's own
   * incomplete-result degrade path (e.g. treating an unresolved id as "not covered") handle the rest
   * honestly instead of hanging the request.
   */
  LOOKUP_BATCH_BUDGET_MS: 15000,
} as const;

/**
 * Auth-service errors that mean "no such user". Misses and provider errors share one envelope with no error code, so only
 * these exact messages are a miss.
 */
export const AUTH_SERVICE_USER_NOT_FOUND_MESSAGES: ReadonlySet<string> = new Set(['user not found', 'not found', 'user not found by criteria']);

/** Email service replies whose contract guarantees rejection before any SMTP attempt. */
export const EMAIL_SERVICE_PRE_SEND_REJECTIONS: readonly string[] = [
  'invalid request payload',
  'to, subject, html, and text are required',
  'to address too long',
  'from address too long',
  'reply_to address too long',
  'subject too long',
  'from_display_name too long',
  'invalid from address',
  'from address domain not allowed',
  'invalid reply_to address',
  'reply_to address domain not allowed',
  'invalid group_id',
  'group is full',
  'internal error',
];

/** Fixed SMTP-attempt error reply; safe to log, but it does not prove that nothing was sent. */
export const EMAIL_SERVICE_DELIVERY_FAILED_REASON = 'email delivery failed';

/** An email-service error reply after SMTP may have started; not proof of non-delivery. */
export const EMAIL_SEND_UNCONFIRMED = 'EMAIL_SEND_UNCONFIRMED';

/**
 * Changelog (lfx-changelog) configuration constants
 * @description Configuration for the LFX Changelog API used for unread tracking against
 * the self-serve product changelog feed.
 */
export const CHANGELOG_CONFIG = {
  DEFAULT_API_URL: 'https://changelog.lfx.dev',
  /** The changelog site, linked from the What's New drawer. */
  SITE_URL: 'https://changelog.lfx.dev/',
  /** Product slug of the self-serve feed. */
  PRODUCT_SLUG: 'self-serve',
  /** Releases the What's New drawer lists. */
  RELEASE_LIMIT: 10,
  /** How long the server reuses the parsed public feed: it is the same for every viewer. */
  RELEASES_CACHE_MS: 5 * 60 * 1000,
  /** After a failed refresh, how long the last good copy is served before the feed is asked again. */
  RELEASES_RETRY_MS: 60 * 1000,
  ENDPOINTS: {
    UNSEEN: '/api/changelogs/views/unseen',
    MARK_VIEWED: '/api/changelogs/views/mark-viewed',
    PUBLIC_ENTRIES: '/public/api/changelogs',
  },
} as const;

/** Badge of each What's New section kind. Bug Fixes also draws its line in the darker warning-700, set by the drawer. */
export const CHANGELOG_SECTION_BADGES: Record<ChangelogSectionKind, ChangelogSectionBadge> = {
  features: { tone: 'accent', icon: 'fa-light fa-box-open' },
  fixes: { tone: 'warning', icon: 'fa-light fa-bug' },
  improvements: { tone: 'feature', icon: 'fa-light fa-sparkles' },
  performance: { tone: 'success', icon: 'fa-light fa-gauge-high' },
  documentation: { tone: 'neutral', icon: 'fa-light fa-book-open' },
  security: { tone: 'danger', icon: 'fa-light fa-shield-check' },
  other: { tone: 'neutral', icon: 'fa-light fa-circle-info' },
};

/**
 * CDP (Community Data Platform) configuration constants
 * @description Configuration for CDP API used for identity and work history data
 */
export const CDP_CONFIG = {
  DEFAULT_STAGING_URL: 'https://lf-staging.crowd.dev/api',
  DEFAULT_PRODUCTION_URL: 'https://cm.lfx.dev/api',
  /** Hard cap enforced by the CDP packages list endpoint (400 above this). */
  MAX_PAGE_SIZE: 100,
  ENDPOINTS: {
    RESOLVE_MEMBER: '/v1/members/resolve',
    CREATE_MEMBER: '/v1/members',
    MEMBER_IDENTITIES: (memberId: string) => `/v1/members/${memberId}/identities`,
    MEMBER_WORK_EXPERIENCES: (memberId: string) => `/v1/members/${memberId}/work-experiences`,
    MEMBER_PROJECT_AFFILIATIONS: (memberId: string) => `/v1/members/${memberId}/project-affiliations`,
    MEMBER_PROJECT_AFFILIATION: (memberId: string, projectId: string) => `/v1/members/${memberId}/project-affiliations/${projectId}`,
    ORGANIZATIONS: '/v1/organizations',
    PACKAGES_LIST: '/v1/akrites/packages',
    PACKAGES_SCATTER: '/v1/akrites/packages/scatter',
    PACKAGES_METRICS: '/v1/akrites/metrics',
    PACKAGE_DETAIL: '/v1/akrites/packages/detail',
    PACKAGE_ADVISORIES: '/v1/akrites/packages/advisories',
    ACTIVITY: '/v1/akrites/activity',
    STEWARDSHIPS_OPEN: '/v1/akrites/stewardships/open',
    STEWARDSHIP_ASSIGN: (id: number) => `/v1/akrites/stewardships/${id}/assign`,
    STEWARDSHIP_ESCALATE: (id: number) => `/v1/akrites/stewardships/${id}/escalate`,
    STEWARDSHIP_STATUS: (id: number) => `/v1/akrites/stewardships/${id}/status`,
  },
} as const;
