// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignMonitorConversionCostRow, CampaignMonitorCostRateCells, MonitorCellView } from '../interfaces/campaign.interface';

const DASH: MonitorCellView = { text: '—', className: 'text-gray-500' };

/**
 * Cost per click (spend / clicks) and cost per thousand impressions (spend / impressions × 1000), from
 * the spend, clicks and impressions the panel already read. Each is a dash, never 0 or a guess, when
 * its denominator is 0 (or not a finite positive number), when spend is not a finite number, or when
 * the amount's currency is unknown (`currency` is null): a rate in an unnamed currency would be read
 * as dollars.
 */
export function campaignMonitorCostRates(
  spend: number,
  clicks: number,
  impressions: number,
  currency: ((amount: number) => string) | null
): CampaignMonitorCostRateCells {
  return { cpc: rateCell(spend, clicks, 1, currency), cpm: rateCell(spend, impressions, 1000, currency) };
}

/** Whether any row's conversions were counted, so that a cost per conversion column has something to show. */
export function hasMeasuredMonitorConversions(rows: readonly CampaignMonitorConversionCostRow[]): boolean {
  return rows.some(isConversionsMeasured);
}

/**
 * Cost per conversion (spend / conversions) of one row. A dash, by the same rules as the rates above,
 * and also when the row could not be read or its conversions were not measured.
 */
export function campaignMonitorCostPerConversion(row: CampaignMonitorConversionCostRow, currency: ((amount: number) => string) | null): MonitorCellView {
  return isConversionsMeasured(row) ? rateCell(row.spend, row.conversions, 1, currency) : DASH;
}

function isConversionsMeasured(row: CampaignMonitorConversionCostRow): boolean {
  return row.fetchFailed !== true && row.conversionsMeasured !== false;
}

function rateCell(spend: number, denominator: number, scale: number, currency: ((amount: number) => string) | null): MonitorCellView {
  return currency && Number.isFinite(spend) && Number.isFinite(denominator) && denominator > 0
    ? { text: currency((spend / denominator) * scale), className: 'text-gray-700' }
    : DASH;
}
