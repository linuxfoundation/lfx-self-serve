// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));
// The utils barrel also exports Angular-side helpers; the service needs only the link checks.
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('../../../../../packages/shared/src/utils/event-registration-link.utils'));

import { EventServiceRegistrationService } from './event-service-registration.service';

const req = {} as never;
const upstream = (statusCode: number, errorBody?: unknown) => Object.assign(new Error('upstream'), { statusCode, errorBody });
const form = { event_uid: 'uid-1', form_revision: 'r1', tickets: [], questions: [] };

type Links = { eventUrl: string | null; registrationUrl: string | null } | null | Error;

type Resolved = { eventUid: string } | { notServed: string | undefined } | null;

function make(responses: Record<string, unknown>, resolved: Resolved = { eventUid: 'uid-1' }, links: Links = null) {
  const proxyRequest = vi.fn(async (_req: unknown, _svc: string, path: string) => {
    const value = responses[path];
    if (value instanceof Error) throw value;
    return value;
  });
  const resolveDetailed = vi.fn(async () => {
    if (resolved === null) return { kind: 'none' };
    if ('notServed' in resolved) return { kind: 'not_served', ...(resolved.notServed ? { registrationUrl: resolved.notServed } : {}) };
    return { kind: 'found', value: resolved };
  });
  const getEventLinksBySlug = vi.fn(async () => {
    if (links instanceof Error) throw links;
    return links;
  });
  const forgetPasses = vi.fn();
  return {
    service: new EventServiceRegistrationService({ proxyRequest } as never, { resolveDetailed } as never, { getEventLinksBySlug } as never, forgetPasses),
    proxyRequest,
    forgetPasses,
  };
}

