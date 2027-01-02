// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Router } from 'express';

import { EventServiceRegistrationController } from '../controllers/event-service-registration.controller';
import { EventPaymentsController } from '../controllers/event-payments.controller';
import { EventsController } from '../controllers/events.controller';
import { MyCompanyCodesController } from '../controllers/my-company-codes.controller';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { orgCreateRateLimiter } from '../middleware/rate-limit.middleware';
import { WalletPassController } from '../controllers/wallet-pass.controller';

const router = Router();
const eventsController = new EventsController();
const walletPassController = new WalletPassController();
const registrationController = new EventServiceRegistrationController();
const myCompanyCodesController = new MyCompanyCodesController();
const eventPaymentsController = new EventPaymentsController();

router.get('/', (req, res, next) => eventsController.getMyEvents(req, res, next));
router.get('/recommended', (req, res, next) => eventsController.getRecommendedEvents(req, res, next));
router.get('/all', (req, res, next) => eventsController.getEvents(req, res, next));
router.get('/organizations', (req, res, next) => eventsController.getEventOrganizations(req, res, next));
router.get('/travel-fund-events', (req, res, next) => eventsController.getTravelFundEvents(req, res, next));
router.get('/countries', (req, res, next) => eventsController.getUpcomingCountries(req, res, next));
router.get('/visa-requests', (req, res, next) => eventsController.getVisaRequests(req, res, next));
router.get('/travel-fund-requests', (req, res, next) => eventsController.getTravelFundRequests(req, res, next));
router.get('/travel-fund-online-presence', (req, res, next) => eventsController.getTravelFundOnlinePresence(req, res, next));
router.get('/travel-fund-emails', (req, res, next) => eventsController.getTravelFundEmails(req, res, next));
router.post('/visa-applications', (req, res, next) => eventsController.submitVisaRequestApplication(req, res, next));
// The application is filed against the operator's Salesforce record while the GitHub account is the target's
// linked identity, so impersonated submissions are refused rather than mixing the two.
router.post('/travel-fund-applications', blockDuringImpersonation, (req, res, next) => eventsController.submitTravelFundApplication(req, res, next));
router.get('/search-organizations', (req, res, next) => eventsController.searchOrganizations(req, res, next));
router.get('/organizations-by-domain', (req, res, next) => eventsController.findOrganizationsByDomain(req, res, next));
// Adds a company to organization-service under the caller's identity, so an impersonated session can't add one for the target,
// and each user can add only a few an hour.
router.post('/create-organization', blockDuringImpersonation, orgCreateRateLimiter, (req, res, next) => eventsController.createOrganization(req, res, next));
// Company codes shared with the caller (#7814). The answer carries working codes, so an impersonated session gets none.
router.get(
  '/company-codes/mine',
  (req, res, next) => myCompanyCodesController.requireOffered(req, res, next),
  blockDuringImpersonation,
  (req, res, next) => myCompanyCodesController.list(req, res, next)
);
router.get('/certificate', (req, res, next) => eventsController.getCertificate(req, res, next));
router.get('/visa-letter', (req, res, next) => eventsController.getVisaLetter(req, res, next));
// The register page's event header (#8130): the public event page's own read, behind `event-registration`. It carries no person's data,
// so it is not blocked during impersonation.
router.get('/:slug/register/look', (req, res, next) => registrationController.getLook(req, res, next));
// Native registration through lfx-v2-event-service; the service enforces its own per-person rate limits and refuses impersonated sessions.
// The setup and status reads are blocked too (`blockDuringImpersonation` refuses every method): they carry the target's confirmation number, a check-in credential.
router.get('/:slug/register/setup', blockDuringImpersonation, (req, res, next) => registrationController.getSetup(req, res, next));
router.post('/:slug/register', blockDuringImpersonation, (req, res, next) => registrationController.register(req, res, next));
router.post('/:slug/register/on-behalf', blockDuringImpersonation, (req, res, next) => registrationController.registerOnBehalf(req, res, next));
router.post('/:slug/register/discount-check', blockDuringImpersonation, (req, res, next) => registrationController.checkDiscount(req, res, next));
router.get('/:slug/register/status/:registrationUid', blockDuringImpersonation, (req, res, next) => registrationController.getStatus(req, res, next));
router.delete('/:slug/register/:registrationUid', blockDuringImpersonation, (req, res, next) => registrationController.cancel(req, res, next));
// Stripe test-mode checkout (#7025), flag `event-payments-stripe`. Charging someone else's card on their behalf is not a thing under impersonation.
router.get('/payments/reconciliation', (req, res, next) => eventPaymentsController.getReconciliation(req, res, next));
router.post('/:slug/checkout', blockDuringImpersonation, (req, res, next) => eventPaymentsController.createCheckout(req, res, next));
router.get('/:slug/checkout/:sessionId', blockDuringImpersonation, (req, res, next) => eventPaymentsController.getCheckoutStatus(req, res, next));
// A registered event whose row has no usable slug is keyed by its event id alone.
router.get('/by-event/:eventId/my-pass', (req, res, next) => walletPassController.getMyPass(req, res, next));
router.get('/by-event/:eventId/my-pass/apple', (req, res, next) => walletPassController.getApplePass(req, res, next));
router.get('/by-event/:eventId/my-pass/google', (req, res, next) => walletPassController.getGooglePass(req, res, next));
router.get('/:slug/my-pass', (req, res, next) => walletPassController.getMyPass(req, res, next));
router.get('/:slug/my-pass/apple', (req, res, next) => walletPassController.getApplePass(req, res, next));
router.get('/:slug/my-pass/google', (req, res, next) => walletPassController.getGooglePass(req, res, next));

export default router;
