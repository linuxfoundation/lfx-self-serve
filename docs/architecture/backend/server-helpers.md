<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Server Helpers

## Overview

Server helpers are pure utility functions located in `apps/lfx-one/src/server/helpers/`. They provide reusable logic for validation, pagination, error handling, and security across controllers and services.

All helpers follow consistent patterns: stateless functions, request parameter for logging correlation, generic types for reusability, and integration with the `logger` service singleton.

## Helper Categories

The helpers directory contains files organized by responsibility:

| File                                         | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-gateway.helper.ts`                      | API Gateway base URL resolution (`getApiGatewayBaseUrl`, `getUserServiceBaseUrl`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `error-serializer.ts`                        | Pino error serializer configuration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `formation-mapper.helper.ts`                 | Maps upstream `lfx-v2-formation-service` shapes (checklist, items) onto the BFF's `@lfx-one/shared` formation types — `sub_stage` normalization (GH-2366, GH-2328) instead lives in `packages/shared/src/utils/formation.utils.ts`'s `normalizeFormationSubStage`, called from both `formation.service.ts` (queue rows and, since GH-1956, the Me-lens formation-aggregate rows) and this file's `mapUpstreamFormationChecklist` (checklist reads, sourced from the project record's `stage` since the upstream checklist payload carries no stage field of its own); `getFormationQueueStageDisplay` is a separate render-side helper used by both `formations-table.component.ts` and `decorateMyFormation` in `packages/shared/src/utils/formation-me.utils.ts`, the My Formations page's row builder (GH-1956, #2753). This file also owns `deriveItemAction`/`resolveActionHref` (item-key/status-source-derived action affordance and template-link resolution) for the checklist read; the Me-lens `formation_item` rows carry neither since #2732, because the pending-action row's one control navigates to the checklist. |
| `http-status.helper.ts`                      | HTTP status code to message/code mappings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `ics.helper.ts`                              | iCalendar (`.ics`) generation for meeting invites                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `meeting.helper.ts`                          | Meeting invitation checks with M2M tokens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `mentorship-api.helper.ts`                   | `proxyMentorshipRequest` calls the mentorship service with the caller's own token, first refreshing the caller's record with `PUT /me` once per login (claimed in Valkey, see [Mentorship Mentor BFF](./mentorship-mentor.md)) and, on a not-provisioned 401, provisioning with `PUT /me` and retrying once (both skipped while impersonating), with optional `ApiRequestOptions` (such as a file upload's longer timeout) on the request and its retry; `listAllMentorshipPages` reads an upstream list to the end, at a smaller page size when the route takes one (see [Mentorship Mentor BFF](./mentorship-mentor.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `mentorship-mentee-profile-update.helper.ts` | Validates the mentee profile update body and maps it onto the upstream `PATCH /me/profiles/mentee` shape, layering each JSON column over the stored row so unmodelled keys survive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `mentorship-mentee-register.helper.ts`       | Parses the mentee registration body and maps it onto the upstream mentee profile shape (see [Mentorship Mentee Registration](./mentorship-mentee-registration.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `mentorship-mentor-register.helper.ts`       | Parses the mentor registration body and maps it onto the upstream mentor profile shape (see [Mentorship Mentor BFF](./mentorship-mentor.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `mentorship-mentor-request.helper.ts`        | Maps an upstream program to the mentor picker's `{ id, name }`, and the caller's mentor `program_members` rows to request rows, folding each status and dropping invitations (see [Program requests](./mentorship-mentor.md#program-requests))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `mentorship-mentor-profile.helper.ts`        | Maps the caller's mentor profile row to the profile page fields, and their public mentor detail to the Mentoring History rows (see [Profile and Mentoring History](./mentorship-mentor.md#profile-and-mentoring-history))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `mentorship-mentor-profile-update.helper.ts` | Validates the mentor profile update body and maps it onto the upstream `PATCH /me/profiles/mentor` shape, layering the skills over the stored `skill_set` so unmodelled keys survive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `mentorship-mentor-program.helper.ts`        | Chooses the term and group of each My Programs card, sorts a term's applications and tasks into mentees, applicants and tasks to review, maps and orders the cards (see [My Programs](./mentorship-mentor.md#my-programs))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `mentorship-mentor-term.helper.ts`           | Chooses the one term a mentor's program is shown by in the Mentoring History: the latest started open term, else the latest closed one; says whether a term is open and has started                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `mentorship-profile-columns.helper.ts`       | Narrows the free-form upstream profile JSON columns (`asRecord`, `asString`, `asStringArray`); shared by the mentee and mentor profile mappers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `poll-endpoint.helper.ts`                    | Generic retry/polling with callback injection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `query-service.helper.ts`                    | Cursor-based pagination with automatic page following, capped at `QUERY_SERVICE_MAX_PAGES` with a repeated-token guard; `isUnsatisfiableFilterError` recognises the documented query-service 400 for an absent indexed dimension so callers can handle an empty result or zero count (#6184)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `root-project.helper.ts`                     | TTL-cached ROOT-project uid resolution and `parent_uid` collapse for top-level projects                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `settle-in-batches.helper.ts`                | `settleInBatches` — sequential `Promise.allSettled` batches for bounded, best-effort per-item fan-out (e.g. one user-metadata lookup per listed person on the formation people card, #2724); never throws, one positional settled result per item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `survey-response.helper.ts`                  | `fetchCurrentUserSurveyResponses` — identity-resolved (email/username `filters_or`) unanswered `survey_response` reads from the query service; the single source behind survey pending actions (GH-2987), matched the same way as My Surveys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `url-validation.ts`                          | URL and cookie domain validation with allowlists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `validation.helper.ts`                       | TypeScript type guard validators for request parameters, plus query-param parsers: `getStringQueryParam`, and `clampInteger` / `parseOffsetPagination` for the interpolated `LIMIT`/`OFFSET` of Snowflake reads                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `vote-response.helper.ts`                    | `fetchCurrentUserVoteResponses` — shared email/username identity-scoped reads with ownership rechecks and pagination for My Votes, Pending Actions, and post-cast confirmation. Confirmation filters by the submitted response UID and requires that exact row to be `responded`; index failures still warn and proceed after an accepted ballot. `getParentVoteId` shares `vote_uid` / legacy `poll_id` parent keying across participation views.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `vote-write-access.helper.ts`                | `assertVoteWrite` — `vote#writer` gate (strict access check: 403 `FORBIDDEN` when denied, 503 `ACCESS_CHECK_UNAVAILABLE` when the lookup fails) for vote-manager routes that would otherwise proxy through, e.g. the reminder-recipients read and the voter-list read (`GET /votes/:uid/voters`), whose `vote_response` rows every vote auditor can read. `hasVoteWrite` is the boolean variant (same strict check and 503), used by `GET /votes/:uid/results` to apply the non-writer gate: ended votes the caller was invited to and not removed from only, with comments as text only (#4330)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Social Listening Read Parameters

