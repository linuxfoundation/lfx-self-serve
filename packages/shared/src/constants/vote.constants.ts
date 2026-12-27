// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PollType, VoteSort, VoteVoterStatus } from '../enums/poll.enum';
import type {
  VoteCommentAnonymityReason,
  VoteMajorityRuleOption,
  VoteMethodOption,
  VoteDetailTab,
  VoteDetailTabOption,
  VoteListGroupKey,
  VoteListOutcomeResultTag,
  VoteParticipationStatusFilter,
  VotePendingChanges,
  VotePollTypeFilterOption,
  VoteSortOption,
  VoteSummaryOutcomeDisplay,
  VoteSummaryRecipientOutcome,
  VoteVoterStatusFilter,
} from '../interfaces/poll.interface';
import { lfxColors } from './colors.constants';

/** Rolling deadline window shared by personal and management vote summaries. */
export const VOTES_STATS_WINDOW_DAYS = 7;

/** Compatibility alias for the My Votes summary. */
export const MY_VOTES_STATS_WINDOW_DAYS = VOTES_STATS_WINDOW_DAYS;

/** Deadline groups of the redesigned votes list (#6220), soonest first: before the viewer's next local midnight, within the rolling stats window, or later. */
export const VOTE_DEADLINE_GROUP = {
  CLOSES_TODAY: 'closes-today',
  THIS_WEEK: 'this-week',
  LATER: 'later',
} as const;

/** Status groups of the redesigned votes list's All tab (#6220). Voters see Needs your vote, Open and Closed; managers see Open, Drafts and Closed. */
export const VOTE_STATUS_GROUP = {
  NEEDS_VOTE: 'needs-vote',
  OPEN: 'open',
  DRAFTS: 'drafts',
  CLOSED: 'closed',
} as const;

/** Every group key of the redesigned votes list (#6220). */
export const VOTE_LIST_GROUP = { ...VOTE_DEADLINE_GROUP, ...VOTE_STATUS_GROUP } as const;

/** Section header copy for each votes-list group (#6220). */
export const VOTE_LIST_GROUP_LABELS: Readonly<Record<VoteListGroupKey, string>> = {
  [VOTE_LIST_GROUP.CLOSES_TODAY]: 'Closes today',
  [VOTE_LIST_GROUP.THIS_WEEK]: 'This week',
  [VOTE_LIST_GROUP.LATER]: 'Later',
  [VOTE_LIST_GROUP.NEEDS_VOTE]: 'Needs your vote',
  [VOTE_LIST_GROUP.OPEN]: 'Open',
  [VOTE_LIST_GROUP.DRAFTS]: 'Drafts',
  [VOTE_LIST_GROUP.CLOSED]: 'Closed',
};

/** Me-lens All tab Open header when every vote in it already has the viewer's ballot (#6220); an unknown response keeps the plain "Open". */
export const VOTE_LIST_OPEN_VOTED_LABEL = 'Open · voted';

/** Colour tone of a votes-list deadline label (#6220): red under a day, amber under three days, neutral otherwise, muted once closed. */
export const VOTE_DEADLINE_TONE = {
  URGENT: 'urgent',
  SOON: 'soon',
  DEFAULT: 'default',
  PAST: 'past',
} as const;

/** An open vote's deadline label turns urgent (red) and counts hours below this many hours left (#6220). */
export const VOTE_DEADLINE_URGENT_HOURS = 24;

/** An open vote's deadline label turns amber below this many days left (#6220). */
export const VOTE_DEADLINE_SOON_DAYS = 3;

/**
 * States of the votes list's next-step banner (#6223). The manager states are ordered: closing soon, drafts, results ready (#7445),
 * then all quiet. The Me lens uses the two ME_ states only.
 */
export const VOTE_NEXT_STEP_KIND = {
  ME_PENDING: 'me-pending',
  ME_CAUGHT_UP: 'me-caught-up',
  CLOSING_SOON: 'closing-soon',
  DRAFTS: 'drafts',
  RESULTS_READY: 'results-ready',
  ALL_QUIET: 'all-quiet',
  SUMMARY_ERROR: 'summary-error',
} as const;

/** Fixed copy of the votes list's next-step banner (#6223); counts, names and deadlines are filled in by the banner. */
export const VOTE_NEXT_STEP_COPY = {
  START_VOTING: 'Start voting',
  NEXT_UP_PREFIX: 'Next up:',
  CAUGHT_UP_HEADING: "You're all caught up",
  CAUGHT_UP_DETAIL: 'Nothing open is waiting for your ballot.',
  CLOSING_SOON_MISSING_VOTERS: 'are still missing voters',
  NOT_VOTED: "haven't voted",
  REMIND_VOTERS: 'Remind voters',
  EXTEND: 'Extend',
  DRAFTS_HEADING_ONE: "1 draft hasn't been sent to voters",
  DRAFTS_HEADING_MANY_SUFFIX: "drafts haven't been sent to voters",
  DRAFTS_OLDEST_PREFIX: 'Oldest:',
  REVIEW_DRAFTS: 'Review drafts',
  RESULTS_READY_HEADING_PREFIX: 'Results are ready for',
  RESULTS_CLOSED_HEADING_SUFFIX: 'closed recently',
  RESULTS_HELD_NOTE: '(results pending)',
  SEE_RESULTS: 'See results',
  ALL_QUIET_HEADING: 'No open vote needs attention',
  SUMMARY_ERROR_HEADING: "We couldn't load what needs your attention",
  SUMMARY_ERROR_DETAIL: 'The list below still works.',
  RETRY: 'Retry',
} as const;

/** A closed vote's results stay on a manager's next-step banner for this many days after it closed (#7445), as a rolling window. */
export const VOTE_RESULTS_READY_DAYS = 7;

