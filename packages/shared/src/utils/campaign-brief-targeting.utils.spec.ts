// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_BRIEF_TARGETING_LIMITS,
  GOOGLE_GEO_REGION,
  MICROSOFT_MAX_GEO_TARGETS,
  MICROSOFT_UNTARGETABLE_COUNTRY_CODES,
  TWITTER_MAX_GEO_TARGETS,
  TWITTER_UNTARGETABLE_COUNTRY_CODES,
} from '../constants/campaign.constants';
import { COUNTRIES } from '../constants/countries.constants';
import type { GoogleBriefAudience, GoogleBriefTargeting } from '../interfaces/campaign.interface';
import {
  briefVenueRegionCodes,
  briefVenueRegionGeoNames,
  briefVenueRegionGeoTargets,
  googleBriefTargeting,
  googleBriefVenueRegionGeos,
  holdSocialBriefGeosToVenueRegion,
  linkedInBriefSuggestedGeos,
  microsoftBriefGeoSeed,
  normalizeGoogleBriefAssetsNote,
  normalizeGoogleBriefAudience,
  normalizeGoogleBriefTargetingFields,
  twitterBriefGeoSeed,
} from './campaign-brief-targeting.utils';

const words = (count: number): string => Array.from({ length: count }, () => 'cloud').join(' ');
const segments = (count: number): string[] => Array.from({ length: count }, (_, i) => `Custom segment ${i + 1}`);

describe('normalizeGoogleBriefAudience', () => {
  it.each<[string, unknown, GoogleBriefAudience | null]>([
    [
      'keeps a well-formed recommendation',
      { approach: 'both', segments: ['Customer list: past attendees'], rationale: 'Conversions lean on people we know.' },
      { approach: 'both', segments: ['Customer list: past attendees'], rationale: 'Conversions lean on people we know.' },
    ],
    [
      'reads the approach trimmed and case-insensitively',
      { approach: ' Target_Lists ', segments: [], rationale: '' },
      { approach: 'target_lists', segments: [], rationale: '' },
    ],
    [
      'drops an unknown approach but keeps the rest',
      { approach: 'lookalike', segments: ['In-market: Software'] },
      { approach: null, segments: ['In-market: Software'], rationale: '' },
    ],
    [
      'trims, collapses spaces, drops blanks, non-strings and repeats',
      { approach: 'prospecting', segments: ['  Website  visitors ', '', 42, 'website visitors', 'In-market: Cloud'] },
      { approach: 'prospecting', segments: ['Website visitors', 'In-market: Cloud'], rationale: '' },
    ],
    [
      `caps the segments at ${GOOGLE_BRIEF_TARGETING_LIMITS.maxSegments}`,
      { approach: 'prospecting', segments: segments(9) },
      { approach: 'prospecting', segments: segments(GOOGLE_BRIEF_TARGETING_LIMITS.maxSegments), rationale: '' },
    ],
    [
      'leaves out the similar-audience segments Google retired (B8)',
      { approach: 'prospecting', segments: ['Similar audiences: lookalikes of past attendee lists', 'Look-alike: event site visitors', 'In-market: Cloud'] },
      { approach: 'prospecting', segments: ['In-market: Cloud'], rationale: '' },
    ],
    [
      'leaves them out however the words are joined, and past the length limit',
      {
        approach: 'prospecting',
        segments: [
          'Look alike: past attendees',
          'Look\u2011alike: past attendees',
          'Similar-audiences: site visitors',
          `${words(30)}: lookalikes`,
          'In-market: Cloud',
        ],
      },
      { approach: 'prospecting', segments: ['In-market: Cloud'], rationale: '' },
    ],
    ['is null when nothing usable is left', { approach: 'nope', segments: ['  '], rationale: 3 }, null],
    ['is null for a non-object', ['prospecting'], null],
    ['is null when absent', undefined, null],
  ])('%s', (_label, raw, expected) => {
    expect(normalizeGoogleBriefAudience(raw)).toEqual(expected);
  });

  it.each<[string, number]>([
    ['rationale', GOOGLE_BRIEF_TARGETING_LIMITS.rationaleLength],
    ['segment', GOOGLE_BRIEF_TARGETING_LIMITS.segmentLength],
  ])('cuts a long %s on a word boundary within %i', (field, max) => {
    const audience = normalizeGoogleBriefAudience(field === 'rationale' ? { rationale: words(60) } : { segments: [words(60)] });
    const text = field === 'rationale' ? audience?.rationale : audience?.segments[0];
    expect(text?.length).toBeLessThanOrEqual(max);
    expect(text?.endsWith('cloud')).toBe(true);
  });
});

