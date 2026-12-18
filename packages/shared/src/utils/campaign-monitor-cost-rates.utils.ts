// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MonitorCellView } from '../interfaces/campaign.interface';

/** The CPC and CPM cells of one row on the shared ad-platform Monitor panel (LinkedIn, Reddit, Meta, Microsoft Ads, X). */
export interface CampaignMonitorCostRateCells {
  cpc: MonitorCellView;
  cpm: MonitorCellView;
}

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
  const rate = (denominator: number, scale: number): MonitorCellView =>
    currency && Number.isFinite(spend) && Number.isFinite(denominator) && denominator > 0
      ? { text: currency((spend / denominator) * scale), className: 'text-gray-700' }
      : DASH;
  return { cpc: rate(clicks, 1), cpm: rate(impressions, 1000) };
}
