// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { VOTE_NEXT_STEP_KIND } from '../constants/vote.constants';
import { PollStatus, PollType, VoteResponseStatus } from '../enums/poll.enum';
import type {
  Vote,
  VoteAwaitingVotesSummary,
  VoteManagerNextStepInput,
  VoteNextStep,
  VoteRecentlyClosedSummary,
  VoteSummary,
} from '../interfaces/poll.interface';
import {
  buildVoteManagerNextStep,
  buildVoteMeNextStep,
  collectVoteSummaryAttention,
  getVoteTurnoutPercent,
  toVoteAwaitingVotesSummary,
} from './vote-next-step.utils';
import { getVoteQuorumProgress } from './vote-quorum.utils';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-06-01T12:00:00Z');
const at = (offsetMs: number): string => new Date(NOW + offsetMs).toISOString();

function vote(overrides: Partial<Vote> = {}): Vote {
  return {
    uid: 'synthetic-vote',
    name: 'Synthetic vote',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    poll_type: PollType.GENERIC,
    end_time: at(DAY),
    num_response_received: 9,
    total_voting_request_invitations: 14,
    ...overrides,
  };
}

function entry(overrides: Partial<VoteAwaitingVotesSummary> = {}): VoteAwaitingVotesSummary {
  return { uid: 'a', name: 'Vote A', end_time: at(7 * HOUR), responses: 9, invited: 14, not_responded: 5, votes_needed_for_quorum: null, ...overrides };
}

function summary(overrides: Partial<VoteSummary> = {}): VoteSummary {
  return {
    active_votes: 5,
    closing_soon: 0,
    as_of: at(0),
    below_quorum_closing_soon: [],
    closing_soon_awaiting_votes: [],
    closing_soon_unknown_counts: 0,
    closing_soon_unmanaged: 0,
    open_turnout: { responses: 29, invited: 50 },
    next_close_time: at(5 * DAY),
    draft_votes: [],
    recently_closed_votes: [],
    ...overrides,
  };
}

