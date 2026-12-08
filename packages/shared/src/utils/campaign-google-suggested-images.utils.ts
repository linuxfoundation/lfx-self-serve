// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { CreativeSlotAssignment } from '../interfaces/campaign.interface';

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
 */
export function googleSuggestedLogoInAdSlot(assignments: readonly CreativeSlotAssignment[], placedInAdSlots: readonly string[]): boolean {
  if (placedInAdSlots.length === 0) return false;
  const logos = new Set(
    assignments.filter((assignment) => assignment.platform === 'google-ads' && isGoogleLogoSlot(assignment.slot)).flatMap((assignment) => assignment.assetIds)
  );
  return placedInAdSlots.some((id) => logos.has(id));
}