describe('normalizeGoogleBriefAssetsNote', () => {
  it.each<[string, unknown, string]>([
    ['trims a note', '  Images and a logo for Demand Gen.  ', 'Images and a logo for Demand Gen.'],
    ['is empty for a non-string', { note: 'x' }, ''],
    ['cuts a long note within its limit', words(60), words(33)],
    // #7084: the note is written before any sitelink is drafted, so it may not promise them.
    [
      'drops a clause about sitelinks and callouts',
      'Landscape and square images and a logo; sitelinks and callouts are generated from the page.',
      'Landscape and square images and a logo.',
    ],
    ['drops a clause after a semicolon with no space', 'Landscape images;sitelinks are generated from the page.', 'Landscape images.'],
    ['drops a sentence about sitelinks', 'Add a square logo. Site links auto-generate from the event page.', 'Add a square logo.'],
    ['keeps the verb "call out"', 'Call out the venue in the square image.', 'Call out the venue in the square image.'],
    ['is empty when the note is only about callouts', 'Callouts come from the page.', ''],
  ])('%s', (_label, raw, expected) => {
    expect(normalizeGoogleBriefAssetsNote(raw)).toBe(expected);
  });
});

describe('normalizeGoogleBriefTargetingFields', () => {
  it.each<[string, Record<string, unknown>, Record<string, unknown>]>([
    [
      'replaces the fields with their normalized form and leaves the rest',
      { headlines: ['A'], recommended_geos: ['es'], recommended_audience: { approach: 'BOTH', segments: [' A '] }, assets_note: ' Logo ' },
      { headlines: ['A'], recommended_geos: ['ES'], recommended_audience: { approach: 'both', segments: ['A'], rationale: '' }, assets_note: 'Logo' },
    ],
    ['removes fields with nothing usable', { headlines: ['A'], recommended_audience: { approach: 'x' }, assets_note: '  ' }, { headlines: ['A'] }],
  ])('%s', (_label, search, expected) => {
    normalizeGoogleBriefTargetingFields(search);
    expect(search).toEqual(expected);
  });

  it("holds the suggested countries to the host country's region", () => {
    const search: Record<string, unknown> = { recommended_geos: ['JP', 'IN', 'US', 'KR'] };
    normalizeGoogleBriefTargetingFields(search, 'JP');
    expect(search['recommended_geos']).toEqual(['JP', 'KR']);
  });
});

describe('googleBriefVenueRegionGeos (B4)', () => {
  it.each<[string, unknown[], string | null, string[]]>([
    [
      'keeps a Japan event in East Asia and Pacific, without India, China, the US or the UK',
      ['JP', 'KR', 'CN', 'SG', 'AU', 'IN', 'HK', 'TW', 'US', 'GB'],
      'JP',
      ['JP', 'KR', 'SG', 'AU', 'HK', 'TW'],
    ],
    ['keeps an India event to India', ['IN', 'CN', 'GB', 'US', 'DE', 'NL', 'IL'], 'IN', ['IN']],
    ['keeps China for an event held there', ['CN', 'HK', 'IN'], 'CN', ['CN', 'HK']],
    ['keeps a European event in Europe', ['NL', 'DE', 'GB', 'US', 'IL'], 'NL', ['NL', 'DE', 'GB']],
    ['keeps North America as the prompt asks', ['MX', 'US', 'CA'], 'MX', ['MX', 'US', 'CA']],
    ['puts the host country first, adding it when missing', ['de', ' fr '], 'at', ['AT', 'DE', 'FR']],
    ['applies only the India and China rule without a host Google can target', ['US', 'IN', 'GB', 'CN', 42, 'us'], null, ['US', 'GB']],
  ])('%s', (_label, geos, host, expected) => {
    expect(googleBriefVenueRegionGeos(geos, host)).toEqual(expected);
  });

  it('gives every country Google can target a region, so none is dropped or turns the rule off', () => {
    expect(Object.keys(GOOGLE_ADS_GEO_TARGET_MAP).filter((code) => !Object.hasOwn(GOOGLE_GEO_REGION, code))).toEqual([]);
  });
});

