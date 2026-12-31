// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MY_VOTES_RESPONSE_TAB,
  VOTE_DEADLINE_GROUP,
  VOTE_DEADLINE_TONE,
  VOTE_DETAIL_SUMMARY_CARD_ACTIONS,
  VOTE_LIST_OUTCOME_STATE,
  VOTE_LIST_OUTCOME_TAG,
  VOTE_LIST_ROW_ACTION,
  VOTE_LIST_QUORUM_TONE,
  VOTE_LIST_ROW_MIDDLE_KIND,
  VOTE_NEXT_STEP_KIND,
  VOTE_STATUS_GROUP,
} from '../constants/vote.constants';
import type {
  CondorcetOutcome,
  IndexedVoteResponseStatus,
  IndividualVoteStatus,
  PollStatus,
  PollType,
  VoteResponseStatus,
  VoteRowParticipationState,
  VoteSort,
  VoteVoterStatus,
} from '../enums/poll.enum';
import type { PaginatedResponse } from './api.interface';
import type { TagSeverity } from './components.interface';
import type { CommitteeReference } from './committee.interface';
import type { GroupsIOMailingList } from './mailing-list.interface';

/** Complete authorization-scoped management totals at one server time snapshot. */
export interface VoteSummary {
  active_votes: number;
  closing_soon: number;
  /** RFC3339 snapshot used to evaluate the closing window. */
  as_of: string;
  /**
   * Open votes below their quorum that close within `VOTE_DEADLINE_SOON_DAYS` of `as_of` (#6781), closing soonest first.
   * @description Only votes the caller can manage (per-vote writer access) are listed, so the next-step banner (#6223) can name them.
   */
  below_quorum_closing_soon: VoteBelowQuorumSummary[];
  /**
   * Open votes of every voting type that close within `VOTE_DEADLINE_SOON_DAYS` of `as_of` (deadline not yet passed) and still have
   * invited voters who haven't voted (#6223), closing soonest first. Only votes the caller can manage (per-vote writer access) are listed.
   */
  closing_soon_awaiting_votes: VoteAwaitingVotesSummary[];
  /**
   * Open votes that close within the same window but whose participation counts are unknown (counting, unavailable or count only),
   * so they may still miss voters (#6223). An anonymous count, not writer-filtered; the banner never claims all quiet while it is above 0.
   */
  closing_soon_unknown_counts: number;
  /**
   * Open votes in the same window that still miss voters but that the caller cannot manage (#6223), so the banner cannot name them.
   * An anonymous count of the closing-soon candidates the writer check dropped; the banner never claims all quiet while it is above 0.
   */
  closing_soon_unmanaged: number;
  /** Responses and invited voters summed over the open votes in scope with known counts (#6223), for the average turnout. */
  open_turnout: VoteTurnoutTotals;
  /** Earliest deadline after `as_of` among the open votes in scope (#6223), or null when none has one. */
  next_close_time: string | null;
  /** Drafts not sent to voters yet (#7445), oldest save first, undated ones last. Only votes the caller can manage (per-vote writer access) are listed. */
  draft_votes: VoteDraftSummary[];
  /**
   * Votes whose trusted closure is less than `VOTE_RESULTS_READY_DAYS` before `as_of` (#7445), newest first; a vote closed early counts
   * from the day it was closed. Only votes the caller can manage (per-vote writer access) are listed.
   */
  recently_closed_votes: VoteRecentlyClosedSummary[];
}

/** One draft (#7445), as listed by `GET /api/votes/summary`. */
export interface VoteDraftSummary {
  uid: string;
  name: string;
  /** When the draft was last saved (RFC3339), else when it was created; null when neither is known */
  saved_at: string | null;
}

/** One recently closed vote (#7445), as listed by `GET /api/votes/summary`. */
export interface VoteRecentlyClosedSummary {
  uid: string;
  name: string;
  /** When the vote really closed (RFC3339), early closes included */
  closed_at: string;
}

/** The votes summary's drafts and recent closes (#7445), before the writer check. */
export interface VoteSummaryFollowUps {
  /** Oldest save first, undated ones last */
  drafts: VoteDraftSummary[];
  /** Newest first */
  recentlyClosed: VoteRecentlyClosedSummary[];
}

/** One open vote below its quorum that closes soon (#6781), as listed by `GET /api/votes/summary`. */
export interface VoteBelowQuorumSummary {
  uid: string;
  name: string;
  /** The vote's deadline as indexed (RFC3339) */
  end_time: string;
  /** The vote's quorum, a percentage of invited voters */
  quorum_percentage: number;
  /** More responses needed to reach the quorum, as the vote detail page counts them */
  votes_needed: number;
  /** Invited voters who have not responded yet */
  not_responded: number;
}

/** One open vote, of any voting type, that closes soon and still has invited voters who haven't voted (#6223), as listed by `GET /api/votes/summary`. */
export interface VoteAwaitingVotesSummary {
  uid: string;
  name: string;
  /** The vote's deadline as indexed (RFC3339) */
  end_time: string;
  /** IANA time zone the deadline was set in, for the extend dialog; absent on legacy votes */
  end_time_timezone?: string;
  /** Responses received, abstentions included */
  responses: number;
  /** Invited electorate */
  invited: number;
  /** Invited voters who have not responded yet */
  not_responded: number;
  /** More responses needed for quorum; non-null only for a Majority vote with a quorum that it has not reached */
  votes_needed_for_quorum: number | null;
}

/** Responses and invited voters summed over a set of votes (#6223). */
export interface VoteTurnoutTotals {
  responses: number;
  invited: number;
}

/** What the votes summary needs from the drained vote set for the next-step banner (#6223), before the writer check. */
export interface VoteSummaryAttention<T extends Vote = Vote> {
  /** Open votes closing within `VOTE_DEADLINE_SOON_DAYS` with known counts and at least one invited voter who hasn't voted, soonest first */
  closingSoonCandidates: T[];
  /** Open votes in the same window whose counts are unknown */
  closingSoonUnknownCounts: number;
  /** Turnout over open votes with known counts against a positive electorate */
  openTurnout: VoteTurnoutTotals;
  /** Earliest future deadline among open votes, as indexed */
  nextCloseTime: string | null;
}

/** Kind of the votes list's next-step banner (#6223). */
export type VoteNextStepKind = (typeof VOTE_NEXT_STEP_KIND)[keyof typeof VOTE_NEXT_STEP_KIND];

/** Me lens: open votes still need the viewer's ballot (#6223). */
export interface VoteMePendingNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.ME_PENDING;
  /** The Needs your vote count */
  needsVote: number;
  /** The Open count */
  openCount: number;
  /** The needs-vote vote with the earliest deadline, or null when none has a parseable deadline */
  nextVote: Vote | null;
}

/** Me lens: every open vote has the viewer's ballot (#6223). */
export interface VoteMeCaughtUpNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP;
  openCount: number;
}

/** Managers: votes close soon and still miss voters (#6223). */
export interface VoteClosingSoonNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.CLOSING_SOON;
  /** Soonest first; never empty */
  votes: VoteAwaitingVotesSummary[];
  /** Turnout summed over `votes` */
  turnout: VoteTurnoutTotals;
  /** Voters who haven't voted, summed over `votes` */
  notResponded: number;
}

/** Managers: drafts have not been sent to voters yet (#7445). */
export interface VoteDraftsNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.DRAFTS;
  count: number;
  oldest: VoteDraftSummary;
}

/** Managers: votes closed in the last `VOTE_RESULTS_READY_DAYS` days (#7445). */
export interface VoteResultsReadyNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.RESULTS_READY;
  /** Newest first; never empty */
  votes: VoteRecentlyClosedSummary[];
}

/** Managers: open votes exist and none needs attention (#6223). */
export interface VoteAllQuietNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.ALL_QUIET;
  openCount: number;
  turnout: VoteTurnoutTotals;
  /** Earliest future deadline, or null when unknown */
  nextCloseTime: string | null;
}

/** Managers: the votes summary failed to load (#6223). */
export interface VoteSummaryErrorNextStep {
  kind: typeof VOTE_NEXT_STEP_KIND.SUMMARY_ERROR;
}

/** One state of the votes list's next-step banner (#6223). */
export type VoteNextStep =
  | VoteMePendingNextStep
  | VoteMeCaughtUpNextStep
  | VoteClosingSoonNextStep
  | VoteDraftsNextStep
  | VoteResultsReadyNextStep
  | VoteAllQuietNextStep
  | VoteSummaryErrorNextStep;

/** Round icon the next-step banner draws where a state has no ring (#7445). */
export interface VoteNextStepIcon {
  /** Font Awesome classes */
  icon: string;
  /** Background and text colour classes of the circle */
  toneClass: string;
}

/** Ring drawn by the next-step banner (#6223): a turnout or progress gauge. */
export interface VoteNextStepRing {
  /** Percentage from 0 to 100 */
  value: number;
  /** Accessible name of the gauge */
  label: string;
  /** `accent` (blue) or a fixed `level` colour */
  tone: 'accent' | 'level';
  level: 'high' | 'mid' | null;
}

/** A closing-soon vote as the next-step banner shows it (#6223): the summary entry plus its deadline text in lower case. */
export interface VoteNextStepClosingRow extends VoteAwaitingVotesSummary {
  /** e.g. "closes in 7h" */
  deadline: string;
}

/** One run of the next-step banner's detail line (#6223); vote names are `strong`. */
export interface VoteNextStepTextPart {
  text: string;
  strong: boolean;
}

/** Custom fields on a next-step banner Remind menu item (#6223), read by its item template. */
export interface VoteNextStepRemindMenuRow {
  /** Second line, e.g. "5 haven't voted · closes in 7h" */
  detail: string;
  /** `data-testid` for the row */
  testId: string;
}

/** Input of `buildVoteManagerNextStep` (#6223). */
export interface VoteManagerNextStepInput {
  summary: VoteSummary;
  /** Evaluation instant in epoch ms */
  nowMs: number;
  /** New deadlines of votes extended on this page, by uid, applied until the summary catches up */
  extendedEndTimes: ReadonlyMap<string, string>;
  /** Votes closed on this page: dropped from the banner even while the summary still lists them as open */
  closedVoteUids: ReadonlySet<string>;
  /** Indexed deadlines of votes closed on this page that the index has not confirmed as ended yet, in the current scope and filters */
  unconfirmedClosedDeadlines: readonly string[];
  /** Whether the viewer can see the Drafts tab (#7445); without it drafts are skipped */
  includeDrafts?: boolean;
  /** Votes closed on this page, in the summary's scope, that the summary may not list yet (#7445) */
  closedHere?: readonly VoteRecentlyClosedSummary[];
  /** Votes opened in this browser session (#7445): never counted as drafts, even while the summary still lists them as such */
  openedVoteUids?: ReadonlySet<string>;
}

/**
 * Extends and closes made on this page that the search index may not show yet (#7445), beside the last votes summary read.
 * @description Immutable: `recordVoteExtended`, `recordVoteClosed` and `settleVotePendingChanges` each return a new object.
 */
export interface VotePendingChanges {
  /** New deadlines of votes extended here, by uid, applied to the next-step banner until the votes summary agrees */
  readonly extendedEndTimes: ReadonlyMap<string, string>;
  /**
   * While above 0 (epoch ms), a vote extended here may still have its old deadline as the votes summary's next close, so the manager
   * banner leaves that time out. Cleared by the first summary requested at or after it.
   */
  readonly extendSettlesAtMs: number;
  /** Votes closed here, by uid, dropped from the next-step banner even while the votes summary still lists them as open; a close is final */
  readonly closedVotes: ReadonlyMap<string, Vote>;
  /**
   * Deadlines of votes closed here since the last votes summary landed. The status counts can confirm a close before the summary
   * reload does, so a held summary must not show a closed vote's old deadline as the next close until it is replaced.
   */
  readonly closedDeadlinesSinceSummary: readonly string[];
  /** The last votes summary read and the scope it was read for, compared by identity: a same-scope reload keeps the banner on it */
  readonly lastSummary: { readonly scope: object; readonly summary: VoteSummary } | null;
}

/** A votes summary that just landed, as `settleVotePendingChanges` reads it (#7445). */
export interface VoteSummarySettlement {
  /** Scope the summary was requested for */
  scope: object;
  summary: VoteSummary;
  /** When the summary was requested, in epoch ms */
  requestedAtMs: number;
  /** Evaluation instant in epoch ms */
  nowMs: number;
}

/** Input of `buildVoteMeNextStep` (#6223); every list comes from the same scope as the tab counts. */
export interface VoteMeNextStepInput {
  /** Rows of the Needs your vote tab */
  needsVote: readonly Vote[];
  /** Rows of the Open tab */
  openVotes: readonly Vote[];
  /** The Open tab count */
  openCount: number;
}

/**
 * Per-status vote totals for the votes table's status tabs (#3687).
 * @description Buckets use the normalized poll status. `all` counts every vote in the matching
 * collection, including rows whose status is unrecognized after normalization, so it equals the
 * All-tab list total; unrecognized rows fall into no per-status bucket.
 */
export interface VoteStatusCounts {
  all: number;
  active: number;
  disabled: number;
  ended: number;
  /** Me lens only (#6940): votes the viewer has submitted a response to, abstentions included. Management counts never set it. */
  voted?: number;
  /** Me lens only (#6940): votes still confirmed as awaiting the viewer's response. Votes with an unknown response count in neither field. */
  not_voted?: number;
}

/** Management count response; reconciliation metadata is kept separate from the numeric bucket interface. */
export interface VoteStatusCountsResponse extends VoteStatusCounts {
  /** Requested vote IDs' authorized membership-index statuses, independently of title search; null means absent or unknown. */
  indexed_statuses?: Record<string, PollStatus | null>;
}

/** Closing-filtered lists carry their authoritative pre-pagination count. */
export interface VoteListResponse extends PaginatedResponse<Vote> {
  total_records?: number;
  /** BFF sort cutoff in epoch milliseconds; reuse when applying page-local overlays. */
  sort_as_of?: number;
}

