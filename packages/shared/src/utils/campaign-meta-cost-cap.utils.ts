// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_COST_CAP_MAX } from '../constants/campaign.constants';
import type { MetaConfigRefusal } from '../interfaces/campaign.interface';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';

/**
 * The average cost per result a Meta campaign aims for (#7989), as campaign-service's `CheckCostCap` has it
 * (lfx-v2-campaign-service#1038).
 */

/** A typed amount: digits, then at most two decimals. `Number` alone would read `1e3` as 1000. */
const COST_CAP_TEXT_PATTERN = /^\d+(\.\d{1,2})?$/;

/** The goal as typed: none when blank, and `NaN`, which the rule refuses, when not plain decimal text. */
export function metaCostCapFromText(typed: string): number | undefined {
  const text = typed.trim();
  if (text === '') return undefined;
  return COST_CAP_TEXT_PATTERN.test(text) ? Number(text) : Number.NaN;
}

/**
 * Why `value` cannot be sent as `metaConfig.costCap` beside the rest of `meta`, or `null`: the amount, another way to bid, an ad
 * schedule, the objective, then the budget it must be below. A budget of zero or less is not compared: it is refused on its own.
 */
export function metaCostCapRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.costCap', message });
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return refuse('The cost per result goal must be an amount above 0, with at most two decimals.');
  }
  if (value > META_COST_CAP_MAX) return refuse('The cost per result goal must be at most 1,000,000.');
  if (Math.round(value * 100) / 100 !== value) return refuse("The cost per result goal can't be finer than a cent.");
  const rules: readonly [boolean, string][] = [
    [metaConfigRecord(meta['bidding'])?.['strategy'] === 'manual', 'manual bidding'],
    [meta['valueBidding'] !== undefined && meta['valueBidding'] !== null, 'the purchase value switch'],
    [meta['adSchedule'] !== undefined && meta['adSchedule'] !== null, 'an ad schedule'],
  ];
  const conflict = rules.find(([isHeld]) => isHeld);
  if (conflict) return refuse(`A cost per result goal can't be used with ${conflict[1]}. Remove one of the two.`);
  if (typeof meta['objective'] === 'string' && meta['objective'].trim().toLowerCase() === 'awareness') {
    return refuse("A cost per result goal can't be used with the Awareness objective. Change the objective, or clear the goal.");
  }
  const budget = meta['budgetUsd'];
  if (typeof budget === 'number' && budget > 0 && value >= budget) {
    return refuse('The cost per result goal must be below the budget, which could otherwise pay for one result at most.');
  }
  return null;
}
