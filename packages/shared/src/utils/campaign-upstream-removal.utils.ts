// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_STATUS_DELETED, CAMPAIGN_UPSTREAM_REMOVAL_PLATFORMS, GOOGLE_ADS_CAMPAIGN_STATUS_REMOVED } from '../constants/campaign.constants';
import { CampaignExistingPlatformNotice, CampaignIndexDoc } from '../interfaces/campaign.interface';
import { CampaignServiceSettingsReadback } from '../interfaces/campaign-optimize.interface';

/**
 * Campaigns removed on the ad platform (#7107). The index keeps a campaign removed in Google Ads as `created`, so the
 * Implement tab's "Already created for this event" panel read it as live. These helpers pick the rows worth asking about,
 * read the answer from the live settings read, and build the per-platform lines. Pure, so they are tested without the
 * component.
 */

/** The listed campaigns to ask the platform about: a checked platform, a platform campaign id, and not deleted in LFX. */
export function campaignsToCheckForUpstreamRemoval(campaigns: readonly CampaignIndexDoc[]): CampaignIndexDoc[] {
  return campaigns.filter(
    (campaign) =>
      CAMPAIGN_UPSTREAM_REMOVAL_PLATFORMS.includes(campaign.platform) &&
      (campaign.platform_campaign_id ?? '').trim() !== '' &&
      campaign.status !== CAMPAIGN_STATUS_DELETED
  );
}

/** Whether the live settings read reports the campaign removed: its upstream `status` is `REMOVED`. */
export function campaignRemovedUpstream(readback: CampaignServiceSettingsReadback): boolean {
  return (readback.fields ?? []).some(
    (field) => field.field === 'status' && (field.upstream ?? '').trim().toUpperCase() === GOOGLE_ADS_CAMPAIGN_STATUS_REMOVED
  );
}

/**
 * Whether a failed settings read proves the campaign is gone. Only a 404 does: campaign-service answers it when the
 * platform holds no campaign with that id. Any other failure proves nothing, so the row stays as listed.
 */
export function campaignRemovedFromReadFailure(httpStatus: number): boolean {
  return httpStatus === 404;
}

/**
 * One line per platform with a campaign listed for this event. Campaigns removed on the platform are not counted as
 * already created, and the line says a create on that channel makes a new one, as campaign-service now does.
 */
export function campaignExistingPlatformNotices(
  campaigns: readonly CampaignIndexDoc[],
  removedIds: ReadonlySet<string>,
  labelOf: (platform: string) => string
): CampaignExistingPlatformNotice[] {
  const counts = new Map<string, { live: number; removed: number }>();
  for (const campaign of campaigns) {
    if (campaign.status === CAMPAIGN_STATUS_DELETED) continue;
    const count = counts.get(campaign.platform) ?? { live: 0, removed: 0 };
    if (removedIds.has(campaign.id)) {
      count.removed += 1;
    } else {
      count.live += 1;
    }
    counts.set(campaign.platform, count);
  }
  return [...counts.entries()].map(([platform, { live, removed }]) => {
    const label = labelOf(platform);
    const parts: string[] = [];
    if (live > 0) {
      parts.push(`You already have ${live} ${label} ${live === 1 ? 'campaign' : 'campaigns'} for this event.`);
    }
    if (removed > 0) {
      const lead = live > 0 ? `${removed} more` : `${removed} ${label} ${removed === 1 ? 'campaign' : 'campaigns'} for this event`;
      const tail = removed === 1 ? 'a create on its channel makes a new campaign.' : 'a create on their channels makes new campaigns.';
      parts.push(`${lead} ${removed === 1 ? 'was' : 'were'} removed in ${label}; ${tail}`);
    }
    return { platform, label, count: live, message: parts.join(' ') };
  });
}
