// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PollType } from '../enums/poll.enum';
import type { VoteLinkBallot, VoteMajorityRules } from '../interfaces/poll.interface';
import { describeMajorityBallotRules, parseMajorityPercent, resolveMajorityRuleValue, toMajorityBallotRules } from './vote-majority.utils';

describe('parseMajorityPercent (#6303)', () => {
  it.each([
    [1, 1],
    [100, 100],
    [60, 60],
    ['66', 66],
    [0, null],
    [101, null],
    [50.5, null],
    ['', null],
    [' ', null],
    [null, null],
    [undefined, null],
    [Number.NaN, null],
  ])('%j -> %j', (value, expected) => {
    expect(parseMajorityPercent(value)).toBe(expected);
  });
});

describe('resolveMajorityRuleValue (#6303)', () => {
  it.each([
    [50, null, 50],
    [75, 60, 75],
    [null, 60, null],
    [undefined, 60, null],
    ['custom', 60, 60],
    ['custom', '66', 66],
    ['custom', 0, null],
    ['custom', null, null],
  ] as const)('%j with custom %j -> %j', (choice, custom, expected) => {
    expect(resolveMajorityRuleValue(choice, custom)).toBe(expected);
  });
});

type BallotRulesSource =
  | Partial<Pick<VoteLinkBallot, 'poll_type' | 'quorum_percentage' | 'winning_threshold_percentage' | 'majority_rules_available'>>
  | null
  | undefined;

describe('toMajorityBallotRules (#6484)', () => {
  const rules = (quorumPercentage: number | null, winningThresholdPercentage: number | null): VoteMajorityRules => ({
    quorumPercentage,
    winningThresholdPercentage,
  });

  it.each<[string, BallotRulesSource, boolean, VoteMajorityRules | null]>([
    ['majority with both rules', { poll_type: PollType.MAJORITY, quorum_percentage: 50, winning_threshold_percentage: 60 }, false, rules(50, 60)],
    [
      'majority with both rules, stored rule required',
      { poll_type: PollType.MAJORITY, quorum_percentage: 50, winning_threshold_percentage: 60 },
      true,
      rules(50, 60),
    ],
    ['majority with neither rule', { poll_type: PollType.MAJORITY }, false, rules(null, null)],
    ['majority with neither rule, stored rule required', { poll_type: PollType.MAJORITY }, true, null],
    ['known no-rules Majority link', { poll_type: PollType.MAJORITY, majority_rules_available: true }, true, rules(null, null)],
    ['unsupported no-rules Majority link', { poll_type: PollType.MAJORITY, majority_rules_available: false }, true, null],
    [
      'known Majority link preserves stored rules',
      { poll_type: PollType.MAJORITY, majority_rules_available: true, quorum_percentage: 50, winning_threshold_percentage: 60 },
      true,
      rules(50, 60),
    ],
    ['generic with capability marker', { poll_type: PollType.GENERIC, majority_rules_available: true }, true, null],
    ['missing poll_type with capability marker', { majority_rules_available: true }, true, null],
    ['majority with only a quorum, stored rule required', { poll_type: PollType.MAJORITY, quorum_percentage: 25 }, true, rules(25, null)],
    ['majority with only a threshold, stored rule required', { poll_type: PollType.MAJORITY, winning_threshold_percentage: 75 }, true, rules(null, 75)],
    ['generic', { poll_type: PollType.GENERIC, quorum_percentage: 50, winning_threshold_percentage: 60 }, false, null],
    ['missing poll_type', { quorum_percentage: 50, winning_threshold_percentage: 60 }, false, null],
    ['condorcet_irv', { poll_type: PollType.CONDORCET_IRV, quorum_percentage: 50 }, false, null],
    ['instant_runoff_vote', { poll_type: PollType.INSTANT_RUNOFF_VOTE, quorum_percentage: 50 }, false, null],
    ['meek_stv', { poll_type: PollType.MEEK_STV, quorum_percentage: 50 }, false, null],
    ['null source', null, false, null],
    ['undefined source', undefined, true, null],
  ])('%s', (_label, source, requireStoredRule, expected) => {
    expect(toMajorityBallotRules(source, requireStoredRule)).toEqual(expected);
  });
});

describe('describeMajorityBallotRules (#6484)', () => {
  it.each<[number | null, number | null, boolean, string[]]>([
    [
      50,
      60,
      true,
      [
        'This vote counts only if 50% or more of eligible voters take part.',
        'The option with more votes than every other option wins if it receives 60% or more of the votes cast for an option. Tied leaders do not produce a winner.',
        'Abstaining counts toward turnout but not toward any option.',
      ],
    ],
    [
      25,
      null,
      false,
      [
        'This vote counts only if 25% or more of eligible voters take part.',
        'The option with more votes than every other option wins. Tied leaders do not produce a winner.',
      ],
    ],
    [
      null,
      75,
      true,
      [
        'No minimum turnout: the vote counts however many eligible voters take part.',
        'The option with more votes than every other option wins if it receives 75% or more of the votes cast for an option. Tied leaders do not produce a winner.',
        'Abstaining counts toward turnout but not toward any option.',
      ],
    ],
    [
      null,
      null,
      false,
      [
        'No minimum turnout: the vote counts however many eligible voters take part.',
        'The option with more votes than every other option wins. Tied leaders do not produce a winner.',
      ],
    ],
  ])('quorum %j, threshold %j, abstain %j', (quorumPercentage, winningThresholdPercentage, allowAbstain, expected) => {
    expect(describeMajorityBallotRules({ quorumPercentage, winningThresholdPercentage }, allowAbstain)).toEqual(expected);
  });
});
