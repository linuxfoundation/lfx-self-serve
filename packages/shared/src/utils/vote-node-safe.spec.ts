// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { PollStatus, PollType } from '../enums/poll.enum';
import type { Vote } from '../interfaces/poll.interface';

// Plain Node, no Angular setup: loading any of these modules must never reach Angular or date-fns. Both are mocked to throw on import.
vi.mock('@angular/forms', () => {
  throw new Error('@angular/forms must not be imported by the Node-safe vote utils');
});
vi.mock('date-fns', () => {
  throw new Error('date-fns must not be imported by the Node-safe vote utils');
});

const NODE_SAFE_FILES = [
  'vote-participation.utils.ts',
  'vote-results.utils.ts',
  'majority-results.utils.ts',
  'vote-quorum.utils.ts',
  'vote-list-outcome.utils.ts',
  'vote-next-step.utils.ts',
  'vote-pending-changes.utils.ts',
];

describe('Node-safe vote utils', () => {
  it('load without @angular/forms or date-fns', async () => {
    const participation = await import('./vote-participation.utils');
    const results = await import('./vote-results.utils');
    const quorum = await import('./vote-quorum.utils');
    const listOutcome = await import('./vote-list-outcome.utils');
    const nextStep = await import('./vote-next-step.utils');
    const pendingChanges = await import('./vote-pending-changes.utils');
    const { VOTE_PENDING_CHANGES_EMPTY } = await import('../constants/vote.constants');

    const vote: Vote = {
      uid: 'vote-uid',
      name: 'Node-safe vote',
      project_uid: 'project-uid',
      status: PollStatus.ACTIVE,
      end_time: '2026-06-01T00:00:00Z',
      num_response_received: 1,
      total_voting_request_invitations: 2,
    };

    expect(participation.computeVoteRowParticipation(vote).percent).toBe(50);
    expect(results.votePermalinkPath('abc')).toBe('/votes/abc');
    expect(quorum.getVoteQuorumProgress({ ...vote, poll_type: PollType.MAJORITY, quorum_percentage: 50 }, Date.parse('2026-05-01T00:00:00Z'))?.met).toBe(true);
    expect(
      listOutcome.buildVoteListOutcome(
        { poll_type: PollType.GENERIC },
        { poll_results: [], comment_results: [], num_recipients: 2, num_votes_cast: 0, poll_end_time: vote.end_time, results_held: true }
      ).state
    ).toBe('held');
    expect(nextStep.collectVoteSummaryAttention([vote], Date.parse('2026-05-30T00:00:00Z')).closingSoonCandidates).toHaveLength(1);
    expect(pendingChanges.recordVoteClosed(VOTE_PENDING_CHANGES_EMPTY, vote, true).closedDeadlinesSinceSummary).toEqual([vote.end_time]);
  });

  it.each(NODE_SAFE_FILES)('%s has no @angular or date-fns import', (file) => {
    const source = readFileSync(join(__dirname, file), 'utf8');
    expect(source).not.toMatch(/from\s+['"](@angular\/|date-fns)/);
  });
});
