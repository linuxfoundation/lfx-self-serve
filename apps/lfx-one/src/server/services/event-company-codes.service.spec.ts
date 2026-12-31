// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warning: vi.fn() } }));
vi.mock('./event-service-events.service', () => ({ EventServiceEventsService: class {} }));
vi.mock('./event-uid-resolver.service', () => ({ EventUidResolver: class {} }));
vi.mock('./health-metrics-events.service', () => ({ HealthMetricsEventsService: class {} }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({}) } }));

import { ResourceNotFoundError } from '../errors';
import { EventCompanyCodesService } from './event-company-codes.service';

const req = {} as never;
const query = { foundationSlug: 'acme', eventId: 'evt 1' };
const input = { companyUid: '0014100000Te2QKAAZ', companyName: 'Example Corp', method: 'percent' as const, value: 50, capacity: 2, expiresOn: '2027-03-31' };
const upstreamCode = {
  uid: 'c1',
  company_name: 'Example Corp',
  method: 'percent',
  value: 50,
  currency: '',
  capacity: 2,
  used: 1,
  expires_on: '2027-03-31',
  code: 'LFX-SECRETSECRET1',
  code_hint: 'RET1',
};

const proxy = { proxyRequest: vi.fn() };
const resolver = { resolveDetailed: vi.fn(), servesEventUid: vi.fn() };
const health = { getRevenue: vi.fn(), getFoundationEvent: vi.fn() };
const warehouse = { execute: vi.fn() };
const events = { details: vi.fn(), find: vi.fn() };
const service = new EventCompanyCodesService(proxy, resolver, health as never, warehouse as never, events);

