// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  REDDIT_TARGETING_QUERY_MAX_LENGTH,
  REDDIT_TARGETING_SEARCH_BUSY_MESSAGE,
  REDDIT_TARGETING_SEARCH_FAILED_MESSAGE,
  REDDIT_TARGETING_SEARCH_NO_MATCH_MESSAGE,
  REDDIT_TARGETING_SEARCH_PENDING_MESSAGE,
  REDDIT_TARGETING_SEARCH_TRUNCATED_MESSAGE,
  REDDIT_TARGETING_SEARCH_TYPES,
  REDDIT_TARGETING_SEARCH_UNAVAILABLE_MESSAGE,
} from '../constants/campaign.constants';
import type {
  CampaignServiceRedditTargetingSearch,
  RedditTargetingLocationKind,
  RedditTargetingSearchChoice,
  RedditTargetingSearchOption,
  RedditTargetingSearchType,
} from '../interfaces/campaign.interface';

/**
 * The Reddit targeting search (D24, linuxfoundation/lfx-v2-campaign-service#875): Reddit regions, cities and DMAs, and
 * Reddit interests, picked by name instead of typed as ids. The BFF's `GET /api/campaigns/reddit/targeting-search` and
 * the Implement tab's `lfx-reddit-targeting-search` box both read these rules.
 */

/** The location kinds a pick may add: a whole country goes to the geo targets, never to the regions, cities and DMAs. */
const SUB_COUNTRY_KINDS: readonly RedditTargetingLocationKind[] = ['region', 'dma', 'city'];

// eslint-disable-next-line no-control-regex -- matching control characters is the point.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

/** Narrows a search type the BFF serves. */
export function isRedditTargetingSearchType(value: unknown): value is RedditTargetingSearchType {
  return typeof value === 'string' && (REDDIT_TARGETING_SEARCH_TYPES as readonly string[]).includes(value);
}

/**
 * Why a search cannot be sent, or `null`, as campaign-service checks it: a known type; for a location, a two-letter
 * country (refused for an interest); and a query of 1 to 100 characters after trimming, counted in code points, with no
 * control character. The message never repeats the query.
 */
export function redditTargetingSearchRefusal(type: unknown, country: unknown, query: unknown): string | null {
  if (!isRedditTargetingSearchType(type)) return `The search type must be one of ${REDDIT_TARGETING_SEARCH_TYPES.join(', ')}.`;
  if (type === 'location' && (typeof country !== 'string' || !/^[A-Za-z]{2}$/.test(country.trim()))) return 'A location search needs a two-letter country.';
  if (type === 'interest' && country !== undefined && country !== '') return 'An interest search takes no country.';
  const trimmed = typeof query === 'string' ? query.trim() : '';
  const length = [...trimmed].length;
  if (length < 1 || length > REDDIT_TARGETING_QUERY_MAX_LENGTH || CONTROL_CHARACTERS.test(trimmed)) {
    return `Search with 1–${REDDIT_TARGETING_QUERY_MAX_LENGTH} characters, on one line.`;
  }
  return null;
}

/** What the box sends for a typed query: trimmed and cut to the upstream maximum (in code points), or `''`, meaning "do not search". */
export function redditTargetingSearchQuery(raw: string): string {
  const query = [...raw.trim()].slice(0, REDDIT_TARGETING_QUERY_MAX_LENGTH).join('').trim();
  return redditTargetingSearchRefusal('interest', undefined, query) === null ? query : '';
}

/**
 * The options the BFF serves from campaign-service's answer: each with a non-blank string id and name. A location keeps
 * a region, city or DMA, with its kind and upper-cased country, and one with no kind (the contract makes it optional),
 * but never a whole country, which belongs in the geo targets; an interest keeps neither. An option repeating an earlier
 * id is dropped.
 */
export function redditTargetingSearchOptions(
  type: RedditTargetingSearchType,
  raw: CampaignServiceRedditTargetingSearch['options']
): RedditTargetingSearchOption[] {
  const seen = new Set<string>();
  const out: RedditTargetingSearchOption[] = [];
  for (const option of raw ?? []) {
    const id = typeof option?.id === 'string' ? option.id.trim() : '';
    const name = typeof option?.name === 'string' ? option.name.trim() : '';
    if (id === '' || name === '' || seen.has(id)) continue;
    if (type === 'interest') {
      seen.add(id);
      out.push({ id, name });
      continue;
    }
    const kind = option.kind === undefined || option.kind === null ? undefined : (option.kind as RedditTargetingLocationKind);
    // An unknown kind, or none on a bare two-letter id, is a country or something the create cannot take.
    if (kind === undefined ? /^[A-Za-z]{2}$/.test(id) : !SUB_COUNTRY_KINDS.includes(kind)) continue;
    seen.add(id);
    const country = typeof option.country === 'string' && /^[A-Za-z]{2}$/.test(option.country) ? option.country.toUpperCase() : undefined;
    out.push({ id, name, ...(kind === undefined ? {} : { kind }), ...(country === undefined ? {} : { country }) });
  }
  return out;
}

