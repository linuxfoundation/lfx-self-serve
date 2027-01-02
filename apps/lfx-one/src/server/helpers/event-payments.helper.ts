// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_PAYMENT_METADATA_KEYS,
  EVENT_REFUND_PERCENTAGE_DEFAULT,
  EVENT_REFUND_WINDOW_DAYS_DEFAULT,
  MS_PER_DAY,
  STRIPE_THREE_DECIMAL_CURRENCIES,
  STRIPE_WHOLE_UNIT_REFUND_CURRENCIES,
  STRIPE_ZERO_DECIMAL_CURRENCIES,
} from '@lfx-one/shared/constants';
import {
  EventPaymentMetadata,
  EventPaymentsLedgerEntry,
  EventPaymentsReconciliationRow,
  EventRefundDecision,
  EventRefundRule,
} from '@lfx-one/shared/interfaces';

/** A major-unit price in the smallest unit of its currency; null when the currency is not supported, so nothing is charged. */
export function toMinorUnits(price: number, currency: string): number | null {
  const code = currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(code) || STRIPE_THREE_DECIMAL_CURRENCIES.includes(code) || !Number.isFinite(price) || price <= 0) {
    return null;
  }
  return STRIPE_ZERO_DECIMAL_CURRENCIES.includes(code) ? Math.round(price) : Math.round(price * 100);
}

/** The refund rule an event runs under: its own override where valid, the default otherwise. A malformed override never loosens the rule. */
export function resolveRefundRule(override?: Partial<EventRefundRule> | null): EventRefundRule {
  const windowDays =
    Number.isFinite(override?.windowDays) && (override?.windowDays as number) >= 0 ? (override?.windowDays as number) : EVENT_REFUND_WINDOW_DAYS_DEFAULT;
  const percentage =
    Number.isFinite(override?.percentage) && (override?.percentage as number) > 0 && (override?.percentage as number) <= 100
      ? (override?.percentage as number)
      : EVENT_REFUND_PERCENTAGE_DEFAULT;
  return { windowDays, percentage };
}

/**
 * Decides a refund request. Inside the window (fewer than `windowDays` days before the event starts, and during or after the event) it is refused;
 * outside it, `percentage` of the amount paid is refunded, rounded down to a whole minor unit so LFX never refunds more than the rule says.
 */
export function decideRefund(
  amountPaidMinor: number,
  eventStart: Date | string,
  rule: EventRefundRule,
  now: Date = new Date(),
  currency?: string
): EventRefundDecision {
  if (!Number.isInteger(amountPaidMinor) || amountPaidMinor <= 0) {
    return { allowed: false, reason: 'invalid_amount' };
  }

  const start = eventStart instanceof Date ? eventStart : new Date(eventStart);
  if (Number.isNaN(start.getTime())) {
    return { allowed: false, reason: 'invalid_event_date' };
  }

  const daysUntilEvent = (start.getTime() - now.getTime()) / MS_PER_DAY;
  if (daysUntilEvent < rule.windowDays) {
    return { allowed: false, reason: 'inside_window' };
  }

  // Stripe rejects an ISK or UGX refund that is not a whole number of currency units (a multiple of 100 API units), so round down to that step.
  const step = currency && STRIPE_WHOLE_UNIT_REFUND_CURRENCIES.includes(currency.toUpperCase()) ? 100 : 1;
  const amountMinor = Math.floor((amountPaidMinor * rule.percentage) / 100 / step) * step;
  if (amountMinor <= 0) {
    return { allowed: false, reason: 'invalid_amount' };
  }
  return { allowed: true, amountMinor, percentage: rule.percentage };
}

/**
 * One reconciliation row per currency for an event code and month (F18): card revenue, refunds, disputes (with the charge id), fees and net.
 * Net is revenue minus refunds, disputes and fees. A dispute that was won is reversed and drops out.
 */
export function buildReconciliationRows(eventCode: string, month: string, entries: EventPaymentsLedgerEntry[]): EventPaymentsReconciliationRow[] {
  const rows = new Map<string, EventPaymentsReconciliationRow>();

  for (const entry of entries) {
    const currency = entry.currency.toUpperCase();
    let row = rows.get(currency);
    if (!row) {
      row = { eventCode, month, currency, cardRevenueMinor: 0, refundsMinor: 0, disputes: [], disputesMinor: 0, feesMinor: 0, netMinor: 0 };
      rows.set(currency, row);
    }

    row.feesMinor += entry.feeMinor;
    switch (entry.type) {
      case 'charge':
        row.cardRevenueMinor += entry.amountMinor;
        break;
      case 'refund':
        row.refundsMinor += entry.amountMinor;
        break;
      case 'dispute':
        row.disputesMinor += entry.amountMinor;
        row.disputes.push({ chargeId: entry.chargeId, amountMinor: entry.amountMinor, status: entry.status ?? 'unknown' });
        break;
      case 'dispute_reversal':
        row.disputesMinor -= entry.amountMinor;
        // Signed, so the export still shows which charge a reinstatement belongs to.
        row.disputes.push({ chargeId: entry.chargeId, amountMinor: -entry.amountMinor, status: entry.status ?? 'unknown' });
        break;
    }
  }

  return [...rows.values()]
    .map((row) => ({ ...row, netMinor: row.cardRevenueMinor - row.refundsMinor - row.disputesMinor - row.feesMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Stripe metadata for a Checkout Session (D2). Values are strings; an empty one is left out. */
export function toStripeMetadata(metadata: EventPaymentMetadata): Record<string, string> {
  const keys = EVENT_PAYMENT_METADATA_KEYS;
  const pairs: [string, string][] = [
    [keys.eventCode, metadata.eventCode],
    [keys.cventEventId, metadata.cventEventId ?? ''],
    [keys.eventSlug, metadata.eventSlug],
    [keys.eventUid, metadata.eventUid ?? ''],
    [keys.registrationTypeId, metadata.registrationTypeId],
    [keys.lfid, metadata.lfid],
    [keys.registrationDraftId, metadata.registrationDraftId],
    [keys.registeredBy, metadata.registeredBy],
    [keys.holdUid, metadata.holdUid ?? ''],
  ];
  return Object.fromEntries(pairs.filter(([, value]) => value));
}

/** Reads the D2 fields back from Stripe metadata; null when a required one is missing, so a foreign session is never acted on. */
export function fromStripeMetadata(raw: Record<string, string> | null | undefined): EventPaymentMetadata | null {
  const keys = EVENT_PAYMENT_METADATA_KEYS;
  const eventCode = raw?.[keys.eventCode];
  const eventSlug = raw?.[keys.eventSlug];
  const registrationTypeId = raw?.[keys.registrationTypeId];
  const lfid = raw?.[keys.lfid];
  const registrationDraftId = raw?.[keys.registrationDraftId];
  if (!eventCode || !eventSlug || !registrationTypeId || !lfid || !registrationDraftId) {
    return null;
  }

  return {
    eventCode,
    eventSlug,
    registrationTypeId,
    lfid,
    registrationDraftId,
    eventUid: raw?.[keys.eventUid] || undefined,
    cventEventId: raw?.[keys.cventEventId] ?? '',
    registeredBy: raw?.[keys.registeredBy] ?? lfid,
    holdUid: raw?.[keys.holdUid] || undefined,
  };
}
