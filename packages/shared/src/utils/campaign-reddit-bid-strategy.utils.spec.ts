// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { REDDIT_MANUAL_BID_KINDS, REDDIT_MANUAL_BID_LIMIT_TEXT } from '../constants/campaign.constants';
import type {
  CampaignBiddingControlView,
  RedditBidStrategy,
  RedditBidStrategyInput,
  RedditCreateConfigCapabilities,
  RedditManualBidInput,
  RedditManualBidType,
  RedditObjective,
} from '../interfaces/campaign.interface';

import { campaignBiddingError, campaignBiddingPayload } from './campaign-bidding.utils';
import {
  redditBiddingView,
  redditManualBidConfigRefusal,
  redditManualBidContext,
  redditManualBidType,
  redditBiddingWithStrategy,
  redditBidStrategyAmountError,
  redditBidStrategyForObjective,
  redditBidStrategyFromDraft,
  redditBidStrategyOptions,
  redditBidStrategyRefusal,
  redditBidStrategyShown,
} from './campaign-reddit-bid-strategy.utils';
import { redditCreateConfigRefusal } from './campaign-reddit-create.utils';

const HELD: RedditBidStrategyInput = {
  draft: { strategy: 'targetCost', amount: 2.5 },
  enabled: true,
  baseStrategy: 'automatic',
  objective: 'conversions',
};
const NONE: RedditBidStrategyInput = { ...HELD, draft: { strategy: null, amount: null } };

describe('redditBidStrategyShown', () => {
  it.each<[string, RedditBidStrategyInput, boolean]>([
    ['offered: capability, Automatic, Conversions', NONE, true],
    ['offered on Traffic, for the cost cap', { ...NONE, objective: 'traffic' }, true],
    ['not before the capability answers', { ...NONE, enabled: null }, false],
    ['not with a manual bid', { ...NONE, baseStrategy: 'manual' }, false],
    ['not with Video Views', { ...NONE, objective: 'video_views' }, false],
    ['a held one stays shown, so it can be cleared', { ...HELD, enabled: false, objective: 'video_views' }, true],
  ])('%s', (_name, input, shown) => {
    expect(redditBidStrategyShown(input)).toBe(shown);
  });
});

// Reddit refused a target cost on Traffic (cs#1192) and a cost cap on Conversions (cs#1196).
describe('which strategies fit an objective (#7861)', () => {
  it.each<[RedditObjective, RedditBidStrategy | null, RedditBidStrategy[]]>([
    ['awareness', null, ['targetCost', 'costCap']],
    ['traffic', null, ['costCap']],
    ['conversions', null, ['targetCost']],
    ['video_views', null, []],
    ['lead_generation', null, []],
    // A restored draft's strategy stays listed, so it can be seen and cleared.
    ['traffic', 'targetCost', ['targetCost', 'costCap']],
  ])('%s, holding %j, offers %j (redditBidStrategyOptions)', (objective, held, offered) => {
    expect(redditBidStrategyOptions(objective, held).map(({ value }) => value)).toEqual(offered);
  });

  it.each<[RedditBidStrategy, RedditObjective, boolean]>([
    ['targetCost', 'awareness', true],
    ['targetCost', 'conversions', true],
    ['targetCost', 'traffic', false],
    ['costCap', 'awareness', true],
    ['costCap', 'traffic', true],
    ['costCap', 'conversions', false],
    ['costCap', 'video_views', false],
  ])('%s on %s: kept %j (redditBidStrategyForObjective, redditBidStrategyRefusal)', (strategy, objective, kept) => {
    const draft = { strategy, amount: 2.5 };
    expect(redditBidStrategyForObjective(draft, objective)).toEqual(kept ? draft : { strategy: null, amount: null });
    expect(redditBidStrategyRefusal({ ...HELD, draft, objective }) === null).toBe(kept);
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
      'a target cost on Traffic',
      { ...HELD, objective: 'traffic' },
      'Reddit takes a target cost only with the Awareness or Conversions objective. Choose one of those, or No target.',
    ],
    [
      'a cost cap on Conversions',
      { ...HELD, draft: { strategy: 'costCap', amount: 2.5 } },
      'Reddit takes a cost cap only with the Awareness or Traffic objective. Choose one of those, or No target.',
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
    manualCpmCpv: false,
  });

  it.each<[string, boolean, string | null]>([
    ['refuses targetCost while the flag is off', false, 'redditConfig.bidding'],
    ['passes it while the flag is on', true, null],
  ])('%s', (_name, enabled, field) => {
    const config = { budgetUsd: 50, bidding: { strategy: 'targetCost', bidAmount: 2 } };
    expect(redditCreateConfigRefusal(['reddit-ads'], config, can(enabled))?.field ?? null).toBe(field);
  });

  it('leaves automatic alone with the flag off, and refuses a manual max CPC on Traffic without per-ad-group budgets', () => {
    expect(redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50, bidding: { strategy: 'automatic' } }, can(false))).toBeNull();
    expect(
      redditCreateConfigRefusal(['reddit-ads'], { budgetUsd: 50, objective: 'traffic', bidding: { strategy: 'manual', bidAmount: 1 } }, can(false))?.field
    ).toBe('redditConfig.bidding');
  });

  it('checks a manual bid in the bid plan, before the fields campaign-service checks after it', () => {
    const config = { objective: 'awareness', bidding: { strategy: 'manual', bidAmount: 5 }, conversionEvent: 'LEAD' };
    expect(redditCreateConfigRefusal(['reddit-ads'], config, can(false))?.message).toContain('cost-per-click');
  });
});

