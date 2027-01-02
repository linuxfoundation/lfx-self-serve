// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isGoSpaceCode } from '../constants/campaign.constants';
import { goTrimSpace } from './campaign-linkedin.utils';

/**
 * The final URL each Reddit ad links to (#7303), as campaign-service builds it: `redditUTMParams` and
 * `buildRedditUTMURLFrom` (`internal/platform/reddit/client.go`) with `utm.EncodeQuery` and `utm.HSTokenQueryValue`
 * (`internal/utm/hstoken.go`). Go's `net/url` parses and prints a URL its own way (it keeps the host's case and adds no
 * `/` to an empty path, where the WHATWG `URL` does both), so this does not use `URL`: it follows `url.Parse`,
 * `URL.Query`, `Values.Encode` and `URL.String` byte for byte, on each string's UTF-8 bytes held one per character.
 * Covered: scheme, authority, path, query and fragment, the escaping and validity rules of each, and the fallback Go
 * takes for a URL it cannot parse. Not covered: IPv6 zone rules, which no registration URL uses.
 */

type GoEncoding = 'path' | 'host' | 'userinfo' | 'query' | 'fragment';

const HEX = '0123456789ABCDEF';
const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder();

/** A string's UTF-8 bytes, one character per byte, so Go's byte-wise rules apply as written. */
function toBytes(text: string): string {
  let out = '';
  for (const byte of UTF8_ENCODER.encode(text)) out += String.fromCharCode(byte);
  return out;
}

/** Back from {@link toBytes}. */
function fromBytes(bytes: string): string {
  return UTF8_DECODER.decode(Uint8Array.from(bytes, (ch) => ch.charCodeAt(0)));
}

function isAlnum(ch: string): boolean {
  return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9');
}

function isHex(ch: string | undefined): boolean {
  return ch !== undefined && /^[0-9A-Fa-f]$/.test(ch);
}

/** RFC 3986 unreserved (`utm.isUnreserved`). */
function isUnreserved(ch: string): boolean {
  return isAlnum(ch) || ch === '-' || ch === '.' || ch === '_' || ch === '~';
}

/** `url.shouldEscape`. */
function shouldEscape(ch: string, mode: GoEncoding): boolean {
  if (isAlnum(ch)) return false;
  if (mode === 'host' && `!$&'()*+,;=:[]<>"`.includes(ch)) return false;
  if ('-_.~'.includes(ch)) return false;
  if ('$&+,/:;=?@'.includes(ch)) {
    if (mode === 'path') return ch === '?';
    if (mode === 'userinfo') return '@/?:'.includes(ch);
    if (mode === 'query') return true;
    if (mode === 'fragment') return false;
  }
  if (mode === 'fragment' && '!()*'.includes(ch)) return false;
  return true;
}

/** `url.escape`: a byte string escaped for `mode`, a space as `+` in a query. */
function goEscape(bytes: string, mode: GoEncoding): string {
  let out = '';
  for (const ch of bytes) {
    if (ch === ' ' && mode === 'query') out += '+';
    else if (shouldEscape(ch, mode)) out += `%${HEX[ch.charCodeAt(0) >> 4]}${HEX[ch.charCodeAt(0) & 15]}`;
    else out += ch;
  }
  return out;
}

/** `url.unescape`: the decoded byte string, or `null` where Go returns an error. */
function goUnescape(bytes: string, mode: GoEncoding): string | null {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    if (ch === '%') {
      if (!isHex(bytes[i + 1]) || !isHex(bytes[i + 2])) return null;
      // A host may hold only `%25` (an IPv6 zone's own `%`), nor any escape of an ASCII byte below 0x80.
      if (mode === 'host' && parseInt(bytes[i + 1], 16) < 8 && bytes.slice(i, i + 3) !== '%25') return null;
      out += String.fromCharCode(parseInt(bytes.slice(i + 1, i + 3), 16));
      i += 2;
    } else if (ch === '+' && mode === 'query') {
      out += ' ';
    } else if (mode === 'host' && ch.charCodeAt(0) < 0x80 && shouldEscape(ch, mode)) {
      return null;
    } else {
      out += ch;
    }
  }
  return out;
}

/** `url.validEncoded`: whether a raw path or fragment can be printed as it was written. */
function validEncoded(bytes: string, mode: GoEncoding): boolean {
  for (const ch of bytes) {
    if (`!$&'()*+,;=:@[]%`.includes(ch)) continue;
    if (shouldEscape(ch, mode)) return false;
  }
  return true;
}