/**
 * How many recently closed votes the next-step banner names, and asks outcomes for (#7445). The banner's sentence is written
 * for two names, so changing this also means changing `resultsDetailParts` in the banner component.
 */
export const VOTE_NEXT_STEP_NAMED_RESULTS = 2;

/** A vote awaiting the viewer's ballot reads as New for this many hours after it was created (#6220). */
export const VOTE_LIST_NEW_WINDOW_HOURS = 24;

/** Deadline label of an open vote whose deadline has already passed but which has not closed yet (#6220). */
export const VOTE_DEADLINE_CLOSING_NOW_LABEL = 'Closing now';

/** Deadline label of a vote that closed earlier on the viewer's current local day (#6220). */
export const VOTE_DEADLINE_CLOSED_TODAY_LABEL = 'Closed today';

/**
 * What the middle column of a redesigned votes-list row shows (#7101): the voter's own state (waiting or voted), turnout,
 * a draft that has not been sent, or the participation fallback when counts can't be shown.
 */
export const VOTE_LIST_ROW_MIDDLE_KIND = {
  WAITING: 'waiting',
  VOTED: 'voted',
  TURNOUT: 'turnout',
  DRAFT: 'draft',
  UNAVAILABLE: 'unavailable',
} as const;

/**
 * The primary action button of a redesigned votes-list row (#7201), decided by `getVoteListRowAction`: Vote, Change vote
 * (#7280), Review, View or Results for voters, Edit, View or Results for managers, and none for a voter's draft or unknown status.
 */
export const VOTE_LIST_ROW_ACTION = {
  VOTE: 'vote',
  CHANGE_VOTE: 'change-vote',
  REVIEW: 'review',
  VIEW: 'view',
  EDIT: 'edit',
  RESULTS: 'results',
  NONE: 'none',
} as const;

/**
 * Elements inside a redesigned votes-list row that act on their own (#7201): a click that starts on one does only its own action,
 * never opens the row as well.
 */
export const VOTE_LIST_ROW_INTERACTIVE_SELECTOR = 'a, button, input, select, textarea, [role="button"], [role="menuitem"]';

/** Tone of a votes-list row's quorum label and turnout bar (#6781): amber below quorum within `VOTE_DEADLINE_SOON_DAYS`, green once met. */
export const VOTE_LIST_QUORUM_TONE = {
  DEFAULT: 'default',
  LOW: 'low',
  MET: 'met',
} as const;

/** Quorum label of a votes-list row whose turnout has reached the quorum (#6781). */
export const VOTE_LIST_QUORUM_MET_LABEL = 'Quorum met';

/** Votes-list row middle column for an open vote that still awaits the viewer's ballot (#7101). */
export const VOTE_LIST_WAITING_LABEL = 'Waiting for your vote';

/** Votes-list row middle column for an open vote the viewer has already voted on (#7101). */
export const VOTE_LIST_YOU_VOTED_LABEL = 'You voted';

/** Votes-list row text for a submitted ballot confirmed as still changeable (#7280); capitalised when it stands alone. */
export const VOTE_LIST_BALLOT_CHANGEABLE_LABEL = 'you can change it';

/** Votes-list row middle column for a draft (#7101). */
export const VOTE_LIST_NOT_SENT_LABEL = 'Not sent yet';

/** date-fns format of a votes-list row's deadline date line in the viewer's time zone (#7101), e.g. "Mon, Dec 7 · 5:12 PM". */
export const VOTE_LIST_DEADLINE_DATE_FORMAT = "EEE, MMM d '·' h:mm a";

/** date-fns format of the viewer's own ballot date on a voted votes-list row (#7101), e.g. "Dec 7". */
export const VOTE_LIST_BALLOT_DATE_FORMAT = 'MMM d';

/**
 * State of one closed vote's outcome for the redesigned votes list (#6221): `final` (tag and tally set), `held` (a
 * pseudo-anonymous vote's results are still held) or `unavailable` (not ended, no access, or the read failed).
 */
export const VOTE_LIST_OUTCOME_STATE = {
  FINAL: 'final',
  HELD: 'held',
  UNAVAILABLE: 'unavailable',
} as const;

/**
 * Server verdict classification of a closed vote's list outcome (#6221): Passed or Did not pass for a single-question Majority
 * Yes/No vote; for a single-question Majority vote with other choices, Decided when a choice wins and Did not pass otherwise;
 * Decided for every other method and for multi-question votes. `GET /api/votes/outcomes` sends the first three on `final`
 * entries. The next-step banner words the tag after a closed vote's name (#7445, `VOTE_NEXT_STEP_OUTCOME_TEXT`); the votes-list
 * rows don't render it (#7338): they show only the tally, and derive Results pending from a `held` entry. `PENDING` is never
 * sent; it names that held state for the type.
 */
export const VOTE_LIST_OUTCOME_TAG = {
  PASSED: 'passed',
  DID_NOT_PASS: 'did_not_pass',
  DECIDED: 'decided',
  PENDING: 'pending',
} as const;

/** How the next-step banner words a closed vote's outcome after its name (#7445). */
export const VOTE_NEXT_STEP_OUTCOME_TEXT: Readonly<Record<VoteListOutcomeResultTag, string>> = {
  [VOTE_LIST_OUTCOME_TAG.PASSED]: 'passed',
  [VOTE_LIST_OUTCOME_TAG.DID_NOT_PASS]: 'did not pass',
  [VOTE_LIST_OUTCOME_TAG.DECIDED]: 'decided',
};

/** Pill label of a closed votes-list row whose results are still held (#6221). Final results show no verdict pill (#7338). */
export const VOTE_LIST_RESULTS_PENDING_LABEL = 'Results pending';

