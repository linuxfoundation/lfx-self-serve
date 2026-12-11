// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CventAttendee, CventContact, CventReadResult, RegistrationLookup } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MicroserviceError } from '../errors';
import { CventRegistrationLookup } from './cvent-registration-lookup.service';

const { logger } = vi.hoisted(() => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn() },
}));
vi.mock('./logger.service', () => ({ logger }));
// The real Cvent client pulls Angular through the shared utils barrel; every dependency is injected here.
vi.mock('./cvent.service', () => ({ CventService: class {} }));
vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: vi.fn() } }));

const TEST_EVENT = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';
const SLUG = 'test-one-page-form-2027';
const ok = <T>(data: T): CventReadResult<T> => ({ status: 'ok', data });
const down: CventReadResult<never> = { status: 'unavailable', reason: 'network' };

const contact = (id: string, over: Partial<CventContact> = {}): CventContact => ({
  id,
  firstName: 'Jane',
  lastName: 'Doe',
  sourceId: null,
  lastModified: null,
  ...over,
});
const attendee = (over: Partial<CventAttendee> = {}): CventAttendee => ({
  id: 'a1',
  status: 'Accepted',
  confirmationNumber: 'CONF-12345',
  contactId: 'c1',
  admissionItemId: 'item-1',
  registrationTypeId: 'type-1',
  ...over,
});

function build(
  options: {
    flag?: boolean;
    config?: unknown;
    contactsByEmail?: CventContact[];
    contactsBySource?: CventReadResult<CventContact[]>;
    attendees?: Record<string, CventAttendee[]>;
  } = {}
) {
  const {
    flag = true,
    config = { [SLUG]: { enabled: true, cventEventId: TEST_EVENT } },
    contactsByEmail = [contact('c1')],
    attendees = { c1: [attendee()] },
  } = options;
  const people = {
    listContactsByEmail: vi.fn(async () => ok(contactsByEmail)),
    listContactsBySourceId: vi.fn(async () => options.contactsBySource ?? ok<CventContact[]>([])),
    listAttendeesForContact: vi.fn(async (_req: unknown, _event: string, contactId: string) => ok(attendees[contactId] ?? [])),
  };
  const events = {
    getEvent: vi.fn(async () =>
      ok({
        id: TEST_EVENT,
        name: 'TEST ONE PAGE FORM 2027',
        code: null,
        startDate: '2027-04-28T09:00:00Z',
        endDate: '2027-04-29T17:00:00Z',
        status: null,
        timezone: 'America/Los_Angeles',
        venueName: null,
        venueCity: null,
      })
    ),
    getAdmissionItems: vi.fn(async () => ok([{ id: 'item-1', name: 'Member' }])),
    getRegistrationTypes: vi.fn(async () => ok([{ id: 'type-1', name: 'Attendee type', code: 'A', pathId: null }])),
  };
  const flags = { isFlagEnabled: vi.fn(async () => flag), getJsonFlag: vi.fn(async () => config) } as never;
  const fallback: RegistrationLookup = { findAcceptedRegistration: vi.fn(async () => Promise.reject(new MicroserviceError('unavailable', 503, 'X'))) };
  return { lookup: new CventRegistrationLookup(fallback, { people: people as never, events: events as never, flags }), people, events, fallback };
}

