// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute: vi.fn() }) } }));
vi.mock('./logger.service', () => ({ logger: { info: vi.fn(), warning: vi.fn() } }));

import { EventUidResolver } from './event-uid-resolver.service';

interface Row {
  EVENT_ID: string | null;
  EVENT_URL: string | null;
  EVENT_REGISTRATION_URL: string | null;
}

const req = {} as never;
const upstream = (statusCode: number, errorBody?: unknown) => Object.assign(new Error('upstream'), { statusCode, errorBody });
/** What the proxy does for one `GET /events/resolve` call: an answer, or an error to throw. */
type ServiceReply = { event_uid: string } | Error;
type ServiceReplies = (query: Record<string, string>) => ServiceReply;

/** A proxy that has no event service behind it: every call fails like a network error, so these cases run on the warehouse alone. */
const networkDown: ServiceReplies = () => new Error('connect ECONNREFUSED');

function setup(rows: Row[] | Error, replies: ServiceReplies = networkDown) {
  const execute = vi.fn(async () => {
    if (rows instanceof Error) throw rows;
    return { rows };
  });
  const proxyRequest = vi.fn(async (_req: unknown, _service: string, _path: string, _method: string, query: Record<string, string>) => {
    const reply = replies(query);
    if (reply instanceof Error) throw reply;
    return reply;
  });
  let clock = 0;
  const resolver = new EventUidResolver({ execute } as never, () => clock, { proxyRequest } as never);
  return { resolver, execute, proxyRequest, advance: (ms: number) => (clock += ms) };
}

const row = (id: string, url: string, registrationUrl: string | null = null): Row => ({
  EVENT_ID: id,
  EVENT_URL: url,
  EVENT_REGISTRATION_URL: registrationUrl,
});
const notFound = () => upstream(404, { code: 'not_found' });

