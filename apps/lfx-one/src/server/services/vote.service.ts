// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MIN_VIABLE_REQUEST_BUDGET_MS,
  VOTE_COMMENT_RESULTS_MAX_RESPONSES_PER_PROMPT,
  VOTE_FGA_TUPLE_PROPAGATION_GRACE_MS,
  VOTE_GROUP_FILTER_MAX,
  HTTP_HEADERS,
  VOTE_REMINDER_INACTIVE,
  VOTE_REMINDER_PRECHECK_FAILED,
  VOTE_REMINDER_SELECTION_STALE,
  VOTE_SEND_BALLOTS_BATCH_SIZE,
  VOTE_SUMMARY_NOT_ENDED,
  VOTE_SUMMARY_PRECHECK_FAILED,
  VOTE_DELETE_ENDED,
  VOTE_DELETE_ENDED_MESSAGE,
  VOTE_LIST_OUTCOME_READ_BUDGET_MS,
  VOTE_LIST_OUTCOME_STATE,
  VOTE_LIST_OUTCOMES_BUDGET_MS,
  VOTE_LIST_OUTCOMES_CONCURRENCY,
  VOTE_SUMMARY_SEND_FAILED,
  VOTE_VOTER_REMOVED_ERROR_CODE,
  VOTE_VOTERS_DRAFT,
} from '@lfx-one/shared/constants';
import { IndexedVoteResponseStatus, PollStatus, PollType, VoteResponseStatus, VoteSort, VoteVoterStatus } from '@lfx-one/shared/enums';
import {
  ApiRequestOptions,
  CreateVoteRequest,
  CreateVoteResponseRequest,
  EnableVoteResponse,
  ExtendVoteRequest,
  IndexedVote,
  IndexedVoteResponse,
  MyVoteBallot,
  MyVoteResponse,
  MyVotesResponse,
  PaginatedResponse,
  QueryServiceCountResponse,
  QueryServiceResponse,
  SendVoteBallotsResponse,
  SendVoteReminderResponse,
  SendVoteSummaryResponse,
  UpdateMyVoteResponseRequest,
  UpdateVoteRequest,
  Vote,
  VoteLinkBallot,
  VoteLinkBallotRequest,
  VoteLinkResponseRequest,
  VoteListOutcomeEntry,
  VoteListOutcomesResponse,
  VoteListResponse,
  VoteReminderRecipient,
  VoteResponseDetail,
  VoteAwaitingVotesSummary,
  VoteBelowQuorumSummary,
  VoteStatusCountsResponse,
  VoteSummary,
  VoteParticipationVoter,
  VoteSummaryEmailContext,
  VoteSummaryPreviewResponse,
  VoteSummaryRecipient,
  VoteSummaryRecipientOutcome,
  VoteSummaryRecipientResult,
  VoteResultsResponse,
  VoteVoter,
} from '@lfx-one/shared/interfaces';
import {
  buildVoteGroupFilterClauses,
  buildVoteListOutcome,
  countVoteListOutcomeStates,
  compareVotesByRecency,
  sortVotesBySort,
  computeIsFoundation,
  computeResultPercentage,
  countVotesByStatus,
  collectVoteSummaryAttention,
  collectVoteSummaryFollowUps,
  getVoteQuorumProgress,
  isVoteBelowQuorumClosingSoon,
  isVoteClosingSoon,
  isVoteOpenForBallotChange,
  isVoteSort,
  matchesVotePollTypeFilter,
  normalizePollStatus,
  normalizeVotePollType,
  partitionVoteSummaryRecipients,
  sortCommentResponsesByRecency,
  sortCommentResponsesByText,
  toVoteAwaitingVotesSummary,
} from '@lfx-one/shared/utils';
import { Request } from 'express';
import { VOTE_SUMMARY_EMAIL_CONCURRENCY } from '../constants';

