// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  REDDIT_TARGETING_SEARCH_BUSY_MESSAGE,
  REDDIT_TARGETING_SEARCH_FAILED_MESSAGE,
  REDDIT_TARGETING_SEARCH_NO_MATCH_MESSAGE,
  REDDIT_TARGETING_SEARCH_PENDING_MESSAGE,
  REDDIT_TARGETING_SEARCH_UNAVAILABLE_MESSAGE,
} from '../constants/campaign.constants';

import {
  redditLocationOptionLabel,
  redditLocationPickName,
  redditLocationSearchCountries,
  redditTargetingSearchChoices,
  redditTargetingSearchEmptyMessage,
  redditTargetingSearchFailure,
  redditTargetingSearchNamesFromDraft,
  redditTargetingSearchNamesHeld,
  redditTargetingSearchOptions,
  redditTargetingSearchQuery,
  redditTargetingSearchRefusal,
} from './campaign-reddit-targeting-search.utils';

describe('redditTargetingSearchRefusal', () => {
  it.each([
    ['a location with a country', 'location', 'us', 'virginia', null],
    ['an interest with no country', 'interest', undefined, 'tech', null],
    ['one character', 'interest', undefined, 'a', null],
    ['an unknown type', 'community', undefined, 'tech', 'The search type must be one of location, interest.'],
    ['a location with no country', 'location', undefined, 'virginia', 'A location search needs a two-letter country.'],
    ['a location with a three-letter country', 'location', 'USA', 'virginia', 'A location search needs a two-letter country.'],
    ['an interest with a country', 'interest', 'US', 'tech', 'An interest search takes no country.'],
    ['a blank query', 'interest', undefined, '   ', 'Search with 1–100 characters, on one line.'],
    ['a 101-character query', 'interest', undefined, 'a'.repeat(101), 'Search with 1–100 characters, on one line.'],
    ['a query with a newline', 'interest', undefined, 'tech\nnews', 'Search with 1–100 characters, on one line.'],
  ])('%s', (_name, type, country, query, expected) => {
    expect(redditTargetingSearchRefusal(type, country, query)).toBe(expected);
  });

  it('counts code points, as campaign-service counts runes', () => {
    expect(redditTargetingSearchRefusal('interest', undefined, '🚀'.repeat(100))).toBeNull();
  });

  it('never repeats the query in its message', () => {
    expect(redditTargetingSearchRefusal('interest', undefined, `secret\n${'x'.repeat(5)}`)).not.toContain('secret');
  });
});

describe('redditTargetingSearchQuery', () => {
  it.each([
    ['  virginia  ', 'virginia'],
    ['', ''],
    ['tab\there', ''],
    ['b'.repeat(120), 'b'.repeat(100)],
  ])('%j sends %j', (raw, expected) => {
    expect(redditTargetingSearchQuery(raw)).toBe(expected);
  });
});

describe('redditTargetingSearchOptions', () => {
  it('keeps regions, cities, DMAs and a kindless location, and drops a country, an unknown kind, a blank or a repeat', () => {
    expect(
      redditTargetingSearchOptions('location', [
        { id: 'US', name: 'United States', kind: 'country', country: 'US' },
        { id: 'US-VA', name: 'Virginia', kind: 'region', country: 'us', region: 'VA' },
        { id: '511', name: 'Washington DC', kind: 'dma', country: 'US', dma: 511 },
        { id: 'US:4744709', name: 'Alexandria', kind: 'city' },
        { id: 'US-VA', name: 'Virginia again', kind: 'region' },
        { id: '', name: 'Blank', kind: 'region' },
        { id: 'US-XX', name: 7, kind: 'region' },
        { id: 'US-ZZ', name: 'Unknown kind', kind: 'postal' },
        { id: 'CA', name: 'Canada' },
        { id: 'US-TX', name: 'Texas' },
      ])
    ).toEqual([
      { id: 'US-VA', name: 'Virginia', kind: 'region', country: 'US' },
      { id: '511', name: 'Washington DC', kind: 'dma', country: 'US' },
      { id: 'US:4744709', name: 'Alexandria', kind: 'city' },
      { id: 'US-TX', name: 'Texas' },
    ]);
  });

  it('keeps an interest as its id and name only', () => {
    expect(redditTargetingSearchOptions('interest', [{ id: 'TECHNOLOGY_V3', name: 'Technology', kind: 'region' }])).toEqual([
      { id: 'TECHNOLOGY_V3', name: 'Technology' },
    ]);
  });

  it('reads a missing list as empty', () => {
    expect(redditTargetingSearchOptions('interest', undefined)).toEqual([]);
  });
});