describe('collectVoteSummaryAttention (#6223)', () => {
  it.each([
    ['just after now', { end_time: at(1) }, true],
    ['just inside the 3-day window', { end_time: at(3 * DAY - 1) }, true],
    ['exactly at the 3-day window', { end_time: at(3 * DAY) }, false],
    ['a deadline already passed', { end_time: at(-HOUR) }, false],
    ['a deadline exactly now', { end_time: at(0) }, false],
    ['an unparseable deadline', { end_time: 'not-a-date' }, false],
    ['every invited voter responded', { num_response_received: 14 }, false],
    ['unknown responses', { num_response_received: undefined }, false],
    ['unknown invitations', { total_voting_request_invitations: undefined }, false],
    ['a zero electorate', { num_response_received: 0, total_voting_request_invitations: 0 }, false],
    ['a draft', { status: PollStatus.DISABLED }, false],
    ['a closed vote', { status: PollStatus.ENDED }, false],
    ['a mixed-case open status', { status: 'Active' as PollStatus }, true],
    ['a Plurality vote', { poll_type: PollType.GENERIC }, true],
    ['a ranked vote', { poll_type: PollType.INSTANT_RUNOFF_VOTE }, true],
    ['a Majority vote without a quorum', { poll_type: PollType.MAJORITY }, true],
    ['a Majority vote with a quorum', { poll_type: PollType.MAJORITY, quorum_percentage: 50 }, true],
  ])('closing soon for %s: %s', (_case, overrides: Partial<Vote>, expected) => {
    expect(collectVoteSummaryAttention([vote(overrides)], NOW).closingSoonCandidates.length).toBe(expected ? 1 : 0);
  });

  it('sorts candidates soonest first, then by uid', () => {
    const votes = [vote({ uid: 'c', end_time: at(2 * DAY) }), vote({ uid: 'b', end_time: at(HOUR) }), vote({ uid: 'a', end_time: at(HOUR) })];
    expect(collectVoteSummaryAttention(votes, NOW).closingSoonCandidates.map((v) => v.uid)).toEqual(['a', 'b', 'c']);
  });

  it('sums turnout over open votes with known counts and finds the earliest future deadline', () => {
    const result = collectVoteSummaryAttention(
      [
        vote({ uid: 'a', end_time: at(5 * DAY), num_response_received: 3, total_voting_request_invitations: 10 }),
        vote({ uid: 'b', end_time: at(-HOUR), num_response_received: 2, total_voting_request_invitations: 4 }),
        vote({ uid: 'c', end_time: at(2 * DAY), num_response_received: undefined }),
        vote({ uid: 'd', status: PollStatus.ENDED, end_time: at(HOUR), num_response_received: 5, total_voting_request_invitations: 5 }),
      ],
      NOW
    );
    expect(result.openTurnout).toEqual({ responses: 5, invited: 14 });
    expect(result.nextCloseTime).toBe(at(2 * DAY));
  });

  it.each([
    ['unknown responses', { num_response_received: undefined }, 1],
    ['unknown invitations', { total_voting_request_invitations: undefined }, 1],
    ['a zero electorate', { num_response_received: 0, total_voting_request_invitations: 0 }, 0],
    ['unknown counts outside the window', { num_response_received: undefined, end_time: at(4 * DAY) }, 0],
    ['unknown counts past the deadline', { num_response_received: undefined, end_time: at(-HOUR) }, 0],
    ['known counts', {}, 0],
  ])('tallies closing-soon votes with %s: %s', (_case, overrides: Partial<Vote>, expected) => {
    expect(collectVoteSummaryAttention([vote(overrides)], NOW).closingSoonUnknownCounts).toBe(expected);
  });

  it('has no next close time without an upcoming open deadline', () => {
    expect(collectVoteSummaryAttention([vote({ end_time: at(-HOUR) })], NOW).nextCloseTime).toBeNull();
  });
});

describe('toVoteAwaitingVotesSummary (#6223)', () => {
  it('maps counts and the deadline time zone', () => {
    expect(toVoteAwaitingVotesSummary(vote({ end_time_timezone: 'America/New_York' }), NOW)).toEqual({
      uid: 'synthetic-vote',
      name: 'Synthetic vote',
      end_time: at(DAY),
      end_time_timezone: 'America/New_York',
      responses: 9,
      invited: 14,
      not_responded: 5,
      votes_needed_for_quorum: null,
    });
  });

  it.each([
    ['a Plurality vote', { poll_type: PollType.GENERIC, quorum_percentage: 50 }, false],
    ['a ranked vote carrying a quorum', { poll_type: PollType.INSTANT_RUNOFF_VOTE, quorum_percentage: 50 }, false],
    ['a Majority vote without a quorum', { poll_type: PollType.MAJORITY }, false],
    ['a Majority vote that met its quorum', { poll_type: PollType.MAJORITY, quorum_percentage: 50, num_response_received: 12 }, false],
    ['a Majority vote below its quorum', { poll_type: PollType.MAJORITY, quorum_percentage: 90 }, true],
  ])('quorum wording for %s: %s', (_case, overrides: Partial<Vote>, expected) => {
    const row = vote(overrides);
    const needed = toVoteAwaitingVotesSummary(row, NOW)?.votes_needed_for_quorum;
    expect(needed).toBe(expected ? getVoteQuorumProgress(row, NOW)?.votersNeeded : null);
    if (expected) expect(needed).toBeGreaterThan(0);
  });

  it('is null with unknown counts', () => {
    expect(toVoteAwaitingVotesSummary(vote({ num_response_received: undefined }), NOW)).toBeNull();
  });
});

