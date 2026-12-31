// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MS_IN_DAY } from '../constants/meeting.constants';
import { VOTE_DEADLINE_SOON_DAYS, VOTE_NEXT_STEP_KIND, VOTE_RESULTS_READY_DAYS } from '../constants/vote.constants';
import { PollStatus, VoteResponseStatus, VoteRowParticipationState } from '../enums/poll.enum';
import type {
  Vote,
  VoteAwaitingVotesSummary,
  VoteManagerNextStepInput,
  VoteMeNextStepInput,
  VoteNextStep,
  VoteRecentlyClosedSummary,
  VoteSummaryAttention,
  VoteTurnoutTotals,
} from '../interfaces/poll.interface';
import { normalizePollStatus } from './poll.utils';
import { computeParticipationPercent, computeVoteRowParticipation } from './vote-participation.utils';
import { getVoteQuorumProgress } from './vote-quorum.utils';

// Node-safe (no Angular or date-fns): the BFF's votes summary collects with these rules and the browser's next-step banner reads them,
// so the banner names the same votes the rows mark as closing soon (#6223).

/**
 * Collects the next-step banner's facts from a drained, group-scoped vote set (#6223)
 * @description Only open votes count. A closing-soon candidate has a parseable deadline after `nowMs` and less than
 * `VOTE_DEADLINE_SOON_DAYS` after it, the rows' amber rule (reminders are rejected once the deadline passes), known counts against a positive electorate
 * (`computeVoteRowParticipation` PROGRESS, so a missing count is never read as 0) and fewer responses than invited voters. Every voting
 * type qualifies. Turnout sums the same known counts over every open vote; the next close time is the earliest future deadline. An open vote
 * in the same window whose counts are unknown (counting, unavailable or count only) is tallied, so the banner never calls it all quiet.
 * @param votes - Index rows of the summary's scope
 * @param nowMs - Evaluation instant in epoch ms; capture it once per pass
 */
export function collectVoteSummaryAttention<T extends Vote>(votes: readonly T[], nowMs: number): VoteSummaryAttention<T> {
  const windowEndMs = nowMs + VOTE_DEADLINE_SOON_DAYS * MS_IN_DAY;
  const closingSoonCandidates: T[] = [];
  let closingSoonUnknownCounts = 0;
  const openTurnout: VoteTurnoutTotals = { responses: 0, invited: 0 };
  let nextCloseMs = Infinity;
  let nextCloseTime: string | null = null;

  for (const vote of votes) {
    if (normalizePollStatus(vote.status) !== PollStatus.ACTIVE) continue;
    const endMs = Date.parse(vote.end_time);
    const upcoming = Number.isFinite(endMs) && endMs > nowMs;
    if (upcoming && endMs < nextCloseMs) {
      nextCloseMs = endMs;
      nextCloseTime = vote.end_time;
    }

    const inWindow = upcoming && endMs < windowEndMs;
    const { state, responses, invited } = computeVoteRowParticipation(vote);
    if (state !== VoteRowParticipationState.PROGRESS || responses === null || invited === null) {
      if (inWindow && UNKNOWN_COUNT_STATES.has(state)) closingSoonUnknownCounts += 1;
      continue;
    }
    openTurnout.responses += responses;
    openTurnout.invited += invited;
    if (inWindow && responses < invited) closingSoonCandidates.push(vote);
  }

  closingSoonCandidates.sort(compareByDeadline);
  return { closingSoonCandidates, closingSoonUnknownCounts, openTurnout, nextCloseTime };
}

/**
 * Maps a closing-soon candidate to its `GET /api/votes/summary` entry (#6223), or null when its counts are unknown
 * @description `votes_needed_for_quorum` is set only while a Majority vote with a quorum is below it (`getVoteQuorumProgress`).
 */
