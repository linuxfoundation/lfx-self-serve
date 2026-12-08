// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS,
  GOOGLE_CAMPAIGN_CHANNEL_LABELS,
  GOOGLE_CHANNELS_WITH_SHARED_NEGATIVE_KEYWORD_LISTS,
  googleAdsTrimSpace,
} from '../constants/campaign.constants';
import type { GoogleAdsSharedNegativeKeywordList, GoogleSharedNegativeKeywordListPickerOption } from '../interfaces/campaign.interface';

/**
 * The Search campaign's shared negative keyword lists (#6837): existing lists on the Google Ads account, attached by
 * resource name as `googleAdsConfig.sharedNegativeKeywordLists`. The rules are campaign-service's
 * `validateSharedNegativeKeywordLists` (`internal/platform/googleads/shared_negative_lists.go`): Search only, each entry
 * `customers/<cid>/sharedSets/<id>` with a positive canonical int64 id, repeats collapsed, at most
 * {@link GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS} distinct lists. The account match is upstream's alone.
 */

const SHARED_SET_RESOURCE_RE = /^customers\/\d+\/sharedSets\/([1-9]\d{0,18})$/;
/** The largest int64, as a string: an id of 19 digits is compared against it digit by digit. */
const INT64_MAX = '9223372036854775807';

/** Whether `name` is a `customers/<cid>/sharedSets/<id>` resource name upstream accepts (already trimmed). */
export function isGoogleSharedNegativeKeywordListResourceName(name: string): boolean {
  const match = SHARED_SET_RESOURCE_RE.exec(name);
  return match !== null && (match[1].length < INT64_MAX.length || match[1] <= INT64_MAX);
}

/** Whether a create on `channel` may carry shared negative keyword lists: Search alone. */
export function googleChannelTakesSharedNegativeKeywordLists(channel: string | null): boolean {
  return channel !== null && (GOOGLE_CHANNELS_WITH_SHARED_NEGATIVE_KEYWORD_LISTS as readonly string[]).includes(channel);
}

/** What the picker shows for one list: its name and how many keywords it holds, when Google said. */
export function googleSharedNegativeKeywordListLabel(list: GoogleAdsSharedNegativeKeywordList): string {
  if (list.memberCount === null) return list.name;
  return `${list.name} (${list.memberCount} ${list.memberCount === 1 ? 'keyword' : 'keywords'})`;
}

/** The picker's rows, one per list, in list order. */
export function googleSharedNegativeKeywordListOptions(lists: readonly GoogleAdsSharedNegativeKeywordList[]): GoogleSharedNegativeKeywordListPickerOption[] {
  return lists.map((list) => ({ resourceName: list.resourceName, label: googleSharedNegativeKeywordListLabel(list) }));
}

/** The lists as held: trimmed, blanks dropped, each once, in first-seen order. */
export function googleSharedNegativeKeywordListsDistinct(lists: readonly string[]): string[] {
  // A non-string entry is dropped rather than trimmed: the create body is caller-controlled, and the refusal that names a
  // malformed entry runs only on the campaign-service create road.
  const names = lists.filter((name): name is string => typeof name === 'string');
  return [...new Set(names.map((name) => googleAdsTrimSpace(name)).filter((name) => name !== ''))];
}

/**
 * A pick from the picker as it is held: distinct, and never past the cap. A pick that would go past it keeps the lists
 * already held and drops the newest, so the operator sees the pick refused rather than an earlier one lost.
 */
export function googleSharedNegativeKeywordListsPicked(previous: readonly string[], next: readonly string[]): string[] {
  const distinct = googleSharedNegativeKeywordListsDistinct(next);
  if (distinct.length <= GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS) return distinct;
  const kept = distinct.filter((name) => previous.includes(name));
  return kept.slice(0, GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS);
}

/**
 * The held lists that are still on the account the picker read, in held order: a list from another project's read,
 * or one the account no longer has, is dropped rather than sent. `null` lists (the read failed) keep nothing.
 */
export function googleSharedNegativeKeywordListsKept(held: readonly string[], lists: readonly { resourceName: string }[] | null): string[] {
  if (lists === null) return [];
  const listed = new Set(lists.map((list) => list.resourceName));
  return held.filter((name) => listed.has(name));
}

/**
 * The request key for the held lists on `channel`, spread-ready, or `{}`: only on Search, only when non-empty, and
 * distinct. Omitted rather than sent empty, so a create without lists is the request it was before the field existed.
 */
export function googleSharedNegativeKeywordListsPayload(channel: string | null, held: readonly string[]): { sharedNegativeKeywordLists?: string[] } {
  if (!googleChannelTakesSharedNegativeKeywordLists(channel)) return {};
  const lists = googleSharedNegativeKeywordListsDistinct(held);
  return lists.length > 0 ? { sharedNegativeKeywordLists: lists } : {};
}

/**
 * Why campaign-service would refuse a create's `sharedNegativeKeywordLists`, or `null`, in its order: the decode into a
 * string list, nothing at all for an empty list, the Search-only fence, then each entry (blank, then shape), then the
 * cap on the distinct lists. `raw` is the present, non-null value; `channel` the Google channel the request names.
 * Entries are named by position, never by their text.
 */
export function googleSharedNegativeKeywordListsRefusal(raw: unknown, channel: string | null): string | null {
  if (!Array.isArray(raw) || raw.some((entry) => typeof entry !== 'string')) {
    return 'Google Ads shared negative keyword lists must be a list of shared set resource names.';
  }
  const entries = raw as string[];
  if (entries.length === 0) return null;
  if (!googleChannelTakesSharedNegativeKeywordLists(channel)) {
    const label = channel === null ? 'this' : (GOOGLE_CAMPAIGN_CHANNEL_LABELS[channel as keyof typeof GOOGLE_CAMPAIGN_CHANNEL_LABELS] ?? channel);
    return `Google Ads attaches shared negative keyword lists only to Search campaigns, not to ${label} campaigns. Remove the lists or pick Search, then create again.`;
  }
  for (const [index, entry] of entries.entries()) {
    const name = googleAdsTrimSpace(entry);
    if (name === '') {
      return `Google Ads shared negative keyword lists cannot include a blank entry (list ${index + 1}). Remove it and create again.`;
    }
    if (!isGoogleSharedNegativeKeywordListResourceName(name)) {
      return `The Google Ads shared negative keyword list ${index + 1} is not a shared set resource name. Use the form customers/{customerId}/sharedSets/{id} and create again.`;
    }
  }
  const count = googleSharedNegativeKeywordListsDistinct(entries).length;
  if (count > GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS) {
    return `Google Ads attaches at most ${GOOGLE_ADS_MAX_SHARED_NEGATIVE_KEYWORD_LISTS} different shared negative keyword lists to one campaign, and this one has ${count}. Remove some and create again.`;
  }
  return null;
}
