// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_NATIVE_FLAG } from '@lfx-one/shared/constants';
import type { ServerFlagUserContext } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { ResourceNotFoundError } from '../errors';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { getEffectiveEmail, getEffectiveName, getEffectiveUsername, isImpersonating } from '../utils/auth-helper';

function marketingOsFlagContext(req: Request): ServerFlagUserContext | undefined {
  const key = getEffectiveUsername(req);
  if (!key) return undefined;
  return { key, name: getEffectiveName(req) ?? '', email: getEffectiveEmail(req) ?? '' };
}

/**
 * The `marketing-os-native` gate of every Marketing OS route. Any evaluation failure reads as off, and off answers the
 * same 404 to everyone. No answer of these routes, a refusal included, may be kept by a cache.
 */
export async function requireMarketingOsNative(req: Request, res: Response, next: NextFunction): Promise<void> {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const enabled =
      isMarketingOsLocalPreview() ||
      (await LaunchDarklyServerService.getInstance().isFlagEnabled(req, MARKETING_OS_NATIVE_FLAG, false, marketingOsFlagContext(req)));
    if (enabled) {
      next();
      return;
    }
    logger.info(req, 'marketing_os_gate', 'Marketing OS not offered: the flag is off for this request', {
      flag: MARKETING_OS_NATIVE_FLAG,
      impersonating: isImpersonating(req),
      flags_ready: LaunchDarklyServerService.getInstance().isReady(),
    });
    next(new ResourceNotFoundError('Marketing OS', undefined, { operation: 'marketing_os_gate', service: 'marketing_os' }));
  } catch (error) {
    next(error);
  }
}

/** The server setting counts only where LaunchDarkly cannot be asked, so it can never overrule a flag that is off. */
export function isMarketingOsLocalPreview(): boolean {
  return !process.env['LD_SDK_KEY'] && process.env['NODE_ENV'] !== 'production' && isServerFeatureEnabled(ServerFeatureFlag.MarketingOsNative);
}
