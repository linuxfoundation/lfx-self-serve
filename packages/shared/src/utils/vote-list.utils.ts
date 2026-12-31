// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { formatInTimeZone } from 'date-fns-tz';

import { MS_IN_DAY, MS_IN_HOUR } from '../constants/meeting.constants';
import {
  VOTE_DEADLINE_CLOSED_TODAY_LABEL,
  VOTE_DEADLINE_CLOSING_NOW_LABEL,
  VOTE_DEADLINE_GROUP,
  VOTE_DEADLINE_SOON_DAYS,
  VOTE_DEADLINE_TONE,
  VOTE_DEADLINE_URGENT_HOURS,
  VOTE_LIST_BALLOT_CHANGEABLE_LABEL,
  VOTE_LIST_BALLOT_DATE_FORMAT,
  VOTE_LIST_DEADLINE_DATE_FORMAT,
  VOTE_LIST_GROUP_LABELS,
  VOTE_LIST_NEW_WINDOW_HOURS,
  VOTE_LIST_NOT_SENT_LABEL,
  VOTE_LIST_OPEN_VOTED_LABEL,
  VOTE_LIST_OUTCOME_STATE,
  VOTE_LIST_RESULTS_PENDING_LABEL,
  VOTE_LIST_ROW_ACTION,
  VOTE_LIST_QUORUM_MET_LABEL,
  VOTE_LIST_QUORUM_TONE,
  VOTE_LIST_ROW_MIDDLE_KIND,
  VOTE_LIST_WAITING_LABEL,
  VOTE_LIST_YOU_DIDNT_VOTE_SUFFIX,
  VOTE_LIST_YOU_VOTED_LABEL,
  VOTE_LIST_YOU_VOTED_SUFFIX,
  VOTE_RESULTS_READY_DAYS,
  VOTE_STATUS_GROUP,
  VOTES_STATS_WINDOW_DAYS,
} from '../constants/vote.constants';
import { PollStatus, VoteResponseStatus, VoteRowParticipationState, VoteSort } from '../enums/poll.enum';
import type {
  Vote,
  VoteDeadlineGroupKey,
  VoteDeadlineLabel,
  VoteDraftSummary,
  VoteListGroup,
  VoteListGroupingContext,
  VoteListGroupKey,
  VoteListOutcomeEntry,
  VoteListRowActionContext,
  VoteListRowActionKind,
  VoteListRowMiddle,
  VoteListRowOutcome,
  VoteListRowQuorum,
  VoteQuorumProgress,
  VoteRecentlyClosedSummary,
  VoteRowParticipation,
  VoteSummaryFollowUps,
} from '../interfaces/poll.interface';
import { getStartOfNextDayInTimezone } from './date-time.utils';
import { normalizePollStatus } from './poll.utils';
import { getVoteQuorumProgress } from './vote-quorum.utils';
import { isVoteAwaitingMyBallot, isVoteBallotChangeable, isVoteBallotReviewable, voteActualClosureMs } from './vote.utils';

/**
 * Deadline group of a vote on the redesigned votes list (#6220), in the viewer's time zone.
 * @description Closes today when the deadline is before the viewer's next local midnight (an overdue vote that is still open included),
 * This week when it is within the rolling `VOTES_STATS_WINDOW_DAYS` window, otherwise Later. A missing or unparseable deadline is Later.
 */
export function getVoteDeadlineGroup(vote: Vote, nowMs: number, timeZone: string): VoteDeadlineGroupKey {
  return deadlineGroup(vote, nowMs, getStartOfNextDayInTimezone(nowMs, timeZone));
}

/**
 * Groups the rows of the redesigned votes list (#6220), or returns `null` for a flat list.
 * @description Flat for a non-blank search, any sort but Closing soonest, and the Closed and Drafts tabs. The Needs your vote and Open
 * tabs group by deadline. The All tab groups by status: Needs your vote, Open and Closed in the Me lens, or Open, Drafts and Closed for
 * managers. Every input vote lands in exactly one group, unknown statuses in Closed (All tab) or by deadline; groups keep the incoming
 * order, and empty ones are left out. Only the rows given are grouped, so on a server-paged list a group covers the loaded page.
 * Generic over the row type (#7101): each group holds the very row objects given, typed as given.
 */