describe('EventUidResolver', () => {
  beforeEach(() => vi.clearAllMocks());

  it('with the event service down, uses the warehouse EVENT_ID, never the slug, and never selects a column the table lacks', async () => {
    const { resolver, execute } = setup([row('abc123', 'https://events.linuxfoundation.org/agntcon/')]);
    expect(await resolver.resolve(req, 'agntcon')).toEqual({ eventUid: 'abc123' });
    expect((execute.mock.calls[0] as unknown[])[0]).not.toContain('PROJECT_SLUG');
  });

  it('with the event service down, is null for an event with no warehouse row', async () => {
    expect(await setup([]).resolver.resolve(req, 'nope')).toBeNull();
  });

  it('is null when the slug is ambiguous: two pages, or two ids for one page', async () => {
    const twoPages = setup([row('a', 'https://one.example/events/x'), row('b', 'https://two.example/events/x')]);
    expect(await twoPages.resolver.resolve(req, 'x')).toBeNull();
    const twoIds = setup([row('a', 'https://one.example/events/x'), row('b', 'https://one.example/events/x/')]);
    expect(await twoIds.resolver.resolve(req, 'x')).toBeNull();
  });

  it('throws when the warehouse cannot be read, so "no such event" and "could not look" differ', async () => {
    await expect(setup(new Error('snowflake down')).resolver.resolve(req, 'x')).rejects.toThrow('snowflake down');
  });

  it('rejects a value that is not a slug without a query', async () => {
    const { resolver, execute } = setup([]);
    expect(await resolver.resolve(req, "x'; DROP")).toBeNull();
    expect(await resolver.resolve(req, '../x')).toBeNull();
    expect(execute).not.toHaveBeenCalled();
  });

  it('remembers a warehouse answer for a while, then asks again; a failed query is never remembered', async () => {
    const hit = setup([row('abc', 'https://e.example/x')]);
    await hit.resolver.resolve(req, 'x');
    await hit.resolver.resolve(req, 'x');
    expect(hit.execute).toHaveBeenCalledTimes(1);
    hit.advance(5 * 60 * 1000 + 1);
    await hit.resolver.resolve(req, 'x');
    expect(hit.execute).toHaveBeenCalledTimes(2);

    const failing = setup(new Error('down'));
    await failing.resolver.resolve(req, 'x').catch(() => undefined);
    await failing.resolver.resolve(req, 'x').catch(() => undefined);
    expect(failing.execute).toHaveBeenCalledTimes(2);
  });

  it('caps the cache: past the limit the oldest answer goes first and the newest stays', async () => {
    const { resolver, execute } = setup([]);
    for (let i = 0; i <= 1000; i++) {
      await resolver.resolve(req, `slug-${i}`);
    }
    expect(execute).toHaveBeenCalledTimes(1001);
    expect((resolver as unknown as { cache: Map<string, unknown> }).cache.size).toBe(1000);

    await resolver.resolve(req, 'slug-1000'); // still remembered
    expect(execute).toHaveBeenCalledTimes(1001);
    await resolver.resolve(req, 'slug-0'); // evicted, asked again
    expect(execute).toHaveBeenCalledTimes(1002);
  });

  it('prunes expired answers whenever a new one is written', async () => {
    const { resolver, advance } = setup([]);
    for (let i = 0; i < 5; i++) {
      await resolver.resolve(req, `old-${i}`);
    }
    advance(5 * 60 * 1000 + 1);
    await resolver.resolve(req, 'fresh');
    expect((resolver as unknown as { cache: Map<string, unknown> }).cache.size).toBe(1);
  });

  describe('event service /events/resolve', () => {
    const ROW = row('wh-id', 'https://events.example/summit', 'https://register.linuxfoundation.org/d/abc123/4W');

    it('uses the event_uid the service answers for the slug, without touching the warehouse', async () => {
      const { resolver, execute, proxyRequest } = setup([ROW], () => ({ event_uid: 'svc-id' }));
      expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'svc-id' });
      expect(execute).not.toHaveBeenCalled();
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/resolve', 'GET', { slug: 'summit' });
    });

    it('reports not_served with the Cvent registration page, and never asks the warehouse', async () => {
      const { resolver, execute } = setup([ROW], () =>
        upstream(404, { code: 'not_served', cvent_event_id: 'cvent-1', registration_url: 'https://register.linuxfoundation.org/d/abc123/4W' })
      );
      expect(await resolver.resolveDetailed(req, 'summit')).toEqual({
        kind: 'not_served',
        cventEventId: 'cvent-1',
        registrationUrl: 'https://register.linuxfoundation.org/d/abc123/4W',
      });
      expect(await resolver.resolve(req, 'summit')).toBeNull();
      expect(execute).not.toHaveBeenCalled();
    });

    it('drops a not_served registration_url that is not https, and still reports not_served', async () => {
      const { resolver } = setup([], () => upstream(404, { code: 'not_served', cvent_event_id: 'cvent-1', registration_url: 'javascript:alert(1)' }));
      expect(await resolver.resolveDetailed(req, 'summit')).toEqual({ kind: 'not_served', cventEventId: 'cvent-1' });
    });

    it('slug not_found, then the warehouse link code, resolves by link_code', async () => {
      const { resolver, proxyRequest } = setup([ROW], (query) => (query['link_code'] === 'abc123' ? { event_uid: 'by-code' } : notFound()));
      expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'by-code' });
      expect(proxyRequest.mock.calls.map((c) => c[4])).toEqual([{ slug: 'summit' }, { link_code: 'abc123' }]);
    });

    it('link_code not_served is reported as not_served', async () => {
      const { resolver } = setup([ROW], (query) =>
        query['link_code'] ? upstream(404, { code: 'not_served', registration_url: 'https://cvent.example/d/abc123' }) : notFound()
      );
      expect(await resolver.resolveDetailed(req, 'summit')).toEqual({ kind: 'not_served', registrationUrl: 'https://cvent.example/d/abc123' });
    });

    it('slug and link_code both not_found fall to the warehouse EVENT_ID', async () => {
      const { resolver, proxyRequest } = setup([ROW], notFound);
      expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'wh-id' });
      expect(proxyRequest).toHaveBeenCalledTimes(2);
    });

    it('slug not_found and no link code on the warehouse row goes straight to the warehouse EVENT_ID', async () => {
      const { resolver, proxyRequest } = setup([row('wh-id', 'https://events.example/summit')], notFound);
      expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'wh-id' });
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it("does not read a link code from a host other than register.linuxfoundation.org, nor Cvent's own event code", async () => {
      const { resolver, proxyRequest } = setup([row('wh-id', 'https://events.example/summit', 'https://other.example/d/abc123')], notFound);
      await resolver.resolve(req, 'summit');
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['400 invalid_request (a bug on our side)', () => upstream(400, { code: 'invalid_request' })],
      ['503 upstream_unavailable', () => upstream(503, { code: 'upstream_unavailable' })],
      ['500', () => upstream(500)],
      ['a network error', () => new Error('connect ECONNREFUSED')],
    ])('%s falls back to the warehouse and never errors', async (_name, reply) => {
      const { resolver, execute } = setup([ROW], reply);
      expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'wh-id' });
      expect(execute).toHaveBeenCalledTimes(1);
    });

    it('does not ask for a link_code after a failed slug call (only after not_found)', async () => {
      const { resolver, proxyRequest } = setup([ROW], () => upstream(503));
      await resolver.resolve(req, 'summit');
      expect(proxyRequest).toHaveBeenCalledTimes(1);
    });

    it('falls back when the service answers 200 without an event_uid (missing or blank)', async () => {
      for (const body of [{}, { event_uid: '   ' }, { event_uid: 7 }]) {
        const { resolver } = setup([ROW], () => body as never);
        expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'wh-id' });
      }
    });

    it('accepts any non-blank key the service owns, such as one with a dot or past 64 characters', async () => {
      for (const key of ['summit.2027', 'k'.repeat(100)]) {
        const { resolver, execute } = setup([], () => ({ event_uid: key }));
        expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: key });
        expect(execute).not.toHaveBeenCalled();
      }
    });

    it('does not remember a 404 whose body is unreadable or carries no known code, and falls back', async () => {
      for (const reply of [() => upstream(404), () => upstream(404, { code: 'something_else' }), () => upstream(404, 'not json')] as ServiceReplies[]) {
        const { resolver, proxyRequest } = setup([ROW], reply);
        expect(await resolver.resolve(req, 'summit')).toEqual({ eventUid: 'wh-id' });
        await resolver.resolve(req, 'summit');
        expect(proxyRequest).toHaveBeenCalledTimes(2);
      }
    });

    it('still throws when the service gave no answer and the warehouse cannot be read', async () => {
      await expect(setup(new Error('snowflake down'), () => upstream(503)).resolver.resolve(req, 'summit')).rejects.toThrow('snowflake down');
    });

    it('remembers found, not_served and not_found answers for a while, then asks again', async () => {
      for (const reply of [() => ({ event_uid: 'svc-id' }), () => upstream(404, { code: 'not_served' }), notFound] as ServiceReplies[]) {
        const { resolver, proxyRequest, advance } = setup([], reply);
        await resolver.resolve(req, 'summit');
        await resolver.resolve(req, 'summit');
        expect(proxyRequest.mock.calls.filter((c) => (c[4] as Record<string, string>)['slug']).length).toBe(1);
        advance(5 * 60 * 1000 + 1);
        await resolver.resolve(req, 'summit');
        expect(proxyRequest.mock.calls.filter((c) => (c[4] as Record<string, string>)['slug']).length).toBe(2);
      }
    });

    it('never remembers a 503, a 400 or a network error', async () => {
      for (const reply of [() => upstream(503), () => upstream(400), () => new Error('down')] as ServiceReplies[]) {
        const { resolver, proxyRequest } = setup([], reply);
        await resolver.resolve(req, 'summit');
        await resolver.resolve(req, 'summit');
        expect(proxyRequest).toHaveBeenCalledTimes(2);
        expect((resolver as unknown as { serviceCache: Map<string, unknown> }).serviceCache.size).toBe(0);
      }
    });

    it('caches by link_code too, and caps the service cache', async () => {
      const { resolver, proxyRequest } = setup([ROW], (query) => (query['link_code'] ? { event_uid: 'by-code' } : notFound()));
      await resolver.resolve(req, 'summit');
      const cache = (resolver as unknown as { serviceCache: Map<string, unknown> }).serviceCache;
      expect([...cache.keys()].sort()).toEqual(['link_code:abc123', 'slug:summit']);
      expect(proxyRequest).toHaveBeenCalledTimes(2);

      const capped = setup([], notFound);
      for (let i = 0; i <= 1000; i++) {
        await capped.resolver.resolve(req, `slug-${i}`);
      }
      expect((capped.resolver as unknown as { serviceCache: Map<string, unknown> }).serviceCache.size).toBe(1000);
    });
  });

  describe('resolveFromService (list decisions: the event service alone, never the warehouse)', () => {
    it('answers found from the service and never reads the warehouse', async () => {
      const { resolver, execute } = setup([], () => ({ event_uid: 'svc-1' }));
      expect(await resolver.resolveFromService(req, 'agntcon')).toEqual({ kind: 'found', eventUid: 'svc-1' });
      expect(execute).not.toHaveBeenCalled();
    });

    it('is null on an outage, 503 or error, with no warehouse fallback, and does not remember it', async () => {
      const { resolver, execute, proxyRequest } = setup([row('wh-1', 'https://events.example/agntcon/')], () => upstream(503));
      expect(await resolver.resolveFromService(req, 'agntcon')).toBeNull();
      expect(await resolver.resolveFromService(req, 'agntcon')).toBeNull();
      expect(proxyRequest).toHaveBeenCalledTimes(2);
      expect(execute).not.toHaveBeenCalled();
    });

    it('tries the link code only after not_found, and returns its not_served answer', async () => {
      const { resolver, proxyRequest } = setup([], (query) =>
        query['slug'] ? notFound() : upstream(404, { code: 'not_served', registration_url: 'https://cvent.me/x' })
      );
      expect(await resolver.resolveFromService(req, 'agntcon', 'abc123')).toEqual({ kind: 'not_served', registrationUrl: 'https://cvent.me/x' });
      expect(proxyRequest.mock.calls.map((c) => c[4])).toEqual([{ slug: 'agntcon' }, { link_code: 'abc123' }]);
    });

    it('does not try a link code when the slug is not_found and none is given, and keeps not_found for 5 minutes', async () => {
      const { resolver, proxyRequest, advance } = setup([], () => notFound());
      expect(await resolver.resolveFromService(req, 'agntcon')).toEqual({ kind: 'not_found' });
      expect(await resolver.resolveFromService(req, 'agntcon')).toEqual({ kind: 'not_found' });
      expect(proxyRequest).toHaveBeenCalledTimes(1);
      advance(5 * 60 * 1000 + 1);
      await resolver.resolveFromService(req, 'agntcon');
      expect(proxyRequest).toHaveBeenCalledTimes(2);
    });

    it('rejects a slug that is not a share-kit slug without a call', async () => {
      const { resolver, proxyRequest } = setup([], () => ({ event_uid: 'x' }));
      expect(await resolver.resolveFromService(req, 'Not A Slug!')).toBeNull();
      expect(proxyRequest).not.toHaveBeenCalled();
    });
  });

  describe('servesEventUid (#7791)', () => {
    const id = 'evtOnlyInService';

    it('is true when the service resolves the ID, capitals and all, to itself, without reading the warehouse', async () => {
      const { resolver, execute, proxyRequest } = setup([], () => ({ event_uid: id }));
      expect(await resolver.servesEventUid(req, id)).toBe(true);
      expect(proxyRequest).toHaveBeenCalledWith(req, 'LFX_V2_EVENT_SERVICE', '/events/resolve', 'GET', { slug: id });
      expect(execute).not.toHaveBeenCalled();
    });

    it.each([
      ['resolves it to another event', () => ({ event_uid: 'other' })],
      ['does not know it', () => notFound()],
      ['cannot be reached', () => new Error('connect ECONNREFUSED')],
    ])('is false when the service %s', async (_name, reply) => {
      expect(await setup([], reply).resolver.servesEventUid(req, id)).toBe(false);
    });
  });
});

