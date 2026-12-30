// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTER_DISCOUNT_CODE_PARAM } from '@lfx-one/shared/constants';
import { discountCodePageSlug } from '@lfx-one/shared/utils/credential-redaction.utils';
import { NextFunction, Request, Response } from 'express';

/**
 * A share link's `?code=` must not travel in the Referer of anything the page loads before the app takes it out of the address bar.
 * The path is read as the Angular router reads it (percent-decoded, matrix parameters dropped), so no spelling of a page misses it.
 */
export function publicEventReferrerPolicy(req: Request, res: Response, next: NextFunction): void {
  if (carriesDiscountCode(req.originalUrl)) {
    res.setHeader('Referrer-Policy', 'strict-origin');
  }
  next();
}

// This runs for every request, so a target that does not parse (`//[`) is simply not an event page.
function carriesDiscountCode(originalUrl: string): boolean {
  try {
    const { pathname, searchParams } = new URL(originalUrl, 'http://localhost');
    return discountCodePageSlug(pathname) !== null && [...searchParams.keys()].some((key) => key.toLowerCase() === EVENT_REGISTER_DISCOUNT_CODE_PARAM);
  } catch {
    return false;
  }
}
