// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PollStatus, PollType } from '../enums/poll.enum';
import type { Vote } from '../interfaces/poll.interface';
import { computeMajorityQuorumStatus, toMajorityRules } from './majority-results.utils';
import { getVoteQuorumProgress, isVoteBelowQuorumClosingSoon } from './vote-quorum.utils';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-06-01T12:00:00Z');

function majority(overrides: Partial<Vote> = {}): Vote {
  return {
    uid: 'synthetic-vote',
    name: 'Synthetic majority vote',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    poll_type: PollType.MAJORITY,
    quorum_percentage: 50,
    end_time: new Date(NOW + 5 * DAY).toISOString(),
    num_response_received: 6,
    total_voting_request_invitations: 19,
    ...overrides,
  };
}

describe('getVoteQuorumProgress (#6781)', () => {
  it.each([
    ['a Plurality vote', { poll_type: PollType.GENERIC }],
    ['a vote with no stored method (Plurality)', { poll_type: undefined }],
    ['a ranked vote carrying a quorum', { poll_type: PollType.INSTANT_RUNOFF_VOTE }],
    ['a Majority vote without a quorum', { quorum_percentage: undefined }],
    ['a draft', { status: PollStatus.DISABLED }],
    ['a closed vote', { status: PollStatus.ENDED }],
    ['unknown responses', { num_response_received: undefined }],
    ['unknown invitations', { total_voting_request_invitations: undefined }],
    ['a zero electorate', { num_response_received: 0, total_voting_request_invitations: 0 }],
  ])('is null for %s', (_case, overrides: Partial<Vote>) => {
    expect(getVoteQuorumProgress(majority(overrides), NOW)).toBeNull();
  });

  it.each([-1, 0, 50.5, 101])('neither displays nor summarizes an invalid quorum of %s', (quorumPercentage) => {
    const row = majority({ quorum_percentage: quorumPercentage, end_time: new Date(NOW + HOUR).toISOString() });
    expect(getVoteQuorumProgress(row, NOW)).toBeNull();
    expect(isVoteBelowQuorumClosingSoon(row, NOW)).toBe(false);
  });

  it('normalizes status and method casing like the rest of the list', () => {
    const progress = getVoteQuorumProgress(majority({ status: 'ACTIVE' as PollStatus, poll_type: 'Majority' as PollType }), NOW);
    expect(progress?.votersNeeded).toBe(4);
  });

  it.each([
    [9, 14, 67, 1, false],
    [6, 19, 50, 4, false],
    [4, 14, 67, 6, false],
    [17, 22, 50, 0, true],
  ])('counts %i of %i at a %i%% quorum as the detail page does (%i more, met %s)', (responses, invited, quorum, needed, met) => {
    const row = majority({ num_response_received: responses, total_voting_request_invitations: invited, quorum_percentage: quorum });
    const detail = computeMajorityQuorumStatus({ num_votes_cast: responses, num_recipients: invited }, toMajorityRules(row));

    const progress = getVoteQuorumProgress(row, NOW);

    expect(progress).toMatchObject({ required: quorum, met, votersNeeded: needed, responses, invited });
    expect(progress?.votersNeeded).toBe(detail.votersNeeded);
    expect(progress?.met).toBe(detail.met);
    expect(progress?.turnoutPercent).toBe(detail.turnoutPercent);
  });

  it('counts invited voters who have not responded, never below zero', () => {
    expect(getVoteQuorumProgress(majority(), NOW)?.notResponded).toBe(13);
    expect(getVoteQuorumProgress(majority({ num_response_received: 21, total_voting_request_invitations: 19 }), NOW)?.notResponded).toBe(0);
  });

  it.each([
    ['exactly three days left', NOW + 3 * DAY, false],
    ['just under three days left', NOW + 3 * DAY - 1, true],
    ['an hour left', NOW + HOUR, true],
    ['an overdue vote that is still open', NOW - HOUR, true],
    ['five days left', NOW + 5 * DAY, false],
  ])('treats %s as closing soon: %s', (_case, endMs, soon) => {
    const progress = getVoteQuorumProgress(majority({ end_time: new Date(endMs).toISOString() }), NOW);
    expect(progress?.closingSoon).toBe(soon);
    expect(progress?.atRisk).toBe(soon);
  });

  it('never calls an unparseable deadline closing soon', () => {
    expect(getVoteQuorumProgress(majority({ end_time: 'not-a-date' }), NOW)).toMatchObject({ closingSoon: false, atRisk: false });
  });

  it('is not at risk once the quorum is met, even when closing soon', () => {
    const met = majority({ num_response_received: 10, total_voting_request_invitations: 19, end_time: new Date(NOW + HOUR).toISOString() });
    expect(getVoteQuorumProgress(met, NOW)).toMatchObject({ met: true, votersNeeded: 0, closingSoon: true, atRisk: false });
  });
});

describe('isVoteBelowQuorumClosingSoon (#6781)', () => {
  const soon = new Date(NOW + 2 * DAY).toISOString();

  it.each([
    ['below quorum, closing in two days', majority({ end_time: soon }), true],
    ['below quorum, closing in five days', majority(), false],
    ['quorum met, closing in two days', majority({ end_time: soon, num_response_received: 10 }), false],
    ['no quorum, closing in two days', majority({ end_time: soon, quorum_percentage: undefined }), false],
    ['closed', majority({ end_time: soon, status: PollStatus.ENDED }), false],
  ])('%s: %s', (_case, row, expected) => {
    expect(isVoteBelowQuorumClosingSoon(row, NOW)).toBe(expected);
  });
});
