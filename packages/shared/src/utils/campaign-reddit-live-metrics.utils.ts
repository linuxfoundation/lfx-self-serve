// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_LIVE_COUNTER_LABELS } from '../constants/campaign-optimize.constants';
import type { CampaignLiveCounterExtra } from '../interfaces/campaign-optimize.interface';
import type { CampaignServiceCampaignMetrics } from '../interfaces/campaign.interface';

/** The Reddit counters that are plain counts, in display order. */
const REDDIT_COUNT_FIELDS = [
  ['reach', 'reach'],
  ['engaged-clicks', 'engaged_clicks'],
  ['video-started', 'video_started'],
  ['video-watched-3s', 'video_watched_3_seconds'],
  ['video-watched-25', 'video_watched_25_percent'],
  ['video-watched-50', 'video_watched_50_percent'],
  ['video-watched-75', 'video_watched_75_percent'],
  ['video-watched-100', 'video_watched_100_percent'],
] as const satisfies readonly (readonly [keyof typeof REDDIT_LIVE_COUNTER_LABELS, keyof CampaignServiceCampaignMetrics])[];

/** A value campaign-service may send as a measurement: a finite number that is not negative. */
export function isMeasuredLiveCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function liveCounterTwoDecimals(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Reddit's extra live counters (#7470) from one campaign-service metrics read: CPA, reach, frequency,
 * engaged clicks and the video counters (lfx-v2-campaign-service#860, #871).
 *
 * Every one is listed only when it was measured. campaign-service leaves a field ABSENT when its flag
 * is off or Reddit did not report it, and an absent value is never shown as 0. A value that is not a
 * finite, non-negative number is treated as absent too.
 *
 * CPA is cost over conversions, only when conversions are `reported` and above 0, and cost is a
 * measurement. It is in the same unnamed ad account currency as the cost counter. Frequency is Reddit's
 * own figure, to two decimals, never derived here from impressions and reach. Counts are whole numbers.
 *
 * Every other platform gets an empty list; Meta's counters come from `metaLiveCounterExtras`.
 */
export function redditLiveCounterExtras(metrics: CampaignServiceCampaignMetrics, platform: string): CampaignLiveCounterExtra[] {
  if (platform !== 'reddit-ads') {
    return [];
  }
  const extras: CampaignLiveCounterExtra[] = [];
  const cpa = liveCostPerConversion(metrics);
  if (cpa !== null) {
    extras.push({ key: 'cpa', label: REDDIT_LIVE_COUNTER_LABELS.cpa, value: cpa });
  }
  for (const [key, field] of REDDIT_COUNT_FIELDS) {
    const value = metrics[field];
    if (isMeasuredLiveCounter(value)) {
      extras.push({ key, label: REDDIT_LIVE_COUNTER_LABELS[key], value: Math.round(value).toLocaleString('en-US') });
    }
    // Frequency sits right after reach, the figure it qualifies.
    if (key === 'reach' && isMeasuredLiveCounter(metrics.frequency)) {
      extras.push({ key: 'frequency', label: REDDIT_LIVE_COUNTER_LABELS.frequency, value: liveCounterTwoDecimals(metrics.frequency) });
    }
  }
  return extras;
}

/** Cost per result, to two decimals, or `null` when there is no measured count above 0, or no measured cost, to divide. */
export function liveCostPerResult(costMicros: number, results: number | undefined): string | null {
  if (!isMeasuredLiveCounter(results) || results === 0 || !isMeasuredLiveCounter(costMicros)) {
    return null;
  }
  return liveCounterTwoDecimals(costMicros / 1_000_000 / results);
}

/** Cost per conversion, or `null` unless campaign-service reported a complete conversion total above 0. */
export function liveCostPerConversion(metrics: CampaignServiceCampaignMetrics): string | null {
  return metrics.conversions_status === 'reported' ? liveCostPerResult(metrics.cost_micros, metrics.conversions) : null;
}
