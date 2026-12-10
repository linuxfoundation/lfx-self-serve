// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_PAYMENT_METADATA_KEYS, STRIPE_HANDLED_EVENT_TYPES } from '../constants/event-payments.constants';

/** What the client sends to start a checkout. No price: the server reads it (D1). */
export interface EventCheckoutRequest {
  registrationTypeId: string;
  registrationDraftId: string;
  /** Set only when the signed-in user registers someone else (#7006). Recorded as `registered_by`; not acted on yet. */
  onBehalfOf?: string;
}

export interface EventCheckoutResponse {
  /** The hosted Stripe Checkout page. The card is entered there, never on LFX. */
  url: string;
  sessionId: string;
}

/** Where a paid registration stands. `paid_pending_record` means the payment succeeded but the event service could not record it yet. */
export type EventPaymentRegistrationState = 'registered' | 'paid_pending_record';

export type StripeHandledEventType = (typeof STRIPE_HANDLED_EVENT_TYPES)[number];

export type EventPaymentMetadataKey = (typeof EVENT_PAYMENT_METADATA_KEYS)[keyof typeof EVENT_PAYMENT_METADATA_KEYS];

/** The fields the Checkout Session metadata carries (D2). */
export interface EventPaymentMetadata {
  eventCode: string;
  cventEventId: string;
  /** The public event slug. Always set: this repo has no event-service client yet, so the event_uid is not known here (see eventUid). */
  eventSlug: string;
  /** The event service uid; left out until an event-service client can resolve it. */
  eventUid?: string;
  registrationTypeId: string;
  lfid: string;
  registrationDraftId: string;
  registeredBy: string;
}

export interface EventRefundRule {
  windowDays: number;
  percentage: number;
}

export type EventRefundDecision =
  | { allowed: true; amountMinor: number; percentage: number }
  | { allowed: false; reason: 'inside_window' | 'invalid_amount' | 'invalid_event_date' };

/** One reconciliation row: an event code and a month, in minor units of one currency (F18). */
export interface EventPaymentsReconciliationRow {
  eventCode: string;
  month: string;
  currency: string;
  cardRevenueMinor: number;
  refundsMinor: number;
  disputes: EventPaymentsDispute[];
  disputesMinor: number;
  feesMinor: number;
  netMinor: number;
}

export interface EventPaymentsDispute {
  chargeId: string;
  amountMinor: number;
  status: string;
}

/** One balance transaction, reduced to what the reconciliation math needs. */
export interface EventPaymentsLedgerEntry {
  type: 'charge' | 'refund' | 'dispute' | 'dispute_reversal';
  currency: string;
  amountMinor: number;
  feeMinor: number;
  chargeId: string;
  status?: string;
}

export interface EventPaymentsReconciliationResponse {
  eventCode: string;
  month: string;
  rows: EventPaymentsReconciliationRow[];
}
