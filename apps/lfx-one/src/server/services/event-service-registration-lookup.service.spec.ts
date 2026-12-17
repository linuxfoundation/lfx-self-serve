// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ getJsonFlag: async () => ({}) }) } }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute: vi.fn() }) } }));
const { logger } = vi.hoisted(() => ({ logger: { info: vi.fn(), warning: vi.fn() } }));
vi.mock('./logger.service', () => ({ logger }));

import { MicroserviceError } from '../errors';
import { EventServiceRegistrationLookup } from './event-service-registration-lookup.service';

const CONFIRMATION = 'CONF-SECRET-123';
const asSubject = (sub?: string) => ({ oidc: { user: sub ? { sub } : undefined } }) as never;
const req = asSubject('auth0|jane');
const context = { username: 'jane', req };

function accepted(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    status: 'Accepted',
    confirmation_number: CONFIRMATION,
    attendee_id: 'att-1',
    attendee_name: 'Jane Doe',
    ticket_name: 'General',
    event_name: 'Test Event',
    start_date: '2027-02-02T23:00:00.000Z',
    end_date: '2027-02-03T03:00:00.000Z',
    timezone: 'America/New_York',
    venue: 'Hall A',
    venue_city: 'Boston',
    venue_address: '1 Main St',
    ...overrides,
  };
}

function upstreamError(statusCode: number): MicroserviceError {
  return new MicroserviceError('upstream', statusCode, 'X', { service: 'LFX_V2_EVENT_SERVICE' });
}

function setup(respond: (path: string) => unknown, resolved: { eventUid: string; foundation?: string } | null = { eventUid: 'evt_123' }) {
  const proxyRequest = vi.fn(async (_req: unknown, _service: string, path: string) => {
    const out = respond(path);
    if (out instanceof Error) throw out;
    return out;
  });
  const resolve = vi.fn(async () => resolved);
  let clock = 1_000_000;
  const lookup = new EventServiceRegistrationLookup({ proxyRequest } as never, { resolve } as never, () => clock);
  return { lookup, proxyRequest, resolve, advance: (ms: number) => (clock += ms) };
}

