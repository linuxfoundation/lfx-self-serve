// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_DISAPPROVED_ADS_ACTION_ITEM, GOOGLE_KEYWORD_CSV_PARTIAL_NOTE, GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE } from '../constants/campaign.constants';
import type { CampaignMetrics, KeywordMetrics } from '../interfaces/campaign.interface';
import {
  buildGoogleKeywordCsvRows,
  buildGoogleMonitorCampaignCsvRows,
  googleCampaignChannelFromAdFormat,
  googleEnumWords,
  googleImpressionShareText,
  googleLegacyActionAdvice,
  googleMonitorCsvFilename,
  googleMonitorReadWindowDays,
  googleMonitorRoas,
  googleMonitorRoasText,
  googleMonitorTotalsRoas,
  googlePrimaryStatusBadge,
  isGoogleDisplayTableCampaign,
  withGoogleDisapprovedAdsActionItems,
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
      '',
      '',
      '',
      '',
      '',
      '',
      '',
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
    // A rate with no denominator: CTR with no impressions, CPC with no clicks.
    const [, noImpressions] = buildGoogleMonitorCampaignCsvRows([campaign({ impressions: 0, clicks: 0, ctr: 0, avgCpc: 0 })], false);
    expect(noImpressions.slice(10, 12)).toEqual(['', '']);
  });

  it.each([
    { what: 'a daily budget', overrides: {}, expected: [50, 1500, ''] },
    { what: 'a total budget', overrides: { budgetDay: 0, totalBudget: 5900 }, expected: ['', '', 5900] },
    { what: 'no budget reported', overrides: { budgetDay: 0, totalBudget: 0 }, expected: [0, 0, ''] },
    { what: 'an unread total budget', overrides: { budgetDay: 0, totalBudget: 5900, fetchFailed: true }, expected: ['', '', ''] },
  ])('writes $what under its own heading (#7951)', ({ overrides, expected }) => {
    const [header, row] = buildGoogleMonitorCampaignCsvRows([campaign(overrides)], false);

    const budgets = ['Daily budget (USD)', 'Daily budget × window days (USD)', 'Campaign total budget (USD)'];
    expect(budgets.map((name) => row[header.indexOf(name)])).toEqual(expected);
  });

  it('writes conversions unrounded, so fractional credit below 0.01 survives', () => {
    expect(buildGoogleMonitorCampaignCsvRows([campaign({ conversions: 0.004 })], false)[1][12]).toBe(0.004);
  });
});

describe('buildGoogleKeywordCsvRows (#7382)', () => {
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

  it('writes every keyword, a missing quality score as an empty cell', () => {
    const rows = buildGoogleKeywordCsvRows([keyword, { ...keyword, qualityScore: 7 }], true, false);

    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('Spend (ad account currency)');
    expect(rows[1]).toEqual(['kubernetes conference', 'PHRASE', '', 'ENABLED', 'KubeCon Search', '24183781329', 'Core', 900, 45, 5, 1.11, 50, 2]);
    expect(rows[2][2]).toBe(7);
    expect(buildGoogleKeywordCsvRows([{ ...keyword, conversions: 0.004 }], true, false)[1][12]).toBe(0.004);
    expect(buildGoogleKeywordCsvRows([{ ...keyword, impressions: 0, clicks: 0, ctr: 0, avgCpc: 0 }], true, false)[1].slice(9, 11)).toEqual(['', '']);
  });

  it.each([
    { truncated: false, note: null },
    { truncated: true, note: GOOGLE_KEYWORD_CSV_PARTIAL_NOTE },
    { truncated: undefined, note: GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE },
  ])('closes the export with the completeness note for truncated=$truncated', ({ truncated, note }) => {
    const rows = buildGoogleKeywordCsvRows([keyword], false, truncated);

    expect(rows.slice(2)).toEqual(note === null ? [] : [[note]]);
  });
});

/**
 * Every window this PR labels (#7382), checked against what the read covered, never the window the tab asked for:
 * the campaign export's file from the response's `dateRange.mode` (the legacy read clamps 60/90 days to 30), the
 * keyword export's from the keyword response's own `days`. The note rows name no window at all.
 */