/**
 * Filter state for the votes dashboard table
 * @description Emitted by the votes table when search/filter controls change
 */
export interface VoteFilterState {
  /** Search term for name typeahead */
  search: string;
  /** Status filter (active, disabled, ended) */
  status: PollStatus | null;
  /** Group/committee name filter */
  group: string | null;
  /** Several group/committee names, any of which matches (#6219 redesign, at most `VOTE_GROUP_FILTER_MAX`); when non-empty it replaces `group`. */
  groups?: readonly string[];
  /** Voting method filter; null or absent means All Voting Types. A missing stored `poll_type` matches {@link PollType.GENERIC}. */
  pollType?: PollType | null;
  /** List order (#6568); absent means the BFF's canonical recency order. */
  sort?: VoteSort;
}

/** One option in the votes table's Sort menu (#6568). */
export interface VoteSortOption {
  value: VoteSort;
  label: string;
}

/** Custom fields on a Sort menu item, read by its item template (#6568). */
export interface VoteSortMenuRow {
  /** Visible option text; the item's `label` is PrimeNG's `aria-label` and also carries the selected state */
  optionLabel: string;
  /** `data-testid` for the row, since the template replaces PrimeNG's own item markup */
  testId: string;
  /** Whether this option is the current sort */
  selected: boolean;
}

/**
 * User's vote/poll participation
 * @description Represents a user's participation in a poll - aligns with lfx-pcc VoteResponse
 */
export interface UserVote {
  /** Unique poll identifier */
  poll_id: string;
  /** Display name of the poll */
  poll_name: string;
  /** Poll type (generic, condorcet_irv, instant_runoff_vote, meek_stv) */
  poll_type: PollType;
  /** Current status of the poll */
  poll_status: PollStatus;
  /** Associated committees with allowed voting statuses */
  committees: CommitteeReference[];
  /** Poll deadline/end time */
  end_time: string;
  /** User's voting status */
  vote_status: VoteResponseStatus;
  /** Timestamp when user submitted their vote (null if not voted) */
  vote_creation_time: string | null;
}

/**
 * Choice/option within a poll question
 * @description Aligns with lfx-pcc UserChoice interface
 */
export interface UserChoice {
  /** Unique choice identifier */
  choice_id: string;
  /** Display text for the choice */
  choice_text: string;
  /** Optional value for the choice */
  choice_value?: number;
  /** Optional rank for ranked-choice voting */
  choice_rank?: number;
}

/**
 * Question in a poll
 * @description Aligns with lfx-pcc PollQuestion interface
 */
export interface PollQuestion {
  /** Unique question identifier */
  question_id: string;
  /** Question text/prompt */
  prompt: string;
  /** Question type (single_choice, multiple_choice) */
  type: string;
  /** Available choices for this question */
  choices: UserChoice[];
  /** Total number of voters who answered this question */
  total_voters?: number;
}

/**
 * User's answer to a poll question
 * @description Aligns with lfx-pcc PollAnswer interface
 */
export interface PollAnswer {
  /** Question text/prompt */
  prompt: string;
  /** Question identifier */
  question_id: string;
  /** Question type */
  type: string;
  /** User's selected choices */
  user_choice: UserChoice[];
  /** User's ranked choices (for ranked-choice voting) */
  ranked_user_choice: UserChoice[];
  /** Total voters for this question */
  total_voters?: number;
}

/** Indexed answer wire format: upstream omits empty choice arrays. */
export interface IndexedPollAnswer extends Omit<PollAnswer, 'user_choice' | 'ranked_user_choice'> {
  /** Selected choices for non-ranked questions; omitted when empty */
  user_choice?: UserChoice[];
  /** Ranked choices for ranked questions; omitted when empty */
  ranked_user_choice?: UserChoice[];
}

/**
 * Vote breakdown statistics for closed votes (generic/plurality voting)
 * @description Maps choice_id to vote count
 */
export interface GenericChoiceVotes {
  [choice_id: string]: number;
}

/**
 * Comment prompt on a vote's read model
 * @description Aligns with upstream poll_comment_prompts entries
 */
export interface PollCommentPrompt {
  /** Comment prompt identifier */
  prompt_id: string;
  /** Comment prompt text */
  prompt: string;
}

/**
 * Extended vote details for the vote drawer view
 * @description Contains full vote information including questions, options, and results
 */
export interface VoteDetails extends UserVote {
  /** Description of the vote */
  description?: string;
  /** Person who created/proposed the vote */
  creator?: string;
  /** Link to discussion thread */
  discussion_link?: string;
  /** Questions in this poll */
  poll_questions: PollQuestion[];
  /** Optional comment prompts for voter feedback */
  poll_comment_prompts?: PollCommentPrompt[];
  /** User's submitted answers (null if not voted) */
  poll_answers?: PollAnswer[];
  /** Total number of voting invitations sent */
  total_voting_request_invitations?: number;
  /** Number of responses received */
  num_response_received?: number;
  /** Vote results for generic/plurality voting (choice_id -> vote count) */
  generic_choice_votes?: GenericChoiceVotes;
  /** Number of winners (for elections) */
  num_winners?: number;
  /** Whether voting is pseudo-anonymous */
  pseudo_anonymity?: boolean;
}

/**
 * SES Email tracking information
 * @description Email delivery and engagement tracking from AWS SES
 */
export interface SESEmailTracking {
  /** SES bounce subtype */
  ses_bounce_subtype: string;
  /** SES bounce type */
  ses_bounce_type: string;
  /** SES complaint date */
  ses_complaint_date: string;
  /** Whether SES complaint exists */
  ses_complaint_exists: boolean;
  /** SES complaint type */
  ses_complaint_type: string;
  /** Whether SES delivery was successful */
  ses_delivery_successful: boolean;
  /** Whether SES email was opened */
  ses_email_opened: boolean;
  /** First time SES email was opened */
  ses_email_opened_first_time: string;
  /** Last time SES email was opened */
  ses_email_opened_last_time: string;
  /** Whether SES link was clicked */
  ses_link_clicked: boolean;
  /** First time SES link was clicked */
  ses_link_clicked_first_time: string;
  /** Last time SES link was clicked */
  ses_link_clicked_last_time: string;
  /** SES message ID */
  ses_message_id: string;
  /** Last time SES message was sent */
  ses_message_last_sent_time: string;
}

/**
 * Full Vote entity
 * @description Represents a board-level voting poll aligned with LFX v2 voting service API
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface Vote {
  /** Primary unique identifier (API field: uid) */
  uid: string;
  /** Poll name/title */
  name: string;
  /** Poll description */
  description?: string;
  /** Poll creation timestamp */
  creation_time?: string;
  /** Last modification timestamp */
  last_modified_time?: string;
  /** Poll end/deadline timestamp */
  end_time: string;
  /** Actual close time when the poll auto-ended early because all eligible voters responded before end_time. Absent when the poll closed on schedule or is still active. RFC3339. Read-only (set upstream by ITX, proxied by lfx-v2-voting-service). */
  early_end_time?: string;
  /** IANA timezone the organizer picked the close deadline in (e.g. "America/New_York"). Read surfaces render the deadline in the viewer's local zone; retained for edit-form hydration and backend display metadata. Absent on legacy votes. */
  end_time_timezone?: string;
  /** Current poll status */
  status: PollStatus;
  /** BFF list decoration: effective vote#writer access, including committee-derived grants. */
  writer?: boolean;
  /** V2 project UID */
  project_uid: string;
  /** Project display name. Carried by indexed list rows (and optionally by the upstream detail payload); the authenticated BFF detail response (GET /api/votes/:uid) re-enriches it canonically from the project record. */
  project_name?: string;
  /** Project URL slug. BFF-enriched on list rows (GET /api/votes) and the authenticated detail response — the vote index itself does not carry it — so clients can reconcile project context from the vote itself. */
  project_slug?: string;
  /** Whether the project is a foundation (top-level entity). BFF-enriched on list rows (GET /api/votes) and the authenticated detail response — the vote index does not carry it — drives canonical edit-link tiering (`/foundation/...` vs `/project/...`). */
  is_foundation?: boolean;
  /** Parent project UID (for subprojects under a foundation). List payloads only — deliberately excluded from BFF detail enrichment (see entity-project-enrichment.helper). */
  parent_project_uid?: string;
  /** V2 committee UID */
  committee_uid?: string;
  /** Committee name */
  committee_name?: string;
  /** Committee type/category */
  committee_type?: string;
  /** Whether committee voting is enabled */
  committee_voting_status?: boolean;
  /** Eligible voting roles/statuses for this poll */
  committee_filters?: string[];
  /** Whether voting is pseudo-anonymous */
  pseudo_anonymity?: boolean;
  /** Poll voting method type */
  poll_type?: PollType;
  /** Number of winners (for elections) */
  num_winners?: number;
  /** Whether to allow abstain option */
  allow_abstain?: boolean;
  /** Whether voters may change a submitted ballot until the vote ends; absent means allowed */
  allow_vote_change?: boolean;
  /** Majority votes only (#6303): share of eligible voters (votes and abstentions) who must take part. Absent when no quorum is set. */
  quorum_percentage?: number;
  /** Majority votes only (#6303): share of the votes cast for an option the leading option needs to win. Absent means plurality (the leader wins). */
  winning_threshold_percentage?: number;
  /** Questions in this poll */
  poll_questions?: PollQuestion[];
  /** Optional comment prompts for voter feedback */
  poll_comment_prompts?: PollCommentPrompt[];
  /** Total number of voting request invitations sent */
  total_voting_request_invitations?: number;
  /** Number of responses received */
  num_response_received?: number;
  /**
   * Server-decorated by getMyVotes (Me-lens only, #6940): RESPONDED when any of the viewer's rows is submitted, AWAITING_RESPONSE when
   * a row confirms the ballot is still uncast, and absent when the response is unknown. Absent on raw upstream Vote responses.
   */
  response_status?: VoteResponseStatus;
  /**
   * Server-decorated by getMyVotes (#6220): latest submission time (RFC3339) of the viewer's own ballot. Absent when the response is
   * not RESPONDED or its time is unknown, on a partial response scan, and in Admin Mode. Absent on raw upstream Vote responses.
   */
  response_submitted_at?: string;
  /**
   * Server-decorated by getMyVotes (#7280): true only when the viewer's submitted ballot is confirmed as still changeable. Absent when
   * the ballot is locked or its eligibility is unknown, on a partial response scan, and in Admin Mode. Never taken from upstream.
   */
  response_can_change?: boolean;
}

/** Personal feed retains usable votes even when enumeration or required detail reads are incomplete. */
export interface MyVotesResponse {
  votes: Vote[];
  /** Only true when all invitation pages and referenced vote details loaded successfully. */
  complete: boolean;
}

/** Legacy arrays have unknown completeness and must not be presented as exact totals. */
export type MyVotesApiResponse = MyVotesResponse | Vote[];

/** Optional personal-feed filter shared by the summary and client-side table. */
export type MyVotesQuickFilter = 'closing-soon' | 'needs-vote';

/** Me-lens My Votes personal-response tab id (#6940), derived from `MY_VOTES_RESPONSE_TAB`. */
export type MyVotesResponseTab = (typeof MY_VOTES_RESPONSE_TAB)[keyof typeof MY_VOTES_RESPONSE_TAB];

/**
 * A status tab of the redesigned votes list (#6219). `needs-vote` is Active narrowed to votes still awaiting the viewer's
 * ballot (Me lens only); `disabled` is Drafts (vote managers only).
 */
export type VotesListTab = 'needs-vote' | 'active' | 'disabled' | 'ended' | 'all';

/** Deadline group key of the redesigned votes list (#6220), derived from `VOTE_DEADLINE_GROUP`. */
export type VoteDeadlineGroupKey = (typeof VOTE_DEADLINE_GROUP)[keyof typeof VOTE_DEADLINE_GROUP];

/** All-tab status group key of the redesigned votes list (#6220), derived from `VOTE_STATUS_GROUP`. */
export type VoteStatusGroupKey = (typeof VOTE_STATUS_GROUP)[keyof typeof VOTE_STATUS_GROUP];

/** Any group key of the redesigned votes list (#6220). */
export type VoteListGroupKey = VoteDeadlineGroupKey | VoteStatusGroupKey;

/** Colour tone of a votes-list deadline label (#6220), derived from `VOTE_DEADLINE_TONE`. */
export type VoteDeadlineTone = (typeof VOTE_DEADLINE_TONE)[keyof typeof VOTE_DEADLINE_TONE];

/** One section of the grouped redesigned votes list (#6220): its votes keep the incoming order and element type (#7101). */
export interface VoteListGroup<T extends Vote = Vote> {
  key: VoteListGroupKey;
  /** Section header copy */
  label: string;
  /** True only for Closes today, which renders as an urgent (red) header */
  urgent: boolean;
  votes: T[];
}

/** What decides whether, and how, the redesigned votes list groups its rows (#6220). */
export interface VoteListGroupingContext {
  tab: VotesListTab;
  sort: VoteSort;
  /** Current search text; any non-blank value shows a flat list */
  search: string;
  /** Me lens (voter) grouping on the All tab: Needs your vote, Open, Closed */
  meLens: boolean;
  /** Evaluation instant in epoch ms; callers re-evaluate on a ticking clock */
  nowMs: number;
  /** Viewer's IANA time zone, which decides where "today" ends */
  timeZone: string;
}

/** A vote's deadline label on the redesigned votes list (#6220), e.g. "Closes in 7h" in the urgent tone. */
export interface VoteDeadlineLabel {
  text: string;
  tone: VoteDeadlineTone;
}

/** Kind of a redesigned votes-list row's middle column (#7101), derived from `VOTE_LIST_ROW_MIDDLE_KIND`. */
export type VoteListRowMiddleKind = (typeof VOTE_LIST_ROW_MIDDLE_KIND)[keyof typeof VOTE_LIST_ROW_MIDDLE_KIND];

