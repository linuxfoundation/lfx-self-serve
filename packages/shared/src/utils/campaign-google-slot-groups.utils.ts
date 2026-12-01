// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_CHANNEL_TYPE_ENUMS, GOOGLE_CAMPAIGN_CHANNELS } from '../constants/campaign.constants';
import { GoogleCreativeChannel } from '../interfaces/campaign.interface';

/**
 * The Google plan groups the creative coverage grid leaves out (#6483): every Google channel whose
 * creative section is not rendered, as `google-ads/<CHANNEL_TYPE>`. campaign-service plans every
 * Google channel's slots, so without this an unticked type, or Video, which has no section, would
 * list its image slots as "Missing" though nothing will be sent for it. Takes the channels whose
 * section is rendered, so the grid and the sections cannot disagree.
 */
export function googleSlotGroupsNotShown(channelsWithSection: readonly GoogleCreativeChannel[]): string[] {
  const shown = new Set<string>(channelsWithSection);
  return GOOGLE_CAMPAIGN_CHANNELS.filter((channel) => !shown.has(channel)).map((channel) => `google-ads/${GOOGLE_ADS_CHANNEL_TYPE_ENUMS[channel]}`);
}
