// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_CHANNELS_WITH_CONTENT_SUITABILITY, GOOGLE_CONTENT_LABELS } from '../constants/campaign-google-content-suitability.constants';
import { GOOGLE_CAMPAIGN_CHANNEL_LABELS } from '../constants/campaign.constants';
import type { GoogleAdsContentLabel, GoogleCampaignChannel } from '../interfaces/campaign.interface';

/** Whether `value` is a content label campaign-service accepts. Exact spelling, as the tab sends it. */
export function isGoogleContentLabel(value: unknown): value is GoogleAdsContentLabel {
  return typeof value === 'string' && (GOOGLE_CONTENT_LABELS as readonly string[]).includes(value);
}

/** Whether `channel` takes content label exclusions ({@link GOOGLE_CHANNELS_WITH_CONTENT_SUITABILITY}). */
export function googleChannelTakesContentSuitability(channel: unknown): boolean {
  return typeof channel === 'string' && (GOOGLE_CHANNELS_WITH_CONTENT_SUITABILITY as readonly string[]).includes(channel);
}

/**
 * Why a create's `googleExcludedContentLabels` cannot be sent, or `null` (#7592). Absent, `null` or empty is always
 * fine. A non-empty list is refused, never dropped, while this deployment cannot send it, because dropping it would
 * show the ads beside content the operator excluded. Otherwise the shape, each label and the channel are checked as
 * campaign-service's preflight checks them (`validateContentLabelExclusions`), so a refusal is named before anything
 * is created.
 */
export function googleContentLabelsRefusal(value: unknown, enabled: boolean, channel: unknown): string | null {
  if (value === undefined || value === null || (Array.isArray(value) && value.length === 0)) return null;
  if (!enabled) return 'Google Ads content exclusions are not enabled on this deployment; remove the excluded content and create again.';
  if (!Array.isArray(value) || !value.every(isGoogleContentLabel)) {
    return 'Google Ads excluded content must be a list of the content labels the Implement tab offers.';
  }
  if (!googleChannelTakesContentSuitability(channel)) {
    const shown = typeof channel === 'string' ? (GOOGLE_CAMPAIGN_CHANNEL_LABELS[channel as GoogleCampaignChannel] ?? channel) : null;
    const not = shown === null ? '' : `, not on ${shown} campaigns`;
    return `Google Ads takes content exclusions only on Display and Demand Gen campaigns${not}. Remove the excluded content or pick one of those, then create again.`;
  }
  return null;
}

/**
 * The `excludedContentLabels` a create for `channel` sends in `googleAdsConfig`, spread-ready: the labels, each once,
 * only on a channel that takes them and only when every entry is a known label, else `{}`.
 * {@link googleContentLabelsRefusal} names a bad list before this runs.
 */
export function googleContentLabelsField(channel: unknown, value: unknown): { excludedContentLabels?: GoogleAdsContentLabel[] } {
  if (!googleChannelTakesContentSuitability(channel) || !Array.isArray(value) || value.length === 0 || !value.every(isGoogleContentLabel)) return {};
  return { excludedContentLabels: [...new Set(value)] };
}

/** The labels a stored draft holds, as the Implement tab restores them: known labels only, each once. */
export function googleContentLabelsFromDraft(value: unknown): GoogleAdsContentLabel[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isGoogleContentLabel))];
}

/**
 * Why held content exclusions cannot be sent, or `null` (#7592): the operator picked some (or a draft restored them) on
 * a Display or Demand Gen campaign but the request cannot carry them right now (`sendable` false: the capability is off,
 * unanswered, or the campaign is not on the campaign-service road). Leaving them out would show the ads beside that
 * content, so the Implement tab shows this and holds Google's create until the capability is confirmed or the operator
 * removes them. `enabled` is the capability as read: `false` is a firm no, `null` an answer still missing.
 */
export function googleContentLabelsHeldMessage(labels: readonly GoogleAdsContentLabel[], enabled: boolean | null, sendable: boolean): string | null {
  if (labels.length === 0 || sendable) return null;
  if (enabled === false) {
    return 'Content exclusions are not available on this deployment, so this campaign cannot stay away from the content you excluded. Remove the excluded content to create it.';
  }
  return 'Could not confirm that content exclusions can be sent. Create waits for them; remove the excluded content to create the campaign without them.';
}
