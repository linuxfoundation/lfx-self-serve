// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ASSIGNED_COUNTRY_CODES, REDDIT_EXCLUDED_SUBCOUNTRY_GEO_FIELD, REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS } from '../constants/campaign.constants';
import type { RedditConfigRefusal } from '../interfaces/campaign.interface';
import { googleAdsToUpperCode } from './campaign-google-assets.utils';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { redditSubCountryGeoCountry } from './campaign-reddit-subcountry-geo.utils';
import { redditDecodedConfigValue } from './campaign-reddit-targeting-exclusions.utils';
import { redditTargetingListFromDraft } from './campaign-reddit-targeting-lists.utils';

/**
 * Reddit regions, cities and DMAs to exclude on create (D12): `redditConfig.excludedSubCountryGeoTargets`. Held to
 * campaign-service's `checkRedditExcludedSubCountryGeoShape` / `checkRedditExcludedSubCountryGeo`
 * (`internal/dispatch/reddit_subcountry_exclusions.go`) and `NormalizeExcludedSubCountryGeoTargets`
 * (`internal/platform/reddit/subcountry_exclusions.go`, #865), so a create campaign-service would refuse from the config
 * alone is refused here first. Whether Reddit knows an id is campaign-service's own read, so its 400 for that passes
 * through. Messages name entries by position and never echo a caller value.
 */

const KEY = 'excludedSubCountryGeoTargets';

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * A list as campaign-service decodes it for the other keys: absent and `null` are empty, a `null` entry is `''` (as Go
 * decodes it into a string), and anything but an array of strings is empty too (its own check refuses it).
 */
function decodedList(config: Record<string, unknown>, key: string): string[] {
  const value = redditDecodedConfigValue(config, key);
  if (!Array.isArray(value) || !value.every((entry) => entry === null || typeof entry === 'string')) return [];
  return value.map((entry: string | null) => entry ?? '');
}

/** campaign-service's `upperSet`: the trimmed, upper-cased (as Go does), non-blank entries. */
function upperSet(list: readonly string[]): Set<string> {
  return new Set(list.map((entry) => googleAdsToUpperCode(goTrimSpace(entry))).filter((entry) => entry !== ''));
}

/**
 * Why `raw`'s excluded regions, cities and DMAs cannot be sent, or `null` (D12). Typed runtime checks, since the create
 * route forwards `redditConfig` as it comes. In campaign-service's order:
 *
 * - a case variant of the key, whatever the flag;
 * - a value that is not an array of strings, `null` included, and an empty list, since a field that is sent must mean
 *   something;
 * - the list while this deployment cannot send it (`enabled`): refused, never dropped;
 * - more than 50 entries, counted before duplicates are dropped;
 * - per entry, trimmed and upper-cased as Go does: a blank entry; a bare country (that belongs in `excludedGeoTargets`);
 *   an id that is not a region, city or DMA in an assigned country; an id also in `subCountryGeoTargets`; an id inside
 *   a country `excludedGeoTargets` excludes; an id inside a country the create does not target as a whole (`geoTargets`,
 *   or the US default when `geoTargets` and `subCountryGeoTargets` are both empty).
 *
 * A repeated id is not refused: campaign-service drops it, and a repeat passes every rule its first entry passed.
 */
export function redditExcludedSubCountryGeoRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  const config = plainRecord(raw);
  if (!config) return null;
  const field = REDDIT_EXCLUDED_SUBCOUNTRY_GEO_FIELD;
  if (Object.keys(config).some((key) => key !== KEY && foldKey(key) === foldKey(KEY))) return { field, message: `Send it as "${KEY}", spelled exactly.` };
  if (!(KEY in config) || config[KEY] === undefined) return null;
  const list = config[KEY];
  if (!Array.isArray(list) || !list.every((entry) => typeof entry === 'string')) return { field, message: 'Send it as a list of text entries.' };
  if (list.length === 0) return { field, message: 'An empty list is refused. Omit it to exclude no locations.' };
  if (!enabled) return { field, message: 'Reddit region, city and DMA exclusions are not enabled on this deployment. Remove them and create again.' };
  if (list.length > REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS) {
    return { field, message: `Exclude at most ${REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS} regions, cities and DMAs.` };
  }
  const geoTargets = upperSet(decodedList(config, 'geoTargets'));
  const subCountryList = decodedList(config, 'subCountryGeoTargets');
  const subTargeted = upperSet(subCountryList);
  const excludedCountries = upperSet(decodedList(config, 'excludedGeoTargets'));
  // campaign-service's `effectiveGeoSet`: the US default applies only when neither list is given.
  if (geoTargets.size === 0 && subCountryList.length === 0) geoTargets.add('US');
  const subTargetedCountries = new Set([...subTargeted].map((id) => redditSubCountryGeoCountry(id)).filter((country) => country !== null));
  for (const [i, entry] of list.entries()) {
    const position = `Location ${i + 1}`;
    const id = googleAdsToUpperCode(goTrimSpace(entry));
    if (id === '') return { field, message: `${position} is blank.` };
    if (/^[A-Z]{2}$/.test(id)) return { field, message: `${position} is a whole country. Put it in the excluded countries instead.` };
    const country = redditSubCountryGeoCountry(id);
    if (country === null || !ASSIGNED_COUNTRY_CODES.has(country)) {
      return { field, message: `${position} is not a Reddit region (US-CA), city (CA:6167865) or DMA (662) geolocation id.` };
    }
    if (subTargeted.has(id)) return { field, message: `${position} is also targeted. A location cannot be both targeted and excluded.` };
    if (excludedCountries.has(country)) return { field, message: `${position} is inside an excluded country, which is excluded already.` };
    if (!geoTargets.has(country)) {
      return subTargetedCountries.has(country)
        ? {
            field,
            message: `${position} is inside a country targeted only through regions, cities or DMAs. Exclude only inside a country targeted as a whole.`,
          }
        : { field, message: `${position} is inside a country the campaign does not target. Exclude only inside a targeted country.` };
    }
  }
  return null;
}

// === The Implement tab's excluded regions, cities and DMAs editor (D12) ===

/**
 * Why a typed id (`redditSubCountryGeoEntry`) is not added, or `null`: blank, a whole country, not a region, city or DMA
 * id in an assigned country, or a full list. An id the list already holds is not an error. The rules that depend on the
 * rest of the targeting are checked on the whole list ({@link redditExcludedSubCountryGeoDraftRefusal}), since the
 * targeting can change after an id is added.
 */
export function redditExcludedSubCountryGeoAddRefusal(held: readonly string[], entry: string): string | null {
  if (entry === '') return 'Enter a Reddit geolocation id.';
  if (/^[A-Z]{2}$/.test(entry)) return 'That is a whole country. Add it to the excluded countries instead.';
  const country = redditSubCountryGeoCountry(entry);
  if (country === null || !ASSIGNED_COUNTRY_CODES.has(country)) return 'Enter a Reddit region (US-CA), city (CA:6167865) or DMA (662) geolocation id.';
  return !held.includes(entry) && held.length >= REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS
    ? `Exclude at most ${REDDIT_MAX_EXCLUDED_SUBCOUNTRY_GEO_TARGETS} regions, cities and DMAs.`
    : null;
}

/** The `redditConfig` key a create carries: only on an explicit yes from `redditExcludedSubCountryGeoEnabled` and with an entry. */
export function redditExcludedSubCountryGeoField(excluded: readonly string[], enabled: boolean | null): { excludedSubCountryGeoTargets?: string[] } {
  return enabled === true && excluded.length > 0 ? { excludedSubCountryGeoTargets: [...excluded] } : {};
}

/**
 * Why the held exclusions break campaign-service's rules against the geo targets, sub-country locations and excluded
 * countries the create sends, or `null`: {@link redditExcludedSubCountryGeoRefusal} with the flag on, run only when the
 * list is sent. Pass the lists as the create sends them (the geo targets after a location replaced its country). The
 * message names the held id beside its position, since the chips are not numbered; the ids are the operator's own.
 */
export function redditExcludedSubCountryGeoDraftRefusal(
  excluded: readonly string[],
  sent: { geoTargets: readonly string[]; subCountryGeoTargets?: readonly string[]; excludedGeoTargets: readonly string[] },
  enabled: boolean | null
): string | null {
  const field = redditExcludedSubCountryGeoField(excluded, enabled);
  if (field.excludedSubCountryGeoTargets === undefined) return null;
  const message = redditExcludedSubCountryGeoRefusal({ ...sent, ...field }, true)?.message ?? null;
  return message?.replace(/^Location (\d+)/, (named, position: string) => `${named} (${excluded[Number(position) - 1]})`) ?? null;
}

/** A stored draft list as the editor holds it: the strings of an array, else `undefined` (the empty list stands). */
export function redditExcludedSubCountryGeoFromDraft(value: unknown): string[] | undefined {
  return redditTargetingListFromDraft(value);
}
