// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_LIVE_COUNTER_LABELS } from '../constants/campaign-optimize.constants';
import type { CampaignLiveCounterExtra } from '../interfaces/campaign-optimize.interface';
import type { CampaignServiceCampaignMetrics } from '../interfaces/campaign.interface';
import { isMeasuredLiveCounter, liveCostPerConversion, liveCostPerResult, liveCounterTwoDecimals } from './campaign-reddit-live-metrics.utils';

/**
 * Meta's extra live counters (#7968) from one campaign-service metrics read: CPA, reach, frequency, landing page views,
 * leads and cost per lead (lfx-v2-campaign-service#987), in display order.
 *
 * Every one is listed only when it was measured, on the same terms as Reddit's (`redditLiveCounterExtras`):
 * campaign-service leaves a field ABSENT when its flag is off or Meta did not report it, and an absent value is never
 * shown as 0. Leads come only for a campaign created with an Instant Form. Reach and frequency are Meta's own estimates,
 * never derived here.
 *
 * Every other platform gets an empty list.
 */
export function metaLiveCounterExtras(metrics: CampaignServiceCampaignMetrics, platform: string): CampaignLiveCounterExtra[] {
  if (platform !== 'meta-ads') {
    return [];
  }
  const count = (value: number | undefined): string | null => (isMeasuredLiveCounter(value) ? Math.round(value).toLocaleString('en-US') : null);
  const values: Record<keyof typeof META_LIVE_COUNTER_LABELS, string | null> = {
    cpa: liveCostPerConversion(metrics),
    reach: count(metrics.reach),
    frequency: isMeasuredLiveCounter(metrics.frequency) ? liveCounterTwoDecimals(metrics.frequency) : null,
    'landing-page-views': count(metrics.landing_page_views),
    leads: count(metrics.leads),
    'cost-per-lead': liveCostPerResult(metrics.cost_micros, metrics.leads),
  };
  return (Object.keys(META_LIVE_COUNTER_LABELS) as (keyof typeof META_LIVE_COUNTER_LABELS)[]).flatMap((key) => {
    const value = values[key];
    return value === null ? [] : [{ key, label: META_LIVE_COUNTER_LABELS[key], value }];
  });
}
