// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { SameOriginJsonWriteCheck, SameOriginJsonWriteInput } from '@lfx-one/shared/interfaces';

/**
 * LFX One's own origin, from `PCC_BASE_URL`, or `null` when it is missing or invalid. Every caller
 * that needs proof a request came from LFX One's own pages refuses when this is `null`.
 */
export function resolveLfxSiteOrigin(): string | null {
  try {
    return new URL(process.env['PCC_BASE_URL'] || '').origin;
  } catch {
    return null;
  }
}

/**
 * Whether a state-changing request came from one of LFX One's own pages, as a JSON call:
 *
 * - `Content-Type` is `application/json` (parameters such as `charset` allowed). A cross-origin
 *   page cannot send that without a CORS preflight, which LFX One never grants; a `<form>` or a
 *   `no-cors` fetch can only send the form and text types.
 * - When `Sec-Fetch-Site` is present, it must be exactly `same-origin`, and any `Origin` header
 *   sent must be absent or equal to LFX One's own. `same-site` is refused: a Marketing OS instance
 *   on another subdomain of LFX One's site is same-site, and must never act through a person's LFX
 *   session.
 * - Only when the browser sent no `Sec-Fetch-Site` at all (an older browser): `Origin` must be
 *   exactly LFX One's own. No `Origin` either is refused.
 *
 * Fails closed: without `siteOrigin` (no valid `PCC_BASE_URL`), or with an empty/malformed
 * `Sec-Fetch-Site` or `Origin` header, nothing is allowed.
 */
export function checkSameOriginJsonWrite(input: SameOriginJsonWriteInput): SameOriginJsonWriteCheck {
  const json = isJsonContentType(input.contentType);
  const originMatches = !!input.siteOrigin && input.origin === input.siteOrigin;
  const sameOrigin = !!input.siteOrigin && isSameOriginHeaderMatch(input.secFetchSite, input.origin, input.siteOrigin);

  return { allowed: json && sameOrigin, json, sameOrigin, originMatches };
}

/** Whether `Sec-Fetch-Site` (when present) or `Origin` (when `Sec-Fetch-Site` is absent) proves `siteOrigin`. */
function isSameOriginHeaderMatch(secFetchSite: string | null | undefined, origin: string | null | undefined, siteOrigin: string): boolean {
  if (secFetchSite !== undefined && secFetchSite !== null) {
    const originOk = origin === undefined || origin === null || origin === siteOrigin;
    return secFetchSite === 'same-origin' && originOk;
  }

  return origin === siteOrigin;
}

/** Whether a `Content-Type` header names `application/json`, ignoring case and parameters. */
function isJsonContentType(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.split(';')[0].trim().toLowerCase() === 'application/json';
}
