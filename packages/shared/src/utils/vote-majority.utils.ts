// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { VOTE_MAJORITY_PERCENT_MAX, VOTE_MAJORITY_PERCENT_MIN } from '../constants/vote.constants';
import { PollType } from '../enums/poll.enum';
import type { VoteLinkBallot, VoteMajorityRuleChoice, VoteMajorityRules } from '../interfaces/poll.interface';
import { toMajorityRules } from './majority-results.utils';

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
 * Rules a voter-facing Majority ballot explains (#6484)
 * @param source - A `Vote` or a `VoteLinkBallot`; a missing source reads as not Majority
 * @param requireStoredRule - Suppress unknown link rules unless a stored rule is present or the producer confirms
 * complete rule state with `majority_rules_available: true` (#6550), including a known no-rules ballot
 * @returns The quorum and winning threshold of a Majority ballot, otherwise `null` (plurality and ranked ballots get no note)
 */
export function toMajorityBallotRules(
  source: Partial<Pick<VoteLinkBallot, 'poll_type' | 'quorum_percentage' | 'winning_threshold_percentage' | 'majority_rules_available'>> | null | undefined,
  requireStoredRule = false
): VoteMajorityRules | null {
  if (source?.poll_type !== PollType.MAJORITY) return null;
  const rules = toMajorityRules(source);
  if (requireStoredRule && source.majority_rules_available !== true && rules.quorumPercentage === null && rules.winningThresholdPercentage === null) {
    return null;
  }
  return rules;
}

/**
 * Sentences of the "How this vote is decided" note on a Majority ballot (#6484)
 * @description Thresholds read "N% or more", matching the inclusive checks in `majority-results.utils.ts`. An abstention
 * counts toward turnout but not toward any option's share, so its sentence appears only when the voter can abstain.
 * @param rules - The ballot's rules from {@link toMajorityBallotRules}
 * @param allowAbstain - Whether the vote allows abstaining
 * @returns The quorum sentence, the threshold sentence and, when abstaining is allowed, the abstention sentence
 */
export function describeMajorityBallotRules(rules: VoteMajorityRules, allowAbstain: boolean): string[] {
  const lines = [
    rules.quorumPercentage === null
      ? 'No minimum turnout: the vote counts however many eligible voters take part.'
      : `This vote counts only if ${rules.quorumPercentage}% or more of eligible voters take part.`,
    rules.winningThresholdPercentage === null
      ? 'The option with more votes than every other option wins. Tied leaders do not produce a winner.'
      : `The option with more votes than every other option wins if it receives ${rules.winningThresholdPercentage}% or more of the votes cast for an option. Tied leaders do not produce a winner.`,
  ];
  if (allowAbstain) lines.push('Abstaining counts toward turnout but not toward any option.');
  return lines;
}