/** After-tally suffix of a closed Me-lens votes-list row whose viewer voted (#6221). */
export const VOTE_LIST_YOU_VOTED_SUFFIX = 'you voted';

/** After-tally suffix of a closed Me-lens votes-list row whose viewer did not vote (#6221). */
export const VOTE_LIST_YOU_DIDNT_VOTE_SUFFIX = "you didn't vote";

/** Rows-per-page options of the votes list. The largest one also sets {@link VOTE_LIST_OUTCOMES_MAX}, so a full page always fits one outcomes request (#7344). */
export const VOTE_LIST_ROWS_PER_PAGE_OPTIONS: number[] = [10, 25, 50];

/** Most vote ids one `GET /api/votes/outcomes` request accepts (#6221): the largest rows-per-page option of the votes list. */
export const VOTE_LIST_OUTCOMES_MAX = Math.max(...VOTE_LIST_ROWS_PER_PAGE_OPTIONS);

/** Time budget of one whole `GET /api/votes/outcomes` request (#7344): about twice the estimated time to read a healthy full page. */
export const VOTE_LIST_OUTCOMES_BUDGET_MS = 10_000;

/** Time budget of one vote's reads inside an outcomes request (#7344): above the p99 of the vote read alone. A voter's reads run one after another (the vote, one or two invitation lookups, the results), so a slow but healthy vote can also run out of time. */
export const VOTE_LIST_OUTCOME_READ_BUDGET_MS = 5_000;

/** How many `GET /api/votes/outcomes` batches the votes list keeps in flight at once (#6221), so a long Me-lens history doesn't burst. */
export const VOTE_LIST_OUTCOMES_BATCH_CONCURRENCY = 2;

/** How many votes' results `GET /api/votes/outcomes` reads at a time (#6221). */
export const VOTE_LIST_OUTCOMES_CONCURRENCY = 5;

/** Sentinel thrown by `submitMyResponse` when the user has no pre-allocated vote_response row. */
export const INVITATION_NOT_FOUND = 'INVITATION_NOT_FOUND';

/** Notice above text-only comment results, keyed by why the comments carry no names (#4330). */
export const VOTE_COMMENT_ANONYMOUS_NOTICES: Record<VoteCommentAnonymityReason, string> = {
  pseudo_anonymous:
    "Pseudo-anonymous vote. Comments are shown without names or dates, in alphabetical order. A comment's wording can still reveal who wrote it.",
  voter_view: 'Comments are shown without names. Only vote managers can see who wrote each comment.',
};

/**
 * Aggregate bound on comment responses per prompt returned by the BFF results endpoint. The upstream
 * results contract has no pagination, so without a cap the payload grows with electorate size × prompt
 * count × response length (50 prompts × 5,000 code points × N voters). Named votes keep the most recent N for vote
 * managers; pseudo-anonymous votes, and every non-manager read (#4330), keep the first N in comment-text order. The pre-cap count is reported via
 * `PollCommentResult.total_responses`. Well above any realistic committee electorate; true cursor pagination is an upstream contract follow-up.
 */
export const VOTE_COMMENT_RESULTS_MAX_RESPONSES_PER_PROMPT = 200;

/** Comments the vote detail Overview previews before linking to the Comments tab (#4448). */
export const VOTE_OVERVIEW_COMMENT_PREVIEW_LIMIT = 3;

/** Most common Condorcet ballot orders shown before expanding the full breakdown (#6112). */
export const VOTE_CONDORCET_BALLOT_PREVIEW_LIMIT = 5;

/** Rank-position colors, not winner/loser colors; counts and rank labels accompany every segment (#6112). */
export const VOTE_CONDORCET_RANK_COLORS = [
  lfxColors.blue[600],
  lfxColors.violet[400],
  lfxColors.amber[400],
  lfxColors.gray[400],
  lfxColors.blue[300],
  lfxColors.gray[600],
];

/** Runner-up standings rows the vote detail Overview outcome shows before pointing to the Results tab (#6124). */
export const VOTE_OVERVIEW_STANDINGS_LIMIT = 3;

/**
 * How a ranked result was decided, worded once for the Results tab, the Overview and the presenter view (#6124), which
 * must describe the same outcome in the same words.
 */
export const VOTE_RANKED_OUTCOME_EXPLANATIONS = {
  condorcetWinner: 'Preferred over every other option in head-to-head comparisons.',
  condorcetIrvFallback: 'No option beat every other option head-to-head, so instant-runoff elimination decided the result.',
  meekStv: 'using Meek STV proportional counting.',
  irvMajority: 'a majority of continuing ballots.',
  irvMajorityRound: 'a majority of continuing ballots in round {round}.',
  tie: 'No single winner could be determined.',
  noWinner: 'No winner could be determined.',
} as const;

/** Shared lifecycle copy for ranked and Condorcet result surfaces (#6305). */
export const VOTE_RANKED_STATUS_COPY = {
  draft: { heading: 'Not open yet', message: 'Voting has not opened yet. Results will be available once voting begins.' },
  finalizing: { heading: 'Finalizing results', message: 'Voting has ended. The final outcome will appear once the final totals are confirmed.' },
  active: { heading: 'Voting in progress', message: 'The vote is currently in progress. Final results will be available once voting has ended.' },
  finalEmpty: { heading: 'Final results', message: 'Voting has ended. No rankings were recorded for this question.' },
} as const;

/**
 * Response header carrying the BFF-stamped create-completion time (epoch ms) on POST /api/votes (GH-2826);
 * the client echoes it verbatim as `create_completed_at` — the enable route's FGA tuple-propagation grace hint.
 */