export function toVoteAwaitingVotesSummary(vote: Vote, nowMs: number): VoteAwaitingVotesSummary | null {
  const { state, responses, invited } = computeVoteRowParticipation(vote);
  if (state !== VoteRowParticipationState.PROGRESS || responses === null || invited === null) return null;
  const quorum = getVoteQuorumProgress(vote, nowMs);
  return {
    uid: vote.uid,
    name: vote.name,
    end_time: vote.end_time,
    ...(vote.end_time_timezone && { end_time_timezone: vote.end_time_timezone }),
    responses,
    invited,
    not_responded: Math.max(0, invited - responses),
    votes_needed_for_quorum: quorum && !quorum.met ? quorum.votersNeeded : null,
  };
}

/**
 * The manager banner's state (#6223, #7445): the first of closing soon, drafts, results ready and all quiet that applies, or null
 * @description While a vote in the window is one the caller cannot manage (`closing_soon_unmanaged`), nothing after closing soon is shown.
 * Drafts need `includeDrafts`, the Drafts tab's own gate. Results are the summary's recent closes merged with `closedHere` (the summary's
 * entry wins), kept while they closed less than `VOTE_RESULTS_READY_DAYS` before `nowMs`. Neither needs an open vote; all quiet does.
 * Votes in `openedVoteUids` are never drafts. A server older than #7445 sends neither list during a rollout, which reads as empty.
 * Deadlines in `extendedEndTimes` replace the summary's, so a vote extended beyond the window leaves the banner before
 * the index catches up; votes in `closedVoteUids` leave it at once, and a closed vote the summary still lists leaves the all-quiet count
 * and turnout too. Entries whose deadline has passed are dropped too. All quiet is never claimed while a vote in the window has unknown
 * counts, and its next close time is left out while it is the stale deadline of a vote extended or closed here: a listed entry's, or one of
 * `unconfirmedClosedDeadlines` (closes the index has not confirmed yet). A closed vote the summary does not list may still be in its open
 * count until the index catches up: nothing says whether it already left.
 */
export function buildVoteManagerNextStep({
  summary,
  nowMs,
  extendedEndTimes,
  closedVoteUids,
  unconfirmedClosedDeadlines,
  includeDrafts = false,
  closedHere = [],
  openedVoteUids,
}: VoteManagerNextStepInput): VoteNextStep | null {
  const windowEndMs = nowMs + VOTE_DEADLINE_SOON_DAYS * MS_IN_DAY;
  const closedListed = summary.closing_soon_awaiting_votes.filter((entry) => closedVoteUids.has(entry.uid));
  const votes = summary.closing_soon_awaiting_votes
    .filter((entry) => !closedVoteUids.has(entry.uid))
    .map((entry) => {
      const extended = extendedEndTimes.get(entry.uid);
      return extended && extended !== entry.end_time ? { ...entry, end_time: extended } : entry;
    })
    .filter((entry) => {
      const endMs = Date.parse(entry.end_time);
      return Number.isFinite(endMs) && endMs > nowMs && endMs < windowEndMs;
    })
    .sort(compareByDeadline);

  if (votes.length > 0) {
    const turnout = votes.reduce((sum, vote) => ({ responses: sum.responses + vote.responses, invited: sum.invited + vote.invited }), {
      responses: 0,
      invited: 0,
    });
    const notResponded = votes.reduce((sum, vote) => sum + vote.not_responded, 0);
    return { kind: VOTE_NEXT_STEP_KIND.CLOSING_SOON, votes, turnout, notResponded };
  }

  if (summary.closing_soon_unmanaged > 0) return null;
  const drafts = includeDrafts ? (summary.draft_votes ?? []).filter((draft) => !openedVoteUids?.has(draft.uid)) : [];
  if (drafts.length > 0) return { kind: VOTE_NEXT_STEP_KIND.DRAFTS, count: drafts.length, oldest: drafts[0] };
  const results = mergeRecentlyClosed(summary.recently_closed_votes ?? [], closedHere, nowMs);
  if (results.length > 0) return { kind: VOTE_NEXT_STEP_KIND.RESULTS_READY, votes: results };

  const openCount = summary.active_votes - closedListed.length;
  if (openCount <= 0 || summary.closing_soon_unknown_counts > 0) return null;
  // The summary's next close may be the old deadline of a vote extended or closed here, which the index has not caught up with yet.
  const staleDeadline =
    unconfirmedClosedDeadlines.includes(summary.next_close_time ?? '') ||
    summary.closing_soon_awaiting_votes.some(
      (entry) => entry.end_time === summary.next_close_time && (closedVoteUids.has(entry.uid) || extendedEndTimes.has(entry.uid))
    );
  // A listed entry is still counted open by the summary, so its known counts are still in the turnout.
  const turnout = closedListed.reduce(
    (sum, entry) => ({ responses: Math.max(0, sum.responses - entry.responses), invited: Math.max(0, sum.invited - entry.invited) }),
    summary.open_turnout
  );
  const nextCloseMs = Date.parse(summary.next_close_time ?? '');
  return {
    kind: VOTE_NEXT_STEP_KIND.ALL_QUIET,
    openCount,
    turnout,
    nextCloseTime: !staleDeadline && Number.isFinite(nextCloseMs) && nextCloseMs > nowMs ? summary.next_close_time : null,
  };
}

