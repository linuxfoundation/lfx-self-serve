// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_DEMAND_GEN_VIDEO_CALL_TO_ACTION_REFUSAL,
  GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION,
  GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS,
  GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS,
  googleAdsDecodedText,
} from '../constants/campaign.constants';
import type { GoogleCreativeFieldSpec } from '../interfaces/campaign.interface';
import { googleCreativeImageUrlUsable, googleCreativeTextRepeatIndex } from './campaign-google-creative.utils';
import { googleAdsTextWeight } from './campaign-google-search-ads.utils';

/**
 * The Demand Gen video responsive ad (#460/#481): the refusals campaign-service makes on it before the
 * budget mutate (`validateDemandGenVideoSpec` and `validateYouTubeVideoIDs` in
 * `internal/platform/googleads`).
 *
 * One judge, shared by the Implement tab — which holds Create on it — and the BFF, which refuses the
 * create with the same sentence. It returns `null` when upstream would accept the ad, and is meant for
 * a creative that is present: an absent one is the "no ad" shell upstream accepts, and the caller
 * decides that before asking.
 */

/** A YouTube id's alphabet: the unreserved base64url characters (`isYouTubeIDRune`). */
const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

/**
 * Why upstream would refuse these YouTube video ids, or `null`. Each id is bare: a value carrying
 * `/`, `:` or `?` is a URL, which upstream refuses rather than guess which part is the id. Repeats
 * are refused as written (upstream keys them exactly, not case-folded), and there are 1 to
 * {@link GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS}.
 *
 * A refusal names the entry by its position, never by its text: the value is whatever was pasted,
 * and a pasted link can carry credentials (`https://user:secret@host/…`) that the BFF's refusal would
 * otherwise put into the logged validation error.
 */
export function googleDemandGenVideoIdsRefusal(ids: readonly string[]): string | null {
  const seen = new Set<string>();
  let position = 0;
  for (const raw of ids) {
    const id = googleAdsDecodedText(raw);
    if (id === '') continue;
    position++;
    if (id.includes('/') || id.includes(':') || id.includes('?')) {
      return `YouTube video ${position} is a link, not a video ID. Enter the bare ID — the part after "v=" in a watch link — and create again.`;
    }
    if (!YOUTUBE_ID_PATTERN.test(id)) {
      return `YouTube video ${position} is not a YouTube video ID: an ID has only letters, digits, "-" and "_". Correct it and create again.`;
    }
    if (seen.has(id)) {
      return `YouTube video ${position} repeats an earlier one. Remove the repeat and create again.`;
    }
    seen.add(id);
  }
  if (seen.size === 0) return 'The Demand Gen video ad needs at least one YouTube video ID.';
  if (seen.size > GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS) {
    return `The Demand Gen video ad takes at most ${GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS} YouTube videos, and ${seen.size} are listed. Remove ${seen.size - GOOGLE_DEMAND_GEN_VIDEO_MAX_VIDEOS} and create again.`;
  }
  return null;
}

/**
 * Why upstream would refuse this Demand Gen video ad, or `null` — every rule `validateDemandGenVideoSpec`
 * applies, in its order: the videos, exactly one logo, the three copy lists (counts, display widths
 * with CJK counted double, and case-insensitive repeats), the business name, and the call to action.
 *
 * `creative` is the ad as the request carries it, so it is read defensively: a field that is not the
 * expected shape counts as empty, and the count it then fails names it.
 */