export const VOTE_CREATE_COMPLETED_AT_HEADER = 'x-vote-create-completed-at';

/** Tuple-propagation grace for just-created votes (GH-2826): pre-tuple FGA checks cache a denial, so first enable PUTs and the speculative-discard compensating DELETE both stay behind fga-sync's ~1.5 s tuple write. */
export const VOTE_FGA_TUPLE_PROPAGATION_GRACE_MS = 2000;

/** Compensating-DELETE retry delay (GH-2826) — past the 10 s OpenFGA check-query cache TTL, so a pre-tuple first attempt's cached denial has expired. */
export const VOTE_SPECULATIVE_DELETE_RETRY_DELAY_MS = 12000;

/**
 * Short TTL for the vote-detail cache — lets the writerGuard probe and VoteManageComponent's refetch share one request. Mirrors COMMITTEE_DETAIL_CACHE_TTL_MS.
 */
export const VOTE_DETAIL_CACHE_TTL_MS = 10 * 1000;

/** Additional own-ballot reads while a successfully submitted ballot may still be missing from the index. */
export const VOTE_BALLOT_READ_RETRY_COUNT = 3;

/** Delay between own-ballot 404 retries; authorization and other failures are never retried. */
export const VOTE_BALLOT_READ_RETRY_DELAY_MS = 1000;

/** Ranked-choice ballot drag start delay: touch needs a short hold so swipes still scroll; mouse starts immediately. */
export const VOTE_RANKED_CHOICE_DRAG_START_DELAY = { touch: 200, mouse: 0 } as const;

/**
 * TTL for the recently-opened-vote carrier (GH-2730): how long after a successful enable the votes
 * list merges the known-open status over stale index rows while the search index catches up.
 */
export const RECENTLY_OPENED_VOTE_TTL_MS = 30 * 1000;

/**
 * Re-fetch interval while a votes list shows a just-opened vote still waiting on its invitation count (GH-4078).
 * Polling stops once the index reports the count or the RECENTLY_OPENED_VOTE_TTL_MS carrier expires.
 */
export const VOTE_INVITATION_COUNT_REFRESH_MS = 10 * 1000;

/**
 * Silent re-fetch interval of the votes summary behind a vote manager's next-step banner (#6223).
 * @description The summary lists only votes already inside the closing-soon window when fetched, so a page left open re-reads it to
 * pick up votes that have entered the window since.
 */
export const VOTE_NEXT_STEP_SUMMARY_REFRESH_MS = 5 * 60 * 1000;

/**
 * How long a vote manager's next-step banner leaves its next close time out after an extend on the page (#6223), before it silently
 * re-reads the votes summary.
 * @description The index can still report the extended vote's old deadline as the summary's next close, and the summary does not say
 * which vote that next close belongs to, so the banner shows none until a summary read this long after the extend lands.
 */
export const VOTE_NEXT_STEP_EXTEND_SETTLE_MS = 10 * 1000;

/** No extend or close made on the page yet, and no votes summary read (#7445). */
export const VOTE_PENDING_CHANGES_EMPTY: VotePendingChanges = {
  extendedEndTimes: new Map(),
  extendSettlesAtMs: 0,
  closedVotes: new Map(),
  closedDeadlinesSinceSummary: [],
  lastSummary: null,
};

/** Reminder reads/sends reject an inactive poll with this state-conflict code. */
export const VOTE_REMINDER_INACTIVE = 'VOTE_REMINDER_INACTIVE';

/** The voter list (#3911) rejects a draft or unrecognized-status vote with this state-conflict code. */
export const VOTE_VOTERS_DRAFT = 'VOTE_VOTERS_DRAFT';

/** Deleting (cancelling) a vote that has already ended is rejected with this state-conflict code (#5968). */
export const VOTE_DELETE_ENDED = 'VOTE_DELETE_ENDED';

/** Client message for a VOTE_DELETE_ENDED rejection: BFF-owned so upstream copy drift never reaches the user (#5968). */
export const VOTE_DELETE_ENDED_MESSAGE = "This vote has already ended, so it can't be cancelled.";

/** No reminders were sent because at least one selected recipient is no longer eligible. */
export const VOTE_REMINDER_SELECTION_STALE = 'VOTE_REMINDER_SELECTION_STALE';

/** Pre-send checks failed before bulk_resend was attempted; retrying cannot duplicate this attempt. */
export const VOTE_REMINDER_PRECHECK_FAILED = 'VOTE_REMINDER_PRECHECK_FAILED';

/** The on-demand close summary (#3662) refuses a vote that has not ended yet with this state-conflict code. */
export const VOTE_SUMMARY_NOT_ENDED = 'VOTE_SUMMARY_NOT_ENDED';

/** The on-demand close summary (#3662) was confirmed not sent to any recipient: every attempt was rejected, none was uncertain. */
export const VOTE_SUMMARY_SEND_FAILED = 'VOTE_SUMMARY_SEND_FAILED';

/** Client wait budget for a summary POST; expiry is unconfirmed, not proof that server-side sending stopped. */
export const VOTE_SUMMARY_SEND_TIMEOUT_MS = 5 * 60 * 1000;

/** Legacy toast lifetime hint (ms) returned by the notice helper; the persistent results dialog ignores it. */
export const VOTE_SUMMARY_NOTICE_LIFE_MS = 8000;

/** Pre-send checks failed before any summary email was attempted; nothing was sent and retrying cannot duplicate this attempt. */
export const VOTE_SUMMARY_PRECHECK_FAILED = 'VOTE_SUMMARY_PRECHECK_FAILED';

