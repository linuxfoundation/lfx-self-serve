// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, makeStateKey, PLATFORM_ID, REQUEST, REQUEST_CONTEXT, TransferState } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { EVENT_REGISTRATION_FLAG } from '@lfx-one/shared/constants';
import { ServerRequestContext } from '@lfx-one/shared/interfaces';

import { FeatureFlagService } from '../services/feature-flag.service';
import { mirrorOverridesToCookie, readCookieOverride } from './meeting-page-redesign.guard';

export const EVENT_REGISTER_LOOK_KEY = makeStateKey<boolean>('eventRegisterLook');

/**
 * Matches the chrome-less register page (#8130) for a viewer with `event-registration`; everyone else falls through to the shell's route.
 * @description The server decides from the flags it evaluated for the render and hands the answer over in TransferState, so the page never
 * renders one way and swaps after load. The browser asks the flag service only when it has no answer.
 */
export const eventRegisterLookGuard: CanMatchFn = async () => {
  const transferState = inject(TransferState);

  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    const context = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;
    const enabled = readCookieOverride(inject(REQUEST, { optional: true }), EVENT_REGISTRATION_FLAG) ?? context?.flags?.eventRegisterLook ?? false;
    transferState.set(EVENT_REGISTER_LOOK_KEY, enabled);
    return enabled;
  }

  const featureFlagService = inject(FeatureFlagService);
  mirrorOverridesToCookie();
  const override = featureFlagService.getFlagOverride(EVENT_REGISTRATION_FLAG);
  if (override !== undefined) return override;
  const decided = transferState.get(EVENT_REGISTER_LOOK_KEY, null);
  if (decided !== null) return decided;
  if (!featureFlagService.providerReady() && !(await featureFlagService.waitForReady({ guard: 'eventRegisterLookGuard', flag: EVENT_REGISTRATION_FLAG }))) {
    return false;
  }
  return featureFlagService.getBooleanFlag(EVENT_REGISTRATION_FLAG, false)();
};
