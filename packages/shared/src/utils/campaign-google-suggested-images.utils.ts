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

/** Why a Google logo slot is still open when the plan picked images for it but none is stored as a logo (#7224). */
export const GOOGLE_LOGO_SLOT_NOT_STORED_REASON =
  'No image in the library is stored as a logo, so none is suggested here. Upload the logo as a logo, or pick one in the form.';

/**
 * How much of one asset-plan slot the coverage panel counts as covered (#7224): `filled` images, `need` more to reach
 * the slot's minimum, and the `reason` when it falls short. A Google logo slot counts only the plan's picks stored as
 * logos, the same ones "Use suggested images" applies ({@link googleSuggestedAssetsForSlot}); otherwise the panel said
 * Covered for an event card the plan picked on shape, and Create then refused the empty logo field. Every other slot,
 * and every slot while `library` is `null` (not read yet, or the read failed), counts the plan's picks as they are.
 */
export function googlePlanSlotCoverage(
  assignment: Pick<CreativeSlotAssignment, 'platform' | 'slot' | 'assetIds' | 'minCount'>,
  library: readonly Pick<StoredCreativeAsset, 'id' | 'role'>[] | null
): { filled: number; need: number; reason: string } {
  if (assignment.platform !== 'google-ads' || !isGoogleLogoSlot(assignment.slot) || library === null) {
    return { filled: assignment.assetIds.length, need: 0, reason: '' };
  }
  const filled = googleSuggestedAssetsForSlot(assignment.slot, assignment.assetIds, library).length;
  const need = Math.max(0, assignment.minCount - filled);
  return { filled, need, reason: need > 0 ? GOOGLE_LOGO_SLOT_NOT_STORED_REASON : '' };
}
