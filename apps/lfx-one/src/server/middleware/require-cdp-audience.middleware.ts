// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_ERROR_CODES } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { resolveCdpAudience } from '../helpers/cdp-audience.helper';

/**
 * Gate of every CDP company route but `/availability`. Runs before the id is
 * parsed and before any cache or warehouse read. Outside the audience answers exactly what an unknown address
 * answers (404 `NOT_FOUND`); an unverifiable check answers 503 `ROLE_GRANTS_UNAVAILABLE`.
 */
export async function requireCdpAudience(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const answer = await resolveCdpAudience(req);
    if (answer.status === 'in') {
      next();
      return;
    }

    res.setHeader('Cache-Control', 'private, no-store');
    if (answer.status === 'unverifiable') {
      res.status(503).json({ code: CDP_COMPANY_ERROR_CODES.ROLE_GRANTS_UNAVAILABLE } satisfies CdpCompanyErrorBody);
      return;
    }
    res.status(404).json({ code: CDP_COMPANY_ERROR_CODES.NOT_FOUND } satisfies CdpCompanyErrorBody);
  } catch (error) {
    next(error);
  }
}
