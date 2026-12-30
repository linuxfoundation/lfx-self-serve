// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ServerFlagUserContext } from '../interfaces/server-request-context.interface';

/** LaunchDarkly flag for the public event page. Missing or off, the page is not found. */
export const EVENT_PUBLIC_PAGE_FLAG = 'event-public-page';

/** The one LaunchDarkly context every signed-out visitor is evaluated as, so the flag is on for all of them or none. */
export const PUBLIC_EVENT_ANONYMOUS_FLAG_CONTEXT: ServerFlagUserContext = { key: 'anonymous-public-event-visitor', anonymous: true };

/** Event slugs the public page serves: lowercase letters, digits and single hyphens. */
export const PUBLIC_EVENT_SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Longest slug the event service accepts. */
export const PUBLIC_EVENT_SLUG_MAX_LENGTH = 200;

/** The public event read as `publicApiRateLimiter` sees it (mount-relative): the page's SSR fetch arrives over loopback. */
export const PUBLIC_EVENT_READ_PATTERN = /^\/events\/[a-z0-9-]+\/?$/;

/** The event service's text fields the public page copies; anything else it sends is dropped. */
export const PUBLIC_EVENT_TEXT_FIELDS = [
  'start',
  'end',
  'timezone',
  'city',
  'country',
  'venue_name',
  'venue_address',
  'description',
  'currency',
  'registration_closes',
] as const;

/** The event service's URL fields, copied only when https. */
export const PUBLIC_EVENT_URL_FIELDS = ['cover_url', 'website_url'] as const;
