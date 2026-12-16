// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MS_IN_DAY } from '../constants/meeting.constants';
import { VOTE_DEADLINE_SOON_DAYS } from '../constants/vote.constants';
import { PollStatus, PollType, VoteRowParticipationState } from '../enums/poll.enum';
import type { Vote, VoteQuorumProgress } from '../interfaces/poll.interface';
import { computeMajorityQuorumStatus, toMajorityRules } from './majority-results.utils';
import { normalizePollStatus, normalizeVotePollType } from './poll.utils';
import { computeVoteRowParticipation } from './vote-participation.utils';
import { parseMajorityPercent } from './vote-majority.utils';

// Node-safe (no Angular or date-fns): the BFF's votes summary and the browser's votes list share these rules, so the
// summary's below-quorum list and the rows the list marks amber always agree (#6781).

/**
 * Live quorum progress of an open Majority vote (#6781), from the vote's indexed counts
 * @description Null unless the vote is open, a Majority vote with a valid quorum, and has known counts against a positive electorate
 * (`computeVoteRowParticipation` PROGRESS, so a missing count is never read as 0). The counts go through the vote detail page's
 * `computeMajorityQuorumStatus`, so `votersNeeded` matches the detail page's voters-needed line for the same counts. The detail
 * page reads `/results` while rows read the search index, so a short index lag can briefly separate them. `closingSoon` is the
 * rolling rule that turns the row's deadline amber: a parseable `end_time` less than `VOTE_DEADLINE_SOON_DAYS` after `nowMs`,
 * an overdue vote that is still open included.
 * @param vote - A votes list row (query-service index) or per-vote REST payload
 * @param nowMs - Evaluation instant in epoch ms; capture it once per pass
 */
export function getVoteQuorumProgress(vote: Vote, nowMs: number): VoteQuorumProgress | null {
  if (normalizePollStatus(vote.status) !== PollStatus.ACTIVE || normalizeVotePollType(vote.poll_type) !== PollType.MAJORITY) return null;
  const rules = toMajorityRules(vote);
  const required = parseMajorityPercent(rules.quorumPercentage);
  if (required === null) return null;

  const participation = computeVoteRowParticipation(vote);
  const { responses, invited } = participation;
  if (participation.state !== VoteRowParticipationState.PROGRESS || responses === null || invited === null) return null;

  const status = computeMajorityQuorumStatus({ num_votes_cast: responses, num_recipients: invited }, rules);
  const endMs = Date.parse(vote.end_time);
  const closingSoon = Number.isFinite(endMs) && endMs - nowMs < VOTE_DEADLINE_SOON_DAYS * MS_IN_DAY;
  return {
    required,
    turnoutPercent: status.turnoutPercent,
    met: status.met,
    votersNeeded: status.votersNeeded,
    responses,
    invited,
    notResponded: Math.max(0, invited - responses),
    closingSoon,
    atRisk: !status.met && closingSoon,
  };
}

/**
 * True when an open Majority vote is below its quorum and closes within `VOTE_DEADLINE_SOON_DAYS` (#6781)
 * @description The rule behind the votes summary's `below_quorum_closing_soon` list and the amber quorum rows.
 * @param vote - A votes list row
 * @param nowMs - Evaluation instant in epoch ms
 */
export function isVoteBelowQuorumClosingSoon(vote: Vote, nowMs: number): boolean {
  return getVoteQuorumProgress(vote, nowMs)?.atRisk === true;
}
