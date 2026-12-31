// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EventIdLookup } from '@lfx-one/shared/interfaces';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@lfx-one/shared/constants', () => ({
  SHARE_KIT_SLUG_PATTERN: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  EVENTS_REGISTER_FALLBACK_PATH: '/events',
  EVENT_REGISTER_DISCOUNT_CODE_PARAM: 'code',
  REGISTRATION_RESOLVE_TIMEOUT_MS: 2000,
}));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('../../../../../packages/shared/src/utils/event-registration-link.utils'));
vi.mock('../services/logger.service', () => ({ logger: { warning: vi.fn() } }));
vi.mock('../services/events.service', () => ({ EventsService: class {} }));
vi.mock('../services/event-uid-resolver.service', () => ({ EventUidResolver: class {} }));
vi.mock('../services/event-page-slug.service', () => ({ EventPageSlugService: class {} }));
vi.mock('../services/registration-mode-source.service', () => ({ FlagBackedRegistrationModeSource: class {} }));

import type { NativeRegistrationStatus } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { RegistrationModeResolver } from '../services/registration-mode-resolver.service';
import { createEventsRegisterHandler } from './events-register.route';

const LINKS = { eventUrl: 'https://events.example.org/my-event/', registrationUrl: 'https://cvent.me/abc' };

/** Runs the handler with the real resolver over a fake mode source and a fake warehouse lookup. */
const run = async (
  status: NativeRegistrationStatus,
  { links = LINKS as typeof LINKS | null, originalUrl = '/events/my-event/register?utm_source=x&ref=y', slug = 'my-event' } = {}
) => {
  const getNativeStatus = vi.fn(async () => status);
  const getEventLinksBySlug = vi.fn(async () => links);
  const handler = createEventsRegisterHandler({
    resolver: new RegistrationModeResolver({ getNativeStatus }),
    events: { getEventLinksBySlug },
    eventIds: { lookUpEventId: vi.fn(async () => 'not_id' as const), isServedKey: vi.fn(async () => false) },
    pageSlugs: { forEventId: vi.fn(async () => undefined) },
  });
  const res = { redirect: vi.fn(), setHeader: vi.fn() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  await handler({ params: { slug }, originalUrl } as unknown as Request, res, next);
  return { res, next, getNativeStatus, getEventLinksBySlug };
};

describe('events register deep link', () => {
  it('flagged person (native): opens the register page without asking the warehouse; the page asks the event service', async () => {
    const { res, next, getEventLinksBySlug } = await run('native');
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(getEventLinksBySlug).not.toHaveBeenCalled();
  });
  it('flagged person (mixed): also opens the register page', async () => {
    const { next, getEventLinksBySlug } = await run('mixed');
    expect(next).toHaveBeenCalled();
    expect(getEventLinksBySlug).not.toHaveBeenCalled();
  });
  it('not flagged: 302s to the Cvent link with the incoming tracking kept', async () => {
    const { res, next, getEventLinksBySlug } = await run('off');
    expect(next).not.toHaveBeenCalled();
    expect(getEventLinksBySlug).toHaveBeenCalledWith(expect.anything(), 'my-event');
    const target = new URL((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1] as string);
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(302);
    expect(target.origin + target.pathname).toBe('https://cvent.me/abc');
    expect(target.searchParams.getAll('utm_source')).toEqual(['x']);
    expect(target.searchParams.get('ref')).toBe('y');
  });
  it('not flagged: uses the warehouse lookup and its Cvent link', async () => {
    const { res, getEventLinksBySlug } = await run('off');
    expect(getEventLinksBySlug).toHaveBeenCalledTimes(1);
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1]).toContain('https://cvent.me/abc');
  });
  it('not flagged and no warehouse match: sends the visitor to the events page', async () => {
    const { res } = await run('off', { links: null });
    expect(res.redirect).toHaveBeenCalledWith(302, '/events');
  });
  it('resolver reports unavailable: falls back to the warehouse Cvent link', async () => {
    const { res } = await run('unavailable');
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1]).toContain('https://cvent.me/abc');
  });
  it('302s an other-host event to its page, keeping incoming tracking', async () => {
    const { res } = await run('off', { links: { eventUrl: 'https://lu.ma/my-event', registrationUrl: null as unknown as string } });
    const target = new URL((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1] as string);
    expect(target.origin + target.pathname).toBe('https://lu.ma/my-event');
    expect(target.searchParams.get('utm_source')).toBe('x');
  });
  it.each(['native', 'off'] as const)('a link with a code (%s): no query goes out in the Referer', async (status) => {
    const { res } = await run(status, { originalUrl: '/events/my-event/register?CODE=SECRET' });
    expect(res.setHeader).toHaveBeenCalledWith('Referrer-Policy', 'strict-origin');
  });
  it('a link without a code keeps the default referrer policy', async () => {
    const { res } = await run('native');
    expect(res.setHeader).not.toHaveBeenCalled();
  });
  it('not flagged: the discount code is not carried to Cvent', async () => {
    const { res } = await run('off', { originalUrl: '/events/my-event/register?code=SECRET&utm_source=x' });
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1]).not.toContain('SECRET');
  });
  it('ignores an invalid slug', async () => {
    const { res, next, getNativeStatus } = await run('off', { originalUrl: '/events/Bad_Slug/register', slug: 'Bad_Slug' });
    expect(next).toHaveBeenCalled();
    expect(getNativeStatus).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
});