export function googleDemandGenVideoCreativeRefusal(creative: unknown): string | null {
  if (creative === null || typeof creative !== 'object' || Array.isArray(creative)) {
    return 'The Demand Gen video ad must be an object of video IDs, a logo and copy.';
  }
  const ad = creative as Record<string, unknown>;

  const videos = googleDemandGenVideoIdsRefusal(stringList(ad['youtubeVideoIds']));
  if (videos !== null) return videos;

  const logoImages: unknown[] = Array.isArray(ad['logoImages']) ? ad['logoImages'] : [];
  const logos = logoImages.length;
  if (logos !== 1) {
    return `The Demand Gen video ad needs exactly one logo image, and ${logos} ${logos === 1 ? 'is' : 'are'} set. ${logos > 1 ? 'Remove the extra ones' : 'Add a square logo'} and create again.`;
  }
  if (!googleDemandGenVideoLogoUsable(logoImages[0])) {
    return "The Demand Gen video ad's logo must be a well-formed https image URL with a host, or an image from the brief's library. Correct it and create again.";
  }

  // Widened to the interface: the `as const` catalogue gives each entry only the keys it sets.
  const fields: readonly GoogleCreativeFieldSpec[] = GOOGLE_DEMAND_GEN_VIDEO_CREATIVE_FIELD_SPECS;
  for (const control of ['headlines', 'longHeadlines', 'descriptions'] as const) {
    const field = fields.find((entry) => entry.control === control);
    if (field === undefined) continue;
    const refusal = copyListRefusal(field, stringList(ad[control]));
    if (refusal !== null) return refusal;
  }

  const name = typeof ad['businessName'] === 'string' ? googleAdsDecodedText(ad['businessName']) : '';
  const nameField = fields.find((entry) => entry.control === 'businessName');
  if (name === '') return 'The Demand Gen video ad needs a business name.';
  if (nameField?.width !== undefined && googleAdsTextWeight(name) > nameField.width) {
    return `The Demand Gen video ad's business name is longer than the ${nameField.width} characters Google Ads allows; CJK and full-width characters count double. Shorten it and create again.`;
  }

  const cta = typeof ad['callToAction'] === 'string' ? googleAdsDecodedText(ad['callToAction']) : '';
  if (cta !== '' && !GOOGLE_DEMAND_GEN_VIDEO_CALLS_TO_ACTION.some((option) => option.value === cta)) {
    return GOOGLE_DEMAND_GEN_VIDEO_CALL_TO_ACTION_REFUSAL;
  }
  return null;
}

/**
 * Whether campaign-service would accept this logo entry before fetching it (`validateImageEntries`):
 * a stored library image (`{ imageAssetId }`, resolved upstream) or a pasted URL the shared image-URL
 * rule accepts ({@link googleCreativeImageUrlUsable}), the one the image creatives are held to too.
 */
function googleDemandGenVideoLogoUsable(entry: unknown): boolean {
  if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
    const id = (entry as Record<string, unknown>)['imageAssetId'];
    return typeof id === 'string' && googleAdsDecodedText(id) !== '';
  }
  if (typeof entry !== 'string') return false;
  return googleCreativeImageUrlUsable(googleAdsDecodedText(entry));
}

/**
 * A list field's non-blank strings as upstream reads them: decoded as Go's JSON decoder decodes them
 * (a lone surrogate becomes U+FFFD) and trimmed with Go's rules ({@link googleAdsDecodedText}).
 * Without the decode, `Register\ud800` and `Register\ud801` are two lines here and one repeated
 * line upstream. Anything that is not a string is empty.
 */
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => googleAdsDecodedText(entry))
    .filter((entry) => entry !== '');
}

/** `validateCreativeText`'s rules for one copy list: the count, each line's display width, and repeats. */
function copyListRefusal(field: GoogleCreativeFieldSpec, lines: readonly string[]): string | null {
  const label = field.label.toLowerCase();
  if (field.max !== undefined && lines.length > field.max) {
    return `The Demand Gen video ad takes at most ${field.max} ${label}, and ${lines.length} are set. Remove ${lines.length - field.max} and create again.`;
  }
  // The case-insensitive repeat rule the image creatives share (#7376), so the two cannot drift. Judged
  // inside the walk, after each line's width, so the first bad line wins as upstream reports it.
  const repeat = googleCreativeTextRepeatIndex(lines);
  for (const [index, line] of lines.entries()) {
    // Named by position, not echoed: copy is free text and can hold a pasted link (see
    // googleDemandGenVideoIdsRefusal).
    const which = `${singular(label)} ${index + 1}`;
    if (field.width !== undefined && googleAdsTextWeight(line) > field.width) {
      return `The Demand Gen video ad's ${which} is longer than the ${field.width} characters Google Ads allows; CJK and full-width characters count double. Shorten it and create again.`;
    }
    if (index === repeat) {
      return `The Demand Gen video ad's ${which} repeats an earlier one; Google Ads compares them ignoring case. Remove the repeat and create again.`;
    }
  }
  if (field.min !== undefined && lines.length < field.min) {
    return `The Demand Gen video ad needs at least ${field.min} ${field.min === 1 ? singular(label) : label}.`;
  }
  return null;
}

/** `headlines` → `headline`: the three list labels are regular plurals. */
function singular(label: string): string {
  return label.endsWith('s') ? label.slice(0, -1) : label;
}