`social-listening-params.helper.ts` validates the JSON bodies for Social Listening feed and count reads before values reach Snowflake. Feed `page_token` values are capped at 4,096 characters before base64url decoding, and decoded cursor keys share the 200-character mention-ID input ceiling. Oversized tokens or keys return a structured 400 validation error for `page_token`. Valid keys remain opaque and unchanged, including whitespace and punctuation; timestamp validation and null-timestamp pagination are preserved.

### Org Lens Events Filters

`org-events-filters.helper.ts` is the one reader of the Org Lens Events filters (`participation`, `eventScope`, `foundation`, `range`; lfx-self-serve#4598) for the Events page (`/lens/events`, `/events/summary`, `/events/foundations`, the per-event attendees drawer), People → Event Attendees and the Overview Events cards. Events count Employee match only: the helper has no attribution filter, and a legacy `?attribution=` is ignored and never reaches SQL. A missing param is its default (`all` for `participation`, which counts people who registered or attended; on the Upcoming tab `effectiveOrgEventsParticipation` serves `registered`); an unknown value is a 400 before any SQL is built. dbt computes every count, so the BFF selects named columns and applies WHERE / ORDER BY / LIMIT only. A family roll-up key (`family-{topAccountId}`) on the Events endpoints reads the per-account rows of the organizations `resolveOrgLensRollUp` serves (`ACCOUNT_ID IN (…)`). The summary and the event list narrow to `?company=`, which must be one of them; `/events/foundations` always offers the foundations of every organization served. The event list has one row per (event, organization): each organization's own row of `ORG_EVENTS`, with its own attendee, speaker and sponsor figures, and the status and Show filters match that row. It sorts by the event's own columns, then by organization name within an event; the Organization column is not sortable. The summary counts those rows, so each card equals its list total and two organizations at one event count as two. A roll-up attendees or speakers drawer must name one served organization in `?company=` (400 otherwise) and is that organization's single-organization drawer: the same read as that organization's own page, with no merging across organizations. The page asks for the clicked row's organization. A family of one equals that organization's own figures. Every family cache key carries the organizations served. The helper derives identifiers from the typed value (`<ALL|REGISTERED|ATTENDED>_COUNT_VERIFIED`, `HAS_FOOTPRINT_VERIFIED`, `IS_COUNTED_<ALL|REGISTERED|ATTENDED>_VERIFIED` on `ORG_EVENT_PARTICIPATION` for attendees, `IS_COUNTED_SPEAKER_VERIFIED` for the People row Speaker flag, and the inline `DATEADD` window); the suffix is one shared constant (`ORG_EVENTS_COUNTED_COLUMN_SUFFIX`, `VERIFIED`) and never interpolates user input; foundation ids are bound.

Cache keys carry only the filters that select rows (the picked participation, scope, foundation, and the range where it applies; the Upcoming tab ignores range) and are versioned; reads that carry a name or title (the attendee and speaker drawers, People rows) are cached for 15 minutes (`ORG_LENS_NAMED_TTL_SECONDS`), the rest for 1 hour. People → Event Attendees (`people-event-attendees:v7`) and the per-event attendees drawer (`event-attendees:v7`) list everyone Employee match credits to the organization for the picked participation, by the name dbt sets for every participant and the title it sets only for roster employees (lfx-self-serve#5158); they read no `IS_LISTABLE` predicate and no listed count (dbt keeps `IS_LISTABLE` and `LISTED_ATTENDEES_COUNT` only for the release before, and retires them after). The per-event speakers drawer lists the organization's accepted and submitted speakers for the event from `SILVER_FACT.EVENT_SPEAKERS` by the account they are credited to. In every list a name or title that holds an address is dropped (a neutral label stands in for a missing name). No email reaches any field in either drawer. The Overview Events cards (`org-involvement.service.ts`) always read the Employee match columns `ATTENDEES_ALL_VERIFIED`, `SPEAKERS_VERIFIED`, `TOTAL_ATTENDEES_ALL_VERIFIED` and `TOTAL_SPEAKERS_VERIFIED` of `ORG_EVENT_PARTICIPATION_MONTHLY` (cache key `events:v5`). The People → All Employees Event Attendees tile reads the same `ORG_EVENT_PARTICIPATION_SUMMARY` row as the Event Attendees tab at its defaults (`OrgPeopleEventAttendeesService.readSummary`, one cache entry), through `OrgLensPeopleController.readEventAttendeesTotal` (read in parallel with the roster) and `withEventAttendeesTotal` into `OrgAllEmployeesResponse.eventAttendeesTotal`; a failed read sends `null` and the tile shows a dash. The Non-LF project scope and the unranged roster read keep the listed-employee count.

A family roll-up key on People → All Employees (`/lens/people/all` and `/lens/people/former`, `OrgPeopleFamilyService`) reads each organization `resolveOrgLensRollUp` serves exactly as that organization's own page reads it, `ORG_PEOPLE_FAMILY_READ_CONCURRENCY` at a time, so the range, project scope, commit filters, Team members and Organization scope apply per organization from its own caches. `?company=` must name one of them (400 otherwise) and narrows every row and figure to it. Each row carries its `organization` and rows are never merged: a person at two organizations has a row in each. The person cards count distinct `personKey` values over the served rows (`orgAllEmployeeCountKey`; a live-only row keyed by an address stays per organization), and the Event Attendees tile counts distinct `CROSS_ACCOUNT_PARTICIPANT_REF` over the served organizations' `ORG_EVENT_PARTICIPATION` rows (`readFamilyAttendeesCount`, whose cache key carries the organizations served). A failed organization read, or a live roster served without its stored rows, fails the whole read. The response carries `organizations` and `rollUp` (whether the family set is complete, and how many organizations were left out); the former-employee read keys its off-roster usernames by organization (`unclassifiedUsernamesByAccount`). No family response is cached. Every other People read rejects a roll-up key, so person detail and company-email lookups take the row's own organization.

### Company Lens Family Roll-up Reads

The `/lens` read gate (`requireOrgLensAccess`) admits a family roll-up key (`family-{topAccountId}`) on `GET` and `HEAD` only, after `resolveOrgLensRollUp` resolves the companies the caller may read in that family, and then hands the request to its handler. Each handler decides for itself: a family read resolves the roll-up again (memoized per request) and reads only the companies it serves; every other lens read refuses the key with a 400 from `assertOrgUid` before any upstream call, and `/lens/read-check` answers the gate's own 204. The Events and People family reads are described above; the rest follow the same rules. `?company=` narrows a family read to one served company and is a 400 when it names any other. Projects, Code Contributions, Training, People and the Overview rows also refuse an empty or repeated value with a 400 (`getStrictStringQueryParam`) rather than widen to the whole family; Memberships and Events read it with `getStringQueryParam`, so an empty or repeated value reads the whole family. Rows are never merged: each row carries its `organization`, and a record at two companies has a row at each. The main read of each page (the Memberships lists, Projects, Code Contributions, Training stats and the Overview rows) carries `organizations` (every served company, whatever `?company=` picks) and `rollUp` (whether the family set is complete, and how many companies were left out), and every family read is sent `Cache-Control: no-store`. `orgs.route.family-roll-up.spec.ts` sweeps every lens `GET` on the router and fails when one neither resolves the roll-up nor answers 400; `analytics.route.spec.ts` does the same for the company rows of `/api/analytics`.

**Memberships** (`/lens/memberships/active`, `/lens/memberships/expired`). Active reads the family's rows of `ORG_LENS_MEMBERSHIPS_SUMMARY` and Expired the family's rows of `ORG_LENS_EXPIRED_MEMBERSHIPS` (`fetchFamilyExpiredMembershipRows`), both by `FAMILY_ACCOUNT_ID` (the roll-up's root account), and both drop any company the roll-up does not serve. Expired consults the summary only to fill `activeSiblings`. Active has one row per (foundation, company), ordered by foundation name, then account id. Its summary (`familyMembershipsSummary`) counts the rows left after the company, search, tier and renewal filters, so each card agrees with the table: **Active Memberships** is the row count, so two companies in one foundation count as two; **Memberships Renewing Within 90 Days** counts those rows with `IS_RENEWING_WITHIN_90_DAYS`; governance roles count the distinct `GOVERNANCE_SEAT_KEYS`. Expired has one row per company and foundation, also when another served company is still active there; `activeSiblings` names those companies. Discover, membership detail and the membership drawers refuse a roll-up key. Cache keys `memberships-active-family:v3` and `memberships-expired-family:v3`, under the roll-up key: the entry holds the whole family, and the served set is applied after the read.

**Projects** (`/lens/projects`). Reads up to `DEFAULT_ALL_ACTIVITIES_PROJECT_LIMIT` of each served company's own projects (ranked per `ACCOUNT_ID`), one row per (project, company), each with that company's own contributors and maintainers. Organization scope applies per company (`readOrgLensFamilyOrgScopes`). `?slugs=` is a 400, since slugs pick one company's workspace. The response carries no summary. Workspaces, search and project detail refuse a roll-up key. Cache key `projects-family:v1:{teamMembers}:family:{served companies}:insights:{companies read under Insights company}` (`orgLensAccountSetSignature`), under the roll-up key; a response read while the maintainer roles or the team-member flag were unavailable is served, never stored.

**Code Contributions** (`/lens/contributions`, `/lens/org-scope`). Organization scope applies per company. The Repositories tab has one row per (repository, company) and the Commits tab one per (commit, company); both can sort by company (`sort` / `commitSort` `company`, a 400 for a single company). In the KPIs, **Commits** counts each commit once across the served companies (`COUNT(DISTINCT commit_id)`), **Code contributions** adds up, since each activity is credited to exactly one company, and **Repositories** and **Projects with Activity** add up each company's own distinct count, so a repository two companies worked in counts twice. `/lens/org-scope` adds up the companies' `relatedOrgCount` and lists those with no LFX Insights organization (`organizationsWithoutInsightsOrg`). Cache key `contributions-family:v1:{query signature}:family:{served companies}:insights:{companies read under Insights company}`, under the roll-up key.

**Training & Certification** (`/lens/training/stats`, `/filter-options`, `/groups`, `/groups/employees`). Stats read the served companies' person-and-course pairs: person tiles count each person once across them (`PERSON_KEY`), course tiles each pair once, certified when any served company's pair is, and roster members adds up each company's count, since the roster has no person column. Filter options offer every value of every company in the roll-up, whatever `?company=` picks. Groups have one row per (group value, company), each counting that company's own pairs; `totals` count the whole tab once, so they can be less than the sum of the rows and still equal the tiles. The group drawer (`/groups/employees`) must name one served company in `?company=` (400 otherwise) and is that company's own drawer. Cache keys are `{sub-resource}:family:{sorted served account ids}` under the roll-up key (`familySource`), and `training-groups-family:v2:…` for groups.

**Overview** (`/api/analytics/org-foundation-coverage`, `/org-involvement-contributors-monthly`, `/org-involvement-maintainers-monthly`, `/org-involvement-event-attendance-monthly`, with `accountId=family-…`). On these four rows `overviewRollUpByAccountIdParam` runs right after the CDP resolver: it resolves the roll-up, checks `?company=`, and hands the request to the family handler, so the single-company account check never sees a family key. An Overview row without a family handler answers 400 (`This figure is not available for a family roll-up`), and the other company rows of `/api/analytics` refuse a family `accountId` at `ORG_ACCOUNT_ID_PATTERN`. Each foundation counts once across the served companies, and a person who works for, or is credited to, two of them counts once. Cache keys `coverage-family:v1`, `contributors-family:v1`, `maintainer-roles-family:v1` and `events-family:v1`, each followed by a digest of the served companies (`OrgInvolvementService.digest`). The Education cards read the Training family stats above. The Foundations and Projects section is not combined: it calls `/lens/foundations-and-projects` once per served company with that company's own id, and that read refuses a roll-up key.

## Common Patterns

### Request Parameter for Logging

Most helpers accept `req: Request` as their first parameter for logging correlation:

```typescript
async function helper(req: Request, entityId: string): Promise<Result> {
  logger.debug(req, 'operation_name', 'Processing entity', { entity_id: entityId });
  // ...
}
```

Infrastructure helpers that run outside request context accept `req: Request | undefined`:

```typescript
async function helper(req: Request | undefined, operation: string): Promise<boolean> {
  logger.debug(req, operation, 'Starting operation');
  // ...
}
```

Security utilities that should not log sensitive data omit the request parameter entirely.

### Callback Injection

Helpers accept functions as parameters to stay decoupled from specific services:

```typescript
export async function fetchAllQueryResources<T>(req: Request, fetchPage: (pageToken?: string) => Promise<QueryServiceResponse<T>>): Promise<T[]> {
  // Helper handles pagination logic
  // Caller provides the actual API call
}
```

The caller provides the implementation:

```typescript
const data = await fetchAllQueryResources<Meeting>(req, (pageToken) =>
  this.microserviceProxy.proxyRequest(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
    type: 'v1_meeting',
    page_size: 100,
    ...(pageToken && { page_token: pageToken }),
  })
);
```

### Options Object Pattern

For functions with multiple optional parameters, use an options interface:

```typescript
export interface PollEndpointContext {
  /** Remaining wall-clock budget in ms — set only when `maxDurationMs` is; pass it as the per-request timeout of any upstream call inside `pollFn`. */
  remainingMs?: number;
}

export interface PollEndpointOptions {
  req: Request | undefined;
  operation: string;
  pollFn: (ctx: PollEndpointContext) => Promise<boolean>;
  maxRetries?: number;
  retryDelayMs?: number;
  /** Wall-clock budget in ms covering request duration plus delays — latency-sensitive callers must set this; omit for attempt-count-only bounding. */
  maxDurationMs?: number;
  metadata?: Record<string, unknown>;
}

export async function pollEndpoint(options: PollEndpointOptions): Promise<boolean> {
  const { req, operation, pollFn, maxRetries = 5, retryDelayMs = 2000, maxDurationMs, metadata = {} } = options;
  // ...
}
```

### Generic Type Parameters

Helpers use TypeScript generics to work with any data type:

```typescript
export async function fetchAllQueryResources<T>(req: Request, fetchPage: (pageToken?: string) => Promise<QueryServiceResponse<T>>): Promise<T[]>;
```

### Type Guard Functions

Validation helpers return TypeScript type predicates that narrow types in the calling code:

```typescript
export function validateUidParameter(uid: string | undefined, req: Request, next: NextFunction, options: ValidationOptions): uid is string {
  if (!uid || uid.trim() === '') {
    next(
      ServiceValidationError.forField('uid', 'UID is required', {
        /* ... */
      })
    );
    return false;
  }
  return true;
}
```

Usage in controllers:

```typescript
const startTime = logger.startOperation(req, 'get_entity', { uid });

if (!validateUidParameter(uid, req, next, { operation: 'get_entity', logStartTime: startTime })) {
  return; // TypeScript knows uid is undefined here
}

// TypeScript knows uid is string here
const entity = await service.getById(req, uid);
```

## Error Handling Patterns

### Fail-Safe Return

Security and URL helpers return `null` on any validation failure:

```typescript
export const validateAndSanitizeUrl = (url: string, allowedDomains?: string[]): string | null => {
  if (!url || typeof url !== 'string') return null;
  try {
    // Validation logic
    return parsedUrl.toString();
  } catch {
    return null;
  }
};
```

### Next Callback Propagation

Validation helpers pass errors to Express `next()` for centralized error handling:

```typescript
if (!isValid) {
  const error = ServiceValidationError.forField(fieldName, message, context);
  next(error);
  return false;
}
```

### Retry with Selective Error Classification

The query service helper retries only on 5xx server errors:

```typescript
function isRetryableError(error: unknown): boolean {
  if (error && typeof error === 'object') {
    const statusCode = (error as any).statusCode ?? (error as any).status;
    return typeof statusCode === 'number' && statusCode >= 500;
  }
  return false;
}
```

`isUnsatisfiableFilterError` uses `QUERY_SERVICE_UNSATISFIABLE_FILTER_PATTERN` to recognise the query service's documented "unsatisfiable filter" 400; this error is not retried, and callers decide whether to treat it as an empty result or zero count. The [upstream contract](https://github.com/linuxfoundation/lfx-v2-query-service/blob/c9c9cd0e25fbe762362473c9e0fcb054391dfba6/docs/query-service-contract.md#unsatisfiable-filters) guarantees that count requests receive this error only after the public and authorized private counts are both zero and a successful probe finds the dimension absent. Other errors retain their existing handling.

## Validation Helper Reference

The validation helper provides five type guard functions sharing a common interface:

```typescript
interface ValidationOptions {
  operation: string;
  service?: string;
  logStartTime?: number;
}
```

| Function                       | Validates                                         | Type Predicate      |
| ------------------------------ | ------------------------------------------------- | ------------------- |
| `validateUidParameter`         | Non-empty string UID                              | `uid is string`     |
| `validateItemKeyParameter`     | Formation `item_key` shape (lowercase snake_case) | `itemKey is string` |
| `validateRequiredParameter<T>` | Non-null/undefined/empty value                    | `value is T`        |
| `validateArrayParameter<T>`    | Non-empty array                                   | `array is T[]`      |
| `validateRequestBody<T>`       | Non-empty request body                            | `body is T`         |

All validators:

- Log the error if `logStartTime` is provided
- Create a `ServiceValidationError` with field-specific context
- Call `next(error)` for Express error handling
- Return `false` to signal invalid input

`getValidatedIsoDateQueryParam(req, name, operation)` validates optional date filters used by both events handlers.
It accepts `YYYY-MM-DD` and UTC timestamps (`YYYY-MM-DDTHH:mm:ssZ`, optionally with exactly three fractional digits),
checks calendar/time validity by UTC round-trip, and returns the accepted string unchanged for the SQL bind.
Absent, empty, and non-string query values return `undefined`, matching `getStringQueryParam` semantics. Invalid
strings throw a field-specific `ServiceValidationError` (400); controllers catch it and pass it to `next(error)`
before invoking the events service. The helper does not log. See [Snowflake conversion-error handling](./snowflake-integration.md#7-unrecognized-datetimestampnumeric-value)
for the circuit-breaker defense in depth.

## Guidelines

- **Use `logger` service** — never import `serverLogger` directly
- **Keep helpers pure** — no shared mutable state. Narrow exception: `root-project.helper.ts`'s
  module-level TTL cache, keyed by slug, for a small fixed set of well-known project uids (the NATS
  `ROOT` sentinel and the `tlf` LF umbrella foundation) — there are only ever these few values per
  environment, losing an entry costs one extra NATS round-trip rather than any correctness, and a
  test reset hook (`resetRootProjectUidCacheForTests`) keeps specs isolated. Don't extend this
  exception to helpers caching per-request or per-entity data.
- **Accept `req` for correlation** — pass it through from controllers
- **Return defaults on error** — prefer graceful degradation over throwing
- **Use generics** — make helpers reusable across different data types
- **Document with JSDoc** — explain parameters and usage for each exported function
