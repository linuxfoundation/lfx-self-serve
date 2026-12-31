// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { DAILY_PERFORMANCE_RANGE_REFUSALS } from '../constants/campaign-daily-performance.constants';
import type { CampaignServiceDailyPerformance } from '../interfaces/campaign-daily-performance.interface';
import { buildDailyPerformanceTable, dailyPerformanceRange } from './campaign-daily-performance.utils';

const read = (over: Partial<CampaignServiceDailyPerformance> = {}): CampaignServiceDailyPerformance => ({
  campaign_id: 'c-1',
  platform_campaign_id: '777',
  platform: 'meta-ads',
  days: 30,
  window_start: '2026-11-20',
  window_end: '2026-12-19',
  currency: 'USD',
  read_at: '2026-12-19T10:00:00Z',
  daily: [{ date: '2026-11-20', impressions: 1840, clicks: 41, ctr: 2.2282, spend: 1096.4, conversions: 0 }],
  ...over,
});

describe('buildDailyPerformanceTable (#7965)', () => {
  it('lists each day as text, a reported 0 included, and does not call the days UTC', () => {
    expect(buildDailyPerformanceTable(read())).toEqual({
      rows: [{ date: '2026-11-20', day: '20 Nov 2026', impressions: '1,840', clicks: '41', ctr: '2.23%', spend: '1,096.40', conversions: '0' }],
      spendLabel: 'Spend (USD)',
      windowLabel: '20 Nov – 19 Dec 2026',
    });
  });

  it('says what was not reported, never 0', () => {
    const table = buildDailyPerformanceTable(read({ currency: undefined, daily: [{ date: '2026-11-20', impressions: 5, clicks: 0, ctr: 0 }] }));
    expect(table.spendLabel).toBe('Spend (currency not reported)');
    expect(table.rows[0]).toMatchObject({ clicks: '0', ctr: '0.00%', spend: 'Not measured', conversions: 'Not measured' });
  });

  it('treats an answer with no days list as a failed read, and an empty one as no delivery', () => {
    expect(() => buildDailyPerformanceTable(read({ daily: undefined }))).toThrow();
    expect(buildDailyPerformanceTable(read({ daily: [] })).rows).toEqual([]);
  });
});

describe('dailyPerformanceRange (#7969)', () => {
  const now = new Date('2026-12-31T23:30:00Z');

  it('asks for the default window with no days, and for the days when both are given, one day included', () => {
    expect(dailyPerformanceRange('', '', now)).toEqual({ range: null, refusal: '' });
    expect(dailyPerformanceRange('2026-11-01', '2026-11-30', now)).toEqual({ range: { startDate: '2026-11-01', endDate: '2026-11-30' }, refusal: '' });
    expect(dailyPerformanceRange('2026-12-31', '2026-12-31', now).refusal).toBe('');
  });

  it.each([
    ['only a first day', '2026-11-01', '', 'incomplete'],
    ['only a last day', '', '2026-11-30', 'incomplete'],
    ['a day that does not exist', '2026-02-30', '2026-03-01', 'invalid'],
    ['a first day after the last', '2026-11-30', '2026-11-01', 'order'],
    ['a last day after today in UTC', '2026-12-01', '2027-01-01', 'future'],
    // 37 months before 31 December is 30 November: the start must be after it.
    ['a first day Meta no longer keeps', '2023-11-30', '2023-12-31', 'tooOld'],
  ] as const)('refuses %s', (_name, start, end, refusal) => {
    expect(dailyPerformanceRange(start, end, now)).toEqual({ range: null, refusal: DAILY_PERFORMANCE_RANGE_REFUSALS[refusal] });
  });

  it('takes the first day Meta still keeps', () => {
    expect(dailyPerformanceRange('2023-12-01', '2023-12-31', now).refusal).toBe('');
  });
});
