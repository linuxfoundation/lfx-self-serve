// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * UTM tag suffixes the server request log emits as plain fields (`utm_source` becomes `source`).
 * An allowlist: a caller cannot add arbitrary `utm_*` params to the log record.
 */
export const UTM_LOG_KEYS = ['source', 'medium', 'campaign', 'content'] as const;
