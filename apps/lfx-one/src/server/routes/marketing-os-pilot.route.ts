// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_PILOT_PROTECTED_PATH } from '@lfx-one/shared/constants';
import { MarketingOsPilotError } from '@lfx-one/shared/interfaces';
import express, { NextFunction, Request, Response, Router } from 'express';

import { MARKETING_OS_PILOT_BODY_LIMIT_BYTES, MARKETING_OS_PILOT_ERROR_CODE_PATTERN, MARKETING_OS_PILOT_FALLBACK_CODES } from '../constants';
import { MarketingOsPilotController } from '../controllers/marketing-os-pilot.controller';
import { AuthenticationError, isBaseApiError } from '../errors';
import { apiRateLimiter } from '../middleware/rate-limit.middleware';
import { logger } from '../services/logger.service';

const router = Router();
const controller = new MarketingOsPilotController();

// Mounted at /marketing-os, where Angular owns the page itself. Leave this router for anything it does not serve.
router.use((req, _res, next) => next(MARKETING_OS_PILOT_PROTECTED_PATH.test(req.originalUrl.split('?')[0]) ? undefined : 'router'));
router.use(apiRateLimiter);
router.use((req, res, next) => controller.authorize(req, res, next));
// Read only after `authorize`, so a refused request never has its body parsed.
router.use(express.json({ limit: MARKETING_OS_PILOT_BODY_LIMIT_BYTES, inflate: false }));
router.use((req, res, next) => controller.relay(req, res, next));

/**
 * Answers every pilot failure as `{ code, message? }`, the one shape the frame reads. `apiErrorHandler` uses
 * `{ error, code, path }`, so this prefix needs its own. Errors on the Angular page itself go on to the global handler.
 */
export function marketingOsPilotErrorHandler(error: unknown, req: Request, res: Response, next: NextFunction): void {
  // Same as apiErrorHandler: a session that could not be written must not have its cookie reissued.
  if (error instanceof AuthenticationError && error.clearSession) {
    req.appSession = null;
  }
  if (res.headersSent || !MARKETING_OS_PILOT_PROTECTED_PATH.test(req.originalUrl.split('?')[0])) {
    next(error);
    return;
  }

  const { status, body } = toPilotError(error);
  const logRequest = req.log ? req : undefined;
  const operation = logger.getLastOperation(req)?.operation ?? 'marketing_os_pilot';
  // `getLogContext` carries the cause as text, which the error serializer drops. A body-parser error is never attached:
  // it can hold the submitted body.
  const context = { ...(isBaseApiError(error) ? error.getLogContext() : {}), status_code: status, code: body.code, method: req.method, path: req.path };
  if (status >= 500) {
    logger.error(logRequest, operation, logger.getLastOperation(req)?.startTime ?? Date.now(), error, context, { skipIfLogged: true });
  } else {
    logger.warning(logRequest, operation, 'Marketing OS pilot request refused', context);
  }

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(status).json(body);
}

function toPilotError(error: unknown): { status: number; body: MarketingOsPilotError } {
  if (isBaseApiError(error)) {
    const status = error.statusCode;
    if (status >= 500) {
      return { status: 503, body: { code: 'UNAVAILABLE', message: 'Site Health is unavailable right now. Try again shortly.' } };
    }
    if (status === 403 && MARKETING_OS_PILOT_ERROR_CODE_PATTERN.test(error.code)) {
      return { status, body: { code: error.code } };
    }
    return { status, body: { code: MARKETING_OS_PILOT_FALLBACK_CODES[status] ?? 'INVALID_INPUT' } };
  }

  // body-parser errors carry a 4xx status. Their messages can quote the submitted body, so only the status is used.
  const parserStatus = error instanceof Error && 'type' in error && 'status' in error ? error.status : undefined;
  if (typeof parserStatus === 'number' && parserStatus >= 400 && parserStatus < 500) {
    return parserStatus === 413 ? { status: 413, body: { code: 'PAYLOAD_TOO_LARGE' } } : { status: 400, body: { code: 'INVALID_INPUT' } };
  }
  return { status: 500, body: { code: 'INTERNAL_ERROR' } };
}

export default router;
