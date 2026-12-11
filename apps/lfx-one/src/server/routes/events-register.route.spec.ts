// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('@lfx-one/shared/constants', () => ({
  SHARE_KIT_SLUG_PATTERN: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  EVENTS_REGISTER_FALLBACK_PATH: '/events',
  REGISTRATION_RESOLVE_TIMEOUT_MS: 2000,
}));
vi.mock('@lfx-one/shared/utils', async () => vi.importActual('../../../../../packages/shared/src/utils/event-registration-link.utils'));
vi.mock('../services/logger.service', () => ({ logger: { warning: vi.fn() } }));
vi.mock('../services/events.service', () => ({ EventsService: class {} }));
vi.mock('../services/event-service-native-gate.service', () => ({ EventServiceNativeGate: class {} }));
vi.mock('../services/registration-mode-source.service', () => ({ SetupBackedRegistrationModeSource: class {} }));

import type { NativeRegistrationStatus } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { RegistrationModeResolver } from '../services/registration-mode-resolver.service';
import { createEventsRegisterHandler } from './events-register.route';

const LINKS = { eventUrl: 'https://events.example.org/my-event/', registrationUrl: 'https://cvent.me/abc' };

/** Runs the handler with the real resolver over a fake mode source and a fake warehouse lookup. */
const run = async (
  status: NativeRegistrationStatus,
  { links = LINKS as typeof LINKS | null, originalUrl = '/events/my-event/register?utm_source=x&ref=y', slug = 'my-event', eventServiceNative = false } = {}
) => {
  const getNativeStatus = vi.fn(async () => status);
  const getEventLinksBySlug = vi.fn(async () => links);
  const isNative = vi.fn(async () => eventServiceNative);
  const handler = createEventsRegisterHandler({
    resolver: new RegistrationModeResolver({ getNativeStatus }),
    events: { getEventLinksBySlug },
    nativeGate: { isNative },
  });
  const res = { redirect: vi.fn() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  await handler({ params: { slug }, originalUrl } as unknown as Request, res, next);
  return { res, next, getNativeStatus, getEventLinksBySlug, isNative };
};

describe('events register deep link', () => {
  it('event service says native: opens the page without asking the legacy setup or the warehouse', async () => {
    // Only LFX_V2_EVENT_SERVICE is configured: the legacy status would be unavailable, and it must not even be asked.
    const { res, next, getNativeStatus, getEventLinksBySlug, isNative } = await run('unavailable', { eventServiceNative: true });
    expect(isNative).toHaveBeenCalledWith(expect.anything(), 'my-event');
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(getNativeStatus).not.toHaveBeenCalled();
    expect(getEventLinksBySlug).not.toHaveBeenCalled();
  });
  it('event service says not native (or is unreachable): the existing redirect rules still apply', async () => {
    const { res, next } = await run('off', { eventServiceNative: false });
    expect(next).not.toHaveBeenCalled();
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(302);
  });
  it('config hit, native: falls through to the register route without touching Snowflake', async () => {
    const { res, next, getEventLinksBySlug } = await run('native');
    expect(next).toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(getEventLinksBySlug).not.toHaveBeenCalled();
  });
  it('config hit, mixed: also falls through without touching Snowflake', async () => {
    const { next, getEventLinksBySlug } = await run('mixed');
    expect(next).toHaveBeenCalled();
    expect(getEventLinksBySlug).not.toHaveBeenCalled();
  });
  it('config hit with the switch off: 302s to the Cvent link with the incoming tracking kept', async () => {
    const { res, next, getEventLinksBySlug } = await run('off');
    expect(next).not.toHaveBeenCalled();
    expect(getEventLinksBySlug).toHaveBeenCalledWith(expect.anything(), 'my-event');
    const target = new URL((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1] as string);
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe(302);
    expect(target.origin + target.pathname).toBe('https://cvent.me/abc');
    expect(target.searchParams.getAll('utm_source')).toEqual(['x']);
    expect(target.searchParams.get('ref')).toBe('y');
  });
  it('config miss: falls back to the Snowflake lookup and its Cvent link', async () => {
    const { res, getEventLinksBySlug } = await run('off');
    expect(getEventLinksBySlug).toHaveBeenCalledTimes(1);
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1]).toContain('https://cvent.me/abc');
  });
  it('config miss and no Snowflake match: sends the visitor to the events page', async () => {
    const { res } = await run('off', { links: null });
    expect(res.redirect).toHaveBeenCalledWith(302, '/events');
  });
  it('switch on but setup unavailable: falls back to the Snowflake Cvent link', async () => {
    const { res } = await run('unavailable');
    expect((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1]).toContain('https://cvent.me/abc');
  });
  it('302s an other-host event to its page, keeping incoming tracking', async () => {
    const { res } = await run('off', { links: { eventUrl: 'https://lu.ma/my-event', registrationUrl: null as unknown as string } });
    const target = new URL((res.redirect as ReturnType<typeof vi.fn>).mock.calls[0][1] as string);
    expect(target.origin + target.pathname).toBe('https://lu.ma/my-event');
    expect(target.searchParams.get('utm_source')).toBe('x');
  });
  it('ignores an invalid slug', async () => {
    const { res, next, getNativeStatus } = await run('off', { originalUrl: '/events/Bad_Slug/register', slug: 'Bad_Slug' });
    expect(next).toHaveBeenCalled();
    expect(getNativeStatus).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