describe('Google Monitor export windows (#7382)', () => {
  it.each([
    {
      what: 'campaigns, 90 days read',
      table: 'campaigns',
      days: googleMonitorReadWindowDays('last_90_days'),
      partial: false,
      file: 'google-ads-campaigns-last-90-days.csv',
    },
    {
      what: 'campaigns, 60 asked, legacy read 30',
      table: 'campaigns',
      days: googleMonitorReadWindowDays('last_30_days'),
      partial: false,
      file: 'google-ads-campaigns-last-30-days.csv',
    },
    {
      what: 'campaigns, upper-case mode',
      table: 'campaigns',
      days: googleMonitorReadWindowDays('LAST_14_DAYS'),
      partial: false,
      file: 'google-ads-campaigns-last-14-days.csv',
    },
    {
      what: 'campaigns, mode names no window',
      table: 'campaigns',
      days: googleMonitorReadWindowDays('custom'),
      partial: false,
      file: 'google-ads-campaigns.csv',
    },
    { what: 'campaigns, no response', table: 'campaigns', days: googleMonitorReadWindowDays(undefined), partial: false, file: 'google-ads-campaigns.csv' },
    { what: 'keywords, 30 days read', table: 'keywords', days: 30, partial: false, file: 'google-ads-keywords-last-30-days.csv' },
    { what: 'keywords, truncated', table: 'keywords', days: 30, partial: true, file: 'google-ads-keywords-last-30-days-partial.csv' },
    { what: 'keywords, no response', table: 'keywords', days: null, partial: false, file: 'google-ads-keywords.csv' },
  ] as const)('names the $what export $file', ({ table, days, partial, file }) => {
    expect(googleMonitorCsvFilename(table, days, partial)).toBe(file);
  });

  it('labels the campaign columns that come from the read window as the window, not as the flight', () => {
    const [header] = buildGoogleMonitorCampaignCsvRows([], false);

    expect(header.slice(3, 7)).toEqual(['Window start', 'Window end', 'Daily budget (USD)', 'Daily budget × window days (USD)']);
    expect(header).not.toContain('Start date');
    expect(header.join(',')).not.toMatch(/Total budget/);
  });

  it('keeps every window out of the note rows, so a note never states a period', () => {
    for (const note of [GOOGLE_KEYWORD_CSV_PARTIAL_NOTE, GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE]) {
      expect(note).not.toMatch(/\d+\s*days?|last \d/i);
    }
  });
});