describe('events register deep link with an LFX event ID (#7822)', () => {
  const ID = 'a0AMockEventId0001';
  const open = async (requested: string, { lookup = 'served' as EventIdLookup, pageSlug = 'my-event' as string | null } = {}) => {
    const getNativeStatus = vi.fn(async () => 'native' as NativeRegistrationStatus);
    const forEventId = vi.fn(async () => pageSlug ?? undefined);
    const handler = createEventsRegisterHandler({
      resolver: new RegistrationModeResolver({ getNativeStatus }),
      events: { getEventLinksBySlug: vi.fn(async () => null) },
      eventIds: { lookUpEventId: vi.fn(async () => lookup), isServedKey: vi.fn(async () => false) },
      pageSlugs: { forEventId },
    });
    const res = { redirect: vi.fn(), setHeader: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await handler({ params: { slug: requested }, originalUrl: `/events/${requested}/register?code=MOCK&utm_source=x` } as unknown as Request, res, next);
    return { res, next, forEventId, getNativeStatus };
  };

  it('redirects to the page slug with the code and every other parameter kept', async () => {
    const { res, next } = await open(ID);
    expect(res.redirect).toHaveBeenCalledWith(302, '/events/my-event/register?code=MOCK&utm_source=x');
    expect(res.setHeader).toHaveBeenCalledWith('Referrer-Policy', 'strict-origin');
    expect(next).not.toHaveBeenCalled();
  });

  it('redirects an ID with an underscore and no capital the same way', async () => {
    const { res } = await open('event_2027');
    expect(res.redirect).toHaveBeenCalledWith(302, '/events/my-event/register?code=MOCK&utm_source=x');
  });

  it('serves the page under the ID, case kept, when the event has no slug', async () => {
    const { res, next, getNativeStatus } = await open(ID, { pageSlug: null });
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(getNativeStatus).toHaveBeenCalled();
  });

  it('leaves an unknown ID to the register page, which says it is not available', async () => {
    const { res, next, forEventId } = await open('a0AUnknownId000001', { lookup: 'not_id' });
    expect(forEventId).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });

  it('serves the page at the address as written when the ID cannot be checked, so a retry can succeed', async () => {
    const { res, next, forEventId, getNativeStatus } = await open(ID, { lookup: 'unknown' });
    expect(next).toHaveBeenCalled();
    expect(res.setHeader).toHaveBeenCalledWith('Referrer-Policy', 'strict-origin');
    expect(res.redirect).not.toHaveBeenCalled();
    expect(forEventId).not.toHaveBeenCalled();
    expect(getNativeStatus).not.toHaveBeenCalled();
  });
});

describe('events register deep link with a served key that is not a slug (#8001)', () => {
  const KEY = 'Scz_Bp3';
  const open = async (status: NativeRegistrationStatus) => {
    const getNativeStatus = vi.fn(async () => status);
    const getEventLinksBySlug = vi.fn(async () => LINKS);
    const handler = createEventsRegisterHandler({
      resolver: new RegistrationModeResolver({ getNativeStatus }),
      events: { getEventLinksBySlug },
      eventIds: { lookUpEventId: vi.fn(async () => 'not_id' as const), isServedKey: vi.fn(async () => true) },
      pageSlugs: { forEventId: vi.fn(async () => undefined) },
    });
    const res = { redirect: vi.fn(), setHeader: vi.fn() } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction;
    await handler({ params: { slug: KEY }, originalUrl: `/events/${KEY}/register` } as unknown as Request, res, next);
    return { res, next, getNativeStatus, getEventLinksBySlug };
  };

  it('serves the register page with the case kept', async () => {
    const { res, next, getNativeStatus } = await open('native');
    expect(getNativeStatus).toHaveBeenCalledWith(expect.anything(), KEY);
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('keeps the flag gate, and never searches the warehouse with a key that is not a slug', async () => {
    const { res, getEventLinksBySlug } = await open('off');
    expect(res.redirect).toHaveBeenCalledWith(302, '/events');
    expect(getEventLinksBySlug).not.toHaveBeenCalled();
  });
});
