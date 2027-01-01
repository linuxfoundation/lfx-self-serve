// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The routes behind `blockDuringImpersonation` whose path names a person, by username or email (#7869). Other routes that do
// are not covered. Case-insensitive, as Express routing is.
// `\/+` between segments, since a doubled slash still reaches the logs. Each pattern starts with a literal `/api`, never `\/+`,
// which would make a long run of slashes quadratic to scan on every request.
const PERSON_PATH_PATTERNS = [
  /(\/api\/+projects\/+[^/?#]+\/+permissions\/+)[^/?#]+/gi,
  /(\/api\/+orgs\/+[^/?#]+\/+lens\/+cla-groups\/+[^/?#]+\/+managers\/+)[^/?#]+/gi,
  // Matched only ahead of `/primary`, so `/emails/meeting-invite` stays readable.
  /(\/api\/+profile\/+emails\/+)[^/?#]+(?=\/+primary(?:[/?#]|$))/gi,
  // Marketing OS admin people path segments & free-text search query values.
  /(\/api\/+marketing-os\/+projects\/+[^/?#]+\/+admin\/+org\/+people\/+)[^/?#]+/gi,
  // The gateway path uses /api/admin directly, including in service errors and debug metadata.
  /(\/api\/+admin\/+org\/+people\/+)[^/?#]+/gi,
  /(\/api\/+marketing-os\/+projects\/+[^/?#]+\/+admin\/+[^#]*?[?&]search=)[^&#]*/gi,
];

/** Replaces the username or email in a request path or URL, so it can be logged. */
export function redactPersonPath(path: string): string {
  return PERSON_PATH_PATTERNS.reduce((redacted, pattern) => redacted.replace(pattern, '$1[redacted]'), path);
}
