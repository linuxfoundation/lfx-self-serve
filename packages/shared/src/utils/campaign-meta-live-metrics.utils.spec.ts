// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignServiceCampaignMetrics } from '../interfaces/campaign.interface';
import { metaLiveCounterExtras } from './campaign-meta-live-metrics.utils';
import { buildCampaignLiveCounters } from './campaign-optimize.utils';

const base: CampaignServiceCampaignMetrics = {
  campaign_id: 'c-1',
  platform_campaign_id: '555',
  window: 'last_30_days',
  impressions: 10_000,
  clicks: 200,
  cost_micros: 150_000_000,
  ctr: 0.02,
  conversions_status: 'unavailable',
};

describe('metaLiveCounterExtras', () => {
  it("lists every measured counter in display order, formatted, among a Meta campaign's live counters", () => {
    const metrics = { ...base, conversions_status: 'reported' as const, conversions: 12, reach: 41_000, frequency: 2.456, landing_page_views: 310, leads: 40 };
    expect(buildCampaignLiveCounters(metrics, 'meta-ads').extras).toEqual([
      { key: 'cpa', label: 'CPA (ad account currency)', value: '12.50' },
      { key: 'reach', label: 'Reach', value: '41,000' },
      { key: 'frequency', label: 'Frequency', value: '2.46' },
      { key: 'landing-page-views', label: 'Landing page views', value: '310' },
      { key: 'leads', label: 'Leads', value: '40' },
      { key: 'cost-per-lead', label: 'Cost per lead (ad account currency)', value: '3.75' },
    ]);
  });

  it('lists nothing campaign-service left out, and nothing on another platform', () => {
    expect(metaLiveCounterExtras(base, 'meta-ads')).toEqual([]);
    expect(metaLiveCounterExtras({ ...base, reach: 5, leads: 2 }, 'linkedin-ads')).toEqual([]);
  });

  it('shows a measured 0 leads with no cost per lead, and no value that is not a measurement', () => {
    const metrics = { ...base, leads: 0, reach: -1, frequency: Number.NaN, landing_page_views: null as unknown as number };
    expect(metaLiveCounterExtras(metrics, 'meta-ads')).toEqual([{ key: 'leads', label: 'Leads', value: '0' }]);
  });

  it('gives no cost per conversion while the conversion total is incomplete', () => {
    expect(metaLiveCounterExtras({ ...base, conversions_status: 'incomplete', conversions: 4 }, 'meta-ads')).toEqual([]);
  });
});
