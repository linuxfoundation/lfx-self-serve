// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('@lfx-one/shared/constants', async () => vi.importActual('../../../../../packages/shared/src/constants/event-registration.constants'));
// The utils barrel pulls Angular into this node suite; single-flight only needs the filter-safety predicates.
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('@lfx-one/shared/utils/org-selector.utils'));

import { logger } from './logger.service';
import { CventService } from './cvent.service';
import { SlidingWindowRateLimiter } from '../utils/rate-limiter';

const EVENT_ID = '6b0e14bf-42c2-4621-a35c-9d0b3eeb8042';
const Q1 = '11111111-aaaa-4aaa-8aaa-111111111111';
const Q2 = '22222222-bbbb-4bbb-8bbb-222222222222';
const SECRET = 'test-client-secret-value';
const TOKEN = 'test-access-token-value';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const tokenResponse = () => json({ access_token: TOKEN, expires_in: 3600 });
const empty = (status: number, headers: Record<string, string> = {}) => new Response(null, { status, headers });

function setup() {
  const sleeps: number[] = [];
  let time = 1_000_000;
  const sleep = async (ms: number) => {
    sleeps.push(ms);
    time += ms;
  };
  const now = () => time;
  const advance = (ms: number) => {
    time += ms;
  };
  const service = new CventService({ sleep, now, limiter: new SlidingWindowRateLimiter({ limit: 1000, now, sleep }) });
  return { service, sleeps, advance };
}

