// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_CAMPAIGN_CHANNEL_LABELS } from '../constants/campaign.constants';
import type { CampaignCreateRequest, GoogleCampaignChannel } from '../interfaces/campaign.interface';

/** A create body, or the tab's toggles, as these helpers read them: the two settings, of any shape. */
type GoogleChannelSettingsInput = Readonly<Partial<Record<'displayOptimizedTargeting' | 'performanceMaxFinalUrlExpansion', unknown>>>;

/**
 * The two optional Google channel settings campaign-service took in #843 (P0-6 / G7, #7421): each field, the one
 * channel it belongs to, and how the operator turns it off.
 */
const GOOGLE_CHANNEL_SETTINGS = [
  { field: 'displayOptimizedTargeting', channel: 'display', label: 'optimized targeting', undo: 'Turn off Optimized targeting' },
  { field: 'performanceMaxFinalUrlExpansion', channel: 'performance-max', label: 'final URL expansion', undo: 'Turn off Final URL expansion' },
] as const;

type GoogleChannelSettingsFields = Pick<CampaignCreateRequest, 'displayOptimizedTargeting' | 'performanceMaxFinalUrlExpansion'>;

/**
 * The settings a create for `channel` sends, spread-ready: a field only when it is `true` AND `channel` is the one it
 * belongs to, else omitted. Omitted is today's behaviour (optimized targeting off, URL expansion opted out); an
 * explicit `false` is never sent, because #843 leaves sending one on every create to a later probe.
 */
export function googleChannelSettingsFields(channel: GoogleCampaignChannel | null, settings: GoogleChannelSettingsInput): GoogleChannelSettingsFields {
  const fields: GoogleChannelSettingsFields = {};
  for (const setting of GOOGLE_CHANNEL_SETTINGS) {
    if (channel === setting.channel && settings[setting.field] === true) fields[setting.field] = true;
  }
  return fields;
}

/**
 * Why a create's channel settings cannot be sent, or `null`: a value that is not a boolean (Go decodes each into a
 * `bool` and fails the whole create), or `true` on a channel other than its own, which campaign-service refuses at
 * preflight. Absent, `null` and `false` ask for nothing on any channel.
 */
export function googleChannelSettingsRefusal(
  body: GoogleChannelSettingsInput,
  channel: unknown
): { field: 'displayOptimizedTargeting' | 'performanceMaxFinalUrlExpansion'; message: string } | null {
  for (const setting of GOOGLE_CHANNEL_SETTINGS) {
    const value = body[setting.field];
    if (value === undefined || value === null || value === false) continue;
    if (value !== true) return { field: setting.field, message: `Google Ads ${setting.label} must be true or false.` };
    if (channel !== setting.channel) {
      const own = GOOGLE_CAMPAIGN_CHANNEL_LABELS[setting.channel];
      const shown = typeof channel === 'string' ? (GOOGLE_CAMPAIGN_CHANNEL_LABELS[channel as GoogleCampaignChannel] ?? channel) : 'this';
      return {
        field: setting.field,
        message: `Google Ads takes ${setting.label} only on ${own} campaigns, not on ${shown} campaigns. ${setting.undo} or pick ${own}, then create again.`,
      };
    }
  }
  return null;
}
