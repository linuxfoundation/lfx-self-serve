// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_BID_STRATEGY_CPA_BOUNDS,
  GOOGLE_BID_STRATEGY_LABELS,
  GOOGLE_BID_STRATEGY_ROAS_BOUNDS,
  GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE,
} from '../constants/campaign-google-bid-strategy.constants';
import type {
  CampaignServiceGoogleBidStrategy,
  GoogleBidStrategyChange,
  GoogleBidStrategyFieldError,
  GoogleBidStrategyName,
  GoogleBidStrategyUpdateRequest,
} from '../interfaces/campaign-optimize.interface';

// The rules of the Optimize bid strategy card (G27, #7572), shared by the card and the BFF. campaign-service (cs#957)
// is the authority: it applies the create path's strategy set for the campaign's channel and the same target bounds.

/** Whether `value` is one of campaign-service's strategy names. */
export function isGoogleBidStrategyName(value: unknown): value is GoogleBidStrategyName {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(GOOGLE_BID_STRATEGY_LABELS, value);
}

/** Which target a strategy carries: target CPA (`cpa`), target ROAS (`roas`) or none. */
export function googleBidStrategyTarget(strategy: string): 'cpa' | 'roas' | null {
  if (strategy === 'target-cpa' || strategy === 'maximize-conversions') return 'cpa';
  if (strategy === 'target-roas' || strategy === 'maximize-conversion-value') return 'roas';
  return null;
}

/** Whether the strategy's target must be given (`target-cpa`, `target-roas`) rather than being optional. */
export function googleBidStrategyTargetRequired(strategy: string): boolean {
  return strategy === 'target-cpa' || strategy === 'target-roas';
}

/** The bound check for one target, or `null` when it is in range. */
function targetRangeError(field: 'targetCpa' | 'targetRoas', value: number): GoogleBidStrategyFieldError | null {
  const bounds = field === 'targetCpa' ? GOOGLE_BID_STRATEGY_CPA_BOUNDS : GOOGLE_BID_STRATEGY_ROAS_BOUNDS;
  if (Number.isFinite(value) && value >= bounds.min && value <= bounds.max) return null;
  const name = field === 'targetCpa' ? 'Target CPA' : 'Target ROAS';
  const note = field === 'targetRoas' ? ' (a ratio: 4 means 400%)' : '';
  return { field, message: `${name} must be from ${bounds.min} to ${bounds.max}${note}.` };
}

/**
 * The first problem with a change, or `null`. `allowed` is the campaign's `allowed_strategies` from the read; the BFF
 * passes none (campaign-service checks the channel). A target on a strategy that does not carry it is refused, as
 * campaign-service refuses it, rather than silently dropped.
 */
export function googleBidStrategyChangeError(change: GoogleBidStrategyChange, allowed?: readonly string[]): GoogleBidStrategyFieldError | null {
  const { strategy, targetCpa, targetRoas } = change;
  if (!isGoogleBidStrategyName(strategy)) {
    return { field: 'strategy', message: 'Choose a bid strategy.' };
  }
  const label = GOOGLE_BID_STRATEGY_LABELS[strategy];
  if (allowed && !allowed.includes(strategy)) {
    return { field: 'strategy', message: `${label} is not available for this campaign type.` };
  }
  const target = googleBidStrategyTarget(strategy);
  if (targetCpa !== undefined && target !== 'cpa') {
    return { field: 'targetCpa', message: `${label} does not take a target CPA.` };
  }
  if (targetRoas !== undefined && target !== 'roas') {
    return { field: 'targetRoas', message: `${label} does not take a target ROAS.` };
  }
  if (target === null) {
    return null;
  }
  const field = target === 'cpa' ? 'targetCpa' : 'targetRoas';
  const value = target === 'cpa' ? targetCpa : targetRoas;
  if (value === undefined) {
    if (!googleBidStrategyTargetRequired(strategy)) return null;
    const noun = target === 'cpa' ? 'target CPA' : 'target ROAS';
    return { field, message: `Enter a ${noun}.` };
  }
  return targetRangeError(field, value);
}

/** A form's target text as a number: blank is `undefined`, anything unreadable is `NaN` (which the rules refuse). */
export function parseGoogleBidStrategyTarget(raw: string | null | undefined): number | undefined {
  const text = (raw ?? '').trim();
  return text === '' ? undefined : Number(text);
}

