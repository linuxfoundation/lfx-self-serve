// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** One day of a campaign's delivery (`daily-performance-row`). A figure the platform did not report is ABSENT, never 0. */
export interface CampaignServiceDailyPerformanceRow {
  /** `YYYY-MM-DD`; on Meta a day in the ad account's time zone. */
  date: string;
  impressions: number;
  clicks: number;
  /** In PERCENT. */
  ctr: number;
  /** In the ad account's own currency, named by the read's `currency`. */
  spend?: number;
  conversions?: number;
}

/**
 * campaign-service's `get-campaign-daily-performance` (lfx-v2-campaign-service#1009): one campaign's delivery per day
 * over the trailing `days` or a custom range, oldest first. A day with no delivery is absent.
 */
export interface CampaignServiceDailyPerformance {
  campaign_id: string;
  platform_campaign_id: string;
  platform: string;
  days: number;
  window_start: string;
  window_end: string;
  /** ISO 4217 code of `spend`; absent when it could not be read or no day had delivery. */
  currency?: string;
  read_at: string;
  daily: CampaignServiceDailyPerformanceRow[];
}

/** One row of the daily table, every figure already as display text. */
export interface DailyPerformanceTableRow {
  date: string;
  /** "20 Nov 2026". */
  day: string;
  impressions: string;
  clicks: string;
  ctr: string;
  spend: string;
  conversions: string;
}

/** The daily table for one campaign: its rows plus what they cover. */
export interface DailyPerformanceTable {
  rows: DailyPerformanceTableRow[];
  /** "Spend (EUR)", or "Spend (currency not reported)". */
  spendLabel: string;
  windowLabel: string;
}

/** The first and last day of a daily read, inclusive, `YYYY-MM-DD` (#7969). */
export interface DailyPerformanceRange {
  startDate: string;
  endDate: string;
}

/** What a pair of typed days asks for: a range, the default window (`range` null), or nothing, with why in `refusal`. */
export interface DailyPerformanceRangeResult {
  range: DailyPerformanceRange | null;
  refusal: string;
}

/** The daily table's state on one Optimize-tab Meta row (#7965). */
export interface CampaignMetaDailyPanelState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  table: DailyPerformanceTable | null;
  message: string;
}
