// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Hard ceiling (ms) on `ProjectService.getWriterSummary()` — `WriterGrantsService`'s single
 * bootstrap lookup (LFXV2-2857, #6419). Bounds the whole retried call, not a single attempt: it must
 * wrap `retryTransientHttpError()` in the pipe (not sit upstream of it), otherwise each retry
 * resubscribes through a fresh timeout window instead of sharing this one. Without this bound, a
 * hung request never settles, so `WriterGrantsService.summaryResolved` would stay `false` for the
 * session; with it, a timeout fails closed to `lookupFailed` and the menu offers a retry. Generous
 * relative to the endpoint's typical latency (a cache hit, or a ROOT check plus the caller's direct
 * grants and a capped number of inherited checks).
 */
export const WRITER_SUMMARY_TIMEOUT_MS = 10000;

/**
 * How long (ms) the server caches a user's complete writer summary (#6419). A grant added or
 * revoked in that window can take up to this long to change which lenses appear; server-side route
 * guards are unaffected because they check access on every request.
 */
export const WRITER_SUMMARY_CACHE_TTL_MS = 300_000;

/** Interval (ms) at which expired entries are swept from the server's writer-summary cache (#6419). */
export const WRITER_SUMMARY_CACHE_SWEEP_MS = 60_000;

/**
 * Most writer-held direct grants whose children the server reads when resolving inherited writer
 * access (#6419) — bounds the child-listing queries per lookup. Parents are read one at a time, and the
 * walk stops once the missing grant is found or `WRITER_SUMMARY_MAX_CHILD_CHECKS` is spent. Each listing
 * is itself permission-filtered by the query service, so it is part of the lookup's cost.
 */
export const WRITER_SUMMARY_MAX_EXPANSION_PARENTS = 10;

/** Page size of each child-project listing read during inherited-writer expansion (#6419). */
export const WRITER_SUMMARY_CHILD_PAGE_SIZE = 50;

/**
 * Most child projects access-checked during inherited-writer expansion (#6419), shared across the
 * parents' strict batches — caps the `writer_guard` checks that step can add to a lookup.
 */
export const WRITER_SUMMARY_MAX_CHILD_CHECKS = 25;

/**
 * Route `data` key that defers `WriterGrantsService`'s lookup (#6418, epic #6417). A route whose
 * `data[DEFER_WRITER_GRANTS_ROUTE_DATA_KEY] === true` (at any level of the active route tree) does
 * not start the writer-summary lookup; it starts on the first `NavigationEnd` that lands on an
 * unflagged route. Only set on pages that never read the grants (the top-level meeting join and
 * meeting not-found pages).
 */
export const DEFER_WRITER_GRANTS_ROUTE_DATA_KEY = 'deferWriterGrants';