/**
 * Middle column of a redesigned votes-list row (#7101): the voter's own state in the Me lens, turnout for managers.
 * @description `percent` and `ariaLabel` are set only for a manager's open vote with known counts, which renders a turnout bar.
 */
export interface VoteListRowMiddle {
  kind: VoteListRowMiddleKind;
  /** Main line, e.g. "Waiting for your vote" or "3 of 9 voted" */
  primary: string | null;
  /** Muted line below, e.g. "3 of 9 members have voted", or null */
  secondary: string | null;
  /** Turnout bar width (0-100), or null for no bar */
  percent: number | null;
  /** Screen-reader label of the turnout bar, or null */
  ariaLabel: string | null;
  /** Quorum progress on the turnout bar (#6781), set only for an open Majority vote with a quorum that the viewer manages */
  quorum: VoteListRowQuorum | null;
}

/** Colour tone of a votes-list row's quorum label and turnout bar (#6781), derived from `VOTE_LIST_QUORUM_TONE`. */
export type VoteListQuorumTone = (typeof VOTE_LIST_QUORUM_TONE)[keyof typeof VOTE_LIST_QUORUM_TONE];

/** Quorum progress shown on a redesigned votes-list row's turnout bar (#6781). */
export interface VoteListRowQuorum {
  /** "N more for quorum" or "Quorum met" */
  label: string;
  /** Amber (low) when below quorum and closing soon, green (met) once reached, otherwise default */
  tone: VoteListQuorumTone;
  /** Where the quorum marker sits on the bar (0-100) */
  markerPercent: number;
  /** Marker tooltip, e.g. "Quorum 67%" */
  markerTitle: string;
}

/** Primary action of a redesigned votes-list row (#7201), derived from `VOTE_LIST_ROW_ACTION`. */
export type VoteListRowActionKind = (typeof VOTE_LIST_ROW_ACTION)[keyof typeof VOTE_LIST_ROW_ACTION];

/** Who is looking at a redesigned votes-list row, which decides its primary action (#7201). */
export interface VoteListRowActionContext {
  /** The viewer manages the list's votes (the table's `hasPMOAccess`) */
  manager: boolean;
  /** Me lens: the row shows the viewer's own ballot state */
  meLens: boolean;
  /** The viewer can't change a ballot here, e.g. Admin Mode impersonation */
  ballotReadOnly: boolean;
  /** The list clock (epoch ms) the vote's deadline is compared with (#7280) */
  nowMs: number;
}

/** State of a closed vote's list outcome (#6221), derived from `VOTE_LIST_OUTCOME_STATE`. */
export type VoteListOutcomeState = (typeof VOTE_LIST_OUTCOME_STATE)[keyof typeof VOTE_LIST_OUTCOME_STATE];

/** Server verdict classification of a closed vote's list outcome (#6221), derived from `VOTE_LIST_OUTCOME_TAG`; the next-step banner words it (#7445), the rows don't render it (#7338). */
export type VoteListOutcomeTag = (typeof VOTE_LIST_OUTCOME_TAG)[keyof typeof VOTE_LIST_OUTCOME_TAG];

/** Tag a `final` entry of `GET /api/votes/outcomes` carries (#6221): every outcome tag but `pending`; shown by the next-step banner (#7445), not by the rows (#7338). */
export type VoteListOutcomeResultTag = Exclude<VoteListOutcomeTag, typeof VOTE_LIST_OUTCOME_TAG.PENDING>;

/**
 * One vote's compact outcome from `GET /api/votes/outcomes` (#6221)
 * @description `tag` and `tally` are set only for `final`; `held` and `unavailable` carry nulls, so no result reaches a
 * viewer the results gate would refuse.
 */
export interface VoteListOutcomeEntry {
  uid: string;
  state: VoteListOutcomeState;
  tag: VoteListOutcomeResultTag | null;
  /** Short tally, e.g. "11 Yes · 1 abstain", "Winner: Option B" or "2 questions" */
  tally: string | null;
}

/** Response of `GET /api/votes/outcomes` (#6221): one entry per requested vote, in request order. */
export interface VoteListOutcomesResponse {
  outcomes: VoteListOutcomeEntry[];
}

/** Outcome shown in place of turnout in a closed redesigned votes-list row's middle column (#6221). */
export interface VoteListRowOutcome {
  /** "Results pending" while a pseudo-anonymous vote's results are held; null for final results, which show no verdict pill (#7338) */
  pendingLabel: string | null;
  /** Tally and the lens suffix joined by " · ", e.g. "11 Yes · 1 abstain · you voted"; null when there is neither */
  line: string | null;
}

/** Precomputed display of one redesigned votes-list row (#7101), rebuilt on each clock tick. */
export interface VoteListRowView<T extends Vote = Vote> {
  row: T;
  /** Opened in the last day and still awaiting the viewer's ballot */
  isNew: boolean;
  middle: VoteListRowMiddle;
  /** Relative deadline label, or null for drafts and unparseable times */
  deadline: VoteDeadlineLabel | null;
  /** Deadline (or closure) date and time in the viewer's time zone, or null */
  deadlineDate: string | null;
  /** The instant `deadlineDate` shows, as ISO 8601, so its time-zone tooltip names the zone in effect then; null with no instant */
  deadlineAt: string | null;
  /** The row's primary action button (#7201) */
  action: VoteListRowActionKind;
  /** Non-voters the reminder bell names, or null for no bell (#7201) */
  remindCount: number | null;
  /** The row awaits the viewer's ballot in the Me lens, so it carries the blue accent (#7201) */
  needsBallot: boolean;
  /** A closed vote's outcome, shown in place of `middle`; null keeps the middle column (#6221) */
  outcome: VoteListRowOutcome | null;
}

/** One rendered section of the redesigned votes list (#7101); a flat list is one section with a null key and label. */
export interface VoteListSection<T extends Vote = Vote> {
  key: VoteListGroupKey | null;
  label: string | null;
  urgent: boolean;
  rows: VoteListRowView<T>[];
}

/** Footer of the redesigned votes list (#7101): "Showing {shown} of {total} {noun}" and "Times in your time zone ({zone})". */
export interface VoteListFooter {
  shown: number;
  total: number;
  noun: string;
  zone: string;
}

/** One tab of the redesigned votes list (#6219). */
export interface VotesListTabDefinition {
  value: VotesListTab;
  label: string;
}

/** How much of its own chrome the votes table renders (#6219): `full` (tabs, toolbar, empty state) or `rows` (only the rows, for a host that renders the rest and owns the filters). */
export type VotesTableChrome = 'full' | 'rows';

/**
 * Which empty state the redesigned votes list shows when it has no rows (#6219): `caught-up` (Me lens, nothing awaits a ballot),
 * `no-votes` (nothing in this scope at all), `no-matches` (search or filters hide every vote), `tab-empty` (other tabs have votes) or `incomplete` (the Me lens list could not load every vote).
 */
export type VotesListEmptyState = 'caught-up' | 'no-votes' | 'no-matches' | 'tab-empty' | 'incomplete';

/**
 * Participation summary for one votes-table row
 * @description Derived from the row's indexed `num_response_received` / `total_voting_request_invitations`; counts are
 * null when the state carries none, and `percent` is set only for `PROGRESS` (clamped to 0-100)
 */
export interface VoteRowParticipation {
  state: VoteRowParticipationState;
  /** Responses received (abstentions included), or null when not shown */
  responses: number | null;
  /** Invited electorate, or null when not shown */
  invited: number | null;
  /** Rounded response rate (0-100) for PROGRESS summaries; capped at 99 until responses reach the invited total. */
  percent: number | null;
  /** Visible summary text */
  label: string;
  /** Muted follow-up text (e.g. "Total unavailable"), or null */
  secondaryLabel: string | null;
  /** Screen-reader summary for an active PROGRESS bar, otherwise null. */
  ariaLabel: string | null;
}

/** Precomputed display fields for votes-table rows (avoids per-CD template method calls). */
export interface VoteTableRow extends Vote {
  endedEarlyTooltip: string | null;
  /** Participation summary for the Responses cell in management contexts. */
  participation: VoteRowParticipation;
  /** Canonical edit-link commands derived from the row's own project tier (`/foundation/...` vs `/project/...`); flat `/votes/:uid/edit` fallback when the tier is unknown (lensRedirectGuard resolves it). */
  editCommands: string[];
  /** Per-row edit-link query params — `project` from the row's own project_slug, `committee_uid` from its committee. A table-level record can't express per-row projects (dashboard rows span projects). */
  editQueryParams: Record<string, string>;
  /** Group name shown in the Group column; null when the vote has no named group. */
  groupName: string | null;
  /** Canonical group-details link commands from the vote's own project tier; null when there is no group uid, or the table is already showing that group. */
  groupCommands: string[] | null;
  /** `?project=` for the group link — present only when the vote carries a `project_slug`. */
  groupQueryParams: { project: string } | null;
}

/** Vote shape as returned by the query service indexer; uses `vote_uid` (v2 PK) not `uid`. Normalize before passing downstream. */
export interface IndexedVote extends Omit<Vote, 'uid'> {
  vote_uid: string;
  uid?: string;
}

/**
 * Optional request body for PUT /votes/:uid/enable (GH-2826): echoes the create response's create-completion
 * stamp back so the BFF sleeps the remaining FGA tuple-propagation grace before attempt 1; absent → no sleep (edit flow needs none).
 */
export interface EnableVoteRequest {
  /** BFF-stamped create-completion time, epoch ms — echoed verbatim from the create response header. */
  create_completed_at?: number;
}

/**
 * Minimal response for PUT /votes/:uid/enable (GH-2730). The enable PUT is synchronous upstream
 * (ITX writes the status before responding), so the BFF returns the known-open status immediately
 * without an index round-trip; list freshness is the list's own refetch.
 */
export interface EnableVoteResponse {
  /** Poll identifier */
  uid: string;
  /** Poll status after the enable — always `PollStatus.ACTIVE` on success (a 400 "poll is already enabled" answer is treated as success: enable is idempotent) */
  status: PollStatus;
}

/** Current user's vote_response row, returned by GET /api/votes/:uid/my-response. `uid` is the pre-allocated invitation row — POST /vote_responses must reuse it (a fresh UUID returns 404 upstream). */
export interface MyVoteResponse {
  uid: string;
  vote_uid: string;
  /** v1 alias for the response row id; identical value to `uid` when indexer populates it. */
  vote_id?: string;
  vote_status?: IndexedVoteResponseStatus;
  voter_removed?: boolean;
  user_email?: string;
  username?: string;
}

/**
 * Vote response row from the query service indexer (`lfx.index.vote_response`).
 * Tagged by `vote_uid` (not `vote_response_uid`); scope to the current user's rows with
 * `filters_or` on `user_email` / `username` (see `fetchCurrentUserVoteResponses`) —
 * `filter_grants=direct` misses invitees whose FGA tuple was never emitted (email-only
 * invitations carry no `Username`). `vote_status` is `string` — the indexer's
 * vocabulary is broader than the UI enums.
 */
export interface IndexedVoteResponse {
  /** Vote response (ballot) identifier — the row's own primary key */
  uid?: string;
  /** Parent poll identifier (v2). Indexer tag key. */
  vote_uid?: string;
  /** The response row's OWN v1 identifier (same value as `uid`) — never a parent-vote key */
  vote_id?: string;
  /** V1 fallback for the parent poll identifier (`vote_uid`) */
  poll_id?: string;
  /** V2 project UID the response belongs to */
  project_uid?: string;
  /** Invitee's email address at invitation time — identity-match key alongside `username` */
  user_email?: string;
  /** Invitee's LFID username — empty when the invitation was email-only */
  username?: string;
  /** Upstream submission status (e.g. `'responded'`, `'awaiting_response'`, `'ended'`, `'awaiting_response_but_poll_ended'`) */
  vote_status?: string;
  /** Whether the voter has been removed from the poll's eligible list */
  voter_removed?: boolean;
  /** Invitee's display name */
  user_name?: string;
  /** Invitee's organization name */
  user_org_name?: string;
  /** Invitee's committee role at invitation time */
  user_role?: string;
  /** Invitee's voting eligibility status (e.g. `'Voting Rep'`) */
  user_voting_status?: string;
  /** Known indexed ballot time — empty until the invitee votes; not a verified guarantee of the latest ballot edit */
  vote_creation_time?: string;
  /** Whether the submitted ballot was an abstention */
  abstained?: boolean;
  /** The invitee's answers to the poll questions — empty until the invitee votes */
  poll_answers?: IndexedPollAnswer[];
  /** The invitee's free-text responses to comment prompts — may be present on an abstention */
  comment_responses?: CommentResponseInput[];
  /** Invitee's organization identifier */
  user_org_id?: string;
  /** URL of the invitee's profile picture */
  profile_picture?: string;
}

/**
 * Eligible voter who has not voted yet, returned by GET /api/votes/:uid/reminder-recipients (#3769).
 * An identity-only projection of an `IndexedVoteResponse` row — ballot content (`poll_answers`,
 * `comment_responses`) is never forwarded.
 */
export interface VoteReminderRecipient {
  /** Vote response row identifier — the ID `bulk_resend` expects */
  uid: string;
  /** Invitee's display name */
  user_name?: string;
  /** Invitee's email address */
  user_email?: string;
  /** Invitee's organization name */
  user_org_name?: string;
  /** Invitee's committee role */
  user_role?: string;
  /** Invitee's voting eligibility status */
  user_voting_status?: string;
}

/**
 * Invited voter with their participation status and current ballot, returned by
 * GET /api/votes/:uid/voters (#3911) to vote writers on named votes.
 * @description A projection of an `IndexedVoteResponse` row. Pseudo-anonymous votes return
 * `VoteParticipationVoter` rows instead (#3916).
 */
