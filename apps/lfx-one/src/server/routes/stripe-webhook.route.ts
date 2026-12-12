// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { STRIPE_WEBHOOK_MAX_BODY_BYTES } from '@lfx-one/shared/constants';
import express, { Router } from 'express';

import { StripeWebhookController } from '../controllers/stripe-webhook.controller';

const router = Router();
const controller = new StripeWebhookController();

// Outside `/api`, so no JSON body parser runs first: the signature is checked over the exact bytes Stripe sent.
router.post('/', express.raw({ type: 'application/json', limit: STRIPE_WEBHOOK_MAX_BODY_BYTES }), (req, res, next) => controller.handle(req, res, next));

export default router;
