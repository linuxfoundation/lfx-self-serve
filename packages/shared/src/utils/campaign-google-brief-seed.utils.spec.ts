// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_EVENT_BIDDING_STRATEGY,
  GOOGLE_EVENT_CONVERSION_ACTION_NAME,
  GOOGLE_MAX_SEEDED_GEO_TARGETS,
} from '../constants/campaign.constants';
import type { GoogleAdsConversionActionOption } from '../interfaces/campaign.interface';
import {
  googleBriefBiddingSeed,
  googleBriefGeoSeed,
  googleEventConversionActionSeed,
  googleEventConversionSeedPendingFromDraft,
} from './campaign-google-brief-seed.utils';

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

describe('googleBriefBiddingSeed', () => {
  it('seeds Maximize Conversions for an events brief only', () => {
    expect(googleBriefBiddingSeed('events')).toBe(GOOGLE_EVENT_BIDDING_STRATEGY);
    expect(googleBriefBiddingSeed('education')).toBe('');
    expect(googleBriefBiddingSeed(undefined)).toBe('');
  });
});

describe('googleEventConversionActionSeed', () => {
  const action = (id: string, name: string): GoogleAdsConversionActionOption => ({
    id,
    resourceName: `customers/1234567890/conversionActions/${id}`,
    name,
    category: 'PURCHASE',
    primaryForGoal: false,
  });

  it('picks the first action named for event registrations, however its spacing, case or dash is typed', () => {
    const actions = [
      action('1', 'Events - Purchase'),
      action('2', ' events  site – GA4 (WEB)  confirmation_page_reached '),
      action('3', GOOGLE_EVENT_CONVERSION_ACTION_NAME),
    ];
    expect(googleEventConversionActionSeed('events', actions)).toBe('2');
  });

  it('picks nothing for a brief that is not an events brief, or an account without the action', () => {
    expect(googleEventConversionActionSeed('education', [action('3', GOOGLE_EVENT_CONVERSION_ACTION_NAME)])).toBeNull();
    expect(googleEventConversionActionSeed('events', [action('1', 'Events - Purchase')])).toBeNull();
  });
});

describe('googleEventConversionSeedPendingFromDraft', () => {
  it('uses the saved flag, so a box left empty while the list loaded keeps the seed waiting', () => {
    expect(googleEventConversionSeedPendingFromDraft({ googleConversionActions: '', googleEventConversionSeedPending: true })).toBe(true);
    expect(googleEventConversionSeedPendingFromDraft({ googleConversionActions: '', googleEventConversionSeedPending: false })).toBe(false);
  });

  it('reads an older draft that saved the box as the operator answer, and a draft without it as no answer', () => {
    expect(googleEventConversionSeedPendingFromDraft({ googleConversionActions: '' })).toBe(false);
    expect(googleEventConversionSeedPendingFromDraft({})).toBeNull();
  });
});
