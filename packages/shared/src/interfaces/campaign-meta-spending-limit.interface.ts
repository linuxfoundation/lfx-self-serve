// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * campaign-service `GET /projects/{project_id}/meta-ads/spending-limit` (`global_marketing_ops`;
 * lfx-v2-campaign-service#1036). Amounts are in whole units of `currency`. An account with no limit has neither
 * `spending_limit` nor `amount_remaining`.
 */
export interface CampaignServiceMetaSpendingLimit {
  account_id: string;
  currency: string;
  spending_limit?: number;
  amount_spent: number;
  amount_remaining?: number;
}

/** A Meta ad account's spending limit, as `GET /api/campaigns/meta/spending-limit` answers it (#7967). */
export interface MetaSpendingLimitResult {
  accountId: string;
  /** ISO 4217. */
  currency: string;
  /** What the account has spent towards its limit; without a limit, its total spend. */
  amountSpent: number;
  /** `null` when the account has no spending limit. */
  limit: { amount: number; remaining: number } | null;
}

/** How urgent the spending limit line is: nothing to do, little left, or reached (Meta has stopped the account). */
export type MetaSpendingLimitTone = 'info' | 'warning' | 'critical';

/** The spending limit line on Monitor's Meta panel. */
export interface MetaSpendingLimitView {
  tone: MetaSpendingLimitTone;
  text: string;
}