describe('manual CPM and CPV15 bids (#7562, cs#943)', () => {
  const CPC_ONLY = 'manual bidding sets a cost-per-click bid, which needs objective "traffic" and adGroupBudgets; use automatic bidding for this objective';
  const UNSUPPORTED =
    'manual bidding needs adGroupBudgets, with objective "traffic" (cost per click), "awareness" (cost per thousand impressions) or "video_views" with videoGoal VIDEO_VIEW_15S (cost per 15-second view); use automatic bidding for this objective';
  const NEEDS_BUDGETS =
    'a manual bid needs adGroupBudgets: Reddit takes it only on the ad groups, with campaign budget optimization off; set adGroupBudgets or use automatic bidding';
  const RANGE = 'a manual cost-per-thousand-impressions bid must be between 3.50 and 100 in the account currency (Reddit documents $3.50 to $100)';
  const budgets = { adGroupBudgets: { adGroup: 50 } };
  const manual = (bidAmount: unknown): Record<string, unknown> => ({ bidding: { strategy: 'manual', bidAmount } });

  it.each<[string, string, string, boolean, RedditManualBidType | null]>([
    ['traffic needs budgets', 'traffic', '', false, null],
    ['traffic bids CPC with budgets', 'traffic', '', true, 'CPC'],
    ['no objective is conversions', '', '', true, null],
    ['awareness needs budgets', 'awareness', '', false, null],
    ['awareness bids CPM with budgets', 'awareness', '', true, 'CPM'],
    ['15-second views bid CPV15 with budgets', 'video_views', 'VIDEO_VIEW_15S', true, 'CPV15'],
    ['the goal is trimmed and upper-cased', 'video_views', ' video_view_15s ', true, 'CPV15'],
    ['15-second views need budgets', 'video_views', 'VIDEO_VIEW_15S', false, null],
    ['6-second views take no manual bid', 'video_views', 'VIDEO_VIEW_6S', true, null],
    ['the objective is matched exactly', 'Awareness', '', true, null],
  ])('%s (redditManualBidType)', (_name, objective, goal, adGroupBudgets, type) => {
    expect(redditManualBidType(objective, goal, adGroupBudgets)).toBe(type);
  });

  it.each<[string, Record<string, unknown>, boolean, string | null]>([
    ['traffic with adGroupBudgets, the flag off', { objective: 'traffic', ...budgets, ...manual(0.5) }, false, null],
    ['traffic with adGroupBudgets, the flag on', { objective: 'traffic', ...budgets, ...manual(0.5) }, true, null],
    ['traffic without adGroupBudgets, the flag off', { objective: 'traffic', ...manual(0.5) }, false, NEEDS_BUDGETS],
    ['traffic without adGroupBudgets, the flag on', { objective: 'traffic', ...manual(0.5) }, true, NEEDS_BUDGETS],
    ['the flag off refuses awareness with the CPC-only sentence', { objective: 'awareness', ...budgets, ...manual(5) }, false, CPC_ONLY],
    ['the flag off refuses no objective', manual(5), false, CPC_ONLY],
    ['awareness without adGroupBudgets', { objective: 'awareness', ...manual(5) }, true, UNSUPPORTED],
    ['adGroupBudgets null is none', { objective: 'awareness', adGroupBudgets: null, ...manual(5) }, true, UNSUPPORTED],
    ['awareness with adGroupBudgets', { objective: 'awareness', ...budgets, ...manual(5) }, true, null],
    ['a case-variant objective and adGroupBudgets decode as Go reads them', { Objective: 'awareness', AdGroupBudgets: {}, ...manual(5) }, true, null],
    [
      'a case-variant bidding is left to campaign-service, which refuses the spelling',
      { objective: 'awareness', Bidding: { strategy: 'manual', bidAmount: 5 } },
      true,
      null,
    ],
    ['case-variant keys inside bidding are left to it too', { Objective: 'awareness', bidding: { Strategy: 'manual', bidamount: 5 } }, false, null],
    [
      'a null spelling later in Go key order clears bidding',
      { objective: 'awareness', Bidding: { strategy: 'manual', bidAmount: 5 }, bidding: null },
      false,
      null,
    ],
    ['spellings resolve in Go key order: traffic then Awareness', { objective: 'traffic', Objective: 'awareness', ...budgets, ...manual(5) }, false, null],
    ['spellings resolve in Go key order: Awareness then traffic', { Objective: 'awareness', objective: 'traffic', ...budgets, ...manual(5) }, false, null],
    [
      'the video goal resolves in Go key order too',
      { objective: 'video_views', videoGoal: 'VIDEO_VIEW_6S', VideoGoal: 'VIDEO_VIEW_15S', ...budgets, ...manual(0.02) },
      true,
      UNSUPPORTED,
    ],
    ['the CPM floor, inclusive', { objective: 'awareness', ...budgets, ...manual(3.5) }, true, null],
    ['the CPM ceiling, inclusive', { objective: 'awareness', ...budgets, ...manual(100) }, true, null],
    ['under the CPM floor', { objective: 'awareness', ...budgets, ...manual(3.49) }, true, RANGE],
    ['over the CPM ceiling', { objective: 'awareness', ...budgets, ...manual(100.01) }, true, RANGE],
    ['15-second views with adGroupBudgets, any amount', { objective: 'video_views', videoGoal: 'VIDEO_VIEW_15S', ...budgets, ...manual(0.02) }, true, null],
    ['6-second views', { objective: 'video_views', videoGoal: 'VIDEO_VIEW_6S', ...budgets, ...manual(0.02) }, true, UNSUPPORTED],
    ['video views with no goal', { objective: 'video_views', ...budgets, ...manual(0.02) }, true, UNSUPPORTED],
    ['another objective', { objective: 'conversions', ...budgets, ...manual(5) }, true, UNSUPPORTED],
    ['an amount campaign-service refuses itself is left to it', { objective: 'awareness', ...manual(0) }, false, null],
    ['a finer-than-micro amount is left to it too', { objective: 'awareness', ...manual(1.0000001) }, false, null],
    ['automatic is never this check', { objective: 'awareness', bidding: { strategy: 'automatic' } }, false, null],
  ])('%s (redditManualBidConfigRefusal)', (_name, config, enabled, message) => {
    const refusal = redditManualBidConfigRefusal(config, enabled);
    expect(refusal?.message ?? null).toBe(message);
    if (refusal) expect(refusal.field).toBe('redditConfig.bidding');
  });

  const input = (patch: Partial<RedditManualBidInput>): RedditManualBidInput => ({
    objective: 'awareness',
    videoGoal: null,
    adGroupBudgets: true,
    adGroupBudgetsOffered: true,
    enabled: true,
    ...patch,
  });

  it.each<[string, Partial<RedditManualBidInput>, 'cpm' | 'cpv' | 'objective' | 'budgets' | 'goal' | 'goalAndBudgets' | 'notOffered' | 'cpc']>([
    ['not offered: the max CPC rule stands', { enabled: false }, 'cpc'],
    ['unanswered: the max CPC rule stands', { enabled: null }, 'cpc'],
    ['traffic with budgets: the max CPC rule stands', { objective: 'traffic' }, 'cpc'],
    ['traffic without budgets', { objective: 'traffic', adGroupBudgets: false }, 'budgets'],
    ['traffic without budgets, CPM and CPV not offered', { objective: 'traffic', adGroupBudgets: false, enabled: false }, 'budgets'],
    ['awareness with budgets: CPM', {}, 'cpm'],
    ['15-second views with budgets: CPV', { objective: 'video_views', videoGoal: 'VIDEO_VIEW_15S' }, 'cpv'],
    ['awareness without budgets', { adGroupBudgets: false }, 'budgets'],
    ['15-second views without budgets', { objective: 'video_views', videoGoal: 'VIDEO_VIEW_15S', adGroupBudgets: false }, 'budgets'],
    ['6-second views with budgets: names only the goal', { objective: 'video_views', videoGoal: 'VIDEO_VIEW_6S' }, 'goal'],
    ['6-second views without budgets: names both', { objective: 'video_views', videoGoal: 'VIDEO_VIEW_6S', adGroupBudgets: false }, 'goalAndBudgets'],
    ['conversions', { objective: 'conversions' }, 'objective'],
    ['traffic, budgets not offered', { objective: 'traffic', adGroupBudgets: false, adGroupBudgetsOffered: false }, 'notOffered'],
    ['conversions, neither offered', { objective: 'conversions', adGroupBudgets: false, adGroupBudgetsOffered: false, enabled: false }, 'notOffered'],
  ])('%s (redditManualBidContext)', (_name, patch, expected) => {
    const context = redditManualBidContext(input(patch));
    expect(context.objective).toBe(input(patch).objective);
    const outcome = {
      cpc: { manualBid: undefined, manualRefusal: undefined },
      cpm: { manualBid: REDDIT_MANUAL_BID_KINDS.CPM, manualRefusal: undefined },
      cpv: { manualBid: REDDIT_MANUAL_BID_KINDS.CPV15, manualRefusal: undefined },
      budgets: { manualBid: undefined, manualRefusal: expect.stringContaining('needs per-ad-group budgets') },
      notOffered: { manualBid: undefined, manualRefusal: expect.stringContaining('this deployment cannot send now. Choose Automatic.') },
      goal: { manualBid: undefined, manualRefusal: 'A manual bid on Video Views needs the 15-second view goal. Choose it, or choose Automatic.' },
      goalAndBudgets: { manualBid: undefined, manualRefusal: expect.stringContaining('15-second view goal and per-ad-group budgets') },
      objective: { manualBid: undefined, manualRefusal: expect.stringContaining('needs the Traffic or Awareness objective') },
    }[expected];
    expect({ manualBid: context.manualBid, manualRefusal: context.manualRefusal }).toEqual(outcome);
  });

  it.each<[string, number | null, string | null]>([
    ['no amount', null, 'Enter a CPM bid for manual bidding, or choose Automatic.'],
    ['under the floor', 3.49, 'The CPM bid must be between 3.50 and 100 per 1,000 impressions.'],
    ['the floor', 3.5, null],
    ['the ceiling', 100, null],
    ['over the ceiling', 100.5, 'The CPM bid must be between 3.50 and 100 per 1,000 impressions.'],
    ['finer than a micro-unit', 4.0000001, 'Use at most six decimal places. The bid is never rounded.'],
  ])('a CPM bid: %s (campaignBiddingError, campaignBiddingPayload)', (_name, bidAmount, error) => {
    const context = redditManualBidContext(input({}));
    const draft = { strategy: 'manual' as const, bidAmount };
    expect(campaignBiddingError('reddit-ads', draft, context)).toBe(error);
    expect(campaignBiddingPayload('reddit-ads', draft, context)).toEqual(error === null ? { strategy: 'manual', bidAmount } : null);
  });

  it('a CPV bid has no range of its own, and a create that takes no manual bid holds it', () => {
    const cpv = redditManualBidContext(input({ objective: 'video_views', videoGoal: 'VIDEO_VIEW_15S' }));
    expect(campaignBiddingError('reddit-ads', { strategy: 'manual', bidAmount: 0.02 }, cpv)).toBeNull();
    const held = redditManualBidContext(input({ adGroupBudgets: false }));
    expect(campaignBiddingPayload('reddit-ads', { strategy: 'manual', bidAmount: 5 }, held)).toBeNull();
    expect(campaignBiddingPayload('reddit-ads', { strategy: 'automatic', bidAmount: null }, held)).toEqual({ strategy: 'automatic' });
  });

  it('the control reads as the bid kind, or names the wider objectives while they are offered (redditBiddingView)', () => {
    const base: CampaignBiddingControlView = { platform: 'reddit-ads', value: { strategy: 'manual', bidAmount: 5 }, error: null };
    expect(redditBiddingView(base, redditManualBidContext(input({})), true)).toMatchObject({
      manualLabel: 'Manual CPM bid',
      amountLabel: REDDIT_MANUAL_BID_KINDS.CPM.amountLabel,
      limitText: REDDIT_MANUAL_BID_KINDS.CPM.limitText,
    });
    expect(redditBiddingView(base, { objective: 'traffic' }, true)).toEqual({ ...base, limitText: REDDIT_MANUAL_BID_LIMIT_TEXT });
    expect(redditBiddingView(base, { objective: 'awareness' }, false)).toBe(base);
  });
});
