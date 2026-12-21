// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';
import { MARKETING_OS_SITE_HEALTH_FLAG } from '@lfx-one/shared/constants';

import { FeatureFlagService } from '../services/feature-flag.service';
import { deniedOverview } from './mktg-os-agents-enabled.guard';

/**
 * CanMatch guard for `/marketing-os`, the Site Health pilot. Same shape as `mktgOsAgentsEnabledGuard`: SSR defers to the
 * browser, a local override decides first, and a provider that never becomes ready reads as off.
 *
 * This only hides the page. Express evaluates the flag again for the frame, its assets and its API.
 */
export const marketingOsPilotEnabledGuard: CanMatchFn = async (route) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }

  const flags = inject(FeatureFlagService);
  const router = inject(Router);

  const override = flags.getFlagOverride(MARKETING_OS_SITE_HEALTH_FLAG);
  if (override !== undefined) {
    return override || deniedOverview(router, route);
  }

  const ready = flags.providerReady() || (await flags.waitForReady({ guard: 'marketingOsPilotEnabledGuard', flag: MARKETING_OS_SITE_HEALTH_FLAG }));
  return (ready && flags.getBooleanFlag(MARKETING_OS_SITE_HEALTH_FLAG, false)()) || deniedOverview(router, route);
};