export function groupVotesForList<T extends Vote>(votes: readonly T[], context: VoteListGroupingContext): VoteListGroup<T>[] | null {
  if (context.search.trim() || context.sort !== VoteSort.CLOSING_SOONEST || context.tab === 'ended' || context.tab === 'disabled') {
    return null;
  }

  if (context.tab === 'all') {
    const order: VoteListGroupKey[] = context.meLens
      ? [VOTE_STATUS_GROUP.NEEDS_VOTE, VOTE_STATUS_GROUP.OPEN, VOTE_STATUS_GROUP.CLOSED]
      : [VOTE_STATUS_GROUP.OPEN, VOTE_STATUS_GROUP.DRAFTS, VOTE_STATUS_GROUP.CLOSED];
    const groups = buildGroups(votes, order, (vote) => statusGroup(vote, context.meLens));
    return groups.map((group) => (context.meLens && group.key === VOTE_STATUS_GROUP.OPEN ? { ...group, label: openGroupLabel(group.votes) } : group));
  }

  const nextDayStartMs = getStartOfNextDayInTimezone(context.nowMs, context.timeZone);
  const order: VoteListGroupKey[] = [VOTE_DEADLINE_GROUP.CLOSES_TODAY, VOTE_DEADLINE_GROUP.THIS_WEEK, VOTE_DEADLINE_GROUP.LATER];
  return buildGroups(votes, order, (vote) => deadlineGroup(vote, context.nowMs, nextDayStartMs));
}

/**
 * Deadline label of a vote on the redesigned votes list (#6220), or `null` when it has none (drafts, unknown statuses, unparseable times).
 * @description Open: "Closing now" once the deadline has passed, "Closes in {n}h" (at least 1h) under `VOTE_DEADLINE_URGENT_HOURS`, else
 * "Closes in {n} day(s)"; urgent under a day, soon under `VOTE_DEADLINE_SOON_DAYS`, default otherwise. Closed, at the trusted closure time
 * of `voteActualClosureMs` (#6939), or no label when there is none: "Closed today" when it falls on the viewer's current local day in
 * `timeZone`, else "Closed {n} day(s) ago" (at least 1), in the past tone. Thresholds compare raw milliseconds; only the displayed number is
 * rounded.
 */
export function getVoteDeadlineLabel(vote: Vote, nowMs: number, timeZone: string): VoteDeadlineLabel | null {
  const status = normalizePollStatus(vote.status);

  if (status === PollStatus.ACTIVE) {
    const endMs = Date.parse(vote.end_time);
    if (!Number.isFinite(endMs)) return null;
    const remainingMs = endMs - nowMs;
    if (remainingMs <= 0) return { text: VOTE_DEADLINE_CLOSING_NOW_LABEL, tone: VOTE_DEADLINE_TONE.URGENT };
    if (remainingMs < VOTE_DEADLINE_URGENT_HOURS * MS_IN_HOUR) {
      return { text: `Closes in ${Math.max(1, Math.round(remainingMs / MS_IN_HOUR))}h`, tone: VOTE_DEADLINE_TONE.URGENT };
    }
    const tone = remainingMs < VOTE_DEADLINE_SOON_DAYS * MS_IN_DAY ? VOTE_DEADLINE_TONE.SOON : VOTE_DEADLINE_TONE.DEFAULT;
    return { text: `Closes in ${formatDays(Math.round(remainingMs / MS_IN_DAY))}`, tone };
  }

  if (status === PollStatus.ENDED) {
    const closedMs = voteActualClosureMs(vote, nowMs);
    if (closedMs === null) return null;
    if (closedMs >= nowMs || getStartOfNextDayInTimezone(closedMs, timeZone) === getStartOfNextDayInTimezone(nowMs, timeZone)) {
      return { text: VOTE_DEADLINE_CLOSED_TODAY_LABEL, tone: VOTE_DEADLINE_TONE.PAST };
    }
    return { text: `Closed ${formatDays(Math.max(1, Math.round((nowMs - closedMs) / MS_IN_DAY)))} ago`, tone: VOTE_DEADLINE_TONE.PAST };
  }

  return null;
}

/**
 * True when a vote reads as New on the redesigned votes list (#6220): it is open, still awaits the viewer's ballot, and was created in
 * the last `VOTE_LIST_NEW_WINDOW_HOURS`. A missing or unparseable `creation_time` is never New, and neither is a management row,
 * which carries no `response_status`.
 */
export function isVoteNew(vote: Vote, nowMs: number): boolean {
  if (!isVoteAwaitingMyBallot(vote)) return false;
  const createdMs = Date.parse(vote.creation_time ?? '');
  if (!Number.isFinite(createdMs)) return false;
  const ageMs = nowMs - createdMs;
  return ageMs >= 0 && ageMs < VOTE_LIST_NEW_WINDOW_HOURS * MS_IN_HOUR;
}

