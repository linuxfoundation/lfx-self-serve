// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_CAMPAIGN_NAME_TOKENS,
  GOOGLE_DISPLAY_TABLE_CHANNELS,
  GOOGLE_KEYWORD_CSV_PARTIAL_NOTE,
  GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE,
  GOOGLE_LEGACY_ACTION_ADVICE,
} from '../constants/campaign.constants';
import type { CampaignMetrics, GoogleCampaignChannel, GoogleLegacyAdviceRule, GoogleMonitorCsvTable, KeywordMetrics } from '../interfaces/campaign.interface';
import { campaignMonitorProvenance } from './campaign-monitor-scope.utils';

/**
 * The Google channel a monitor row's ad format names (#7379): the campaign name's channel token
 * (`GOOGLE_CAMPAIGN_NAME_TOKENS`, e.g. `DG Display` for Demand Gen, `PMax` for Performance Max), matched
 * whole and case-insensitively, or `null` when the token is none of ours (a name outside the convention).
 * Whole-token matching is the point: `DG Display` must not read as `Display`, nor `PMax` as anything else.
 */
export function googleCampaignChannelFromAdFormat(adFormat: string | null | undefined): GoogleCampaignChannel | null {
  const token = (adFormat ?? '').trim().toLowerCase();
  if (token === '') {
    return null;
  }
  const entry = (Object.entries(GOOGLE_CAMPAIGN_NAME_TOKENS) as [GoogleCampaignChannel, string][]).find(([, name]) => name.toLowerCase() === token);
  return entry ? entry[0] : null;
}

/**
 * Whether a Google monitor row belongs in the Optimize tab's "Display / Demand Gen Campaign Performance"
 * table (#7379): only a Display or Demand Gen campaign. Performance Max and Video are not Display, and a
 * row whose channel cannot be read from its name is left out rather than guessed into the table.
 */
export function isGoogleDisplayTableCampaign(adFormat: string | null | undefined): boolean {
  const channel = googleCampaignChannelFromAdFormat(adFormat);
  return channel !== null && GOOGLE_DISPLAY_TABLE_CHANNELS.has(channel);
}

/** The legacy Google monitor's advice for a rule (#7379): keyword advice for Search only. */
export function googleLegacyActionAdvice(rule: GoogleLegacyAdviceRule, isSearch: boolean): string {
  const advice = GOOGLE_LEGACY_ACTION_ADVICE[rule];
  return isSearch ? advice.search : advice.nonSearch;
}

/** The currency a Google monitor amount is in, as a CSV header names it. */
function amountUnit(amountsInAccountCurrency: boolean): string {
  return amountsInAccountCurrency ? 'ad account currency' : 'USD';
}

