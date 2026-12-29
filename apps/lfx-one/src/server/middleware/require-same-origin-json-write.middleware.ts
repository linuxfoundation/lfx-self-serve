// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MKTG_OS_EMBED_ERROR_CODES } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { AuthorizationError } from '../errors';
import { checkSameOriginJsonWrite, resolveLfxSiteOrigin } from '../helpers/same-origin-request.helper';
import { logger } from '../services/logger.service';

/** Methods that change nothing, and so need no proof of where they came from. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** `Sec-Fetch-Site` values a browser sends; anything else is logged as `other`, never as given. */
const SEC_FETCH_SITE_VALUES = new Set(['same-origin', 'same-site', 'cross-site', 'none']);

/**
 * Refuses, with a 403 (`MKTG_OS_EMBED_SAME_ORIGIN_REQUIRED`) and before anything else runs, every
 * state-changing request to the router it is mounted on that is not a JSON call from one of LFX
 * One's own pages (`checkSameOriginJsonWrite`). Mounted on `/api/mktg-os-embed`, so every write there,
 * now and later, inherits it.
 */
export function requireSameOriginJsonWrite(req: Request, _res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const secFetchSite = req.get('sec-fetch-site');
  const check = checkSameOriginJsonWrite({
    contentType: req.get('content-type'),
    origin: req.get('origin'),
    secFetchSite,
    siteOrigin: resolveLfxSiteOrigin(),
  });
  if (check.allowed) {
    next();
    return;
  }

  const operation = 'mktg_os_embed_write_refused';
  logger.warning(req, operation, 'Refused a state-changing Marketing OS request that is not a same-origin JSON call', {
    method: req.method,
    path: req.originalUrl.split('?')[0],
    json: check.json,
    same_origin: check.sameOrigin,
    has_origin: !!req.get('origin'),
    origin_matches: check.originMatches,
    sec_fetch_site: loggableSecFetchSite(secFetchSite),
  });
  next(
    new AuthorizationError('This change must come from LFX One itself', {
      operation,
      service: 'mktg_os_embed',
      path: req.path,
      code: MKTG_OS_EMBED_ERROR_CODES.SAME_ORIGIN_REQUIRED,
    })
  );
}

/** `Sec-Fetch-Site` for a log line: one of the values a browser sends, `other`, or `null` when absent. */
function loggableSecFetchSite(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }

  return SEC_FETCH_SITE_VALUES.has(value) ? value : 'other';
}
