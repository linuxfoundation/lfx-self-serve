// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  META_AUDIENCE_ESTIMATE_AD_SETS_MESSAGE,
  META_AUDIENCE_ESTIMATE_NO_PLACE_MESSAGE,
  META_AUDIENCE_ESTIMATE_NOT_SENT_MESSAGE,
  META_AUDIENCE_ESTIMATE_OTHER_GOAL_KEYS,
  META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE,
  META_AUDIENCE_ESTIMATE_NOT_READY_MESSAGE,
  META_AUDIENCE_ESTIMATE_UNAVAILABLE_MESSAGE,
} from '../constants/campaign.constants';
import type { MetaAudienceEstimate } from '../interfaces/campaign.interface';
import {
  metaAudienceEstimateConfig,
  metaAudienceEstimateFromPayload,
  metaAudienceEstimateHold,
  metaAudienceEstimateKey,
  metaAudienceEstimateRefusal,
  metaAudienceEstimateText,
  metaAudienceEstimateToSend,
} from './campaign-meta-audience-estimate.utils';

describe('what an estimate is asked with', () => {
  const config = { objective: 'traffic', geoTargets: ['US'], targeting: undefined, variants: [{ headline: 'A' }], budgetUsd: 500, callToAction: 'SIGN_UP' };
  const ready = { requested: {}, sent: {}, severalAdSets: false, placesNamed: true, targetingHeld: false };

  it('keeps what decides the audience, and the ads only for the checks', () => {
    expect(metaAudienceEstimateConfig(config)).toEqual({ objective: 'traffic', geoTargets: ['US'], variants: [{ headline: 'A' }] });
    expect(metaAudienceEstimateToSend(config)).toEqual({ objective: 'traffic', geoTargets: ['US'] });
  });

  it('is the same audience for other ads, and another for another place or foundation', () => {
    const key = metaAudienceEstimateKey('tlf', { geoTargets: ['US'], variants: [] });
    expect(metaAudienceEstimateKey('tlf', { geoTargets: ['US'] })).toBe(key);
    expect(metaAudienceEstimateKey('tlf', { geoTargets: ['CA'] })).not.toBe(key);
    expect(metaAudienceEstimateKey('cncf', { geoTargets: ['US'] })).not.toBe(key);
  });

  it.each<[boolean, boolean, string | null]>([
    [true, true, META_AUDIENCE_ESTIMATE_AD_SETS_MESSAGE],
    [false, false, META_AUDIENCE_ESTIMATE_NO_PLACE_MESSAGE],
    [false, true, null],
  ])('holds the button for several ad sets %s and a named place %s', (several, places, hold) => {
    expect(metaAudienceEstimateHold({ ...ready, severalAdSets: several, placesNamed: places })).toBe(hold);
  });

  it('holds while the create leaves out a choice that shapes the audience, and for no other choice', () => {
    const hold = (over: Partial<typeof ready>) => metaAudienceEstimateHold({ ...ready, ...over });
    expect(hold({ targetingHeld: true })).toBe(META_AUDIENCE_ESTIMATE_NOT_SENT_MESSAGE);
    expect(hold({ requested: { brandSafety: {} } })).toBe(META_AUDIENCE_ESTIMATE_NOT_SENT_MESSAGE);
    expect(hold({ requested: { brandSafety: {} }, sent: { brandSafety: {} } })).toBeNull();
    expect(hold({ requested: { spendCap: 100 } })).toBeNull();
  });

  it.each(META_AUDIENCE_ESTIMATE_OTHER_GOAL_KEYS)('covers no ads with a %s, whose ad set has another goal', (key) => {
    expect(metaAudienceEstimateHold({ ...ready, requested: { [key]: 'x' } })).toBe(META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE);
    expect(metaAudienceEstimateRefusal({ geoTargets: ['US'], [key]: 'x' })).toEqual({
      field: `metaConfig.${key}`,
      message: META_AUDIENCE_ESTIMATE_OTHER_GOAL_MESSAGE,
    });
  });

  it.each<[string, unknown, string | null]>([
    ['nothing', undefined, 'metaConfig'],
    ['a list', [], 'metaConfig'],
    ['several ad sets', { adSets: [] }, 'metaConfig.adSets'],
    ['one audience', { geoTargets: ['US'] }, null],
  ])('refuses %s', (_name, raw, field) => {
    expect(metaAudienceEstimateRefusal(raw)?.field ?? null).toBe(field);
  });
});

describe('metaAudienceEstimateFromPayload', () => {
  const sized = { account_id: 'act_1', status: 'available', audience_size_lower_bound: 1000, audience_size_upper_bound: 2000, countries: ['US'] };

  it.each<[string, unknown, MetaAudienceEstimate | null]>([
    ['a size', sized, { status: 'available', lower: 1000, upper: 2000, countries: ['US'] }],
    ['not ready', { status: 'not_ready', countries: [] }, { status: 'not_ready', countries: [] }],
    ['no size from Meta', { status: 'unavailable', countries: ['US', 7] }, { status: 'unavailable', countries: ['US'] }],
    ['an available one without a size', { ...sized, audience_size_lower_bound: undefined }, null],
    ['bounds the wrong way round', { ...sized, audience_size_lower_bound: 3000 }, null],
    ['an unknown status', { ...sized, status: 'maybe' }, null],
    ['no countries list', { ...sized, countries: undefined }, null],
    ['nothing', null, null],
  ])('reads %s', (_name, payload, expected) => {
    expect(metaAudienceEstimateFromPayload(payload)).toEqual(expected);
  });
});

describe('metaAudienceEstimateText', () => {
  it.each<[MetaAudienceEstimate, string]>([
    [
      { status: 'available', lower: 1200000, upper: 1400000, countries: ['US', 'CA'] },
      '1,200,000 to 1,400,000 people who match were active in the past month in US, CA.',
    ],
    [{ status: 'available', lower: 1000, upper: 1000, countries: [] }, 'About 1,000 people who match were active in the past month.'],
    [{ status: 'not_ready', countries: [] }, META_AUDIENCE_ESTIMATE_NOT_READY_MESSAGE],
    [{ status: 'unavailable', countries: [] }, META_AUDIENCE_ESTIMATE_UNAVAILABLE_MESSAGE],
    [{ status: 'not_ready', countries: ['US'] }, `${META_AUDIENCE_ESTIMATE_NOT_READY_MESSAGE} Countries asked about: US.`],
    [{ status: 'unavailable', countries: ['US', 'CA'] }, `${META_AUDIENCE_ESTIMATE_UNAVAILABLE_MESSAGE} Countries asked about: US, CA.`],
  ])('says %o', (estimate, text) => {
    expect(metaAudienceEstimateText(estimate)).toBe(text);
  });
});
