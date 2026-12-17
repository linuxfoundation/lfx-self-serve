// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_BRIEF_ASSETS_NOTE_EXTENSION_PATTERN,
  GOOGLE_BRIEF_AUDIENCE_APPROACHES,
  GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST,
  GOOGLE_BRIEF_RETIRED_SEGMENT_PATTERN,
  GOOGLE_BRIEF_TARGETING_LIMITS,
  GOOGLE_GEO_REGION,
  BRIEF_GEO_NAME_ALIASES,
  BRIEF_GEO_REGION,
  LINKEDIN_GEO_RESOLVE_MAP,
  MICROSOFT_MAX_GEO_TARGETS,
  MICROSOFT_UNTARGETABLE_COUNTRY_CODES,
  TWITTER_MAX_GEO_TARGETS,
  TWITTER_UNTARGETABLE_COUNTRY_CODES,
} from '../constants/campaign.constants';
import { COUNTRIES, getCountryByCode } from '../constants/countries.constants';
import type { CampaignPlatform, GoogleBriefAudience, GoogleBriefAudienceApproach, GoogleBriefTargeting } from '../interfaces/campaign.interface';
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

/**
 * The brief's note on the creative assets its Google campaigns need (#6560), cut to `assetsNoteLength`; `''` when absent.
 * A sentence or `;` clause about sitelinks or callouts is left out ({@link GOOGLE_BRIEF_ASSETS_NOTE_EXTENSION_PATTERN},
 * #7084), and a note that ends on a kept clause's `;` ends on a full stop instead.
 */
export function normalizeGoogleBriefAssetsNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clauses = raw
    .replace(/\s+/g, ' ')
    .trim()
    // A `;` ends a clause with or without a space after it; a `.`, `!` or `?` only before a space, so a URL or a decimal
    // stays whole.
    .split(/(?<=;)\s*|(?<=[.!?])\s+/u);
  const kept = clauses
    .filter((clause) => clause !== '' && !GOOGLE_BRIEF_ASSETS_NOTE_EXTENSION_PATTERN.test(clause))
    .join(' ')
    .replace(/;$/u, '.');
  return briefText(kept, GOOGLE_BRIEF_TARGETING_LIMITS.assetsNoteLength);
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

/** Whether `code` is an ISO 3166-1 alpha-2 code in {@link COUNTRIES}. */
function isCountryCode(code: string): boolean {
  return COUNTRIES.some((country) => country.value === code);
}

/**
 * The ISO code for a country as a model names it (#6861): an alias such as "USA", "UK" or "Hong Kong"
 * ({@link BRIEF_GEO_NAME_ALIASES}), a two-letter ISO code, or a {@link COUNTRIES} label, case ignored. `''` otherwise.
 */
function countryCodeForName(name: string): string {
  const text = name.replace(/\s+/g, ' ').trim();
  const lower = text.toLowerCase();
  const alias = BRIEF_GEO_NAME_ALIASES[lower];
  if (alias !== undefined && Object.hasOwn(BRIEF_GEO_NAME_ALIASES, lower)) return alias;
  if (/^[A-Za-z]{2}$/.test(text) && isCountryCode(text.toUpperCase())) return text.toUpperCase();
  return COUNTRIES.find((country) => country.label.toLowerCase() === lower)?.value ?? '';
}

/**
 * The name LinkedIn resolves for a country: its `LINKEDIN_GEO_RESOLVE_MAP` label when it has one ("Hong Kong"), the
 * {@link COUNTRIES} label otherwise.
 */
function linkedInCountryName(code: string): string {
  return Object.values(LINKEDIN_GEO_RESOLVE_MAP).find((target) => countryCodeForName(target.label) === code)?.label ?? getCountryByCode(code);
}

/**
 * The venue-region rule (#6734, Google Ads reviewer B4) for the countries a LinkedIn, Meta or Reddit brief suggests
 * (#6861). It works like {@link googleBriefVenueRegionGeos}, but with {@link BRIEF_GEO_REGION}, which covers the countries
 * those platforms target beyond Google's curated list:
 * - a country is kept only when it shares the host country's region;
 * - India and China ({@link GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST}) are kept only when the event is held there;
 * - the host country goes first, added when the model left it out.
 *
 * Without a known region, only the India and China rule applies. Codes are trimmed, upper-cased and de-duplicated, and
 * anything that is not an ISO code is dropped.
 */
