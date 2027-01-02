// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  getPageState: vi.fn(),
  register: vi.fn(),
  registerOnBehalf: vi.fn(),
  getStatus: vi.fn(),
  cancel: vi.fn(),
  eventSiteUrl: vi.fn(),
  checkDiscount: vi.fn(),
}));
vi.mock('../services/event-service-registration.service', () => ({
  EventServiceRegistrationService: class {
    public getPageState = service.getPageState;
    public register = service.register;
    public registerOnBehalf = service.registerOnBehalf;
    public getStatus = service.getStatus;
    public cancel = service.cancel;
    public eventSiteUrl = service.eventSiteUrl;
    public checkDiscount = service.checkDiscount;
  },
}));
const flag = vi.hoisted(() => ({ enabled: true, discounts: true, payments: false }));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: {
    getInstance: () => ({
      isFlagEnabled: async (_req: unknown, key: string) => {
        if (key === 'event-payments-stripe') return flag.payments;
        return key === 'event-registration-discounts' ? flag.discounts : flag.enabled;
      },
    }),
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

import { MicroserviceError } from '../errors';
import { logger } from '../services/logger.service';
import { EventServiceRegistrationController } from './event-service-registration.controller';

const KEY = '0b9f6a1e-4c1d-4e0a-9d7e-111111111111';

function call(
  overrides: { params?: Record<string, string>; headers?: Record<string, string>; body?: unknown; impersonating?: boolean; query?: Record<string, string> } = {}
) {
  const req = {
    ...(overrides.impersonating ? { impersonationActive: true } : {}),
    oidc: { user: { sub: 'auth0|u' } },
    params: { slug: 'summit', ...(overrides.params ?? {}) },
    query: overrides.query ?? {},
    body: overrides.body ?? { registrationTypeId: 't', admissionItemId: 'a', formRevision: 'r', answers: [] },
    header: (name: string) => (overrides.headers ?? { 'Idempotency-Key': KEY })[name],
  } as never;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis(), setHeader: vi.fn() };
  const next = vi.fn();
  return { req, res, next };
}

