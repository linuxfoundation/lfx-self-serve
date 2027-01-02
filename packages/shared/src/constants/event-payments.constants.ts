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
  /** The submission the event service holds for this checkout. */
  holdUid: 'lfx_hold_uid',
  /** Set once registered, so finance can reconcile from Stripe. Never a name, an email or a confirmation number. */
  registrationUid: 'lfx_registration_uid',
  cventAttendeeId: 'lfx_cvent_attendee_id',
} as const;

/** Set on the refunds this flow issues for a cancellation: only a settled refund carrying it frees the draft; unrelated partial adjustments do not. */
export const EVENT_PAYMENT_CANCELLATION_REFUND_KEY = 'lfx_cancellation_refund';

/** Largest value Stripe accepts in one metadata value. */
export const STRIPE_METADATA_VALUE_MAX_LENGTH = 500;

/** How long a Checkout Session stays payable. Stripe's minimum is 30 minutes; the event service holds the submission for an hour. */
export const EVENT_CHECKOUT_SESSION_SECONDS = 31 * 60;

/** A Checkout Session id as Stripe writes it in the success URL. */
export const EVENT_PAYMENTS_SESSION_ID_PATTERN = /^cs_[A-Za-z0-9_]{1,200}$/;

/** Largest webhook body read, in bytes. Stripe events are a few KB. */
export const STRIPE_WEBHOOK_MAX_BODY_BYTES = 262144;

/** Reconciliation month, `YYYY-MM`. */
export const EVENT_PAYMENTS_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The service name stamped on payment errors and logs. */
export const STRIPE_PAYMENTS_SERVICE = 'stripe_payments';

/** Largest number of PaymentIntents one reconciliation reads; above it the export is refused rather than returned incomplete. */
export const EVENT_PAYMENTS_RECONCILIATION_MAX_RECORDS = 5000;

/** Records read per Stripe list call during reconciliation; one more than this is read so an overflow is refused instead of silently truncated. */
export const EVENT_PAYMENTS_LIST_PAGE_LIMIT = 100;

export const EVENT_PAYMENTS_EVENT_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const EVENT_PAYMENTS_DRAFT_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
export const EVENT_PAYMENTS_REGISTRATION_TYPE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export const MS_PER_DAY = 86_400_000;

/**
 * ISO 4217 currencies Stripe counts in whole units: `unit_amount` is the price itself, not price x 100. Stripe's special cases (UGX, ISK and others)
 * are zero-decimal in practice but still take the amount x 100 in the API, so they are deliberately not listed.
 */
export const STRIPE_ZERO_DECIMAL_CURRENCIES: readonly string[] = [
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
];
/** Currencies whose API amounts are x100 for backward compatibility and whose refunds must be a multiple of 100 API units (whole currency units). */
export const STRIPE_WHOLE_UNIT_REFUND_CURRENCIES: readonly string[] = ['ISK', 'UGX'];
/** Three-decimal currencies are not supported: refusing them is safer than charging a tenth of the price. */
export const STRIPE_THREE_DECIMAL_CURRENCIES: readonly string[] = ['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND'];
/** Ledger states of a payment that no longer holds its registration draft (a refunded or duplicate payment). */
export const EVENT_PAYMENTS_RELEASED_STATES: readonly string[] = ['refunded', 'duplicate_payment'];

/** What the return page says when a paid checkout did not end in a registration (#8131). */
export const EVENT_REGISTER_PAYMENT_REFUNDED_MESSAGE = 'We could not complete your registration, so your payment is being refunded in full.';
export const EVENT_REGISTER_PAYMENT_ATTENTION_MESSAGE =
  'We received your payment but could not finish your registration. Our team has been notified; please do not pay again.';
export const EVENT_REGISTER_PAYMENT_UNCONFIRMED_MESSAGE =
  'We received your payment and are still confirming your registration. You will get a confirmation email; please do not pay again.';
