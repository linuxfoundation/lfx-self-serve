// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignBudgetOverview } from './campaign-budget-overview.utils';

describe('campaignBudgetOverview (#6869, A2)', () => {
  it('adds daily and lifetime budgets over the flight and says what is left of the brief total', () => {
    const overview = campaignBudgetOverview(
      [
        { platform: 'google-ads', amount: 150, period: 'daily' },
        { platform: 'linkedin-ads', amount: 3000, period: 'lifetime' },
        { platform: 'reddit-ads', amount: 1000, period: 'lifetime' },
      ],
      20000,
      66
    );
    expect(overview.rows.map((r) => [r.label, r.flightTotal, r.sharePct])).toEqual([
      ['Google Ads', 9900, 50],
      ['LinkedIn', 3000, 15],
      ['Reddit', 1000, 5],
    ]);
    expect(overview).toMatchObject({ flightDays: 66, briefTotal: 20000, plannedTotal: 13900, remaining: 6100, left: 6100, overBy: null });
  });

  it('reports how far over the plan the rows go as a negative remainder', () => {
    // The reviewer's case: the whole $20,000 on Search at a daily rate over a longer flight.
    const overview = campaignBudgetOverview([{ platform: 'google-ads', amount: 400, period: 'daily' }], 20000, 66);
    expect(overview).toMatchObject({ plannedTotal: 26400, remaining: -6400, left: null, overBy: 6400 });
    expect(overview.rows[0].sharePct).toBe(132);
  });

  it('never shows a partial sum as the whole', () => {
    for (const channel of [
      { platform: 'meta-ads' as const, amount: null, period: 'daily' as const },
      { platform: 'microsoft-ads' as const, amount: 20, period: 'daily' as const, openEnded: true },
    ]) {
      const overview = campaignBudgetOverview([{ platform: 'google-ads', amount: 100, period: 'daily' }, channel], 20000, 10);
      expect(overview.rows[1].flightTotal).toBeNull();
      expect(overview.rows[1].sharePct).toBeNull();
      expect(overview.rows[1].noEndDate).toBe(channel.openEnded === true);
      expect(overview).toMatchObject({ plannedTotal: null, remaining: null, left: null, overBy: null });
    }
  });

  it('keeps lifetime totals without a flight, and leaves daily ones and every share without their inputs', () => {
    const noFlight = campaignBudgetOverview(
      [
        { platform: 'linkedin-ads', amount: 500, period: 'lifetime' },
        { platform: 'twitter-ads', amount: 10, period: 'daily' },
      ],
      1000,
      null
    );
    expect(noFlight.rows.map((r) => r.flightTotal)).toEqual([500, null]);
    expect(noFlight.flightDays).toBeNull();

    const noTotal = campaignBudgetOverview([{ platform: 'linkedin-ads', amount: 500, period: 'lifetime' }], null, 5);
    expect(noTotal).toMatchObject({ briefTotal: null, plannedTotal: 500, remaining: null });
    expect(noTotal.rows[0].sharePct).toBeNull();
  });

  it.each([
    ['a fractional day count', 2.5],
    ['zero days', 0],
    ['a negative day count', -3],
  ])('treats %s as no flight', (_name, days) => {
    expect(campaignBudgetOverview([{ platform: 'google-ads', amount: 10, period: 'daily' }], 100, days).flightDays).toBeNull();
  });

  it('drops amounts that are not usable numbers and rounds to the cent', () => {
    const overview = campaignBudgetOverview(
      [
        { platform: 'google-ads', amount: Number.NaN, period: 'daily' },
        { platform: 'meta-ads', amount: -5, period: 'lifetime' },
        { platform: 'reddit-ads', amount: 33.333, period: 'daily' },
        // A cleared budget field holds 0: not entered, so no sum is shown as the whole.
        { platform: 'linkedin-ads', amount: 0, period: 'lifetime' },
      ],
      0,
      3
    );
    expect(overview.rows.map((r) => r.amount)).toEqual([null, null, 33.333, null]);
    expect(overview.rows[2].flightTotal).toBe(100);
    expect(overview.plannedTotal).toBeNull();
    expect(overview.briefTotal).toBeNull();
  });

  it('counts one day fewer for a platform that stops at the start of the end date', () => {
    const overview = campaignBudgetOverview(
      [
        { platform: 'google-ads', amount: 100, period: 'daily' },
        { platform: 'twitter-ads', amount: 100, period: 'daily', endDayExcluded: true },
      ],
      1000,
      2
    );
    expect(overview.rows.map((r) => r.flightTotal)).toEqual([200, 100]);
    expect(overview.endDayExcludedNote).toBe('X stops at the start of the end day, so a daily budget there counts one day fewer.');
  });

  it('marks a daily budget with no end date even before the flight is set', () => {
    const overview = campaignBudgetOverview([{ platform: 'microsoft-ads', amount: 20, period: 'daily', openEnded: true }], 1000, null);
    expect(overview.rows[0]).toMatchObject({ flightTotal: null, noEndDate: true });
  });

  it('keeps cents in what is left or over', () => {
    expect(campaignBudgetOverview([{ platform: 'google-ads', amount: 16.67, period: 'daily' }], 500, 30)).toMatchObject({ left: null, overBy: 0.1 });
  });

  it('has no planned total with no rows', () => {
    expect(campaignBudgetOverview([], 1000, 5)).toMatchObject({ rows: [], plannedTotal: null, remaining: null });
  });
});
