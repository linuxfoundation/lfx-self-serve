// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { RedditBidStrategyInput, RedditCreateConfigCapabilities } from '../interfaces/campaign.interface';

import {
  redditBiddingWithStrategy,
  redditBidStrategyAmountError,
  redditBidStrategyFromDraft,
  redditBidStrategyRefusal,
  redditBidStrategyShown,
} from './campaign-reddit-bid-strategy.utils';
import { redditCreateConfigRefusal } from './campaign-reddit-create.utils';

const HELD: RedditBidStrategyInput = {
  draft: { strategy: 'targetCost', amount: 2.5 },
  enabled: true,
  baseStrategy: 'automatic',
  objective: 'traffic',
};
const NONE: RedditBidStrategyInput = { ...HELD, draft: { strategy: null, amount: null } };

describe('redditBidStrategyShown', () => {
  it.each<[string, RedditBidStrategyInput, boolean]>([
    ['offered: capability, Automatic, Traffic', NONE, true],
    ['not before the capability answers', { ...NONE, enabled: null }, false],
    ['not with a manual bid', { ...NONE, baseStrategy: 'manual' }, false],
    ['not with Video Views', { ...NONE, objective: 'video_views' }, false],
    ['a held one stays shown, so it can be cleared', { ...HELD, enabled: false, objective: 'video_views' }, true],
  ])('%s', (_name, input, shown) => {
    expect(redditBidStrategyShown(input)).toBe(shown);
  });
});

describe('redditBidStrategyAmountError', () => {
  it.each<[number | null, string | null]>([
    [2.5, null],
    [0.000001, null],
    [1_000_000, null],
    [null, 'Enter a cost cap per result, or choose No target.'],
    [0, 'The cost cap must be greater than zero.'],
    [-1, 'The cost cap must be greater than zero.'],
    [1_000_000.5, 'The cost cap can be at most 1,000,000.'],
    [0.0000015, 'Use at most six decimal places. The amount is never rounded.'],
  ])('%j → %j', (amount, error) => {
    expect(redditBidStrategyAmountError('costCap', amount)).toBe(error);
  });
});

describe('redditBidStrategyRefusal', () => {
  it.each<[string, RedditBidStrategyInput, string | null]>([
    ['none held', { ...NONE, enabled: false }, null],
    ['a sendable one', HELD, null],
    ['not confirmed', { ...HELD, enabled: null }, 'Target cost and cost cap are not available on this deployment yet. Choose No target.'],
    ['beside a manual bid', { ...HELD, baseStrategy: 'manual' }, 'Target cost and cost cap need Automatic bidding. Choose Automatic, or No target.'],
    [
      'with Video Views',
      { ...HELD, objective: 'video_views' },
      'Target cost and cost cap work with the Awareness, Traffic or Conversions objective. Choose one of those, or No target.',
    ],
    ['with no amount', { ...HELD, draft: { strategy: 'targetCost', amount: null } }, 'Enter a target cost per result, or choose No target.'],
  ])('%s', (_name, input, refusal) => {
    expect(redditBidStrategyRefusal(input)).toBe(refusal);
  });
});

describe('redditBiddingWithStrategy', () => {
  const base = { bidding: { strategy: 'automatic' as const } };

  it('sends the strategy and its amount over the Bidding choice', () => {
    expect(redditBiddingWithStrategy(base, HELD)).toEqual({ bidding: { strategy: 'targetCost', bidAmount: 2.5 } });
  });

  it.each<[string, RedditBidStrategyInput]>([
    ['none held', NONE],
    ['a refused one, which holds Create instead', { ...HELD, enabled: false }],
  ])('keeps the Bidding choice with %s', (_name, input) => {
    expect(redditBiddingWithStrategy(base, input)).toBe(base);
  });
});

describe('redditBidStrategyFromDraft', () => {
  it.each<[unknown, unknown]>([
    [undefined, undefined],
    ['costCap', undefined],
    [
      { strategy: 'costCap', amount: 3 },
      { strategy: 'costCap', amount: 3 },
    ],
    [
      { strategy: 'MAXIMIZE_VOLUME', amount: '3' },
      { strategy: null, amount: null },
    ],
  ])('%j → %j', (value, restored) => {
    expect(redditBidStrategyFromDraft(value)).toEqual(restored);
  });
});

describe('the create route (redditCreateConfigRefusal)', () => {
  /** Every capability off but bidding, so only the bid-strategy flag decides. */
  const can = (bidStrategies: boolean): RedditCreateConfigCapabilities => ({
    bidding: true,
    bidStrategies,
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
  });

  it.each<[string, boolean, string | null]>([
    ['refuses targetCost while the flag is off', false, 'redditConfig.bidding'],
    ['passes it while the flag is on', true, null],
  ])('%s', (_name, enabled, field) => {
    const config = { budgetUsd: 50, bidding: { strategy: 'targetCost', bidAmount: 2 } };
    expect(redditCreateConfigRefusal(['reddit-ads'], config, can(enabled))?.field ?? null).toBe(field);
  });

  it('leaves automatic and manual alone with the flag off', () => {
    expect(redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50, bidding: { strategy: 'manual', bidAmount: 1 } }, can(false))).toBeNull();
  });
});
