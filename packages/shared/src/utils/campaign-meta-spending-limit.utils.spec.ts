// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_SPENDING_LIMIT_ACCESS_ERRORS, META_SPENDING_LIMIT_READ_FAILED_MESSAGE } from '../constants/campaign-meta-spending-limit.constants';
import { metaSpendingLimitFailureView, metaSpendingLimitFromPayload, metaSpendingLimitView } from './campaign-meta-spending-limit.utils';

const PAYLOAD = { account_id: 'act_1', currency: 'USD', spending_limit: 50000, amount_spent: 41250.5, amount_remaining: 8749.5 };

describe('metaSpendingLimitFromPayload', () => {
  it('reads an account with a limit, and one without', () => {
    expect(metaSpendingLimitFromPayload(PAYLOAD)).toEqual({
      accountId: 'act_1',
      currency: 'USD',
      amountSpent: 41250.5,
      limit: { amount: 50000, remaining: 8749.5 },
    });
    expect(metaSpendingLimitFromPayload({ account_id: 'act_1', currency: 'USD', amount_spent: 12 })).toEqual({
      accountId: 'act_1',
      currency: 'USD',
      amountSpent: 12,
      limit: null,
    });
  });

  it.each([
    ['no answer', null],
    ['a list', []],
    ['no account', { ...PAYLOAD, account_id: '' }],
    ['a currency that is not a code', { ...PAYLOAD, currency: 'usd' }],
    ['no spend', { ...PAYLOAD, amount_spent: undefined }],
    ['a negative spend', { ...PAYLOAD, amount_spent: -1 }],
    ['a limit without what is left', { ...PAYLOAD, amount_remaining: undefined }],
    ['what is left without a limit', { ...PAYLOAD, spending_limit: undefined }],
    ['a zero limit', { ...PAYLOAD, spending_limit: 0 }],
  ])('refuses %s', (_label, payload) => {
    expect(metaSpendingLimitFromPayload(payload)).toBeNull();
  });
});

describe('metaSpendingLimitView', () => {
  const view = (amount: number, remaining: number, currency = 'USD') =>
    metaSpendingLimitView({ accountId: 'act_1', currency, amountSpent: amount - remaining, limit: { amount, remaining } });

  it('says what is spent and left, in the currency of the account', () => {
    expect(view(50000, 8749.5)).toEqual({
      tone: 'info',
      text: 'Meta ad account act_1 has spent $41,250.50 of its $50,000.00 spending limit, with $8,749.50 left.',
    });
    expect(view(1000, 500, 'EUR').text).toContain('€500.00 left');
  });

  it('warns from a tenth of the limit left, and says so when it is reached', () => {
    expect(view(1000, 100.01).tone).toBe('info');
    expect(view(1000, 100)).toMatchObject({ tone: 'warning', text: expect.stringContaining('Meta stops every campaign') });
    expect(view(1000, 0)).toMatchObject({ tone: 'critical', text: expect.stringContaining('has reached its spending limit of $1,000.00') });
  });

  it('says an account has no limit', () => {
    expect(metaSpendingLimitView({ accountId: 'act_1', currency: 'USD', amountSpent: 12, limit: null })).toEqual({
      tone: 'info',
      text: 'Meta ad account act_1 has no spending limit.',
    });
  });
});

describe('metaSpendingLimitFailureView', () => {
  it('shows nothing for a refusal or access that could not be checked, and says so for a read that failed', () => {
    expect([400, 403, 404].map((status) => metaSpendingLimitFailureView(status, undefined))).toEqual([null, null, null]);
    expect(metaSpendingLimitFailureView(503, META_SPENDING_LIMIT_ACCESS_ERRORS.unavailable.code)).toBeNull();
    expect([0, 408, 429, 502, 503].map((status) => metaSpendingLimitFailureView(status, 'OTHER')?.text)).toEqual(
      Array(5).fill(META_SPENDING_LIMIT_READ_FAILED_MESSAGE)
    );
  });
});