describe('redditTargetingSearchChoices', () => {
  it('adds a location by its id, labelled with its name and kind, and its id too when another reads the same', () => {
    expect(
      redditTargetingSearchChoices('location', [
        { id: 'US:4744709', name: 'Alexandria', kind: 'city', country: 'US' },
        { id: 'US:4314550', name: 'alexandria', kind: 'city', country: 'US' },
        { id: 'US-VA', name: 'Alexandria', kind: 'region', country: 'US' },
      ])
    ).toEqual([
      { id: 'US:4744709', label: 'Alexandria · city (US:4744709)', entry: 'US:4744709' },
      { id: 'US:4314550', label: 'alexandria · city (US:4314550)', entry: 'US:4314550' },
      { id: 'US-VA', label: 'Alexandria · region', entry: 'US-VA' },
    ]);
  });

  it('adds a single location by its id, labelled with its name and kind', () => {
    expect(redditTargetingSearchChoices('location', [{ id: '511', name: 'Washington DC', kind: 'dma', country: 'US' }])).toEqual([
      { id: '511', label: 'Washington DC · DMA', entry: '511' },
    ]);
  });

  it('adds an interest by its id, labelled with its name, and with its id too when another option shares the name', () => {
    expect(
      redditTargetingSearchChoices('interest', [
        { id: 'TECH_1', name: 'Technology' },
        { id: 'GAMES_1', name: 'Gaming' },
        { id: 'GAMES_2', name: 'gaming' },
      ])
    ).toEqual([
      { id: 'TECH_1', label: 'Technology', entry: 'TECH_1' },
      { id: 'GAMES_1', label: 'Gaming (GAMES_1)', entry: 'GAMES_1' },
      { id: 'GAMES_2', label: 'gaming (GAMES_2)', entry: 'GAMES_2' },
    ]);
  });
});

describe('redditLocationOptionLabel', () => {
  it.each([
    [{ id: 'US-VA', name: 'Virginia', kind: 'region' as const }, 'Virginia · region'],
    [{ id: 'US:1', name: 'Alexandria', kind: 'city' as const }, 'Alexandria · city'],
    [{ id: 'X', name: 'No kind' }, 'No kind'],
  ])('%o reads %j', (option, expected) => {
    expect(redditLocationOptionLabel(option)).toBe(expected);
  });
});

describe('redditLocationSearchCountries', () => {
  it('keeps two-letter codes, upper-cased and de-duplicated, in order', () => {
    expect(redditLocationSearchCountries([' us', 'CA', 'US', 'USA', ''])).toEqual(['US', 'CA']);
  });
});

describe('redditTargetingSearchFailure and redditTargetingSearchEmptyMessage', () => {
  it.each([
    [503, REDDIT_TARGETING_SEARCH_BUSY_MESSAGE],
    [404, REDDIT_TARGETING_SEARCH_UNAVAILABLE_MESSAGE],
    [500, REDDIT_TARGETING_SEARCH_FAILED_MESSAGE],
    [0, REDDIT_TARGETING_SEARCH_FAILED_MESSAGE],
  ])('status %i reads %j', (status, expected) => {
    expect(redditTargetingSearchFailure(status)).toBe(expected);
  });

  it.each([
    [true, null, REDDIT_TARGETING_SEARCH_PENDING_MESSAGE],
    [false, 'Failed.', 'Failed.'],
    [false, null, REDDIT_TARGETING_SEARCH_NO_MATCH_MESSAGE],
  ])('pending %s, failure %j reads %j', (pending, failure, expected) => {
    expect(redditTargetingSearchEmptyMessage(pending, failure)).toBe(expected);
  });
});

describe('redditTargetingSearchNamesFromDraft', () => {
  it.each<[string, unknown, Record<string, string> | undefined]>([
    [
      'an object, keeping string names under non-blank ids',
      { 'US-CA': 'California · region', '': 'Blank', t5_1: 7, t5_2: ' ' },
      { 'US-CA': 'California · region' },
    ],
    ['an array', ['US-CA'], undefined],
    ['a string', 'US-CA', undefined],
    ['nothing', undefined, undefined],
  ])('reads %s', (_case, raw, expected) => {
    expect(redditTargetingSearchNamesFromDraft(raw)).toEqual(expected);
  });
});

describe('redditLocationPickName', () => {
  it.each([
    [{ id: 'US:1', label: 'Alexandria · city (US:1)', entry: 'US:1' }, 'Alexandria · city'],
    [{ id: 'US-VA', label: 'Virginia · region', entry: 'US-VA' }, 'Virginia · region'],
  ])('keeps %o as %s', (choice, expected) => {
    expect(redditLocationPickName(choice)).toBe(expected);
  });
});

describe('redditTargetingSearchNamesHeld', () => {
  it('keeps the names of held ids only, never an inherited key', () => {
    expect(redditTargetingSearchNamesHeld({ 'US-CA': 'California', 'US-TX': 'Texas' }, ['US-CA', 'toString'])).toEqual({ 'US-CA': 'California' });
  });
});
