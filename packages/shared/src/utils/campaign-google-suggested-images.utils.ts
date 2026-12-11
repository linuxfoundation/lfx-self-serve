// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CreativeAssetLibraryState, CreativeSlotAssignment, StoredCreativeAsset } from '../interfaces/campaign.interface';

/**
 * Whether an asset-plan slot is a Google logo slot (`LOGO`, `LANDSCAPE_LOGO`, `logoImages`, `squareLogoImages`,
 * `businessLogoImages`): every Google logo slot in campaign-service's catalog names itself so.
 */
export function isGoogleLogoSlot(slot: string): boolean {
  return /logo/i.test(slot);
}

/**
 * Whether an image just placed in a Google ad image slot is also the plan's pick for a Google logo slot (#6825).
 *
 * campaign-service's plan reuses an asset across slots on purpose and cannot tell a logo from a photo, so a square
 * logo can be suggested for a square marketing or ad image slot too. "Use suggested images" then says so, and asks the
 * operator to take it out of the ad image slots if it is their logo. `placedInAdSlots` holds the assets the click put
 * in non-logo slots; an asset the plan suggests only for ad image slots, or only for logo slots, is not flagged.
 * Nor is one `library` holds with a role (#6839): campaign-service keeps a `logo` out of ad image slots itself.
 */
export function googleSuggestedLogoInAdSlot(
  assignments: readonly CreativeSlotAssignment[],
  placedInAdSlots: readonly string[],
  library: readonly Pick<StoredCreativeAsset, 'id' | 'role'>[] = []
): boolean {
  const roled = new Set(library.filter((asset) => asset.role !== undefined).map((asset) => asset.id));
  const unroled = placedInAdSlots.filter((id) => !roled.has(id));
  if (unroled.length === 0) return false;
  const logos = new Set(
    assignments.filter((assignment) => assignment.platform === 'google-ads' && isGoogleLogoSlot(assignment.slot)).flatMap((assignment) => assignment.assetIds)
  );
  return unroled.some((id) => logos.has(id));
}

/**
 * The plan's picks for one Google slot that "Use suggested images" may put there (#7040). A logo slot takes only an
 * image stored as a logo: the plan ranks an image with no role on shape alone, so in a library uploaded before roles
 * it picked the largest square, an event card, over the real logo. With no logo stored the slot stays empty for the
 * operator to fill. Ad image slots take the plan's picks as they are; the plan itself keeps a
 * stored logo out of them.
 */
export function googleSuggestedAssetsForSlot(
  slot: string,
  assetIds: readonly string[],
  library: readonly Pick<StoredCreativeAsset, 'id' | 'role'>[]
): string[] {
  if (!isGoogleLogoSlot(slot)) return [...assetIds];
  const logos = new Set(library.filter((asset) => asset.role === 'logo').map((asset) => asset.id));
  return assetIds.filter((id) => logos.has(id));
}

/**
 * Why "Use suggested images" cannot apply yet, or `null` when it can (#7040). A logo slot is filled only from images the
 * library lists as logos, so until the library has been read a missing role would leave a real logo out. The plan and
 * the library are read separately, so the button can be pressed before the library read lands, or after it failed.
 */
export function googleSuggestedApplyBlockedMessage(status: CreativeAssetLibraryState['status']): string | null {
  if (status === 'ready') return null;
  if (status === 'error') return "Suggested images were not applied: the brief's image library could not be read. Reload the page and try again.";
  return "Suggested images were not applied yet: the brief's image library is still loading. Try again in a moment.";
}
