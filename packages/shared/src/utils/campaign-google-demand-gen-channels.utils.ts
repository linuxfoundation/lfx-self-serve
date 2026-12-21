// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_DEMAND_GEN_CHANNELS } from '../constants/campaign-google-demand-gen-channels.constants';
import type { GoogleDemandGenChannel } from '../interfaces/campaign.interface';

/** Whether `value` is a channel campaign-service accepts. Exact spelling, as campaign-service compares it. */
function isGoogleDemandGenChannel(value: unknown): value is GoogleDemandGenChannel {
  return typeof value === 'string' && (GOOGLE_DEMAND_GEN_CHANNELS as readonly string[]).includes(value);
}

/**
 * Why a channel list cannot be sent, or `null`: the checks campaign-service's preflight makes
 * (`validateDemandGenChannels`). At least one channel, each known and named once. Demand Gen image ads have no YouTube
 * in-stream format, so with `hasImageAd` a list of YouTube in-stream alone is refused too.
 */
function googleDemandGenChannelsProblem(value: unknown, hasImageAd: boolean): string | null {
  if (!Array.isArray(value)) return 'Google Ads Demand Gen channels must be a list of channels.';
  if (value.length === 0) return 'Pick at least one Demand Gen channel, or serve on all channels.';
  if (!value.every(isGoogleDemandGenChannel)) return 'Google Ads Demand Gen channels has an unknown channel.';
  if (new Set(value).size !== value.length) return 'Google Ads Demand Gen channels names a channel more than once.';
  if (hasImageAd && value.length === 1 && value[0] === 'YOUTUBE_IN_STREAM') {
    return 'Image ads cannot serve on YouTube in-stream. Pick another channel too, or use a video ad.';
  }
  return null;
}

/**
 * Why a create's `googleDemandGenChannels` cannot be sent, or `null` (#7591). Absent (`undefined` or `null`) is always
 * fine: Google serves on all channels. A list is refused, never dropped, while this deployment cannot send it, because
 * dropping it would serve the ads on channels the operator turned off; and refused off Demand Gen, or when malformed.
 * The image-ad check is campaign-service's, which sees every ad group's ads.
 */
export function googleDemandGenChannelsRefusal(value: unknown, enabled: boolean, channel: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (!enabled) return 'Google Ads Demand Gen channel choice is not enabled on this deployment; serve on all channels and create again.';
  if (channel !== 'demand-gen')
    return 'Google Ads takes a channel choice only on Demand Gen campaigns. Serve on all channels or pick Demand Gen, then create again.';
  return googleDemandGenChannelsProblem(value, false);
}

/**
 * The `demandGenChannels` a create for `channel` sends in `googleAdsConfig`, spread-ready: `{ demandGenChannels }` only
 * for a valid list on Demand Gen, else `{}`. {@link googleDemandGenChannelsRefusal} names a bad list before this runs.
 */
export function googleDemandGenChannelsField(channel: unknown, value: unknown): { demandGenChannels?: GoogleDemandGenChannel[] } {
  if (channel !== 'demand-gen' || googleDemandGenChannelsProblem(value, false) !== null) return {};
  return { demandGenChannels: [...(value as GoogleDemandGenChannel[])] };
}

/** Why the list as edited cannot be sent, or `null` for all channels or a list that can be. */
export function googleDemandGenChannelsInputError(channels: readonly GoogleDemandGenChannel[] | null, hasImageAd: boolean): string | null {
  return channels === null ? null : googleDemandGenChannelsProblem(channels, hasImageAd);
}

/**
 * Why a held channel list cannot be sent, or `null` (#7591): the operator picked channels on a Demand Gen campaign but
 * the request cannot carry them now (`sendable` false). Leaving them out would serve on every channel, so the tab shows
 * this and holds Create until the capability is confirmed or the operator goes back to all channels. `enabled` is the
 * capability as read: `false` is a firm no, `null` an answer still missing.
 */
export function googleDemandGenChannelsHeldMessage(
  channels: readonly GoogleDemandGenChannel[] | null,
  enabled: boolean | null,
  sendable: boolean
): string | null {
  if (channels === null || sendable) return null;
  if (enabled === false) {
    return 'Choosing Demand Gen channels is not available on this deployment, so this campaign would serve on all channels. Serve on all channels to create it.';
  }
  return 'Could not confirm that a Demand Gen channel choice can be sent. Create waits for it; serve on all channels to create the campaign without one.';
}

/**
 * The channel list a stored draft holds, or `null` for all channels (#7591). Unknown values are dropped and repeats
 * folded; an empty list is kept, so the input shows its error rather than turning silently into all channels.
 */
export function googleDemandGenChannelsFromDraft(value: unknown): GoogleDemandGenChannel[] | null {
  if (!Array.isArray(value)) return null;
  return GOOGLE_DEMAND_GEN_CHANNELS.filter((channel) => value.includes(channel));
}
