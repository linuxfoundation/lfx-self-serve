// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_MAX_SEARCH_DESCRIPTIONS,
  GOOGLE_ADS_MAX_SEARCH_HEADLINES,
  GOOGLE_RSA_DESCRIPTION_PIN_FIELDS,
  GOOGLE_RSA_HEADLINE_PIN_FIELDS,
  GOOGLE_SEARCH_AD_MIN_LINES,
  googleAdsDecodedText,
} from '../constants/campaign.constants';
import type { GoogleRsaPinKind, GoogleRsaTextPin } from '../interfaces/campaign.interface';

/**
 * Responsive search ad pinning on a Google Search create (G11, lfx-v2-campaign-service#872): a headline
 * pinned to `HEADLINE_1`..`3`, a description to `DESCRIPTION_1`..`2`, sent as `headlinePins` /
 * `descriptionPins` (`[{text, pinnedField}]`), each naming its line by exact text after trimming.
 *
 * The refusal mirrors `resolvePins` (`ad_pins.go`), judged on the lines campaign-service composes: decoded
 * as Go decodes them (a lone surrogate reads as U+FFFD, {@link googleAdsDecodedText}) and trimmed,
 * blanks and exact duplicates dropped, capped at 15 headlines / 4 descriptions, then padded to Google's
 * minimum (3 / 2) with unpinned default lines. One judge for the Implement tab, which holds Create on it,
 * and the BFF, which refuses the create with the same sentence.
 */

/** The positions a line of this kind can take. */
export function googleRsaPinFields(kind: GoogleRsaPinKind): readonly string[] {
  return kind === 'headline' ? GOOGLE_RSA_HEADLINE_PIN_FIELDS : GOOGLE_RSA_DESCRIPTION_PIN_FIELDS;
}

/**
 * The pins as the request carries them, from the form's lines and the pin chosen beside each (`''` for
 * none), parallel by index. A blank line or an unpinned one adds nothing, so with no pin chosen the result
 * is empty and the request omits the field.
 */
export function googleRsaPinsPayload(lines: readonly string[], pins: readonly string[]): GoogleRsaTextPin[] {
  const out: GoogleRsaTextPin[] = [];
  lines.forEach((line, i) => {
    const text = googleAdsDecodedText(typeof line === 'string' ? line : '');
    const pinnedField = pins[i] ?? '';
    if (text !== '' && pinnedField !== '') out.push({ text, pinnedField });
  });
  return out;
}

/**
 * Why campaign-service would refuse these pins on an ad with these lines, or `null`. `lines` are the
 * ad's headlines (or descriptions) as sent; `pins` the wire list, absent or `null` meaning none and any
 * other value that is not a list refused, since the BFF would drop it. Then in upstream's order: a pin with no text,
 * a field of the wrong kind, a pin naming no line, one line pinned to two positions, then Google's fill
 * rule: every position must be fillable by a line pinned to it or by a distinct unpinned line.
 */
export function googleRsaPinsRefusal(kind: GoogleRsaPinKind, lines: unknown, pins: unknown): string | null {
  // Absent and null are unset; any other value that is not a list would be dropped on the way out, so it is named.
  if (pins === undefined || pins === null) return null;
  if (!Array.isArray(pins)) return `The ${kind} pins must be a list of {text, pinnedField}.`;
  if (pins.length === 0) return null;
  const fields = googleRsaPinFields(kind);
  const max = kind === 'headline' ? GOOGLE_ADS_MAX_SEARCH_HEADLINES : GOOGLE_ADS_MAX_SEARCH_DESCRIPTIONS;
  const min = kind === 'headline' ? GOOGLE_SEARCH_AD_MIN_LINES.headlines : GOOGLE_SEARCH_AD_MIN_LINES.descriptions;
  const composed: string[] = [];
  for (const raw of Array.isArray(lines) ? lines : []) {
    const text = typeof raw === 'string' ? googleAdsDecodedText(raw) : '';
    if (text !== '' && !composed.includes(text) && composed.length < max) composed.push(text);
  }
  const pinOf = new Map<string, string>();
  for (const pin of pins) {
    const record = (pin ?? {}) as Record<string, unknown>;
    const text = typeof record['text'] === 'string' ? googleAdsDecodedText(record['text']) : '';
    if (text === '') return `A ${kind} pin names no ${kind}; pin a line that has text.`;
    const field = typeof record['pinnedField'] === 'string' ? record['pinnedField'].trim().toUpperCase() : '';
    if (!fields.includes(field)) return `The ${kind} "${text}" cannot be pinned to ${String(record['pinnedField'])}; a ${kind} takes ${fields.join(', ')}.`;
    if (!composed.includes(text)) return `The ${kind} pin "${text}" names no ${kind} of this ad.`;
    const earlier = pinOf.get(text);
    if (earlier !== undefined && earlier !== field) return `The ${kind} "${text}" is pinned to two positions; keep one pin.`;
    pinOf.set(text, field);
  }
  const padded = Math.max(0, min - composed.length);
  const unpinned = composed.length - pinOf.size + padded;
  const open = fields.length - new Set(pinOf.values()).size;
  if (unpinned < open) {
    return `The ${kind} pins leave ${open} position(s) for unpinned ${kind}s but only ${unpinned} ${kind}(s) are unpinned. Google fills every position, so unpin a ${kind} or add another.`;
  }
  return null;
}
