// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { metaCostCapFromText, metaCostCapRefusal } from './campaign-meta-cost-cap.utils';

describe('metaCostCapFromText (#7989)', () => {
  it.each([
    [' ', undefined],
    [' 12.50 ', 12.5],
    ['1e3', Number.NaN],
    ['0x10', Number.NaN],
    ['12.505', Number.NaN],
    ['-5', Number.NaN],
  ])('%j: %j', (typed, expected) => {
    expect(metaCostCapFromText(typed)).toEqual(expected);
  });
});

describe('metaCostCapRefusal (#7989)', () => {
  it.each<[string, unknown, Record<string, unknown>]>([
    ['traffic', 5, { objective: 'traffic', budgetUsd: 100 }],
    ['no objective, which runs as traffic', 5, { budgetUsd: 100 }],
    ['just below the budget', 99.99, { objective: 'conversions', budgetUsd: 100 }],
    ['whole cents despite float error', 100.3, { budgetUsd: 500 }],
    ['the largest amount', 1_000_000, { budgetUsd: 2_000_000 }],
    ['no readable budget', 5, { objective: 'leads' }],
    ['a zero budget, refused on its own', 5, { budgetUsd: 0 }],
    ['automatic bidding and empty neighbours', 5, { bidding: { strategy: 'automatic' }, valueBidding: null, adSchedule: null }],
  ])('takes %s', (_name, value, meta) => {
    expect(metaCostCapRefusal(value, meta)).toBeNull();
  });

  it.each<[string, unknown, Record<string, unknown>, string]>([
    ['text', '5', {}, 'above 0'],
    ['zero', 0, {}, 'above 0'],
    ['a negative amount', -1, {}, 'above 0'],
    ['NaN', Number.NaN, {}, 'above 0'],
    ['an amount over the ceiling', 1_000_001, { budgetUsd: 9_000_000 }, 'at most 1,000,000'],
    ['a fraction of a cent', 5.005, {}, 'finer than a cent'],
    ['manual bidding', 5, { bidding: { strategy: 'manual', bidAmount: 2 } }, "can't be used with manual bidding"],
    ['value bidding', 5, { objective: 'conversions', valueBidding: {} }, "can't be used with the purchase value switch"],
    ['an ad schedule', 5, { adSchedule: { days: [1] } }, "can't be used with an ad schedule"],
    ['awareness, any case', 5, { objective: ' Awareness ' }, 'the Awareness objective'],
    ['the budget itself', 100, { budgetUsd: 100 }, 'must be below the budget'],
  ])('refuses %s', (_name, value, meta, message) => {
    const refusal = metaCostCapRefusal(value, meta);
    expect(refusal?.field).toBe('metaConfig.costCap');
    expect(refusal?.message).toContain(message);
  });
});
