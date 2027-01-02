// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_PAYMENTS_MONTH_PATTERN,
  EVENT_REGISTER_DEFAULT_ERROR_MESSAGE,
  EVENT_REGISTER_ERROR_MESSAGES,
  EVENT_REGISTER_PASS_THROUGH_FIELDS,
} from '@lfx-one/shared/constants';
import { EventCheckoutRequest } from '@lfx-one/shared/interfaces';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError, InvalidRequestError, MicroserviceError, ResourceNotFoundError } from '../errors';
import { AccessCheckService } from '../services/access-check.service';
import { checkLfStaffMembership } from '../helpers/formation-team.helper';
import { logger } from '../services/logger.service';
import { StripePaymentsService } from '../services/stripe-payments.service';

/** Test-mode Stripe checkout and its reconciliation export (#7025). Every route answers 404 while `event-payments-stripe` is off. */
export class EventPaymentsController {
  public constructor(
    private readonly payments: StripePaymentsService = new StripePaymentsService(),
    private readonly accessCheck: AccessCheckService = new AccessCheckService()
  ) {}

  /** POST /api/events/:slug/checkout */
  public async createCheckout(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'create_event_checkout', {});
    try {
      const body = (req.body ?? {}) as EventCheckoutRequest;
      const result = await this.payments.createCheckoutSession(req, req.params['slug'] ?? '', {
        registrationTypeId: typeof body.registrationTypeId === 'string' ? body.registrationTypeId : '',
        registrationDraftId: typeof body.registrationDraftId === 'string' ? body.registrationDraftId : '',
        onBehalfOf: typeof body.onBehalfOf === 'string' ? body.onBehalfOf : undefined,
        admissionItemId: typeof body.admissionItemId === 'string' ? body.admissionItemId : '',
        formRevision: typeof body.formRevision === 'string' ? body.formRevision : '',
        answers: body.answers,
        contact: body.contact,
        attribution: body.attribution,
      });
      logger.success(req, 'create_event_checkout', startTime, { status: 'created' });
      res.status(201).json(result);
    } catch (error) {
      // The event service's refusal of the submission keeps its stable `code`, so the page can say what to fix. Its message and body are not
      // logged or passed on: they can quote what the person typed.
      const upstream = error instanceof MicroserviceError ? (error.errorBody as Record<string, unknown> | undefined) : undefined;
      // Any upstream answer with a body is handled here, coded or not, so the body never reaches the error handler's log.
      if (error instanceof MicroserviceError && error.errorBody !== undefined && error.statusCode >= 400 && error.statusCode < 600) {
        const code = typeof upstream?.['code'] === 'string' ? upstream['code'] : undefined;
        logger.warning(req, 'create_event_checkout', 'Checkout refused by the event service', { status: error.statusCode, code });
        const fields = Object.fromEntries(
          EVENT_REGISTER_PASS_THROUGH_FIELDS.filter((field) => typeof upstream?.[field] === 'string').map((field) => [field, upstream?.[field]])
        );
        if (error.statusCode === 429 && error.retryAfter) {
          res.setHeader('Retry-After', error.retryAfter);
        }
        res.status(error.statusCode).json({ error: EVENT_REGISTER_ERROR_MESSAGES[error.statusCode] ?? EVENT_REGISTER_DEFAULT_ERROR_MESSAGE, ...fields });
        return;
      }
      next(error);
    }
  }

  /** GET /api/events/:slug/checkout/:sessionId */
  public async getCheckoutStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_checkout_status', {});
    res.setHeader('Cache-Control', 'no-store');
    try {
      const result = await this.payments.getCheckoutStatus(req, String(req.params['slug'] ?? ''), String(req.params['sessionId'] ?? ''));
      logger.success(req, 'get_event_checkout_status', startTime, { status: result.status });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/events/payments/reconciliation?eventCode=&month=YYYY-MM. LF staff only for now.
   * TODO(#7006): switch the guard to the events team role once it exists.
   */
  public async getReconciliation(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_event_payments_reconciliation', {});
    try {
      if (!(await this.payments.isEnabled(req))) {
        throw new ResourceNotFoundError('Reconciliation');
      }
      if (!(await checkLfStaffMembership(this.accessCheck, req))) {
        throw new AuthorizationError('Events payments reconciliation is restricted to LF staff');
      }

      const eventCode = typeof req.query['eventCode'] === 'string' ? req.query['eventCode'] : '';
      const month = typeof req.query['month'] === 'string' ? req.query['month'] : '';
      if (!eventCode || !EVENT_PAYMENTS_MONTH_PATTERN.test(month)) {
        throw new InvalidRequestError('eventCode and month (YYYY-MM) are required', 'INVALID_RECONCILIATION_QUERY');
      }

      const result = await this.payments.getReconciliation(eventCode, month);
      logger.success(req, 'get_event_payments_reconciliation', startTime, { rows: result.rows.length });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }
}