/**
 * Middle column of a redesigned votes-list row (#7101). It follows the lens, not write access: the Me lens shows the voter's own
 * state, the project and foundation lenses show turnout.
 * @description A draft reads "Not sent yet". In the Me lens an open vote awaiting the viewer's ballot reads "Waiting for your vote",
 * with "X of Y members have voted" when counts are known; one the viewer voted on reads "You voted" with the ballot date in
 * `timeZone` and, when the ballot is confirmed as changeable at `nowMs` (#7280), "you can change it". Otherwise known counts read "X of Y voted",
 * with a turnout bar only for a manager's open vote, and unknown counts fall back to the participation label (e.g. "Unavailable").
 * That bar carries quorum progress (#6781) only when `nowMs` is given and the viewer can manage this vote (`writer === true`) and
 * it is a Majority vote with a quorum: "N more for quorum" or "Quorum met", amber below quorum within `VOTE_DEADLINE_SOON_DAYS`,
 * green once met, and a marker at the quorum. Every other row has `quorum: null`, so the Me lens never shows quorum data.
 * @param participation - The row's `computeVoteRowParticipation` summary, which owns the count rules
 * @param ballotReadOnly - Suppress "you can change it" for read-only viewers, including Admin Mode impersonation
 * @param nowMs - Evaluation instant in epoch ms for the quorum's closing-soon rule and the ballot-change deadline; without it neither is shown
 */
export function getVoteListRowMiddle(
  vote: Vote,
  participation: VoteRowParticipation,
  meLens: boolean,
  timeZone: string,
  ballotReadOnly = false,
  nowMs?: number
): VoteListRowMiddle {
  const status = normalizePollStatus(vote.status);
  const plain = { secondary: null, percent: null, ariaLabel: null, quorum: null };
  if (status === PollStatus.DISABLED) {
    return { ...plain, kind: VOTE_LIST_ROW_MIDDLE_KIND.DRAFT, primary: VOTE_LIST_NOT_SENT_LABEL };
  }

  const counts = participation.state === VoteRowParticipationState.PROGRESS ? { responses: participation.responses, invited: participation.invited } : null;
  if (meLens && isVoteAwaitingMyBallot(vote)) {
    const secondary = counts ? `${counts.responses} of ${counts.invited} members have voted` : null;
    return { ...plain, kind: VOTE_LIST_ROW_MIDDLE_KIND.WAITING, primary: VOTE_LIST_WAITING_LABEL, secondary };
  }
  if (meLens && isVoteBallotReviewable(vote)) {
    return {
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.VOTED,
      primary: VOTE_LIST_YOU_VOTED_LABEL,
      secondary: votedSecondaryLine(vote, timeZone, ballotReadOnly, nowMs),
    };
  }

  if (counts) {
    const primary = `${counts.responses} of ${counts.invited} voted`;
    if (meLens || status !== PollStatus.ACTIVE) return { ...plain, kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT, primary };
    const progress = nowMs !== undefined && vote.writer === true ? getVoteQuorumProgress(vote, nowMs) : null;
    if (progress) {
      const quorum = getVoteListRowQuorum(progress);
      // A rounded turnout can reach the marker before the vote actually meets quorum (e.g. 2 of 3 at 67%).
      const percent = Math.min(100, (progress.responses / progress.invited) * 100);
      const ariaLabel = `${primary}. ${quorum.markerTitle}: ${quorum.label}`;
      return { kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT, primary, secondary: null, percent, ariaLabel, quorum };
    }
    const percent = participation.percent;
    const ariaLabel = `Turnout: ${primary}, ${percent}%`;
    return { ...plain, kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT, primary, percent, ariaLabel };
  }

  return { ...plain, kind: VOTE_LIST_ROW_MIDDLE_KIND.UNAVAILABLE, primary: participation.label, secondary: participation.secondaryLabel };
}

/**
 * Outcome of a closed redesigned votes-list row (#6221), shown in place of its middle column.
 * @description Set only for an ended vote whose entry is `final` (its tally, with no verdict pill: the entry's tag is not shown, #7338)
 * or `held` (the Results pending pill, no tally); a missing, `unavailable` or not-yet-loaded entry, or a `final` one with neither a
 * tally nor a suffix, keeps the middle column. Like the middle column it follows the lens: the Me lens appends
 * "you voted" or "you didn't vote" from the viewer's `response_status` (nothing when unknown), the project and foundation lenses append
 * "N% turnout" when the row's counts are known.
 * @param participation - The row's `computeVoteRowParticipation` summary, which owns the turnout percentage
 * @param entry - The vote's entry from `GET /api/votes/outcomes`, if loaded
 */
