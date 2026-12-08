// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { GoogleBriefCampaignType } from '../interfaces/campaign.interface';
import {
  googleBriefCampaignTypes,
  googleBriefCampaignTypesFromCopy,
  googleBriefCopyKeys,
  withoutUnplannedGoogleCopy,
} from './campaign-google-brief-types.utils';

const BOTH: GoogleBriefCampaignType[] = ['search', 'demand-gen'];
const SEARCH: GoogleBriefCampaignType[] = ['search'];

describe('googleBriefCampaignTypes', () => {
  it.each([
    ['no list', undefined, BOTH],
    ['not a list', 'search', BOTH],
    ['both', ['search', 'demand-gen'], BOTH],
    ['Demand Gen alone, which keeps Search', ['demand-gen'], BOTH],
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
    ['a Demand Gen block alone, which keeps Search', { google_display: {} }, BOTH],
  ])('reads %s', (_label, copy, expected) => {
    expect(googleBriefCampaignTypesFromCopy(copy as Record<string, unknown> | null)).toEqual(expected);
  });
});
