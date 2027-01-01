// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_CAMPAIGN_NAME_TOKENS,
  GOOGLE_DISAPPROVED_ADS_ACTION_ITEM,
  GOOGLE_DISAPPROVED_ADS_REASON,
  GOOGLE_DISPLAY_TABLE_CHANNELS,
  GOOGLE_IMPRESSION_SHARE_FLOOR,
  GOOGLE_KEYWORD_CSV_PARTIAL_NOTE,
  GOOGLE_KEYWORD_CSV_UNVERIFIED_NOTE,
  GOOGLE_LEGACY_ACTION_ADVICE,
  GOOGLE_LIMITED_ITEM_ISSUE_PREFIX,
  GOOGLE_LOST_IMPRESSION_SHARE_CEILING,
  GOOGLE_NOT_SERVING_PRIMARY_STATUSES,
  GOOGLE_PRIMARY_STATUS_BADGES,
  GOOGLE_STATUS_TONE_CLASSES,
} from '../constants/campaign.constants';
import type {
  CampaignActionItem,
  CampaignMetrics,
  GoogleCampaignChannel,
  GoogleCampaignStatusBadge,
  GoogleLegacyAdviceRule,
  GoogleMonitorCsvTable,
  GooglePrimaryStatus,
  KeywordMetrics,
} from '../interfaces/campaign.interface';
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
    // Google reports no flight dates: these are the READ WINDOW and the daily budget over it, named so a file
    // that leaves the app cannot pass them off as the campaign's own. A campaign total has its own column below.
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
    // #7398: added before `Created by`, which keeps its place as the last column.
    'Google status',
    `Conversion value (${unit})`,
    'ROAS',
    'Search impression share (%)',
    'Search IS lost to budget (%)',
    'Search IS lost to rank (%)',
    // #7951: a campaign with a total budget has no daily one, so its amount never sits under a daily heading.
    `Campaign total budget (${unit})`,
    'Created by',
  ];
  const rows = campaigns.map((c) => {
    const unread = c.fetchFailed === true;
    const figure = (value: number): number | string => (unread ? '' : value);
    // The mapper puts a whole-campaign total in `totalBudget` when Google reports no daily budget (#7951).
    const hasCampaignTotal = c.budgetDay === 0 && c.totalBudget > 0;
    // Conversions are written unrounded: Google credits fractions below 0.01, and rounding them
    // away would undercount any total summed from the file.
    let conversions: number | string = c.conversions;
    if (unread || c.conversionsMeasured === false) {
      conversions = '';
    }
    // Absent value, ROAS and shares were not reported: empty, never 0 (#7398).
    const roas = unread ? null : googleMonitorRoas(c.conversionValue, c.spend);
    // A share at Google's cap is a bound, not a measurement, so it is written as one (`< 10`, `> 90`), never 9.99 or 90.01.
    const share = (value: number | undefined, kind: 'won' | 'lost'): number | string => {
      if (unread || typeof value !== 'number' || !Number.isFinite(value)) return '';
      if (kind === 'won' && value === GOOGLE_IMPRESSION_SHARE_FLOOR) return '< 10';
      if (kind === 'lost' && value === GOOGLE_LOST_IMPRESSION_SHARE_CEILING) return '> 90';
      return twoDecimals(value * 100);
    };
    return [
      c.name,
      c.campaignId,
      c.status,
      c.startDate,
      c.endDate,
      hasCampaignTotal ? '' : figure(twoDecimals(c.budgetDay)),
      hasCampaignTotal ? '' : figure(twoDecimals(c.totalBudget)),
      figure(twoDecimals(c.spend)),
      figure(c.impressions),
      figure(c.clicks),
      // A rate with no denominator was never measured: CTR with no impressions, CPC with no clicks.
      c.impressions > 0 ? figure(twoDecimals(c.ctr)) : '',
      c.clicks > 0 ? figure(twoDecimals(c.avgCpc)) : '',
      conversions,
      unread || c.pacingUnknown === true ? '' : c.pacingPct,
      unread ? '' : (c.primaryStatus ?? ''),
      unread || typeof c.conversionValue !== 'number' ? '' : twoDecimals(c.conversionValue),
      roas === null ? '' : twoDecimals(roas),
      share(c.searchImpressionShare, 'won'),
      share(c.searchBudgetLostImpressionShare, 'lost'),
      share(c.searchRankLostImpressionShare, 'lost'),
      hasCampaignTotal ? figure(twoDecimals(c.totalBudget)) : '',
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

/** A Google enum name in words (#7398): `BUDGET_CONSTRAINED` reads `Budget constrained`. */
export function googleEnumWords(name: string): string {
  const words = name.trim().toLowerCase().replace(/_+/g, ' ').trim();
  return words === '' ? '' : words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A Google Monitor row's status badge (#7398), from `campaign.primary_status` and its reasons, or `null` when the
 * status was not read or is UNSPECIFIED/UNKNOWN: no badge rather than a guessed one.
 */
export function googlePrimaryStatusBadge(
  status: GooglePrimaryStatus | null | undefined,
  reasons: readonly string[] | null | undefined
): GoogleCampaignStatusBadge | null {
  const badge = status ? GOOGLE_PRIMARY_STATUS_BADGES[status] : undefined;
  if (!badge) {
    return null;
  }
  const words = (reasons ?? []).map(googleEnumWords).filter((reason) => reason !== '');
  return { label: badge.label, tone: badge.tone, className: GOOGLE_STATUS_TONE_CLASSES[badge.tone], reasons: words.join(', ') };
}

/**
 * Return on ad spend (#7398): conversion value over spend, both in the account's currency, or `null` when the value
 * was not reported or nothing was spent. A reported 0 value over real spend is a measured 0.
 */
export function googleMonitorRoas(conversionValue: number | null | undefined, spend: number): number | null {
  if (typeof conversionValue !== 'number' || !Number.isFinite(conversionValue) || !(spend > 0)) {
    return null;
  }
  return conversionValue / spend;
}

/** A ROAS to two decimals with its `x` (`3.25x`), as the Optimize live counters print it, or an em dash when unknown. */
export function googleMonitorRoasText(roas: number | null): string {
  return roas === null ? '—' : `${roas.toFixed(2)}x`;
}

/**
 * A Search impression share fraction as a whole percent (#7398), or an em dash when it was not reported (any channel
 * but Search, or Google gave none). Google caps what it reports and marks the cap: a won share under 10% arrives as
 * 0.0999 (`< 10%`), and a share lost to budget or rank over 90% as 0.9001 (`> 90%`). campaign-service passes Google's
 * value through unchanged, which is what makes the exact comparison safe.
 */
export function googleImpressionShareText(share: number | null | undefined, kind: 'won' | 'lost' = 'won'): string {
  if (typeof share !== 'number' || !Number.isFinite(share)) {
    return '—';
  }
  if (kind === 'won' && share === GOOGLE_IMPRESSION_SHARE_FLOOR) {
    return '< 10%';
  }
  if (kind === 'lost' && share === GOOGLE_LOST_IMPRESSION_SHARE_CEILING) {
    return '> 90%';
  }
  return `${Math.round(share * 100)}%`;
}

/**
 * The account totals' ROAS (#7398). An account-wide read's value and spend are both the account's own, so their ratio
 * stands. A project-scoped value is summed only over the rows that reported one while spend covers every row, so the
 * ratio is taken over the readable rows that reported a value instead: value over THEIR spend.
 *
 * The response's `accountWide` flag is set only on some account-wide reads (not on a picked or connected account), so
 * the read is also known to be account-wide when its rows carry `recordedProjectId`, which only an account-wide read
 * sets (`withRecordedProjects`), or when it lists no rows (a project-scoped read with none reports no value at all).
 */
export function googleMonitorTotalsRoas(
  totals: { conversionValue?: number; spend: number },
  campaigns: readonly CampaignMetrics[],
  accountWideFlag: boolean
): number | null {
  const accountWide = accountWideFlag || campaigns.length === 0 || campaigns.some((c) => c.recordedProjectId !== undefined);
  if (accountWide) {
    return googleMonitorRoas(totals.conversionValue, totals.spend);
  }
  const valued = campaigns.filter((c) => c.fetchFailed !== true && typeof c.conversionValue === 'number' && Number.isFinite(c.conversionValue));
  if (valued.length === 0) {
    return null;
  }
  const value = valued.reduce((sum, c) => sum + (c.conversionValue as number), 0);
  return googleMonitorRoas(
    value,
    valued.reduce((sum, c) => sum + c.spend, 0)
  );
}

/** A Google monitor action item about one campaign, carrying that campaign's figures (#7398, shared with the mapper). */
export function googleCampaignActionItem(campaign: CampaignMetrics, item: Pick<CampaignActionItem, 'priority' | 'issue' | 'action'>): CampaignActionItem {
  return {
    eventName: campaign.eventName,
    campaigns: [campaign.shortName],
    campaignId: campaign.campaignId,
    campaignUrls: campaign.googleAdsUrl ? { [campaign.shortName]: campaign.googleAdsUrl } : {},
    priority: item.priority,
    issue: item.issue,
    action: item.action,
    metrics: {
      spend: campaign.spend,
      budget: campaign.budgetDay,
      pacingPct: campaign.pacingPct,
      impressions: campaign.impressions,
      clicks: campaign.clicks,
      conversions: campaign.conversions,
      pacingUnknown: campaign.pacingUnknown === true || campaign.fetchFailed === true,
    },
  };
}

/**
 * campaign-service's Google action items plus one HIGH item per campaign with a disapproved ad (#7398): a campaign
 * whose primary status reasons include `HAS_ADS_DISAPPROVED`, unless it is not serving anyway (paused, removed or
 * ended) or could not be read.
 *
 * Its "limited by Google" item names the reason, but advises on bids and keywords, which is the wrong fix for a
 * disapproved ad. So when disapproval is the campaign's ONLY reason, that item is replaced by this one rather than
 * shown beside it; with other reasons too, both stay.
 *
 * campaign-service raises this same item itself since linuxfoundation/lfx-v2-campaign-service#894 (same issue text,
 * priority and filter) and already drops its limited item then. So a campaign whose upstream items include it, matched
 * on campaign id and the exact issue text, is left as campaign-service sent it: no second item, no replacement (#7506).
 * TODO(linuxfoundation/lfx-v2-campaign-service#847): remove this rule once no environment can roll back to a
 * campaign-service release without #894.
 */
export function withGoogleDisapprovedAdsActionItems(items: readonly CampaignActionItem[], campaigns: readonly CampaignMetrics[]): CampaignActionItem[] {
  const raisedUpstream = new Set(
    items.filter((item) => item.campaignId && item.issue === GOOGLE_DISAPPROVED_ADS_ACTION_ITEM.issue).map((item) => item.campaignId)
  );
  const flagged = campaigns.filter(
    (campaign) =>
      campaign.fetchFailed !== true &&
      !raisedUpstream.has(campaign.campaignId) &&
      !GOOGLE_NOT_SERVING_PRIMARY_STATUSES.has(campaign.primaryStatus ?? '') &&
      (campaign.primaryStatusReasons ?? []).includes(GOOGLE_DISAPPROVED_ADS_REASON)
  );
  const replaced = new Set(flagged.filter((c) => c.primaryStatus === 'LIMITED' && c.primaryStatusReasons?.length === 1).map((c) => c.campaignId));
  const kept = items.filter((item) => !(item.campaignId && replaced.has(item.campaignId) && item.issue.startsWith(GOOGLE_LIMITED_ITEM_ISSUE_PREFIX)));
  return [...kept, ...flagged.map((campaign) => googleCampaignActionItem(campaign, { priority: 'HIGH', ...GOOGLE_DISAPPROVED_ADS_ACTION_ITEM }))];
}
