// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignServiceCampaignMetrics } from '../interfaces/campaign.interface';
import { redditLiveCounterExtras } from './campaign-reddit-live-metrics.utils';

const base: CampaignServiceCampaignMetrics = {
  campaign_id: 'c-1',
  platform_campaign_id: 't2_abc',
  window: 'last_30_days',
  impressions: 10_000,
  clicks: 200,
  cost_micros: 150_000_000,
  ctr: 0.02,
  conversions_status: 'unavailable',
};

const keys = (metrics: CampaignServiceCampaignMetrics, platform = 'reddit-ads'): string[] =>
  redditLiveCounterExtras(metrics, platform).map((extra) => extra.key);

describe('redditLiveCounterExtras', () => {
  it('lists every measured counter in display order, formatted', () => {
    const extras = redditLiveCounterExtras(
      {
        ...base,
        conversions_status: 'reported',
        conversions: 12,
        reach: 41_000,
        frequency: 2.456,
        engaged_clicks: 120,
        video_started: 4000,
        video_watched_3_seconds: 3100,
        video_watched_25_percent: 2500,
        video_watched_50_percent: 2200,
        video_watched_75_percent: 1500,
        video_watched_100_percent: 500,
      },
      'reddit-ads'
    );
    expect(extras).toEqual([
      { key: 'cpa', label: 'CPA (ad account currency)', value: '12.50' },
      { key: 'reach', label: 'Reach', value: '41,000' },
      { key: 'frequency', label: 'Frequency', value: '2.46' },
      { key: 'engagedClicks', label: 'Engaged clicks', value: '120' },
      { key: 'videoStarted', label: 'Video starts', value: '4,000' },
      { key: 'videoWatched3Seconds', label: 'Watched 3s', value: '3,100' },
      { key: 'videoWatched25Percent', label: 'Watched 25%', value: '2,500' },
      { key: 'videoWatched50Percent', label: 'Watched 50%', value: '2,200' },
      { key: 'videoWatched75Percent', label: 'Watched 75%', value: '1,500' },
      { key: 'videoWatched100Percent', label: 'Watched 100%', value: '500' },
    ]);
  });

  it('lists nothing when campaign-service sent none of the fields (flags off)', () => {
    expect(keys(base)).toEqual([]);
  });

  it('shows a present 0 as a measurement', () => {
    expect(redditLiveCounterExtras({ ...base, engaged_clicks: 0, reach: 0, frequency: 0 }, 'reddit-ads')).toEqual([
      { key: 'reach', label: 'Reach', value: '0' },
      { key: 'frequency', label: 'Frequency', value: '0.00' },
      { key: 'engagedClicks', label: 'Engaged clicks', value: '0' },
    ]);
  });

  it.each([
    { name: 'conversions not reported', metrics: { ...base, conversions_status: 'incomplete' as const, conversions: 4 } },
    { name: 'reported without a total', metrics: { ...base, conversions_status: 'reported' as const } },
    { name: 'zero conversions', metrics: { ...base, conversions_status: 'reported' as const, conversions: 0 } },
    { name: 'negative cost', metrics: { ...base, conversions_status: 'reported' as const, conversions: 3, cost_micros: -1 } },
  ])('gives no CPA when $name', ({ metrics }) => {
    expect(keys(metrics)).not.toContain('cpa');
  });

  it('gives a CPA of 0.00 when a reported conversion cost nothing', () => {
    expect(redditLiveCounterExtras({ ...base, cost_micros: 0, conversions_status: 'reported', conversions: 2 }, 'reddit-ads')).toEqual([
      { key: 'cpa', label: 'CPA (ad account currency)', value: '0.00' },
    ]);
  });

  it('hides a value that is negative or not a finite number', () => {
    expect(keys({ ...base, reach: -5, frequency: Number.NaN, video_started: Number.POSITIVE_INFINITY })).toEqual([]);
  });

  it('lists nothing for any other platform, even when the fields are there', () => {
    expect(keys({ ...base, conversions_status: 'reported', conversions: 3, reach: 100 }, 'meta-ads')).toEqual([]);
  });
});
