// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  googleAdsTrimSpace,
  GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS,
  GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES,
  GOOGLE_USER_LIST_TYPE_FILTER_ALL,
  GOOGLE_USER_LIST_TYPE_GROUPS,
  GOOGLE_USER_LIST_TYPE_LABELS,
} from '../constants/campaign.constants';
import type {
  GoogleAdsUserListOption,
  GoogleCampaignAudienceSegmentFault,
  GoogleCampaignAudienceSegmentsRefusal,
  GoogleTypedUserList,
  GoogleUserListTypeFilter,
  GoogleUserListTypeFilterOption,
  GoogleUserListTypeFilterView,
  GoogleUserListTypeGroup,
} from '../interfaces/campaign.interface';

/**
 * The Implement tab's audience segment picker (#5244) over the `googleAudienceSegments` list, which
 * stays the one thing the request is built from: one `customers/{id}/userLists/{id}` resource name
 * per entry, sent as the Search campaign's `campaignAudienceSegments`. Picking a list adds its
 * resource name exactly as typing it would, so a create sends the same request either way.
 */

/**
 * What the picker shows for one list: its name, its type in words, and a warning when Google reports
 * it cannot serve on Search (the only channel that takes audience segments here).
 */
export function googleUserListLabel(list: GoogleAdsUserListOption): string {
  const type = GOOGLE_USER_LIST_TYPE_LABELS[list.type] ?? sentenceCase(list.type);
  const words = type === '' ? '' : ` · ${type}`;
  return `${list.name}${words}${list.eligibleForSearch === false ? ' · not eligible for Search' : ''}`;
}