/** An amount or rate to two decimals, as a number so a spreadsheet can still sum it. */
function twoDecimals(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The Monitor tab's Google campaign table as CSV rows (#7382), header first, one row per campaign in the
 * table's order. Figures are raw numbers, not the table's formatted text, so a spreadsheet can sum them;
 * amounts name their currency in the header (USD, or the ad account's own unnamed one).
 *
 * A figure nobody measured is an EMPTY cell, never 0, matching what the table shows: every figure of a row
 * campaign-service could not read (`fetchFailed`), pacing it could not compute (`pacingUnknown`), and
 * conversions it did not measure (`conversionsMeasured === false`).
 */
export function buildGoogleMonitorCampaignCsvRows(campaigns: readonly CampaignMetrics[], amountsInAccountCurrency: boolean): (string | number)[][] {
  const unit = amountUnit(amountsInAccountCurrency);
  const header = [
    'Campaign',
    'Campaign ID',
    'Status',
    // Google reports no flight dates or lifetime budget: these are the READ WINDOW and the daily budget over
    // it, named so a file that leaves the app cannot pass them off as the campaign's own.
    'Window start',
    'Window end',
    `Daily budget (${unit})`,
    `Daily budget × window days (${unit})`,
    `Spend (${unit})`,
    'Impressions',
    'Clicks',
    'CTR (%)',
    `Avg CPC (${unit})`,
    'Conversions',
    'Pacing (%)',
    'Created by',
  ];
  const rows = campaigns.map((c) => {
    const unread = c.fetchFailed === true;
    const figure = (value: number): number | string => (unread ? '' : value);
    // Conversions are written unrounded: Google credits fractions below 0.01, and rounding them
    // away would undercount any total summed from the file.
    let conversions: number | string = c.conversions;
    if (unread || c.conversionsMeasured === false) {
      conversions = '';
    }
    return [
      c.name,
      c.campaignId,
      c.status,
      c.startDate,
      c.endDate,
      figure(twoDecimals(c.budgetDay)),
      figure(twoDecimals(c.totalBudget)),
      figure(twoDecimals(c.spend)),
      figure(c.impressions),
      figure(c.clicks),
      // A rate with no denominator was never measured: CTR with no impressions, CPC with no clicks.
      c.impressions > 0 ? figure(twoDecimals(c.ctr)) : '',
      c.clicks > 0 ? figure(twoDecimals(c.avgCpc)) : '',
      conversions,
      unread || c.pacingUnknown === true ? '' : c.pacingPct,
      campaignMonitorProvenance(c.recordedProjectId) ?? '',
    ];
  });
  return [header, ...rows];
}

/**
 * The Monitor tab's Google keyword table as CSV rows (#7382), header first: EVERY keyword the read
 * returned, not only the page on screen. A keyword with no quality score is an empty cell, never 0, and
 * conversions are unrounded. `truncated` is the read's own flag: `true` (top keywords only) closes the file
 * with a partial note, absent (completeness unknown) with a not-confirmed note, `false` with nothing. Either note says
 * so, so the file never passes for the full report.
 */
export function buildGoogleKeywordCsvRows(
  keywords: readonly KeywordMetrics[],
  amountsInAccountCurrency: boolean,
  truncated: boolean | undefined
): (string | number)[][] {
  const unit = amountUnit(amountsInAccountCurrency);
  const header = [
    'Keyword',
    'Match type',
    'Quality score',
    'Status',
    'Campaign',
    'Campaign ID',
    'Ad group',
    'Impressions',
    'Clicks',
    'CTR (%)',
    `Avg CPC (${unit})`,
    `Spend (${unit})`,
    'Conversions',
  ];
  const rows = keywords.map((k) => [
    k.keyword,
    k.matchType,
    typeof k.qualityScore === 'number' ? k.qualityScore : '',
    k.status,
    k.campaign,
    k.campaignId,
    k.adGroup,
    k.impressions,
    k.clicks,
    k.impressions > 0 ? twoDecimals(k.ctr) : '',
    k.clicks > 0 ? twoDecimals(k.avgCpc) : '',
    twoDecimals(k.spend),
    k.conversions,
  ]);
  if (truncated === true) {
    return [header, ...rows, [GOOGLE_KEYWORD_CSV_PARTIAL_NOTE]];
  }
  if (truncated === undefined) {
    return [header, ...rows, [GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE]];
  }
  return [header, ...rows];
}

/**
 * The days a Google Monitor read actually covered, from its `dateRange.mode` (`last_<n>_days`, either case), or
 * `null` when the mode names none. Never the window the tab asked for: the legacy read clamps 60 and 90 days to
 * 30 (#7382).
 */
export function googleMonitorReadWindowDays(dateRangeMode: string | null | undefined): number | null {
  const match = /^last_(\d+)_days$/i.exec(dateRangeMode ?? '');
  return match ? Number(match[1]) : null;
}

/**
 * The file name of a Google Monitor CSV export (#7382), naming the table and the window the read covered (no
 * window when that is unknown, rather than a guessed one), and marked `-partial` when the rows are only the top
 * of a truncated read.
 */
export function googleMonitorCsvFilename(table: GoogleMonitorCsvTable, days: number | null, partial = false): string {
  const window = days === null ? '' : `-last-${days}-days`;
  return `google-ads-${table}${window}${partial ? '-partial' : ''}.csv`;
}
