// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Whether a `POST /api/campaigns/create` body stages HubSpot email drafts only (`platforms: ['hubspot']`), so it writes
 * nothing to an ad platform. Such a create is let through while impersonating (#7508): whether HubSpot writes are
 * refused then is still a policy decision. Anything else is guarded: a list naming any ad platform, and a missing or
 * empty list, which the controller treats as a Google Ads create.
 */
export function isHubSpotOnlyCampaignCreate(platforms: unknown): boolean {
  return Array.isArray(platforms) && platforms.length > 0 && platforms.every((platform) => platform === 'hubspot');
}
