// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_SOURCE_BACKFILL,
  ORG_SEARCH_COMPANY_DOMAIN_MAX_LENGTH,
  ORG_SEARCH_COMPANY_DOMAIN_REGEX,
  ORG_SEARCH_COMPANY_WEBSITE_MAX_LENGTH,
} from '../constants/events.constants';
import { toLocalDateOnlyString } from './date-time.utils';
import { sanitizeFilename } from './file.utils';

/** The exact character set Snowflake's `TRIM(EVENT_SOURCE, ' \t\n\r')` strips. */
const SQL_TRIM_CHARS = ' \t\n\r';

/**
 * True when an event registration row came from the CSV backfill import.
 *
 * Lowercased and whitespace-stripped on purpose: the value originates in hand-maintained import
 * data, so casing and stray whitespace drift.
 *
 * The stripped set is deliberately the four characters `' \t\n\r'` rather than whatever
 * `String.prototype.trim()` happens to cover. This must agree exactly with the
 * `LOWER(TRIM(EVENT_SOURCE, ' \t\n\r'))` comparison in EventsService.isPastEventSql(), or a row can
 * land in one tab while carrying the other tab's status. `trim()` strips a strict superset —
 * vertical tab, form feed, NBSP (U+00A0), BOM (U+FEFF), U+2028/2029, U+3000 and more — and
 * Snowflake has no equivalent character class, so parity is only reachable by narrowing this side.
 *
 * Consequence: a source value padded with one of those exotic characters matches on neither side,
 * so the row falls to the `ELSE` branch and keeps the stored IS_PAST_EVENT — the pre-fix behaviour,
 * which is the safe direction to fail in.
 *
 * This parity requirement only binds callers mirroring isPastEventSql() against Snowflake. A
 * JS-only caller (no SQL counterpart) may pre-trim with String.prototype.trim() before calling.
 *
 * Trimmed with index scans rather than an anchored `[ \t\n\r]+$` regex, which backtracks in
 * quadratic time on a long whitespace run that is not at the end of the string.
 */
export function isBackfillEventSource(source: string | null | undefined): boolean {
  if (source == null) {
    return false;
  }
  let start = 0;
  let end = source.length;
  while (start < end && SQL_TRIM_CHARS.includes(source[start])) {
    start++;
  }
  while (end > start && SQL_TRIM_CHARS.includes(source[end - 1])) {
    end--;
  }
  return source.slice(start, end).toLowerCase() === EVENT_SOURCE_BACKFILL;
}

/** Overall certificate filename length budget, matching the `sanitizeFilename()` call below. */
const MAX_FILENAME_LENGTH = 150;
const CERTIFICATE_PREFIX = 'certificate-of-attendance';
const CERTIFICATE_EXTENSION = '.pdf';

/**
 * Unicode-aware slug for a filename: keeps letters, digits, and combining marks
 * from any script (unlike the ASCII-only `slugify()` in string.utils.ts). Marks matter for
 * scripts like Devanagari, where they're required characters, not decoration — dropping them
 * (as a `\p{L}`/`\p{N}`-only filter would) reduces e.g. "हिन्दी" to the unreadable "ह-न-द" and can
 * collide distinct names. It does not cap the length; the certificate name runs `sanitizeFilename()` over its result.
 */
export function slugifyEventName(text: string): string {
  const slug = text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-');
  const start = slug.startsWith('-') ? 1 : 0;
  const end = slug.endsWith('-') ? slug.length - 1 : slug.length;
  return slug.slice(start, end);
}

/**
 * Truncate `text` to at most `maxLength` UTF-16 code units without splitting a surrogate pair.
 * Iterating by `for...of` walks whole code points, so an astral character (e.g. `𐐀`, itself a
 * surrogate pair) is either kept whole or dropped entirely — never left as an unpaired trailing
 * high surrogate, which would otherwise make `encodeURIComponent` throw downstream.
 */
function truncateByCodePoint(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  let result = '';
  for (const codePoint of text) {
    if (result.length + codePoint.length > maxLength) break;
    result += codePoint;
  }
  return result;
}

/**
 * Local calendar-date `YYYY-MM-DD` for a timestamp, matching the date `CertificateService` prints
 * in the PDF body (also derived from local `Date` getters) so the filename and the certificate
 * text never disagree. Returns '' when missing/unparseable.
 */
function toDateStamp(value: Date | string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  return toLocalDateOnlyString(date);
}

