// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  redditGeoTargetAddRefusal,
  redditGeoTargetEntry,
  redditGeoTargetsFromDraft,
  redditGeoTargetsInEffect,
  redditGeoTargetsNote,
} from './campaign-reddit-geo-targets.utils';

describe('redditGeoTargetsInEffect', () => {
  it('starts from the edits once made, an emptied list included, else the seed', () => {
    expect(redditGeoTargetsInEffect(['US', 'CA'], null)).toEqual(['US', 'CA']);
    expect(redditGeoTargetsInEffect(['US', 'CA'], ['GB'])).toEqual(['GB']);
    expect(redditGeoTargetsInEffect(['US'], [])).toEqual([]);
  });
});

describe('redditGeoTargetEntry', () => {
  it('trims and upper-cases a typed code', () => {
    expect(redditGeoTargetEntry(' gb ')).toBe('GB');
  });
});

describe('redditGeoTargetAddRefusal', () => {
  it.each([
    ['blank', '', [], 'Enter a country.'],
    ['three letters', 'USA', [], 'Pick a country, or enter its two-letter ISO country code.'],
    ['an unassigned code', 'XX', [], 'Pick a country, or enter its two-letter ISO country code.'],
    ['an excluded country', 'CA', ['ca'], 'CA is excluded. A country cannot be both targeted and excluded.'],
    ['an assigned, unexcluded code', 'GB', ['CA'], null],
  ])('%s', (_label, entry, excluded, expected) => {
    expect(redditGeoTargetAddRefusal(entry, excluded)).toBe(expected);
  });
});

describe('redditGeoTargetsFromDraft', () => {
  it.each<[string, unknown, string[] | undefined]>([
    ['assigned codes, normalised, without repeats or junk', [' gb', 'GB', 'USA', 'XX', 7, 'ca'], ['GB', 'CA']],
    ['a cleared list', [], []],
    ['no list (an older draft), so the seed stands', undefined, undefined],
  ])('restores %s', (_label, value, expected) => {
    expect(redditGeoTargetsFromDraft(value)).toEqual(expected);
  });
});

describe('redditGeoTargetsNote', () => {
  it('says nothing while a country is sent, else what the create targets instead', () => {
    expect(redditGeoTargetsNote(['GB'], false, true)).toBeNull();
    expect(redditGeoTargetsNote([], false, true)).toBe('No countries: add a country, or a region, city or DMA below, before creating.');
    // Without the regions, cities and DMAs editor, the note does not point to it.
    expect(redditGeoTargetsNote([], false, false)).toBe('No countries: add a country before creating.');
    expect(redditGeoTargetsNote([], true, true)).toBe('No countries are sent: only the regions, cities and DMAs below are targeted.');
  });
});