/** `url.QueryEscape` on a JS string: everything but `A-Za-z0-9-_.~` percent-escaped, a space as `+`. */
export function goQueryEscape(text: string): string {
  return goEscape(toBytes(text), 'query');
}

/**
 * `utm.HSTokenQueryValue`: the HubSpot token as written into a query, trimmed, keeping unreserved bytes, `+` and a
 * well-formed `%XX` as they are, so a token HubSpot already encoded is not encoded twice. `''` when blank.
 */
export function hubSpotTokenQueryValue(token: string): string {
  const bytes = toBytes(goTrimSpace(token));
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const ch = bytes[i];
    if (isUnreserved(ch) || ch === '+') {
      out += ch;
    } else if (ch === '%' && i + 2 < bytes.length && isHex(bytes[i + 1]) && isHex(bytes[i + 2])) {
      out += bytes.slice(i, i + 3);
      i += 2;
    } else {
      out += `%${HEX[ch.charCodeAt(0) >> 4]}${HEX[ch.charCodeAt(0) & 15]}`;
    }
  }
  return out;
}

/** A Go `url.Values` over byte strings, keys in insertion order (`Encode` sorts them). */
type GoValues = Map<string, string[]>;

/** `url.ParseQuery` as `URL.Query` uses it: a pair holding `;` or failing to unescape is dropped. */
function goParseQuery(rawQuery: string): GoValues {
  const values: GoValues = new Map();
  for (const pair of rawQuery.split('&')) {
    if (pair === '' || pair.includes(';')) continue;
    const eq = pair.indexOf('=');
    const key = goUnescape(eq < 0 ? pair : pair.slice(0, eq), 'query');
    const value = goUnescape(eq < 0 ? '' : pair.slice(eq + 1), 'query');
    if (key === null || value === null) continue;
    values.set(key, [...(values.get(key) ?? []), value]);
  }
  return values;
}

/** `utm.EncodeQuery`: `Values.Encode`, but with a token every `utm_campaign` is one {@link hubSpotTokenQueryValue}. */
function goEncodeQuery(values: GoValues, hsToken: string): string {
  const token = hubSpotTokenQueryValue(hsToken);
  const keys = [...values.keys()];
  if (token !== '' && !values.has('utm_campaign')) keys.push('utm_campaign');
  keys.sort();
  const parts: string[] = [];
  for (const key of keys) {
    if (token !== '' && key === 'utm_campaign') {
      parts.push(`utm_campaign=${token}`);
      continue;
    }
    for (const value of values.get(key) ?? []) parts.push(`${goEscape(key, 'query')}=${goEscape(value, 'query')}`);
  }
  return parts.join('&');
}

/** The parts of a Go `url.URL` this builder prints. Byte strings throughout. */
interface GoUrl {
  scheme: string;
  opaque: string;
  user: { username: string; password: string | null } | null;
  host: string;
  omitHost: boolean;
  /** `URL.EscapedPath()`. */
  escapedPath: string;
  rawQuery: string;
  forceQuery: boolean;
  fragment: string;
  /** `URL.EscapedFragment()`. */
  escapedFragment: string;
}

/** `url.getScheme`: `[scheme, rest]`, or `null` for a URL starting with `:`. */
function goScheme(raw: string): [string, string] | null {
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) continue;
    if ((ch >= '0' && ch <= '9') || ch === '+' || ch === '-' || ch === '.') {
      if (i === 0) return ['', raw];
      continue;
    }
    if (ch === ':') return i === 0 ? null : [raw.slice(0, i), raw.slice(i + 1)];
    return ['', raw];
  }
  return ['', raw];
}

/** `url.validOptionalPort`. */
function validOptionalPort(port: string): boolean {
  return port === '' || /^:[0-9]*$/.test(port);
}

/** `url.parseHost`: the decoded host, or `null`. */
function goParseHost(host: string): string | null {
  if (host.startsWith('[')) {
    const close = host.lastIndexOf(']');
    if (close < 0 || !validOptionalPort(host.slice(close + 1))) return null;
  } else {
    const colon = host.lastIndexOf(':');
    if (colon >= 0 && !validOptionalPort(host.slice(colon))) return null;
  }
  return goUnescape(host, 'host');
}

/** `url.validUserinfo`. */
function validUserinfo(userinfo: string): boolean {
  return [...userinfo].every((ch) => isAlnum(ch) || `-._:~!$&'()*+,;=%@`.includes(ch));
}

