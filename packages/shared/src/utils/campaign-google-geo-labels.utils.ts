// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GoogleGeoChipView } from '../interfaces/campaign.interface';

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
