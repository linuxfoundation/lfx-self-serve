// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  PublicProfile,
  PublicProfileBadge,
  PublicProfileBasic,
  PublicProfileTechnicalContribution,
  PublicProfileYearContribution,
} from '@lfx-one/shared/interfaces';
// Deep import: the `utils` barrel pulls in @angular/forms, which fails to load under plain-Node vitest.
import { mapYearLabelToNumber, resolveAffiliationCompany } from '@lfx-one/shared/utils/public-profile.utils';
import { Request } from 'express';

import { PUBLIC_PROFILE_FETCH_TIMEOUT_MS, PUBLIC_PROFILE_SERVICE_NAME, PUBLIC_PROFILE_USERNAME_PATTERN, PUBLIC_PROFILES_BUCKET_URL_ENV } from '../constants';
import { MicroserviceError } from '../errors';
import { deriveAvatarUrl } from '../utils/avatar-url.util';
import { logger } from './logger.service';

/**
 * Resolves the public profiles bucket base URL from env, trimming trailing slashes.
 * Returns '' when unset/blank (no default); the caller treats '' as "not configured".
 */
export function getPublicProfilesBucketUrl(): string {
  return (process.env[PUBLIC_PROFILES_BUCKET_URL_ENV] || '').trim().replace(/\/+$/, '');
}

/**
 * Normalizes the artifact's public flag to a boolean. This is the sole privacy gate for an
 * anonymous endpoint, so it fails closed: the payload is released only when at least one flag
 * casing (IsPublic/isPublic) is present and every present casing is explicitly boolean `true`.
 * A missing, non-boolean, or conflicting flag (e.g. `{ IsPublic: true, isPublic: false }`)
 * resolves to `false` — artifacts exist for private profiles too, so anything but an unambiguous
 * opt-in must not leak.
 */
export function resolvePublicFlag(parsed: Record<string, unknown>): boolean {
  const keys = ['IsPublic', 'isPublic'] as const;
  const present = keys.filter((key) => Object.prototype.hasOwnProperty.call(parsed, key));
  return present.length > 0 && present.every((key) => parsed[key] === true);
}

/** Narrows an unknown to a string, or undefined when absent/non-string. */
function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** Narrows an unknown to a finite number, defaulting contribution counts to 0. */
function pickCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Narrows an unknown to a plain object for further field projection, or undefined. */
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

/** Narrows an unknown to an array of plain-object records, dropping non-object entries. */
function asRecordArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(asRecord).filter((entry): entry is Record<string, unknown> => entry !== undefined) : [];
}

// deriveAvatarUrl throws when CDN_URL_PREFIX is set but misconfigured (not an absolute http(s) URL) —
// that's the right behavior for the upload path (a real config error worth failing loudly), but this
// endpoint has no LogoURL-fallback signal for it, so a bad env var must degrade to "no avatarUrl"
// rather than 500 the whole public-profile response.
function safeDeriveAvatarUrl(username: string): string | undefined {
  try {
    return deriveAvatarUrl(username) || undefined;
  } catch {
    return undefined;
  }
}

function projectBasic(value: unknown, username?: string): PublicProfileBasic | undefined {
  const basic = asRecord(value);
  if (!basic) {
    return undefined;
  }
  // The public page renders at most one identity username (the hero's GitHub link picks the first
  // non-empty one), so project only that single username — never the full connected-identity list —
  // to keep this endpoint's render-only PII boundary intact.
  const firstUsername = asRecordArray(basic['Identities'])
    .map((identity) => pickString(identity['Username']))
    .find((identityUsername) => !!identityUsername && !!identityUsername.trim());
  return {
    Name: pickString(basic['Name']),
    LogoURL: pickString(basic['LogoURL']),
    avatarUrl: (username && safeDeriveAvatarUrl(username)) || undefined,
    LinkedInID: pickString(basic['LinkedInID']),
    GithubID: pickString(basic['GithubID']),
    Title: pickString(basic['Title']),
    Bio: pickString(basic['Bio']),
    AccountName: pickString(basic['AccountName']),
    AccountLogoURL: pickString(basic['AccountLogoURL']),
    Identities: firstUsername ? [{ Username: firstUsername }] : undefined,
  };
}

