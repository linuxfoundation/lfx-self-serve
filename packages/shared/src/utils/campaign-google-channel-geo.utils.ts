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
 * left empty falls back to the event country further on, as the main list always has.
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