export function getVoteListRowOutcome(
  vote: Vote,
  participation: VoteRowParticipation,
  meLens: boolean,
  entry: VoteListOutcomeEntry | null | undefined
): VoteListRowOutcome | null {
  if (normalizePollStatus(vote.status) !== PollStatus.ENDED || !entry) return null;

  const suffix = outcomeSuffix(vote, participation, meLens);
  if (entry.state === VOTE_LIST_OUTCOME_STATE.HELD) return { pendingLabel: VOTE_LIST_RESULTS_PENDING_LABEL, line: suffix };
  if (entry.state !== VOTE_LIST_OUTCOME_STATE.FINAL) return null;

  const line = [entry.tally, suffix].filter((part): part is string => !!part).join(' · ');
  return line ? { pendingLabel: null, line } : null;
}

/**
 * Primary action button of a redesigned votes-list row (#7201).
 * @description Managers: a draft is Edit, an open vote View, anything else Results. Voters: a closed vote is Results; in the Me lens an
 * open vote awaiting the viewer's ballot is Vote (View for a read-only viewer, who can't cast it); a submitted ballot is Change vote when
 * `isVoteBallotChangeable` confirms it at the list clock (#7280), and Review when it is locked, unknown or read-only. Both open the
 * ballot drawer, which rechecks eligibility. Other open votes are View; a draft or unknown status has no action.
 */
export function getVoteListRowAction(vote: Vote, context: VoteListRowActionContext): VoteListRowActionKind {
  const status = normalizePollStatus(vote.status);
  if (context.manager) {
    if (status === PollStatus.DISABLED) return VOTE_LIST_ROW_ACTION.EDIT;
    if (status === PollStatus.ACTIVE) return VOTE_LIST_ROW_ACTION.VIEW;
    return VOTE_LIST_ROW_ACTION.RESULTS;
  }

  if (status === PollStatus.ENDED) return VOTE_LIST_ROW_ACTION.RESULTS;
  if (status !== PollStatus.ACTIVE) return VOTE_LIST_ROW_ACTION.NONE;
  if (context.meLens && isVoteAwaitingMyBallot(vote)) return context.ballotReadOnly ? VOTE_LIST_ROW_ACTION.VIEW : VOTE_LIST_ROW_ACTION.VOTE;
  if (context.meLens && isVoteBallotReviewable(vote)) {
    return !context.ballotReadOnly && isVoteBallotChangeable(vote, context.nowMs) ? VOTE_LIST_ROW_ACTION.CHANGE_VOTE : VOTE_LIST_ROW_ACTION.REVIEW;
  }
  return VOTE_LIST_ROW_ACTION.VIEW;
}

/**
 * How many voters the reminder bell of a redesigned votes-list row names (#7201), or null for no bell.
 * @description Only for a manager on an open vote they can write (`writer === true`, the gate of the row menu's Send reminder) whose
 * deadline is still ahead of `nowMs` (the server refuses reminders once it passes, even if the list still reports the vote open), with
 * known counts (`PROGRESS`) and at least one invited voter who hasn't voted. Unknown counts leave Send reminder in the row menu only.
 * @param participation - The row's `computeVoteRowParticipation` summary
 * @param nowMs - The list clock the row's deadline is compared with
 */
export function getVoteListRowRemindCount(vote: Vote, participation: VoteRowParticipation, manager: boolean, nowMs: number): number | null {
  if (!manager || vote.writer !== true || normalizePollStatus(vote.status) !== PollStatus.ACTIVE) return null;
  const endMs = Date.parse(vote.end_time);
  if (!Number.isFinite(endMs) || endMs <= nowMs) return null;
  if (participation.state !== VoteRowParticipationState.PROGRESS || participation.invited === null || participation.responses === null) return null;
  const remaining = participation.invited - participation.responses;
  return remaining > 0 ? remaining : null;
}

/**
 * Instant a redesigned votes-list row's date line shows (#7101), or null when there is none: a closed vote's trusted closure
 * (`voteActualClosureMs`, so an early close shows when it really closed), else the vote's `end_time`.
 */