/**
 * The Me lens banner's state (#6223)
 * @description Pending while any vote needs the viewer's ballot, naming the one with the earliest parseable deadline. Caught up only when
 * every open vote is confirmed RESPONDED, the rule of the caught-up empty state; an unknown response shows no banner.
 */
export function buildVoteMeNextStep({ needsVote, openVotes, openCount }: VoteMeNextStepInput): VoteNextStep | null {
  if (needsVote.length > 0) {
    const nextVote = needsVote.filter((vote) => Number.isFinite(Date.parse(vote.end_time))).sort(compareByDeadline)[0] ?? null;
    return { kind: VOTE_NEXT_STEP_KIND.ME_PENDING, needsVote: needsVote.length, openCount, nextVote };
  }
  if (openVotes.every((vote) => vote.response_status === VoteResponseStatus.RESPONDED)) {
    return { kind: VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP, openCount };
  }
  return null;
}

/** Average turnout as a whole percent, rounded like the rows' participation (99% at most while anyone is missing) (#6223), or null with no invited voters. */
export function getVoteTurnoutPercent(totals: VoteTurnoutTotals): number | null {
  return totals.invited > 0 ? computeParticipationPercent(totals.responses, totals.invited) : null;
}

/** Participation states whose counts are not known yet, so the vote may still be missing voters. */
const UNKNOWN_COUNT_STATES: ReadonlySet<VoteRowParticipationState> = new Set([
  VoteRowParticipationState.COUNTING,
  VoteRowParticipationState.UNAVAILABLE,
  VoteRowParticipationState.COUNT_ONLY,
]);

/** Recent closes of the summary and of this page, one per uid with the summary's entry first, still in the results window, newest first. */
function mergeRecentlyClosed(
  listed: readonly VoteRecentlyClosedSummary[],
  closedHere: readonly VoteRecentlyClosedSummary[],
  nowMs: number
): VoteRecentlyClosedSummary[] {
  const windowStartMs = nowMs - VOTE_RESULTS_READY_DAYS * MS_IN_DAY;
  const byUid = new Map([...closedHere, ...listed].map((entry) => [entry.uid, entry]));
  return [...byUid.values()]
    .filter((entry) => Date.parse(entry.closed_at) > windowStartMs)
    .sort((a, b) => Date.parse(b.closed_at) - Date.parse(a.closed_at) || (a.uid < b.uid ? -1 : Number(a.uid > b.uid)));
}

/** Soonest deadline first, then uid, so equal deadlines keep a stable order. */
function compareByDeadline(a: Pick<Vote, 'uid' | 'end_time'>, b: Pick<Vote, 'uid' | 'end_time'>): number {
  return Date.parse(a.end_time) - Date.parse(b.end_time) || (a.uid < b.uid ? -1 : Number(a.uid > b.uid));
}