describe('briefVenueRegionGeoNames (#6861)', () => {
  it('holds LinkedIn country names to the venue region, host first, India and China only when hosting', () => {
    expect(briefVenueRegionGeoNames(['South Korea', 'india', 'United States', 'Taiwan', 'China'], 'JP')).toEqual(['Japan', 'South Korea', 'Taiwan']);
    expect(briefVenueRegionGeoNames(['India', 'Singapore'], 'IN')).toEqual(['India']);
  });

  it('drops a name that is not a country when the region is known, and keeps it when it is not', () => {
    expect(briefVenueRegionGeoNames(['Germany', 'Europe'], 'ES')).toEqual(['Spain', 'Germany']);
    expect(briefVenueRegionGeoNames(['Europe', 'India', 42, ''], null)).toEqual(['Europe']);
  });
});

describe('briefVenueRegionCodes (#6861)', () => {
  it('places countries outside Google’s curated list, so a Portugal venue is held to Europe', () => {
    expect(briefVenueRegionCodes(['US', 'JP', 'ES', 'GR'], 'PT')).toEqual(['PT', 'ES', 'GR']);
    expect(briefVenueRegionCodes(['PT', 'MY', 'IN'], 'ES')).toEqual(['ES', 'PT']);
  });

  it('applies only the India and China rule when the host is unknown, and drops what is not an ISO code', () => {
    expect(briefVenueRegionCodes(['US', 'IN', 'CN', 'XX', 7], null)).toEqual(['US']);
  });
});

describe('briefVenueRegionGeoNames aliases (#6861)', () => {
  it('reads LinkedIn spellings and common short forms, keeping the spelling LinkedIn resolves', () => {
    expect(briefVenueRegionGeoNames(['Hong Kong', 'USA', 'Korea'], 'JP')).toEqual(['Japan', 'Hong Kong', 'Korea']);
    expect(briefVenueRegionGeoNames(['USA', 'UK', 'Canada'], 'US')).toEqual(['USA', 'Canada']);
    expect(briefVenueRegionGeoNames(['Japan'], 'HK')).toEqual(['Hong Kong', 'Japan']);
  });
});

describe('briefVenueRegionGeoTargets (#6861)', () => {
  it('keeps the strategy entries in the venue region, with their rationale and order', () => {
    const targets = [
      { name: 'United States', rationale: 'largest market' },
      { name: 'Japan', rationale: 'host' },
      { name: 'India', rationale: 'cheap clicks' },
      { name: 'South Korea', rationale: 'neighbour' },
    ];
    expect(briefVenueRegionGeoTargets(targets, 'JP')).toEqual([targets[1], targets[3]]);
  });
});

describe('holdSocialBriefGeosToVenueRegion (#6861)', () => {
  it('holds Meta and Reddit codes and LinkedIn names, top-level and nested', () => {
    const copy: Record<string, unknown> = {
      meta_ads: { recommended_geos: ['JP', 'IN', 'US', 'KR'] },
      linkedin_sponsored: { recommended_geos: ['India', 'Japan', 'United Kingdom'] },
      platforms: { reddit_promoted: { recommended_geos: ['JP', 'SG', 'AU', 'IN'] } },
    };
    holdSocialBriefGeosToVenueRegion(copy, 'JP');
    expect(copy['meta_ads']).toEqual({ recommended_geos: ['JP', 'KR'] });
    expect(copy['linkedin_sponsored']).toEqual({ recommended_geos: ['Japan'] });
    expect((copy['platforms'] as Record<string, unknown>)['reddit_promoted']).toEqual({ recommended_geos: ['JP', 'SG', 'AU'] });
  });

  it('holds the resolved LinkedIn targets a refine echoes back to the same countries', () => {
    const copy: Record<string, unknown> = {
      linkedin_sponsored: {
        recommended_geos: ['Japan', 'India'],
        resolved_geo_targets: [
          { label: 'Japan', urn: 'urn:li:geo:101355337' },
          { label: 'India', urn: 'urn:li:geo:102713980' },
        ],
      },
    };
    holdSocialBriefGeosToVenueRegion(copy, 'JP');
    expect((copy['linkedin_sponsored'] as Record<string, unknown>)['resolved_geo_targets']).toEqual([{ label: 'Japan', urn: 'urn:li:geo:101355337' }]);
  });
});

