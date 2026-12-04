// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ALLOWED_AVATAR_MIME_TYPES, MAX_AVATAR_SIZE_BYTES } from '@lfx-one/shared/constants';
import express, { NextFunction, Request, Response, Router } from 'express';

import { InsightsTokensController } from '../controllers/insights-tokens.controller';
import { OrgLensEmployerAffiliationController } from '../controllers/org-lens-employer-affiliation.controller';
import { ProfileController } from '../controllers/profile.controller';
import { MicroserviceError } from '../errors/microservice.error';
import { blockDuringImpersonation } from '../middleware/impersonation-readonly.middleware';
import { emailSendCodeTargetRateLimiter, emailSendCodeUserRateLimiter } from '../middleware/rate-limit.middleware';

const router = Router();

const profileController = new ProfileController();
const insightsTokensController = new InsightsTokensController();
const orgLensEmployerAffiliationController = new OrgLensEmployerAffiliationController();

/**
 * Converts the raw body parser's size-limit error (`entity.too.large`) into a 413 before it
 * reaches the global error handler, which only preserves the real statusCode for BaseApiError
 * instances and would otherwise flatten this into a generic 500.
 */
function handlePictureUploadParseError(err: unknown, req: Request, _res: Response, next: NextFunction): void {
  if (err && typeof err === 'object' && (err as { type?: string }).type === 'entity.too.large') {
    next(
      new MicroserviceError('Image exceeds the maximum upload size', 413, 'PAYLOAD_TOO_LARGE', {
        operation: 'upload_profile_picture',
        service: 'profile_controller',
        path: req.path,
      })
    );
    return;
  }
  next(err);
}

/**
 * Profile routes for authenticated users
 * All routes require authentication via auth middleware
 *
 * Write and Flow C (Auth0 Management API) routes are guarded by `blockDuringImpersonation`:
 * profile mutations act on the real user's account (via the impersonator's management token), so
 * they must be rejected while impersonating. Profile viewing during impersonation is read-only.
 *
 * Flow C has a root-level twin (`/passwordless/callback` in server.ts) that Auth0 actually
 * redirects to; social-link's callback lives only at `/social/callback` in server.ts, with no
 * twin in this router. Both are redirect-only handlers outside this router, so they carry the
 * same guarantee via an in-handler check in ProfileController (`blockCallbackDuringImpersonation`)
 * rather than this middleware.
 */

// Flow C: Profile auth routes for Auth0 Management API token
// GET /api/profile/auth/start - Initiate Flow C authorization
router.get('/auth/start', blockDuringImpersonation, (req, res, next) => profileController.startProfileAuth(req, res, next));

// GET /api/profile/auth/callback - Handle Auth0 callback
router.get('/auth/callback', blockDuringImpersonation, (req, res) => profileController.handleProfileAuthCallback(req, res));

// GET /api/profile/auth/status - Check if management token is available (blocked while impersonating:
// it would report the impersonator's Flow C token state, which is irrelevant to the read-only target view)
router.get('/auth/status', blockDuringImpersonation, (req, res) => profileController.getProfileAuthStatus(req, res));

// POST consumes an attempt-bound draft once; do not expose the real user's address while impersonating.
router.post('/auth/email-support-context', blockDuringImpersonation, (req, res) => profileController.consumeLinkedEmailSupportContext(req, res));

// GET /api/profile - Get current user's combined profile data
router.get('/', (req, res, next) => profileController.getCurrentUserProfile(req, res, next));

// PATCH /api/profile - Update user metadata via NATS (replaces separate user and details endpoints)
router.patch('/', blockDuringImpersonation, (req, res, next) => profileController.updateUserMetadata(req, res, next));

// POST /api/profile/picture-upload - Upload a profile picture to the object store and persist its
// URL to user_metadata.picture via NATS. Body is the raw image bytes (not multipart).
router.post(
  '/picture-upload',
  blockDuringImpersonation,
  express.raw({ type: [...ALLOWED_AVATAR_MIME_TYPES], limit: MAX_AVATAR_SIZE_BYTES }),
  handlePictureUploadParseError,
  (req: Request, res: Response, next: NextFunction) => profileController.uploadProfilePicture(req, res, next)
);

// DELETE /api/profile/picture - Remove the profile picture: clears user_metadata.picture and deletes the uploaded object.
router.delete('/picture', blockDuringImpersonation, (req, res, next) => profileController.deleteProfilePicture(req, res, next));

// Public-profile visibility (LFXV2-2629) — master IsPublic flag + section-level `visibility` preference

// GET /api/profile/visibility - Resolve the current user's public-profile visibility
router.get('/visibility', (req, res, next) => profileController.getVisibility(req, res, next));

// PATCH /api/profile/visibility - Update the current user's public-profile visibility
router.patch('/visibility', blockDuringImpersonation, (req, res, next) => profileController.updateVisibility(req, res, next));

// Email management routes (backed by auth-service via NATS)

// GET /api/profile/emails - Get current user's email management data
router.get('/emails', (req, res, next) => profileController.getUserEmails(req, res, next));

// PUT /api/profile/emails/:emailId/primary - Set email as primary; :emailId is the email address
router.put('/emails/:emailId/primary', blockDuringImpersonation, (req, res, next) => profileController.setPrimaryEmail(req, res, next));

// Meeting-invitation email preference routes (backed by meeting-service via NATS)

