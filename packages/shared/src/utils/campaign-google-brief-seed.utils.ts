// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_GEO_TARGET_MAP, GOOGLE_MAX_SEEDED_GEO_TARGETS } from '../constants/campaign.constants';

/**
 * The Google countries a brief seeds the Implement tab with (#6451), from its Google Search copy's
 * `recommended_geos` (ISO 3166-1 alpha-2, host country first): upper-cased, de-duplicated, kept only where Google's
 * country picker offers the code ({@link GOOGLE_ADS_GEO_TARGET_MAP}) and capped at {@link GOOGLE_MAX_SEEDED_GEO_TARGETS}.
 * A chip the operator sees is then a chip the create can send. Takes the field itself, so the caller resolves the
 * Search block the way it resolves the Search copy. Empty when there is no usable recommendation, so the campaign
 * keeps its event-country fallback.
 */
export function googleBriefGeoSeed(recommendedGeos: unknown): string[] {
  if (!Array.isArray(recommendedGeos)) return [];
  const seen = new Set<string>();
  for (const entry of recommendedGeos) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim().toUpperCase();
    if (Object.hasOwn(GOOGLE_ADS_GEO_TARGET_MAP, code)) seen.add(code);
    if (seen.size === GOOGLE_MAX_SEEDED_GEO_TARGETS) break;
  }
  return [...seen];
}
