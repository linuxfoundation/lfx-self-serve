// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignIndexDoc } from '../interfaces/campaign.interface';

/**
 * What the Implement tab says under a campaign that campaign-service returned instead of creating
 * (`reused`, #6654).
 *
 * "Existing campaign returned" alone read as success, but the campaign keeps the budget, copy and
 * settings it was created with, and nothing set on this page reaches it. In the KubeCon EU sweep
 * that was a paused Search campaign from weeks earlier at a different daily budget. So the line
 * says when it was first created (from the brief's campaign list, matched on the platform and its
 * campaign id, since ids from different ad platforms can coincide) and
 * that this page's settings were not applied. The date is left out when the list does not hold
 * the campaign or has no readable date for it.
 */
export function campaignReusedCampaignNote(
  platform: string,
  campaignId: string | undefined,
  campaigns: readonly Pick<CampaignIndexDoc, 'platform' | 'platform_campaign_id' | 'created_at'>[] | null
): string {
  const createdAt = campaignId
    ? campaigns?.find((campaign) => campaign.platform === platform && campaign.platform_campaign_id === campaignId)?.created_at
    : undefined;
  const created = createdAt ? new Date(createdAt) : null;
  const settings = 'It keeps the budget, copy and settings it was created with; nothing set on this page was applied to it.';
  if (created === null || Number.isNaN(created.getTime())) {
    return settings;
  }
  const date = created.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `First created ${date}. ${settings}`;
}
