// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_COMPANY_CODES_FLAG, EVENT_COMPANY_CODES_OPERATION } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';

import { ResourceNotFoundError } from '../errors';
import type { LaunchDarklyServerService } from '../services/launchdarkly-server.service';

/**
 * The `event-company-codes` gate of every company code route. It runs before the access guards, so without the flag
 * every caller gets the same 404. No answer of these routes, a refusal included, may be kept by a cache.
 */
export async function requireCompanyCodesOffered(
  flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'>,
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!(await flags.isFlagEnabled(req, EVENT_COMPANY_CODES_FLAG, false))) {
      next(new ResourceNotFoundError('Company codes', undefined, { operation: EVENT_COMPANY_CODES_OPERATION, service: EVENT_COMPANY_CODES_OPERATION }));
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}