/** Tag label, severity and meaning for each per-voter summary send outcome (#4830). */
export const VOTE_SUMMARY_OUTCOME_DISPLAY: Readonly<Record<VoteSummaryRecipientOutcome, VoteSummaryOutcomeDisplay>> = {
  sent: { label: 'Sent', severity: 'success', description: 'The email service confirmed the send. Inbox delivery and opens are not tracked.' },
  failed: { label: 'Not sent', severity: 'danger', description: 'The email was not sent.' },
  skipped: { label: 'Missing email', severity: 'secondary', description: 'No email address on file, so nothing could be sent.' },
  uncertain: {
    label: 'Unconfirmed',
    severity: 'warn',
    description: "LFX couldn't confirm this send. The email may already have arrived, so sending again could create duplicates.",
  },
};

/** Display order of the summary results groups (#4830). */
export const VOTE_SUMMARY_OUTCOME_ORDER: readonly VoteSummaryRecipientOutcome[] = ['sent', 'failed', 'skipped', 'uncertain'];

/** Code-point cap on the vote title in the mailing-list reminder draft (#3658), so a long title can't crowd the body. */
export const VOTE_MAILING_LIST_REMINDER_TITLE_MAX_CHARS = 120;

/** Encoded-length cap for the same title: it appears in both subject and body, and CJK/emoji expand ~3–9× under `encodeURIComponent`. */
export const VOTE_MAILING_LIST_REMINDER_TITLE_MAX_ENCODED_CHARS = 400;

/** Upper bound for the reminder `mailto:` href; the caller reports an error when the draft exceeds it. */
export const VOTE_MAILING_LIST_REMINDER_MAILTO_MAX_CHARS = 1900;

/** Active manager results: non-overlapping visible-tab reads, with capped retry backoff (#4769). */
export const VOTE_DETAIL_RESULTS_POLL_OPTIONS = {
  intervalMs: 5000,
  backoffBaseMs: 5000,
  backoffMaxMs: 30000,
  // Votes keeps its fixed 5/10/20/30 s retry cadence, as the presenter does; Marketing OS readers take the jittered default.
  jitter: false,
} as const;

/** Detail managers: total final-results reads after closure, including held payloads and failed attempts. */
export const VOTE_DETAIL_RESULTS_FINALIZATION_MAX_ATTEMPTS = 12;

/** Vote detail page (#3913) tab shown when `?tab=` is absent or invalid; omitted from the URL. */
export const VOTE_DETAIL_DEFAULT_TAB: VoteDetailTab = 'overview';

/**
 * Tab strip on the vote detail page, in display order. The Comments tab is shown only when the vote has comment prompts;
 * the Voters tab (#3914, #3916) only to vote managers on a vote that is open or closed. Named votes show ballots;
 * pseudo-anonymous votes show participation only, without ballot or choice links.
 */
export const VOTE_DETAIL_TABS: readonly VoteDetailTabOption[] = [
  { key: 'overview', label: 'Overview', icon: 'fa-grid-2' },
  { key: 'results', label: 'Results', icon: 'fa-chart-simple' },
  { key: 'comments', label: 'Comments', icon: 'fa-comments' },
  { key: 'voters', label: 'Voters', icon: 'fa-users' },
];

/** `?tab=` values the vote detail page accepts, derived from {@link VOTE_DETAIL_TABS}; anything else falls back to {@link VOTE_DETAIL_DEFAULT_TAB}. */
export const VOTE_DETAIL_VALID_TABS: ReadonlySet<string> = new Set<string>(VOTE_DETAIL_TABS.map((tab) => tab.key));

/** Default page size for the Voters tab table on the vote detail page (#3914). */
export const VOTE_VOTERS_PAGE_SIZE = 25;

/** Page-size options for the Voters tab table. Includes the default page size. */
export const VOTE_VOTERS_ROWS_PER_PAGE_OPTIONS = [25, 50, 100];

/** Status pill shown when no status filter is applied on the Voters tab. */
export const VOTE_VOTERS_ALL_STATUS_FILTER: VoteVoterStatusFilter = 'all';

/** Status pill labels on the Voters tab. The not-voted pill reads per vote state — see {@link VOTE_VOTER_NOT_VOTED_LABELS}. */
export const VOTE_VOTER_STATUS_FILTER_LABELS: Record<VoteVoterStatusFilter, string> = {
  all: 'All',
  [VoteVoterStatus.VOTED]: 'Voted',
  [VoteVoterStatus.ABSTAINED]: 'Abstained',
  [VoteVoterStatus.NOT_VOTED]: 'Not voted yet',
};

/** Status pill shown when no participation status filter is applied on the pseudo-anonymous Voters tab (#3916). */
export const VOTE_PARTICIPATION_ALL_STATUS_FILTER: VoteParticipationStatusFilter = 'all';

/** Status pill and Status column labels on the participation-only Voters tab of a pseudo-anonymous vote (#3916). */
export const VOTE_PARTICIPATION_STATUS_FILTER_LABELS: Record<VoteParticipationStatusFilter, string> = {
  all: 'All',
  responded: 'Responded',
  pending: 'Not responded',
};

/** A not-voted voter can still vote while the vote is open; after it closes they did not vote. */
export const VOTE_VOTER_NOT_VOTED_LABELS = { active: 'Not voted yet', closed: 'Did not vote' } as const;

/** Most chips a Choice cell shows per question before collapsing the rest into `+N`. */
export const VOTE_VOTER_MAX_CHOICE_CHIPS = 2;

/** `voters_choice` value the results' abstain row links with — it selects the Abstained status pill, not a choice. */
export const VOTE_VOTERS_ABSTAINED_CHOICE_KEY = 'status:abstained';

/** Action keys emitted by the vote detail summary cards and their buttons (#4447, #4770): Voters tab and Comments tab. */
export const VOTE_DETAIL_SUMMARY_CARD_ACTIONS = { RESPONSES: 'responses', COMMENTS: 'comments' } as const;

