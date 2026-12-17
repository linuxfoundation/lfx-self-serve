// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { CampaignMetrics, KeywordMetrics } from '../interfaces/campaign.interface';
import {
  buildGoogleKeywordCsvRows,
  buildGoogleMonitorCampaignCsvRows,
  googleCampaignChannelFromAdFormat,
  googleLegacyActionAdvice,
  googleMonitorCsvFilename,
  isGoogleDisplayTableCampaign,
} from './campaign-google-monitor.utils';

describe('isGoogleDisplayTableCampaign (#7379)', () => {
  it.each([
    ['DG Display', true],
    ['Display', true],
    [' dg display ', true],
    ['PMax', false],
    ['Video', false],
    ['Search', false],
    // A name outside the convention carries no channel and is not guessed into the table.
    ['', false],
    ['Brand', false],
  ])('%j -> %s', (adFormat, expected) => {
    expect(isGoogleDisplayTableCampaign(adFormat)).toBe(expected);
  });

  it('reads each channel from its whole token', () => {
    expect(googleCampaignChannelFromAdFormat('DG Display')).toBe('demand-gen');
    expect(googleCampaignChannelFromAdFormat('pmax')).toBe('performance-max');
    expect(googleCampaignChannelFromAdFormat(undefined)).toBeNull();
  });
});

describe('googleLegacyActionAdvice (#7379)', () => {
  it.each(['limited', 'underspending', 'high_cpc'] as const)('advises keywords on Search only for %s', (rule) => {
    expect(googleLegacyActionAdvice(rule, true)).toMatch(/keyword/i);
    expect(googleLegacyActionAdvice(rule, false)).not.toMatch(/keyword/i);
  });
});

const campaign = (overrides: Partial<CampaignMetrics>): CampaignMetrics => ({
  name: 'Events | KubeCon | EMEA | Conversions | Prospecting | Search | CNCF | TOF | 2026',
  shortName: 'KubeCon',
  eventName: 'KubeCon',
  adFormat: 'Search',
  targeting: 'Prospecting',
  status: 'enabled',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  budgetDay: 50,
  totalBudget: 1500,
  spend: 412.345,
  impressions: 10000,
  clicks: 300,
  ctr: 3,
  avgCpc: 1.3745,
  conversions: 0.4,
  pacingPct: 82,
  pacingLabel: 'normal',
  campaignId: '24183781329',
  googleAdsUrl: '',
  ...overrides,
});

describe('buildGoogleMonitorCampaignCsvRows (#7382)', () => {
  it('writes raw figures, naming the currency in the header', () => {
    const [header, row] = buildGoogleMonitorCampaignCsvRows([campaign({ recordedProjectId: null })], false);

    expect(header).toContain('Spend (USD)');
    expect(row).toEqual([
      'Events | KubeCon | EMEA | Conversions | Prospecting | Search | CNCF | TOF | 2026',
      '24183781329',
      'enabled',
      '2026-11-01',
      '2026-11-30',
      50,
      1500,
      412.35,
      10000,
      300,
      3,
      1.37,
      0.4,
      82,
      'Created outside LFX',
    ]);
    expect(buildGoogleMonitorCampaignCsvRows([], true)[0]).toContain('Spend (ad account currency)');
  });

  it('leaves what nobody measured empty, never 0', () => {
    const [, unread, unpaced, unmeasured] = buildGoogleMonitorCampaignCsvRows(
      [campaign({ fetchFailed: true }), campaign({ pacingUnknown: true, pacingPct: 0 }), campaign({ conversionsMeasured: false, conversions: 0 })],
      false
    );

    expect(unread.slice(5, 14)).toEqual(['', '', '', '', '', '', '', '', '']);
    expect(unpaced[13]).toBe('');
    expect(unmeasured[12]).toBe('');
  });
});

describe('buildGoogleKeywordCsvRows (#7382)', () => {
  it('writes every keyword, a missing quality score as an empty cell', () => {
    const keyword: KeywordMetrics = {
      keyword: 'kubernetes conference',
      matchType: 'PHRASE',
      qualityScore: null,
      status: 'ENABLED',
      adGroup: 'Core',
      adGroupId: '1',
      criterionId: '2',
      campaign: 'KubeCon Search',
      campaignId: '24183781329',
      googleAdsUrl: '',
      impressions: 900,
      clicks: 45,
      ctr: 5,
      avgCpc: 1.111,
      spend: 50,
      conversions: 2,
    };
    const rows = buildGoogleKeywordCsvRows([keyword, { ...keyword, qualityScore: 7 }], true);

    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Spend (ad account currency)');
    expect(rows[1]).toEqual(['kubernetes conference', 'PHRASE', '', 'ENABLED', 'KubeCon Search', '24183781329', 'Core', 900, 45, 5, 1.11, 50, 2]);
    expect(rows[2][2]).toBe(7);
  });

  it('names the file by table and window', () => {
    expect(googleMonitorCsvFilename('keywords', 30)).toBe('google-ads-keywords-last-30-days.csv');
  });
});
