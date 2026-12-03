// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CVENT_REGISTRATION_HOSTS,
  REGISTRATION_DEFAULT_UTM_MEDIUM,
  REGISTRATION_DEFAULT_UTM_SOURCE,
  REGISTRATION_PASSTHROUGH_PARAMS,
} from '../constants/event-registration.constants';
import { SHARE_KIT_SLUG_PATTERN } from '../constants/share-kit.constants';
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

/** Event slug taken from the last path segment of an event URL, or null when it is not a valid slug. */
export function extractEventSlugFromUrl(eventUrl: string | null | undefined): string | null {
  const url = toSafeHttpsUrl(eventUrl);
  if (!url) return null;
  const segments = url.pathname.split('/').filter((segment) => segment.length > 0);
  const last = segments.at(-1)?.toLowerCase();
  return last && SHARE_KIT_SLUG_PATTERN.test(last) ? last : null;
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
 * Appends tracking to a registration URL. Incoming utm_*, `ref` and click ids replace same-named keys on the target (never duplicated);
 * default utm_source / utm_medium are added only when neither side supplies them. Returns null when the target is not a safe https URL.
 */
export function mergeRegistrationTracking(
  target: string | null | undefined,
  incoming?: URLSearchParams | string | null,
  campaign?: string | null
): string | null {
  const url = toSafeHttpsUrl(target);
  if (!url) return null;
  const incomingParams = new URLSearchParams(incoming ?? '');
  const keys = new Set<string>();
  incomingParams.forEach((_value, key) => {
    if (isTrackingKey(key)) keys.add(key);
  });
  for (const key of keys) {
    url.searchParams.delete(key);
    for (const value of incomingParams.getAll(key)) url.searchParams.append(key, value);
  }
  if (!url.searchParams.has('utm_source')) url.searchParams.set('utm_source', REGISTRATION_DEFAULT_UTM_SOURCE);
  if (!url.searchParams.has('utm_medium')) url.searchParams.set('utm_medium', REGISTRATION_DEFAULT_UTM_MEDIUM);
  if (campaign && !url.searchParams.has('utm_campaign')) url.searchParams.set('utm_campaign', campaign);
  return url.toString();
}

/** Where a Register action goes: an in-app route (`internal`) or an external URL. */
export interface RegisterTarget {
  href: string;
  internal: boolean;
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
