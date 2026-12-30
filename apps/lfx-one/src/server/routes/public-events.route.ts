// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { PublicEventController } from '../controllers/public-event.controller';

const router = Router();
const publicEventController = new PublicEventController();

// GET /public/api/events/:eventSlug - an open event's public content, for the public event page (#7936). No session needed.
router.get('/:eventSlug', (req, res, next) => publicEventController.getPublicEvent(req, res, next));

export default router;
