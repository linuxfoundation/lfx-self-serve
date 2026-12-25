// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { UserSearchRelevance } from '../enums';
import { UserSearchResult } from '../interfaces';
import {
  dedupeUserSearchResults,
  excludeUserSearchIdentities,
  filterUserSearchCandidates,
  formatPeopleSearchEmptyTitle,
  hasLfAccount,
  matchesUserSearchQuery,
  rankUserSearchResults,
  scoreUserSearchResult,
} from './search.utils';

/** Builds a UserSearchResult fixture, defaulting every field so tests set only what they assert on. */
function user(partial: Partial<UserSearchResult>): UserSearchResult {
  return {
    uid: partial.uid ?? 'uid',
    email: partial.email ?? '',
    first_name: partial.first_name ?? '',
    last_name: partial.last_name ?? '',
    job_title: partial.job_title ?? null,
    organization: partial.organization ?? null,
    committee: partial.committee ?? null,
    type: partial.type ?? 'committee_member',
    username: partial.username ?? null,
  };
}

const ilona = user({ uid: '1', first_name: 'Ilona', last_name: 'Maier', email: 'ilona.maier@example.com' });
// Name and email share no "il" — used as a clean non-match for "il" queries.
const bob = user({ uid: '2', first_name: 'Bob', last_name: 'Brown', email: 'bob.brown@example.com' });
// Name shares no contiguous "il"; only the email incidentally contains it.
const emailOnly = user({ uid: '3', first_name: 'Dana', last_name: 'Reyes', email: 'dreyes-il@example.com' });
// Neither name nor email contains "il" — pure upstream ngram/alias noise.
const noise = user({ uid: '4', first_name: 'Grace', last_name: 'Hopper', email: 'grace@example.com' });
// Only the LFID username contains "il".
const usernameOnly = user({ uid: '5', first_name: 'Sam', last_name: 'Park', email: 'sam.park@example.com', username: 'silke99' });

describe('scoreUserSearchResult', () => {
  it('scores an exact name match highest', () => {
    expect(scoreUserSearchResult(ilona, 'ilona')).toBe(UserSearchRelevance.ExactName);
    expect(scoreUserSearchResult(ilona, 'ilona maier')).toBe(UserSearchRelevance.ExactName);
  });

  it('scores a name-prefix match', () => {
    expect(scoreUserSearchResult(ilona, 'il')).toBe(UserSearchRelevance.NamePrefix);
    expect(scoreUserSearchResult(bob, 'bro')).toBe(UserSearchRelevance.NamePrefix);
  });

  it('scores a name substring (mid-name) match', () => {
    // "ai" is inside "maier" but not a prefix of any name field.
    expect(scoreUserSearchResult(ilona, 'ai')).toBe(UserSearchRelevance.NameSubstring);
  });

  it('scores a username-only match above email', () => {
    expect(scoreUserSearchResult(usernameOnly, 'il')).toBe(UserSearchRelevance.UsernameMatch);
  });

  it('scores an email-only match below name and username matches', () => {
    expect(scoreUserSearchResult(emailOnly, 'il')).toBe(UserSearchRelevance.EmailMatch);
  });

  it('scores no contiguous match as incidental', () => {
    expect(scoreUserSearchResult(noise, 'il')).toBe(UserSearchRelevance.Incidental);
  });

  it('is case insensitive', () => {
    expect(scoreUserSearchResult(ilona, 'ILONA')).toBe(UserSearchRelevance.ExactName);
  });
});

