// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * JSON and urlencoded body limit for `/public/api`, which accepts anonymous callers. The largest
 * legitimate public body is a vote-link response (50 prompts of up to 5000 characters each), which
 * stays under this in UTF-8.
 */
export const PUBLIC_API_BODY_LIMIT = '1mb';

/**
 * JSON and urlencoded body limit for `/api`, which requires a session. Brand-kit logos are sized
 * against it (see `BRAND_KIT_MAX_LOGO_PAYLOAD_CHARS`), and newsletter and mailing-list bodies can
 * exceed 1 MB.
 */
export const API_BODY_LIMIT = '15mb';
