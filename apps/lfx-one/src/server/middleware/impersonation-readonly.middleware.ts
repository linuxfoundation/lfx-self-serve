// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NextFunction, Request, Response } from 'express';

import { AuthorizationError } from '../errors';
import { logger } from '../services/logger.service';
import { isImpersonating } from '../utils/auth-helper';

// Guards three distinct classes of write during impersonation, all of which produce a result
// wrongly attributed to (or wrongly stored against) an account other than the one that actually
// authenticated:
// 1. Profile / account-settings mutations act on the real user's account via the impersonator's
//    Flow C management token — there is no Custom Token Exchange equivalent for the Auth0
//    Management API, so a write here would modify the impersonator's own account, not the
//    target's (profile.route.ts, enrollment.route.ts).
// 2. Writes that resolve identity via `getEffectiveUsername`/`getEffectiveSub` (impersonation-aware
//    helpers that return the *target's* identity) land directly in the target's own store — the
//    opposite mistake, writing into the wrong account in the other direction (e.g. weekly-brief
//    rating — weekly-brief.route.ts).
// 3. Real, hard-to-retract, externally-visible actions with no in-payload caller identity to
//    attribute or correct after the fact — not a wrong-*account* write like 1/2 above, but the
//    same "produces a result nobody can trace back to the impersonator" failure mode (e.g.
//    Share to Slack, an incoming-webhook POST with no reply-to equivalent — weekly-brief.route.ts).
// Block every such write while impersonating; impersonated viewing/reads stay unaffected.
//
// The exception is LF staff formation admin work: the routes that use `auditImpersonatedWrite` are
// allowed and logged with both people. Some writes on those routers carry neither guard (creating,
// editing or deleting a mailing list or service, and saving a brief edit).
//
// The Flow C and social-link root-level auth callbacks (/passwordless/callback,
// /social/callback in server.ts) are the same class-1 risk but can't use this middleware: they're
// redirect-only handlers outside the /api error-handler mount, so a next(err) here would render as
// a bare JSON 403 instead of a redirect. They enforce the same guarantee via an in-handler
// equivalent — ProfileController.blockCallbackDuringImpersonation.
export function blockDuringImpersonation(req: Request, _res: Response, next: NextFunction): void {
  if (!isImpersonating(req)) {
    next();
    return;
  }

  const details = describeImpersonatedWrite(req);
  logger.warning(req, 'impersonation_readonly', 'Blocked write during impersonation', {
    ...details,
    outcome: 'blocked',
    impersonator_sub: req.appSession?.['impersonator']?.sub,
    target_sub: req.appSession?.['impersonationUser']?.sub,
  });

  next(
    new AuthorizationError('This action is not available while impersonating a user', {
      operation: 'impersonation_readonly',
      service: 'authorization',
      path: details.route,
      code: 'IMPERSONATION_READ_ONLY',
    })
  );
}

/**
 * Lets a write through during impersonation and records who made it. Upstream services see only the target's token, so
 * this line is the record of the staff member. A no-op otherwise.
 */
export function auditImpersonatedWrite(req: Request, _res: Response, next: NextFunction): void {
  if (isImpersonating(req)) {
    logger.info(req, 'impersonation_write', 'Write allowed during impersonation', {
      ...describeImpersonatedWrite(req),
      outcome: 'allowed',
      impersonator_sub: req.appSession?.['impersonator']?.sub,
      target_sub: req.appSession?.['impersonationUser']?.sub,
    });
  }
  next();
}

function describeImpersonatedWrite(req: Request): { route: string; project_uid?: string; method: string; action: string } {
  // The route pattern, never the request path: on the permission routes the path ends in a person's
  // username or email (#7901). A `router.use` guard has no matched route, so only the mount is named.
  const route = `${req.baseUrl}${req.route?.path ?? ''}`;
  // `:uid` names a project only on the projects router; elsewhere it is a meeting, vote or application.
  const projectUid = req.params['projectUid'] ?? (req.baseUrl === '/api/projects' ? req.params['uid'] : undefined);
  const action =
    route
      .split('/')
      .filter((segment) => segment && !segment.startsWith(':'))
      .at(-1) ?? req.method.toLowerCase();
  return { route, ...(projectUid && { project_uid: projectUid }), method: req.method, action };
}