import { AuthorizationError, BaseApiError, ConflictError, MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { fetchEntityProject, toEntityProjectFields } from '../helpers/entity-project-enrichment.helper';
import { pollEndpoint } from '../helpers/poll-endpoint.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { BatchDeadlineExceededError, settleInBatches } from '../helpers/settle-in-batches.helper';
import { settleWithConcurrency } from '../helpers/settle-with-concurrency.helper';
import { fetchCurrentUserVoteResponses, getParentVoteId } from '../helpers/vote-response.helper';
import { renderVoteSummaryEmail } from '../helpers/vote-summary-email.helper';
import { assertVoteWrite, getVoteWriteAccess } from '../helpers/vote-write-access.helper';
import { isImpersonating } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { EmailService } from './email.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';

/**
 * Service for handling vote/poll business logic with microservice proxy
 */
export class VoteService {
  /**
   * Enable-PUT retry cadence for the FGA replication gap (GH-1637): 600 ms between attempts,
   * paid on a 403 (the replication gap or a genuine denial, which the BFF cannot tell apart);
   * the happy path pays nothing. The loop has no attempt cap — attempt counts alone can't bound
   * wall-clock time (a slow 403 returns as late as the request timeout), so the shared
   * `enableEndToEndMaxDurationMs` deadline is the only bound. On the create+open path this grid
   * is the readiness mechanism itself (GH-2729 pivot): a pre-enable read probe was tried and
   * abandoned — a check fired before fga-sync's tuple write caches `false` for the cluster's
   * OpenFGA check-query TTL (10 s on dev) and every retry inside the TTL reads that cached
   * denial back, so the probe manufactured the very denial that defeated it (2/2 drafts in live
   * verification, 2026-09-21). Only the enable's own retries — graced past the tuple write by
   * `fgaTuplePropagationGraceMs` and bounded past the cache TTL by the deadline — open the vote
   * on this cluster.
   */
  private static readonly enableRetryDelayMs = 600;

  /**
   * Attempt-1 enable PUT budget (GH-2729 review M-1), exempt from the
   * `enableEndToEndMaxDurationMs` retry deadline: 16 s is the v2 voting-api's hardcoded
   * `WriteTimeout: 15s` (cmd/voting-api/main.go) plus a 1 s transport margin — this timer starts
   * before gateway/network transit while the server's write deadline starts after the request
   * arrives, so an exact 15 s could still abort a response completing just under the upstream
   * limit (PR #2797 review). Anything slower can never return successfully end-to-end, so the
   * first attempt gets the full slow-success window instead of the 11.7 s retry deadline — a
   * legitimate enable taking 11.7 s up to the server's 15 s ceiling would otherwise abort as a
   * 408 one timeout short, and the 16 s budget covers that full window plus transit.
   */
  private static readonly enableFirstAttemptMaxDurationMs = 16000;

  /**
   * End-to-end wall-clock cap for one `enableVote` call's retry grid (GH-1637) — attempt 1 is
   * exempt (see `enableFirstAttemptMaxDurationMs`); the deadline established before the loop
   * bounds retries only: every retry PUT receives only the remaining budget as its request
   * timeout, and each backoff sleep is truncated to the deadline. Sized at 13 s to span the dev
   * cluster's 10 s OpenFGA check-query cache TTL (GH-2729 pivot): if attempt 1 lands before
   * fga-sync's tuple write despite the grace, its denial is cached for the TTL and only a
   * post-expiry retry recomputes — one issued at ~10.2 s still gets ~2.8 s, enough for the
   * synchronous ITX enable chain (~1.4–2.7 s observed). A genuine denial pays the same grid and
   * surfaces at ~12 s. Without a cap, slow 403 denials at the API client's 30 s default could
   * take minutes to surface. A backoff that would leave less than
   * `MIN_VIABLE_REQUEST_BUDGET_MS` never issues its PUT — the observed 403 is rethrown with the
   * exhaustion warning instead, since a sub-floor attempt would abort as a 408 and mask the
   * denial the loop actually saw. (GH-2730 removed the post-PUT index poll, so the method returns
   * right after the PUT succeeds.)
   */
  private static readonly enableEndToEndMaxDurationMs = 13000;

  /**
   * Tuple-propagation grace for a just-created vote's first enable PUT (GH-2729/GH-2826): a pre-tuple
   * check caches a denial for the check-query TTL, so the enable route sleeps the grace remaining since the create-completion hint; no hint (edit flow) → no sleep.
   */
  private static readonly fgaTuplePropagationGraceMs = VOTE_FGA_TUPLE_PROPAGATION_GRACE_MS;

  /**
   * Vote poll budget (GH-1637) for the delete index poll, at one 300 ms cadence. Create no
   * longer polls anything: the GH-2729 FGA-readiness GET probe was removed (a pre-tuple check
   * poisons OpenFGA's check-query cache against itself — see `enableRetryDelayMs`), and GH-2730
   * removed enable's post-PUT index poll (enable returns right after the PUT succeeds). The cap
   * is wall-clock, not attempt-count: `maxDurationMs` includes request duration (attempt counts
   * alone can't bound wall-clock time — each query takes as long as its request, up to the API
   * client's timeout), and each poll query receives only the remaining budget as its request
   * timeout, so an in-flight request can't overshoot the deadline. Delete caps at 8 s — inside
   * the pre-GH-1637 window (the old 5-attempt/2 s grid spent 8 s of delays plus request time).
   * The attempt count is only an iteration upper bound for fast queries; the deadline binds
   * first once queries slow. Nothing that confirmed before falls back now, while the happy path
   * resolves on the first few attempts (convergence typically lands in <2 s). Worst-case fan-out
   * is 27 requests per delete — bounded by these budgets and the blanket `apiRateLimiter`; paid
   * only while convergence lags. The delete index poll filters on `data.vote_uid` — never
   * `tags`: vote documents are indexed without a vote-uid tag, so `tags` can never match a vote
   * by uid. A `tags` regression makes delete (predicate `resources.length === 0`) resolve
   * instantly without confirming removal.
   */
  private static readonly voteIndexPollMaxAttempts = 27;
  private static readonly voteIndexPollRetryDelayMs = 300;
  private static readonly voteIndexPollMaxDurationMs = 8000;

  /**
   * Create-POST request timeout (GH-2729 review m-7): 16 s is the v2 voting-api's hardcoded
   * `WriteTimeout: 15s` (cmd/voting-api/main.go) plus a 1 s transport margin — this timer starts
   * before gateway/network transit while the server's write deadline starts after the request
   * arrives, so an exact 15 s could still abort a response completing just under the upstream
   * limit (PR #2797 review); beyond that margin a slower create can never return successfully
   * end-to-end, so the API client's 30 s default would only outwait the server's own ceiling.
   * Since GH-2826 split create and enable into separate client requests, the worst-case holds are
   * independent: create ≤ 16 s; enable ≤ 2 s grace sleep + 16 s attempt-1 ≈ 18 s (a hung
   * attempt-1 ends the grid via its non-retryable 408; a fast-denied attempt-1 instead leaves
   * retries the 13 s deadline, ≈ 15 s) — each comfortably under the 60 s ingress-nginx default.
   */
  private static readonly createVoteRequestTimeoutMs = 16000;

  /**
   * Upstream page size for the getVotes drain (GH-1558): the query-service's documented maximum
   * (lfx-v2-query-service design/types.go), so real vote volumes (dev's largest project: 77 votes,
   * verified 2026-09-23) drain in a single round trip and the helper's page_token loop stays cold.
   */
  private static readonly voteListUpstreamPageSize = 1000;

  /**
   * Page size for the BFF's internal offset pagination when the client omits `page_size` (GH-1558).
   */
  private static readonly voteListDefaultPageSize = 50;

  private microserviceProxy: MicroserviceProxyService;
  private projectService: ProjectService;
  private readonly accessCheckService = new AccessCheckService();
  private readonly emailService: EmailService;

  public constructor() {
    this.microserviceProxy = new MicroserviceProxyService();
    this.projectService = new ProjectService();
    this.emailService = new EmailService();
  }

  /**
   * Fetches one page of the canonically ordered vote list (GH-1558). The query-service's default
   * `name_asc` ordering is the alphabetical ordering the issue reports and it has no created_at
   * sort, so the BFF drains the full filtered upstream set, sorts with `compareVotesByRecency`
   * (active first, `creation_time` desc, `uid` tiebreak), and slices the requested page itself.
   * Client `page_size`/`page_token`/`order` never go upstream: `page_token` is the BFF's own opaque
   * `offset:<n>` cursor (clients already treat the token as opaque) and `order` is the legacy param
   * the query-service ignores. `filters`/`filters_or`/`parent`/`tags`/`name` still narrow the
   * drained set upstream, except a recognized `status:<PollStatus>` or `poll_type:<PollType>` filter:
   * those predicates run locally with the same status normalization as the summary and the status-tab
   * counts (#3687) and the same Voting Type normalization as the table (#6361), so a legacy vote with
   * no `poll_type` still matches Plurality. Ordering holds across pagination and filters.
   * Recently-opened interplay (GH-2730/GH-1558 review): a vote opened inside
   * the index-lag window can still read `disabled` in the drained set. In recency order the status
   * tier places it after the active block; tier-2's `creation_time`-desc puts a just-created vote
   * first within its tier. Client overlays cannot surface an indexed row assigned to another page.
   * The carrier TTL (30 s) bounds the window; reconciling client carrier state pre-sort would bleed
   * optimistic UI state into this endpoint's contract. An optional `sort` (a `VoteSort` value, #6568)
   * replaces recency with `compareVotesBySort` over the same drained set before pagination; it never
   * goes upstream, and an unrecognized value is a 400. `recently_closed` (#6939) reads the request's single `nowMs` to
   * decide whether a past `end_time` is a trusted closure time. Callers that omit it (group feed, committee
   * activity) keep recency order. The client's `mergeRecentlyCreatedVotes` inserts missing live
   * carriers on page 1 only. Management dashboards reapply their selected sort after both carrier
   * overlays, without changing indexed page membership/cursors or globally re-paginating extras.
   * `includeProject` (default true) enriches the returned slice with
   * `project_name`, `project_slug`, `is_foundation` and `parent_project_uid`; opt out when the
   * caller discards them.
   * Multi-group lists (#6971) send one `filters_or=committee_name:<name>` clause per group; the query
   * service ORs those clauses and ANDs them with every other filter, so status and Voting Type
   * stripping still apply. `filters_or` must be one clause or a list of nonblank `field:value` clauses:
   * an object-shaped value (bracketed keys such as `filters_or[a]=`) is a 400 rather than an
   * `[object Object]` term upstream. More than `VOTE_GROUP_FILTER_MAX` distinct clauses, counted after
   * trimming, is also a 400, the same limit status-counts and the summary put on groups (#7736).
   */
  public async getVotes(req: Request, query: Record<string, unknown> = {}, options: { includeProject?: boolean } = {}): Promise<VoteListResponse> {
    const { includeProject = true } = options;
    logger.debug(req, 'get_votes', 'Starting vote fetch', {
      query_params: Object.keys(query),
    });
    this.assertFilterClauseList(query, 'filters_or', 'get_votes');

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { page_size: rawPageSize, page_token: rawPageToken, order: _order, closing_soon: closingSoon, sort, ...upstreamParams } = query;
    if (closingSoon !== undefined && closingSoon !== 'true' && closingSoon !== 'false') {
      throw ServiceValidationError.forField('closing_soon', 'Expected a single true or false value', { operation: 'get_votes', service: 'vote_service' });
    }
    if (sort !== undefined && !isVoteSort(sort)) {
      throw ServiceValidationError.forField('sort', `Expected a single value of ${Object.values(VoteSort).join(', ')}`, {
        operation: 'get_votes',
        service: 'vote_service',
      });
    }

    // Unscoped calls drain the entire vote index and re-sort per request (GH-1558 review) — every
    // first-party caller narrows, so log the unscoped path to make a stray caller visible before it
    // shows up in a latency graph. DEBUG, not WARN: the param set is caller-controlled.
    if (Object.keys(upstreamParams).length === 0) {
      logger.debug(req, 'get_votes', 'Unscoped vote list request drains the full vote index');
    }

    const scoped = await this.fetchScopedIndexedVotes(req, upstreamParams);
    const nowMs = Date.now();
    const filtered = closingSoon === 'true' ? scoped.filter((vote) => isVoteClosingSoon(vote, nowMs)) : scoped;
    const sorted = sort === undefined ? filtered.sort(compareVotesByRecency) : sortVotesBySort(filtered, sort, nowMs);

    const pageSize = this.parseVoteListPageSize(rawPageSize);
    const offset = this.parseVoteListOffset(rawPageToken);
    const page = sorted.slice(offset, offset + pageSize);
    // Enrich list rows with canonical project fields — the vote index (VoteData) carries only
    // project_uid/name, so without this, consumers deriving per-row edit links get no slug/tier.
    // Runs on the returned slice only, not the full drained set.
    const enriched = includeProject ? await this.enrichWithProjectMetadata(req, page) : page;
    // Resolve the row's vote relation, not the active project's writer flag: committee writers
    // can manage a vote too. The existing batch helper defaults failed checks to false.
    const votes = await this.accessCheckService.addAccessToResources(req, enriched, 'vote');

    const nextOffset = offset + pageSize;
    const pageToken = nextOffset < sorted.length ? `offset:${nextOffset}` : undefined;

    logger.debug(req, 'get_votes', 'Completed vote fetch', {
      drained_count: sorted.length,
      final_count: votes.length,
      has_more_pages: !!pageToken,
    });

    return { data: votes, page_token: pageToken, sort_as_of: nowMs, ...(closingSoon === 'true' && { total_records: sorted.length }) };
  }

  /**
   * Complete management scope; no personal participation lookup or project enrichment. `groups` narrow it with the same
   * `buildVoteGroupFilterClauses` clauses as status-counts (one group: `filters`; several: `filters_or`), so the summary can
   * cover the redesigned list's multi-group scope.
   * @description `below_quorum_closing_soon` (#6781) lists the open votes below quorum that close within `VOTE_DEADLINE_SOON_DAYS` of
   * the snapshot (`isVoteBelowQuorumClosingSoon`, the rule the list's amber rows use). `closing_soon_awaiting_votes` (#6223) lists open
   * votes of every type that close within that window and still miss voters (`collectVoteSummaryAttention`). Only votes the caller can
   * manage are named: one batched writer check runs on the union of every list's candidates, skipped when there are none; a failed check
   * counts as no access. `draft_votes` and `recently_closed_votes` (#7445, `collectVoteSummaryFollowUps`) list the drafts, oldest save
   * first, and the votes closed within `VOTE_RESULTS_READY_DAYS`, newest first, from that same check. `closing_soon_unmanaged` counts
   * the closing-soon candidates that check dropped, so a partial manager is never told all is quiet about votes they cannot act on. It, `closing_soon_unknown_counts`, `open_turnout` and `next_close_time` are anonymous
   * aggregates over every open vote in scope.
   */
  public async getVotesSummary(req: Request, parent: string, groups: readonly string[] = []): Promise<VoteSummary> {
    const { filters, filtersOr } = buildVoteGroupFilterClauses(groups);
    const votes = await this.fetchScopedIndexedVotes(req, { parent, ...(filters && { filters }), ...(filtersOr && { filters_or: filtersOr }) });
    const nowMs = Date.now();
    const attention = collectVoteSummaryAttention(votes, nowMs);
    const followUps = collectVoteSummaryFollowUps(votes, nowMs);
    // One writer check over every vote a list could name (#6223): below quorum (#6781), closing soon and missing voters, drafts or recent closes (#7445).
    const candidateUids = new Set(
      [
        ...votes.filter((vote) => isVoteBelowQuorumClosingSoon(vote, nowMs)),
        ...attention.closingSoonCandidates,
        ...followUps.drafts,
        ...followUps.recentlyClosed,
      ].map((vote) => vote.uid)
    );
    const candidates = votes.filter((vote) => candidateUids.has(vote.uid));
    const managed = candidates.length
      ? (await this.accessCheckService.addAccessToResources(req, candidates, 'vote')).filter((vote) => vote.writer === true)
      : [];
    const managedUids = new Set(managed.map((vote) => vote.uid));
    const belowQuorum = managed
      .filter((vote) => isVoteBelowQuorumClosingSoon(vote, nowMs))
      .flatMap((vote): VoteBelowQuorumSummary[] => {
        const progress = getVoteQuorumProgress(vote, nowMs);
        if (!progress) return [];
        return [
          {
            uid: vote.uid,
            name: vote.name,
            end_time: vote.end_time,
            quorum_percentage: progress.required,
            votes_needed: progress.votersNeeded,
            not_responded: progress.notResponded,
          },
        ];
      })
      .sort((a, b) => Date.parse(a.end_time) - Date.parse(b.end_time) || (a.uid < b.uid ? -1 : Number(a.uid > b.uid)));

    const closingSoonAwaiting = attention.closingSoonCandidates.flatMap((vote): VoteAwaitingVotesSummary[] => {
      const entry = managedUids.has(vote.uid) ? toVoteAwaitingVotesSummary(vote, nowMs) : null;
      return entry ? [entry] : [];
    });
    const closingSoonUnmanaged = attention.closingSoonCandidates.filter((vote) => !managedUids.has(vote.uid)).length;
    const draftVotes = followUps.drafts.filter((vote) => managedUids.has(vote.uid));
    const recentlyClosedVotes = followUps.recentlyClosed.filter((vote) => managedUids.has(vote.uid));

    logger.debug(req, 'get_votes_summary', 'Collected the votes the next-step banner can name', {
      candidate_count: candidates.length,
      managed_count: belowQuorum.length,
      closing_soon_awaiting_count: closingSoonAwaiting.length,
      closing_soon_unmanaged_count: closingSoonUnmanaged,
      draft_count: draftVotes.length,
      recently_closed_count: recentlyClosedVotes.length,
    });

    return {
      active_votes: votes.filter((vote) => normalizePollStatus(vote.status) === PollStatus.ACTIVE).length,
      closing_soon: votes.filter((vote) => isVoteClosingSoon(vote, nowMs)).length,
      as_of: new Date(nowMs).toISOString(),
      below_quorum_closing_soon: belowQuorum,
      closing_soon_awaiting_votes: closingSoonAwaiting,
      closing_soon_unknown_counts: attention.closingSoonUnknownCounts,
      closing_soon_unmanaged: closingSoonUnmanaged,
      open_turnout: attention.openTurnout,
      next_close_time: attention.nextCloseTime,
      draft_votes: draftVotes,
      recently_closed_votes: recentlyClosedVotes,
    };
  }

  /**
   * Per-status totals for the votes table's status tabs (#3687) over the complete management scope,
   * narrowed by the same `name` search, Group filter and Voting Type (#6361) the list sends. One drain replaces a count
   * request per tab, and bucketing with `countVotesByStatus` keeps each count equal to its tab's
   * normalized list total. No project enrichment: only `status` is read. `groups` come from
   * `buildVoteGroupFilterClauses` (#6971): one group sends the same `filters` clause as before, two or
   * more send `filters_or` — the clauses a multi-group list/count request sends.
   */
  public async getVoteStatusCounts(
    req: Request,
    parent: string,
    name?: string,
    groups: readonly string[] = [],
    pollType?: PollType,
    closedVoteUids: readonly string[] = []
  ): Promise<VoteStatusCountsResponse> {
    const { filters, filtersOr } = buildVoteGroupFilterClauses(groups);
    const votes = await this.fetchScopedIndexedVotes(req, {
      parent,
      ...(name && { name }),
      ...(filters && { filters }),
      ...(filtersOr && { filters_or: filtersOr }),
    });
    const scopedVotes = votes.filter((vote) => matchesVotePollTypeFilter(vote, pollType));
    const counts = countVotesByStatus(scopedVotes);
    if (closedVoteUids.length === 0) return counts;
    // Keep totals search-filtered, but a search-excluded close still needs authoritative index evidence.
    // Reuse the snapshot when it contains every tracked ID; otherwise drain the same authorized membership without name search.
    let reconciliationVotes = scopedVotes;
    if (name && closedVoteUids.some((uid) => !scopedVotes.some((vote) => vote.uid === uid))) {
      const membershipVotes = await this.fetchScopedIndexedVotes(req, {
        parent,
        ...(filters && { filters }),
        ...(filtersOr && { filters_or: filtersOr }),
      });
      // Counts and statuses for matching IDs must describe the same snapshot; supplement only missing IDs.
      const searchedUids = new Set(scopedVotes.map((vote) => vote.uid));
      reconciliationVotes = [...scopedVotes, ...membershipVotes.filter((vote) => !searchedUids.has(vote.uid) && matchesVotePollTypeFilter(vote, pollType))];
    }
    // Caller-supplied IDs never modify totals or expose votes outside this authorized membership.
    const indexedStatuses = new Map(reconciliationVotes.map((vote) => [vote.uid, normalizePollStatus(vote.status)]));
    return { ...counts, indexed_statuses: Object.fromEntries(closedVoteUids.map((uid) => [uid, indexedStatuses.get(uid) ?? null])) };
  }

  /**
   * Fetches a single upstream cursor page of votes, forwarding the caller's params verbatim — the
   * pre-GH-1558 `getVotes` behavior, kept for internal consumers only (not mounted on any route).
   * Committee-activity's vote leg needs the query-service's `sort=updated_desc` truncation order and
   * the real upstream `page_token` for its `date_to`-windowed saturation walk; the canonical
   * drain+sort in `getVotes` would silently change which rows its `fetchSize` truncation keeps.
   * `includeProject` (default true) enriches rows with `project_name`, `project_slug`,
   * `is_foundation` and `parent_project_uid`; opt out when the caller discards them.
   */
  public async getVotesUpstreamPage(
    req: Request,
    query: Record<string, unknown> = {},
    options: { includeProject?: boolean } = {}
  ): Promise<PaginatedResponse<Vote>> {
    const { includeProject = true } = options;
    logger.debug(req, 'get_votes_upstream_page', 'Starting vote fetch', {
      query_params: Object.keys(query),
    });

    const params = {
      ...query,
      type: 'vote',
    };

    const { resources, page_token } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<IndexedVote>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      params
    );

    const normalized = resources.map((resource) => this.normalizeIndexedVote(req, resource.data));
    const votes = includeProject ? await this.enrichWithProjectMetadata(req, normalized) : normalized;

    logger.debug(req, 'get_votes_upstream_page', 'Completed vote fetch', {
      final_count: votes.length,
      has_more_pages: !!page_token,
    });

    return { data: votes, page_token };
  }

  /**
   * Fetches the count of votes based on query parameters. Accepts the same multi-group
   * `filters_or` clauses as `getVotes` (#6971), with the same format check and limit of
   * `VOTE_GROUP_FILTER_MAX` distinct clauses (#7736).
   */
  public async getVotesCount(req: Request, query: Record<string, unknown> = {}): Promise<number> {
    logger.debug(req, 'get_votes_count', 'Fetching vote count', {
      query_params: Object.keys(query),
    });
    this.assertFilterClauseList(query, 'filters_or', 'get_votes_count');

    // Status filters accept legacy mixed-case statuses (as the summary and status-tab counts do) and
    // Voting Type filters count legacy missing-type votes as Plurality; an exact upstream count would miss both.
    if (this.getRecognizedStatusFilter(query) || this.getRecognizedPollTypeFilter(query)) {
      // Count is scope-wide even if a caller supplies list pagination parameters.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { page_size: _pageSize, page_token: _pageToken, ...scope } = query;
      const votes = await this.fetchScopedIndexedVotes(req, scope);
      return votes.length;
    }

    const params = {
      ...query,
      type: 'vote',
    };

    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', params);

    return count;
  }

  /**
   * Fetches a single vote by UID. `includeProject` enriches the payload with the vote's project fields
   * (slug/name/is_foundation) so clients can reconcile project context from the vote itself.
   * `onEtag` receives the vote's ETag (its revision) when upstream sends one; response headers are read only then.
   * `requestOptions` (e.g. a shared `deadlineAt`, #7344) applies to the plain vote read; no caller combines it with the other options.
   */
  public async getVoteById(
    req: Request,
    voteUid: string,
    options: { includeProject?: boolean; includeWriter?: boolean; onEtag?: (etag: string) => void; requestOptions?: ApiRequestOptions } = {}
  ): Promise<Vote> {
    const { includeProject = false, includeWriter = false, onEtag, requestOptions } = options;
    logger.debug(req, 'get_vote_by_id', 'Fetching vote by ID', {
      vote_uid: voteUid,
    });

    const votePath = `/votes/${this.encodeVoteUid(voteUid)}`;
    let vote: Vote;
    if (onEtag) {
      const upstream = await this.microserviceProxy.proxyRequestWithResponse<Vote>(req, 'LFX_V2_SERVICE', votePath, 'GET');
      vote = upstream.data;
      const etag = this.readEtag(upstream.headers);
      if (etag !== undefined) {
        onEtag(etag);
      }
    } else {
      vote = await this.getUpstream<Vote>(req, votePath, requestOptions);
    }

    if (!vote || !vote.uid) {
      throw new ResourceNotFoundError('Vote', voteUid, {
        operation: 'get_vote_by_id',
        service: 'vote_service',
        path: `/votes/${this.encodeVoteUid(voteUid)}`,
      });
    }

    if (includeProject) {
      const project = await fetchEntityProject(req, this.projectService, vote.project_uid, {
        operation: 'get_vote_by_id',
        vote_uid: vote.uid,
      });
      if (project) {
        Object.assign(vote, toEntityProjectFields(project));
      }
    }

    // Additive `writer` flag (vote#writer) so the presenter guard and entry points share one source of truth.
    // Opt-in: server-internal callers (reminders, voters, summary) skip the extra FGA lookup. The lookup is strict: an
    // access-check outage propagates (the presenter guard shows its error path) instead of reading as `writer: false`,
    // which would send an authorized chair to Access Denied.
    const result = includeWriter
      ? { ...vote, writer: await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'vote', id: vote.uid, access: 'writer' }) }
      : vote;

    logger.debug(req, 'get_vote_by_id', 'Completed vote fetch', {
      vote_uid: voteUid,
    });

    return result;
  }

  /**
   * Plain create — GH-2826 removed the fused open (the enable route's grace hint owns opening) and no
   * readiness probe follows (a pre-tuple check poisons the check-query cache, GH-2729). Worst-case hold: the 16 s request timeout.
   */
  public async createVote(req: Request, voteData: CreateVoteRequest): Promise<Vote> {
    const sanitizedPayload = logger.sanitize({ voteData });
    logger.debug(req, 'create_vote', 'Creating vote payload', sanitizedPayload);

    // No X-Sync header: the voting service neither declares nor honors it (verified end to end —
    // GH-1637; the header is absent from its OpenAPI spec — linuxfoundation/lfx-v2-voting-service#56).
    const newVote = await this.microserviceProxy.proxyRequest<Vote>(req, 'LFX_V2_SERVICE', '/votes', 'POST', undefined, voteData, undefined, {
      timeoutMs: VoteService.createVoteRequestTimeoutMs,
    });

    return newVote;
  }

  /**
   * Updates a vote directly via microservice proxy.
   * @description `ifMatch` is the ETag the caller's edit form was built from; upstream refuses the write with 412 if the
   * vote changed since. Without one the update stays unconditional, which is also what happens before ITX serves ETags.
   */
  public async updateVote(req: Request, voteUid: string, voteData: UpdateVoteRequest, ifMatch?: string): Promise<Vote> {
    const sanitizedPayload = logger.sanitize({ voteData });
    logger.debug(req, 'update_vote', 'Updating vote payload', sanitizedPayload);

    const vote = await this.microserviceProxy.proxyRequest<Vote>(
      req,
      'LFX_V2_SERVICE',
      `/votes/${this.encodeVoteUid(voteUid)}`,
      'PUT',
      undefined,
      voteData,
      this.ifMatchHeaders(ifMatch)
    );

    return vote;
  }

  /**
   * Extends a vote's deadline via the dedicated extend_vote upstream endpoint — unlike updateVote,
   * this is permitted on an active vote (see linuxfoundation/lfx-v2-voting-service's extend_vote design).
   */
  public async extendVote(req: Request, voteUid: string, data: ExtendVoteRequest): Promise<Vote> {
    const sanitizedPayload = logger.sanitize({ data });
    logger.debug(req, 'extend_vote', 'Extending vote deadline', { vote_uid: voteUid, ...sanitizedPayload });

    const vote = await this.microserviceProxy.proxyRequest<Vote>(
      req,
      'LFX_V2_SERVICE',
      `/votes/${this.encodeVoteUid(voteUid)}/extend`,
      'POST',
      undefined,
      data
    );

    return vote;
  }

  /**
   * Ends an active vote now via the dedicated end_vote upstream endpoint (voting-service v0.3.16): `end_time` is kept and
   * `early_end_time` is stamped; ending an already ended vote is a 2xx no-op, a vote that has not started is a 409, and a vote
   * past its scheduled end is a 400. Never faked with extend. The caller must hold `vote#writer`, re-checked here before the
   * proxy call (the gateway enforces it again upstream).
   */
  public async endVote(req: Request, voteUid: string): Promise<Vote> {
    await assertVoteWrite(req, voteUid, 'end_vote');
    logger.debug(req, 'end_vote', 'Ending vote now', { vote_uid: voteUid });

    return this.microserviceProxy.proxyRequest<Vote>(req, 'LFX_V2_SERVICE', `/votes/${this.encodeVoteUid(voteUid)}/end`, 'POST');
  }

  /**
   * Deletes a vote directly via microservice proxy. Upstream deletes draft and active votes (cancelling an active one
   * notifies its voters and removes every response) and rejects an ended vote with a 400, surfaced here as a 409
   * `VOTE_DELETE_ENDED` (#5968). ITX's only 400 on delete is "ended polls cannot be deleted". The BFF checks only that
   * the uid is present; a malformed uid would also earn a 400 from upstream's UUID check, but the gateway's `vote#writer`
   * check normally answers it with a 403 first. The caller must hold `vote#writer`, enforced upstream by the gateway.
   */
  public async deleteVote(req: Request, voteUid: string): Promise<void> {
    logger.debug(req, 'delete_vote', 'Deleting vote', {
      vote_uid: voteUid,
    });

    try {
      await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/votes/${this.encodeVoteUid(voteUid)}`, 'DELETE');
    } catch (error) {
      if (error instanceof MicroserviceError && error.statusCode === 400) {
        throw new ConflictError(VOTE_DELETE_ENDED_MESSAGE, VOTE_DELETE_ENDED, { operation: 'delete_vote', service: 'vote_service' });
      }
      throw error;
    }

    // Poll the query service until the vote is removed from the index, on the shared fine grid —
    // see voteIndexPoll* for the budget rationale and the filters-on-vote_uid (never tags) invariant.
    await pollEndpoint({
      req,
      operation: 'delete_vote',
      pollFn: async ({ remainingMs }) => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Vote>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            type: 'vote',
            filters: [`vote_uid:${voteUid}`],
          },
          undefined,
          undefined,
          { timeoutMs: remainingMs }
        );
        return resources.length === 0;
      },
      maxRetries: VoteService.voteIndexPollMaxAttempts,
      retryDelayMs: VoteService.voteIndexPollRetryDelayMs,
      maxDurationMs: VoteService.voteIndexPollMaxDurationMs,
      metadata: { vote_uid: voteUid },
    });
  }

  /**
   * Enables a vote. `options.createCompletedAt` is the GH-2826 grace hint: sleep the remaining tuple-propagation
   * grace (clamped to `[0, fgaTuplePropagationGraceMs]`) before attempt 1; absent/non-finite → no sleep (edit flow's tuples are long past).
   */
  public async enableVote(req: Request, voteUid: string, options: { createCompletedAt?: number } = {}): Promise<EnableVoteResponse> {
    logger.debug(req, 'enable_vote', 'Enabling vote', {
      vote_uid: voteUid,
    });

    if (options.createCompletedAt !== undefined && Number.isFinite(options.createCompletedAt)) {
      const elapsedMs = Date.now() - options.createCompletedAt;
      const sleepMs = Math.min(Math.max(0, VoteService.fgaTuplePropagationGraceMs - elapsedMs), VoteService.fgaTuplePropagationGraceMs);
      if (sleepMs > 0) {
        logger.debug(req, 'enable_vote', 'Sleeping the remaining FGA-propagation grace before the first enable PUT', {
          vote_uid: voteUid,
          grace_remaining_ms: sleepMs,
        });
        await new Promise((resolve) => setTimeout(resolve, sleepMs));
      }
    }

    await this.enableVoteWithRetry(req, voteUid);

    // The enable PUT is synchronous upstream (ITX writes the status before responding), so the
    // vote is open once the loop succeeds — return immediately without waiting on the search
    // index (GH-2730). The votes list merges this known-open status over stale index rows
    // client-side while the index catches up.
    return { uid: voteUid, status: PollStatus.ACTIVE };
  }

  /**
   * Fetches aggregated vote results for a given vote.
   * On a vote that is not explicitly named (#3916), totals, the abstention count and comments are
   * held until the vote has ended, and comments are returned as text only, in text order. The vote
   * is loaded alongside the results so a failed lookup fails the request rather than leaking
   * un-held results.
   *
   * A caller without `vote#writer` (`options.canWrite === false`, #4330) only gets results for an
   * ended vote they were invited to and not removed from — anything else is a 403 before upstream
   * results are fetched — and always gets comments as text only, in text order.
   */
  public async getVoteResults(req: Request, voteUid: string, options: { canWrite: boolean }): Promise<VoteResultsResponse> {
    return (await this.readVoteResults(req, voteUid, options)).results;
  }

  /**
   * Compact outcomes of closed votes for the redesigned votes list (#6221), one entry per uid in request order.
   * @description One strict `vote#writer` lookup covers every uid (a failed lookup is the same 503 `ACCESS_CHECK_UNAVAILABLE` as
   * the results route); each vote then goes through the exact results path and gate of {@link getVoteResults},
   * `VOTE_LIST_OUTCOMES_CONCURRENCY` at a time, and is reduced by the shared `buildVoteListOutcome`, so neither comments nor raw
   * tallies leave the server. A vote that has not ended, that the gate refuses (403/404) or whose read fails is `unavailable`
   * without failing the batch.
   *
   * The whole request, access check included, shares one `VOTE_LIST_OUTCOMES_BUDGET_MS` deadline and each vote gets at most
   * `VOTE_LIST_OUTCOME_READ_BUDGET_MS` of it (#7344). Upstream calls past either limit are aborted; votes not read in time are
   * `unavailable`, and an access check that runs out of time is the 503 above.
   * @param voteUids - Unique, validated vote uids
   */
  public async getVoteOutcomes(req: Request, voteUids: readonly string[]): Promise<VoteListOutcomesResponse> {
    const deadlineAt = Date.now() + VOTE_LIST_OUTCOMES_BUDGET_MS;
    const writerAccess = await getVoteWriteAccess(req, voteUids, 'get_vote_outcomes', { deadlineAt });

    const settled = await settleWithConcurrency(
      voteUids,
      VOTE_LIST_OUTCOMES_CONCURRENCY,
      async (uid): Promise<VoteListOutcomeEntry> => {
        const requestOptions: ApiRequestOptions = { deadlineAt: Math.min(deadlineAt, Date.now() + VOTE_LIST_OUTCOME_READ_BUDGET_MS) };
        const { vote, results } = await this.readVoteResults(req, uid, { canWrite: writerAccess.get(uid) === true, requestOptions });
        if (normalizePollStatus(vote.status) !== PollStatus.ENDED) return { uid, state: VOTE_LIST_OUTCOME_STATE.UNAVAILABLE, tag: null, tally: null };
        return { uid, ...buildVoteListOutcome(vote, results) };
      },
      { deadlineAt }
    );

    let skippedCount = 0;

    const outcomes = settled.map((result, index): VoteListOutcomeEntry => {
      if (result.status === 'fulfilled') return result.value;
      const uid = voteUids[index];
      const reason: unknown = result.reason;
      if (reason instanceof BatchDeadlineExceededError) {
        // Never started: counted here and logged once below rather than once per vote.
        skippedCount += 1;
      } else if (reason instanceof BaseApiError && (reason.statusCode === 403 || reason.statusCode === 404)) {
        logger.debug(req, 'get_vote_outcomes', 'Vote results not readable by this viewer', { vote_uid: uid, status_code: reason.statusCode });
      } else {
        logger.warning(req, 'get_vote_outcomes', 'Failed to read vote results for the list outcome', { vote_uid: uid, err: reason });
      }
      return { uid, state: VOTE_LIST_OUTCOME_STATE.UNAVAILABLE, tag: null, tally: null };
    });

    if (skippedCount > 0) {
      logger.warning(req, 'get_vote_outcomes', 'Ran out of time before reading every vote; the rest are unavailable', {
        budget_ms: VOTE_LIST_OUTCOMES_BUDGET_MS,
        vote_count: voteUids.length,
        skipped_count: skippedCount,
      });
    }

    logger.debug(req, 'get_vote_outcomes', 'Built vote list outcomes', {
      vote_count: outcomes.length,
      state_counts: countVoteListOutcomeStates(outcomes),
    });

    return { outcomes };
  }

  /**
   * Submits a ballot via POST /vote_responses using the user's bearer token (no M2M),
   * then polls until the query service indexes the response as 'responded'.
   */
  public async createVoteResponse(req: Request, payload: CreateVoteResponseRequest): Promise<void> {
    logger.debug(req, 'create_vote_response', 'Submitting vote response', {
      vote_uid: payload.vote_uid,
      vote_response_uid: payload.vote_response_uid,
      abstain: payload.abstain,
      answer_count: payload.user_vote_content?.length ?? 0,
    });

    // No X-Sync header: the voting service neither declares nor honors it (verified end to end —
    // GH-1637; the header is absent from its OpenAPI spec — linuxfoundation/lfx-v2-voting-service#56).
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', '/vote_responses', 'POST', undefined, payload);

    logger.debug(req, 'create_vote_response', 'Ballot accepted by upstream voting service, polling query service', {
      vote_uid: payload.vote_uid,
      vote_response_uid: payload.vote_response_uid,
    });

    const resolved = await pollEndpoint({
      req,
      operation: 'create_vote_response_poll',
      pollFn: async () => {
        const responses = await fetchCurrentUserVoteResponses(req, this.microserviceProxy, { filters: [`uid:${payload.vote_response_uid}`] });
        return responses.some((row) => row.uid === payload.vote_response_uid && row.vote_status === IndexedVoteResponseStatus.RESPONDED);
      },
      maxRetries: 5,
      retryDelayMs: 1000,
      metadata: { vote_uid: payload.vote_uid, vote_response_uid: payload.vote_response_uid },
    });

    if (!resolved) {
      logger.warning(req, 'create_vote_response', 'Vote response not yet indexed, client may see stale state', {
        vote_uid: payload.vote_uid,
        vote_response_uid: payload.vote_response_uid,
      });
    }
  }

  /**
   * Changes the caller's own submitted ballot via PUT /vote_responses/{uid} using the user's bearer token (#4723).
   * @description The response uid comes only from the caller's identity-matched row (`getMyVoteResponse`), never from
   * the client, so a caller cannot target another voter's ballot. Upstream 409 (the vote makes ballots final) and 400
   * (the vote ended or voter eligibility changed) propagate unchanged. Two distinct 404s (#5964): an explicitly
   * removed voter row carries `code: VOTE_VOTER_REMOVED_ERROR_CODE`; a missing row or one that is not RESPONDED
   * keeps the generic `NOT_FOUND`, since an index miss alone does not prove removal.
   */
  public async updateMyVoteResponse(req: Request, voteUid: string, payload: UpdateMyVoteResponseRequest, ifMatch?: string): Promise<void> {
    const row = await this.getMyVoteResponse(req, voteUid);
    if (row?.voter_removed) {
      throw new ResourceNotFoundError('Vote ballot', voteUid, {
        operation: 'update_my_vote_response',
        service: 'vote_service',
        code: VOTE_VOTER_REMOVED_ERROR_CODE,
      });
    }
    if (!row || row.vote_status !== IndexedVoteResponseStatus.RESPONDED) {
      throw new ResourceNotFoundError('Vote ballot', voteUid, {
        operation: 'update_my_vote_response',
        service: 'vote_service',
      });
    }

    const path = `/vote_responses/${encodeURIComponent(row.uid)}`;
    logger.debug(req, 'update_my_vote_response', 'Updating own vote response', {
      vote_uid: voteUid,
      vote_response_uid: row.uid,
      abstain: payload.abstain,
      answer_count: payload.user_vote_content?.length ?? 0,
    });

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', path, 'PUT', undefined, payload, this.ifMatchHeaders(ifMatch));

    logger.debug(req, 'update_my_vote_response', 'Ballot update accepted by upstream voting service', {
      vote_uid: voteUid,
      vote_response_uid: row.uid,
    });
  }

  // ============================================
  // Reminders (#3769)
  // ============================================

  /**
   * Lists the eligible voters who have not voted on a vote yet — the recipients a manager can
   * remind. Includes both current and legacy parent keys, returning an identity-only projection.
   * The caller must have run `assertVoteWrite` first — every vote auditor can read these rows.
   * Eligibility is indexed and eventually consistent; the send rechecks it but cannot atomically
   * exclude a ballot cast concurrently with upstream queuing.
   */
  public async getVoteReminderRecipients(req: Request, voteUid: string): Promise<VoteReminderRecipient[]> {
    logger.debug(req, 'get_vote_reminder_recipients', 'Fetching vote_response rows for reminder recipients', { vote_uid: voteUid });

    const vote = await this.getVoteById(req, voteUid);
    const deadline = Date.parse(vote.end_time);
    if (normalizePollStatus(vote.status) !== PollStatus.ACTIVE || !Number.isFinite(deadline) || deadline <= Date.now()) {
      throw new ConflictError('This vote is no longer active.', VOTE_REMINDER_INACTIVE, {
        operation: 'get_vote_reminder_recipients',
        service: 'vote_service',
      });
    }

    const rows = await this.fetchVoteResponseRows(req, voteUid);

    const seen = new Set<string>();
    const recipients = rows
      .filter(
        (row): row is IndexedVoteResponse & { uid: string } =>
          getParentVoteId(row) === voteUid &&
          row.vote_status === IndexedVoteResponseStatus.AWAITING_RESPONSE &&
          !row.vote_creation_time &&
          row.voter_removed !== true &&
          !!row.uid
      )
      .filter((row) => {
        if (seen.has(row.uid)) return false;
        seen.add(row.uid);
        return true;
      })
      .map((row) => ({
        uid: row.uid,
        user_name: row.user_name,
        user_email: row.user_email,
        user_org_name: row.user_org_name,
        user_role: row.user_role,
        user_voting_status: row.user_voting_status,
      }))
      .sort((a, b) => (a.user_name ?? '').localeCompare(b.user_name ?? ''));

    logger.debug(req, 'get_vote_reminder_recipients', 'Filtered reminder recipients', {
      vote_uid: voteUid,
      row_count: rows.length,
      recipient_count: recipients.length,
    });

    return recipients;
  }

  /**
   * Lists every invited voter on a vote, sorted by name (#3911). Named votes get each voter's
   * participation status and current ballot; votes not explicitly named get a participation-only
   * projection (#3916) with no `uid`, ballot content, abstention, submission time or contact details.
   * The caller must have run `assertVoteWrite` first — every vote auditor can read these rows.
   * Draft or unrecognized-status votes (409) are refused before any `vote_response` row is read.
   */
  public async getVoteVoters(req: Request, voteUid: string): Promise<VoteVoter[] | VoteParticipationVoter[]> {
    logger.debug(req, 'get_vote_voters', 'Fetching vote_response rows for the voter list', { vote_uid: voteUid });

    const vote = await this.getVoteById(req, voteUid);
    const status = normalizePollStatus(vote.status);
    if (status !== PollStatus.ACTIVE && status !== PollStatus.ENDED) {
      throw new ConflictError('This vote is still a draft.', VOTE_VOTERS_DRAFT, {
        operation: 'get_vote_voters',
        service: 'vote_service',
      });
    }

    const rows = await this.fetchVoteResponseRows(req, voteUid);

    const seen = new Set<string>();
    const invited = rows
      .filter((row): row is IndexedVoteResponse & { uid: string } => getParentVoteId(row) === voteUid && row.voter_removed !== true && !!row.uid)
      .filter((row) => {
        if (seen.has(row.uid)) return false;
        seen.add(row.uid);
        return true;
      });

    // Fail closed: upstream always serializes the flag, so a missing value is treated as pseudo-anonymous.
    const participationOnly = vote.pseudo_anonymity !== false;
    const byName = (a: { user_name?: string }, b: { user_name?: string }) => (a.user_name ?? '').localeCompare(b.user_name ?? '');
    const voters = participationOnly
      ? invited.map((row) => this.toVoteParticipationVoter(row)).sort(byName)
      : invited.map((row) => this.toVoteVoter(row)).sort(byName);

    logger.debug(req, 'get_vote_voters', 'Mapped vote voters', {
      vote_uid: voteUid,
      row_count: rows.length,
      voter_count: voters.length,
      participation_only: participationOnly,
    });

    return voters;
  }

  /**
   * Resends the vote email to the given recipients via POST /votes/{uid}/bulk_resend, with the
   * user's bearer token (no M2M) — the gateway enforces `vote:{uid}#writer`. The
   * caller is writer-checked before reading identities. A stale selection rejects the whole batch
   * rather than silently sending to a different set. Upstream still validates membership/state.
   */
  public async sendVoteReminders(req: Request, voteUid: string, recipientIds: string[]): Promise<SendVoteReminderResponse> {
    try {
      await assertVoteWrite(req, voteUid, 'send_vote_reminders');
      const recipients = await this.getVoteReminderRecipients(req, voteUid);
      const eligibleIds = new Set(recipients.map((recipient) => recipient.uid));
      if (recipientIds.some((id) => !eligibleIds.has(id))) {
        throw new ConflictError('The selected voters have changed. Refresh the voter list before sending.', VOTE_REMINDER_SELECTION_STALE, {
          operation: 'send_vote_reminders',
          service: 'vote_service',
        });
      }
    } catch (error) {
      // Keep the existing actionable permission, validation, rate-limit and state-conflict replies.
      if (
        error instanceof BaseApiError &&
        ([400, 403, 429].includes(error.statusCode) || error.code === VOTE_REMINDER_INACTIVE || error.code === VOTE_REMINDER_SELECTION_STALE)
      ) {
        throw error;
      }
      // Only these checks are known not to have sent anything. Never mark a bulk_resend failure this way.
      throw new MicroserviceError(
        'No reminders were sent because the pre-send checks failed. Please try again.',
        error instanceof BaseApiError ? error.statusCode : 500,
        VOTE_REMINDER_PRECHECK_FAILED,
        {
          operation: 'send_vote_reminders',
          service: 'vote_service',
          originalError: error instanceof Error ? error : undefined,
        }
      );
    }

    logger.debug(req, 'send_vote_reminders', 'Resending vote email to recipients', {
      vote_uid: voteUid,
      recipient_count: recipientIds.length,
    });

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/votes/${this.encodeVoteUid(voteUid)}/bulk_resend`, 'POST', undefined, {
      recipient_ids: recipientIds,
    });

    return { recipient_count: recipientIds.length };
  }

  // ============================================
  // Personalized vote links (#4363)
  // ============================================

  /**
   * Emails every eligible non-responder a personalized ballot link via POST /votes/{uid}/bulk_resend with
   * `personalized_links: true`, using the manager's bearer token (the gateway enforces `vote:{uid}#writer`).
   * Recipients are re-resolved server-side from the index (awaiting, not removed) so the client never chooses them.
   * Sent in batches because ITX rejects a whole call when any recipient is invalid; a validation-rejected batch counts as
   * skipped and the rest still go out; a timeout/5xx stops the run (the batch may already be queued) and the unsent
   * remainder counts as skipped. Throws only when nothing could be sent. Logs counts only.
   */
  public async sendVoteBallots(req: Request, voteUid: string): Promise<SendVoteBallotsResponse> {
    await assertVoteWrite(req, voteUid, 'send_vote_ballots');

    const recipients = await this.getVoteReminderRecipients(req, voteUid);
    const recipientIds = recipients.map((recipient) => recipient.uid);
    if (recipientIds.length === 0) {
      return { sent: 0, skipped: 0 };
    }

    let sent = 0;
    let skipped = 0;
    let firstError: unknown;

    for (let start = 0; start < recipientIds.length; start += VOTE_SEND_BALLOTS_BATCH_SIZE) {
      const batch = recipientIds.slice(start, start + VOTE_SEND_BALLOTS_BATCH_SIZE);
      try {
        await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/votes/${this.encodeVoteUid(voteUid)}/bulk_resend`, 'POST', undefined, {
          recipient_ids: batch,
          personalized_links: true,
        });
        sent += batch.length;
      } catch (error) {
        firstError ??= error;
        logger.warning(req, 'send_vote_ballots', 'bulk_resend batch failed', { vote_uid: voteUid, batch_size: batch.length });
        const rejected =
          error instanceof BaseApiError && error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 408 && error.statusCode !== 429;
        if (rejected) {
          // ITX validation rejection: nothing in this batch was queued, so the remaining batches can still go out.
          skipped += batch.length;
          continue;
        }
        // Timeout, rate limit or 5xx: the batch may already have been queued, so stop here rather than risk double sends.
        skipped += recipientIds.length - start;
        break;
      }
    }

    if (sent === 0 && firstError) {
      throw firstError;
    }

    return { sent, skipped };
  }

  /**
   * Reads the ballot for a vote link token via POST /vote_links/ballot. The token is the only credential: no user or
   * M2M bearer is sent (an empty `bearerToken` option overrides `req.bearerToken`, which the optional-auth
   * `/public/api` surface may have populated for a signed-in visitor). Nothing is cached; the body is never logged.
   */
  public async getVoteLinkBallot(req: Request, body: VoteLinkBallotRequest): Promise<VoteLinkBallot> {
    return this.microserviceProxy.proxyRequest<VoteLinkBallot>(req, 'LFX_V2_SERVICE', '/vote_links/ballot', 'POST', undefined, body, undefined, {
      bearerToken: '',
    });
  }

  /** Submits (POST) or updates (PUT) a ballot by vote link token. 204 on success; same no-bearer rule as the ballot read. */
  public async submitVoteLinkResponse(req: Request, method: 'POST' | 'PUT', body: VoteLinkResponseRequest): Promise<void> {
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', '/vote_links/responses', method, undefined, body, undefined, { bearerToken: '' });
  }

  /**
   * Lists every invited voter on a vote, for the on-demand close summary (#3662). Unlike
   * `getVoteVoters`, not gated on `pseudo_anonymity` or ballot content — only identity fields are
   * read, and the summary email carries aggregate results only, never a ballot.
   * The caller must have run `assertVoteWrite` first — every vote auditor can read these rows.
   */
  public async getVoteSummaryRecipients(req: Request, voteUid: string): Promise<VoteSummaryRecipient[]> {
    logger.debug(req, 'get_vote_summary_recipients', 'Fetching vote_response rows for the summary recipient list', { vote_uid: voteUid });

    const rows = await this.fetchVoteResponseRows(req, voteUid);

    const seen = new Set<string>();
    const recipients = rows
      .filter((row): row is IndexedVoteResponse & { uid: string } => getParentVoteId(row) === voteUid && row.voter_removed !== true && !!row.uid)
      .filter((row) => {
        if (seen.has(row.uid)) return false;
        seen.add(row.uid);
        return true;
      })
      .map((row) => ({ uid: row.uid, user_name: row.user_name, username: row.username, user_email: row.user_email }))
      .sort((a, b) => (a.user_name ?? '').localeCompare(b.user_name ?? ''));

    logger.debug(req, 'get_vote_summary_recipients', 'Mapped vote summary recipients', {
      vote_uid: voteUid,
      row_count: rows.length,
      recipient_count: recipients.length,
    });

    return recipients;
  }

  /**
   * Previews who the on-demand close summary would reach (#4830): voters ready to receive it, voters
   * with no email address, and the unique-address counts. Uses the same partition as
   * `sendVoteSummary`, so the preview and the send agree. Identity fields only — never ballots.
   * The caller must have run `assertVoteWrite` first — every vote auditor can read these rows.
   */
  public async getVoteSummaryPreview(req: Request, voteUid: string): Promise<VoteSummaryPreviewResponse> {
    const vote = await this.getVoteById(req, voteUid);
    if (normalizePollStatus(vote.status) !== PollStatus.ENDED) {
      throw new ConflictError('This vote has not closed yet.', VOTE_SUMMARY_NOT_ENDED, {
        operation: 'get_vote_summary_preview',
        service: 'vote_service',
      });
    }

    const { ready, missingEmail, uniqueEmailRecipients, sharedEmailVoterCount } = partitionVoteSummaryRecipients(
      await this.getVoteSummaryRecipients(req, voteUid)
    );

    logger.debug(req, 'get_vote_summary_preview', 'Partitioned vote summary recipients', {
      vote_uid: voteUid,
      ready_count: ready.length,
      missing_email_count: missingEmail.length,
      unique_email_count: uniqueEmailRecipients.length,
      shared_email_voter_count: sharedEmailVoterCount,
    });

    return {
      ready,
      missing_email: missingEmail,
      unique_email_count: uniqueEmailRecipients.length,
      shared_email_voter_count: sharedEmailVoterCount,
    };
  }

  /**
   * Sends the on-demand results summary to every invited voter (#3662), on demand only —
   * never scheduled or sent automatically on close (a future ticket). Only vote writers may send
   * it (`assertVoteWrite`), and it can only be sent once the vote has ended, so the results it
   * carries are final. The email body is built once from the aggregate results and sent unchanged
   * to each recipient — it never varies per voter, so it cannot disclose how any specific person
   * voted.
   *
   * Counts distinct email recipients (#4689) as sent (the service returned an `email_id`), failed
   * (confirmed not sent: rejected before sending or accepted without sending), or uncertain
   * (transport failed, the service reported an ambiguous SMTP outcome, or an unexpected error occurred). Invited voters without
   * an email address are counted separately as skipped; shared email addresses are attempted once.
   * One recipient's failure never blocks the rest, so a partial send reports the counts instead of
   * throwing. Only when every attempt was confirmed failed (nothing sent, nothing uncertain) does
   * it throw with the known counts. Both the reply and that error's `details` carry a per-voter
   * `recipients` outcome (#4830); voters sharing an address share its outcome. Permission, validation, rate-limit and not-ended errors keep
   * their original responses; other failures before any email attempt become
   * `VOTE_SUMMARY_PRECHECK_FAILED`, so retrying cannot duplicate this attempt.
   */
  public async sendVoteSummary(req: Request, voteUid: string): Promise<SendVoteSummaryResponse> {
    let rendered: ReturnType<typeof renderVoteSummaryEmail>;
    let recipients: VoteSummaryRecipient[];

    try {
      await assertVoteWrite(req, voteUid, 'send_vote_summary');

      const vote = await this.getVoteById(req, voteUid);
      if (normalizePollStatus(vote.status) !== PollStatus.ENDED) {
        throw new ConflictError('This vote has not closed yet.', VOTE_SUMMARY_NOT_ENDED, {
          operation: 'send_vote_summary',
          service: 'vote_service',
        });
      }

      let results: VoteResultsResponse;
      [results, recipients] = await Promise.all([this.getVoteResults(req, voteUid, { canWrite: true }), this.getVoteSummaryRecipients(req, voteUid)]);

      rendered = renderVoteSummaryEmail(this.buildSummaryEmailContext(vote.name, results));
    } catch (error) {
      // Keep the existing actionable permission, validation, rate-limit and state-conflict replies.
      if (error instanceof BaseApiError && ([400, 403, 429].includes(error.statusCode) || error.code === VOTE_SUMMARY_NOT_ENDED)) {
        throw error;
      }
      // Nothing was sent yet, so a retry cannot duplicate this attempt.
      throw new MicroserviceError(
        'No summaries were sent because the pre-send checks failed. Please try again.',
        error instanceof BaseApiError ? error.statusCode : 500,
        VOTE_SUMMARY_PRECHECK_FAILED,
        {
          operation: 'send_vote_summary',
          service: 'vote_service',
          originalError: error instanceof Error ? error : undefined,
        }
      );
    }

    // Recipients are already deduped by response uid, so `missingEmail` is exactly the voters with no address.
    // Voters collapsed by a shared email are not skipped: they got the same email via the sibling row.
    const { ready, missingEmail, uniqueEmailRecipients: uniqueRecipients } = partitionVoteSummaryRecipients(recipients);
    const skippedCount = missingEmail.length;

    let sentCount = 0;
    let failedCount = 0;
    let uncertainCount = 0;
    const outcomeByEmail = new Map<string, VoteSummaryRecipientOutcome>();
    const outcomes = await settleInBatches(uniqueRecipients, VOTE_SUMMARY_EMAIL_CONCURRENCY, (recipient) =>
      this.emailService.sendEmail(req, { to: recipient.user_email as string, ...rendered })
    );
    outcomes.forEach((outcome, index) => {
      const emailKey = (uniqueRecipients[index].user_email as string).toLowerCase();
      // `email_id` absent on a fulfilled reply means the email service accepted but did not actually
      // send (disabled, or the recipient was filtered) — that voter got nothing, so it counts as a
      // failure, not a send.
      if (outcome.status === 'fulfilled' && outcome.value.email_id) {
        sentCount += 1;
        outcomeByEmail.set(emailKey, 'sent');
        return;
      }

      // Only an explicit pre-send rejection proves failure. Transport, ambiguous SMTP and unexpected
      // errors (including malformed replies) can follow acceptance and must default to uncertain.
      const uncertain =
        outcome.status === 'rejected' &&
        !(outcome.reason instanceof MicroserviceError && outcome.reason.code === 'EMAIL_SEND_FAILED' && outcome.reason.transportFailure !== true);
      if (uncertain) {
        uncertainCount += 1;
      } else {
        failedCount += 1;
      }
      outcomeByEmail.set(emailKey, uncertain ? 'uncertain' : 'failed');
      logger.warning(req, 'send_vote_summary', 'Summary email was not confirmed sent to one recipient', {
        vote_uid: voteUid,
        recipient_uid: uniqueRecipients[index].uid,
        outcome: uncertain ? 'uncertain' : 'failed',
        err: outcome.status === 'rejected' ? outcome.reason : 'Email service accepted the email without sending it',
      });
    });

    // Every ready voter's address was attempted exactly once above, so its outcome is always recorded.
    const recipientResults: VoteSummaryRecipientResult[] = [
      ...ready.map((recipient) => ({ ...recipient, outcome: outcomeByEmail.get((recipient.user_email as string).toLowerCase()) ?? 'uncertain' })),
      ...missingEmail.map((recipient) => ({ ...recipient, outcome: 'skipped' as const })),
    ];

    const result: SendVoteSummaryResponse = {
      recipient_count: sentCount,
      failed_count: failedCount,
      skipped_count: skippedCount,
      uncertain_count: uncertainCount,
      recipients: recipientResults,
    };

    if (sentCount === 0 && uncertainCount === 0 && failedCount > 0) {
      throw new MicroserviceError('No summaries were sent. Please try again.', 502, VOTE_SUMMARY_SEND_FAILED, {
        operation: 'send_vote_summary',
        service: 'vote_service',
        details: { details: result },
      });
    }

    // Counts only — `recipients` carries names and email addresses and is never logged.
    logger.info(req, 'send_vote_summary', 'Sent vote close summary', {
      vote_uid: voteUid,
      recipient_count: result.recipient_count,
      failed_count: result.failed_count,
      skipped_count: result.skipped_count,
      uncertain_count: result.uncertain_count,
    });

    return result;
  }

  // ============================================
  // My Votes (Me Lens)
  // ============================================

  /**
   * Fetches votes the current user is still invited to; removed invitations never make a ballot actionable.
   * Queries vote_response records by user_email and username using filters_or.
   */
  public async getMyVotes(req: Request): Promise<MyVotesResponse> {
    let responsesComplete = true;
    // Keep usable rows after a later-page failure, but never present them as exact counts.
    const responses = await fetchCurrentUserVoteResponses(req, this.microserviceProxy, {
      onPartial: () => {
        responsesComplete = false;
      },
    });
    let complete = responsesComplete;
    const eligibleResponses = responses.filter((response) => !response.voter_removed);

    // Parent-vote keying mirrors fetchPendingVotes via the shared getParentVoteId rule (GH #2985):
    // `vote_uid` with its v1 alias `poll_id` as fallback. Without the fallback a poll_id-only
    // legacy row would appear in Pending Actions but vanish here.
    // Tri-state per vote (#6940): any submitted row wins, then a row confirming an uncast ballot; with neither the response
    // is unknown and stays undecorated, so an unexpected status never presents a possibly cast ballot as Not Voted.
    const responseStatusByVote = new Map<string, VoteResponseStatus>();
    for (const r of eligibleResponses) {
      const id = getParentVoteId(r);
      if (!id || responseStatusByVote.get(id) === VoteResponseStatus.RESPONDED) continue;
      const status = this.toMyVoteResponseStatus(r);
      // An unread page may contain a submitted duplicate; only positive submission evidence survives a partial scan.
      if (!responsesComplete && status === VoteResponseStatus.AWAITING_RESPONSE) continue;
      if (status) responseStatusByVote.set(id, status);
    }

    // Viewer's latest ballot time per vote (#6220), from the identity-checked rows only. A partial scan may hide a later change,
    // and Admin Mode never exposes submission times (mirrors getMyVoteResponse), so neither returns one. Change eligibility (#7280)
    // shares the gate: a partial scan can't confirm it, and Admin Mode can't change a ballot.
    const exposeBallotDetails = responsesComplete && !isImpersonating(req);
    const responseSubmittedAtByVote = new Map<string, number>();
    for (const r of eligibleResponses) {
      const id = getParentVoteId(r);
      const submittedAt = this.latestSubmittedAt(r, id ? responseSubmittedAtByVote.get(id) : undefined);
      if (id && submittedAt !== undefined) responseSubmittedAtByVote.set(id, submittedAt);
    }

    // Votes whose ballot the list can confirm as changeable (#7280): every current submitted row with its own id is exactly `responded`.
    // getMyVoteBallot opens the first such row and also accepts one submitted only through its timestamp or `ended` status, so a single
    // row like that leaves the vote unconfirmed, whichever row the drawer opens.
    const ballotConfirmedByVote = new Map<string, boolean>();
    for (const r of eligibleResponses) {
      const id = getParentVoteId(r);
      if (!id || !(r.uid || r.vote_id) || !this.isVoteResponseSubmitted(r)) continue;
      ballotConfirmedByVote.set(id, ballotConfirmedByVote.get(id) !== false && r.vote_status === IndexedVoteResponseStatus.RESPONDED);
    }

    // Extract unique vote UIDs
    const voteUids = [...new Set(eligibleResponses.map(getParentVoteId).filter((uid): uid is string => !!uid))];

    if (voteUids.length === 0) {
      return { votes: [], complete };
    }

    const respondedCount = [...responseStatusByVote.values()].filter((status) => status === VoteResponseStatus.RESPONDED).length;
    logger.debug(req, 'get_my_votes', 'Found user vote responses', {
      response_count: responses.length,
      unique_vote_count: voteUids.length,
      responded_count: respondedCount,
      awaiting_count: responseStatusByVote.size - respondedCount,
      unknown_response_count: voteUids.length - responseStatusByVote.size,
      submitted_at_count: exposeBallotDetails ? responseSubmittedAtByVote.size : 0,
    });

    // Decorate each Vote with response_status so the Me-lens UI can branch cast vs view; an unknown response stays absent.
    const votes = await Promise.all(
      voteUids.map(async (uid): Promise<Vote | null> => {
        try {
          const vote = await this.microserviceProxy.proxyRequest<Vote>(req, 'LFX_V2_SERVICE', `/votes/${this.encodeVoteUid(uid)}`, 'GET');
          if (!vote) {
            complete = false;
            return null;
          }
          const responseStatus = responseStatusByVote.get(uid);
          const decorated: Vote = responseStatus ? { ...vote, response_status: responseStatus } : { ...vote };
          // Only this method confirms eligibility; never forward an upstream value.
          delete decorated.response_can_change;
          const submittedAt = responseSubmittedAtByVote.get(uid);
          if (exposeBallotDetails && responseStatus === VoteResponseStatus.RESPONDED && submittedAt !== undefined) {
            decorated.response_submitted_at = new Date(submittedAt).toISOString();
          }
          if (exposeBallotDetails && ballotConfirmedByVote.get(uid) === true && isVoteOpenForBallotChange(vote, Date.now())) {
            decorated.response_can_change = true;
          }
          return decorated;
        } catch (error) {
          // Stale invitations for deleted or inaccessible votes do not belong to the readable feed.
          // Only explicit upstream 403/404 responses establish that; other failures still hide exact counts.
          const notVisible = error instanceof MicroserviceError && (error.statusCode === 403 || error.statusCode === 404);
          if (!notVisible) complete = false;
          logger.warning(req, 'get_my_votes', 'Failed to fetch vote details, skipping', {
            vote_uid: uid,
            error: error instanceof Error ? error.message : 'Unknown error',
          });
          return null;
        }
      })
    );

    // Canonical vote list ordering (GH-1558): active first, then creation_time desc — the same
    // comparator the project/committee list reads apply, so Me lens agrees with every other surface.
    const sorted = votes.filter((v): v is Vote => v !== null).sort(compareVotesByRecency);

    return { votes: await this.enrichWithProjectMetadata(req, sorted), complete };
  }

  /**
   * POST /vote_responses requires the pre-allocated invitation row's UID — a fresh UUID returns 404 upstream.
   * `requestOptions` (e.g. a shared `deadlineAt`, #7344) applies to every index read.
   */
  public async getMyVoteResponse(req: Request, voteUid: string, requestOptions?: ApiRequestOptions): Promise<MyVoteResponse | null> {
    // Apply the shared parent-key rule and require a usable row id. Prefer a submitted current
    // owned row, matching My Votes; any current invitation still wins over historical removed rows.
    const findMatch = (rows: IndexedVoteResponse[]): IndexedVoteResponse | undefined => {
      const matches = rows.filter((r) => getParentVoteId(r) === voteUid && (!!r?.uid || !!r?.vote_id));
      const current = matches.filter((r) => !r.voter_removed);
      return current.find((r) => this.toMyVoteResponseStatus(r) === VoteResponseStatus.RESPONDED) ?? current[0] ?? matches[0];
    };

    // `filters` narrows on vote_uid at the index, avoiding a full-history scan per drawer open;
    // the helper's identity `filters_or` then disjuncts the user match. Both AND together.
    // Never classify a partial prefix as missing/removed: a current re-invitation may be on an unread page.
    let match = findMatch(
      await fetchCurrentUserVoteResponses(req, this.microserviceProxy, { filters: [`vote_uid:${voteUid}`], failOnPartial: true, requestOptions })
    );

    // Legacy poll_id-only rows carry no `vote_uid` (GH #2985): fall back to a poll_id-scoped
    // query so a vote that surfaces in My Votes via the `getParentVoteId` fallback also resolves
    // here — otherwise the list/drawer divergence GH #2985 closed just moves one level down.
    // The query service supports a single `filters_or` group (spent on identity), so the two
    // scoped queries run sequentially. An unsubmitted canonical invitation must not hide a
    // submitted legacy ballot. Apply the same current/submitted precedence across both scopes,
    // retaining the canonical match on ties and never preferring a removed submission.
    if (!match || match.voter_removed || this.toMyVoteResponseStatus(match) !== VoteResponseStatus.RESPONDED) {
      const legacyRows = await fetchCurrentUserVoteResponses(req, this.microserviceProxy, {
        filters: [`poll_id:${voteUid}`],
        failOnPartial: true,
        requestOptions,
      });
      match = findMatch(match ? [match, ...legacyRows] : legacyRows);
    }

    if (!match) return null;

    // A legacy poll_id-only row carries no `vote_uid`, but `MyVoteResponse.vote_uid` is required —
    // normalize it to the validated parent key (`findMatch` guarantees `getParentVoteId(match) ===
    // voteUid`, the key the list surfaced this vote under) so the payload honors the shared
    // response contract. The cast still narrows the indexer's broader `vote_status` string
    // unchecked (pre-existing).
    const response = { ...match, vote_uid: voteUid } as MyVoteResponse;

    // Defensive: `r.uid` should always be populated by the indexer, but fall back to `vote_id`
    // (the v1 alias) if it isn't — logging the anomaly so we catch any indexer drift.
    if (!match.uid && match.vote_id) {
      logger.warning(req, 'get_my_vote_response', 'vote_response row missing uid; falling back to vote_id', { vote_uid: voteUid, vote_id: match.vote_id });
      response.uid = match.vote_id;
    }
    // Share My Votes' submitted-state contract before the Admin Mode projection drops submission timestamps.
    // Only the identity-matched current row is normalized; ballot ownership and privacy guards still apply.
    if (this.toMyVoteResponseStatus(match) === VoteResponseStatus.RESPONDED) {
      response.vote_status = IndexedVoteResponseStatus.RESPONDED;
    }
    // Admin Mode needs participation metadata, never a legacy index row's ballot content.
    // Named ballot inspection uses the privacy-checked my-ballot path instead.
    if (isImpersonating(req)) {
      return { uid: response.uid, vote_uid: response.vote_uid, vote_status: response.vote_status, voter_removed: response.voter_removed };
    }
    return response;
  }

  /**
   * Reads the caller's own current ballot for a vote (#4331), or null when they have no submitted ballot.
   * @description The response uid comes only from the identity-matched row (`getMyVoteResponse`), never from the
   * client, so on a pseudo-anonymous vote the caller still sees only their own ballot. The ballot is read from the
   * voting service rather than the query-service index, which omits ballot content on pseudo-anonymous votes.
   */
  public async getMyVoteBallot(req: Request, voteUid: string, options: { onEtag?: (etag: string) => void } = {}): Promise<MyVoteBallot | null> {
    const row = await this.getMyVoteResponse(req, voteUid);
    if (!row || row.voter_removed || row.vote_status !== IndexedVoteResponseStatus.RESPONDED) return null;

    if (isImpersonating(req)) {
      const vote = await this.getVoteById(req, voteUid);
      if (vote.pseudo_anonymity !== false) {
        throw new AuthorizationError('This ballot is private while impersonating a user.', {
          code: 'IMPERSONATION_BALLOT_PRIVATE',
          operation: 'get_my_vote_ballot',
          service: 'vote_service',
        });
      }
    }

    const ballotPath = `/vote_responses/${encodeURIComponent(row.uid)}`;
    let detail: VoteResponseDetail;
    let etag: string | undefined;
    if (options.onEtag) {
      const upstream = await this.microserviceProxy.proxyRequestWithResponse<VoteResponseDetail>(req, 'LFX_V2_SERVICE', ballotPath, 'GET');
      detail = upstream.data;
      etag = this.readEtag(upstream.headers);
    } else {
      detail = await this.microserviceProxy.proxyRequest<VoteResponseDetail>(req, 'LFX_V2_SERVICE', ballotPath, 'GET');
    }

    if (!detail) {
      throw new MicroserviceError('Vote ballot response body was empty', 502, 'VOTE_BALLOT_EMPTY', {
        operation: 'get_my_vote_ballot',
        service: 'vote_service',
        path: `/vote_responses/${encodeURIComponent(row.uid)}`,
      });
    }

    if (detail?.vote_uid && detail.vote_uid !== voteUid) {
      logger.warning(req, 'get_my_vote_ballot', 'Vote response belongs to a different vote, returning no ballot', {
        vote_uid: voteUid,
        vote_response_uid: row.uid,
      });
      return null;
    }

    // Handed over only once the row is known to be this vote's own ballot, so a mismatched row never leaks its ETag.
    if (etag !== undefined) {
      options.onEtag?.(etag);
    }

    return {
      vote_response_uid: row.uid,
      vote_uid: voteUid,
      abstained: detail?.abstained === true,
      poll_answers: (detail?.poll_answers ?? []).map((answer) => ({
        question_id: answer.question_id,
        prompt: answer.prompt,
        type: answer.type,
        user_choice: answer.user_choice ?? [],
        ranked_user_choice: answer.ranked_user_choice ?? [],
      })),
      comment_responses: (detail?.comment_responses ?? []).map((response) => ({ prompt_id: response.prompt_id, comment_text: response.comment_text })),
      vote_creation_time: detail?.vote_creation_time || undefined,
      // ITX's own answer (#4723); omitted when ITX omits it so the client can fall back to the vote's setting.
      ...(typeof detail?.can_change_vote === 'boolean' ? { can_change_vote: detail.can_change_vote } : {}),
    };
  }

  /**
   * Whether the caller's first submission would end the vote (#4726), read at submit time.
   * @description Only a current, pending row is checked upstream; anything else answers false without a read. The
   * response uid comes from the identity-matched row, never the client. `would_end_vote` is point-in-time and advisory,
   * and a voting service that predates it omits the field, which reads as false.
   */
  public async getMyWouldEndVote(req: Request, voteUid: string): Promise<boolean> {
    const row = await this.getMyVoteResponse(req, voteUid);
    if (!row || row.voter_removed || row.vote_status !== IndexedVoteResponseStatus.AWAITING_RESPONSE) return false;

    const detail = await this.microserviceProxy.proxyRequest<VoteResponseDetail>(
      req,
      'LFX_V2_SERVICE',
      `/vote_responses/${encodeURIComponent(row.uid)}`,
      'GET'
    );

    if (detail?.vote_uid && detail.vote_uid !== voteUid) {
      logger.warning(req, 'get_my_would_end_vote', 'Vote response belongs to a different vote, answering false', {
        vote_uid: voteUid,
        vote_response_uid: row.uid,
      });
      return false;
    }

    return detail?.would_end_vote === true;
  }

  // ============================================
  // Private Helpers
  // ============================================

  /** Builds the summary email's content from the aggregate results: question prompts, choice text, counts and percentages — never a per-voter breakdown. */
  private buildSummaryEmailContext(voteTitle: string, results: VoteResultsResponse): VoteSummaryEmailContext {
    // Privacy-held results omit the abstention count; never email incomplete totals as final results.
    if (results.results_held === true || results.num_abstained === undefined) {
      throw new MicroserviceError('Vote results are not available for a summary yet. Please try again.', 502, 'VOTE_RESULTS_UNAVAILABLE', {
        operation: 'send_vote_summary',
        service: 'vote_service',
      });
    }

    const questions = results.poll_results.map((pollResult) => {
      const choiceTextById = new Map(pollResult.question.choices.map((choice) => [choice.choice_id, choice.choice_text]));

      // Upstream serializes both tally arrays with `omitempty` (gen/http/vote/server/types.go) — a
      // ranked-choice question can omit `generic_choice_votes` entirely, and vice versa — so default
      // both before reading `.length`/`.reduce`, matching the shared results builders in vote.utils.ts.
      const genericChoiceVotes = pollResult.generic_choice_votes ?? [];
      const rankedChoiceVotes = pollResult.ranked_choice_votes ?? [];

      if (genericChoiceVotes.length > 0) {
        return {
          prompt: pollResult.question.prompt,
          choices: genericChoiceVotes.map((choice) => ({
            text: choiceTextById.get(choice.choice_id) ?? choice.choice_id,
            vote_count: choice.vote_count,
            percentage: `${Math.round(computeResultPercentage(choice.percentage, choice.vote_count, results.num_votes_cast || 0))}%`,
          })),
        };
      }

      // Ranked-choice question: no plurality tally exists, so first-choice (rank 1) counts stand
      // in as the closest equivalent to a vote count in a plain-text summary.
      const totalFirstChoice = rankedChoiceVotes.reduce((sum, choice) => sum + (choice.rank_counts.find((rank) => rank.rank === 1)?.count ?? 0), 0);
      return {
        prompt: pollResult.question.prompt,
        choices: rankedChoiceVotes.map((choice) => {
          const firstChoiceCount = choice.rank_counts.find((rank) => rank.rank === 1)?.count ?? 0;
          return {
            text: `${choiceTextById.get(choice.choice_id) ?? choice.choice_id} (first-choice votes)`,
            vote_count: firstChoiceCount,
            percentage: totalFirstChoice > 0 ? `${Math.round((firstChoiceCount / totalFirstChoice) * 100)}%` : '0%',
          };
        }),
      };
    });

    return {
      vote_title: voteTitle,
      num_recipients: results.num_recipients,
      num_votes_cast: results.num_votes_cast,
      num_abstained: results.num_abstained,
      questions,
    };
  }

  /** GETs a voting-service path, passing request options only when the caller set them. */
  private getUpstream<T>(req: Request, path: string, requestOptions?: ApiRequestOptions): Promise<T> {
    return requestOptions
      ? this.microserviceProxy.proxyRequest<T>(req, 'LFX_V2_SERVICE', path, 'GET', undefined, undefined, undefined, requestOptions)
      : this.microserviceProxy.proxyRequest<T>(req, 'LFX_V2_SERVICE', path, 'GET');
  }

  /** Reads a vote and its results through the results gate described on {@link getVoteResults}. */
  private async readVoteResults(
    req: Request,
    voteUid: string,
    options: { canWrite: boolean; requestOptions?: ApiRequestOptions }
  ): Promise<{ vote: Vote; results: VoteResultsResponse }> {
    const { requestOptions } = options;
    logger.debug(req, 'get_vote_results', 'Fetching vote results', { vote_uid: voteUid, can_write: options.canWrite });

    const path = `/votes/${this.encodeVoteUid(voteUid)}/results`;
    let vote: Vote;
    let results: VoteResultsResponse;
    if (options.canWrite) {
      [vote, results] = await Promise.all([
        this.getVoteById(req, voteUid, { requestOptions }),
        this.getUpstream<VoteResultsResponse>(req, path, requestOptions),
      ]);
    } else {
      vote = await this.getVoteById(req, voteUid, { requestOptions });
      await this.assertVoterCanReadResults(req, voteUid, vote, requestOptions);
      results = await this.getUpstream<VoteResultsResponse>(req, path, requestOptions);
    }

    // The API client maps an empty response body to null; a 200 with no payload is anomalous
    // (the upstream results contract always returns a body), so fail loudly — passing null
    // through would emit a 200 that the vote detail page renders as a genuine zero-response vote
    // ("No responses yet") instead of its error state.
    if (!results) {
      throw new MicroserviceError('Vote results response body was empty', 502, 'VOTE_RESULTS_EMPTY', {
        operation: 'get_vote_results',
        service: 'vote_service',
        path,
      });
    }

    // Fail closed: upstream always serializes the flag, so a missing value is treated as pseudo-anonymous (#3911).
    const pseudoAnonymous = vote.pseudo_anonymity !== false;
    if (pseudoAnonymous) {
      if (normalizePollStatus(vote.status) !== PollStatus.ENDED) {
        return { vote, results: this.toHeldVoteResults(req, voteUid, results) };
      }

      // Never infer "not held" from upstream: an ended vote with questions but no per-question
      // results means upstream is still holding, and must not render as a zero-response vote.
      if (results.results_held === true || (!results.poll_results?.length && (vote.poll_questions?.length ?? 0) > 0)) {
        logger.warning(req, 'get_vote_results', 'Upstream is still holding results for an ended pseudo-anonymous vote', {
          vote_uid: voteUid,
          upstream_results_held: results.results_held === true,
        });
        return { vote, results: this.toHeldVoteResults(req, voteUid, results) };
      }
    }

    // Aggregate bound: the upstream results contract has no pagination, so cap each prompt's responses
    // at N to keep the payload linear in prompt count rather than electorate size (defense against multi-MB
    // payloads). Named votes keep the most recent N; pseudo-anonymous votes keep the first N in comment-text
    // order. The pre-cap count is reported via total_responses so the UI can disclose truncation.
    for (const commentResult of results?.comment_results ?? []) {
      // Normalize to an array before touching length — this loop is the single aggregation point for
      // comment results, so it is the cheapest place to stay robust if `responses` is ever missing (deploy-order skew).
      const responses = commentResult.responses ?? [];
      commentResult.total_responses = responses.length;
      // A non-writer gets the same text-only payload on a named vote too (#4330): only vote managers
      // may see who wrote each comment, so the identity is stripped here rather than in the browser.
      if (pseudoAnonymous || !options.canWrite) {
        // Text only: `vote_id` equals the vote_response uid other endpoints expose, and
        // `vote_creation_time` / `abstained` (or recency order) could re-link a comment to its author.
        commentResult.responses = sortCommentResponsesByText(responses.map((response) => ({ comment_text: response.comment_text }))).slice(
          0,
          VOTE_COMMENT_RESULTS_MAX_RESPONSES_PER_PROMPT
        );
        continue;
      }
      commentResult.responses =
        responses.length > VOTE_COMMENT_RESULTS_MAX_RESPONSES_PER_PROMPT
          ? sortCommentResponsesByRecency(responses).slice(0, VOTE_COMMENT_RESULTS_MAX_RESPONSES_PER_PROMPT)
          : responses;
    }

    logger.debug(req, 'get_vote_results', 'Completed vote results fetch', {
      vote_uid: voteUid,
      can_write: options.canWrite,
      num_poll_results: results?.poll_results?.length ?? 0,
      num_votes_cast: results?.num_votes_cast,
      results_held: false,
    });

    return { vote, results };
  }

  /**
   * Non-writer results gate (#4330): the vote has ended, and the caller holds a `vote_response` row
   * for it that was not removed. Runs before upstream results are fetched, so a caller who fails it
   * never reaches the data. Mirrors the browser's `canVoterFetchVoteResults`, which never asks for
   * results outside these conditions, so a 403 here is only visible to direct API callers.
   */
  private async assertVoterCanReadResults(req: Request, voteUid: string, vote: Vote, requestOptions?: ApiRequestOptions): Promise<void> {
    if (normalizePollStatus(vote.status) !== PollStatus.ENDED) {
      throw new MicroserviceError('Results are available after the vote closes.', 403, 'FORBIDDEN', {
        operation: 'get_vote_results',
        service: 'vote_service',
        path: `/votes/${this.encodeVoteUid(voteUid)}/results`,
      });
    }

    const mine = await this.getMyVoteResponse(req, voteUid, requestOptions);
    if (!mine || mine.voter_removed) {
      throw new MicroserviceError("You do not have access to this vote's results.", 403, 'FORBIDDEN', {
        operation: 'get_vote_results',
        service: 'vote_service',
        path: `/votes/${this.encodeVoteUid(voteUid)}/results`,
      });
    }
  }

  /**
   * The enable PUT with its bounded 403-retry loop (GH-1637), shared by the standalone enable
   * route and the speculative create+open flow (GH-2826 passes the create-completion hint so
   * `enableVote` sleeps the remaining grace before this loop's attempt 1; no read probe precedes
   * it — GH-2729 pivot). Resolves once the PUT succeeds; rethrows the observed error on
   * exhaustion or non-retryable failure.
   */
  private async enableVoteWithRetry(req: Request, voteUid: string): Promise<void> {
    // Retry the enable PUT only on a 403: the enable route is authorized on `vote:{uid}`
    // (Heimdall openfga_check), and a freshly created vote's FGA tuple lags the create POST —
    // the voting service is observed to publish the indexer message before the fga-sync one
    // (verified in lfx-v2-voting-service). On the create+open path the caller slept
    // `fgaTuplePropagationGraceMs` first, so attempt 1 usually lands after the tuple write; the
    // 13 s deadline then spans OpenFGA's 10 s check-query cache TTL, so even a too-early first
    // attempt (its denial cached for the TTL) recovers on a post-expiry retry. The loop is also
    // the bounded safety net for callers enabling a vote they did not just create. A genuine
    // permission denial gets the same bounded retry and then surfaces unchanged — the BFF cannot
    // distinguish it from the gap.
    // One wall-clock deadline covers the retry grid, so the documented 13 s cap holds even
    // when a 403 is slow to return — attempt 1 is exempt (fixed 16 s slow-success budget, see
    // `enableFirstAttemptMaxDurationMs`); every retry PUT gets only the remaining budget as its
    // request timeout and each backoff sleep is truncated to the deadline.
    const deadline = Date.now() + VoteService.enableEndToEndMaxDurationMs;

    // Distinguishable exhaustion signal for security monitoring: a denied-and-exhausted
    // pattern is visible independent of the benign-race framing — the BFF cannot tell
    // the two apart (see the loop comment above). apiErrorHandler logs the rethrow when it
    // propagates (createVote's open path catches it into the created-draft return instead).
    const logExhaustedForbidden = (attempts: number) =>
      logger.warning(
        req,
        'enable_vote',
        'Enable PUT still 403 after bounded retries, surfacing — genuine denial and FGA replication lag are indistinguishable',
        { vote_uid: voteUid, attempts }
      );

    // No attempt cap: the wall-clock deadline (plus the budget-floor checks below) is the bound —
    // an attempt count can't size a slow-denial grid, and the 13 s deadline must be reachable on
    // fast denials too (a 600 ms-cadence grid needs ~20 attempts to span the check-cache TTL).
    for (let attempt = 1; ; attempt++) {
      try {
        await this.microserviceProxy.proxyRequestWithResponse<Vote>(
          req,
          'LFX_V2_SERVICE',
          `/votes/${this.encodeVoteUid(voteUid)}/enable`,
          'PUT',
          undefined,
          undefined,
          undefined,
          { timeoutMs: attempt === 1 ? VoteService.enableFirstAttemptMaxDurationMs : Math.max(deadline - Date.now(), 1) }
        );
        break;
      } catch (error) {
        // ITX answers any non-disabled poll with 400 "poll is already enabled" — including an ended
        // one, indistinguishable here without a refetch (cosmetic cost: a success toast on an
        // already-ended vote; the list renders the server's status, which the carrier only overlays
        // while the index row is still disabled). Enable is semantically idempotent, so the signature
        // is success: a double-open or a 408-after-PutPoll (response lost after the write landed) must
        // not report an opened vote as failed. The match is a substring check on ITX's exact
        // verified message (ITX main/polling.go:1865 returns {"code":"400","message":"poll is
        // already enabled"} — the code field is just the HTTP status, no stable error code exists
        // to match instead), tightened from the bare "already enabled" to reduce the set of
        // colliding messages. It is still a substring match, not an anchored one; a wording change
        // misses loudly, reverting to the pre-fix failure rather than a wrong success — fail-safe.
        const alreadyEnabled = error instanceof MicroserviceError && error.statusCode === 400 && error.message.includes('poll is already enabled');
        if (alreadyEnabled) {
          logger.debug(req, 'enable_vote', 'Enable PUT answered "already enabled" — treating as success (enable is idempotent)', {
            vote_uid: voteUid,
            attempt,
          });
          return;
        }
        const retryableForbidden = error instanceof MicroserviceError && error.statusCode === 403;
        const budgetLeftMs = deadline - Date.now();
        if (!retryableForbidden || budgetLeftMs <= 0) {
          if (retryableForbidden) {
            logExhaustedForbidden(attempt);
          }
          throw error;
        }
        const delayMs = Math.min(VoteService.enableRetryDelayMs, budgetLeftMs);
        // Re-check what the backoff leaves before looping: a remainder under the minimum viable
        // request budget dooms the next PUT to a sub-round-trip timeout whose 408 would replace
        // the 403 actually observed — and skip the exhaustion warning, since a 408 is not
        // `retryableForbidden`. Emit the signal and rethrow the 403 rather than issue a request
        // that cannot complete.
        if (budgetLeftMs - delayMs < MIN_VIABLE_REQUEST_BUDGET_MS) {
          logExhaustedForbidden(attempt);
          throw error;
        }
        logger.debug(req, 'enable_vote', 'Enable PUT returned 403, retrying to allow for possible FGA replication lag', {
          vote_uid: voteUid,
          attempt,
          next_retry_ms: delayMs,
        });
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        // The sleep itself can resume late under event-loop load — same floor as the pre-sleep
        // check above, re-verified against what the backoff actually left.
        if (deadline - Date.now() < MIN_VIABLE_REQUEST_BUDGET_MS) {
          logExhaustedForbidden(attempt);
          throw error;
        }
      }
    }
  }

  /**
   * Batch-enriches rows via the ungated query-service lookup — the gated `/projects/:uid` path 403s for
   * committee writers without a project viewer relation, leaving foundation rows without slug/tier.
   */
  private async enrichWithProjectMetadata(req: Request, votes: Vote[]): Promise<Vote[]> {
    const projectsByUid = await this.projectService.getProjectsByIds(
      req,
      votes.map((vote) => vote.project_uid)
    );

    return votes.map((vote) => {
      const project = projectsByUid.get(vote.project_uid);
      if (!project) return vote;
      return {
        ...vote,
        project_name: project.name || vote.project_name,
        project_slug: project.slug || vote.project_slug,
        is_foundation: computeIsFoundation(project),
        parent_project_uid: project.parent_uid || vote.parent_project_uid,
      };
    });
  }

  /** The first `status:<x>` filter clause whose value normalizes to a known `PollStatus`, or null. */
  private getRecognizedStatusFilter(query: Record<string, unknown>): PollStatus | null {
    const rawFilters = query['filters'];
    const filters = Array.isArray(rawFilters) ? rawFilters : [rawFilters];
    for (const clause of filters) {
      const status = this.parseStatusFilterClause(clause);
      if (status) return status;
    }
    return null;
  }

  private parseStatusFilterClause(clause: unknown): PollStatus | undefined {
    return typeof clause === 'string' && clause.startsWith('status:') ? normalizePollStatus(clause.slice('status:'.length)) : undefined;
  }

  /** The first `poll_type:<x>` filter clause whose nonblank value normalizes to a known `PollType`, or null. */
  private getRecognizedPollTypeFilter(query: Record<string, unknown>): PollType | null {
    const rawFilters = query['filters'];
    const filters = Array.isArray(rawFilters) ? rawFilters : [rawFilters];
    for (const clause of filters) {
      const pollType = this.parsePollTypeFilterClause(clause);
      if (pollType) return pollType;
    }
    return null;
  }

  // A blank clause value stays an upstream term: only an explicit method selects the local predicate.
  private parsePollTypeFilterClause(clause: unknown): PollType | undefined {
    if (typeof clause !== 'string' || !clause.startsWith('poll_type:')) return undefined;
    const value = clause.slice('poll_type:'.length);
    return value.trim() ? normalizeVotePollType(value) : undefined;
  }

  /**
   * Rejects a pass-through clause list that is neither one clause nor a list of nonblank `field:value`
   * clauses (#6971). Express parses bracketed keys (`filters_or[a]=`) as an object, and the upstream
   * client would serialize that as `[object Object]`, so it must fail loudly instead. Also rejects more than
   * `VOTE_GROUP_FILTER_MAX` distinct clauses, counted after trimming as status-counts and the summary count
   * groups (#7736). Only the count is normalized: `query` is forwarded upstream unchanged.
   */
  private assertFilterClauseList(query: Record<string, unknown>, key: 'filters_or', operation: string): void {
    const value = query[key];
    if (value === undefined) return;
    const clauses: unknown[] = Array.isArray(value) ? value : [value];
    const toTrimmedClause = (clause: unknown): string | null => {
      if (typeof clause !== 'string') return null;
      const separator = clause.indexOf(':');
      if (separator < 0) return null;
      const field = clause.slice(0, separator).trim();
      const fieldValue = clause.slice(separator + 1).trim();
      return field && fieldValue ? `${field}:${fieldValue}` : null;
    };
    const distinctClauses = new Set(clauses.map(toTrimmedClause));
    if (distinctClauses.size === 0 || distinctClauses.has(null) || distinctClauses.size > VOTE_GROUP_FILTER_MAX) {
      throw ServiceValidationError.forField(key, `Expected 1 to ${VOTE_GROUP_FILTER_MAX} nonblank field:value clauses`, { operation, service: 'vote_service' });
    }
  }

  /** Offset pages and totals must reject incomplete scans rather than silently undercount. */
  private async fetchScopedIndexedVotes(req: Request, upstreamParams: Record<string, unknown>): Promise<Vote[]> {
    const status = this.getRecognizedStatusFilter(upstreamParams);
    const pollType = this.getRecognizedPollTypeFilter(upstreamParams);
    const params = { ...upstreamParams };
    if (status || pollType) {
      // Preserve every other upstream filter, but do not discard mixed-case or missing-type rows before normalization.
      const rawFilters = params['filters'];
      const filters = Array.isArray(rawFilters) ? rawFilters : [rawFilters];
      const remaining = filters.filter(
        (clause) => (!status || this.parseStatusFilterClause(clause) !== status) && (!pollType || this.parsePollTypeFilterClause(clause) !== pollType)
      );
      if (remaining.length) params['filters'] = remaining;
      else delete params['filters'];
    }
    const drained = await fetchAllQueryResources<IndexedVote>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<IndexedVote>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          type: 'vote',
          page_size: VoteService.voteListUpstreamPageSize,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    const votes = drained.map((vote) => this.normalizeIndexedVote(req, vote));
    return status || pollType
      ? votes.filter((vote) => (!status || normalizePollStatus(vote.status) === status) && matchesVotePollTypeFilter(vote, pollType))
      : votes;
  }

  /**
   * Drains every `vote_response` row for a vote, under both the current and legacy parent keys.
   * Shared by the reminder list and the voter list. failOnPartial: a truncated page set would
   * silently leave voters out of either list.
   */
  private async fetchVoteResponseRows(req: Request, voteUid: string): Promise<IndexedVoteResponse[]> {
    return fetchAllQueryResources<IndexedVoteResponse>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<IndexedVoteResponse>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'vote_response',
          filters_or: [`vote_uid:${voteUid}`, `poll_id:${voteUid}`],
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
  }

  /**
   * Builds the held results payload for a pseudo-anonymous vote (#3916): participation counts and
   * the deadline only. Fields are copied by allowlist so nothing else upstream returns can leak.
   */
  private toHeldVoteResults(req: Request, voteUid: string, results: VoteResultsResponse): VoteResultsResponse {
    logger.debug(req, 'get_vote_results', 'Completed vote results fetch', {
      vote_uid: voteUid,
      num_votes_cast: results.num_votes_cast,
      results_held: true,
    });

    return {
      num_recipients: results.num_recipients,
      num_votes_cast: results.num_votes_cast,
      poll_end_time: results.poll_end_time,
      ...(results.poll_end_time_timezone !== undefined && { poll_end_time_timezone: results.poll_end_time_timezone }),
      poll_results: [],
      comment_results: [],
      results_held: true,
    };
  }

  /** Maps a `vote_response` row on a named vote to the voter list's projection (#3911). */
  private toVoteVoter(row: IndexedVoteResponse & { uid: string }): VoteVoter {
    const submitted = this.isVoteResponseSubmitted(row);
    let status = VoteVoterStatus.NOT_VOTED;
    if (submitted) {
      status = row.abstained === true ? VoteVoterStatus.ABSTAINED : VoteVoterStatus.VOTED;
    }

    return {
      uid: row.uid,
      user_name: row.user_name,
      user_email: row.user_email,
      username: row.username,
      user_org_name: row.user_org_name,
      user_role: row.user_role,
      user_voting_status: row.user_voting_status,
      profile_picture: row.profile_picture,
      status,
      submitted_at: row.vote_creation_time || undefined,
      poll_answers: row.poll_answers?.map((answer) => ({
        ...answer,
        user_choice: answer.user_choice ?? [],
        ranked_user_choice: answer.ranked_user_choice ?? [],
      })),
      comment_responses: row.comment_responses,
    };
  }

  /**
   * Maps a `vote_response` row on a pseudo-anonymous vote to a participation-only row (#3916). Fields
   * are copied by allowlist: no `uid`, ballot content, abstention, submission time or contact details,
   * and an abstainer counts as `responded`.
   */
  private toVoteParticipationVoter(row: IndexedVoteResponse): VoteParticipationVoter {
    return {
      user_name: row.user_name,
      user_org_name: row.user_org_name,
      user_role: row.user_role,
      user_voting_status: row.user_voting_status,
      status: this.isVoteResponseSubmitted(row) ? 'responded' : 'pending',
    };
  }

  /**
   * A row with a submission time, or marked `responded` or ITX's `ended`, has been submitted.
   * An `ended` response is a ballot submitted before closure, even without a timestamp.
   */
  private isVoteResponseSubmitted(row: IndexedVoteResponse): boolean {
    return !!row.vote_creation_time || row.vote_status === IndexedVoteResponseStatus.RESPONDED || row.vote_status === IndexedVoteResponseStatus.ENDED;
  }

  /**
   * The later of `current` and this row's known indexed ballot time (#6220): a submitted row's parseable `vote_creation_time`.
   * This does not independently verify the latest ballot edit. A row that is not submitted, or has no parseable time, leaves `current` unchanged.
   */
  private latestSubmittedAt(row: IndexedVoteResponse, current: number | undefined): number | undefined {
    const submittedAt = this.isVoteResponseSubmitted(row) ? Date.parse(row.vote_creation_time ?? '') : Number.NaN;
    if (!Number.isFinite(submittedAt)) return current;
    return current === undefined ? submittedAt : Math.max(current, submittedAt);
  }

  /**
   * The viewer's response on one of their own `vote_response` rows, for My Votes (#6940).
   * @description Submitted rows, and ITX's `ended` (a ballot submitted before the vote closed), are RESPONDED.
   * `awaiting_response` and `awaiting_response_but_poll_ended` confirm an uncast ballot. Anything else is unknown.
   */
  private toMyVoteResponseStatus(row: IndexedVoteResponse): VoteResponseStatus | undefined {
    if (this.isVoteResponseSubmitted(row)) return VoteResponseStatus.RESPONDED;
    if (row.vote_status === IndexedVoteResponseStatus.AWAITING_RESPONSE || row.vote_status === IndexedVoteResponseStatus.AWAITING_RESPONSE_BUT_POLL_ENDED) {
      return VoteResponseStatus.AWAITING_RESPONSE;
    }
    return undefined;
  }

  /**
   * Normalizes a vote from the query service indexer shape (vote_uid) to the
   * canonical REST shape (uid). The voting service indexes votes with `vote_uid`
   * while the REST API returns `uid` — these are the same value, different field names.
   * Canonicalizes recognized statuses so row actions agree with normalized filtering.
   */
  private normalizeIndexedVote(req: Request, raw: IndexedVote): Vote {
    const uid = raw.uid || raw.vote_uid;
    if (!uid) {
      logger.warning(req, 'normalize_indexed_vote', 'Indexed vote missing uid and vote_uid', {
        name: raw.name,
      });
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { vote_uid: _discard, ...rest } = raw;
    return { ...rest, uid: uid ?? '', status: normalizePollStatus(rest.status) ?? rest.status };
  }

  // encodeURIComponent leaves `.` untouched, so reject exact dot segments — otherwise
  // the fetch URL parser normalizes `/votes/..` to `/`, reshaping the upstream path.
  private encodeVoteUid(uid: string): string {
    if (uid === '.' || uid === '..') {
      throw ServiceValidationError.forField('uid', 'Invalid vote UID', { operation: 'encode_vote_uid', service: 'vote_service' });
    }
    return encodeURIComponent(uid);
  }

  /**
   * Reads the ETag off an upstream response's headers.
   * @description The value is the record's revision, passed on exactly as upstream sent it. `0` is a real revision
   * (a record nobody has written since revisions began), so it is only ever compared against `undefined`. Upstream
   * sends none until its ITX revision change is deployed, which is how callers know to leave the write unconditional.
   */
  private readEtag(headers: Record<string, string> | undefined): string | undefined {
    const etag = headers?.[HTTP_HEADERS.ETAG.toLowerCase()] ?? headers?.[HTTP_HEADERS.ETAG];
    return etag === undefined || etag === '' ? undefined : etag;
  }

  /** The `If-Match` header for an update. A weak `W/"…"` value is Express's body hash, not a revision, so it is dropped. */
  private ifMatchHeaders(ifMatch: string | undefined): Record<string, string> | undefined {
    const etag = ifMatch?.trim();
    return etag && !etag.startsWith('W/') ? { [HTTP_HEADERS.IF_MATCH]: etag } : undefined;
  }

  /** Client-requested page size for getVotes' internal slicing — first value wins; missing/invalid → the default; capped at the upstream max so a client can't pull an unbounded slice in one response. */
  private parseVoteListPageSize(raw: unknown): number {
    const value = Array.isArray(raw) ? raw[0] : raw;
    const parsed = Number.parseInt(typeof value === 'string' ? value : '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, VoteService.voteListUpstreamPageSize) : VoteService.voteListDefaultPageSize;
  }

  /** Decodes getVotes' opaque `offset:<n>` page token — an omitted token starts at the first page; an explicit-but-malformed one (garbage, foreign cursor) is a 400, never a silent fallback for a bad explicit value (committee-activity's `decodePageToken` rule): silently restarting at page 1 would hand a page-2 caller page 1's rows labeled as page 2. */
  private parseVoteListOffset(raw: unknown): number {
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value === undefined) {
      return 0;
    }
    const match = typeof value === 'string' ? /^offset:(\d+)$/.exec(value) : null;
    if (!match) {
      throw ServiceValidationError.forField('page_token', 'page_token is malformed', { operation: 'get_votes', service: 'vote_service' });
    }
    // \d+ also passes 309+-digit tokens whose parseInt overflows float64 to Infinity (and
    // 16+-digit ones to unsafe integers) — slice() would answer those with an empty terminal
    // page instead of the malformed-token 400 this decoder promises.
    const offset = Number.parseInt(match[1], 10);
    if (!Number.isSafeInteger(offset)) {
      throw ServiceValidationError.forField('page_token', 'page_token is malformed', { operation: 'get_votes', service: 'vote_service' });
    }
    return offset;
  }
}
