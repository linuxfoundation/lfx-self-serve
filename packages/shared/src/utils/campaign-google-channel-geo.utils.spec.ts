// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  googleChannelCountryTargets,
  googleCountriesOrFallback,
  googleDemandGenCountries,
  googleGeoListWith,
  googleLargestGeoListCount,
} from './campaign-google-channel-geo.utils';

describe('googleDemandGenCountries (#6899)', () => {
  it.each<[string, string[] | null, boolean, boolean, string[] | null]>([
    ['its own list with both channels ticked', ['GB'], true, true, ['GB']],
    ['an empty own list, which falls back later', [], true, true, []],
    ['nothing while the option is off', null, true, true, null],
    ['nothing with Search unticked', ['GB'], false, true, null],
    ['nothing with Demand Gen unticked', ['GB'], true, false, null],
  ])('gives %s', (_name, own, search, demandGen, expected) => {
    expect(googleDemandGenCountries(own, search, demandGen)).toEqual(expected);
  });
});

describe('googleChannelCountryTargets (#6899)', () => {
  it.each<[string, Parameters<typeof googleChannelCountryTargets>[0], string[] | null, string[]]>([
    ["Demand Gen's own list on Demand Gen", 'demand-gen', ['GB'], ['GB']],
    ['the main list on Search', 'search', ['GB'], ['DE', 'FR']],
    ['the main list on Demand Gen with no own list', 'demand-gen', null, ['DE', 'FR']],
    ['the main list outside a per-channel build', null, ['GB'], ['DE', 'FR']],
  ])('sends %s', (_name, channel, demandGen, expected) => {
    expect(googleChannelCountryTargets(channel, ['DE', 'FR'], demandGen)).toEqual(expected);
  });
});

describe('googleGeoListWith', () => {
  it.each<[string, string[], string, number, string[]]>([
    ['adds a new code', ['DE'], 'FR', 0, ['DE', 'FR']],
    ['refuses a blank', ['DE'], '', 0, ['DE']],
    ['refuses a repeat', ['DE'], 'DE', 0, ['DE']],
    ['refuses at the cap, postal ids counted', ['DE'], 'FR', 2, ['DE']],
  ])('%s', (_name, list, code, alsoSent, expected) => {
    expect(googleGeoListWith(list, code, alsoSent, 3)).toEqual(expected);
  });
});

describe('googleCountriesOrFallback', () => {
  it.each<[string, string[], string[], number, string, string[]]>([
    ['countries, then postal ids', ['DE'], ['9031900'], 0, 'US', ['DE', '9031900']],
    ['postal ids alone, not the event country', [], ['9031900'], 0, 'US', ['9031900']],
    ['the event country with neither', [], [], 0, 'US', ['US']],
    ['a blank event country as it is', [], [], 0, '', ['']],
    ['nothing beside a radius', [], [], 1, 'US', []],
  ])('sends %s', (_name, countries, postal, radius, fallback, expected) => {
    expect(googleCountriesOrFallback(countries, postal, radius, fallback)).toEqual(expected);
  });
});

describe('googleLargestGeoListCount (#6899)', () => {
  it.each<[string, string[], string[] | null, number, number]>([
    ['the main list with no own list', ['DE', 'FR'], null, 1, 3],
    ["Demand Gen's list when longer", ['DE'], ['GB', 'IE', 'FR'], 1, 4],
    ['the main list when longer', ['DE', 'FR'], ['GB'], 0, 2],
  ])('counts %s', (_name, main, demandGen, postal, expected) => {
    expect(googleLargestGeoListCount(main, demandGen, postal)).toBe(expected);
  });
});