/** Caption color for the vote detail summary tiles — darker than the grid's default `text-gray-400` to meet text contrast. */
export const VOTE_DETAIL_SUMMARY_CARD_SUB_LINE_CLASS = 'text-gray-600';

/** Display label per voting method — read by the Vote details card. A missing `poll_type` reads as {@link PollType.GENERIC}. */
export const VOTE_METHOD_LABELS: Record<PollType, string> = {
  [PollType.GENERIC]: 'Plurality vote',
  [PollType.MAJORITY]: 'Majority vote',
  [PollType.CONDORCET_IRV]: 'Ranked choice (Condorcet IRV)',
  [PollType.INSTANT_RUNOFF_VOTE]: 'Instant runoff vote',
  [PollType.MEEK_STV]: 'Meek STV',
};

/**
 * Voting Type filter choices on the votes table (#6361): All Voting Types plus every recognized
 * method, independent of which methods {@link VOTE_METHOD_OPTIONS} offers for new votes.
 */
export const VOTE_POLL_TYPE_FILTER_OPTIONS: VotePollTypeFilterOption[] = [
  { label: 'All Voting Types', value: null },
  ...Object.values(PollType).map((value) => ({
    label: VOTE_METHOD_LABELS[value],
    value,
  })),
];

/** The votes table's Sort menu options, in menu order (#6568; Recently closed added by #6939). */
export const VOTE_SORT_OPTIONS: VoteSortOption[] = [
  { value: VoteSort.CLOSING_SOONEST, label: 'Closing soonest' },
  { value: VoteSort.CLOSING_LATEST, label: 'Closing latest' },
  { value: VoteSort.RECENTLY_CLOSED, label: 'Recently closed' },
  { value: VoteSort.CREATED_NEWEST, label: 'Newest created' },
  { value: VoteSort.CREATED_OLDEST, label: 'Oldest created' },
];

/** The redesigned votes list's Sort menu for vote managers (#6781): the standard options with Lowest turnout second. */
export const VOTE_MANAGER_SORT_OPTIONS: VoteSortOption[] = [
  VOTE_SORT_OPTIONS[0],
  { value: VoteSort.LOWEST_TURNOUT, label: 'Lowest turnout' },
  ...VOTE_SORT_OPTIONS.slice(1),
];

/**
 * Me-lens My Votes personal-response tab ids (#6940), shown after Ended. They filter by the viewer's own response, not the
 * vote's lifecycle status; each id matches its optional `VoteStatusCounts` field so the tab's count lookup needs no mapping.
 */
export const MY_VOTES_RESPONSE_TAB = {
  VOTED: 'voted',
  NOT_VOTED: 'not_voted',
} as const;

/** Default sort per votes-table status tab (#6568; Ended defaults to Recently closed since #6939); a tab change resets the Sort menu to this value. Keys are the table's tab values. */
export const VOTE_SORT_DEFAULT_BY_TAB: Readonly<Record<string, VoteSort>> = {
  all: VoteSort.CLOSING_SOONEST,
  active: VoteSort.CLOSING_SOONEST,
  ended: VoteSort.RECENTLY_CLOSED,
  disabled: VoteSort.CREATED_NEWEST,
  // Personal-response tabs mix active and ended votes, so they sort like All (#6940).
  [MY_VOTES_RESPONSE_TAB.VOTED]: VoteSort.CLOSING_SOONEST,
  [MY_VOTES_RESPONSE_TAB.NOT_VOTED]: VoteSort.CLOSING_SOONEST,
};

/** Voting methods offered when creating a vote (#2921, #2936, #6303, #6630) — read by the Create Vote dropdown and the form's Voting Method select. */
export const VOTE_METHOD_OPTIONS: VoteMethodOption[] = [
  {
    label: 'Plurality',
    value: PollType.GENERIC,
    icon: 'fa-light fa-check-to-slot',
    description: 'Voters pick from the options; the option with the most votes wins.',
  },
  {
    label: 'Majority',
    value: PollType.MAJORITY,
    icon: 'fa-light fa-percent',
    description: 'Voters pick one option. The leading option must reach the winning threshold to win, and you can require a minimum turnout (quorum).',
  },
  {
    label: 'Instant Runoff',
    value: PollType.INSTANT_RUNOFF_VOTE,
    icon: 'fa-light fa-arrow-down-wide-short',
    description:
      "Voters rank the options. The option with the fewest first choices is eliminated and its ballots move to each voter's next choice, until one option has a majority.",
  },
  {
    label: 'Condorcet IRV',
    value: PollType.CONDORCET_IRV,
    icon: 'fa-light fa-list-ol',
    description: 'Voters rank the options. The winner beats every other option head-to-head; if none does, instant-runoff elimination decides.',
  },
  {
    label: 'Meek STV',
    value: PollType.MEEK_STV,
    icon: 'fa-light fa-users-rectangle',
    description:
      'Voters rank the options to fill several seats. Each elected option keeps only the votes it needs, and the surplus moves to the voters’ next choices until every seat is filled.',
  },
];

/** Majority Quorum label for no quorum (#6488) — shared by the Quorum select and every rules line, so they read the same. */
export const VOTE_MAJORITY_NO_QUORUM_LABEL = 'No quorum';

/** Majority Winning Threshold label for no threshold (#6488) — shared by the Winning Threshold select and every rules line. */
export const VOTE_MAJORITY_NO_THRESHOLD_LABEL = 'No threshold (most votes wins)';

