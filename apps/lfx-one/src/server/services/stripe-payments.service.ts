// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createHash } from 'node:crypto';

import {
  EVENT_PAYMENT_METADATA_KEYS,
  EVENT_PAYMENTS_MONTH_PATTERN,
  EVENT_PAYMENTS_STRIPE_FLAG,
  SHARE_KIT_SLUG_PATTERN,
  STRIPE_METADATA_VALUE_MAX_LENGTH,
  STRIPE_TEST_SECRET_KEY_PREFIX,
} from '@lfx-one/shared/constants';
import {
  EventCheckoutRequest,
  EventCheckoutResponse,
  EventPaymentMetadata,
  EventPaymentRegistrationState,
  EventPaymentsLedgerEntry,
  EventPaymentsReconciliationResponse,
  EventRefundDecision,
  EventRefundRule,
  RegistrationSetupReader,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';
import Stripe from 'stripe';

import { BaseApiError, InvalidRequestError, MicroserviceError, ResourceNotFoundError } from '../errors';
import { buildReconciliationRows, decideRefund, fromStripeMetadata, resolveRefundRule, toMinorUnits, toStripeMetadata } from '../helpers/event-payments.helper';
import { getEffectiveUsername } from '../utils/auth-helper';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { RegistrationSetupService } from './registration-setup.service';

/**
 * The one thing the webhook needs to record a paid registration. `register` MUST be idempotent on `idempotencyKey` (derived from the PaymentIntent): a redelivery
 * or a failed state write runs it again, and two concurrent deliveries can both reach it.
 *
 *  A payment reference is what the event service cannot accept yet (F17). */
export interface PaidRegistrationRegistrar {
  register(
    metadata: EventPaymentMetadata,
    payment: { sessionId: string; paymentIntentId: string; idempotencyKey: string }
  ): Promise<{ ok: true } | { ok: false; reason: string }>;
}

/**
 * Until the event service accepts a paid ticket with a payment reference (an upstream ask to the event service owners), nothing can be recorded there. Never calls it, so
 * every paid registration is parked as `paid_pending_record`.
 */
export class UnsupportedPaidRegistrar implements PaidRegistrationRegistrar {
  public async register(): Promise<{ ok: false; reason: string }> {
    return { ok: false, reason: 'event_service_does_not_accept_paid_tickets' };
  }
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

const STRIPE_SERVICE = 'stripe_payments';
/** Largest list read per reconciliation; an event's card payments for one month stay far below this. */
const RECONCILIATION_MAX_RECORDS = 5000;
const EVENT_CODE_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const DRAFT_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const REGISTRATION_TYPE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Stripe Checkout for paid event tickets, TEST MODE ONLY (#7025). The server alone decides the price; the card is entered on Stripe's hosted page
 * and never touches LFX. Stripe is the ledger: the registration state lives in the PaymentIntent metadata, so a paid registration cannot be lost
 * and the reconciliation export is read back from Stripe.
 */
export class StripePaymentsService {
  public constructor(
    private readonly deps: {
      client?: () => StripeClientLike;
      env?: NodeJS.ProcessEnv;
      setup?: RegistrationSetupReader & Pick<RegistrationSetupService, 'getSetup'>;
      flags?: Pick<LaunchDarklyServerService, 'isFlagEnabled'>;
      registrar?: PaidRegistrationRegistrar;
      now?: () => Date;
    } = {}
  ) {}

  /** The secret key, refused unless it is a test key (D6). Throws a 503 without naming the key. */
  public getTestSecretKey(): string {
    const key = this.env['STRIPE_SECRET_KEY'];
    if (!key || !key.startsWith(STRIPE_TEST_SECRET_KEY_PREFIX)) {
      throw new MicroserviceError('Stripe test key not configured', 503, 'PAYMENTS_UNAVAILABLE', {
        operation: 'stripe_key_check',
        service: STRIPE_SERVICE,
        clientMessage: 'Payments are not available right now.',
      });
    }
    return key;
  }

  /** Whether `event-payments-stripe` is on for the caller. Off answers every payments route with a 404. */
  public async isEnabled(req: Request): Promise<boolean> {
    const flags = this.deps.flags ?? LaunchDarklyServerService.getInstance();
    return flags.isFlagEnabled(req, EVENT_PAYMENTS_STRIPE_FLAG, false);
  }

  /** `POST /api/events/:slug/checkout`: creates a test-mode Checkout Session priced from the server's own read of the event. */
  public async createCheckoutSession(req: Request, slug: string, body: EventCheckoutRequest): Promise<EventCheckoutResponse> {
    if (!(await this.isEnabled(req))) {
      throw new ResourceNotFoundError('Checkout', undefined, { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }
    this.getTestSecretKey();

    const normalizedSlug = slug.toLowerCase();
    if (!SHARE_KIT_SLUG_PATTERN.test(normalizedSlug)) {
      throw new InvalidRequestError('Invalid event', 'INVALID_EVENT', { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }
    if (!REGISTRATION_TYPE_ID_PATTERN.test(body?.registrationTypeId ?? '') || !DRAFT_ID_PATTERN.test(body?.registrationDraftId ?? '')) {
      throw new InvalidRequestError('Invalid checkout request', 'INVALID_CHECKOUT_REQUEST', { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }
    if (body.onBehalfOf) {
      // Registering someone else is #7006; until it lands the field is refused rather than silently charged to the wrong person.
      throw new InvalidRequestError('Registering on behalf of someone is not supported yet', 'ON_BEHALF_OF_UNSUPPORTED', {
        operation: 'create_event_checkout',
        service: STRIPE_SERVICE,
      });
    }
    const lfid = getEffectiveUsername(req);
    if (!lfid) {
      throw new InvalidRequestError('A signed-in user is required', 'USER_REQUIRED', { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }

    const setup = await (this.deps.setup ?? new RegistrationSetupService()).getSetup(req, normalizedSlug);
    if (setup.status !== 'ready') {
      throw new ResourceNotFoundError('Event', normalizedSlug, { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }

    const ticket = setup.setup.tickets.find((candidate) => candidate.registrationTypeId === body.registrationTypeId);
    // A ticket whose price is unknown, free or in an unknown currency is never charged: the price is never defaulted.
    if (!ticket || ticket.price === null || !ticket.currency || ticket.isFree || ticket.handoff || !(ticket.price > 0)) {
      throw new ResourceNotFoundError('Ticket', undefined, { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }

    const currency = ticket.currency.toLowerCase();
    const amountMinor = toMinorUnits(ticket.price, currency);
    if (amountMinor === null) {
      throw new ResourceNotFoundError('Ticket', undefined, { operation: 'create_event_checkout', service: STRIPE_SERVICE });
    }
    // A blank Cvent code would be dropped from the metadata and the paid session ignored later, so it falls back to the slug.
    const eventCode = setup.setup.event.code?.trim() || normalizedSlug;
    const metadata: EventPaymentMetadata = {
      eventCode,
      eventSlug: normalizedSlug,
      cventEventId: setup.setup.cventEventId,
      registrationTypeId: ticket.registrationTypeId,
      lfid,
      registrationDraftId: body.registrationDraftId,
      registeredBy: lfid,
    };
    const stripeMetadata = this.clampMetadata(toStripeMetadata(metadata));
    const baseUrl = (this.env['PCC_BASE_URL'] || 'http://localhost:4000').replace(/\/$/, '');
    const registerUrl = `${baseUrl}/events/${encodeURIComponent(normalizedSlug)}/register`;

    const sessionParams = {
      mode: 'payment',
      // Card only: a delayed method would complete unpaid and never reach the registration step.
      payment_method_types: ['card'],
      client_reference_id: body.registrationDraftId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency,
            unit_amount: amountMinor,
            product_data: { name: `${setup.setup.event.name} - ${ticket.registrationTypeName}`.slice(0, 250) },
          },
        },
      ],
      metadata: stripeMetadata,
      payment_intent_data: { metadata: stripeMetadata },
      success_url: `${registerUrl}?payment=success`,
      cancel_url: `${registerUrl}?payment=cancelled`,
    };

    const session = await this.guardStripe('create_event_checkout', () =>
      this.client().checkout.sessions.create(
        sessionParams,
        // Keyed on the whole request, so a retry of the same checkout reuses its session and any change (currency, event, name) opens a new one
        // instead of colliding with Stripe's rule that a key is tied to its original parameters.
        { idempotencyKey: this.hash(`checkout:${lfid}:${JSON.stringify(sessionParams)}`) }
      )
    );

    if (!session.url) {
      throw new MicroserviceError('Stripe returned no checkout url', 502, 'PAYMENTS_UNAVAILABLE', {
        operation: 'create_event_checkout',
        service: STRIPE_SERVICE,
        clientMessage: 'Payments are not available right now.',
      });
    }

    logger.info(req, 'create_event_checkout', 'Checkout session created', { event_code: eventCode, status: 'created' });
    return { url: session.url, sessionId: session.id };
  }

  /** Verifies the signature over the raw body. A bad or missing signature is a 400 and nothing is acted on (D3). */
  public verifyWebhook(rawBody: unknown, signature: string | undefined): StripeEventLike {
    const secret = this.env['STRIPE_WEBHOOK_SECRET'];
    if (!secret) {
      throw new MicroserviceError('Stripe webhook secret not configured', 503, 'PAYMENTS_UNAVAILABLE', {
        operation: 'stripe_webhook',
        service: STRIPE_SERVICE,
      });
    }
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0 || !signature) {
      throw new InvalidRequestError('Invalid webhook', 'INVALID_WEBHOOK', { operation: 'stripe_webhook', service: STRIPE_SERVICE });
    }
    // Resolving the client can fail on a missing or live key: that is a 503 so Stripe redelivers, never a bad signature.
    const client = this.client();
    try {
      return client.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
      throw new InvalidRequestError('Invalid webhook signature', 'INVALID_WEBHOOK_SIGNATURE', { operation: 'stripe_webhook', service: STRIPE_SERVICE });
    }
  }

  /**
   * Acts on a verified event. `checkout.session.completed` registers the attendee (idempotent: a PaymentIntent already marked is a no-op) or parks the
   * registration as `paid_pending_record` with an error log for on-call; a failure to write that state throws so Stripe redelivers. Refunds and disputes are
   * already in Stripe's ledger, which the reconciliation export reads, so they are only acknowledged here (operation and status logged, no ids).
   */
  public async handleWebhookEvent(event: StripeEventLike): Promise<'processed' | 'duplicate' | 'ignored'> {
    // This build is test mode only: a live-mode event is never acted on, whatever key the server holds.
    if (event.livemode === true) {
      return 'ignored';
    }

    switch (event.type) {
      case 'checkout.session.completed':
        return this.guardStripe('stripe_webhook', () => this.handleCheckoutCompleted(event.data.object));
      case 'charge.refunded':
      case 'charge.dispute.created':
      case 'charge.dispute.closed':
        logger.info(undefined, 'stripe_webhook_ledger_event', 'Payment ledger event received', { type: event.type, status: 'recorded_in_stripe' });
        return 'processed';
      default:
        return 'ignored';
    }
  }

  /** The refund an event's rule allows for a payment, or the reason it is refused. Pure: does not touch Stripe. */
  public evaluateRefund(amountPaidMinor: number, eventStart: Date | string, override?: Partial<EventRefundRule> | null): EventRefundDecision {
    return decideRefund(amountPaidMinor, eventStart, resolveRefundRule(override), (this.deps.now ?? (() => new Date()))());
  }

  /** Refunds a payment under the event's rule. Inside the window it throws a 409 and nothing reaches Stripe. */
  public async refundPayment(
    paymentIntentId: string,
    amountPaidMinor: number,
    eventStart: Date | string,
    override?: Partial<EventRefundRule> | null
  ): Promise<{ refundId: string; amountMinor: number }> {
    this.getTestSecretKey();
    const decision = this.evaluateRefund(amountPaidMinor, eventStart, override);
    if (!decision.allowed) {
      throw new MicroserviceError('Refund refused by the event refund rule', 409, 'REFUND_NOT_ALLOWED', {
        operation: 'refund_event_payment',
        service: STRIPE_SERVICE,
        clientMessage: 'This payment can no longer be refunded.',
        details: { reason: decision.reason },
      });
    }

    const refund = await this.guardStripe('refund_event_payment', () =>
      this.client().refunds.create(
        { payment_intent: paymentIntentId, amount: decision.amountMinor },
        { idempotencyKey: this.hash(`refund:${paymentIntentId}:${decision.amountMinor}`) }
      )
    );
    return { refundId: refund.id, amountMinor: decision.amountMinor };
  }

  /** Reconciliation for one event code and month (D5, F18), read back from Stripe. */
  public async getReconciliation(eventCode: string, month: string): Promise<EventPaymentsReconciliationResponse> {
    this.getTestSecretKey();
    if (!EVENT_CODE_PATTERN.test(eventCode) || !EVENT_PAYMENTS_MONTH_PATTERN.test(month)) {
      throw new InvalidRequestError('Invalid event code or month', 'INVALID_RECONCILIATION_QUERY', {
        operation: 'get_event_payments_reconciliation',
        service: STRIPE_SERVICE,
      });
    }

    const [year, monthIndex] = month.split('-').map(Number) as [number, number];
    const from = Date.UTC(year, monthIndex - 1, 1) / 1000;
    const to = Date.UTC(year, monthIndex, 1) / 1000;
    const inMonth = (created: number): boolean => created >= from && created < to;

    return this.guardStripe('get_event_payments_reconciliation', () => this.readReconciliation(eventCode, month, inMonth));
  }

  private async readReconciliation(eventCode: string, month: string, inMonth: (created: number) => boolean): Promise<EventPaymentsReconciliationResponse> {
    const client = this.client();
    const intents = await client.paymentIntents
      .search({ query: `metadata['${EVENT_PAYMENT_METADATA_KEYS.eventCode}']:'${eventCode}'`, expand: ['data.latest_charge.balance_transaction'], limit: 100 })
      .autoPagingToArray({ limit: RECONCILIATION_MAX_RECORDS + 1 });

    if (intents.length > RECONCILIATION_MAX_RECORDS) {
      // A finance export must never be silently incomplete.
      throw new MicroserviceError('Too many payments to reconcile in one request', 413, 'RECONCILIATION_TOO_LARGE', {
        operation: 'get_event_payments_reconciliation',
        service: STRIPE_SERVICE,
      });
    }

    // Every figure comes from a balance transaction: amount and fee are then in the same settlement currency, and each movement lands in the month
    // Stripe booked it, so a dispute opened in one month and won in the next shows in both.
    const entries: EventPaymentsLedgerEntry[] = [];
    for (const intent of intents) {
      const charge = typeof intent.latest_charge === 'object' && intent.latest_charge ? intent.latest_charge : null;
      if (!charge || !charge.amount_captured) {
        continue;
      }

      const chargeLedger = typeof charge.balance_transaction === 'object' ? charge.balance_transaction : null;
      if (!chargeLedger) {
        throw new MicroserviceError('Stripe returned a charge without its balance transaction', 502, 'RECONCILIATION_INCOMPLETE', {
          operation: 'get_event_payments_reconciliation',
          service: STRIPE_SERVICE,
        });
      }
      if (inMonth(chargeLedger.created)) {
        entries.push({ type: 'charge', currency: chargeLedger.currency, amountMinor: chargeLedger.amount, feeMinor: chargeLedger.fee, chargeId: charge.id });
      }

      // A charge with nothing refunded needs no refund lookup; this keeps the export to a few Stripe calls per refunded or disputed payment.
      const refunds = charge.amount_refunded
        ? await client.refunds.list({ charge: charge.id, limit: 100, expand: ['data.balance_transaction'] }).autoPagingToArray({ limit: 100 })
        : [];
      for (const refund of refunds) {
        const ledger = refund.status === 'succeeded' && typeof refund.balance_transaction === 'object' ? refund.balance_transaction : null;
        if (ledger && inMonth(ledger.created)) {
          entries.push({ type: 'refund', currency: ledger.currency, amountMinor: Math.abs(ledger.amount), feeMinor: ledger.fee, chargeId: charge.id });
        }
      }

      if (charge.disputed) {
        const disputes = await client.disputes.list({ charge: charge.id, limit: 100, expand: ['data.balance_transactions'] }).autoPagingToArray({ limit: 100 });
        for (const dispute of disputes) {
          for (const ledger of dispute.balance_transactions ?? []) {
            if (!inMonth(ledger.created)) {
              continue;
            }
            // A withdrawal is negative; the reinstatement of a won (or refunded) dispute is positive and cancels it.
            const type = ledger.amount < 0 ? 'dispute' : 'dispute_reversal';
            entries.push({
              type,
              currency: ledger.currency,
              amountMinor: Math.abs(ledger.amount),
              feeMinor: ledger.fee,
              chargeId: charge.id,
              status: dispute.status,
            });
          }
        }
      }
    }

    return { eventCode, month, rows: buildReconciliationRows(eventCode, month, entries) };
  }

  private get env(): NodeJS.ProcessEnv {
    return this.deps.env ?? process.env;
  }

  private client(): StripeClientLike {
    if (this.deps.client) {
      return this.deps.client();
    }
    return new Stripe(this.getTestSecretKey()) as unknown as StripeClientLike;
  }

  private async handleCheckoutCompleted(session: Record<string, unknown>): Promise<'processed' | 'duplicate' | 'ignored'> {
    if (session['payment_status'] !== 'paid' || typeof session['id'] !== 'string' || typeof session['payment_intent'] !== 'string') {
      return 'ignored';
    }
    const metadata = fromStripeMetadata(session['metadata'] as Record<string, string> | null);
    if (!metadata) {
      return 'ignored';
    }

    const client = this.client();
    const paymentIntentId = session['payment_intent'];
    const intent = await client.paymentIntents.retrieve(paymentIntentId);
    if (intent.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState]) {
      return 'duplicate';
    }

    const registrar = this.deps.registrar ?? new UnsupportedPaidRegistrar();
    const result = await registrar.register(metadata, { sessionId: session['id'], paymentIntentId, idempotencyKey: this.hash(`register:${paymentIntentId}`) });
    const state: EventPaymentRegistrationState = result.ok ? 'registered' : 'paid_pending_record';
    if (!result.ok) {
      logger.error(undefined, 'paid_registration_pending_record', Date.now(), new Error('Paid registration parked'), {
        event_code: metadata.eventCode,
        status: 'paid_pending_record',
        reason: result.reason,
      });
    }

    await client.paymentIntents.update(paymentIntentId, { metadata: { [EVENT_PAYMENT_METADATA_KEYS.registrationState]: state } });
    logger.info(undefined, 'stripe_checkout_completed', 'Paid checkout handled', { event_code: metadata.eventCode, status: state });
    return 'processed';
  }

  /**
   * Runs one Stripe interaction. A Stripe SDK error carries the object ids and sometimes the PaymentIntent metadata, and the error handler logs every
   * enumerable property, so only its `type` and `code` leave this service, never the error itself.
   */
  private async guardStripe<T>(operation: string, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof BaseApiError) {
        throw error;
      }
      const { type, code } = (error ?? {}) as { type?: unknown; code?: unknown };
      logger.warning(undefined, operation, 'Stripe request failed', {
        stripe_error_type: typeof type === 'string' ? type : 'unknown',
        stripe_error_code: typeof code === 'string' ? code : undefined,
      });
      throw new MicroserviceError('Stripe request failed', 502, 'PAYMENTS_UNAVAILABLE', {
        operation,
        service: STRIPE_SERVICE,
        clientMessage: 'Payments are not available right now.',
      });
    }
  }

  private clampMetadata(metadata: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(metadata).map(([key, value]) => [key, value.slice(0, STRIPE_METADATA_VALUE_MAX_LENGTH)]));
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
