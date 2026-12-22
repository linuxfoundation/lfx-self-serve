// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_REGISTER_CANCEL_REFUSAL_CODES,
  EVENT_REGISTER_DEFAULT_ERROR_MESSAGE,
  EVENT_REGISTER_DISCOUNT_CODE_MAX_LENGTH,
  EVENT_REGISTER_ERROR_MESSAGES,
  EVENT_REGISTER_IDEMPOTENCY_KEY_PATTERN,
  EVENT_REGISTER_PASS_THROUGH_FIELDS,
  EVENT_REGISTRATION_DISCOUNTS_FLAG,
  EVENT_REGISTRATION_FLAG,
  EVENT_REGISTER_REGISTRATION_UID_PATTERN,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import {
  EventRegisterDiscountCheckRequest,
  EventRegisterPageState,
  EventRegisterSubmitRequest,
  EventServiceRegistrationStatus,
} from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthenticationError, MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { EventServiceRegistrationService } from '../services/event-service-registration.service';
import { isImpersonating } from '../utils/auth-helper';

/**
 * Native registration endpoints of the register page. Thin: validate the shape, forward to the event service with the user's token, and hand
 * the service's own error code back so the page can follow `next_action`. Answers, contact details and the confirmation number are never logged.
 */
export class EventServiceRegistrationController {
  private readonly service = new EventServiceRegistrationService();

  public constructor(private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance()) {}

