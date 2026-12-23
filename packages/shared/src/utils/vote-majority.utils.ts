// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { VOTE_MAJORITY_PERCENT_MAX, VOTE_MAJORITY_PERCENT_MIN } from '../constants/vote.constants';
import type { VoteMajorityRuleChoice } from '../interfaces/poll.interface';

// Framework-free on purpose: the Majority validator, the request builders and the review step all read rules through here.

/**
 * Reads a custom Majority quorum or threshold (#6303) as a whole percentage ITX accepts.
 * @param value - Raw control value (a number from a number input, or a numeric string)
 * @returns The integer from {@link VOTE_MAJORITY_PERCENT_MIN} to {@link VOTE_MAJORITY_PERCENT_MAX}, otherwise `null`
 */
export function parseMajorityPercent(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed)) return null;
  return parsed >= VOTE_MAJORITY_PERCENT_MIN && parsed <= VOTE_MAJORITY_PERCENT_MAX ? parsed : null;
}

/**
 * Percentage a Majority rule select resolves to (#6303), as the request builders send it and the review step shows it
 * @param choice - The rule select's value: a preset percentage, `'custom'`, or `null` for None
 * @param custom - The Custom input's raw value
 * @returns A preset as-is, Custom as its valid typed number, otherwise `null` (None, or an invalid custom number)
 */
export function resolveMajorityRuleValue(choice: VoteMajorityRuleChoice | undefined, custom: unknown): number | null {
  if (choice === 'custom') return parseMajorityPercent(custom);
  return typeof choice === 'number' ? choice : null;
}

/**
 * Fewest voters who must take part for a Majority quorum to be met (#6488)
 * @description The smallest turnout that passes the raw quorum check `cast * 100 >= required * recipients` in
 * `computeMajorityQuorumStatus` (`majority-results.utils.ts`), so the create form and the results agree.
 * @param quorumPercent - Quorum as a whole percentage
 * @param eligibleVoters - How many people the vote would go to
 * @returns `Math.ceil(quorumPercent * eligibleVoters / 100)`
 */
export function majorityQuorumVotersRequired(quorumPercent: number, eligibleVoters: number): number {
  return Math.ceil((quorumPercent * eligibleVoters) / 100);
}

/**
 * Create-form hint that puts a Majority quorum in people (#6488), e.g. "50% = 10 of 20 eligible voters must take part"
 * @param quorumPercent - The resolved quorum, or `null` when none is set or a Custom value is invalid
 * @param eligibleVoters - The group's eligible voter count, or `null` while it is unknown
 * @returns The hint, or `null` when either value is unknown or no one is eligible
 */
export function formatMajorityQuorumVotersHint(quorumPercent: number | null, eligibleVoters: number | null): string | null {
  if (quorumPercent === null || eligibleVoters === null || eligibleVoters < 1) return null;
  const needed = majorityQuorumVotersRequired(quorumPercent, eligibleVoters);
  const noun = eligibleVoters === 1 ? 'voter' : 'voters';
  return `${quorumPercent}% = ${needed} of ${eligibleVoters} eligible ${noun} must take part`;
}
