// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The guarded routes whose path names a person by username or email (#7869). Case-insensitive, as Express routing is.
const PERSON_PATH_PATTERN = /(\/api\/(?:projects\/[^/?#]+\/permissions|orgs\/[^/?#]+\/lens\/cla-groups\/[^/?#]+\/managers)\/)[^/?#]+/gi;

/** Replaces the username or email in a request path or URL, so it can be logged. */
export function redactPersonPath(path: string): string {
  return path.replace(PERSON_PATH_PATTERN, '$1[redacted]');
}
