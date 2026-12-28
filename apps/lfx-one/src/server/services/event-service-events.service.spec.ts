// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { warning: vi.fn() } }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('./project.service', () => ({ ProjectService: class {} }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({}) } }));

import { EventServiceEventsService } from './event-service-events.service';

const req = {} as never;
const proxy = { proxyRequest: vi.fn() };
const projects = { getProjectIdBySlug: vi.fn() };
const warehouse = { execute: vi.fn() };
const service = new EventServiceEventsService(proxy, projects, warehouse as never);
const details = {
  name: 'Acme Summit',
  start_date: '2999-02-02T23:00:00.000Z',
  end_date: '2999-02-04T03:00:00.000Z',
  timezone: 'America/New_York',
  venue_name: 'Acme Hall',
  venue_city: 'Springfield',
};
const served = (uid: string, keys: string[] = [], extra: object = {}) => ({ event_uid: uid, keys, ...extra });

describe('EventServiceEventsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projects.getProjectIdBySlug.mockResolvedValue({ exists: true, uid: 'project-1', slug: 'acme' });
    warehouse.execute.mockResolvedValue({ rows: [] });
  });

  describe('foundationRows', () => {
    it.each([
      ['another project', { PROJECT_NAME: 'Other', EVENT_STATUS: 'Active' }],
      ['another status', { PROJECT_NAME: 'Acme', EVENT_STATUS: 'Cancelled' }],
    ])('lists a served event whose warehouse row is under %s', async (_name, row) => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1')] });
      warehouse.execute.mockResolvedValue({ rows: [{ EVENT_ID: 'Uid1', EVENT_URL: 'https://events.linuxfoundation.org/uid1/', ...row }] });
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], sortOrder: 'ASC' })).resolves.toHaveLength(1);
    });

    it("lists a served event with its details in the event's own time zone", async () => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1', ['acme-summit'], { details })] });
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], isPast: false, sortOrder: 'ASC' })).resolves.toEqual([
        expect.objectContaining({
          id: 'Uid1',
          name: 'Acme Summit',
          date: expect.stringContaining('2999'),
          location: 'Acme Hall, Springfield',
          url: '',
          isPast: false,
          servedOnly: true,
        }),
      ]);
      expect(proxy.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events', 'GET', { project_uid: 'project-1' });
    });

    it('drops events the warehouse has, by event ID and by slug key', async () => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1'), served('Uid2', ['Acme-Con']), served('Uid3', ['only-served'])] });
      warehouse.execute.mockResolvedValue({
        rows: [
          { EVENT_ID: 'Uid1', EVENT_URL: null, PROJECT_NAME: 'Acme', EVENT_STATUS: 'Active' },
          { EVENT_ID: 'other', EVENT_URL: 'https://events.linuxfoundation.org/acme-con/?utm=x', LAST_DAY: '2999-12-31' },
        ],
      });
      const rows = await service.foundationRows(req, 'acme', { projectNames: ['Acme'], sortOrder: 'ASC' });
      expect(rows.map((row) => row.id)).toEqual(['Uid3']);
    });

    it("keeps a new edition whose slug an earlier edition's row has", async () => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1', ['acme-con'], { details })] });
      warehouse.execute.mockResolvedValue({
        rows: [{ EVENT_ID: 'old', EVENT_URL: 'https://events.linuxfoundation.org/acme-con/', LAST_DAY: '2000-01-01' }],
      });
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], sortOrder: 'ASC' })).resolves.toHaveLength(1);
    });

    it('names an event without details by its slug key, undated and upcoming', async () => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1', ['acme-summit'])] });
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], isPast: false, sortOrder: 'ASC' })).resolves.toEqual([
        expect.objectContaining({ name: 'acme-summit', date: '', location: '' }),
      ]);
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], isPast: true, sortOrder: 'ASC' })).resolves.toEqual([]);
    });

    it("keeps an event upcoming through its last day where it is held, past UTC's midnight", async () => {
      vi.useFakeTimers({ now: new Date('2027-01-02T04:00:00.000Z') });
      const lastNight = { end_date: '2027-01-02T07:00:00.000Z', timezone: 'America/Los_Angeles' };
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1', [], { details: lastNight })] });
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], isPast: false, sortOrder: 'ASC' })).resolves.toHaveLength(1);
      vi.useRealTimers();
    });

    it('orders the rows by the column the list is sorted on', async () => {
      proxy.proxyRequest.mockResolvedValue({
        events: [
          served('Uid1', [], { details: { name: 'Beta', start_date: '2999-01-01T12:00:00Z' } }),
          served('Uid2', [], { details: { name: 'Alpha', start_date: '2999-02-01T12:00:00Z' } }),
        ],
      });
      const rows = await service.foundationRows(req, 'acme', { projectNames: ['Acme'], sortField: 'EVENT_NAME', sortOrder: 'ASC' });
      expect(rows.map((row) => row.name)).toEqual(['Alpha', 'Beta']);
    });

    it('narrows by the search text', async () => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1', ['acme-summit']), served('Uid2', ['other'])] });
      const rows = await service.foundationRows(req, 'acme', { projectNames: ['Acme'], searchQuery: 'SUMMIT', sortOrder: 'ASC' });
      expect(rows.map((row) => row.id)).toEqual(['Uid1']);
    });

    it.each([
      ['the event service', () => proxy.proxyRequest.mockRejectedValue({ statusCode: 503 })],
      ['the warehouse', () => warehouse.execute.mockRejectedValue(new Error('down'))],
      ['the project lookup', () => projects.getProjectIdBySlug.mockRejectedValue(new Error('down'))],
    ])('adds no rows when %s fails', async (_name, arrange) => {
      proxy.proxyRequest.mockResolvedValue({ events: [served('Uid1')] });
      arrange();
      await expect(service.foundationRows(req, 'acme', { projectNames: ['Acme'], sortOrder: 'ASC' })).resolves.toEqual([]);
    });
  });

  it('throws on a failed read when the caller is strict', async () => {
    proxy.proxyRequest.mockRejectedValue({ statusCode: 503 });
    await expect(service.details(req, 'Uid1', true)).rejects.toEqual({ statusCode: 503 });
    await expect(service.find(req, 'acme', 'Uid1', true)).rejects.toEqual({ statusCode: 503 });
    expect(projects.getProjectIdBySlug).toHaveBeenCalledWith(req, 'acme', { unavailableAsMissing: false });
  });

  it('reads details from the settings, and nothing when the read fails', async () => {
    proxy.proxyRequest.mockResolvedValueOnce({ details });
    await expect(service.details(req, 'Uid1')).resolves.toEqual({
      name: 'Acme Summit',
      startDate: '2999-02-02',
      endDate: '2999-02-03',
      location: 'Acme Hall, Springfield',
      timezone: 'America/New_York',
    });
    expect(proxy.proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/Uid1/settings', 'GET');
    proxy.proxyRequest.mockRejectedValueOnce({ statusCode: 404 });
    await expect(service.details(req, 'Uid1')).resolves.toBeUndefined();
  });
});
