// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  redditExcludedSubCountryGeoAddRefusal,
  redditExcludedSubCountryGeoDraftRefusal,
  redditExcludedSubCountryGeoField,
  redditExcludedSubCountryGeoFromDraft,
  redditExcludedSubCountryGeoRefusal,
} from './campaign-reddit-subcountry-exclusions.utils';

const FIELD = 'redditConfig.excludedSubCountryGeoTargets';

describe('redditExcludedSubCountryGeoRefusal', () => {
  it.each<[string, unknown, boolean]>([
    ['not an object', null, true],
    ['nothing set, without the flag', { budgetUsd: 50 }, false],
    ['a region, a city and a DMA inside the US default', { excludedSubCountryGeoTargets: ['US-CA', 'US:5128581', '662'] }, true],
    ['lower case and padded entries inside a targeted country', { geoTargets: ['ca'], excludedSubCountryGeoTargets: [' ca-qc ', 'ca:6167865'] }, true],
    // campaign-service drops duplicates rather than refusing them.
    ['a repeated id', { excludedSubCountryGeoTargets: ['US-CA', 'us-ca'] }, true],
    [
      'a location targeted elsewhere in the same country',
      { geoTargets: ['US'], subCountryGeoTargets: ['CA:6167865'], excludedSubCountryGeoTargets: ['US-TX'] },
      true,
    ],
    // Go decodes a null entry as '', so the other countries stay targeted and the US default does not apply.
    ['a null geo target beside the targeted country', { geoTargets: ['GB', null], excludedSubCountryGeoTargets: ['GB-ENG'] }, true],
    ['50 entries', { excludedSubCountryGeoTargets: Array.from({ length: 50 }, () => 'US-CA') }, true],
    // campaign-service decodes keys ignoring case, last spelling winning.
    ['a case-variant geoTargets key', { GeoTargets: ['GB'], excludedSubCountryGeoTargets: ['GB-ENG'] }, true],
  ])('accepts %s', (_name, raw, enabled) => {
    expect(redditExcludedSubCountryGeoRefusal(raw, enabled)).toBeNull();
  });

  it.each<[string, unknown, boolean, string]>([
    ['a case variant of the key, whatever the flag', { ExcludedSubCountryGeoTargets: ['US-CA'] }, false, 'spelled exactly'],
    ['null', { excludedSubCountryGeoTargets: null }, true, 'list of text'],
    ['a value that is not a list', { excludedSubCountryGeoTargets: 'US-CA' }, true, 'list of text'],
    ['a non-text entry', { excludedSubCountryGeoTargets: ['US-CA', 662] }, true, 'list of text'],
    ['an empty list', { excludedSubCountryGeoTargets: [] }, true, 'empty list is refused'],
    ['a list without the flag', { excludedSubCountryGeoTargets: ['US-CA'] }, false, 'not enabled'],
    ['51 entries', { excludedSubCountryGeoTargets: Array.from({ length: 51 }, () => 'US-CA') }, true, 'at most 50'],
    ['a blank entry', { excludedSubCountryGeoTargets: ['US-CA', ' '] }, true, 'Location 2 is blank'],
    ['a bare country', { excludedSubCountryGeoTargets: ['us'] }, true, 'whole country'],
    ['a postal code', { excludedSubCountryGeoTargets: ['US-90210'] }, true, 'not a Reddit region'],
    ['an unassigned country', { excludedSubCountryGeoTargets: ['XX-CA'] }, true, 'not a Reddit region'],
    [
      'an id also targeted',
      { geoTargets: ['US'], subCountryGeoTargets: ['us-ca'], excludedSubCountryGeoTargets: ['US-CA'] },
      true,
      'both targeted and excluded',
    ],
    [
      'an id inside an excluded country',
      { geoTargets: ['US', 'CA'], excludedGeoTargets: ['ca'], excludedSubCountryGeoTargets: ['CA-QC'] },
      true,
      'excluded already',
    ],
    [
      'an id inside a country reached only through locations',
      { subCountryGeoTargets: ['US-NY'], excludedSubCountryGeoTargets: ['US-CA'] },
      true,
      'targeted only through',
    ],
    ['an id inside a country not targeted', { geoTargets: ['GB'], excludedSubCountryGeoTargets: ['US-CA'] }, true, 'does not target'],
    // The US default no longer applies once sub-country locations are set.
    ['a DMA with only a non-US location targeted', { subCountryGeoTargets: ['CA-QC'], excludedSubCountryGeoTargets: ['662'] }, true, 'does not target'],
  ])('refuses %s', (_name, raw, enabled, message) => {
    const refusal = redditExcludedSubCountryGeoRefusal(raw, enabled);
    expect(refusal?.field).toBe(FIELD);
    expect(refusal?.message).toContain(message);
  });
});

describe('the excluded locations editor', () => {
  it.each<[string, string[], string, string | null]>([
    ['a region', [], 'US-CA', null],
    ['an id already held, at the cap', Array.from({ length: 50 }, (_, i) => `US:${i + 1}`), 'US:1', null],
    ['a blank', [], '', 'Enter a Reddit geolocation id'],
    ['a country', [], 'US', 'whole country'],
    ['a malformed id', [], 'US-90210', 'Enter a Reddit region'],
    ['a new id at the cap', Array.from({ length: 50 }, (_, i) => `US:${i + 1}`), 'US-CA', 'at most 50'],
  ])('adds %s, or says why not', (_name, held, entry, expected) => {
    const refusal = redditExcludedSubCountryGeoAddRefusal(held, entry);
    if (expected === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(expected);
  });

  it('sends the list only on an explicit yes and with an entry', () => {
    expect(redditExcludedSubCountryGeoField(['US-CA'], true)).toEqual({ excludedSubCountryGeoTargets: ['US-CA'] });
    expect(redditExcludedSubCountryGeoField(['US-CA'], null)).toEqual({});
    expect(redditExcludedSubCountryGeoField([], true)).toEqual({});
  });

  it('holds Create against the targeting the create sends, naming the id', () => {
    const sent = { geoTargets: ['GB'], excludedGeoTargets: [] };
    expect(redditExcludedSubCountryGeoDraftRefusal(['GB-ENG'], sent, true)).toBeNull();
    expect(redditExcludedSubCountryGeoDraftRefusal(['GB-ENG', 'US-CA'], sent, true)).toMatch(
      /^Location 2 \(US-CA\) is inside a country the campaign does not target/
    );
    expect(redditExcludedSubCountryGeoDraftRefusal(['US-CA'], sent, null)).toBeNull();
  });

  it('restores a stored list, or nothing', () => {
    expect(redditExcludedSubCountryGeoFromDraft(['US-CA'])).toEqual(['US-CA']);
    expect(redditExcludedSubCountryGeoFromDraft('US-CA')).toBeUndefined();
  });
});
