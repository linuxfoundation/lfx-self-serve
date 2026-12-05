// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import express, { NextFunction, Request, RequestHandler, Response } from 'express';

import { API_BODY_LIMIT, PUBLIC_API_BODY_LIMIT } from '../constants';
import { gwMountPath, isGwProxyPath } from '../helpers/gw-api.helper';

/**
 * JSON and urlencoded parsers with the given limit. `inflate: false` refuses a compressed request
 * body with a 415, so the limit counts the bytes received rather than the bytes they expand to. No
 * client of this server compresses request bodies.
 */
function createBodyParsers(limit: string): RequestHandler[] {
  return [express.json({ limit, inflate: false }), express.urlencoded({ extended: true, limit, inflate: false })];
}

/** Parsers for `/public/api`. */
export const publicApiBodyParsers = createBodyParsers(PUBLIC_API_BODY_LIMIT);

/**
 * Parsers for `/api`. `/api/gatewaze` is excluded: its proxies forward the request body upstream
 * byte-for-byte and content-type-agnostically, so they need the raw, unconsumed stream.
 */
export const apiBodyParsers: RequestHandler[] = createBodyParsers(API_BODY_LIMIT).map((parser) => (req: Request, res: Response, next: NextFunction): void => {
  if (isGwProxyPath(gwMountPath(req))) {
    next();
    return;
  }
  parser(req, res, next);
});
