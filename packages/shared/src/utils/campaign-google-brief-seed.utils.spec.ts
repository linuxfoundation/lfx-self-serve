// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_ADS_GEO_TARGET_MAP, GOOGLE_MAX_SEEDED_GEO_TARGETS } from '../constants/campaign.constants';
import { googleBriefGeoSeed } from './campaign-google-brief-seed.utils';

describe('googleBriefGeoSeed', () => {
  it('keeps the recommendation in order, upper-cased and without repeats', () => {
    expect(googleBriefGeoSeed(['es', 'FR', ' de ', 'ES'])).toEqual(['ES', 'FR', 'DE']);
  });

  it('drops codes the Google country picker does not offer, and non-strings', () => {
    const offered = Object.keys(GOOGLE_ADS_GEO_TARGET_MAP);
    expect(googleBriefGeoSeed(['US', 'ZZ', 42, 'CA'])).toEqual(['US', 'CA'].filter((c) => offered.includes(c)));
  });

  it(`caps the seed at ${GOOGLE_MAX_SEEDED_GEO_TARGETS}`, () => {
    const all = Object.keys(GOOGLE_ADS_GEO_TARGET_MAP);
    expect(googleBriefGeoSeed(all)).toHaveLength(Math.min(all.length, GOOGLE_MAX_SEEDED_GEO_TARGETS));
  });

  it.each([
    ['no recommendation', undefined],
    ['null', null],
    ['a recommendation that is not a list', 'US'],
  ])('seeds nothing for %s', (_label, recommendedGeos) => {
    expect(googleBriefGeoSeed(recommendedGeos)).toEqual([]);
  });

  it('never matches an inherited key', () => {
    expect(googleBriefGeoSeed(['constructor', 'toString', '__proto__'])).toEqual([]);
  });
});
