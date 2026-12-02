// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_GEO_TARGET_MAP } from '../constants/campaign.constants';
import { GoogleGeoChipView } from '../interfaces/campaign.interface';
import { googleResolvedGeoId } from './campaign-google-criteria.utils';

/**
 * The chips for a Google location list (#6554): each entry with the label recorded for it, or the
 * entry itself when none was (a country code, a typed id, or a draft saved before labels existed).
 */
export function googleGeoChips(ids: readonly string[], labels: Readonly<Record<string, unknown>>): GoogleGeoChipView[] {
  return ids.map((id) => {
    const label = Object.hasOwn(labels, id) ? labels[id] : undefined;
    return { id, label: typeof label === 'string' && label.trim() !== '' ? label : id };
  });
}

/**
 * The labels worth keeping for a Google location list (#6554): only those for entries still on the
 * list, and only string ones. A label is display text, so a removed entry's label, or a non-string
 * one restored from a draft, is dropped rather than carried.
 */
export function googleGeoLabelsFor(ids: readonly string[], labels: Readonly<Record<string, unknown>>): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const id of ids) {
    const label = Object.hasOwn(labels, id) ? labels[id] : undefined;
    if (typeof label === 'string') kept[id] = label;
  }
  return kept;
}

/**
 * The entry a place picked from the location search is excluded as (#6554): its country code when it
 * is one of the Countries list's places, so the Countries picker shows it ticked and either path makes
 * one exclusion; otherwise its geo target id.
 */
export function googleExcludedGeoEntryFor(id: string): string {
  return Object.keys(GOOGLE_ADS_GEO_TARGET_MAP).find((code) => GOOGLE_ADS_GEO_TARGET_MAP[code] === id) ?? id;
}

/**
 * The geo target ids an excluded list already covers, compared by RESOLVED id as upstream compares
 * them, so a searched `2840` counts as excluded once `US` is ticked. An entry that resolves to nothing
 * is kept as written.
 */
export function googleExcludedGeoIds(entries: readonly string[]): Set<string> {
  return new Set(entries.map((entry) => googleResolvedGeoId(entry) ?? entry));
}
