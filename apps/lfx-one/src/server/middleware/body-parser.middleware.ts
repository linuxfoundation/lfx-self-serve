// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import express, { NextFunction, Request, RequestHandler, Response } from 'express';

import { DEFAULT_BODY_LIMIT, LARGE_BODY_LIMIT } from '../constants';
import { gwMountPath, isGwProxyPath } from '../helpers/gw-api.helper';

/**
 * JSON and urlencoded parsers with the given limit. `inflate: false` refuses a compressed request
 * body with a 415, so the limit counts the bytes received rather than the bytes they expand to. No
 * client of this server compresses request bodies.
 */
function createBodyParsers(limit: string): RequestHandler[] {
  return [express.json({ limit, inflate: false }), express.urlencoded({ extended: true, limit, inflate: false })];
}

/**
 * Parsers for `LARGE_BODY_POST_ROUTES` and `LARGE_BODY_PUT_ROUTES`. Mounted on those exact routes
 * ahead of `defaultBodyParsers`, which then skips the already-parsed body.
 */
export const largeBodyParsers = createBodyParsers(LARGE_BODY_LIMIT);

/**
 * Parsers for every other `/api` and `/public/api` request. `/api/gatewaze` is excluded: its proxies
 * forward the request body upstream byte-for-byte and content-type-agnostically, so they need the raw,
 * unconsumed stream.
 */
export const defaultBodyParsers: RequestHandler[] = createBodyParsers(DEFAULT_BODY_LIMIT).map(
  (parser) =>
    (req: Request, res: Response, next: NextFunction): void => {
      if (isGwProxyPath(gwMountPath(req))) {
        next();
        return;
      }
      parser(req, res, next);
    }
);
