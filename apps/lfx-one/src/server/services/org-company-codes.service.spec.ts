// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { documents } = vi.hoisted(() => ({ documents: vi.fn() }));
vi.mock('../helpers/query-service.helper', () => ({ fetchAllQueryResources: documents }));
vi.mock('./event-service-events.service', () => ({ EventServiceEventsService: class {} }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('./logger.service', () => ({ logger: { warning: vi.fn() } }));

import { OrgCompanyCodesService } from './org-company-codes.service';

const events = { details: vi.fn() };
const service = new OrgCompanyCodesService({ proxyRequest: vi.fn() }, events);
const document = (uid: string, slug: string, name: string) => ({
  uid,
  event_uid: 'Uid1',
  event_slug: slug,
  event_name: name,
  company_uid: 'org-1',
  created_at: '2027-01-01T00:00:00Z',
});

describe('OrgCompanyCodesService list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('names a code stored with the event ID from the event details, asked once', async () => {
    documents.mockResolvedValue([document('c1', 'Uid1', 'Uid1'), document('c2', 'Uid1', 'Uid1')]);
    events.details.mockResolvedValue({ name: 'Acme Summit' });
    const rows = await service.list({} as never, 'org-1');
    expect(rows.map((row) => [row.eventName, row.eventSlug])).toEqual([
      ['Acme Summit', 'Uid1'],
      ['Acme Summit', 'Uid1'],
    ]);
    expect(events.details).toHaveBeenCalledTimes(1);
  });

  it('keeps the stored name when there are no details', async () => {
    documents.mockResolvedValue([document('c1', 'Uid1', 'Uid1')]);
    events.details.mockResolvedValue(undefined);
    await expect(service.list({} as never, 'org-1')).resolves.toEqual([expect.objectContaining({ eventName: 'Uid1' })]);
  });

  it('keeps the stored name of a code with a page slug and adds the event dates and city', async () => {
    documents.mockResolvedValue([document('c1', 'acme-summit', 'Acme Summit 2027')]);
    events.details.mockResolvedValue({ name: 'Another Name', startDate: '2027-03-01', endDate: '2027-03-03', location: 'Amsterdam' });
    await expect(service.list({} as never, 'org-1')).resolves.toEqual([
      expect.objectContaining({ eventName: 'Acme Summit 2027', startDate: '2027-03-01', endDate: '2027-03-03', location: 'Amsterdam' }),
    ]);
  });
});

