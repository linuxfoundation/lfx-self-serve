// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: () => ({ getJsonFlag: async () => ({}) }) } }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute: vi.fn() }) } }));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));

import { EventUidResolver } from './event-uid-resolver.service';

interface Row {
  EVENT_ID: string | null;
  EVENT_URL: string | null;
}

function setup(rows: Row[] | Error, config: unknown = {}) {
  const execute = vi.fn(async () => {
    if (rows instanceof Error) throw rows;
    return { rows };
  });
  const getJsonFlag = vi.fn(async () => config);
  let clock = 0;
  const resolver = new EventUidResolver({ getJsonFlag } as never, { execute } as never, () => clock);
  return { resolver, execute, getJsonFlag, advance: (ms: number) => (clock += ms) };
}

const row = (id: string, url: string): Row => ({ EVENT_ID: id, EVENT_URL: url });

describe('EventUidResolver', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uses the warehouse EVENT_ID, never the slug, and never selects a column the table lacks', async () => {
    const { resolver, getJsonFlag, execute } = setup([row('abc123', 'https://events.linuxfoundation.org/agntcon/')]);
    expect(await resolver.resolve(undefined, 'agntcon')).toEqual({ eventUid: 'abc123' });
    expect((execute.mock.calls[0] as unknown[])[0]).not.toContain('PROJECT_SLUG');
    expect(getJsonFlag).not.toHaveBeenCalled();
  });

  it('falls back to lfxEventId in the event-registration-config entry when the warehouse has no such event', async () => {
    const { resolver } = setup([], { 'test-one-page-form-2027': { enabled: true, lfxEventId: 'lfmZSsBde09Nb7LMue' } });
    expect(await resolver.resolve(undefined, 'test-one-page-form-2027')).toEqual({ eventUid: 'lfmZSsBde09Nb7LMue' });
  });

  it('finds the config entry by its `slug` field when the flag key is something else', async () => {
    const { resolver } = setup([], { someKey: { slug: 'the-slug', lfxEventId: 'evt_9' } });
    expect(await resolver.resolve(undefined, 'the-slug')).toEqual({ eventUid: 'evt_9' });
  });

  it('is null when neither source knows the event, and when the config id is malformed', async () => {
    expect(await setup([]).resolver.resolve(undefined, 'nope')).toBeNull();
    expect(await setup([], { x: { slug: 'x', lfxEventId: '../etc' } }).resolver.resolve(undefined, 'x')).toBeNull();
    expect(await setup([], { x: { lfxEventId: 'ok' } }).resolver.resolve(undefined, 'y')).toBeNull();
  });

  it('is null when the slug is ambiguous: two pages, or two ids for one page', async () => {
    const twoPages = setup([row('a', 'https://one.example/events/x'), row('b', 'https://two.example/events/x')]);
    expect(await twoPages.resolver.resolve(undefined, 'x')).toBeNull();
    const twoIds = setup([row('a', 'https://one.example/events/x'), row('b', 'https://one.example/events/x/')]);
    expect(await twoIds.resolver.resolve(undefined, 'x')).toBeNull();
  });

  it('does not consult the config when the warehouse slug is ambiguous', async () => {
    const { resolver } = setup([row('a', 'https://one.example/events/x'), row('b', 'https://two.example/events/x')], { x: { lfxEventId: 'from_config' } });
    expect(await resolver.resolve(undefined, 'x')).toBeNull();
  });

  it('reads the config on every call (it is targeted per user) and caches only the warehouse answer, hit or miss', async () => {
    const { resolver, execute, getJsonFlag } = setup([], { x: { lfxEventId: 'from_config' } });
    expect(await resolver.resolve(undefined, 'x')).toEqual({ eventUid: 'from_config' });
    getJsonFlag.mockResolvedValueOnce({});
    expect(await resolver.resolve(undefined, 'x')).toBeNull();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(getJsonFlag).toHaveBeenCalledTimes(2);
  });

  it('throws when the warehouse cannot be read, so "no such event" and "could not look" differ', async () => {
    await expect(setup(new Error('snowflake down')).resolver.resolve(undefined, 'x')).rejects.toThrow('snowflake down');
  });

  it('rejects a value that is not a slug without a query', async () => {
    const { resolver, execute } = setup([]);
    expect(await resolver.resolve(undefined, "x'; DROP")).toBeNull();
    expect(await resolver.resolve(undefined, '../x')).toBeNull();
    expect(execute).not.toHaveBeenCalled();
  });

  it('remembers a warehouse answer for a while, then asks again; a failed query is never remembered', async () => {
    const hit = setup([row('abc', 'https://e.example/x')]);
    await hit.resolver.resolve(undefined, 'x');
    await hit.resolver.resolve(undefined, 'x');
    expect(hit.execute).toHaveBeenCalledTimes(1);
    hit.advance(5 * 60 * 1000 + 1);
    await hit.resolver.resolve(undefined, 'x');
    expect(hit.execute).toHaveBeenCalledTimes(2);

    const failing = setup(new Error('down'));
    await failing.resolver.resolve(undefined, 'x').catch(() => undefined);
    await failing.resolver.resolve(undefined, 'x').catch(() => undefined);
    expect(failing.execute).toHaveBeenCalledTimes(2);
  });

  it('caps the cache: past the limit the oldest answer goes first and the newest stays', async () => {
    const { resolver, execute } = setup([]);
    for (let i = 0; i <= 1000; i++) {
      await resolver.resolve(undefined, `slug-${i}`);
    }
    expect(execute).toHaveBeenCalledTimes(1001);
    expect((resolver as unknown as { cache: Map<string, unknown> }).cache.size).toBe(1000);

    await resolver.resolve(undefined, 'slug-1000'); // still remembered
    expect(execute).toHaveBeenCalledTimes(1001);
    await resolver.resolve(undefined, 'slug-0'); // evicted, asked again
    expect(execute).toHaveBeenCalledTimes(1002);
  });

  it('prunes expired answers whenever a new one is written', async () => {
    const { resolver, advance } = setup([]);
    for (let i = 0; i < 5; i++) {
      await resolver.resolve(undefined, `old-${i}`);
    }
    advance(5 * 60 * 1000 + 1);
    await resolver.resolve(undefined, 'fresh');
    expect((resolver as unknown as { cache: Map<string, unknown> }).cache.size).toBe(1);
  });
});