// GET /api/profile/emails/meeting-invite - Resolve the user's preferred meeting-invitation email.
// Blocked while impersonating: req.apiGatewayToken is session-scoped (the impersonator's), so the
// meeting-service /v1/me lookup would resolve the impersonator's preference, not the target's.
router.get('/emails/meeting-invite', blockDuringImpersonation, (req, res, next) => profileController.getMeetingInviteEmail(req, res, next));

// PUT /api/profile/emails/meeting-invite - Set the user's preferred meeting-invitation email
router.put('/emails/meeting-invite', blockDuringImpersonation, (req, res, next) => profileController.setMeetingInviteEmail(req, res, next));

// GET /api/profile/developer - Get current user's developer token information
router.get('/developer', (req, res, next) => profileController.getDeveloperTokenInfo(req, res, next));

// LFX Insights API tokens (IN-1233) — proxied to lfx-v2-pat-service; eligibility from the
// insights-public-api-token-access flag. Reads stay open while impersonating (metadata only — the list never carries a secret);
// create and revoke are blocked: a minted token is a live credential the impersonator would walk away
// with, and neither action carries the impersonator's identity upstream.

// GET /api/profile/insights-tokens/eligibility - Whether the caller may create tokens (access flag)
router.get('/insights-tokens/eligibility', (req, res, next) => insightsTokensController.getEligibility(req, res, next));

// GET /api/profile/insights-tokens - List the caller's Insights API tokens
router.get('/insights-tokens', (req, res, next) => insightsTokensController.listTokens(req, res, next));

// POST /api/profile/insights-tokens - Create a token (secret returned once)
router.post('/insights-tokens', blockDuringImpersonation, (req, res, next) => insightsTokensController.createToken(req, res, next));

// DELETE /api/profile/insights-tokens/:uid - Revoke one of the caller's tokens
router.delete('/insights-tokens/:uid', blockDuringImpersonation, (req, res, next) => insightsTokensController.revokeToken(req, res, next));

// Linux.com email alias routes (backed by auth-service + forwards-service via NATS)

// GET /api/profile/linux-email - Resolve the user's Linux.com alias state
router.get('/linux-email', (req, res, next) => profileController.getLinuxAlias(req, res, next));

// POST /api/profile/linux-email/claim - Claim an alias and set its forwarding target
router.post('/linux-email/claim', blockDuringImpersonation, (req, res, next) => profileController.claimLinuxAlias(req, res, next));

// PUT /api/profile/linux-email/forward - Update the forwarding target for a claimed alias
router.put('/linux-email/forward', blockDuringImpersonation, (req, res, next) => profileController.updateLinuxForward(req, res, next));

// POST /api/profile/reset-password - Send password reset email via LF Login service
router.post('/reset-password', blockDuringImpersonation, (req, res, next) => profileController.sendPasswordResetEmail(req, res, next));

// POST /api/profile/change-password - Change user's password
router.post('/change-password', blockDuringImpersonation, (req, res, next) => profileController.changePassword(req, res, next));

// POST /api/profile/identities/email/send-code - Send email verification code
router.post('/identities/email/send-code', blockDuringImpersonation, emailSendCodeUserRateLimiter, emailSendCodeTargetRateLimiter, (req, res, next) =>
  profileController.sendEmailVerification(req, res, next)
);

// POST /api/profile/identities/email/verify - Verify OTP and link email identity
router.post('/identities/email/verify', blockDuringImpersonation, (req, res, next) => profileController.verifyAndLinkEmail(req, res, next));

// GET /api/profile/project-affiliations - Get user's project affiliations from CDP
router.get('/project-affiliations', (req, res, next) => profileController.getProjectAffiliations(req, res, next));

// PATCH /api/profile/project-affiliations/:projectId - Update project affiliations
router.patch('/project-affiliations/:projectId', blockDuringImpersonation, (req, res, next) => profileController.patchProjectAffiliation(req, res, next));

// GET /api/profile/employer-affiliation - Current employer + whether it is an LF member (#4314)
router.get('/employer-affiliation', (req, res, next) => orgLensEmployerAffiliationController.getEmployerAffiliation(req, res, next));

// GET /api/profile/work-experiences - Get user's work experiences from CDP
router.get('/work-experiences', (req, res, next) => profileController.getWorkExperiences(req, res, next));

// PATCH /api/profile/work-experiences/:workExperienceId - Confirm a work experience
router.patch('/work-experiences/:workExperienceId', blockDuringImpersonation, (req, res, next) => profileController.confirmWorkExperience(req, res, next));

// DELETE /api/profile/work-experiences/:workExperienceId - Delete a work experience
router.delete('/work-experiences/:workExperienceId', blockDuringImpersonation, (req, res, next) => profileController.deleteWorkExperience(req, res, next));

// PUT /api/profile/work-experiences/:workExperienceId - Update a work experience
router.put('/work-experiences/:workExperienceId', blockDuringImpersonation, (req, res, next) => profileController.updateWorkExperience(req, res, next));

// POST /api/profile/work-experiences - Create a new work experience
router.post('/work-experiences', blockDuringImpersonation, (req, res, next) => profileController.createWorkExperience(req, res, next));

// GET /api/profile/identities/social/connect - Initiate social identity OAuth flow
router.get('/identities/social/connect', blockDuringImpersonation, (req, res) => profileController.startSocialConnect(req, res));

// GET /api/profile/identities - Get user's CDP identities
router.get('/identities', (req, res, next) => profileController.getIdentities(req, res, next));

// PATCH /api/profile/identities/:identityId - Reject an identity (mark as not me)
router.patch('/identities/:identityId', blockDuringImpersonation, (req, res, next) => profileController.rejectIdentity(req, res, next));

export default router;