/** `url.parseAuthority`, or `null` where Go errors. */
function goParseAuthority(authority: string): Pick<GoUrl, 'user' | 'host'> | null {
  const at = authority.lastIndexOf('@');
  const host = goParseHost(at < 0 ? authority : authority.slice(at + 1));
  if (host === null) return null;
  if (at < 0) return { user: null, host };
  const userinfo = authority.slice(0, at);
  if (!validUserinfo(userinfo)) return null;
  const colon = userinfo.indexOf(':');
  const username = goUnescape(colon < 0 ? userinfo : userinfo.slice(0, colon), 'userinfo');
  const password = colon < 0 ? null : goUnescape(userinfo.slice(colon + 1), 'userinfo');
  if (username === null || (colon >= 0 && password === null)) return null;
  return { user: { username, password }, host };
}

/** `url.Parse` on a byte string, or `null` where Go returns an error. */
function goParseUrl(raw: string): GoUrl | null {
  const hash = raw.indexOf('#');
  const rawFragment = hash < 0 ? '' : raw.slice(hash + 1);
  let rest = hash < 0 ? raw : raw.slice(0, hash);
  // `stringContainsCTLByte`.
  if (/[\x00-\x1f\x7f]/.test(rest)) return null;
  const fragment = goUnescape(rawFragment, 'fragment');
  if (fragment === null) return null;
  const schemeAndRest = goScheme(rest);
  if (schemeAndRest === null) return null;
  const scheme = schemeAndRest[0].toLowerCase();
  rest = schemeAndRest[1];

  const url: GoUrl = {
    scheme,
    opaque: '',
    user: null,
    host: '',
    omitHost: false,
    escapedPath: '',
    rawQuery: '',
    forceQuery: false,
    fragment,
    escapedFragment: validEncoded(rawFragment, 'fragment') ? rawFragment : goEscape(fragment, 'fragment'),
  };
  if (rest.endsWith('?') && rest.indexOf('?') === rest.length - 1) {
    url.forceQuery = true;
    rest = rest.slice(0, -1);
  } else {
    const question = rest.indexOf('?');
    if (question >= 0) {
      url.rawQuery = rest.slice(question + 1);
      rest = rest.slice(0, question);
    }
  }
  if (!rest.startsWith('/')) {
    if (scheme !== '') {
      url.opaque = rest;
      return url;
    }
    const slash = rest.indexOf('/');
    if ((slash < 0 ? rest : rest.slice(0, slash)).includes(':')) return null;
  }
  if ((scheme !== '' || !rest.startsWith('///')) && rest.startsWith('//')) {
    let authority = rest.slice(2);
    rest = '';
    const slash = authority.indexOf('/');
    if (slash >= 0) {
      rest = authority.slice(slash);
      authority = authority.slice(0, slash);
    }
    const parsed = goParseAuthority(authority);
    if (parsed === null) return null;
    url.user = parsed.user;
    url.host = parsed.host;
  } else if (scheme !== '' && rest.startsWith('/')) {
    url.omitHost = true;
  }
  const path = goUnescape(rest, 'path');
  if (path === null) return null;
  url.escapedPath = validEncoded(rest, 'path') ? rest : goEscape(path, 'path');
  return url;
}

/**
 * Whether a query string parses as Go's `url.ParseQuery` reads it: no `;` separator, and every `%` a valid escape.
 * campaign-service refuses the card otherwise, since it would silently drop a malformed pair when adding UTMs.
 */
export function goQueryParses(query: string): boolean {
  if (query.includes(';')) return false;
  // Go's QueryUnescape only needs each `%` to start two hex digits; the bytes need not be UTF-8 (`%ff` parses).
  return !/%(?![0-9A-Fa-f]{2})/.test(query);
}

/**
 * What campaign-service checks a Reddit carousel card's destination on (#7481), read from Go's `url.Parse`: the scheme
 * (lower case), `URL.Hostname()`, whether any user info is present (even an empty one, as in `https://@host`), and the
 * raw query (the fragment already cut off). `null` where Go returns an error.
 */