describe('rankUserSearchResults', () => {
  it('orders name > username > email > incidental for a name query', () => {
    const ranked = rankUserSearchResults([noise, emailOnly, usernameOnly, ilona], 'il');
    expect(ranked.map((r) => r.uid)).toEqual(['1', '5', '3', '4']);
  });

  it('demotes pure-incidental matches to the bottom rather than dropping them', () => {
    const ranked = rankUserSearchResults([noise, ilona], 'il');
    // Both retained — incidental is never hard-filtered (it may be a legitimate
    // alias hit the client cannot see) — but it sorts last.
    expect(ranked.map((r) => r.uid)).toEqual(['1', '4']);
  });

  it('keeps stable order within the same relevance tier', () => {
    const a = user({ uid: 'a', first_name: 'Ila', last_name: 'A', email: 'a@example.com' });
    const b = user({ uid: 'b', first_name: 'Ilb', last_name: 'B', email: 'b@example.com' });
    expect(rankUserSearchResults([a, b], 'il').map((r) => r.uid)).toEqual(['a', 'b']);
    expect(rankUserSearchResults([b, a], 'il').map((r) => r.uid)).toEqual(['b', 'a']);
  });

  it('retains every result (no cap), sorting real matches above demoted noise', () => {
    const noiseRows = Array.from({ length: 12 }, (_, i) => user({ uid: `n${i}`, first_name: 'Zed', last_name: 'Zane', email: `z${i}@example.com` }));
    const ranked = rankUserSearchResults([...noiseRows, ilona], 'il');
    // The real match floats to the top; nothing is dropped or capped.
    expect(ranked).toHaveLength(13);
    expect(ranked[0].uid).toBe('1');
  });

  it('ranks email matches first for an email query', () => {
    const match = user({ uid: 'm', first_name: 'Zoe', last_name: 'Quinn', email: 'find-me@corp.com' });
    const nonMatch = user({ uid: 'n', first_name: 'Al', last_name: 'King', email: 'other@corp.com' });
    const ranked = rankUserSearchResults([nonMatch, match], 'find-me@corp.com');
    expect(ranked[0].uid).toBe('m');
  });

  it('returns results unchanged for an empty query', () => {
    const input = [bob, ilona];
    expect(rankUserSearchResults(input, '   ')).toBe(input);
  });
});

describe('hasLfAccount', () => {
  it('is true when a non-empty username (LFID) is present', () => {
    expect(hasLfAccount(user({ username: 'jdoe' }))).toBe(true);
  });

  it('is false when username is null (never reconciled to an LFID)', () => {
    expect(hasLfAccount(user({ username: null }))).toBe(false);
  });

  it('is false when username is undefined', () => {
    expect(hasLfAccount({ username: undefined })).toBe(false);
  });

  it('treats a whitespace-only username as no account (invite-by-email path)', () => {
    expect(hasLfAccount(user({ username: '   ' }))).toBe(false);
  });
});

describe('formatPeopleSearchEmptyTitle', () => {
  it.each([
    ['echoes a trimmed query in curly quotes', '  Ilona  ', 'No one you can see matches “Ilona”'],
    ['returns the bare prefix for an empty query', '', 'No one you can see matches'],
    ['returns the bare prefix for a whitespace-only query', '   ', 'No one you can see matches'],
  ])('%s', (_label, query, expected) => {
    expect(formatPeopleSearchEmptyTitle(query)).toBe(expected);
  });
});

describe('filterUserSearchCandidates', () => {
  const candidates = [bob, ilona, usernameOnly];

  it('returns every candidate, in the given order, for an empty query', () => {
    expect(filterUserSearchCandidates(candidates, '  ')).toEqual(candidates);
  });

  it('matches a case-insensitive substring of the full name', () => {
    expect(filterUserSearchCandidates(candidates, 'ONA MAI').map((c) => c.uid)).toEqual(['1']);
  });

  it('matches an email fragment, including one that starts at the @', () => {
    expect(filterUserSearchCandidates(candidates, 'bob.brown@').map((c) => c.uid)).toEqual(['2']);
    expect(filterUserSearchCandidates(candidates, '@example.com').map((c) => c.uid)).toEqual(['2', '1', '5']);
  });

  it('matches the username', () => {
    expect(filterUserSearchCandidates(candidates, 'silke').map((c) => c.uid)).toEqual(['5']);
  });

  it('ranks a name match ahead of an email-only match', () => {
    const emailHit = user({ uid: 'e', first_name: 'Pat', last_name: 'Lee', email: 'ilona-fan@example.com' });
    expect(filterUserSearchCandidates([emailHit, ilona], 'ilona').map((c) => c.uid)).toEqual(['1', 'e']);
  });

  it.each([
    ['an accented name from plain letters', 'garcon'],
    ['an accented name typed with its accents', 'garçon'],
    ['a letter with no Unicode decomposition', 'soren'],
  ])('matches %s', (_label, query) => {
    const soren = user({ uid: 's', first_name: 'Søren', last_name: 'Garçon' });
    expect(filterUserSearchCandidates([ilona, bob, soren], query).map((c) => c.uid)).toEqual(['s']);
  });

  it('matches a plain-letter name from an accented query', () => {
    const jose = user({ uid: 'j', first_name: 'Jose', last_name: 'Nunez' });
    expect(filterUserSearchCandidates([ilona, jose], 'josé núñez').map((c) => c.uid)).toEqual(['j']);
  });

  it('does not mutate the input list', () => {
    const input = [ilona, bob];
    filterUserSearchCandidates(input, 'b');
    expect(input.map((c) => c.uid)).toEqual(['1', '2']);
  });
});