describe('googleBriefTargeting', () => {
  it.each<[string, unknown, GoogleBriefTargeting | null]>([
    [
      'names the seeded countries and carries the audience and note',
      { recommended_geos: ['es', 'ZZ', 'FR'], recommended_audience: { approach: 'prospecting', segments: ['In-market: Cloud'] }, assets_note: 'Logo' },
      {
        locations: [
          { code: 'ES', name: 'Spain' },
          { code: 'FR', name: 'France' },
        ],
        audience: { approach: 'prospecting', segments: ['In-market: Cloud'], rationale: '' },
        assetsNote: 'Logo',
      },
    ],
    ['shows locations alone', { recommended_geos: ['US'] }, { locations: [{ code: 'US', name: 'United States' }], audience: null, assetsNote: '' }],
    ['is null when the copy says nothing about targeting', { headlines: ['A'] }, null],
    ['is null for no copy', null, null],
  ])('%s', (_label, search, expected) => {
    expect(googleBriefTargeting(search)).toEqual(expected);
  });
});

describe('microsoftBriefGeoSeed (#7004)', () => {
  const eu = { google: ['NL', 'DE', 'US', 'IN', 'FR'], meta: ['ES', 'PT'], reddit: ['IT'], linkedIn: ['Belgium', 'Europe'] };
  const sources = { 'google-ads': eu.google, 'meta-ads': eu.meta, 'reddit-ads': eu.reddit, 'linkedin-ads': eu.linkedIn };

  it.each([
    ['Google first, held to the venue region', ['google-ads', 'meta-ads', 'microsoft-ads'], 'NL', ['NL', 'DE', 'FR']],
    ['Meta when Google is not selected', ['meta-ads', 'reddit-ads', 'microsoft-ads'], 'NL', ['NL', 'ES', 'PT']],
    ['Reddit after Meta', ['reddit-ads', 'microsoft-ads'], 'NL', ['NL', 'IT']],
    ['LinkedIn names read as countries', ['linkedin-ads', 'microsoft-ads'], 'NL', ['NL', 'BE']],
    ['nothing for a Microsoft-only brief', ['microsoft-ads'], 'NL', []],
    ['India kept when the event is there', ['google-ads'], 'IN', ['IN']],
    ['only the India and China rule without a host', ['google-ads'], '', ['NL', 'DE', 'US', 'FR']],
  ])('%s', (_label, selected, host, expected) => {
    expect(microsoftBriefGeoSeed(sources, selected, host)).toEqual(expected);
  });

  it.each([
    [
      'moves on when only the host survives a platform',
      { 'google-ads': ['IN', 'CN', 'JE'], 'meta-ads': ['DE', 'FR'] },
      ['google-ads', 'meta-ads'],
      ['NL', 'DE', 'FR'],
    ],
    ['keeps the host alone when no platform adds a neighbour', { 'google-ads': ['IN', 'CN'], 'meta-ads': ['US'] }, ['google-ads', 'meta-ads'], ['NL']],
  ])('%s', (_label, suggested, selected, expected) => {
    expect(microsoftBriefGeoSeed(suggested, selected, 'NL')).toEqual(expected);
  });

  it.each([
    ['a course keeps its countries global, India included', 'education', ['US', 'IN']],
    ['an event is held to the venue region', 'events', ['NL']],
  ])('%s', (_label, programType, expected) => {
    expect(microsoftBriefGeoSeed({ 'meta-ads': ['US', 'IN', 'JE'] }, ['meta-ads'], programType === 'education' ? null : 'NL', programType)).toEqual(expected);
  });

  it.each([
    ['a non-array suggestion', { 'google-ads': 'NL', 'meta-ads': ['DE'] }, ['DE']],
    ['a suggestion with no countries', { 'google-ads': ['Europe', 7, ''], 'meta-ads': ['DE'] }, ['DE']],
    ['a suggestion the rules empty', { 'google-ads': ['IN', 'CN', 'JE'], 'meta-ads': ['DE'] }, ['DE']],
  ])('skips %s to the next selected platform', (_label, suggested, expected) => {
    expect(microsoftBriefGeoSeed(suggested, ['google-ads', 'meta-ads'], null)).toEqual(expected);
  });

  it('pins the untargetable list to COUNTRIES, so a new country re-checks it against campaign-service', () => {
    const codes = new Set<string>(COUNTRIES.map((country) => country.value));
    expect([...MICROSOFT_UNTARGETABLE_COUNTRY_CODES].filter((code) => !codes.has(code))).toEqual([]);
    // 249 when the list was taken from cs geo_countries.go (a54258ccf); a change means re-diffing the two.
    expect(codes.size).toBe(249);
  });

  it('drops codes Microsoft cannot target, even the host, and caps at the Microsoft limit', () => {
    expect(microsoftBriefGeoSeed({ 'google-ads': ['JE', 'GB', 'IM'] }, ['google-ads'], 'GB')).toEqual(['GB']);
    expect(microsoftBriefGeoSeed({ 'google-ads': ['FR'] }, ['google-ads'], 'JE')).toEqual(['FR']);
    const all = COUNTRIES.map((country) => country.value);
    expect(microsoftBriefGeoSeed({ 'google-ads': all }, ['google-ads'], null)).toHaveLength(MICROSOFT_MAX_GEO_TARGETS);
  });
});