export interface VoteVoter {
  /** Vote response row identifier */
  uid: string;
  /** Invitee's display name */
  user_name?: string;
  /** Invitee's email address */
  user_email?: string;
  /** Invitee's LFID username — empty when the invitation was email-only */
  username?: string;
  /** Invitee's organization name */
  user_org_name?: string;
  /** Invitee's committee role */
  user_role?: string;
  /** Invitee's voting eligibility status */
  user_voting_status?: string;
  /** URL of the invitee's profile picture */
  profile_picture?: string;
  /** Whether the invitee has voted, abstained or not voted yet */
  status: VoteVoterStatus;
  /** When the current ballot was last submitted — absent until the invitee votes */
  submitted_at?: string;
  /** The invitee's current answers to the poll questions */
  poll_answers?: PollAnswer[];
  /** The invitee's current responses to comment prompts */
  comment_responses?: CommentResponseInput[];
}

/** Whether an invitee on a pseudo-anonymous vote has submitted a ballot (#3916). Abstaining counts as `responded`. */
export type VoteParticipationStatus = 'responded' | 'pending';

/**
 * Invited voter on a pseudo-anonymous vote, returned by GET /api/votes/:uid/voters (#3916).
 * @description A participation-only projection of an `IndexedVoteResponse` row, sorted by name. It
 * deliberately carries no `uid`, ballot content, abstention, submission time or contact details, so a
 * row can't be joined to comments or to any other endpoint. Not a subset of `VoteVoter`, whose status
 * would reveal abstention.
 */
export interface VoteParticipationVoter {
  /** Invitee's display name */
  user_name?: string;
  /** Invitee's organization name */
  user_org_name?: string;
  /** Invitee's committee role */
  user_role?: string;
  /** Invitee's voting eligibility status */
  user_voting_status?: string;
  /** Whether the invitee has responded */
  status: VoteParticipationStatus;
}

/** Status pill on the Voters tab of a pseudo-anonymous vote (#3916): every voter, or one participation status. */
export type VoteParticipationStatusFilter = 'all' | VoteParticipationStatus;

/** Per-status voter totals behind the pseudo-anonymous Voters tab's status pills (#3916). */
export type VoteParticipationStatusCounts = Record<VoteParticipationStatusFilter, number>;

/** Status pill on the vote detail page's Voters tab (#3914): every voter, or one participation status. */
export type VoteVoterStatusFilter = 'all' | VoteVoterStatus;

/** Per-status voter totals behind the Voters tab's status pills (#3914). */
export type VoteVoterStatusCounts = Record<VoteVoterStatusFilter, number>;

/**
 * One question's line in a voter row's Choice cell (#3914).
 * @description Chips are already formatted for display: the choice text, or `<rank> <choice>` for a ranked
 * question. At most two chips are kept; the rest are counted in `overflow` and render as `+N`.
 */
export interface VoteVoterChoiceSummary {
  /** Question identifier */
  questionId: string;
  /** `Q1`, `Q2`… prefix — absent when the vote has a single question */
  questionLabel?: string;
  /** Whether the chips are ranked preferences, rendered as `1 X › 2 Y` */
  ranked: boolean;
  /** Up to two display chips, in selection or rank order */
  chips: string[];
  /** Selections beyond the displayed chips */
  overflow: number;
}

/** Choice filter option on the Voters tab — `value` is `<question_id>:<choice_id>` (#3914). */
export interface VoteVoterChoiceFilterOption {
  label: string;
  value: string;
}

/**
 * Display row for one invited voter on the Voters tab (#3914), built from a {@link VoteVoter} by `buildVoteVoterRowView`.
 * @description Carries the source voter so the ballot dialog can render the full ballot without another read.
 */
export interface VoteVoterRowView {
  /** Vote response row identifier — equals `PollCommentResponse.vote_id` */
  uid: string;
  /** Name, falling back to the username, then the email */
  displayName: string;
  organization?: string;
  /** Voting eligibility (`user_voting_status`, e.g. Voting Rep) — drives the Role column */
  role?: string;
  /** Committee role (`user_role`, e.g. Chair) — muted secondary text */
  committeeRole?: string;
  status: VoteVoterStatus;
  /** Status text; a not-voted voter reads "Not voted yet" while the vote is open and "Did not vote" after */
  statusLabel: string;
  /** One entry per question — empty unless the voter voted */
  choiceSummaries: VoteVoterChoiceSummary[];
  /** When the current ballot was submitted */
  submittedAt?: string;
  /** Voted or abstained — only these rows open the ballot dialog */
  hasBallot: boolean;
  voter: VoteVoter;
}

/**
 * Display row on the participation-only Voters tab of a pseudo-anonymous vote (#3916).
 * @description Carries no identifier, so rows are keyed by position and can't be joined to comments.
 */
export interface VoteParticipationVoterRowView {
  /** Name, or "Unknown voter" */
  displayName: string;
  organization?: string;
  /** Voting eligibility (`user_voting_status`, e.g. Voting Rep) — drives the Role column */
  role?: string;
  /** Committee role (`user_role`, e.g. Chair) — muted secondary text */
  committeeRole?: string;
  status: VoteParticipationStatus;
  /** "Responded" or "Not responded" */
  statusLabel: string;
}

/** One choice in the read-only ballot dialog (#3914). */
export interface VoteBallotChoiceView {
  choiceId: string;
  text: string;
  selected: boolean;
  /** 1-based preference — ranked questions only */
  rank?: number;
}

/**
 * One question in the read-only ballot dialog (#3914).
 * @description Generic questions list every choice with its selected state; ranked questions split the choices
 * into the voter's ranked order and the ones they left unranked.
 */
export interface VoteBallotQuestionView {
  questionId: string;
  /** 1-based question number */
  number: number;
  prompt: string;
  ranked: boolean;
  /** Single-choice questions render radio-style markers, the rest checkbox-style */
  multiple: boolean;
  /** Every choice, in question order — generic questions */
  choices: VoteBallotChoiceView[];
  /** Ranked choices in preference order — ranked questions */
  rankedChoices: VoteBallotChoiceView[];
  /** Choices the voter did not rank — ranked questions */
  unrankedChoices: VoteBallotChoiceView[];
}

/** Dialog data for `lfx-vote-ballot-dialog` (#3914): the ballots in table order and the one to open first. */
export interface VoteBallotDialogData {
  vote: Vote;
  /** Reactive recovered prompts for an already-open ballot; scoped to the vote that opened it. */
  commentPrompts?: () => PollCommentPrompt[];
  /** The table's filtered, sorted rows that have a ballot — next/previous step through these */
  ballots: VoteVoterRowView[];
  index: number;
}

/** Request body for POST /api/votes/:uid/reminders (#3769) */
export interface SendVoteReminderRequest {
  /** Vote response row identifiers (`VoteReminderRecipient.uid`) to remind */
  recipient_ids: string[];
}

/** Response for POST /api/votes/:uid/reminders (#3769) */
export interface SendVoteReminderResponse {
  /** Number of distinct voters the reminder was sent to */
  recipient_count: number;
}

/** Response for POST /api/votes/:uid/send-ballots — personalized ballot links emailed to non-responders */
export interface SendVoteBallotsResponse {
  /** Voters whose personalized ballot email was queued */
  sent: number;
  /** Voters whose batch was rejected upstream and therefore not emailed */
  skipped: number;
}

/**
 * Ballot state returned by POST /vote_links/ballot (login-free vote links).
 * `abstained`, `poll_answers` and `comment_responses` are present only after voting and never on pseudo-anonymous votes.
 */
export interface VoteLinkBallotState {
  vote_status: string;
  already_voted: boolean;
  voter_removed: boolean;
  /** ITX's answer to whether this submitted ballot can still be changed; omitted when ITX omits it */
  can_change_vote?: boolean;
  /** Point-in-time: whether submitting this ballot now would end the vote (#4726); missing is treated as false */
  would_end_vote?: boolean;
  abstained?: boolean;
  poll_answers?: IndexedPollAnswer[];
  comment_responses?: CommentResponseInput[];
}

/**
 * Response of POST /vote_links/ballot — carries no committee, creator or counts. The voting service adds the project
 * key (lfx-v2-voting-service#76: `project_uid` required, `project_slug` optional); both are typed optional until that
 * release ships, and a missing key renders the page unbranded. Branding itself never comes from this payload.
 */
export interface VoteLinkBallot {
  vote_uid: string;
  project_uid?: string;
  project_slug?: string;
  name: string;
  description?: string;
  status: string;
  end_time: string;
  poll_type: string;
  allow_abstain?: boolean;
  /** Whether voters may change a submitted ballot until the vote ends; absent means allowed */
  allow_vote_change?: boolean;
  pseudo_anonymity?: boolean;
  /** Meek STV seats to fill (#6669); absent when no winner count is stored upstream */
  num_winners?: number;
  poll_questions: PollQuestion[];
  poll_comment_prompts?: PollCommentPrompt[];
  ballot: VoteLinkBallotState;
}

/** What a ballot form hands back when the voter submits (before it is wrapped for POST/PUT). */
export interface VoteBallotSubmission {
  abstain: boolean;
  userVoteContent?: VoteAnswerInput[];
  /** Undefined = keep existing comments; an empty array = clear them. */
  commentResponses?: CommentResponseInput[];
}

/** Request body for POST /public/api/votes/link-ballot (the token travels only in the body). */
export interface VoteLinkBallotRequest {
  vote_token: string;
}

/** Request body for POST/PUT /public/api/votes/link-responses. Omitting `comment_responses` keeps existing comments; `[]` clears them. */
export interface VoteLinkResponseRequest {
  vote_token: string;
  abstain: boolean;
  user_vote_content?: VoteAnswerInput[];
  comment_responses?: CommentResponseInput[];
}

/**
 * Identity-only vote recipient for the on-demand close summary (#3662). Same underlying
 * `vote_response` row as `VoteVoter`, but not gated on `pseudo_anonymity` — the summary email
 * carries only aggregate results, never an individual ballot, so a pseudo-anonymous vote can still
 * send it.
 */
export interface VoteSummaryRecipient {
  /** Vote response row identifier */
  uid: string;
  /** Invitee's display name */
  user_name?: string;
  /** Invitee's LFID username, used when the display name is unavailable */
  username?: string;
  /** Invitee's email address */
  user_email?: string;
}

/** Response for POST /api/votes/:uid/summary (#3662) */
export interface SendVoteSummaryResponse {
  /** Number of distinct recipients the summary was confirmed sent to */
  recipient_count: number;
  /** Number of recipients whose send was confirmed not to have happened (e.g. a rejected address) — a partial send is not an error */
  failed_count: number;
  /** Number of invited voters with no email address on file, so nothing could be sent to them */
  skipped_count: number;
  /** Number of recipients whose send outcome is unknown (the request failed or timed out), so the email may already have been delivered */
  uncertain_count: number;
  /**
   * Per-voter outcome (#4830). One email goes to each unique address, so every voter sharing an
   * address shares that address's outcome; voters with no email address are `skipped`.
   */
  recipients: VoteSummaryRecipientResult[];
}

/** Per-voter outcome of a vote summary send (#4830). */
export type VoteSummaryRecipientOutcome = 'sent' | 'failed' | 'skipped' | 'uncertain';

/** A summary recipient with the outcome of its address's send (#4830). */
export interface VoteSummaryRecipientResult extends VoteSummaryRecipient {
  /** Send outcome for this voter's email address */
  outcome: VoteSummaryRecipientOutcome;
}

/** Summary recipients split by whether they can be emailed (#4830); shared by the preview and the send so both agree. */
export interface VoteSummaryRecipientPartition {
  /** Voters with an email address, in input order */
  ready: VoteSummaryRecipient[];
  /** Voters with no email address, in input order */
  missingEmail: VoteSummaryRecipient[];
  /** The first voter per lower-cased email address — one send each */
  uniqueEmailRecipients: VoteSummaryRecipient[];
  /** Number of ready voters whose lower-cased address is also used by another voter */
  sharedEmailVoterCount: number;
}

/** Response for GET /api/votes/:uid/summary-recipients (#4830). Identity fields only. */
export interface VoteSummaryPreviewResponse {
  /** Voters who will receive the summary */
  ready: VoteSummaryRecipient[];
  /** Voters with no email address, who cannot receive the summary */
  missing_email: VoteSummaryRecipient[];
  /** Number of unique (case-insensitive) email addresses the summary will be sent to */
  unique_email_count: number;
  /** Number of ready voters whose address is also used by another voter */
  shared_email_voter_count: number;
}

/** Tag label, severity and meaning shown for one summary send outcome (#4830). */
export interface VoteSummaryOutcomeDisplay {
  /** Tag label */
  label: string;
  /** Tag severity */
  severity: TagSeverity;
  /** What the outcome means for the voter */
  description: string;
}

/** One outcome group in the send-summary results view (#4830). */
export interface VoteSummaryResultGroup {
  /** The shared outcome */
  outcome: VoteSummaryRecipientOutcome;
  /** How the outcome is labelled and explained */
  display: VoteSummaryOutcomeDisplay;
  /** Voters with this outcome */
  recipients: VoteSummaryRecipientResult[];
}

/** In-memory summary attempt retained across in-app navigation for the effective user (#4830). */
export interface VoteSummarySendAttempt {
  /** The reviewed identities used when send-time recipient details are unavailable. */
  preview: VoteSummaryPreviewResponse;
  status: 'sending' | 'success' | 'error';
  response?: SendVoteSummaryResponse;
  error?: unknown;
}

/** Steps of the send-summary dialog (#4830). */
export type VoteSummaryDialogPhase = 'review' | 'confirm' | 'sending' | 'results';

/** How the client reports the outcome of a vote summary send (#4689). */
export interface VoteSummarySendNotice {
  /** Presentation severity; the persistent results dialog uses only the heading and detail */
  severity: 'success' | 'info' | 'warn';
  /** Results-summary heading */
  summary: string;
  /** Results-summary detail describing the known sent, skipped, failed and uncertain voter outcomes */
  detail: string;
  /** Legacy toast lifetime hint in milliseconds; ignored by the persistent results dialog */
  life?: number;
}

