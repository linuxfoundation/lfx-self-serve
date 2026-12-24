// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MEETING_INVITE_PRIMARY_SENTINEL } from '../constants/profile.constants';
import { EMAIL_REGEX, MAILTO_SAFE_EMAIL_REGEX } from '../constants/regex.constants';
import type { EmailListParseResult, NamedEmailAddress } from '../interfaces';

/** True when `value` is a syntactically valid email address. Trims before testing. */
export function isValidEmail(value: string | null | undefined): boolean {
  if (!value) {
    return false;
  }
  return EMAIL_REGEX.test(value.trim());
}

/**
 * True when `value` is a plain single-recipient address that can be placed verbatim after `mailto:`
 * without adding recipients or header fields. Does not trim: the exact tested string is the one a
 * caller may interpolate. Use before building any `mailto:` href from upstream data.
 */
export function isMailtoSafeEmail(value: string | null | undefined): boolean {
  return !!value && MAILTO_SAFE_EMAIL_REGEX.test(value);
}

/**
 * True when two email addresses refer to the same mailbox, ignoring case and
 * surrounding whitespace. Use whenever addresses from different upstreams are
 * compared — e.g. an Auth0 email list against a v1/SFDC email record, which can
 * legitimately differ in casing.
 */
export function emailsEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) {
    return false;
  }
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Same shape as EMAIL_REGEX but unanchored + global, so it can find every address embedded in a
// larger string (e.g. upstream error copy) rather than testing the whole string as one address.
// Quantifiers are length-bounded (RFC 5321 local-part/label limits) so a long run of non-matching
// characters can't trigger the polynomial backtracking the unbounded version was vulnerable to.
const EMBEDDED_EMAIL_REGEX = /[^\s@]{1,64}@[^\s@.]{1,63}(?:\.[^\s@.]{1,63})+/g;

/**
 * Replace every email address embedded in `text` with `[redacted-email]`. Some upstream error
 * copy (e.g. meeting-invite validation failures) includes the mailbox in the message — this keeps
 * that text safe to pass to WARN-level logs, which persist in production.
 */
export function redactEmailAddresses(text: string | null | undefined): string {
  if (!text) {
    return text ?? '';
  }
  return text.replace(EMBEDDED_EMAIL_REGEX, '[redacted-email]');
}

/**
 * Mask an address for a structured-log field: the mailbox becomes `***`, the domain survives
 * (`ada@example.com` → `***@example.com`). Use for any `email` metadata passed to the logger —
 * neither `SENSITIVE_FIELDS` nor `server-logger`'s `redact.paths` covers email, so an unmasked
 * address is retained indefinitely by the log destination
 * (docs/reviews/knowledge-base/security.md § security/pii-in-logs-and-identifiers).
 *
 * The domain is deliberately kept: directory-lookup failures cluster by domain, which is the
 * signal these logs exist to provide, and a domain alone does not identify a person. Anything
 * without a single `@` is not an address and collapses to `[redacted-email]` rather than leaking
 * an unrecognised shape.
 */
export function maskEmailForLogs(email: string | null | undefined): string {
  const trimmed = (email ?? '').trim();

  if (!trimmed) {
    return '(none)';
  }

  const at = trimmed.lastIndexOf('@');

  if (at <= 0 || at === trimmed.length - 1 || trimmed.indexOf('@') !== at) {
    return '[redacted-email]';
  }

  return `***@${trimmed.slice(at + 1).toLowerCase()}`;
}

/**
 * Mask an address for display to someone who may not own it, e.g. on a page opened from a forwarded
 * invite link: enough to recognise your own address, not enough to read someone else's
 * (`jane.doe+news@example.org` → `ja***@exam***.org`). The local part keeps two characters (one
 * when it is two or three long); the host before the last dot keeps four (one when it is two to six
 * long); a one-character part shows nothing, so `***` never stands in front of a complete part. The
 * top-level domain stays. Anything that is not a single-`@` address with a dotted domain collapses
 * to `***`.
 */
export function maskEmailForDisplay(email: string | null | undefined): string {
  const trimmed = (email ?? '').trim();
  const at = trimmed.indexOf('@');
  if (at <= 0 || at !== trimmed.lastIndexOf('@')) {
    return '***';
  }

  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1).toLowerCase();
  const dot = domain.lastIndexOf('.');
  if (dot <= 0 || dot === domain.length - 1) {
    return '***';
  }

  const host = domain.slice(0, dot);
  const tld = domain.slice(dot + 1);
  const shownLocal = local.slice(0, visiblePrefixLength(local.length, 3, 2));
  const shownHost = host.slice(0, visiblePrefixLength(host.length, 6, 4));
  return `${shownLocal}***@${shownHost}***.${tld}`;
}

/** How many leading characters of a `length`-long address part to show: `longKeep` above `shortMax`, one for a short part, none for a single character. */
function visiblePrefixLength(length: number, shortMax: number, longKeep: number): number {
  if (length <= 1) {
    return 0;
  }
  return length > shortMax ? longKeep : 1;
}

/**
 * Mask a directory identifier for a structured-log field. An identifier is normally a username,
 * which is not sensitive and stays readable — the whole point of logging it. It can also *be* the
 * address: the NATS sub/username equals the email for some accounts (see the note at
 * `project.service.ts` on the sub equalling the email, and manually-added users whose backend
 * identifier is their address), and then it carries exactly the PII `maskEmailForLogs` exists to
 * keep out of logs.
 *
 * Masking on the value's shape rather than the field's name is deliberate: the same identifier
 * reaches the logger under `username`, `sub`, `resolved_username`, and an error `resourceId`, so a
 * per-field rule is defeated by the next differently-named key.
 */