export function getVoteListDeadlineMs(vote: Vote, nowMs: number): number | null {
  if (normalizePollStatus(vote.status) === PollStatus.ENDED) {
    return voteActualClosureMs(vote, nowMs);
  }
  const endMs = Date.parse(vote.end_time);
  return Number.isFinite(endMs) ? endMs : null;
}

/** A votes-list row's date line in the viewer's time zone (#7101), e.g. "Mon, Dec 7 · 5:12 PM"; null for no instant or an unknown zone. */
export function formatVoteListDeadlineDate(ms: number | null, timeZone: string): string | null {
  return ms === null ? null : formatInZone(ms, timeZone, VOTE_LIST_DEADLINE_DATE_FORMAT);
}

/** The viewer's ballot date on a voted votes-list row, in the viewer's time zone (#7101), e.g. "Dec 7"; null when absent or unparseable. */
export function formatVoteListBallotDate(iso: string | undefined, timeZone: string): string | null {
  const ms = Date.parse(iso ?? '');
  return Number.isFinite(ms) ? formatInZone(ms, timeZone, VOTE_LIST_BALLOT_DATE_FORMAT) : null;
}

/**
 * A closed vote's `recently_closed_votes` entry (#7445), or null when it is not one: it must have ended, with a trusted closure
 * (`voteActualClosureMs`, the rule of the Closed tab) later than `VOTE_RESULTS_READY_DAYS` before `nowMs`.
 */
export function toVoteRecentlyClosedSummary(vote: Vote, nowMs: number): VoteRecentlyClosedSummary | null {
  if (normalizePollStatus(vote.status) !== PollStatus.ENDED) return null;
  const closedMs = voteActualClosureMs(vote, nowMs);
  if (closedMs === null || closedMs <= nowMs - VOTE_RESULTS_READY_DAYS * MS_IN_DAY) return null;
  return { uid: vote.uid, name: vote.name, closed_at: new Date(closedMs).toISOString() };
}

/** A draft's `draft_votes` entry (#7445): saved at its last change, else its creation, else unknown. */
export function toVoteDraftSummary(vote: Vote): VoteDraftSummary {
  // Upstream can store an unset time as year 1, which parses to a negative epoch.
  const savedAt = [vote.last_modified_time, vote.creation_time].find((value) => Date.parse(value ?? '') > 0);
  return { uid: vote.uid, name: vote.name, saved_at: savedAt ?? null };
}

/** Drafts and recently closed votes of the votes summary's scope (#7445), sorted for the next-step banner; uid breaks ties. */
export function collectVoteSummaryFollowUps(votes: readonly Vote[], nowMs: number): VoteSummaryFollowUps {
  const drafts = votes.filter((vote) => normalizePollStatus(vote.status) === PollStatus.DISABLED).map(toVoteDraftSummary);
  const recentlyClosed = votes.flatMap((vote) => toVoteRecentlyClosedSummary(vote, nowMs) ?? []);
  const savedMs = (draft: VoteDraftSummary): number => (draft.saved_at === null ? Number.MAX_SAFE_INTEGER : Date.parse(draft.saved_at));
  drafts.sort((a, b) => savedMs(a) - savedMs(b) || compareUids(a, b));
  recentlyClosed.sort((a, b) => Date.parse(b.closed_at) - Date.parse(a.closed_at) || compareUids(a, b));
  return { drafts, recentlyClosed };
}

/** How long ago a draft was saved (#7445): "saved today" on the viewer's local day in `timeZone`, else "saved N days ago"; null when unknown. */
export function getVoteSavedLabel(savedAt: string | null, nowMs: number, timeZone: string): string | null {
  const savedMs = Date.parse(savedAt ?? '');
  if (!Number.isFinite(savedMs)) return null;
  if (savedMs >= nowMs || getStartOfNextDayInTimezone(savedMs, timeZone) === getStartOfNextDayInTimezone(nowMs, timeZone)) return 'saved today';
  return `saved ${formatDays(Math.max(1, Math.round((nowMs - savedMs) / MS_IN_DAY)))} ago`;
}

/** The turnout bar's quorum label, tone and marker (#6781). */
function getVoteListRowQuorum(progress: VoteQuorumProgress): VoteListRowQuorum {
  let tone: VoteListRowQuorum['tone'] = VOTE_LIST_QUORUM_TONE.DEFAULT;
  if (progress.met) tone = VOTE_LIST_QUORUM_TONE.MET;
  else if (progress.atRisk) tone = VOTE_LIST_QUORUM_TONE.LOW;
  return {
    label: progress.met ? VOTE_LIST_QUORUM_MET_LABEL : `${progress.votersNeeded} more for quorum`,
    tone,
    markerPercent: progress.required,
    markerTitle: `Quorum ${progress.required}%`,
  };
}

