// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { RedditCreateConfigCapabilities } from '../interfaces/campaign.interface';

import { redditCreateConfigRefusal } from './campaign-reddit-create.utils';

const OFF: RedditCreateConfigCapabilities = {
  bidding: false,
  bidStrategies: false,
  conversionEvent: false,
  customAudiences: false,
  targetingExclusions: false,
  subCountryGeo: false,
  placements: false,
  demographics: false,
  budgetType: false,
  video: false,
  carousel: false,
  imageAsset: false,
  adPerVariant: false,
  conversionPixel: false,
  allowComments: false,
  displayUrl: false,
  attributionWindow: false,
  trafficGoal: false,
  eventTrackers: false,
  excludedSubCountryGeo: false,
  negativeKeywords: false,
  adGroupBudgets: false,
  spendCap: false,
  leadGeneration: false,
  manualCpmCpv: false,
};

const ON: RedditCreateConfigCapabilities = {
  bidding: true,
  bidStrategies: true,
  conversionEvent: true,
  customAudiences: true,
  targetingExclusions: true,
  subCountryGeo: true,
  placements: true,
  demographics: true,
  budgetType: true,
  video: true,
  carousel: true,
  imageAsset: true,
  adPerVariant: true,
  conversionPixel: true,
  allowComments: true,
  displayUrl: true,
  attributionWindow: true,
  trafficGoal: true,
  eventTrackers: true,
  excludedSubCountryGeo: true,
  negativeKeywords: true,
  adGroupBudgets: true,
  spendCap: true,
  leadGeneration: true,
  manualCpmCpv: true,
};

const ASSET = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

// One field per feature that this deployment cannot send with every flag off, and the field each refusal names.
const HELD: [string, Record<string, unknown>, string][] = [
  ['a bidding object', { bidding: { strategy: 'manual', bidAmount: 1 } }, 'redditConfig.bidding'],
  ['an explicit null bidding', { bidding: null }, 'redditConfig.bidding'],
  ['a conversion event (row 2)', { objective: 'conversions', conversionEvent: 'LEAD' }, 'redditConfig.conversionEvent'],
  ['custom audiences (row 1)', { customAudienceIds: ['t2_synthetic1'] }, 'redditConfig.customAudienceIds'],
  ['excluded communities (row 3)', { excludedSubreddits: ['synth_offtopic'] }, 'redditConfig.excludedSubreddits'],
  ['regions (row 7)', { subCountryGeoTargets: ['US-CA'] }, 'redditConfig.subCountryGeoTargets'],
  ['excluded regions (D12)', { excludedSubCountryGeoTargets: ['US-CA'] }, 'redditConfig.excludedSubCountryGeoTargets'],
  ['placements (row 5)', { placements: ['FEED'] }, 'redditConfig.placements'],
  ['a gender (row 9)', { gender: 'FEMALE' }, 'redditConfig.gender'],
  ['a budget type (row 5)', { budgetType: 'daily' }, 'redditConfig.budgetType'],
  ['a stored video (row 8)', { videoAssetId: ASSET, thumbnailAssetId: ASSET }, 'redditConfig.videoAssetId'],
  ['a carousel (#7481)', { carouselCards: [] }, 'redditConfig.carouselCards'],
  ['an uploaded image', { imageAssetId: ASSET }, 'redditConfig.imageAssetId'],
  ['comments on the post (#7477)', { allowComments: true }, 'redditConfig.allowComments'],
  ['a display URL', { displayUrl: 'https://events.example.org' }, 'redditConfig.displayUrl'],
  ['an attribution window', { attributionWindow: 'SEVEN_DAY_CLICKS' }, 'redditConfig.attributionWindow'],
  ['a traffic goal (#7560)', { objective: 'traffic', trafficGoal: 'LANDING_PAGE_VISIT' }, 'redditConfig.trafficGoal'],
  ['the lead generation objective (#7563)', { objective: 'lead_generation' }, 'redditConfig.objective'],
  ['a third-party tracker (D14)', { eventTrackers: [{ type: 'CLICK', url: 'https://t.example.org' }] }, 'redditConfig.eventTrackers'],
  ['a negative keyword (cs#901)', { keywords: ['kubernetes'], negativeKeywords: [{ text: 'jobs', matchType: 'Broad' }] }, 'redditConfig.negativeKeywords'],
  ['per-ad-group budgets (cs#902)', { budgetUsd: 50, adGroupBudgets: { adGroup: 50 } }, 'redditConfig.adGroupBudgets'],
  ['a spend cap (cs#902)', { spendCap: 100 }, 'redditConfig.spendCap'],
  ['a per-campaign pixel', { conversionPixelId: 't2_pixel1' }, 'redditConfig.conversionPixelId'],
];

