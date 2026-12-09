// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * JSON and urlencoded body limit for `/public/api`, which accepts anonymous callers. The largest
 * legitimate public body is a vote-link response: 50 prompts of up to 5000 code points each. JSON
 * writes a control character or lone surrogate as a six-byte `\uXXXX` escape, so that ballot can
 * reach about 1.5 MB.
 */
export const PUBLIC_API_BODY_LIMIT = '2mb';

/**
 * JSON and urlencoded body limit for `/api`, which requires a session. Brand-kit logos are sized
 * against it (see `BRAND_KIT_MAX_LOGO_PAYLOAD_CHARS`), and newsletter and mailing-list bodies can
 * exceed 1 MB.
 */
export const API_BODY_LIMIT = '15mb';

/**
 * Longest an upload keeps its share of the upload budget (`upload-body.middleware.ts`) when its route
 * never ends the response. The timer starts before the body arrives, so it covers receiving the body
 * (Node's five-minute request timeout) plus the longest route work, a meeting upload's presign and
 * five-minute S3 PUT, with margin.
 */
export const UPLOAD_RESERVATION_MAX_HOLD_MS = 15 * 60 * 1000;

/** How long an upload body may send nothing before the request is dropped (`upload-body.middleware.ts`). */
export const UPLOAD_BODY_IDLE_MS = 30 * 1000;
