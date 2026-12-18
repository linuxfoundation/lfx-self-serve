// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ASSIGNED_COUNTRY_CODES } from '../constants/campaign.constants';
import { googleAdsToUpperCode } from './campaign-google-assets.utils';
import { goTrimSpace } from './campaign-linkedin.utils';

/**
 * Editable Reddit target countries on the Implement tab (#7423). campaign-service refuses a country that is not an
 * assigned ISO 3166-1 alpha-2 code before creating anything, skips a blank one, sets no cap, and targets the US when it
 * is sent neither countries nor locations (`internal/platform/reddit/client.go`). A country a region, city or DMA
 * replaces is still dropped from what is sent (`redditGeoTargetsBesideSubCountry`), after these edits.
 */

/** The countries a create starts from: the operator's edits once made, else the seed (`redditEffectiveGeoTargets`). */
export function redditGeoTargetsInEffect(seed: readonly string[], edited: readonly string[] | null): string[] {
  return [...(edited ?? seed)];
}

/** A typed or picked country as the list holds it: trimmed and upper-cased, as campaign-service reads it. */
export function redditGeoTargetEntry(raw: string): string {
  return googleAdsToUpperCode(goTrimSpace(raw));
}

/** Whether `code` is one campaign-service takes: an assigned ISO 3166-1 alpha-2 country code. */
function assignedCountry(code: string): boolean {
  return /^[A-Z]{2}$/.test(code) && ASSIGNED_COUNTRY_CODES.has(code);
}

/**
 * Why a country ({@link redditGeoTargetEntry}) is not added to the targeted countries, or `null`: blank, not an assigned
 * ISO code, or one the campaign excludes (a country cannot be both). A country already held is not an error.
 */
export function redditGeoTargetAddRefusal(entry: string, excluded: readonly string[]): string | null {
  if (entry === '') return 'Enter a country.';
  if (!assignedCountry(entry)) return 'Pick a country, or enter its two-letter ISO country code.';
  if (excluded.some((code) => redditGeoTargetEntry(code) === entry)) return `${entry} is excluded. A country cannot be both targeted and excluded.`;
  return null;
}

/**
 * A stored draft's edited countries: each string read as {@link redditGeoTargetEntry}, kept only if it is an assigned
 * code, without repeats; else `undefined` (not an array: the brief's seed stands).
 */
export function redditGeoTargetsFromDraft(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const codes = value
    .filter((entry): entry is string => typeof entry === 'string')
    .map(redditGeoTargetEntry)
    .filter(assignedCountry);
  return [...new Set(codes)];
}

/**
 * What the countries editor says about what is sent, or `null` when a country is sent: with locations only, they are
 * all that is targeted; with neither, Create is held (`redditCreateRefusal`), so the operator is never sent to the US
 * default campaign-service would pick (#5980). Regions, cities and DMAs are offered only where their editor is shown.
 */
export function redditGeoTargetsNote(sent: readonly string[], locationsSent: boolean, locationsAvailable: boolean): string | null {
  if (sent.length > 0) return null;
  if (locationsSent) return 'No countries are sent: only the regions, cities and DMAs below are targeted.';
  return locationsAvailable ? 'No countries: add a country, or a region, city or DMA below, before creating.' : 'No countries: add a country before creating.';
}
