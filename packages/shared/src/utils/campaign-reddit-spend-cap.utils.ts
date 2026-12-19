// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { REDDIT_MAX_BUDGET_USD, REDDIT_MICROS_PER_UNIT, REDDIT_SPEND_CAP_FIELD } from '../constants/campaign.constants';
import type { RedditConfigRefusal } from '../interfaces/campaign.interface';
import { foldKey } from './campaign-linkedin-config.utils';

/**
 * The Reddit campaign spend cap at create (cs#902): `redditConfig.spendCap`, in the ad account's currency. Held to
 * campaign-service's `checkRedditSpendCap` and `SpendCapMicros`: a number above zero, at most 1e9, and a whole number of
 * micro-units (refused, never rounded). It goes with or without per-ad-group budgets.
 */

const KEY = 'spendCap';

/** Why a spend cap amount is refused, or `null`. */
export function redditSpendCapAmountRefusal(amount: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0 || amount > REDDIT_MAX_BUDGET_USD) {
    return `The spend cap must be more than 0 and at most ${REDDIT_MAX_BUDGET_USD.toLocaleString('en-US')}.`;
  }
  const micros = Math.round(amount * REDDIT_MICROS_PER_UNIT);
  if (micros < 1 || micros / REDDIT_MICROS_PER_UNIT !== amount) return 'The spend cap can have at most 6 decimal places.';
  return null;
}

/**
 * Why the create route refuses `raw`'s spend cap, or `null`: a case variant of the key, whatever the flag; a value that is
 * not a number (`null` included); the field while this deployment cannot send it (`enabled`), refused, never dropped;
 * then the amount ({@link redditSpendCapAmountRefusal}). Absent, nothing is checked.
 */
export function redditSpendCapRefusal(raw: unknown, enabled: boolean): RedditConfigRefusal | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const config = raw as Record<string, unknown>;
  const field = REDDIT_SPEND_CAP_FIELD;
  if (Object.keys(config).some((other) => other !== KEY && foldKey(other) === foldKey(KEY))) {
    return { field, message: `Send the spend cap as "${KEY}", spelled exactly.` };
  }
  if (!(KEY in config) || config[KEY] === undefined) return null;
  const value = config[KEY];
  if (typeof value !== 'number') return { field, message: "Send the spend cap as a number in the ad account's currency, or omit it for no cap." };
  if (!enabled) return { field, message: 'A Reddit spend cap is not enabled on this deployment. Remove it and create again.' };
  const refusal = redditSpendCapAmountRefusal(value);
  return refusal === null ? null : { field, message: refusal };
}

// === The Implement tab's spend cap (cs#902) ===

/** The `redditConfig` key a create carries: only on an explicit yes and once a cap is set. */
export function redditSpendCapField(capUsd: number | null, enabled: boolean | null): { spendCap?: number } {
  return enabled === true && capUsd !== null ? { spendCap: capUsd } : {};
}

/** Why Create is held for the spend cap, or `null`: one held while this deployment cannot send it, else the amount's refusal. */
export function redditSpendCapDraftRefusal(capUsd: number | null, enabled: boolean | null): string | null {
  if (capUsd === null) return null;
  if (enabled !== true) return 'This draft holds a Reddit spend cap, which this deployment cannot send now. Remove it to create without a cap.';
  return redditSpendCapAmountRefusal(capUsd);
}

/** An amount box's text (the spend cap, an ad group's share) as the draft holds it: blank is none; anything else is read as a number (`NaN` if unreadable, which is refused). */
export function redditAmountFromInput(text: string): number | null {
  const trimmed = text.trim();
  return trimmed === '' ? null : Number(trimmed);
}

/** A stored draft's spend cap: a finite number, else `undefined` (no cap). */
export function redditSpendCapFromDraft(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