describe('EventServiceRegistrationService', () => {
  it('returns the form when native registration is on and the person is not registered', async () => {
    const { service, proxyRequest } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
      '/events/uid-1/registration': upstream(404),
      '/events/uid-1/registration-form': form,
    });
    expect(await service.getPageState(req, 'summit')).toEqual({ kind: 'form', form });
    expect(proxyRequest.mock.calls.every((c) => c[1] === 'LFX_V2_EVENT_SERVICE')).toBe(true);
  });

  it('shows an accepted registration instead of the form', async () => {
    const { service } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
      '/events/uid-1/registration': {
        status: 'Accepted',
        confirmation_number: 'ABC123',
        event_name: 'Summit',
        ticket_name: 'Attendee',
        start_date: '2027-02-02T23:00:00.000Z',
        end_date: '2027-02-03T03:00:00.000Z',
        timezone: 'Eastern Standard Time',
      },
    });
    expect(await service.getPageState(req, 'summit')).toEqual({
      startDate: '2027-02-02T23:00:00.000Z',
      endDate: '2027-02-03T03:00:00.000Z',
      timezone: 'America/New_York',
      kind: 'registered',
      ticketName: 'Attendee',
      eventName: 'Summit',
      confirmationNumber: 'ABC123',
    });
  });

  it('skips the registration lookup when the settings turn it off', async () => {
    const { service, proxyRequest } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: false },
      '/events/uid-1/registration-form': form,
    });
    await service.getPageState(req, 'summit');
    expect(proxyRequest.mock.calls.map((c) => c[2])).not.toContain('/events/uid-1/registration');
  });

  it('is unavailable when native registration is off or the event is unknown to the service', async () => {
    expect(await make({ '/events/uid-1/settings': { native_registration: false } }).service.getPageState(req, 's')).toEqual({ kind: 'unavailable' });
    expect(await make({ '/events/uid-1/settings': upstream(404) }).service.getPageState(req, 's')).toEqual({ kind: 'unavailable' });
  });

  it('still shows an accepted registration when native registration is off but the lookup is on', async () => {
    const { service } = make({
      '/events/uid-1/settings': { native_registration: false, registration_lookup: true },
      '/events/uid-1/registration': { status: 'Accepted', confirmation_number: 'ABC123', event_name: 'Summit' },
    });
    expect(await service.getPageState(req, 'summit')).toMatchObject({ kind: 'registered', confirmationNumber: 'ABC123' });
  });

  it('passes the service fallback_url through on 409 registration_unavailable', async () => {
    const { service } = make({
      '/events/uid-1/settings': { native_registration: true },
      '/events/uid-1/registration-form': upstream(409, { code: 'registration_unavailable', fallback_url: 'https://cvent.example/e' }),
    });
    expect(await service.getPageState(req, 's')).toEqual({ kind: 'unavailable', fallbackUrl: 'https://cvent.example/e' });
  });

  it('never reports "not registered" when the lookup is refused or limited', async () => {
    for (const status of [403, 429, 503]) {
      const { service } = make({
        '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
        '/events/uid-1/registration': upstream(status),
      });
      await expect(service.getPageState(req, 's')).rejects.toMatchObject({ statusCode: status });
    }
  });

  it('passes the uid and can_cancel of a registration made in LFX, and offers no cancel without a uid', async () => {
    let { service } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
      '/events/uid-1/registration': { status: 'Accepted', confirmation_number: 'ABC123', event_name: 'Summit', registration_uid: 'reg-1', can_cancel: true },
    });
    expect(await service.getPageState(req, 'summit')).toMatchObject({ kind: 'registered', registrationUid: 'reg-1', canCancel: true });

    ({ service } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
      '/events/uid-1/registration': { status: 'Accepted', confirmation_number: 'ABC123', event_name: 'Summit', registration_uid: 'reg-1' },
    }));
    expect(await service.getPageState(req, 'summit')).toMatchObject({ registrationUid: 'reg-1', canCancel: false });

    ({ service } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
      '/events/uid-1/registration': { status: 'Accepted', confirmation_number: 'ABC123', event_name: 'Summit', can_cancel: true },
    }));
    const state = await service.getPageState(req, 'summit');
    expect(state).not.toHaveProperty('registrationUid');
    expect(state).not.toHaveProperty('canCancel');
  });

  it('cancels with DELETE /registrations/{uid}, the uid encoded', async () => {
    const { service, proxyRequest, forgetPasses } = make({ '/registrations/reg-1': { registration_uid: 'reg-1', status: 'cancelled', next_action: 'none' } });
    expect(await service.cancel(req, 'reg-1')).toMatchObject({ status: 'cancelled' });
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/registrations/reg-1', 'DELETE', undefined, undefined, undefined);
    expect(forgetPasses).toHaveBeenCalledWith(req);
  });

  it('keeps the cached passes when the service refuses the cancellation', async () => {
    const refusal = Object.assign(new Error('conflict'), { statusCode: 409 });
    const { service, forgetPasses } = make({ '/registrations/reg-1': refusal });
    await expect(service.cancel(req, 'reg-1')).rejects.toBe(refusal);
    expect(forgetPasses).not.toHaveBeenCalled();
  });

  it('eventSiteUrl skips an http registration page for an https event page, and gives nothing when neither is https', async () => {
    expect(
      await make({}, undefined, { registrationUrl: 'http://cvent.example/r', eventUrl: 'https://e.example/summit' } as never).service.eventSiteUrl(req, 's')
    ).toBe('https://e.example/summit');
    expect(
      await make({}, undefined, { registrationUrl: 'http://cvent.example/r', eventUrl: 'javascript:alert(1)' } as never).service.eventSiteUrl(req, 's')
    ).toBeUndefined();
  });

  it('eventSiteUrl never searches the warehouse with a key that is not a page slug', async () => {
    const { service } = make({}, undefined, { registrationUrl: 'https://cvent.example/r', eventUrl: null } as never);
    await expect(service.eventSiteUrl(req, 'Scz_Bp3')).resolves.toBeUndefined();
  });

  it('eventSiteUrl is the registration page, else the event page, else undefined (also when the read fails)', async () => {
    expect(
      await make({}, undefined, { registrationUrl: 'https://cvent.example/r', eventUrl: 'https://e.example' } as never).service.eventSiteUrl(req, 's')
    ).toBe('https://cvent.example/r');
    expect(await make({}, undefined, { registrationUrl: null, eventUrl: 'https://e.example' } as never).service.eventSiteUrl(req, 's')).toBe(
      'https://e.example/'
    );
    expect(await make({}, undefined, null).service.eventSiteUrl(req, 's')).toBeUndefined();
    expect(await make({}, undefined, new Error('warehouse down') as never).service.eventSiteUrl(req, 's')).toBeUndefined();
  });

  it('sends the Idempotency-Key header and the service body shape on register', async () => {
    const { service, proxyRequest } = make({ '/events/uid-1/registrations': { registration_uid: 'r', status: 'confirmed', next_action: 'none' } });
    await service.register(req, 's', 'key-1234567890123456', { registrationTypeId: 't', admissionItemId: 'a', formRevision: 'r1', answers: [] });
    expect(proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_EVENT_SERVICE',
      '/events/uid-1/registrations',
      'POST',
      undefined,
      {
        registration_type_id: 't',
        admission_item_id: 'a',
        form_revision: 'r1',
        answers: [],
      },
      { 'Idempotency-Key': 'key-1234567890123456' }
    );
  });

  it('is "not open in LFX", never an error, when the slug names no event and the warehouse has no link either; the service is not called', async () => {
    const { service, proxyRequest } = make({}, null);
    expect(await service.getPageState(req, 'nope')).toEqual({ kind: 'unavailable' });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('is "not open in LFX" with the Cvent link when the event has no event_uid (no warehouse row)', async () => {
    const { service, proxyRequest } = make({}, null, { eventUrl: 'https://events.example/e', registrationUrl: 'https://cvent.example/reg' });
    expect(await service.getPageState(req, 'test-one-page-form-2027')).toEqual({ kind: 'unavailable', fallbackUrl: 'https://cvent.example/reg' });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('is "not open in LFX" with the Cvent link when /settings answers 404', async () => {
    const { service } = make({ '/events/uid-1/settings': upstream(404) }, undefined, { eventUrl: null, registrationUrl: 'https://cvent.example/reg' });
    expect(await service.getPageState(req, 's')).toEqual({ kind: 'unavailable', fallbackUrl: 'https://cvent.example/reg' });
  });

  it('is "not open in LFX" with the Cvent link when /registration-form answers 404', async () => {
    const { service } = make({ '/events/uid-1/settings': { native_registration: true }, '/events/uid-1/registration-form': upstream(404) }, undefined, {
      eventUrl: 'https://events.example/e',
      registrationUrl: null,
    });
    expect(await service.getPageState(req, 's')).toEqual({ kind: 'unavailable', fallbackUrl: 'https://events.example/e' });
  });

  it('still says not open (no link) when the link lookup itself fails', async () => {
    const { service } = make({ '/events/uid-1/settings': upstream(404) }, undefined, new Error('warehouse down'));
    expect(await service.getPageState(req, 's')).toEqual({ kind: 'unavailable' });
  });

  it('keeps timeouts and 5xx as errors (the page says "temporarily unavailable"), never "not open"', async () => {
    for (const status of [500, 502, 503, 504]) {
      const { service } = make({ '/events/uid-1/settings': upstream(status) }, undefined, { eventUrl: null, registrationUrl: 'https://cvent.example/reg' });
      await expect(service.getPageState(req, 's')).rejects.toMatchObject({ statusCode: status });
    }
    const timeout = make({ '/events/uid-1/settings': Object.assign(new Error('timeout'), { statusCode: 504 }) });
    await expect(timeout.service.getPageState(req, 's')).rejects.toBeTruthy();
  });

  it('propagates a warehouse failure while resolving the event_uid instead of calling it "not open"', async () => {
    const proxyRequest = vi.fn();
    const resolveDetailed = vi.fn(async () => {
      throw Object.assign(new Error('warehouse'), { statusCode: 500 });
    });
    const service = new EventServiceRegistrationService({ proxyRequest } as never, { resolveDetailed } as never, { getEventLinksBySlug: vi.fn() } as never);
    await expect(service.getPageState(req, 's')).rejects.toMatchObject({ statusCode: 500 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('uses the registration page the event service sends with not_served as the fallback link, ahead of the warehouse link', async () => {
    const { service, proxyRequest } = make(
      {},
      { notServed: 'https://cvent.example/d/code1' },
      { eventUrl: null, registrationUrl: 'https://warehouse.example/reg' }
    );
    expect(await service.getPageState(req, 's')).toEqual({ kind: 'unavailable', fallbackUrl: 'https://cvent.example/d/code1' });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('falls back to the warehouse link when not_served carries no registration page', async () => {
    const { service } = make({}, { notServed: undefined }, { eventUrl: null, registrationUrl: 'https://warehouse.example/reg' });
    expect(await service.getPageState(req, 's')).toEqual({ kind: 'unavailable', fallbackUrl: 'https://warehouse.example/reg' });
  });

  it('checks a discount with the code in the body, never the path', async () => {
    const result = { valid: true, route: 'native' };
    const { service, proxyRequest } = make({ '/events/uid-1/registration-discount-check': result });
    expect(await service.checkDiscount(req, 'summit', { registrationTypeId: 't', admissionItemId: 'a', discountCode: 'SECRET' })).toBe(result);
    const [, , path, method, , body] = proxyRequest.mock.calls[0] as unknown[];
    expect([path, method]).toEqual(['/events/uid-1/registration-discount-check', 'POST']);
    expect(body).toEqual({ registration_type_id: 't', admission_item_id: 'a', discount_code: 'SECRET' });
  });

  it('sends discount_code on create only when there is one', async () => {
    const { service, proxyRequest } = make({ '/events/uid-1/registrations': { registration_uid: 'r' } });
    const input = { registrationTypeId: 't', admissionItemId: 'a', formRevision: 'r', answers: [] };
    await service.register(req, 'summit', 'key', input);
    await service.register(req, 'summit', 'key', { ...input, discountCode: 'SECRET' });
    const bodies = proxyRequest.mock.calls.map((c) => (c as unknown[])[5]);
    expect(bodies[0]).not.toHaveProperty('discount_code');
    expect(bodies[1]).toMatchObject({ discount_code: 'SECRET' });
  });

  it('for someone else skips the own-registration read and drops the caller’s profile contact', async () => {
    const { service, proxyRequest } = make({
      '/events/uid-1/settings': { native_registration: true, registration_lookup: true },
      '/events/uid-1/registration-form': { ...form, contact: { first_name: 'Caller' } },
    });
    expect(await service.getPageState(req, 'summit', true)).toEqual({ kind: 'form', form });
    expect(proxyRequest.mock.calls.map((c) => c[2])).not.toContain('/events/uid-1/registration');
  });

  it('registers someone else on the on-behalf path and never returns a confirmation number', async () => {
    const { service, proxyRequest } = make({
      '/events/uid-1/registrations/on-behalf': { registration_uid: 'r', status: 'confirmed', next_action: 'none', confirmation_number: 'N1' },
    });
    const input = {
      attendeeEmail: 'attendee@acme-motors.example',
      registrationTypeId: 't',
      admissionItemId: 'a',
      formRevision: 'r1',
      answers: [],
      contact: { first_name: 'Sam', last_name: 'Rivera' },
    };
    expect(await service.registerOnBehalf(req, 'summit', 'key-1', input)).toEqual({ registration_uid: 'r', status: 'confirmed', next_action: 'none' });
    const call = proxyRequest.mock.calls[0] as unknown[];
    expect(call[3]).toBe('POST');
    expect(call[5]).toMatchObject({ attendee_email: 'attendee@acme-motors.example', contact: input.contact, form_revision: 'r1' });
    expect(call[6]).toEqual({ 'Idempotency-Key': 'key-1' });
  });
});
