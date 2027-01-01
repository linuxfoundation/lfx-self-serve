// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CREDENTIAL_REDACTION_MARKER,
  CREDENTIAL_REDACTION_MAX_URL_DEPTH,
  INVITE_TOKEN_QUERY_PARAM,
  MEETING_PASSWORD_QUERY_PARAMS,
} from '../constants/credential-redaction.constants';
import { EVENT_REGISTER_DISCOUNT_CODE_PARAM } from '../constants/event-service-registration.constants';
import { isInviteLandingPath, isMentorshipMentorInvitePath } from './url.utils';

const RETURN_TO_QUERY_PARAM = 'returnTo';

/** `value` cut before its query string: what a nested URL past {@link CREDENTIAL_REDACTION_MAX_URL_DEPTH} becomes. */
function withoutQuery(value: string): string {
  const queryIndex = value.indexOf('?');
  return queryIndex < 0 ? value : value.slice(0, queryIndex);
}

/**
 * Passes every query entry of `parsed` through `redactValue` and writes the results back, keeping
 * each entry in its place. A key can appear more than once, so each of its values is seen and none
 * is dropped, which `searchParams.get`/`set` would do.
 *
 * `redactValue` returns the replacement value, or `null` to leave the entry alone. Any replacement
 * counts as a redaction, even one equal to the value it replaces: a credential param that already
 * reads as the marker is still reported, which Session Replay's gate relies on. Returns whether
 * anything was redacted; `parsed` is left untouched when nothing was.
 */
function redactQueryValues(parsed: URL, redactValue: (key: string, value: string) => string | null): boolean {
  let redacted = false;
  const entries = [...parsed.searchParams].map(([key, value]): [string, string] => {
    const next = redactValue(key, value);
    if (next === null) {
      return [key, value];
    }
    redacted = true;
    return [key, next];
  });
  if (redacted) {
    parsed.search = new URLSearchParams(entries).toString();
  }
  return redacted;
}

/** `value` with nested credentials redacted by `redactNested`, or `null` when that changes nothing. */
function changedOrNull(value: string, redactNested: (nested: string) => string): string | null {
  const next = redactNested(value);
  return next === value ? null : next;
}

/**
 * Returns `url` with the invite `token` query param replaced by a marker, or unchanged when the
 * path is not an invite page or the param is absent. The invite pages are the LFID invite landing
 * (`/invite?token=…`) and the mentorship mentor-invite page (`/mentorship/mentor/invites?token=…`).
 *
 * Called from Datadog RUM `beforeSend` so the credential never reaches the analytics sink
 * (GH-2290), and from the server request log.
 * A relative `url` comes back relative. A `returnTo` param holding an invite URL (the login and
 * auth-error redirects carry one), or any other param holding a nested URL, is redacted the same
 * way, up to {@link CREDENTIAL_REDACTION_MAX_URL_DEPTH} levels deep; a nested URL deeper than that
 * loses its query. Every value of a repeated param is redacted, and every entry is kept.
 */
export function redactInviteToken(url: string, base?: string): string {
  return redactInviteTokenAt(url, base, 0);
}

