// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgLensAffiliationVerdict, OrgRoleGrantSets, OrgRolePersona } from '../interfaces';

import { NAV_SEARCH_DEBOUNCE_MS } from './lens.constants';

/** Debounce for org-selector typeahead — kept in lockstep with the project-selector. */
export const ORG_SELECTOR_DEBOUNCE_MS = NAV_SEARCH_DEBOUNCE_MS;

/** Hard cap on the role-grants `page_size`; orgs beyond this fall to no-badge. */
export const ORG_ROLE_GRANTS_HARD_CAP = 500;

/** How many consecutive catalogue pages the BFF may skip when every row on them is already an assigned row. Bounds the upstream cost of the skip-ahead that keeps incremental load from stalling on a filtered-empty page. */
export const ORG_CATALOGUE_FILTERED_PAGE_SKIP_CAP = 5;

/** Minimum trimmed search length before the staff catalogue query runs; shorter terms still filter the caller's own assigned rows in memory. */
export const ORG_CATALOGUE_SEARCH_MIN_CHARS = 2;

/** Spec 022 (FR-017) — page-through cap per direct-granted parent when paginating cascading children. */
export const ORG_CASCADING_CHILDREN_PER_PARENT_HARD_CAP = 500;

/** Max concurrent query-service pagination loops when fetching cascading children, to avoid bursting hundreds of in-flight requests. */
export const ORG_CASCADING_CHILDREN_FETCH_CONCURRENCY = 8;

/** LFXV2-3029 — global ceiling on connected-component candidates per role-grants computation, across every direct grant's walk. `ORG_CASCADING_CHILDREN_PER_PARENT_HARD_CAP` bounds a single walk; without a bound spanning all of them, a caller with many direct grants in disjoint hierarchies multiplies the two caps into a six-figure authorizer fan-out. */
export const ORG_CONNECTED_COMPONENT_CANDIDATE_HARD_CAP = 2000;

/** #5901 — max companies in the parent chain a staff family lookup climbs to find the top account; a deeper chain fails the lookup instead of holding the request through more upstream calls. */
export const ORG_STAFF_FAMILY_CLIMB_HARD_CAP = 25;

/** LFXV2-3029 — max concurrent authorizer batches when classifying connected-component candidates. `checkAccessStrict` chunks internally but dispatches every chunk at once, so the pool has to be imposed by the caller. */
export const ORG_CANDIDATE_CLASSIFY_CONCURRENCY = 8;

/** Max concurrent per-account Snowflake reads when warming the Org Lens account-context cache, so a many-account bootstrap can't exhaust the Snowflake connection pool. */
export const ORG_LENS_ACCOUNT_CONTEXT_FETCH_CONCURRENCY = 8;

/** Max concurrent committee-uid chunk queries against the Snowflake pool when computing the groups-engagement-stats `active_members` rollup — same pool-exhaustion concern as `ORG_LENS_ACCOUNT_CONTEXT_FETCH_CONCURRENCY`, lower because each chunk query is wider (up to 100 committees) rather than single-account. */
export const GROUPS_ENGAGEMENT_CHUNK_CONCURRENCY = 3;

/**
 * #4225 — overall budget for the employer-affiliation lookup that enriches `GET /api/orgs/me/role-grants`.
 *
 * That lookup is optional — it only chooses which empty-state wording a grant-less caller sees — but
 * it rides a page-blocking request, so a slow CDP or Snowflake would hold the Org Lens page on its
 * skeleton for callers who have nothing to render anyway, including CLA-only callers whose page does
 * not use the verdict at all. On expiry the verdict is reported unknown, which is already the
 * fail-safe: the client falls back to the copy it shows today.
 *
 * Sized against `CDP_LOOKUP_TIMEOUT_MS` (3s), which bounds ONE CDP call; this budget covers the whole
 * chain — resolve, work-history, warehouse — so it is larger, while still well inside a page load.
 */
export const ORG_AFFILIATION_LOOKUP_TIMEOUT_MS = 5000;

/** #4225 — logger operation name for the employer-affiliation enrichment; it rides the role-grants call, so it shares that operation. */
export const ORG_AFFILIATION_OPERATION = 'get_org_role_grants';

