// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { MktgOsEmbedController } from '../controllers/mktg-os-embed.controller';
import { mktgOsEmbedAccessRateLimiter, mktgOsEmbedTicketRateLimiter } from '../middleware/rate-limit.middleware';

const router = Router();
const controller = new MktgOsEmbedController();

router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

router.get('/access', mktgOsEmbedAccessRateLimiter, (req, res, next) => controller.access(req, res, next));
router.get('/ticket', mktgOsEmbedTicketRateLimiter, (req, res, next) => controller.ticket(req, res, next));
export default router;