/** Majority Quorum presets (#6303) — values mirror PCC's `QUORUM_OPTIONS`; labels intentionally differ (#6488). `null` is no quorum and `'custom'` reveals a number input. */
export const VOTE_QUORUM_OPTIONS: VoteMajorityRuleOption[] = [
  { label: VOTE_MAJORITY_NO_QUORUM_LABEL, value: null },
  { label: '25%', value: 25 },
  { label: '50%', value: 50 },
  { label: '75%', value: 75 },
  { label: 'Custom', value: 'custom' },
];

/** Majority Winning Threshold presets (#6303) — values mirror PCC's `WINNING_THRESHOLD_OPTIONS`; labels intentionally differ (#6488). `null` means the leader wins. */
export const VOTE_WINNING_THRESHOLD_OPTIONS: VoteMajorityRuleOption[] = [
  { label: VOTE_MAJORITY_NO_THRESHOLD_LABEL, value: null },
  { label: '50% or more', value: 50 },
  { label: '75% or more', value: 75 },
  { label: 'Custom', value: 'custom' },
];

/** A new Majority vote starts with no quorum, like PCC (#6303). */
export const VOTE_MAJORITY_DEFAULT_QUORUM = null;

/** A new Majority vote starts with a 50% winning threshold, like PCC (#6303). */
export const VOTE_MAJORITY_DEFAULT_THRESHOLD = 50;

/** Smallest custom quorum or winning threshold ITX accepts (#6303). */
export const VOTE_MAJORITY_PERCENT_MIN = 1;

/** Largest custom quorum or winning threshold ITX accepts (#6303). */
export const VOTE_MAJORITY_PERCENT_MAX = 100;

/** Fewest eligible voters a Condorcet IRV vote can be opened with — matches PCC's `minMembersValidator`. */
export const VOTE_CONDORCET_MIN_ELIGIBLE_VOTERS = 3;

/** A new Meek STV vote fills two seats, matching the voting service's create default (#6630). */
export const VOTE_MEEK_STV_DEFAULT_SEATS = 2;

/** Fewest seats a Meek STV vote can fill — the voting service rejects fewer (#6630). */
export const VOTE_MEEK_STV_MIN_SEATS = 2;

/** Most seats a Meek STV vote can fill — the voting service's `num_winners` cap (#6630, #7049). */
export const VOTE_MEEK_STV_MAX_SEATS = 50;

/** Admin Mode ballot policy (#4331): only active impersonation is restricted, never an admin acting as themselves. */
export const VOTE_IMPERSONATION_READ_ONLY_NOTICE = 'Ballots are read-only while impersonating another user. You cannot cast or change their vote.';
export const VOTE_IMPERSONATION_PRIVATE_NOTICE =
  'This ballot is private while impersonating another user. Choices, abstention and ballot comments are hidden unless the vote is explicitly named.';

/** Presenter view (#4140): live-count poll cadence while the tab is visible. */
export const VOTE_PRESENTER_POLL_INTERVAL_MS = 5_000;

/** Presenter view: first reconnect delay after a failed poll; doubles per consecutive failure up to the cap. */
export const VOTE_PRESENTER_BACKOFF_BASE_MS = 5_000;

/** Presenter view: ceiling for the reconnect backoff so a recovered network is noticed within half a minute. */
export const VOTE_PRESENTER_BACKOFF_MAX_MS = 30_000;

/** Presenter view: the one-second tick that refreshes the "Updated N seconds ago" label. */
export const VOTE_PRESENTER_CLOCK_TICK_MS = 1_000;

/** Presenter view and copy-slide PNG share one title cap so the two surfaces truncate identically (#4142, #4145). */
export const VOTE_PRESENTER_TITLE_MAX_CHARS = 80;

/** Copy-slide PNG (#4145): fixed 16:9 export size so it drops into Google Slides / PowerPoint uncropped. */
export const VOTE_SLIDE_WIDTH_PX = 1920;
export const VOTE_SLIDE_HEIGHT_PX = 1080;

/** Presenter view: delay between `/results` re-requests while the BFF still holds an ended pseudo-anonymous vote's results. */
export const VOTE_PRESENTER_RESULTS_HOLD_RETRY_MS = 5_000;

/** Presenter view: total `/results` requests (first included) before it stops re-requesting a still-held ended vote. */
export const VOTE_PRESENTER_RESULTS_HOLD_MAX_ATTEMPTS = 12;

/** Presenter view: how long the "Link copied" confirmation stays before the button label returns. */
export const VOTE_PRESENTER_COPY_CONFIRMATION_MS = 2_000;

/** QR code quiet zone in modules; the spec asks for 4, 2 still scans reliably on a projector and keeps the code large. */
export const VOTE_QR_QUIET_ZONE_MODULES = 2;

/** How long Copy slide waits for the slide's QR to render before reporting a failed export. */
export const VOTE_SLIDE_QR_READY_TIMEOUT_MS = 5000;

/** After "Send ballots now" succeeds, the action stays disabled this long to avoid re-mailing every non-responder. */
export const VOTE_SEND_BALLOTS_COOLDOWN_MS = 2 * 60 * 1000;

/** Recipients per bulk_resend call when sending ballots; ITX rejects a whole call if any recipient is invalid, so batches bound the blast radius. */
export const VOTE_SEND_BALLOTS_BATCH_SIZE = 100;

/** Upper bound on a vote link token's length — matches the voting service's `vote_token` maxLength; anything larger is rejected before it is forwarded. */
export const VOTE_LINK_TOKEN_MAX_LENGTH = 1024;

/** Fragment parameter that carries the vote link token (`/votes/{uid}#vote_token=...`). */
export const VOTE_LINK_TOKEN_FRAGMENT_PARAM = 'vote_token';