describe('CventRegistrationLookup (interim)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns the Accepted registration for the test event with the pass fields', async () => {
    const { lookup } = build();
    const registration = await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' });
    expect(registration).toEqual({
      confirmationNumber: 'CONF-12345',
      attendeeName: 'Jane Doe',
      ticketName: 'Member',
      status: 'Accepted',
      eventName: 'TEST ONE PAGE FORM 2027',
      startDate: '2027-04-28T09:00:00Z',
      endDate: '2027-04-29T17:00:00Z',
      venue: '',
      timezone: 'America/Los_Angeles',
    });
  });

  it('maps the Cvent venue name and city onto the pass, and leaves both blank when Cvent lists none', async () => {
    const { lookup, events } = build();
    events.getEvent.mockResolvedValueOnce(
      ok({
        id: TEST_EVENT,
        name: 'E',
        code: null,
        startDate: '2027-04-28T16:00:00Z',
        endDate: '2027-04-29T00:00:00Z',
        status: null,
        timezone: 'America/Los_Angeles',
        venueName: 'Moscone Center',
        venueCity: 'San Francisco',
      }) as never
    );
    const withVenue = await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' });
    expect(withVenue).toMatchObject({ venue: 'Moscone Center', venueCity: 'San Francisco' });

    const blank = await build().lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' });
    expect(blank?.venue).toBe('');
    expect(blank).not.toHaveProperty('venueCity');
  });

  it('matches on LFID username Source ID first, then the verified email', async () => {
    const { lookup, people } = build({
      contactsBySource: ok([contact('c-source', { sourceId: 'jdoe' })]),
      contactsByEmail: [contact('c-email')],
      attendees: {
        'c-source': [attendee({ confirmationNumber: 'SOURCE-1', contactId: 'c-source' })],
        'c-email': [attendee({ confirmationNumber: 'EMAIL-1', contactId: 'c-email' })],
      },
    });
    const registration = await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' });
    expect(registration?.confirmationNumber).toBe('SOURCE-1');
    expect(people.listContactsBySourceId).toHaveBeenCalledWith(undefined, 'jdoe');
  });

  it('falls back to the email when the username matches no contact or the Source ID query fails', async () => {
    for (const contactsBySource of [ok<CventContact[]>([]), down]) {
      const { lookup } = build({ contactsBySource });
      expect((await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' }))?.confirmationNumber).toBe('CONF-12345');
    }
  });

  describe('a lookup branch that failed', () => {
    const sourceContact = contact('c-source', { sourceId: 'jdoe' });

    it('is unavailable (503) when the email lookup failed and the Source ID contact has no Accepted registration', async () => {
      const { lookup, people } = build({ contactsBySource: ok([sourceContact]), attendees: {} });
      people.listContactsByEmail.mockResolvedValue(down as never);
      await expect(lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' })).rejects.toMatchObject({ statusCode: 503 });
    });

    it('still returns a registration the Source ID contact has when the email lookup failed', async () => {
      const { lookup, people } = build({
        contactsBySource: ok([sourceContact]),
        attendees: { 'c-source': [attendee({ contactId: 'c-source', confirmationNumber: 'SOURCE-1' })] },
      });
      people.listContactsByEmail.mockResolvedValue(down as never);
      expect((await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' }))?.confirmationNumber).toBe('SOURCE-1');
    });

    it('is unavailable (503) when the Source ID lookup failed and no email contact has an Accepted registration', async () => {
      const { lookup } = build({ contactsBySource: down, attendees: {} });
      await expect(lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' })).rejects.toMatchObject({ statusCode: 503 });
    });

    it('is unavailable (503) when the email lookup failed and there are no Source ID contacts to check', async () => {
      const { lookup, people } = build();
      people.listContactsByEmail.mockResolvedValue(down as never);
      await expect(lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' })).rejects.toMatchObject({ statusCode: 503 });
    });

    it('is null (404) only when every branch answered and none found an Accepted registration', async () => {
      const { lookup } = build({ contactsBySource: ok([sourceContact]), attendees: {} });
      expect(await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' })).toBeNull();
    });
  });

  it('does not query by Source ID when the session has no username', async () => {
    const { lookup, people } = build();
    await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null });
    expect(people.listContactsBySourceId).not.toHaveBeenCalled();
  });

  it('checks every contact that shares the email and uses the one that has an Accepted attendee', async () => {
    const { lookup } = build({
      contactsByEmail: [contact('c1', { lastModified: '2027-01-02T00:00:00Z' }), contact('c2', { lastModified: '2027-01-01T00:00:00Z' })],
      attendees: { c1: [], c2: [attendee({ contactId: 'c2', confirmationNumber: 'SECOND' })] },
    });
    expect((await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null }))?.confirmationNumber).toBe('SECOND');
  });

  it.each([['Pending'], ['Declined'], ['Cancelled'], [null]])('is null when the only attendee is %s', async (status) => {
    const { lookup } = build({ attendees: { c1: [attendee({ status })] } });
    expect(await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).toBeNull();
  });

  it('is null when an Accepted attendee has no confirmation number', async () => {
    const { lookup } = build({ attendees: { c1: [attendee({ confirmationNumber: null })] } });
    expect(await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).toBeNull();
  });

  it('returns an Accepted registration found within the first five contacts even when more contacts exist', async () => {
    const contacts = Array.from({ length: 7 }, (_, i) => contact(`c${i}`, { lastModified: `2027-01-0${7 - i}T00:00:00Z` }));
    const { lookup } = build({ contactsByEmail: contacts, attendees: { c4: [attendee({ contactId: 'c4', confirmationNumber: 'FIFTH' })] } });
    expect((await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null }))?.confirmationNumber).toBe('FIFTH');
  });

  it('reports unavailable (503), never not registered, when the contact cap stops the search before every contact was checked', async () => {
    const contacts = Array.from({ length: 6 }, (_, i) => contact(`c${i}`, { lastModified: `2027-01-0${6 - i}T00:00:00Z` }));
    // Only the sixth contact holds the Accepted registration; the cap never reaches it.
    const { lookup, people } = build({ contactsByEmail: contacts, attendees: { c5: [attendee({ contactId: 'c5' })] } });
    await expect(lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).rejects.toMatchObject({ statusCode: 503 });
    expect(people.listAttendeesForContact).toHaveBeenCalledTimes(5);
  });

  it('is still null (404) when exactly five contacts were all checked and none is Accepted', async () => {
    const contacts = Array.from({ length: 5 }, (_, i) => contact(`c${i}`));
    const { lookup } = build({ contactsByEmail: contacts, attendees: {} });
    expect(await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).toBeNull();
  });

  it('is null when there is no contact', async () => {
    const { lookup } = build({ contactsByEmail: [] });
    expect(await lookup.findAcceptedRegistration(SLUG, 'nobody@acme.example', { username: null })).toBeNull();
  });

  it('can serve exactly the test event while the flag is on, and reads no Cvent data to say so', async () => {
    const on = build();
    expect(await on.lookup.canServe(SLUG)).toBe(true);
    expect(on.people.listContactsByEmail).not.toHaveBeenCalled();
    expect(await build({ flag: false }).lookup.canServe(SLUG)).toBe(false);
    expect(await build({ config: {} }).lookup.canServe(SLUG)).toBe(false);
    expect(await build({ config: { [SLUG]: { enabled: true, cventEventId: '11111111-2222-3333-4444-555555555555' } } }).lookup.canServe(SLUG)).toBe(false);
    expect(await build({ config: { [SLUG]: { enabled: true } } }).lookup.canServe(SLUG)).toBe(false);
  });

  it('hands every event other than the test event to the fallback, without reading Cvent', async () => {
    for (const config of [
      {},
      { [SLUG]: { enabled: true, cventEventId: '11111111-2222-3333-4444-555555555555' } },
      { [SLUG]: { enabled: true } },
      'garbage',
      null,
    ]) {
      const { lookup, people, fallback } = build({ config });
      await expect(lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' })).rejects.toBeInstanceOf(MicroserviceError);
      expect(fallback.findAcceptedRegistration).toHaveBeenCalled();
      expect(people.listContactsByEmail).not.toHaveBeenCalled();
    }
  });

  it('hands over to the fallback when the testers flag is off, and for a malformed slug', async () => {
    for (const [flag, slug] of [
      [false, SLUG],
      [true, '../x'],
    ] as const) {
      const { lookup, people } = build({ flag });
      await expect(lookup.findAcceptedRegistration(slug, 'jane@acme.example', { username: 'jdoe' })).rejects.toBeInstanceOf(MicroserviceError);
      expect(people.listContactsByEmail).not.toHaveBeenCalled();
    }
  });

  it('reads the event entry by its `slug` field too', async () => {
    const { lookup } = build({ config: { 'some-key': { slug: SLUG, enabled: true, cventEventId: TEST_EVENT } } });
    expect(await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).not.toBeNull();
  });

  it('rejects with a 503 when Cvent is unavailable, never returning a partial pass', async () => {
    const people = build();
    people.people.listContactsByEmail.mockResolvedValue(down as never);
    await expect(people.lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).rejects.toMatchObject({ statusCode: 503 });

    const attendeesDown = build();
    attendeesDown.people.listAttendeesForContact.mockResolvedValue(down as never);
    await expect(attendeesDown.lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).rejects.toMatchObject({ statusCode: 503 });

    const eventDown = build();
    eventDown.events.getEvent.mockResolvedValue(down as never);
    await expect(eventDown.lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null })).rejects.toMatchObject({ statusCode: 503 });
  });

  it('still returns the pass when only the ticket names cannot be read', async () => {
    const { lookup, events } = build();
    events.getAdmissionItems.mockResolvedValue(down as never);
    events.getRegistrationTypes.mockResolvedValue(down as never);
    expect((await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null }))?.ticketName).toBe('Attendee');
  });

  it.each([[null], ['not a zone']])('keeps UTC and logs a warning, without throwing, when the event time zone is %j', async (timezone) => {
    const { lookup, events } = build();
    events.getEvent.mockResolvedValue(
      ok({
        id: TEST_EVENT,
        name: 'E',
        code: null,
        startDate: '2027-04-28T16:00:00Z',
        endDate: '2027-04-29T00:00:00Z',
        status: null,
        timezone,
        venueName: null,
        venueCity: null,
      }) as never
    );
    const registration = await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: null });
    expect(registration).not.toBeNull();
    expect(registration).not.toHaveProperty('timezone');
    expect(logger.warning).toHaveBeenCalledWith(undefined, 'wallet_pass_cvent_lookup', expect.stringContaining('time zone'), expect.any(Object));
  });

  it('never logs the confirmation number, name, email or username', async () => {
    const { lookup } = build();
    await lookup.findAcceptedRegistration(SLUG, 'jane@acme.example', { username: 'jdoe' });
    const logged = JSON.stringify([...logger.info.mock.calls, ...logger.warning.mock.calls]);
    for (const secret of ['CONF-12345', 'Jane', 'jane@acme.example', 'jdoe']) {
      expect(logged).not.toContain(secret);
    }
  });
});
