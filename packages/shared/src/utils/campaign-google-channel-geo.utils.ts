// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GoogleCampaignChannel } from '../interfaces/campaign.interface';

/**
 * Demand Gen's own country list, when it applies, or `null` (#6899, the Google Ads reviewer's A4).
 *
 * A Search + Demand Gen create used to send both campaigns one country list. With "Use different countries for
 * Demand Gen" on, `own` holds Demand Gen's list; it applies only while both Search and Demand Gen are ticked, since
 * with one of them alone the main list is that campaign's own already. `null` while the option is off.
 */
export function googleDemandGenCountries(own: readonly string[] | null, searchTicked: boolean, demandGenTicked: boolean): string[] | null {
  return own !== null && searchTicked && demandGenTicked ? [...own] : null;
}

/**
 * The country list one Google channel's create carries (#6899): Demand Gen's own list
 * ({@link googleDemandGenCountries}) on the Demand Gen campaign when there is one, else the main list. Either list
 * left empty falls back as {@link googleCountriesOrFallback} says.
 */
export function googleChannelCountryTargets(channel: GoogleCampaignChannel | null, main: readonly string[], demandGen: readonly string[] | null): string[] {
  return channel === 'demand-gen' && demandGen !== null ? [...demandGen] : [...main];
}

/**
 * `list` with `code` added, or `list` itself when the add is refused: a blank code, one already listed, or a list
 * that with `alsoSent` (the postal-code ids sent in the same `geoTargets` list) already holds `max` entries.
 */
export function googleGeoListWith(list: readonly string[], code: string, alsoSent: number, max: number): readonly string[] {
  if (code === '' || list.includes(code) || list.length + alsoSent >= max) return list;
  return [...list, code];
}

/**
 * The `geoTargets` one Google campaign sends (moved here from the Implement tab for #6899, so Demand Gen's own list
 * follows the same rule): its countries, then the postal-code ids, in the one list upstream reads both from. With
 * neither, the event country (`fallback`, unfiltered, so a blank one reaches the BFF's own guard), unless radius
 * targets are sent: Google serves the union of every location criterion, so a country beside a radius would buy the
 * whole country and make the radius mean nothing.
 */
export function googleCountriesOrFallback(countries: readonly string[], postal: readonly string[], radiusCount: number, fallback: string): string[] {
  if (countries.length > 0 || postal.length > 0) return [...countries, ...postal];
  return radiusCount > 0 ? [] : [fallback];
}

/**
 * The longest `geoTargets` list any Google campaign of this create sends (#6899): the larger of the main country list
 * and Demand Gen's own, plus the postal-code ids both carry. Upstream's cap is per campaign, so this is the count to
 * hold against it.
 */
export function googleLargestGeoListCount(main: readonly string[], demandGen: readonly string[] | null, postalCount: number): number {
  return Math.max(main.length, demandGen?.length ?? 0) + postalCount;
}
