// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CREATIVE_ASSET_ROLES, GOOGLE_LOGO_SLOT_CONTROLS, isCreativeAssetMimeType } from '../constants/campaign.constants';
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

/**
 * The role an image sent through the shared library upload is stored with (#7040): `logo` when its file name says
 * "logo" (any case, anywhere in the last path segment, so `cncf-logo.png` and `CNCFLogo.png` both count), `image`
 * otherwise. A file with no role is placed by shape alone, so a large square photo beat the real logo for every
 * Google logo slot; with both roles set, campaign-service's plan keeps each out of the other's slots. A video or a
 * PDF gets no role: roles are an image-slot notion.
 */
export function libraryUploadRole(fileName: string, mimeType: string): CreativeAssetRole | undefined {
  if (!isCreativeAssetMimeType(mimeType)) return undefined;
  const baseName = fileName.slice(fileName.lastIndexOf('/') + 1);
  return /logo/i.test(baseName) ? 'logo' : 'image';
}
