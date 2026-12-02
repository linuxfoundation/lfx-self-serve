// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { EventsController } from '../controllers/events.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { eventRegistrationRateLimiter } from '../middleware/rate-limit.middleware';

const router = Router();
const eventsController = new EventsController();

router.get('/', (req, res, next) => eventsController.getMyEvents(req, res, next));
router.get('/all', (req, res, next) => eventsController.getEvents(req, res, next));
router.get('/organizations', (req, res, next) => eventsController.getEventOrganizations(req, res, next));
router.get('/travel-fund-events', (req, res, next) => eventsController.getTravelFundEvents(req, res, next));
router.get('/countries', (req, res, next) => eventsController.getUpcomingCountries(req, res, next));
router.get('/visa-requests', (req, res, next) => eventsController.getVisaRequests(req, res, next));
router.get('/travel-fund-requests', (req, res, next) => eventsController.getTravelFundRequests(req, res, next));
router.post('/visa-applications', (req, res, next) => eventsController.submitVisaRequestApplication(req, res, next));
router.post('/travel-fund-applications', (req, res, next) => eventsController.submitTravelFundApplication(req, res, next));
router.get('/search-organizations', (req, res, next) => eventsController.searchOrganizations(req, res, next));
router.get('/certificate', (req, res, next) => eventsController.getCertificate(req, res, next));
router.get('/visa-letter', (req, res, next) => eventsController.getVisaLetter(req, res, next));
router.get('/:slug/register/setup', (req, res, next) => eventsController.getRegistrationSetup(req, res, next));
router.post('/:slug/register', blockDuringImpersonation, eventRegistrationRateLimiter, (req, res, next) => eventsController.registerForEvent(req, res, next));
export default router;
