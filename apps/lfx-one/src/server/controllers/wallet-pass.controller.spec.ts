// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { WalletPassRegistration } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthenticationError, ResourceNotFoundError } from '../errors';
import { WalletPassService } from '../services/wallet-pass.service';
import { signWalletPassToken } from '../utils/wallet-pass-token.util';

const { getRealEmail, getRealUsername, isImpersonating, logger } = vi.hoisted(() => ({
  getRealUsername: vi.fn<(req: unknown) => string | null>(() => 'jdoe'),
  getRealEmail: vi.fn<(req: unknown) => string | null>(),
  isImpersonating: vi.fn<(req: unknown) => boolean>(() => false),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

vi.mock('../utils/auth-helper', () => ({ getRealEmail, getRealUsername, isImpersonating }));
vi.mock('../services/logger.service', () => ({ logger }));
const { getRegistrationLookup } = vi.hoisted(() => ({ getRegistrationLookup: vi.fn() }));
vi.mock('../services/registration-lookup.service', () => ({ getRegistrationLookup }));
// The real Cvent client pulls Angular through the shared utils barrel; every dependency is injected here.
vi.mock('../services/cvent.service', () => ({ CventService: class {} }));
vi.mock('../services/launchdarkly-server.service', () => ({ LaunchDarklyServerService: { getInstance: vi.fn() } }));

import { WalletPassController } from './wallet-pass.controller';

const JANE = 'jane@acme.example';
const BOB = 'bob@acme.example';
const SLUG = 'test-summit';

const registration: WalletPassRegistration = {
  confirmationNumber: 'CONF-12345',
  attendeeName: 'Jane Doe',
  ticketName: 'General Admission',
  status: 'Accepted',
  eventName: 'Test Summit 2027',
  startDate: '2027-03-01T09:00:00.000Z',
  endDate: '2027-03-03T17:00:00.000Z',
  venue: 'Test Hall, Test City',
};

function build(options: { enabled?: boolean; canServe?: boolean; registrations?: Record<string, WalletPassRegistration | null> } = {}) {
  const { enabled = true, canServe = true, registrations = { [JANE]: registration } } = options;
  const lookup = {
    canServe: vi.fn(async () => canServe),
    findAcceptedRegistration: vi.fn(async (_slug: string, email: string) => registrations[email] ?? null),
  };
  const passes = {
    isAppleConfigured: vi.fn(() => true),
    isGoogleConfigured: vi.fn(() => true),
    buildGoogleSaveUrl: vi.fn(async () => 'https://pay.google.com/gp/v/save/jwt'),
    buildApplePass: vi.fn(() => Buffer.from('PKPASS')),
  } as unknown as WalletPassService;
  const flags = { isFlagEnabled: vi.fn(async () => enabled) } as never;
  return { controller: new WalletPassController(lookup, passes, flags), lookup, passes };
}

function run(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>,
  params: { slug?: string; token?: unknown; eventId?: unknown; byEvent?: string }
) {
  const res = { setHeader: vi.fn(), json: vi.fn(), send: vi.fn(), redirect: vi.fn() } as unknown as Response;
  const next = vi.fn();
  const req = {
    params: params.byEvent === undefined ? { slug: params.slug ?? SLUG } : { eventId: params.byEvent },
    query: { ...(params.token === undefined ? {} : { token: params.token }), ...(params.eventId === undefined ? {} : { eventId: params.eventId }) },
    path: '/x',
  } as unknown as Request;
  return handler(req, res, next).then(() => ({ res, next: next as ReturnType<typeof vi.fn> }));
}

describe('WalletPassController', () => {
  beforeEach(() => {
    process.env['PCC_AUTH0_SECRET'] = 'test-session-secret';
    getRealEmail.mockReset();
    getRealEmail.mockReturnValue(JANE);
    isImpersonating.mockReturnValue(false);
    vi.clearAllMocks();
  });

  describe('default lookup', () => {
    it('is resolved on each request, not when the controller is constructed (the env file loads after the routes)', async () => {
      const lookup = { canServe: vi.fn(async () => true), findAcceptedRegistration: vi.fn(async () => registration) };
      getRegistrationLookup.mockReturnValue(lookup);
      const passes = { isAppleConfigured: () => true, isGoogleConfigured: () => true } as unknown as WalletPassService;
      const flags = { isFlagEnabled: vi.fn(async () => true) } as never;

      const controller = new WalletPassController(undefined, passes, flags);
      expect(getRegistrationLookup).not.toHaveBeenCalled();

      const { next } = await run(controller.getMyPass.bind(controller), {});
      expect(next).not.toHaveBeenCalled();
      expect(getRegistrationLookup).toHaveBeenCalled();
      expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith(SLUG, JANE, expect.anything());

      // A later request sees whatever the factory returns then, so a lookup chosen after the env loaded is honoured.
      const later = { canServe: vi.fn(async () => true), findAcceptedRegistration: vi.fn(async () => null) };
      getRegistrationLookup.mockReturnValue(later);
      await run(controller.getMyPass.bind(controller), {});
      expect(later.findAcceptedRegistration).toHaveBeenCalled();
    });

    it('keeps explicit injection for tests', async () => {
      const { controller, lookup } = build();
      await run(controller.getMyPass.bind(controller), {});
      expect(lookup.findAcceptedRegistration).toHaveBeenCalled();
      expect(getRegistrationLookup).not.toHaveBeenCalled();
    });
  });

  describe('GET my-pass', () => {
    it('returns the pass for the signed-in registrant, with Apple and Google URLs bound to them', async () => {
      const { controller, passes } = build();
      const { res, next } = await run(controller.getMyPass.bind(controller), {});

      expect(next).not.toHaveBeenCalled();
      const body = (res.json as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(body).toMatchObject({ status: 'Accepted', confirmationNumber: 'CONF-12345', eventName: 'Test Summit 2027', ticketName: 'General Admission' });
      expect(body.passUrls.apple).toMatch(new RegExp(`^/api/events/${SLUG}/my-pass/apple\\?token=`));
      expect(body.passUrls.google).toMatch(new RegExp(`^/api/events/${SLUG}/my-pass/google\\?token=`));
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      // Opening the drawer must not create anything at Google: that happens on tap.
      expect(passes.buildGoogleSaveUrl).not.toHaveBeenCalled();
    });

    it('looks up by the verified session email and the real LFID username only', async () => {
      const { controller, lookup } = build();
      await run(controller.getMyPass.bind(controller), {});
      expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith(SLUG, JANE, expect.objectContaining({ username: 'jdoe' }));
    });

    it('requires authentication', async () => {
      getRealEmail.mockReturnValue(null);
      const { controller } = build();
      const { next } = await run(controller.getMyPass.bind(controller), {});
      expect(next.mock.calls[0][0]).toBeInstanceOf(AuthenticationError);
    });

    it("404s when the person is not registered (user B cannot see user A's pass)", async () => {
      getRealEmail.mockReturnValue(BOB);
      const { controller } = build();
      const { next, res } = await run(controller.getMyPass.bind(controller), {});
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(res.json).not.toHaveBeenCalled();
    });

    it('404s when the flag is off, and never reaches the lookup', async () => {
      const { controller, lookup } = build({ enabled: false });
      const { next } = await run(controller.getMyPass.bind(controller), {});
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(lookup.findAcceptedRegistration).not.toHaveBeenCalled();
    });

    it('404s when the lookup cannot serve the event, and never reaches the lookup for a registration', async () => {
      const { controller, lookup } = build({ canServe: false });
      const { next } = await run(controller.getMyPass.bind(controller), {});
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(lookup.findAcceptedRegistration).not.toHaveBeenCalled();
    });

    it('404s while staff are impersonating, and never reaches the flags or the lookup', async () => {
      isImpersonating.mockReturnValue(true);
      const { controller, lookup } = build();
      const { next } = await run(controller.getMyPass.bind(controller), {});
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(lookup.findAcceptedRegistration).not.toHaveBeenCalled();
    });

    it('404s on a malformed slug', async () => {
      const { controller, lookup } = build();
      const { next } = await run(controller.getMyPass.bind(controller), { slug: '../etc/passwd' });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(lookup.findAcceptedRegistration).not.toHaveBeenCalled();
    });

    it('omits a platform whose signing is not configured', async () => {
      const { controller, passes } = build();
      (passes.isAppleConfigured as ReturnType<typeof vi.fn>).mockReturnValue(false);
      (passes.isGoogleConfigured as ReturnType<typeof vi.fn>).mockReturnValue(false);
      const { res } = await run(controller.getMyPass.bind(controller), {});
      expect((res.json as ReturnType<typeof vi.fn>).mock.calls[0][0].passUrls).toEqual({ apple: null, google: null });
    });

    it('never logs the confirmation number or pass contents', async () => {
      const { controller } = build();
      await run(controller.getMyPass.bind(controller), {});
      const logged = JSON.stringify([...logger.startOperation.mock.calls, ...logger.success.mock.calls, ...logger.error.mock.calls]);
      expect(logged).not.toContain('CONF-12345');
      expect(logged).not.toContain('Jane Doe');
    });
  });

  describe('GET my-pass/apple', () => {
    it('serves the .pkpass for a token issued to this user and event', async () => {
      const { controller } = build();
      const { res, next } = await run(controller.getApplePass.bind(controller), { token: signWalletPassToken(JANE, SLUG) });
      expect(next).not.toHaveBeenCalled();
      expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'application/vnd.apple.pkpass');
      expect(res.send).toHaveBeenCalledWith(Buffer.from('PKPASS'));
    });

    it('404s with no token, a forged token, an expired token, or a token issued for another event', async () => {
      const { controller } = build();
      const now = Date.now();
      const cases: unknown[] = [undefined, 'garbage', signWalletPassToken(JANE, SLUG, now - 60 * 60 * 1000), signWalletPassToken(JANE, 'other-event')];
      for (const token of cases) {
        const { next, res } = await run(controller.getApplePass.bind(controller), { token });
        expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
        expect(res.send).not.toHaveBeenCalled();
      }
    });

    it("404s when user B presents user A's token (URL tampering)", async () => {
      getRealEmail.mockReturnValue(BOB);
      const { controller, passes } = build({ registrations: { [JANE]: registration, [BOB]: { ...registration, confirmationNumber: 'BOB-1' } } });
      const { next, res } = await run(controller.getApplePass.bind(controller), { token: signWalletPassToken(JANE, SLUG) });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(res.send).not.toHaveBeenCalled();
      expect(passes.buildApplePass).not.toHaveBeenCalled();
    });

    it('404s when the flag is turned off after the URL was issued', async () => {
      const { controller } = build({ enabled: false });
      const { next } = await run(controller.getApplePass.bind(controller), { token: signWalletPassToken(JANE, SLUG) });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    });
  });

  describe('GET my-pass/google', () => {
    it('returns the skinny save link as JSON, not a redirect, for a token issued to this user and event', async () => {
      const { controller, passes } = build();
      const { res, next } = await run(controller.getGooglePass.bind(controller), { token: signWalletPassToken(JANE, SLUG) });
      expect(next).not.toHaveBeenCalled();
      expect(passes.buildGoogleSaveUrl).toHaveBeenCalledWith(expect.anything(), registration, SLUG);
      expect(res.json).toHaveBeenCalledWith({ url: 'https://pay.google.com/gp/v/save/jwt' });
      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    });

    it('404s with no token, a forged token, an expired token, or a token issued for another event', async () => {
      const { controller, passes } = build();
      const now = Date.now();
      const cases: unknown[] = [undefined, 'garbage', signWalletPassToken(JANE, SLUG, now - 60 * 60 * 1000), signWalletPassToken(JANE, 'other-event')];
      for (const token of cases) {
        const { next, res } = await run(controller.getGooglePass.bind(controller), { token });
        expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
        expect(res.redirect).not.toHaveBeenCalled();
      }
      expect(passes.buildGoogleSaveUrl).not.toHaveBeenCalled();
    });

    it("404s when user B presents user A's token, and creates nothing at Google", async () => {
      getRealEmail.mockReturnValue(BOB);
      const { controller, passes } = build({ registrations: { [JANE]: registration, [BOB]: { ...registration, confirmationNumber: 'BOB-1' } } });
      const { next, res } = await run(controller.getGooglePass.bind(controller), { token: signWalletPassToken(JANE, SLUG) });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(res.redirect).not.toHaveBeenCalled();
      expect(passes.buildGoogleSaveUrl).not.toHaveBeenCalled();
    });

    it('404s when Google is not configured', async () => {
      const { controller, passes } = build();
      (passes.buildGoogleSaveUrl as ReturnType<typeof vi.fn>).mockResolvedValue(null);
      const { next } = await run(controller.getGooglePass.bind(controller), { token: signWalletPassToken(JANE, SLUG) });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    });
  });

  describe('event_uid from the registration row (?eventId=)', () => {
    const EVENT_ID = 'lfpl7ZCH2OcerPMbRR';

    it('hands the row EVENT_ID to the availability check and the registration lookup, and binds it into the pass URLs', async () => {
      const { controller, lookup } = build();
      const { res } = await run(controller.getMyPass.bind(controller), { eventId: EVENT_ID });
      expect(lookup.canServe).toHaveBeenCalledWith(SLUG, expect.objectContaining({ eventUid: EVENT_ID }));
      expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith(SLUG, JANE, expect.objectContaining({ eventUid: EVENT_ID }));
      const body = (res.json as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(body.passUrls.apple).toContain(`&eventId=${EVENT_ID}`);
      expect(body.passUrls.google).toContain(`&eventId=${EVENT_ID}`);
    });

    it('serves the Apple pass and the Google link for a token bound to the slug and the row EVENT_ID', async () => {
      const { controller } = build();
      const token = signWalletPassToken(JANE, `${SLUG}:${EVENT_ID}`);
      expect((await run(controller.getApplePass.bind(controller), { token, eventId: EVENT_ID })).next).not.toHaveBeenCalled();
      expect((await run(controller.getGooglePass.bind(controller), { token, eventId: EVENT_ID })).next).not.toHaveBeenCalled();
    });

    it('404s when the eventId on the URL is not the one the token was issued for, or is missing', async () => {
      const { controller } = build();
      const token = signWalletPassToken(JANE, `${SLUG}:${EVENT_ID}`);
      for (const eventId of ['lfOtherEvent000000', undefined]) {
        const { next } = await run(controller.getApplePass.bind(controller), { token, eventId });
        expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      }
    });

    it.each(['gatewaze_94c9863f-3127-4bf0-b86a-f69da18d9fc3', '../etc/passwd', ['a', 'b']])(
      'never passes %j on: no row id reaches the lookup',
      async (eventId) => {
        const { controller, lookup } = build();
        const { res } = await run(controller.getMyPass.bind(controller), { eventId });
        const contexts = [
          ...(lookup.canServe.mock.calls as unknown[][]).map((call) => call[1]),
          ...(lookup.findAcceptedRegistration.mock.calls as unknown[][]).map((call) => call[2]),
        ];
        expect(contexts.length).toBeGreaterThan(0);
        for (const context of contexts) {
          expect(context).not.toHaveProperty('eventUid');
        }
        const body = (res.json as ReturnType<typeof vi.fn>).mock.calls[0][0];
        expect(body.passUrls.apple).not.toContain('eventId=');
      }
    );
  });

  describe('keyed by event id alone (/by-event/:eventId, a row with no usable slug)', () => {
    const EVENT_ID = 'lfpl7ZCH2OcerPMbRR';
    const withUid = { ...registration, eventUid: EVENT_ID };

    function buildByEvent(options: { canServe?: boolean; reg?: WalletPassRegistration | null } = {}) {
      const { reg = withUid, canServe = true } = options;
      const lookup = { canServe: vi.fn(async () => canServe), findAcceptedRegistration: vi.fn(async () => reg) };
      const passes = {
        isAppleConfigured: vi.fn(() => true),
        isGoogleConfigured: vi.fn(() => true),
        buildGoogleSaveUrl: vi.fn(async () => 'https://pay.google.com/gp/v/save/jwt'),
        buildApplePass: vi.fn(() => Buffer.from('PKPASS')),
      } as unknown as WalletPassService;
      return { controller: new WalletPassController(lookup, passes, { isFlagEnabled: vi.fn(async () => true) } as never), lookup };
    }

    it('serves the pass with the event id as the only key and builds by-event pass URLs', async () => {
      const { controller, lookup } = buildByEvent();
      const { res, next } = await run(controller.getMyPass.bind(controller), { byEvent: EVENT_ID });
      expect(next).not.toHaveBeenCalled();
      expect(lookup.canServe).toHaveBeenCalledWith('', expect.objectContaining({ eventUid: EVENT_ID }));
      expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith('', JANE, expect.objectContaining({ eventUid: EVENT_ID }));
      const body = (res.json as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(body.passUrls.apple).toMatch(new RegExp(`^/api/events/by-event/${EVENT_ID}/my-pass/apple\\?token=[^&]+$`));
      expect(body.passUrls.google).toMatch(new RegExp(`^/api/events/by-event/${EVENT_ID}/my-pass/google\\?token=[^&]+$`));
    });

    it('serves the Apple pass and the Google link for a token issued for that event id, and for no other', async () => {
      const { controller } = buildByEvent();
      const token = signWalletPassToken(JANE, `:${EVENT_ID}`);
      expect((await run(controller.getApplePass.bind(controller), { byEvent: EVENT_ID, token })).next).not.toHaveBeenCalled();
      expect((await run(controller.getGooglePass.bind(controller), { byEvent: EVENT_ID, token })).next).not.toHaveBeenCalled();
      for (const bad of [signWalletPassToken(JANE, ':lfOther000000000000'), signWalletPassToken(JANE, SLUG), undefined]) {
        const { next } = await run(controller.getApplePass.bind(controller), { byEvent: EVENT_ID, token: bad });
        expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      }
    });

    it('does not accept a by-event token on the slug route, or a slug token on the by-event route', async () => {
      const { controller } = buildByEvent();
      const byEventToken = signWalletPassToken(JANE, `:${EVENT_ID}`);
      const slugRoute = await run(controller.getApplePass.bind(controller), { token: byEventToken, eventId: EVENT_ID });
      expect(slugRoute.next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      const slugToken = signWalletPassToken(JANE, `${SLUG}:${EVENT_ID}`);
      const byEventRoute = await run(controller.getApplePass.bind(controller), { byEvent: EVENT_ID, token: slugToken });
      expect(byEventRoute.next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    });

    it.each(['gatewaze_94c9863f-3127-4bf0-b86a-f69da18d9fc3', '../etc', 'a b'])('404s for the id %j without reaching the lookup', async (id) => {
      const { controller, lookup } = buildByEvent();
      const { next } = await run(controller.getMyPass.bind(controller), { byEvent: id });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(lookup.canServe).not.toHaveBeenCalled();
      expect(lookup.findAcceptedRegistration).not.toHaveBeenCalled();
    });

    it('404s when the lookup cannot serve the event, or the person is not registered', async () => {
      for (const options of [{ canServe: false }, { reg: null }]) {
        const { controller } = buildByEvent(options);
        const { next } = await run(controller.getMyPass.bind(controller), { byEvent: EVENT_ID });
        expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      }
    });

    it('404s when the source returned a registration not tied to that event id (Cvent interim or dev have none), so a pass identity is never empty', async () => {
      const { controller } = buildByEvent({ reg: registration });
      const { next, res } = await run(controller.getMyPass.bind(controller), { byEvent: EVENT_ID });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
      expect(res.json).not.toHaveBeenCalled();
    });
  });
});
