// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { warning: vi.fn(), debug: vi.fn(), error: vi.fn() } }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute: vi.fn() }) } }));
vi.mock('./event-service-events.service', () => ({ EventServiceEventsService: class {} }));
vi.mock('./event-uid-resolver.service', () => ({ EventUidResolver: class {} }));

const { EventPageSlugService } = await import('./event-page-slug.service');

const ID = 'a0AMockEventId0001';
const execute = vi.fn();
const find = vi.fn();
const resolveDetailed = vi.fn();
const service = new EventPageSlugService({ execute }, { find }, { resolveDetailed });
const found = (eventUid: string) => ({ kind: 'found', value: { eventUid } });

beforeEach(() => {
  vi.resetAllMocks();
});

describe('EventPageSlugService (#7822)', () => {
  it("takes the warehouse page's slug when it resolves back to the event", async () => {
    execute.mockResolvedValueOnce({ rows: [{ EVENT_URL: 'https://events.example.com/example-summit-2027/', PROJECT_ID: 'p1' }] });
    resolveDetailed.mockResolvedValue(found(ID));

    await expect(service.forEventId({} as never, ID)).resolves.toBe('example-summit-2027');
    expect(find).not.toHaveBeenCalled();
  });

  it("else takes a key from the project's event list, never one that names another event", async () => {
    execute.mockResolvedValueOnce({ rows: [{ EVENT_URL: null, PROJECT_ID: 'p1' }] }).mockResolvedValueOnce({ rows: [{ PROJECT_SLUG: 'Acme' }] });
    find.mockResolvedValue({ keys: ['Not A Slug', 'other-edition', 'example-form-2027'] });
    resolveDetailed.mockImplementation(async (_req: unknown, slug: string) => found(slug === 'example-form-2027' ? ID : 'a0AOther'));

    await expect(service.forEventId({} as never, ID)).resolves.toBe('example-form-2027');
    expect(find).toHaveBeenCalledWith(expect.anything(), 'acme', ID);
  });

  it('has none for an event the warehouse does not list, or when it cannot be read', async () => {
    execute.mockResolvedValueOnce({ rows: [] });
    await expect(service.forEventId({} as never, ID)).resolves.toBeUndefined();

    execute.mockRejectedValueOnce(new Error('down'));
    await expect(service.forEventId({} as never, ID)).resolves.toBeUndefined();
  });
});