/** Data the on-demand vote-close summary email (#3662) is rendered from. */
export interface VoteSummaryEmailContext {
  /** Vote title */
  vote_title: string;
  /** Number of eligible recipients */
  num_recipients: number;
  /** Number of votes cast */
  num_votes_cast: number;
  /** Number of voters who abstained */
  num_abstained: number;
  /** Per-question results, pre-formatted for the email body */
  questions: VoteSummaryEmailQuestion[];
}

/** One question's results as rendered in the summary email body. */
export interface VoteSummaryEmailQuestion {
  /** Question prompt */
  prompt: string;
  /** Per-choice results, pre-formatted for display (e.g. "62%") */
  choices: { text: string; vote_count: number; percentage: string }[];
}

/**
 * Individual Vote entity from query service
 * @description Represents a user's participation record from lfx.index.individual_vote
 */
export interface IndividualVote extends SESEmailTracking {
  /** Individual vote record ID */
  vote_id: string;
  /** Alias for vote_id */
  vote_uid: string;
  /** Reference to parent poll ID */
  poll_id: string;
  /** Alias for poll_id */
  poll_uid: string;
  /** User's submitted answers (null if not voted) */
  poll_answers: PollAnswer[] | null;
  /** V1 project ID */
  project_id: string;
  /** V2 project UID */
  project_uid: string;
  /** User's email address */
  user_email: string;
  /** V1 user ID */
  user_id: string;
  /** User's display name */
  user_name: string;
  /** User's login username */
  username: string;
  /** User's organization ID */
  user_org_id: string;
  /** User's organization name */
  user_org_name: string;
  /** User's role in the committee */
  user_role: string;
  /** User's voting status (e.g., "Voting Rep") */
  user_voting_status: string;
  /** Whether voter has been removed */
  voter_removed: boolean;
  /** Timestamp when vote was created/submitted */
  vote_creation_time: string;
  /** Current status of this individual vote */
  vote_status: IndividualVoteStatus;
}

/**
 * Form data structure for a question in the vote creation/edit form
 * @description Used for template iteration with properly typed form controls
 */
export interface QuestionFormData {
  /** The FormGroup for this question */
  group: import('@angular/forms').FormGroup;
  /** The question text control */
  questionControl: import('@angular/forms').AbstractControl;
  /** The response type control */
  responseTypeControl: import('@angular/forms').AbstractControl;
  /** Array of option controls */
  optionsControls: import('@angular/forms').AbstractControl[];
}

/**
 * Form data structure for a comment prompt in the vote creation/edit form
 * @description Used for template iteration with properly typed form controls
 */
export interface CommentPromptFormData {
  /** The FormGroup for this comment prompt */
  group: import('@angular/forms').FormGroup;
  /** The prompt text control */
  promptControl: import('@angular/forms').AbstractControl;
}

/**
 * Form data structure for a voter's response to a single comment prompt on the ballot
 * @description Used for template iteration when casting a vote; pairs the read-only prompt with its response control
 */
export interface CommentResponseFormData {
  /** The comment prompt being answered */
  prompt: PollCommentPrompt;
  /** The FormControl holding the voter's response text */
  control: import('@angular/forms').FormControl<string>;
}

/**
 * Form value structure for a question in the vote form
 * @description Represents the raw form values extracted from the question FormGroup
 */
export interface QuestionFormValue {
  /** Question text/prompt */
  question: string;
  /** Response type - single or multiple choice */
  response_type: 'single' | 'multiple';
  /** Array of option texts */
  options: string[];
}

/**
 * Form value structure for a comment prompt in the vote creation/edit form
 * @description Represents the raw form values extracted from a comment-prompt FormGroup
 */
export interface CommentPromptFormValue {
  /** Comment prompt text */
  prompt: string;
}

/**
 * Form value structure for the vote creation/edit form
 * @description Represents the raw form values extracted from the vote FormGroup
 */
export interface VoteFormValue {
  /** Vote title */
  title: string;
  /** Vote description */
  description: string;
  /** Selected committee reference (contains uid and other metadata) */
  committee: CommitteeReference | null;
  /** Eligible participants filter value */
  eligible_participants: string;
  /** Voting method — chosen on create, locked once the vote exists */
  poll_type: PollType;
  /** Vote close/end date */
  close_date: Date | null;
  /** Vote close time in 12-hour format (e.g. "11:59 PM") */
  close_time: string;
  /** IANA timezone the close date/time is interpreted in */
  timezone: string;
  /** Whether voters may abstain from voting */
  allow_abstain: boolean;
  /** Whether voters may change a submitted ballot until the vote ends */
  allow_vote_change: boolean;
  /** Majority quorum select (#6303): a preset percentage, `'custom'`, or `null` for no quorum. Sent only for Majority votes. */
  quorum_percentage: VoteMajorityRuleChoice;
  /** Organizer's own quorum, read when `quorum_percentage` is `'custom'` */
  quorum_percentage_custom: number | null;
  /** Majority winning-threshold select (#6303): a preset percentage, `'custom'`, or `null` for plurality. Sent only for Majority votes. */
  winning_threshold_percentage: VoteMajorityRuleChoice;
  /** Organizer's own winning threshold, read when `winning_threshold_percentage` is `'custom'` */
  winning_threshold_percentage_custom: number | null;
  /** Meek STV Seats to fill (#6630); sent only for Meek STV votes */
  num_winners: number | null;
  /** Array of question form values */
  questions: QuestionFormValue[];
  /** Array of comment-prompt form values (optional, creator authoring only) */
  commentPrompts: CommentPromptFormValue[];
}

/**
 * Title and description a new vote is prefilled with once a group is selected (#6104)
 * @description Built by `buildVoteBasicsDefaults`; the create form only writes them into fields the
 * organizer hasn't edited.
 */
export interface VoteBasicsDefaults {
  /** Prefilled vote title */
  title: string;
  /** Prefilled vote description */
  description: string;
}

/**
 * A voting method offered when creating a vote
 * @description Shared by the Create Vote dropdown and the form's Voting Method select, so adding a
 * method is one entry in `VOTE_METHOD_OPTIONS`.
 */
export interface VoteMethodOption {
  /** Display label for the method (e.g. "Plurality") */
  label: string;
  /** Voting method sent as `poll_type` */
  value: PollType;
  /** Supporting copy explaining how the method picks a winner */
  description: string;
  /** Font Awesome icon classes for the method */
  icon: string;
  /** Unavailable for new votes; does not change existing votes or ballots. */
  disabled?: boolean;
}

/** A Majority rule select value (#6303): a preset percentage, `'custom'` for the organizer's own number, or `null` for None. */
export type VoteMajorityRuleChoice = number | 'custom' | null;

/** One preset in the Majority Quorum or Winning Threshold select (#6303). */
export interface VoteMajorityRuleOption {
  /** Display label (e.g. "50% or more", "No threshold (most votes wins)") */
  label: string;
  /** Select value */
  value: VoteMajorityRuleChoice;
}

/** One Voting Type filter choice on the votes table; `null` is All Voting Types. */
export interface VotePollTypeFilterOption {
  label: string;
  value: PollType | null;
}

/**
 * Extra per-row fields the Create Vote dropdown renders alongside the label and icon a PrimeNG
 * `MenuItem` already carries.
 * @description Mirrors `MeetingCreateMenuRow` — free of any PrimeNG import, intersected with
 * `MenuItem` at the component boundary and read from the menu's `item` template.
 */
export interface VoteCreateMenuRow {
  /** Supporting copy shown under the row's title */
  description: string;
  /** Tailwind classes for the row's icon tile — background plus icon colour */
  tileClass: string;
  /** `data-testid` for the row, since the template replaces PrimeNG's own item markup */
  testId: string;
}

/**
 * How many group members a Condorcet IRV or Majority vote would go to, as the create form knows it
 * @description Condorcet IRV checks it against its voter minimum; Majority shows it as an advisory quorum hint (#6488).
 * `idle` when the count doesn't apply (other methods, or no group chosen yet); `error` when the group's
 * members couldn't be fetched, which never blocks the form since the backend accepts the vote.
 */
export interface VoteEligibleVoterCountState {
  /** Where the count is in its fetch */
  status: 'idle' | 'loading' | 'loaded' | 'error';
  /** Eligible voter count once `loaded`, otherwise null */
  count: number | null;
}

/**
 * Processed question data for the vote review step
 * @description Used for displaying question summary in the review step
 */
export interface VoteReviewQuestion {
  /** One-based question index for display */
  index: number;
  /** Question text */
  question: string;
  /** Response type (single or multiple) */
  responseType: 'single' | 'multiple';
  /** Array of non-empty option texts */
  options: string[];
}

/**
 * Processed comment prompt data for the vote review step
 * @description Used for displaying comment-question summary in the review step
 */
export interface VoteReviewCommentPrompt {
  /** One-based prompt index for display */
  index: number;
  /** Comment prompt text (blank prompts are filtered out — they are dropped on submit) */
  prompt: string;
}

/** A Majority vote's stored rules (#6392); `null` means the rule is not set. */
export interface VoteMajorityRules {
  /** Required turnout percentage, or `null` for no quorum */
  quorumPercentage: number | null;
  /** Share of option votes the leader needs, or `null` for plurality */
  winningThresholdPercentage: number | null;
}

/**
 * Live quorum progress of an open Majority vote (#6781), from its indexed counts.
 * @description `votersNeeded` is the vote detail page's `computeMajorityQuorumStatus` count for the same responses and invited total.
 */
export interface VoteQuorumProgress {
  /** Required turnout percentage */
  required: number;
  /** Display turnout percentage, capped like other participation figures */
  turnoutPercent: number;
  /** Turnout has reached the quorum */
  met: boolean;
  /** More responses needed to reach the quorum; 0 once met */
  votersNeeded: number;
  /** Responses received, abstentions included */
  responses: number;
  /** Invited electorate */
  invited: number;
  /** Invited voters who have not responded yet */
  notResponded: number;
  /** The deadline is less than `VOTE_DEADLINE_SOON_DAYS` away (an overdue but still open vote included) */
  closingSoon: boolean;
  /** Below quorum and closing soon */
  atRisk: boolean;
}

/** Turnout against a Majority vote's quorum (#6392). */
export interface VoteMajorityQuorumStatus {
  /** Required turnout percentage, or `null` when no quorum is set */
  required: number | null;
  /** Display turnout (votes and abstentions ÷ eligible voters), capped like other participation figures */
  turnoutPercent: number;
  /** The quorum rule passes — always true when no quorum is set */
  met: boolean;
  /** A quorum is set and turnout has reached it — false when no quorum is set */
  reached: boolean;
  /** Additional voters needed to reach the quorum (#6486); 0 when reached, when no quorum is set, or with no recipients */
  votersNeeded: number;
}

/** Result of judging one Majority question (#6392). */
export type VoteMajorityOutcomeResult = 'winner' | 'tie' | 'none';

/** Why a closed Majority question has no winner (#6392). */
export type VoteMajorityNoWinnerReason = 'quorum_not_met' | 'threshold_not_met' | 'quorum_and_threshold_not_met' | 'no_votes';

/** Majority verdict for one question (#6392), judged in the frontend because upstream computes none. */
export interface VoteMajorityQuestionOutcome {
  /** Question identifier */
  questionId: string;
  /** Winner, tie, or no winner (always `'none'` while the vote is open) */
  result: VoteMajorityOutcomeResult;
  /** Why there is no winner on a closed vote; `null` for a winner, a tie, or an open vote */
  reason: VoteMajorityNoWinnerReason | null;
  /** Option texts that won or tied; empty when there is no winner */
  winnerTexts: string[];
  /** Leading option texts in ballot order, set for every outcome including no winner, so a missed threshold can name the leader (#6487) */
  leaderTexts: string[];
  /** Votes for the leading option */
  leaderVotes: number;
  /** Leading option's share of the votes cast for an option (abstentions excluded), rounded to a whole percent */
  leaderShare: number;
  /** Winning threshold percentage, or `null` for plurality */
  threshold: number | null;
}

/**
 * Processed option data for vote results display
 * @description Contains computed values for displaying vote results
 */
export interface VoteResultsOption {
  /** Choice identifier */
  choiceId: string;
  /** Option text */
  text: string;
  /** Number of votes received */
  voteCount: number;
  /** Share of all responses cast (0-100); on a Majority vote, share of the votes cast for an option, set by applyMajorityOutcomeToQuestions (#6485) */
  percentage: number;
  /** Unrounded Majority share for bar geometry; other voting methods fall back to percentage. */
  barPercentage?: number;
  /** Whether this option is the winner (highest votes, no tie) - only for closed votes */
  isWinner: boolean;
  /** Whether this option is tied for the lead - only for closed votes */
  isTied: boolean;
  /** Whether this option is currently leading (for live votes) */
  isLeading: boolean;
}

/**
 * Processed question data for vote results display
 * @description Contains question with processed options for results view
 */
export interface VoteResultsQuestion {
  /** Question identifier */
  questionId: string;
  /** Question text/prompt */
  question: string;
  /** Processed options with vote counts and percentages */
  options: VoteResultsOption[];
  /** Sum of option votes for this question (abstentions excluded) */
  totalVotes: number;
  /** Majority winning threshold for the bar marker (#6485); null or absent when none */
  thresholdPercent?: number | null;
}

/**
 * One-line results summary for a question
 * @description Built by `buildVoteResultsSummary` for the vote detail Overview card, which shows the leading choice
 * instead of the full breakdown; an ended ranked vote or a closed Majority vote shows its final outcome with `VoteOverviewOutcome`
 * instead (#6124, #6392).
 */
export interface VoteResultsSummaryLine {
  /** Question identifier */
  questionId: string;
  /** Question text/prompt */
  question: string;
  /** Summary sentence, e.g. "Yes leads with 87%" */
  text: string;
}