// Upstream leaves the top-level project counts at 0 and only fills the yearly `contributions[]` rows
// (relative `date` labels), so sum those rows per calendar year. Rows with an unrecognised label are
// dropped rather than guessed at.
function projectYearContributions(rows: Record<string, unknown>[], currentYear: number): PublicProfileYearContribution[] {
  const byYear = new Map<number, PublicProfileYearContribution>();
  for (const row of rows) {
    const year = mapYearLabelToNumber(row['date'], currentYear);
    if (year === undefined) {
      continue;
    }
    const entry = byYear.get(year) ?? { year, commits: 0, deleted: 0, added: 0, prs: 0, issues: 0 };
    entry.commits += pickCount(row['commits']);
    entry.deleted += pickCount(row['deleted']);
    entry.added += pickCount(row['added']);
    entry.prs += pickCount(row['prs']);
    entry.issues += pickCount(row['issues']);
    byYear.set(year, entry);
  }
  return [...byYear.values()].sort((a, b) => b.year - a.year);
}

function projectTechnicalContribution(value: unknown): PublicProfileTechnicalContribution | undefined {
  const contribution = asRecord(value);
  if (!contribution) {
    return undefined;
  }
  // The artifact has no generation timestamp, so relative labels resolve against the request year;
  // right after New Year they can be off by one until upstream regenerates it.
  const currentYear = new Date().getUTCFullYear();
  const projects = asRecordArray(contribution['projects']).map((project) => {
    const years = projectYearContributions(asRecordArray(project['contributions']), currentYear);
    // Older artifacts carry the totals at the top level; use them only when there are no yearly rows.
    const totals =
      years.length > 0
        ? {
            commits: years.reduce((sum, y) => sum + y.commits, 0),
            deleted: years.reduce((sum, y) => sum + y.deleted, 0),
            added: years.reduce((sum, y) => sum + y.added, 0),
            prs: years.reduce((sum, y) => sum + y.prs, 0),
            issues: years.reduce((sum, y) => sum + y.issues, 0),
          }
        : {
            commits: pickCount(project['commits']),
            deleted: pickCount(project['deleted']),
            added: pickCount(project['added']),
            prs: pickCount(project['prs']),
            issues: pickCount(project['issues']),
          };
    return {
      LogoURL: pickString(project['LogoURL']),
      Name: pickString(project['Name']),
      Slug: pickString(project['Slug']),
      ...totals,
      years,
    };
  });
  return { projects };
}

function projectBadges(value: unknown): PublicProfileBadge[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  return asRecordArray(value).map((badge) => ({
    Image: pickString(badge['Image']),
    Url: pickString(badge['Url']),
  }));
}

/**
 * Projects the raw S3 artifact down to the render-only allowlist — fail closed, so any field not
 * listed here never reaches the client. This is the sole PII boundary for the anonymous endpoint.
 */
export function projectPublicProfile(record: Record<string, unknown>, username?: string): PublicProfile {
  return {
    isPublic: resolvePublicFlag(record),
    basic: projectBasic(record['basic'], username),
    About: pickString(record['About']),
    technical_contribution: projectTechnicalContribution(record['technical_contribution']),
    badges: projectBadges(record['badges']),
  };
}

/**
 * Fetches a user's public profile artifact from S3 (no auth). Returns null when the username
 * is malformed or the artifact is missing (404); other failures throw a MicroserviceError.
 */
