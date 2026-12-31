// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DAILY_PERFORMANCE_MAX_MONTHS_BACK, DAILY_PERFORMANCE_RANGE_REFUSALS } from '../constants/campaign-daily-performance.constants';
import type { CampaignServiceDailyPerformance, DailyPerformanceRangeResult, DailyPerformanceTable } from '../interfaces/campaign-daily-performance.interface';
import { countText, dayLabel, dayRangeLabel, percentText, spendText } from './campaign-linkedin-creative-performance.utils';
import { isLinkedInScheduleCalendarDate } from './campaign-linkedin-schedule-update.utils';
import { linkedInCurrencyCode } from './campaign-linkedin-monitor.utils';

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

/**
 * The range a pair of days asks for (#7969), by campaign-service's rules for Meta (lfx-v2-campaign-service#1009): both or
 * neither, in order (one day is a range), ending by today in UTC and starting after the same day 37 months ago. Both blank
 * is the default window.
 */
export function dailyPerformanceRange(startDate: string, endDate: string, now: Date): DailyPerformanceRangeResult {
  if (startDate === '' && endDate === '') return { range: null, refusal: '' };
  const refusal = rangeRefusal(startDate, endDate, now);
  return refusal === '' ? { range: { startDate, endDate }, refusal } : { range: null, refusal };
}

function rangeRefusal(startDate: string, endDate: string, now: Date): string {
  if (startDate === '' || endDate === '') return DAILY_PERFORMANCE_RANGE_REFUSALS.incomplete;
  if (!isLinkedInScheduleCalendarDate(startDate) || !isLinkedInScheduleCalendarDate(endDate)) return DAILY_PERFORMANCE_RANGE_REFUSALS.invalid;
  // `YYYY-MM-DD` days compare in calendar order as text.
  if (startDate > endDate) return DAILY_PERFORMANCE_RANGE_REFUSALS.order;
  if (endDate > now.toISOString().slice(0, 10)) return DAILY_PERFORMANCE_RANGE_REFUSALS.future;
  return startDate > monthsBefore(now, DAILY_PERFORMANCE_MAX_MONTHS_BACK) ? '' : DAILY_PERFORMANCE_RANGE_REFUSALS.tooOld;
}

/** The same UTC day `months` earlier, or that month's last day when it is shorter, as campaign-service counts it. */
function monthsBefore(now: Date, months: number): string {
  const month = now.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(now.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(now.getUTCFullYear(), month, Math.min(now.getUTCDate(), lastDay))).toISOString().slice(0, 10);
}