describe('EventServiceRegistrationLookup.findAcceptedRegistration', () => {
  beforeEach(() => vi.clearAllMocks());

  it('maps an Accepted registration and calls the event service with the event_uid, not the slug', async () => {
    const { lookup, proxyRequest } = setup(() => accepted(), { eventUid: 'evt_123', foundation: 'aaif' });
    const result = await lookup.findAcceptedRegistration('my-slug', 'jane@acme.example', context);
    expect(result).toEqual({
      eventUid: 'evt_123',
      confirmationNumber: CONFIRMATION,
      attendeeName: 'Jane Doe',
      ticketName: 'General',
      status: 'Accepted',
      eventName: 'Test Event',
      startDate: '2027-02-02T23:00:00.000Z',
      endDate: '2027-02-03T03:00:00.000Z',
      venue: 'Hall A',
      venueCity: 'Boston',
      venueAddress: '1 Main St',
      timezone: 'America/New_York',
      foundation: 'aaif',
    });
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt_123/registration', 'GET');
  });

  describe('slug and eventId together', () => {
    it('match: the slug resolves to the same event_uid, so the registration is read for it', async () => {
      const { lookup, proxyRequest, resolve } = setup(() => accepted(), { eventUid: 'evt_9' });
      const result = await lookup.findAcceptedRegistration('my-slug', 'jane@acme.example', { ...context, eventUid: 'evt_9' });
      expect(resolve).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ confirmationNumber: CONFIRMATION });
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt_9/registration', 'GET');
    });

    it('mismatch: the slug names another event, so there is no pass and the event service is never called', async () => {
      const { lookup, proxyRequest } = setup(() => accepted(), { eventUid: 'evt_other' });
      expect(await lookup.findAcceptedRegistration('my-slug', 'jane@acme.example', { ...context, eventUid: 'evt_9' })).toBeNull();
      expect(await lookup.canServe('my-slug', { req, eventUid: 'evt_9' })).toBe(false);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('mismatch: a slug that resolves to no event is no pass either', async () => {
      const { lookup, proxyRequest } = setup(() => accepted(), null);
      expect(await lookup.findAcceptedRegistration('my-slug', 'jane@acme.example', { ...context, eventUid: 'evt_9' })).toBeNull();
      expect(await lookup.canServe('my-slug', { req, eventUid: 'evt_9' })).toBe(false);
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('eventId only (no slug): the id is used as it is, without asking the resolver', async () => {
      const { lookup, proxyRequest, resolve } = setup(() => accepted());
      const result = await lookup.findAcceptedRegistration('', 'jane@acme.example', { ...context, eventUid: 'row_evt_9' });
      expect(result).toMatchObject({ confirmationNumber: CONFIRMATION });
      expect(resolve).not.toHaveBeenCalled();
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/row_evt_9/registration', 'GET');
    });

    it('eventId only: an unusable id (gatewaze_) is no pass, never sent and never guessed from an empty slug', async () => {
      const { lookup, proxyRequest } = setup(() => accepted(), null);
      expect(await lookup.findAcceptedRegistration('', 'jane@acme.example', { ...context, eventUid: 'gatewaze_42' })).toBeNull();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('cannot resolve the slug (warehouse down): unavailable, not a pass for the unchecked id', async () => {
      const { lookup, resolve, proxyRequest } = setup(() => accepted());
      resolve.mockRejectedValueOnce(new Error('warehouse down'));
      await expect(lookup.findAcceptedRegistration('my-slug', 'jane@acme.example', { ...context, eventUid: 'evt_9' })).rejects.toMatchObject({
        statusCode: 503,
      });
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  it('never sends a gatewaze_ or malformed row id: the slug goes to the resolver instead', async () => {
    for (const eventUid of ['gatewaze_42', 'a/b']) {
      const { lookup, proxyRequest, resolve } = setup(() => accepted());
      await lookup.findAcceptedRegistration('my-slug', 'jane@acme.example', { ...context, eventUid });
      expect(resolve).toHaveBeenCalledTimes(1);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt_123/registration', 'GET');
    }
  });

  it('leaves the venue blank for a virtual event', async () => {
    const { lookup } = setup(() => accepted({ venue: undefined, venue_city: undefined, venue_address: undefined }));
    expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toMatchObject({ venue: '' });
  });

  it('404 is "not registered"', async () => {
    const { lookup } = setup(() => upstreamError(404));
    expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toBeNull();
  });

  it.each([401, 403])('%i is not authorized: no pass, not an error', async (status) => {
    const { lookup } = setup(() => upstreamError(status));
    expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toBeNull();
  });

  it.each([429, 500, 502, 503, 408])('%i is unavailable (503), never "not registered"', async (status) => {
    const { lookup } = setup(() => upstreamError(status));
    await expect(lookup.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('a timeout or network failure is unavailable', async () => {
    const { lookup } = setup(() => new MicroserviceError('Request timeout after 30000ms', 408, 'TIMEOUT', {}));
    await expect(lookup.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
    const other = setup(() => new Error('socket hang up'));
    await expect(other.lookup.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
  });

  it.each([{ status: 'Cancelled' }, { status: 'accepted' }, { confirmation_number: '' }, { confirmation_number: undefined }])(
    'returns null for a registration that is not Accepted with a confirmation number (%j)',
    async (override) => {
      const { lookup } = setup(() => accepted(override));
      expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toBeNull();
    }
  );

  it.each([[null], [{}], [[]], ['text'], [{ status: 7 }]])('an empty or malformed answer (%j) is unavailable, never "not registered"', async (answer) => {
    const { lookup } = setup(() => answer);
    await expect(lookup.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('keeps two LFIDs that share a verified email apart in the cache', async () => {
    const { lookup, proxyRequest } = setup(() => accepted());
    await lookup.findAcceptedRegistration('s', 'shared@b.example', { username: 'first', req });
    await lookup.findAcceptedRegistration('s', 'shared@b.example', { username: 'second', req });
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    await lookup.findAcceptedRegistration('s', 'shared@b.example', { username: 'first', req });
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });

  describe('cache scope', () => {
    it('never shares an Accepted registration between two subjects that share a verified email and have no username claim', async () => {
      const { lookup, proxyRequest } = setup(() => accepted());
      await lookup.findAcceptedRegistration('s', 'shared@b.example', { username: null, req: asSubject('auth0|first') });
      await lookup.findAcceptedRegistration('s', 'shared@b.example', { username: null, req: asSubject('auth0|second') });
      expect(proxyRequest).toHaveBeenCalledTimes(2); // the second subject's own token was checked, not the first's cached answer

      await lookup.findAcceptedRegistration('s', 'shared@b.example', { username: null, req: asSubject('auth0|first') });
      expect(proxyRequest).toHaveBeenCalledTimes(2); // the same subject still gets its own cached answer
    });

    it('bypasses the cache, for reads and writes, when the session has no subject', async () => {
      const { lookup, proxyRequest } = setup(() => accepted());
      for (const anonymous of [asSubject(), {} as never]) {
        await lookup.findAcceptedRegistration('s', 'a@b.example', { username: 'jane', req: anonymous });
        await lookup.findAcceptedRegistration('s', 'a@b.example', { username: 'jane', req: anonymous });
      }
      expect(proxyRequest).toHaveBeenCalledTimes(4);
      // Nothing was kept for a later subject-scoped request to find either.
      await lookup.findAcceptedRegistration('s', 'a@b.example', context);
      expect(proxyRequest).toHaveBeenCalledTimes(5);
    });
  });

  it('an Accepted answer without event name or start date is unavailable, not a half pass', async () => {
    const { lookup } = setup(() => accepted({ event_name: undefined }));
    await expect(lookup.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('returns null when the slug names no event, without calling the event service', async () => {
    const { lookup, proxyRequest } = setup(() => accepted(), null);
    expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toBeNull();
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('is unavailable when the event_uid cannot be resolved, or there is no request', async () => {
    const proxyRequest = vi.fn();
    const failing = new EventServiceRegistrationLookup(
      { proxyRequest } as never,
      { resolve: async () => Promise.reject(new Error('warehouse down')) } as never
    );
    await expect(failing.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
    const { lookup } = setup(() => accepted());
    await expect(lookup.findAcceptedRegistration('s', 'a@b.example')).rejects.toMatchObject({ statusCode: 503 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('forget drops the cached registrations of that subject only, so a cancelled registration is read again', async () => {
    const { lookup, proxyRequest } = setup(() => accepted());
    const mine = { username: 'me', req: asSubject('auth0|me') };
    const theirs = { username: 'them', req: asSubject('auth0|them') };
    await lookup.findAcceptedRegistration('s', 'me@b.example', mine);
    await lookup.findAcceptedRegistration('s', 'them@b.example', theirs);
    expect(proxyRequest).toHaveBeenCalledTimes(2);

    lookup.forget(asSubject('auth0|me'));
    await lookup.findAcceptedRegistration('s', 'me@b.example', mine);
    expect(proxyRequest).toHaveBeenCalledTimes(3);
    await lookup.findAcceptedRegistration('s', 'them@b.example', theirs);
    expect(proxyRequest).toHaveBeenCalledTimes(3);

    lookup.forget(asSubject()); // no subject: nothing to match, nothing dropped
    await lookup.findAcceptedRegistration('s', 'them@b.example', theirs);
    expect(proxyRequest).toHaveBeenCalledTimes(3);
  });

  it('does not cache a read that was in flight when the subject was forgotten', async () => {
    let release: (value: unknown) => void = () => undefined;
    const { lookup, proxyRequest } = setup(() => new Promise((resolve) => (release = resolve)));
    const mine = { username: 'me', req: asSubject('auth0|me') };
    const inFlight = lookup.findAcceptedRegistration('s', 'me@b.example', mine);
    await vi.waitFor(() => expect(proxyRequest).toHaveBeenCalledTimes(1));

    lookup.forget(asSubject('auth0|me')); // the cancellation lands while the read is out
    release(accepted());
    await inFlight;

    proxyRequest.mockImplementation(async () => accepted());
    await lookup.findAcceptedRegistration('s', 'me@b.example', mine);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
  });

  it('caches an Accepted result per person and event for five minutes, then reads again', async () => {
    const { lookup, proxyRequest, advance } = setup(() => accepted());
    await lookup.findAcceptedRegistration('s', 'a@b.example', context);
    await lookup.findAcceptedRegistration('s', 'A@B.example', context);
    expect(proxyRequest).toHaveBeenCalledTimes(1);
    await lookup.findAcceptedRegistration('s', 'other@b.example', context);
    expect(proxyRequest).toHaveBeenCalledTimes(2);
    advance(5 * 60 * 1000 + 1);
    await lookup.findAcceptedRegistration('s', 'a@b.example', context);
    expect(proxyRequest).toHaveBeenCalledTimes(3);
  });

  it('never caches a 404 or an error', async () => {
    let next: unknown = upstreamError(404);
    const { lookup, proxyRequest } = setup(() => next);
    expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toBeNull();
    next = upstreamError(503);
    await expect(lookup.findAcceptedRegistration('s', 'a@b.example', context)).rejects.toMatchObject({ statusCode: 503 });
    next = accepted();
    expect(await lookup.findAcceptedRegistration('s', 'a@b.example', context)).toMatchObject({ confirmationNumber: CONFIRMATION });
    expect(proxyRequest).toHaveBeenCalledTimes(3);
  });

  it('logs no confirmation number, name or email', async () => {
    const ok = setup(() => accepted());
    await ok.lookup.findAcceptedRegistration('s', 'jane@acme.example', context);
    const missing = setup(() => upstreamError(404));
    await missing.lookup.findAcceptedRegistration('s', 'jane@acme.example', context);
    const bad = setup(() => accepted({ event_name: undefined }));
    await bad.lookup.findAcceptedRegistration('s', 'jane@acme.example', context).catch(() => undefined);
    const logged = JSON.stringify([...logger.info.mock.calls, ...logger.warning.mock.calls]);
    expect(logged).not.toContain(CONFIRMATION);
    expect(logged).not.toContain('Jane');
    expect(logged).not.toContain('jane@acme.example');
  });
});

describe('EventServiceRegistrationLookup.canServe', () => {
  beforeEach(() => vi.clearAllMocks());

  it('is true only when /settings says registration_lookup is true', async () => {
    const { lookup, proxyRequest } = setup(() => ({ native_registration: false, registration_lookup: true }));
    expect(await lookup.canServe('s', { req })).toBe(true);
    expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt_123/settings', 'GET');
    expect(await setup(() => ({ native_registration: true, registration_lookup: false })).lookup.canServe('s', { req })).toBe(false);
    expect(await setup(() => ({})).lookup.canServe('s', { req })).toBe(false);
  });

  it("checks /settings for the row's event id (once the slug agrees), and for the resolved one when the row id is unusable", async () => {
    const row = setup(() => ({ registration_lookup: true }), { eventUid: 'row_evt_9' });
    expect(await row.lookup.canServe('s', { req, eventUid: 'row_evt_9' })).toBe(true);
    expect(row.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/row_evt_9/settings', 'GET');

    const gatewaze = setup(() => ({ registration_lookup: true }));
    expect(await gatewaze.lookup.canServe('s', { req, eventUid: 'gatewaze_42' })).toBe(true);
    expect(gatewaze.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt_123/settings', 'GET');
  });

  it('fails closed on 404, 5xx, a timeout, an unresolved slug or no request', async () => {
    for (const status of [404, 401, 429, 500]) {
      expect(await setup(() => upstreamError(status)).lookup.canServe('s', { req })).toBe(false);
    }
    expect(await setup(() => new Error('socket hang up')).lookup.canServe('s', { req })).toBe(false);
    expect(await setup(() => ({ registration_lookup: true }), null).lookup.canServe('s', { req })).toBe(false);
    expect(await setup(() => ({ registration_lookup: true })).lookup.canServe('s')).toBe(false);
  });

  it('remembers a settings answer for a minute, but never a 404 or an error', async () => {
    const ok = setup(() => ({ registration_lookup: true }));
    await ok.lookup.canServe('s', { req });
    await ok.lookup.canServe('s', { req });
    expect(ok.proxyRequest).toHaveBeenCalledTimes(1);
    ok.advance(60 * 1000 + 1);
    await ok.lookup.canServe('s', { req });
    expect(ok.proxyRequest).toHaveBeenCalledTimes(2);

    for (const status of [404, 503]) {
      const failing = setup(() => upstreamError(status));
      await failing.lookup.canServe('s', { req });
      await failing.lookup.canServe('s', { req });
      expect(failing.proxyRequest).toHaveBeenCalledTimes(2);
    }
  });

  it('asks nobody without a request', async () => {
    const { lookup, resolve } = setup(() => ({ registration_lookup: true }));
    expect(await lookup.canServe('s')).toBe(false);
    expect(resolve).not.toHaveBeenCalled();
  });
});
