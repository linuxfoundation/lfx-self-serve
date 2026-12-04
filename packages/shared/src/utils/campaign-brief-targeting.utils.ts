// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_BRIEF_AUDIENCE_APPROACHES, GOOGLE_BRIEF_TARGETING_LIMITS } from '../constants/campaign.constants';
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
 * to `segmentLength` and capped at `maxSegments`; the rationale is cut to `rationaleLength`. `null` when nothing usable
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
 * Hold a generated Google Search block's targeting fields to their bounds, in place (#6560), on the generate and refine
 * paths, so a saved brief stores what the review step shows. `recommended_audience` and `assets_note` are replaced by
 * their normalized form, or removed when nothing usable is left; `recommended_geos` is left to the Implement tab's seed
 * ({@link googleBriefGeoSeed}), which already filters it.
 */
export function normalizeGoogleBriefTargetingFields(search: Record<string, unknown>): void {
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