describe('EventServiceRegistrationController', () => {
  const controller = new EventServiceRegistrationController();
  beforeEach(() => {
    vi.clearAllMocks();
    flag.enabled = true;
    flag.discounts = true;
    flag.payments = false;
  });

  describe('the event header read (#8130)', () => {
    const publicEvents = { getPublicEvent: vi.fn() };
    const withLook = new EventServiceRegistrationController(undefined, undefined, publicEvents);
    const event = { slug: 'summit', name: 'Test Summit' };

    it('is not found without event-registration, and reads nothing', async () => {
      flag.enabled = false;
      const { req, res, next } = call();
      await withLook.getLook(req, res as never, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
      expect(publicEvents.getPublicEvent).not.toHaveBeenCalled();
    });

    it('answers with the public event read', async () => {
      publicEvents.getPublicEvent.mockResolvedValue(event);
      const { req, res, next } = call();
      await withLook.getLook(req, res as never, next);

      expect(res.json).toHaveBeenCalledWith({ event, publicPage: true });
    });

    it('answers with no event when the read fails', async () => {
      publicEvents.getPublicEvent.mockRejectedValue(new Error('down'));
      const { req, res, next } = call();
      await withLook.getLook(req, res as never, next);

      expect(res.json).toHaveBeenCalledWith({ event: null, publicPage: false });
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('an LFX event ID in place of the slug (#7822)', () => {
    const ID = 'a0AMockEventId0001';
    const withIds = new EventServiceRegistrationController(undefined, {
      lookUpEventId: async (_req: unknown, value: string) => (value === ID ? 'served' : 'not_id'),
      isServedKey: async () => false,
    });

    it.each([
      [ID, ID],
      ['Example-Summit-2027', 'example-summit-2027'],
    ])('asks for %s as %s', async (requested, key) => {
      service.getPageState.mockResolvedValue({ kind: 'unavailable' });
      const { req, res, next } = call({ params: { slug: requested } });

      await withIds.getSetup(req, res as never, next);

      expect(service.getPageState.mock.calls[0][1]).toBe(key);
    });

    it('keeps the case of a value it could not check', async () => {
      const unchecked = new EventServiceRegistrationController(undefined, {
        lookUpEventId: async () => 'unknown' as const,
        isServedKey: async () => false,
      });
      service.getPageState.mockResolvedValue({ kind: 'unavailable' });
      const { req, res, next } = call({ params: { slug: ID } });

      await unchecked.getSetup(req, res as never, next);

      expect(service.getPageState.mock.calls[0][1]).toBe(ID);
    });
  });

  describe('the keys the public event page accepts (#8001)', () => {
    const ID = 'a0AMockEventId0001';
    const LINK_CODE_KEY = 'SczBp3';
    const withKeys = new EventServiceRegistrationController(undefined, {
      lookUpEventId: async (_req: unknown, value: string) => (value === ID ? 'served' : 'not_id'),
      isServedKey: async (_req: unknown, value: string) => value === LINK_CODE_KEY,
    });

    it.each([
      ['a lowercase slug', 'example-summit-2027'],
      ['an LFX event ID', ID],
      ['a link-code key', LINK_CODE_KEY],
    ])('asks for %s as written', async (_name, requested) => {
      service.getPageState.mockResolvedValue({ kind: 'unavailable' });
      const { req, res, next } = call({ params: { slug: requested } });

      await withKeys.getSetup(req, res as never, next);

      expect(service.getPageState.mock.calls[0][1]).toBe(requested);
    });

    it('refuses a key that is neither served nor a slug', async () => {
      const { req, res, next } = call({ params: { slug: 'Not_Served' } });

      await withKeys.getSetup(req, res as never, next);

      expect(service.getPageState).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    });
  });

  describe('discount codes (#6555)', () => {
    const checkBody = { registrationTypeId: 't', admissionItemId: 'a', discountCode: ' LFXSECRET99 ' };
    const submitBody = { registrationTypeId: 't', admissionItemId: 'a', formRevision: 'r', answers: [], discountCode: 'LFXSECRET99' };
    const logged = () => JSON.stringify(Object.values(logger).flatMap((fn) => vi.mocked(fn).mock.calls.map((args: unknown[]) => args.slice(1))));

    it('setup tells the page whether a paid ticket is paid for here', async () => {
      service.getPageState.mockResolvedValue({ kind: 'form', form: {} });
      flag.payments = true;
      const c = call();
      await controller.getSetup(c.req, c.res as never, c.next);
      expect(c.res.json).toHaveBeenCalledWith(expect.objectContaining({ payments: true }));
    });

    it('setup tells the page whether the person has the discounts flag', async () => {
      service.getPageState.mockResolvedValue({ kind: 'form', form: {} });
      const on = call();
      await controller.getSetup(on.req, on.res as never, on.next);
      expect(on.res.json).toHaveBeenCalledWith({ kind: 'form', form: {}, registerOthers: true, discountCodes: true, payments: false });
      flag.discounts = false;
      const off = call();
      await controller.getSetup(off.req, off.res as never, off.next);
      expect(off.res.json).toHaveBeenCalledWith({ kind: 'form', form: {}, registerOthers: true, discountCodes: false, payments: false });
    });

    it('proxies a check with the trimmed code and never logs it', async () => {
      service.checkDiscount.mockResolvedValueOnce({ valid: true, route: 'native' });
      const { req, res, next } = call({ body: checkBody });
      await controller.checkDiscount(req, res as never, next);
      expect(service.checkDiscount).toHaveBeenCalledWith(req, 'summit', { registrationTypeId: 't', admissionItemId: 'a', discountCode: 'LFXSECRET99' });
      expect(res.json).toHaveBeenCalledWith({ valid: true, route: 'native' });
      expect(logged()).not.toContain('LFXSECRET99');
    });

    it('without the flag a check is 404 and the event service is not asked', async () => {
      flag.discounts = false;
      const { req, res, next } = call({ body: checkBody });
      await controller.checkDiscount(req, res as never, next);
      expect(service.checkDiscount).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
    });

    it('forwards the code on submit with the flag, and strips it without', async () => {
      service.register.mockResolvedValue({ registration_uid: 'r', status: 'confirmed', next_action: 'none' });
      const on = call({ body: submitBody });
      await controller.register(on.req, on.res as never, on.next);
      expect(service.register.mock.calls[0][3]).toMatchObject({ discountCode: 'LFXSECRET99' });
      flag.discounts = false;
      const off = call({ body: submitBody });
      await controller.register(off.req, off.res as never, off.next);
      expect(service.register.mock.calls[1][3]).not.toHaveProperty('discountCode');
      expect(logged()).not.toContain('LFXSECRET99');
    });

    it('refuses a code over the length limit without echoing it', async () => {
      const { req, res, next } = call({ body: { ...checkBody, discountCode: 'S'.repeat(65) } });
      await controller.checkDiscount(req, res as never, next);
      expect(service.checkDiscount).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
      expect(JSON.stringify(next.mock.calls)).not.toContain('S'.repeat(65));
    });

    it.each([
      [400, 'invalid_request'],
      [409, 'registration_unavailable'],
      [429, 'rate_limited'],
      [503, 'upstream_unavailable'],
    ])('passes a %i check refusal through with its code and no upstream message', async (statusCode, code) => {
      service.checkDiscount.mockRejectedValueOnce(
        new MicroserviceError('upstream text', statusCode, code.toUpperCase(), { errorBody: { code, message: 'upstream text' } })
      );
      const { req, res, next } = call({ body: checkBody });
      await controller.checkDiscount(req, res as never, next);
      expect(res.status).toHaveBeenCalledWith(statusCode);
      const body = res.json.mock.calls[0][0];
      expect(body.code).toBe(code);
      expect(JSON.stringify(body)).not.toContain('upstream text');
    });
  });

  it('status is not gated on the flag: the event service answers the owner of the registration only', async () => {
    flag.enabled = false;
    service.getStatus.mockResolvedValueOnce({ registration_uid: 'r', status: 'confirmed', next_action: 'none' });
    const { req, res, next } = call({ params: { registrationUid: '0b9f6a1e-4c1d-4e0a-9d7e-222222222222' } });
    await controller.getStatus(req, res as never, next);
    expect(service.getStatus).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('without the event-registration flag: setup says unavailable and never asks the service; submit is 404', async () => {
    flag.enabled = false;
    const setup = call();
    await controller.getSetup(setup.req, setup.res as never, setup.next);
    expect(setup.res.json).toHaveBeenCalledWith({ kind: 'unavailable' });
    const submit = call();
    await controller.register(submit.req, submit.res as never, submit.next);
    expect(service.getPageState).not.toHaveBeenCalled();
    expect(service.register).not.toHaveBeenCalled();
    expect(submit.next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });

  it('requires a well-formed Idempotency-Key', async () => {
    const { req, res, next } = call({ headers: {} });
    await controller.register(req, res as never, next);
    expect(service.register).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('answers 200 for confirmed and 202 for pending', async () => {
    service.register.mockResolvedValueOnce({ registration_uid: 'r', status: 'confirmed', next_action: 'none' });
    let c = call();
    await controller.register(c.req, c.res as never, c.next);
    expect(c.res.status).toHaveBeenCalledWith(200);

    service.register.mockResolvedValueOnce({ registration_uid: 'r', status: 'awaiting_confirmation', next_action: 'check_status' });
    c = call();
    await controller.register(c.req, c.res as never, c.next);
    expect(c.res.status).toHaveBeenCalledWith(202);
  });

  it('keeps the service code, reason and Retry-After, and drops its message', async () => {
    const error = new MicroserviceError('secret upstream text', 429, 'RATE_LIMITED', {
      errorBody: { code: 'rate_limited', message: 'secret upstream text' },
      retryAfter: '12',
    });
    service.register.mockRejectedValueOnce(error);
    const c = call();
    await controller.register(c.req, c.res as never, c.next);
    expect(c.res.status).toHaveBeenCalledWith(429);
    expect(c.res.setHeader).toHaveBeenCalledWith('Retry-After', '12');
    const sent = c.res.json.mock.calls[0][0];
    expect(sent.code).toBe('rate_limited');
    expect(JSON.stringify(sent)).not.toContain('secret upstream text');
  });

  it('rejects a malformed registration id before calling the service', async () => {
    const c = call({ params: { registrationUid: '../x' } });
    await controller.getStatus(c.req, c.res as never, c.next);
    expect(service.getStatus).not.toHaveBeenCalled();
    expect(c.next).toHaveBeenCalled();
  });

  describe('cancel', () => {
    const UID = '0b9f6a1e-4c1d-4e0a-9d7e-333333333333';

    it('answers 200 once cancelled and 202 while Cvent does not show it yet', async () => {
      service.cancel.mockResolvedValueOnce({ registration_uid: UID, status: 'cancelled', next_action: 'none' });
      let c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(service.cancel).toHaveBeenCalledWith(c.req, UID);
      expect(c.res.status).toHaveBeenCalledWith(200);
      expect(c.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');

      service.cancel.mockResolvedValueOnce({ registration_uid: UID, status: 'confirmed', next_action: 'check_status' });
      c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(c.res.status).toHaveBeenCalledWith(202);
    });

    it('rejects a malformed registration id, and is 404 without the event-registration flag, before calling the service', async () => {
      let c = call({ params: { registrationUid: 'bad id!' } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(c.next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));

      flag.enabled = false;
      c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(c.next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
      expect(service.cancel).not.toHaveBeenCalled();
    });

    it('is 401 without a signed-in user, before calling the service', async () => {
      const c = call({ params: { registrationUid: UID } });
      delete (c.req as { oidc?: unknown }).oidc;
      await controller.cancel(c.req, c.res as never, c.next);
      expect(c.next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
      expect(service.cancel).not.toHaveBeenCalled();
    });

    it('keeps the service code and fallback_url of a refusal, so the page can send the person to the event site', async () => {
      service.cancel.mockRejectedValueOnce(
        new MicroserviceError('conflict', 409, 'CONFLICT', {
          errorBody: { code: 'cancel_in_cvent', message: 'internal', fallback_url: 'https://cvent.example/e' },
        })
      );
      const c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(c.res.status).toHaveBeenCalledWith(409);
      const sent = c.res.json.mock.calls[0][0];
      expect(sent).toMatchObject({ code: 'cancel_in_cvent', fallback_url: 'https://cvent.example/e' });
      expect(JSON.stringify(sent)).not.toContain('internal');
      expect(service.eventSiteUrl).not.toHaveBeenCalled();
    });

    // cancel_in_cvent carries the service's fallback_url only when the event has one configured; not_cancellable never does.
    it.each(['not_cancellable', 'cancel_in_cvent'])('links a %s refusal that came without fallback_url to the event site', async (code) => {
      service.cancel.mockRejectedValueOnce(new MicroserviceError('conflict', 409, 'CONFLICT', { errorBody: { code } }));
      service.eventSiteUrl.mockResolvedValueOnce('https://cvent.example/summit');
      const c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(service.eventSiteUrl).toHaveBeenCalledWith(c.req, 'summit');
      expect(c.res.status).toHaveBeenCalledWith(409);
      expect(c.res.json.mock.calls[0][0]).toMatchObject({ code, fallback_url: 'https://cvent.example/summit' });
    });

    it('adds no link to a 409 that is worth retrying here (edit_in_progress)', async () => {
      service.cancel.mockRejectedValueOnce(new MicroserviceError('conflict', 409, 'CONFLICT', { errorBody: { code: 'edit_in_progress' } }));
      const c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(service.eventSiteUrl).not.toHaveBeenCalled();
      expect(c.res.status).toHaveBeenCalledWith(409);
      expect(c.res.json.mock.calls[0][0]).toMatchObject({ code: 'edit_in_progress' });
      expect(c.res.json.mock.calls[0][0]).not.toHaveProperty('fallback_url');
    });

    it('adds no link to a failure that is not a refusal', async () => {
      service.cancel.mockRejectedValueOnce(new MicroserviceError('unavailable', 503, 'UNAVAILABLE', { errorBody: { code: 'cancellation_unconfirmed' } }));
      const c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(service.eventSiteUrl).not.toHaveBeenCalled();
      expect(c.res.json.mock.calls[0][0]).not.toHaveProperty('fallback_url');
    });
  });

  describe('while impersonating', () => {
    it('setup never carries the confirmation number of an already-registered target', async () => {
      service.getPageState.mockResolvedValueOnce({ kind: 'registered', eventName: 'Summit', ticketName: 'General', confirmationNumber: 'CONF-1' });
      const c = call({ impersonating: true });
      await controller.getSetup(c.req, c.res as never, c.next);
      const sent = c.res.json.mock.calls[0][0];
      expect(sent).toMatchObject({ kind: 'registered', eventName: 'Summit' });
      expect(sent.confirmationNumber).toBe('');
      expect(JSON.stringify(sent)).not.toContain('CONF-1');
    });

    it('setup never offers cancelling the target’s registration', async () => {
      service.getPageState.mockResolvedValueOnce({
        kind: 'registered',
        eventName: 'Summit',
        confirmationNumber: 'CONF-1',
        registrationUid: 'r1',
        canCancel: true,
      });
      const c = call({ impersonating: true });
      await controller.getSetup(c.req, c.res as never, c.next);
      expect(c.res.json.mock.calls[0][0].canCancel).toBe(false);
    });

    it('status never carries the confirmation number', async () => {
      service.getStatus.mockResolvedValueOnce({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      const c = call({ impersonating: true, params: { registrationUid: 'r1' } });
      await controller.getStatus(c.req, c.res as never, c.next);
      const sent = c.res.json.mock.calls[0][0];
      expect(sent).toMatchObject({ registration_uid: 'r1', status: 'confirmed' });
      expect(JSON.stringify(sent)).not.toContain('CONF-1');
    });

    it('leaves a form (nothing personal to hide) and a normal session untouched', async () => {
      const form = { kind: 'form', form: { event_uid: 'e', form_revision: 'r', tickets: [], questions: [] } };
      service.getPageState.mockResolvedValueOnce(form);
      let c = call({ impersonating: true });
      await controller.getSetup(c.req, c.res as never, c.next);
      expect(c.res.json).toHaveBeenCalledWith({ ...form, registerOthers: true, discountCodes: true, payments: false });

      service.getStatus.mockResolvedValueOnce({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      c = call({ params: { registrationUid: 'r1' } });
      await controller.getStatus(c.req, c.res as never, c.next);
      expect(c.res.json.mock.calls[0][0].confirmation_number).toBe('CONF-1');
    });
  });

  describe('register someone else (#7006)', () => {
    const EMAIL = 'attendee@acme-motors.example';
    const body = {
      attendeeEmail: ` ${EMAIL} `,
      registrationTypeId: 't',
      admissionItemId: 'a',
      formRevision: 'r',
      answers: [],
      contact: { first_name: 'Sam', last_name: 'Rivera' },
    };
    const logged = () => JSON.stringify(Object.values(logger).flatMap((fn) => vi.mocked(fn).mock.calls.map((args: unknown[]) => args.slice(1))));

    it('without the flag is 403 not_allowed and the event service is never asked', async () => {
      flag.enabled = false;
      const c = call({ body });
      await controller.registerOnBehalf(c.req, c.res as never, c.next);
      expect(service.registerOnBehalf).not.toHaveBeenCalled();
      expect(c.next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403, code: 'not_allowed' }));
      expect(logged()).not.toContain(EMAIL);
    });

    it('sends the trimmed email and never logs it', async () => {
      service.registerOnBehalf.mockResolvedValueOnce({ registration_uid: 'r', status: 'confirmed', next_action: 'none' });
      const c = call({ body });
      await controller.registerOnBehalf(c.req, c.res as never, c.next);
      expect(service.registerOnBehalf.mock.calls[0][3]).toMatchObject({ attendeeEmail: EMAIL, contact: body.contact });
      expect(c.res.status).toHaveBeenCalledWith(200);
      expect(logged()).not.toContain(EMAIL);
    });

    it.each([
      ['a malformed email', { ...body, attendeeEmail: 'not-an-email@' }],
      ['a missing last name', { ...body, contact: { first_name: 'Sam', last_name: ' ' } }],
      ['no contact', { ...body, contact: undefined }],
    ])('refuses %s without echoing what was typed', async (_name, input) => {
      const c = call({ body: input });
      await controller.registerOnBehalf(c.req, c.res as never, c.next);
      expect(service.registerOnBehalf).not.toHaveBeenCalled();
      const error = c.next.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(JSON.stringify([error.message, error.toResponse()])).not.toContain('not-an-email');
    });

    it.each([
      [404, 'attendee_not_found'],
      [409, 'already_registered'],
      [400, 'invalid_request'],
      [503, 'upstream_unavailable'],
    ])('passes %i %s on and logs neither the email nor the upstream message', async (status, code) => {
      const message = `attendee_email got value "${EMAIL}"`;
      service.registerOnBehalf.mockRejectedValueOnce(new MicroserviceError(message, status, 'X', { errorBody: { code, message } }));
      const c = call({ body });
      await controller.registerOnBehalf(c.req, c.res as never, c.next);
      expect(c.res.status).toHaveBeenCalledWith(status);
      expect(c.res.json.mock.calls[0][0]).toMatchObject({ code });
      expect(JSON.stringify(c.res.json.mock.calls[0][0])).not.toContain(EMAIL);
      expect(logged()).not.toContain(EMAIL);
    });

    it.each([
      [403, 'not_allowed'],
      [409, 'registration_unavailable'],
    ])('adds the event site link to %i %s when the service sent none', async (status, code) => {
      service.registerOnBehalf.mockRejectedValueOnce(new MicroserviceError('x', status, 'X', { errorBody: { code } }));
      service.eventSiteUrl.mockResolvedValueOnce('https://cvent.example/e');
      const c = call({ body });
      await controller.registerOnBehalf(c.req, c.res as never, c.next);
      expect(c.res.json.mock.calls[0][0]).toMatchObject({ code, fallback_url: 'https://cvent.example/e' });
    });

    it('setup for someone else asks the service for that form', async () => {
      service.getPageState.mockResolvedValueOnce({ kind: 'form', form: {} });
      const c = call({ query: { for: 'other' } });
      await controller.getSetup(c.req, c.res as never, c.next);
      expect(service.getPageState).toHaveBeenCalledWith(c.req, 'summit', true);
    });
  });
});
