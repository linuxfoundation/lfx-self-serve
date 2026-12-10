// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { PROJECT_LENS_CLA_M4_ENABLED_DEFAULT, PROJECT_LENS_CLA_M4_ENABLED_FLAG } from '@lfx-one/shared/constants';

import { FeatureFlagService } from '../services/feature-flag.service';

/**
 * Keeps `/project/easycla` behind the M4 flag (#6710). SSR defers to the browser because LaunchDarkly is unavailable
 * there, and the browser fails closed if the provider is slow. The server routes check the same flag on their own.
 */
export const projectLensClaEnabledGuard: CanMatchFn = async () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    return true;
  }
  const featureFlagService = inject(FeatureFlagService);
  const override = featureFlagService.getFlagOverride(PROJECT_LENS_CLA_M4_ENABLED_FLAG);
  if (override !== undefined) {
    return override;
  }
  if (!featureFlagService.providerReady()) {
    const ready = await featureFlagService.waitForReady({ guard: 'projectLensClaEnabledGuard', flag: PROJECT_LENS_CLA_M4_ENABLED_FLAG });
    if (!ready) return false;
  }
  return featureFlagService.getBooleanFlag(PROJECT_LENS_CLA_M4_ENABLED_FLAG, PROJECT_LENS_CLA_M4_ENABLED_DEFAULT)();
};
