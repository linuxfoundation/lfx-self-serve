// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NextFunction, Request, Response } from 'express';

import { logger } from '../services/logger.service';
import { StripePaymentsService } from '../services/stripe-payments.service';

/**
 * `POST /webhooks/stripe`. The body is the raw bytes (`express.raw`), because the signature is computed over them. A bad signature is a 400;
 * a failure while recording a paid registration is a 502 or 503 so Stripe redelivers it. Nothing here logs a payment id, an email or a name.
 */
export class StripeWebhookController {
  public constructor(private readonly payments: StripePaymentsService = new StripePaymentsService()) {}

  public async handle(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'stripe_webhook', {});
    try {
      const signature = req.header('stripe-signature');
      const event = this.payments.verifyWebhook(req.body, signature);
      const outcome = await this.payments.handleWebhookEvent(req, event);
      logger.success(req, 'stripe_webhook', startTime, { outcome });
      res.status(200).json({ received: true, outcome });
    } catch (error) {
      next(error);
    }
  }
}
