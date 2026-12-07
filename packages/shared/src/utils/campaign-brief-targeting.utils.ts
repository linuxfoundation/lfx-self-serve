// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_BRIEF_AUDIENCE_APPROACHES,
  GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST,
  GOOGLE_BRIEF_RETIRED_SEGMENT_PATTERN,
  GOOGLE_BRIEF_TARGETING_LIMITS,
  GOOGLE_GEO_REGION,
} from '../constants/campaign.constants';
import { getCountryByCode } from '../constants/countries.constants';
import type { GoogleBriefAudience, GoogleBriefAudienceApproach, GoogleBriefTargeting } from '../interfaces/campaign.interface';
import { fitAdCopyToWidth } from './campaign-ad-copy.utils';
import { googleBriefGeoSeed } from './campaign-google-brief-seed.utils';

/**
 * One line of model text for the Targeting block (#6560): whitespace collapsed, trimmed and cut on a word boundary to
 * `max` ({@link fitAdCopyToWidth}), so a long answer reads as a shorter sentence rather than one cut mid-word. `''` for
 * anything that is not a string.
 */
function briefText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return fitAdCopyToWidth(value.replace(/\s+/g, ' ').trim(), max);
}

/**
 * The audience a brief's Google Search copy recommends (#6560), from its `recommended_audience`. An approach outside
 * `GOOGLE_BRIEF_AUDIENCE_APPROACHES` becomes `null`; segments are trimmed, de-duplicated case-insensitively, each cut
 * to `segmentLength` and capped at `maxSegments`, and a segment Google retired (similar audiences or lookalikes,
 * {@link GOOGLE_BRIEF_RETIRED_SEGMENT_PATTERN}, #6734 B8) is left out; the rationale is cut to `rationaleLength`. `null` when nothing usable
 * is left, so the review step shows no empty Audience row.
 */
export function normalizeGoogleBriefAudience(raw: unknown): GoogleBriefAudience | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const limits = GOOGLE_BRIEF_TARGETING_LIMITS;

  const approachValue = typeof record['approach'] === 'string' ? record['approach'].trim().toLowerCase() : '';
  const approach = GOOGLE_BRIEF_AUDIENCE_APPROACHES.find((value): value is GoogleBriefAudienceApproach => value === approachValue) ?? null;

  const segments: string[] = [];
  const seen = new Set<string>();
  for (const entry of Array.isArray(record['segments']) ? record['segments'] : []) {
    // Checked on the whole entry, before the cut, so a long segment cannot lose its "lookalikes" to the length limit.
    if (typeof entry === 'string' && GOOGLE_BRIEF_RETIRED_SEGMENT_PATTERN.test(entry.replace(/\s+/g, ' '))) continue;
    const segment = briefText(entry, limits.segmentLength);
    if (segment === '' || seen.has(segment.toLowerCase())) continue;
    seen.add(segment.toLowerCase());
    segments.push(segment);
    if (segments.length === limits.maxSegments) break;
  }

  const rationale = briefText(record['rationale'], limits.rationaleLength);
  if (approach === null && segments.length === 0 && rationale === '') return null;
  return { approach, segments, rationale };
}

/** The brief's note on the creative assets its Google campaigns need (#6560), cut to `assetsNoteLength`; `''` when absent. */
export function normalizeGoogleBriefAssetsNote(raw: unknown): string {
  return briefText(raw, GOOGLE_BRIEF_TARGETING_LIMITS.assetsNoteLength);
}

/**
 * The brief's suggested countries held to the venue's region (#6734, Google Ads reviewer B4): a country is kept only
 * when {@link GOOGLE_GEO_REGION} puts it in the host country's region, and India and China
 * ({@link GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST}) only when the event is held there. The host country goes first, added when
 * the model left it out. There is no minimum: a short list beats padding. Without a host country Google can target
 * (an online program, or a country outside the map), only the India and China rule applies. Codes are trimmed,
 * upper-cased and de-duplicated; anything not a string is dropped. The Implement tab's seed ({@link googleBriefGeoSeed})
 * still drops codes Google cannot target and caps the count.
 */
export function googleBriefVenueRegionGeos(geos: readonly unknown[], hostCountry?: string | null): string[] {
  const host = typeof hostCountry === 'string' ? hostCountry.trim().toUpperCase() : '';
  const hostTargetable = Object.hasOwn(GOOGLE_ADS_GEO_TARGET_MAP, host);
  const region = hostTargetable ? (GOOGLE_GEO_REGION[host] ?? '') : '';
  const kept = new Set<string>(hostTargetable ? [host] : []);
  for (const entry of geos) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim().toUpperCase();
    if (code === '' || (code !== host && GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST.includes(code))) continue;
    if (region !== '' && GOOGLE_GEO_REGION[code] !== region) continue;
    kept.add(code);
  }
  return [...kept];
}

/**
 * Hold a generated Google Search block's targeting fields to their bounds, in place (#6560), on the generate and refine
 * paths, so a saved brief stores what the review step shows. `recommended_audience` and `assets_note` are replaced by
 * their normalized form, or removed when nothing usable is left. `recommended_geos` is held to the venue's region
 * ({@link googleBriefVenueRegionGeos}, #6734) and left to the Implement tab's seed for the rest.
 */
export function normalizeGoogleBriefTargetingFields(search: Record<string, unknown>, hostCountry?: string | null): void {
  if (Array.isArray(search['recommended_geos'])) search['recommended_geos'] = googleBriefVenueRegionGeos(search['recommended_geos'], hostCountry);

  const audience = normalizeGoogleBriefAudience(search['recommended_audience']);
  if (audience) search['recommended_audience'] = audience;
  else delete search['recommended_audience'];

  const assetsNote = normalizeGoogleBriefAssetsNote(search['assets_note']);
  if (assetsNote) search['assets_note'] = assetsNote;
  else delete search['assets_note'];
}

/**
 * What the Plan tab's Targeting block shows for a brief's Google Search copy (#6560): the countries the Implement tab
 * will seed (the same {@link googleBriefGeoSeed} filter, named by `getCountryByCode`), the recommended audience and the
 * assets note. Takes the block itself, so the caller resolves top-level and nested copy as it does for the ad copy.
 * `null` when the brief says nothing about any of the three, so the block is hidden rather than empty.
 */
export function googleBriefTargeting(search: unknown): GoogleBriefTargeting | null {
  if (search === null || typeof search !== 'object' || Array.isArray(search)) return null;
  const record = search as Record<string, unknown>;
  const locations = googleBriefGeoSeed(record['recommended_geos']).map((code) => ({ code, name: getCountryByCode(code) }));
  const audience = normalizeGoogleBriefAudience(record['recommended_audience']);
  const assetsNote = normalizeGoogleBriefAssetsNote(record['assets_note']);
  if (locations.length === 0 && audience === null && assetsNote === '') return null;
  return { locations, audience, assetsNote };
}
