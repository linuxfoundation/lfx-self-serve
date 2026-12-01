// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GOOGLE_ADS_GEO_TARGET_MAP, GOOGLE_MAX_SEEDED_GEO_TARGETS } from '../constants/campaign.constants';
import { googleBriefGeoSeed } from './campaign-google-brief-seed.utils';

const copy = (geos: unknown) => ({ google_search: { headlines: [], recommended_geos: geos } });

describe('googleBriefGeoSeed', () => {
  it('keeps the recommendation in order, upper-cased and without repeats', () => {
    expect(googleBriefGeoSeed(copy(['es', 'FR', ' de ', 'ES']))).toEqual(['ES', 'FR', 'DE']);
  });

  it('drops codes the Google country picker does not offer, and non-strings', () => {
    const offered = Object.keys(GOOGLE_ADS_GEO_TARGET_MAP);
    expect(googleBriefGeoSeed(copy(['US', 'ZZ', 42, 'CA']))).toEqual(['US', 'CA'].filter((c) => offered.includes(c)));
  });

  it(`caps the seed at ${GOOGLE_MAX_SEEDED_GEO_TARGETS}`, () => {
    const all = Object.keys(GOOGLE_ADS_GEO_TARGET_MAP);
    expect(googleBriefGeoSeed(copy(all))).toHaveLength(Math.min(all.length, GOOGLE_MAX_SEEDED_GEO_TARGETS));
  });

  it.each([
    ['no copy', null],
    ['no Google copy', { meta_ads: {} }],
    ['no recommendation', { google_search: { headlines: [] } }],
    ['a recommendation that is not a list', copy('US')],
  ])('seeds nothing for %s', (_label, structuredCopy) => {
    expect(googleBriefGeoSeed(structuredCopy as Record<string, unknown> | null)).toEqual([]);
  });
});
