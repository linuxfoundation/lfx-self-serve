// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GoogleBriefCampaignType } from '../interfaces/campaign.interface';
import {
  googleBriefCampaignTypes,
  googleBriefCampaignTypesFromCopy,
  googleBriefCopyKeys,
  googleBriefTargetingBlock,
  googleBriefTargetingKey,
  googlePlannedCampaignTypes,
  withoutUnplannedGoogleCopy,
} from './campaign-google-brief-types.utils';

const BOTH: GoogleBriefCampaignType[] = ['search', 'demand-gen'];
const SEARCH: GoogleBriefCampaignType[] = ['search'];
const DEMAND_GEN: GoogleBriefCampaignType[] = ['demand-gen'];

describe('googleBriefCampaignTypes', () => {
  it.each([
    ['no list', undefined, BOTH],
    ['not a list', 'search', BOTH],
    ['both', ['search', 'demand-gen'], BOTH],
    ['Demand Gen alone (#6901)', ['demand-gen'], DEMAND_GEN],
    ['both, in either order', ['demand-gen', 'search'], BOTH],
    ['Search alone', ['search'], SEARCH],
    ['an empty list', [], SEARCH],
    ['unknown values only', ['performance-max', 7], SEARCH],
  ])('plans %s', (_label, value, expected) => {
    expect(googleBriefCampaignTypes(value)).toEqual(expected);
  });
});

describe('googleBriefCopyKeys', () => {
  it.each([
    [BOTH, ['google_search', 'google_display']],
    [SEARCH, ['google_search']],
    [DEMAND_GEN, ['google_display']],
  ])('asks for the blocks of %j', (types, expected) => {
    expect(googleBriefCopyKeys(types)).toEqual(expected);
  });
});

describe('withoutUnplannedGoogleCopy', () => {
  const copy = (): Record<string, unknown> => ({
    google_search: { headlines: ['A'] },
    google_display: { headlines: ['B'] },
    demand_gen: { headlines: ['C'] },
    linkedin_sponsored: { variants: [] },
    platforms: { google_search: {}, google_display: {}, demand_gen: {} },
  });

  it.each([
    [
      'drops every Demand Gen block, flat and nested, for Search alone',
      SEARCH,
      { google_search: { headlines: ['A'] }, linkedin_sponsored: { variants: [] }, platforms: { google_search: {} } },
    ],
    ['keeps everything when Demand Gen is planned', BOTH, copy()],
    [
      'drops every Search block, flat and nested, for Demand Gen alone (#6901)',
      DEMAND_GEN,
      {
        google_display: { headlines: ['B'] },
        demand_gen: { headlines: ['C'] },
        linkedin_sponsored: { variants: [] },
        platforms: { google_display: {}, demand_gen: {} },
      },
    ],
  ])('%s', (_label, types, expected) => {
    const value = copy();
    withoutUnplannedGoogleCopy(value, types);
    expect(value).toEqual(expected);
  });

  it('leaves a non-object platforms value alone', () => {
    const value: Record<string, unknown> = { google_display: {}, platforms: ['google-ads'] };
    withoutUnplannedGoogleCopy(value, SEARCH);
    expect(value).toEqual({ platforms: ['google-ads'] });
  });
});

describe('googleBriefCampaignTypesFromCopy', () => {
  it.each([
    ['no copy', null, BOTH],
    ['copy with no Google block', { meta_ads: {} }, BOTH],
    ['a Search block only', { google_search: {} }, SEARCH],
    ['Search and Demand Gen', { google_search: {}, google_display: {} }, BOTH],
    ['the older nested demand_gen key', { platforms: { google_search: {}, demand_gen: {} } }, BOTH],
    ['a null Demand Gen block', { google_search: {}, google_display: null }, SEARCH],
    ['a Demand Gen block alone (#6901)', { google_display: {} }, DEMAND_GEN],
  ])('reads %s', (_label, copy, expected) => {
    expect(googleBriefCampaignTypesFromCopy(copy as Record<string, unknown> | null)).toEqual(expected);
  });
});

describe('googleBriefTargetingKey', () => {
  it.each([
    [BOTH, 'google_search'],
    [SEARCH, 'google_search'],
    [DEMAND_GEN, 'google_display'],
  ])('puts the targeting of %j in %s', (types, expected) => {
    expect(googleBriefTargetingKey(types)).toBe(expected);
  });
});

describe('googleBriefTargetingBlock', () => {
  const search = { recommended_geos: ['ES'] };
  const display = { recommended_geos: ['FR'] };
  it.each([
    ['no copy', null, null],
    ['copy with no Google block', { meta_ads: {} }, null],
    ['the Search block over the Demand Gen one', { google_display: display, google_search: search }, search],
    ['a nested Search block over a flat Demand Gen one', { google_display: display, platforms: { google_search: search } }, search],
    ['the Demand Gen block alone', { google_display: display }, display],
    ['the older demand_gen key', { platforms: { demand_gen: display } }, display],
    ['past a null Search block', { google_search: null, google_display: display }, display],
  ])('reads %s', (_label, copy, expected) => {
    expect(googleBriefTargetingBlock(copy as Record<string, unknown> | null)).toEqual(expected);
  });
});

describe('googlePlannedCampaignTypes', () => {
  it.each([
    [true, true, BOTH],
    [true, false, SEARCH],
    [false, true, DEMAND_GEN],
    [false, false, SEARCH],
  ])('plans Search %s and Demand Gen %s as %j', (search, demandGen, expected) => {
    expect(googlePlannedCampaignTypes(search, demandGen)).toEqual(expected);
  });

  it.each([
    [false, BOTH],
    [null, DEMAND_GEN],
    [true, DEMAND_GEN],
  ])('keeps Search planned only when Demand Gen creatable is %s', (creatable, expected) => {
    expect(googlePlannedCampaignTypes(false, true, creatable)).toEqual(expected);
  });
});