/** #4225 — nothing established and the question was not answerable; the client keeps the copy it shows today. */
export const ORG_AFFILIATION_UNKNOWN: OrgLensAffiliationVerdict = { hasEmployer: false, employerIsMember: false, lookup: 'failed' };

/** #4225 — the caller has no ongoing employer on their work history. An answer, not an outage. */
export const ORG_AFFILIATION_NO_EMPLOYER: OrgLensAffiliationVerdict = { hasEmployer: false, employerIsMember: false, lookup: 'ok' };

/** #4225 — the employer is known but its membership is not; still `failed`, so the client keeps today's copy. */
export const ORG_AFFILIATION_EMPLOYER_MEMBERSHIP_UNKNOWN: OrgLensAffiliationVerdict = { hasEmployer: true, employerIsMember: false, lookup: 'failed' };

/** Short TTL for the per-username access-aware org-universe memo — keeps typeahead requests off query-service/NATS while staying fresh enough for grant changes. */
export const ORG_ACCESS_AWARE_CACHE_TTL_MS = 30 * 1000;

/** Spec 053 — TTL for a failed staff check (the transient result Retry targets): bounds Retry-driven recomputation during an authorizer outage without pinning recovery for the full `ORG_ACCESS_AWARE_CACHE_TTL_MS`. Degraded roll-ups keep the full TTL; Retry bypasses the cache read instead. */
export const ORG_ACCESS_AWARE_FAILED_STAFF_CHECK_CACHE_TTL_MS = 5 * 1000;

/** #4126 — the caller's organizations grouped by Salesforce family, which every family roll-up is built from. */
export const ORG_ROLL_UP_SET_PATH = '/api/orgs/me/roll-up-set';

export const ORG_ROLL_UP_SET_ANCHOR_PARAM = 'anchor';

/** Spec 053 — query flag the viewer's Retry sends on `GET /api/orgs/me/role-grants` so the BFF skips its cache read (still coalesced, still written). */
export const ORG_ROLE_GRANTS_REFRESH_PARAM = 'refresh';

/**
 * Client-side bound on `GET /api/orgs/me/role-grants` (Copilot, PR #4319).
 *
 * The response gates the whole Org Lens bootstrap: `loaded` drives `settled`, and the cache-bypassed
 * re-ask after a work-history edit additionally holds the page through `memberVerdictRefreshing`. A
 * request that stalls rather than fails therefore strands the caller on a skeleton with no Retry in
 * reach, since every control that could recover is inside a state the skeleton is covering. Expiry is
 * routed through the same `catchError` as any other failure, so it reports `lookupOutcome: 'failed'`
 * and renders `could-not-load` with its Retry — never a stale verdict released as if it were fresh.
 *
 * A judgement call, not a guarantee. It clears the employer-affiliation enrichment's own budget
 * (`ORG_AFFILIATION_LOOKUP_TIMEOUT_MS`, 5s), but the roster reads that run before it have no budget
 * that tight: each falls back to the API client's 30s default. A response that would have succeeded
 * after 15s is therefore cut off here and shown as `could-not-load`, and the caller's Retry asks
 * again. The figure has not been checked against the endpoint's measured p99.
 */
export const ORG_ROLE_GRANTS_LOOKUP_TIMEOUT_MS = 15000;

/** Spec 053 FR-011 — response header carrying the support reference of a failed staff check (the id logged by the computation that produced it; may repeat within the short cache window, unlike the per-request `X-Request-Id`). */
export const ORG_ROLE_GRANTS_CORRELATION_HEADER = 'X-Correlation-Id';
/**
 * LFXV2-3029 — authority-first precedence over a viewer's grants on one organization: direct
 * writer, inherited writer, direct auditor, inherited auditor. The one ordering both the selector's
 * persona badge (`resolveOrgRolePersona`) and the default-organization ranking read, so the two
 * cannot drift. The BFF's four arrays are already disjoint per this precedence, so at most one entry
 * matches a given uid — the order is defense-in-depth there, load-bearing when a list is ranked
 * into bands.
 */
export const ORG_ROLE_AUTHORITY_ORDER: readonly (readonly [OrgRolePersona, keyof OrgRoleGrantSets])[] = [
  ['direct-writer', 'writerSet'],
  ['inherited-writer', 'inheritedWriterSet'],
  ['direct-auditor', 'auditorSet'],
  ['inherited-auditor', 'inheritedAuditorSet'],
];
