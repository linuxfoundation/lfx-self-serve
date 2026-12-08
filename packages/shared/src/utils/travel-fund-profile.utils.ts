// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// No Angular imports: the server and e2e deep-import this file.
import {
  TRAVEL_FUND_GITHUB_HANDLE_REGEX,
  TRAVEL_FUND_LINKEDIN_SLUG_REGEX,
  TRAVEL_FUND_LINKEDIN_URL_PREFIX_REGEX,
  TRAVEL_FUND_WEBSITE_MAX_LENGTH,
  TRAVEL_FUND_WEBSITE_URL_REGEX,
} from '../constants/events.constants';

/** Bare LinkedIn slug from a full URL (`www.` or country subdomain, `/in/` or `/pub/`) or an already-bare slug. */
export function normalizeLinkedinHandle(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .replace(TRAVEL_FUND_LINKEDIN_URL_PREFIX_REGEX, '')
    .replace(/\/+$/, '');
}

/** Bare GitHub username from a `github.com` URL, an `@handle` or an already-bare handle. */
export function normalizeGithubHandle(value: string | null | undefined): string {
  return String(value ?? '')
    .trim()
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\/+$/, '');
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

/** Empty is valid (the website is optional); otherwise an http(s) URL with a dotted host. */
export function isValidWebsiteUrl(value: string | null | undefined): boolean {
  if (!value) return true;
  return TRAVEL_FUND_WEBSITE_URL_REGEX.test(String(value).trim());
}

/** Whether a website value fits the length user-service accepts. */
export function isWebsiteUrlWithinMaxLength(value: string | null | undefined): boolean {
  return String(value ?? '').length <= TRAVEL_FUND_WEBSITE_MAX_LENGTH;
}

/** `githubHandle` as user-service stores it, or '' without a username. */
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
