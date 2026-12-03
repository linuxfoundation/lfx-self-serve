// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('@lfx-one/shared/constants', async () => vi.importActual('../../../../../packages/shared/src/constants/event-registration.constants'));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('@lfx-one/shared/utils/org-selector.utils'));

import { TokenBucket } from '../utils/token-bucket';
import { CventService } from './cvent.service';
import { logger } from './logger.service';

const EVENT_ID = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';
const ATTENDEE_ID = '33333333-cccc-4ccc-8ccc-333333333333';
const CONTACT_ID = 'AAAAAAAA-1111-4111-8111-AAAAAAAAAAAA';
const READ_SECRET = 'read-secret-value';
const WRITE_SECRET = 'write-secret-value';
const TOKEN = 'write-access-token-value';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function makeService() {
  let time = 1_000_000;
  const sleep = async (ms: number) => {
    time += ms;
  };
  const now = () => time;
  return new CventService({ sleep, now, bucket: new TokenBucket({ ratePerSecond: 1000, now, sleep }) });
}

const attendeeInput = {
  eventId: EVENT_ID,
  contactId: CONTACT_ID,
  admissionItemId: 'a1',
  registrationTypeId: 't1',
  pathId: 'p1',
  answers: [{ questionId: 'q1', values: ['hello'] }],
  referenceId: 'utm_source=x',
};