describe('EventUidResolver with an LFX event ID (#7822)', () => {
  const ID = 'a0AMockEventId0001';
  const make = (proxyRequest: () => Promise<unknown>) =>
    new EventUidResolver({ execute: vi.fn(async () => ({ rows: [] })) } as never, Date.now, { proxyRequest } as never);

  it('resolves a served ID to itself, case kept', async () => {
    const resolver = make(async () => ({ event_uid: ID }));
    await expect(resolver.resolveDetailed({} as never, ID)).resolves.toEqual({ kind: 'found', value: { eventUid: ID } });
    await expect(resolver.lookUpEventId({} as never, ID)).resolves.toBe('served');
  });

  it('does not take an alias of another event, or a value written like a slug, for an ID', async () => {
    const resolver = make(async () => ({ event_uid: 'a0AOtherEventId01' }));
    await expect(resolver.lookUpEventId({} as never, ID)).resolves.toBe('not_id');
    await expect(resolver.lookUpEventId({} as never, 'example-summit-2027')).resolves.toBe('not_id');
  });

  it('takes a served ID without a capital, one that cannot be a slug', async () => {
    const resolver = make(async () => ({ event_uid: 'event_2027' }));
    await expect(resolver.lookUpEventId({} as never, 'event_2027')).resolves.toBe('served');
  });

  it('cannot say when the service fails, and asks again the next time', async () => {
    let calls = 0;
    const resolver = make(async () => {
      if (calls++ === 0) {
        throw Object.assign(new Error('unavailable'), { statusCode: 503 });
      }
      return { event_uid: ID };
    });
    await expect(resolver.lookUpEventId({} as never, ID)).resolves.toBe('unknown');
    await expect(resolver.lookUpEventId({} as never, ID)).resolves.toBe('served');
  });

  it('fails as retryable, not as unavailable, when an ID cannot be checked', async () => {
    const resolver = make(async () => {
      throw Object.assign(new Error('unavailable'), { statusCode: 503 });
    });
    await expect(resolver.resolveDetailed({} as never, ID)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('still resolves a page slug written with capitals when the ID check fails', async () => {
    const resolver = make(async (...args: unknown[]) => {
      const { slug } = args[4] as { slug: string };
      if (slug === 'example-summit-2027') {
        return { event_uid: ID };
      }
      throw Object.assign(new Error('unavailable'), { statusCode: 503 });
    });
    await expect(resolver.resolveDetailed({} as never, 'Example-Summit-2027')).resolves.toEqual({ kind: 'found', value: { eventUid: ID } });
  });
});

describe('EventUidResolver with a served key that is not a slug (#8001)', () => {
  const KEY = 'Scz_Bp3';
  const served = () => setup([], (query) => (query['slug'] === KEY ? { event_uid: 'a0AMockEventId0001' } : notFound()));

  it('resolves it as written, without the warehouse', async () => {
    const { resolver, execute } = served();
    await expect(resolver.isServedKey({} as never, KEY)).resolves.toBe(true);
    await expect(resolver.resolveDetailed({} as never, KEY)).resolves.toEqual({ kind: 'found', value: { eventUid: 'a0AMockEventId0001' } });
    expect(execute).not.toHaveBeenCalled();
  });

  it('takes neither an unserved key, a page slug nor a value outside the public alphabet', async () => {
    const { resolver, execute } = served();
    for (const value of ['Not_Served', 'example-summit-2027', 'a.b', 'A'.repeat(201)]) {
      await expect(resolver.isServedKey({} as never, value), value).resolves.toBe(false);
    }
    await expect(resolver.resolveDetailed({} as never, 'a.b')).resolves.toEqual({ kind: 'none' });
    expect(execute).not.toHaveBeenCalled();
  });
});