/** One runner-up row under the vote detail Overview outcome (#6124); `detail` is null when there is nothing to add. */
export interface VoteOverviewStanding {
  choiceId: string;
  choiceText: string;
  /** Competition rank, rendered as an ordinal */
  rank: number;
  /** e.g. "Won 2 out of 3 possible head-to-head matchups", "Eliminated in round 1" or "Not elected" */
  detail: string | null;
}

/**
 * Method-agnostic final outcome of a ranked (#6124) or closed Majority (#6392, #6487) question for the vote detail Overview card
 * @description Built by `buildCondorcetOverviewOutcome` (Condorcet IRV), `buildRankedOverviewOutcome` (IRV, Meek STV) or
 * `buildMajorityOverviewOutcome` (Majority), and rendered by `lfx-vote-overview-outcome`. `standings` holds only the rows
 * after the winners, capped to `VOTE_OVERVIEW_STANDINGS_LIMIT` (always empty for Majority); `hiddenCount` is how many more
 * rows the Results tab lists.
 */
export interface VoteOverviewOutcome {
  questionId: string;
  prompt: string;
  result: 'winner' | 'tie' | 'none';
  label: 'Winner' | 'Elected' | 'Tied' | 'No winner';
  /** Winning, elected or tied option names; empty for no winner */
  winnerTexts: string[];
  /** How the result was decided; null when there is nothing to explain */
  explanation: string | null;
  /** Majority no-winner reason shown instead of "No winner could be determined"; unset for ranked outcomes (#6487) */
  noWinnerText?: string | null;
  standings: VoteOverviewStanding[];
  hiddenCount: number;
}

/**
 * Participation statistics for vote results
 * @description Contains participation metrics for the results header
 */
export interface VoteParticipationStats {
  /** Total number of eligible voters */
  eligibleVoters: number;
  /** Number of responses received */
  totalResponses: number;
  /** Participation rate as percentage (0-100) */
  participationRate: number;
  /** Number of voters who abstained — a subset of totalResponses (upstream counts abstentions as cast responses but excludes them from choice tallies) */
  abstainedVoters: number;
  /** Abstentions as a percentage of all responses cast (0-100) */
  abstainedRate: number;
}

/**
 * Vote count per choice from the results API
 * @description Used in PollQuestionResult for generic/plurality vote counts
 */
export interface VoteResultChoiceCount {
  /** Choice identifier */
  choice_id: string;
  /** Number of votes for this choice */
  vote_count: number;
  /** Percentage of total votes (0-100) */
  percentage: number;
}

/**
 * Rank count for ranked-choice voting results
 * @description Maps a rank position to the number of voters who assigned it
 */
export interface RankCount {
  /** Rank position (1-based) */
  rank: number;
  /** Number of voters who assigned this rank */
  count: number;
}

/**
 * One head-to-head pairing in a Condorcet matrix
 * @description Each `ranked_choice_votes[]` row lists its own choice against every other choice, so a pair appears
 * once from each side. Mirrors lfx-v2-voting-service `CondorcetMatrixEntryResponseBody`.
 */
export interface CondorcetMatrixEntry {
  /** Choice this row belongs to */
  choice_id: string;
  /** Opponent choice */
  other_choice_id: string;
  /** Ballots that rank `choice_id` above `other_choice_id` */
  choice_id_wins: number;
  /** Ballots that rank `other_choice_id` above `choice_id` */
  other_choice_id_wins: number;
  /** Display string, e.g. `23(10)` */
  result: string;
}

/**
 * Ranked-choice vote result for a single choice
 * @description Contains rank distribution and Condorcet matrix data
 */
export interface RankedChoiceVoteResult {
  /** Choice identifier */
  choice_id: string;
  /** Distribution of ranks assigned to this choice */
  rank_counts: RankCount[];
  /** Condorcet pairwise comparison matrix entries — upstream omits this with `omitempty` outside Condorcet-IRV */
  condorcet_matrix?: CondorcetMatrixEntry[];
}

/**
 * Winner information for ranked-choice voting
 * @description Computed by ITX (`pkg/results/calculate.go`) — the authoritative outcome for every ranked method
 */
export interface RankedChoiceWinnerInfo {
  /** Winning choices (several on a tie; the elected seats for Meek STV) — not every choice on the ballot */
  poll_choices: { choice_id: string; choice_text: string }[];
  /** Whether no Condorcet winner existed and Condorcet-IRV fell back to instant-runoff eliminations — upstream `*bool` */
  condorcet_irv_used_for_eliminations?: boolean;
}

/**
 * Per-choice vote count in one IRV round
 * @description Mirrors lfx-v2-voting-service `VoteCountResponseBody`
 */
export interface IrvRoundVoteCount {
  /** Choice identifier */
  choice_id: string;
  /** Continuing ballots counted for this choice in the round */
  vote_count: number;
  /** Share of the round's votes (0-100), when upstream supplies it */
  percentage?: number;
}

/**
 * State of a single instant-runoff counting round (Instant Runoff, or Condorcet-IRV with eliminations)
 * @description Mirrors lfx-v2-voting-service `IRVRoundSummaryResponseBody`
 */
export interface IrvRoundSummary {
  /** Round number (1-based) */
  round_number: number;
  /** Vote counts per continuing choice */
  votes: IrvRoundVoteCount[];
  /** Total votes counted in this round */
  total_votes: number;
  /** Lowest vote count in this round */
  min_votes?: number;
  /** Ballots with no continuing choice left */
  exhausted_votes: number;
  /** Votes moved to other choices by this round's elimination */
  transferred_votes?: IrvRoundVoteCount[];
  /** Votes needed to win */
  threshold: number;
  /** Choice eliminated at the end of this round */
  eliminated_choice_id?: string;
  /** Upstream round description */
  message: string;
}

/**
 * Per-choice vote count in one Meek STV round
 * @description Mirrors lfx-v2-voting-service `MeekSTVVoteCountResponseBody`. Counts are decimals rounded to two places
 * by ITX, which the voting service returns as numbers since #6629.
 */
export interface MeekStvVoteCount {
  /** Choice identifier */
  choice_id: string;
  /** Votes for this choice in the round */
  vote_count: number;
}

/**
 * Choice elected in a Meek STV round
 * @description Mirrors lfx-v2-voting-service `MeekSTVElectedChoiceResponseBody`
 */
export interface MeekStvElectedChoice {
  /** Choice identifier */
  choice_id: string;
  /** Votes for this choice when elected */
  vote_count: number;
  /**
   * Votes over the quota, transferred onward. meek-stv v1.0.3 logs the elected choice before it computes the surplus, so
   * ITX always sends 0 here; `buildMeekStvRoundsView` derives the surplus from `vote_count` and the round's `threshold` (#6050).
   */
  surplus_votes: number;
}

/**
 * State of a single Meek STV counting round
 * @description Mirrors lfx-v2-voting-service `MeekSTVRoundSummaryResponseBody`
 */
export interface MeekStvRoundSummary {
  /** Round number (1-based) */
  round_number: number;
  /** Vote counts per choice */
  votes: MeekStvVoteCount[];
  /** Total votes counted in this round */
  total_votes: number;
  /** Ballots with no continuing choice left */
  exhausted_votes: number;
  /** Quota needed to be elected */
  threshold: number;
  /** Upstream round description */
  message: string;
  /** Choices elected in this round */
  elected_choices?: MeekStvElectedChoice[];
  /** Choices eliminated in this round */
  eliminated_choices?: MeekStvVoteCount[];
  /** Votes transferred in this round */
  transferred_votes?: MeekStvVoteCount[];
  /** Surplus votes distributed in this round */
  surplus_votes?: MeekStvVoteCount[];
}

/**
 * Question definition within a poll result
 * @description Question metadata as returned by the results API
 */
export interface PollResultQuestion {
  /** Question identifier */
  question_id: string;
  /** Question text/prompt */
  prompt: string;
  /** Question type */
  type: 'single_choice' | 'multiple_choice';
  /** Available choices for this question */
  choices: { choice_id: string; choice_text: string }[];
}

/**
 * Aggregated results for a single poll question
 * @description Contains vote counts, ranked-choice data, and winner info
 */
export interface PollQuestionResult {
  /** Question definition */
  question: PollResultQuestion;
  /** Generic/plurality vote counts per choice — upstream omits this with `omitempty` for a ranked-choice question */
  generic_choice_votes?: VoteResultChoiceCount[];
  /** Ranked-choice vote results per choice — upstream omits this with `omitempty` for a generic-choice question */
  ranked_choice_votes?: RankedChoiceVoteResult[];
  /** Winner information for ranked-choice voting */
  ranked_choice_winner_info?: RankedChoiceWinnerInfo;
  /** IRV round-by-round elimination summary — only for Instant Runoff, or Condorcet-IRV with eliminations */
  irv_round_summary?: IrvRoundSummary[];
  /** Meek STV round-by-round summary — only for Meek STV */
  meek_stv_round_summary?: MeekStvRoundSummary[];
}

/**
 * Single voter's response to a comment prompt in results
 * @description On pseudo-anonymous votes and non-manager reads of named votes, the BFF returns
 * `comment_text` only: identity fields
 * (`user_id`, `user_name`, `profile_picture`) and the ballot-linking fields (`vote_id`,
 * `vote_creation_time`, `abstained`) are absent, not empty (#3916, #4330)
 */
export interface PollCommentResponse {
  /** Vote response (ballot) identifier — absent in text-only responses, since it would re-link the comment to its author */
  vote_id?: string;
  /** Voter's user identifier — absent in text-only responses */
  user_id?: string;
  /** Submitted comment text */
  comment_text: string;
  /** Voter's display name — absent in text-only responses */
  user_name?: string;
  /** Voter's profile picture URL — absent in text-only responses. Reserved for future avatar rendering; the vote detail page does not render it yet. */
  profile_picture?: string;
  /** Timestamp when the voter submitted their vote — absent in text-only responses */
  vote_creation_time?: string;
  /** Whether the voter abstained from voting — absent in text-only responses */
  abstained?: boolean;
}

/**
 * Comment results for a poll comment prompt
 * @description Contains the prompt definition and submitted voter responses, subject to the BFF per-prompt cap
 */
export interface PollCommentResult {
  /** Comment prompt definition */
  prompt: PollCommentPrompt;
  /**
   * Submitted voter responses. The BFF caps this at `VOTE_COMMENT_RESULTS_MAX_RESPONSES_PER_PROMPT`:
   * named manager reads keep the most recent responses; pseudo-anonymous votes and every non-manager read
   * keep the first responses in comment-text order, without timestamps. Compare against `total_responses` to detect truncation.
   */
  responses: PollCommentResponse[];
  /**
   * Total submitted responses before the BFF per-prompt cap. Set by the BFF results endpoint;
   * absent when talking to the upstream service directly. Greater than `responses.length` only
   * when the list was truncated.
   */
  total_responses?: number;
}

/**
 * Results view model for a single comment response
 * @description PollCommentResponse with `comment_text` pre-split into paragraphs (blank-line
 * separated, single line breaks preserved within a paragraph) so the template can render
 * comment paragraphs directly. Assembled by VoteCommentResultsComponent (`lfx-vote-comment-results`) and,
 * for the vote detail Overview preview, by `getRecentCommentResponses`.
 */
export interface CommentResponseView extends PollCommentResponse {
  /** `comment_text` split into paragraphs via `splitIntoParagraphs` */
  paragraphs: string[];
  /** Position in the rendered list — the prompt's response list on Comments or the Overview preview list. Text-only responses track by this privacy-safe identity; the Overview tracks by `previewKey`. */
  position: number;
  /** UI-only question text for answers flattened into the Overview preview. */
  promptText?: string;
  /** UI-only Overview key: prompt plus ballot ID, or prompt-local position when the response is text-only. */
  previewKey?: string;
}

/**
 * Results view model for one comment prompt's continuous response list
 * @description PollCommentResult with all returned `responses` decorated for display.
 * Assembled by VoteCommentResultsComponent (`lfx-vote-comment-results`).
 */
export interface CommentResultView extends Omit<PollCommentResult, 'responses'> {
  /** All returned responses with display-ready paragraph splits */
  responses: CommentResponseView[];
  /** Post-BFF-cap response count; the pre-cap total lives in `total_responses` */
  totalResponses: number;
}

/**
 * Full response from the vote results API
 * @description Aggregated results for all questions and comments in a vote
 * @see GET /votes/{vote_uid}/results
 */
export interface VoteResultsResponse {
  /** Results for each poll question */
  poll_results: PollQuestionResult[];
  /** Comment results for each comment prompt */
  comment_results: PollCommentResult[];
  /** Total number of eligible recipients */
  num_recipients: number;
  /** Number of votes cast */
  num_votes_cast: number;
  /** Number of voters who abstained — absent when `results_held` is true */
  num_abstained?: number;
  /** Poll end/deadline timestamp */
  poll_end_time: string;
  /**
   * True while a pseudo-anonymous vote's totals, abstention count and comments are held (#3916):
   * the vote has not ended, or upstream is still holding. `poll_results` and `comment_results` are
   * then empty and `num_abstained` is absent; `num_recipients` and `num_votes_cast` are kept.
   */
  results_held?: boolean;
  /** IANA timezone of the poll deadline. Read surfaces render viewer-local; retained for backend display metadata. Absent on legacy votes. */
  poll_end_time_timezone?: string;
}

/**
 * Choice definition for creating a poll question
 * @description Used in CreatePollQuestion to define answer options
 */
export interface CreatePollChoice {
  /** Display text for the choice */
  choice_text: string;
}

/**
 * Question definition for creating a poll
 * @description Used in CreateVoteRequest to define poll questions
 */
export interface CreatePollQuestion {
  /** Question text/prompt */
  prompt: string;
  /** Question type - single or multiple choice */
  type: 'single_choice' | 'multiple_choice';
  /** Available choices for this question */
  choices: CreatePollChoice[];
}