describe('EventCompanyCodesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    health.getRevenue.mockResolvedValue({ events: [{ eventId: 'evt 1', eventName: 'Acme Con 2027', isPastEvent: false }] });
    warehouse.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'evt 1', EVENT_URL: 'https://events.linuxfoundation.org/acme-con/' }] });
    resolver.resolveDetailed.mockResolvedValue({ kind: 'found', value: { eventUid: 'evt 1' } });
    events.details.mockResolvedValue(undefined);
    events.find.mockResolvedValue(undefined);
    health.getFoundationEvent.mockResolvedValue(null);
  });

  it('lists without the code or its hint', async () => {
    proxy.proxyRequest.mockResolvedValue({ codes: [upstreamCode] });
    const { codes: rows, unlisted } = await service.list(req, query);
    expect(unlisted).toBeUndefined();
    expect(resolver.servesEventUid).not.toHaveBeenCalled();
    expect(proxy.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt%201/company-codes', 'GET');
    expect(rows).toEqual([
      { uid: 'c1', companyName: 'Example Corp', method: 'percent', value: 50, currency: '', capacity: 2, used: 1, expiresOn: '2027-03-31' },
    ]);
    expect(JSON.stringify(rows)).not.toContain('SECRET');
  });

  it.each([
    [{ username: 'jdoe', name: 'Jane Doe' }, 'Jane Doe'],
    [{ username: 'jdoe' }, 'jdoe'],
  ])('says who issued a code to the workspace: %j', async (issuer, issuedBy) => {
    proxy.proxyRequest.mockResolvedValue({ codes: [{ ...upstreamCode, issued_by: issuer }] });
    const { codes: rows } = await service.list(req, query);
    expect(rows[0].issuedBy).toBe(issuedBy);
  });

  it('lists a warehouse event with the details the event service has of it', async () => {
    events.details.mockResolvedValue({ endDate: '2999-02-03' });
    proxy.proxyRequest.mockResolvedValue({ codes: [] });
    await expect(service.list(req, query)).resolves.toEqual({ codes: [], event: { endDate: '2999-02-03' } });
  });

  it("creates with the server's own event slug and name and the caller's key", async () => {
    proxy.proxyRequest.mockResolvedValue(upstreamCode);
    const issued = await service.create(req, query, 'key-1234567890abcdef', input);
    expect(issued).toEqual({
      companyName: 'Example Corp',
      code: 'LFX-SECRETSECRET1',
      row: { uid: 'c1', companyName: 'Example Corp', method: 'percent', value: 50, currency: '', capacity: 2, used: 1, expiresOn: '2027-03-31' },
    });
    expect(JSON.stringify(issued.row)).not.toContain('SECRET');
    expect(proxy.proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_EVENT_SERVICE',
      '/events/evt%201/company-codes',
      'POST',
      undefined,
      {
        company_uid: input.companyUid,
        company_name: 'Example Corp',
        event_slug: 'acme-con',
        event_name: 'Acme Con 2027',
        method: 'percent',
        value: 50,
        capacity: 2,
        expires_on: '2027-03-31',
      },
      { 'Idempotency-Key': 'key-1234567890abcdef' }
    );
  });

  it.each([
    ["another foundation's event", () => health.getRevenue.mockResolvedValue({ events: [] })],
    [
      'an event in neither the warehouse nor the event service',
      () => {
        health.getRevenue.mockResolvedValue({ events: [] });
        warehouse.execute.mockResolvedValue({ rows: [] });
        resolver.servesEventUid.mockResolvedValue(false);
      },
    ],
    ['a past event', () => health.getRevenue.mockResolvedValue({ events: [{ eventId: 'evt 1', eventName: 'x', isPastEvent: true }] })],
    ['an event with no page', () => warehouse.execute.mockResolvedValue({ rows: [{ EVENT_URL: null }] })],
    [
      'a slug another event still ahead has',
      () => warehouse.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'evt-2', EVENT_URL: 'https://events.linuxfoundation.org/acme-con/' }] }),
    ],
    ['a slug the service resolves to another edition', () => resolver.resolveDetailed.mockResolvedValue({ kind: 'found', value: { eventUid: 'evt-0' } })],
  ])('answers 404 for %s and never asks for codes', async (_name, arrange) => {
    arrange();
    await expect(service.list(req, query)).rejects.toBeInstanceOf(ResourceNotFoundError);
    await expect(service.create(req, query, 'key-1234567890abcdef', input)).rejects.toBeInstanceOf(ResourceNotFoundError);
    expect(proxy.proxyRequest).not.toHaveBeenCalled();
  });

  describe("for the foundation's event that Health Metrics does not list (#7809)", () => {
    beforeEach(() => {
      health.getRevenue.mockResolvedValue({ events: [] });
      health.getFoundationEvent.mockResolvedValue({ eventId: 'evt 1', eventName: 'Acme Summit 2027', isPastEvent: false });
    });

    it('lists and issues as for a listed event, never as an unlisted one', async () => {
      proxy.proxyRequest.mockResolvedValue({ codes: [] });
      await expect(service.list(req, query)).resolves.toEqual({ codes: [] });
      expect(health.getFoundationEvent).toHaveBeenCalledWith(req, query);
      expect(resolver.servesEventUid).not.toHaveBeenCalled();

      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls[1][5]).toMatchObject({ event_slug: 'acme-con', event_name: 'Acme Summit 2027' });
    });

    it('still answers for it when the revenue read fails', async () => {
      health.getRevenue.mockRejectedValue(new Error('down'));
      proxy.proxyRequest.mockResolvedValue({ codes: [] });
      await expect(service.list(req, query)).resolves.toEqual({ codes: [] });
    });

    it('fails with the revenue error, never as unlisted, when the events table has no row either', async () => {
      health.getRevenue.mockRejectedValue(new Error('down'));
      health.getFoundationEvent.mockResolvedValue(null);
      await expect(service.list(req, query)).rejects.toThrow('down');
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });

    it('refuses a past one without asking for codes', async () => {
      health.getFoundationEvent.mockResolvedValue({ eventId: 'evt 1', eventName: 'x', isPastEvent: true });
      await expect(service.list(req, query)).rejects.toBeInstanceOf(ResourceNotFoundError);
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });

    it.each([
      ['not_served', 'acme-con'],
      ['none', 'evt 1'],
    ])('asks for codes by LFX event ID when the slug resolves as %s, storing %s as the slug', async (kind, stored) => {
      resolver.resolveDetailed.mockResolvedValue({ kind });
      proxy.proxyRequest.mockResolvedValue({ codes: [] });

      await expect(service.list(req, query)).resolves.toEqual({ codes: [] });
      expect(proxy.proxyRequest).toHaveBeenCalledWith(req, expect.anything(), '/events/evt%201/company-codes', 'GET');

      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls.at(-1)?.[5]).toMatchObject({ event_slug: stored });
    });

    it("passes on the event service's 404 when it issues no codes for the event", async () => {
      resolver.resolveDetailed.mockResolvedValue({ kind: 'not_served' });
      proxy.proxyRequest.mockRejectedValue(new ResourceNotFoundError('Company codes', 'evt 1'));

      await expect(service.list(req, query)).rejects.toBeInstanceOf(ResourceNotFoundError);
    });
  });

  describe('for an event the events table has under another project (#7809)', () => {
    beforeEach(() => {
      health.getRevenue.mockResolvedValue({ events: [] });
      warehouse.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'evt 1', EVENT_URL: 'https://events.linuxfoundation.org/acme-con/' }] });
      resolver.servesEventUid.mockResolvedValue(false);
    });

    it('lists and issues when the event service lists it for this foundation', async () => {
      events.find.mockResolvedValue({ event_uid: 'evt 1', details: { name: 'Acme Summit' } });
      proxy.proxyRequest.mockResolvedValue({ codes: [] });
      await expect(service.list(req, query)).resolves.toMatchObject({ codes: [], unlisted: true, event: { name: 'Acme Summit' } });
      expect(events.find).toHaveBeenCalledWith(req, 'acme', 'evt 1', false);

      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls.at(-1)?.[5]).toMatchObject({ event_slug: 'evt 1', event_name: 'Acme Summit' });
    });

    it('answers 404 when the event service does not list it for this foundation', async () => {
      await expect(service.list(req, query)).rejects.toBeInstanceOf(ResourceNotFoundError);
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });

    it('issues nothing for one its row says is over, when the event service has no dates', async () => {
      warehouse.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'evt 1', EVENT_IS_PAST: true }] });
      events.find.mockResolvedValue({ event_uid: 'evt 1' });

      await expect(service.create(req, query, 'key-1234567890abcdef', input)).rejects.toBeInstanceOf(ResourceNotFoundError);
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });

    it('answers 404 when the ID is also another event page slug, even if listed', async () => {
      warehouse.execute.mockResolvedValue({
        rows: [
          { EVENT_ID: 'evt 1', EVENT_URL: null },
          { EVENT_ID: 'evt-2', EVENT_URL: null },
        ],
      });
      events.find.mockResolvedValue({ event_uid: 'evt 1' });

      await expect(service.list(req, query)).rejects.toBeInstanceOf(ResourceNotFoundError);
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('for an event the warehouse has no row for (#7791)', () => {
    beforeEach(() => {
      health.getRevenue.mockResolvedValue({ events: [] });
      warehouse.execute.mockResolvedValue({ rows: [] });
      resolver.servesEventUid.mockResolvedValue(true);
    });

    it('lists and says the event is unlisted', async () => {
      proxy.proxyRequest.mockResolvedValue({ codes: [] });
      await expect(service.list(req, query)).resolves.toEqual({ codes: [], unlisted: true, event: { name: 'evt 1' } });
      expect(resolver.servesEventUid).toHaveBeenCalledWith(req, 'evt 1');
      expect(proxy.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/evt%201/company-codes', 'GET');
    });

    it('creates with the event ID as the slug and the name', async () => {
      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls[0]?.[5]).toMatchObject({ event_slug: 'evt 1', event_name: 'evt 1' });
    });

    it("stores the event's first key as the slug and the name from its details", async () => {
      events.find.mockResolvedValue({ event_uid: 'evt 1', keys: ['acme-summit', 'other'], details: { name: 'Acme Summit' } });
      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(events.find).toHaveBeenCalledWith(req, 'acme', 'evt 1', true);
      expect(events.details).not.toHaveBeenCalled();
      expect(proxy.proxyRequest.mock.calls[0]?.[5]).toMatchObject({ event_slug: 'acme-summit', event_name: 'Acme Summit' });
    });

    it('keeps the ID as the slug when there is no key, with the name from the settings', async () => {
      events.details.mockResolvedValue({ name: 'Acme Summit', endDate: '2999-02-03' });
      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls[0]?.[5]).toMatchObject({ event_slug: 'evt 1', event_name: 'Acme Summit' });
    });

    it('passes over a key the register page cannot open, or that another event ahead has as its slug', async () => {
      events.find.mockResolvedValue({ event_uid: 'evt 1', keys: ['acme.2027', 'acme-summit'] });
      proxy.proxyRequest.mockResolvedValue(upstreamCode);
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls[0]?.[5]).toMatchObject({ event_slug: 'acme-summit' });

      warehouse.execute
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ EVENT_ID: 'evt-2', EVENT_URL: 'https://events.linuxfoundation.org/acme-summit/' }] });
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls[1]?.[5]).toMatchObject({ event_slug: 'evt 1' });

      // The first key is taken; the next one is tried before the ID.
      events.find.mockResolvedValue({ event_uid: 'evt 1', keys: ['acme-summit', 'acme-forum'] });
      warehouse.execute
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [{ EVENT_ID: 'evt-2', EVENT_URL: 'https://events.linuxfoundation.org/acme-summit/' }] })
        .mockResolvedValue({ rows: [] });
      await service.create(req, query, 'key-1234567890abcdef', input);
      expect(proxy.proxyRequest.mock.calls[2]?.[5]).toMatchObject({ event_slug: 'acme-forum' });
    });

    it('issues nothing when the event cannot be read, or its details say it is over', async () => {
      events.find.mockRejectedValueOnce(new Error('down'));
      await expect(service.create(req, query, 'key-1234567890abcdef', input)).rejects.toThrow('down');
      for (const over of [{ endDate: '2000-01-01' }, { startDate: '2000-01-01' }]) {
        events.details.mockResolvedValue(over);
        await expect(service.create(req, query, 'key-1234567890abcdef', input)).rejects.toBeInstanceOf(ResourceNotFoundError);
      }
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });

    it('lists with the heading details, named by the slug key when there are none', async () => {
      events.find.mockResolvedValue({ event_uid: 'evt 1', keys: ['acme-summit'] });
      proxy.proxyRequest.mockResolvedValue({ codes: [] });
      await expect(service.list(req, query)).resolves.toEqual({ codes: [], unlisted: true, event: { name: 'acme-summit' } });
    });

    it('looks for the ID as an event ID and as a page slug', async () => {
      proxy.proxyRequest.mockResolvedValue({ codes: [] });
      await service.list(req, { ...query, eventId: 'Evt_1' });
      const [sql, binds] = warehouse.execute.mock.calls[0] as [string, string[]];
      expect(sql).toContain('WHERE EVENT_ID = ?');
      // Every match is read, so the event's own row cannot hide another event's.
      expect(sql).not.toContain('LIMIT');
      // Equality on the last path segment, both sides lowercased: `_` is not a wildcard and capitals still match.
      expect(sql).toContain("'[^/]+$')) = LOWER(?)");
      expect(sql).not.toContain('LIKE');
      expect(binds).toEqual(['Evt_1', 'Evt_1']);
    });

    it('does not ask the event service when the warehouse cannot be read', async () => {
      warehouse.execute.mockRejectedValue(new Error('down'));
      await expect(service.list(req, query)).rejects.toThrow('down');
      expect(resolver.servesEventUid).not.toHaveBeenCalled();
      expect(proxy.proxyRequest).not.toHaveBeenCalled();
    });
  });

  it('adds uses to a code of the event and passes no code back', async () => {
    proxy.proxyRequest.mockResolvedValue({ ...upstreamCode, capacity: 9, company_uid: '0014100000Te2QKAAZ', adds_uses: true });
    const row = await service.addUses(req, query, 'c1', 'key-1234567890abcdef', 9);
    expect(proxy.proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_EVENT_SERVICE',
      '/events/evt%201/company-codes/c1/capacity',
      'POST',
      undefined,
      { capacity: 9 },
      { 'Idempotency-Key': 'key-1234567890abcdef' }
    );
    expect(row).toEqual(expect.objectContaining({ uid: 'c1', capacity: 9, companyUid: '0014100000Te2QKAAZ', addsUses: true }));
    expect(JSON.stringify(row)).not.toContain('SECRET');
  });

  it('extends the expiry of a code of the event and passes no code back', async () => {
    proxy.proxyRequest.mockResolvedValue({ ...upstreamCode, expires_on: '2027-04-30', extends_expiry: true });
    const row = await service.extendExpiry(req, query, 'c1', 'key-1234567890abcdef', '2027-04-30');
    expect(proxy.proxyRequest).toHaveBeenCalledWith(
      req,
      'LFX_V2_EVENT_SERVICE',
      '/events/evt%201/company-codes/c1/expiry',
      'POST',
      undefined,
      { expires_on: '2027-04-30' },
      { 'Idempotency-Key': 'key-1234567890abcdef' }
    );
    expect(row).toEqual(expect.objectContaining({ uid: 'c1', expiresOn: '2027-04-30', extendsExpiry: true }));
    expect(JSON.stringify(row)).not.toContain('SECRET');
  });
});
