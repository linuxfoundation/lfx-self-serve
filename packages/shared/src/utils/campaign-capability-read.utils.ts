// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CampaignBriefPersistResult } from '../interfaces/campaign.interface';

/**
 * Whether a refused brief save still reads the create capabilities, alone (#7301).
 *
 * A save refused because the event already has a saved brief this page did not open (`unowned-brief-exists`) carries no
 * brief id, by design, so the read that follows a landed save never ran and the Implement tab hid every capability-gated
 * control, the Reddit image URL among them, while the user chose between Open to edit and Replace saved brief. The
 * capabilities are the deployment's and the caller's, the same for every brief, so they are read without one. No
 * campaign list is read: the refused brief has none of its own. Other conflicts read nothing, as before.
 */
export function readsCapabilitiesAfterRefusedSave(conflict: CampaignBriefPersistResult['conflict']): boolean {
  return conflict === 'unowned-brief-exists';
}

/**
 * The brief id a campaign list request is scoped to, or `null` to refuse it (#7301). A blank `brief_id` is refused unless
 * the caller asks for the capabilities alone (`capabilities_only=true`), which then reads no brief at all: any `brief_id`
 * sent with it is ignored rather than listed.
 */
export function campaignListBriefScope(briefId: string, capabilitiesOnly: string): string | null {
  if (capabilitiesOnly === 'true') return '';
  return briefId === '' ? null : briefId;
}