describe('accent-insensitive ranking', () => {
  const soren = user({ uid: 's', first_name: 'Søren', last_name: 'Núñez' });

  it.each([
    ['an exact last name', 'nunez', UserSearchRelevance.ExactName],
    ['an exact full name', 'soren nunez', UserSearchRelevance.ExactName],
    ['a name prefix', 'sor', UserSearchRelevance.NamePrefix],
    ['the accented spelling', 'Søren', UserSearchRelevance.ExactName],
  ])('scores %s as a name match', (_label, query, expected) => {
    expect(scoreUserSearchResult(soren, query)).toBe(expected);
  });

  it('ranks an accented name ahead of an email-only match', () => {
    const emailHit = user({ uid: 'e', first_name: 'Pat', last_name: 'Lee', email: 'nunez-fan@example.com' });
    expect(rankUserSearchResults([emailHit, soren], 'nunez').map((r) => r.uid)).toEqual(['s', 'e']);
  });

  it('keeps upstream order between accented and plain spellings of one name', () => {
    const plain = user({ uid: 'p', first_name: 'Soren', last_name: 'Nunez' });
    expect(rankUserSearchResults([soren, plain], 'soren').map((r) => r.uid)).toEqual(['s', 'p']);
    expect(rankUserSearchResults([plain, soren], 'søren').map((r) => r.uid)).toEqual(['p', 's']);
  });
});

