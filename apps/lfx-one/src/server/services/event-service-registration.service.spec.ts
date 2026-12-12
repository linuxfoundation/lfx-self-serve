// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));

import { ResourceNotFoundError } from '../errors';
import { putAcceptedRegistration } from './accepted-registration-handoff';
import { EventServiceRegistrationService } from './event-service-registration.service';

const req = {} as never;
const upstream = (statusCode: number, errorBody?: unknown) => Object.assign(new Error('upstream'), { statusCode, errorBody });
const form = { event_uid: 'uid-1', form_revision: 'r1', tickets: [], questions: [] };

type Links = { eventUrl: string | null; registrationUrl: string | null } | null | Error;

function make(responses: Record<string, unknown>, resolved: { eventUid: string } | null = { eventUid: 'uid-1' }, links: Links = null) {
  const proxyRequest = vi.fn(async (_req: unknown, _svc: string, path: string) => {
    const value = responses[path];
    if (value instanceof Error) throw value;
    return value;
  });
  const resolve = vi.fn(async () => {
    if (resolved === null) throw new ResourceNotFoundError('Event', 'x');
    return resolved;
  });
  const getEventLinksBySlug = vi.fn(async () => {
    if (links instanceof Error) throw links;
    return links;
  });
  return { service: new EventServiceRegistrationService({ proxyRequest } as never, { resolve } as never, { getEventLinksBySlug } as never), proxyRequest };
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
      '/events/uid-1/registration': { status: 'Accepted', confirmation_number: 'ABC123', event_name: 'Summit', ticket_name: 'Attendee' },
    });
    expect(await service.getPageState(req, 'summit')).toEqual({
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

  it('uses the gate accepted registration instead of reading it again', async () => {
    const { service, proxyRequest } = make({ '/events/uid-1/settings': { native_registration: false, registration_lookup: true } });
    const signedIn = { oidc: { user: { sub: 'handoff-user' } } } as never;
    putAcceptedRegistration(signedIn, 'uid-1', { status: 'Accepted', confirmation_number: 'ABC123' } as never);
    expect(await service.getPageState(signedIn, 'summit')).toMatchObject({ kind: 'registered', confirmationNumber: 'ABC123' });
    expect(proxyRequest.mock.calls.map((c) => c[2])).not.toContain('/events/uid-1/registration');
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

  it('404s when the slug names no event and the warehouse has no link either, without calling the service', async () => {
    const { service, proxyRequest } = make({}, null);
    await expect(service.getPageState(req, 'nope')).rejects.toMatchObject({ statusCode: 404 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('is "not open in LFX" with the Cvent link when the service has no key for the slug (dev config still keyed by slug)', async () => {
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
    const resolve = vi.fn(async () => {
      throw Object.assign(new Error('warehouse'), { statusCode: 500 });
    });
    const service = new EventServiceRegistrationService({ proxyRequest } as never, { resolve } as never, { getEventLinksBySlug: vi.fn() } as never);
    await expect(service.getPageState(req, 's')).rejects.toMatchObject({ statusCode: 500 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});
