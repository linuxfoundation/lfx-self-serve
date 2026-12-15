// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_SERVICE_LINK_CODE_HOST, EVENT_SERVICE_LINK_CODE_PATTERN } from '../constants/event-service-registration.constants';
import {
  CVENT_REGISTRATION_HOSTS,
  REGISTRATION_DEFAULT_UTM_MEDIUM,
  REGISTRATION_DEFAULT_UTM_SOURCE,
  REGISTRATION_PASSTHROUGH_PARAMS,
  REGISTRATION_TRACKING_VALUE_MAX_LENGTH,
} from '../constants/event-registration.constants';
import { SHARE_KIT_SLUG_PATTERN } from '../constants/share-kit.constants';
import type { EventRegistration, RegisterTarget } from '../interfaces/event-registration.interface';
import { normalizeToUrl } from './url.utils';

/** The https-only form of a stored URL, or null when it is empty, unparseable or not https (D6). */
export function toSafeHttpsUrl(raw: string | null | undefined): URL | null {
  const normalized = normalizeToUrl(raw ?? '');
  if (!normalized) return null;
  try {
    const url = new URL(normalized);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** A stored event page URL as http or https, or null. Used for slug extraction and page identity only; registration targets stay https-only (D6). */
function toEventPageUrl(raw: string | null | undefined): URL | null {
  const normalized = normalizeToUrl(raw ?? '');
  if (!normalized) return null;
  try {
    const url = new URL(normalized);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

/** Canonical identity of an event page: lowercased host and path, no scheme, query, fragment or trailing slash. Null when the URL is unusable. */
export function canonicalEventPageIdentity(eventUrl: string | null | undefined): string | null {
  const url = toEventPageUrl(eventUrl);
  if (!url) return null;
  return `${url.host}${url.pathname.replace(/\/+$/, '')}`.toLowerCase();
}

/** Event slug taken from the last path segment of an event URL (http or https), or null when it is not a valid slug. */
export function extractEventSlugFromUrl(eventUrl: string | null | undefined): string | null {
  const url = toEventPageUrl(eventUrl);
  if (!url) return null;
  const segments = url.pathname.split('/').filter((segment) => segment.length > 0);
  const last = segments.at(-1)?.toLowerCase();
  return last && SHARE_KIT_SLUG_PATTERN.test(last) ? last : null;
}

/**
 * The event service's `link_code` from a `https://register.linuxfoundation.org/d/<code>[/...]` link: the first path segment after `/d/`, not Cvent's
 * own event code. Null for any other host or shape.
 */
export function extractLinkCodeFromUrl(raw: string | null | undefined): string | null {
  const url = toEventPageUrl(raw);
  if (!url || url.hostname.toLowerCase() !== EVENT_SERVICE_LINK_CODE_HOST) return null;
  const segments = url.pathname.split('/').filter((segment) => segment.length > 0);
  if (segments[0]?.toLowerCase() !== 'd') return null;
  const code = segments[1];
  return code && EVENT_SERVICE_LINK_CODE_PATTERN.test(code) ? code : null;
}

/** True for cvent.com / cvent.me and their subdomains. */
export function isCventHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return CVENT_REGISTRATION_HOSTS.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

function isTrackingKey(key: string): boolean {
  return key.startsWith('utm_') || (REGISTRATION_PASSTHROUGH_PARAMS as readonly string[]).includes(key);
}

/**
 * Appends tracking to a registration URL. Repeated tracking keys already on the target collapse to their last value. Incoming utm_*, `ref` and click ids replace same-named keys on the target; each key ends with exactly one value, the last valid incoming one;
 * default utm_source / utm_medium (and the campaign) are added only when neither side supplies them and `addDefaults` is true. Values over the
 * length cap are dropped. Returns null when the target is not a safe https URL.
 */
export function mergeRegistrationTracking(
  target: string | null | undefined,
  incoming?: URLSearchParams | string | null,
  campaign?: string | null,
  addDefaults = true
): string | null {
  const url = toSafeHttpsUrl(target);
  if (!url) return null;
  // A stored target may already repeat a tracking key; collapse each to one value, the last, before anything is merged in.
  for (const key of new Set(url.searchParams.keys())) {
    if (!isTrackingKey(key)) continue;
    const stored = url.searchParams.getAll(key);
    if (stored.length > 1) url.searchParams.set(key, stored[stored.length - 1]);
  }
  const incomingParams = new URLSearchParams(incoming ?? '');
  const keys = new Set<string>();
  incomingParams.forEach((_value, key) => {
    if (isTrackingKey(key)) keys.add(key);
  });
  for (const key of keys) {
    const values = incomingParams.getAll(key).filter((value) => value.length <= REGISTRATION_TRACKING_VALUE_MAX_LENGTH);
    if (values.length === 0) continue;
    // One value per key, the last valid one winning, so attribution never depends on which duplicate the destination reads.
    url.searchParams.set(key, values[values.length - 1]);
  }
  if (!addDefaults) return url.toString();
  if (!url.searchParams.has('utm_source')) url.searchParams.set('utm_source', REGISTRATION_DEFAULT_UTM_SOURCE);
  if (!url.searchParams.has('utm_medium')) url.searchParams.set('utm_medium', REGISTRATION_DEFAULT_UTM_MEDIUM);
  if (campaign && !url.searchParams.has('utm_campaign')) url.searchParams.set('utm_campaign', campaign);
  return url.toString();
}

/**
 * Chooses the Register destination from the resolved `registration` (#6530), falling back to the legacy registration URL so rows without
 * `registration` behave exactly as before. `other` and `none` never produce a Register target.
 */
export function resolveRegisterTarget(
  registration: { mode: string; url: string | null } | undefined,
  legacyUrl: string | null | undefined
): RegisterTarget | null {
  if (registration) {
    if ((registration.mode === 'native' || registration.mode === 'mixed') && registration.url?.startsWith('/events/')) {
      return { href: registration.url, internal: true };
    }
    if (registration.mode === 'cvent' && registration.url) return { href: registration.url, internal: false };
    return null;
  }
  return legacyUrl ? { href: legacyUrl, internal: false } : null;
}
