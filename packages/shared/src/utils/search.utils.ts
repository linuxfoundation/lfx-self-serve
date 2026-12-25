// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PEOPLE_SEARCH_EMPTY_PREFIX, USER_SEARCH_CHARACTER_FOLDS } from '../constants/search.constants';
import { UserSearchRelevance } from '../enums';
import { UserSearchResult } from '../interfaces';
import { stripDiacritics } from './string.utils';

/** Minimal user shape needed to rank a search result. */
type RankableUser = Pick<UserSearchResult, 'first_name' | 'last_name' | 'email' | 'username'>;

/** Null-safe normalization for case-insensitive comparison: coalesces nullish to '', trims, lowercases. */
function normalize(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * {@link normalize} plus accent and apostrophe folding, so `jose` compares equal to José, `soren` to
 * Søren and `o'brien` to O’Brien, as on an accent-folding index. For matching names against a query
 * only: identity comparisons use {@link normalize}, because two accounts may differ by nothing but
 * an accent.
 */
function fold(value: string | null | undefined): string {
  return stripDiacritics(normalize(value)).replace(/\P{ASCII}/gu, (character) => USER_SEARCH_CHARACTER_FOLDS[character] ?? character);
}

/**
 * Scores a single user against a query. Both sides are lowercased, trimmed and
 * accent-folded internally, so it is safe to call with raw input.
 * Exposed for testing and reuse; callers normally use {@link rankUserSearchResults}.
 */
export function scoreUserSearchResult(user: RankableUser, query: string): UserSearchRelevance {
  const q = fold(query);
  if (!q) {
    return UserSearchRelevance.Incidental;
  }

  const first = fold(user.first_name);
  const last = fold(user.last_name);
  const full = `${first} ${last}`.trim();
  const username = fold(user.username);
  const email = fold(user.email);

  if (first === q || last === q || full === q) {
    return UserSearchRelevance.ExactName;
  }
  if (first.startsWith(q) || last.startsWith(q) || full.startsWith(q)) {
    return UserSearchRelevance.NamePrefix;
  }
  if (full.includes(q)) {
    return UserSearchRelevance.NameSubstring;
  }
  if (username.includes(q)) {
    return UserSearchRelevance.UsernameMatch;
  }
  if (email.includes(q)) {
    return UserSearchRelevance.EmailMatch;
  }
  return UserSearchRelevance.Incidental;
}

/**
 * Re-ranks user search results so name matches surface first and incidental
 * alias matches are demoted.
 *
 * The upstream query service matches `name` against `name_and_aliases` with a
 * `search_as_you_type` leading-prefix match (every typed term must prefix a
 * token; there is no infix matching). For `committee_member` that field holds
 * the committee name, first/last name, username and "first last" — not the
 * email — so upstream can return a hit on the committee name ("Governing" returns
 * every member of a Governing Board; the BFF drops those rows, see
 * {@link matchesUserSearchQuery}) or on a username the client cannot tell apart
 * from a name. This client-side pass orders what remains by sorting
 * exact > name-prefix > name-substring > username > email > incidental.
 *
 * It **demotes** rather than drops or caps: low-relevance rows sort to the
 * bottom but are never removed, so a legitimate hit on an upstream alias the
 * client can't see (a field outside name/username/email) is never hard-filtered
 * out. Email queries need no special case: name fields won't match, so genuine
 * email hits naturally rank above the rest. Limiting the visible count, if
 * desired, is left to the UI layer as a deliberate decision.
 *
 * Ordering is stable: results within the same tier keep their upstream order.
 *
 * @param results Upstream results to rank.
 * @param query  Raw user query (normalized internally).
 */
export function rankUserSearchResults<T extends RankableUser>(results: T[], query: string): T[] {
  const q = normalize(query);
  if (!q) {
    return results;
  }

  return results
    .map((result, index) => ({ result, index, score: scoreUserSearchResult(result, q) }))
    .sort((a, b) => (a.score === b.score ? a.index - b.index : a.score - b.score))
    .map((entry) => entry.result);
}

/**
 * Filters a caller-supplied candidate list the way a directory search would answer it, then
 * ranks the matches with {@link rankUserSearchResults}. Case- and accent-insensitive substring over the
 * composed full name, the email and the username — substring rather than prefix because the list
 * is small and local (the formation assignee picker's people on the project, #2594), so a typed
 * email fragment such as "@partner" is a legitimate way to find someone. An empty query returns
 * every candidate in the caller's order, so a picker can open onto the whole list before anything
 * is typed.
 */
export function filterUserSearchCandidates<T extends RankableUser>(candidates: readonly T[], query: string): T[] {
  const q = fold(query);
  if (!q) {
    return [...candidates];
  }

  const matches = candidates.filter((candidate) => {
    const fullName = `${fold(candidate.first_name)} ${fold(candidate.last_name)}`.trim();
    return fullName.includes(q) || fold(candidate.email).includes(q) || fold(candidate.username).includes(q);
  });

  return rankUserSearchResults(matches, q);
}

/**
 * Whether a name query matches the person themself rather than an alias indexed alongside them.
 *
 * Mirrors the upstream leading-prefix rule (every whitespace-separated term must prefix a token)
 * but only over the person's own name fields: first name, last name and username. Tokens are
 * taken whole and split on non-alphanumerics, so `kim.p` and `park` both match `kim.park`. The
 * BFF uses this to drop `committee_member` rows that matched only on the committee name in
 * `name_and_aliases` — keeping them would list a committee's members regardless of its
 * `member_visibility`. Email is deliberately excluded: `name_and_aliases` does not index it, and
 * its tokens (the domain especially) can coincide with a committee name, so a committee-name hit
 * would pass the filter on every member sharing that domain. Exact email lookup stays on the
 * `email:` tag path. An empty query matches nothing.
 */
export function matchesUserSearchQuery(user: RankableUser, query: string): boolean {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) {
    return false;
  }

  const tokens = [user.first_name, user.last_name, user.username].flatMap((value) => {
    const field = fold(value);
    return field ? [field, ...field.split(/\s+/), ...field.split(/[^\p{L}\p{N}]+/u)].filter(Boolean) : [];
  });

  return terms.every((term) => tokens.some((token) => token.startsWith(term)));
}

