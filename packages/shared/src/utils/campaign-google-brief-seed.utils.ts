// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_GEO_TARGET_MAP, GOOGLE_MAX_SEEDED_GEO_TARGETS } from '../constants/campaign.constants';

/**
 * The Google countries a brief seeds the Implement tab with (#6451): the brief's `google_search.recommended_geos`
 * (ISO 3166-1 alpha-2, host country first), upper-cased, de-duplicated, kept only where Google's country picker
 * offers the code ({@link GOOGLE_ADS_GEO_TARGET_MAP}) and capped at {@link GOOGLE_MAX_SEEDED_GEO_TARGETS}. A chip
 * the operator sees is then a chip the create can send. Empty when the brief has no recommendation, so the
 * campaign keeps its event-country fallback.
 */
export function googleBriefGeoSeed(structuredCopy: Record<string, unknown> | null | undefined): string[] {
  const search = structuredCopy?.['google_search'];
  const raw = search && typeof search === 'object' ? (search as Record<string, unknown>)['recommended_geos'] : undefined;
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim().toUpperCase();
    if (code in GOOGLE_ADS_GEO_TARGET_MAP) seen.add(code);
    if (seen.size === GOOGLE_MAX_SEEDED_GEO_TARGETS) break;
  }
  return [...seen];
}
