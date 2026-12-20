// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_BIDDING_MAX_BID,
  CAMPAIGN_BIDDING_MICRO_SCALE,
  CAMPAIGN_BIDDING_RULES,
  REDDIT_BID_STRATEGIES,
  REDDIT_BID_STRATEGY_OBJECTIVES,
  REDDIT_MANUAL_BID_KINDS,
  REDDIT_MANUAL_BID_LIMIT_TEXT,
  REDDIT_MANUAL_CPM_MAX_BID,
  REDDIT_MANUAL_CPM_MIN_BID,
} from '../constants/campaign.constants';
import type {
  CampaignBiddingConfig,
  CampaignBiddingContext,
  CampaignBiddingControlView,
  RedditBidStrategy,
  RedditBidStrategyDraft,
  RedditBidStrategyInput,
  RedditBiddingConfig,
  RedditConfigRefusal,
  RedditManualBidInput,
  RedditManualBidType,
} from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';
import { goTrimSpace } from './campaign-linkedin.utils';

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

// === Manual CPM and CPV15 bids with per-ad-group budgets (#7562, lfx-v2-campaign-service#943) ===

/**
 * The bid type a Reddit manual bid is in, or `null` when the create cannot carry one (`reddit.ManualBidSupported`): CPC
 * on Traffic whatever the budgets; with per-ad-group budgets (`adGroupBudgets`, campaign budget optimization off) also
 * CPM on Awareness and CPV15 on Video Views with the 15-second goal, since Reddit's MANUAL_BIDDING is an ad-group
 * strategy. Read as campaign-service reads it: no objective is Conversions, the objective is matched exactly, and the
 * video goal trimmed and upper-cased.
 */
export function redditManualBidType(objective: string, videoGoal: string, adGroupBudgets: boolean): RedditManualBidType | null {
  const effective = objective === '' ? CAMPAIGN_BIDDING_RULES['reddit-ads'].defaultObjective : objective;
  if (effective === 'traffic') return 'CPC';
  if (!adGroupBudgets) return null;
  if (effective === 'awareness') return 'CPM';
  if (effective === 'video_views' && goTrimSpace(videoGoal).toUpperCase() === 'VIDEO_VIEW_15S') return 'CPV15';
  return null;
}

/**
 * The Reddit Bidding control's context. While manual CPM and CPV bids are offered (an explicit yes from
 * `CampaignListResult.redditManualCpmCpvEnabled`), a CPM or CPV15 bid carries its kind, and a create that can carry no
 * manual bid says what it needs. Otherwise, and for a max CPC on Traffic, the objective alone, so the max CPC rule stands.
 */
export function redditManualBidContext(input: RedditManualBidInput): CampaignBiddingContext {
  const { objective } = input;
  if (input.enabled !== true) return { objective };
  const type = redditManualBidType(objective, input.videoGoal ?? '', input.adGroupBudgets);
  if (type === 'CPC') return { objective };
  if (type !== null) return { objective, manualBid: REDDIT_MANUAL_BID_KINDS[type] };
  return { objective, manualRefusal: redditManualBidUnavailable(input) };
}

/** Why the create takes no manual bid while CPM and CPV bids are offered, naming what is missing. */
function redditManualBidUnavailable(input: RedditManualBidInput): string {
  const fifteenSecond = input.videoGoal === 'VIDEO_VIEW_15S';
  if (input.objective === 'awareness' || (input.objective === 'video_views' && fifteenSecond)) {
    return 'A manual bid on this objective needs per-ad-group budgets. Turn them on, or choose Automatic.';
  }
  if (input.objective === 'video_views') {
    return input.adGroupBudgets
      ? 'A manual bid on Video Views needs the 15-second view goal. Choose it, or choose Automatic.'
      : 'A manual bid on Video Views needs the 15-second view goal and per-ad-group budgets. Choose them, or choose Automatic.';
  }
  return 'Manual bidding on Reddit needs the Traffic objective, or, with per-ad-group budgets, Awareness or Video Views with the 15-second goal. Choose one, or use Automatic.';
}

/** The Reddit Bidding control's view: a CPM or CPV15 bid's own wording, or, while those are offered, the wider limits line. */
export function redditBiddingView(view: CampaignBiddingControlView, context: CampaignBiddingContext, enabled: boolean | null): CampaignBiddingControlView {
  const kind = context.manualBid;
  if (kind) {
    return { ...view, manualLabel: kind.manualLabel, amountLabel: kind.amountLabel, manualDescription: kind.manualDescription, limitText: kind.limitText };
  }
  return enabled === true ? { ...view, limitText: REDDIT_MANUAL_BID_LIMIT_TEXT } : view;
}