describe('matchesUserSearchQuery', () => {
  const kim = user({ first_name: 'Kim', last_name: 'Park', email: 'kim.park@partner-corp.example', username: 'kpark' });

  it.each([
    ['a first-name prefix', 'ki'],
    ['a last name', 'Park'],
    ['a full name in any case', 'kim park'],
    ['a prefix of each term', 'k pa'],
    ['a username prefix', 'kpa'],
  ])('matches %s', (_label, query) => {
    expect(matchesUserSearchQuery(kim, query)).toBe(true);
  });

  it.each([
    ['a committee-name-only term', 'governing'],
    ['an email-domain term that could coincide with a committee name', 'partner'],
    ['an email address', 'kim.park@partner-corp.example'],
    ['one term the person does not carry', 'kim governing'],
    ['an infix that prefixes no token', 'ark'],
    ['an empty query', '   '],
  ])('rejects %s', (_label, query) => {
    expect(matchesUserSearchQuery(kim, query)).toBe(false);
  });

  it('folds diacritics on both sides', () => {
    const jose = user({ first_name: 'José', last_name: 'Núñez' });
    expect(matchesUserSearchQuery(jose, 'jose nunez')).toBe(true);
    expect(matchesUserSearchQuery(user({ first_name: 'Jose' }), 'josé')).toBe(true);
  });

  it.each([
    ['ø', { first_name: 'Søren' }, 'soren', 'Søren'],
    ['ł', { first_name: 'Łukasz' }, 'lukasz', 'łukasz'],
    ['đ', { last_name: 'Đorđević' }, 'dordevic', 'Đorđević'],
    ['ß', { last_name: 'Weiß' }, 'weiss', 'weiß'],
    ['æ', { last_name: 'Kjær' }, 'kjaer', 'Kjær'],
  ])('folds %s, which has no Unicode decomposition', (_letter, name, plain, accented) => {
    expect(matchesUserSearchQuery(user(name), plain)).toBe(true);
    expect(matchesUserSearchQuery(user(name), accented)).toBe(true);
  });

  it.each([
    ['a curly apostrophe in the name', { last_name: 'O’Brien' }, "o'brien"],
    ['a curly apostrophe in the query', { last_name: "O'Brien" }, 'o’brien'],
    ['a typographic hyphen in the name', { first_name: 'Anne\u{2011}Marie' }, 'anne-marie'],
    ['a typographic hyphen in the query', { first_name: 'Anne-Marie' }, 'anne\u{2010}marie'],
    ['an open letter in the name', { first_name: 'Kɔfi' }, 'kofi'],
    ['an open letter in the query', { first_name: 'Kofi' }, 'kɔfi'],
    ['a capital hooked letter in the name', { first_name: 'Ɓala' }, 'bala'],
  ])('matches %s against its plain spelling', (_label, name, query) => {
    expect(matchesUserSearchQuery(user(name), query)).toBe(true);
  });

  it('finds a plain-letter name from a query typed with ø', () => {
    expect(matchesUserSearchQuery(user({ first_name: 'Soren' }), 'Søren')).toBe(true);
  });

  it('ignores blank fields', () => {
    expect(matchesUserSearchQuery(user({ first_name: 'Pat' }), 'pat')).toBe(true);
    expect(matchesUserSearchQuery(user({ first_name: 'Pat' }), 'lee')).toBe(false);
  });
});

describe('dedupeUserSearchResults', () => {
  it('keeps the first row per username, then per case-insensitive email for username-less rows', () => {
    const rows = [
      user({ uid: 'a', username: 'jdoe', email: 'jdoe@example.com' }),
      user({ uid: 'b', username: 'JDoe ', email: 'other@example.com' }),
      user({ uid: 'c', username: null, email: 'Pat@Example.com' }),
      user({ uid: 'd', username: '', email: 'pat@example.com' }),
      user({ uid: 'e', username: null, email: 'someone-else@example.com' }),
    ];

    expect(dedupeUserSearchResults(rows).map((row) => row.uid)).toEqual(['a', 'c', 'e']);
  });

  it('keeps identities that differ only by an accent apart', () => {
    const rows = [user({ uid: 'x', username: 'jose' }), user({ uid: 'y', username: 'josé' })];

    expect(dedupeUserSearchResults(rows).map((row) => row.uid)).toEqual(['x', 'y']);
  });

  it('keeps rows that carry neither a username nor an email', () => {
    const rows = [user({ uid: 'x', username: null, email: '' }), user({ uid: 'y', username: null, email: '' })];

    expect(dedupeUserSearchResults(rows).map((row) => row.uid)).toEqual(['x', 'y']);
  });
});

describe('excludeUserSearchIdentities', () => {
  const rows = [
    { email: 'me@example.com', username: 'me' },
    { email: 'Other@Example.com', username: 'other' },
    { email: 'third@example.com', username: null },
  ];

  it('drops a row whose username matches, ignoring case', () => {
    expect(excludeUserSearchIdentities(rows, [{ username: 'ME' }]).map((r) => r.username)).toEqual(['other', null]);
  });

  it('drops a row whose email matches, ignoring case and padding', () => {
    expect(excludeUserSearchIdentities(rows, [{ email: ' other@example.COM ' }]).map((r) => r.username)).toEqual(['me', null]);
  });

  it('drops the rows of every identity given', () => {
    expect(excludeUserSearchIdentities(rows, [{ username: 'me' }, { email: 'third@example.com' }])).toEqual([rows[1]]);
  });

  it('keeps every row when an identity carries nothing to match', () => {
    expect(excludeUserSearchIdentities(rows, [{}, { username: null, email: '' }])).toEqual(rows);
  });
});