/**
 * Comment prompt definition for creating a poll
 * @description Used in CreateVoteRequest to define optional comment prompts.
 * Aligns with upstream PollCommentPromptInput — prompt IDs are server-assigned,
 * so the request carries only the prompt text.
 */
export interface CreatePollCommentPrompt {
  /** Comment prompt text */
  prompt: string;
}

/**
 * Request body for creating a vote/poll
 * @description Aligns with LFX v2 voting service API contract
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface CreateVoteRequest {
  /** Name/title of the poll (required) */
  name: string;
  /** Description of the poll (required by voting service API) */
  description: string;
  /** Poll end/deadline timestamp in RFC3339/ISO format (required) */
  end_time: string;
  /** Required. IANA timezone the end_time wall-clock was picked in (e.g. "America/New_York") — ITX honors end_time exactly as sent in this timezone. */
  end_time_timezone: string;
  /** V2 project UID the poll belongs to (required) */
  project_uid: string;
  /** V2 committee UID - required for single committee votes */
  committee_uid: string;
  /** V2 committee UIDs - for multi-committee votes */
  committee_uids?: string[];
  /** Eligible voting roles/statuses for this poll (e.g., ["voting_rep"]) */
  committee_filters?: string[];
  /** Questions in this poll */
  poll_questions?: CreatePollQuestion[];
  /** Optional comment prompts for voter feedback */
  poll_comment_prompts?: CreatePollCommentPrompt[];
  /** Whether voting is pseudo-anonymous */
  pseudo_anonymity?: boolean;
  /** Poll voting method type (defaults to "generic") */
  poll_type?: PollType;
  /** Number of winners for elections */
  num_winners?: number;
  /** Whether to allow abstain option */
  allow_abstain?: boolean;
  /** Whether voters may change a submitted ballot until the vote ends; absent means allowed */
  allow_vote_change?: boolean;
  /** Quorum percentage required for vote to be valid */
  quorum_percentage?: number;
  /** Winning threshold percentage required */
  winning_threshold_percentage?: number;
}

/**
 * Ranked choice submission for a single choice in a ranked-choice question
 * @description Aligns with upstream RankedChoiceInput
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface RankedChoiceInput {
  /** Choice identifier (UUID) */
  choice_id: string;
  /** 1-based rank assigned to the choice */
  choice_rank: number;
}

/**
 * Voter's answer to a single question on a ballot submission
 * @description Aligns with upstream VoteAnswerInput
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface VoteAnswerInput {
  /** Question identifier (UUID) */
  question_id: string;
  /** Selected choice IDs for generic / single-choice / multi-choice questions */
  choice_ids?: string[];
  /** Ranked choices for ranked-choice voting questions */
  ranked_choices?: RankedChoiceInput[];
}

/**
 * Voter's response to a single comment prompt on a ballot submission
 * @description Aligns with upstream comment_responses entries
 */
export interface CommentResponseInput {
  /** Comment prompt identifier (UUID) */
  prompt_id: string;
  /** Voter's comment text */
  comment_text: string;
}

/**
 * Request body for submitting a vote response (ballot)
 * @description Aligns with upstream POST /vote_responses
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface CreateVoteResponseRequest {
  /** Client-generated vote response identifier (UUID) */
  vote_response_uid: string;
  /** Vote/poll identifier this response belongs to (UUID) */
  vote_uid: string;
  /** Whether the voter is abstaining */
  abstain: boolean;
  /** Voter's answers — required when not abstaining */
  user_vote_content?: VoteAnswerInput[];
  /** Voter's responses to optional comment prompts */
  comment_responses?: CommentResponseInput[];
}

/**
 * Request body for changing the caller's own submitted ballot (PUT /api/votes/:uid/my-response, #4723)
 * @description The BFF resolves the ballot from the caller's own row; the client never supplies a response uid.
 */
export interface UpdateMyVoteResponseRequest {
  /** Whether the voter is abstaining */
  abstain: boolean;
  /** Voter's answers — required when not abstaining */
  user_vote_content?: VoteAnswerInput[];
  /** Voter's responses to optional comment prompts; replaces the stored comments */
  comment_responses?: CommentResponseInput[];
}

/**
 * Upstream GET /vote_responses/{vote_response_uid} subset read by the BFF (#4331).
 * @description Read straight from the voting service, which (unlike the query-service index)
 * returns ballot content on pseudo-anonymous votes too. Never forwarded to the client as-is.
 */
export interface VoteResponseDetail {
  /** Vote response (ballot) identifier */
  vote_response_uid: string;
  /** Parent vote identifier */
  vote_uid: string;
  /** Upstream submission status */
  vote_status?: string;
  /** Whether the ballot is an abstention */
  abstained?: boolean;
  /** Answers to the poll questions — choice arrays may be omitted when empty */
  poll_answers?: IndexedPollAnswer[];
  /** Responses to comment prompts */
  comment_responses?: CommentResponseInput[];
  /** When the ballot was last submitted */
  vote_creation_time?: string;
  /** ITX's answer to whether this ballot can still be changed; omitted when ITX omits it */
  can_change_vote?: boolean;
  /** Point-in-time: whether submitting this pending response now would end the vote (#4726); missing is treated as false */
  would_end_vote?: boolean;
}

/**
 * The caller's own current ballot, returned by GET /api/votes/:uid/my-ballot (#4331).
 * @description An allowlisted projection of `VoteResponseDetail` for the caller's identity-matched row only.
 */
export interface MyVoteBallot {
  /** Vote response (ballot) identifier */
  vote_response_uid: string;
  /** Parent vote identifier */
  vote_uid: string;
  /** Whether the ballot is an abstention */
  abstained: boolean;
  /** Answers to the poll questions, with choice arrays normalized to `[]` */
  poll_answers: PollAnswer[];
  /** Responses to comment prompts */
  comment_responses: CommentResponseInput[];
  /** When the ballot was last submitted */
  vote_creation_time?: string;
  /** Whether this ballot can still be changed, passed through from ITX; omitted when ITX omits it */
  can_change_vote?: boolean;
}

/**
 * Returned by GET /api/votes/:uid/my-response/would-end-vote (#4726).
 * @description Whether the caller's first submission would end the vote, read at submit time. Advisory and point-in-time.
 */
export interface MyVoteWouldEndVote {
  /** True only when the caller's pending response is the last one outstanding */
  would_end_vote: boolean;
}

/** Inputs to `canChangeSubmittedBallot` (#4723), shared by the vote-link page and the Me-lens Review drawer. */
export interface VoteBallotChangeEligibility {
  /** ITX's own answer when reported; it wins over the derived fallback */
  canChangeVote?: boolean;
  /** The vote's setting; absent means allowed */
  allowVoteChange?: boolean;
  /** The vote's raw status */
  status?: string | null;
  /** Whether the voter has a submitted ballot */
  submitted: boolean;
  /** Whether the voter has been removed from the vote */
  voterRemoved: boolean;
}

/** Cast-drawer form values derived from a `MyVoteBallot` (#4331), keyed by question id / prompt id. */
export interface VoteCastFormPrefill {
  /** Question id → a single choice id (single choice) or choice ids (multiple choice, ranked order) */
  answers: Record<string, string | string[]>;
  /** Whether the ballot is an abstention */
  abstain: boolean;
  /** Comment prompt id → comment text */
  comments: Record<string, string>;
}

/**
 * Request body for updating a vote/poll
 * @description Only permitted when vote status is "disabled"
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface UpdateVoteRequest {
  /** Name/title of the poll */
  name?: string;
  /** Description of the poll */
  description?: string;
  /** Poll end/deadline timestamp in RFC3339/ISO format */
  end_time?: string;
  /** Required. IANA timezone the end_time wall-clock was picked in (e.g. "America/New_York") — ITX honors end_time exactly as sent in this timezone. */
  end_time_timezone: string;
  /** V2 project UID the poll belongs to */
  project_uid?: string;
  /** V2 committee UID */
  committee_uid?: string;
  /** V2 committee UIDs - for multi-committee votes */
  committee_uids?: string[];
  /** Eligible voting roles/statuses for this poll */
  committee_filters?: string[];
  /** Questions in this poll */
  poll_questions?: CreatePollQuestion[];
  /** Optional comment prompts for voter feedback */
  poll_comment_prompts?: CreatePollCommentPrompt[];
  /** Whether voting is pseudo-anonymous */
  pseudo_anonymity?: boolean;
  /** Poll voting method type */
  poll_type?: PollType;
  /** Number of winners for elections */
  num_winners?: number;
  /** Whether to allow abstain option */
  allow_abstain?: boolean;
  /** Whether voters may change a submitted ballot until the vote ends; omitted keeps the stored value */
  allow_vote_change?: boolean;
  /** Quorum percentage required for vote to be valid */
  quorum_percentage?: number;
  /** Winning threshold percentage required */
  winning_threshold_percentage?: number;
}

/**
 * Request body for extending a vote/poll's deadline
 * @description Proxies to the dedicated extend_vote upstream endpoint (POST /votes/{uid}/extend),
 * which — unlike updateVote — is permitted on an active vote. Both fields are required upstream.
 * @see https://github.com/linuxfoundation/lfx-v2-voting-service
 */
export interface ExtendVoteRequest {
  /** New poll end/deadline timestamp in RFC3339/ISO format. Must be later than the vote's current end_time. */
  end_time: string;
  /** IANA timezone the end_time wall-clock was picked in (e.g. "America/New_York") — ITX honors end_time exactly as sent in this timezone. */
  end_time_timezone: string;
}

/** Per-rank distribution row for a ranked-choice question (projection of RankedChoiceVoteResult.rank_counts, built by `buildRankedQuestionViews`). */
export interface RankCountDistribution {
  rank: number;
  count: number;
  percentage: number;
}

/** Per-choice rank distribution for a ranked-choice question (projection of PollQuestionResult.ranked_choice_votes, built by `buildRankedQuestionViews`). */
export interface RankedChoiceDistribution {
  choiceId: string;
  choiceText: string;
  totalRanked: number;
  rankCounts: RankCountDistribution[];
}

/**
 * Final outcome of a ranked-choice question, built by `buildRankedQuestionViews` from `ranked_choice_winner_info`
 * @description `kind` is the counting method that decided it: `condorcet` (a Condorcet winner beat every other choice),
 * `irv` (Instant Runoff, or Condorcet-IRV that fell back to eliminations) or `meek_stv`. `result` is `winner` for one
 * winner (or any elected seats for Meek STV), `tie` for several, `none` for no winner. `roundCount` is 0 when the
 * payload has no round summary.
 */
export interface RankedOutcome {
  kind: 'condorcet' | 'irv' | 'meek_stv';
  result: 'winner' | 'tie' | 'none';
  winnerTexts: string[];
  roundCount: number;
  /** True for an `irv` outcome reached by Condorcet-IRV after no choice beat every other head-to-head */
  condorcetFallback: boolean;
}

/** Outcome banner sentence for `lfx-vote-ranked-question-results`, split around the bolded winner names. */
export interface RankedOutcomeCopy {
  lead: string;
  names: string;
  tail: string;
}

/**
 * One row of a ranked-choice question's standings, built by `buildRankedQuestionViews`
 * @description `rank` uses competition ranking (1, 1, 3). `round` is the elimination or election round, when known.
 * `headToHeadWins`/`headToHeadTotal` are set only for Condorcet-IRV.
 */
export interface RankedStanding {
  choiceId: string;
  choiceText: string;
  rank: number;
  label: 'winner' | 'tied' | 'eliminated' | 'survivor' | 'elected' | 'not_elected' | null;
  round: number | null;
  headToHeadWins: number | null;
  headToHeadTotal: number | null;
}

/** A standings row with its display text, derived by `lfx-vote-ranked-question-results`; `statusText` is null for a row with nothing to add (a runoff survivor). */
export interface RankedStandingRow extends RankedStanding {
  rankText: string;
  statusText: string | null;
}

/**
 * One counting round (a column) of the instant-runoff round view, built by `buildIrvRoundsView` (#6152)
 * @description `continuingBallots` is the round's `total_votes`; `exhaustedBallots` is the running total of ballots with
 * no continuing choice left; `threshold` is the majority needed to win that round.
 */
export interface IrvRoundColumn {
  roundNumber: number;
  continuingBallots: number;
  exhaustedBallots: number;
  threshold: number;
  isFinal: boolean;
}

/**
 * One candidate's count in one round of the instant-runoff round view (#6152)
 * @description `percentage` is a whole-number share of that round's continuing ballots. `status` is `out` (null votes
 * and percentage) once the candidate is no longer in the race, `eliminated` in the round it is eliminated, and
 * `winner`/`tied` in a final round that eliminates nobody.
 */
export interface IrvRoundCell {
  roundNumber: number;
  votes: number | null;
  percentage: number | null;
  status: 'continuing' | 'eliminated' | 'winner' | 'tied' | 'out';
}

/** One candidate row of the instant-runoff round view, with a cell per round (#6152). */
export interface IrvRoundRow {
  choiceId: string;
  choiceText: string;
  cells: IrvRoundCell[];
}

/** Ballots an eliminated candidate passed to one continuing candidate (#6152). */
export interface IrvRoundTransfer {
  choiceId: string;
  choiceText: string;
  votes: number;
}

/**
 * What happened in one round of the instant-runoff round view, built by `buildIrvRoundsView` (#6152)
 * @description `kind` is `eliminated` for a round with an elimination; a final round without one follows the displayed
 * winner or tie. With no displayed winners, it is `exhausted` (no continuing ballots) or `none`. `votes` is the eliminated
 * candidate's count, or the (first) winner's final count. `transfers` and `exhaustedFromElimination` say where an eliminated
 * candidate's ballots went; exhaustion is null when transfer details are missing. `tieBreak` is read from the round message.
 */