function sentenceCase(value: string): string {
  const words = value.toLowerCase().replace(/_/g, ' ');
  return words === '' ? '' : `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** The listed user lists not already among `picked`, in list order: the rows the picker still offers. */
export function googleUnpickedUserLists<T extends GoogleAdsUserListOption>(lists: readonly T[], picked: readonly string[]): T[] {
  const taken = new Set(picked);
  return lists.filter((list) => !taken.has(list.resourceName));
}

/**
 * The type filter group a raw Google UserListType falls in (#6558). CRM-based lists include the ones synced
 * from HubSpot, which is why they share a group. A type no group names is `other`, so it is never hidden
 * behind a group the filter does not offer.
 */
export function googleUserListTypeGroup(type: string): GoogleUserListTypeGroup {
  const group = GOOGLE_USER_LIST_TYPE_GROUPS.find((candidate) => (candidate.types as readonly string[]).includes(type));
  return group?.id ?? 'other';
}

/**
 * The type filter's rows for the loaded lists: "All types", then each group at least one list falls in, in
 * `GOOGLE_USER_LIST_TYPE_GROUPS` order. Empty when the lists fall in fewer than two groups, as narrowing
 * them would change nothing, which is how the tab knows to hide the filter.
 */
export function googleUserListTypeFilterOptions(lists: readonly GoogleTypedUserList[]): GoogleUserListTypeFilterOption[] {
  const present = new Set(lists.map((list) => googleUserListTypeGroup(list.type ?? '')));
  const groups = GOOGLE_USER_LIST_TYPE_GROUPS.filter((group) => present.has(group.id));
  if (groups.length < 2) return [];
  return [{ ...GOOGLE_USER_LIST_TYPE_FILTER_ALL }, ...groups.map((group) => ({ value: group.id, label: group.label }))];
}

/**
 * The filter value that applies: the chosen one while the filter still offers it, else "all". A new list
 * (another project, or one that no longer holds the chosen group) can drop the chosen group and hide the
 * filter, and a stale choice must not then empty the picker with no way to change it.
 */
export function googleUserListTypeFilterInEffect(
  chosen: GoogleUserListTypeFilter,
  options: readonly GoogleUserListTypeFilterOption[]
): GoogleUserListTypeFilter {
  return options.some((option) => option.value === chosen) ? chosen : GOOGLE_USER_LIST_TYPE_FILTER_ALL.value;
}

/** The lists in the filter's group, in list order; every list for "all". */
export function googleUserListsOfType<T extends GoogleTypedUserList>(lists: readonly T[], filter: GoogleUserListTypeFilter): T[] {
  if (filter === GOOGLE_USER_LIST_TYPE_FILTER_ALL.value) return [...lists];
  return lists.filter((list) => googleUserListTypeGroup(list.type ?? '') === filter);
}

/**
 * One picker's whole type filter (#6591), for a picker that keeps its own choice, such as each Display user
 * list picker: the rows offered for its unpicked lists, the choice that applies (a stale one reads as "all"),
 * and the lists of that group. Entries without a list type, such as custom audiences, offer no filter and
 * keep every row.
 */
export function googleUserListTypeFilterView<T extends GoogleTypedUserList>(
  lists: readonly T[],
  chosen: GoogleUserListTypeFilter
): GoogleUserListTypeFilterView<T> {
  const options = googleUserListTypeFilterOptions(lists);
  const inEffect = googleUserListTypeFilterInEffect(chosen, options);
  return { options, inEffect, lists: googleUserListsOfType(lists, inEffect) };
}

/**
 * Per-picker choices keyed by Display picker id, after named ad group `removed` is removed (#6591). Named groups' ids
 * are `<index>-<kind>`, so the removed group's keys are dropped and every later group's keys move down one, leaving
 * each remaining group with its own choice; the single-group (`single-<kind>`) and `excluded` keys are kept as they are.
 */
export function displayPickerChoicesAfterGroupRemoved<T>(choices: Partial<Record<string, T>>, removed: number): Partial<Record<string, T>> {
  const out: Partial<Record<string, T>> = {};
  for (const [id, value] of Object.entries(choices)) {
    const named = /^(\d+)-(.+)$/.exec(id);
    if (!named) {
      out[id] = value;
      continue;
    }
    const index = Number(named[1]);
    if (index === removed) continue;
    out[index > removed ? `${index - 1}-${named[2]}` : id] = value;
  }
  return out;
}

/** The largest positive int64, the bound Go's `strconv.ParseInt(s, 10, 64)` parses up to. */
const MAX_INT64_DIGITS = '9223372036854775807';

/**
 * Why upstream would refuse one `campaignAudienceSegments` entry, already trimmed with Go's rules, or
 * `null` when it would not: `validateCampaignAudienceSegments`' per-entry branches in its order
 * (`internal/platform/googleads/search_campaign_audiences.go:88-104` at v1.0.33). The account match
 * (`:99`) is not judged: this client does not know the campaign's account.
 */
export function googleCampaignAudienceSegmentFault(trimmed: string): GoogleCampaignAudienceSegmentFault | null {
  if (trimmed === '') return 'blank';
  const parts = trimmed.split('/');
  const digits = (value: string): boolean => /^[0-9]+$/.test(value);
  if (parts.length !== 4 || parts[0] !== 'customers' || !digits(parts[1]) || !digits(parts[3])) return 'shape';
  if (parts[2] !== 'userLists') return 'notUserList';
  return googleAdsCanonicalPositiveId(parts[3]) ? null : 'id';
}

/**
 * Whether an all-digit id is the canonical base-10 spelling of a positive int64: no leading zero, not
 * zero, and within int64, the round trip upstream's `canonicalCampaignID` requires
 * (`internal/platform/googleads/campaign_lookup.go:143`).
 */
export function googleAdsCanonicalPositiveId(id: string): boolean {
  if (!/^[1-9][0-9]*$/.test(id)) return false;
  return id.length < MAX_INT64_DIGITS.length || (id.length === MAX_INT64_DIGITS.length && id <= MAX_INT64_DIGITS);
}

/**
 * Why upstream would refuse a `campaignAudienceSegments` list, each entry already trimmed with Go's
 * rules, once its channel and level checks pass, or `null`: the raw bound before any entry, the first
 * bad entry, then the cap on the DISTINCT lists after the dedupe
 * (`search_campaign_audiences.go:82-112`). An empty list asks for nothing.
 */
export function googleCampaignAudienceSegmentsRefusal(segments: readonly string[]): GoogleCampaignAudienceSegmentsRefusal | null {
  if (segments.length > GOOGLE_ADS_MAX_CAMPAIGN_AUDIENCE_SEGMENT_ENTRIES) return { rule: 'entries', count: segments.length };
  for (const [index, segment] of segments.entries()) {
    const fault = googleCampaignAudienceSegmentFault(segment);
    if (fault !== null) return { rule: 'entry', position: index + 1, fault };
  }
  const distinct = new Set(segments).size;
  return distinct > GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS ? { rule: 'lists', count: distinct } : null;
}

/**
 * Why the Search campaign's excluded user lists (#7134) would be refused, or `null`. Sent as the Search
 * campaign's `excludedAudienceSegments`, campaign-level negative user lists (lfx-v2-campaign-service#765),
 * so Search spend skips people on a list such as the event's registrant list. Upstream refuses a list
 * that is not a list of strings, an entry that is not a canonical user list resource name, and a list
 * the campaign also observes; each is named here by position. Upstream also caps the entries at
 * {@link GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS}, counted before it collapses repeats, so the cap here counts
 * every entry too. The account match is upstream's.
 */
export function googleSearchExcludedUserListsRefusal(raw: unknown, observed: readonly string[]): string | null {
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
    return 'Google Ads excluded user lists must be a list of user list resource names.';
  }
  if (raw.length > GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS) {
    return `Google Ads takes at most ${GOOGLE_ADS_MAX_AUDIENCE_SEGMENTS} excluded user lists; ${raw.length} were sent.`;
  }
  const watched = new Set(observed.map((entry) => googleAdsTrimSpace(entry)));
  for (const [index, entry] of (raw as string[]).entries()) {
    const trimmed = googleAdsTrimSpace(entry);
    if (googleCampaignAudienceSegmentFault(trimmed) !== null) {
      return `Excluded user list ${index + 1} is not a user list's resource name, like customers/1234567890/userLists/987654321.`;
    }
    if (watched.has(trimmed)) {
      return `Excluded user list ${index + 1} is also an audience segment the campaign observes; remove it from one of the two.`;
    }
  }
  return null;
}

/**
 * How the Google audience notices name what a brief holds (#7134): its observed audience segments and its
 * Search excluded user lists, each named only when there is one, so an operator who only excluded lists
 * is not told about segments they never added. Empty when the brief holds neither.
 */
export function googleAudienceListsHeldLabel(observed: number, excluded: number): string {
  const parts: string[] = [];
  if (observed > 0) parts.push(`${observed} audience segment${observed === 1 ? '' : 's'}`);
  if (excluded > 0) parts.push(`${excluded} excluded user list${excluded === 1 ? '' : 's'}`);
  return parts.join(' and ');
}
