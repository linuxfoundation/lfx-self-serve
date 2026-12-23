// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LINKEDIN_CREATIVE_SELECTION_FIELD, LINKEDIN_CREATIVE_SELECTIONS, LINKEDIN_EVEN_CREATIVE_ROTATION } from '../constants/campaign.constants';
import type { LinkedInCampaignCreateRequest, LinkedInConfigKeyRefusal, LinkedInCreativeSelection } from '../interfaces/campaign.interface';

/**
 * LinkedIn creative rotation (linuxfoundation/lfx-v2-campaign-service#963): whether LinkedIn shows a campaign's
 * best-performing creatives more (`OPTIMIZED`, its default) or rotates them evenly (`ROUND_ROBIN`). The create route's
 * check mirrors campaign-service's (`checkCreativeSelectionShape` and `linkedinCreativeSelection` in
 * `internal/dispatch/linkedin_creative_rotation.go`, `ValidateCreativeSelection` in `internal/platform/linkedin`), and the
 * rest is what the Implement tab sends, shows and holds.
 */

/** Whether `value` is a rotation campaign-service accepts, spelled exactly. */
function isLinkedInCreativeSelection(value: unknown): value is LinkedInCreativeSelection {
  return (LINKEDIN_CREATIVE_SELECTIONS as readonly unknown[]).includes(value);
}

/** The rotation a select value or stored draft names, or `null` (LinkedIn's default) for anything else. */
export function linkedInCreativeSelectionChoice(value: unknown): LinkedInCreativeSelection | null {
  return isLinkedInCreativeSelection(value) ? value : null;
}

/**
 * Why `raw`'s `creativeSelection` cannot be sent, or `null`. Absent, `null` or `""` (campaign-service reads all three as
 * omitted), nothing is checked. Refused: a value other than `"OPTIMIZED"` or `"ROUND_ROBIN"`, spelled exactly; and either
 * value while this deployment cannot send it (`enabled`): refused, never dropped, since the legacy creator ignores it and
 * campaign-service refuses it while its own `LINKEDIN_ADS_CREATIVE_ROTATION_ENABLED` is off. Messages never echo a caller
 * value.
 */
export function linkedInCreativeSelectionRefusal(raw: unknown, enabled: boolean): LinkedInConfigKeyRefusal | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw) || !('creativeSelection' in raw)) return null;
  const selection = (raw as Record<string, unknown>)['creativeSelection'];
  if (selection === null || selection === '') return null;
  if (!isLinkedInCreativeSelection(selection)) {
    return {
      field: LINKEDIN_CREATIVE_SELECTION_FIELD,
      message: 'The creative rotation must be "OPTIMIZED" (best performers shown more) or "ROUND_ROBIN" (rotate evenly). Omit it for the default.',
    };
  }
  if (!enabled) {
    return {
      field: LINKEDIN_CREATIVE_SELECTION_FIELD,
      message: 'Choosing the LinkedIn creative rotation is not enabled on this deployment. Remove it to create the campaign.',
    };
  }
  return null;
}

/**
 * The `creativeSelection` a create sends: the chosen rotation, only on an explicit yes. Not chosen sends nothing, so a
 * create without the choice sends what it always did.
 */
export function linkedInCreativeSelectionForCreate(
  selection: LinkedInCreativeSelection | null,
  enabled: boolean | null
): Pick<LinkedInCampaignCreateRequest, 'creativeSelection'> {
  return selection !== null && enabled === true ? { creativeSelection: selection } : {};
}

/** Whether the choice shows: on an explicit yes, and while the even rotation is held, so it can be set back. */
export function linkedInCreativeSelectionShown(selection: LinkedInCreativeSelection | null, enabled: boolean | null): boolean {
  return enabled === true || selection === LINKEDIN_EVEN_CREATIVE_ROTATION;
}

/**
 * Why the creative rotation holds Create, or `null`: only while the even rotation is chosen and cannot be sent (the
 * capability unread or off). Sending the create without it would leave LinkedIn favouring the best performers, so it is
 * held, never dropped. An `OPTIMIZED` choice that cannot be sent holds nothing: LinkedIn's default is the same rotation.
 */
export function linkedInCreativeSelectionCreateRefusal(selection: LinkedInCreativeSelection | null, enabled: boolean | null): string | null {
  if (selection !== LINKEDIN_EVEN_CREATIVE_ROTATION || enabled === true) return null;
  if (enabled === null) return "LinkedIn Ads: the even creative rotation can't be confirmed yet. Wait for the campaign settings to load.";
  return 'LinkedIn Ads: the even creative rotation is not available right now. Choose "Show the best performers more".';
}
