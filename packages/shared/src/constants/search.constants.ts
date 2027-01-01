// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * People-search copy every directory people picker shares (#7346). The pickers search the
 * query-index records the signed-in user can already see (`committee_member` or
 * `v1_meeting_registrant`), not an LF account directory, so the copy names that scope.
 */
export const PEOPLE_SEARCH_PLACEHOLDER = 'Search by name, LF username or email…';

/** Helper line for a picker that searches the `committee_member` index. */
export const PEOPLE_SEARCH_GROUPS_HELP = 'Searches people in groups you can see, by name, LF username or email.';

/** Helper line for a picker that searches the `v1_meeting_registrant` index. */
export const PEOPLE_SEARCH_MEETINGS_HELP = 'Searches people in meetings you can see, by name, LF username or email.';

/** Marker on a result row whose record carries an LF username (see `hasLfAccount`). */
export const PEOPLE_SEARCH_LF_ACCOUNT_LABEL = 'LF Account';

/** Marker on a result row whose record has no LF username, for a picker with no add-by-email path. */
export const PEOPLE_SEARCH_UNLINKED_MARKER = 'Not linked to an LF account.';

/** Marker plus remedy on an unlinked result row, for a picker that can add a person by email. */
export const PEOPLE_SEARCH_UNLINKED_NOTE = `${PEOPLE_SEARCH_UNLINKED_MARKER} Add them by their account email to link it.`;

/** Marker plus remedy on an unlinked result row, for a picker that can only invite a person by email. */
export const PEOPLE_SEARCH_UNLINKED_INVITE_NOTE = `${PEOPLE_SEARCH_UNLINKED_MARKER} Invite them by their account email to link it.`;

/** Lead of the no-results title; `formatPeopleSearchEmptyTitle` appends the quoted query. */
export const PEOPLE_SEARCH_EMPTY_PREFIX = 'No one you can see matches';

/** Second no-results line: an empty search proves nothing about whether the person has an LF account. */
export const PEOPLE_SEARCH_EMPTY_NO_ACCOUNT_NOTE = "That doesn't mean they have no LF account.";

/** No-results line for a picker that can add a person by email. */
export const PEOPLE_SEARCH_EMPTY_ADD_BY_EMAIL = 'You can still add them by their email.';

/** Shown instead of the no-results state while a directory query is too short to search. */
export const PEOPLE_SEARCH_MIN_QUERY_HINT = 'Type at least 2 characters to search.';

/** No-results line for a picker that can invite a person by email. */
export const PEOPLE_SEARCH_EMPTY_INVITE_BY_EMAIL = 'You can still invite them by their email.';

/**
 * The query-index corpora `GET /api/search/users` accepts as `type` — the runtime allowlist the
 * BFF validates against, and the source `UserSearchType` is derived from, so adding a corpus is
 * one edit rather than three.
 */
export const USER_SEARCH_TYPES = ['committee_member', 'v1_meeting_registrant'] as const;

/**
 * Lowercase letters and punctuation found in people's names that stripping combining marks leaves
 * as they are. Each maps to the same plain characters as Lucene's `asciifolding` filter (#7347).
 * This is a chosen subset, not the whole filter: a name spelled with any other character that only
 * `asciifolding` folds still needs an entry here, or the BFF drops the row an accent-folding index
 * returned.
 */
export const USER_SEARCH_CHARACTER_FOLDS: Readonly<Record<string, string>> = {
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
  ħ: 'h',
  ŧ: 't',
  ŋ: 'n',
  ə: 'a',
  ɔ: 'o',
  ɛ: 'e',
  ɓ: 'b',
  ɗ: 'd',
  ƙ: 'k',
  ɲ: 'n',
  ƴ: 'y',
  '\u{2018}': "'", // left single quotation mark
  '\u{2019}': "'", // right single quotation mark, the curly apostrophe
  '\u{2010}': '-', // hyphen
  '\u{2011}': '-', // non-breaking hyphen
  '\u{2013}': '-', // en dash
};
