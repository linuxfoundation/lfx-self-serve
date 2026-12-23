// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { isCompanyCodeCapacity, isCompanyCodeValue } from './event-company-codes.utils';

describe('isCompanyCodeValue', () => {
  it.each([
    ['percent', 0.5, true],
    ['percent', 100, true],
    ['percent', 100.01, false],
    ['percent', 0, false],
    ['percent', -1, false],
    ['percent', Number.NaN, false],
    ['amount', 0.01, true],
    ['amount', 1_000_000, true],
    ['amount', 1_000_000.01, false],
    ['amount', 1.005, false],
    ['amount', Number.POSITIVE_INFINITY, false],
    ['amount', '5', false],
  ] as const)('%s %s is %s', (method, value, valid) => {
    expect(isCompanyCodeValue(method, value)).toBe(valid);
  });
});

describe('isCompanyCodeCapacity', () => {
  it.each([
    [1, true],
    [32767, true],
    [32768, false],
    [0, false],
    [1.5, false],
    [null, false],
  ])('%s is %s', (capacity, valid) => {
    expect(isCompanyCodeCapacity(capacity)).toBe(valid);
  });
});