/**
 * Build the download filename for a Certificate of Attendance PDF, e.g.
 * "certificate-of-attendance-kubecon-cloudnativecon-na-2025-2025-11-10.pdf". Falls back to
 * `eventId` when the event name and start date are both unavailable, so the file always has a
 * discriminator.
 */
export function buildCertificateFileName(eventName: string | null | undefined, startDate: Date | string | null | undefined, eventId: string): string {
  const dateStamp = toDateStamp(startDate);

  // Budget the name slug against the *NFD-normalized* form — the same normalization
  // `sanitizeFilename()` applies below — so a decomposable character (e.g. "é" → "e" + "´")
  // can't grow past this count later and crowd the date suffix out of sanitizeFilename's own
  // trailing truncation.
  const suffix = dateStamp ? `-${dateStamp}` : '';
  const nameBudget = Math.max(0, MAX_FILENAME_LENGTH - CERTIFICATE_PREFIX.length - 1 - suffix.length - CERTIFICATE_EXTENSION.length);
  const nameSlug = eventName ? truncateByCodePoint(slugifyEventName(eventName).normalize('NFD'), nameBudget) : '';

  const parts = [CERTIFICATE_PREFIX];
  if (nameSlug) parts.push(nameSlug);
  if (dateStamp) parts.push(dateStamp);
  if (!nameSlug && !dateStamp) parts.push(eventId);

  return sanitizeFilename(`${parts.join('-')}${CERTIFICATE_EXTENSION}`, MAX_FILENAME_LENGTH);
}

const VISA_LETTER_PREFIX = 'visa-letter';

/**
 * Build the download filename for a visa support letter, e.g.
 * "visa-letter-kubecon-india-2026-jane-doe.pdf". Falls back to `eventId` when no event name or
 * attendee name is available, so the file always has a discriminator.
 */
export function buildVisaLetterFileName(eventName: string | null | undefined, attendeeName: string | null | undefined, eventId: string): string {
  // Attendee gets up to a third of the budget so a long event name can't crowd it out entirely.
  const budget = MAX_FILENAME_LENGTH - VISA_LETTER_PREFIX.length - CERTIFICATE_EXTENSION.length - 2;
  const attendeeSlug = attendeeName ? truncateByCodePoint(slugifyEventName(attendeeName).normalize('NFD'), Math.floor(budget / 3)) : '';
  const eventSlug = eventName ? truncateByCodePoint(slugifyEventName(eventName).normalize('NFD'), budget - attendeeSlug.length) : '';

  const parts = [VISA_LETTER_PREFIX];
  if (eventSlug) parts.push(eventSlug);
  if (attendeeSlug) parts.push(attendeeSlug);
  if (!eventSlug && !attendeeSlug) parts.push(eventId);

  return sanitizeFilename(`${parts.join('-')}${CERTIFICATE_EXTENSION}`, MAX_FILENAME_LENGTH);
}

/**
 * Reduces a company website to the lowercase host organization-service stores and compares websites on: drops the
 * scheme, a `www.` prefix, any port, path, query and fragment, e.g. `HTTPS://www.Acme.example/about` → `acme.example`.
 */
export function normalizeCompanyWebsite(website: string): string {
  const trimmed = website.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let host: string;
  try {
    host = new URL(withScheme).hostname;
  } catch {
    host = trimmed.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  }
  return host.toLowerCase().replace(/^www\./, '');
}

/**
 * True when `website` is a bare domain or an http(s) URL whose host organization-service accepts as a company domain
 * (`ORG_SEARCH_COMPANY_DOMAIN_REGEX`). As in the earlier company form, the scheme is optional, and no `@` or `:` may
 * appear after it, so an email address, another scheme (`mailto:`, `ftp://`) or a port is refused. Shared by the Add
 * Company dialog and the server, so both refuse the same values.
 */
export function isValidCompanyWebsite(website: string): boolean {
  const trimmed = website.trim();
  if (!trimmed || trimmed.length > ORG_SEARCH_COMPANY_WEBSITE_MAX_LENGTH || /\s/.test(trimmed)) {
    return false;
  }
  if (/[@:]/.test(trimmed.replace(/^https?:\/\//i, ''))) {
    return false;
  }
  const domain = normalizeCompanyWebsite(trimmed);
  return (
    domain.length <= ORG_SEARCH_COMPANY_DOMAIN_MAX_LENGTH && ORG_SEARCH_COMPANY_DOMAIN_REGEX.test(domain) && !domain.startsWith('-') && !domain.endsWith('-')
  );
}