describe('buildVoteManagerNextStep (#6223)', () => {
  const none = new Map<string, string>();
  const noneClosed = new Set<string>();

  it('shows closing soon first, summing turnout and missing voters', () => {
    const votes = [entry(), entry({ uid: 'b', name: 'Vote B', end_time: at(2 * DAY), responses: 6, invited: 19, not_responded: 13 })];
    expect(
      buildVoteManagerNextStep({
        summary: summary({ closing_soon_awaiting_votes: votes }),
        nowMs: NOW,
        extendedEndTimes: none,
        closedVoteUids: noneClosed,
        unconfirmedClosedDeadlines: [],
      })
    ).toEqual({
      kind: VOTE_NEXT_STEP_KIND.CLOSING_SOON,
      votes,
      turnout: { responses: 15, invited: 33 },
      notResponded: 18,
    });
  });

  it.each([
    ['a deadline that has passed since the summary', at(-1)],
    ['a deadline at the end of the window', at(3 * DAY)],
  ])('drops %s', (_case, endTime) => {
    const step = buildVoteManagerNextStep({
      summary: summary({ closing_soon_awaiting_votes: [entry({ end_time: endTime })] }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind).toBe(VOTE_NEXT_STEP_KIND.ALL_QUIET);
  });

  it('drops a vote extended beyond the window before the summary catches up', () => {
    const step = buildVoteManagerNextStep({
      summary: summary({ closing_soon_awaiting_votes: [entry(), entry({ uid: 'b', end_time: at(2 * DAY) })] }),
      nowMs: NOW,
      extendedEndTimes: new Map([['a', at(10 * DAY)]]),
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON && step.votes.map((v) => v.uid)).toEqual(['b']);
  });

  it('re-sorts a vote extended within the window', () => {
    const step = buildVoteManagerNextStep({
      summary: summary({ closing_soon_awaiting_votes: [entry(), entry({ uid: 'b', end_time: at(DAY) })] }),
      nowMs: NOW,
      extendedEndTimes: new Map([['a', at(2 * DAY)]]),
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON && step.votes.map((v) => [v.uid, v.end_time])).toEqual([
      ['b', at(DAY)],
      ['a', at(2 * DAY)],
    ]);
  });

  it('shows all quiet with the open count, turnout and next close time', () => {
    expect(
      buildVoteManagerNextStep({ summary: summary(), nowMs: NOW, extendedEndTimes: none, closedVoteUids: noneClosed, unconfirmedClosedDeadlines: [] })
    ).toEqual({
      kind: VOTE_NEXT_STEP_KIND.ALL_QUIET,
      openCount: 5,
      turnout: { responses: 29, invited: 50 },
      nextCloseTime: at(5 * DAY),
    });
  });

  it.each([
    ['null', null],
    ['already passed', at(-HOUR)],
  ])('leaves out a next close time that is %s', (_case, nextCloseTime) => {
    const step = buildVoteManagerNextStep({
      summary: summary({ next_close_time: nextCloseTime }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && step.nextCloseTime).toBeNull();
  });

  it('drops a vote closed here while the summary still lists it, and its stale next close', () => {
    const closingSoon = buildVoteManagerNextStep({
      summary: summary({ closing_soon_awaiting_votes: [entry(), entry({ uid: 'b', end_time: at(2 * DAY) })] }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: new Set(['a']),
      unconfirmedClosedDeadlines: [],
    });
    expect(closingSoon?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON && closingSoon.votes.map((v) => v.uid)).toEqual(['b']);

    const quiet = buildVoteManagerNextStep({
      summary: summary({ active_votes: 2, closing_soon_awaiting_votes: [entry()], next_close_time: at(7 * HOUR) }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: new Set(['a']),
      unconfirmedClosedDeadlines: [],
    });
    // Its known counts leave the turnout with it: 29/50 less its 9/14.
    expect(quiet).toEqual({ kind: VOTE_NEXT_STEP_KIND.ALL_QUIET, openCount: 1, turnout: { responses: 20, invited: 36 }, nextCloseTime: null });
  });

  it('reports the turnout of the votes it still counts after a listed vote is closed', () => {
    const step = buildVoteManagerNextStep({
      summary: summary({
        active_votes: 2,
        closing_soon_awaiting_votes: [entry({ responses: 10, invited: 100, not_responded: 90 })],
        open_turnout: { responses: 20, invited: 110 },
      }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: new Set(['a']),
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && [step.openCount, getVoteTurnoutPercent(step.turnout)]).toEqual([1, 100]);
  });

  it('leaves out the next close while it is the deadline of a closed vote the summary does not list', () => {
    const step = buildVoteManagerNextStep({
      summary: summary({ next_close_time: at(5 * DAY) }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: new Set(['unlisted']),
      unconfirmedClosedDeadlines: [at(5 * DAY)],
    });
    // The open count stays the summary's: nothing says whether the index has already dropped an unlisted vote.
    expect(step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && [step.openCount, step.nextCloseTime]).toEqual([5, null]);
  });

  it("keeps another vote's next close once the index confirms a close with the same deadline", () => {
    const step = buildVoteManagerNextStep({
      summary: summary({ next_close_time: at(5 * DAY) }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: new Set(['confirmed']),
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && step.nextCloseTime).toBe(at(5 * DAY));
  });

  it('shows no banner once the only open vote is closed here', () => {
    const step = buildVoteManagerNextStep({
      summary: summary({ active_votes: 1, closing_soon_awaiting_votes: [entry()] }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: new Set(['a']),
      unconfirmedClosedDeadlines: [],
    });
    expect(step).toBeNull();
  });

  it("leaves out the next close while it is an extended vote's old deadline", () => {
    const step = buildVoteManagerNextStep({
      summary: summary({ closing_soon_awaiting_votes: [entry()], next_close_time: at(7 * HOUR) }),
      nowMs: NOW,
      extendedEndTimes: new Map([['a', at(10 * DAY)]]),
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && step.nextCloseTime).toBeNull();
  });

  it('never claims all quiet while a vote in the window has unknown counts', () => {
    const quiet = buildVoteManagerNextStep({
      summary: summary({ closing_soon_unknown_counts: 1 }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(quiet).toBeNull();
    const closingSoon = buildVoteManagerNextStep({
      summary: summary({ closing_soon_unknown_counts: 1, closing_soon_awaiting_votes: [entry()] }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(closingSoon?.kind).toBe(VOTE_NEXT_STEP_KIND.CLOSING_SOON);
  });

  it('never claims all quiet while a vote in the window is one the viewer cannot manage', () => {
    const quiet = buildVoteManagerNextStep({
      summary: summary({ closing_soon_unmanaged: 1 }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(quiet).toBeNull();
    const closingSoon = buildVoteManagerNextStep({
      summary: summary({ closing_soon_unmanaged: 1, closing_soon_awaiting_votes: [entry()] }),
      nowMs: NOW,
      extendedEndTimes: none,
      closedVoteUids: noneClosed,
      unconfirmedClosedDeadlines: [],
    });
    expect(closingSoon?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON && closingSoon.votes.map((vote) => vote.uid)).toEqual(['a']);
  });

  it('shows no banner with no open votes', () => {
    expect(
      buildVoteManagerNextStep({
        summary: summary({ active_votes: 0 }),
        nowMs: NOW,
        extendedEndTimes: none,
        closedVoteUids: noneClosed,
        unconfirmedClosedDeadlines: [],
      })
    ).toBeNull();
  });
});

describe('buildVoteManagerNextStep, drafts and results (#7445)', () => {
  const draft = { uid: 'd1', name: 'Q1 roadmap priorities', saved_at: at(-6 * DAY) };
  const closed = (uid: string, offsetMs: number, name = uid): VoteRecentlyClosedSummary => ({ uid, name, closed_at: at(offsetMs) });
  const everything: Partial<VoteSummary> = {
    closing_soon_awaiting_votes: [entry()],
    draft_votes: [draft, { ...draft, uid: 'd2' }],
    recently_closed_votes: [closed('r1', -DAY)],
  };
  const build = (overrides: Partial<VoteSummary>, input: Partial<VoteManagerNextStepInput> = {}): VoteNextStep | null =>
    buildVoteManagerNextStep({
      summary: summary(overrides),
      nowMs: NOW,
      extendedEndTimes: new Map(),
      closedVoteUids: new Set(),
      unconfirmedClosedDeadlines: [],
      includeDrafts: true,
      ...input,
    });
  const resultUids = (step: VoteNextStep | null): string[] | null =>
    step?.kind === VOTE_NEXT_STEP_KIND.RESULTS_READY ? step.votes.map((vote) => vote.uid) : null;

  it.each<[string, Partial<VoteSummary>, Partial<VoteManagerNextStepInput>, string | null]>([
    ['closing soon before everything', {}, {}, VOTE_NEXT_STEP_KIND.CLOSING_SOON],
    ['drafts next', { closing_soon_awaiting_votes: [] }, {}, VOTE_NEXT_STEP_KIND.DRAFTS],
    ['results without drafts', { closing_soon_awaiting_votes: [], draft_votes: [] }, {}, VOTE_NEXT_STEP_KIND.RESULTS_READY],
    ['results for a viewer without the Drafts tab', { closing_soon_awaiting_votes: [] }, { includeDrafts: undefined }, VOTE_NEXT_STEP_KIND.RESULTS_READY],
    ['all quiet last', { closing_soon_awaiting_votes: [], draft_votes: [], recently_closed_votes: [] }, {}, VOTE_NEXT_STEP_KIND.ALL_QUIET],
    ['closing soon despite an unmanaged vote', { closing_soon_unmanaged: 1 }, {}, VOTE_NEXT_STEP_KIND.CLOSING_SOON],
    ['nothing over drafts with an unmanaged vote', { closing_soon_awaiting_votes: [], closing_soon_unmanaged: 1 }, {}, null],
    ['nothing over results with an unmanaged vote', { closing_soon_awaiting_votes: [], draft_votes: [], closing_soon_unmanaged: 1 }, {}, null],
    ['drafts despite unknown counts', { closing_soon_awaiting_votes: [], closing_soon_unknown_counts: 1 }, {}, VOTE_NEXT_STEP_KIND.DRAFTS],
    [
      'results despite unknown counts',
      { closing_soon_awaiting_votes: [], draft_votes: [], closing_soon_unknown_counts: 1 },
      {},
      VOTE_NEXT_STEP_KIND.RESULTS_READY,
    ],
    ['drafts with no open votes', { closing_soon_awaiting_votes: [], active_votes: 0 }, {}, VOTE_NEXT_STEP_KIND.DRAFTS],
    ['results with no open votes', { closing_soon_awaiting_votes: [], draft_votes: [], active_votes: 0 }, {}, VOTE_NEXT_STEP_KIND.RESULTS_READY],
  ])('shows %s', (_case, overrides, input, kind) => {
    expect(build({ ...everything, ...overrides }, input)?.kind ?? null).toBe(kind);
  });

  it('counts the drafts and names the oldest', () => {
    expect(build({ draft_votes: [draft, { ...draft, uid: 'd2' }] })).toEqual({ kind: VOTE_NEXT_STEP_KIND.DRAFTS, count: 2, oldest: draft });
  });

  it('leaves out votes opened in this session while the summary still lists them as drafts', () => {
    const draft_votes = [draft, { ...draft, uid: 'd2' }];
    expect(build({ draft_votes }, { openedVoteUids: new Set(['d1']) })).toEqual({
      kind: VOTE_NEXT_STEP_KIND.DRAFTS,
      count: 1,
      oldest: { ...draft, uid: 'd2' },
    });
    expect(build({ draft_votes }, { openedVoteUids: new Set(['d1', 'd2']) })?.kind).toBe(VOTE_NEXT_STEP_KIND.ALL_QUIET);
  });

  it('reads the drafts and results an older server does not send as empty', () => {
    const olderServer = { draft_votes: undefined, recently_closed_votes: undefined };
    expect(build(olderServer)?.kind).toBe(VOTE_NEXT_STEP_KIND.ALL_QUIET);
    expect(resultUids(build(olderServer, { closedHere: [closed('here', 0)] }))).toEqual(['here']);
  });

  it('drops a result once 7 days have passed on the list clock', () => {
    const recently_closed_votes = [closed('new', -DAY), closed('old', -7 * DAY + HOUR)];
    expect(resultUids(build({ recently_closed_votes }))).toEqual(['new', 'old']);
    expect(resultUids(build({ recently_closed_votes }, { nowMs: NOW + HOUR }))).toEqual(['new']);
    expect(build({ recently_closed_votes }, { nowMs: NOW + 6 * DAY })?.kind).toBe(VOTE_NEXT_STEP_KIND.ALL_QUIET);
  });

  it("adds votes closed here, newest first, and prefers the summary's entry once it lists them", () => {
    const step = build(
      { recently_closed_votes: [closed('listed', -DAY, 'From the summary')] },
      { closedHere: [closed('listed', -2 * DAY, 'From the page'), closed('here', 0)] }
    );
    expect(resultUids(step)).toEqual(['here', 'listed']);
    expect(step?.kind === VOTE_NEXT_STEP_KIND.RESULTS_READY && step.votes[1]).toEqual(closed('listed', -DAY, 'From the summary'));
  });
});

describe('buildVoteMeNextStep (#6223)', () => {
  const awaiting = (overrides: Partial<Vote> = {}): Vote => vote({ response_status: VoteResponseStatus.AWAITING_RESPONSE, ...overrides });
  const responded = (overrides: Partial<Vote> = {}): Vote => vote({ response_status: VoteResponseStatus.RESPONDED, ...overrides });

  it('names the needs-vote vote with the earliest parseable deadline', () => {
    const soonest = awaiting({ uid: 'b', end_time: at(7 * HOUR) });
    const needsVote = [awaiting({ uid: 'a', end_time: at(2 * DAY) }), awaiting({ uid: 'c', end_time: 'unknown' }), soonest];
    expect(buildVoteMeNextStep({ needsVote, openVotes: [...needsVote, responded()], openCount: 4 })).toEqual({
      kind: VOTE_NEXT_STEP_KIND.ME_PENDING,
      needsVote: 3,
      openCount: 4,
      nextVote: soonest,
    });
  });

  it('names no vote when no deadline parses', () => {
    const step = buildVoteMeNextStep({ needsVote: [awaiting({ end_time: '' })], openVotes: [], openCount: 1 });
    expect(step?.kind === VOTE_NEXT_STEP_KIND.ME_PENDING && step.nextVote).toBeNull();
  });

  it.each([
    ['every open vote responded', [responded(), responded({ uid: 'b' })], VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP],
    ['no open votes', [], VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP],
    ['an open vote with an unknown response', [responded(), vote({ uid: 'b' })], null],
  ])('with nothing needing a vote and %s', (_case, openVotes: Vote[], expected) => {
    expect(buildVoteMeNextStep({ needsVote: [], openVotes, openCount: openVotes.length })?.kind ?? null).toBe(expected);
  });
});

describe('getVoteTurnoutPercent (#6223)', () => {
  it.each([
    [{ responses: 29, invited: 50 }, 58],
    [{ responses: 1, invited: 3 }, 33],
    [{ responses: 199, invited: 200 }, 99],
    [{ responses: 200, invited: 200 }, 100],
    [{ responses: 0, invited: 0 }, null],
  ])('%o is %s', (totals, expected) => {
    expect(getVoteTurnoutPercent(totals)).toBe(expected);
  });
});
