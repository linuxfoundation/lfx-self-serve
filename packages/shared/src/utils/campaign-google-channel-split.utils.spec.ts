// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { googleChannelBudgetSplit, googleChannelEvenPcts } from './campaign-google-channel-split.utils';

describe('googleChannelEvenPcts', () => {
  it.each([
    [[], {}],
    [['search'], { search: 100 }],
    [['search', 'display'], { search: 50, display: 50 }],
    [['search', 'demand-gen', 'display'], { search: 34, 'demand-gen': 33, display: 33 }],
    [['search', 'demand-gen', 'performance-max', 'display'], { search: 25, 'demand-gen': 25, 'performance-max': 25, display: 25 }],
  ] as const)('splits %j as %j', (channels, expected) => {
    expect(googleChannelEvenPcts(channels)).toEqual(expected);
  });
});

describe('googleChannelBudgetSplit', () => {
  it('takes the even split when nothing was edited', () => {
    expect(googleChannelBudgetSplit(['search', 'display'], {}, 100)).toEqual({
      shares: [
        { channel: 'search', pct: 50, budgetUsd: 50, flightTotalUsd: null },
        { channel: 'display', pct: 50, budgetUsd: 50, flightTotalUsd: null },
      ],
      error: null,
    });
  });

  it('uses edited shares and rounds each budget to the cent', () => {
    const split = googleChannelBudgetSplit(['search', 'demand-gen', 'display'], { search: 70, 'demand-gen': 20, display: 10 }, 33.33);
    expect(split.error).toBeNull();
    expect(split.shares.map((s) => s.budgetUsd)).toEqual([23.33, 6.67, 3.33]);
  });

  it('fills a channel with no edit with its even share', () => {
    expect(googleChannelBudgetSplit(['search', 'display'], { search: 50 }, 10).shares[1]).toEqual({
      channel: 'display',
      pct: 50,
      budgetUsd: 5,
      flightTotalUsd: null,
    });
  });

  it.each([
    ['a share of 0', { search: 0, display: 100 }, 'Give Search a whole percent between 1 and 99.'],
    ['a share of 100', { search: 100, display: 0 }, 'Give Search a whole percent between 1 and 99.'],
    ['a fractional share', { search: 50.5, display: 49.5 }, 'Give Search a whole percent between 1 and 99.'],
    ['shares under 100', { search: 40, display: 50 }, 'The budget split adds up to 90%. Make it add up to 100%.'],
    ['shares over 100', { search: 60, display: 50 }, 'The budget split adds up to 110%. Make it add up to 100%.'],
  ] as const)('refuses %s', (_label, pcts, error) => {
    expect(googleChannelBudgetSplit(['search', 'display'], pcts, 100).error).toBe(error);
  });

  it('refuses a channel left under $1 a day', () => {
    expect(googleChannelBudgetSplit(['search', 'display'], { search: 95, display: 5 }, 10).error).toBe(
      'Display gets $0.50 a day, under the $1 minimum. Raise its share or the budget.'
    );
  });

  it("leaves an empty or invalid budget to the budget field's own check", () => {
    expect(googleChannelBudgetSplit(['search', 'display'], {}, Number.NaN).error).toBeNull();
    expect(googleChannelBudgetSplit(['search', 'display'], {}, 0).error).toBeNull();
  });

  // #6823: each share's spend over the flight, so the split answers "how much goes to each".
  it.each([
    ['the even split over 66 days', {}, 300, 66, [9900, 9900]],
    ['an edited split, from each rounded daily amount', { search: 70, display: 30 }, 33.33, 10, [233.3, 100]],
    ['an unknown flight length', {}, 300, null, [null, null]],
    ['a flight of no days', {}, 300, 0, [null, null]],
    ['a fractional day count', {}, 300, 1.5, [null, null]],
    ['a daily budget that is not a number', {}, Number.NaN, 66, [null, null]],
  ] as const)('totals each share over the flight for %s', (_label, pcts, daily, days, totals) => {
    expect(googleChannelBudgetSplit(['search', 'display'], pcts, daily, days).shares.map((s) => s.flightTotalUsd)).toEqual(totals);
  });

  it('never refuses a single channel, which takes the whole budget', () => {
    expect(googleChannelBudgetSplit(['display'], { display: 5 }, 10)).toEqual({
      shares: [{ channel: 'display', pct: 5, budgetUsd: 0.5, flightTotalUsd: null }],
      error: null,
    });
  });
});