/**
 * Collapses rows that describe the same person across merged result sets — the BFF already
 * dedupes within one response by username, then email, and this repeats that rule client-side
 * for the case where the frontend issues more than one lookup for a single query (an exact
 * address tried as typed and lowercased). A blank username never counts as an identity, emails
 * compare case-insensitively, and a row with neither is kept as is. First occurrence wins, so
 * callers order the more authoritative lookup first.
 */
export function dedupeUserSearchResults<T extends Pick<UserSearchResult, 'username' | 'email'>>(results: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];

  for (const result of results) {
    const username = normalize(result.username);
    const email = normalize(result.email);
    let key: string | null = null;
    if (username) {
      key = `username:${username}`;
    } else if (email) {
      key = `email:${email}`;
    }

    if (key !== null) {
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
    }
    unique.push(result);
  }

  return unique;
}

/**
 * Decides whether a search result corresponds to an existing LF account (LFID).
 *
 * "Has an LF account" is inferred solely from the presence of a non-empty, non-blank
 * `username` (LFID) on the record. The v2 query index has no identity/user resource
 * type — a person only carries a username once they appear in v2 with a reconciled
 * LFID — so a blank/whitespace username means "no LFID yet" (use the invite-by-email
 * path), NOT a definitive "this person has no account anywhere" claim. Treat it as a
 * routing signal for the add-member flow, not an identity assertion.
 */
export function hasLfAccount(user: Pick<UserSearchResult, 'username'>): boolean {
  return !!user.username && user.username.trim().length > 0;
}

/**
 * The people pickers' no-results title (#7346): the shared prefix followed by the trimmed query in
 * curly quotes, the format `lfx-ui-combobox` composes for its own empty message. A blank query
 * returns the bare prefix.
 */
export function formatPeopleSearchEmptyTitle(query: string): string {
  const term = (query ?? '').trim();
  return term ? `${PEOPLE_SEARCH_EMPTY_PREFIX} “${term}”` : PEOPLE_SEARCH_EMPTY_PREFIX;
}

/**
 * Drops the rows that belong to any of the given identities, matching on username or email,
 * case-insensitively. Used to keep a person out of a picker they would never choose themselves,
 * such as the signed-in admin in the impersonation search. Identities with neither field set
 * match nothing, so an incomplete claim set never hides unrelated rows.
 */
export function excludeUserSearchIdentities<T extends Pick<UserSearchResult, 'email' | 'username'>>(
  results: T[],
  identities: { username?: string | null; email?: string | null }[]
): T[] {
  const usernames = new Set(identities.map((identity) => normalize(identity.username)).filter(Boolean));
  const emails = new Set(identities.map((identity) => normalize(identity.email)).filter(Boolean));

  return results.filter((result) => !usernames.has(normalize(result.username)) && !emails.has(normalize(result.email)));
}
