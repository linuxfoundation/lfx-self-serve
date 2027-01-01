// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_CREATIVE_PERFORMANCE_MONTHS as MONTHS,
  CAMPAIGN_CREATIVE_PERFORMANCE_NOT_MEASURED as CREATIVE_PERFORMANCE_NOT_MEASURED,
} from '../constants/campaign-creative-performance.constants';
import type {
  CampaignServiceCreativePerformance,
  CampaignServiceCreativePerformanceRow,
  CreativePerformanceTable,
  CreativePerformanceTableRow,
} from '../interfaces/campaign.interface';
import { linkedInEngagementCells, linkedInEngagementColumns, linkedInEngagementFromWire } from './campaign-linkedin-engagement-metrics.utils';
import { linkedInCurrencyCode } from './campaign-linkedin-monitor.utils';

// Deliberately NOT exported from the utils barrel, like its constants: import it by path.

/**
 * One LinkedIn campaign's performance per creative (lfx-v2-campaign-service#917) as the Optimize tab's
 * creative table shows it. Rows keep campaign-service's order (spend, then impressions, descending).
 * A count LinkedIn did not report reads "Not measured", never 0; spend has no currency symbol, and its
 * column names the ad account's currency, or says it was not reported.
 */
export function buildCreativePerformanceTable(read: CampaignServiceCreativePerformance, adFormat = ''): CreativePerformanceTable {
  // An answer of the wrong shape is a failed read, never "no creative delivered", which only a real empty list may say.
  if (!read || !Array.isArray(read.creatives)) {
    throw new Error('The creative performance read carried no creatives list');
  }
  const code = linkedInCurrencyCode(read.currency);
  // Engagement (#7549): columns by the campaign's format (its name's format segment, `adFormat`) or by a video or
  // document count above 0; a campaign-service that sends none adds no column.
  const sources = read.creatives.map((row) => ({ engagement: linkedInEngagementFromWire(row.engagement), adFormat }));
  const engagementColumns = linkedInEngagementColumns(sources);
  // A LinkedIn campaign has one ad format, so every creative is read as that format: a video creative that has not
  // been viewed yet reads 0 views, not a dash.
  const keys = engagementColumns.map((column) => column.key);
  const campaignFormat = [keys.includes('videoViews') ? 'video' : '', keys.includes('documentReads') ? 'document' : ''].join(' ');
  return {
    rows: read.creatives.map((row, i) => ({
      ...creativeRow(row),
      engagement: linkedInEngagementCells({ ...sources[i], adFormat: campaignFormat }, engagementColumns),
    })),
    engagementColumns,
    spendLabel: code === null ? 'Spend (currency not reported)' : `Spend (${code})`,
    windowLabel: utcWindowLabel(read.window_start, read.window_end),
  };
}

function creativeRow(row: CampaignServiceCreativePerformanceRow): Omit<CreativePerformanceTableRow, 'engagement'> {
  return {
    creativeId: row.creative_id,
    impressions: countText(row.impressions),
    clicks: countText(row.clicks),
    ctr: percentText(row.ctr),
    spend: spendText(row.spend),
    conversions: countText(row.conversions),
    leads: countText(row.leads),
  };
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A count, or "Not measured". Shared with the Meta daily table (#7965), as are the two below. */
export function countText(value: unknown): string {
  return finite(value) && value >= 0 ? value.toLocaleString('en-US') : CREATIVE_PERFORMANCE_NOT_MEASURED;
}

/** A rate already in percent, or "Not measured". */
export function percentText(value: unknown): string {
  return finite(value) ? `${value.toFixed(2)}%` : CREATIVE_PERFORMANCE_NOT_MEASURED;
}

/** An amount with no currency symbol, or "Not measured". */
export function spendText(value: unknown): string {
  return finite(value) ? value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : CREATIVE_PERFORMANCE_NOT_MEASURED;
}

/** "20 Nov – 19 Dec 2026 (UTC)"; the raw dates when either is not a `YYYY-MM-DD` day. Shared with the Google search terms table. */
export function utcWindowLabel(start: string, end: string): string {
  return `${dayRangeLabel(start, end)} (UTC)`;
}

/** "20 Nov 2026"; the raw value when it is not a `YYYY-MM-DD` day. */
export function dayLabel(value: string): string {
  const parts = dayParts(value);
  return parts === null ? value : `${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}`;
}

/** "20 Nov – 19 Dec 2026"; the raw dates when either is not a `YYYY-MM-DD` day. */
export function dayRangeLabel(start: string, end: string): string {
  const s = dayParts(start);
  const e = dayParts(end);
  if (s === null || e === null) {
    return `${start} – ${end}`;
  }
  const head = s.year === e.year ? `${s.day} ${MONTHS[s.month - 1]}` : `${s.day} ${MONTHS[s.month - 1]} ${s.year}`;
  return `${head} – ${e.day} ${MONTHS[e.month - 1]} ${e.year}`;
}

function dayParts(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof value === 'string' ? value : '');
  if (!match) {
    return null;
  }
  const month = Number(match[2]);
  return month >= 1 && month <= 12 ? { year: Number(match[1]), month, day: Number(match[3]) } : null;
}