describe('CventService', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubEnv('CVENT_CLIENT_ID', 'test-client-id');
    vi.stubEnv('CVENT_CLIENT_SECRET', SECRET);
    vi.stubEnv('CVENT_API_BASE_URL', 'https://cvent.example.test/api');
    vi.stubEnv('CVENT_WRITE_CLIENT_ID', 'write-client-id-must-not-be-used');
    vi.stubEnv('CVENT_WRITE_CLIENT_SECRET', 'write-client-secret-must-not-be-used');
    vi.stubEnv('CVENT_TOKEN_URL', 'https://cvent.example.test/token');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  const apiCalls = () => fetchMock.mock.calls.filter(([url]) => !String(url).endsWith('/token'));

  it('reads registration types, including the default one, and sends only GET with a bearer token', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: '00000000-0000-0000-0000-000000000000', name: '', code: '', registrationPath: {}, openForRegistration: true },
          { id: 't1', name: 'Attendee', code: 'Attendee', registrationPath: { id: 'p1' }, openForRegistration: true },
          { id: 't2', name: 'Speaker', code: 'Speaker', registrationPath: {}, openForRegistration: false },
        ],
      })
    );

    const result = await service.getRegistrationTypes(undefined, EVENT_ID);

    expect(result).toEqual({
      status: 'ok',
      data: [
        { id: '00000000-0000-0000-0000-000000000000', name: '', code: '', pathId: null, openForRegistration: true },
        { id: 't1', name: 'Attendee', code: 'Attendee', pathId: 'p1', openForRegistration: true },
        { id: 't2', name: 'Speaker', code: 'Speaker', pathId: null, openForRegistration: false },
      ],
    });
    const [url, init] = apiCalls()[0];
    expect(String(url)).toBe(`https://cvent.example.test/api/events/${EVENT_ID}/registration-types?limit=100`);
    expect(init.method).toBe('GET');
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it('never issues a non-GET request to the Cvent API', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValue(json({ data: [] }));
    await service.getRegistrationTypes(undefined, EVENT_ID);
    await service.getAdmissionItems(undefined, EVENT_ID);
    await service.getFeeItems(undefined, EVENT_ID);
    await service.getQuestions(undefined, EVENT_ID);
    expect(apiCalls().every(([, init]) => init.method === 'GET')).toBe(true);
  });

  it('uses only the read credentials, never the write pair', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    await service.getRegistrationTypes(undefined, EVENT_ID);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from(`test-client-id:${SECRET}`).toString('base64')}`);
    expect(JSON.stringify(fetchMock.mock.calls)).not.toContain('must-not-be-used');
  });

  it('reads admission items through the filtered collection, not the per-event path', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(json({ data: [{ id: 'a1', name: 'Event Registration', createdBy: 'staff@example.test' }] }));
    const result = await service.getAdmissionItems(undefined, EVENT_ID);
    expect(result).toEqual({ status: 'ok', data: [{ id: 'a1', name: 'Event Registration' }] });
    expect(String(apiCalls()[0][0])).toBe(`https://cvent.example.test/api/admission-items?filter=event.id%20eq%20'${EVENT_ID}'`);
    expect(JSON.stringify(result)).not.toContain('staff@example.test');
  });

  it('reads the price from fee-items', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({ data: [{ id: 'f1', name: 'Fee', amount: 100, currency: 'USD', product: { id: 'a1', type: 'AdmissionItem' }, active: true, default: true }] })
    );
    expect(await service.getFeeItems(undefined, EVENT_ID)).toEqual({
      status: 'ok',
      data: { items: [{ id: 'f1', name: 'Fee', amount: 100, currency: 'USD', productId: 'a1', active: true, isDefault: true }], unreadable: [] },
    });
    expect(String(apiCalls()[0][0])).toBe(`https://cvent.example.test/api/events/${EVENT_ID}/fee-items`);
  });

  it('skips a fee row it cannot map, keeps the rest, and reports the row by product without logging values', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: 'f1', name: 'Fee', amount: 100, currency: 'USD', product: { id: 'a1' }, active: true, default: true },
          { id: 'f2', name: 'Broken amount', amount: 'free', product: { id: 'a1' } },
          { id: 'f3', name: 'No product', amount: 5 },
          { name: 'No id', amount: 5, product: { id: 'a2' } },
        ],
      })
    );
    const result = await service.getFeeItems(undefined, EVENT_ID);
    expect(result).toEqual({
      status: 'ok',
      data: {
        items: [{ id: 'f1', name: 'Fee', amount: 100, currency: 'USD', productId: 'a1', active: true, isDefault: true }],
        unreadable: [{ productId: 'a1' }, { productId: null }, { productId: 'a2' }],
      },
    });
    const logged = vi.mocked(logger.warning).mock.calls.find((call) => call[2] === 'Skipped unreadable fee items');
    expect(logged?.[3]).toEqual({ resource: 'fee-items', skipped: 3, kept: 1 });
    expect(JSON.stringify(logged)).not.toContain('Broken amount');
  });

  it('does not invent a currency: a fee row without a readable one is unreadable', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: 'f1', name: 'No currency', amount: 25, product: { id: 'a1' }, active: true, default: true },
          { id: 'f2', name: 'Empty currency', amount: 25, currency: '', product: { id: 'a1' } },
          { id: 'f3', name: 'Euro', amount: 25, currency: 'EUR', product: { id: 'a1' }, active: true, default: true },
        ],
      })
    );
    expect(await service.getFeeItems(undefined, EVENT_ID)).toEqual({
      status: 'ok',
      data: {
        items: [{ id: 'f3', name: 'Euro', amount: 25, currency: 'EUR', productId: 'a1', active: true, isDefault: true }],
        unreadable: [{ productId: 'a1' }, { productId: 'a1' }],
      },
    });
  });

  it('never reads a negative or missing amount as free: those rows are unreadable', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: 'f1', name: 'Fee', product: { id: 'a1' } },
          { id: 'f2', name: 'Neg', amount: -1, product: { id: 'a1' } },
        ],
      })
    );
    const result = await service.getFeeItems(undefined, EVENT_ID);
    expect(result).toEqual({ status: 'ok', data: { items: [], unreadable: [{ productId: 'a1' }, { productId: 'a1' }] } });
  });

  it('reads the event', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        id: EVENT_ID,
        title: 'Test Event',
        code: 'TEST1',
        status: 'Active',
        start: '2027-01-01',
        end: '2027-01-02',
        timezone: 'America/Los_Angeles',
        createdBy: 'staff@example.test',
      })
    );
    const result = await service.getEvent(undefined, EVENT_ID);
    expect(result).toEqual({
      status: 'ok',
      data: {
        id: EVENT_ID,
        name: 'Test Event',
        code: 'TEST1',
        startDate: '2027-01-01',
        endDate: '2027-01-02',
        status: 'Active',
        timezone: 'America/Los_Angeles',
        venueName: null,
        venueCity: null,
      },
    });
    expect(JSON.stringify(result)).not.toContain('staff@example.test');
  });

  it.each([
    ['a venues array, city on the venue', { venues: [{ name: 'Moscone Center', city: 'San Francisco' }] }, 'Moscone Center', 'San Francisco'],
    ['a single venue object, city in its address', { venue: { name: 'Hall A', address: { city: 'Tokyo' } } }, 'Hall A', 'Tokyo'],
    ['a venue with a name and no city', { venues: [{ name: 'Online Hub' }] }, 'Online Hub', null],
    ['a venue without a name', { venues: [{ city: 'Berlin' }] }, null, null],
    ['no venue at all', {}, null, null],
  ])('maps the venue from %s', async (_label, venueFields, venueName, venueCity) => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(json({ id: EVENT_ID, title: 'Test Event', ...venueFields }));
    const result = await service.getEvent(undefined, EVENT_ID);
    expect(result).toMatchObject({ status: 'ok', data: { venueName, venueCity } });
  });

  it('reads questions with an optional code and choices, including a choice without an id', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: Q1, text: 'Dietary Restrictions', code: 'Dietary Needs Information', type: 'SingleChoice' },
          { id: Q2, text: 'Zip Code', type: 'OpenEndedTextOneLine' },
        ],
      })
    );
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: 'c1', text: 'Vegan', type: 'StandardChoice' },
          { text: 'Other', type: 'OtherChoice' },
        ],
      })
    );
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    expect(await service.getQuestions(undefined, EVENT_ID)).toEqual({
      status: 'ok',
      data: [
        {
          id: Q1,
          code: 'Dietary Needs Information',
          text: 'Dietary Restrictions',
          type: 'SingleChoice',
          choices: [
            { id: 'c1', text: 'Vegan' },
            { id: null, text: 'Other' },
          ],
        },
        { id: Q2, code: null, text: 'Zip Code', type: 'OpenEndedTextOneLine', choices: [] },
      ],
    });
    expect(String(apiCalls()[0][0])).toBe(`https://cvent.example.test/api/event-questions?filter=event.id%20eq%20'${EVENT_ID}'`);
  });

  it('issues the choices reads together and keeps the answers with their questions', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(
      json({
        data: [
          { id: Q1, text: 'A', type: 'SingleChoice' },
          { id: Q2, text: 'B', type: 'SingleChoice' },
        ],
      })
    );
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes(Q1) ? json({ data: [{ id: 'c1', text: 'one' }] }) : json({ data: [{ id: 'c2', text: 'two' }] })
    );
    const result = await service.getQuestions(undefined, EVENT_ID);
    expect(result.status === 'ok' && result.data.map((q) => q.choices[0].text)).toEqual(['one', 'two']);
  });

  it('treats a 404 on choices as a question without choices', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(json({ data: [{ id: Q1, text: 'Note', type: 'Text' }] }));
    fetchMock.mockResolvedValueOnce(empty(404));
    const result = await service.getQuestions(undefined, EVENT_ID);
    expect(result).toEqual({ status: 'ok', data: [{ id: Q1, code: null, text: 'Note', type: 'Text', choices: [] }] });
  });

  it('follows paging.nextToken', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(json({ data: [{ id: 't1', name: 'A', code: 'A' }], paging: { nextToken: 'next-1' } }));
    fetchMock.mockResolvedValueOnce(json({ data: [{ id: 't2', name: 'B', code: 'B' }] }));
    const result = await service.getRegistrationTypes(undefined, EVENT_ID);
    expect(result.status === 'ok' && result.data.map((type) => type.id)).toEqual(['t1', 't2']);
    expect(String(apiCalls()[1][0])).toContain('token=next-1');
  });

  it('defaults the API base and token URLs to the confirmed Cvent endpoints', async () => {
    vi.stubEnv('CVENT_API_BASE_URL', '');
    vi.stubEnv('CVENT_TOKEN_URL', '');
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValueOnce(json({ data: [] }));
    await service.getRegistrationTypes(undefined, EVENT_ID);
    expect(String(fetchMock.mock.calls[0][0])).toBe('https://api-platform.cvent.com/ea/oauth2/token');
    expect(String(fetchMock.mock.calls[1][0])).toContain('https://api-platform.cvent.com/ea/events/');
  });

  describe('configuration', () => {
    it.each([
      ['CVENT_API_BASE_URL', 'http://cvent.example.test/api'],
      ['CVENT_TOKEN_URL', 'http://cvent.example.test/token'],
    ])('treats a non-https %s as not configured and sends nothing', async (name, value) => {
      vi.stubEnv(name, value);
      const { service } = setup();
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'not_configured' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('token request failures', () => {
    const rejected = (status: number, headers: Record<string, string> = {}) => empty(status, headers);

    it('backs off a token-endpoint 429 using Retry-After, then succeeds', async () => {
      const { service, sleeps } = setup();
      fetchMock.mockResolvedValueOnce(rejected(429, { 'retry-after': '2' }));
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'ok', data: [] });
      expect(sleeps).toContain(2000);
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'))).toHaveLength(2);
    });

    it('reports rate_limited once token-endpoint 429 retries are exhausted', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValue(rejected(429));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'rate_limited' });
      expect(fetchMock).toHaveBeenCalledTimes(4);
      expect(apiCalls()).toHaveLength(0);
    });

    it('retries a token-endpoint 503, then succeeds', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(rejected(503));
      fetchMock.mockResolvedValueOnce(rejected(502));
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'ok', data: [] });
    });

    it('reports server_error once token-endpoint 5xx retries are exhausted', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValue(rejected(503));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'server_error' });
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('retries a token-endpoint network failure, then reports network', async () => {
      const { service } = setup();
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'network' });
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it.each([401, 403])('does not retry a token-endpoint %i and logs it once', async (status) => {
      const { service } = setup();
      fetchMock.mockResolvedValue(rejected(status));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'unauthorized' });
      expect(await service.getAdmissionItems(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'unauthorized' });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(vi.mocked(logger.warning)).toHaveBeenCalledTimes(1);
    });

    it('keeps one flight: concurrent reads share the retried token request', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(rejected(503));
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockImplementation(async (url: string) => (String(url).endsWith('/token') ? tokenResponse() : json({ data: [] })));
      await Promise.all([service.getRegistrationTypes(undefined, EVENT_ID), service.getAdmissionItems(undefined, EVENT_ID)]);
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'))).toHaveLength(2);
    });
  });

  describe('token', () => {
    it('is cached until expiry, then renewed', async () => {
      const { service, advance } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(json({ data: [] }));

      await service.getRegistrationTypes(undefined, EVENT_ID, { refresh: true });
      await service.getRegistrationTypes(undefined, EVENT_ID, { refresh: true });
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'))).toHaveLength(1);

      advance(3600 * 1000);
      fetchMock.mockResolvedValueOnce(tokenResponse());
      await service.getRegistrationTypes(undefined, EVENT_ID, { refresh: true });
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'))).toHaveLength(2);
    });

    it('uses client credentials with Basic auth', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      await service.getRegistrationTypes(undefined, EVENT_ID);
      const [, init] = fetchMock.mock.calls[0];
      expect(init.method).toBe('POST');
      expect(init.body).toBe('grant_type=client_credentials');
      expect(init.headers.Authorization).toBe(`Basic ${Buffer.from(`test-client-id:${SECRET}`).toString('base64')}`);
    });

    it('shares one token request between concurrent reads', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockImplementation(async () => json({ data: [] }));
      await Promise.all([service.getRegistrationTypes(undefined, EVENT_ID), service.getAdmissionItems(undefined, EVENT_ID)]);
      expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/token'))).toHaveLength(1);
    });
  });

  describe('errors', () => {
    it.each([401, 403])('%i is logged once and returns unavailable without retrying', async (status) => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(empty(status));

      const first = await service.getRegistrationTypes(undefined, EVENT_ID);
      fetchMock.mockResolvedValueOnce(tokenResponse());
      const second = await service.getAdmissionItems(undefined, EVENT_ID);

      expect(first).toEqual({ status: 'unavailable', reason: 'unauthorized' });
      expect(second).toEqual({ status: 'unavailable', reason: 'unauthorized' });
      expect(apiCalls()).toHaveLength(2);
      expect(vi.mocked(logger.warning)).toHaveBeenCalledTimes(1);
    });

    it('429 backs off using Retry-After, then succeeds', async () => {
      const { service, sleeps } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(empty(429, { 'retry-after': '2' }));
      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'ok', data: [] });
      expect(sleeps).toContain(2000);
    });

    it('429 reports rate_limited once retries are exhausted', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(empty(429));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'rate_limited' });
      expect(apiCalls()).toHaveLength(4);
    });

    it('5xx retries 3 times then returns unavailable', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(empty(503));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'server_error' });
      expect(apiCalls()).toHaveLength(4);
    });

    it('5xx that clears within the retries succeeds', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(empty(500));
      fetchMock.mockResolvedValueOnce(empty(502));
      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'ok', data: [] });
    });

    it('a network failure retries then returns unavailable', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockRejectedValue(new TypeError('fetch failed'));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'network' });
    });

    it('returns unavailable when the token request is rejected', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(empty(401));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'unauthorized' });
      expect(apiCalls()).toHaveLength(0);
    });

    it('returns not_configured without calling Cvent when env is missing', async () => {
      vi.stubEnv('CVENT_CLIENT_SECRET', '');
      const { service } = setup();
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'unavailable', reason: 'not_configured' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rejects an event id that is not a plain id before building a URL', async () => {
      const { service } = setup();
      expect(await service.getRegistrationTypes(undefined, '../admin?x=1')).toEqual({ status: 'unavailable', reason: 'not_found' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('cache', () => {
    it('serves a repeat read from the 10-minute cache and refreshes on demand', async () => {
      const { service, advance } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(json({ data: [] }));

      await service.getRegistrationTypes(undefined, EVENT_ID);
      await service.getRegistrationTypes(undefined, EVENT_ID);
      expect(apiCalls()).toHaveLength(1);

      await service.getRegistrationTypes(undefined, EVENT_ID, { refresh: true });
      expect(apiCalls()).toHaveLength(2);

      advance(10 * 60 * 1000 + 1);
      await service.getRegistrationTypes(undefined, EVENT_ID);
      expect(apiCalls()).toHaveLength(3);
    });

    it('shares one cache entry between an id in upper and lower case', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(json({ data: [] }));
      await service.getRegistrationTypes(undefined, EVENT_ID);
      await service.getRegistrationTypes(undefined, EVENT_ID.toUpperCase());
      expect(apiCalls()).toHaveLength(1);
    });

    it('does not cache a failed read', async () => {
      const { service } = setup();
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(empty(404));
      await service.getRegistrationTypes(undefined, EVENT_ID);
      fetchMock.mockResolvedValue(json({ data: [] }));
      expect(await service.getRegistrationTypes(undefined, EVENT_ID)).toEqual({ status: 'ok', data: [] });
    });
  });

  it('logs the resource name with the id replaced, so a failed read can be told apart', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValue(empty(503));
    await service.getRegistrationTypes(undefined, EVENT_ID);
    await service.getFeeItems(undefined, EVENT_ID);
    const paths = vi.mocked(logger.warning).mock.calls.map((call) => (call[3] as { path?: string } | undefined)?.path);
    expect(paths).toEqual(['/events/{id}/registration-types', '/events/{id}/fee-items']);
  });

  it('never logs the token, the client secret or the Authorization header', async () => {
    const { service } = setup();
    fetchMock.mockResolvedValueOnce(tokenResponse());
    fetchMock.mockResolvedValue(empty(500));
    await service.getRegistrationTypes(undefined, EVENT_ID);
    fetchMock.mockResolvedValueOnce(empty(401));
    service.clearCache();

    const logged = JSON.stringify(Object.values(logger).flatMap((fn) => vi.mocked(fn as () => unknown).mock.calls));
    expect(logged).not.toContain(SECRET);
    expect(logged).not.toContain(TOKEN);
    expect(logged.toLowerCase()).not.toContain('authorization');
    expect(logged.toLowerCase()).not.toContain('bearer');
  });

  describe('contacts and attendees (write pair, GET only)', () => {
    const CONTACT = '33333333-cccc-4ccc-8ccc-333333333333';
    const write = () => {
      const { sleep, now } = { sleep: async () => undefined, now: () => 1_000_000 };
      return new CventService({ credentials: 'write', sleep, now, limiter: new SlidingWindowRateLimiter({ limit: 1000, now, sleep }) });
    };

    it('uses the write pair for the token request, and the read pair stays the default', async () => {
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      await write().listContactsByEmail(undefined, 'jane@acme.example');

      const tokenCall = fetchMock.mock.calls[0];
      expect(String(tokenCall[0])).toBe('https://cvent.example.test/token');
      const basic = Buffer.from(
        String((tokenCall[1] as { headers: Record<string, string> }).headers['Authorization']).replace('Basic ', ''),
        'base64'
      ).toString();
      expect(basic).toBe('write-client-id-must-not-be-used:write-client-secret-must-not-be-used');
    });

    it('lists contacts that share the email, compared case-insensitively, and escapes the filter literal', async () => {
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(
        json({
          data: [
            { id: 'c1', email: 'Jane@Acme.example', firstName: 'Jane', lastName: 'Doe', sourceId: 'jdoe', lastModified: '2027-01-01T00:00:00Z' },
            { id: 'c2', email: 'someone.else@acme.example', firstName: 'No', lastName: 'Match' },
            { email: 'jane@acme.example' },
          ],
        })
      );

      const service = write();
      const result = await service.listContactsByEmail(undefined, 'jane@acme.example');
      expect(result).toEqual({
        status: 'ok',
        data: [{ id: 'c1', firstName: 'Jane', lastName: 'Doe', sourceId: 'jdoe', lastModified: '2027-01-01T00:00:00Z' }],
      });
      expect(apiCalls().every(([, init]) => (init as { method?: string }).method === undefined || (init as { method?: string }).method === 'GET')).toBe(true);

      fetchMock.mockResolvedValueOnce(json({ data: [] }));
      await service.listContactsByEmail(undefined, "o'neil@acme.example");
      expect(String(apiCalls().at(-1)?.[0])).toContain(encodeURIComponent("email eq 'o''neil@acme.example'"));
    });

    it('lists contacts by Source ID, matching it case-insensitively here', async () => {
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(
        json({
          data: [
            { id: 'c1', sourceId: 'JDoe' },
            { id: 'c2', sourceId: 'someone-else' },
          ],
        })
      );
      const result = await write().listContactsBySourceId(undefined, 'jdoe');
      expect(result).toMatchObject({ status: 'ok', data: [{ id: 'c1', sourceId: 'JDoe' }] });
    });

    it("lists the contact's attendees for the event with status, confirmation number and item ids, and drops other contacts' rows", async () => {
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValueOnce(
        json({
          data: [
            {
              id: 'a1',
              status: 'Accepted',
              confirmationNumber: 'CONF-1',
              contact: { id: CONTACT },
              admissionItem: { id: 'item-1' },
              registrationType: { id: 'type-1' },
            },
            { id: 'a2', status: 'Accepted', confirmationNumber: 'OTHER', contact: { id: '44444444-dddd-4ddd-8ddd-444444444444' } },
          ],
        })
      );

      const result = await write().listAttendeesForContact(undefined, EVENT_ID, CONTACT);
      expect(result).toEqual({
        status: 'ok',
        data: [{ id: 'a1', status: 'Accepted', confirmationNumber: 'CONF-1', contactId: CONTACT, admissionItemId: 'item-1', registrationTypeId: 'type-1' }],
      });
      expect(decodeURIComponent(String(apiCalls()[0][0]))).toContain(`event.id eq '${EVENT_ID}' and contact.id eq '${CONTACT}'`);
    });

    it('refuses ids that are not Cvent ids, without calling Cvent', async () => {
      expect(await write().listAttendeesForContact(undefined, "x' or '1'='1", CONTACT)).toEqual({ status: 'unavailable', reason: 'bad_response' });
      expect(await write().listAttendeesForContact(undefined, EVENT_ID, 'not-an-id')).toEqual({ status: 'unavailable', reason: 'bad_response' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('reports unavailable when Cvent rejects the read, and never logs the email or the secret', async () => {
      fetchMock.mockResolvedValueOnce(tokenResponse());
      fetchMock.mockResolvedValue(empty(403));
      const result = await write().listContactsByEmail(undefined, 'jane@acme.example');
      expect(result.status).toBe('unavailable');
      const logged = JSON.stringify(Object.values(logger).flatMap((fn) => vi.mocked(fn as () => unknown).mock.calls));
      expect(logged).not.toContain('jane@acme.example');
      expect(logged).not.toContain('write-client-secret-must-not-be-used');
    });
  });
});
