// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({ getPageState: vi.fn(), register: vi.fn(), getStatus: vi.fn(), cancel: vi.fn(), eventSiteUrl: vi.fn() }));
vi.mock('../services/event-service-registration.service', () => ({
  EventServiceRegistrationService: class {
    public getPageState = service.getPageState;
    public register = service.register;
    public getStatus = service.getStatus;
    public cancel = service.cancel;
    public eventSiteUrl = service.eventSiteUrl;
  },
}));
const flag = vi.hoisted(() => ({ enabled: true }));
vi.mock('../services/launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled: async () => flag.enabled }) } }));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

import { MicroserviceError } from '../errors';
import { EventServiceRegistrationController } from './event-service-registration.controller';

const KEY = '0b9f6a1e-4c1d-4e0a-9d7e-111111111111';

function call(overrides: { params?: Record<string, string>; headers?: Record<string, string>; body?: unknown; impersonating?: boolean } = {}) {
  const req = {
    ...(overrides.impersonating ? { impersonationActive: true } : {}),
    oidc: { user: { sub: 'auth0|u' } },
    params: { slug: 'summit', ...(overrides.params ?? {}) },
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

    it('links a refusal without fallback_url (not_cancellable) to the event site', async () => {
      service.cancel.mockRejectedValueOnce(new MicroserviceError('conflict', 409, 'CONFLICT', { errorBody: { code: 'not_cancellable' } }));
      service.eventSiteUrl.mockResolvedValueOnce('https://cvent.example/summit');
      const c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(service.eventSiteUrl).toHaveBeenCalledWith(c.req, 'summit');
      expect(c.res.status).toHaveBeenCalledWith(409);
      expect(c.res.json.mock.calls[0][0]).toMatchObject({ code: 'not_cancellable', fallback_url: 'https://cvent.example/summit' });
    });

    it('links a cancel_in_cvent refusal that came without fallback_url (the event has none configured) to the event site', async () => {
      service.cancel.mockRejectedValueOnce(new MicroserviceError('conflict', 409, 'CONFLICT', { errorBody: { code: 'cancel_in_cvent' } }));
      service.eventSiteUrl.mockResolvedValueOnce('https://cvent.example/summit');
      const c = call({ params: { registrationUid: UID } });
      await controller.cancel(c.req, c.res as never, c.next);
      expect(service.eventSiteUrl).toHaveBeenCalledWith(c.req, 'summit');
      expect(c.res.json.mock.calls[0][0]).toMatchObject({ code: 'cancel_in_cvent', fallback_url: 'https://cvent.example/summit' });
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
      expect(c.res.json).toHaveBeenCalledWith(form);

      service.getStatus.mockResolvedValueOnce({ registration_uid: 'r1', status: 'confirmed', next_action: 'none', confirmation_number: 'CONF-1' });
      c = call({ params: { registrationUid: 'r1' } });
      await controller.getStatus(c.req, c.res as never, c.next);
      expect(c.res.json.mock.calls[0][0].confirmation_number).toBe('CONF-1');
    });
  });
});