export class PublicProfileService {
  /**
   * Whether this person's published profile shows their company to anyone (#7800): the profile is public and Personal
   * information is on, which is what puts a company in the artifact. No published profile means no. A failed read
   * rejects, so a caller never takes it as visible. Logs nothing, since a bulk caller must not log usernames.
   */
  public async showsCompanyPublicly(username: string, signal: AbortSignal): Promise<boolean> {
    if (!PUBLIC_PROFILE_USERNAME_PATTERN.test(username)) return false;
    const bucketUrl = getPublicProfilesBucketUrl();
    if (!bucketUrl) {
      throw new MicroserviceError(`${PUBLIC_PROFILES_BUCKET_URL_ENV} is not configured`, 503, 'PUBLIC_PROFILES_NOT_CONFIGURED', {
        operation: 'get_public_company_visibility',
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    const upstream = await fetch(`${bucketUrl}/${encodeURIComponent(username)}.json`, { signal });
    if (upstream.status === 404 || upstream.status === 403) return false;
    if (!upstream.ok) {
      throw new MicroserviceError(`Public profile fetch failed: ${upstream.status}`, upstream.status, 'PUBLIC_PROFILE_FETCH_FAILED', {
        operation: 'get_public_company_visibility',
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    // Valid JSON of the wrong shape is a failed read, not "no company": a caller must not cache it as an answer.
    const record = asRecord(JSON.parse(await upstream.text()));
    if (!record) {
      throw new MicroserviceError('Public profile fetch failed: unexpected response shape from upstream', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation: 'get_public_company_visibility',
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }
    return resolvePublicFlag(record) && !!resolveAffiliationCompany(projectBasic(record['basic']));
  }

  public async getPublicProfile(req: Request, username: string): Promise<PublicProfile | null> {
    const operation = 'get_public_profile';

    if (!PUBLIC_PROFILE_USERNAME_PATTERN.test(username)) {
      logger.warning(req, operation, 'Rejected malformed username', { username });
      return null;
    }

    const bucketUrl = getPublicProfilesBucketUrl();
    if (!bucketUrl) {
      // No bucket configured for this environment — fail loudly and in isolation rather than
      // reading a wrong/default bucket. The app keeps running; only this endpoint is inert.
      logger.warning(req, operation, `Public profiles bucket not configured (${PUBLIC_PROFILES_BUCKET_URL_ENV} unset)`, { username });
      throw new MicroserviceError(`Public profile fetch failed: ${PUBLIC_PROFILES_BUCKET_URL_ENV} is not configured`, 503, 'PUBLIC_PROFILES_NOT_CONFIGURED', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    // Validate the operator-supplied bucket *base* (not the combined key URL) before fetching —
    // guards a misconfigured bucket value (malformed URL / non-http scheme), not user SSRF.
    // Parsing the base rather than the combined URL is what closes the empty-authority hole:
    // a bucket set to just `https://` collapses to `https:`, which `new URL()` rejects here,
    // whereas `new URL('https:/jane.json')` is lenient and would treat the username as the host.
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(bucketUrl);
    } catch {
      logger.warning(req, operation, `Public profiles bucket URL is malformed (${PUBLIC_PROFILES_BUCKET_URL_ENV})`, { bucket_url: bucketUrl, username });
      throw new MicroserviceError(`Public profile fetch failed: ${PUBLIC_PROFILES_BUCKET_URL_ENV} is malformed`, 503, 'PUBLIC_PROFILES_BUCKET_URL_INVALID', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      logger.warning(req, operation, `Public profiles bucket URL has an unsupported scheme (${PUBLIC_PROFILES_BUCKET_URL_ENV})`, {
        protocol: parsedUrl.protocol,
        username,
      });
      throw new MicroserviceError(
        `Public profile fetch failed: ${PUBLIC_PROFILES_BUCKET_URL_ENV} must use http or https`,
        503,
        'PUBLIC_PROFILES_BUCKET_URL_INVALID',
        {
          operation,
          service: PUBLIC_PROFILE_SERVICE_NAME,
        }
      );
    }

    // Build the object-key URL from the validated base. encodeURIComponent guards the key even
    // though the username pattern above already excludes path/traversal characters.
    const url = `${bucketUrl}/${encodeURIComponent(username)}.json`;

    logger.debug(req, operation, 'Fetching public profile artifact', { username });

    let upstream: Response;
    try {
      upstream = await fetch(url, { signal: AbortSignal.timeout(PUBLIC_PROFILE_FETCH_TIMEOUT_MS) });
    } catch (error: unknown) {
      if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
        logger.warning(req, operation, 'Public profile fetch timed out', { timeout_ms: PUBLIC_PROFILE_FETCH_TIMEOUT_MS, username });
        throw new MicroserviceError(`Public profile fetch failed: request timed out after ${PUBLIC_PROFILE_FETCH_TIMEOUT_MS}ms`, 504, 'UPSTREAM_TIMEOUT', {
          operation,
          service: PUBLIC_PROFILE_SERVICE_NAME,
        });
      }

      const cause = (error as (Error & { cause?: { code?: string } }) | undefined)?.cause;
      const networkCode = cause?.code ?? 'UPSTREAM_UNREACHABLE';
      const errorName = error instanceof Error ? error.name : 'UnknownError';

      // Keep the network diagnostics (name + code) in the server log, but throw a stable public
      // message/code: apiErrorHandler serializes MicroserviceError.message/.code into the response,
      // so raw fetch diagnostics (ENOTFOUND, ECONNREFUSED, TLS errors) must not reach anonymous callers.
      logger.warning(req, operation, 'Public profile fetch failed before response', { error_name: errorName, error_code: networkCode, username });
      throw new MicroserviceError('Public profile fetch failed: upstream unreachable', 502, 'UPSTREAM_UNREACHABLE', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    // A missing artifact is the normal "no public profile" case — surface as not-found, not an error.
    if (upstream.status === 404 || upstream.status === 403) {
      logger.debug(req, operation, 'Public profile artifact not found', { username, status: upstream.status });
      return null;
    }

    if (!upstream.ok) {
      // Log only the body length, never the raw body — this is a public PII-bearing artifact.
      const bodyLength = (await upstream.text().catch(() => '')).length;
      logger.warning(req, operation, 'Public profile fetch returned non-OK response', {
        status: upstream.status,
        status_text: upstream.statusText,
        body_length: bodyLength,
        username,
      });
      throw new MicroserviceError(`Public profile fetch failed: ${upstream.status} ${upstream.statusText}`, upstream.status, 'PUBLIC_PROFILE_FETCH_FAILED', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    const rawBody = await upstream.text();
    if (!rawBody.trim()) {
      logger.warning(req, operation, 'Public profile artifact was empty', { username });
      throw new MicroserviceError('Public profile fetch failed: empty response from upstream', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch (error: unknown) {
      // Log only the error name and body length, never the error object — Node's JSON.parse
      // SyntaxError message embeds a snippet of the input, which may hold private profile data.
      const errorName = error instanceof Error ? error.name : 'UnknownError';
      logger.warning(req, operation, 'Public profile artifact was invalid JSON', { error_name: errorName, body_length: rawBody.length, username });
      throw new MicroserviceError('Public profile fetch failed: invalid JSON response from upstream', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    // Valid JSON can still be the wrong shape (null / array / primitive). Reject anything that
    // isn't a plain object rather than crashing on the flag lookup or spreading a non-object
    // into a "public" payload. Log only the body length, never the raw body.
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      logger.warning(req, operation, 'Public profile artifact was not a JSON object', { body_length: rawBody.length, username });
      throw new MicroserviceError('Public profile fetch failed: unexpected response shape from upstream', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation,
        service: PUBLIC_PROFILE_SERVICE_NAME,
      });
    }

    const record = parsed as Record<string, unknown>;
    return projectPublicProfile(record, username);
  }
}
