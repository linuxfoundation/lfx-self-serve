// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { addDays, isValid, parseISO } from 'date-fns';
import { FormControl, type FormGroup } from '@angular/forms';
import {
  CLONE_VOTE_DEFAULT_DURATION_DAYS,
  CLONE_VOTE_TITLE_PREFIX,
  DRAFT_VOTE_DEFAULT_DURATION_DAYS,
  DRAFT_VOTE_PLACEHOLDER_QUESTION,
  VOTE_COMMENT_RESPONSE_MAX_LENGTH,
  VOTE_DEFAULT_CLOSE_DAYS,
  VOTE_DEFAULT_CLOSE_TIME,
  VOTE_TITLE_MAX_LENGTH,
} from '../constants/poll.constants';
import { LEGACY_VOTE_TIMEZONE } from '../constants/timezones.constants';
import {
  MY_VOTES_RESPONSE_TAB,
  VOTE_MAJORITY_DEFAULT_QUORUM,
  VOTE_MAJORITY_DEFAULT_THRESHOLD,
  VOTE_MAJORITY_NO_QUORUM_LABEL,
  VOTE_MAJORITY_NO_THRESHOLD_LABEL,
  VOTE_MEEK_STV_DEFAULT_SEATS,
  VOTE_METHOD_OPTIONS,
  VOTE_PARTICIPATION_STATUS_FILTER_LABELS,
  VOTE_QUORUM_OPTIONS,
  VOTE_WINNING_THRESHOLD_OPTIONS,
  VOTE_VOTER_MAX_CHOICE_CHIPS,
  VOTE_VOTER_NOT_VOTED_LABELS,
  VOTE_VOTER_STATUS_FILTER_LABELS,
  VOTE_PRESENTER_TITLE_MAX_CHARS,
  VOTE_SUMMARY_NOTICE_LIFE_MS,
  VOTES_STATS_WINDOW_DAYS,
} from '../constants/vote.constants';
import { CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import { IndexedVoteResponseStatus, PollStatus, PollType, VoteResponseStatus, VoteRowParticipationState, VoteSort, VoteVoterStatus } from '../enums/poll.enum';
import { maxCodePointsValidator } from '../validators/max-code-points.validator';
import { combineDateTime, formatTo12HourInTimezone, getUserTimezone, parseTime12Hour, toZonedDateCarrier, wallTimeExistsInTimezone } from './date-time.utils';
import { normalizePollStatus, sortCommentResponsesByRecency } from './poll.utils';
import { splitIntoParagraphs, truncateToUtf16Units } from './string.utils';
import { computeVoteRowParticipation } from './vote-participation.utils';
import { resolveMajorityRuleValue } from './vote-majority.utils';
import { parseMeekStvSeats } from './vote-meek-stv.utils';
export { parseMeekStvSeats, eligibleVoterMinimum, meekStvSeatsOptionsShortfall, meekStvSeatsOptionsMessage } from './vote-meek-stv.utils';
import { isRankedPollType, joinNames, rankedAnswerChoices, votePermalinkPath } from './vote-results.utils';
import type { PaginatedResponse } from '../interfaces/api.interface';
import type { CommitteeReference } from '../interfaces/committee.interface';
import type { CommitteeMember } from '../interfaces/member.interface';
import type {
  CommentPromptFormValue,
  CommentResponseView,
  CommentResponseFormData,
  CommentResponseInput,
  CreatePollCommentPrompt,
  CreatePollQuestion,
  CreateVoteRequest,
  CursorWalkOutcome,
  MyVoteBallot,
  MyVoteResponse,
  MyVotesQuickFilter,
  MyVotesResponseTab,
  PollAnswer,
  PollCommentPrompt,
  PollCommentResult,
  PollQuestion,
  QuestionFormValue,
  SendVoteSummaryResponse,
  UpdateVoteRequest,
  UserChoice,
  Vote,
  VoteAnswerSummaryLine,
  VoteBallotChangeEligibility,
  VoteBallotQuestionView,
  VoteBallotSubmission,
  VoteBasicsDefaults,
  VoteCastFormPrefill,
  VoteFormValue,
  VoteMajorityRuleChoice,
  VoteMajorityRuleOption,
  VoteParticipationStatusCounts,
  VoteParticipationVoter,
  VoteParticipationVoterRowView,
  VoterResultsState,
  VoteStatusCounts,
  VoteVoter,
  VoteVoterChoiceFilterOption,
  VoteVoterChoiceSummary,
  VoteVoterRowView,
  VoteVoterStatusCounts,
  VoteSummaryRecipient,
  VoteSummaryRecipientPartition,
  VoteMethodOption,
  VoteSummarySendNotice,
} from '../interfaces/poll.interface';

// Node-safe participation and result shaping live in their own files; re-exported so every existing import path is unchanged.
export { computeVoteRowParticipation } from './vote-participation.utils';
export {
  buildMeekStvSeatNote,
  buildRankedOverviewOutcome,
  buildRankedQuestionViews,
  buildVoteResultsQuestions,
  buildVoteResultsSummary,
  computeResultPercentage,
  computeParticipationSegments,
  computeVoteParticipationStats,
  formatSeatCount,
  isRankedPollType,
  joinNames,
  rankedAnswerChoices,
  votePermalinkPath,
} from './vote-results.utils';

/** Active votes with a deadline strictly after now and within the rolling seven-day window. */
export function isVoteClosingSoon(vote: Vote, nowMs: number): boolean {
  if (normalizePollStatus(vote.status) !== PollStatus.ACTIVE) return false;
  const endMs = Date.parse(vote.end_time);
  return Number.isFinite(endMs) && nowMs < endMs && endMs <= nowMs + VOTES_STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * True when the viewer can cast a ballot on this vote right now: it is active and their response is still awaited.
 * Shared by the My Votes "needs vote" filter and the My Votes cast drawer, so both agree on which rows await a ballot.
 */
export function isVoteAwaitingMyBallot(vote: Vote): boolean {
  return normalizePollStatus(vote.status) === PollStatus.ACTIVE && vote.response_status === VoteResponseStatus.AWAITING_RESPONSE;
}

/**
 * True when My Votes can open the viewer's recorded-ballot Review drawer: active and already responded (#4331).
 * Ballot-change eligibility separately determines whether the recorded ballot is editable.
 */
export function isVoteBallotReviewable(vote: Vote): boolean {
  return normalizePollStatus(vote.status) === PollStatus.ACTIVE && vote.response_status === VoteResponseStatus.RESPONDED;
}

/** True unless the vote's creator made submitted ballots final (#4723); votes without the setting are allowed. */
export function isVoteChangeAllowed(vote: Pick<Vote, 'allow_vote_change'> | null | undefined): boolean {
  return vote?.allow_vote_change !== false;
}

/**
 * True when the voter may change their submitted ballot now (#4723).
 * @description ITX's `can_change_vote` wins whenever it is reported. When it is omitted (an older backend), derive it
 * from the vote: changes allowed, the vote active, and a submitted ballot from a voter who was not removed.
 */
export function canChangeSubmittedBallot({ canChangeVote, allowVoteChange, status, submitted, voterRemoved }: VoteBallotChangeEligibility): boolean {
  if (typeof canChangeVote === 'boolean') return canChangeVote;
  return allowVoteChange !== false && submitted && !voterRemoved && normalizePollStatus(status) === PollStatus.ACTIVE;
}

/**
 * True when the vote itself still accepts changes to a submitted ballot (#7280): changes explicitly allowed, active, and before its deadline.
 * @description Stricter than {@link isVoteChangeAllowed}: a missing setting or an unparseable deadline is unknown, so it never counts as open.
 */
export function isVoteOpenForBallotChange(vote: Pick<Vote, 'allow_vote_change' | 'status' | 'end_time'>, nowMs: number): boolean {
  if (vote.allow_vote_change !== true || normalizePollStatus(vote.status) !== PollStatus.ACTIVE) return false;
  const endMs = Date.parse(vote.end_time);
  return Number.isFinite(endMs) && endMs > nowMs;
}

/**
 * True when a My Votes row may offer Change vote (#7280): the server confirmed the viewer's ballot (`response_can_change`) and the vote is
 * still open for changes at `nowMs`. The ballot drawer rechecks ITX's `can_change_vote` before unlocking anything.
 */
export function isVoteBallotChangeable(vote: Vote, nowMs: number): boolean {
  return isVoteBallotReviewable(vote) && vote.response_can_change === true && isVoteOpenForBallotChange(vote, nowMs);
}

/** Matches the personal summary's status/response semantics at a shared time snapshot. */
export function matchesMyVotesQuickFilter(vote: Vote, filter: MyVotesQuickFilter, nowMs: number): boolean {
  if (filter === 'closing-soon') return isVoteClosingSoon(vote, nowMs);
  return isVoteAwaitingMyBallot(vote);
}

/** True when a votes-table tab value is a Me-lens personal-response tab rather than a lifecycle status (#6940). */
export function isMyVotesResponseTab(tab: string | null | undefined): tab is MyVotesResponseTab {
  return tab === MY_VOTES_RESPONSE_TAB.VOTED || tab === MY_VOTES_RESPONSE_TAB.NOT_VOTED;
}

/**
 * True when a My Votes row belongs in a personal-response tab (#6940), whatever its lifecycle status.
 * @description Voted is a RESPONDED row (abstentions included) and Not Voted an AWAITING_RESPONSE row. An absent
 * `response_status` means the response is unknown, so the row matches neither tab rather than being shown as Not Voted.
 */
export function matchesMyVotesResponseTab(vote: Pick<Vote, 'response_status'>, tab: MyVotesResponseTab): boolean {
  if (tab === MY_VOTES_RESPONSE_TAB.VOTED) return vote.response_status === VoteResponseStatus.RESPONDED;
  return vote.response_status === VoteResponseStatus.AWAITING_RESPONSE;
}

/** Me-lens Voted / Not Voted tab counts (#6940), bucketed with {@link matchesMyVotesResponseTab} so badges equal the tab's rows. */
export function countVotesByMyResponse(votes: readonly Pick<Vote, 'response_status'>[]): Required<Pick<VoteStatusCounts, 'voted' | 'not_voted'>> {
  let voted = 0;
  let notVoted = 0;
  for (const vote of votes) {
    if (matchesMyVotesResponseTab(vote, MY_VOTES_RESPONSE_TAB.VOTED)) voted++;
    else if (matchesMyVotesResponseTab(vote, MY_VOTES_RESPONSE_TAB.NOT_VOTED)) notVoted++;
  }
  return { voted, not_voted: notVoted };
}

/**
 * Maps UI eligibility value to API committee_filters
 * @param eligibility - The eligibility value from the form (e.g., 'voting_rep', 'voting_rep,alternate_voting_rep', 'all')
 * @returns Array of committee filter strings matching the API's expected title-case format
 */
export function mapEligibilityToFilters(eligibility: string): string[] {
  switch (eligibility) {
    case 'voting_rep':
      return [CommitteeMemberVotingStatus.VOTING_REP];
    case 'voting_rep,alternate_voting_rep':
      return [CommitteeMemberVotingStatus.VOTING_REP, CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP];
    case 'all':
      return [
        CommitteeMemberVotingStatus.VOTING_REP,
        CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP,
        CommitteeMemberVotingStatus.OBSERVER,
        CommitteeMemberVotingStatus.EMERITUS,
      ];
    default:
      return [CommitteeMemberVotingStatus.VOTING_REP];
  }
}

/**
 * Counts the group members a vote would go to, mirroring ITX's recipient resolution when a vote opens
 * @description With voting enabled on the group, only members whose voting status is in the vote's
 * eligibility filters receive it; with voting disabled, ITX ignores the filters and sends it to every member.
 * @param members - The group's members
 * @param eligibility - The form's eligible_participants value
 * @param votingEnabled - Whether the group has voting enabled
 * @returns Number of members the vote would be sent to
 */
export function countEligibleVoters(members: CommitteeMember[], eligibility: string, votingEnabled: boolean): number {
  if (!votingEnabled) return members.length;
  const filters = mapEligibilityToFilters(eligibility);
  return members.filter((member) => !!member.voting?.status && filters.includes(member.voting.status)).length;
}

/**
 * Reads a `?poll_type=` query param into a voting method the create form offers
 * @param value - Raw query-param value
 * @returns The method when enabled in {@link VOTE_METHOD_OPTIONS}, otherwise plurality
 */
export function parseVoteMethodParam(value: string | null): PollType {
  return VOTE_METHOD_OPTIONS.find((option) => option.value === value && !option.disabled)?.value ?? PollType.GENERIC;
}

/**
 * A voting method's label in a Create Vote menu
 * @param option - One of {@link VOTE_METHOD_OPTIONS}
 * @returns "Plurality vote" and "Majority vote"; "Instant Runoff" and the rest already name a vote
 */
export function voteMethodCreateLabel(option: VoteMethodOption): string {
  return option.value === PollType.GENERIC || option.value === PollType.MAJORITY ? `${option.label} vote` : option.label;
}

/**
 * Maps API committee_filters back to the form's eligible_participants value
 * @param filters - Array of committee filter strings from the API (title-case format)
 * @returns Form eligibility value ('voting_rep', 'voting_rep,alternate_voting_rep', or 'all')
 */
export function mapFiltersToEligibility(filters: string[] | undefined): string {
  if (!filters || filters.length === 0) {
    return 'voting_rep';
  }

  const hasObserver = filters.includes(CommitteeMemberVotingStatus.OBSERVER);
  const hasEmeritus = filters.includes(CommitteeMemberVotingStatus.EMERITUS);
  const hasAlternate = filters.includes(CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP);

  if (hasObserver || hasEmeritus) {
    return 'all';
  }
  if (hasAlternate) {
    return 'voting_rep,alternate_voting_rep';
  }
  return 'voting_rep';
}

// Exact match only — user content identical to our placeholder is treated as empty on re-open. A Meek STV placeholder is padded
// to its seat count (#6630), so it matches `Option 1..Option k` for any k of at least 2; other methods match the two-option placeholder.
function isDraftPlaceholderPollQuestion(question: PollQuestion, pollType: PollType): boolean {
  const placeholder = draftPlaceholderQuestion(pollType);
  if (question.prompt.trim() !== placeholder.prompt || question.type !== placeholder.type) {
    return false;
  }

  const choiceTexts = question.choices.map((choice) => choice.choice_text.trim());
  const lengthMatches = pollType === PollType.MEEK_STV ? choiceTexts.length >= 2 : choiceTexts.length === placeholder.choices.length;
  return lengthMatches && choiceTexts.every((text, index) => text === draftOptionLabel(index + 1));
}

/**
 * Maps an API PollQuestion back to the form's QuestionFormValue
 * @param question - PollQuestion from the API response
 * @returns QuestionFormValue for the form
 */
export function mapApiQuestionToFormValue(question: PollQuestion): QuestionFormValue {
  return {
    question: question.prompt,
    response_type: question.type === 'single_choice' ? 'single' : 'multiple',
    options: question.choices.map((choice) => choice.choice_text),
  };
}

/**
 * Maps an API PollCommentPrompt back to the form's CommentPromptFormValue
 * @param prompt - PollCommentPrompt from the API response
 * @returns CommentPromptFormValue for the form
 */
export function mapApiCommentPromptToFormValue(prompt: PollCommentPrompt): CommentPromptFormValue {
  return {
    prompt: prompt.prompt,
  };
}

/** One stored Majority rule as its select value: a preset maps to itself, any other number to Custom, and an absent rule to None. */
function toMajorityRuleFormValue(stored: number | undefined, presets: VoteMajorityRuleOption[]): { choice: VoteMajorityRuleChoice; custom: number | null } {
  if (stored === undefined || stored === null) return { choice: null, custom: null };
  return presets.some((option) => option.value === stored) ? { choice: stored, custom: null } : { choice: 'custom', custom: stored };
}

/**
 * Majority rule form values for a vote (#6303) — mirrors PCC's `manage-poll` hydration
 * @description A Majority vote hydrates its stored rules, where an absent rule is None. Any other method gets the create defaults,
 * so selecting Majority on a create or clone form starts from PCC's defaults (no quorum, 50% threshold).
 */
function toMajorityRuleFormValues(
  vote: Vote,
  pollType: PollType
): Pick<VoteFormValue, 'quorum_percentage' | 'quorum_percentage_custom' | 'winning_threshold_percentage' | 'winning_threshold_percentage_custom'> {
  if (pollType !== PollType.MAJORITY) {
    return {
      quorum_percentage: VOTE_MAJORITY_DEFAULT_QUORUM,
      quorum_percentage_custom: null,
      winning_threshold_percentage: VOTE_MAJORITY_DEFAULT_THRESHOLD,
      winning_threshold_percentage_custom: null,
    };
  }
  const quorum = toMajorityRuleFormValue(vote.quorum_percentage, VOTE_QUORUM_OPTIONS);
  const threshold = toMajorityRuleFormValue(vote.winning_threshold_percentage, VOTE_WINNING_THRESHOLD_OPTIONS);
  return {
    quorum_percentage: quorum.choice,
    quorum_percentage_custom: quorum.custom,
    winning_threshold_percentage: threshold.choice,
    winning_threshold_percentage_custom: threshold.custom,
  };
}

/**
 * Maps a Vote API response to a VoteFormValue for populating the edit form
 * @param vote - Vote entity from the API
 * @returns VoteFormValue to patch into the form
 */
export function mapVoteToFormValue(vote: Vote): VoteFormValue {
  const committee: CommitteeReference | null = vote.committee_uid ? { uid: vote.committee_uid, name: vote.committee_name } : null;
  // Legacy votes carry no stored zone — hydrate in Pacific, the canonical reading of their end_time.
  const zone = vote.end_time_timezone || LEGACY_VOTE_TIMEZONE;
  const endDate = vote.end_time ? new Date(vote.end_time) : null;
  const pollType = vote.poll_type || PollType.GENERIC;

  return {
    title: vote.name,
    description: vote.description || '',
    committee,
    eligible_participants: mapFiltersToEligibility(vote.committee_filters),
    // Votes created before LFX One offered a method choice carry no poll_type — they are plurality votes.
    poll_type: pollType,
    close_date: endDate ? toZonedDateCarrier(endDate, zone) : null,
    close_time: endDate ? formatTo12HourInTimezone(endDate, zone) : VOTE_DEFAULT_CLOSE_TIME,
    timezone: zone,
    allow_abstain: vote.allow_abstain ?? false,
    // Legacy votes predate the setting and behave as "allowed" (#4723).
    allow_vote_change: vote.allow_vote_change ?? true,
    ...toMajorityRuleFormValues(vote, pollType),
    // PCC-created Meek STV votes may carry no count (or 0); the form then starts from the create default (#6630).
    num_winners: vote.num_winners && vote.num_winners > 0 ? vote.num_winners : VOTE_MEEK_STV_DEFAULT_SEATS,
    questions: (vote.poll_questions?.filter((question) => !isDraftPlaceholderPollQuestion(question, pollType)) ?? []).map(mapApiQuestionToFormValue),
    commentPrompts: (vote.poll_comment_prompts ?? []).map(mapApiCommentPromptToFormValue),
  };
}

/**
 * Maps a Vote API response to a VoteFormValue for prefilling the create form when cloning a vote
 * @description Same field set as {@link mapVoteToFormValue} (committee, eligibility, questions, comment
 * prompts, abstain, allow vote change) — cast ballots, results, and the source vote's status/uid are never part of a form
 * value, so there is nothing to strip there. Eligibility is lossy in the same direction it already is for
 * edit: {@link mapFiltersToEligibility} widens to 'all' whenever the filter set contains Observer or
 * Emeritus, so a clone can re-expand to a broader electorate than the source actually had. This is a
 * known, accepted tradeoff (not yet surfaced to the organizer) rather than an oversight — unlike the
 * poll-type/pseudo-anonymity guard below, which refuses to clone a source it can't faithfully represent,
 * electorate widening degrades silently. Revisit if this needs its own warning (GH-3781 review 3).
 * The method is normalized to an available creation method (Majority stays Majority with its quorum and winning
 * threshold, #6303); the caller must still reject ranked and pseudo-anonymous sources before mapping them.
 * Two fields are deliberately mutated: the title gets a "Copy of " prefix (skipped if already present, and
 * clamped to VOTE_TITLE_MAX_LENGTH) so the organizer can tell the draft apart from the source vote, and a
 * deadline that has already elapsed resets to CLONE_VOTE_DEFAULT_DURATION_DAYS out in the organizer's own
 * timezone rather than the source's stored zone (a still-future deadline is reused as-is, in its own zone).
 * @param vote - The source Vote entity to clone
 * @param nowMs - Current time in epoch ms, injectable for deterministic tests (defaults to Date.now())
 * @param fallbackTimezone - Zone to reset an elapsed deadline into; defaults to `getUserTimezone()` for
 * non-Angular callers (e.g. tests), but an Angular caller that may run this during SSR must pass an
 * SSR-safe value explicitly (e.g. `isPlatformBrowser(platformId) ? getUserTimezone() : 'UTC'`), matching
 * the same pattern already used elsewhere in this app (votes-table, vote-cast-drawer, vote-detail-facts,
 * newsletter-list): the reset falls back to UTC on the server and is replaced by the real zone on client
 * hydration — this does not prevent a server/client difference, it just makes the server side
 * deterministic instead of resolving a second, possibly different, non-UTC zone there (GH-3781)
 * @returns VoteFormValue to patch into the create form
 */
export function mapVoteToCloneFormValue(vote: Vote, nowMs: number = Date.now(), fallbackTimezone: string = getUserTimezone()): VoteFormValue {
  const base = mapVoteToFormValue(vote);
  base.poll_type = parseVoteMethodParam(base.poll_type);
  const title = base.title.startsWith(CLONE_VOTE_TITLE_PREFIX)
    ? base.title
    : truncateToUtf16Units(`${CLONE_VOTE_TITLE_PREFIX}${base.title}`, VOTE_TITLE_MAX_LENGTH);

  const endMs = vote.end_time ? Date.parse(vote.end_time) : NaN;
  const deadlineInFuture = Number.isFinite(endMs) && endMs > nowMs;
  if (deadlineInFuture) {
    return { ...base, title };
  }

  const timezone = fallbackTimezone;
  const resetDate = addDays(new Date(nowMs), CLONE_VOTE_DEFAULT_DURATION_DAYS);
  return {
    ...base,
    title,
    timezone,
    close_date: toZonedDateCarrier(resetDate, timezone),
    close_time: VOTE_DEFAULT_CLOSE_TIME,
  };
}

/**
 * Computes the close date a new vote's form starts with (#6104)
 * @description {@link VOTE_DEFAULT_CLOSE_DAYS} days after `nowMs`, read on the calendar of `timezone`. When that
 * day is a Saturday or Sunday it moves forward to the following Monday, so the vote stays open at least that long.
 * The weekday comes from the zoned carrier, so it is the form timezone's weekday, not the browser's.
 * @param nowMs - Current time in epoch ms, injectable for deterministic tests
 * @param timezone - IANA zone the form's close date is interpreted in
 * @returns Date carrier (local noon) on the default close day, as the form's `close_date` control expects
 */
export function getDefaultVoteCloseDate(nowMs: number, timezone: string): Date {
  const closeDate = addDays(toZonedDateCarrier(new Date(nowMs), timezone), VOTE_DEFAULT_CLOSE_DAYS);
  const weekday = closeDate.getDay();
  if (weekday === 6) {
    return addDays(closeDate, 2);
  }
  if (weekday === 0) {
    return addDays(closeDate, 1);
  }
  return closeDate;
}

/**
 * Builds the title and description a new vote is prefilled with once a group is selected (#6104)
 * @param groupName - Display name of the selected group
 * @returns The `<Group> Vote` title, clamped to {@link VOTE_TITLE_MAX_LENGTH}, and a description naming the group
 */
export function buildVoteBasicsDefaults(groupName: string): VoteBasicsDefaults {
  return {
    title: truncateToUtf16Units(`${groupName} Vote`, VOTE_TITLE_MAX_LENGTH),
    description: `Members of the ${groupName} are asked to vote on the question(s) below. Please review the options and cast your ballot before the vote closes.`,
  };
}

/**
 * Merges the vote detail's comment prompts with the results payload's comment responses
 * @description Prompts come from the vote detail (`poll_comment_prompts`), not the results payload — the results
 * endpoint only reports prompts that have responses, which would hide prompts on zero-response votes. Responses
 * left-join in by `prompt_id` when present. Timestamped responses sort newest-first; timestamp-free
 * pseudo-anonymous responses preserve the server's comment-text order. The Comments tab renders this ordered list continuously.
 * If the detail supplied no prompts (e.g. it failed and the list-vote fallback lacks them), degrade to the results payload's prompts that have responses.
 * @param commentResults - `comment_results` from the results API
 * @param detailPrompts - `poll_comment_prompts` from the vote detail, when available
 * @returns One PollCommentResult per prompt, with timestamped responses newest-first and timestamp-free responses in server order
 */
export function mergeCommentResults(commentResults: PollCommentResult[], detailPrompts: PollCommentPrompt[] | undefined): PollCommentResult[] {
  if (!detailPrompts?.length) {
    return commentResults.flatMap((cr) => (cr.responses.length > 0 ? [{ ...cr, responses: sortCommentResponsesByRecency(cr.responses) }] : []));
  }

  const resultsByPromptId = new Map(commentResults.map((cr) => [cr.prompt.prompt_id, cr]));

  return detailPrompts.map((prompt) => {
    const result = resultsByPromptId.get(prompt.prompt_id);
    return {
      prompt,
      responses: sortCommentResponsesByRecency(result?.responses ?? []),
      total_responses: result?.total_responses,
    };
  });
}

/**
 * Picks the comments the vote detail Overview previews (#4448)
 * @description Flattens responses across every prompt. Timestamped responses (named votes read by a vote manager)
 * sort newest-first across prompts; text-only responses carry no timestamp, so they keep the input order — the
 * server's comment-text order — rather than implying a recency nobody may know.
 * @param commentResults - Per-prompt comment results, e.g. from {@link mergeCommentResults}
 * @param limit - Maximum number of responses to return
 * @returns Up to `limit` responses decorated for display, with a stable prompt-aware `previewKey` and preview `position`
 */
export function getRecentCommentResponses(commentResults: PollCommentResult[], limit: number): CommentResponseView[] {
  const responses = commentResults.flatMap((cr) =>
    cr.responses.map((response, index) => ({
      ...response,
      promptText: cr.prompt.prompt,
      previewKey: JSON.stringify([cr.prompt.prompt_id, response.vote_id ?? index]),
    }))
  );
  const ordered = responses.some((response) => response.vote_creation_time) ? sortCommentResponsesByRecency(responses) : responses;

  return ordered.slice(0, limit).map((response, index) => ({
    ...response,
    paragraphs: splitIntoParagraphs(response.comment_text),
    position: index,
  }));
}

/**
 * API question type for a form question — ranked votes always send `multiple_choice`, which ITX requires of every ranked question,
 * and Majority votes always send `single_choice`, because voters pick one option per question (#6303).
 */
function resolveQuestionApiType(question: QuestionFormValue, pollType: PollType): CreatePollQuestion['type'] {
  if (isRankedPollType(pollType)) return 'multiple_choice';
  if (pollType === PollType.MAJORITY) return 'single_choice';
  return question.response_type === 'single' ? 'single_choice' : 'multiple_choice';
}

/** `Option N`, the label draft padding uses (it matches {@link DRAFT_VOTE_PLACEHOLDER_QUESTION}'s choices). */
function draftOptionLabel(n: number): string {
  return `Option ${n}`;
}

/**
 * Options a draft question needs: two, or for Meek STV at least the seat count that takes effect, so ITX never rejects more seats
 * than options (#6630). An invalid form count is omitted from the request, so the fallback is the count ITX will apply instead: the
 * create default, or an edited draft's stored count.
 */
function draftMinOptions(pollType: PollType, numWinners: unknown, fallbackSeats: number): number {
  if (pollType !== PollType.MEEK_STV) return 2;
  return Math.max(2, parseMeekStvSeats(numWinners) ?? fallbackSeats);
}

/**
 * The draft placeholder question for a voting method — a ranked vote's placeholder must be `multiple_choice` too, and a Meek STV
 * placeholder carries `Option 1..N` for its seat count (#6630).
 */
function draftPlaceholderQuestion(pollType: PollType, numWinners?: unknown, fallbackSeats: number = VOTE_MEEK_STV_DEFAULT_SEATS): CreatePollQuestion {
  if (!isRankedPollType(pollType)) return DRAFT_VOTE_PLACEHOLDER_QUESTION;
  const optionCount = draftMinOptions(pollType, numWinners, fallbackSeats);
  const choices = Array.from({ length: optionCount }, (_, index) => ({ choice_text: draftOptionLabel(index + 1) }));
  return { ...DRAFT_VOTE_PLACEHOLDER_QUESTION, type: 'multiple_choice', choices };
}

/**
 * Maps form question to API poll question format
 * @param question - The question form value
 * @param pollType - The vote's voting method; ranked methods force `multiple_choice`
 * @returns CreatePollQuestion for the API request
 */
export function mapQuestionToApiFormat(question: QuestionFormValue, pollType: PollType = PollType.GENERIC): CreatePollQuestion {
  return {
    prompt: question.question.trim(),
    type: resolveQuestionApiType(question, pollType),
    choices: question.options
      .map((option) => option.trim())
      .filter((option) => option !== '')
      .map((option) => ({ choice_text: option })),
  };
}

/**
 * Returns true when comment-prompt text is non-blank after trimming.
 * Shared by the submit-side mapper and the review-step display so the two cannot drift.
 */
export function isNonBlankCommentPrompt(text?: string | null): boolean {
  return (text?.trim().length ?? 0) > 0;
}

/**
 * Maps the form's comment-prompt array to the API's poll_comment_prompts, dropping blanks
 * @param commentPrompts - Comment prompt form values
 * @returns poll_comment_prompts for the API request, or undefined when there are none to send
 */
export function mapCommentPromptsToApiFormat(commentPrompts: CommentPromptFormValue[]): CreatePollCommentPrompt[] | undefined {
  const nonBlank: CreatePollCommentPrompt[] = (commentPrompts ?? [])
    .filter((commentPrompt) => isNonBlankCommentPrompt(commentPrompt.prompt))
    .map((commentPrompt) => ({ prompt: commentPrompt.prompt.trim() }));

  return nonBlank.length > 0 ? nonBlank : undefined;
}

/**
 * Keeps recorded ballot comments visible when current prompt metadata is incomplete.
 * Known prompts retain their labels and order; saved nonblank responses add missing ids once.
 */
export function buildBallotCommentPrompts(prompts: PollCommentPrompt[] | undefined, responses: CommentResponseInput[]): PollCommentPrompt[] {
  const resolved = [...(prompts ?? [])];
  const knownIds = new Set(resolved.map((prompt) => prompt.prompt_id));
  for (const response of responses) {
    if (!response.comment_text?.trim() || knownIds.has(response.prompt_id)) continue;
    resolved.push({ prompt_id: response.prompt_id, prompt: 'Comment' });
    knownIds.add(response.prompt_id);
  }
  return resolved;
}

/** Reconciles a ballot comment form against the vote's prompts, keyed by prompt_id.
 *  Uses { emitEvent: false } — callers bump their form-version signal after calling. */
export function reconcileCommentFormControls(commentForm: FormGroup, prompts: PollCommentPrompt[]): void {
  const desiredIds = new Set(prompts.map((prompt) => prompt.prompt_id));
  for (const existingId of Object.keys(commentForm.controls)) {
    if (!desiredIds.has(existingId)) commentForm.removeControl(existingId, { emitEvent: false });
  }
  for (const prompt of prompts) {
    if (commentForm.contains(prompt.prompt_id)) continue;
    commentForm.addControl(
      prompt.prompt_id,
      new FormControl('', { nonNullable: true, validators: [maxCodePointsValidator(VOTE_COMMENT_RESPONSE_MAX_LENGTH)] }),
      { emitEvent: false }
    );
  }
}

/** Pairs each prompt with its response control for template iteration, dropping prompts whose
 *  control is missing — a computed can evaluate before the reconcile pass adds controls. */
export function getCommentPromptsData(commentForm: FormGroup, prompts: PollCommentPrompt[]): CommentResponseFormData[] {
  return prompts
    .map((prompt) => ({ prompt, control: commentForm.get(prompt.prompt_id) as FormControl<string> | null }))
    .filter((data): data is CommentResponseFormData => data.control !== null);
}

/** Builds comment_responses from ballot form data, omitting empty/whitespace-only responses so a skipped optional prompt sends nothing. */
export function buildCommentResponses(commentPromptsData: CommentResponseFormData[]): CommentResponseInput[] | undefined {
  const responses = commentPromptsData
    .map((data) => ({ prompt_id: data.prompt.prompt_id, comment_text: (data.control.value ?? '').trim() }))
    .filter((response) => response.comment_text.length > 0);
  return responses.length > 0 ? responses : undefined;
}

function hasDraftQuestionInput(question: QuestionFormValue): boolean {
  const hasPrompt = (question.question?.trim().length ?? 0) > 0;
  const hasOption = (question.options ?? []).some((option) => (option?.trim().length ?? 0) > 0);
  return hasPrompt || hasOption;
}

/** Preserves in-progress draft work by padding missing prompt/options instead of dropping partial questions (to the seat count for Meek STV, #6630). */
function normalizeDraftQuestion(question: QuestionFormValue, pollType: PollType, numWinners: unknown, fallbackSeats: number): CreatePollQuestion {
  const trimmedPrompt = question.question?.trim() ?? '';
  const nonEmptyOptions = (question.options ?? []).map((option) => option?.trim() ?? '').filter((option) => option !== '');
  const paddedOptions = [...nonEmptyOptions];
  const minOptions = draftMinOptions(pollType, numWinners, fallbackSeats);

  for (let n = 1; paddedOptions.length < minOptions; n++) {
    const label = draftOptionLabel(n);
    if (!paddedOptions.includes(label)) paddedOptions.push(label);
  }

  return {
    prompt: trimmedPrompt.length > 0 ? trimmedPrompt : DRAFT_VOTE_PLACEHOLDER_QUESTION.prompt,
    type: resolveQuestionApiType(question, pollType),
    choices: paddedOptions.map((option) => ({ choice_text: option })),
  };
}

function prepareDraftQuestions(questions: QuestionFormValue[], pollType: PollType, numWinners: unknown, fallbackSeats: number): CreatePollQuestion[] {
  return questions.filter(hasDraftQuestionInput).map((question) => normalizeDraftQuestion(question, pollType, numWinners, fallbackSeats));
}

/**
 * Draft poll_questions: the prepared questions, else the method's placeholder so the upstream-required list is never empty.
 * @param fallbackSeats - Meek STV seats ITX applies when the form count is invalid and omitted (#6630)
 */
function resolveDraftQuestions(formValue: VoteFormValue, fallbackSeats: number = VOTE_MEEK_STV_DEFAULT_SEATS): CreatePollQuestion[] {
  const { questions, poll_type: pollType, num_winners: numWinners } = formValue;
  const preparedQuestions = prepareDraftQuestions(questions, pollType, numWinners, fallbackSeats);
  return preparedQuestions.length > 0 ? preparedQuestions : [draftPlaceholderQuestion(pollType, numWinners, fallbackSeats)];
}

/** Draft end_time: the combined deadline when date+time combine cleanly, else the default-duration fallback — never an empty required field. */
function resolveDraftEndTime(formValue: VoteFormValue): string {
  // Drafts bypass form validators, so re-check what validTimeFormat() enforces before combining:
  // an out-of-range time like '25:99 PM' would be Date-normalized rather than rejected, and an empty
  // zone would be combined as browser-local then reopened as legacy Pacific (end_time_timezone omitted).
  // wallTimeExistsInTimezone mirrors voteDeadlineValidator: a spring-forward gap wall time would
  // otherwise be normalized ~1h off the organizer's selection and persisted silently.
  const { close_date: closeDate, close_time: closeTime, timezone } = formValue;
  const canCombine = !!closeDate && !!timezone && parseTime12Hour(closeTime) !== null && wallTimeExistsInTimezone(closeDate, closeTime, timezone);
  const combined = canCombine ? combineDateTime(closeDate, closeTime, timezone) : '';
  return combined || addDays(new Date(), DRAFT_VOTE_DEFAULT_DURATION_DAYS).toISOString();
}

/** Draft end_time_timezone: the picked zone, else the legacy-zone fallback so the upstream-required field is never empty. */
function resolveDraftEndTimeTimezone(formValue: VoteFormValue): string {
  return formValue.timezone || LEGACY_VOTE_TIMEZONE;
}

/**
 * Majority rules for a request body (#6303)
 * @description Sent only when `poll_type` is Majority, so switching away keeps the form values but drops them from the payload.
 * A rule set to None is omitted, which ITX reads as not set. Open and Save as Draft both refuse an invalid custom number; should
 * one reach this builder anyway, it is omitted rather than sent for ITX to reject.
 * @param formValue - The vote form values (read with `getRawValue()`, so a locked `poll_type` is still present in edit mode)
 * @returns The rule fields to spread into a create or update request
 */
export function resolveMajorityRules(formValue: VoteFormValue): Pick<CreateVoteRequest, 'quorum_percentage' | 'winning_threshold_percentage'> {
  if (formValue.poll_type !== PollType.MAJORITY) return {};
  const quorum = resolveMajorityRuleValue(formValue.quorum_percentage, formValue.quorum_percentage_custom);
  const threshold = resolveMajorityRuleValue(formValue.winning_threshold_percentage, formValue.winning_threshold_percentage_custom);
  return {
    ...(quorum !== null ? { quorum_percentage: quorum } : {}),
    ...(threshold !== null ? { winning_threshold_percentage: threshold } : {}),
  };
}

/**
 * Meek STV seat count for a request body (#6630)
 * @description Sent only when `poll_type` is Meek STV, so switching away keeps the form value but drops it from the payload. Updates
 * always resend it, because ITX keeps a stored count only when the field is omitted. An out-of-range value is omitted rather than
 * sent: the voting service then applies its create default of 2, and an update keeps the stored count.
 * @param formValue - The vote form values
 * @returns `{ num_winners }` to spread into a create or update request, or `{}`
 */
export function resolveMeekStvSeats(formValue: VoteFormValue): Pick<CreateVoteRequest, 'num_winners'> {
  if (formValue.poll_type !== PollType.MEEK_STV) return {};
  const seats = parseMeekStvSeats(formValue.num_winners);
  return seats !== null ? { num_winners: seats } : {};
}

/** Keeps a non-empty description byte-for-byte (indentation, blank lines) so display surfaces can preserve it; blank-only becomes ''. */
function normalizeDescription(description: string | null | undefined): string {
  return description?.trim() ? description : '';
}

/**
 * Display text for a Majority rule (#6303), shared by the review step and the Majority quorum card on the vote detail page
 * @param value - Stored or resolved percentage; `null`/`undefined` means the rule is not set
 * @param kind - Which rule, for the not-set wording
 * @returns A quorum as `'50%'`, a threshold as `'50% or more'` (#6488), or {@link VOTE_MAJORITY_NO_QUORUM_LABEL} / {@link VOTE_MAJORITY_NO_THRESHOLD_LABEL} when not set
 */
export function formatMajorityRule(value: number | null | undefined, kind: 'quorum' | 'threshold'): string {
  if (value === null || value === undefined) return kind === 'quorum' ? VOTE_MAJORITY_NO_QUORUM_LABEL : VOTE_MAJORITY_NO_THRESHOLD_LABEL;
  return kind === 'threshold' ? `${value}% or more` : `${value}%`;
}

/**
 * Builds a CreateVoteRequest from form values
 * @param formValue - The vote form values
 * @param projectUid - The project UID from context
 * @returns CreateVoteRequest for the API
 */
export function buildCreateVoteRequest(formValue: VoteFormValue, projectUid: string): CreateVoteRequest {
  return {
    name: formValue.title.trim(),
    description: normalizeDescription(formValue.description),
    end_time: formValue.close_date ? combineDateTime(formValue.close_date, formValue.close_time, formValue.timezone) : '',
    end_time_timezone: formValue.timezone,
    project_uid: projectUid,
    committee_uid: formValue.committee?.uid || '',
    committee_filters: mapEligibilityToFilters(formValue.eligible_participants),
    allow_abstain: formValue.allow_abstain,
    allow_vote_change: formValue.allow_vote_change,
    poll_type: formValue.poll_type,
    poll_questions: formValue.questions.map((question) => mapQuestionToApiFormat(question, formValue.poll_type)),
    poll_comment_prompts: mapCommentPromptsToApiFormat(formValue.commentPrompts),
    ...resolveMajorityRules(formValue),
    ...resolveMeekStvSeats(formValue),
  };
}

/** Fills upstream-required fields with sensible defaults so a partial form can be saved as a draft. */
export function buildDraftVoteRequest(formValue: VoteFormValue, projectUid: string): CreateVoteRequest {
  return {
    name: formValue.title.trim(),
    description: normalizeDescription(formValue.description),
    end_time: resolveDraftEndTime(formValue),
    end_time_timezone: resolveDraftEndTimeTimezone(formValue),
    project_uid: projectUid,
    committee_uid: formValue.committee?.uid || '',
    committee_filters: mapEligibilityToFilters(formValue.eligible_participants),
    allow_abstain: formValue.allow_abstain,
    allow_vote_change: formValue.allow_vote_change,
    poll_type: formValue.poll_type,
    poll_questions: resolveDraftQuestions(formValue),
    poll_comment_prompts: mapCommentPromptsToApiFormat(formValue.commentPrompts),
    ...resolveMajorityRules(formValue),
    ...resolveMeekStvSeats(formValue),
  };
}

/**
 * Builds an UpdateVoteRequest from form values
 * @description Never sends `poll_type`: ITX keeps the stored method when it is absent, while an explicit
 * value would replace a draft's method — omitting it is what locks the method once the vote exists. Majority rules are always
 * resent (see {@link resolveMajorityRules}), because ITX replaces the whole poll on update and an omitted rule clears it (#6303). A Meek
 * STV seat count is always resent too (see {@link resolveMeekStvSeats}), so an edited count replaces the stored one (#6630).
 * @param formValue - The vote form values
 * @param projectUid - The project UID from context
 * @returns UpdateVoteRequest for the PUT API endpoint
 */
export function buildUpdateVoteRequest(formValue: VoteFormValue, projectUid: string): UpdateVoteRequest {
  return {
    name: formValue.title.trim(),
    description: normalizeDescription(formValue.description),
    end_time: formValue.close_date ? combineDateTime(formValue.close_date, formValue.close_time, formValue.timezone) : '',
    end_time_timezone: formValue.timezone,
    project_uid: projectUid,
    committee_uid: formValue.committee?.uid || '',
    committee_filters: mapEligibilityToFilters(formValue.eligible_participants),
    allow_abstain: formValue.allow_abstain,
    allow_vote_change: formValue.allow_vote_change,
    poll_questions: formValue.questions.map((question) => mapQuestionToApiFormat(question, formValue.poll_type)),
    poll_comment_prompts: mapCommentPromptsToApiFormat(formValue.commentPrompts),
    ...resolveMajorityRules(formValue),
    ...resolveMeekStvSeats(formValue),
  };
}

/**
 * Update-mode counterpart to buildDraftVoteRequest — fills upstream-required fields when the user clears them while editing an existing draft.
 * Like buildUpdateVoteRequest, never sends `poll_type` and always resends Majority rules and the Meek STV seat count.
 * @param formValue - The vote form values
 * @param projectUid - The project UID from context
 * @param storedNumWinners - The draft's stored Meek STV seat count. ITX keeps it when an invalid form count is omitted, so draft
 * padding must reach it too (#6630); a missing or non-positive count falls back to the default, as hydration does.
 * @returns UpdateVoteRequest for the PUT API endpoint
 */
export function buildDraftUpdateVoteRequest(formValue: VoteFormValue, projectUid: string, storedNumWinners?: number | null): UpdateVoteRequest {
  const fallbackSeats = storedNumWinners && storedNumWinners > 0 ? storedNumWinners : VOTE_MEEK_STV_DEFAULT_SEATS;
  return {
    name: formValue.title.trim(),
    description: normalizeDescription(formValue.description),
    end_time: resolveDraftEndTime(formValue),
    end_time_timezone: resolveDraftEndTimeTimezone(formValue),
    project_uid: projectUid,
    committee_uid: formValue.committee?.uid || '',
    committee_filters: mapEligibilityToFilters(formValue.eligible_participants),
    allow_abstain: formValue.allow_abstain,
    allow_vote_change: formValue.allow_vote_change,
    poll_questions: resolveDraftQuestions(formValue, fallbackSeats),
    poll_comment_prompts: mapCommentPromptsToApiFormat(formValue.commentPrompts),
    ...resolveMajorityRules(formValue),
    ...resolveMeekStvSeats(formValue),
  };
}

/**
 * Records a page's cursor in the token chain, preserving the invariant that index `i` holds the token for page `i + 1`
 * @description When the fetched page has a next token, stores it at `pageTokens[fetchedIndex]`; when the cursor is
 * exhausted (no next token), truncates the chain so stale tokens for pages beyond `fetchedIndex` are dropped.
 * Returns a new array rather than mutating in place.
 * @param pageTokens - Current cached cursor chain
 * @param fetchedIndex - Index of the page whose response produced (or lacked) the token
 * @param pageToken - Next-page cursor from the response, or undefined when the cursor is exhausted
 * @returns The updated token chain
 */
export function recordPageToken(pageTokens: readonly string[], fetchedIndex: number, pageToken: string | undefined): string[] {
  if (pageToken) {
    const next = pageTokens.slice();
    next[fetchedIndex] = pageToken;
    return next;
  }
  return pageTokens.slice(0, fetchedIndex);
}

/**
 * Finds the nearest page fetchable directly from the cached cursor chain
 * @description Cursor pagination only returns the *next* page's token, so page 0 needs no token and page `p`
 * needs `pageTokens[p - 1]` (index `i` holds the token for page `i + 1`). Scans back from the target and
 * returns the closest page whose token is cached, or 0 when none is.
 * @param pageTokens - Cached cursor chain (index `i` = token for page `i + 1`)
 * @param pageIndex - Target page the paginator wants
 * @returns Page index to start the forward walk from
 */
export function findCursorWalkStartIndex(pageTokens: readonly string[], pageIndex: number): number {
  for (let i = pageIndex; i > 0; i--) {
    if (pageTokens[i - 1]) {
      return i;
    }
  }
  return 0;
}

/**
 * Resolves the terminal action once a cursor walk stops (target reached, cursor exhausted, or request ceiling hit)
 * @description Pure decision for the page-jump walk: an empty target page with no next token or an exhausted cursor
 * both mean the data shrank after tokens were cached, so the walk restarts from page 1 with a fresh chain; a live
 * cursor short of the target means the ceiling truncated the walk, so the paginator clamps to the last fetched page.
 * @param response - Final page response emitted by the walk
 * @param fetchedIndex - Index of the last successfully fetched page
 * @param pageIndex - Target page the paginator wanted
 * @returns CursorWalkOutcome telling the caller to show, restart, or clamp
 */
export function resolveCursorWalkOutcome<T>(response: PaginatedResponse<T>, fetchedIndex: number, pageIndex: number): CursorWalkOutcome {
  const exhausted = !response.page_token;

  if (fetchedIndex === pageIndex) {
    if (pageIndex > 0 && exhausted && !response.data.length) {
      return { action: 'restart', refetch: true };
    }
    return { action: 'show' };
  }

  if (exhausted) {
    return { action: 'restart', refetch: fetchedIndex > 0 };
  }

  return { action: 'clamp', clampIndex: fetchedIndex };
}

/**
 * Fallback vote fetch ordering: active votes first, newest-created first within each tier
 * @description Used by the BFF's `getVotes` when `sort` is omitted and by personal-feed fetching
 * (GH-1558). User-selected display ordering uses `compareVotesBySort` instead, including local
 * personal/group tables. Tier 1: `status === ACTIVE` before everything else (ended, disabled/draft),
 * normalized through `normalizePollStatus` because casing is not runtime-guaranteed. Tier 2:
 * `creation_time` descending — a missing or unparseable timestamp sorts as epoch 0, i.e. last within
 * its tier. Remaining ties break on `uid` ascending so offset pagination stays deterministic.
 * @param a - First vote
 * @param b - Second vote
 * @returns Negative when `a` sorts before `b`, positive when after, zero when equivalent
 */
export function compareVotesByRecency(a: Vote, b: Vote): number {
  // normalizePollStatus, not a raw comparison — Vote.status arrives with inconsistent casing
  // (poll.utils.ts's normalizePollStatus doc comment; committee-activity's mapVoteToEvent is the
  // prior catch). A case-variant 'ACTIVE' must not sink into the ended/draft tier.
  const tierA = normalizePollStatus(a.status) === PollStatus.ACTIVE ? 0 : 1;
  const tierB = normalizePollStatus(b.status) === PollStatus.ACTIVE ? 0 : 1;
  if (tierA !== tierB) {
    return tierA - tierB;
  }

  const createdA = a.creation_time ? Date.parse(a.creation_time) || 0 : 0;
  const createdB = b.creation_time ? Date.parse(b.creation_time) || 0 : 0;
  if (createdA !== createdB) {
    return createdB - createdA;
  }

  // Codepoint comparison, not localeCompare — this tiebreak exists to keep offset pagination
  // deterministic, and locale-aware collation is ICU-build-dependent, so two server instances on
  // different Node builds could order equal-timestamp votes differently mid-pagination
  // (committee-activity's compareEventsDesc precedent).
  if (a.uid === b.uid) return 0;
  return a.uid < b.uid ? -1 : 1;
}

/**
 * Whether a value is a recognized votes list sort key (#6568)
 * @param value - Any value, typically a raw `sort` query param
 * @returns True when the value is one of the {@link VoteSort} values
 */
export function isVoteSort(value: unknown): value is VoteSort {
  return typeof value === 'string' && (Object.values(VoteSort) as string[]).includes(value);
}

/**
 * User-selected votes list ordering (#6568) — the single comparator behind the BFF's paged `getVotes` and the
 * votes table's client-side lists, so both always agree.
 * @description Closing sorts read `end_time`, the deadline the Due column shows, never `early_end_time`.
 * `CLOSING_SOONEST`: active votes with a deadline, soonest first (an overdue but still-active vote leads), then ended
 * votes, latest scheduled deadline first. `CLOSING_LATEST`: active and ended votes with a deadline, latest first. Under
 * both, drafts, unrecognized statuses and votes with no parseable `end_time` come last, newest created first, so a
 * vote is never placed by a deadline it doesn't show. `CREATED_NEWEST`/`CREATED_OLDEST` order by `creation_time`.
 * A missing or unparseable `creation_time` always sorts last.
 * `RECENTLY_CLOSED` (#6939) orders by actual closure time: ended votes with a trusted closure time first, newest
 * first — `early_end_time` when present (an unparseable one is untrusted, never replaced by the deadline), otherwise
 * `end_time` only once it is at or before `nowMs`; then ended votes without a trusted closure time, newest created
 * first, so no closure date is invented; then active votes with a deadline, soonest first (status decides, so a stale
 * `early_end_time` on an active row is ignored); then drafts, unrecognized statuses and undated active votes, newest
 * created first. `LOWEST_TURNOUT` (#6781): active votes with known counts against a positive electorate first, by exact
 * response rate ascending (compared as cross-multiplied integers, so the capped display percent never decides), ties in
 * `CLOSING_SOONEST` order; then every other vote (unknown counts, no electorate, ended, drafts) in `CLOSING_SOONEST` order.
 * Only `RECENTLY_CLOSED` reads `nowMs`, so callers capture one value per sort pass to keep the order
 * consistent; the other sorts have no `now` dependency. Remaining ties break on `uid` by codepoint, as in
 * {@link compareVotesByRecency}.
 * @param a - First vote
 * @param b - Second vote
 * @param sort - Selected sort
 * @param nowMs - Epoch ms that decides whether a past `end_time` is a trusted closure time; capture it once per sort
 * @returns Negative when `a` sorts before `b`, positive when after, zero when equivalent
 */
export function compareVotesBySort(a: Vote, b: Vote, sort: VoteSort, nowMs: number): number {
  const result = compareVotesBySortKey(a, b, sort, nowMs);
  if (result !== 0) return result;
  // Codepoint, not localeCompare: see compareVotesByRecency.
  if (a.uid === b.uid) return 0;
  return a.uid < b.uid ? -1 : 1;
}

/**
 * Sorts a copy of the list, preparing Recently closed keys once per row per pass.
 * @param votes - Rows to order without mutating the caller's array
 * @param sort - Selected ordering
 * @param nowMs - One cutoff shared by every row in this pass
 */
export function sortVotesBySort(votes: readonly Vote[], sort: VoteSort, nowMs: number = Date.now()): Vote[] {
  if (sort !== VoteSort.RECENTLY_CLOSED) return [...votes].sort((a, b) => compareVotesBySort(a, b, sort, nowMs));
  return votes
    .map((vote) => ({ vote, key: voteRecentlyClosedSortKey(vote, nowMs) }))
    .sort((a, b) => {
      const result = compareVoteRecentlyClosedKeys(a.key, b.key);
      if (result !== 0) return result;
      if (a.vote.uid === b.vote.uid) return 0;
      return a.vote.uid < b.vote.uid ? -1 : 1;
    })
    .map(({ vote }) => vote);
}

/** {@link compareVotesBySort} without its uid tiebreak. */
function compareVotesBySortKey(a: Vote, b: Vote, sort: VoteSort, nowMs: number): number {
  if (sort === VoteSort.CREATED_NEWEST) return compareVotesByCreationTime(a, b, true);
  if (sort === VoteSort.CREATED_OLDEST) return compareVotesByCreationTime(a, b, false);
  if (sort === VoteSort.RECENTLY_CLOSED) return compareVotesByActualClosure(a, b, nowMs);
  if (sort === VoteSort.LOWEST_TURNOUT) return compareVotesByTurnout(a, b, nowMs);

  const bucketA = voteClosingSortBucket(a, sort);
  const bucketB = voteClosingSortBucket(b, sort);
  if (bucketA !== bucketB) return bucketA - bucketB;
  // Bucket 2 (drafts, unrecognized statuses, no deadline) has no end_time to compare.
  if (bucketA === 2) return compareVotesByCreationTime(a, b, true);

  // Both deadlines parse: the bucket check above excludes a missing or invalid end_time.
  const endA = parseVoteSortTime(a.end_time) as number;
  const endB = parseVoteSortTime(b.end_time) as number;
  // Only Closing soonest's active bucket ascends; ended votes and every Closing latest bucket descend.
  return sort === VoteSort.CLOSING_SOONEST && bucketA === 0 ? endA - endB : endB - endA;
}

/** Closing-sort bucket: 0 for active (or, under Closing latest, active and ended) votes with a deadline, 1 for ended ones under Closing soonest, 2 for everything else. */
function voteClosingSortBucket(vote: Vote, sort: VoteSort): number {
  if (parseVoteSortTime(vote.end_time) === null) return 2;
  const status = normalizePollStatus(vote.status);
  if (status === PollStatus.ACTIVE) return 0;
  if (status === PollStatus.ENDED) return sort === VoteSort.CLOSING_SOONEST ? 1 : 0;
  return 2;
}

/** {@link compareVotesBySort}'s `LOWEST_TURNOUT` order (#6781), without its uid tiebreak. */
function compareVotesByTurnout(a: Vote, b: Vote, nowMs: number): number {
  const countsA = voteTurnoutSortCounts(a);
  const countsB = voteTurnoutSortCounts(b);
  if (countsA && countsB) {
    // responsesA / invitedA − responsesB / invitedB, without floating-point division (both electorates are positive).
    const rate = countsA.responses * countsB.invited - countsB.responses * countsA.invited;
    if (rate !== 0) return rate;
  } else if (countsA || countsB) {
    return countsA ? -1 : 1;
  }
  return compareVotesBySortKey(a, b, VoteSort.CLOSING_SOONEST, nowMs);
}

/** An active vote's known responses and positive electorate, or null when Lowest turnout cannot rank it by rate. */
function voteTurnoutSortCounts(vote: Vote): { responses: number; invited: number } | null {
  if (normalizePollStatus(vote.status) !== PollStatus.ACTIVE) return null;
  const { state, responses, invited } = computeVoteRowParticipation(vote);
  return state === VoteRowParticipationState.PROGRESS && responses !== null && invited !== null ? { responses, invited } : null;
}

/** {@link compareVotesBySort}'s `RECENTLY_CLOSED` order (#6939), without its uid tiebreak. */
function compareVotesByActualClosure(a: Vote, b: Vote, nowMs: number): number {
  return compareVoteRecentlyClosedKeys(voteRecentlyClosedSortKey(a, nowMs), voteRecentlyClosedSortKey(b, nowMs));
}

/** Prepare only the timestamp used by the row's bucket; non-ended rows never validate closure dates. */
function voteRecentlyClosedSortKey(vote: Vote, nowMs: number) {
  const status = normalizePollStatus(vote.status);
  if (status === PollStatus.ENDED) {
    const closure = voteActualClosureMs(vote, nowMs);
    if (closure !== null) return { bucket: 0, time: closure };
    return { bucket: 1, time: parseVoteSortTime(vote.creation_time) };
  }
  if (status === PollStatus.ACTIVE) {
    const deadline = parseVoteSortTime(vote.end_time);
    if (deadline !== null) return { bucket: 2, time: deadline };
  }
  return { bucket: 3, time: parseVoteSortTime(vote.creation_time) };
}

/** Compare prepared keys with unknown creation times last, without parsing inside the sort loop. */
function compareVoteRecentlyClosedKeys(a: ReturnType<typeof voteRecentlyClosedSortKey>, b: ReturnType<typeof voteRecentlyClosedSortKey>): number {
  if (a.bucket !== b.bucket) return a.bucket - b.bucket;
  if (a.time === b.time) return 0;
  if (a.time === null) return 1;
  if (b.time === null) return -1;
  return a.bucket === 2 ? a.time - b.time : b.time - a.time;
}

/**
 * A vote's trusted actual closure time (#6939): a parseable `early_end_time`, otherwise an `end_time` at or before
 * `nowMs`. A present but unparseable `early_end_time` returns null rather than falling back to the deadline the vote
 * never reached, and a future `end_time` (an administrative close) returns null rather than inventing a closure date.
 * Status is not checked here; callers only trust the result for ended votes.
 */
export function voteActualClosureMs(vote: Vote, nowMs: number): number | null {
  if (vote.early_end_time) return parseVoteClosureTime(vote.early_end_time);
  const endMs = parseVoteClosureTime(vote.end_time);
  return endMs !== null && endMs <= nowMs ? endMs : null;
}

/** Epoch ms of a trusted closure instant, or null; never infer midnight or a machine-local timezone. */
export function parseVoteClosureTime(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  // Date.parse normalizes impossible calendar dates (for example February 30); parseISO rejects them.
  if (!isValid(parseISO(value.toUpperCase()))) return null;
  return parseVoteSortTime(value);
}

/** `creation_time` order with a missing or unparseable value last in either direction. */
function compareVotesByCreationTime(a: Vote, b: Vote, newestFirst: boolean): number {
  const createdA = parseVoteSortTime(a.creation_time);
  const createdB = parseVoteSortTime(b.creation_time);
  if (createdA === createdB) return 0;
  if (createdA === null) return 1;
  if (createdB === null) return -1;
  return newestFirst ? createdB - createdA : createdA - createdB;
}

/** Epoch ms of an RFC3339 timestamp, or null when it is missing or unparseable. */
function parseVoteSortTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Voter-side results panel for a viewer without write access — the single copy of the rules the vote detail page
 * applies. A removed voter is `access_denied`; a settled, error-free, empty my-response is a viewer who was
 * never invited (`not_participant`), so a deep link to a closed vote can never route a stranger to final results. A failed
 * my-response call must not collapse into `not_participant` — callers render their error state for it instead.
 * @param vote - The loaded vote, or null while loading
 * @param myResponse - The viewer's vote_response row (null when absent or not loaded yet)
 * @param myResponseLoading - Whether the my-response request is still in flight
 * @param myResponseError - Whether the last my-response request failed (non-404)
 * @param listResponseStatus - `response_status` decorated on the list row the caller opened from, if any (wins over the vote's own)
 */
export function resolveVoterResultsState(
  vote: Vote | null,
  myResponse: MyVoteResponse | null,
  myResponseLoading: boolean,
  myResponseError: boolean,
  listResponseStatus?: VoteResponseStatus
): VoterResultsState {
  if (!vote) return 'not_voted';
  if (myResponse?.voter_removed) return 'access_denied';
  if (!myResponseLoading && !myResponseError && !myResponse) return 'not_participant';
  const decoratedResponseStatus = listResponseStatus ?? vote.response_status;
  const submitted = myResponse?.vote_status === IndexedVoteResponseStatus.RESPONDED || decoratedResponseStatus === VoteResponseStatus.RESPONDED;
  if (normalizePollStatus(vote.status) === PollStatus.ENDED) return 'closed';
  if (submitted) return 'submitted';
  return 'not_voted';
}

/**
 * Whether a viewer without write access may request a vote's results: only after it ended, and only with a settled,
 * successful my-response row for this same vote that wasn't removed. Every input is checked against `voteId` so a stale
 * vote or response from the previously opened vote can never authorize the next vote's request.
 * @param voteId - The vote the caller is about to fetch results for
 * @param vote - The loaded vote
 * @param myResponse - The viewer's vote_response row
 * @param myResponseLoading - Whether the my-response request is still in flight
 * @param myResponseError - Whether the last my-response request failed (non-404)
 */
export function canVoterFetchVoteResults(
  voteId: string,
  vote: Vote | null,
  myResponse: MyVoteResponse | null,
  myResponseLoading: boolean,
  myResponseError: boolean
): boolean {
  return (
    vote?.uid === voteId &&
    normalizePollStatus(vote.status) === PollStatus.ENDED &&
    myResponse?.vote_uid === voteId &&
    !myResponse.voter_removed &&
    !myResponseLoading &&
    !myResponseError
  );
}

/**
 * Visibility explanation for the vote detail header's ballot privacy badge tooltip — describes who sees what today
 * (managers see live totals and comments on a named vote, and participation only on a pseudo-anonymous one until close;
 * voters see their own response, and totals and comments only after close), never a new rule. The badge itself labels
 * ballot privacy, so the tooltip does not repeat that label.
 * @param audience - `creator` for a project or committee writer, `voter` for everyone else
 * @param pseudoAnonymous - The vote's `pseudo_anonymity` setting; missing metadata never promises access to individual ballots
 * @param isClosed - Whether the vote has ended. A draft is not closed.
 * @param ballotsAvailable - Whether the vote is open or ended, so managers can use the Voters tab now
 * @param resultsHeld - Whether totals and comments are still withheld after the vote ends
 */
export function getVoteVisibilityRules(
  audience: 'voter' | 'creator',
  pseudoAnonymous: boolean | null | undefined,
  isClosed: boolean,
  ballotsAvailable = true,
  resultsHeld = false
): string[] {
  const rules: string[] = [];
  if (isClosed && resultsHeld) {
    rules.push('Voting has closed. Totals and comments will appear once they are finalized.');
  } else if (audience === 'creator') {
    rules.push(isClosed ? 'As a manager, you can see the final totals and comments.' : creatorOpenVisibilityRule(pseudoAnonymous));
    rules.push(
      isClosed ? 'Invited voters now see the final totals and comments, without commenter names.' : 'Voters see only their own response until the vote closes.'
    );
  } else if (isClosed) {
    rules.push(
      pseudoAnonymous === false
        ? 'Invited voters see the final totals and comments. Only vote managers see who wrote each comment.'
        : 'Invited voters see the final totals and comments. Comments are shown without names, including for vote managers.'
    );
  } else {
    rules.push('You see only your own response. Totals and comments stay hidden until the vote closes.');
  }
  // Only explicitly named votes permit individual ballots; missing privacy metadata fails closed.
  if (pseudoAnonymous !== false) {
    rules.push('No one sees how another voter voted on this page.');
  } else if (audience === 'creator') {
    rules.push(
      ballotsAvailable
        ? "You can see each voter's ballot on the Voters tab. Voters can't see each other's ballots."
        : "Once voting opens, you can see each voter's ballot on the Voters tab. Voters can't see each other's ballots."
    );
  } else {
    rules.push("Vote managers can see each voter's ballot. Other voters can't see yours.");
  }
  return rules;
}

/** A manager's view of an open vote: live totals on a named vote; participation only on any other (#3916), where totals are held until close. */
function creatorOpenVisibilityRule(pseudoAnonymous: boolean | null | undefined): string {
  if (pseudoAnonymous !== false) return 'As a manager, you can follow who has responded. Totals and comments appear when the vote closes.';
  return 'As a manager, you can follow live totals and comments until the vote closes.';
}

/** Splits a Voters tab choice key (`<question_id>:<choice_id>`) at its first colon; null when malformed. */
function parseVoteVoterChoiceKey(choiceKey: string): { questionId: string; choiceId: string } | null {
  const separator = choiceKey.indexOf(':');
  if (separator <= 0 || separator === choiceKey.length - 1) return null;
  return { questionId: choiceKey.slice(0, separator), choiceId: choiceKey.slice(separator + 1) };
}

/** The voter's choices for one answer, in display order: ranked preferences for a ranked vote, selections otherwise. */
function answerChoices(vote: Pick<Vote, 'poll_type'>, answer: PollAnswer): UserChoice[] {
  return isRankedPollType(vote.poll_type) ? rankedAnswerChoices(answer) : (answer.user_choice ?? []);
}

/** The vote's questions, falling back to the voter's answers when the vote detail carries none. */
function voteVoterQuestions(vote: Pick<Vote, 'poll_questions'>, voter: Pick<VoteVoter, 'poll_answers'>): PollQuestion[] {
  if (vote.poll_questions?.length) return vote.poll_questions;
  return (voter.poll_answers ?? []).map((answer) => ({ question_id: answer.question_id, prompt: answer.prompt, type: answer.type, choices: [] }));
}

/**
 * Participation status of an invited voter (#3914)
 * @description The voter list endpoint derives the status (#3911); an unrecognized value reads as not voted, so a
 * row never claims a ballot the list can't show.
 */
export function getVoteVoterStatus(voter: Pick<VoteVoter, 'status'>): VoteVoterStatus {
  return Object.values(VoteVoterStatus).includes(voter.status) ? voter.status : VoteVoterStatus.NOT_VOTED;
}

/**
 * Builds the Choice cell of a Voters tab row (#3914): one summary per question, in question order
 * @description Choice text comes from the vote's questions when the choice still exists there, else from the ballot.
 * Single and multiple choice show up to two chips, ranked questions `<rank> <choice>` chips; the rest count as `+N`.
 * A voter who abstained or hasn't voted gets no summaries — the row shows their status instead.
 */
export function buildVoteVoterChoiceSummaries(vote: Pick<Vote, 'poll_type' | 'poll_questions'>, voter: VoteVoter): VoteVoterChoiceSummary[] {
  if (getVoteVoterStatus(voter) !== VoteVoterStatus.VOTED) return [];

  const ranked = isRankedPollType(vote.poll_type);
  const questions = voteVoterQuestions(vote, voter);
  const answersById = new Map((voter.poll_answers ?? []).map((answer) => [answer.question_id, answer]));

  return questions.map((question, index) => {
    const textById = new Map((question.choices ?? []).map((choice) => [choice.choice_id, choice.choice_text]));
    const answer = answersById.get(question.question_id);
    const choices = answer ? answerChoices(vote, answer) : [];
    const labels = choices.map((choice, position) => {
      const text = textById.get(choice.choice_id) ?? choice.choice_text;
      return ranked ? `${position + 1} ${text}` : text;
    });

    return {
      questionId: question.question_id,
      ...(questions.length > 1 && { questionLabel: `Q${index + 1}` }),
      ranked,
      chips: labels.slice(0, VOTE_VOTER_MAX_CHOICE_CHIPS),
      overflow: Math.max(labels.length - VOTE_VOTER_MAX_CHOICE_CHIPS, 0),
    };
  });
}

/**
 * Builds the Voters tab's Choice filter options (#3914) from the vote's questions
 * @description Keys are `<question_id>:<choice_id>`. Generic labels are the choice text, prefixed `Q<n>: ` when the
 * vote has several questions; ranked questions filter on the voter's first choice and read `First choice: <choice>`.
 */
export function buildVoteVoterChoiceFilterOptions(vote: Pick<Vote, 'poll_type' | 'poll_questions'>): VoteVoterChoiceFilterOption[] {
  const questions = vote.poll_questions ?? [];
  const ranked = isRankedPollType(vote.poll_type);

  return questions.flatMap((question, index) => {
    const prefix = questions.length > 1 ? `Q${index + 1}: ` : '';
    return (question.choices ?? []).map((choice) => ({
      label: `${prefix}${ranked ? 'First choice: ' : ''}${choice.choice_text}`,
      value: `${question.question_id}:${choice.choice_id}`,
    }));
  });
}

/**
 * Whether a voter's current ballot matches a Voters tab choice key (#3914)
 * @description Generic questions match any selected choice; ranked questions match the voter's rank-1 choice — the
 * same count the results' Rank 1 count link shows. Only voted ballots match; a malformed key matches no one.
 */
export function matchesVoteVoterChoice(voter: VoteVoter, choiceKey: string, vote: Pick<Vote, 'poll_type'>): boolean {
  const key = parseVoteVoterChoiceKey(choiceKey);
  if (!key || getVoteVoterStatus(voter) !== VoteVoterStatus.VOTED) return false;

  const answer = voter.poll_answers?.find((candidate) => candidate.question_id === key.questionId);
  if (!answer) return false;
  if (isRankedPollType(vote.poll_type)) return rankedAnswerChoices(answer)[0]?.choice_id === key.choiceId;
  return (answer.user_choice ?? []).some((choice) => choice.choice_id === key.choiceId);
}

/**
 * Maps a voter from GET /api/votes/:uid/voters to its Voters tab row (#3914)
 * @description Role is the voting eligibility (`user_voting_status`), which decides who may vote; the committee role is
 * secondary text. The not-voted label follows the vote: "Did not vote" once it has ended, "Not voted yet" otherwise.
 */
export function buildVoteVoterRowView(vote: Pick<Vote, 'status' | 'poll_type' | 'poll_questions'>, voter: VoteVoter): VoteVoterRowView {
  const status = getVoteVoterStatus(voter);
  const isClosed = normalizePollStatus(vote.status) === PollStatus.ENDED;
  const notVotedLabel = isClosed ? VOTE_VOTER_NOT_VOTED_LABELS.closed : VOTE_VOTER_NOT_VOTED_LABELS.active;
  const statusLabel = status === VoteVoterStatus.NOT_VOTED ? notVotedLabel : VOTE_VOTER_STATUS_FILTER_LABELS[status];

  return {
    uid: voter.uid,
    displayName: voter.user_name?.trim() || voter.username?.trim() || voter.user_email?.trim() || 'Unknown voter',
    organization: voter.user_org_name || undefined,
    role: voter.user_voting_status || undefined,
    committeeRole: voter.user_role || undefined,
    status,
    statusLabel,
    choiceSummaries: buildVoteVoterChoiceSummaries(vote, voter),
    submittedAt: status === VoteVoterStatus.NOT_VOTED ? undefined : voter.submitted_at,
    hasBallot: status !== VoteVoterStatus.NOT_VOTED,
    voter,
  };
}

/**
 * Orders Voters tab rows for display (#3914)
 * @description While the vote is open, voters who haven't voted come first so a manager sees who to remind. Otherwise
 * rows follow the first question's choice order (a ranked vote's first choice), then abstentions, then non-voters.
 * Ties break on name. Returns a new array.
 */
export function sortVoteVotersForDisplay(rows: readonly VoteVoterRowView[], vote: Pick<Vote, 'status' | 'poll_type' | 'poll_questions'>): VoteVoterRowView[] {
  const byName = (a: VoteVoterRowView, b: VoteVoterRowView): number => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });

  if (normalizePollStatus(vote.status) === PollStatus.ACTIVE) {
    const notVotedFirst = (row: VoteVoterRowView): number => (row.status === VoteVoterStatus.NOT_VOTED ? 0 : 1);
    return [...rows].sort((a, b) => notVotedFirst(a) - notVotedFirst(b) || byName(a, b));
  }

  const firstQuestion = vote.poll_questions?.[0];
  const choiceOrder = new Map((firstQuestion?.choices ?? []).map((choice, index) => [choice.choice_id, index]));
  const unknownChoice = choiceOrder.size;
  const rank = (row: VoteVoterRowView): number => {
    if (row.status === VoteVoterStatus.ABSTAINED) return unknownChoice + 1;
    if (row.status === VoteVoterStatus.NOT_VOTED) return unknownChoice + 2;
    const answer = firstQuestion ? row.voter.poll_answers?.find((candidate) => candidate.question_id === firstQuestion.question_id) : undefined;
    const first = answer ? answerChoices(vote, answer)[0] : undefined;
    return first ? (choiceOrder.get(first.choice_id) ?? unknownChoice) : unknownChoice;
  };

  return [...rows].sort((a, b) => rank(a) - rank(b) || byName(a, b));
}

/**
 * Maps a participation-only voter from GET /api/votes/:uid/voters to its Voters tab row on a pseudo-anonymous vote (#3916)
 * @description Same Role and committee-role columns as {@link buildVoteVoterRowView}, with only a Responded / Not responded status.
 */
export function buildVoteParticipationRowView(voter: VoteParticipationVoter): VoteParticipationVoterRowView {
  return {
    displayName: voter.user_name?.trim() || 'Unknown voter',
    organization: voter.user_org_name || undefined,
    role: voter.user_voting_status || undefined,
    committeeRole: voter.user_role || undefined,
    status: voter.status,
    statusLabel: VOTE_PARTICIPATION_STATUS_FILTER_LABELS[voter.status],
  };
}

/** Counts participation-only Voters tab rows per status pill (#3916); `all` is every row. */
export function countVoteParticipationByStatus(rows: readonly Pick<VoteParticipationVoterRowView, 'status'>[]): VoteParticipationStatusCounts {
  const counts: VoteParticipationStatusCounts = { all: rows.length, responded: 0, pending: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

/** Counts Voters tab rows per status pill (#3914); `all` is every row. */
export function countVoteVotersByStatus(rows: readonly Pick<VoteVoterRowView, 'status'>[]): VoteVoterStatusCounts {
  const counts: VoteVoterStatusCounts = { all: rows.length, [VoteVoterStatus.VOTED]: 0, [VoteVoterStatus.ABSTAINED]: 0, [VoteVoterStatus.NOT_VOTED]: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

/**
 * Builds the read-only ballot dialog's questions for one voter (#3914)
 * @description Generic questions list every choice with its selected state (single choice radio-style, the rest
 * checkbox-style); ranked questions list the voter's preferences in order, then the choices they left unranked.
 * Selected choices missing from the vote's questions are still shown, so a renamed or removed choice never hides part
 * of the ballot.
 */
export function buildVoteBallotQuestions(vote: Pick<Vote, 'poll_type' | 'poll_questions'>, voter: Pick<VoteVoter, 'poll_answers'>): VoteBallotQuestionView[] {
  const ranked = isRankedPollType(vote.poll_type);
  const answersById = new Map((voter.poll_answers ?? []).map((answer) => [answer.question_id, answer]));

  return voteVoterQuestions(vote, voter).map((question, index) => {
    const answer = answersById.get(question.question_id);
    const picked = answer ? answerChoices(vote, answer) : [];
    const pickedIds = new Set(picked.map((choice) => choice.choice_id));
    const questionChoices = question.choices ?? [];
    const textById = new Map(questionChoices.map((choice) => [choice.choice_id, choice.choice_text]));
    const orphaned = picked.filter((choice) => !textById.has(choice.choice_id));
    const allChoices = [...questionChoices, ...orphaned];

    return {
      questionId: question.question_id,
      number: index + 1,
      prompt: question.prompt || answer?.prompt || '',
      ranked,
      multiple: (answer?.type ?? question.type) === 'multiple_choice',
      choices: ranked ? [] : allChoices.map((choice) => ({ choiceId: choice.choice_id, text: choice.choice_text, selected: pickedIds.has(choice.choice_id) })),
      rankedChoices: ranked
        ? picked.map((choice, position) => ({
            choiceId: choice.choice_id,
            text: textById.get(choice.choice_id) ?? choice.choice_text,
            selected: true,
            rank: position + 1,
          }))
        : [],
      unrankedChoices: ranked
        ? questionChoices
            .filter((choice) => !pickedIds.has(choice.choice_id))
            .map((choice) => ({ choiceId: choice.choice_id, text: choice.choice_text, selected: false }))
        : [],
    };
  });
}

/**
 * Turns the caller's current ballot into cast-drawer form values (#4331)
 * @description Single choice keeps the first selected choice, multiple choice every selected choice; ranked questions
 * keep only the voter's recorded preferences in rank order. Unranked choices stay unranked when Review opens.
 * Recorded choice ids are preserved even when current question metadata no longer declares them; unanswered questions are omitted.
 */
export function mapMyBallotToCastForm(vote: Pick<Vote, 'poll_type' | 'poll_questions'>, ballot: MyVoteBallot): VoteCastFormPrefill {
  const ranked = isRankedPollType(vote.poll_type);
  const answersById = new Map(ballot.poll_answers.map((answer) => [answer.question_id, answer]));
  const answers: Record<string, string | string[]> = {};

  for (const question of vote.poll_questions ?? []) {
    const answer = answersById.get(question.question_id);
    if (!answer) continue;
    const picked = answerChoices(vote, answer).map((choice) => choice.choice_id);

    if (ranked || question.type === 'multiple_choice') {
      answers[question.question_id] = picked;
    } else if (picked.length) {
      answers[question.question_id] = picked[0];
    }
  }

  const comments: Record<string, string> = {};
  for (const response of ballot.comment_responses) {
    comments[response.prompt_id] = response.comment_text;
  }

  return { answers, abstain: ballot.abstained, comments };
}

/**
 * Builds the relative path to a vote's chrome-less presenter view (`VotePresenterComponent`, `/votes/:id/present`).
 * @param voteUid - The vote uid
 * @returns The relative presenter path, e.g. `/votes/abc123/present`
 */
export function votePresenterPath(voteUid: string): string {
  return `${votePermalinkPath(voteUid)}/present`;
}

/**
 * Truncates a vote title for the presenter view and the copy-slide PNG (#4142, #4145).
 * @description Cuts at the last whole word within the cap and appends an ellipsis; a single word longer than the cap is hard-cut
 * (never splitting a surrogate pair) so the result still fits. Titles within the cap are returned untouched.
 * @param title - Full vote title
 * @param max - Character cap, defaults to VOTE_PRESENTER_TITLE_MAX_CHARS
 */
export function truncateVoteTitle(title: string, max: number = VOTE_PRESENTER_TITLE_MAX_CHARS): string {
  const trimmed = title.trim();
  if (trimmed.length <= max) {
    return trimmed;
  }

  const head = truncateToUtf16Units(trimmed, max - 1);
  const lastSpace = head.lastIndexOf(' ');
  const wordSafe = lastSpace > 0 && trimmed.charAt(head.length) !== ' ' ? head.slice(0, lastSpace) : head;
  return `${wordSafe.trimEnd()}…`;
}

/**
 * One recap line per question for the vote link thank-you screen. Ranked ballots read in rank order
 * ("1. Alice, 2. Bob"); an abstention has no per-question answers, so it returns no lines.
 */
export function buildVoteAnswerSummary(questions: PollQuestion[], submission: VoteBallotSubmission): VoteAnswerSummaryLine[] {
  if (submission.abstain) return [];
  return questions.map((question) => {
    const textById = new Map(question.choices.map((choice) => [choice.choice_id, choice.choice_text]));
    const answer = submission.userVoteContent?.find((entry) => entry.question_id === question.question_id);
    const ranked = [...(answer?.ranked_choices ?? [])].sort((a, b) => a.choice_rank - b.choice_rank);
    const text =
      ranked.length > 0
        ? ranked.map((choice, index) => `${index + 1}. ${textById.get(choice.choice_id) ?? choice.choice_id}`).join(', ')
        : (answer?.choice_ids ?? []).map((id) => textById.get(id) ?? id).join(', ');
    return { question_id: question.question_id, prompt: question.prompt, answer: text };
  });
}

/**
 * Builds the summary outcome heading and detail, with legacy toast presentation hints (#4689, #4830).
 * @description Never presents an incomplete distribution as a clean success: an uncertain outcome warns that retrying may send
 * duplicates, nothing sent is reported as such, and a partial send names every known count.
 * @param result - Outcome counts in voters; the dialog derives these from per-voter results, not the API's unique-address counters.
 */
export function buildVoteSummarySendNotice(result: SendVoteSummaryResponse): VoteSummarySendNotice {
  const { recipient_count: sent, failed_count: failed, skipped_count: skipped, uncertain_count: uncertain } = result;

  const counts = [`sent to ${sent} voter(s)`];
  if (skipped > 0) counts.push(`${skipped} skipped (no email address)`);
  if (failed > 0) counts.push(`${failed} failed`);
  if (uncertain > 0) counts.push(`${uncertain} unconfirmed`);
  const countsText = `${counts[0].charAt(0).toUpperCase()}${counts[0].slice(1)}${counts.length > 1 ? `; ${counts.slice(1).join('; ')}` : ''}.`;

  if (uncertain > 0) {
    return {
      severity: 'warn',
      summary: 'Summary delivery unconfirmed',
      detail: `${countsText} Unconfirmed summaries may already have been delivered, so retrying may send duplicate summaries. Check with voters before retrying.`,
      life: VOTE_SUMMARY_NOTICE_LIFE_MS,
    };
  }

  if (sent === 0) {
    const reasons: string[] = [];
    if (skipped > 0) reasons.push(`${skipped} invited voter(s) have no email address`);
    if (failed > 0) reasons.push(`${failed} voter(s) not sent`);
    return {
      severity: 'info',
      summary: 'No summaries sent',
      detail: reasons.length > 0 ? `No summaries were sent: ${reasons.join('; ')}.` : 'No summaries were sent because no invited voters have an email address.',
      life: VOTE_SUMMARY_NOTICE_LIFE_MS,
    };
  }

  if (failed > 0 || skipped > 0) {
    return {
      severity: 'warn',
      summary: 'Summary partially sent',
      detail: `${countsText} Not every invited voter received the summary.`,
      life: VOTE_SUMMARY_NOTICE_LIFE_MS,
    };
  }

  return { severity: 'success', summary: 'Summary sent', detail: `Summary sent to ${sent} voter(s).` };
}

/**
 * Splits vote summary recipients by whether they can be emailed (#4830).
 * @description Shared by the recipient preview and the send so both agree on who is skipped and how many emails go out.
 * Addresses are compared lower-cased; input order is preserved.
 * @param recipients - Identity-only summary recipients for one vote
 */
export function partitionVoteSummaryRecipients(recipients: VoteSummaryRecipient[]): VoteSummaryRecipientPartition {
  const ready = recipients.filter((recipient) => !!recipient.user_email);
  const missingEmail = recipients.filter((recipient) => !recipient.user_email);

  const votersPerEmail = new Map<string, number>();
  const uniqueEmailRecipients: VoteSummaryRecipient[] = [];
  for (const recipient of ready) {
    const key = (recipient.user_email as string).toLowerCase();
    const seen = votersPerEmail.get(key) ?? 0;
    if (seen === 0) uniqueEmailRecipients.push(recipient);
    votersPerEmail.set(key, seen + 1);
  }

  const sharedEmailVoterCount = ready.filter((recipient) => (votersPerEmail.get((recipient.user_email as string).toLowerCase()) ?? 0) > 1).length;

  return { ready, missingEmail, uniqueEmailRecipients, sharedEmailVoterCount };
}