export function goDestinationUrlParts(raw: string): { scheme: string; hostname: string; hasUser: boolean; rawQuery: string } | null {
  const url = goParseUrl(toBytes(raw));
  if (url === null) return null;
  // `URL.Hostname`: the host without its port, and without the brackets of an IPv6 literal.
  let hostname = url.host;
  const colon = hostname.lastIndexOf(':');
  if (colon >= 0 && validOptionalPort(hostname.slice(colon))) hostname = hostname.slice(0, colon);
  if (hostname.startsWith('[') && hostname.endsWith(']')) hostname = hostname.slice(1, -1);
  return { scheme: url.scheme, hostname, hasUser: url.user !== null, rawQuery: url.rawQuery };
}

/** `URL.String`. */
function goUrlString(url: GoUrl): string {
  let out = url.scheme === '' ? '' : `${url.scheme}:`;
  if (url.opaque !== '') {
    out += url.opaque;
  } else {
    if ((url.scheme !== '' || url.host !== '' || url.user !== null) && !(url.omitHost && url.host === '' && url.user === null)) {
      if (url.host !== '' || url.escapedPath !== '' || url.user !== null) out += '//';
      if (url.user !== null) {
        out += goEscape(url.user.username, 'userinfo');
        if (url.user.password !== null) out += `:${goEscape(url.user.password, 'userinfo')}`;
        out += '@';
      }
      if (url.host !== '') out += goEscape(url.host, 'host');
    }
    const path = url.escapedPath;
    if (path !== '' && !path.startsWith('/') && url.host !== '') out += '/';
    if (out === '' && path.split('/')[0].includes(':')) out += './';
    out += path;
  }
  if (url.forceQuery || url.rawQuery !== '') out += `?${url.rawQuery}`;
  if (url.fragment !== '') out += `#${url.escapedFragment}`;
  return out;
}

/** `strings.Fields`: the runs of non-space characters, as Go's `unicode.IsSpace` splits them. */
function goFields(text: string): string[] {
  const fields: string[] = [];
  let current = '';
  for (let i = 0; i < text.length; i++) {
    if (isGoSpaceCode(text.charCodeAt(i))) {
      if (current !== '') fields.push(current);
      current = '';
    } else {
      current += text[i];
    }
  }
  if (current !== '') fields.push(current);
  return fields;
}

/** `strings.ToLower`, code point by code point: JS lower-cases `İ` to two characters and a final `Σ` by context, Go does neither. */
function goToLower(text: string): string {
  return Array.from(text, (ch) => (ch === 'İ' ? 'i' : ch.toLowerCase())).join('');
}

/**
 * campaign-service's `redditUTMParams` for ad `variantIndex` (0-based): `utm_campaign` is the HubSpot token, else the
 * event slug, else the lower-cased event name's words joined by `-`; `utm_term` is the event name's words joined by
 * `-`, lower-cased; `utm_content` is `variant-<n>`. `eventName` is trimmed first, as campaign-service's create does.
 */
export function redditUtmParams(input: { eventName: string; eventSlug: string; hsToken: string }, variantIndex: number): Record<string, string> {
  const eventName = goTrimSpace(input.eventName);
  const slug = input.eventSlug !== '' ? input.eventSlug : goFields(goToLower(eventName)).join('-');
  return {
    utm_source: 'reddit',
    utm_medium: 'paid-social',
    utm_campaign: input.hsToken !== '' ? input.hsToken : slug,
    utm_term: goToLower(goFields(eventName).join('-')),
    utm_content: `variant-${variantIndex + 1}`,
  };
}

/**
 * campaign-service's `buildRedditUTMURLFrom`: the trimmed URL with one literal trailing `/` dropped from its path, its own
 * query parameters kept, and `utmParams` set over them, the query written by `utm.EncodeQuery` (keys sorted, the HubSpot
 * token written as it is). A URL Go cannot parse gets the parameters appended instead, as Go does.
 */
export function redditUtmUrl(rawBase: string, utmParams: Readonly<Record<string, string>>, hsToken: string): string {
  const base = goTrimSpace(rawBase);
  const params: GoValues = new Map(Object.entries(utmParams).map(([key, value]) => [toBytes(key), [toBytes(value)]]));
  const url = goParseUrl(toBytes(base));
  if (url === null) return `${base}${base.includes('?') ? '&' : '?'}${goEncodeQuery(params, hsToken)}`;
  if (url.escapedPath.endsWith('/')) url.escapedPath = url.escapedPath.slice(0, -1);
  const query = goParseQuery(url.rawQuery);
  for (const [key, value] of params) query.set(key, value);
  url.rawQuery = goEncodeQuery(query, hsToken);
  return fromBytes(goUrlString(url));
}
