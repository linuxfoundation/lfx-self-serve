// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// No Angular imports: events.service.spec.ts loads this file directly with vi.importActual, outside Angular.
import {
  TRAVEL_FUND_GITHUB_HANDLE_REGEX,
  TRAVEL_FUND_LINKEDIN_SLUG_REGEX,
  TRAVEL_FUND_LINKEDIN_URL_PREFIX_REGEX,
  TRAVEL_FUND_WEBSITE_MAX_LENGTH,
  TRAVEL_FUND_WEBSITE_SCHEME_REGEX,
} from '../constants/events.constants';

/**
 * Bare LinkedIn slug from a full URL (`www.` or country subdomain, `/in/` or `/pub/`) or an already-bare slug.
 *
 * A pasted profile URL keeps only its first path segment, so the `?utm_…` query LinkedIn's share links add, a
 * `#` fragment or a sub-page such as `/details/experience/` no longer leaves the field invalid. Any value
 * myprofile's normalizer turned into a valid slug still gives that same slug, so user-service receives the
 * same `publicProfileLink`; only links myprofile rejected are now accepted. A value that isn't a LinkedIn URL
 * is only trimmed of trailing slashes, as before.
 */
export function normalizeLinkedinHandle(value: string | null | undefined): string {
  const trimmed = String(value ?? '').trim();
  const path = trimmed.replace(TRAVEL_FUND_LINKEDIN_URL_PREFIX_REGEX, '');
  if (path === trimmed) return withoutTrailingSlashes(trimmed);

  const slugEnd = path.search(/[/?#]/);
  return slugEnd === -1 ? path : path.slice(0, slugEnd);
}

/** Bare GitHub username from a `github.com` URL, an `@handle` or an already-bare handle. */
export function normalizeGithubHandle(value: string | null | undefined): string {
  return withoutTrailingSlashes(
    String(value ?? '')
      .trim()
      .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
      .replace(/^@/, '')
  );
}

/** Empty is valid (the GitHub account's presence is checked separately); otherwise GitHub's username rules. */
export function isValidGithubHandle(value: string | null | undefined): boolean {
  if (!value) return true;
  return TRAVEL_FUND_GITHUB_HANDLE_REGEX.test(String(value).trim());
}

/** Empty is valid (LinkedIn is optional); otherwise a bare vanity slug. */
export function isValidLinkedinHandle(value: string | null | undefined): boolean {
  if (!value) return true;
  return TRAVEL_FUND_LINKEDIN_SLUG_REGEX.test(String(value).trim());
}

/**
 * Empty is valid (the website is optional); otherwise an http(s) URL with a dotted host. Accepts exactly
 * what myprofile's `/^https?:\/\/[^\s./:]+(?:\.[^\s./:]+)+(?:[/?#]\S*)?$/i` accepts, checked in one pass
 * instead: that pattern backtracks polynomially on long input, because a host label may contain the `?`
 * or `#` that can also start the path.
 */
export function isValidWebsiteUrl(value: string | null | undefined): boolean {
  if (!value) return true;
  const url = String(value).trim();
  const scheme = TRAVEL_FUND_WEBSITE_SCHEME_REGEX.exec(url);
  return !!scheme && isDottedHostThenPath(url.slice(scheme[0].length));
}

/** Whether a website value fits the length user-service accepts. */
export function isWebsiteUrlWithinMaxLength(value: string | null | undefined): boolean {
  return String(value ?? '').length <= TRAVEL_FUND_WEBSITE_MAX_LENGTH;
}

/**
 * `githubHandle` as myprofile sends it to user-service: the full profile URL, not the bare username
 * (myprofile `frontend/src/views/TravelFundApplication.vue` `buildLetterPayload()`), or '' without a username.
 */
export function buildTravelFundGithubHandle(githubUsername: string | null | undefined): string {
  const handle = normalizeGithubHandle(githubUsername);
  return handle ? `https://github.com/${handle}` : '';
}

/**
 * The single `publicProfileLink` URL: the website, else the LinkedIn profile, else the GitHub profile.
 * The website wins because it is the only value the applicant typed in full; LinkedIn outranks GitHub
 * because GitHub also travels in its own `githubHandle` field.
 */
export function buildTravelFundPublicProfileLink(
  websiteUrl: string | null | undefined,
  linkedinHandle: string | null | undefined,
  githubUsername: string | null | undefined
): string {
  const website = String(websiteUrl ?? '').trim();
  if (website) return website;
  const linkedin = normalizeLinkedinHandle(linkedinHandle);
  if (linkedin) return `https://www.linkedin.com/in/${linkedin}/`;
  return buildTravelFundGithubHandle(githubUsername);
}

/** The value without trailing `/` characters, trimmed in a loop rather than with `/\/+$/`, which backtracks on long runs of `/`. */
function withoutTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') end--;
  return value.slice(0, end);
}

/**
 * Whether `rest` (the URL after its scheme) is a host of at least two dot-separated labels, optionally
 * followed by a path that starts with `/`, `?` or `#`, with no whitespace anywhere. A label is one or more
 * characters other than `.`, `/` and `:`, so it may contain `?` or `#`: the path can start at any of them
 * once the host so far is complete, and the first such point decides.
 */
function isDottedHostThenPath(rest: string): boolean {
  if (/\s/.test(rest)) return false;

  let labels = 1;
  let labelLength = 0;
  for (const char of rest) {
    const startsPath = char === '/' || char === '?' || char === '#';
    if (startsPath && labels >= 2 && labelLength > 0) return true;
    if (char === '/' || char === ':') return false;
    if (char === '.') {
      if (labelLength === 0) return false;
      labels++;
      labelLength = 0;
    } else {
      labelLength++;
    }
  }
  return labels >= 2 && labelLength > 0;
}
