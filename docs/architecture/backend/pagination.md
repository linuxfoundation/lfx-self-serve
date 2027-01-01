<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Cursor-Based Pagination

## Overview

The application uses cursor-based pagination (via `page_token`) rather than offset-based pagination. This approach provides consistent results when data changes between pages and scales better for large datasets.

## Query Service API Parameters

| Parameter       | Type       | Description                                                                                                                                                                                                                       |
| --------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page_token`    | `string`   | Opaque cursor from a previous response. Omit for the first page.                                                                                                                                                                  |
| `page_size`     | `number`   | Items per page (default: 50, range: 1–1000)                                                                                                                                                                                       |
| `name`          | `string`   | Typeahead search (multi_match with bool_prefix); the last term matches as a prefix                                                                                                                                                |
| `filters`       | `string[]` | Field filtering (`field:value`, auto-prefixed with `data.`)                                                                                                                                                                       |
| `tags`          | `string[]` | Exact tag matching, OR logic (any tag matches); combinable with `tags_all` in one request                                                                                                                                         |
| `tags_all`      | `string[]` | Exact tag matching, AND logic (every tag must match)                                                                                                                                                                              |
| `type`          | `string`   | Resource type filter                                                                                                                                                                                                              |
| `parent`        | `string`   | Parent resource filter                                                                                                                                                                                                            |
| `filter_grants` | `string`   | `direct` narrows to resources the caller holds a direct OpenFGA `user:` tuple on (no team usersets, no parent inheritance); requires `type`, and only for types that are FGA objects themselves (e.g. `project`, not `formation`) |
| `sort`          | `string`   | Sort order: `name_asc` (default), `name_desc`, `updated_asc`, `updated_desc`, `best_match`                                                                                                                                        |

> **Note**: Use `page_size` (not `limit`) for consistency with the query service API.

**Always pass `sort: 'best_match'` alongside `name`.** `sort` defaults to `name_asc`, and
OpenSearch discards relevance scoring whenever an explicit non-`_score` sort is present. A search
that omits `sort` therefore returns the alphabetically-first page of matches rather than the
closest ones, and the match the user is typing can land on any page. This matters most for
endpoints that truncate or cap their page scan, where upstream order decides what the user ever
sees.

Terms are OR-ed upstream today, so each added word matches _more_ documents rather than fewer.
[linuxfoundation/lfx-v2-query-service#70](https://github.com/linuxfoundation/lfx-v2-query-service/pull/70)
switches this to AND; update this note once it deploys. Relevance ordering is what keeps the
closest match on top either way, which is why `best_match` matters independently of that change.

## Backend Interfaces

```typescript
// Single page response from the query service
export interface QueryServiceResponse<T = unknown> {
  resources: QueryServiceItem<T>[];
  page_token?: string; // Present when more pages exist
}

export interface QueryServiceItem<T = unknown> {
  type: string;
  id: string;
  data: T;
}

