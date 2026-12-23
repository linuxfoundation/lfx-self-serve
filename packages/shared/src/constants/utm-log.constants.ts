// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * UTM tag suffixes the server request log emits as plain fields (`utm_source` becomes `source`).
 * An allowlist: a caller cannot add arbitrary `utm_*` params to the log record.
 */
export const UTM_LOG_KEYS = ['source', 'medium', 'campaign', 'content'] as const;

/** Longest UTM value the request log emits, so a crafted tag cannot flood a log line. */
export const UTM_LOG_VALUE_MAX_LENGTH = 256;

/**
 * A credential query param inside a UTM value — `password`, `token`, `secret` and friends — as
 * `?`/`&` name `=`, case-insensitive, whose value is not already the redaction marker. The
 * `%3F`/`%26`/`%3D` forms catch one level of percent encoding, which is what a tag carrying a
 * quoted URL holds after the outer URL is decoded.
 */
export const UTM_LOG_CREDENTIAL_PARAM_PATTERN = /(?:[?&]|%3f|%26)(?:password|passcode|token|secret|access_token|refresh_token)(?:=|%3d)(?!redacted(?:[&#]|$))/i;
