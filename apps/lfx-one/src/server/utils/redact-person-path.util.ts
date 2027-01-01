// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// A deep import: the server logger loads this, and specs that mock the constants barrel load the logger.
import { PROFILE_ROUTE_SEGMENTS } from '@lfx-one/shared/constants/openprofile-redirects.constants';

// The routes whose path names a person, by username or email (#7869, #5473). A new route that does needs a pattern here.
// `:personKey`, `:memberId` and `:userId` are opaque ids and stay readable. Case-insensitive, as Express routing is.
// `\/+` between segments, since a doubled slash still reaches the logs. A pattern starts with a literal `/`, or is anchored with
// `^`: an unanchored leading `\/+` would make a long run of slashes quadratic to scan on every request.
const PERSON_PATH_PATTERNS = [
  /(\/api\/+projects\/+[^/?#]+\/+permissions\/+)[^/?#]+/gi,
  /(\/api\/+orgs\/+[^/?#]+\/+lens\/+cla-groups\/+[^/?#]+\/+managers\/+)[^/?#]+/gi,
  /(\/api\/+orgs\/+[^/?#]+\/+lens\/+access\/+users\/+)[^/?#]+/gi,
  /(\/api\/+orgs\/+[^/?#]+\/+lens\/+people\/+by-username\/+)[^/?#]+/gi,
  /(\/api\/+search\/+users\/+)[^/?#]+/gi,
  /(\/public\/+api\/+profile\/+)[^/?#]+/gi,
  // The public profile page. Anchored, so only the page itself matches and not a `/u/` segment further along.
  /^(\/+u\/+)[^/?#]+/gi,
  // The old public profile link, `/profile/<username>`: a single segment that Self Serve does not route itself.
  new RegExp(`^(\\/+profile\\/+)(?!(?:${[...PROFILE_ROUTE_SEGMENTS].join('|')})\\/*(?:[?#]|$))[^/?#]+(?=\\/*(?:[?#]|$))`, 'gi'),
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
  return PERSON_PATH_PATTERNS.reduce((redacted, pattern) => redacted.replace(pattern, '$1[person]'), path);
}