describe('CventService writes', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let tokenAuthHeaders: string[];

  /** Routes by URL: token endpoint answers with a token and records which client authenticated; other calls use `handler`. */
  const route = (handler: (url: string, init: RequestInit) => Response) => {
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (String(url).endsWith('/token')) {
        tokenAuthHeaders.push((init.headers as Record<string, string>)['Authorization']);
        return json({ access_token: TOKEN, expires_in: 3600 });
      }
      return handler(String(url), init);
    });
  };
  const apiCalls = () => fetchMock.mock.calls.filter(([url]) => !String(url).endsWith('/token'));

  beforeEach(() => {
    vi.stubEnv('CVENT_CLIENT_ID', 'read-id');
    vi.stubEnv('CVENT_CLIENT_SECRET', READ_SECRET);
    vi.stubEnv('CVENT_WRITE_CLIENT_ID', 'write-id');
    vi.stubEnv('CVENT_WRITE_CLIENT_SECRET', WRITE_SECRET);
    vi.stubEnv('CVENT_API_BASE_URL', 'https://cvent.example.test/api');
    vi.stubEnv('CVENT_TOKEN_URL', 'https://cvent.example.test/token');
    tokenAuthHeaders = [];
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('authenticates writes with the write pair, not the read pair', async () => {
    route(() => json({ data: [] }));
    await makeService().findAttendeeForContact(undefined, EVENT_ID, CONTACT_ID);
    expect(tokenAuthHeaders).toEqual([`Basic ${Buffer.from('write-id:' + WRITE_SECRET).toString('base64')}`]);
  });

  it('is unavailable (not_configured) when only the read pair is set', async () => {
    vi.stubEnv('CVENT_WRITE_CLIENT_ID', '');
    const result = await makeService().createAttendee(undefined, attendeeInput);
    expect(result).toEqual({ status: 'unavailable', reason: 'not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('finds an existing contact case-insensitively and does not create one', async () => {
    route(() => json({ data: [{ id: CONTACT_ID, email: 'Test+One@Example.com' }] }));
    const result = await makeService().findOrCreateContact(undefined, { email: 'test+one@example.com', firstName: 'A', lastName: 'B' });
    expect(result).toEqual({ status: 'ok', data: CONTACT_ID });
    expect(apiCalls().every(([, init]) => init.method === 'GET')).toBe(true);
  });

  it('creates the contact when none exists and returns the item id from the 207 response', async () => {
    route((_url, init) => (init.method === 'POST' ? json([{ status: 201, data: { id: CONTACT_ID } }], 207) : json({ data: [] })));
    const result = await makeService().findOrCreateContact(undefined, { email: 'new@example.com', firstName: 'A', lastName: 'B' });
    expect(result).toEqual({ status: 'ok', data: CONTACT_ID });
    const post = apiCalls().find(([, init]) => init.method === 'POST');
    expect(String(post?.[0])).toBe('https://cvent.example.test/api/contacts');
    expect(JSON.parse(post?.[1].body as string)).toEqual([{ email: 'new@example.com', firstName: 'A', lastName: 'B' }]);
  });

  it('treats a failed per-item status inside a 207 as unavailable', async () => {
    route((_url, init) => (init.method === 'POST' ? json([{ status: 400, message: 'bad' }], 207) : json({ data: [] })));
    const result = await makeService().findOrCreateContact(undefined, { email: 'new@example.com', firstName: 'A', lastName: 'B' });
    expect(result.status).toBe('unavailable');
  });

  it('escapes single quotes in the contact filter by doubling them, so an apostrophe email works and cannot break out', async () => {
    route(() => json({ data: [{ id: CONTACT_ID, email: "o'brien@example.com" }] }));
    const result = await makeService().findOrCreateContact(undefined, { email: "o'brien@example.com", firstName: 'A', lastName: 'B' });
    expect(result).toEqual({ status: 'ok', data: CONTACT_ID });
    expect(decodeURIComponent(String(apiCalls()[0][0]))).toContain("filter=email eq 'o''brien@example.com'");

    fetchMock.mockClear();
    route(() => json({ data: [] }));
    await makeService().findOrCreateContact(undefined, { email: "x' or 1 eq 1 or email eq '", firstName: 'A', lastName: 'B' });
    expect(decodeURIComponent(String(apiCalls()[0][0]))).toContain("filter=email eq 'x'' or 1 eq 1 or email eq '''");
  });

  it('refuses an email with control characters before any call', async () => {
    const result = await makeService().findOrCreateContact(undefined, { email: 'a\nb@example.com', firstName: 'A', lastName: 'B' });
    expect(result.status).toBe('unavailable');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates an Accepted attendee with sendEmail false and returns its id', async () => {
    route(() => json([{ status: 200, data: { id: ATTENDEE_ID } }], 207));
    const result = await makeService().createAttendee(undefined, attendeeInput);
    expect(result).toEqual({ status: 'ok', data: ATTENDEE_ID });
    const body = JSON.parse(apiCalls()[0][1].body as string)[0];
    expect(body).toMatchObject({
      status: 'Accepted',
      sendEmail: false,
      referenceId: 'utm_source=x',
      answers: [{ question: { id: 'q1' }, value: ['hello'] }],
      event: { id: EVENT_ID },
      contact: { id: CONTACT_ID },
      admissionItem: { id: 'a1' },
      registrationType: { id: 't1' },
      registrationPath: { id: 'p1' },
    });
  });

  it('never replays an attendee POST after a 5xx or a network failure', async () => {
    route(() => new Response(null, { status: 503 }));
    expect((await makeService().createAttendee(undefined, attendeeInput)).status).toBe('unavailable');
    expect(apiCalls()).toHaveLength(1);

    fetchMock.mockReset();
    route(() => {
      throw new TypeError('network down');
    });
    expect((await makeService().createAttendee(undefined, attendeeInput)).status).toBe('unavailable');
    expect(apiCalls()).toHaveLength(1);
  });

  it('idempotent lookup matches the contact id case-insensitively', async () => {
    route(() => json({ data: [{ id: ATTENDEE_ID, confirmationNumber: 'ABC123', contact: { id: CONTACT_ID.toLowerCase() }, referenceId: 'utm_source=x' }] }));
    const result = await makeService().findAttendeeForContact(undefined, EVENT_ID, CONTACT_ID);
    expect(result).toMatchObject({ status: 'ok', data: { id: ATTENDEE_ID, confirmationNumber: 'ABC123' } });
  });

  it('idempotent lookup ignores another contact on the event', async () => {
    route(() => json({ data: [{ id: ATTENDEE_ID, contact: { id: 'someone-else' }, referenceId: 'utm_source=x' }] }));
    const result = await makeService().findAttendeeForContact(undefined, EVENT_ID, CONTACT_ID);
    expect(result).toEqual({ status: 'ok', data: null });
  });

  it('idempotent lookup finds the contact on a later page and whatever the referenceId', async () => {
    let page = 0;
    route(() =>
      page++ === 0
        ? json({ data: [{ id: 'x1', contact: { id: 'someone-else' } }], paging: { nextToken: 'next' } })
        : json({ data: [{ id: ATTENDEE_ID, contact: { id: CONTACT_ID }, referenceId: 'utm_source=other-campaign' }] })
    );
    const result = await makeService().findAttendeeForContact(undefined, EVENT_ID, CONTACT_ID);
    expect(result).toMatchObject({ status: 'ok', data: { id: ATTENDEE_ID } });
    expect(apiCalls()).toHaveLength(2);
  });

  it('looks the contact up again when a 2xx create carries no readable id', async () => {
    let lookups = 0;
    route((_url, init) => {
      if (init.method === 'POST') return json({}, 201);
      return lookups++ === 0 ? json({ data: [] }) : json({ data: [{ id: CONTACT_ID, email: 'new@example.com' }] });
    });
    const result = await makeService().findOrCreateContact(undefined, { email: 'new@example.com', firstName: 'A', lastName: 'B' });
    expect(result).toEqual({ status: 'ok', data: CONTACT_ID });
  });

  it('reads the confirmation number from GET /attendees/{id}', async () => {
    route(() => json({ id: ATTENDEE_ID, confirmationNumber: 'KHN2S7QW25D', contact: { id: CONTACT_ID }, status: 'Accepted', createdBy: 'staff@example.com' }));
    const result = await makeService().getAttendee(undefined, ATTENDEE_ID);
    expect(result).toEqual({
      status: 'ok',
      data: { id: ATTENDEE_ID, confirmationNumber: 'KHN2S7QW25D', contactId: CONTACT_ID, referenceId: null, status: 'Accepted' },
    });
  });

  it('logs the failed 207 item status and a truncated message, masking emails and submitted values', async () => {
    route(() => json([{ status: 400, message: `Invalid value private-answer-text for question; contact pii@example.com ${'x'.repeat(400)}` }], 207));
    const result = await makeService().createAttendee(undefined, { ...attendeeInput, answers: [{ questionId: 'q1', values: ['private-answer-text'] }] });
    expect(result).toEqual({ status: 'unavailable', reason: 'bad_response' });
    const call = (logger.warning as ReturnType<typeof vi.fn>).mock.calls.find(([, , message]) => message === 'Cvent write item failed');
    expect(call?.[3]).toMatchObject({ path: '/attendees', item_status: 400 });
    expect(call?.[3].item_message.length).toBeLessThanOrEqual(200);
    expect(call?.[3].item_message).toContain('[value]');
    expect(call?.[3].item_message).not.toContain('private-answer-text');
    expect(call?.[3].item_message).not.toContain('pii@example.com');
  });

  describe('contact selection when several contacts share the email', () => {
    const two = [
      { id: 'AAAAAAAA-1111-4111-8111-AAAAAAAAAAAA', email: 'same@example.com', sourceId: 'someone-else', lastModified: '2026-11-10T00:00:00Z' },
      { id: 'BBBBBBBB-2222-4222-8222-BBBBBBBBBBBB', email: 'same@example.com', sourceId: 'LFID-User', lastModified: '2023-01-01T00:00:00Z' },
    ];
    const who = { email: 'same@example.com', firstName: 'A', lastName: 'B' };
    const rule = () => (logger.info as ReturnType<typeof vi.fn>).mock.calls.find(([, , message]) => message === 'Cvent contact selected')?.[3];

    it('prefers the contact whose sourceId equals the LFID username (case-insensitive) and logs the rule', async () => {
      route(() => json({ data: two }));
      const result = await makeService().findOrCreateContact(undefined, { ...who, username: 'lfid-user' });
      expect(result).toEqual({ status: 'ok', data: 'BBBBBBBB-2222-4222-8222-BBBBBBBBBBBB' });
      expect(JSON.stringify(rule()).toLowerCase()).not.toContain('lfid-user');
      expect(rule()).toEqual({
        candidates: 2,
        rule: 'source_id',
        compared_session_field: 'https://sso.linuxfoundation.org/claims/username',
        username_present: true,
        candidates_with_source_id: 2,
      });
    });

    it('falls back to the most recently modified contact and logs the rule', async () => {
      route(() => json({ data: two }));
      const result = await makeService().findOrCreateContact(undefined, { ...who, username: 'nobody' });
      expect(result).toEqual({ status: 'ok', data: 'AAAAAAAA-1111-4111-8111-AAAAAAAAAAAA' });
      expect(rule()).toEqual({
        candidates: 2,
        rule: 'most_recent',
        compared_session_field: 'https://sso.linuxfoundation.org/claims/username',
        username_present: true,
        candidates_with_source_id: 2,
      });
    });

    it('logs single for one match', async () => {
      route(() => json({ data: [two[0]] }));
      await makeService().findOrCreateContact(undefined, who);
      expect(rule()).toEqual({
        candidates: 1,
        rule: 'single',
        compared_session_field: 'https://sso.linuxfoundation.org/claims/username',
        username_present: false,
        candidates_with_source_id: 1,
      });
    });
  });

  describe('findAttendeeForEmail', () => {
    const contacts = [
      { id: 'AAAAAAAA-1111-4111-8111-AAAAAAAAAAAA', email: 'same@example.com' },
      { id: 'BBBBBBBB-2222-4222-8222-BBBBBBBBBBBB', email: 'same@example.com' },
    ];
    const attendeeFor = (contactId: string) => ({ id: 'att-1', contact: { id: contactId }, status: 'Accepted', confirmationNumber: 'CONF1' });
    const EVENT = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';

    it('finds an attendee registered under any contact that shares the email', async () => {
      route((url) =>
        url.includes('/contacts')
          ? json({ data: contacts })
          : json({ data: url.includes('BBBBBBBB') ? [attendeeFor('bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb')] : [] })
      );
      const result = await makeService().findAttendeeForEmail(undefined, EVENT, 'same@example.com');
      expect(result).toMatchObject({ status: 'ok', data: { id: 'att-1', confirmationNumber: 'CONF1' } });
      const line = (logger.info as ReturnType<typeof vi.fn>).mock.calls.find(([, , message]) => message === 'Cvent existing attendee found')?.[3];
      expect(line).toEqual({ event_id: EVENT, attendee_id: 'att-1', contacts_searched: 2 });
      expect(JSON.stringify(line)).not.toContain('same@example.com');
    });

    it('returns null when no contact has an attendee on the event', async () => {
      route((url) => (url.includes('/contacts') ? json({ data: contacts }) : json({ data: [] })));
      expect(await makeService().findAttendeeForEmail(undefined, EVENT, 'same@example.com')).toEqual({ status: 'ok', data: null });
    });

    it('returns null when there is no contact at all', async () => {
      route(() => json({ data: [] }));
      expect(await makeService().findAttendeeForEmail(undefined, EVENT, 'same@example.com')).toEqual({ status: 'ok', data: null });
    });
  });

  it('never logs secrets, tokens, contact details or answers', async () => {
    route((_url, init) => (init.method === 'POST' ? new Response(null, { status: 401 }) : json({ data: [] })));
    await makeService().createAttendee(undefined, { ...attendeeInput, answers: [{ questionId: 'q1', values: ['private-answer-text'] }] });
    await makeService().findOrCreateContact(undefined, { email: 'pii@example.com', firstName: 'Pii', lastName: 'Name' });
    const logged = JSON.stringify([...Object.values(logger).flatMap((fn) => (fn as ReturnType<typeof vi.fn>).mock.calls)]).toLowerCase();
    for (const forbidden of [WRITE_SECRET, READ_SECRET, TOKEN, 'bearer', 'private-answer-text', 'pii@example.com', 'createdby']) {
      expect(logged).not.toContain(forbidden.toLowerCase());
    }
  });
});