function redactInviteTokenAt(url: string, base: string | undefined, depth: number): string {
  try {
    const parsed = new URL(url, base);
    const isInvitePath = isInviteLandingPath(parsed.pathname) || isMentorshipMentorInvitePath(parsed.pathname);
    const redacted = redactQueryValues(parsed, (key, value) => {
      if (isInvitePath && key === INVITE_TOKEN_QUERY_PARAM) {
        return CREDENTIAL_REDACTION_MARKER;
      }
      // `returnTo` is followed whatever it holds, as it always was; any other param only when it
      // holds a nested URL with a query, as the passcode and proxy redactors do.
      if ((key === RETURN_TO_QUERY_PARAM && value) || isNestedUrlWithQuery(value)) {
        return changedOrNull(value, (nested) =>
          depth < CREDENTIAL_REDACTION_MAX_URL_DEPTH ? redactInviteTokenAt(nested, parsed.origin, depth + 1) : withoutQuery(nested)
        );
      }
      return null;
    });
    if (!redacted) {
      return url;
    }
    return url.startsWith('/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    const queryMarker = `?${INVITE_TOKEN_QUERY_PARAM}=`;
    const extraMarker = `&${INVITE_TOKEN_QUERY_PARAM}=`;
    if (!url.includes(queryMarker) && !url.includes(extraMarker)) {
      return url;
    }
    return url.split('?')[0];
  }
}

const MEETING_PASSWORD_PARAM_PATTERN = new RegExp(`[?&](${MEETING_PASSWORD_QUERY_PARAMS.join('|')})=`, 'i');

function isMeetingPasswordParam(key: string): boolean {
  return (MEETING_PASSWORD_QUERY_PARAMS as readonly string[]).includes(key.toLowerCase());
}

// A `?`/`&` and `=` may each be percent-encoded, once per level of nesting (`%3F`, `%253F`, …), when
// the URL quoted is itself the value of another URL's param. The value ends at the next delimiter,
// encoded or not, at a closing parenthesis, or before a stack frame's trailing `:line:column`.
// Repetition is bounded so a crafted run of `%2525…` cannot make matching quadratic.
const ENCODED_PREFIX = '%(?:25){0,3}';
const MEETING_PASSWORD_IN_TEXT_PATTERN = new RegExp(
  `((?:[?&]|${ENCODED_PREFIX}(?:3F|26))(?:${MEETING_PASSWORD_QUERY_PARAMS.join('|')})(?:=|${ENCODED_PREFIX}3D))` +
    `(?:(?!${ENCODED_PREFIX}(?:26|23)|:\\d+:\\d+(?![^\\s"'<>()]))[^&#\\s"'<>()])*`,
  'gi'
);

/** Runs of text between whitespace, quotes, angle brackets and parentheses: a stack frame's URL is parenthesised. */
const TEXT_TOKEN_PATTERN = /[^\s"'<>()]+/g;

/** The `:line:column` a stack frame appends to its script URL, which is not part of the URL. */
const STACK_FRAME_POSITION_PATTERN = /(?::\d+){2}$/;

/** Resolves a quoted relative path for parsing only; {@link redactMeetingPassword} returns it relative. */
const TEXT_URL_BASE = 'https://redaction.invalid';

/**
 * Replaces the value of any meeting passcode query param appearing anywhere in free text (an error
 * message or stack that quotes a request URL) with a marker. Text outside such a URL is left as is,
 * stack frame coordinates included, and so is a URL that carries no passcode. A URL that does carry
 * one comes back re-serialized by {@link redactMeetingPassword}, so its other params may be
 * re-encoded, and punctuation run directly onto the passcode (a trailing `.` or `,`) is redacted with
 * it. Each URL in the text goes through {@link redactMeetingPassword}, so a percent-encoded param
 * name and a passcode nested in a `returnTo` are caught; a pattern match then covers
 * anything that did not parse as a URL. For a field that holds a single URL, call
 * {@link redactMeetingPassword} directly.
 */
export function redactMeetingPasswordInText(text: string): string {
  const withUrlsRedacted = text.replace(TEXT_TOKEN_PATTERN, (token) => {
    const queryIndex = token.indexOf('?');
    if (queryIndex < 0) {
      return token;
    }
    const urlStart = token.search(/https?:\/\/|\//i);
    if (urlStart < 0 || urlStart > queryIndex) {
      return token;
    }
    const url = token.slice(urlStart);
    const position = STACK_FRAME_POSITION_PATTERN.exec(url)?.[0] ?? '';
    return token.slice(0, urlStart) + redactMeetingPassword(url.slice(0, url.length - position.length), TEXT_URL_BASE) + position;
  });
  return withUrlsRedacted.replace(MEETING_PASSWORD_IN_TEXT_PATTERN, `$1${CREDENTIAL_REDACTION_MARKER}`);
}

/** A nested path can itself contain a person identifier, even without a query. */
function isNestedUrl(value: string): boolean {
  return value.startsWith('/') || /^https?:\/\//i.test(value);
}

function isNestedUrlWithQuery(value: string): boolean {
  return isNestedUrl(value) && value.includes('?');
}

/**
 * Returns `url` with every meeting passcode query param (`password`, `passcode`) replaced by a
 * marker, on any path, or unchanged when none is present. A param value that is itself a URL
 * (`returnTo` on the login redirect, for one — including one nested again inside the auth-error
 * redirect's `returnTo`) is redacted the same way, up to {@link CREDENTIAL_REDACTION_MAX_URL_DEPTH}
 * levels deep; a nested URL deeper than that loses its query string.
 *
 * Sibling of {@link redactInviteToken}, called from Datadog RUM `beforeSend` so the passcode for a
 * private/restricted meeting never reaches the analytics sink through `view.url`, `view.referrer`
 * or a resource URL. A relative `url` comes back relative.
 */
export function redactMeetingPassword(url: string, base?: string): string {
  return redactMeetingPasswordAt(url, base, 0);
}

function redactMeetingPasswordAt(url: string, base: string | undefined, depth: number): string {
  try {
    const parsed = new URL(url, base);
    const redacted = redactQueryValues(parsed, (key, value) => {
      if (isMeetingPasswordParam(key)) {
        return CREDENTIAL_REDACTION_MARKER;
      }
      if (isNestedUrlWithQuery(value)) {
        // Recurse on every nested URL, not only one whose decoded value already shows `?password=`:
        // a doubly nested passcode is still percent-encoded at this level.
        return changedOrNull(value, (nested) =>
          depth < CREDENTIAL_REDACTION_MAX_URL_DEPTH ? redactMeetingPasswordAt(nested, parsed.origin, depth + 1) : withoutQuery(nested)
        );
      }
      return null;
    });
    if (!redacted) {
      return url;
    }
    return url.startsWith('/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    // Never throw from `beforeSend`; an unparseable URL that still looks like it carries a
    // passcode loses its whole query string.
    return MEETING_PASSWORD_PARAM_PATTERN.test(url) ? url.split('?')[0] : url;
  }
}

// Both route families: `/api/events/:slug/my-pass/...` and `/api/events/by-event/:eventId/my-pass/...` (a row with no usable slug).
const WALLET_PASS_DOWNLOAD_PATH_PATTERN = /^\/api\/events\/(?:by-event\/)?[^/]+\/my-pass\/(?:apple|google)\/?$/i;

/**
 * Returns `url` with the wallet pass download `token` query param replaced by a marker, or unchanged when the path is not a pass download (Apple or Google)
 * or the param is absent. A nested URL (`returnTo` and the like) is followed up to {@link CREDENTIAL_REDACTION_MAX_URL_DEPTH} levels
 * and a deeper one loses its query. The token is short-lived and bound to the signed-in user (#6561), but it never belongs in a log.
 */
export function redactWalletPassToken(url: string, base?: string): string {
  return redactWalletPassTokenAt(url, base, 0);
}

function redactWalletPassTokenAt(url: string, base: string | undefined, depth: number): string {
  try {
    const parsed = new URL(url, base);
    const isPassPath = WALLET_PASS_DOWNLOAD_PATH_PATTERN.test(parsed.pathname);
    const redacted = redactQueryValues(parsed, (key, value) => {
      if (isPassPath && key === INVITE_TOKEN_QUERY_PARAM) {
        return CREDENTIAL_REDACTION_MARKER;
      }
      if (isNestedUrlWithQuery(value)) {
        return changedOrNull(value, (nested) =>
          depth < CREDENTIAL_REDACTION_MAX_URL_DEPTH ? redactWalletPassTokenAt(nested, parsed.origin, depth + 1) : withoutQuery(nested)
        );
      }
      return null;
    });
    if (!redacted) {
      return url;
    }
    return url.startsWith('/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    return url.split('?')[0];
  }
}

// The segment immediately after this prefix is an LFID. Keep in sync with the standalone otel.mjs bootstrap.
const MARKETING_OS_PERSON_PREFIX = /^\/api\/+marketing-os\/+projects\/+[^/]+\/+admin\/+org\/+people\/+(?=[^/])/i;

/**
 * Routes whose query carries a private upload filename or text the user typed. People
 * search takes a name or email. The campaign targeting and list searches take a place, interest,
 * job title, audience, email or list name (GH-7500). The Project Lens ICLA search takes a name, email or username.
 * Their other params (project, facet, type, country, nextKey) stay.
 */
const SEARCH_TEXT_PARAMS: readonly { path: RegExp; params: readonly string[] }[] = [
  { path: /^\/api\/marketing-os\/projects\/[^/]+\/files\/?$/i, params: ['name'] },
  { path: /^\/api\/+marketing-os\/+projects\/+[^/]+\/+admin\//i, params: ['search'] },
  { path: /^\/api\/search\/users\/?$/i, params: ['name', 'tags'] },
  { path: /^\/api\/projects\/[^/]+\/easycla\/cla-groups\/[^/]+\/icla\/signatures\/?$/i, params: ['searchTerm'] },
  { path: /^\/api\/projects\/[^/]+\/easycla\/cla-groups\/[^/]+\/ccla\/signatures\/?$/i, params: ['searchTerm'] },
  { path: /^\/api\/projects\/[^/]+\/easycla\/(?:cla-groups\/[^/]+\/)?activity\/?$/i, params: ['searchTerm'] },
  { path: /^\/api\/campaigns\/(?:meta|reddit)\/targeting-search\/?$/i, params: ['query'] },
  { path: /^\/api\/campaigns\/(?:google|linkedin)\/geo-targets\/?$/i, params: ['q'] },
  { path: /^\/api\/campaigns\/linkedin\/targeting-entities\/?$/i, params: ['q'] },
  { path: /^\/api\/campaigns\/audience-builder\/lists\/search\/?$/i, params: ['q'] },
  { path: /^\/api\/campaigns\/(?:google\/audiences|(?:meta|reddit)\/custom-audiences)\/?$/i, params: ['q'] },
  { path: /^\/api\/campaigns\/hubspot\/emails\/?$/i, params: ['q'] },
  { path: /^\/api\/orgs\/[^/]+\/lens\/audit-log\/?$/i, params: ['search'] },
  { path: /^\/company\/(?:[^/]+\/)?audit-log\/?$/i, params: ['search'] },
];

/** Strip LFIDs, filenames and typed search text from telemetry without changing the actual request. */
function redactSearchTextUrl(url: string, base: string, depth = 0): string {
  try {
    const parsed = new URL(url, base);
    const path = routedPath(parsed.pathname);
    const personPrefix = MARKETING_OS_PERSON_PREFIX.exec(path)?.[0];
    if (personPrefix) {
      // Match decoded segments, but preserve the original encoding of every other segment.
      const segments = parsed.pathname.split('/');
      segments[personPrefix.split('/').length - 1] = CREDENTIAL_REDACTION_MARKER;
      parsed.pathname = segments.join('/');
    }
    const searchParams = SEARCH_TEXT_PARAMS.find((route) => route.path.test(path))?.params ?? [];
    const redacted = redactQueryValues(parsed, (key, value) => {
      if (searchParams.includes(key)) {
        return CREDENTIAL_REDACTION_MARKER;
      }
      if (isNestedUrl(value) || (key === RETURN_TO_QUERY_PARAM && value)) {
        return changedOrNull(value, (nested) =>
          depth < CREDENTIAL_REDACTION_MAX_URL_DEPTH ? redactSearchTextUrl(nested, parsed.origin, depth + 1) : CREDENTIAL_REDACTION_MARKER
        );
      }
      return null;
    });
    if (!redacted && !personPrefix) {
      return url;
    }
    return url.startsWith('/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    return withoutQuery(url);
  }
}

// The register page takes `?code=` to pre-fill a discount code (#6555). Scoped to that page: `/callback?code=` is the sign-in exchange.
const REGISTER_PAGE_PATH_PATTERN = /^\/events\/([^/]+)\/register\/?$/i;

// The sign-in callback's `state` carries the page to return to, a register link's discount code included, base64 encoded (#7722).
const SIGN_IN_CALLBACK_PATH_PATTERN = /^\/callback\/?$/i;

// The public event page (`/events/:slug`, #7936) is opened from share links that carry the same `?code=`, and passes it on to the register page.
const PUBLIC_EVENT_PAGE_PATH_PATTERN = /^\/events\/([^/]+)\/?$/i;

/** `pathname` as the Angular router matches it: matrix parameters dropped, each segment percent-decoded. */
function routedPath(pathname: string): string {
  return pathname
    .split('/')
    .map((segment) => {
      const bare = segment.split(';')[0];
      try {
        // An encoded slash stays inside its segment, as the router keeps it.
        return decodeURIComponent(bare).replace(/\//g, '%2F');
      } catch {
        return bare;
      }
    })
    .join('/');
}

/** The event slug when `pathname` is a register page, as the Angular router matches it; otherwise null. */
export function registerPageSlug(pathname: string): string | null {
  return REGISTER_PAGE_PATH_PATTERN.exec(routedPath(pathname))?.[1] ?? null;
}

/** The event slug when `pathname` is a page that takes a discount `code`: the public event page or the register page; otherwise null. */
export function discountCodePageSlug(pathname: string): string | null {
  const routed = routedPath(pathname);
  return (REGISTER_PAGE_PATH_PATTERN.exec(routed) ?? PUBLIC_EVENT_PAGE_PATH_PATTERN.exec(routed))?.[1] ?? null;
}

/**
 * Returns `url` with the register and public event pages' discount `code` query param, and the sign-in callback's `state`, replaced by a marker, or unchanged otherwise. A nested URL (the login
 * redirect's `returnTo`, for one) is followed up to {@link CREDENTIAL_REDACTION_MAX_URL_DEPTH} levels and a deeper one loses its query.
 */
export function redactDiscountCode(url: string, base?: string): string {
  return redactDiscountCodeAt(url, base, 0);
}

function redactDiscountCodeAt(url: string, base: string | undefined, depth: number): string {
  try {
    const parsed = new URL(url, base);
    const takesDiscountCode = discountCodePageSlug(parsed.pathname) !== null;
    const isSignInCallback = SIGN_IN_CALLBACK_PATH_PATTERN.test(parsed.pathname);
    const redacted = redactQueryValues(parsed, (key, value) => {
      if ((takesDiscountCode && key.toLowerCase() === EVENT_REGISTER_DISCOUNT_CODE_PARAM) || (isSignInCallback && key === 'state')) {
        return CREDENTIAL_REDACTION_MARKER;
      }
      if (isNestedUrlWithQuery(value)) {
        return changedOrNull(value, (nested) =>
          depth < CREDENTIAL_REDACTION_MAX_URL_DEPTH ? redactDiscountCodeAt(nested, parsed.origin, depth + 1) : withoutQuery(nested)
        );
      }
      return null;
    });
    if (!redacted) {
      return url;
    }
    return url.startsWith('/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
  } catch {
    return withoutQuery(url);
  }
}

/** Returns a URL for request logs or browser telemetry with credentials, upload filenames and search text redacted. */
export function redactLoggedUrl(url: string, base: string): string {
  const withoutCredentials = redactWalletPassToken(redactMeetingPassword(redactInviteToken(url, base), base), base);
  return redactSearchTextUrl(redactDiscountCode(withoutCredentials, base), base);
}