/**
 * The popup rows for an answer, each with what a pick adds: always the option's id, which the create takes as-is
 * (campaign-service refuses an interest name another interest shares, and a pair can straddle the list's cut-off).
 * A location reads as its name and kind (`Virginia · region`), an interest as its name; either with its id too when
 * another option here reads the same, ignoring case.
 */
export function redditTargetingSearchChoices(type: RedditTargetingSearchType, options: readonly RedditTargetingSearchOption[]): RedditTargetingSearchChoice[] {
  if (type === 'location') {
    const labels = new Map<string, number>();
    for (const option of options)
      labels.set(redditLocationOptionLabel(option).toLowerCase(), (labels.get(redditLocationOptionLabel(option).toLowerCase()) ?? 0) + 1);
    return options.map((option) => {
      const label = redditLocationOptionLabel(option);
      return { id: option.id, label: (labels.get(label.toLowerCase()) ?? 0) > 1 ? `${label} (${option.id})` : label, entry: option.id };
    });
  }
  const names = new Map<string, number>();
  for (const option of options) names.set(option.name.toLowerCase(), (names.get(option.name.toLowerCase()) ?? 0) + 1);
  return options.map((option) => {
    const shared = (names.get(option.name.toLowerCase()) ?? 0) > 1;
    return { id: option.id, label: shared ? `${option.name} (${option.id})` : option.name, entry: option.id };
  });
}

/** A location option as its row reads: its name and kind, a DMA spelled out (`New York · DMA`). */
export function redditLocationOptionLabel(option: RedditTargetingSearchOption): string {
  const kind = option.kind === 'dma' ? 'DMA' : option.kind;
  return kind === undefined ? option.name : `${option.name} · ${kind}`;
}

/** The countries a location search may look in: the geo targets' two-letter codes, upper-cased, de-duplicated, in order. */
export function redditLocationSearchCountries(geoTargets: readonly string[]): string[] {
  const out: string[] = [];
  for (const code of geoTargets) {
    const upper = code.trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(upper) && !out.includes(upper)) out.push(upper);
  }
  return out;
}

/** What a failed search tells the user, from its HTTP status (`0` when there is none): never the query. */
export function redditTargetingSearchFailure(status: number): string {
  if (status === 503) return REDDIT_TARGETING_SEARCH_BUSY_MESSAGE;
  if (status === 404) return REDDIT_TARGETING_SEARCH_UNAVAILABLE_MESSAGE;
  return REDDIT_TARGETING_SEARCH_FAILED_MESSAGE;
}

/** What the popup says while it has no rows: searching, the failure, or that nothing matched. */
export function redditTargetingSearchEmptyMessage(pending: boolean, failure: string | null): string {
  if (pending) return REDDIT_TARGETING_SEARCH_PENDING_MESSAGE;
  return failure ?? REDDIT_TARGETING_SEARCH_NO_MATCH_MESSAGE;
}

/** The hint under a truncated answer, or `null`. */
export function redditTargetingSearchTruncatedHint(truncated: boolean): string | null {
  return truncated ? REDDIT_TARGETING_SEARCH_TRUNCATED_MESSAGE : null;
}

/** The picked names a draft carries (D24) when they are an object, keeping only non-blank string names under non-blank ids. */
export function redditTargetingSearchNamesFromDraft(raw: unknown): Record<string, string> | undefined {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  for (const [id, name] of Object.entries(raw)) {
    if (id.trim() !== '' && typeof name === 'string' && name.trim() !== '') out[id] = name;
  }
  return out;
}

/** The picked names for the ids still held, so a removed pick's name leaves the draft with it. */
export function redditTargetingSearchNamesHeld(names: Readonly<Record<string, string>>, held: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of held) {
    if (Object.hasOwn(names, id)) out[id] = names[id];
  }
  return out;
}

/** The name a picked location keeps for its chip: its row's label without the id a same-named row added, since the chip shows the id. */
export function redditLocationPickName(choice: RedditTargetingSearchChoice): string {
  const suffix = ` (${choice.id})`;
  return choice.label.endsWith(suffix) ? choice.label.slice(0, -suffix.length) : choice.label;
}
