// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { buildReconciliationRows, decideRefund, fromStripeMetadata, resolveRefundRule, toMinorUnits, toStripeMetadata } from './event-payments.helper';

const NOW = new Date('2027-03-01T00:00:00Z');
const rule = resolveRefundRule();

describe('refund rule', () => {
  it('defaults to 14 days and 94 percent, and ignores a malformed override', () => {
    expect(rule).toEqual({ windowDays: 14, percentage: 94 });
    expect(resolveRefundRule({ windowDays: -1, percentage: 150 })).toEqual({ windowDays: 14, percentage: 94 });
    expect(resolveRefundRule({ windowDays: 7, percentage: 80 })).toEqual({ windowDays: 7, percentage: 80 });
  });

  it('refuses inside the window, during and after the event', () => {
    expect(decideRefund(10000, '2027-03-10T00:00:00Z', rule, NOW)).toEqual({ allowed: false, reason: 'inside_window' });
    expect(decideRefund(10000, '2027-03-01T00:00:00Z', rule, NOW)).toEqual({ allowed: false, reason: 'inside_window' });
    expect(decideRefund(10000, '2027-02-20T00:00:00Z', rule, NOW)).toEqual({ allowed: false, reason: 'inside_window' });
  });

  it('refunds 94 percent, rounded down, outside the window', () => {
    expect(decideRefund(10000, '2027-04-01T00:00:00Z', rule, NOW)).toEqual({ allowed: true, amountMinor: 9400, percentage: 94 });
    expect(decideRefund(999, '2027-04-01T00:00:00Z', rule, NOW)).toEqual({ allowed: true, amountMinor: 939, percentage: 94 });
  });

  it('rounds an ISK refund down to a whole currency unit', () => {
    // 101 ISK is 10100 API units; 94% is 9494, which Stripe would reject.
    expect(decideRefund(10100, '2027-04-01T00:00:00Z', rule, NOW, 'ISK')).toEqual({ allowed: true, amountMinor: 9400, percentage: 94 });
    expect(decideRefund(10100, '2027-04-01T00:00:00Z', rule, NOW, 'USD')).toEqual({ allowed: true, amountMinor: 9494, percentage: 94 });
    expect(decideRefund(100, '2027-04-01T00:00:00Z', rule, NOW, 'ISK')).toEqual({ allowed: false, reason: 'invalid_amount' });
  });

  it('allows exactly at the window edge and refuses bad input', () => {
    expect(decideRefund(10000, '2027-03-15T00:00:00Z', rule, NOW).allowed).toBe(true);
    expect(decideRefund(0, '2027-04-01T00:00:00Z', rule, NOW)).toEqual({ allowed: false, reason: 'invalid_amount' });
    expect(decideRefund(10000, 'not a date', rule, NOW)).toEqual({ allowed: false, reason: 'invalid_event_date' });
  });
});

describe('reconciliation math', () => {
  it('nets revenue minus refunds, disputes and fees per currency', () => {
    const rows = buildReconciliationRows('EVT1', '2027-03', [
      { type: 'charge', currency: 'usd', amountMinor: 50000, feeMinor: 1500, chargeId: 'ch_1' },
      { type: 'charge', currency: 'usd', amountMinor: 50000, feeMinor: 1500, chargeId: 'ch_2' },
      { type: 'refund', currency: 'usd', amountMinor: 47000, feeMinor: 0, chargeId: 'ch_1' },
      { type: 'dispute', currency: 'usd', amountMinor: 50000, feeMinor: 1500, chargeId: 'ch_2', status: 'lost' },
      { type: 'charge', currency: 'eur', amountMinor: 20000, feeMinor: 600, chargeId: 'ch_3' },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ currency: 'EUR', cardRevenueMinor: 20000, feesMinor: 600, netMinor: 19400 });
    expect(rows[1]).toMatchObject({
      eventCode: 'EVT1',
      month: '2027-03',
      currency: 'USD',
      cardRevenueMinor: 100000,
      refundsMinor: 47000,
      disputesMinor: 50000,
      feesMinor: 4500,
      netMinor: -1500,
      disputes: [{ chargeId: 'ch_2', amountMinor: 50000, status: 'lost' }],
    });
  });

  it('a won dispute nets to zero', () => {
    const [row] = buildReconciliationRows('EVT1', '2027-03', [
      { type: 'charge', currency: 'usd', amountMinor: 10000, feeMinor: 300, chargeId: 'ch_1' },
      { type: 'dispute', currency: 'usd', amountMinor: 10000, feeMinor: 1500, chargeId: 'ch_1', status: 'won' },
      { type: 'dispute_reversal', currency: 'usd', amountMinor: 10000, feeMinor: 0, chargeId: 'ch_1' },
    ]);
    expect(row).toMatchObject({ disputesMinor: 0, feesMinor: 1800, netMinor: 8200 });
  });

  it('keeps a reinstatement visible, signed, in the dispute list', () => {
    const [row] = buildReconciliationRows('EVT1', '2027-04', [
      { type: 'dispute_reversal', currency: 'usd', amountMinor: 50000, feeMinor: 0, chargeId: 'ch_1', status: 'won' },
    ]);
    expect(row).toMatchObject({ disputesMinor: -50000, disputes: [{ chargeId: 'ch_1', amountMinor: -50000, status: 'won' }] });
  });

  it('returns no rows for no activity', () => {
    expect(buildReconciliationRows('EVT1', '2027-03', [])).toEqual([]);
  });
});

describe('stripe metadata', () => {
  const metadata = {
    eventCode: 'EVT1',
    eventSlug: 'evt-2027',
    cventEventId: 'cv-1',
    registrationTypeId: 'rt-1',
    lfid: 'jdoe',
    registrationDraftId: 'draft-12345678',
    registeredBy: 'jdoe',
  };

  it('round-trips and carries no email or name', () => {
    const stripe = toStripeMetadata(metadata);
    expect(Object.keys(stripe).every((key) => key.startsWith('lfx_'))).toBe(true);
    expect(fromStripeMetadata(stripe)).toEqual({ ...metadata, eventUid: undefined });
  });

  it('refuses a foreign or partial session', () => {
    expect(fromStripeMetadata({})).toBeNull();
    expect(fromStripeMetadata(null)).toBeNull();
    expect(fromStripeMetadata({ lfx_event_code: 'EVT1' })).toBeNull();
  });
});

describe('toMinorUnits', () => {
  it.each([
    ['USD', 250, 25000],
    ['eur', 19.99, 1999],
    ['JPY', 5000, 5000],
    ['KRW', 100000, 100000],
    ['UGX', 50000, 5000000],
  ])('%s %s -> %s', (currency, price, expected) => {
    expect(toMinorUnits(price, currency)).toBe(expected);
  });

  it.each([
    ['KWD', 10],
    ['USD', 0],
    ['USD', -5],
    ['US', 10],
    ['USD', Number.NaN],
  ])('refuses %s %s', (currency, price) => {
    expect(toMinorUnits(price, currency)).toBeNull();
  });
});