/** Upstream 400 message (lowercased substring) when a first submission hits a ballot that already has a response: switch to update. */
export const VOTE_LINK_NOT_AWAITING_RESPONSE = 'not awaiting response';

/** Upstream 400 message (lowercased substring) when an update hits a ballot with no response yet: switch to first submission. */
export const VOTE_LINK_NOT_RESPONDED = 'not responded';

/** Upstream 409 message (lowercased substring) when a ballot update hits a vote that makes submitted ballots final (#4723). */
export const VOTE_CHANGE_NOT_ALLOWED = 'does not allow changing a submitted vote';

/** Upstream 400 message (lowercased substring) when a ballot write hits a vote that has ended (#5964). */
export const VOTE_UPSTREAM_ENDED = 'ended';

/** Upstream 400 message (lowercased substring) when a vote link's voter was removed from the vote (#5964). */
export const VOTE_UPSTREAM_REMOVED = 'removed';

/** Verified upstream 400 message fragments rejecting ballot updates after voter removal or loss of committee membership (#5964). */
export const VOTE_UPSTREAM_UPDATE_REMOVAL_MESSAGES = [
  'vote cannot be updated for a removed voter',
  'vote cannot be changed for a removed or missing voter',
  'user is no longer in the committee for this poll',
] as const;

/** BFF 404 `code` when a ballot update finds the caller's voter row explicitly removed; missing rows keep generic `NOT_FOUND` (#5964). */
export const VOTE_VOTER_REMOVED_ERROR_CODE = 'VOTE_VOTER_REMOVED';

/** Shown when a ballot update is rejected because the vote has ended (#5964). */
export const VOTE_BALLOT_ENDED_STATE = "This vote has ended, so your ballot can't be changed.";

/** Shown when an edit of a vote is refused because it was saved by someone else after the editor opened (upstream 412). Nothing was changed. */
export const VOTE_STALE_WRITE_MESSAGE =
  'This vote was changed by someone else after you opened it, so nothing was saved. Reload the page to see the latest and try again.';

/** Shown when a ballot change is refused because the ballot changed after the editor opened (upstream 412). Nothing was changed. */
export const VOTE_BALLOT_STALE_STATE = 'Your ballot changed after you opened it, so nothing was saved. Reopen the vote to see the latest and try again.';

/** Shown when a ballot update is rejected because the caller was removed from the vote (#5964). */
export const VOTE_BALLOT_REMOVED_STATE = "You're no longer a voter on this vote, so your ballot can't be changed.";

/** Shown when a ballot update cannot find the caller's submitted ballot (#5964). */
export const VOTE_BALLOT_NOT_FOUND = "We couldn't find your submitted ballot. Refresh the list and try again.";

/** Shown when a ballot read or write is rate limited (429), so the voter knows to retry shortly (#5964). */
export const VOTE_RATE_LIMITED_MESSAGE = 'Too many requests. Please wait a moment and try again.';

/** Shown when the initial vote-link ballot read is throttled; refreshing cannot reuse the consumed token (#5964). */
export const VOTE_LINK_RATE_LIMITED_READ_MESSAGE = 'Too many requests. Please wait a moment, then reopen your ballot link.';

/** Vote-link requests allowed per IP per window: covers a shared office of voters plus reloads and retries (#5964). */
export const VOTE_LINK_RATE_LIMIT_MAX = 300;

/** Window for the vote-link rate limiter (#5964). */
export const VOTE_LINK_RATE_LIMIT_WINDOW_MS = 60 * 1000;

/** Exact methods and mount-relative `/public/api` paths metered by the vote-link limiter instead of the public API limiter (#5964). */
export const VOTE_LINK_RATE_LIMITED_REQUESTS = ['POST /votes/link-ballot', 'POST /votes/link-responses', 'PUT /votes/link-responses'] as const;

/** Pre-submit notice on every first-submit surface when the vote makes submitted ballots final (#4723). */
export const VOTE_BALLOT_FINAL_NOTICE = "Once you submit, your vote can't be changed.";

/** Shown in place of a change action once a ballot on a vote that disallows changes is submitted (#4723). */
export const VOTE_BALLOT_FINAL_STATE = "Your vote is final and can't be changed.";

/** Close-vote confirmation (presenter and votes-table row menu): one copy so the two entry points never drift. */
export const VOTE_CLOSE_CONFIRMATION = {
  header: 'Close vote',
  message: 'Close the vote now? Members can no longer cast or change ballots.',
  acceptLabel: 'Close vote',
  rejectLabel: 'Cancel',
  acceptButtonStyleClass: 'p-button-danger p-button-sm',
  rejectButtonStyleClass: 'p-button-outlined p-button-sm',
} as const;

/** Cancel-vote confirmation (votes-table row menu); the message names the vote, so the table supplies it. */
export const VOTE_CANCEL_CONFIRMATION = {
  header: 'Cancel vote',
  acceptLabel: 'Cancel vote',
  rejectLabel: 'Keep vote',
  defaultFocus: 'reject',
  acceptButtonStyleClass: 'p-button-danger p-button-sm',
  rejectButtonStyleClass: 'p-button-outlined p-button-sm',
} as const;

/** Last-voter confirmation (#4726) on every first-submit surface: one copy so the cast drawer, inline ballot and vote link never drift. */
export const VOTE_LAST_VOTER_CONFIRMATION = {
  header: 'Submitting will end this vote',
  message: "You're the last member to respond, so submitting now ends the vote. You won't be able to change your choices, comments, or abstention afterward.",
  acceptLabel: 'Submit and end vote',
  rejectLabel: 'Go back',
  defaultFocus: 'reject',
  acceptButtonStyleClass: 'p-button-sm',
  rejectButtonStyleClass: 'p-button-outlined p-button-sm',
} as const;
