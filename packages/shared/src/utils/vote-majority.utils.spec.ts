// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { parseMajorityPercent, resolveMajorityRuleValue } from './vote-majority.utils';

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