export function briefVenueRegionCodes(geos: readonly unknown[], hostCountry?: string | null): string[] {
  const host = typeof hostCountry === 'string' ? hostCountry.trim().toUpperCase() : '';
  const hostKnown = isCountryCode(host);
  const region = hostKnown && Object.hasOwn(BRIEF_GEO_REGION, host) ? BRIEF_GEO_REGION[host] : '';
  const kept = new Set<string>(hostKnown ? [host] : []);
  for (const entry of geos) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim().toUpperCase();
    if (!isCountryCode(code) || (code !== host && GOOGLE_BRIEF_GEOS_ONLY_WHEN_HOST.includes(code))) continue;
    if (region !== '' && (!Object.hasOwn(BRIEF_GEO_REGION, code) || BRIEF_GEO_REGION[code] !== region)) continue;
    kept.add(code);
  }
  return [...kept];
}

/**
 * {@link briefVenueRegionCodes} for a brief that names its countries, as LinkedIn's copy and targeting strategy do (#6861).
 * Each name is read as a country ({@link countryCodeForName}, aliases such as "USA" and "Hong Kong" included) and held to
 * the rule. A kept name keeps the model's spelling, which LinkedIn's resolver already reads. A host country the model left
 * out is added first, under the name LinkedIn resolves. A name that is not a country ("Europe", "Bay Area") cannot be
 * placed in a region, so it is kept only when the event's region is unknown; with a known region a short list beats
 * padding.
 */
export function briefVenueRegionGeoNames(names: readonly unknown[], hostCountry?: string | null): string[] {
  const host = typeof hostCountry === 'string' ? hostCountry.trim().toUpperCase() : '';
  const regionKnown = isCountryCode(host) && Object.hasOwn(BRIEF_GEO_REGION, host);
  const spelling = new Map<string, string>();
  const unplaced: string[] = [];
  for (const entry of names) {
    if (typeof entry !== 'string' || entry.trim() === '') continue;
    const code = countryCodeForName(entry);
    if (code !== '') {
      if (!spelling.has(code)) spelling.set(code, entry.trim());
    } else if (!regionKnown && !unplaced.some((name) => name.toLowerCase() === entry.trim().toLowerCase())) {
      unplaced.push(entry.trim());
    }
  }
  return [...briefVenueRegionCodes([...spelling.keys()], host).map((code) => spelling.get(code) ?? linkedInCountryName(code)), ...unplaced];
}

/**
 * Whose suggested countries Microsoft (#7004) and X (#7015) borrow, in order: Google's first, then the other platforms
 * a brief can plan. Neither gets generated copy, so neither has `recommended_geos` of its own.
 */
const BRIEF_GEO_SEED_SOURCES: readonly CampaignPlatform[] = ['google-ads', 'meta-ads', 'reddit-ads', 'linkedin-ads'];

/**
 * The countries a brief's LinkedIn block suggests, for borrowing into Microsoft's seed (#7004): the generated
 * `linkedin_sponsored.recommended_geos` names (top level or under `platforms`), else the labels of the resolved
 * targets, so a failed LinkedIn geo resolution does not lose the suggestion. A value that is not a list reads as none.
 */
export function linkedInBriefSuggestedGeos(structuredCopy: unknown, resolvedTargets: unknown): string[] {
  const asRecord = (value: unknown): Record<string, unknown> | null =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  const copy = asRecord(structuredCopy);
  for (const source of [copy, asRecord(copy?.['platforms'])]) {
    const names = asRecord(source?.['linkedin_sponsored'])?.['recommended_geos'];
    if (Array.isArray(names)) {
      const kept = names.filter((name): name is string => typeof name === 'string' && name.trim() !== '');
      if (kept.length > 0) return kept;
    }
  }
  if (!Array.isArray(resolvedTargets)) return [];
  return resolvedTargets.map((target) => asRecord(target)?.['label']).filter((label): label is string => typeof label === 'string' && label.trim() !== '');
}

/**
 * The countries a brief seeds Microsoft's locations with (#7004, Google Ads reviewer B4). A brief has no Microsoft
 * `recommended_geos` (Microsoft gets no generated copy), so Microsoft borrows the first selected platform's suggestion,
 * Google's before Meta's, Reddit's and LinkedIn's. Each entry is an ISO code or a country name (LinkedIn's); anything
 * that is not a country is dropped. The list is held to the venue region ({@link briefVenueRegionCodes}: host first,
 * India and China only when the event is there), stripped of codes Microsoft cannot target
 * ({@link MICROSOFT_UNTARGETABLE_COUNTRY_CODES}) and capped at {@link MICROSOFT_MAX_GEO_TARGETS}. Empty when no selected
 * platform suggests a country that survives those rules, so a Microsoft-only brief keeps the event-country fallback. A
 * platform whose countries all fall out gives way to the next one.
 */
