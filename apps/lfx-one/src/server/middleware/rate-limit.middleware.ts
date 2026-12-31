// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ORG_SEARCH_CDP_PARTIAL_PARAM,
  ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_MAX,
  ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_WINDOW_MS,
  ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY,
  COMMITTEE_INVITE_ACCOUNT_RECONCILE_RATE_LIMIT_MAX,
  COMMITTEE_INVITE_ACCOUNT_RECONCILE_RATE_LIMIT_WINDOW_MS,
  COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_MAX,
  COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_WINDOW_MS,
  MEMBER_NAME_LOOKUP_RATE_LIMIT_MAX,
  MEMBER_NAME_LOOKUP_RATE_LIMIT_WINDOW_MS,
  ORG_SEARCH_CREATE_ORG_RATE_LIMIT_MAX,
  ORG_SEARCH_CREATE_ORG_RATE_LIMIT_WINDOW_MS,
  EMAIL_SEND_CODE_RATE_LIMIT_WINDOW_MS,
  EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX,
  EMAIL_SEND_CODE_USER_RATE_LIMIT_MAX,
  IMPERSONATION_SEARCH_RATE_LIMIT_MAX,
  IMPERSONATION_SEARCH_RATE_LIMIT_WINDOW_MS,
  MARKETING_OS_RATE_LIMIT_WINDOW_MS,
  MARKETING_OS_READ_RATE_LIMIT_MAX,
  MARKETING_OS_WRITE_RATE_LIMIT_MAX,
  MEETING_EXPORT_RATE_LIMIT_MAX,
  MEETING_INVITE_RESEND_RATE_LIMIT_MAX,
  MEETING_MESSAGE_RATE_LIMIT_MAX,
  MEETING_MESSAGE_RATE_LIMIT_WINDOW_MS,
  MEETING_MESSAGE_TEST_RATE_LIMIT_MAX,
  NEWSLETTER_GUEST_RATE_LIMIT_MAX,
  NEWSLETTER_GUEST_RATE_LIMIT_WINDOW_MS,
  NEWSLETTER_INVITE_COUNTED_LOCALS_KEY,
  NEWSLETTER_INVITE_RATE_LIMIT_MAX,
  NEWSLETTER_INVITE_RATE_LIMIT_WINDOW_MS,
  NEWSLETTER_TEST_SEND_RATE_LIMIT_MAX,
  NEWSLETTER_TEST_SEND_RATE_LIMIT_WINDOW_MS,
  SELF_RESEND_INVITE_RATE_LIMIT_MAX,
  SELF_RESEND_INVITE_RATE_LIMIT_WINDOW_MS,
  VOTE_LINK_RATE_LIMIT_MAX,
  VOTE_LINK_RATE_LIMIT_WINDOW_MS,
  PUBLIC_EVENT_READ_PATTERN,
  SHARE_KIT_PUBLIC_READ_PATTERN,
  VOTE_LINK_RATE_LIMITED_REQUESTS,
} from '@lfx-one/shared/constants';
import { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

/**
 * App-wide rate limiter for API routes.
 *
 * Applied globally in server.ts to all /api/* routes
 * so that every current and future route is automatically protected.
 *
 * A rejection answers 429 in this app's own `{ error, code }` envelope (`BaseApiError.toResponse`),
 * not express-rate-limit's plain-text default. That is what lets a client tell it apart from a
 * proxy's answer: the campaign write levers (`classifyCampaignWriteFailure`) read a 4xx WITHOUT the
 * envelope as "may have applied — verify in the platform", whereas a throttled write never reached
 * a handler, so it is a definite refusal and safe to retry.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 500, // limit each IP to 500 requests per window
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  statusCode: 429,
  // An object is sent as JSON.
  message: { error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' },
});

// The server render's own reads. With `trust proxy` set, a request through the ingress carries the client's address instead.
function isLoopback(ip: string | undefined): boolean {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

/**
 * Rate limiter for public API routes (unauthenticated access).
 *
 * Applied to /public/api/* routes which don't require authentication,
 * so a stricter limit is needed to prevent abuse.
 *
 * Skips the vote-link routes (#5964): `voteLinkRateLimiter` meters those instead, so a shared office
 * voting by link does not exhaust this budget. `req.path` is mount-relative here (`app.use('/public/api/', …)`).
 *
 * Also skips the share kit read (`GET /events/:eventSlug/share-kit`): the page's SSR fetch arrives over loopback, so
 * every visitor would share one 127.0.0.1 budget and a busy launch would render the kit unavailable for everyone.
 * The read is an in-memory lookup of repo-owned content.
 *
 * Skips the public event read (`GET /events/:eventSlug`, #7936) for the same reason, but only over loopback: it calls the event
 * service, so callers from outside keep the limit.
 */
export const publicApiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 100, // limit each IP to 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) =>
    VOTE_LINK_RATE_LIMITED_REQUESTS.some((request) => request === `${req.method} ${req.path}`) ||
    ((req.method === 'GET' || req.method === 'HEAD') &&
      (SHARE_KIT_PUBLIC_READ_PATTERN.test(req.path) || (PUBLIC_EVENT_READ_PATTERN.test(req.path) && isLoopback(req.ip)))),
});

