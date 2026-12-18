// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignMonitorCostRates } from './campaign-monitor-cost-rates.utils';

const usd = (n: number): string => `$${n.toFixed(2)}`;

describe('campaignMonitorCostRates', () => {
  it.each([
    { name: 'both rates', spend: 50, clicks: 20, impressions: 10_000, currency: usd, cpc: '$2.50', cpm: '$5.00' },
    { name: 'no clicks: CPC is a dash, CPM still computed', spend: 12, clicks: 0, impressions: 4000, currency: usd, cpc: '—', cpm: '$3.00' },
    { name: 'no delivery: both dashes', spend: 0, clicks: 0, impressions: 0, currency: usd, cpc: '—', cpm: '—' },
    { name: 'zero spend with delivery is a real 0', spend: 0, clicks: 5, impressions: 1000, currency: usd, cpc: '$0.00', cpm: '$0.00' },
    { name: 'unknown currency: both dashes', spend: 50, clicks: 20, impressions: 10_000, currency: null, cpc: '—', cpm: '—' },
    { name: 'negative denominator: dash', spend: 50, clicks: -1, impressions: -1, currency: usd, cpc: '—', cpm: '—' },
    { name: 'non-finite spend: dash', spend: Number.NaN, clicks: 20, impressions: 10_000, currency: usd, cpc: '—', cpm: '—' },
  ])('$name', ({ spend, clicks, impressions, currency, cpc, cpm }) => {
    const cells = campaignMonitorCostRates(spend, clicks, impressions, currency);
    expect(cells.cpc.text).toBe(cpc);
    expect(cells.cpm.text).toBe(cpm);
    expect(cells.cpc.className).toBe(cpc === '—' ? 'text-gray-500' : 'text-gray-700');
    expect(cells.cpm.className).toBe(cpm === '—' ? 'text-gray-500' : 'text-gray-700');
  });
});
