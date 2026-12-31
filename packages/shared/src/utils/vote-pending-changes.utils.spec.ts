// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { VOTE_PENDING_CHANGES_EMPTY } from '../constants/vote.constants';
import { PollStatus } from '../enums/poll.enum';
import type { Vote, VoteSummary, VoteSummarySettlement } from '../interfaces/poll.interface';
import { recordVoteClosed, recordVoteExtended, settleVotePendingChanges } from './vote-pending-changes.utils';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-06-01T12:00:00Z');
const at = (days: number): string => new Date(NOW + days * DAY).toISOString();

const closedVote = (overrides: Partial<Vote> = {}): Vote => ({
  uid: 'a',
  name: 'Synthetic vote',
  project_uid: 'synthetic-project',
  status: PollStatus.ENDED,
  end_time: at(2),
  ...overrides,
});

/** A landed summary listing one closing-soon vote per `[uid, deadline]`. */
function settlement(listed: [string, string][] = [], overrides: Partial<VoteSummarySettlement> = {}): VoteSummarySettlement {
  const summary: VoteSummary = {
    active_votes: 0,
    closing_soon: 0,
    as_of: at(0),
    below_quorum_closing_soon: [],
    closing_soon_awaiting_votes: listed.map(([uid, endTime]) => ({
      uid,
      name: uid,
      end_time: endTime,
      responses: 1,
      invited: 2,
      not_responded: 1,
      votes_needed_for_quorum: null,
    })),
    closing_soon_unknown_counts: 0,
    closing_soon_unmanaged: 0,
    open_turnout: { responses: 0, invited: 0 },
    next_close_time: null,
    draft_votes: [],
    recently_closed_votes: [],
  };
  return { scope: {}, summary, requestedAtMs: NOW, nowMs: NOW, ...overrides };
}

describe('recordVoteExtended (#7445)', () => {
  it('stores the new deadline and settle time without changing the input', () => {
    const next = recordVoteExtended(VOTE_PENDING_CHANGES_EMPTY, 'a', at(5), NOW + 10);
    expect([...next.extendedEndTimes]).toEqual([['a', at(5)]]);
    expect(next.extendSettlesAtMs).toBe(NOW + 10);
    expect(VOTE_PENDING_CHANGES_EMPTY.extendedEndTimes.size).toBe(0);
  });

  it('keeps the current settle time when none is given', () => {
    const first = recordVoteExtended(VOTE_PENDING_CHANGES_EMPTY, 'a', at(5), NOW + 10);
    expect(recordVoteExtended(first, 'b', at(6), null).extendSettlesAtMs).toBe(NOW + 10);
  });
});

describe('recordVoteClosed (#7445)', () => {
  it.each([
    ['in scope', closedVote(), true, [at(2)]],
    ['out of scope', closedVote(), false, []],
    ['in scope without a deadline', closedVote({ end_time: '' }), true, []],
  ])('stores a vote %s and only a scoped deadline', (_case, vote, inScope, deadlines) => {
    const next = recordVoteClosed(VOTE_PENDING_CHANGES_EMPTY, vote, inScope);
    expect(next.closedVotes.get('a')).toBe(vote);
    expect(next.closedDeadlinesSinceSummary).toEqual(deadlines);
    expect(VOTE_PENDING_CHANGES_EMPTY.closedVotes.size).toBe(0);
    expect(VOTE_PENDING_CHANGES_EMPTY.closedDeadlinesSinceSummary).toEqual([]);
  });
});

describe('settleVotePendingChanges (#7445)', () => {
  it.each<[string, [string, string][], string, boolean]>([
    ['the summary omits the vote', [], at(5), true],
    ['the summary still lists the old deadline', [['a', at(1)]], at(5), true],
    ['the summary lists the same deadline', [['a', at(5)]], at(5), false],
    ['the summary lists a later deadline', [['a', at(6)]], at(5), false],
    ['the new deadline has passed', [], at(-1), false],
  ])('when %s (listed %j, new deadline %s), keeps the override: %s', (_case, listed, endTime, kept) => {
    const pending = recordVoteExtended(VOTE_PENDING_CHANGES_EMPTY, 'a', endTime, null);
    expect(settleVotePendingChanges(pending, settlement(listed)).extendedEndTimes.has('a')).toBe(kept);
    expect(pending.extendedEndTimes.has('a')).toBe(true);
  });

  it.each([
    ['before', -1, NOW + 10],
    ['at', 0, 0],
    ['after', 1, 0],
  ])('for a summary requested %s the settle time (%i ms), leaves the settle time at %i', (_case, offset, expected) => {
    const pending = recordVoteExtended(VOTE_PENDING_CHANGES_EMPTY, 'a', at(5), NOW + 10);
    expect(settleVotePendingChanges(pending, settlement([], { requestedAtMs: NOW + 10 + offset })).extendSettlesAtMs).toBe(expected);
  });

  it('holds the summary with its scope and empties the closed deadlines, keeping the closed votes', () => {
    const pending = recordVoteClosed(VOTE_PENDING_CHANGES_EMPTY, closedVote(), true);
    const landed = settlement();
    const next = settleVotePendingChanges(pending, landed);
    expect(next.lastSummary?.scope).toBe(landed.scope);
    expect(next.lastSummary?.summary).toBe(landed.summary);
    expect(next.closedDeadlinesSinceSummary).toEqual([]);
    expect([...next.closedVotes.keys()]).toEqual(['a']);
    expect(pending.closedDeadlinesSinceSummary).toEqual([at(2)]);
    expect(pending.lastSummary).toBeNull();
  });
});
