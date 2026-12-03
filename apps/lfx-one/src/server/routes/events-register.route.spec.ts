// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';

vi.mock('@lfx-one/shared/constants', () => ({ SHARE_KIT_SLUG_PATTERN: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, EVENTS_REGISTER_FALLBACK_PATH: '/events' }));
vi.mock('../services/logger.service', () => ({ logger: { warning: vi.fn() } }));
vi.mock('../services/events.service', () => ({ EventsService: class {} }));
vi.mock('../services/registration-mode-resolver.service', () => ({ RegistrationModeResolver: class {}, getRegistrationModeResolver: () => ({}) }));

import type { EventRegistration } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { createEventsRegisterHandler } from './events-register.route';

const run = async (registration: EventRegistration, originalUrl = '/events/my-event/register?utm_source=x&ref=y', slug = 'my-event') => {
  const resolve = vi.fn(async () => registration);
  const handler = createEventsRegisterHandler({
    resolver: { resolve },
    events: { getEventLinksBySlug: vi.fn(async () => ({ eventUrl: 'https://events.example.org/my-event/', registrationUrl: 'https://cvent.me/abc' })) },
  });
  const res = { redirect: vi.fn() } as unknown as Response;
  const next = vi.fn() as unknown as NextFunction;
  await handler({ params: { slug }, originalUrl } as unknown as Request, res, next);
  return { res, next, resolve };
};

describe('events register deep link', () => {
  it('302s a cvent event to the resolved url', async () => {
    const { res, next } = await run({ mode: 'cvent', url: 'https://cvent.me/abc?utm_source=x&ref=y' });
    expect(res.redirect).toHaveBeenCalledWith(302, 'https://cvent.me/abc?utm_source=x&ref=y');
    expect(next).not.toHaveBeenCalled();
  });
  it('302s an other event to its page', async () => {
    const { res } = await run({ mode: 'other', url: 'https://lu.ma/my-event' });
    expect(res.redirect).toHaveBeenCalledWith(302, 'https://lu.ma/my-event');
  });
  it('lets native and mixed fall through to the register route', async () => {
    for (const mode of ['native', 'mixed'] as const) {
      const { res, next } = await run({ mode, url: '/events/my-event/register' });
      expect(next).toHaveBeenCalled();
      expect(res.redirect).not.toHaveBeenCalled();
    }
  });
  it('sends none to the events page', async () => {
    const { res } = await run({ mode: 'none', url: null });
    expect(res.redirect).toHaveBeenCalledWith(302, '/events');
  });
  it('passes the incoming query to the resolver', async () => {
    const { resolve } = await run({ mode: 'cvent', url: 'https://cvent.me/abc' });
    const incoming = (resolve.mock.calls[0] as unknown[])[2] as URLSearchParams;
    expect(incoming.get('utm_source')).toBe('x');
    expect(incoming.get('ref')).toBe('y');
  });
  it('ignores an invalid slug', async () => {
    const { res, next, resolve } = await run({ mode: 'none', url: null }, '/events/Bad_Slug/register', 'Bad_Slug');
    expect(next).toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
});
