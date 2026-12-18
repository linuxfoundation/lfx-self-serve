// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GOOGLE_ADS_MAX_AD_GROUP_NAME_RUNES, GOOGLE_DISPLAY_AD_GROUP_NAME_SUFFIX, GOOGLE_DISPLAY_MAX_AD_GROUPS } from '../constants/campaign.constants';
import { googleAdGroupNameKey, googleAdGroupNamePart } from './campaign-google-demand-gen-ad-groups.utils';

/**
 * Named Display ad groups (campaign-service v1.0.31, #475): the refusals campaign-service makes on
 * `displayAdGroups` before the budget mutate (`validateDisplayAdGroups` in
 * `internal/platform/googleads/display_adgroups.go`).
 *
 * One judge, shared by the Implement tab, which holds Create on it, and the BFF, which refuses the
 * create with the same sentence. A refusal names a group by its position, never by its text: the BFF
 * logs the refusal, and a name is free text.
 */

/**
 * A named Display ad group's full name in Google Ads: `<event name> - Display Network | <its name>`.
 * Upstream sanitizes the event name the same way as the group's name (`displayAdGroupName` in
 * `display_creative.go`, then `sanitizeNamePart`).
 */
export function googleDisplayAdGroupName(eventName: string, name: string): string {
  return `${googleAdGroupNamePart(eventName)}${GOOGLE_DISPLAY_AD_GROUP_NAME_SUFFIX} | ${googleAdGroupNamePart(name)}`;
}

/** Whether a creative object holds anything at all; `null`, a non-object and `{}` hold nothing. */
function present(creative: unknown): boolean {
  return creative !== null && typeof creative === 'object' && Object.keys(creative).length > 0;
}

/**
 * Why campaign-service would refuse this `displayAdGroups` list, or `null`, in its order: the count,
 * then each group's name (blank, a full name over Google's 255 characters
 * (`namedAdGroupNameTooLong`), a repeat ignoring case (`adGroupNameKey`)), then its responsive display
 * ad (none, or one that fails its own rules).
 *
 * `eventName` is the event name campaign-service composes each full name from: the stored brief's
 * (`decodeBriefFields`) where the caller knows it, as the BFF does, else the request's, as the
 * Implement tab passes. The ad is judged by `creativeRefusal` when the caller passes one: the Implement
 * tab does, with the minimums it already holds the single Display ad to; the BFF does not, as it does
 * not judge the single Display ad.
 *
 * The campaign-level refusal (a list beside `displayCreative`) is the caller's: only it knows what else
 * the request carries. A group's audience lists are not judged: this application does not send them.
 */
export function googleDisplayAdGroupsRefusal(
  eventName: string,
  groups: unknown,
  creativeRefusal: (creative: unknown) => string | null = () => null
): string | null {
  if (!Array.isArray(groups)) return 'The Display ad groups must be a list.';
  if (groups.length > GOOGLE_DISPLAY_MAX_AD_GROUPS) {
    return `A Display campaign takes at most ${GOOGLE_DISPLAY_MAX_AD_GROUPS} ad groups, and ${groups.length} are set. Remove ${groups.length - GOOGLE_DISPLAY_MAX_AD_GROUPS} and create again.`;
  }
  const seen = new Map<string, number>();
  for (const [index, entry] of groups.entries()) {
    const position = index + 1;
    const group: Record<string, unknown> = entry !== null && typeof entry === 'object' && !Array.isArray(entry) ? (entry as Record<string, unknown>) : {};
    const label = typeof group['name'] === 'string' ? googleAdGroupNamePart(group['name']) : '';
    if (label === '') return `Display ad group ${position} needs a name. Each ad group needs its own name.`;
    const name = googleDisplayAdGroupName(eventName, label);
    const length = [...name].length;
    if (length > GOOGLE_ADS_MAX_AD_GROUP_NAME_RUNES) {
      return `Display ad group ${position}'s full name in Google Ads, the event name then "${GOOGLE_DISPLAY_AD_GROUP_NAME_SUFFIX} | " and its name, is ${length} characters, over Google's limit of ${GOOGLE_ADS_MAX_AD_GROUP_NAME_RUNES}. Shorten its name or the event name.`;
    }
    const key = googleAdGroupNameKey(name);
    const earlier = seen.get(key);
    if (earlier !== undefined) {
      return `Display ad group ${position} has the same name as ad group ${earlier}; Google Ads compares ad group names ignoring case. Rename one and create again.`;
    }
    seen.set(key, position);

    if (!present(group['creative'])) {
      return `Display ad group ${position} has no ad. Fill in its responsive display ad, because an ad group with no ad cannot serve.`;
    }
    const refusal = creativeRefusal(group['creative']);
    if (refusal !== null) return `Display ad group ${position}: ${refusal}`;
  }
  return null;
}

