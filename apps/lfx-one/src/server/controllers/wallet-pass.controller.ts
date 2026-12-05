// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN, WALLET_PASS_EVENTS_FLAG, WALLET_PASS_FLAG } from '@lfx-one/shared/constants';
import { MyPassResponse, RegistrationLookup, WalletPassRegistration } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthenticationError, ResourceNotFoundError } from '../errors';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { getRegistrationLookup } from '../services/registration-lookup.service';
import { WalletPassService } from '../services/wallet-pass.service';
import { getRealEmail, getRealUsername, isImpersonating } from '../utils/auth-helper';
import { signWalletPassToken, verifyWalletPassToken } from '../utils/wallet-pass-token.util';

interface WalletPassFlags {
  isFlagEnabled(req: Request, flagKey: string, defaultValue?: boolean): Promise<boolean>;
  getJsonFlag<T>(req: Request, flagKey: string, defaultValue: T): Promise<T>;
}

/**
 * Wallet pass endpoints (#6561). Everything is keyed on the verified, non-impersonated session email, never a client value, and every miss (flag off,
 * event not in scope, not registered, bad token) is the same 404 so nothing leaks whose pass exists. Confirmation numbers, pass contents and
 * credentials are never logged.
 */
export class WalletPassController {
  public constructor(
    private readonly lookup: RegistrationLookup = getRegistrationLookup(),
    private readonly passes: WalletPassService = new WalletPassService(),
    private readonly flags: WalletPassFlags = LaunchDarklyServerService.getInstance()
  ) {}

  /** GET /api/events/:slug/my-pass */
  public async getMyPass(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_my_pass';
    const startTime = logger.startOperation(req, operation, {});

    try {
      const { email, slug } = await this.authorize(req, operation);
      const registration = await this.requireRegistration(req, slug, email, operation);

      const token = signWalletPassToken(email, slug);
      const body: MyPassResponse = {
        status: registration.status,
        confirmationNumber: registration.confirmationNumber,
        eventName: registration.eventName,
        startDate: registration.startDate,
        endDate: registration.endDate,
        venue: registration.venue,
        ticketName: registration.ticketName,
        passUrls: {
          apple: this.passes.isAppleConfigured() ? `/api/events/${slug}/my-pass/apple?token=${token}` : null,
          google: this.passes.isGoogleConfigured() ? `/api/events/${slug}/my-pass/google?token=${token}` : null,
        },
      };

      logger.success(req, operation, startTime, { has_apple: body.passUrls.apple !== null, has_google: body.passUrls.google !== null });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/events/:slug/my-pass/apple?token=... */
  public async getApplePass(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_my_pass_apple';
    const startTime = logger.startOperation(req, operation, {});

    try {
      const { email, slug } = await this.authorize(req, operation);
      if (!verifyWalletPassToken(req.query['token'], email, slug)) {
        throw new ResourceNotFoundError('Pass', slug, { operation, service: 'wallet_pass', path: req.path });
      }

      const registration = await this.requireRegistration(req, slug, email, operation);
      const pass = this.passes.buildApplePass(registration, slug);
      if (!pass) {
        throw new ResourceNotFoundError('Pass', slug, { operation, service: 'wallet_pass', path: req.path });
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
   * GET /api/events/:slug/my-pass/google?token=...
   * Creates the attendee's Google Wallet object on tap (not when the drawer opens), then redirects to the skinny Save to Google Wallet link.
   */
  public async getGooglePass(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_my_pass_google';
    const startTime = logger.startOperation(req, operation, {});

    try {
      const { email, slug } = await this.authorize(req, operation);
      if (!verifyWalletPassToken(req.query['token'], email, slug)) {
        throw new ResourceNotFoundError('Pass', slug, { operation, service: 'wallet_pass', path: req.path });
      }

      const registration = await this.requireRegistration(req, slug, email, operation);
      const saveUrl = await this.passes.buildGoogleSaveUrl(req, registration, slug);
      if (!saveUrl) {
        throw new ResourceNotFoundError('Pass', slug, { operation, service: 'wallet_pass', path: req.path });
      }

      logger.success(req, operation, startTime, {});
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.redirect(302, saveUrl);
    } catch (error) {
      next(error);
    }
  }

  private async authorize(req: Request, operation: string): Promise<{ email: string; slug: string }> {
    // The real session identity, not the impersonation target: a pass is a check-in credential, so staff impersonating someone cannot mint theirs.
    const email = getRealEmail(req);
    if (!email) {
      throw new AuthenticationError('User authentication required', { operation });
    }

    // While staff impersonate someone, an impersonated view must never show anyone's pass, and the flag is evaluated for the target.
    if (isImpersonating(req)) {
      throw new ResourceNotFoundError('Pass', undefined, { operation, service: 'wallet_pass', path: req.path });
    }

    const slug = (req.params['slug'] ?? '').toLowerCase();
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      throw new ResourceNotFoundError('Pass', undefined, { operation, service: 'wallet_pass', path: req.path });
    }

    const enabled = await this.flags.isFlagEnabled(req, WALLET_PASS_FLAG, false);
    const slugs = enabled ? await this.flags.getJsonFlag<unknown>(req, WALLET_PASS_EVENTS_FLAG, []) : [];
    if (!enabled || !Array.isArray(slugs) || !slugs.includes(slug)) {
      throw new ResourceNotFoundError('Pass', slug, { operation, service: 'wallet_pass', path: req.path });
    }

    return { email, slug };
  }

  private async requireRegistration(req: Request, slug: string, email: string, operation: string): Promise<WalletPassRegistration> {
    const registration = await this.lookup.findAcceptedRegistration(slug, email, { username: getRealUsername(req), req });
    if (!registration || registration.status !== 'Accepted') {
      throw new ResourceNotFoundError('Pass', slug, { operation, service: 'wallet_pass', path: req.path });
    }
    return registration;
  }
}
