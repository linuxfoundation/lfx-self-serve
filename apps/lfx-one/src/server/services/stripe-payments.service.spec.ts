// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./event-uid-resolver.service', () => ({
  EventUidResolver: class {
    public lookUpEventId = async (_req: unknown, value: string) => (value === 'a0CPV00000AbCdE' ? 'served' : 'not_id');
    public isServedKey = async () => false;
  },
}));
vi.mock('./event-service-paid-registration.service', () => ({ EventServicePaidRegistrationService: class {} }));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: async () => false }) } }));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(), success: vi.fn() } }));
vi.mock('stripe', () => ({ default: class {} }));
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: () => 'jdoe' }));

import { STRIPE_TEST_SECRET_KEY_PREFIX } from '@lfx-one/shared/constants';
import type { PaidRegistrationQuote, PaidRegistrationRegistrar, PaidRegistrationResult, StripeClientLike } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { logger } from './logger.service';
import { StripePaymentsService } from './stripe-payments.service';

interface CheckoutParams {
  line_items: { price_data: Record<string, unknown> }[];
  metadata: Record<string, string>;
  payment_intent_data: { metadata: Record<string, string> };
}

const req = {} as Request;
// Built from parts so no secret-shaped literal sits in the repo.
const TEST_KEY = `${STRIPE_TEST_SECRET_KEY_PREFIX}fixture`;
const LIVE_KEY = ['sk', 'live', 'fixture'].join('_');
const ENV = { STRIPE_SECRET_KEY: TEST_KEY, STRIPE_WEBHOOK_SECRET: ['whsec', 'fixture'].join('_'), PCC_BASE_URL: 'https://one.example' };

const quote = (extra: Partial<PaidRegistrationQuote> = {}): PaidRegistrationQuote => ({
  eventUid: 'event-uid-1',
  holdUid: 'hold-1',
  amountMinor: 25000,
  currency: 'USD',
  ticketName: 'General',
  ...extra,
});

const makeRegistrar = (result: PaidRegistrationResult = { outcome: 'registered' }, price: Partial<PaidRegistrationQuote> = {}) => ({
  prepare: vi.fn<PaidRegistrationRegistrar['prepare']>(async () => quote(price)),
  register: vi.fn<PaidRegistrationRegistrar['register']>(async () => result),
  discard: vi.fn<PaidRegistrationRegistrar['discard']>(async () => undefined),
});

const makeClient = (overrides: Partial<StripeClientLike> = {}) => {
  const create = vi.fn<StripeClientLike['checkout']['sessions']['create']>(async () => ({ id: 'cs_test_1', url: 'https://checkout.stripe.example/pay' }));
  const client = {
    checkout: { sessions: { create, retrieve: vi.fn() } },
    paymentIntents: {
      retrieve: vi.fn(async () => ({ id: 'pi_1', metadata: {} })),
      update: vi.fn(async () => ({})),
      search: vi.fn(() => ({ autoPagingToArray: async () => [] })),
    },
    refunds: { create: vi.fn(async () => ({ id: 're_1', status: 'succeeded' })), list: vi.fn(() => ({ autoPagingToArray: async () => [] })) },
    disputes: { list: vi.fn() },
    webhooks: { constructEvent: vi.fn() },
    ...overrides,
  } as unknown as StripeClientLike;
  return { client, create };
};

const service = (
  opts: {
    client?: StripeClientLike;
    env?: NodeJS.ProcessEnv;
    enabled?: boolean;
    registrar?: PaidRegistrationRegistrar;
    registration?: boolean;
    eventIds?: ConstructorParameters<typeof StripePaymentsService>[0] extends infer D ? (D extends { eventIds?: infer E } ? E : never) : never;
  } = {}
) =>
  new StripePaymentsService({
    client: () => opts.client ?? makeClient().client,
    env: opts.env ?? ENV,
    flags: { isFlagEnabled: vi.fn(async (_req, key) => (key === 'event-registration' ? (opts.registration ?? true) : (opts.enabled ?? true))) },
    registrar: opts.registrar ?? makeRegistrar(),
    ...(opts.eventIds ? { eventIds: opts.eventIds } : {}),
  });

const body = {
  registrationTypeId: 'rt-1',
  registrationDraftId: 'draft-12345678',
  admissionItemId: 'item-1',
  formRevision: 'rev-1',
  answers: [],
};

beforeEach(() => vi.clearAllMocks());

