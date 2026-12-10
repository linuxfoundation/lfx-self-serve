// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * LaunchDarkly flag for Stripe checkout of paid event tickets (#7025, epic #6524). Server-evaluated, default off. Finance has not approved
 * Stripe for events, so everything behind this flag runs in Stripe test mode only. Remove the flag when payments go live.
 */
export const EVENT_PAYMENTS_STRIPE_FLAG = 'event-payments-stripe';

/** A secret key must start with this, or checkout refuses to start (D6). There is deliberately no switch that allows a live key. */
export const STRIPE_TEST_SECRET_KEY_PREFIX = 'sk_test_';

/** Default refund rule when an event has no override: no refunds inside this many days before the event, and this share refunded otherwise. */
export const EVENT_REFUND_WINDOW_DAYS_DEFAULT = 14;
export const EVENT_REFUND_PERCENTAGE_DEFAULT = 94;

/** Stripe metadata keys written on the Checkout Session and its PaymentIntent. Never an email, a name or an answer (D2). */
export const EVENT_PAYMENT_METADATA_KEYS = {
  eventCode: 'lfx_event_code',
  cventEventId: 'lfx_cvent_event_id',
  eventSlug: 'lfx_event_slug',
  eventUid: 'lfx_event_uid',
  registrationTypeId: 'lfx_registration_type_id',
  lfid: 'lfx_lfid',
  registrationDraftId: 'lfx_registration_draft_id',
  registeredBy: 'lfx_registered_by',
  /** The registration state, set on the PaymentIntent after the webhook ran: the ledger that keeps a paid registration from being lost. */
  registrationState: 'lfx_registration_state',
} as const;

/** Largest value Stripe accepts in one metadata value. */
export const STRIPE_METADATA_VALUE_MAX_LENGTH = 500;

/** Webhook events the payments webhook acts on. */
export const STRIPE_HANDLED_EVENT_TYPES = ['checkout.session.completed', 'charge.refunded', 'charge.dispute.created', 'charge.dispute.closed'] as const;

/** Largest webhook body read, in bytes. Stripe events are a few KB. */
export const STRIPE_WEBHOOK_MAX_BODY_BYTES = 262144;

/** Reconciliation month, `YYYY-MM`. */
export const EVENT_PAYMENTS_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
