// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Copy for the Marketing OS Site Health pilot, shared by the nav entry, the route title and the page. */
export const MARKETING_OS_PILOT_LABEL = {
  nav: 'Site Health',
  description: 'Check a saved page and decide what to fix first.',
} as const;

/** The host page. The frame, its assets and its API live below it and are served by Express, not Angular. */
export const MARKETING_OS_PILOT_ROUTE = 'marketing-os';

/**
 * Paths Express proxies to Marketing OS. `auth.middleware.ts` tests the decoded path and requires a session and the
 * caller's bearer token. The pilot router tests the path as sent, so a prefix written with escapes is not proxied and
 * ends at Angular's not-found page.
 */
export const MARKETING_OS_PILOT_PROTECTED_PATH = /^\/marketing-os\/(?:site-health|assets|api)(?:\/.*)?$/i;

/** Header the browser must send on every pilot API call. It proves a same-origin script made the call, and carries no authority. */
export const MARKETING_OS_PILOT_REQUEST_HEADER = 'X-MOS-Request';
export const MARKETING_OS_PILOT_REQUEST_VALUE = '1';
