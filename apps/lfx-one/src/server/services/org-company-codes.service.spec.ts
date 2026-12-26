// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { documents } = vi.hoisted(() => ({ documents: vi.fn() }));
vi.mock('../helpers/query-service.helper', () => ({ fetchAllQueryResources: documents }));
vi.mock('./event-service-events.service', () => ({ EventServiceEventsService: class {} }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));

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

  it('does not ask about a code stored with a page slug', async () => {
    documents.mockResolvedValue([document('c1', 'acme-summit', 'Acme Summit 2027')]);
    await expect(service.list({} as never, 'org-1')).resolves.toEqual([expect.objectContaining({ eventName: 'Acme Summit 2027' })]);
    expect(events.details).not.toHaveBeenCalled();
  });
});
