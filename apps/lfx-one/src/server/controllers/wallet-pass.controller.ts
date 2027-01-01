// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import { MyPassResponse, RegistrationLookup, WalletPassFlags, WalletPassRegistration } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthenticationError, ResourceNotFoundError } from '../errors';
import { logger } from '../services/logger.service';
import { PublicEventService } from '../services/public-event.service';
import { getRegistrationLookup } from '../services/registration-lookup.service';
import { WalletPassAvailability } from '../services/wallet-pass-availability.service';
import { WalletPassService } from '../services/wallet-pass.service';
import { getRealEmail, getRealUsername, isImpersonating } from '../utils/auth-helper';
import { usableEventUid } from '../utils/wallet-pass-event-uid.util';
import { signWalletPassToken, verifyWalletPassToken } from '../utils/wallet-pass-token.util';

/**
 * Wallet pass endpoints (#6561). Everything is keyed on the verified, non-impersonated session email, never a client value, and every miss (flag off,
 * event not in scope, not registered, bad token) is the same 404 so nothing leaks whose pass exists. Confirmation numbers, pass contents and
 * credentials are never logged.
 */
export class WalletPassController {
  private readonly availability: WalletPassAvailability;

  /**
   * `lookup` is for tests. Left out, the default is resolved on every request: this controller is constructed while the route modules load,
   * before `process.loadEnvFile()` runs, so resolving it here would freeze the lookup chosen from an environment that is not loaded yet.
   */
  public constructor(
    private readonly lookup?: RegistrationLookup,
    private readonly passes: WalletPassService = new WalletPassService(),
    flags?: WalletPassFlags,
    private readonly events: Pick<PublicEventService, 'getPublicEvent'> = new PublicEventService()
  ) {
    this.availability = new WalletPassAvailability(flags, () => this.resolveLookup());
  }