function deadlineGroup(vote: Vote, nowMs: number, nextDayStartMs: number): VoteDeadlineGroupKey {
  const endMs = Date.parse(vote.end_time);
  if (!Number.isFinite(endMs)) return VOTE_DEADLINE_GROUP.LATER;
  if (endMs < nextDayStartMs) return VOTE_DEADLINE_GROUP.CLOSES_TODAY;
  if (endMs <= nowMs + VOTES_STATS_WINDOW_DAYS * MS_IN_DAY) return VOTE_DEADLINE_GROUP.THIS_WEEK;
  return VOTE_DEADLINE_GROUP.LATER;
}

/** Me lens: awaiting ballot, other open, everything else closed. Managers: open, drafts, everything else closed. */
function statusGroup(vote: Vote, meLens: boolean): VoteListGroupKey {
  const status = normalizePollStatus(vote.status);
  if (meLens && isVoteAwaitingMyBallot(vote)) return VOTE_STATUS_GROUP.NEEDS_VOTE;
  if (status === PollStatus.ACTIVE) return VOTE_STATUS_GROUP.OPEN;
  if (!meLens && status === PollStatus.DISABLED) return VOTE_STATUS_GROUP.DRAFTS;
  return VOTE_STATUS_GROUP.CLOSED;
}

/** "Open · voted" only when every vote in the group is RESPONDED; an unknown response is never called voted. */
function openGroupLabel(votes: readonly Vote[]): string {
  return votes.every((vote) => vote.response_status === VoteResponseStatus.RESPONDED)
    ? VOTE_LIST_OPEN_VOTED_LABEL
    : VOTE_LIST_GROUP_LABELS[VOTE_STATUS_GROUP.OPEN];
}

function buildGroups<T extends Vote>(votes: readonly T[], order: readonly VoteListGroupKey[], keyOf: (vote: T) => VoteListGroupKey): VoteListGroup<T>[] {
  const buckets = new Map<VoteListGroupKey, T[]>(order.map((key) => [key, []]));
  votes.forEach((vote) => buckets.get(keyOf(vote))?.push(vote));
  return order
    .map((key) => ({ key, label: VOTE_LIST_GROUP_LABELS[key], urgent: key === VOTE_DEADLINE_GROUP.CLOSES_TODAY, votes: buckets.get(key) ?? [] }))
    .filter((group) => group.votes.length > 0);
}

function formatInZone(ms: number, timeZone: string, format: string): string | null {
  try {
    return formatInTimeZone(ms, timeZone, format);
  } catch {
    // An unknown IANA zone throws a RangeError; show nothing rather than a machine-local time.
    return null;
  }
}

/** The recorded ballot date and, when the ballot is confirmed as changeable at `nowMs`, that the viewer can change it (#7280). */
function votedSecondaryLine(vote: Vote, timeZone: string, ballotReadOnly: boolean, nowMs: number | undefined): string | null {
  const date = formatVoteListBallotDate(vote.response_submitted_at, timeZone);
  const changeable = !ballotReadOnly && nowMs !== undefined && isVoteBallotChangeable(vote, nowMs);
  if (!changeable) return date;
  if (date) return `${date} · ${VOTE_LIST_BALLOT_CHANGEABLE_LABEL}`;
  return VOTE_LIST_BALLOT_CHANGEABLE_LABEL.charAt(0).toUpperCase() + VOTE_LIST_BALLOT_CHANGEABLE_LABEL.slice(1);
}

function compareUids(a: { uid: string }, b: { uid: string }): number {
  return a.uid < b.uid ? -1 : Number(a.uid > b.uid);
}

function formatDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

/** After-tally part of a closed row's outcome line (#6221): the viewer's own ballot in the Me lens, turnout elsewhere. */
function outcomeSuffix(vote: Vote, participation: VoteRowParticipation, meLens: boolean): string | null {
  if (meLens) {
    if (vote.response_status === VoteResponseStatus.RESPONDED) return VOTE_LIST_YOU_VOTED_SUFFIX;
    if (vote.response_status === VoteResponseStatus.AWAITING_RESPONSE) return VOTE_LIST_YOU_DIDNT_VOTE_SUFFIX;
    return null;
  }
  return participation.state === VoteRowParticipationState.PROGRESS && participation.percent !== null ? `${participation.percent}% turnout` : null;
}