describe('createCheckoutSession', () => {
  it('prices from the server, ignoring any client price, and writes the D2 metadata', async () => {
    const { client, create } = makeClient();
    const result = await service({ client }).createCheckoutSession(req, 'evt-2027', { ...body, price: 1 } as never);

    expect(result).toEqual({ url: 'https://checkout.stripe.example/pay', sessionId: 'cs_test_1' });
    const params = create.mock.calls[0]?.[0] as unknown as CheckoutParams;
    expect(params.line_items[0]?.price_data).toMatchObject({ currency: 'usd', unit_amount: 25000 });
    expect(params.metadata).toMatchObject({
      lfx_event_code: 'evt-2027',
      lfx_event_slug: 'evt-2027',
      lfx_event_uid: 'event-uid-1',
      lfx_hold_uid: 'hold-1',
      lfx_registration_type_id: 'rt-1',
      lfx_lfid: 'jdoe',
      lfx_registration_draft_id: 'draft-12345678',
      lfx_registered_by: 'jdoe',
    });
    expect(JSON.stringify(params.metadata)).not.toMatch(/@/);
    expect(params.payment_intent_data.metadata).toEqual(params.metadata);
  });

  it('is a 404 while the flag is off and never reaches Stripe', async () => {
    const { client, create } = makeClient();
    await expect(service({ client, enabled: false }).createCheckoutSession(req, 'evt-2027', body)).rejects.toMatchObject({ statusCode: 404 });
    expect(create).not.toHaveBeenCalled();
  });

  it('is a 404 for someone who may not register here, and holds nothing', async () => {
    const registrar = makeRegistrar();
    await expect(service({ registrar, registration: false }).createCheckoutSession(req, 'evt-2027', body)).rejects.toMatchObject({ statusCode: 404 });
    expect(registrar.prepare).not.toHaveBeenCalled();
  });

  it('takes an event id as the route key, without lowercasing it', async () => {
    const registrar = makeRegistrar();
    await service({ registrar }).createCheckoutSession(req, 'a0CPV00000AbCdE', body);
    expect(registrar.prepare).toHaveBeenCalledWith(req, 'a0CPV00000AbCdE', body);
  });

  it.each([[LIVE_KEY], [''], [undefined]])('refuses a non-test key (%s)', async (key) => {
    const { client, create } = makeClient();
    const env = { ...ENV, STRIPE_SECRET_KEY: key } as NodeJS.ProcessEnv;
    await expect(service({ client, env }).createCheckoutSession(req, 'evt-2027', body)).rejects.toMatchObject({ statusCode: 503 });
    expect(create).not.toHaveBeenCalled();
  });

  it('charges what the event service priced, and keeps the held submission on the session', async () => {
    const { client, create } = makeClient();
    const registrar = makeRegistrar({ outcome: 'registered' }, { currency: 'JPY', amountMinor: 5000 });
    await service({ client, registrar }).createCheckoutSession(req, 'evt-2027', body);
    const params = create.mock.calls[0]?.[0] as unknown as CheckoutParams & { payment_method_types: string[]; success_url: string; expires_at: number };

    expect(registrar.prepare).toHaveBeenCalledWith(req, 'evt-2027', body);
    expect(params.line_items[0]?.price_data).toMatchObject({ currency: 'jpy', unit_amount: 5000 });
    expect(params.payment_method_types).toEqual(['card']);
    expect(params.metadata).toMatchObject({ lfx_hold_uid: 'hold-1', lfx_event_uid: 'event-uid-1', lfx_event_code: 'evt-2027' });
    expect(params.success_url).toContain('session_id={CHECKOUT_SESSION_ID}');
    expect(params.expires_at).toBeGreaterThan(Date.now() / 1000 + 30 * 60);
  });

  it('codes a slug the reconciliation could not export with the event id', async () => {
    const { client, create } = makeClient();
    await service({ client }).createCheckoutSession(req, `a${'b'.repeat(70)}`, body);
    expect((create.mock.calls[0]?.[0] as unknown as CheckoutParams).metadata['lfx_event_code']).toBe('event-uid-1');
  });

  it('discards the held submission when no session could be opened', async () => {
    const { client, create } = makeClient();
    create.mockRejectedValue(new Error('stripe down'));
    const registrar = makeRegistrar();
    await expect(service({ client, registrar }).createCheckoutSession(req, 'evt-2027', body)).rejects.toMatchObject({ statusCode: 502 });
    expect(registrar.discard).toHaveBeenCalledWith(req, 'hold-1');
  });

  it('refuses a second checkout for a draft that already has a succeeded payment', async () => {
    const { client, create } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue({ autoPagingToArray: async () => [{ id: 'pi_paid', metadata: {} }] });
    await expect(service({ client }).createCheckoutSession(req, 'evt-2027', body)).rejects.toMatchObject({
      statusCode: 409,
      code: 'REGISTRATION_ALREADY_PAID',
    });
    expect(create).not.toHaveBeenCalled();
    const query = (client.paymentIntents.search as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { query: string };
    expect(query.query).toContain(`'${body.registrationDraftId}'`);
    // Scoped to the signed-in user and the event, so a draft id held by someone else is never probed.
    expect(query.query).toContain("metadata['lfx_lfid']:");
    expect(query.query).toContain("metadata['lfx_event_slug']:'evt-2027'");
  });

  it('allows a new checkout once the draft payment is refunded, with its own idempotency key', async () => {
    const { client, create } = makeClient();
    const search = client.paymentIntents.search as ReturnType<typeof vi.fn>;
    const registrar = makeRegistrar();
    registrar.prepare.mockResolvedValueOnce(quote()).mockResolvedValueOnce(quote({ holdUid: 'hold-2' }));
    await service({ client, registrar }).createCheckoutSession(req, 'evt-2027', body);
    search.mockReturnValue({ autoPagingToArray: async () => [{ id: 'pi_old', metadata: { lfx_registration_state: 'refunded' } }] });
    await expect(service({ client, registrar }).createCheckoutSession(req, 'evt-2027', body)).resolves.toMatchObject({ sessionId: 'cs_test_1' });
    const keys = create.mock.calls.map((call) => (call[1] as { idempotencyKey: string }).idempotencyKey);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('refuses a three-decimal currency instead of charging the wrong amount', async () => {
    const { client, create } = makeClient();
    const registrar = makeRegistrar({ outcome: 'registered' }, { currency: 'KWD' });
    await expect(service({ client, registrar }).createCheckoutSession(req, 'evt-2027', body)).rejects.toMatchObject({ statusCode: 404 });
    expect(create).not.toHaveBeenCalled();
    expect(registrar.discard).toHaveBeenCalled();
  });

  it('turns a Stripe failure into a 502 that carries no payment id', async () => {
    const { client, create } = makeClient();
    create.mockRejectedValue(Object.assign(new Error("No such payment_intent: 'pi_secret'"), { type: 'StripeInvalidRequestError', code: 'resource_missing' }));
    const error = await service({ client })
      .createCheckoutSession(req, 'evt-2027', body)
      .catch((e) => e);
    expect(error).toMatchObject({ statusCode: 502, code: 'PAYMENTS_UNAVAILABLE' });
    expect(JSON.stringify([error.message, vi.mocked(logger.warning).mock.calls])).not.toMatch(/pi_secret/);
  });

  it('refuses on-behalf-of and an incomplete submission before holding anything', async () => {
    const registrar = makeRegistrar();
    await expect(service({ registrar }).createCheckoutSession(req, 'evt-2027', { ...body, onBehalfOf: 'someone' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service({ registrar }).createCheckoutSession(req, 'evt-2027', { ...body, formRevision: '' })).rejects.toMatchObject({ statusCode: 400 });
    expect(registrar.prepare).not.toHaveBeenCalled();
  });
});

describe('webhook', () => {
  const session = {
    id: 'cs_test_1',
    payment_status: 'paid',
    payment_intent: 'pi_1',
    amount_total: 25000,
    currency: 'usd',
    metadata: {
      lfx_event_code: 'EVT1',
      lfx_event_slug: 'evt-2027',
      lfx_registration_type_id: 'rt-1',
      lfx_lfid: 'jdoe',
      lfx_registration_draft_id: 'draft-12345678',
      lfx_event_uid: 'event-uid-1',
      lfx_hold_uid: 'hold-1',
    },
  };
  const completed = { id: 'evt_1', type: 'checkout.session.completed', data: { object: session } };

  it('keeps a missing or live key a 503 instead of calling it a bad signature', () => {
    const env = { ...ENV, STRIPE_SECRET_KEY: LIVE_KEY } as NodeJS.ProcessEnv;
    const svc = new StripePaymentsService({ env });
    expect(() => svc.verifyWebhook(Buffer.from('{}'), 't=1,v1=sig')).toThrowError(expect.objectContaining({ statusCode: 503 }));
  });

  it('rejects a bad signature with a 400', () => {
    const { client } = makeClient();
    (client.webhooks.constructEvent as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('bad');
    });
    expect(() => service({ client }).verifyWebhook(Buffer.from('{}'), 't=1,v1=bad')).toThrowError(expect.objectContaining({ statusCode: 400 }));
    expect(() => service({ client }).verifyWebhook(Buffer.from('{}'), undefined)).toThrowError(expect.objectContaining({ statusCode: 400 }));
    expect(() => service({ client }).verifyWebhook({ parsed: true }, 'sig')).toThrowError(expect.objectContaining({ statusCode: 400 }));
  });

  it('registers with the amount paid and records the Cvent attendee and registration ids', async () => {
    const { client } = makeClient();
    const registrar = makeRegistrar({ outcome: 'registered', registrationUid: 'reg-1', cventAttendeeId: 'att-1' });
    await expect(service({ client, registrar }).handleWebhookEvent(req, completed)).resolves.toBe('processed');

    expect(registrar.register).toHaveBeenCalledWith(req, expect.objectContaining({ holdUid: 'hold-1', lfid: 'jdoe' }), {
      paymentIntentId: 'pi_1',
      amountMinor: 25000,
      currency: 'usd',
    });
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', {
      metadata: { lfx_registration_state: 'registered', lfx_registration_uid: 'reg-1', lfx_cvent_attendee_id: 'att-1' },
    });
    expect(client.refunds.create).not.toHaveBeenCalled();
  });

  it('refunds in full a payment the event service refuses, and logs no ids', async () => {
    const { client } = makeClient();
    const registrar = makeRegistrar({ outcome: 'refused', reason: 'price_mismatch' });
    await expect(service({ client, registrar }).handleWebhookEvent(req, completed)).resolves.toBe('processed');

    expect(client.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_1', metadata: { lfx_cancellation_refund: 'true' } },
      { idempotencyKey: expect.any(String) }
    );
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refunded' } });
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toMatch(/pi_1|cs_test_1|jdoe/);
  });

  it('keeps a refused payment as refund_pending until the refund settles', async () => {
    const { client } = makeClient();
    (client.refunds.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 're_1', status: 'pending' });
    await service({ client, registrar: makeRegistrar({ outcome: 'refused' }) }).handleWebhookEvent(req, completed);
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refund_pending' } });
  });

  it('flags a refund that failed before refund_pending was written', async () => {
    const { client } = makeClient();
    (client.refunds.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 're_1', status: 'pending' });
    (client.refunds.list as ReturnType<typeof vi.fn>).mockReturnValue({
      autoPagingToArray: async () => [{ id: 're_1', status: 'failed', metadata: { lfx_cancellation_refund: 'true' } }],
    });
    await service({ client, registrar: makeRegistrar({ outcome: 'refused' }) }).handleWebhookEvent(req, completed);
    expect(client.paymentIntents.update).toHaveBeenLastCalledWith('pi_1', { metadata: { lfx_registration_state: 'needs_attention' } });
  });

  it('keeps a registration another delivery recorded while this one got no answer', async () => {
    const { client } = makeClient();
    (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ id: 'pi_1', metadata: { lfx_registration_draft_id: 'draft-12345678' } })
      .mockResolvedValue({ id: 'pi_1', metadata: { lfx_registration_state: 'registered' } });
    await expect(service({ client, registrar: makeRegistrar({ outcome: 'pending' }) }).handleWebhookEvent(req, completed)).resolves.toBe('processed');
    expect(client.paymentIntents.update).not.toHaveBeenCalled();
  });

  it('does not move a payment already marked refunded back to refund_pending', async () => {
    const { client } = makeClient();
    (client.refunds.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 're_1', status: 'pending' });
    (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'pi_1', metadata: { lfx_registration_state: 'refunded' } });
    await service({ client, registrar: makeRegistrar({ outcome: 'refused' }) }).handleWebhookEvent(req, completed);
    expect(client.paymentIntents.update).not.toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refund_pending' } });
  });

  it('records nothing when the refund cannot be made, so Stripe redelivers', async () => {
    const { client } = makeClient();
    (client.refunds.create as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('stripe down'));
    await expect(service({ client, registrar: makeRegistrar({ outcome: 'refused' }) }).handleWebhookEvent(req, completed)).rejects.toMatchObject({
      statusCode: 502,
    });
    expect(client.paymentIntents.update).not.toHaveBeenCalled();
  });

  it.each([
    ['pending', makeRegistrar({ outcome: 'pending' })],
    ['unreachable', { ...makeRegistrar(), register: vi.fn(async () => Promise.reject(Object.assign(new Error('down'), { statusCode: 503 }))) }],
  ])('parks a registration that is %s and answers 503 so Stripe redelivers', async (_, registrar) => {
    const { client } = makeClient();
    await expect(service({ client, registrar }).handleWebhookEvent(req, completed)).rejects.toMatchObject({ statusCode: 503 });
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'paid_pending_record' } });
    expect(client.refunds.create).not.toHaveBeenCalled();
  });

  it('tries a parked payment again on redelivery', async () => {
    const { client } = makeClient();
    (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'pi_1', metadata: { lfx_registration_state: 'paid_pending_record' } });
    const registrar = makeRegistrar();
    await service({ client, registrar }).handleWebhookEvent(req, completed);
    expect(registrar.register).toHaveBeenCalledOnce();
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'registered' } });
  });

  it('flags a payment an operator has to decide on, without refunding it', async () => {
    const { client } = makeClient();
    await service({ client, registrar: makeRegistrar({ outcome: 'attention' }) }).handleWebhookEvent(req, completed);
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'needs_attention' } });
    expect(client.refunds.create).not.toHaveBeenCalled();
  });

  it.each(['checkout.session.expired', 'checkout.session.async_payment_failed'])('discards the held submission on %s', async (type) => {
    const registrar = makeRegistrar();
    await expect(service({ registrar }).handleWebhookEvent(req, { ...completed, type })).resolves.toBe('processed');
    expect(registrar.discard).toHaveBeenCalledWith(req, 'hold-1');
  });

  it('never overwrites a refunded state that settled while the registrar was running', async () => {
    const { client } = makeClient();
    (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ id: 'pi_1', metadata: {} })
      .mockResolvedValueOnce({ id: 'pi_1', metadata: { lfx_registration_state: 'refunded' } });
    await expect(service({ client }).handleWebhookEvent(req, completed)).resolves.toBe('processed');

    expect(client.paymentIntents.update).not.toHaveBeenCalled();
  });

  it('lets the event service arbitrate a second payment for a draft, and refunds the one it refuses', async () => {
    const { client } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue({
      autoPagingToArray: async () => [{ id: 'pi_first', metadata: { lfx_registration_state: 'paid_pending_record' } }],
    });
    const registrar = makeRegistrar({ outcome: 'refused', reason: 'already_registered' });

    await expect(service({ client, registrar }).handleWebhookEvent(req, completed)).resolves.toBe('processed');
    expect(registrar.register).toHaveBeenCalled();
    expect(client.refunds.create).toHaveBeenCalled();
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refunded' } });
    expect(vi.mocked(logger.error).mock.calls[0]?.[1]).toBe('duplicate_paid_registration');
  });

  it('ignores refunded and duplicate payments when looking for a sibling, and scopes the search to the payer and event', async () => {
    const { client } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue({
      autoPagingToArray: async () => [
        { id: 'pi_old', metadata: { lfx_registration_state: 'refunded' } },
        { id: 'pi_dup', metadata: { lfx_registration_state: 'duplicate_payment' } },
      ],
    });
    const registrar = makeRegistrar();
    await service({ client, registrar }).handleWebhookEvent(req, completed);
    const { query } = (client.paymentIntents.search as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { query: string };
    expect(query).toContain("metadata['lfx_lfid']:");
    expect(query).toContain("metadata['lfx_event_slug']:");
    expect(registrar.register).toHaveBeenCalledOnce();
  });

  it('is a no-op for a duplicate delivery', async () => {
    const { client } = makeClient();
    (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'pi_1', metadata: { lfx_registration_state: 'registered' } });
    const registrar = makeRegistrar();

    await expect(service({ client, registrar }).handleWebhookEvent(req, completed)).resolves.toBe('duplicate');
    expect(registrar.register).not.toHaveBeenCalled();
    expect(client.paymentIntents.update).not.toHaveBeenCalled();
  });

  it('lets a failure to write the state propagate so Stripe redelivers', async () => {
    const { client } = makeClient();
    (client.paymentIntents.update as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('stripe down'));
    await expect(service({ client }).handleWebhookEvent(req, completed)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('never acts on a live-mode event', async () => {
    const registrar = makeRegistrar();
    await expect(service({ registrar }).handleWebhookEvent(req, { ...completed, livemode: true })).resolves.toBe('ignored');
    expect(registrar.register).not.toHaveBeenCalled();
  });

  it('ignores unpaid sessions, foreign sessions and unknown events', async () => {
    const svc = service();
    await expect(svc.handleWebhookEvent(req, { ...completed, data: { object: { ...session, payment_status: 'unpaid' } } })).resolves.toBe('ignored');
    await expect(svc.handleWebhookEvent(req, { ...completed, data: { object: { ...session, metadata: {} } } })).resolves.toBe('ignored');
    await expect(svc.handleWebhookEvent(req, { id: 'e', type: 'customer.created', data: { object: {} } })).resolves.toBe('ignored');
    await expect(svc.handleWebhookEvent(req, { id: 'e', type: 'charge.refunded', data: { object: {} } })).resolves.toBe('ignored');
  });

  describe('charge.refunded / refund.updated', () => {
    const refunded = { id: 'e', type: 'charge.refunded', data: { object: { payment_intent: 'pi_1', amount_refunded: 9400 } } };
    const updated = { id: 'e', type: 'refund.updated', data: { object: { id: 're_1', payment_intent: 'pi_1', status: 'succeeded' } } };
    const draftIntent = { id: 'pi_1', metadata: { lfx_registration_draft_id: 'draft-1' } };
    const withRefunds = (statuses: string[]) => {
      const { client } = makeClient();
      (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>).mockResolvedValue(draftIntent);
      (client.refunds.list as ReturnType<typeof vi.fn>).mockReturnValue({
        autoPagingToArray: async () =>
          statuses.map((status, i) => ({ id: `re_${i}`, created: 1, amount: 1, currency: 'usd', status, metadata: { lfx_cancellation_refund: 'true' } })),
      });
      return client;
    };

    it('marks the payment refunded once a refund has succeeded', async () => {
      const client = withRefunds(['succeeded']);
      await expect(service({ client }).handleWebhookEvent(req, refunded)).resolves.toBe('processed');
      expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refunded' } });
    });

    it('keeps a pending refund from freeing the draft, then frees it when refund.updated reports success', async () => {
      const pending = withRefunds(['pending']);
      await expect(service({ client: pending }).handleWebhookEvent(req, refunded)).resolves.toBe('ignored');
      expect(pending.paymentIntents.update).not.toHaveBeenCalled();

      const settled = withRefunds(['succeeded']);
      await expect(service({ client: settled }).handleWebhookEvent(req, updated)).resolves.toBe('processed');
      expect(settled.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refunded' } });
    });

    it('keeps a partial adjustment that is not a cancellation refund from freeing the draft', async () => {
      const client = withRefunds(['succeeded']);
      (client.refunds.list as ReturnType<typeof vi.fn>).mockReturnValue({
        autoPagingToArray: async () => [{ id: 're_x', created: 1, amount: 1, currency: 'usd', status: 'succeeded', metadata: {} }],
      });
      await expect(service({ client }).handleWebhookEvent(req, refunded)).resolves.toBe('ignored');
      expect(client.paymentIntents.update).not.toHaveBeenCalled();
    });

    it('does not free the draft when the refund failed or was cancelled', async () => {
      for (const status of ['failed', 'canceled']) {
        const client = withRefunds([status]);
        await expect(service({ client }).handleWebhookEvent(req, { ...updated, data: { object: { ...updated.data.object, status } } })).resolves.toBe(
          'ignored'
        );
        expect(client.paymentIntents.update).not.toHaveBeenCalled();
      }
    });

    it('leaves charges this flow did not create, and already refunded ones, alone', async () => {
      const { client } = makeClient();
      const retrieve = client.paymentIntents.retrieve as ReturnType<typeof vi.fn>;
      retrieve.mockResolvedValueOnce({ id: 'pi_1', metadata: {} });
      await expect(service({ client }).handleWebhookEvent(req, refunded)).resolves.toBe('ignored');
      retrieve.mockResolvedValueOnce({ id: 'pi_1', metadata: { lfx_registration_draft_id: 'draft-1', lfx_registration_state: 'refunded' } });
      await expect(service({ client }).handleWebhookEvent(req, refunded)).resolves.toBe('ignored');
      expect(client.paymentIntents.update).not.toHaveBeenCalled();
      expect(client.refunds.list).not.toHaveBeenCalled();
    });
  });
});

describe('getCheckoutStatus', () => {
  const returned = (state?: string, lfid = 'jdoe') => {
    const { client } = makeClient();
    (client.checkout.sessions.retrieve as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'cs_test_1',
      payment_intent: 'pi_1',
      metadata: { lfx_lfid: lfid, lfx_event_slug: 'evt-2027', lfx_event_uid: 'uid-2027' },
    });
    (client.paymentIntents.retrieve as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'pi_1', metadata: state ? { lfx_registration_state: state } : {} });
    return client;
  };

  it.each([
    [undefined, 'pending'],
    ['paid_pending_record', 'pending'],
    ['registered', 'registered'],
    ['refunded', 'refunded'],
    ['refund_pending', 'refunding'],
    ['needs_attention', 'attention'],
    ['duplicate_payment', 'attention'],
  ])('answers the payer for state %s with %s', async (state, status) => {
    await expect(service({ client: returned(state) }).getCheckoutStatus(req, 'evt-2027', 'cs_test_1')).resolves.toEqual({ status });
  });

  it('answers under another key of the same event', async () => {
    const eventIds = { lookUpEventId: vi.fn(), isServedKey: vi.fn(), resolve: vi.fn(async () => ({ eventUid: 'uid-2027' })) };
    await expect(service({ client: returned('registered'), eventIds }).getCheckoutStatus(req, 'evt-canonical', 'cs_test_1')).resolves.toEqual({
      status: 'registered',
    });
  });

  it('is a 404 for a session id Stripe does not know', async () => {
    const client = returned('registered');
    (client.checkout.sessions.retrieve as ReturnType<typeof vi.fn>).mockRejectedValue({ type: 'StripeInvalidRequestError', code: 'resource_missing' });
    await expect(service({ client }).getCheckoutStatus(req, 'evt-2027', 'cs_test_gone')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('still answers the payer once new checkouts are switched off', async () => {
    await expect(service({ client: returned('registered'), enabled: false }).getCheckoutStatus(req, 'evt-2027', 'cs_test_1')).resolves.toEqual({
      status: 'registered',
    });
  });

  it('is a 404 for anyone else, and for an id that is not a session', async () => {
    await expect(service({ client: returned('registered', 'someone') }).getCheckoutStatus(req, 'evt-2027', 'cs_test_1')).rejects.toMatchObject({
      statusCode: 404,
    });
    const eventIds = { lookUpEventId: vi.fn(), isServedKey: vi.fn(), resolve: vi.fn(async () => ({ eventUid: 'uid-other' })) };
    await expect(service({ client: returned('registered'), eventIds }).getCheckoutStatus(req, 'EVT-2027', 'cs_test_1')).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(service().getCheckoutStatus(req, 'evt-2027', '../x')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('refundPayment', () => {
  const NOW = new Date('2027-03-01T00:00:00Z');
  const withClock = (client: StripeClientLike) => new StripePaymentsService({ client: () => client, env: ENV, now: () => NOW });

  it('refuses inside the window and never reaches Stripe', async () => {
    const { client } = makeClient();
    await expect(withClock(client).refundPayment('pi_1', 10000, '2027-03-05T00:00:00Z')).rejects.toMatchObject({ statusCode: 409, code: 'REFUND_NOT_ALLOWED' });
    expect(client.refunds.create).not.toHaveBeenCalled();
  });

  it('refunds 94 percent outside the window', async () => {
    const { client } = makeClient();
    await expect(withClock(client).refundPayment('pi_1', 10000, '2027-06-01T00:00:00Z')).resolves.toEqual({
      refundId: 're_1',
      amountMinor: 9400,
      status: 'succeeded',
    });
    expect(client.refunds.create).toHaveBeenCalledWith(
      { payment_intent: 'pi_1', amount: 9400, metadata: { lfx_cancellation_refund: 'true' } },
      expect.any(Object)
    );
    // The draft is freed for a new checkout once its payment is marked refunded.
    expect(client.paymentIntents.update).toHaveBeenCalledWith('pi_1', { metadata: { lfx_registration_state: 'refunded' } });
  });

  it('keeps the draft held while the refund is still pending', async () => {
    const { client } = makeClient();
    (client.refunds.create as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 're_2', status: 'pending' });
    await expect(withClock(client).refundPayment('pi_1', 10000, '2027-06-01T00:00:00Z')).resolves.toMatchObject({ refundId: 're_2', status: 'pending' });
    expect(client.paymentIntents.update).not.toHaveBeenCalled();
  });
});

describe('getReconciliation', () => {
  const page = <T>(items: T[]) => ({ autoPagingToArray: async () => items });
  const MARCH = Date.UTC(2027, 2, 10) / 1000;
  const APRIL = Date.UTC(2027, 3, 10) / 1000;
  const intentWith = (charge: Record<string, unknown>) =>
    page([{ id: 'pi_1', metadata: {}, currency: 'eur', latest_charge: { id: 'ch_1', currency: 'eur', amount_captured: 50000, ...charge } }]);

  it('builds the F18 row in the settlement currency, fees and all', async () => {
    const { client } = makeClient();
    // A EUR ticket on an account that settles in USD: amount and fee must both be the USD balance-transaction figures.
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(
      intentWith({ created: MARCH, disputed: true, amount_refunded: 47000, balance_transaction: { amount: 54000, fee: 1500, currency: 'usd', created: MARCH } })
    );
    (client.refunds.list as ReturnType<typeof vi.fn>).mockReturnValue(
      page([
        {
          id: 're_1',
          created: MARCH,
          amount: 47000,
          currency: 'eur',
          status: 'succeeded',
          balance_transaction: { amount: -50760, fee: 0, currency: 'usd', created: MARCH },
        },
      ])
    );
    (client.disputes.list as ReturnType<typeof vi.fn>).mockReturnValue(
      page([
        {
          id: 'dp_1',
          created: MARCH,
          amount: 50000,
          currency: 'eur',
          status: 'lost',
          charge: 'ch_1',
          balance_transactions: [{ amount: -54000, fee: 1500, currency: 'usd', created: MARCH }],
        },
      ])
    );

    const result = await service({ client }).getReconciliation('EVT1', '2027-03');
    expect(result.rows).toEqual([
      {
        eventCode: 'EVT1',
        month: '2027-03',
        currency: 'USD',
        cardRevenueMinor: 54000,
        refundsMinor: 50760,
        disputes: [{ chargeId: 'ch_1', amountMinor: 54000, status: 'lost' }],
        disputesMinor: 54000,
        feesMinor: 3000,
        netMinor: -53760,
      },
    ]);
  });

  it('books a dispute opened in March and won in April in each month it moved', async () => {
    const { client } = makeClient();
    const withdrawal = { amount: -50000, fee: 1500, currency: 'usd', created: MARCH };
    const reinstatement = { amount: 50000, fee: 0, currency: 'usd', created: APRIL };
    const read = async (month: string) => {
      (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(
        intentWith({ created: MARCH, disputed: true, balance_transaction: { amount: 50000, fee: 1500, currency: 'usd', created: MARCH } })
      );
      (client.disputes.list as ReturnType<typeof vi.fn>).mockReturnValue(
        page([{ id: 'dp_1', created: MARCH, amount: 50000, currency: 'usd', status: 'won', charge: 'ch_1', balance_transactions: [withdrawal, reinstatement] }])
      );
      return (await service({ client }).getReconciliation('EVT1', month)).rows[0];
    };

    expect(await read('2027-03')).toMatchObject({ cardRevenueMinor: 50000, disputesMinor: 50000, feesMinor: 3000, netMinor: -3000 });
    expect(await read('2027-04')).toMatchObject({ cardRevenueMinor: 0, disputesMinor: -50000, netMinor: 50000 });
  });

  it('reads disputes without an expansion, since their balance transactions are already full objects', async () => {
    const { client } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(
      intentWith({ created: MARCH, disputed: true, balance_transaction: { amount: 50000, fee: 1500, currency: 'usd', created: MARCH } })
    );
    (client.disputes.list as ReturnType<typeof vi.fn>).mockReturnValue(
      page([{ id: 'dp_1', created: MARCH, amount: 50000, currency: 'usd', status: 'lost', charge: 'ch_1', balance_transactions: [] }])
    );

    await service({ client }).getReconciliation('EVT1', '2027-03');

    expect(client.disputes.list).toHaveBeenCalledTimes(1);
    expect((client.disputes.list as ReturnType<typeof vi.fn>).mock.calls[0][0]).not.toHaveProperty('expand');
  });

  it('counts nothing for a dispute that never withdrew funds', async () => {
    const { client } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(
      intentWith({ created: MARCH, disputed: true, balance_transaction: { amount: 50000, fee: 1500, currency: 'usd', created: MARCH } })
    );
    (client.disputes.list as ReturnType<typeof vi.fn>).mockReturnValue(
      page([{ id: 'dp_1', created: MARCH, amount: 50000, currency: 'usd', status: 'warning_closed', charge: 'ch_1', balance_transactions: [] }])
    );
    const [row] = (await service({ client }).getReconciliation('EVT1', '2027-03')).rows;
    expect(row).toMatchObject({ disputesMinor: 0, netMinor: 48500 });
  });

  it('leaves out activity from other months and rejects a malformed query', async () => {
    const { client } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(
      intentWith({ created: Date.UTC(2027, 0, 5) / 1000, balance_transaction: { amount: 100, fee: 3, currency: 'usd', created: Date.UTC(2027, 0, 5) / 1000 } })
    );

    await expect(service({ client }).getReconciliation('EVT1', '2027-03')).resolves.toMatchObject({ rows: [] });
    await expect(service({ client }).getReconciliation("x' OR 1", '2027-03')).rejects.toMatchObject({ statusCode: 400 });
    await expect(service({ client }).getReconciliation('EVT1', '2027-13')).rejects.toMatchObject({ statusCode: 400 });
  });

  it('ignores a charge without a ledger entry in another month but refuses one booked in the requested month', async () => {
    const { client } = makeClient();
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(intentWith({ created: APRIL, balance_transaction: null }));
    await expect(service({ client }).getReconciliation('EVT1', '2027-03')).resolves.toMatchObject({ rows: [] });
    await expect(service({ client }).getReconciliation('EVT1', '2027-04')).rejects.toMatchObject({ statusCode: 502, code: 'RECONCILIATION_INCOMPLETE' });
  });

  it('refuses an export when a succeeded refund has no ledger entry or the refund list overflows', async () => {
    const { client } = makeClient();
    const charge = { created: MARCH, amount_refunded: 100, balance_transaction: { amount: 50000, fee: 1500, currency: 'usd', created: MARCH } };
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(intentWith(charge));
    (client.refunds.list as ReturnType<typeof vi.fn>).mockReturnValue(
      page([{ id: 're_1', created: MARCH, amount: 100, currency: 'usd', status: 'succeeded', balance_transaction: null }])
    );
    await expect(service({ client }).getReconciliation('EVT1', '2027-03')).rejects.toMatchObject({ code: 'RECONCILIATION_INCOMPLETE' });

    (client.refunds.list as ReturnType<typeof vi.fn>).mockReturnValue(
      page(Array.from({ length: 101 }, (_, i) => ({ id: `re_${i}`, created: MARCH, amount: 1, currency: 'usd', status: 'pending' })))
    );
    await expect(service({ client }).getReconciliation('EVT1', '2027-03')).rejects.toMatchObject({ code: 'RECONCILIATION_INCOMPLETE' });
  });

  it('only refuses an export larger than the cap, not one exactly at it', async () => {
    const { client } = makeClient();
    const many = (count: number) => page(Array.from({ length: count }, (_, i) => ({ id: `pi_${i}`, metadata: {}, currency: 'usd', latest_charge: null })));
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(many(5000));
    await expect(service({ client }).getReconciliation('EVT1', '2027-03')).resolves.toMatchObject({ rows: [] });
    (client.paymentIntents.search as ReturnType<typeof vi.fn>).mockReturnValue(many(5001));
    await expect(service({ client }).getReconciliation('EVT1', '2027-03')).rejects.toMatchObject({ statusCode: 413 });
  });
});
