// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_SPENDING_LIMIT_ACCESS_ERRORS,
  META_SPENDING_LIMIT_LOW_SHARE,
  META_SPENDING_LIMIT_READ_FAILED_MESSAGE,
} from '../constants/campaign-meta-spending-limit.constants';
import type { MetaSpendingLimitResult, MetaSpendingLimitView } from '../interfaces/campaign-meta-spending-limit.interface';

const CURRENCY_CODE = /^[A-Z]{3}$/;

function isAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * campaign-service's spending limit read, camel-cased, or `null` when it is unreadable. A limit without what is left of
 * it (or the reverse) is unreadable too: reading either as "no limit" would hide an account about to stop.
 */
export function metaSpendingLimitFromPayload(payload: unknown): MetaSpendingLimitResult | null {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const body = payload as Record<string, unknown>;
  const { account_id: accountId, currency, amount_spent: amountSpent } = body;
  const amount = body['spending_limit'] ?? null;
  const remaining = body['amount_remaining'] ?? null;
  if (typeof accountId !== 'string' || accountId === '' || typeof currency !== 'string' || !CURRENCY_CODE.test(currency) || !isAmount(amountSpent)) return null;
  if (amount === null && remaining === null) return { accountId, currency, amountSpent, limit: null };
  if (!isAmount(amount) || amount === 0 || !isAmount(remaining)) return null;
  return { accountId, currency, amountSpent, limit: { amount, remaining } };
}

/** The spending limit line: what is spent and left, with a warning when little is left or the limit is reached. */
export function metaSpendingLimitView(result: MetaSpendingLimitResult): MetaSpendingLimitView {
  const account = `Meta ad account ${result.accountId}`;
  if (result.limit === null) return { tone: 'info', text: `${account} has no spending limit.` };
  const { amount, remaining } = result.limit;
  const formatter = new Intl.NumberFormat('en-US', { style: 'currency', currency: result.currency });
  const money = (value: number): string => formatter.format(value);
  if (remaining === 0) {
    return {
      tone: 'critical',
      text: `${account} has reached its spending limit of ${money(amount)}, so Meta stops every campaign on it. Raise or reset the limit in Meta Ads Manager.`,
    };
  }
  const line = `${account} has spent ${money(result.amountSpent)} of its ${money(amount)} spending limit, with ${money(remaining)} left.`;
  if (remaining / amount > META_SPENDING_LIMIT_LOW_SHARE) return { tone: 'info', text: line };
  return { tone: 'warning', text: `${line} At the limit, Meta stops every campaign on the account. Raise it in Meta Ads Manager.` };
}

/**
 * The line for a read that failed with this HTTP status (0 when there was none) and response code. `null`, so nothing
 * shows, for a refusal the viewer can do nothing about: no `global_marketing_ops` (403), no usable Meta connection (400),
 * or not served (404). Also when that access could not be checked: the viewer may be one the line is not for. Any other
 * failure, a timeout (408) or rate limit (429) included, says the limit could not be read.
 */
export function metaSpendingLimitFailureView(status: number, code: unknown): MetaSpendingLimitView | null {
  const refused = status === 400 || status === 403 || status === 404;
  return refused || code === META_SPENDING_LIMIT_ACCESS_ERRORS.unavailable.code ? null : { tone: 'info', text: META_SPENDING_LIMIT_READ_FAILED_MESSAGE };
}