/** Whether `amount` passes campaign-service's own bid checks (`resolveBidding`), which run before the bid type's. */
function sendableManualAmount(amount: unknown): amount is number {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > CAMPAIGN_BIDDING_MAX_BID) return false;
  const scaled = Math.round(amount * CAMPAIGN_BIDDING_MICRO_SCALE);
  return Number.isSafeInteger(scaled) && scaled / CAMPAIGN_BIDDING_MICRO_SCALE === amount;
}

/**
 * `config`'s keys in the order campaign-service decodes them: it re-encodes the stored config with Go's `json.Marshal`
 * (`marshalAny`), which sorts map keys by their bytes, so a later spelling of the same field wins in that order, not in
 * the order the request sent them. Code point order is UTF-8 byte order.
 */
function goKeyOrder(config: Record<string, unknown>): string[] {
  const points = (key: string): number[] => Array.from(key, (char) => char.codePointAt(0) ?? 0);
  return Object.keys(config).sort((a, b) => {
    const [x, y] = [points(a), points(b)];
    for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
    return x.length - y.length;
  });
}

/** The text `encoding/json` decodes into a Go string field: the last case-insensitive match holding text, else `''`. */
function goStringField(config: Record<string, unknown>, name: string): string {
  let value = '';
  for (const key of goKeyOrder(config)) if (foldKey(key) === foldKey(name) && typeof config[key] === 'string') value = config[key] as string;
  return value;
}

/** Whether `encoding/json` leaves a Go pointer field set: the last case-insensitive match is anything but `null`. */
function goPointerSet(config: Record<string, unknown>, name: string): boolean {
  let set = false;
  for (const key of goKeyOrder(config)) if (foldKey(key) === foldKey(name)) set = config[key] !== null && config[key] !== undefined;
  return set;
}

/**
 * The fields `encoding/json` leaves in a Go pointer-to-struct field, keyed by folded name, or `null` when it stays nil:
 * every case-insensitive match in turn, a `null` clearing it and an object decoding its own keys over what is there.
 */
function goStructField(config: Record<string, unknown>, name: string): Record<string, unknown> | null {
  let fields: Record<string, unknown> | null = null;
  for (const key of goKeyOrder(config)) {
    if (foldKey(key) !== foldKey(name)) continue;
    const entry = config[key];
    if (entry === null) fields = null;
    else if (typeof entry === 'object' && !Array.isArray(entry)) {
      const object = entry as Record<string, unknown>;
      fields ??= {};
      for (const inner of goKeyOrder(object)) fields[foldKey(inner)] = object[inner];
    }
  }
  return fields;
}

/**
 * The create route's check of a manual bid's bid type (`redditBidPlan`, cs#943), or `null`. Only a `manual` bid whose
 * amount passes campaign-service's own amount checks (those are its 400) and that is not a max CPC on Traffic: refused
 * while this deployment cannot send a CPM or CPV15 bid (`enabled`), with campaign-service's own CPC-only sentence; then
 * without `adGroupBudgets`, on VIDEO_VIEW_6S or any other objective; then a CPM bid outside 3.50 to 100. Every field,
 * `bidding`'s own included, is read as campaign-service decodes it: any letter case, the last spelling in Go's key order.
 */
export function redditManualBidConfigRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const config = raw as Record<string, unknown>;
  const bidding = goStructField(config, 'bidding');
  if (bidding === null) return null;
  const strategy = bidding[foldKey('strategy')];
  const bidAmount = bidding[foldKey('bidAmount')];
  if (strategy !== 'manual' || !sendableManualAmount(bidAmount)) return null;
  const objective = goStringField(config, 'objective');
  if (redditManualBidType(objective, '', false) === 'CPC') return null;
  if (!enabled) {
    return {
      field: BIDDING_FIELD,
      message: 'manual bidding sets a cost-per-click bid, which needs objective "traffic"; use automatic bidding for this objective',
    };
  }
  const type = redditManualBidType(objective, goStringField(config, 'videoGoal'), goPointerSet(config, 'adGroupBudgets'));
  if (type === null) {
    return {
      field: BIDDING_FIELD,
      message:
        'manual bidding needs objective "traffic" (cost per click), or, with adGroupBudgets, objective "awareness" (cost per thousand impressions) or "video_views" with videoGoal VIDEO_VIEW_15S (cost per 15-second view); use automatic bidding for this objective',
    };
  }
  if (type === 'CPM' && (bidAmount < REDDIT_MANUAL_CPM_MIN_BID || bidAmount > REDDIT_MANUAL_CPM_MAX_BID)) {
    return {
      field: BIDDING_FIELD,
      message: 'a manual cost-per-thousand-impressions bid must be between 3.50 and 100 in the account currency (Reddit documents $3.50 to $100)',
    };
  }
  return null;
}
