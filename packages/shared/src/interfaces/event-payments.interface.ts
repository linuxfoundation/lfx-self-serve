// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { EventServiceAnswer, EventServiceContactDetails } from './event-service-registration.interface';

/** What the client sends to start a checkout. No price: the server reads it (D1). */
export interface EventCheckoutRequest {
  registrationTypeId: string;
  registrationDraftId: string;
  /** The submission the event service holds until the payment succeeds (#8131). */
  admissionItemId: string;
  formRevision: string;
  answers: EventServiceAnswer[];
  contact?: EventServiceContactDetails;
  attribution?: Record<string, string>;
  /** Reserved for registering someone else (#7006). Refused with a 400 until that lands; never recorded. */
  onBehalfOf?: string;
}

export interface EventCheckoutResponse {
  /** The hosted Stripe Checkout page. The card is entered there, never on LFX. */
  url: string;
  sessionId: string;
}

/**
 * Where a paid registration stands. `paid_pending_record` means the payment succeeded but the registration is not confirmed yet; `refund_pending`
 * that it was refused and its refund has not settled; `needs_attention` that an operator has to decide.
 */
export type EventPaymentRegistrationState = 'registered' | 'paid_pending_record' | 'refund_pending' | 'refunded' | 'duplicate_payment' | 'needs_attention';

/** What the return page is told about its checkout. */
export interface EventCheckoutStatusResponse {
  /** `refunding` is a refund that has not settled yet, and can still fail. */
  status: 'pending' | 'registered' | 'refunding' | 'refunded' | 'attention';
}

/** The fields the Checkout Session metadata carries (D2). */
export interface EventPaymentMetadata {
  eventCode: string;
  cventEventId?: string;
  /** The public event slug. */
  eventSlug: string;
  /** The event service uid. */
  eventUid?: string;
  /** The submission the event service holds for this checkout. */
  holdUid?: string;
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

/** A submission the event service holds, and the price it says to charge. */
export interface PaidRegistrationQuote {
  eventUid: string;
  holdUid: string;
  amountMinor: number;
  currency: string;
  ticketName: string;
}

/** What completing a payment came to. `refused` means nothing was or will be registered, so the payment is refunded. */
export interface PaidRegistrationResult {
  outcome: 'registered' | 'pending' | 'attention' | 'refused';
  reason?: string;
  registrationUid?: string;
  cventAttendeeId?: string;
}

/** The event service as the payment flow uses it (#8131). `register` is idempotent on the PaymentIntent. */
export interface PaidRegistrationRegistrar {
  prepare(req: unknown, slug: string, request: EventCheckoutRequest): Promise<PaidRegistrationQuote>;
  register(
    req: unknown,
    metadata: EventPaymentMetadata,
    payment: { paymentIntentId: string; amountMinor: number; currency: string }
  ): Promise<PaidRegistrationResult>;
  discard(req: unknown, holdUid: string): Promise<void>;
}

/** The slice of the Stripe SDK this service uses, so specs stand in without the network. */
export interface StripeClientLike {
  checkout: {
    sessions: {
      create(params: Record<string, unknown>, options?: Record<string, unknown>): Promise<{ id: string; url: string | null }>;
      retrieve(id: string): Promise<{ id: string; payment_intent: string | { id: string } | null; metadata: Record<string, string> | null }>;
    };
  };
  paymentIntents: {
    retrieve(id: string): Promise<{ id: string; metadata: Record<string, string> | null }>;
    update(id: string, params: { metadata: Record<string, string> }): Promise<unknown>;
    search(
      params: Record<string, unknown>
    ): AsyncIterable<StripePaymentIntentLike> & { autoPagingToArray(options: { limit: number }): Promise<StripePaymentIntentLike[]> };
  };
  refunds: {
    create(params: Record<string, unknown>, options?: Record<string, unknown>): Promise<{ id: string; status: string | null }>;
    list(params: Record<string, unknown>): { autoPagingToArray(options: { limit: number }): Promise<StripeRefundLike[]> };
  };
  disputes: {
    list(params: Record<string, unknown>): { autoPagingToArray(options: { limit: number }): Promise<StripeDisputeLike[]> };
  };
  webhooks: { constructEvent(payload: Buffer, header: string, secret: string): StripeEventLike };
}

export interface StripeEventLike {
  id: string;
  type: string;
  livemode?: boolean;
  data: { object: Record<string, unknown> };
}

export interface StripePaymentIntentLike {
  id: string;
  metadata: Record<string, string> | null;
  currency: string;
  latest_charge?: StripeChargeLike | string | null;
}

export interface StripeChargeLike {
  id: string;
  created: number;
  currency: string;
  amount_captured: number;
  amount_refunded?: number;
  disputed?: boolean;
  balance_transaction?: StripeBalanceTransactionLike | string | null;
}

/** A balance transaction: `amount` and `fee` are in `currency`, the account's settlement currency, which can differ from the charge's. */
export interface StripeBalanceTransactionLike {
  amount: number;
  fee: number;
  currency: string;
  created: number;
}

export interface StripeRefundLike {
  id: string;
  created: number;
  amount: number;
  currency: string;
  status: string | null;
  metadata?: Record<string, string> | null;
  balance_transaction?: StripeBalanceTransactionLike | string | null;
}

export interface StripeDisputeLike {
  id: string;
  created: number;
  amount: number;
  currency: string;
  status: string;
  charge: string | { id: string };
  balance_transactions?: StripeBalanceTransactionLike[];
}
