// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { inject, makeStateKey, PLATFORM_ID, REQUEST, REQUEST_CONTEXT, StateKey, TransferState } from '@angular/core';
import { CanMatchFn, Route, Router } from '@angular/router';
import { environment } from '@environments/environment';
import { FEATURE_FLAG_OVERRIDE_STORAGE_KEY, MEETING_PAGE_LEGACY_STATE, MEETINGS_REDESIGN_FLAG } from '@lfx-one/shared/constants';
import { MeetingPageRedesignDecision, ServerRequestContext } from '@lfx-one/shared/interfaces';

import { FeatureFlagService } from '../services/feature-flag.service';
import { authenticatedMatchGuard } from './authenticated-match.guard';

/** The page the server rendered for a `/meetings/:id` URL; read once by the browser's first match. */
export const MEETING_PAGE_REDESIGN_KEY = makeStateKey<MeetingPageRedesignDecision>('meetingPageRedesign');
/** The flag's anonymous answer for a signed-out visitor, kept for every later navigation of the visit. */
export const MEETING_PAGE_ANONYMOUS_FLAG_KEY = makeStateKey<boolean>('meetingPageAnonymousFlag');

/**
 * CanMatch guard choosing the redesigned `/meetings/:id` page over the legacy one, which follows it unguarded; it pairs
 * `/meetings/not-found` the same way.
 * @description Matches when `MEETINGS_REDESIGN_FLAG` is on for the viewer, signed in or not, and the URL has no `?action=`;
 * the page itself sends anything else it can't serve back here with `MEETING_PAGE_LEGACY_STATE`. A signed-out visitor
 * gets the flag's anonymous evaluation, so only a rollout to everyone reaches them; the browser keeps the server's answer
 * for their later navigations, and without one they keep the legacy page.
 * The server decides from `ServerRequestContext.flags` and hands the decision over in TransferState, so hydration
 * never swaps pages; later client navigations ask `FeatureFlagService`. A non-production QA override reaches the
 * server through a cookie mirrored from local storage.
 */
export const meetingPageRedesignGuard: CanMatchFn = (route, segments) => {
  const id = segments[1]?.path ?? '';
  const eligible = isEligible(inject(Router), route, id);
  // A server-side redirect to not-found keeps the decision for the URL the browser will hydrate.
  return matchMeetingsRedesign(MEETING_PAGE_REDESIGN_KEY, id, eligible, authenticatedMatchGuard(route, segments) as boolean, id === 'not-found');
};

/**
 * Whether a public page pairing a redesigned and a legacy route takes the redesign, read in a CanMatch guard's injection context.
 * @description The server decides and records `{ id, enabled }` under `key`; the browser's first match for the same `id`
 * reuses it. A signed-out visitor keeps the server's anonymous flag answer for the rest of the visit.
 * @param keepServerDecision Leaves an earlier server decision under `key` in place, for a server-side redirect.
 */
export async function matchMeetingsRedesign(
  key: StateKey<MeetingPageRedesignDecision>,
  id: string,
  eligible: boolean,
  signedIn: boolean,
  keepServerDecision = false
): Promise<boolean> {
  const transferState = inject(TransferState);

  if (!isPlatformBrowser(inject(PLATFORM_ID))) {
    const context = inject(REQUEST_CONTEXT, { optional: true }) as ServerRequestContext | null;
    const flag = readCookieOverride(inject(REQUEST, { optional: true })) ?? context?.flags?.meetingsRedesign ?? false;
    const enabled = eligible && flag;
    if (!signedIn) transferState.set(MEETING_PAGE_ANONYMOUS_FLAG_KEY, flag);
    if (!keepServerDecision || !transferState.hasKey(key)) {
      transferState.set(key, { id, enabled });
    }
    return enabled;
  }

  const featureFlagService = inject(FeatureFlagService);
  mirrorOverridesToCookie();
  const decided = transferState.get(key, null);
  if (decided) {
    transferState.remove(key);
    if (decided.id === id) {
      return decided.enabled;
    }
  }
  // LaunchDarkly never gets ready for a signed-out visitor in the browser, so without the server's answer they keep the legacy page.
  if (!signedIn) return eligible && transferState.get(MEETING_PAGE_ANONYMOUS_FLAG_KEY, false);
  return eligible && (await resolveFlag(featureFlagService));
}

function isEligible(router: Router, route: Route, id: string): boolean {
  const navigation = router.getCurrentNavigation();
  const params = navigation?.extractedUrl.queryParamMap;
  return !navigation?.extras.state?.[MEETING_PAGE_LEGACY_STATE] && !params?.has('action') && !showsLegacyPage(router, route, id);
}

// The legacy page rewrites its own query params; those navigations must keep it rather than remount this route.
function showsLegacyPage(router: Router, route: Route, id: string): boolean {
  let shown = router.routerState.snapshot.root;
  while (shown.firstChild) {
    shown = shown.firstChild;
  }
  return shown.routeConfig?.path === route.path && shown.routeConfig !== route && shown.paramMap.get('id') === id;
}

/** A redesign flag in the browser: a QA override first, else the flag service once ready, else off. */
export async function resolveFlag(featureFlagService: FeatureFlagService, flag = MEETINGS_REDESIGN_FLAG, guard = 'meetingPageRedesignGuard'): Promise<boolean> {
  const override = featureFlagService.getFlagOverride(flag);
  if (override !== undefined) {
    return override;
  }
  if (!featureFlagService.providerReady()) {
    const ready = await featureFlagService.waitForReady({ guard, flag });
    if (!ready) {
      return false;
    }
  }
  return featureFlagService.getBooleanFlag(flag, false)();
}

// The server can't read local storage, so the QA override travels as a cookie; ignored in production like the original.
export function readCookieOverride(request: Request | null, flag: string = MEETINGS_REDESIGN_FLAG): boolean | undefined {
  if (environment.production || !request) {
    return undefined;
  }
  const raw = request.headers
    .get('cookie')
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${FEATURE_FLAG_OVERRIDE_STORAGE_KEY}=`));
  if (!raw) {
    return undefined;
  }
  try {
    const value = (JSON.parse(decodeURIComponent(raw.slice(FEATURE_FLAG_OVERRIDE_STORAGE_KEY.length + 1))) as Record<string, unknown>)[flag];
    return typeof value === 'boolean' ? value : undefined;
  } catch {
    return undefined;
  }
}

export function mirrorOverridesToCookie(): void {
  if (environment.production) {
    return;
  }
  try {
    const raw = window.localStorage.getItem(FEATURE_FLAG_OVERRIDE_STORAGE_KEY);
    document.cookie = raw
      ? `${FEATURE_FLAG_OVERRIDE_STORAGE_KEY}=${encodeURIComponent(raw)}; path=/; SameSite=Lax`
      : `${FEATURE_FLAG_OVERRIDE_STORAGE_KEY}=; path=/; max-age=0; SameSite=Lax`;
  } catch {
    // Storage can be blocked; the server then keeps LaunchDarkly's answer.
  }
}
