// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { MARKETING_OS_NATIVE_FLAG } from '@lfx-one/shared/constants';

import { FeatureFlagService } from '../services/feature-flag.service';
import { deniedOverview } from './mktg-os-agents-enabled.guard';

/**
 * CanMatch guard for /project|foundation/marketing-os, behind `marketing-os-native`.
 *
 * SSR defers to the browser, which waits for the provider and fails closed. A local override (non-production only)
 * decides first, so a pinned value cannot lose to a timeout. The server checks the same flag on every request.
 */
export const marketingOsEnabledGuard: CanMatchFn = async (route) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }

  const featureFlagService = inject(FeatureFlagService);
  const router = inject(Router);

  const override = featureFlagService.getFlagOverride(MARKETING_OS_NATIVE_FLAG);
  if (override !== undefined) {
    return override ? true : deniedOverview(router, route);
  }

  if (!featureFlagService.providerReady()) {
    const ready = await featureFlagService.waitForReady({ guard: 'marketingOsEnabledGuard', flag: MARKETING_OS_NATIVE_FLAG });
    if (!ready) {
      return deniedOverview(router, route);
    }
  }

  return featureFlagService.getBooleanFlag(MARKETING_OS_NATIVE_FLAG, false)() ? true : deniedOverview(router, route);
};