/**
 * Rate limiter for login-free vote-link voting (#5964).
 *
 * Applied per-route in `public-votes.route.ts` to `POST /public/api/votes/link-ballot` and
 * `POST|PUT /public/api/votes/link-responses`, which `publicApiRateLimiter` skips. Each voter makes
 * about three of these calls, and a board voting from one office shares a NAT IP, so the public API
 * limiter's 100/min would throttle about 30 voters. Keyed on the default (/56-masked) IP key: the
 * vote link token is the only credential, and this cap still bounds token guessing.
 *
 * The counter lives in the default in-process MemoryStore — per pod, not cluster-wide, like
 * `voteWriteRateLimiter` — so the effective production ceiling is `limit × pods`.
 */
export const voteLinkRateLimiter = rateLimit({
  windowMs: VOTE_LINK_RATE_LIMIT_WINDOW_MS,
  max: VOTE_LINK_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' },
});

/**
 * Rate limiter for AI generation endpoints.
 *
 * Applied per-route to `POST /api/meetings/generate-agenda`. That call fans out to the LiteLLM
 * proxy and is far more expensive than a normal proxy read, while the global `apiRateLimiter`
 * (500/min) is nowhere near tight enough to bound it. Keyed on the authenticated user where
 * available so one user on a shared egress IP can't exhaust the budget for everyone behind it;
 * anonymous callers fall back to a /56-masked IP key.
 *
 * Not yet applied to the other LiteLLM callers (newsletter generation, weekly-brief action-item
 * extraction) — those are reached from different modules and are only bounded by the global limiter.
 *
 * The counter lives in the default in-process MemoryStore — per pod, not cluster-wide:
 * `ecosystem.config.js` runs a single PM2 instance per pod, but the Helm chart deploys
 * `replicaCount: 3` (100% surge ⇒ up to 6 pods mid-rollout), so the effective production ceiling
 * is `limit × pods` (~30/min today, ~60 during a surge). A shared store would be needed for an
 * exact cluster-wide cap.
 */
export const aiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 10, // limit each user (or IP, when anonymous) to 10 AI generations per window
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for past meeting transcript and summary exports.
 *
 * Applied per-route to `GET /api/past-meetings/:uid/{transcript,summary}/export/:format`. Each call lays out the
 * whole PDF or DOCX synchronously on the event loop, so one user looping on a long transcript would slow every
 * request on the pod. Keyed on the authenticated user, with the /56-masked IP key as the anonymous fallback.
 * Per-pod MemoryStore like the limiters above, so the effective ceiling is `limit × pods`.
 */