describe('redditCreateConfigRefusal', () => {
  it.each(HELD)('refuses %s on a Reddit create', (_name, config, field) => {
    expect(redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50, ...config }, OFF)?.field).toBe(field);
  });

  it.each(HELD)('never judges %s when Reddit is not selected', (_name, config) => {
    expect(redditCreateConfigRefusal(['meta-ads', 'google-ads'], { budgetUsd: 50, ...config }, OFF)).toBeNull();
    expect(redditCreateConfigRefusal([], { budgetUsd: 50, ...config }, OFF)).toBeNull();
  });

  it.each<[string, Record<string, unknown>, string]>([
    [
      'a conversion event before exclusions',
      { objective: 'conversions', conversionEvent: 'LEAD', excludedSubreddits: ['synth_offtopic'] },
      'redditConfig.conversionEvent',
    ],
    ['placements before a gender', { placements: ['FEED'], gender: 'FEMALE' }, 'redditConfig.placements'],
    ['a gender before a budget type', { gender: 'FEMALE', budgetType: 'daily' }, 'redditConfig.gender'],
    ['bidding before a conversion event', { bidding: null, objective: 'conversions', conversionEvent: 'LEAD' }, 'redditConfig.bidding'],
    ['an uploaded image before a pixel', { imageAssetId: ASSET, conversionPixelId: 't2_pixel1' }, 'redditConfig.imageAssetId'],
    // cs#902: the ad-group budgets and spend cap right after the budget type, before the video.
    ['a budget type before ad-group budgets', { budgetType: 'daily', adGroupBudgets: { adGroup: 50 } }, 'redditConfig.budgetType'],
    ['ad-group budgets before a spend cap', { adGroupBudgets: { adGroup: 50 }, spendCap: 100 }, 'redditConfig.adGroupBudgets'],
    ['a spend cap before a video', { spendCap: 100, videoAssetId: ASSET }, 'redditConfig.spendCap'],
    // campaign-service's PreflightCreate (reddit_asset.go): the attribution window and display URL right after the
    // conversion event, then the trackers, all before the targeting, the budgets and the spend cap.
    [
      'a conversion event before an attribution window',
      { objective: 'conversions', conversionEvent: 'LEAD', attributionWindow: 'SEVEN_DAY_CLICKS' },
      'redditConfig.conversionEvent',
    ],
    // cs#946: the lead generation gate after the attribution window and before the display URL.
    [
      'an attribution window before the lead generation objective',
      { objective: 'lead_generation', attributionWindow: 'SEVEN_DAY_CLICKS' },
      'redditConfig.attributionWindow',
    ],
    ['the lead generation objective before a display URL', { objective: 'lead_generation', displayUrl: 'https://e.example.org' }, 'redditConfig.objective'],
    [
      'an attribution window before a display URL',
      { attributionWindow: 'SEVEN_DAY_CLICKS', displayUrl: 'https://e.example.org' },
      'redditConfig.attributionWindow',
    ],
    // #7560: the traffic goal right after the attribution window, before the display URL.
    [
      'an attribution window before a traffic goal',
      { attributionWindow: 'SEVEN_DAY_CLICKS', trafficGoal: 'LANDING_PAGE_VISIT' },
      'redditConfig.attributionWindow',
    ],
    ['a traffic goal before a display URL', { objective: 'traffic', trafficGoal: 'NOPE', displayUrl: 'https://e.example.org' }, 'redditConfig.trafficGoal'],
    [
      'a display URL before trackers',
      { displayUrl: 'https://e.example.org', eventTrackers: [{ type: 'CLICK', url: 'https://t.example.org' }] },
      'redditConfig.displayUrl',
    ],
    [
      'trackers before custom audiences',
      { eventTrackers: [{ type: 'CLICK', url: 'https://t.example.org' }], customAudienceIds: ['t2_a'] },
      'redditConfig.eventTrackers',
    ],
    [
      'an attribution window before ad-group budgets',
      { attributionWindow: 'SEVEN_DAY_CLICKS', adGroupBudgets: { adGroup: 50 } },
      'redditConfig.attributionWindow',
    ],
    ['an attribution window before a spend cap', { attributionWindow: 'SEVEN_DAY_CLICKS', spendCap: 100 }, 'redditConfig.attributionWindow'],
    // cs#901: the negatives' shape among the raw shape checks, their rules after the sub-country exclusions.
    [
      'a mistyped negative list before a conversion event',
      { objective: 'conversions', conversionEvent: 'LEAD', negativeKeywords: null },
      'redditConfig.negativeKeywords',
    ],
    [
      'excluded regions before negative keywords',
      { excludedSubCountryGeoTargets: ['US-CA'], keywords: ['k'], negativeKeywords: [{ text: 'j', matchType: 'Broad' }] },
      'redditConfig.excludedSubCountryGeoTargets',
    ],
    [
      'negative keywords before placements',
      { keywords: ['k'], negativeKeywords: [{ text: 'j', matchType: 'Broad' }], placements: ['FEED'] },
      'redditConfig.negativeKeywords',
    ],
    [
      'negative keywords before a spend cap',
      { keywords: ['k'], negativeKeywords: [{ text: 'j', matchType: 'Broad' }], spendCap: 100 },
      'redditConfig.negativeKeywords',
    ],
    // #7477: comments between the placements and the gender.
    ['placements before comments', { placements: ['FEED'], allowComments: true }, 'redditConfig.placements'],
    ['comments before a gender', { allowComments: true, gender: 'FEMALE' }, 'redditConfig.allowComments'],
  ])('keeps campaign-service order: %s', (_name, config, field) => {
    expect(redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50, ...config }, OFF)?.field).toBe(field);
  });

  // cs#902 review: a mistyped attribution window beside ad-group budgets is the window's 400, never a throw (500).
  it('refuses an attribution window that is not text beside ad-group budgets, with every flag on', () => {
    const config = { budgetUsd: 100, adGroupBudgets: { adGroup: 100 }, attributionWindow: 7 };
    expect(redditCreateConfigRefusal(['reddit-ads'], config, ON)?.field).toBe('redditConfig.attributionWindow');
  });

  it('refuses a pixel that is not text even with every flag on', () => {
    expect(redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50, conversionPixelId: 7 }, ON)?.message).toBe('the Reddit conversion pixel must be text');
  });

  it('passes a plain config, and every feature once its flag is on', () => {
    expect(redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50 }, OFF)).toBeNull();
    expect(
      redditCreateConfigRefusal(
        ['reddit-ads'],
        { budgetUsd: 50, gender: 'FEMALE', placements: ['FEED'], budgetType: 'daily', bidding: null, imageAssetId: ASSET, conversionPixelId: 't2_pixel1' },
        ON
      )
    ).toBeNull();
  });
});
