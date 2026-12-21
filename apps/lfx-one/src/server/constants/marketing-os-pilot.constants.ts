// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MarketingOsPilotKind } from '@lfx-one/shared/interfaces';

/** Largest pilot request body, in bytes. Matches the Marketing OS service limit. */
export const MARKETING_OS_PILOT_BODY_LIMIT_BYTES = 4096;

/** Largest response relayed from Marketing OS, in bytes. */
export const MARKETING_OS_PILOT_RESPONSE_LIMIT_BYTES = 5 * 1024 * 1024;

/** Bounds one upstream call, body included. */
export const MARKETING_OS_PILOT_TIMEOUT_MS = 30_000;

export const MARKETING_OS_PILOT_JSON_TYPE = 'application/json; charset=utf-8';

/** Upstream error codes that may reach the browser. The gateway's own codes are camelCase and do not match. */
export const MARKETING_OS_PILOT_ERROR_CODE_PATTERN = /^[A-Z][A-Z_]{1,63}$/;
export const MARKETING_OS_PILOT_ERROR_MESSAGE_MAX_LENGTH = 300;

/** Code sent for a refusal that did not come from Marketing OS itself. A status missing here becomes a 503. */
export const MARKETING_OS_PILOT_FALLBACK_CODES: Readonly<Record<number, string>> = {
  400: 'INVALID_INPUT',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'RATE_LIMITED',
};

const SCRIPT_TYPE = 'text/javascript; charset=utf-8';

/** Content types each kind may answer on success, mapped to the one sent on. Any other type means the wrong thing answered. */
export const MARKETING_OS_PILOT_SUCCESS_TYPES: Readonly<Record<MarketingOsPilotKind, ReadonlyMap<string, string>>> = {
  page: new Map([['text/html', 'text/html; charset=utf-8']]),
  asset: new Map([
    ['text/javascript', SCRIPT_TYPE],
    ['application/javascript', SCRIPT_TYPE],
    ['text/css', 'text/css; charset=utf-8'],
    ['font/woff2', 'font/woff2'],
  ]),
  api: new Map([['application/json', MARKETING_OS_PILOT_JSON_TYPE]]),
  brief: new Map([['text/markdown', 'text/markdown; charset=utf-8']]),
};

/** Same-origin only. The document has no inline script or style, remote resource, form or plugin. */
export const MARKETING_OS_PILOT_PAGE_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  "frame-ancestors 'self'",
].join('; ');

export const MARKETING_OS_PILOT_BRIEF_CSP = "default-src 'none'; sandbox";
export const MARKETING_OS_PILOT_BRIEF_DISPOSITION = 'attachment; filename="site-health-brief.md"';
