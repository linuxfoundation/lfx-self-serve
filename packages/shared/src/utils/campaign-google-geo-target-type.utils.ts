// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_GEO_TARGET_TYPE_LABELS, GOOGLE_ADS_GEO_TARGET_TYPES } from '../constants/campaign.constants';
import type { GoogleAdsGeoTargetType } from '../interfaces/campaign.interface';

/** Whether `value` is a location targeting mode campaign-service accepts. Exact spelling, as campaign-service compares it. */
export function isGoogleAdsGeoTargetType(value: unknown): value is GoogleAdsGeoTargetType {
  return typeof value === 'string' && (GOOGLE_ADS_GEO_TARGET_TYPES as readonly string[]).includes(value);
}

/**
 * Why a create's `geoTargetType` cannot be sent, or `null` (#6557). Absent (`undefined` or `null`) is
 * always fine: campaign-service reads it as `presence`. A value is refused, never dropped, while this
 * deployment cannot send it, because dropping it would quietly narrow the campaign to `presence`. Otherwise
 * anything but the two exact spellings is refused, as campaign-service's preflight refuses it.
 */
export function googleGeoTargetTypeRefusal(value: unknown, enabled: boolean): string | null {
  if (value === undefined || value === null) return null;
  if (!enabled) return 'Google Ads location targeting options are not enabled on this deployment; remove geoTargetType and create again.';
  if (isGoogleAdsGeoTargetType(value)) return null;
  const offered = GOOGLE_ADS_GEO_TARGET_TYPES.map((type) => `"${type}" (${GOOGLE_ADS_GEO_TARGET_TYPE_LABELS[type]})`).join(' or ');
  return `Google Ads location targeting must be ${offered}. Pick one and create again.`;
}

/**
 * The `geoTargetType` a create sends, spread-ready: `{ geoTargetType: 'presence-or-interest' }`, or `{}`.
 * `presence` is left out because campaign-service applies it when the field is omitted, so a campaign on
 * the default sends the same request it sent before the option existed. Anything else is `{}` too:
 * {@link googleGeoTargetTypeRefusal} names a bad value before this runs.
 */
export function googleGeoTargetTypeField(value: unknown): { geoTargetType?: GoogleAdsGeoTargetType } {
  return value === 'presence-or-interest' ? { geoTargetType: value } : {};
}
