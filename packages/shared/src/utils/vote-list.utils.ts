// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MS_IN_DAY } from '../constants/meeting.constants';
import {
  VOTE_DEADLINE_CLOSED_TODAY_LABEL,
  VOTE_DEADLINE_CLOSING_NOW_LABEL,
  VOTE_DEADLINE_GROUP,
  VOTE_DEADLINE_SOON_DAYS,
  VOTE_DEADLINE_TONE,
  VOTE_DEADLINE_URGENT_HOURS,
  VOTE_LIST_GROUP_LABELS,
  VOTE_LIST_NEW_WINDOW_HOURS,
  VOTE_LIST_OPEN_VOTED_LABEL,
  VOTE_STATUS_GROUP,
  VOTES_STATS_WINDOW_DAYS,
} from '../constants/vote.constants';
import { PollStatus, VoteResponseStatus, VoteSort } from '../enums/poll.enum';
import type { Vote, VoteDeadlineGroupKey, VoteDeadlineLabel, VoteListGroup, VoteListGroupingContext, VoteListGroupKey } from '../interfaces/poll.interface';
import { getStartOfNextDayInTimezone } from './date-time.utils';
import { normalizePollStatus } from './poll.utils';
import { isVoteAwaitingMyBallot, voteActualClosureMs } from './vote.utils';

const MS_IN_HOUR = MS_IN_DAY / 24;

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
 */
export function groupVotesForList(votes: readonly Vote[], context: VoteListGroupingContext): VoteListGroup[] | null {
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

function buildGroups(votes: readonly Vote[], order: readonly VoteListGroupKey[], keyOf: (vote: Vote) => VoteListGroupKey): VoteListGroup[] {
  const buckets = new Map<VoteListGroupKey, Vote[]>(order.map((key) => [key, []]));
  votes.forEach((vote) => buckets.get(keyOf(vote))?.push(vote));
  return order
    .map((key) => ({ key, label: VOTE_LIST_GROUP_LABELS[key], urgent: key === VOTE_DEADLINE_GROUP.CLOSES_TODAY, votes: buckets.get(key) ?? [] }))
    .filter((group) => group.votes.length > 0);
}

function formatDays(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
