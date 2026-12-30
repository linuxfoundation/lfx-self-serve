// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_REGISTER_DISCOUNT_CODE_PARAM } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

/** The public event page's path (#7936): exactly one segment under `/events`. */
export const PUBLIC_EVENT_PAGE_PATH = /^\/events\/[a-z0-9-]+\/?$/;

/** A share link's `?code=` must not travel in the Referer of anything the page loads before the app takes it out of the address bar. */
export function publicEventReferrerPolicy(req: Request, res: Response, next: NextFunction): void {
  const { searchParams } = new URL(req.originalUrl, 'http://localhost');
  if ([...searchParams.keys()].some((key) => key.toLowerCase() === EVENT_REGISTER_DISCOUNT_CODE_PARAM)) {
    res.setHeader('Referrer-Policy', 'strict-origin');
  }
  next();
}
