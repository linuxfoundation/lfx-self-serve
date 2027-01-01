// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PublicEvent, WalletPassRegistration } from '@lfx-one/shared/interfaces';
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

import { EventServiceRegistrationLookup } from '../services/event-service-registration-lookup.service';
import { WalletPassLookService } from '../services/wallet-pass-look.service';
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

function build(
  options: {
    enabled?: boolean;
    canServe?: boolean;
    registrations?: Record<string, WalletPassRegistration | null>;
    event?: () => Promise<PublicEvent | null>;
  } = {}
) {
  const { enabled = true, canServe = true, registrations = { [JANE]: registration }, event = async () => null } = options;
  const events = { getPublicEvent: vi.fn(event) };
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
  return { controller: new WalletPassController(lookup, passes, flags, new WalletPassLookService(events)), lookup, passes, events };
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

    it("uses the My Events row's event id for availability and lookup, and binds it into the pass URLs", async () => {
      const { controller, lookup } = build();
      const { res, next } = await run(controller.getMyPass.bind(controller), { eventId: 'evt_123' });

      expect(next).not.toHaveBeenCalled();
      expect(lookup.canServe).toHaveBeenCalledWith(SLUG, expect.objectContaining({ eventUid: 'evt_123' }));
      expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith(SLUG, JANE, expect.objectContaining({ eventUid: 'evt_123' }));
      const body = (res.json as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(body.passUrls.apple).toMatch(/&eventId=evt_123$/);
      expect(body.passUrls.google).toMatch(/&eventId=evt_123$/);
    });

    it('drops an event id the event service does not key on and falls back to the slug', async () => {
      for (const eventId of ['gatewaze_42', 'not a key!', ['a', 'b']]) {
        const { controller, lookup } = build();
        const { res } = await run(controller.getMyPass.bind(controller), { eventId });
        expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith(SLUG, JANE, expect.not.objectContaining({ eventUid: expect.anything() }));
        expect((res.json as ReturnType<typeof vi.fn>).mock.calls[0][0].passUrls.apple).not.toContain('eventId');
      }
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

    it("carries the event's time zone when the registration has one", async () => {
      const { controller } = build({ registrations: { [JANE]: { ...registration, timezone: 'Europe/Paris' } } });
      const { res } = await run(controller.getMyPass.bind(controller), {});
      expect((res.json as ReturnType<typeof vi.fn>).mock.calls[0][0].timezone).toBe('Europe/Paris');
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

  describe('event id binding', () => {
    it('serves the pass only with the event id the token was issued for', async () => {
      const { controller, passes } = build();
      const issued = await run(controller.getMyPass.bind(controller), { eventId: 'evt_123' });
      const url = (issued.res.json as ReturnType<typeof vi.fn>).mock.calls[0][0].passUrls.apple as string;
      const token = new URL(url, 'https://x.example').searchParams.get('token');

      const ok = await run(controller.getApplePass.bind(controller), { token, eventId: 'evt_123' });
      expect(ok.res.send).toHaveBeenCalled();

      for (const eventId of ['evt_999', undefined]) {
        const replay = await run(controller.getApplePass.bind(controller), { token, eventId });
        expect(replay.next).toHaveBeenCalledWith(expect.objectContaining({ name: expect.stringMatching(/NotFound/i) }));
      }
      expect(passes.buildApplePass).toHaveBeenCalledTimes(1);
    });
  });

  describe('slug and eventId together (real event-service lookup)', () => {
    /** The slug resolves to `slugEventUid`; the event service answers an Accepted registration for whatever event_uid it is asked about. */
    function buildReal(slugEventUid: string | null) {
      const proxyRequest = vi.fn(async (_req: unknown, _service: string, path: string) =>
        path.endsWith('/settings')
          ? { registration_lookup: true }
          : { ...registration, status: 'Accepted', confirmation_number: 'CONF-12345', event_name: 'Test Summit 2027', start_date: registration.startDate }
      );
      const resolve = vi.fn(async () => (slugEventUid ? { eventUid: slugEventUid } : null));
      const lookup = new EventServiceRegistrationLookup({ proxyRequest } as never, { resolve } as never);
      const passes = {
        isAppleConfigured: vi.fn(() => true),
        isGoogleConfigured: vi.fn(() => true),
        buildGoogleSaveUrl: vi.fn(async () => 'https://pay.google.com/gp/v/save/jwt'),
        buildApplePass: vi.fn(() => Buffer.from('PKPASS')),
      } as unknown as WalletPassService;
      const flags = { isFlagEnabled: vi.fn(async () => true) } as never;
      return { controller: new WalletPassController(lookup, passes, flags), proxyRequest, passes };
    }
    const tokenFor = (eventUid: string) => signWalletPassToken(JANE, `${SLUG}:${eventUid}`);

    it('match: the pass is served and the Google class is written', async () => {
      const { controller, passes } = buildReal('evt_A');
      const { res, next } = await run(controller.getGooglePass.bind(controller), { token: tokenFor('evt_A'), eventId: 'evt_A' });
      expect(next).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({ url: 'https://pay.google.com/gp/v/save/jwt' });
      expect(passes.buildGoogleSaveUrl).toHaveBeenCalledTimes(1);
    });

    it('mismatch: 404 with no pass, and the Google event class is never written or updated', async () => {
      const { controller, passes, proxyRequest } = buildReal('evt_A');
      for (const handler of [controller.getMyPass, controller.getApplePass, controller.getGooglePass]) {
        const { res, next } = await run(handler.bind(controller), { token: tokenFor('evt_B'), eventId: 'evt_B' });
        expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: expect.stringMatching(/NotFound/i) }));
        expect(res.json).not.toHaveBeenCalled();
        expect(res.send).not.toHaveBeenCalled();
      }
      expect(passes.buildGoogleSaveUrl).not.toHaveBeenCalled();
      expect(passes.buildApplePass).not.toHaveBeenCalled();
      expect(proxyRequest).not.toHaveBeenCalled();
    });

    it('mismatch: a slug that resolves to no event is a 404 too', async () => {
      const { controller, passes } = buildReal(null);
      const { next } = await run(controller.getGooglePass.bind(controller), { token: tokenFor('evt_B'), eventId: 'evt_B' });
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: expect.stringMatching(/NotFound/i) }));
      expect(passes.buildGoogleSaveUrl).not.toHaveBeenCalled();
    });

    it('eventId only: the lookup uses the id without a slug (no resolver, nothing to disagree with)', async () => {
      const proxyRequest = vi.fn(async (_req: unknown, _service: string, path: string) =>
        path.endsWith('/settings')
          ? { registration_lookup: true }
          : { status: 'Accepted', confirmation_number: 'C1', event_name: 'E', start_date: '2027-03-01T09:00:00.000Z' }
      );
      const resolve = vi.fn();
      const lookup = new EventServiceRegistrationLookup({ proxyRequest } as never, { resolve } as never);

      expect(await lookup.canServe('', { req: {} as never, eventUid: 'evt_A' })).toBe(true);
      expect(await lookup.findAcceptedRegistration('', JANE, { username: null, req: {} as never, eventUid: 'evt_A' })).toMatchObject({
        confirmationNumber: 'C1',
      });
      expect(resolve).not.toHaveBeenCalled();
      expect(proxyRequest).toHaveBeenCalledWith(expect.anything(), 'LFX_V2_EVENT_SERVICE', '/events/evt_A/registration', 'GET');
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

  describe('by-event route (a row with no usable slug)', () => {
    const EVENT_UID = 'evt_123';

    it('keys the pass on the event id alone and links to the by-event download routes', async () => {
      const { controller, lookup } = build({ registrations: { [JANE]: { ...registration, eventUid: EVENT_UID } } });
      const { res, next } = await run(controller.getMyPass.bind(controller), { byEvent: EVENT_UID });
      expect(next).not.toHaveBeenCalled();
      expect(lookup.findAcceptedRegistration).toHaveBeenCalledWith('', JANE, expect.objectContaining({ eventUid: EVENT_UID }));
      const body = (res.json as ReturnType<typeof vi.fn>).mock.calls[0][0];
      expect(body.passUrls.apple).toContain(`/api/events/by-event/${EVENT_UID}/my-pass/apple?token=`);
    });

    it('is a 404 for an id the event service does not key on', async () => {
      const { controller } = build();
      const { next } = await run(controller.getMyPass.bind(controller), { byEvent: 'gatewaze_abc' });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    });

    it('is a 404 when the source returns a registration not tied to that event id (slug-only sources)', async () => {
      const { controller } = build();
      const { next } = await run(controller.getMyPass.bind(controller), { byEvent: EVENT_UID });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    });

    it('does not accept a token issued for the same event id on the slug route', async () => {
      const { controller } = build({ registrations: { [JANE]: { ...registration, eventUid: EVENT_UID } } });
      const { next } = await run(controller.getApplePass.bind(controller), { byEvent: EVENT_UID, token: signWalletPassToken(JANE, SLUG) });
      expect(next.mock.calls[0][0]).toBeInstanceOf(ResourceNotFoundError);
    });
  });

  describe("the Google pass takes the event's look from its public page (#8049)", () => {
    const token = () => signWalletPassToken(JANE, SLUG);
    const cover = 'https://events.linuxfoundation.org/wp-content/uploads/cover.jpg';

    it('passes the banner and colour on', async () => {
      const { controller, passes, events } = build({
        event: async () => ({ slug: SLUG, name: 'Test Summit', cover_url: cover, menu_color: '#112d48' }),
      });
      await run(controller.getGooglePass.bind(controller), { token: token() });

      expect(events.getPublicEvent).toHaveBeenCalledWith(expect.anything(), SLUG, 3000);
      expect(passes.buildGoogleSaveUrl).toHaveBeenCalledWith(expect.anything(), { ...registration, look: { coverUrl: cover, color: '#112d48' } }, SLUG);
    });

    it('reads the page by the event id when the registration carries one, which the event service also serves it under', async () => {
      const { controller, events } = build({ registrations: { [JANE]: { ...registration, eventUid: 'evt_123' } } });
      await run(controller.getGooglePass.bind(controller), { token: signWalletPassToken(JANE, `${SLUG}:evt_123`), eventId: 'evt_123' });

      expect(events.getPublicEvent).toHaveBeenCalledWith(expect.anything(), 'evt_123', 3000);
    });

    it('says an event the website does not have has no look, which differs from not knowing', async () => {
      const { controller, passes } = build({ event: async () => ({ slug: SLUG, name: 'Test Summit' }) });
      await run(controller.getGooglePass.bind(controller), { token: token() });

      expect(passes.buildGoogleSaveUrl).toHaveBeenCalledWith(expect.anything(), { ...registration, look: {} }, SLUG);
    });

    it.each([
      ['the event has no public page', async () => null],
      [
        'the read fails',
        async () => {
          throw new Error('down');
        },
      ],
    ])('still gives the pass when %s', async (_case, event) => {
      const { controller, passes } = build({ event });
      const { next } = await run(controller.getGooglePass.bind(controller), { token: token() });

      expect(next).not.toHaveBeenCalled();
      expect(passes.buildGoogleSaveUrl).toHaveBeenCalledWith(expect.anything(), registration, SLUG);
    });
  });
});