export function microsoftBriefGeoSeed(
  suggested: Readonly<Partial<Record<CampaignPlatform, unknown>>>,
  selectedPlatforms: readonly string[],
  hostCountry?: string | null,
  programType?: string | null
): string[] {
  return borrowedBriefGeoSeed(suggested, selectedPlatforms, hostCountry, programType, MICROSOFT_UNTARGETABLE_COUNTRY_CODES, MICROSOFT_MAX_GEO_TARGETS);
}

/**
 * The countries a brief seeds X's locations with (#7015, Google Ads reviewer B4), on {@link microsoftBriefGeoSeed}'s
 * terms: the first selected platform's suggestion, held to the venue region for an event and left global for a course,
 * less the codes X sells no advertising in ({@link TWITTER_UNTARGETABLE_COUNTRY_CODES}) and capped at
 * {@link TWITTER_MAX_GEO_TARGETS}. Unlike Microsoft, X has no event-country fallback at create (no geo means every
 * market X serves), so an event whose platforms suggest nothing usable seeds its own country. A course with nothing
 * borrowed seeds nothing and stays global.
 */
export function twitterBriefGeoSeed(
  suggested: Readonly<Partial<Record<CampaignPlatform, unknown>>>,
  selectedPlatforms: readonly string[],
  hostCountry?: string | null,
  programType?: string | null
): string[] {
  const seed = borrowedBriefGeoSeed(suggested, selectedPlatforms, hostCountry, programType, TWITTER_UNTARGETABLE_COUNTRY_CODES, TWITTER_MAX_GEO_TARGETS);
  if (seed.length > 0 || programType === 'education') return seed;
  return briefVenueRegionCodes([], hostCountry).filter((code) => !TWITTER_UNTARGETABLE_COUNTRY_CODES.has(code));
}

/** The shared body of {@link microsoftBriefGeoSeed} and {@link twitterBriefGeoSeed}, with the platform's own limits. */
function borrowedBriefGeoSeed(
  suggested: Readonly<Partial<Record<CampaignPlatform, unknown>>>,
  selectedPlatforms: readonly string[],
  hostCountry: string | null | undefined,
  programType: string | null | undefined,
  untargetable: ReadonlySet<string>,
  max: number
): string[] {
  // A course's countries stay global, as the generate and refine paths leave them (no venue region, no India/China
  // rule); only the platform's own eligibility and count limit apply. An event's are held to the venue region.
  const course = programType === 'education';
  const host = course ? '' : typeof hostCountry === 'string' ? hostCountry.trim().toUpperCase() : '';
  // A platform whose suggestions all fall away leaves only the host, which briefVenueRegionCodes adds itself; keep it
  // as a last resort and try the next platform, so a later platform's usable neighbours are not skipped.
  let hostOnly: string[] = [];
  for (const platform of BRIEF_GEO_SEED_SOURCES) {
    if (!selectedPlatforms.includes(platform)) continue;
    const list = suggested[platform];
    const codes = (Array.isArray(list) ? list : []).map((entry) => (typeof entry === 'string' ? countryCodeForName(entry) : '')).filter((code) => code !== '');
    if (codes.length === 0) continue;
    const seed = (course ? [...new Set(codes.map((code) => code.trim().toUpperCase()))] : briefVenueRegionCodes(codes, hostCountry))
      .filter((code) => !untargetable.has(code))
      .slice(0, max);
    if (seed.some((code) => code !== host)) return seed;
    if (hostOnly.length === 0) hostOnly = seed;
  }
  return hostOnly;
}

/**
 * Hold the LinkedIn, Meta and Reddit blocks' suggested countries to the venue's region, in place (#6861, Google Ads
 * reviewer B4), on the generate and refine paths, the way {@link normalizeGoogleBriefTargetingFields} holds Google's.
 * Meta and Reddit suggest ISO codes ({@link briefVenueRegionCodes}); LinkedIn suggests names ({@link briefVenueRegionGeoNames}),
 * and the `resolved_geo_targets` a refine echoes back from the saved brief are held to the same names, so the Implement
 * tab does not seed a country the rule took out. Top-level blocks and those nested under `platforms` alike.
 */