export function maskIdentifierForLogs(identifier: string | null | undefined): string {
  const trimmed = (identifier ?? '').trim();

  if (!trimmed) {
    return '(none)';
  }

  return trimmed.includes('@') ? maskEmailForLogs(trimmed) : trimmed;
}

/**
 * True when `value` is the meeting-service "clear the override" sentinel rather than an address.
 * The upstream match is case-insensitive, so mirror that here — callers use this to skip the
 * address-format validation that would otherwise reject the sentinel.
 */
export function isMeetingInvitePrimarySentinel(value: string | null | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === MEETING_INVITE_PRIMARY_SENTINEL;
}

/**
 * Parse a free-text blob of bare email addresses (the project application's formation list) into normalized,
 * de-duplicated buckets. Add Member input goes through `parseMemberEmailList`.
 *
 * Addresses may be separated by any mix of commas, semicolons, whitespace, or
 * newlines — the formats people paste from spreadsheets, "To:" lines, and lists.
 * Each token is trimmed and lowercased before validation and de-duplication, so
 * casing and surrounding whitespace never produce a false duplicate or a false
 * distinct address. Order is preserved (first-seen) so the preview matches input.
 */
export function parseEmailList(raw: string | null | undefined): EmailListParseResult {
  const result: EmailListParseResult = { valid: [], invalid: [], duplicates: [] };
  if (!raw) {
    return result;
  }

  const seen = new Set<string>();
  const duplicatesSeen = new Set<string>();

  for (const token of raw.split(/[\s,;]+/)) {
    const trimmed = token.trim();
    if (!trimmed) {
      continue;
    }

    const normalized = trimmed.toLowerCase();
    if (!EMAIL_REGEX.test(normalized)) {
      result.invalid.push(trimmed);
      continue;
    }

    if (seen.has(normalized)) {
      // Report each duplicate once. Track reported dups in a Set rather than
      // scanning result.duplicates (avoids O(n²) on large pastes).
      if (!duplicatesSeen.has(normalized)) {
        duplicatesSeen.add(normalized);
        result.duplicates.push(normalized);
      }
      continue;
    }

    seen.add(normalized);
    result.valid.push(normalized);
  }

  return result;
}

/**
 * Read every address-like token out of a pasted guest list, in order: `Name <email>` entries keep their name, and the rest of the text is
 * split on commas, semicolons and whitespace, keeping the tokens with an `@`. Tokens are not validated or de-duplicated here.
 */
export function parseNamedEmailList(raw: string | null | undefined): NamedEmailAddress[] {
  return segmentNamedEmailText(raw).flatMap((segment) => ('email' in segment ? [segment] : bareAddresses(segment.text)));
}

/**
 * Split pasted text into its `Name <email>` entries and the text between them, in order, for callers that also report the tokens
 * {@link parseNamedEmailList} drops.
 */
export function segmentNamedEmailText(raw: string | null | undefined): (NamedEmailAddress | { text: string })[] {
  const text = raw ?? '';
  const segments: (NamedEmailAddress | { text: string })[] = [];
  let cursor = 0;

  for (const match of text.matchAll(/<([^<>\s]{1,320})>/g)) {
    const { rest, name } = splitTrailingName(text.slice(cursor, match.index));
    segments.push({ text: rest }, { name, email: match[1] });
    cursor = match.index + match[0].length;
  }

  segments.push({ text: text.slice(cursor) });
  return segments;
}

/** Splits the display name off the end of the text before a `<email>`: a quoted name whole, else back to a separator or a bare address. */
function splitTrailingName(before: string): { rest: string; name: string } {
  const trimmed = before.trimEnd();
  if (trimmed.endsWith('"')) {
    const open = trimmed.lastIndexOf('"', trimmed.length - 2);
    if (open >= 0) {
      return { rest: trimmed.slice(0, open), name: trimmed.slice(open + 1, -1).trim() };
    }
  }

  const split = Math.max(before.lastIndexOf(','), before.lastIndexOf(';'), before.lastIndexOf('\n'));
  const words = before.slice(split + 1).split(/\s+/);
  const lastAddress = words.map((word) => word.includes('@')).lastIndexOf(true);
  return {
    rest: `${before.slice(0, split + 1)} ${words.slice(0, lastAddress + 1).join(' ')}`,
    name: trimWrapping(words.slice(lastAddress + 1).join(' '), '"\'', '"\''),
  };
}

function bareAddresses(text: string): NamedEmailAddress[] {
  return text
    .split(/[\s,;]+/)
    .map((token) => unquote(trimWrapping(token, '<([', '>)].:')))
    .filter((token) => token.includes('@'))
    .map((email) => ({ name: '', email }));
}

/** Drops one matching pair of quotes; a lone apostrophe can be part of the address. */
function unquote(token: string): string {
  const quoted = token.length > 1 && (token[0] === '"' || token[0] === "'") && token.endsWith(token[0]);
  return quoted ? token.slice(1, -1) : token;
}

/** Drops leading characters in `head` and trailing ones in `tail`; a loop, as an end-anchored regex backtracks on long runs. */
export function trimWrapping(value: string, head: string, tail: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && head.includes(value[start])) start++;
  while (end > start && tail.includes(value[end - 1])) end--;
  return value.slice(start, end).trim();
}
