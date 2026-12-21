// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignServiceCreativePerformance } from '../interfaces/campaign.interface';
import { CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED as CREATIVE_PERFORMANCE_NOT_MEASURED } from '../constants/campaign-creative-performance.constants';
import { buildCreativePerformanceTable } from './campaign-linkedin-creative-performance.utils';

function read(overrides: Partial<CampaignServiceCreativePerformance> = {}): CampaignServiceCreativePerformance {
  return {
    campaign_id: 'c1',
    platform_campaign_id: '777',
    platform: 'linkedin-ads',
    days: 30,
    window_start: '2026-11-20',
    window_end: '2026-12-19',
    currency: 'EUR',
    read_at: '2026-12-19T10:00:00Z',
    creatives: [],
    ...overrides,
  };
}

describe('buildCreativePerformanceTable', () => {
  it('formats every reported figure and keeps the read order', () => {
    const table = buildCreativePerformanceTable(
      read({
        creatives: [
          { creative_id: '9', impressions: 12000, clicks: 84, ctr: 0.7, spend: 1234.5, conversions: 3, leads: 0 },
          { creative_id: '4', impressions: 500, clicks: 2, ctr: 0.4, spend: 0 },
        ],
      })
    );
    expect(table.rows).toEqual([
      { creativeId: '9', impressions: '12,000', clicks: '84', ctr: '0.70%', spend: '1,234.50', conversions: '3', leads: '0', engagement: [] },
      {
        creativeId: '4',
        impressions: '500',
        clicks: '2',
        ctr: '0.40%',
        spend: '0.00',
        conversions: CREATIVE_PERFORMANCE_NOT_MEASURED,
        leads: CREATIVE_PERFORMANCE_NOT_MEASURED,
        engagement: [],
      },
    ]);
    expect(table.spendLabel).toBe('Spend (EUR)');
    expect(table.windowLabel).toBe('20 Nov – 19 Dec 2026 (UTC)');
  });

  it.each([
    ['absent spend', { creative_id: '1', impressions: 1, clicks: 0, ctr: 0 }, 'spend'],
    ['negative leads', { creative_id: '1', impressions: 1, clicks: 0, ctr: 0, spend: 1, leads: -1 }, 'leads'],
  ] as const)('reads %s as not measured, never 0', (_name, row, field) => {
    expect(buildCreativePerformanceTable(read({ creatives: [row] })).rows[0][field]).toBe(CREATIVE_PERFORMANCE_NOT_MEASURED);
  });

  it.each([
    [undefined, 'Spend (currency not reported)'],
    ['eur', 'Spend (currency not reported)'],
  ])('names no currency it was not given (%s)', (currency, label) => {
    expect(buildCreativePerformanceTable(read({ currency })).spendLabel).toBe(label);
  });

  it('names both years across a year end, and passes odd dates through', () => {
    expect(buildCreativePerformanceTable(read({ window_start: '2026-12-01', window_end: '2027-01-05' })).windowLabel).toBe('1 Dec 2026 – 5 Jan 2027 (UTC)');
    expect(buildCreativePerformanceTable(read({ window_start: 'x', window_end: '2027-01-05' })).windowLabel).toBe('x – 2027-01-05 (UTC)');
  });

  it('refuses a read with no creatives list rather than calling it empty', () => {
    const malformed = read();
    // @ts-expect-error -- `creatives` is required; this models an upstream answer that lacks it.
    delete malformed.creatives;
    expect(() => buildCreativePerformanceTable(malformed)).toThrow();
    expect(buildCreativePerformanceTable(read({ creatives: [] })).rows).toEqual([]);
  });

  it("adds engagement columns by the creatives' format, and none from an older campaign-service (#7549)", () => {
    const table = buildCreativePerformanceTable(
      read({
        creatives: [
          { creative_id: '9', impressions: 900, clicks: 9, ctr: 1, engagement: { video_views: 300, landing_page_clicks: 7, reach: 200, frequency: 4.5 } },
          { creative_id: '4', impressions: 100, clicks: 1, ctr: 1, engagement: { video_views: 0 } },
        ],
      })
    );
    expect(table.engagementColumns.map((c) => c.key)).toEqual(['videoViews', 'videoCompletions', 'landingPageClicks', 'reach', 'frequency']);
    // One campaign, one format: the unviewed creative reads 0 views, not a dash.
    expect(table.rows.map((r) => r.engagement)).toEqual([
      ['300', 'Not measured', '7', '200', '4.5'],
      ['0', 'Not measured', 'Not measured', 'Not measured', 'Not measured'],
    ]);
    const older = buildCreativePerformanceTable(read({ creatives: [{ creative_id: '9', impressions: 1, clicks: 0, ctr: 0 }] }));
    expect(older.engagementColumns).toEqual([]);
    expect(older.rows[0].engagement).toEqual([]);
  });

  it("adds the format's columns from the campaign name when every creative reports 0 (#7549)", () => {
    const table = buildCreativePerformanceTable(
      read({ creatives: [{ creative_id: '9', impressions: 10, clicks: 0, ctr: 0, engagement: { video_views: 0 } }] }),
      'Motion'
    );
    expect(table.engagementColumns.map((c) => c.key)).toEqual(['videoViews', 'videoCompletions']);
    expect(table.rows[0].engagement).toEqual(['0', 'Not measured']);
  });
});