  /** GET /api/events/:slug/my-pass, or /api/events/by-event/:eventId/my-pass for an event whose row has no usable slug */
  public async getMyPass(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_my_pass';
    const startTime = logger.startOperation(req, operation, {});

    try {
      const { email, slug, eventUid } = await this.authorize(req, operation);
      const registration = await this.requireRegistration(req, slug, email, eventUid, operation);

      const token = signWalletPassToken(email, tokenSubject(slug, eventUid));
      // Keyed by slug when there is one (the row id rides along); otherwise by the event id alone.
      const base = slug ? `/api/events/${slug}/my-pass` : `/api/events/by-event/${encodeURIComponent(eventUid ?? '')}/my-pass`;
      const eventQuery = slug && eventUid ? `&eventId=${encodeURIComponent(eventUid)}` : '';
      const body: MyPassResponse = {
        status: registration.status,
        confirmationNumber: registration.confirmationNumber,
        eventName: registration.eventName,
        startDate: registration.startDate,
        endDate: registration.endDate,
        ...(registration.timezone ? { timezone: registration.timezone } : {}),
        venue: registration.venue ?? '',
        ticketName: registration.ticketName,
        passUrls: {
          apple: this.passes.isAppleConfigured() ? `${base}/apple?token=${token}${eventQuery}` : null,
          google: this.passes.isGoogleConfigured() ? `${base}/google?token=${token}${eventQuery}` : null,
        },
      };

      logger.success(req, operation, startTime, { has_apple: body.passUrls.apple !== null, has_google: body.passUrls.google !== null });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/events/:slug/my-pass/apple?token=... (or /api/events/by-event/:eventId/my-pass/apple?token=...) */
  public async getApplePass(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_my_pass_apple';
    const startTime = logger.startOperation(req, operation, {});

    try {
      const { email, slug, eventUid } = await this.authorize(req, operation);
      if (!verifyWalletPassToken(req.query['token'], email, tokenSubject(slug, eventUid))) {
        throw new ResourceNotFoundError('Pass', slug || eventUid, { operation, service: 'wallet_pass', path: req.path });
      }

      const registration = await this.requireRegistration(req, slug, email, eventUid, operation);
      const pass = this.passes.buildApplePass(registration, slug);
      if (!pass) {
        throw new ResourceNotFoundError('Pass', slug || eventUid, { operation, service: 'wallet_pass', path: req.path });
      }

      logger.success(req, operation, startTime, {});
      res.setHeader('Content-Type', 'application/vnd.apple.pkpass');
      res.setHeader('Content-Disposition', 'attachment; filename="event-pass.pkpass"');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Length', pass.length);
      res.send(pass);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/:slug/my-pass/google?token=... (or /api/events/by-event/:eventId/my-pass/google?token=...)
   * Creates the attendee's Google Wallet object on tap (not when the drawer opens), then returns the skinny Save to Google Wallet link as `{ url }`.
   * JSON rather than a redirect: the client calls it with XHR and navigates only on success, so a Google outage surfaces as an error the drawer
   * handles instead of raw 503 JSON replacing the app.
   */
  public async getGooglePass(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_my_pass_google';
    const startTime = logger.startOperation(req, operation, {});

    try {
      const { email, slug, eventUid } = await this.authorize(req, operation);
      if (!verifyWalletPassToken(req.query['token'], email, tokenSubject(slug, eventUid))) {
        throw new ResourceNotFoundError('Pass', slug || eventUid, { operation, service: 'wallet_pass', path: req.path });
      }

      const registration = await this.requireRegistration(req, slug, email, eventUid, operation);
      const saveUrl = await this.passes.buildGoogleSaveUrl(req, await this.withEventLook(req, registration, slug), slug);
      if (!saveUrl) {
        throw new ResourceNotFoundError('Pass', slug || eventUid, { operation, service: 'wallet_pass', path: req.path });
      }

      logger.success(req, operation, startTime, {});
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.json({ url: saveUrl });
    } catch (error) {
      next(error);
    }
  }

  /**
   * The registration with its event's banner and colour, from the event's public page (#8049). Only that read is used, so it alone chooses
   * where images come from. The pass is given without them when the page cannot be read.
   */
  private async withEventLook(req: Request, registration: WalletPassRegistration, slug: string): Promise<WalletPassRegistration> {
    try {
      const event = await this.events.getPublicEvent(req, registration.eventUid ?? slug);
      const look = { ...(event?.cover_url ? { coverUrl: event.cover_url } : {}), ...(event?.menu_color ? { color: event.menu_color } : {}) };
      return Object.keys(look).length > 0 ? { ...registration, look } : registration;
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      logger.warning(req, 'wallet_pass_event_look', "The event's look could not be read", { status: typeof status === 'number' ? status : null });
      return registration;
    }
  }

  private resolveLookup(): RegistrationLookup {
    return this.lookup ?? getRegistrationLookup();
  }

  private async authorize(req: Request, operation: string): Promise<{ email: string; slug: string; eventUid: string | undefined }> {
    // The real session identity, not the impersonation target: a pass is a check-in credential, so staff impersonating someone cannot mint theirs.
    const email = getRealEmail(req);
    if (!email) {
      throw new AuthenticationError('User authentication required', { operation });
    }

    // While staff impersonate someone, an impersonated view must never show anyone's pass, and the flag is evaluated for the target.
    if (isImpersonating(req)) {
      throw new ResourceNotFoundError('Pass', undefined, { operation, service: 'wallet_pass', path: req.path });
    }

    // Two route families: `/:slug/...` (the row id may ride along as ?eventId=) and `/by-event/:eventId/...` for an event whose row has no usable
    // slug, where the event id is the only key and `slug` stays ''.
    const byEvent = req.params['eventId'] !== undefined;
    const slug = byEvent ? '' : (req.params['slug'] ?? '').toLowerCase();
    if (!byEvent && !SHARE_KIT_SLUG_PATTERN.test(slug)) {
      throw new ResourceNotFoundError('Pass', undefined, { operation, service: 'wallet_pass', path: req.path });
    }

    // The `EVENT_ID` of the person's registration row, sent by the client. The event service answers only with the caller's own registration, so a
    // tampered id can at most miss. On the slug route an id it does not key on (`gatewaze_`, malformed) is dropped and the lookup falls back to the config entry; on the by-event route it is a 404.
    const eventUid = usableEventUid(byEvent ? req.params['eventId'] : req.query['eventId']) ?? undefined;
    if (byEvent && !eventUid) {
      throw new ResourceNotFoundError('Pass', undefined, { operation, service: 'wallet_pass', path: req.path });
    }

    if (!(await this.availability.isAvailable(req, slug || undefined, eventUid))) {
      throw new ResourceNotFoundError('Pass', slug || eventUid, { operation, service: 'wallet_pass', path: req.path });
    }

    return { email, slug, eventUid };
  }

  private async requireRegistration(
    req: Request,
    slug: string,
    email: string,
    eventUid: string | undefined,
    operation: string
  ): Promise<WalletPassRegistration> {
    const registration = await this.resolveLookup().findAcceptedRegistration(slug, email, {
      username: getRealUsername(req),
      req,
      ...(eventUid ? { eventUid } : {}),
    });
    if (!registration || registration.status !== 'Accepted') {
      throw new ResourceNotFoundError('Pass', slug || eventUid, { operation, service: 'wallet_pass', path: req.path });
    }
    // Keyed by event id alone, the pass identity must be that event id: a source that read the registration some other way (dev) has none.
    if (!slug && registration.eventUid !== eventUid) {
      throw new ResourceNotFoundError('Pass', eventUid, { operation, service: 'wallet_pass', path: req.path });
    }
    return registration;
  }
}

/** What the pass token is bound to: the slug, and the registration row's event id when there is one, so a URL cannot be replayed for another event id. */
function tokenSubject(slug: string, eventUid: string | undefined): string {
  if (!slug) {
    return `:${eventUid ?? ''}`;
  }
  return eventUid ? `${slug}:${eventUid}` : slug;
}
