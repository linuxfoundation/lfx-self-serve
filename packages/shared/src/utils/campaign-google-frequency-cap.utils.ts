// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_CHANNELS_WITH_FREQUENCY_CAP,
  GOOGLE_FREQUENCY_CAP_MAX,
  GOOGLE_FREQUENCY_CAP_MIN,
  GOOGLE_FREQUENCY_CAP_TIME_UNITS,
} from '../constants/campaign-google-frequency-cap.constants';
import { GOOGLE_CAMPAIGN_CHANNEL_LABELS } from '../constants/campaign.constants';
import type { GoogleAdsFrequencyCap, GoogleCampaignChannel } from '../interfaces/campaign.interface';

/** Whether `value` is a time unit campaign-service accepts. Exact spelling, as campaign-service compares it. */
function isGoogleFrequencyCapTimeUnit(value: unknown): value is GoogleAdsFrequencyCap['timeUnit'] {
  return typeof value === 'string' && (GOOGLE_FREQUENCY_CAP_TIME_UNITS as readonly string[]).includes(value);
}

/** Whether `value` is a whole number of impressions in campaign-service's range. */
function isGoogleFrequencyCapImpressions(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= GOOGLE_FREQUENCY_CAP_MIN && value <= GOOGLE_FREQUENCY_CAP_MAX;
}

/** Whether `channel` takes a frequency cap ({@link GOOGLE_CHANNELS_WITH_FREQUENCY_CAP}). */
export function googleChannelTakesFrequencyCap(channel: unknown): boolean {
  return typeof channel === 'string' && (GOOGLE_CHANNELS_WITH_FREQUENCY_CAP as readonly string[]).includes(channel);
}

/**
 * Whether `value` is a cap campaign-service would accept: whole impressions in range and a known unit. A stored draft
 * is not trusted to hold one, so the tab restores only a value this accepts.
 */
export function isGoogleFrequencyCap(value: unknown): value is GoogleAdsFrequencyCap {
  if (typeof value !== 'object' || value === null) return false;
  const cap = value as Record<string, unknown>;
  return isGoogleFrequencyCapImpressions(cap['impressions']) && isGoogleFrequencyCapTimeUnit(cap['timeUnit']);
}

/**
 * Why a create's `googleFrequencyCap` cannot be sent, or `null` (#7531). Absent (`undefined` or `null`) is always fine.
 * A cap is refused, never dropped, while this deployment cannot send it, because dropping it would show the ads more
 * often than the operator asked. Otherwise the shape, range, unit and channel are checked as campaign-service's
 * preflight checks them (`validateFrequencyCap`), so a refusal is named before anything is created.
 */
export function googleFrequencyCapRefusal(value: unknown, enabled: boolean, channel: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!enabled) return 'Google Ads frequency caps are not enabled on this deployment; remove the frequency cap and create again.';
  if (typeof value !== 'object') return 'Google Ads frequency cap must name impressions and a time unit.';
  const cap = value as Record<string, unknown>;
  if (!isGoogleFrequencyCapImpressions(cap['impressions'])) {
    return `Google Ads frequency cap impressions must be a whole number from ${GOOGLE_FREQUENCY_CAP_MIN} to ${GOOGLE_FREQUENCY_CAP_MAX.toLocaleString('en-US')}.`;
  }
  if (!isGoogleFrequencyCapTimeUnit(cap['timeUnit'])) return 'Google Ads frequency cap must be per day, week or month.';
  if (!googleChannelTakesFrequencyCap(channel)) {
    const own = GOOGLE_CAMPAIGN_CHANNEL_LABELS.display;
    const shown = typeof channel === 'string' ? (GOOGLE_CAMPAIGN_CHANNEL_LABELS[channel as GoogleCampaignChannel] ?? channel) : null;
    const not = shown === null ? '' : `, not on ${shown} campaigns`;
    return `Google Ads takes a frequency cap only on ${own} campaigns${not}. Remove the frequency cap or pick ${own}, then create again.`;
  }
  return null;
}

/**
 * The `frequencyCap` a create for `channel` sends in `googleAdsConfig`, spread-ready: `{ frequencyCap: {...} }` only for
 * a cap {@link isGoogleFrequencyCap} accepts on a channel that takes one, else `{}`.
 * {@link googleFrequencyCapRefusal} names a bad cap before this runs.
 */
export function googleFrequencyCapField(channel: unknown, value: unknown): { frequencyCap?: GoogleAdsFrequencyCap } {
  if (!googleChannelTakesFrequencyCap(channel) || !isGoogleFrequencyCap(value)) return {};
  return { frequencyCap: { impressions: value.impressions, timeUnit: value.timeUnit } };
}

/**
 * Why a held frequency cap cannot be sent, or `null` (#7531): the operator set one (or a draft restored it) on a
 * Display campaign but the request cannot carry it right now (`sendable` false: the capability is off, unanswered, or
 * the campaign is not on the campaign-service road). Leaving it out would show the ads more often than asked, so the
 * Implement tab shows this and holds Google's create until the capability is confirmed or the operator removes the
 * cap. `enabled` is the capability as read: `false` is a firm no, `null` an answer still missing.
 */
export function googleFrequencyCapHeldMessage(cap: GoogleAdsFrequencyCap | null, enabled: boolean | null, sendable: boolean): string | null {
  if (cap === null || sendable) return null;
  if (enabled === false) {
    return 'Frequency caps are not available on this deployment, so this campaign cannot limit how often one person sees its ads. Remove the frequency cap to create it.';
  }
  return 'Could not confirm that a frequency cap can be sent. Create waits for it; remove the frequency cap to create the campaign without one.';
}

/**
 * The cap a stored draft holds, as the Implement tab restores it, or `null` for none (#7531). A cap with a known unit is
 * kept even when its impressions are out of range or half-typed (0, 2.5), so the input shows it with its error and
 * Create waits, rather than the cap the operator meant to set turning silently into no cap. Anything that is not a
 * cap's shape at all is no cap.
 */
export function googleFrequencyCapFromDraft(value: unknown): GoogleAdsFrequencyCap | null {
  if (typeof value !== 'object' || value === null) return null;
  const cap = value as Record<string, unknown>;
  const impressions = cap['impressions'];
  if (!isGoogleFrequencyCapTimeUnit(cap['timeUnit']) || typeof impressions !== 'number' || !Number.isFinite(impressions)) return null;
  return { impressions, timeUnit: cap['timeUnit'] };
}

/** Why the cap as edited cannot be sent, or `null`: the shape checks of {@link googleFrequencyCapRefusal} alone. */
export function googleFrequencyCapInputError(cap: GoogleAdsFrequencyCap | null): string | null {
  if (cap === null) return null;
  return googleFrequencyCapRefusal(cap, true, 'display');
}