// Response shape returned to the frontend
export interface PaginatedResponse<T> {
  data: T[];
  page_token?: string;
}
```

## Backend: Single-Page Fetch

Services that expose pagination to the frontend return `PaginatedResponse<T>`:

```typescript
public async getVotesUpstreamPage(
  req: Request,
  query: Record<string, unknown> = {}
): Promise<PaginatedResponse<Vote>> {
  const { resources, page_token } = await this.microserviceProxy.proxyRequest<
    QueryServiceResponse<IndexedVote>
  >(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', { ...query, type: 'vote' });

  const votes = resources.map((resource) => this.normalizeIndexedVote(req, resource.data));
  return { data: votes, page_token };
}
```

The `page_token` from the query service passes through unchanged.

> **Exception (GH-1558, #6568, #6939, #6781):** the route-mounted `VoteService.getVotes` (`GET /api/votes`) is _not_ a
> passthrough. It drains the full filtered set with `fetchAllQueryResources`, normalizes and filters
> it, sorts **before** slicing the requested page, and emits its own opaque `offset:<n>` page_token.
> The optional BFF-only `sort` accepts exactly one of `closing_soonest`, `closing_latest`,
> `recently_closed`, `created_newest`, `created_oldest`, or `lowest_turnout`; invalid values are rejected before
> upstream work and the key is never forwarded to the query service. A supplied key uses shared
> `compareVotesBySort`; `recently_closed` prefers `early_end_time` and trusts a past `end_time`
> against one `now` per request, so all comparisons within that request use the same cutoff.
> `lowest_turnout` (#6781) puts active votes with known counts against a positive electorate first, by exact response
> rate ascending (ties closing soonest), then every other vote in `closing_soonest` order. The BFF accepts it from any
> caller, since it only orders rows the caller can already see. In the redesigned Project and Foundation lists, Active and All offer
> it to project writers and writers of a group in the active scope. The previous project's writer grant does not carry over
> while the new project loads. This does not grant Create or Draft access.
> An older server's `400` on this key falls back to Closing soonest with an announcement, as `recently_closed` falls back to Closing latest.
> The response carries that cutoff as `sort_as_of` (epoch milliseconds). Dashboard and table
> overlays reuse it and preserve server order on untouched pages; a legacy response without
> a cutoff is not locally re-sorted under `recently_closed`. Closure fields must contain complete
> timezone-qualified timestamps; date-only and timezone-free values remain undated in this mode.
> The cutoff advances between page requests: an ended vote without `early_end_time` whose
> `end_time` passes between page loads can shift across `offset:` pages. Omitting `sort` preserves
> `compareVotesByRecency` (active first, then `creation_time` descending).
> Project/Foundation dashboards supply the selected sort and reapply it after optimistic carrier
> overlays, and the table reapplies it after its confirmed deadline-extension and close overlays,
> without changing indexed page membership or cursors. Missing recently-created rows
> remain first-page-only extras until convergence/expiry; they are not globally re-paginated.
> Personal/group tables sort their loaded feeds locally, not the entire potentially larger index.
> The single-page passthrough above (`getVotesUpstreamPage`) survives only for internal consumers
> that need the raw upstream cursor, like committee-activity's saturation walk.

### Management vote summaries, status-tab counts, and closing-only lists

`GET /api/votes/summary` accepts exactly one nonempty `parent=project:<uid>` and an optional
`group` committee name, repeated for up to `VOTE_GROUP_FILTER_MAX` names (#6781) with the same validation as
status-counts. Other keys and a repeated `parent` are rejected. Accepted Group names are trimmed and de-duplicated,
then `buildVoteGroupFilterClauses` scopes the caller-authorized indexed scan: one name sends `filters`
(`committee_name:<group>`), several send `filters_or`, the same clauses as a multi-group list.
The endpoint returns `{ active_votes, closing_soon, as_of, below_quorum_closing_soon, closing_soon_awaiting_votes,
closing_soon_unknown_counts, closing_soon_unmanaged, open_turnout, next_close_time, draft_votes,
recently_closed_votes }`. No invitation lookup or project enrichment is needed. Search, status, Voting Type, and pagination never affect these totals; foundation
scope is the selected foundation's project UID, not an expansion into descendants.

`below_quorum_closing_soon` (#6781) lists the open Majority votes with a quorum whose indexed turnout is below it and
whose `end_time` is less than `VOTE_DEADLINE_SOON_DAYS` (a rolling 72 hours) after `as_of`, overdue-but-open votes
included. Each entry is `{ uid, name, end_time, quorum_percentage, votes_needed, not_responded }`, closing soonest first.
The rule is the shared `isVoteBelowQuorumClosingSoon`, which the redesigned list also uses to turn rows amber, and
`votes_needed` is the detail page's `computeMajorityQuorumStatus` count. Only votes the caller can manage are listed:
one batched `addAccessToResources(req, candidates, 'vote')` writer check runs on the candidates of every named list
below (none when there are none), and a failed check counts as no access. Votes whose index rows lack a valid
whole-number `quorum_percentage` from 1 to 100 never appear; the redesigned row falls back to plain turnout. Index
rows can lack the field before voting-service v0.4.0 or until they are reindexed.

The redesigned list's next-step banner (#6223, #7445) reads seven more fields from the same scan. The Node-safe
`collectVoteSummaryAttention` collects four of them, `collectVoteSummaryFollowUps` collects `draft_votes` and
`recently_closed_votes`, and `closing_soon_unmanaged` comes from the writer check:

- `closing_soon_awaiting_votes` lists open votes of **every** voting type whose `end_time` is after `as_of` and less
  than `VOTE_DEADLINE_SOON_DAYS` after it (a passed deadline is excluded, because reminders are rejected then),
  with known counts against a positive electorate and fewer responses than invited voters. Each entry is
  `{ uid, name, end_time, end_time_timezone?, responses, invited, not_responded, votes_needed_for_quorum }`, closing
  soonest first; `votes_needed_for_quorum` is non-null only for a Majority vote with a quorum it has not reached.
  Its candidates join the below-quorum ones in the single writer check, so it too names only votes the caller manages.
- `closing_soon_unknown_counts` counts open votes in the same window whose participation counts are unknown (counting,
  unavailable, or a response count with no invited count). They may still miss voters, so the banner never says "all
  quiet" while it is above 0.
- `closing_soon_unmanaged` counts the closing-soon candidates the writer check dropped: votes in the window that still
  miss voters but that the caller cannot manage, so the banner cannot name them. A writer of one group can see other
  groups' votes, so the banner never says "all quiet" while this is above 0 either.
- `open_turnout` is `{ responses, invited }` summed over every open vote with known counts, and `next_close_time` is
  the earliest `end_time` after `as_of` among open votes (or `null`). These and the unknown and unmanaged tallies are
  anonymous aggregates over the caller-visible scope, so they are not writer-filtered.
- `draft_votes` (#7445) lists the drafts the caller manages as `{ uid, name, saved_at }`, oldest save first. `saved_at` is
  the draft's `last_modified_time`, else its `creation_time`, else `null` (sorted last).
- `recently_closed_votes` (#7445) lists the votes the caller manages that closed within `VOTE_RESULTS_READY_DAYS` (a rolling
  7 × 24 hours) before `as_of` as `{ uid, name, closed_at }`, newest first. `closed_at` is `voteActualClosureMs`, the Closed
  tab's own rule: the early close when there is one, else a passed `end_time`; a vote with neither is left out.

`buildVoteManagerNextStep` shows the first state that applies: closing soon, drafts, results ready, all quiet. Two guards
apply: while `closing_soon_unmanaged` is above 0 nothing after closing soon is shown, and while
`closing_soon_unknown_counts` is above 0 only all quiet is held back. Drafts need write access to the project in scope, like
the Drafts tab, so a writer of a group only goes on to results. A vote opened in this browser session
(`VoteService.openedVoteUids`) is never counted as a draft, even while the index still lists it as one. The page re-applies the
7-day window on its minute clock, and adds a vote closed on the page to the results before the index lists it, when it belongs
to the summary's project and Group.
While results show, the browser asks `GET /api/votes/outcomes` for the one or two named votes, once per summary read and set of
named votes (a vote closed on the page can change that set without a new summary), and never again for a final outcome. The heading
says results are ready only when there are at most two votes and each has a final outcome; until then, and with more votes, it says
they closed recently. A held vote reads "(results pending)"; an outcome that is loading, unavailable or failed leaves the vote
named without one.

The redesigned page requests the summary only for vote managers in scope (project writers or writers of a group in
scope, the same rule as the Lowest turnout sort), with its Group selection sent as repeated `group` params; other
Project and Foundation viewers make no summary request and see no banner. The flag-off page keeps its single-group
request for every viewer. While the manager banner can show, the page re-reads the summary silently every
`VOTE_NEXT_STEP_SUMMARY_REFRESH_MS` (5 minutes), so a vote that enters the closing-soon window while the page stays open
reaches the banner. After an extend on the page, the summary's `next_close_time` can still be the extended vote's old
deadline, and the summary does not say which vote it belongs to: the all-quiet banner leaves the time out until a summary
requested `VOTE_NEXT_STEP_EXTEND_SETTLE_MS` (10 seconds) after the extend lands, and the page re-reads it silently then.

`GET /api/votes?closing_soon=true` applies the shared active/deadline predicate to the complete
normalized set **before** sorting and slicing. This BFF-only flag accepts a single `true` or
`false` and is never forwarded upstream. True responses add `total_records` from the same
snapshot as the returned page; the dashboard skips the separate count request in this mode.
False/omitted flags preserve the ordinary response shape. Summary and list both require
`failOnPartial: true`, so a failed scan is unavailable, never a partial total.

`GET /api/votes/status-counts` returns `{ all, active, disabled, ended }` for the votes table's
status tabs (#3687). It accepts exactly one nonempty `parent=project:<uid>`, plus an optional
nonempty `name` search, one or more `group` committee names, an optional `poll_type` that
must be exactly one known `PollType` value (#6361), and an optional repeated `closed_vote_uid`. `group` may name up to
`VOTE_GROUP_FILTER_MAX` (20) distinct groups (#6971). Express (4.22.2+) parses repeated keys as an array of up to 1000
values, so the parser sets no useful limit and the BFF applies its own: each group adds a `filters_or` clause to the
upstream query-service URL, and the votes toolbar stops at the same number. An object-shaped `group` is a 400 rather than
scoping wrongly. `closed_vote_uid` may repeat up to `VOTE_STATUS_COUNT_TRACK_MAX` (20) times. These IDs only confirm that
just-closed votes have reached the index and never change the totals, and the dashboard skips the counts request while it
tracks more closes than that. When they are sent, the response also carries `indexed_statuses`, which maps each ID to its
normalized status, or `null` when the vote is absent from the scoped index rows or its status is unknown. Other keys,
repeated values of any other key, a blank or non-string `group`, more than 20 distinct groups and
unknown or differently cased voting types are rejected; accepted name/group values are trimmed and
duplicate groups collapse. Unlike the summary, search and Voting Type apply here, because each tab
count must equal its tab's list total. One caller-authorized scan (`failOnPartial: true`) forwards
`name` and the shared `buildVoteGroupFilterClauses` output upstream (one group:
`filters=committee_name:<group>`, byte-identical to the single-group request; two or more:
`filters_or=committee_name:<group>` per group, which the query service ORs together and ANDs with
the rest), applies the shared `matchesVotePollTypeFilter` locally, then
buckets rows with the shared `countVotesByStatus`. `all` counts every row, including statuses that are
unrecognized after normalization; those rows fall into no per-status bucket. Status, quick
filters, and pagination never affect these counts. A second scan runs only when `name` is set and a
`closed_vote_uid` is missing from the filtered rows: it drops `name`, keeps the parent, group and Voting Type scope,
and only fills in the missing `indexed_statuses`. If it fails, the whole request fails.

`GET /api/votes/outcomes` returns `{ outcomes: [{ uid, state, tag, tally }] }` for the closed rows
of the redesigned votes list (#6221; the rows that render these outcomes land in #7338). It accepts only `uid`, once or repeated, with 1 to
`VOTE_LIST_OUTCOMES_MAX` (50) ids matching
`/^[A-Za-z0-9_-]{1,128}$/`; duplicates collapse, every other key is a 400, and the response is
`Cache-Control: private, no-store`. One strict `vote#writer` access check covers every id; a failed
check is the results route's 503 `ACCESS_CHECK_UNAVAILABLE`. Each vote then goes through the exact
read and gate of `GET /api/votes/:uid/results` (`VoteService.readVoteResults`: writers read
directly, everyone else only an ended vote they were invited to and not removed from),
`VOTE_LIST_OUTCOMES_CONCURRENCY` (5) at a time through `settleWithConcurrency`, and the shared Node-safe
`buildVoteListOutcome` reduces the payload with the vote detail page's own builders, so comments and
raw tallies never leave the server. The list rows show only `tally`, never `tag` (#7338), so a single-question
Majority Yes/No tally without a winner leads with "No winner" or "Tied: Yes and No" before its counts
("No winner · 6 Yes · 4 No"). `state` is `final` (tag and tally set), `held` (pseudo-anonymous
results still held) or `unavailable` (not ended, refused by the gate, not read in time, or any other per-vote failure,
which is logged — 403/404 at DEBUG, the rest at WARN — without failing the batch); `held` and
`unavailable` carry null tag and tally. Entries follow request order.

An outcomes request has a fixed time budget (#7344). One deadline, `VOTE_LIST_OUTCOMES_BUDGET_MS` (10 s), covers the access
check and every read, and each vote gets at most `VOTE_LIST_OUTCOME_READ_BUDGET_MS` (5 s) of it. Both reach upstream calls as
`ApiRequestOptions.deadlineAt`, so a late call is aborted rather than left running. The pool starts the next vote as soon as one
finishes, so a slow vote does not hold up the others. Votes not read in time are `unavailable` in a normal 200; votes never
started are logged as one WARN with `skipped_count`. An access check that times out is the same 503
`ACCESS_CHECK_UNAVAILABLE`, because no vote may be read before access is known.

`VOTE_LIST_OUTCOMES_MAX` is the largest value of `VOTE_LIST_ROWS_PER_PAGE_OPTIONS`, the votes list's page sizes, so changing the
page sizes moves the cap with them and a full page always fits one request. While a release that raises the largest page size
rolls out, a new browser bundle can reach an old pod with the smaller cap and get a 400; those rows keep their turnout line
until the rollout finishes.

`GET /api/votes` and `GET /api/votes/count` narrow to several groups with the same clauses: one
repeated `filters_or=committee_name:<group>` per group, which the BFF already forwards upstream
verbatim, so a multi-group list total and its tab count come from the same query-service OR group.
Recognized `status:`/`poll_type:` clauses are still stripped from `filters` and matched locally.
Before any upstream call both endpoints require `filters_or` to be 1 to `VOTE_GROUP_FILTER_MAX` (20) distinct nonblank
`field:value` clauses; an object (bracketed keys such as `filters_or[a]=`), a non-string entry or a
blank field or value is a 400, never an `[object Object]` upstream term. Clauses are compared after trimming, so
duplicates count once and a 21st distinct clause is a 400. This matches the limit on `group` for the summary and
status-counts endpoints. Accepted clauses are forwarded as sent.

Any `filters=status:<x>` clause whose value normalizes to a known `PollStatus` (`active`,
`disabled`, `ended`) is evaluated locally with normalized status for both `GET /api/votes` and
`GET /api/votes/count`. Forwarding it as an exact upstream term would exclude legacy mixed-case
votes that the summary and status-tab counts include. The BFF removes only that clause, keeps
other filters/search/scope upstream, and applies normalized status matching to the complete
authorized scan. Status-filtered counts therefore drain pages rather than using the upstream
exact-value count; they ignore list pagination and reject incomplete scans. Count queries
without a recognized status clause, and the internal upstream-cursor passthrough, retain their
existing behavior. Recognized indexed statuses are canonicalized in returned rows so
status-dependent actions agree with the normalized predicates; unrecognized values are
preserved.

A `filters=poll_type:<x>` clause whose nonblank value normalizes (trim, lowercase) to a known
`PollType` follows the same pattern (#6361): the BFF removes only that clause, drains the
caller-authorized scan, and matches with the shared `normalizeVotePollType`, which reads a missing,
null or blank stored `poll_type` as `generic` (Plurality). An exact upstream term would drop those
legacy rows. Unknown stored methods match no specific type and remain only in unfiltered lists.
`GET /api/votes/count` drains for a recognized type clause even without a status clause, and
status and type clauses combine. Blank or unknown `poll_type:` clauses stay ordinary upstream
terms. Stored methods are never rewritten.

Returned vote-list rows are batch-decorated with effective `vote#writer` access, including committee-derived grants. Only the returned slice is checked; failed access checks default to `writer: false`. The reminder menu uses this per-row field, not the active project's writer flag. The reminder API independently enforces a strict writer check before reading voter identities.

Reminder recipient reads validate the current poll's active status and deadline, then drain `vote_response` rows matching either `vote_uid` or legacy `poll_id` with `failOnPartial: true`. Rows must match the canonical parent, still be awaiting an uncast response, and not be removed; recipient UIDs are deduplicated before the identity-only projection. A send repeats this check and rejects the entire selection if any recipient is no longer eligible. `409 VOTE_REMINDER_INACTIVE` identifies an inactive poll; `409 VOTE_REMINDER_SELECTION_STALE` means no reminders were queued and the selection must be reloaded. The index is eventually consistent, so this recheck is not an atomic exclusion of ballots submitted concurrently with queuing.

Closing means `now < end_time <= now + 7 × 24 hours`. Active totals still include indexed-active
votes whose deadlines are past or invalid. The summary's RFC3339 `as_of` describes its snapshot;
list pagination takes a fresh snapshot, so counts can legitimately differ at a deadline.
Existing cursor recovery handles shrinking sets. Refresh/re-entry reloads totals and rows,
but cannot promise immediate convergence of the search index after mutations.

### Personal vote-feed completeness

`GET /api/votes/my-votes` preserves its array response by default for already-open browser
clients. New clients request `include_status=true` to receive `{ votes, complete }`, following
the personal-newsletter feed's opt-in convention. Only the exact single string `true` opts in.
Invitation enumeration retains successfully fetched pages when a later page exhausts retries,
but marks the feed incomplete.
An incomplete response scan keeps positive submitted-ballot evidence, but leaves awaiting-only
responses unknown: an unread page may contain a submitted duplicate. This keeps those rows out
of Not Voted and prevents offering Vote until a complete scan confirms the awaiting state.
Response-scan completeness is tracked separately from subsequent vote-detail failures.
Per-vote detail reads that explicitly return upstream 403/404 are skipped as not visible to the
caller without marking the feed incomplete; exact counts describe the remaining readable votes.
Other failed or empty required vote-detail reads still mark it incomplete while keeping usable
votes. A first-page failure still fails the request. Optional project metadata does not prove
invitation or vote-detail completeness.

Each RESPONDED vote can also carry `response_submitted_at` (#6220): the latest parseable
`vote_creation_time` across the viewer's own current, identity-checked submitted rows. This is
the latest known indexed ballot time, not an independently verified guarantee of the latest
ballot edit: that depends on ITX updating the timestamp and the index reflecting the change.
It is left out after an incomplete response scan, because an unread page may hold a later time,
when no submitted row has a time, and in Admin Mode, which never exposes submission times.
Pseudo-anonymous votes still return it, because it is the viewer's own data.

A vote also carries `response_can_change: true` (#7280) when the viewer's submitted ballot is
confirmed as still changeable: they have a current submitted row with its own id, every such row has a
`vote_status` of exactly `responded`, and the live vote has `allow_vote_change: true`, an active status and an `end_time`
still ahead. It is absent, never `false`, when the ballot is locked or any of that is unknown, after
an incomplete response scan and in Admin Mode; an upstream value is never forwarded. It comes from
the response rows and vote details this endpoint already reads, so it adds no upstream request. It
does not check live committee membership: until a committee removal reaches the index, the list can
still offer the change. The ballot drawer therefore stays the final check, reading the viewer's own
ballot and ITX's `can_change_vote` before it unlocks anything.

The Me-lens status tabs show unavailable counts unless `complete` is explicitly true; a
partial feed with no usable rows is not a confirmed zero. Filtering or switching status tabs
does not change completeness. Refresh fetches a new feed and restores counts on complete success.
The frontend also accepts legacy array responses, retaining their rows with unknown completeness
and withholding exact tab totals.

## Backend: Complete Fetch (All Pages)

When the server needs all records (e.g., meeting registrants for invitation checks), use the `fetchAllQueryResources` helper:

```typescript
import { fetchAllQueryResources } from '../helpers/query-service.helper';

const registrants = await fetchAllQueryResources<MeetingRegistrant>(req, (pageToken) =>
  this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
    type: 'v1_meeting_registrant',
    tags: `meeting_id:${meetingUid}`,
    page_size: 100,
    ...(pageToken && { page_token: pageToken }),
  })
);
```

The helper:

- Follows `page_token` automatically, up to `QUERY_SERVICE_MAX_PAGES` (100) pages, and stops early when upstream hands back a `page_token` it already requested. This bounds token chains that could otherwise keep accumulating rows and exhaust the SSR heap (#4964); the original preview crash trigger was not reproduced locally
- Treats either stop like a failed later page: strict (`failOnPartial: true`) callers get a 502 `MicroserviceError` with code `QUERY_SERVICE_PAGINATION_LIMIT`, others get the rows fetched so far, an `onPartial()` call and a `warning` log carrying `reason` (`max_pages` or `repeated_page_token`), `page` and `accumulated_count`
- Counts pages, not rows: the query service's default page size of 50 allows up to 5,000 rows, while an explicit `page_size: QUERY_SERVICE_MAX_PAGE_SIZE` (1,000) allows up to 100,000 rows. A continuation token after page 100 triggers the stop even for a legitimate large dataset; a terminal page at the cap succeeds. Strict callers must handle the error, and best-effort callers must not treat a partial prefix as a complete result
- Accumulates results into a single array
- Retries on 5xx errors (up to 2 retries with 100ms delay)
- Logs pagination progress at DEBUG level

See [Server Helpers](./server-helpers.md) for more details on the helper implementation.

### CSV member-import snapshots

The existing committee member and invitation list endpoints accept the BFF-only
`require_complete=true` flag. Only the exact single string `true` enables strict
pagination (`failOnPartial: true`); the flag is consumed in the committee service
and never forwarded to the upstream query service. Ordinary list reads retain
their existing partial-result behavior, and internal strict member callers cannot
be downgraded by the flag.

The Members-tab CSV import requests strict member and invitation snapshots. The
Edit Group member manager requires a strict roster load, reconciles locally staged
member changes onto that complete roster, and requests a strict invitation snapshot
before opening its collect-only preview. If any requested page still fails after
the helper's retry policy, the request fails and the existing member-load or import
error guard blocks the preview. This guarantees successful pagination, not immediate
search-index consistency or an atomic snapshot across requests.

### Complete rosters and membership context

The meeting committee manager also requests `require_complete=true`: its existing
error/retry gate withholds both roster emissions and resolved-group coverage when
pagination fails or stops early, preventing reconciliation from deleting saved guests
that were merely absent from a partial response. The legacy registrants manager forwards
that coverage to the meeting page, which blocks both Update Meeting and invitation-only
submission until the selected rosters resolve. Selection changes immediately invalidate
previous coverage; a successful retry re-enables submission.
The coverage contract also invalidates a pending member fetch explicitly. The v2 composer records
the normalized group/filter selection alongside the covered UIDs, so a voting-status edit cannot
reuse a saved roster after a failed fetch. Identical group/filter writes, label updates, and
reordering do not invalidate already resolved coverage; actual selection changes do, including
a return to an earlier selection. Saved unchanged selections remain usable for unrelated edits
without mounting the Guests picker.

`MeetingService.getPastMeetingParticipants` and `getPastMeetingHosts` fix `page_size` at 1,000 too (#6979), so a past
meeting's count walk, Participants list and Reconcile reads take one request for up to 1,000 records, and a
strict read fails only above 100,000 raw records instead of 5,000.

`CommitteeService.getCommitteeMembers` fixes `page_size` at the supported maximum of 1,000
for its all-pages drains, rather than accepting a caller's page size or falling back to 50.
Strict scans still fail at the shared 100-page bound. The meeting picker identifies pagination-limit
errors and explains Retry or removing an editable group selection; a locked context requires
cancelling and contacting support rather than saving incomplete invitations.

The group Members tab requests strict completeness as well. Failed reads retain a persistent
error/Retry state, withhold the roster count, and block Add Member and Import Members until a
complete read succeeds. A successful empty roster is distinct from a failed load. Roster visibility
rules and the separate invite-only flow for callers without roster access remain unchanged.

`OrgMembershipResolverService` uses `failOnPartial: true` before resolving or caching
a membership context, so key-contact writes cannot select a membership from a partial
scan. Its `org-membership:v2` cache namespace excludes partial arrays produced by older
pods during rollout; those legacy entries expire under their existing TTL.

`MailingListService.getMembers` likewise requires complete pagination and explicitly uses
`QUERY_SERVICE_MAX_PAGE_SIZE` (1,000), avoiding the upstream 50-row default. Failures
reach a persistent error message and Retry action instead of an empty-list message or a
searchable prefix with a misleading total. The 100-page cap remains: a continuing scan
after 100,000 raw records still fails, and access filtering can reduce the visible roster
below that bound. These reads do not introduce user-facing cursor pagination.

### Bound multi-request dashboard sources

For a paginated source that also performs authorization and enrichment, a timeout per HTTP request is not a timeout for the entire source. Pass the same `ApiRequestOptions.deadlineAt` (absolute epoch milliseconds) to every standard JSON proxy request and strict access check. `ApiClientService` uses the smaller of the per-request timeout and the remaining deadline, aborts an in-flight transfer when that budget expires, and rejects before dispatch when no budget remains. Pagination retry delays can briefly extend source completion beyond the transport deadline, but cannot dispatch another expired request.

`CommitteeService.getManagedPendingApplications` shares a five-second deadline across discovery pages, writer checks, live reads, and committee-name enrichment. Writer checks run sequentially in batches of at most 100. Groups that pass are then narrowed to those whose own `settings.writers` roster lists the caller (username, then email), so project/foundation admins with inherited writer access do not get every group's requests in their pending actions; roster reads run ten at a time, a 403/404 means "not on the roster", and any other failure rejects the source. Live reads run ten at a time and do not start another wave after the deadline. Metadata reads are likewise limited to one 100-UID batch at a time and pass the same deadline through `getCommitteesByIds`. Timeout or other strict failures reject the entire application source; the Me pending-actions aggregator isolates that failure from its other sources rather than returning an incomplete application list.

This is containment, not writer-scoped discovery. The query service filters returned applications by viewer access, but its status-only candidate search can still walk unrelated pending records upstream. Its direct-grant filter and access-check's `/my-grants` do not enumerate effective inherited writers, so using them as a no-manager short-circuit would exclude legitimate managers. Fully scoped discovery requires an upstream contract that preserves effective writer access.

`GET /api/mailing-lists/my-mailing-lists` keeps its array response when a linked-group, Groups.io service, or project enrichment batch fails. It sets
`X-LFX-Mailing-List-Enrichment-Failed: true` only for an unsuccessful lookup, not for successfully queried but missing
or inaccessible records. The Angular client preserves the flag through hydration and displays the returned lists without
reusing that response on the next visit. It also displays confirmed self-service Join and Leave changes while waiting
for the index, and does not cache a response that still disagrees with a confirmed membership change.

## Frontend: Service Layer

Frontend services pass pagination parameters through to the backend:

```typescript
public getVotesByProjectPaginated(
  projectUid: string,
  pageSize?: number,
  pageToken?: string,
  searchName?: string,
  filters?: string[]
): Observable<PaginatedResponse<Vote>> {
  let params = new HttpParams().set('parent', `project:${projectUid}`);

  if (pageSize) params = params.set('page_size', pageSize.toString());
  if (pageToken) params = params.set('page_token', pageToken);
  if (searchName) params = params.set('name', searchName);
  if (filters?.length) {
    for (const filter of filters) {
      params = params.append('filters', filter);
    }
  }

  return this.http.get<PaginatedResponse<Vote>>('/api/votes', { params });
}
```

## Frontend: Infinite Scroll Pattern

Used in the meetings dashboard. Data accumulates as the user scrolls.

### State

```typescript
private upcomingPageToken = signal<string | undefined>(undefined);
public loadingMore = signal(false);
public hasMore = computed(() => !!this.upcomingPageToken());
```

### Data Stream

Two observable streams merge into a single accumulated signal:

```typescript
// PageResult adds a reset flag to PaginatedResponse
interface PageResult<T> extends PaginatedResponse<T> {
  reset: boolean;
}

private initMeetings(): Signal<Meeting[]> {
  // First page: resets on filter/search/refresh changes
  const firstPage$ = combineLatest([project$, filter$, search$]).pipe(
    switchMap(([project, filter, search]) => {
      this.loading.set(true);
      return this.meetingService
        .getMeetingsByProjectPaginated(project.uid, 50, undefined, undefined, search)
        .pipe(
          map((r): PageResult<Meeting> => ({ ...r, reset: true })),
          finalize(() => this.loading.set(false))
        );
    })
  );

  // Next pages: triggered by loadMore
  const nextPage$ = this.loadMore$.pipe(
    switchMap((pageToken) => {
      this.loadingMore.set(true);
      return this.meetingService
        .getMeetingsByProjectPaginated(project.uid, 50, undefined, pageToken)
        .pipe(
          map((r): PageResult<Meeting> => ({ ...r, reset: false })),
          finalize(() => this.loadingMore.set(false))
        );
    })
  );

  return toSignal(
    merge(firstPage$, nextPage$).pipe(
      tap((response) => this.upcomingPageToken.set(response.page_token)),
      scan((acc, response) => (response.reset ? response.data : [...acc, ...response.data]), [])
    ),
    { initialValue: [] }
  );
}
```

**Key details:**

- `scan()` accumulates results: `reset: true` replaces the list, `reset: false` appends
- `tap()` stores the `page_token` for the next load
- Filter/search changes emit with `reset: true`, discarding previous results

### Load More Trigger

```typescript
public loadMore(): void {
  const pageToken = this.upcomingPageToken();
  if (!pageToken || this.loadingMore()) return;
  this.loadMore$.next(pageToken);
}
```

## Frontend: Table Pagination Pattern

Used in the votes dashboard with PrimeNG Table. Users navigate between discrete pages.

### Token Array Strategy

Since cursor-based pagination only provides a forward token (no reverse), tokens are stored in an array indexed by page number:

```typescript
// Index 0 = token for page 2, index 1 = token for page 3, etc.
private pageTokens: string[] = [];
protected readonly currentFirst = signal<number>(0); // PrimeNG table offset
protected readonly rowsPerPage = signal<number>(10);
```

### Page Change Handler

```typescript
protected onPageChange(event: { first: number; rows: number }): void {
  if (event.rows !== this.rowsPerPage()) {
    // Rows per page changed — reset pagination
    this.pageTokens = [];
    this.rowsPerPage.set(event.rows);
    this.currentFirst.set(0);
    this.fetch$.next();
    return;
  }

  this.currentFirst.set(event.first);
  this.fetch$.next();
}
```

### Token Lookup

```typescript
const rows = this.rowsPerPage();
const first = this.currentFirst();
const pageIndex = first / rows;

// Look up the token for the requested page
const pageToken = pageIndex > 0 ? this.pageTokens[pageIndex - 1] : undefined;

// Store the response token for the next page
tap((response) => {
  if (response.page_token) {
    this.pageTokens[pageIndex] = response.page_token;
  }
});
```

### Refresh

On refresh, clear stored tokens and reset to page 1:

```typescript
protected refresh(): void {
  this.pageTokens = [];
  this.currentFirst.set(0);
  this.fetch$.next();
}
```

## When to Use Each Pattern

| Scenario                   | Pattern                         | Example                                |
| -------------------------- | ------------------------------- | -------------------------------------- |
| Server needs all records   | `fetchAllQueryResources` helper | Meeting registrants, invitation checks |
| Scrollable list that grows | Infinite scroll with `scan()`   | Meetings dashboard                     |
| Table with page navigation | Token array with PrimeNG Table  | Votes dashboard                        |
| Simple single fetch        | Direct service call             | Drawer data, search results            |

## Guidelines

- Always use `page_size` (not `limit`) for new endpoints
- Pass `page_token` conditionally: `...(pageToken && { page_token: pageToken })`
- Reset token storage when filters, search, or page size change
- Handle missing tokens gracefully (reset to first page)
- Use `switchMap` to cancel in-flight requests when context changes