describe('linkedInBriefSuggestedGeos (#7004)', () => {
  const resolved = [{ urn: 'urn:li:geo:1', label: 'Belgium' }];
  it.each<[string, unknown, unknown, string[]]>([
    ['the generated names first', { linkedin_sponsored: { recommended_geos: ['Germany', 'France'] } }, resolved, ['Germany', 'France']],
    ['names nested under platforms', { platforms: { linkedin_sponsored: { recommended_geos: ['Spain'] } } }, resolved, ['Spain']],
    ['the resolved labels when the block has no names', { linkedin_sponsored: {} }, resolved, ['Belgium']],
    ['none when the resolved targets are not a list', null, 'Belgium', []],
    ['blank and non-string entries dropped', { linkedin_sponsored: { recommended_geos: ['', 7, 'Italy'] } }, [], ['Italy']],
  ])('%s', (_label, copy, targets, expected) => {
    expect(linkedInBriefSuggestedGeos(copy, targets)).toEqual(expected);
  });
});

describe('twitterBriefGeoSeed (#7015)', () => {
  const sources = { 'google-ads': ['NL', 'DE', 'US', 'IN', 'FR'], 'meta-ads': ['ES', 'PT'], 'linkedin-ads': ['Belgium'] };

  it.each<[string, Record<string, unknown>, string[], string | null, string | null, string[]]>([
    ['Google first, held to the venue region', sources, ['google-ads', 'meta-ads', 'twitter-ads'], 'NL', 'events', ['NL', 'DE', 'FR']],
    ['Meta when Google is not selected', sources, ['meta-ads', 'twitter-ads'], 'NL', null, ['NL', 'ES', 'PT']],
    ['LinkedIn names read as countries', sources, ['linkedin-ads', 'twitter-ads'], 'NL', 'events', ['NL', 'BE']],
    ['the event country alone on an X-only brief', sources, ['twitter-ads'], 'nl', 'events', ['NL']],
    ['nothing for an event with no known country', sources, ['twitter-ads'], '', 'events', []],
    ['a course keeps its countries global, India included', sources, ['google-ads', 'twitter-ads'], null, 'education', ['NL', 'DE', 'US', 'IN', 'FR']],
    ['nothing for an X-only course, so it stays global', sources, ['twitter-ads'], 'NL', 'education', []],
    ['no sanctioned country, even the host', { 'meta-ads': ['IR', 'TR'] }, ['meta-ads'], 'IR', 'events', ['TR']],
    ['no sanctioned host alone', {}, ['twitter-ads'], 'CU', 'events', []],
  ])('%s', (_label, suggested, selected, host, programType, expected) => {
    expect(twitterBriefGeoSeed(suggested, selected, host, programType)).toEqual(expected);
  });

  it('caps at the X limit and pins the sanctioned list to COUNTRIES', () => {
    const all = COUNTRIES.map((country) => country.value);
    expect(twitterBriefGeoSeed({ 'google-ads': all }, ['google-ads'], null, 'education')).toHaveLength(TWITTER_MAX_GEO_TARGETS);
    const codes = new Set<string>(all);
    expect([...TWITTER_UNTARGETABLE_COUNTRY_CODES].filter((code) => !codes.has(code))).toEqual([]);
  });
});
