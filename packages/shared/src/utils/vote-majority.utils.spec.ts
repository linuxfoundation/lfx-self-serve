// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { formatMajorityQuorumVotersHint, majorityQuorumVotersRequired, parseMajorityPercent, resolveMajorityRuleValue } from './vote-majority.utils';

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

describe('majorityQuorumVotersRequired (#6488)', () => {
  it.each([
    [50, 20, 10],
    [50, 21, 11],
    [33, 20, 7],
    [100, 3, 3],
    [1, 1, 1],
    [50, 0, 0],
  ])('%j%% of %j -> %j', (quorum, voters, expected) => {
    expect(majorityQuorumVotersRequired(quorum, voters)).toBe(expected);
  });
});

describe('formatMajorityQuorumVotersHint (#6488)', () => {
  it.each([
    [50, 20, '50% = 10 of 20 eligible voters must take part'],
    [100, 1, '100% = 1 of 1 eligible voter must take part'],
    [null, 20, null],
    [50, null, null],
    [50, 0, null],
  ] as const)('%j%% of %j -> %j', (quorum, voters, expected) => {
    expect(formatMajorityQuorumVotersHint(quorum, voters)).toBe(expected);
  });
});