describe('OrgCompanyCodesService domains and shares', () => {
  const proxyRequest = vi.fn();
  const codes = new OrgCompanyCodesService({ proxyRequest }, events);
  const codeDocument = document('c1', 'acme-summit', 'Acme Summit 2027');

  beforeEach(() => {
    vi.clearAllMocks();
    documents.mockResolvedValue([codeDocument]);
  });

  it('reads the company domains, lowercase and once each', async () => {
    proxyRequest.mockResolvedValue({ primary_domain: 'www.Acme.example', domain_aliases: ['acme-io.example', 'acme.example'] });
    await expect(codes.domains({} as never, 'org-1')).resolves.toEqual(['acme.example', 'acme-io.example']);
  });

  it('flags nothing when the company record cannot be read', async () => {
    proxyRequest.mockRejectedValue(new Error('down'));
    await expect(codes.domains({} as never, 'org-1')).resolves.toEqual([]);
  });

  it('maps the history and never an LFX account', async () => {
    proxyRequest.mockResolvedValue({ shares: [{ email: 'dana@acme.example', sent_at: '2026-12-20T10:00:00Z', status: 'registered', username: 'dana' }] });
    await expect(codes.shares({} as never, 'org-1', 'c1')).resolves.toEqual({
      shares: [{ email: 'dana@acme.example', sentAt: '2026-12-20T10:00:00Z', sentByName: '', status: 'registered' }],
    });
    expect(proxyRequest.mock.calls[0][2]).toBe('/events/Uid1/companies/org-1/company-codes/c1/shares');
  });

  it('looks up one code by its uid, and only within the company', async () => {
    proxyRequest.mockResolvedValue({ code: 'LFX-MOCKCODE' });
    documents.mockClear();
    await codes.reveal({} as never, 'org-1', 'c1');
    const fetchPage = documents.mock.calls[0][1] as (token?: string) => unknown;
    proxyRequest.mockClear();
    await fetchPage();
    expect(proxyRequest.mock.calls[0][4]).toMatchObject({ tags: 'b2b_org_uid:org-1', filters: ['uid:c1'] });

    documents.mockResolvedValue([{ ...codeDocument, company_uid: 'org-2' }]);
    await expect(codes.reveal({} as never, 'org-1', 'c1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('posts a share under the idempotency key', async () => {
    proxyRequest.mockResolvedValue({ sent: ['dana@acme.example'], refused: [{ email: 'sam@mail.example', reason: 'not_company_domain' }] });
    const body = { emails: ['dana@acme.example', 'sam@mail.example'] };
    await expect(codes.share({} as never, 'org-1', 'c1', 'key-1', body)).resolves.toEqual({
      sent: ['dana@acme.example'],
      refused: [{ email: 'sam@mail.example', reason: 'not_company_domain' }],
    });
    expect(proxyRequest.mock.calls[0].slice(3)).toEqual(['POST', undefined, body, { 'Idempotency-Key': 'key-1' }, { timeoutMs: 60_000 }]);
  });

  it('shares only a code of the company', async () => {
    await expect(codes.shares({} as never, 'org-1', 'other')).rejects.toMatchObject({ statusCode: 404 });
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('OrgCompanyCodesService event shares (#7832)', () => {
  const proxyRequest = vi.fn();
  const codes = new OrgCompanyCodesService({ proxyRequest }, events);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('gives each code row its event UID', async () => {
    documents.mockResolvedValue([document('c1', 'acme-summit', 'Acme Summit 2027')]);
    events.details.mockResolvedValue(undefined);
    await expect(codes.list({} as never, 'org-1')).resolves.toEqual([expect.objectContaining({ eventUid: 'Uid1' })]);
  });

  it('maps the share counts per event', async () => {
    proxyRequest.mockResolvedValue({ events: [{ event_uid: 'Uid1', shared_count: 3 }] });
    await expect(codes.eventShareSummary({} as never, 'org-1')).resolves.toEqual({ sharingAvailable: true, events: [{ eventUid: 'Uid1', sharedCount: 3 }] });
    expect(proxyRequest.mock.calls[0][2]).toBe('/events/company-shares/org-1');
  });

  it.each([404, 501])('says sharing without a code is unavailable on a %i', async (statusCode) => {
    proxyRequest.mockRejectedValue(Object.assign(new Error('upstream'), { statusCode }));
    await expect(codes.eventShareSummary({} as never, 'org-1')).resolves.toEqual({ sharingAvailable: false, events: [] });
  });

  it('throws on an outage, so it is not read as unreleased', async () => {
    proxyRequest.mockRejectedValue(Object.assign(new Error('upstream'), { statusCode: 503 }));
    await expect(codes.eventShareSummary({} as never, 'org-1')).rejects.toThrow('upstream');
  });

  it('reads the history of an event share', async () => {
    proxyRequest.mockResolvedValue({ shares: [{ email: 'dana@acme.example', sent_at: '2026-12-20T10:00:00Z', sent_by_name: 'Sam', status: 'sent' }] });
    await expect(codes.eventShares({} as never, 'org-1', 'Uid1')).resolves.toEqual({
      shares: [{ email: 'dana@acme.example', sentAt: '2026-12-20T10:00:00Z', sentByName: 'Sam', status: 'sent' }],
    });
    expect(proxyRequest.mock.calls[0][2]).toBe('/events/Uid1/companies/org-1/shares');
  });

  it("shares an event with the server's own slug and the caller's key", async () => {
    proxyRequest.mockResolvedValue({ sent: ['dana@acme.example'], refused: [] });
    await codes.shareEvent({} as never, 'org-1', 'Uid1', 'key-1', { emails: ['dana@acme.example'] }, 'acme-summit');
    const [, , path, method, , body, headers] = proxyRequest.mock.calls[0];
    expect([path, method, body, headers]).toEqual([
      '/events/Uid1/companies/org-1/shares',
      'POST',
      { emails: ['dana@acme.example'], event_slug: 'acme-summit' },
      { 'Idempotency-Key': 'key-1' },
    ]);
  });
});