export interface IrvRoundStep {
  roundNumber: number;
  kind: 'eliminated' | 'winner' | 'tie' | 'exhausted' | 'none';
  choiceTexts: string[];
  votes: number | null;
  continuingBallots: number;
  threshold: number;
  transfers: IrvRoundTransfer[];
  exhaustedFromElimination: number | null;
  tieBreak: 'lower_preference' | 'random' | null;
  tieBreakLevel: number | null;
}

/** Round-by-round instant-runoff count for a ranked question, rendered by `lfx-vote-irv-rounds` (#6152). */
export interface IrvRoundsView {
  rounds: IrvRoundColumn[];
  rows: IrvRoundRow[];
  steps: IrvRoundStep[];
}

/** A round cell with its display text, derived by `lfx-vote-irv-rounds`; `statusLabel` is null for a continuing or out cell (#6152). */
export interface IrvRoundDisplayCell extends IrvRoundCell {
  votesText: string;
  percentageText: string;
  statusLabel: string | null;
}

/** A candidate row with display cells, derived by `lfx-vote-irv-rounds` (#6152). */
export interface IrvRoundDisplayRow extends IrvRoundRow {
  cells: IrvRoundDisplayCell[];
}

/** One plain-language line of the round-by-round notes, derived by `lfx-vote-irv-rounds` (#6152). */
export interface IrvRoundStepLine {
  roundNumber: number;
  text: string;
}

/**
 * One counting round (a column) of the Meek STV round view, built by `buildMeekStvRoundsView` (#6050)
 * @description `totalVotes` is the round's `total_votes`; `exhaustedVotes` is the running total of votes with no
 * continuing choice left; `quota` is the round's `threshold`, the votes an option needs to be elected.
 */
export interface MeekStvRoundColumn {
  roundNumber: number;
  totalVotes: number;
  exhaustedVotes: number;
  quota: number;
  isFinal: boolean;
}

/**
 * One option's count in one round of the Meek STV round view (#6050)
 * @description `status` is `elected` in the round the option reaches the quota (or in the final round for a winner that
 * took a remaining seat without reaching it), `seated` in later rounds, `eliminated` in the round it is eliminated, and
 * `out` (null votes) once it is eliminated or when the round does not count it.
 */
export interface MeekStvRoundCell {
  roundNumber: number;
  votes: number | null;
  status: 'continuing' | 'elected' | 'seated' | 'eliminated' | 'out';
}

/** One option row of the Meek STV round view, with a cell per round (#6050). */
export interface MeekStvRoundRow {
  choiceId: string;
  choiceText: string;
  cells: MeekStvRoundCell[];
}

/** Votes one option received in a round from a surplus or an elimination (#6050). */
export interface MeekStvRedistribution {
  choiceId: string;
  choiceText: string;
  votes: number;
}

/** An option elected in a Meek STV round, with its count and surplus over that round's quota (#6050). */
export interface MeekStvElectedStep {
  choiceText: string;
  votes: number;
  surplus: number;
}

/** An option eliminated in a Meek STV round, with its count (#6050). */
export interface MeekStvEliminatedStep {
  choiceText: string;
  votes: number;
}

/**
 * What happened in one round of the Meek STV round view, built by `buildMeekStvRoundsView` (#6050)
 * @description `surplusMoves` and `transferMoves` are the votes each option received this round from the surplus of the
 * previous round's elected options (`surplusFrom`) and from the previous round's eliminated options (`transferFrom`).
 * The source lists are empty when the previous round elected or eliminated nobody. `electedWithoutQuota` names, on the
 * final step only, the winners the count seated when it ended without their reaching the quota. `eliminatedInTieBreak`
 * is true when the round also elected an option, so its eliminated options reached the quota but lost the tie-break for
 * the remaining seats rather than having the fewest votes (#7244).
 */
export interface MeekStvRoundStep {
  roundNumber: number;
  quota: number;
  elected: MeekStvElectedStep[];
  eliminated: MeekStvEliminatedStep[];
  eliminatedInTieBreak: boolean;
  electedWithoutQuota: string[];
  surplusFrom: string[];
  surplusMoves: MeekStvRedistribution[];
  transferFrom: string[];
  transferMoves: MeekStvRedistribution[];
}

/** Round-by-round Meek STV count for a ranked question, rendered by `lfx-vote-meek-stv-rounds` (#6050). */
export interface MeekStvRoundsView {
  rounds: MeekStvRoundColumn[];
  rows: MeekStvRoundRow[];
  steps: MeekStvRoundStep[];
}

/** A Meek STV round column with its footer values as display text, derived by `lfx-vote-meek-stv-rounds` (#6050). */
export interface MeekStvRoundDisplayColumn extends MeekStvRoundColumn {
  totalVotesText: string;
  exhaustedVotesText: string;
  quotaText: string;
}

/** A Meek STV round cell with its display text, derived by `lfx-vote-meek-stv-rounds`; `statusLabel` identifies elected, previously elected and eliminated options (#6050). */
export interface MeekStvRoundDisplayCell extends MeekStvRoundCell {
  votesText: string;
  statusLabel: string | null;
}

/** A Meek STV option row with display cells, derived by `lfx-vote-meek-stv-rounds` (#6050). */
export interface MeekStvRoundDisplayRow extends MeekStvRoundRow {
  cells: MeekStvRoundDisplayCell[];
}

/** The plain-language sentences for one round of the Meek STV round notes, derived by `lfx-vote-meek-stv-rounds` (#6050). */
export interface MeekStvRoundStepLine {
  roundNumber: number;
  lines: string[];
}

/** Results view model for a ranked-choice question — projection of PollQuestionResult built by `buildRankedQuestionViews` (vote.utils) and rendered by `lfx-vote-ranked-question-results`. */
export interface RankedQuestionView {
  questionId: string;
  prompt: string;
  /** Rank positions 1..N, one per option, then any reported rank beyond N (#6305); every distribution row has one count per rank, in this order */
  ranks: number[];
  choiceDistributions: RankedChoiceDistribution[];
  /** Final outcome, or null when the payload has no ranked votes */
  outcome: RankedOutcome | null;
  /** Ordered standings rows, empty when `outcome` is null */
  standings: RankedStanding[];
  /** Round-by-round count for an instant-runoff outcome (`outcome.kind === 'irv'`) with round summaries; null otherwise */
  irvRounds: IrvRoundsView | null;
  /** Round-by-round count for a Meek STV outcome (`outcome.kind === 'meek_stv'`) with round summaries; null otherwise (#6050) */
  meekStvRounds: MeekStvRoundsView | null;
  /** Seats a Meek STV question fills (#6669); null for other methods or when no count is stored */
  seatCount: number | null;
}

/** A candidate in a Condorcet IRV question, in `question.choices` order (#5969). */
export interface CondorcetCandidate {
  choiceId: string;
  choiceText: string;
}

/** One row of a Condorcet IRV question's standings (#5969). */
export interface CondorcetStandingRow {
  /** Competition rank ("1, 2, 2, 4") */
  rank: number;
  choiceId: string;
  choiceText: string;
  /** Head-to-head matchups this candidate won */
  winCount: number;
  /** Head-to-head matchups possible — 0 when the matrix is missing */
  totalMatchups: number;
  isWinner: boolean;
  /** A winner who shares the win */
  isTied: boolean;
  /** Instant-runoff round that eliminated the candidate; null when not eliminated */
  eliminatedInRound: number | null;
}

/** One pairwise comparison table cell: "{rowWins}–{colWins}" with its result for the row candidate (#5969). */
export interface CondorcetPairwiseCell {
  value: string;
  result: 'win' | 'loss' | 'tie' | 'neutral' | 'self';
}

/** One row of the pairwise comparison table (#5969). */
export interface CondorcetPairwiseRow {
  candidate: CondorcetCandidate;
  cells: CondorcetPairwiseCell[];
}

/** One row of the candidate rank summary: voters per rank position, index 0 = 1st (#5969). */
export interface CondorcetRankSummaryRow {
  candidate: CondorcetCandidate;
  counts: number[];
}

/** One distinct ballot ordering and how many ballots used it (#5969). */
export interface CondorcetBallotPatternRow {
  /** Stable identity from ordered choice IDs; unchanged when its count or display names change */
  key: string;
  count: number;
  /** Candidate names, 1st choice first; partial ballots are shorter than the candidate list */
  ranking: string[];
}

/** Results view model for a Condorcet IRV question — built by `buildCondorcetQuestionViews`, rendered by `lfx-vote-condorcet-results` (#5969). */
export interface CondorcetQuestionView {
  questionId: string;
  prompt: string;
  candidates: CondorcetCandidate[];
  outcome: CondorcetOutcome;
  /** Winner names from the voting service; several for a tie, empty for no winner */
  winnerNames: string[];
  /** The service fell back to instant-runoff elimination */
  usedIrv: boolean;
  standings: CondorcetStandingRow[];
  pairwise: CondorcetPairwiseRow[];
  /** Rank positions 1..N, one per candidate */
  ranks: number[];
  rankSummary: CondorcetRankSummaryRow[];
  /** Distinct ballot orderings, most common first; null when individual ballots aren't available */
  ballotPatterns: CondorcetBallotPatternRow[] | null;
  /** Round-by-round count of the instant-runoff fallback; null unless `usedIrv` and round summaries exist (#6152) */
  irvRounds: IrvRoundsView | null;
}

/** Context for polling a named Condorcet vote's ballots on the Results tab (#5969). */
export interface CondorcetBallotsKey {
  uid: string;
  /** Whether Results is active; inactive keys retain eligibility so privacy changes invalidate cached ballots */
  active: boolean;
  /** Vote detail refresh tick, bumped after a ballot is cast from the page */
  tick: number;
  /** Voting ended and final totals were released; starts the bounded ballot-confirmation window */
  closed: boolean;
  /** A draft has no ballots, and the voters endpoint refuses it, so the read is skipped */
  draft: boolean;
}

/** The latest named-ballot read for a Condorcet vote and the vote it belongs to (#5969). */
export interface CondorcetBallotsRead {
  uid: string;
  /** Null when the first read for this vote failed */
  voters: VoteVoter[] | null;
  /** The latest refresh failed; any retained ballots may be out of date */
  stale: boolean;
  /** The bounded final ballot-confirmation window is still running */
  confirming: boolean;
}

/**
 * Terminal decision for a cursor-pagination page-jump walk
 * @description Discriminated union returned by resolveCursorWalkOutcome:
 * - `show`: the target page was reached — render the response as-is
 * - `restart`: the cursor exhausted or the target came back empty — reset the token chain and drop to page 1
 *   (`refetch` is false when the walk never left page 1, so its response is already the page-1 payload)
 * - `clamp`: the walk hit its request ceiling before the target — clamp the paginator to `clampIndex`, the last fetched page
 */
export type CursorWalkOutcome = { action: 'show' } | { action: 'restart'; refetch: boolean } | { action: 'clamp'; clampIndex: number };

/**
 * Why comment results render as text only (#4330): `pseudo_anonymous` for a pseudo-anonymous vote (#3916), and
 * `voter_view` for a non-manager on a named vote — only vote managers see who wrote each comment.
 */
export type VoteCommentAnonymityReason = 'pseudo_anonymous' | 'voter_view';

/** Tabs on the vote detail page (#3913); Overview is the default and is omitted from the `?tab=` query param. */
export type VoteDetailTab = 'overview' | 'results' | 'comments' | 'voters';

/** Action key of a clickable summary card on the vote detail page (#4447). */
export type VoteDetailSummaryCardAction = (typeof VOTE_DETAIL_SUMMARY_CARD_ACTIONS)[keyof typeof VOTE_DETAIL_SUMMARY_CARD_ACTIONS];

/** One pill in the vote detail page's tab strip. */
export interface VoteDetailTabOption {
  key: VoteDetailTab;
  label: string;
  /** Font Awesome icon class, e.g. `fa-chart-simple` */
  icon: string;
  /** Count badge shown after the label; omitted or zero shows no badge (#4768). */
  count?: number;
  /** Screen-reader text for the badge, e.g. `5 comments`; the visible badge is `aria-hidden`. */
  countLabel?: string;
}

/** Single load-state emission for the vote detail page — loading, in-place 404, transient error, or the loaded vote. */
export interface VoteDetailState {
  loading: boolean;
  /** Vote missing or not viewable (400/403/404) — rendered as the shared Not Found page, HTTP 404 under SSR */
  notFound: boolean;
  /** Transient failure — retry card, HTTP 200 */
  error: boolean;
  vote: Vote | null;
}

/**
 * Which voter-side results panel a viewer without write access sees — rendered by the vote detail page:
 * - `not_voted`: active vote, no ballot recorded yet
 * - `submitted`: active vote, ballot recorded (results stay hidden until close)
 * - `closed`: ended vote — final results for a participant
 * - `access_denied`: the viewer was removed from the vote
 * - `not_participant`: the viewer was never invited
 */
export type VoterResultsState = 'not_voted' | 'submitted' | 'closed' | 'access_denied' | 'not_participant';

/** Data passed to the mailing-list picker opened from a votes-table row when the committee has several lists (#3658). */
export interface VoteMailingListReminderDialogData {
  vote: VoteTableRow;
  /** The committee's mailto-safe lists — already filtered by the caller. */
  lists: GroupsIOMailingList[];
}

/** Subject and plain-text body of a mailing-list reminder draft, before `mailto:` encoding. */
export interface VoteMailingListReminderDraft {
  subject: string;
  body: string;
}

/** One radio choice in the mailing-list picker when the committee has several lists. */
export interface VoteMailingListReminderListOption {
  uid: string;
  /** `{group_name} ({address})` — the radio wrapper's label is a plain string. */
  label: string;
}

/** One line of the thank-you screen's recap: a question prompt and what the voter chose for it. */
export interface VoteAnswerSummaryLine {
  question_id: string;
  prompt: string;
  answer: string;
}

/** Page states of the login-free vote link ballot page (#4363). */
export type VoteLinkState = 'loading' | 'ready' | 'not-open' | 'submitted' | 'updated' | 'invalid' | 'ended' | 'removed' | 'error';