export function holdSocialBriefGeosToVenueRegion(copy: Record<string, unknown>, hostCountry?: string | null): void {
  const nested = copy['platforms'];
  for (const source of [copy, nested]) {
    if (source === null || typeof source !== 'object' || Array.isArray(source)) continue;
    const record = source as Record<string, unknown>;
    for (const key of ['meta_ads', 'reddit_promoted', 'linkedin_sponsored']) {
      const block = record[key];
      if (block === null || typeof block !== 'object' || Array.isArray(block)) continue;
      const fields = block as Record<string, unknown>;
      if (Array.isArray(fields['recommended_geos'])) {
        fields['recommended_geos'] =
          key === 'linkedin_sponsored'
            ? briefVenueRegionGeoNames(fields['recommended_geos'], hostCountry)
            : briefVenueRegionCodes(fields['recommended_geos'], hostCountry);
      }
      if (key === 'linkedin_sponsored' && Array.isArray(fields['resolved_geo_targets'])) {
        fields['resolved_geo_targets'] = briefVenueRegionGeoTargets(fields['resolved_geo_targets'], hostCountry, 'label');
      }
    }
  }
}

/**
 * Geo-target entries held to the venue's region (#6861): the LinkedIn targeting strategy's `geo_targets` (named by `name`)
 * or a brief's resolved LinkedIn targets (named by `label`). An entry is kept when its name survives
 * {@link briefVenueRegionGeoNames}. Entries keep their other fields and their order, and none is added; anything that is not
 * an object with a string name passes through for the Plan tab's own filter.
 */
export function briefVenueRegionGeoTargets(targets: readonly unknown[], hostCountry?: string | null, nameKey: 'name' | 'label' = 'name'): unknown[] {
  const named = (entry: unknown): string | null => {
    if (entry === null || typeof entry !== 'object') return null;
    const name = (entry as Record<string, unknown>)[nameKey];
    return typeof name === 'string' ? name : null;
  };
  const keyOf = (name: string): string => countryCodeForName(name) || name.trim().toLowerCase();
  const kept = new Set(briefVenueRegionGeoNames(targets.map(named), hostCountry).map(keyOf));
  return targets.filter((entry) => {
    const name = named(entry);
    return name === null || kept.has(keyOf(name));
  });
}

/**
 * Hold a generated Google block's targeting fields to their bounds, in place (#6560): the Search block, or the Demand
 * Gen block of a Demand Gen-only brief, which carries them then (#6901). Runs on the generate and refine
 * paths, so a saved brief stores what the review step shows. `recommended_audience` and `assets_note` are replaced by
 * their normalized form, or removed when nothing usable is left. `recommended_geos` is held to the venue's region
 * ({@link googleBriefVenueRegionGeos}, #6734) and left to the Implement tab's seed for the rest.
 */
export function normalizeGoogleBriefTargetingFields(block: Record<string, unknown>, hostCountry?: string | null): void {
  if (Array.isArray(block['recommended_geos'])) block['recommended_geos'] = googleBriefVenueRegionGeos(block['recommended_geos'], hostCountry);

  const audience = normalizeGoogleBriefAudience(block['recommended_audience']);
  if (audience) block['recommended_audience'] = audience;
  else delete block['recommended_audience'];

  const assetsNote = normalizeGoogleBriefAssetsNote(block['assets_note']);
  if (assetsNote) block['assets_note'] = assetsNote;
  else delete block['assets_note'];
}

/**
 * What the Plan tab's Targeting block shows for a brief's Google targeting (#6560), read from the block that carries it:
 * the Search copy, or the Demand Gen copy of a Demand Gen-only brief (#6901). The countries the Implement tab
 * will seed (the same {@link googleBriefGeoSeed} filter, named by `getCountryByCode`), the recommended audience and the
 * assets note. Takes the block itself; the caller finds it with `googleBriefTargetingBlock`.
 * `null` when the brief says nothing about any of the three, so the block is hidden rather than empty.
 */
export function googleBriefTargeting(block: unknown): GoogleBriefTargeting | null {
  if (block === null || typeof block !== 'object' || Array.isArray(block)) return null;
  const record = block as Record<string, unknown>;
  const locations = googleBriefGeoSeed(record['recommended_geos']).map((code) => ({ code, name: getCountryByCode(code) }));
  const audience = normalizeGoogleBriefAudience(record['recommended_audience']);
  const assetsNote = normalizeGoogleBriefAssetsNote(record['assets_note']);
  if (locations.length === 0 && audience === null && assetsNote === '') return null;
  return { locations, audience, assetsNote };
}
