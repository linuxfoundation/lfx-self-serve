// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MKTG_OS_EMBED_SIGN_OUT_LOGOUT_WAIT_MS } from '@lfx-one/shared/constants';
import { NextFunction, Request, Response } from 'express';

import { logger } from '../services/logger.service';
import { MktgOsEmbedService } from '../services/mktg-os-embed.service';

const mktgOsEmbedService = new MktgOsEmbedService();

/**
 * Ends the sessions the embedded Marketing OS instances hold for the person logging out of LFX.
 *
 * Runs on LFX's own `/logout` route AFTER `auth(authConfig)`, because it needs the session's
 * subject: `server.ts` turns off `express-openid-connect`'s built-in `/logout` when instances are
 * configured and registers this in front of `res.oidc.logout()`.
 *
 * Logout must never fail or stall because of an instance. `signOutEverywhere` bounds each request
 * and never throws, this waits for it for at most `MKTG_OS_EMBED_SIGN_OUT_LOGOUT_WAIT_MS`, and
 * `next()` runs whatever happens.
 */
export async function endMktgOsEmbedSessionsOnLogout(req: Request, _res: Response, next: NextFunction): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const ending = mktgOsEmbedService.signOutEverywhere(req);
    const waited = new Promise<'timed_out'>((resolve) => {
      timer = setTimeout(() => resolve('timed_out'), MKTG_OS_EMBED_SIGN_OUT_LOGOUT_WAIT_MS);
      timer.unref();
    });
    const result = await Promise.race([ending, waited]);
    if (result === 'timed_out') {
      // The requests carry on in the background under their own bounds; the LFX logout does not wait.
      logger.warning(req, 'mktg_os_embed_sign_out', 'Signing out of the embedded app instances is slow; continuing the LFX logout without it');
    } else if (result.reached > 0) {
      logger.debug(req, 'mktg_os_embed_sign_out', 'Signed out of the embedded app instances on LFX logout', { ...result });
    }
  } catch (error) {
    logger.warning(req, 'mktg_os_embed_sign_out', 'Could not sign out of the embedded app instances on LFX logout', { err: error });
  } finally {
    clearTimeout(timer);
  }
  next();
}
