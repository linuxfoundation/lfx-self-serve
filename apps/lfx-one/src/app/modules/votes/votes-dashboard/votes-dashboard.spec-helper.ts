// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, model, output } from '@angular/core';
import { PollStatus, VoteResponseStatus } from '@lfx-one/shared';
import { Vote } from '@lfx-one/shared/interfaces';

// The real drawer fetches the vote when opened; these specs only assert what the dashboard hands it.
@Component({ selector: 'lfx-vote-cast-drawer', standalone: true, template: '' })
export class StubVoteCastDrawerComponent {
  public readonly voteId = input<string | null>(null);
  public readonly listVote = input<Vote | null>(null);
  public readonly changeMode = input<boolean>(false);
  public readonly visible = model<boolean>(false);
  public readonly voteSubmitted = output<string>();
  public readonly ballotUnavailable = output<string>();
}

export const NOW = Date.parse('2026-01-10T12:00:00Z');
export const vote = (uid: string, days: number, overrides: Partial<Vote> = {}): Vote => ({
  uid,
  name: `Ballot ${uid}`,
  status: PollStatus.ACTIVE,
  end_time: new Date(NOW + days * 86400000).toISOString(),
  project_uid: 'project-a',
  parent_project_uid: 'foundation-a',
  committee_name: 'Alpha Group',
  response_status: VoteResponseStatus.AWAITING_RESPONSE,
  ...overrides,
});
export const feed = [
  vote('responded', 2, { response_status: VoteResponseStatus.RESPONDED }),
  vote('soon', 4),
  vote('later', 12),
  vote('beta', 1, { project_uid: 'project-b', committee_name: 'Beta Group' }),
  vote('blank', 3, { committee_name: '   ' }),
  vote('ended', 1, { status: PollStatus.ENDED }),
  vote('outside', 1, { project_uid: 'project-outside', parent_project_uid: 'foundation-b', committee_name: 'Outside Group' }),
];
