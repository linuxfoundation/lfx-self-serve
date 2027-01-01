// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: vi.fn(() => null) }));
// The default proxy pulls in the whole upstream client; every test passes its own stub.
vi.mock('../services/microservice-proxy.service', () => ({ MicroserviceProxyService: vi.fn() }));

import { EVENT_PUBLIC_PAGE_FLAG } from '@lfx-one/shared/constants';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { PublicEventService } from '../services/public-event.service';
import { getEffectiveUsername } from '../utils/auth-helper';
import { PublicEventController } from './public-event.controller';

const slug = 'test-one-page-form-2027';

function buildReqRes(eventSlug = slug) {
  const req = { params: { eventSlug }, path: `/public/api/events/${eventSlug}`, log: {} } as unknown as Request;
  const res = { json: vi.fn(), setHeader: vi.fn(), vary: vi.fn() } as unknown as Response & { json: Mock; setHeader: Mock };
  const next = vi.fn() as unknown as NextFunction & Mock;
  return { req, res, next };
}

describe('PublicEventController.getPublicEvent', () => {
  let proxyRequest: Mock;
  let isFlagEnabled: Mock;
  let controller: PublicEventController;

  beforeEach(() => {
    vi.clearAllMocks();
    (getEffectiveUsername as Mock).mockReturnValue(null);
    proxyRequest = vi.fn().mockResolvedValue({ slug, name: 'Test Event', city: 'Oslo' });
    isFlagEnabled = vi.fn().mockResolvedValue(true);
    controller = new PublicEventController(new PublicEventService({ proxyRequest }), { isFlagEnabled } as unknown as LaunchDarklyServerService);
  });

  it('answers a visitor with no session, reading upstream without a token', async () => {
    const { req, res, next } = buildReqRes();

    await controller.getPublicEvent(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', city: 'Oslo' });
    expect(proxyRequest.mock.calls[0][2]).toBe(`/events/${slug}/public`);
    expect(proxyRequest.mock.calls[0][7]).toEqual({ bearerToken: '' });
    expect(isFlagEnabled).toHaveBeenCalledWith(req, EVENT_PUBLIC_PAGE_FLAG, false, { key: 'anonymous-public-event-visitor', anonymous: true });
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });

  it('evaluates a signed-in visitor as themselves', async () => {
    (getEffectiveUsername as Mock).mockReturnValue('someone');
    const { req, res, next } = buildReqRes();

    await controller.getPublicEvent(req, res, next);

    expect(isFlagEnabled).toHaveBeenCalledWith(req, EVENT_PUBLIC_PAGE_FLAG, false, undefined);
  });

  it('passes on the Cvent registration page of an event without LFX registration, only when https', async () => {
    const registrationUrl = 'https://register.linuxfoundation.org/d/abc123';
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', registration_url: registrationUrl });
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', registration_url: 'javascript:alert(1)' });

    const first = buildReqRes();
    await controller.getPublicEvent(first.req, first.res, first.next);
    const second = buildReqRes();
    await controller.getPublicEvent(second.req, second.res, second.next);

    expect(first.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', registration_url: registrationUrl });
    expect(second.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event' });
  });

  it("passes on the events website's images only when https on its host", async () => {
    const image = 'https://events.linuxfoundation.org/wp-content/uploads/banner.png';
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', cover_url: image, share_image_url: image, logo_url: image });
    for (const bad of [
      'http://events.linuxfoundation.org/a.png',
      'https://example.com/a.png',
      'https://events.linuxfoundation.org.example.com/a.png',
      'https://events.linuxfoundation.org:444/a.png',
      // Built, so the source holds nothing shaped like an email address.
      Object.assign(new URL(image), { username: 'user' }).toString(),
    ]) {
      proxyRequest.mockResolvedValueOnce({ name: 'Test Event', cover_url: bad, share_image_url: bad, logo_url: bad });
    }

    const first = buildReqRes();
    await controller.getPublicEvent(first.req, first.res, first.next);
    expect(first.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', cover_url: image, share_image_url: image, logo_url: image });
    for (let i = 0; i < 5; i++) {
      const next = buildReqRes();
      await controller.getPublicEvent(next.req, next.res, next.next);
      expect(next.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event' });
    }
  });

  it('gives the event time zone as an IANA name, and none for one it cannot read', async () => {
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', timezone: 'Eastern Standard Time' });
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', timezone: 'Nowhere/Nothing' });

    const first = buildReqRes();
    await controller.getPublicEvent(first.req, first.res, first.next);
    const second = buildReqRes();
    await controller.getPublicEvent(second.req, second.res, second.next);

    expect(first.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', timezone: 'America/New_York' });
    expect(second.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event' });
  });

  it("passes on the event's colour only as a #rrggbb value", async () => {
    for (const [sent, expected] of [
      ['#112d48', { menu_color: '#112d48' }],
      ['red;background:url(x)', {}],
    ] as const) {
      proxyRequest.mockResolvedValueOnce({ name: 'Test Event', menu_color: sent });
      const { req, res, next } = buildReqRes();
      await controller.getPublicEvent(req, res, next);
      expect(res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', ...expected });
    }
  });

  it('passes on a preferred slug only when it is a slug', async () => {
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', preferred_slug: 'test-summit-europe' });
    proxyRequest.mockResolvedValueOnce({ name: 'Test Event', preferred_slug: '../admin' });

    const first = buildReqRes();
    await controller.getPublicEvent(first.req, first.res, first.next);
    const second = buildReqRes();
    await controller.getPublicEvent(second.req, second.res, second.next);

    expect(first.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', preferred_slug: 'test-summit-europe' });
    expect(second.res.json).toHaveBeenCalledWith({ slug, name: 'Test Event' });
  });

  it('passes on only the contract fields', async () => {
    proxyRequest.mockResolvedValue({
      name: 'Test Event',
      attendees: 3,
      discount_code: 'SECRET',
      website_url: 'http://insecure.example.com',
      price_from: 0,
      currency: 'USD',
      host: { name: 'Project', logo_url: 'javascript:alert(1)', uid: 'x' },
    });
    const { req, res, next } = buildReqRes();

    await controller.getPublicEvent(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ slug, name: 'Test Event', price_from: 0, currency: 'USD', host: { name: 'Project' } });
  });

  it.each([
    ['the flag is off', () => isFlagEnabled.mockResolvedValue(false), slug],
    ['the slug is malformed', () => undefined, 'not.a.slug'],
    ['upstream does not serve the slug', () => proxyRequest.mockRejectedValue({ statusCode: 404 }), slug],
    ['upstream answers without a name', () => proxyRequest.mockResolvedValue({}), slug],
  ])('is not found when %s', async (_label, arrange, eventSlug) => {
    arrange();
    const { req, res, next } = buildReqRes(eventSlug);

    await controller.getPublicEvent(req, res, next);

    expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('answers 503 without the upstream message when the read fails', async () => {
    proxyRequest.mockRejectedValue(Object.assign(new Error('internal detail'), { statusCode: 401 }));
    const { req, res, next } = buildReqRes();

    await controller.getPublicEvent(req, res, next);

    const error = next.mock.calls[0][0] as MicroserviceError;
    expect(error.statusCode).toBe(503);
    expect(error.message).not.toContain('internal detail');
  });
});
