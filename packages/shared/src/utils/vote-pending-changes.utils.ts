// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Vote, VotePendingChanges, VoteSummary, VoteSummarySettlement } from '../interfaces/poll.interface';

// Node-safe (no Angular or date-fns). Pure transitions of the votes dashboard's changes the search index may not show yet (#7445).

/**
 * Records a vote extended on this page.
 * @param settlesAtMs - When the index is expected to show the new deadline, in epoch ms; null (Me lens) keeps the current settle time
 */
export function recordVoteExtended(pending: VotePendingChanges, uid: string, endTime: string, settlesAtMs: number | null): VotePendingChanges {
  return {
    ...pending,
    extendedEndTimes: new Map(pending.extendedEndTimes).set(uid, endTime),
    extendSettlesAtMs: settlesAtMs ?? pending.extendSettlesAtMs,
  };
}

/**
 * Records a vote closed on this page, as the close response returned it.
 * @param inSummaryScope - Whether the vote belongs to the votes summary's project and Group; only then can its deadline stale that summary
 */
export function recordVoteClosed(pending: VotePendingChanges, vote: Vote, inSummaryScope: boolean): VotePendingChanges {
  return {
    ...pending,
    closedVotes: new Map(pending.closedVotes).set(vote.uid, vote),
    closedDeadlinesSinceSummary:
      inSummaryScope && vote.end_time ? [...pending.closedDeadlinesSinceSummary, vote.end_time] : pending.closedDeadlinesSinceSummary,
  };
}

/**
 * Prunes what a votes summary that just landed has settled, and holds that summary. The only prune step of the pending changes.
 * @description Closed deadlines are emptied: a newer read replaces earlier ones, so this summary was requested after every close recorded
 * so far. Closed votes stay, since a close is final. The extend settle time clears only for a summary requested at or after it.
 */
export function settleVotePendingChanges(pending: VotePendingChanges, { scope, summary, requestedAtMs, nowMs }: VoteSummarySettlement): VotePendingChanges {
  return {
    ...pending,
    extendedEndTimes: pruneExtendedEndTimes(pending.extendedEndTimes, summary, nowMs),
    extendSettlesAtMs: requestedAtMs >= pending.extendSettlesAtMs ? 0 : pending.extendSettlesAtMs,
    closedDeadlinesSinceSummary: [],
    lastSummary: { scope, summary },
  };
}

/**
 * Drops extend overrides the votes summary has caught up with (it lists the new deadline or a later one, e.g. another manager's further
 * extend) or that have passed. A vote missing from the summary keeps its override: a Group selection that excludes it proves nothing
 * about the index, and an unlisted vote is unaffected.
 */
function pruneExtendedEndTimes(times: ReadonlyMap<string, string>, summary: VoteSummary, nowMs: number): ReadonlyMap<string, string> {
  if (times.size === 0) return times;
  const listed = new Map(summary.closing_soon_awaiting_votes.map((vote) => [vote.uid, vote.end_time]));
  const remaining = [...times].filter(([uid, endTime]) => {
    const endMs = Date.parse(endTime);
    const listedMs = Date.parse(listed.get(uid) ?? '');
    return endMs > nowMs && !(listedMs >= endMs);
  });
  return remaining.length === times.size ? times : new Map(remaining);
}
