// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PollStatus, Vote, VoteResponseStatus } from '@lfx-one/shared';

export const NOW = Date.parse('2026-10-09T12:00:00Z');
export const vote = (uid: string, overrides: Partial<Vote> = {}): Vote => ({
  uid,
  name: `Board ${uid}`,
  project_uid: 'synthetic-project',
  committee_name: 'Alpha Group',
  status: PollStatus.ACTIVE,
  response_status: VoteResponseStatus.AWAITING_RESPONSE,
  end_time: '2026-10-12T12:00:00Z',
  ...overrides,
});
export const VOTES = [
  vote('z', { end_time: '2026-10-15T12:00:00Z' }),
  vote('a'),
  vote('responded', { response_status: VoteResponseStatus.RESPONDED }),
  vote('distant', { end_time: '2026-11-01T12:00:00Z' }),
  vote('other', { committee_name: 'Other Group' }),
  vote('unrelated', { name: 'Budget' }),
  vote('ended', { status: PollStatus.ENDED }),
];
// VOTES in the default Closing soonest order (#6568): equal deadlines break ties by uid, then later deadlines, then ended votes.
export const VOTES_CLOSING_SOONEST = ['a', 'other', 'responded', 'unrelated', 'z', 'distant', 'ended'];
export const ACTIVE_VOTES_CLOSING_SOONEST = VOTES_CLOSING_SOONEST.filter((uid) => uid !== 'ended');
export const GROUPS = [
  { label: 'All Groups', value: null },
  { label: 'Alpha Group', value: 'Alpha Group' },
  { label: 'Other Group', value: 'Other Group' },
];