export const meetingExportRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: MEETING_EXPORT_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many downloads. Please wait a moment and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for vote write endpoints (GH-2729 review m-10).
 *
 * Applied per-route to `POST /api/votes` (create), `PUT /api/votes/:uid/enable`, and
 * `POST /api/votes/:uid/reminders` (#3769 — each send emails every selected voter, and this cap is
 * the only guard against repeat sends). A vote open
 * fans out to as many as 22 upstream calls while convergence lags (1 POST, then on the enable
 * route up to 21 PUTs on the 600 ms grid under the 13 s deadline — see VoteService's budget
 * constants), so the global 500/min/IP `apiRateLimiter` would still allow ~22 such actions per
 * minute; 10/min per user is far above human admin pacing. Keyed on the authenticated user —
 * these routes are auth-gated, so the `sub` key is effectively always present — with the
 * /56-masked IP key as the anonymous fallback. `POST /api/votes/responses` is deliberately not throttled here: a room of voters
 * can share a NAT IP.
 *
 * The counter lives in the default in-process MemoryStore — per pod, not cluster-wide:
 * `ecosystem.config.js` runs a single PM2 instance per pod, but the Helm chart deploys
 * `replicaCount: 3` (100% surge ⇒ up to 6 pods mid-rollout), so the effective production ceiling
 * is ~30 writes/min per user (~60 during a surge). That relaxed-but-bounded ceiling still serves
 * the limiter's purpose — capping upstream fan-out amplification; a shared store would only be
 * needed if the per-user cap ever had to hold exactly across replicas.
 */
