// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { createHash } from 'node:crypto';

import {
  EVENT_PAYMENT_CANCELLATION_REFUND_KEY,
  EVENT_PAYMENT_METADATA_KEYS,
  EVENT_PAYMENTS_RELEASED_STATES,
  EVENT_PAYMENTS_DRAFT_ID_PATTERN,
  EVENT_PAYMENTS_EVENT_CODE_PATTERN,
  EVENT_PAYMENTS_LIST_PAGE_LIMIT,
  EVENT_PAYMENTS_MONTH_PATTERN,
  EVENT_PAYMENTS_RECONCILIATION_MAX_RECORDS,
  EVENT_PAYMENTS_REGISTRATION_TYPE_ID_PATTERN,
  EVENT_PAYMENTS_STRIPE_FLAG,
  EVENT_REGISTRATION_FLAG,
  EVENT_CHECKOUT_SESSION_SECONDS,
  EVENT_PAYMENTS_SESSION_ID_PATTERN,
  SHARE_KIT_SLUG_PATTERN,
  STRIPE_METADATA_VALUE_MAX_LENGTH,
  STRIPE_PAYMENTS_SERVICE,
  STRIPE_TEST_SECRET_KEY_PREFIX,
  STRIPE_THREE_DECIMAL_CURRENCIES,
} from '@lfx-one/shared/constants';
import {
  EventCheckoutRequest,
  EventCheckoutResponse,
  EventCheckoutStatusResponse,
  EventPaymentMetadata,
  EventPaymentRegistrationState,
  EventPaymentsLedgerEntry,
  EventPaymentsReconciliationResponse,
  EventRefundDecision,
  EventRefundRule,
  PaidRegistrationRegistrar,
  PaidRegistrationResult,
  StripeClientLike,
  StripePaymentIntentLike,
  StripeEventLike,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';
import Stripe from 'stripe';

import { BaseApiError, ConflictError, InvalidRequestError, MicroserviceError, ResourceNotFoundError } from '../errors';
import { buildReconciliationRows, decideRefund, fromStripeMetadata, resolveRefundRule, toStripeMetadata } from '../helpers/event-payments.helper';
import { getEffectiveUsername } from '../utils/auth-helper';
import { EventUidResolver } from './event-uid-resolver.service';
import { EventServicePaidRegistrationService } from './event-service-paid-registration.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';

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
      flags?: Pick<LaunchDarklyServerService, 'isFlagEnabled'>;
      registrar?: PaidRegistrationRegistrar;
      eventIds?: Pick<EventUidResolver, 'lookUpEventId' | 'isServedKey' | 'resolve'>;
      now?: () => Date;
    } = {}
  ) {}

  /** The secret key, refused unless it is a test key (D6). Throws a 503 without naming the key. */
  public getTestSecretKey(): string {
    const key = this.env['STRIPE_SECRET_KEY'];
    if (!key || !key.startsWith(STRIPE_TEST_SECRET_KEY_PREFIX)) {
      throw new MicroserviceError('Stripe test key not configured', 503, 'PAYMENTS_UNAVAILABLE', {
        operation: 'stripe_key_check',
        service: STRIPE_PAYMENTS_SERVICE,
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

  /** `POST /api/events/:slug/checkout`: creates a test-mode Checkout Session priced by the event service, which holds the submission until it is paid. */
  public async createCheckoutSession(req: Request, slug: string, body: EventCheckoutRequest): Promise<EventCheckoutResponse> {
    // Paying ends in a registration, so it is offered only to someone who may register here.
    if (!(await this.isEnabled(req)) || !(await this.isRegistrationEnabled(req))) {
      throw new ResourceNotFoundError('Checkout', undefined, { operation: 'create_event_checkout', service: STRIPE_PAYMENTS_SERVICE });
    }
    this.getTestSecretKey();

    // The register page opens for an event id or another served key too: those are kept as sent, and only a slug is lowercased.
    const eventIds = this.deps.eventIds ?? new EventUidResolver();
    const isKey = (await eventIds.lookUpEventId(req, slug)) !== 'not_id' || (await eventIds.isServedKey(req, slug));
    const normalizedSlug = isKey ? slug : slug.toLowerCase();
    if (!isKey && !SHARE_KIT_SLUG_PATTERN.test(normalizedSlug)) {
      throw new InvalidRequestError('Invalid event', 'INVALID_EVENT', { operation: 'create_event_checkout', service: STRIPE_PAYMENTS_SERVICE });
    }
    if (
      !EVENT_PAYMENTS_REGISTRATION_TYPE_ID_PATTERN.test(body?.registrationTypeId ?? '') ||
      !EVENT_PAYMENTS_DRAFT_ID_PATTERN.test(body?.registrationDraftId ?? '') ||
      !body.admissionItemId ||
      !body.formRevision ||
      !Array.isArray(body.answers)
    ) {
      throw new InvalidRequestError('Invalid checkout request', 'INVALID_CHECKOUT_REQUEST', {
        operation: 'create_event_checkout',
        service: STRIPE_PAYMENTS_SERVICE,
      });
    }
    if (body.onBehalfOf) {
      // Registering someone else is #7006; until it lands the field is refused rather than silently charged to the wrong person.
      throw new InvalidRequestError('Registering on behalf of someone is not supported yet', 'ON_BEHALF_OF_UNSUPPORTED', {
        operation: 'create_event_checkout',
        service: STRIPE_PAYMENTS_SERVICE,
      });
    }
    const lfid = getEffectiveUsername(req);
    if (!lfid) {
      throw new InvalidRequestError('A signed-in user is required', 'USER_REQUIRED', { operation: 'create_event_checkout', service: STRIPE_PAYMENTS_SERVICE });
    }

    // The idempotency key of the session only reuses an identical request, so the draft itself is checked too: one that already has a succeeded
    // payment is never offered a second one. (Stripe's search can lag by up to a minute, so this narrows the window rather than closing it.)
    const draftIntents = await this.guardStripe('create_event_checkout', () => this.findDraftIntents(body.registrationDraftId, lfid, normalizedSlug));
    const isReleased = (intent: StripePaymentIntentLike): boolean =>
      EVENT_PAYMENTS_RELEASED_STATES.includes(intent.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState] ?? '');
    if (draftIntents.some((intent) => !isReleased(intent))) {
      throw new ConflictError('This registration is already paid', 'REGISTRATION_ALREADY_PAID', {
        operation: 'create_event_checkout',
        service: STRIPE_PAYMENTS_SERVICE,
        clientMessage: 'This registration has already been paid.',
      });
    }

    // The event service checks the submission, holds it and names the price: nothing the client sends decides what is charged.
    const quote = await this.registrar.prepare(req, normalizedSlug, body);
    const currency = quote.currency.toLowerCase();
    // The reconciliation export is keyed on this code; a slug it could not accept falls back to the event's id.
    const eventCode = [normalizedSlug, quote.eventUid].find((code) => EVENT_PAYMENTS_EVENT_CODE_PATTERN.test(code));
    const unsupportedCurrency = STRIPE_THREE_DECIMAL_CURRENCIES.includes(quote.currency.toUpperCase());
    if (!eventCode || !Number.isInteger(quote.amountMinor) || quote.amountMinor <= 0 || unsupportedCurrency) {
      await this.discardQuietly(req, quote.holdUid);
      throw new ResourceNotFoundError('Ticket', undefined, { operation: 'create_event_checkout', service: STRIPE_PAYMENTS_SERVICE });
    }
    const metadata: EventPaymentMetadata = {
      eventCode,
      eventSlug: normalizedSlug,
      eventUid: quote.eventUid,
      registrationTypeId: body.registrationTypeId,
      lfid,
      registrationDraftId: body.registrationDraftId,
      registeredBy: lfid,
      holdUid: quote.holdUid,
    };
    const stripeMetadata = this.clampMetadata(toStripeMetadata(metadata));
    const baseUrl = (this.env['PCC_BASE_URL'] || 'http://localhost:4000').replace(/\/$/, '');
    const registerUrl = `${baseUrl}/events/${encodeURIComponent(normalizedSlug)}/register`;

    const sessionParams = {
      mode: 'payment',
      // Card only: a delayed method would complete unpaid and never reach the registration step.
      payment_method_types: ['card'],
      client_reference_id: body.registrationDraftId,
      expires_at: Math.floor(this.now().getTime() / 1000) + EVENT_CHECKOUT_SESSION_SECONDS,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency,
            // The event service prices only currencies whose ISO 4217 minor unit is also Stripe's (no ISK, UGX or MGA), so nothing is converted.
            unit_amount: quote.amountMinor,
            product_data: { name: (quote.ticketName || 'Event registration').slice(0, 250) },
          },
        },
      ],
      metadata: stripeMetadata,
      payment_intent_data: { metadata: stripeMetadata },
      // Stripe fills the session id in, so the return page can ask what came of it.
      success_url: `${registerUrl}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${registerUrl}?payment=cancelled`,
    };

    let url: string;
    let sessionId: string;
    try {
      // Each hold is its own attempt, so the key only covers the Stripe SDK's own retries of this one call.
      const session = await this.guardStripe('create_event_checkout', () =>
        this.client().checkout.sessions.create(sessionParams, { idempotencyKey: this.hash(`checkout:${lfid}:${quote.holdUid}`) })
      );
      if (!session.url) {
        throw new MicroserviceError('Stripe returned no checkout url', 502, 'PAYMENTS_UNAVAILABLE', {
          operation: 'create_event_checkout',
          service: STRIPE_PAYMENTS_SERVICE,
          clientMessage: 'Payments are not available right now.',
        });
      }
      url = session.url;
      sessionId = session.id;
    } catch (error) {
      await this.discardQuietly(req, quote.holdUid);
      throw error;
    }

    logger.info(req, 'create_event_checkout', 'Checkout session created', { event_code: eventCode, status: 'created' });
    return { url, sessionId };
  }

  /** Verifies the signature over the raw body. A bad or missing signature is a 400 and nothing is acted on (D3). */
  public verifyWebhook(rawBody: unknown, signature: string | undefined): StripeEventLike {
    const secret = this.env['STRIPE_WEBHOOK_SECRET'];
    if (!secret) {
      throw new MicroserviceError('Stripe webhook secret not configured', 503, 'PAYMENTS_UNAVAILABLE', {
        operation: 'stripe_webhook',
        service: STRIPE_PAYMENTS_SERVICE,
      });
    }
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0 || !signature) {
      throw new InvalidRequestError('Invalid webhook', 'INVALID_WEBHOOK', { operation: 'stripe_webhook', service: STRIPE_PAYMENTS_SERVICE });
    }
    // Resolving the client can fail on a missing or live key: that is a 503 so Stripe redelivers, never a bad signature.
    const client = this.client();
    try {
      return client.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
      throw new InvalidRequestError('Invalid webhook signature', 'INVALID_WEBHOOK_SIGNATURE', {
        operation: 'stripe_webhook',
        service: STRIPE_PAYMENTS_SERVICE,
      });
    }
  }

  /**
   * Acts on a verified event. `checkout.session.completed` registers the attendee, and refunds the payment when no registration will be made; a
   * registration not yet confirmed is a 503 so Stripe redelivers (idempotent on the PaymentIntent). A checkout that expired or failed has its held
   * submission deleted. Disputes are already in Stripe's ledger, so they are only acknowledged (operation and status logged, no ids).
   */
  public async handleWebhookEvent(req: Request, event: StripeEventLike): Promise<'processed' | 'duplicate' | 'ignored'> {
    // This build is test mode only: a live-mode event is never acted on, whatever key the server holds.
    if (event.livemode === true) {
      return 'ignored';
    }

    switch (event.type) {
      case 'checkout.session.completed':
        return this.guardStripe('stripe_webhook', () => this.handleCheckoutCompleted(req, event.data.object));
      case 'checkout.session.expired':
      case 'checkout.session.async_payment_failed':
        return this.handleCheckoutAbandoned(req, event.data.object);
      case 'charge.refunded':
      case 'refund.updated':
        // `charge.refunded` fires when a refund is created, even while it is still pending, and `refund.updated` when it settles. A draft is only freed
        // once a refund has actually succeeded, so both paths check the refund status before recording the state.
        return this.guardStripe('stripe_webhook', () => this.handleRefundSignal(req, event.data.object));
      case 'charge.dispute.created':
      case 'charge.dispute.closed':
        logger.info(req, 'stripe_webhook_ledger_event', 'Payment ledger event received', { type: event.type, status: 'recorded_in_stripe' });
        return 'processed';
      default:
        return 'ignored';
    }
  }

  /** What came of a checkout, for the page Stripe sends the person back to. Answers the payer only, on that event's page; anything else is a 404. */
  public async getCheckoutStatus(req: Request, slug: string, sessionId: string): Promise<EventCheckoutStatusResponse> {
    const notFound = new ResourceNotFoundError('Checkout', undefined, { operation: 'get_event_checkout_status', service: STRIPE_PAYMENTS_SERVICE });
    // Not behind the flag: switching new checkouts off must not lose the payer the one they already made.
    if (!EVENT_PAYMENTS_SESSION_ID_PATTERN.test(sessionId)) {
      throw notFound;
    }
    this.getTestSecretKey();
    const lfid = getEffectiveUsername(req);
    return this.guardStripe('get_event_checkout_status', async () => {
      const client = this.client();
      let session;
      try {
        session = await client.checkout.sessions.retrieve(sessionId);
      } catch (error) {
        // An id Stripe does not know is no checkout, not an outage: the page must not go on waiting for it.
        if ((error as { code?: unknown } | null)?.code === 'resource_missing') {
          throw notFound;
        }
        throw error;
      }
      if (!lfid || session.metadata?.[EVENT_PAYMENT_METADATA_KEYS.lfid] !== lfid) {
        throw notFound;
      }
      // Keys are case-sensitive and one event has several, so a key other than the one paid on is compared by the event it resolves to.
      if (session.metadata[EVENT_PAYMENT_METADATA_KEYS.eventSlug] !== slug) {
        const eventIds = this.deps.eventIds ?? new EventUidResolver();
        const requested = await eventIds.resolve(req, slug);
        if (!requested || requested.eventUid !== session.metadata[EVENT_PAYMENT_METADATA_KEYS.eventUid]) {
          throw notFound;
        }
      }
      const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
      if (!paymentIntentId) {
        return { status: 'pending' as const };
      }
      const intent = await client.paymentIntents.retrieve(paymentIntentId);
      switch (intent.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState]) {
        case 'registered':
          return { status: 'registered' as const };
        case 'refunded':
          return { status: 'refunded' as const };
        case 'refund_pending':
          return { status: 'refunding' as const };
        case 'needs_attention':
        case 'duplicate_payment':
          return { status: 'attention' as const };
        default:
          return { status: 'pending' as const };
      }
    });
  }

  /** The refund an event's rule allows for a payment, or the reason it is refused. Pure: does not touch Stripe. */
  public evaluateRefund(
    amountPaidMinor: number,
    eventStart: Date | string,
    override?: Partial<EventRefundRule> | null,
    currency?: string
  ): EventRefundDecision {
    return decideRefund(amountPaidMinor, eventStart, resolveRefundRule(override), this.now(), currency);
  }

  /** Refunds a payment under the event's rule. Inside the window it throws a 409 and nothing reaches Stripe. */
  public async refundPayment(
    paymentIntentId: string,
    amountPaidMinor: number,
    eventStart: Date | string,
    override?: Partial<EventRefundRule> | null,
    currency?: string
  ): Promise<{ refundId: string; amountMinor: number; status: string | null }> {
    this.getTestSecretKey();
    const decision = this.evaluateRefund(amountPaidMinor, eventStart, override, currency);
    if (!decision.allowed) {
      throw new MicroserviceError('Refund refused by the event refund rule', 409, 'REFUND_NOT_ALLOWED', {
        operation: 'refund_event_payment',
        service: STRIPE_PAYMENTS_SERVICE,
        clientMessage: 'This payment can no longer be refunded.',
        details: { reason: decision.reason },
      });
    }

    const refund = await this.guardStripe('refund_event_payment', async () => {
      const client = this.client();
      const created = await client.refunds.create(
        { payment_intent: paymentIntentId, amount: decision.amountMinor, metadata: { [EVENT_PAYMENT_CANCELLATION_REFUND_KEY]: 'true' } },
        { idempotencyKey: this.hash(`refund:${paymentIntentId}:${decision.amountMinor}`) }
      );
      // A pending refund can still fail, so the draft is only freed for a new checkout once Stripe reports it succeeded. Stripe keeps a refunded
      // PaymentIntent `succeeded`, which is why the ledger state is what frees it.
      if (created.status === 'succeeded') {
        await client.paymentIntents.update(paymentIntentId, {
          metadata: { [EVENT_PAYMENT_METADATA_KEYS.registrationState]: 'refunded' satisfies EventPaymentRegistrationState },
        });
      }
      return created;
    });
    return { refundId: refund.id, amountMinor: decision.amountMinor, status: refund.status };
  }

  /** Reconciliation for one event code and month (D5, F18), read back from Stripe. */
  public async getReconciliation(eventCode: string, month: string): Promise<EventPaymentsReconciliationResponse> {
    this.getTestSecretKey();
    if (!EVENT_PAYMENTS_EVENT_CODE_PATTERN.test(eventCode) || !EVENT_PAYMENTS_MONTH_PATTERN.test(month)) {
      throw new InvalidRequestError('Invalid event code or month', 'INVALID_RECONCILIATION_QUERY', {
        operation: 'get_event_payments_reconciliation',
        service: STRIPE_PAYMENTS_SERVICE,
      });
    }

    const [year, monthIndex] = month.split('-').map(Number) as [number, number];
    const from = Date.UTC(year, monthIndex - 1, 1) / 1000;
    const to = Date.UTC(year, monthIndex, 1) / 1000;
    const inMonth = (created: number): boolean => created >= from && created < to;

    return this.guardStripe('get_event_payments_reconciliation', () => this.readReconciliation(eventCode, month, inMonth));
  }

  /** Handles a `charge.refunded` charge or a `refund.updated` refund: both carry `payment_intent`; the refund status decides whether the draft is freed. */
  private async handleRefundSignal(req: Request, object: Record<string, unknown>): Promise<'processed' | 'ignored'> {
    const paymentIntentId = object['payment_intent'];
    if (typeof paymentIntentId !== 'string') {
      return 'ignored';
    }
    const client = this.client();
    const intent = await client.paymentIntents.retrieve(paymentIntentId);
    // Only payments this flow created carry its draft id; any other charge on the account is left alone.
    if (!intent.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationDraftId] || intent.metadata[EVENT_PAYMENT_METADATA_KEYS.registrationState] === 'refunded') {
      return 'ignored';
    }
    return this.reconcileRefunds(req, client, paymentIntentId, intent.metadata[EVENT_PAYMENT_METADATA_KEYS.registrationState]);
  }

  /**
   * Records where a payment's refunds stand. A pending refund can still fail or be cancelled, and a partial adjustment is not a cancellation, so the state
   * follows Stripe's own ledger: only a settled refund this flow issued (a cancellation or a refused registration) frees the draft.
   */
  private async reconcileRefunds(req: Request, client: StripeClientLike, paymentIntentId: string, state: string | undefined): Promise<'processed' | 'ignored'> {
    // 100 is Stripe's page maximum and far above the handful of refunds one payment can carry (refundPayment is idempotent per amount).
    const refunds = await client.refunds.list({ payment_intent: paymentIntentId, limit: 100 }).autoPagingToArray({ limit: 100 });
    const ours = refunds.filter((refund) => refund.metadata?.[EVENT_PAYMENT_CANCELLATION_REFUND_KEY] === 'true');
    if (!ours.some((refund) => refund.status === 'succeeded')) {
      // A refused registration whose refund then failed: the person has paid for nothing until someone acts.
      if (state === 'refund_pending' && ours.every((r) => r.status === 'failed' || r.status === 'canceled') && ours.length > 0) {
        await this.setState(client, paymentIntentId, 'needs_attention');
        this.alert(req, 'paid_registration_refund_failed', 'needs_attention');
        return 'processed';
      }
      return 'ignored';
    }
    await client.paymentIntents.update(paymentIntentId, {
      metadata: { [EVENT_PAYMENT_METADATA_KEYS.registrationState]: 'refunded' satisfies EventPaymentRegistrationState },
    });
    logger.info(req, 'stripe_charge_refunded', 'Refund recorded', { status: 'refunded' });
    return 'processed';
  }

  /**
   * Succeeded PaymentIntents for a draft, refunded and duplicate ones included (callers tell them apart by state). The search is scoped to the signed-in
   * LFID and the event, so a draft id that someone else holds is never visible here. Stripe's search can lag by up to a minute.
   */
  private async findDraftIntents(registrationDraftId: string, lfid: string, eventSlug: string): Promise<StripePaymentIntentLike[]> {
    if (!EVENT_PAYMENTS_DRAFT_ID_PATTERN.test(registrationDraftId)) {
      return [];
    }
    const keys = EVENT_PAYMENT_METADATA_KEYS;
    const quote = (value: string): string => `'${value.replace(/[\\']/g, '\\$&')}'`;
    const query =
      `metadata['${keys.registrationDraftId}']:${quote(registrationDraftId)} AND metadata['${keys.lfid}']:${quote(lfid)} ` +
      `AND metadata['${keys.eventSlug}']:${quote(eventSlug)} AND status:'succeeded'`;
    return this.client().paymentIntents.search({ query, limit: 20 }).autoPagingToArray({ limit: 20 });
  }

  private incompleteReconciliation(): MicroserviceError {
    return new MicroserviceError('Stripe data for this export is incomplete', 502, 'RECONCILIATION_INCOMPLETE', {
      operation: 'get_event_payments_reconciliation',
      service: STRIPE_PAYMENTS_SERVICE,
      clientMessage: 'The export could not be completed. Please try again later.',
    });
  }

  private async readReconciliation(eventCode: string, month: string, inMonth: (created: number) => boolean): Promise<EventPaymentsReconciliationResponse> {
    const client = this.client();
    const intents = await client.paymentIntents
      .search({ query: `metadata['${EVENT_PAYMENT_METADATA_KEYS.eventCode}']:'${eventCode}'`, expand: ['data.latest_charge.balance_transaction'], limit: 100 })
      .autoPagingToArray({ limit: EVENT_PAYMENTS_RECONCILIATION_MAX_RECORDS + 1 });

    if (intents.length > EVENT_PAYMENTS_RECONCILIATION_MAX_RECORDS) {
      // A finance export must never be silently incomplete.
      throw new MicroserviceError('Too many payments to reconcile in one request', 413, 'RECONCILIATION_TOO_LARGE', {
        operation: 'get_event_payments_reconciliation',
        service: STRIPE_PAYMENTS_SERVICE,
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

      const chargeLedger = typeof charge.balance_transaction === 'object' && charge.balance_transaction ? charge.balance_transaction : null;
      if (chargeLedger) {
        if (inMonth(chargeLedger.created)) {
          entries.push({ type: 'charge', currency: chargeLedger.currency, amountMinor: chargeLedger.amount, feeMinor: chargeLedger.fee, chargeId: charge.id });
        }
      } else if (inMonth(charge.created)) {
        // Only a charge booked in the requested month makes the export incomplete (it may still be settling); other months are unaffected.
        throw this.incompleteReconciliation();
      }

      // A charge with nothing refunded needs no refund lookup; this keeps the export to a few Stripe calls per refunded or disputed payment.
      const refunds = charge.amount_refunded
        ? await client.refunds
            .list({ charge: charge.id, limit: 100, expand: ['data.balance_transaction'] })
            .autoPagingToArray({ limit: EVENT_PAYMENTS_LIST_PAGE_LIMIT + 1 })
        : [];
      if (refunds.length > EVENT_PAYMENTS_LIST_PAGE_LIMIT) {
        throw this.incompleteReconciliation();
      }
      for (const refund of refunds) {
        if (refund.status !== 'succeeded') {
          continue;
        }
        const ledger = typeof refund.balance_transaction === 'object' && refund.balance_transaction ? refund.balance_transaction : null;
        if (!ledger) {
          // A succeeded refund always has a ledger entry; skipping it would overstate the net.
          throw this.incompleteReconciliation();
        }
        if (inMonth(ledger.created)) {
          entries.push({ type: 'refund', currency: ledger.currency, amountMinor: Math.abs(ledger.amount), feeMinor: ledger.fee, chargeId: charge.id });
        }
      }

      if (charge.disputed) {
        // A dispute already carries its full balance transactions; the field is not expandable, and asking Stripe to expand it is rejected.
        const disputes = await client.disputes.list({ charge: charge.id, limit: 100 }).autoPagingToArray({ limit: EVENT_PAYMENTS_LIST_PAGE_LIMIT + 1 });
        if (disputes.length > EVENT_PAYMENTS_LIST_PAGE_LIMIT) {
          throw this.incompleteReconciliation();
        }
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

  private async isRegistrationEnabled(req: Request): Promise<boolean> {
    const flags = this.deps.flags ?? LaunchDarklyServerService.getInstance();
    return flags.isFlagEnabled(req, EVENT_REGISTRATION_FLAG, false);
  }

  private get registrar(): PaidRegistrationRegistrar {
    return this.deps.registrar ?? new EventServicePaidRegistrationService();
  }

  private now(): Date {
    return (this.deps.now ?? (() => new Date()))();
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

  private async handleCheckoutCompleted(req: Request, session: Record<string, unknown>): Promise<'processed' | 'duplicate' | 'ignored'> {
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
    const current = intent.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState];
    // A redelivery finishes a refund whose outcome was never read back.
    if (current === 'refund_pending') {
      await this.reconcileRefunds(req, client, paymentIntentId, current);
      return 'duplicate';
    }
    // A payment still waiting on its registration is tried again on redelivery; every other state is final here.
    if (current && current !== 'paid_pending_record') {
      return 'duplicate';
    }

    // A second payment for one draft is worth a look. The event service arbitrates: it registers once and refuses the other, which refunds it. A sibling's
    // state is not proof it registered, so nothing is parked on it.
    const siblings = (await this.findDraftIntents(metadata.registrationDraftId, metadata.lfid, metadata.eventSlug)).filter(
      (candidate) =>
        candidate.id !== paymentIntentId && !EVENT_PAYMENTS_RELEASED_STATES.includes(candidate.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState] ?? '')
    );
    if (siblings.length > 0) {
      this.alert(req, 'duplicate_paid_registration', 'duplicate_payment', { event_code: metadata.eventCode });
    }

    const amountMinor = session['amount_total'];
    const currency = session['currency'];
    let result: PaidRegistrationResult;
    try {
      if (typeof amountMinor !== 'number' || typeof currency !== 'string') {
        result = { outcome: 'attention', reason: 'no_amount' };
      } else {
        result = await this.registrar.register(req, metadata, { paymentIntentId, amountMinor, currency });
      }
    } catch (error) {
      const status = (error as { statusCode?: number } | null)?.statusCode;
      result = { outcome: 'pending', reason: `event_service_${status ?? 'unreachable'}` };
    }

    // A cancellation refund can settle while the registrar runs: `refunded` is terminal, so re-read before writing and never overwrite it. Stripe offers
    // no compare-and-set on metadata, so this narrows the window to the gap between this read and the write rather than closing it.
    const latest = await client.paymentIntents.retrieve(paymentIntentId);
    const settled = latest.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState];
    // A concurrent delivery may have finished while this one waited: its answer is not replaced with an unfinished one.
    if (settled === 'refunded' || settled === 'registered' || (result.outcome === 'pending' && settled && settled !== 'paid_pending_record')) {
      logger.info(req, 'stripe_checkout_completed', 'Payment was settled while the registration was attempted', {
        event_code: metadata.eventCode,
        status: settled,
      });
      return 'processed';
    }

    const details = { event_code: metadata.eventCode, reason: result.reason };
    switch (result.outcome) {
      case 'registered':
        await this.setState(client, paymentIntentId, 'registered', {
          ...(result.registrationUid ? { [EVENT_PAYMENT_METADATA_KEYS.registrationUid]: result.registrationUid } : {}),
          ...(result.cventAttendeeId ? { [EVENT_PAYMENT_METADATA_KEYS.cventAttendeeId]: result.cventAttendeeId } : {}),
        });
        break;
      case 'refused':
        await this.refundRefused(req, client, paymentIntentId, details);
        break;
      case 'attention':
        await this.setState(client, paymentIntentId, 'needs_attention');
        this.alert(req, 'paid_registration_needs_attention', 'needs_attention', details);
        break;
      default:
        await this.setState(client, paymentIntentId, 'paid_pending_record');
        this.alert(req, 'paid_registration_pending_record', 'paid_pending_record', details);
        // Not a 2xx, so Stripe delivers the event again and the registration is completed then.
        throw new MicroserviceError('Paid registration not yet confirmed', 503, 'REGISTRATION_PENDING', {
          operation: 'stripe_webhook',
          service: STRIPE_PAYMENTS_SERVICE,
        });
    }
    logger.info(req, 'stripe_checkout_completed', 'Paid checkout handled', { event_code: metadata.eventCode, status: result.outcome });
    return 'processed';
  }

  /**
   * Refunds in full a payment no registration will be made for. Keyed on the PaymentIntent, so a redelivery refunds once. A failure to create it
   * throws, and Stripe redelivers: the event service answers refused again.
   */
  private async refundRefused(req: Request, client: StripeClientLike, paymentIntentId: string, details: Record<string, unknown>): Promise<void> {
    const refund = await client.refunds.create(
      { payment_intent: paymentIntentId, metadata: { [EVENT_PAYMENT_CANCELLATION_REFUND_KEY]: 'true' } },
      { idempotencyKey: this.hash(`refund-refused:${paymentIntentId}`) }
    );
    let state: EventPaymentRegistrationState = refund.status === 'succeeded' ? 'refunded' : 'refund_pending';
    if (refund.status === 'failed' || refund.status === 'canceled') {
      state = 'needs_attention';
    }
    // The refund may have settled already, and its event recorded `refunded`: a stale `pending` answer must not undo that.
    const latest = await client.paymentIntents.retrieve(paymentIntentId);
    if (latest.metadata?.[EVENT_PAYMENT_METADATA_KEYS.registrationState] !== 'refunded') {
      await this.setState(client, paymentIntentId, state);
      // The refund's own event may have arrived before `refund_pending` was written, and been ignored: read the ledger once more.
      if (state === 'refund_pending') {
        await this.reconcileRefunds(req, client, paymentIntentId, state);
      }
    }
    this.alert(req, 'paid_registration_refused', state, details);
  }

  /** An expired or failed checkout: the held submission is deleted. A failure propagates so Stripe redelivers. */
  private async handleCheckoutAbandoned(req: Request, session: Record<string, unknown>): Promise<'processed' | 'ignored'> {
    const holdUid = fromStripeMetadata(session['metadata'] as Record<string, string> | null)?.holdUid;
    if (!holdUid) {
      return 'ignored';
    }
    try {
      await this.registrar.discard(req, holdUid);
    } catch {
      // The upstream error names the hold in its path and body, which the error handler would log and answer with.
      throw new MicroserviceError('Held submission not discarded', 503, 'REGISTRATION_PENDING', {
        operation: 'stripe_webhook',
        service: STRIPE_PAYMENTS_SERVICE,
      });
    }
    return 'processed';
  }

  /** Best effort: the event service also expires a held submission on its own. */
  private async discardQuietly(req: Request, holdUid: string): Promise<void> {
    try {
      await this.registrar.discard(req, holdUid);
    } catch {
      logger.warning(req, 'create_event_checkout', 'Held submission not discarded; it expires on its own', {});
    }
  }

  private async setState(
    client: StripeClientLike,
    paymentIntentId: string,
    state: EventPaymentRegistrationState,
    extra: Record<string, string> = {}
  ): Promise<void> {
    await client.paymentIntents.update(paymentIntentId, { metadata: { [EVENT_PAYMENT_METADATA_KEYS.registrationState]: state, ...extra } });
  }

  /** An on-call log. Never a payment id, an email or a name. */
  private alert(req: Request, operation: string, status: string, details: Record<string, unknown> = {}): void {
    logger.error(req, operation, Date.now(), new Error('Paid registration needs a look'), { ...details, status });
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
        service: STRIPE_PAYMENTS_SERVICE,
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
