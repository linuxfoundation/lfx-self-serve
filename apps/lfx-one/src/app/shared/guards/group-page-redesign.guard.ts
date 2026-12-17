// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, makeStateKey, PLATFORM_ID, REQUEST, REQUEST_CONTEXT, TransferState } from '@angular/core';
import { CanMatchFn } from '@angular/router';
import { GROUPS_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { MeetingPageRedesignDecision, ServerRequestContext } from '@lfx-one/shared/interfaces';

import { FeatureFlagService } from '../services/feature-flag.service';
import { mirrorOverridesToCookie, readCookieOverride } from './meeting-page-redesign.guard';

/** The page the server rendered for a group URL; read once by the browser's first match for the same group. */
export const GROUP_PAGE_REDESIGN_KEY = makeStateKey<MeetingPageRedesignDecision>('groupPageRedesign');

/**
 * CanMatch guard choosing the redesigned group page over the legacy one, which follows it unguarded.
 * @description Matches when `GROUPS_REDESIGN_FLAG` is on for the viewer. The server decides from `ServerRequestContext.flags`
 * and hands the decision over in TransferState, so hydration never swaps pages; later client navigations ask
 * `FeatureFlagService`, and keep the legacy page when it never gets ready. A non-production QA override reaches the server
 * through a cookie mirrored from local storage.
 */
export const groupPageRedesignGuard: CanMatchFn = async (_route, segments) => {
  const id = segments[0]?.path ?? '';
  const transferState = inject(TransferState);

  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    const context = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;
    const enabled = readCookieOverride(inject(REQUEST, { optional: true }), GROUPS_REDESIGN_FLAG) ?? context?.flags?.groupsRedesign ?? false;
    transferState.set(GROUP_PAGE_REDESIGN_KEY, { id, enabled });
    return enabled;
  }

  const featureFlagService = inject(FeatureFlagService);
  mirrorOverridesToCookie();
  const decided = transferState.get(GROUP_PAGE_REDESIGN_KEY, null);
  if (decided) {
    transferState.remove(GROUP_PAGE_REDESIGN_KEY);
    if (decided.id === id) return decided.enabled;
  }
  const override = featureFlagService.getFlagOverride(GROUPS_REDESIGN_FLAG);
  if (override !== undefined) return override;
  if (!featureFlagService.providerReady() && !(await featureFlagService.waitForReady({ guard: 'groupPageRedesignGuard', flag: GROUPS_REDESIGN_FLAG }))) {
    return false;
  }
  return featureFlagService.getBooleanFlag(GROUPS_REDESIGN_FLAG, false)();
};
