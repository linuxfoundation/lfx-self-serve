// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_BIDDING_MAX_BID, CAMPAIGN_BIDDING_MICRO_SCALE, REDDIT_BID_STRATEGIES, REDDIT_BID_STRATEGY_OBJECTIVES } from '../constants/campaign.constants';
import type {
  CampaignBiddingConfig,
  RedditBidStrategy,
  RedditBidStrategyDraft,
  RedditBidStrategyInput,
  RedditBiddingConfig,
  RedditConfigRefusal,
} from '../interfaces/campaign.interface';

/**
 * Reddit target cost and cost cap on create (D11): `redditConfig.bidding.strategy` `targetCost` (Reddit TARGET_CPX) or
 * `costCap` (MAXIMIZE_VOLUME) with `bidAmount`, held to campaign-service's rules (`redditCampaignBidPlan` in
 * `internal/dispatch/reddit_bid_strategy.go`, lfx-v2-campaign-service#883): an amount above zero, at most 1,000,000, in
 * whole micro-units and never rounded, with Awareness, Traffic or Conversions, and only while the deployment has the
 * capability. Either strategy sits on top of automatic bidding, so the Bidding control must say Automatic.
 */

const BIDDING_FIELD = 'redditConfig.bidding';

/** No target cost or cost cap: the default, and what a brief switch resets to. */
export function emptyRedditBidStrategyDraft(): RedditBidStrategyDraft {
  return { strategy: null, amount: null };
}

/** Whether a strategy is chosen, so the draft carries it and the picker stays shown. */
export function redditBidStrategyHeld(draft: RedditBidStrategyDraft): boolean {
  return draft.strategy !== null;
}

/**
 * Whether the picker is shown: offered (an explicit yes from `CampaignListResult.redditBidStrategiesEnabled`, Automatic
 * bidding, and an objective that takes a strategy), or a strategy is held, so it can be cleared rather than hidden.
 */
export function redditBidStrategyShown(input: RedditBidStrategyInput): boolean {
  if (redditBidStrategyHeld(input.draft)) return true;
  return input.enabled === true && input.baseStrategy === 'automatic' && REDDIT_BID_STRATEGY_OBJECTIVES.includes(input.objective);
}

/** Why the amount cannot be sent with `strategy`, or `null`. The bid is never rounded, as campaign-service never rounds it. */
export function redditBidStrategyAmountError(strategy: RedditBidStrategy, amount: number | null): string | null {
  const what = strategy === 'costCap' ? 'cost cap' : 'target cost';
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return `Enter a ${what} per result, or choose No target.`;
  if (amount <= 0) return `The ${what} must be greater than zero.`;
  if (amount > CAMPAIGN_BIDDING_MAX_BID) return `The ${what} can be at most ${CAMPAIGN_BIDDING_MAX_BID.toLocaleString('en-US')}.`;
  const scaled = Math.round(amount * CAMPAIGN_BIDDING_MICRO_SCALE);
  if (!Number.isSafeInteger(scaled) || scaled / CAMPAIGN_BIDDING_MICRO_SCALE !== amount) return 'Use at most six decimal places. The amount is never rounded.';
  return null;
}

/**
 * Why the held strategy holds Create, or `null` (none held, or one campaign-service would take). Held, never dropped: a
 * strategy the deployment has not confirmed, beside a manual bid, or with Video Views or Lead Generation blocks Create with
 * its fix.
 */
export function redditBidStrategyRefusal(input: RedditBidStrategyInput): string | null {
  const { strategy, amount } = input.draft;
  if (strategy === null) return null;
  if (input.enabled !== true) return 'Target cost and cost cap are not available on this deployment yet. Choose No target.';
  if (input.baseStrategy !== 'automatic') return 'Target cost and cost cap need Automatic bidding. Choose Automatic, or No target.';
  if (!REDDIT_BID_STRATEGY_OBJECTIVES.includes(input.objective)) {
    return 'Target cost and cost cap work with the Awareness, Traffic or Conversions objective. Choose one of those, or No target.';
  }
  return redditBidStrategyAmountError(strategy, amount);
}

/**
 * The Reddit `bidding` key to send: the strategy and its amount when one is held and sendable, otherwise the Bidding
 * control's own (`base`). A held one that is not sendable holds Create instead (`redditBidStrategyRefusal`).
 */
export function redditBiddingWithStrategy(base: { bidding?: CampaignBiddingConfig }, input: RedditBidStrategyInput): { bidding?: RedditBiddingConfig } {
  const { strategy, amount } = input.draft;
  if (strategy === null || amount === null || redditBidStrategyRefusal(input) !== null) return base;
  return { ...base, bidding: { strategy, bidAmount: amount } };
}

/**
 * The create route's check (`redditCreateConfigRefusal`): `targetCost` or `costCap` while this deployment cannot send
 * them is refused, never dropped, since the legacy creator ignores `bidding` and campaign-service refuses both while
 * `REDDIT_BID_STRATEGIES_ENABLED` is off. The amount and objective rules are campaign-service's own 400, which the BFF
 * shows (`CAMPAIGN_SERVICE_BIDDING_REFUSAL_PATTERN`).
 */
export function redditBidStrategyConfigRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  if (enabled || raw === null || typeof raw !== 'object') return null;
  const bidding: unknown = (raw as Record<string, unknown>)['bidding'];
  if (bidding === null || typeof bidding !== 'object') return null;
  const strategy: unknown = (bidding as Record<string, unknown>)['strategy'];
  if (!(REDDIT_BID_STRATEGIES as readonly unknown[]).includes(strategy)) return null;
  return { field: BIDDING_FIELD, message: 'target cost and cost cap are not enabled on this deployment; use automatic or manual bidding' };
}

/** The strategy a saved draft carries, or `undefined` when it carries none. An unknown strategy or amount reads as unset. */
export function redditBidStrategyFromDraft(value: unknown): RedditBidStrategyDraft | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const { strategy, amount } = value as Record<string, unknown>;
  return {
    strategy: (REDDIT_BID_STRATEGIES as readonly unknown[]).includes(strategy) ? (strategy as RedditBidStrategy) : null,
    amount: typeof amount === 'number' && Number.isFinite(amount) ? amount : null,
  };
}
