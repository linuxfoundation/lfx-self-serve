// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** What the client sends to start a checkout. No price: the server reads it (D1). */
export interface EventCheckoutRequest {
  registrationTypeId: string;
  registrationDraftId: string;
  /** Reserved for registering someone else (#7006). Refused with a 400 until that lands; never recorded. */
  onBehalfOf?: string;
}

export interface EventCheckoutResponse {
  /** The hosted Stripe Checkout page. The card is entered there, never on LFX. */
  url: string;
  sessionId: string;
}

/** Where a paid registration stands. `paid_pending_record` means the payment succeeded but the event service could not record it yet. */
export type EventPaymentRegistrationState = 'registered' | 'paid_pending_record' | 'refunded' | 'duplicate_payment';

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

/**
 * The one thing the webhook needs to record a paid registration. `register` MUST be idempotent on `idempotencyKey` (derived from the PaymentIntent): a redelivery
 * or a failed state write runs it again, and two concurrent deliveries can both reach it.
 *
 * A payment reference is what the event service cannot accept yet (F17).
 */
export interface PaidRegistrationRegistrar {
  register(
    metadata: EventPaymentMetadata,
    payment: { sessionId: string; paymentIntentId: string; idempotencyKey: string }
  ): Promise<{ ok: true } | { ok: false; reason: string }>;
}

/** The slice of the Stripe SDK this service uses, so specs stand in without the network. */
export interface StripeClientLike {
  checkout: {
    sessions: { create(params: Record<string, unknown>, options?: Record<string, unknown>): Promise<{ id: string; url: string | null }> };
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
