// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CREATIVE_ASSET_ROLES, GOOGLE_LOGO_SLOT_CONTROLS } from '../constants/campaign.constants';
import type { CreativeAssetRole } from '../interfaces/campaign.interface';

/** Whether `value` is a role campaign-service takes on an upload (lfx-v2-campaign-service#717). */
export function isCreativeAssetRole(value: unknown): value is CreativeAssetRole {
  return typeof value === 'string' && (CREATIVE_ASSET_ROLES as readonly string[]).includes(value);
}

/**
 * The role an upload into a Google image slot is sent with (#6839): `logo` for a logo field, `image` for any other.
 * `slotKey` is the Implement tab's `group.control` key (`displayCreative.logoImages`) or a bare control name. The
 * logo fields are an explicit list, {@link GOOGLE_LOGO_SLOT_CONTROLS}, not a name match.
 */
export function googleUploadRoleForSlot(slotKey: string): CreativeAssetRole {
  const control = slotKey.slice(slotKey.lastIndexOf('.') + 1);
  return GOOGLE_LOGO_SLOT_CONTROLS.includes(control) ? 'logo' : 'image';
}
