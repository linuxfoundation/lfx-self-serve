// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_REQUEST_HEADER, MARKETING_OS_REQUEST_VALUE } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';

import { AuthorizationError } from '../errors';
import { isImpersonating } from '../utils/auth-helper';

/**
 * The host's side of the Marketing OS contract, checked before anything is sent on. A request must come from this app's
 * own page: with the `X-MOS-Request` header, not from another site, and with this app's exact origin when it is not a
 * GET. It must also be the signed-in person's own: the service takes no credential that acts for someone else, reads
 * included. The header stays here and is not passed on.
 */
export function requireMarketingOsRequest(req: Request, _res: Response, next: NextFunction): void {
  if (isImpersonating(req)) {
    next(refused('Marketing OS is not available while impersonating a user', 'IMPERSONATION_NOT_ALLOWED'));
    return;
  }
  // Browsers set this themselves. One that is too old to send it still has to pass the other two checks.
  const site = req.get('Sec-Fetch-Site');
  const fromOtherSite = site !== undefined && site !== 'same-origin';
  const wrongOrigin = req.method !== 'GET' && req.get('Origin') !== appOrigin();
  if (req.get(MARKETING_OS_REQUEST_HEADER) !== MARKETING_OS_REQUEST_VALUE || fromOtherSite || wrongOrigin) {
    next(refused('Marketing OS requests must come from this application', 'CROSS_SITE_REQUEST'));
    return;
  }
  next();
}

/** The configured origin, never one taken from the request's own headers. */
function appOrigin(): string {
  return new URL(process.env['PCC_BASE_URL'] || 'http://localhost:4000').origin;
}

function refused(message: string, code: string): AuthorizationError {
  return new AuthorizationError(message, { operation: 'marketing_os_request_check', service: 'marketing_os', code });
}
