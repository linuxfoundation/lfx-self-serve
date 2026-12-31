// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignServiceDailyPerformance, DailyPerformanceTable } from '../interfaces/campaign-daily-performance.interface';
import { countText, dayLabel, dayRangeLabel, percentText, spendText } from './campaign-linkedin-creative-performance.utils';
import { linkedInCurrencyCode } from './campaign-linkedin-monitor.utils';

// Deliberately NOT exported from the utils barrel, like its constants: import it by path.

/**
 * One campaign's results per day (lfx-v2-campaign-service#1009) as the Optimize tab's daily table shows them, oldest
 * first. A figure the platform did not report reads "Not measured", never 0, and spend names the ad account's currency.
 */
export function buildDailyPerformanceTable(read: CampaignServiceDailyPerformance): DailyPerformanceTable {
  // An answer of the wrong shape is a failed read, never "no delivery", which only a real empty list may say.
  if (!read || !Array.isArray(read.daily)) {
    throw new Error('The daily performance read carried no days list');
  }
  const code = linkedInCurrencyCode(read.currency);
  return {
    rows: read.daily.map((row) => ({
      date: row.date,
      day: dayLabel(row.date),
      impressions: countText(row.impressions),
      clicks: countText(row.clicks),
      ctr: percentText(row.ctr),
      spend: spendText(row.spend),
      conversions: countText(row.conversions),
    })),
    spendLabel: code === null ? 'Spend (currency not reported)' : `Spend (${code})`,
    windowLabel: dayRangeLabel(read.window_start, read.window_end),
  };
}