describe('Google Monitor status, value and impression share (#7398)', () => {
  it.each([
    ['ELIGIBLE', undefined, { label: 'Eligible', tone: 'good', className: 'bg-green-50 text-green-700', reasons: '' }],
    [
      'LIMITED',
      ['BUDGET_CONSTRAINED', 'HAS_ADS_DISAPPROVED'],
      { label: 'Limited', tone: 'warn', className: 'bg-amber-50 text-amber-700', reasons: 'Budget constrained, Has ads disapproved' },
    ],
    ['NOT_ELIGIBLE', [], { label: 'Not eligible', tone: 'bad', className: 'bg-red-50 text-red-700', reasons: '' }],
    ['UNKNOWN', ['BUDGET_CONSTRAINED'], null],
    ['UNSPECIFIED', undefined, null],
    [undefined, undefined, null],
  ] as const)('badge for %s', (status, reasons, expected) => {
    expect(googlePrimaryStatusBadge(status, reasons)).toEqual(expected);
  });

  it('words an enum name', () => {
    expect(googleEnumWords('MOST_ADS_UNDER_REVIEW')).toBe('Most ads under review');
    expect(googleEnumWords('  ')).toBe('');
  });

  it.each([
    [1875, 500, 3.75],
    [0, 500, 0],
    [undefined, 500, null],
    [1875, 0, null],
    [Number.NaN, 500, null],
  ])('ROAS of %s over %s spend is %s', (value, spend, expected) => {
    expect(googleMonitorRoas(value, spend)).toBe(expected);
  });

  it('prints ROAS with its x, and an unknown one as a dash', () => {
    expect(googleMonitorRoasText(3.754)).toBe('3.75x');
    expect(googleMonitorRoasText(0)).toBe('0.00x');
    expect(googleMonitorRoasText(null)).toBe('—');
  });

  it.each([
    [0.62, 'won', '62%'],
    [0, 'won', '0%'],
    [0.0999, 'won', '< 10%'],
    [0.9001, 'lost', '> 90%'],
    [0.0999, 'lost', '10%'],
    [0.9001, 'won', '90%'],
    [undefined, 'lost', '—'],
    [null, 'won', '—'],
  ] as const)('impression share %s (%s) reads %s', (share, kind, expected) => {
    expect(googleImpressionShareText(share, kind)).toBe(expected);
  });

  it('takes totals ROAS from the account on an account-wide read, and from the rows that reported a value otherwise', () => {
    const rows = [campaign({ conversionValue: 300, spend: 100 }), campaign({ spend: 900 }), campaign({ conversionValue: 999, spend: 1, fetchFailed: true })];
    expect(googleMonitorTotalsRoas({ conversionValue: 300, spend: 1000 }, rows, true)).toBe(0.3);
    expect(googleMonitorTotalsRoas({ conversionValue: 300, spend: 1000 }, rows, false)).toBe(3);
    expect(googleMonitorTotalsRoas({ spend: 1000 }, [campaign({})], false)).toBeNull();
    // An account-wide read the flag does not mark: its rows carry their recording project, or it lists none.
    const tagged = rows.map((row) => ({ ...row, recordedProjectId: null }));
    expect(googleMonitorTotalsRoas({ conversionValue: 300, spend: 1000 }, tagged, false)).toBe(0.3);
    expect(googleMonitorTotalsRoas({ conversionValue: 300, spend: 1000 }, [], false)).toBe(0.3);
  });

  it('adds one HIGH item per serving, readable campaign with a disapproved ad', () => {
    const upstream = {
      eventName: 'KubeCon',
      campaigns: ['KubeCon'],
      campaignUrls: {},
      priority: 'MED' as const,
      action: 'a',
      metrics: { spend: 0, budget: 0, pacingPct: 0, impressions: 0, clicks: 0, conversions: 0 },
    };
    const items = withGoogleDisapprovedAdsActionItems(
      [{ ...upstream, campaignId: '2', issue: 'Only spending 42%' }],
      [
        campaign({ primaryStatus: 'ELIGIBLE', primaryStatusReasons: ['HAS_ADS_DISAPPROVED'], googleAdsUrl: 'https://ads.google.com/x' }),
        campaign({ campaignId: '2', primaryStatusReasons: ['BUDGET_CONSTRAINED'] }),
        campaign({ campaignId: '3', primaryStatusReasons: ['HAS_ADS_DISAPPROVED'], fetchFailed: true }),
        campaign({ campaignId: '4', primaryStatus: 'PAUSED', primaryStatusReasons: ['HAS_ADS_DISAPPROVED'] }),
      ]
    );
    expect(items.map((i) => [i.priority, i.campaignId])).toEqual([
      ['MED', '2'],
      ['HIGH', '24183781329'],
    ]);
    expect(items[1]).toMatchObject({ campaignUrls: { KubeCon: 'https://ads.google.com/x' } });
    expect(items[1].issue).toMatch(/disapproved/);
  });

  it("replaces campaign-service's limited item when disapproval is its only reason, and keeps it beside other reasons", () => {
    const limited = (id: string) => ({
      eventName: 'KubeCon',
      campaigns: ['KubeCon'],
      campaignId: id,
      campaignUrls: {},
      priority: 'MED' as const,
      issue: 'Campaign limited by Google (HAS_ADS_DISAPPROVED)',
      action: 'Switch bid strategy',
      metrics: { spend: 0, budget: 0, pacingPct: 0, impressions: 0, clicks: 0, conversions: 0 },
    });
    const items = withGoogleDisapprovedAdsActionItems(
      [limited('1'), limited('2')],
      [
        campaign({ campaignId: '1', primaryStatus: 'LIMITED', primaryStatusReasons: ['HAS_ADS_DISAPPROVED'] }),
        campaign({ campaignId: '2', primaryStatus: 'LIMITED', primaryStatusReasons: ['HAS_ADS_DISAPPROVED', 'BUDGET_CONSTRAINED'] }),
      ]
    );
    expect(items.map((i) => [i.priority, i.campaignId])).toEqual([
      ['MED', '2'],
      ['HIGH', '1'],
      ['HIGH', '2'],
    ]);
  });

  it('adds nothing for a campaign campaign-service already raised the disapproved-ad item for, and keeps its limited item', () => {
    const upstream = (id: string, priority: 'HIGH' | 'MED', issue: string) => ({
      eventName: 'KubeCon',
      campaigns: ['KubeCon'],
      campaignId: id,
      campaignUrls: {},
      priority,
      issue,
      action: 'a',
      metrics: { spend: 0, budget: 0, pacingPct: 0, impressions: 0, clicks: 0, conversions: 0 },
    });
    const disapproved = GOOGLE_DISAPPROVED_ADS_ACTION_ITEM.issue;
    const limited = 'Campaign limited by Google (HAS_ADS_DISAPPROVED, SEARCH_VOLUME_LIMITED)';
    // campaign-service with lfx-v2-campaign-service#894: '1' only-reason (its limited item already dropped), '2' with
    // another reason (both kept). '3' has no upstream item, as from an older campaign-service, so the BFF still adds it.
    const sent = [upstream('1', 'HIGH', disapproved), upstream('2', 'MED', limited), upstream('2', 'HIGH', disapproved)];
    const items = withGoogleDisapprovedAdsActionItems(sent, [
      campaign({ campaignId: '1', primaryStatus: 'LIMITED', primaryStatusReasons: ['HAS_ADS_DISAPPROVED'] }),
      campaign({ campaignId: '2', primaryStatus: 'LIMITED', primaryStatusReasons: ['HAS_ADS_DISAPPROVED', 'SEARCH_VOLUME_LIMITED'] }),
      campaign({ campaignId: '3', primaryStatus: 'ELIGIBLE', primaryStatusReasons: ['HAS_ADS_DISAPPROVED'] }),
    ]);
    expect(items.slice(0, 3)).toEqual(sent);
    expect(items.slice(3).map((i) => [i.priority, i.campaignId, i.issue])).toEqual([['HIGH', '3', disapproved]]);
  });

  it('writes status, value, ROAS and shares to the CSV, and leaves unreported ones empty', () => {
    const [header, reported, unreported, unread] = buildGoogleMonitorCampaignCsvRows(
      [
        campaign({
          primaryStatus: 'LIMITED',
          conversionValue: 824.7,
          searchImpressionShare: 0.62,
          searchBudgetLostImpressionShare: 0.21,
          searchRankLostImpressionShare: 0.17,
        }),
        campaign({}),
        campaign({ fetchFailed: true, primaryStatus: 'ELIGIBLE', conversionValue: 10, searchImpressionShare: 0.5 }),
      ],
      false
    );
    const at = (name: string): number => header.indexOf(name);
    const cols = [
      'Google status',
      'Conversion value (USD)',
      'ROAS',
      'Search impression share (%)',
      'Search IS lost to budget (%)',
      'Search IS lost to rank (%)',
    ];
    expect(cols.map((c) => reported[at(c)])).toEqual(['LIMITED', 824.7, 2, 62, 21, 17]);
    expect(cols.map((c) => unreported[at(c)])).toEqual(['', '', '', '', '', '']);
    expect(cols.map((c) => unread[at(c)])).toEqual(['', '', '', '', '', '']);
    // Google's capped shares are bounds, written as such.
    const [, capped] = buildGoogleMonitorCampaignCsvRows(
      [campaign({ searchImpressionShare: 0.0999, searchBudgetLostImpressionShare: 0.9001, searchRankLostImpressionShare: 0.0999 })],
      false
    );
    expect(cols.slice(3).map((c) => capped[at(c)])).toEqual(['< 10', '> 90', 9.99]);
  });
});