  /** GET /api/events/:slug/register/setup */
  public async getSetup(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'event_register_setup', {});
    this.noStore(res);
    try {
      const slug = this.slug(req, 'event_register_setup');
      if (!(await this.isOffered(req))) {
        // Same enforcement as the deep link: without the `event-registration` user flag the page is not offered, and it says so instead of failing.
        res.json(this.forViewer(req, { kind: 'unavailable' }));
        logger.success(req, 'event_register_setup', startTime, {});
        return;
      }
      const state = await this.service.getPageState(req, slug);
      const withDiscounts = state.kind === 'form' ? { ...state, discountCodes: await this.areDiscountsOffered(req) } : state;
      res.json(this.forViewer(req, withDiscounts));
      logger.success(req, 'event_register_setup', startTime, {});
    } catch (error) {
      this.fail(req, res, next, error, 'event_register_setup', startTime);
    }
  }

  /** POST /api/events/:slug/register (header Idempotency-Key: one per attempt, reused on retry) */
  public async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'event_register_submit', {});
    this.noStore(res);
    try {
      const slug = this.slug(req, 'event_register_submit');
      await this.requireOffered(req, 'event_register_submit');
      const key = req.header('Idempotency-Key') ?? '';
      if (!EVENT_REGISTER_IDEMPOTENCY_KEY_PATTERN.test(key)) {
        throw ServiceValidationError.forField('Idempotency-Key', 'A valid Idempotency-Key header is required', { operation: 'event_register_submit' });
      }
      const body = (req.body ?? {}) as Partial<EventRegisterSubmitRequest>;
      if (!body.registrationTypeId || !body.admissionItemId || !body.formRevision || !Array.isArray(body.answers)) {
        throw ServiceValidationError.forField('body', 'registrationTypeId, admissionItemId, formRevision and answers are required', {
          operation: 'event_register_submit',
        });
      }
      // The code is forwarded only for a person with the discounts flag: hiding the box in the page is not the enforcement (#6555).
      const { discountCode: submittedCode, ...rest } = body as EventRegisterSubmitRequest;
      const discountCode = submittedCode && (await this.areDiscountsOffered(req)) ? this.discountCode(submittedCode, 'event_register_submit') : undefined;
      const status = await this.service.register(req, slug, key, { ...rest, ...(discountCode ? { discountCode } : {}) });
      res.status(status.status === 'confirmed' ? 200 : 202).json(status);
      logger.success(req, 'event_register_submit', startTime, { status: status.status, has_discount_code: !!discountCode });
    } catch (error) {
      this.fail(req, res, next, error, 'event_register_submit', startTime);
    }
  }

  /** POST /api/events/:slug/register/discount-check. The code is in the body and is never logged. */
  public async checkDiscount(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'event_register_discount_check', {});
    this.noStore(res);
    try {
      const slug = this.slug(req, 'event_register_discount_check');
      await this.requireOffered(req, 'event_register_discount_check');
      // A person without the flag gets the same answer as an event with discounts off, and the event service is not asked.
      if (!(await this.areDiscountsOffered(req))) {
        throw new ResourceNotFoundError('Discount code', undefined, { operation: 'event_register_discount_check', service: 'event_registration' });
      }
      const body = (req.body ?? {}) as Partial<EventRegisterDiscountCheckRequest>;
      if (!body.registrationTypeId || !body.admissionItemId || !body.discountCode) {
        throw ServiceValidationError.forField('body', 'registrationTypeId, admissionItemId and discountCode are required', {
          operation: 'event_register_discount_check',
        });
      }
      const result = await this.service.checkDiscount(req, slug, {
        registrationTypeId: body.registrationTypeId,
        admissionItemId: body.admissionItemId,
        discountCode: this.discountCode(body.discountCode, 'event_register_discount_check'),
      });
      res.json(result);
      logger.success(req, 'event_register_discount_check', startTime, { valid: result.valid, route: result.route });
    } catch (error) {
      this.fail(req, res, next, error, 'event_register_discount_check', startTime);
    }
  }

  /** GET /api/events/:slug/register/status/:registrationUid */
  public async getStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'event_register_status', {});
    this.noStore(res);
    try {
      // Not gated on the flag: the event service answers the owner of that registration only, and a flag read that fails mid-poll must not stop a
      // registration that already went through from being confirmed.
      const uid = String(req.params['registrationUid'] ?? '');
      if (!EVENT_REGISTER_REGISTRATION_UID_PATTERN.test(uid)) {
        throw ServiceValidationError.forField('registrationUid', 'Invalid registration id', { operation: 'event_register_status' });
      }
      const status = this.forViewer(req, await this.service.getStatus(req, uid));
      res.json(status);
      logger.success(req, 'event_register_status', startTime, { status: status.status });
    } catch (error) {
      this.fail(req, res, next, error, 'event_register_status', startTime);
    }
  }

  /** DELETE /api/events/:slug/register/:registrationUid */
  public async cancel(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'event_register_cancel', {});
    this.noStore(res);
    let slug = '';
    try {
      slug = this.slug(req, 'event_register_cancel');
      await this.requireOffered(req, 'event_register_cancel');
      const uid = String(req.params['registrationUid'] ?? '');
      if (!EVENT_REGISTER_REGISTRATION_UID_PATTERN.test(uid)) {
        throw ServiceValidationError.forField('registrationUid', 'Invalid registration id', { operation: 'event_register_cancel' });
      }
      const status = this.forViewer(req, await this.service.cancel(req, uid));
      res.status(status.status === 'cancelled' ? 200 : 202).json(status);
      logger.success(req, 'event_register_cancel', startTime, { status: status.status });
    } catch (error) {
      this.fail(req, res, next, error, 'event_register_cancel', startTime, await this.refusalLink(req, slug, error));
    }
  }

  /**
   * A refused cancellation sends the person to the event site. The service sends its `fallback_url` with `cancel_in_cvent` only, and only when the
   * event has one; without it, the event's own page from the warehouse stands in for both permanent refusals (`cancel_in_cvent`, `not_cancellable`).
   * Any other 409 (`edit_in_progress`) is worth retrying here, so it gets no link. The page keeps https links only.
   */
  private async refusalLink(req: Request, slug: string, error: unknown): Promise<Record<string, unknown>> {
    if (
      !slug ||
      !(error instanceof MicroserviceError) ||
      error.statusCode !== 409 ||
      !EVENT_REGISTER_CANCEL_REFUSAL_CODES.includes(String(error.errorBody?.code ?? '')) ||
      typeof error.errorBody?.fallback_url === 'string'
    ) {
      return {};
    }
    const url = await this.service.eventSiteUrl(req, slug);
    return url ? { fallback_url: url } : {};
  }

  /**
   * Backstop behind `blockDuringImpersonation` on the routes: a confirmation number is a check-in credential, so an impersonated response never carries
   * one (nor the QR data the page derives from it), even if a route were ever left unguarded.
   */
  private forViewer(req: Request, body: EventRegisterPageState): EventRegisterPageState;
  private forViewer(req: Request, body: EventServiceRegistrationStatus): EventServiceRegistrationStatus;
  private forViewer(req: Request, body: EventRegisterPageState | EventServiceRegistrationStatus): EventRegisterPageState | EventServiceRegistrationStatus {
    if (!isImpersonating(req)) {
      return body;
    }
    if ('kind' in body) {
      return body.kind === 'registered' ? { ...body, confirmationNumber: '', canCancel: false } : body;
    }
    const redacted = { ...body };
    delete redacted.confirmation_number;
    return redacted;
  }

  /** The `event-registration` user flag, evaluated for the caller at the API boundary too, so the deep link is not the only place it is enforced. Fails closed. */
  private async isOffered(req: Request): Promise<boolean> {
    return this.flags.isFlagEnabled(req, EVENT_REGISTRATION_FLAG, false);
  }

  private async requireOffered(req: Request, operation: string): Promise<void> {
    if (!(await this.isOffered(req))) {
      throw new ResourceNotFoundError('Registration', undefined, { operation, service: 'event_registration' });
    }
  }

  /** The `event-registration-discounts` user flag. Fails closed. */
  private async areDiscountsOffered(req: Request): Promise<boolean> {
    return this.flags.isFlagEnabled(req, EVENT_REGISTRATION_DISCOUNTS_FLAG, false);
  }

  /** The refusal names the field only, never the code. */
  private discountCode(value: unknown, operation: string): string {
    const code = typeof value === 'string' ? value.trim() : '';
    if (!code || code.length > EVENT_REGISTER_DISCOUNT_CODE_MAX_LENGTH) {
      throw ServiceValidationError.forField('discountCode', 'A valid discount code is required', { operation });
    }
    return code;
  }

  /** The proxy drops the service's Cache-Control: no-store; these bodies carry prefill or a check-in credential. */
  private noStore(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
  }

  private slug(req: Request, operation: string): string {
    if (!req.oidc?.user?.['sub'] && !req.bearerToken) {
      throw new AuthenticationError('User authentication required', { operation });
    }
    const slug = String(req.params['slug'] ?? '').toLowerCase();
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      throw ServiceValidationError.forField('slug', 'Invalid event slug', { operation });
    }
    return slug;
  }

  /** Event-service errors keep their stable `code` (and `reason`, `next_action`, `fallback_url`) so the page never parses a message. */
  private fail(
    req: Request,
    res: Response,
    next: NextFunction,
    error: unknown,
    operation: string,
    startTime: number,
    extra: Record<string, unknown> = {}
  ): void {
    if (error instanceof MicroserviceError && error.statusCode >= 400 && error.statusCode < 600) {
      logger.error(req, operation, startTime, error, { status: error.statusCode });
      const body: Record<string, unknown> = {};
      const upstream = (error.errorBody ?? {}) as Record<string, unknown>;
      for (const field of EVENT_REGISTER_PASS_THROUGH_FIELDS) {
        if (typeof upstream[field] === 'string') {
          body[field] = upstream[field];
        }
      }
      if (error.statusCode === 429 && error.retryAfter) {
        res.setHeader('Retry-After', error.retryAfter);
      }
      res.status(error.statusCode).json({ error: this.safeMessage(error.statusCode), ...extra, ...body });
      return;
    }
    next(error);
  }

  private safeMessage(status: number): string {
    return EVENT_REGISTER_ERROR_MESSAGES[status] ?? EVENT_REGISTER_DEFAULT_ERROR_MESSAGE;
  }
}