/**
 * Stored images in named Display ad groups (#7402). A Google image slot is keyed `<head>.<control>`; the
 * single Display ad's head is its request key, `displayCreative`, and named group `i`'s is
 * `displayAdGroups[i]`, the group's path on the wire. Keys stay two-part, so the slot code that reads
 * `<head>.<control>` reads a group's slot unchanged; only the head maps back to the catalogue group.
 */
const DISPLAY_SINGLE_SLOT_HEAD = 'displayCreative';
const DISPLAY_AD_GROUP_SLOT_HEAD = /^displayAdGroups\[(0|[1-9]\d*)\]$/;

/** Named Display ad group `index`'s slot head: `displayAdGroups[<index>]`. */
export function googleDisplayAdGroupSlotHead(index: number): string {
  return `displayAdGroups[${index}]`;
}

/** The named Display ad group a slot head names, or `null` for any other head. */
export function googleDisplayAdGroupSlotIndex(head: string): number | null {
  const match = DISPLAY_AD_GROUP_SLOT_HEAD.exec(head);
  return match ? Number(match[1]) : null;
}

/** The catalogue creative group whose fields a slot head's slots take: `displayCreative` for a named Display ad group, else the head itself. */
export function googleSlotCreativeGroupName(head: string): string {
  return googleDisplayAdGroupSlotIndex(head) === null ? head : DISPLAY_SINGLE_SLOT_HEAD;
}

/**
 * `slotKey` once named Display ad group `removed` is gone: `null` for one of that group's slots, the key
 * one position down for a later group's, and any other key as it was.
 */
export function googleDisplayAdGroupSlotAfterRemoved(slotKey: string, removed: number): string | null {
  const dot = slotKey.indexOf('.');
  const head = dot === -1 ? slotKey : slotKey.slice(0, dot);
  const index = googleDisplayAdGroupSlotIndex(head);
  if (index === null || index < removed) return slotKey;
  if (index === removed) return null;
  return `${googleDisplayAdGroupSlotHead(index - 1)}${slotKey.slice(head.length)}`;
}

/** The held images with named Display ad group `removed`'s slots dropped and each later group's moved down with it. */
export function googleHeldImagesAfterDisplayAdGroupRemoved<T>(held: Record<string, T[]>, removed: number): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const [slotKey, images] of Object.entries(held)) {
    const moved = googleDisplayAdGroupSlotAfterRemoved(slotKey, removed);
    if (moved !== null) out[moved] = images;
  }
  return out;
}

/**
 * The held images once the single Display ad is copied into named group `index` ("Copy the single ad into
 * this group"): the group's slots hold exactly what the single ad's do, each image a copy, and every other
 * slot is untouched. A group slot whose single-ad counterpart holds nothing is emptied, as the copy
 * replaces the group's ad.
 */
export function googleHeldImagesCopiedToDisplayAdGroup<T extends object>(held: Record<string, T[]>, index: number): Record<string, T[]> {
  const head = googleDisplayAdGroupSlotHead(index);
  const out: Record<string, T[]> = {};
  for (const [slotKey, images] of Object.entries(held)) {
    if (!slotKey.startsWith(`${head}.`)) out[slotKey] = images;
  }
  for (const [slotKey, images] of Object.entries(held)) {
    if (!slotKey.startsWith(`${DISPLAY_SINGLE_SLOT_HEAD}.`) || images.length === 0) continue;
    out[`${head}${slotKey.slice(DISPLAY_SINGLE_SLOT_HEAD.length)}`] = images.map((image) => ({ ...image }));
  }
  return out;
}

/**
 * The held images with the slots of every named Display ad group at or past position `count` dropped: `0` when
 * the groups themselves are cleared, the restored count after a draft restore, so no image stays keyed to a
 * group that does not exist (it would be neither shown nor sent, and would surface in the next group added).
 */
export function googleHeldImagesWithinDisplayAdGroups<T>(held: Record<string, T[]>, count: number): Record<string, T[]> {
  return Object.fromEntries(
    Object.entries(held).filter(([slotKey]) => {
      const index = googleDisplayAdGroupSlotIndex(slotKey.split('.')[0]);
      return index === null || index < count;
    })
  );
}

/**
 * Whether named Display ad group `index`'s ad holds anything "Copy the single ad into this group" would
 * replace: typed text in any field (`creative`, its raw values) or a held image in any of its slots. An
 * empty group is copied into straight away; one holding something asks first.
 */
export function googleDisplayAdGroupHasContent(creative: Record<string, unknown>, held: Record<string, readonly unknown[]>, index: number): boolean {
  if (Object.values(creative).some((value) => typeof value === 'string' && value.trim() !== '')) return true;
  const prefix = `${googleDisplayAdGroupSlotHead(index)}.`;
  return Object.entries(held).some(([slotKey, images]) => slotKey.startsWith(prefix) && images.length > 0);
}