export const voteWriteRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 10, // limit each user to 10 vote writes per window
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for the batched closed-vote outcomes read (#6221).
 *
 * Applied per-route to `GET /api/votes/outcomes`. One request carries up to `VOTE_LIST_OUTCOMES_MAX` ids and each id costs
 * about three upstream calls (vote read, voter-response lookup, results read) plus one batched access check, so the global
 * 500/min/IP `apiRateLimiter` would still allow about 75,000 upstream calls per minute from one session. A server-paged list
 * needs one request per page, the Me lens one per `VOTE_LIST_OUTCOMES_MAX` closed votes and the next-step banner one more, so
 * 30/min per user is far above human paging. Keyed on the authenticated user with the /56-masked IP as the fallback. Per-pod
 * MemoryStore, like `voteWriteRateLimiter`.
 */
export const voteOutcomesRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 30, // limit each user to 30 outcome batches per window
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for survey follow-up writes (#4340).
 *
 * Applied per-route to `POST /api/surveys/:uid/reminders` and `POST /api/surveys/:uid/resync`.
 * Each call emails survey recipients, and this cap is the only guard against repeat sends.
 * Same shape and per-pod caveat as `voteWriteRateLimiter`.
 */
export const surveyWriteRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 10, // limit each user to 10 survey writes per window
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for adding a company from the visa letter and travel fund Company field (#7177).
 *
 * Applied per-route to `POST /api/events/create-organization`, which creates a record in
 * organization-service's shared company data under the caller's identity. Keyed on the
 * authenticated user, with the /56-masked IP key as the anonymous fallback. Per-pod MemoryStore
 * like the limiters above, so the effective ceiling is `limit × pods`.
 */
export const orgCreateRateLimiter = rateLimit({
  windowMs: ORG_SEARCH_CREATE_ORG_RATE_LIMIT_WINDOW_MS,
  max: ORG_SEARCH_CREATE_ORG_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: "You've added the maximum number of companies for now. Try again later.", code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for newsletter coworker invites (#3483).
 *
 * Applied per-route to `POST /api/newsletters/foundations/:foundationUid/invites`, which sends a
 * Linux Foundation-branded email to an address the caller types. Keyed on the authenticated user,
 * with the /56-masked IP key as the anonymous fallback. Per-pod MemoryStore like the limiters
 * above, so the effective ceiling is `limit × pods` — still far below abuse volumes.
 */
export const newsletterInviteRateLimiter = rateLimit({
  windowMs: NEWSLETTER_INVITE_RATE_LIMIT_WINDOW_MS,
  max: NEWSLETTER_INVITE_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: "You've sent the maximum number of invites for today. Try again tomorrow.", code: 'RATE_LIMITED' },
  // Typos and personal mailboxes are free; sent invites and every other refusal (a non-member domain,
  // a foundation the sender is not on) spend the budget, so the member-domain check is not an
  // unmetered oracle. The controller marks those refusals on `res.locals`.
  skipFailedRequests: true,
  requestWasSuccessful: (_req, res) => res.statusCode < 400 || res.locals[NEWSLETTER_INVITE_COUNTED_LOCALS_KEY] === true,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for newsletter test sends (#4358 F1).
 *
 * Applied per-route to `POST /api/projects/:projectUid/newsletters/test-send`, which emails a full
 * newsletter from the LF sending domain. The controller only allows the caller's own address; this
 * caps how often. Keyed on the authenticated user, with the /56-masked IP key as the anonymous
 * fallback. Per-pod MemoryStore like the limiters above. Every attempt counts, including failed
 * ones: a refund on failure would also refund a client that drops the connection while the email
 * is still sent, and a bad payload is already caught by the form.
 */
export const newsletterTestSendRateLimiter = rateLimit({
  windowMs: NEWSLETTER_TEST_SEND_RATE_LIMIT_WINDOW_MS,
  max: NEWSLETTER_TEST_SEND_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: "You've sent the maximum number of test emails for now. Try again later.", code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for a registrant resending their own meeting invitation.
 *
 * Applied per-route to `POST /api/meetings/:uid/registrants/self/resend`, which makes the meeting service
 * email the caller's own invitation again on every call, and mints an M2M token plus runs a registrant
 * lookup first. Keyed on the authenticated user, with the /56-masked IP key as the anonymous fallback.
 * Per-pod MemoryStore like the limiters above, so the effective ceiling is `limit × pods`. A failed
 * request does not spend budget, so a user whose resend errored can retry.
 */
export const selfResendInviteRateLimiter = rateLimit({
  windowMs: SELF_RESEND_INVITE_RATE_LIMIT_WINDOW_MS,
  max: SELF_RESEND_INVITE_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'You have resent your invitation too many times. Please try again later.', code: 'RATE_LIMITED' },
  skipFailedRequests: true,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/** Per-user, per-meeting limiter key: the authenticated `sub` (else the /56-masked IP) plus the meeting UID. */
function userMeetingKey(req: Request): string {
  return `${req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? '')}:${req.params['uid'] ?? ''}`;
}

/**
 * Rate limiter for organizer messages to meeting guests (#6840).
 *
 * Applied per-route to `POST /api/meetings/:uid/messages`; each call can email every guest of a
 * meeting. Keyed on the authenticated user and the meeting, so an organizer of several meetings
 * has a budget per meeting. Test sends (`test: true`, one copy to the organizer) are skipped here
 * and metered by `meetingMessageTestRateLimiter`. Every attempt counts, including failed ones: a
 * refund on failure would also refund a client that drops the connection while emails still go
 * out. Per-pod MemoryStore like the limiters above, so the effective ceiling is `limit × pods`.
 */
export const meetingMessageRateLimiter = rateLimit({
  windowMs: MEETING_MESSAGE_RATE_LIMIT_WINDOW_MS,
  max: MEETING_MESSAGE_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: "You've sent the maximum number of messages for this meeting for now. Try again later.", code: 'RATE_LIMITED' },
  skip: (req) => req.body?.test === true,
  keyGenerator: userMeetingKey,
});

/**
 * Rate limiter for test sends of an organizer message (#6840): `POST /api/meetings/:uid/messages`
 * with `test: true`, which emails only the caller's own address. More generous than
 * `meetingMessageRateLimiter` and keyed on the user across meetings. Per-pod MemoryStore.
 */
export const meetingMessageTestRateLimiter = rateLimit({
  windowMs: MEETING_MESSAGE_RATE_LIMIT_WINDOW_MS,
  max: MEETING_MESSAGE_TEST_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: "You've sent the maximum number of test emails for now. Try again later.", code: 'RATE_LIMITED' },
  skip: (req) => req.body?.test !== true,
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for an organizer's bulk invite resend (#6840): `POST /api/meetings/:uid/registrants/resend`,
 * which makes the meeting service re-email every selected guest. Keyed on the user and the meeting;
 * every attempt counts. Per-pod MemoryStore, so the effective ceiling is `limit × pods`.
 */
export const meetingInviteResendRateLimiter = rateLimit({
  windowMs: MEETING_MESSAGE_RATE_LIMIT_WINDOW_MS,
  max: MEETING_INVITE_RESEND_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: "You've resent this meeting's invitations the maximum number of times for now. Try again later.", code: 'RATE_LIMITED' },
  keyGenerator: userMeetingKey,
});

/**
 * Limits email verification sends per authenticated user, with a /56 IP fallback.
 * Every outcome consumes budget so linked state cannot be inferred from a later 429.
 * The default MemoryStore is per pod: the effective ceiling is `limit × pods`, not
 * an exact cluster-wide cap.
 */
export const emailSendCodeUserRateLimiter = rateLimit({
  windowMs: EMAIL_SEND_CODE_RATE_LIMIT_WINDOW_MS,
  max: EMAIL_SEND_CODE_USER_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many verification code requests. Please try again later.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Limits sends to one normalized address across users, counting every outcome.
 * The default MemoryStore is per pod, so the effective ceiling is `limit × pods`.
 * A malicious user can consume another address's budget until the one-hour window
 * resets; that bounded delivery delay is the accepted per-target throttling trade-off.
 * Missing or non-string addresses fall back to the user key (then /56 IP).
 */
export const emailSendCodeTargetRateLimiter = rateLimit({
  windowMs: EMAIL_SEND_CODE_RATE_LIMIT_WINDOW_MS,
  max: EMAIL_SEND_CODE_TARGET_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many verification code requests. Please try again later.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => {
    const email = req.body?.email;
    if (typeof email === 'string') {
      return `email-target:${email.trim().toLowerCase()}`;
    }
    return req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? '');
  },
});

/**
 * Rate limiter for the impersonation picker's user search (`POST /api/impersonate/users/search`).
 *
 * Each call is an Auth0 user search behind auth-service, whose rate limit is shared with login and profile
 * flows, and it returns other people's names and verified emails, so a script or a stolen session could otherwise
 * page through the directory at the global 500/min/IP pace. Keyed on the authenticated admin's `sub`: while
 * impersonating, `req.oidc.user` is still the real admin, so one admin cannot widen the budget by switching
 * target. The /56-masked IP key is only the unauthenticated fallback. Per-pod MemoryStore like the limiters
 * above, so the effective ceiling is `limit × pods`.
 */
export const impersonationSearchRateLimiter = rateLimit({
  windowMs: IMPERSONATION_SEARCH_RATE_LIMIT_WINDOW_MS,
  max: IMPERSONATION_SEARCH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many searches. Please wait a moment and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Budget the work-history warehouse lookup per signed-in user and pod, leaving other company searches alone.
 * Over budget it never rejects: it marks `res.locals` and lets the request through, and the controller drops only
 * the CDP partial-name lookup, so the directory and exact CDP suggestions still answer.
 */
export const orgSearchCdpPartialRateLimiter = rateLimit({
  windowMs: ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_WINDOW_MS,
  max: ORG_SEARCH_CDP_PARTIAL_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res, next) => {
    res.locals[ORG_SEARCH_CDP_PARTIAL_RATE_LIMITED_LOCALS_KEY] = true;
    next();
  },
  skip: (req) => req.query[ORG_SEARCH_CDP_PARTIAL_PARAM] !== 'true',
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for the Add Member dialog's exact-email LF account lookup
 * (`POST /api/committees/:id/members/account-lookup`, #7229).
 *
 * Each call is an auth-service `email_to_username` request that spends the Auth0 Management API quota
 * shared with login and profile flows and answers whether an address belongs to an LF account, so a
 * script or a stolen group manager's session could otherwise probe the directory at the global
 * 500/min/IP pace. Keyed on the authenticated user's `sub`; the /56-masked IP key is only the
 * unauthenticated fallback. Per-pod MemoryStore like the limiters above, so the effective ceiling is
 * `limit × pods`.
 */
export const committeeMemberAccountLookupRateLimiter = rateLimit({
  windowMs: COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_WINDOW_MS,
  max: COMMITTEE_MEMBER_ACCOUNT_LOOKUP_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many lookups. Please wait a moment and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for the pasted-email name lookup (`POST /api/committees/:id/members/name-lookup`, #7154). One call can
 * resolve up to `MEMBER_NAME_LOOKUP_MAX_EMAILS` addresses, so it is throttled per signed-in user, per pod.
 */
export const committeeMemberNameLookupRateLimiter = rateLimit({
  windowMs: MEMBER_NAME_LOOKUP_RATE_LIMIT_WINDOW_MS,
  max: MEMBER_NAME_LOOKUP_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many lookups. Please wait a moment and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for the Add Member dialog's invite account reconcile
 * (`POST /api/committees/:id/invites/account-reconcile`, #7277).
 *
 * One call resolves every listed member and invite email through auth-service `email_to_username` (up to
 * `COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS` per list), spending the Auth0 Management API quota shared
 * with login and profile flows. It caps requests, not lookups: at up to about 200 lookups a call, 10 calls allow
 * up to about 2,000 lookups per user per minute per pod, far more than the single-email account lookup's 30. That
 * bound was accepted because the call needs the group's write permission, can only revoke invites the caller could
 * already revoke, and returns counts only. The dialog calls it at most once per Add Member submit. Keyed on the
 * authenticated user's `sub`; the /56-masked IP key is only the unauthenticated fallback. Per-pod MemoryStore, so the effective ceiling is
 * `limit × pods`.
 */
export const committeeInviteAccountReconcileRateLimiter = rateLimit({
  windowMs: COMMITTEE_INVITE_ACCOUNT_RECONCILE_RATE_LIMIT_WINDOW_MS,
  max: COMMITTEE_INVITE_ACCOUNT_RECONCILE_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many invitation checks. Please wait a moment and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/**
 * Stricter rate limiter for authentication endpoints.
 *
 * Applied to /login, /passwordless/*, and /social/* routes
 * to mitigate brute-force and credential-stuffing attacks.
 */
export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 20, // limit each IP to 20 auth requests per window
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Rate limiter for signed-out newsletter guest writes (#5235): the invite inspect/accept and the
 * shared-link email check. These run the member-domain check and may send a confirmation email, so
 * they are metered per (/56-masked) IP on top of the public API limiter. Per-pod MemoryStore.
 */
export const newsletterGuestRateLimiter = rateLimit({
  windowMs: NEWSLETTER_GUEST_RATE_LIMIT_WINDOW_MS,
  max: NEWSLETTER_GUEST_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many attempts. Please wait a few minutes and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? ''),
});

/**
 * Rate limiter for signed-in share kit reads (#6061).
 *
 * `publicApiRateLimiter` skips share kit reads because the page's SSR fetch arrives over loopback. A
 * signed-in read also runs a membership lookup for the member discount, so those are metered per user
 * here (the SSR fetch forwards the visitor's session cookie, so `sub` is the real visitor). Anonymous
 * reads trigger no lookup and are skipped. In-process MemoryStore: per pod, like `aiRateLimiter`.
 */
export const shareKitMemberRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute window
  max: 30, // limit each signed-in user to 30 share kit reads per window
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => !req.oidc?.user?.['sub'],
  keyGenerator: (req) => String(req.oidc?.user?.['sub']),
  message: { error: 'Too many requests, please try again later.', code: 'RATE_LIMITED' },
});

/**
 * Limits company code shares per authenticated user (#7814): each one emails up to 20 addresses.
 * The default MemoryStore is per pod, so the effective ceiling is `limit × pods`.
 */
export const companyCodeShareRateLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  statusCode: 429,
  message: { error: 'Too many tries. Wait a minute and try again.', code: 'RATE_LIMITED' },
  keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
});

/** Reads include the pending count the page refreshes while it is open, so they have the larger allowance. */
function createMarketingOsRateLimiter(max: number) {
  return rateLimit({
    windowMs: MARKETING_OS_RATE_LIMIT_WINDOW_MS,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    statusCode: 429,
    message: { error: 'Too many Marketing OS requests. Please wait a moment and try again.', code: 'RATE_LIMITED' },
    keyGenerator: (req) => req.oidc?.user?.['sub'] || ipKeyGenerator(req.ip ?? ''),
  });
}

export const marketingOsReadRateLimiter = createMarketingOsRateLimiter(MARKETING_OS_READ_RATE_LIMIT_MAX);
export const marketingOsWriteRateLimiter = createMarketingOsRateLimiter(MARKETING_OS_WRITE_RATE_LIMIT_MAX);
