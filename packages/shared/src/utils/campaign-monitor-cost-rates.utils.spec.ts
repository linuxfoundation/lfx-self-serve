// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { campaignMonitorCostPerConversion, campaignMonitorCostRates, hasMeasuredMonitorConversions } from './campaign-monitor-cost-rates.utils';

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

describe('campaignMonitorCostPerConversion (#7970)', () => {
  const row = { spend: 100, conversions: 4 };

  it.each([
    { name: 'spend over conversions', row, currency: usd, text: '$25.00' },
    { name: 'measured, but none in the period: dash', row: { ...row, conversions: 0, conversionsMeasured: true }, currency: usd, text: '—' },
    { name: 'conversions not measured: dash', row: { ...row, conversionsMeasured: false }, currency: usd, text: '—' },
    { name: 'row not read: dash', row: { ...row, fetchFailed: true }, currency: usd, text: '—' },
    { name: 'unknown currency: dash', row, currency: null, text: '—' },
  ])('$name', ({ row: input, currency, text }) => {
    expect(campaignMonitorCostPerConversion(input, currency)).toEqual({ text, className: text === '—' ? 'text-gray-500' : 'text-gray-700' });
  });

  it.each([
    { name: 'one measured row is enough', rows: [{ ...row, conversionsMeasured: false }, row], expected: true },
    { name: 'none measured', rows: [{ ...row, conversionsMeasured: false }], expected: false },
    { name: 'a row that was not read does not count', rows: [{ ...row, fetchFailed: true }], expected: false },
    { name: 'no rows', rows: [], expected: false },
  ])('has measured conversions: $name', ({ rows, expected }) => {
    expect(hasMeasuredMonitorConversions(rows)).toBe(expected);
  });
});
