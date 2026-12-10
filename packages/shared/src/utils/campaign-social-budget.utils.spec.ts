// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignBriefBudgetSeedNote, campaignBriefBudgetSplit, campaignBriefBudgetWeights, dailyBudgetFlightLine } from './campaign-social-budget.utils';

describe('campaignBriefBudgetSplit', () => {
  // #6993: an even split across the selected Google, LinkedIn, Meta and Reddit; shares add up to the total to the cent.
  it.each<[string, number | null, string[], Record<string, number> | null, string | null]>([
    [
      'all four',
      20000,
      ['google-ads', 'linkedin-ads', 'meta-ads', 'reddit-ads'],
      { 'google-ads': 5000, 'linkedin-ads': 5000, 'meta-ads': 5000, 'reddit-ads': 5000 },
      'Seeded from the brief total ($20,000), split evenly across Google Ads, LinkedIn, Meta and Reddit.',
    ],
    [
      'three, with the leftover cent to the first',
      1000,
      ['reddit-ads', 'meta-ads', 'linkedin-ads'],
      { 'linkedin-ads': 333.34, 'meta-ads': 333.33, 'reddit-ads': 333.33 },
      'Seeded from the brief total ($1,000), split evenly across LinkedIn, Meta and Reddit.',
    ],
    [
      'Google plus one',
      20000.01,
      ['linkedin-ads', 'google-ads'],
      { 'google-ads': 10000.01, 'linkedin-ads': 10000 },
      'Seeded from the brief total ($20,000.01), split evenly across Google Ads and LinkedIn.',
    ],
    ['Google only', 20000, ['google-ads'], { 'google-ads': 20000 }, 'Seeded from the brief total ($20,000).'],
    ['Microsoft and X take no share', 900, ['google-ads', 'microsoft-ads', 'twitter-ads'], { 'google-ads': 900 }, 'Seeded from the brief total ($900).'],
    ['no total', null, ['google-ads', 'linkedin-ads'], null, null],
    ['a zero total', 0, ['linkedin-ads'], null, null],
    ['a total under half a cent', 0.004, ['linkedin-ads'], null, null],
    ['a non-finite total', Number.NaN, ['linkedin-ads'], null, null],
    ['no platform the split covers', 5000, ['microsoft-ads'], null, null],
  ])('%s', (_name, total, selected, shares, note) => {
    const split = campaignBriefBudgetSplit(total, selected);
    expect(split?.shares ?? null).toEqual(shares);
    expect(split?.note ?? null).toBe(note);
    if (split && total !== null) expect(Object.values(split.shares).reduce((sum, share) => sum + Math.round(share * 100), 0)).toBe(Math.round(total * 100));
  });

  it('weighs every platform the same', () => {
    expect(campaignBriefBudgetWeights(['google-ads', 'reddit-ads'])).toEqual({ 'google-ads': 1, 'reddit-ads': 1 });
  });
});

describe('campaignBriefBudgetSeedNote', () => {
  const split = campaignBriefBudgetSplit(2000, ['linkedin-ads', 'meta-ads']);
  it.each<[string, number | null | undefined, unknown, string | null]>([
    ['while the budget holds its seed', 1000, 1000, 'Seeded from the brief total ($2,000), split evenly across LinkedIn and Meta.'],
    ['not once the operator changes it', 1000, 1200, null],
    ['not for a platform the brief did not seed', undefined, 500, null],
  ])('%s', (_name, seeded, current, want) => {
    expect(campaignBriefBudgetSeedNote(split, seeded, current)).toBe(want);
  });
  it('is null with no split', () => expect(campaignBriefBudgetSeedNote(null, 1000, 1000)).toBeNull());
});

describe('dailyBudgetFlightLine', () => {
  // MS6/TW6: Microsoft counts the start and end days both; X stops at the start of the end date, so one day fewer.
  it.each<[string, number | null, string, string, boolean, boolean, string | null]>([
    ['microsoft over a 30-day flight', 500, '2027-03-01', '2027-03-30', false, false, 'About 500 a day, 15,000 over 30 days.'],
    ['microsoft on a one-day flight', 75.5, '2027-03-01', '2027-03-01', false, false, 'About 75.50 a day, 75.50 over 1 day.'],
    ['microsoft with no schedule', 500, '2027-03-01', '2027-03-30', true, false, 'About 500 a day, with no end date: it spends until the campaign is paused.'],
    ['x, end day excluded', 50, '2027-03-01', '2027-03-30', false, true, 'About 50 a day, 1,450 over 29 days, stopping at the start of the end date.'],
    ['x over two calendar days', 50, '2027-03-01', '2027-03-02', false, true, 'About 50 a day, 50 over 1 day, stopping at the start of the end date.'],
    ['x on a same-day flight leaves no day', 50, '2027-03-01', '2027-03-01', false, true, null],
    ['no budget', null, '2027-03-01', '2027-03-30', false, false, null],
    ['a cleared budget', 0, '2027-03-01', '2027-03-30', true, false, null],
    ['a reversed flight', 500, '2027-03-30', '2027-03-01', false, false, null],
    ['a blank end date', 500, '2027-03-01', '', false, false, null],
  ])('%s', (_, daily, startDate, endDate, openEnded, endDayExcluded, want) => {
    expect(dailyBudgetFlightLine({ daily, startDate, endDate, openEnded, endDayExcluded })).toBe(want);
  });
});