/** campaign-service's `update-google-bid-strategy` body for a valid change. */
export function googleBidStrategyRequestBody(change: Omit<GoogleBidStrategyUpdateRequest, 'briefId'>): {
  strategy: GoogleBidStrategyName;
  target_cpa?: number;
  target_roas?: number;
} {
  return {
    strategy: change.strategy,
    ...(change.targetCpa === undefined ? {} : { target_cpa: change.targetCpa }),
    ...(change.targetRoas === undefined ? {} : { target_roas: change.targetRoas }),
  };
}

/** A JSON target as a number: absent or null is `undefined`, any non-number is `NaN` (which the rules refuse). */
function readJsonTarget(value: unknown): number | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return typeof value === 'number' ? value : NaN;
}

/** The BFF's reading of a change body: the request, or the first field to refuse. */
export function readGoogleBidStrategyBody(raw: unknown): GoogleBidStrategyUpdateRequest | GoogleBidStrategyFieldError {
  const body = (raw ?? {}) as Record<string, unknown>;
  const briefId = typeof body['briefId'] === 'string' ? body['briefId'].trim() : '';
  if (!briefId) {
    return { field: 'briefId', message: 'briefId is required' };
  }
  const change: GoogleBidStrategyChange = {
    strategy: typeof body['strategy'] === 'string' ? body['strategy'] : '',
    targetCpa: readJsonTarget(body['targetCpa']),
    targetRoas: readJsonTarget(body['targetRoas']),
  };
  const error = googleBidStrategyChangeError(change);
  if (error) {
    return error;
  }
  return {
    briefId,
    strategy: change.strategy as GoogleBidStrategyName,
    ...(change.targetCpa === undefined ? {} : { targetCpa: change.targetCpa }),
    ...(change.targetRoas === undefined ? {} : { targetRoas: change.targetRoas }),
  };
}

/** The card's one-line summary of the current bidding, e.g. `Target CPA: 25`. */
export function describeGoogleBidStrategy(state: CampaignServiceGoogleBidStrategy): string {
  if (state.portfolio) {
    return 'Portfolio bid strategy (managed in Google Ads)';
  }
  if (!state.strategy) {
    return state.google_type ? `${state.google_type} (managed in Google Ads)` : 'Not reported by Google Ads';
  }
  const label = GOOGLE_BID_STRATEGY_LABELS[state.strategy];
  if (state.target_cpa !== undefined) return `${label}: ${state.target_cpa}`;
  if (state.target_roas !== undefined) return `${label}: ${state.target_roas}`;
  return label;
}

/**
 * Whether a row on Optimize offers the bid strategy card: a Google Ads campaign that exists on Google (it has a Google
 * campaign id), behind this app's flag. campaign-service decides the rest (adopted, removed, portfolio).
 */
export function googleBidStrategyOfferedFor(flagOn: boolean, platform: string | undefined, platformCampaignId: string | null | undefined): boolean {
  return flagOn && platform === 'google-ads' && !!platformCampaignId;
}

/**
 * The target text the change form shows for `strategy`: the campaign's current target of the kind that strategy carries,
 * or empty. Choosing a strategy refills the box this way, so a target ROAS is never carried over as a target CPA.
 */
export function googleBidStrategyTargetText(state: CampaignServiceGoogleBidStrategy | null, strategy: string | null): string {
  const kind = googleBidStrategyTarget(strategy ?? '');
  let value: number | undefined;
  if (kind === 'cpa') value = state?.target_cpa;
  if (kind === 'roas') value = state?.target_roas;
  return value === undefined ? '' : String(value);
}

/**
 * Whether a failed change may still have reached Google Ads, so the card must call it unconfirmed, never refused: no
 * answer at all (status 0, e.g. a lost connection), a 408 or 429 (a timeout or rate limit on the way, which may come
 * after the write was sent), any 5xx (the BFF's `GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE` 503, or a server failure nobody
 * explained), or that code on any status. Only another 4xx without the code is a definite refusal.
 */
export function googleBidStrategySaveUnconfirmed(status: number, body: unknown): boolean {
  const code = body !== null && typeof body === 'object' ? (body as { code?: unknown }).code : undefined;
  return status === 0 || status === 408 || status === 429 || status >= 500 || code === GOOGLE_BID_STRATEGY_UNCONFIRMED_CODE;
}
