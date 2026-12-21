// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_CUSTOM_PARAMETER_KEY_MAX_LENGTH,
  GOOGLE_CUSTOM_PARAMETER_VALUE_MAX_BYTES,
  GOOGLE_CUSTOM_PARAMETERS_MAX,
  GOOGLE_FINAL_URL_TAGS,
  GOOGLE_LFX_UTM_KEYS,
  GOOGLE_RESERVED_CUSTOM_PARAMETER_KEYS,
  GOOGLE_TRACKING_MAX_LENGTH,
} from '../constants/campaign-google-tracking.constants';
import { googleAdsTrimSpace } from '../constants/campaign.constants';
import type { GoogleAdsCustomParameter, GoogleAdsTracking, GoogleAdsTrackingDraft } from '../interfaces/campaign.interface';

/** Whitespace as campaign-service's `unicode.IsSpace` sees it: JS `\s` plus NEL (U+0085). */
const WHITESPACE = /[\s\u0085]/;
const CUSTOM_PARAMETER_KEY = new RegExp(`^[A-Za-z0-9]{1,${GOOGLE_CUSTOM_PARAMETER_KEY_MAX_LENGTH}}$`);
/** Characters a custom parameter value may not hold: whitespace, and `& = ? #`, which would add query keys on substitution. */
const CUSTOM_PARAMETER_VALUE_FORBIDDEN = /[\s\u0085&=?#]/;

/** Length in characters, as campaign-service counts it (runes, not UTF-16 units). */
function charCount(value: string): number {
  return [...value].length;
}

const UTF8 = new TextEncoder();

/** Length in bytes of UTF-8, as Google counts a custom parameter value (an accented letter is 2). */
function byteCount(value: string): number {
  return UTF8.encode(value).length;
}

/** A `%` not followed by two hex digits: campaign-service's `url.QueryUnescape` refuses such a key. */
const MALFORMED_PERCENT_ESCAPE = /%(?![0-9A-Fa-f]{2})/;
/** `{unescapedlpurl}`, which campaign-service refuses anywhere in a template. */
const UNESCAPED_LPURL_TAG = '{unescapedlpurl}';
/** Tags a final URL suffix may not hold: those that insert the final URL, and `{ignore}`. */
const SUFFIX_FORBIDDEN_TAGS: readonly string[] = [...GOOGLE_FINAL_URL_TAGS, '{ignore}'];

/** `key` percent-decoded, as a query parser reads it, or as written when it does not decode to text. */
function decodedKey(key: string): string {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

/**
 * Why a parameter name in `text` (split on `?` and `&`) cannot be sent, or `null`, as campaign-service's
 * `checkTrackingKeys` sees it. `hasBase` skips the first part, a template's leading `{lpurl}` or https:// URL.
 * A name may not hold a `{tag}` (Google substitutes it before the click, so it could become a utm_ key no check sees),
 * must percent-decode, and may not be one of {@link GOOGLE_LFX_UTM_KEYS} once decoded (`utm%5Fsource` is utm_source).
 */
function parameterNameProblem(label: string, text: string, hasBase: boolean): string | null {
  const parts = text.split(/[?&]/).filter((part) => part !== '');
  for (const [i, part] of parts.entries()) {
    if (i === 0 && hasBase) continue;
    const raw = part.split('=')[0];
    if (raw.includes('{') || raw.includes('}')) return `Google Ads ${label} must not use a {tag} in a parameter name.`;
    if (MALFORMED_PERCENT_ESCAPE.test(raw)) return `Google Ads ${label} has a malformed percent-escape (%) in a parameter name.`;
    const key = decodedKey(raw).toLowerCase();
    const utm = GOOGLE_LFX_UTM_KEYS.find((k) => k === key);
    if (utm !== undefined) return `Google Ads ${label} must not set ${utm}; LFX already sets it on every final URL.`;
  }
  return null;
}

/** The authority (host, port, userinfo) of an https:// template, or `null` when it is not one. */
function httpsAuthority(lowerTemplate: string): string | null {
  if (!lowerTemplate.startsWith('https://')) return null;
  return lowerTemplate.slice('https://'.length).split(/[/?#]/)[0];
}

/** Whether an https:// template names a user or password before its host (`https://user:pass@host`). */
function hasUserinfo(lowerTemplate: string): boolean {
  return httpsAuthority(lowerTemplate)?.includes('@') ?? false;
}

/**
 * Whether an https:// template names no redirect host once a `:port` is taken off: `https://?url={lpurl}`,
 * `https:///r?url={lpurl}` or `https://:443/r?…` (campaign-service's `hasEmptyHost`). A host made of a tag
 * (`https://{_host}/r?…`) is not empty.
 */
function hasEmptyHost(lowerTemplate: string): boolean {
  const authority = httpsAuthority(lowerTemplate);
  return authority !== null && authority.split(':')[0] === '';
}

/** Why a template or suffix is too long or holds whitespace, or `null`. */
function textProblem(label: string, value: string): string | null {
  if (charCount(value) > GOOGLE_TRACKING_MAX_LENGTH)
    return `Google Ads ${label} must be at most ${GOOGLE_TRACKING_MAX_LENGTH.toLocaleString('en-US')} characters.`;
  if (WHITESPACE.test(value)) return `Google Ads ${label} must not contain spaces.`;
  return null;
}

function templateProblem(template: string): string | null {
  const text = textProblem('tracking template', template);
  if (text !== null) return text;
  const lower = template.toLowerCase();
  if (!GOOGLE_FINAL_URL_TAGS.some((tag) => lower.startsWith(tag)) && !lower.startsWith('https://')) {
    return 'Google Ads tracking template must start with {lpurl} or https://.';
  }
  if (!GOOGLE_FINAL_URL_TAGS.some((tag) => lower.includes(tag))) return 'Google Ads tracking template must contain {lpurl}, which inserts the final URL.';
  if (lower.includes(UNESCAPED_LPURL_TAG)) return 'Google Ads tracking template must not use {unescapedlpurl}; use {lpurl} or {escapedlpurl}.';
  if (hasUserinfo(lower)) return 'Google Ads tracking template must not put a user name or password before the host (user@host).';
  if (hasEmptyHost(lower)) return 'Google Ads tracking template must name a redirect host after https://.';
  return parameterNameProblem('tracking template', template, true);
}

function suffixProblem(suffix: string): string | null {
  const text = textProblem('final URL suffix', suffix);
  if (text !== null) return text;
  if (suffix.startsWith('?') || suffix.startsWith('&') || suffix.includes('#')) {
    return 'Google Ads final URL suffix must be key=value pairs joined by &, with no leading ? or & and no #.';
  }
  if (suffix.split('&').some((pair) => !pair.includes('=') || pair.startsWith('='))) return 'Google Ads final URL suffix must be key=value pairs joined by &.';
  const lower = suffix.toLowerCase();
  if (SUFFIX_FORBIDDEN_TAGS.some((tag) => lower.includes(tag)))
    return 'Google Ads final URL suffix must not use {lpurl}, another tag that inserts the final URL, or {ignore}.';
  return parameterNameProblem('final URL suffix', suffix, false);
}

function customParametersProblem(params: readonly unknown[]): string | null {
  if (params.length > GOOGLE_CUSTOM_PARAMETERS_MAX) return `Google Ads takes at most ${GOOGLE_CUSTOM_PARAMETERS_MAX} custom parameters.`;
  const seen = new Set<string>();
  for (const raw of params) {
    const p = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const key = p['key'];
    const value = p['value'];
    if (typeof key !== 'string' || !CUSTOM_PARAMETER_KEY.test(key)) {
      return `Google Ads custom parameter names must be 1 to ${GOOGLE_CUSTOM_PARAMETER_KEY_MAX_LENGTH} letters or digits.`;
    }
    if (GOOGLE_RESERVED_CUSTOM_PARAMETER_KEYS.some((k) => k === key.toLowerCase())) {
      return `Google Ads custom parameter "${key}" is reserved: it would give each click a second utm_campaign.`;
    }
    if (seen.has(key)) return `Google Ads custom parameter "${key}" is named twice.`;
    seen.add(key);
    if (
      typeof value !== 'string' ||
      value === '' ||
      byteCount(value) > GOOGLE_CUSTOM_PARAMETER_VALUE_MAX_BYTES ||
      CUSTOM_PARAMETER_VALUE_FORBIDDEN.test(value)
    ) {
      return `Google Ads custom parameter "${key}" needs a value of 1 to ${GOOGLE_CUSTOM_PARAMETER_VALUE_MAX_BYTES} bytes (an accented letter counts as 2) with no spaces, &, =, ? or #.`;
    }
    if (value.toLowerCase().includes(UNESCAPED_LPURL_TAG))
      return `Google Ads custom parameter "${key}" must not use {unescapedlpurl}; use {lpurl} or {escapedlpurl}.`;
  }
  return null;
}

/**
 * Why a create's `googleTracking` cannot be sent, or `null` (#7571). Absent (`undefined` or `null`) is always fine.
 * Tracking is refused, never dropped, while this deployment cannot send it, because dropping it would create a
 * campaign without the tracking the operator asked for. Otherwise each field is checked as campaign-service's
 * preflight checks it (`validateURLTracking`), so a refusal is named before anything is created.
 */
export function googleTrackingRefusal(value: unknown, enabled: boolean): string | null {
  if (value === undefined || value === null) return null;
  if (!enabled) return 'Google Ads campaign tracking is not enabled on this deployment; clear the advanced tracking fields and create again.';
  if (typeof value !== 'object' || Array.isArray(value)) return 'Google Ads tracking must be an object.';
  const t = value as Record<string, unknown>;
  const template = t['trackingUrlTemplate'];
  const suffix = t['finalUrlSuffix'];
  const params = t['urlCustomParameters'];
  if (template !== undefined && typeof template !== 'string') return 'Google Ads tracking template must be text.';
  if (suffix !== undefined && typeof suffix !== 'string') return 'Google Ads final URL suffix must be text.';
  if (params !== undefined && !Array.isArray(params)) return 'Google Ads custom parameters must be a list.';
  return (template ? templateProblem(template) : null) ?? (suffix ? suffixProblem(suffix) : null) ?? (params ? customParametersProblem(params) : null);
}

/**
 * The tracking fields a Google create sends in `googleAdsConfig`, spread-ready: only the non-empty ones, `{}` for none.
 * {@link googleTrackingRefusal} names a bad value before this runs.
 */
export function googleTrackingFields(value: unknown): GoogleAdsTracking {
  if (typeof value !== 'object' || value === null) return {};
  const t = value as GoogleAdsTracking;
  return {
    ...(typeof t.trackingUrlTemplate === 'string' && t.trackingUrlTemplate !== '' ? { trackingUrlTemplate: t.trackingUrlTemplate } : {}),
    ...(typeof t.finalUrlSuffix === 'string' && t.finalUrlSuffix !== '' ? { finalUrlSuffix: t.finalUrlSuffix } : {}),
    ...(Array.isArray(t.urlCustomParameters) && t.urlCustomParameters.length > 0
      ? { urlCustomParameters: t.urlCustomParameters.map((p) => ({ key: p?.key, value: p?.value })) }
      : {}),
  };
}

/** Whether nothing is typed in any tracking input (blank as campaign-service trims it, {@link googleAdsTrimSpace}). */
export function isGoogleTrackingDraftEmpty(draft: GoogleAdsTrackingDraft): boolean {
  return (
    googleAdsTrimSpace(draft.trackingUrlTemplate) === '' && googleAdsTrimSpace(draft.finalUrlSuffix) === '' && googleAdsTrimSpace(draft.customParameters) === ''
  );
}

/**
 * Parses the custom parameters box, one `key=value` per line, blank lines ignored. A line without `=` becomes a
 * parameter with an empty value, so the check names it rather than it being dropped.
 */
export function parseGoogleCustomParameters(text: string): GoogleAdsCustomParameter[] {
  return text
    .split('\n')
    .map((line) => googleAdsTrimSpace(line))
    .filter((line) => line !== '')
    .map((line) => {
      const at = line.indexOf('=');
      return at < 0 ? { key: line, value: '' } : { key: googleAdsTrimSpace(line.slice(0, at)), value: googleAdsTrimSpace(line.slice(at + 1)) };
    });
}

/** The request's `googleTracking` for the inputs as typed, or `null` when every input is empty. */
export function googleTrackingFromDraft(draft: GoogleAdsTrackingDraft): GoogleAdsTracking | null {
  if (isGoogleTrackingDraftEmpty(draft)) return null;
  const params = parseGoogleCustomParameters(draft.customParameters);
  const template = googleAdsTrimSpace(draft.trackingUrlTemplate);
  const suffix = googleAdsTrimSpace(draft.finalUrlSuffix);
  return {
    ...(template !== '' ? { trackingUrlTemplate: template } : {}),
    ...(suffix !== '' ? { finalUrlSuffix: suffix } : {}),
    ...(params.length > 0 ? { urlCustomParameters: params } : {}),
  };
}

/** Why the inputs as typed cannot be sent, or `null`: the checks of {@link googleTrackingRefusal} alone. */
export function googleTrackingInputError(draft: GoogleAdsTrackingDraft): string | null {
  return googleTrackingRefusal(googleTrackingFromDraft(draft), true);
}

/**
 * Why typed tracking cannot be sent, or `null` (#7571): the operator typed some (or a draft restored it) but the request
 * cannot carry it right now (`sendable` false). Leaving it out would create a campaign without the tracking asked for,
 * so the Implement tab shows this and holds Google's create until the capability is confirmed or the fields are
 * cleared. `enabled` is the capability as read: `false` is a firm no, `null` an answer still missing.
 */
export function googleTrackingHeldMessage(draft: GoogleAdsTrackingDraft, enabled: boolean | null, sendable: boolean): string | null {
  if (sendable || isGoogleTrackingDraftEmpty(draft)) return null;
  if (enabled === false) {
    return 'Advanced tracking is not available on this deployment, so this campaign cannot carry its tracking template, final URL suffix or custom parameters. Clear them to create it.';
  }
  return 'Could not confirm that advanced tracking can be sent. Create waits for it; clear the advanced tracking fields to create the campaign without it.';
}

/** The tracking inputs a stored draft holds, or `null` for none. A stored draft is not trusted: a non-text field reads as empty. */
export function googleTrackingDraftFromStored(value: unknown): GoogleAdsTrackingDraft | null {
  if (typeof value !== 'object' || value === null) return null;
  const d = value as Record<string, unknown>;
  const text = (v: unknown): string => (typeof v === 'string' ? v : '');
  return { trackingUrlTemplate: text(d['trackingUrlTemplate']), finalUrlSuffix: text(d['finalUrlSuffix']), customParameters: text(d['customParameters']) };
}
