// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ServerFlagUserContext } from '../interfaces/server-request-context.interface';

/** LaunchDarkly flag for the public event page. Missing or off, the page is not found. */
export const EVENT_PUBLIC_PAGE_FLAG = 'event-public-page';

/** The one LaunchDarkly context every signed-out visitor is evaluated as, so the flag is on for all of them or none. */
export const PUBLIC_EVENT_ANONYMOUS_FLAG_CONTEXT: ServerFlagUserContext = { key: 'anonymous-public-event-visitor', anonymous: true };

/** The event service's slug alphabet (its `/events/{slug}/public` contract). */
export const PUBLIC_EVENT_SLUG_PATTERN = /^[A-Za-z0-9_-]+$/;

/** Longest slug the event service accepts. */
export const PUBLIC_EVENT_SLUG_MAX_LENGTH = 200;

/** The public event read as `publicApiRateLimiter` sees it (mount-relative): the page's SSR fetch arrives over loopback. */
export const PUBLIC_EVENT_READ_PATTERN = /^\/events\/[A-Za-z0-9_-]+\/?$/;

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
export const PUBLIC_EVENT_URL_FIELDS = ['website_url', 'registration_url'] as const;

/** The event service's image fields, copied only when https on the events website (#8006). */
export const PUBLIC_EVENT_IMAGE_FIELDS = ['cover_url', 'share_image_url', 'logo_url'] as const;

/** The one form an event's colour is taken in. */
export const PUBLIC_EVENT_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

/**
 * Width over height from which a cover takes the name, logo and dates on it (#8044). The website's banners are about 3.2:1 and hold no
 * text; its narrower social cards often have the event's name and dates drawn in.
 */
export const PUBLIC_EVENT_BANNER_MIN_RATIO = 2.5;

/** The one host an event's images are shown from. */
export const PUBLIC_EVENT_IMAGE_HOST = 'events.linuxfoundation.org';

/** Link preview image for an event with neither a share image nor a cover (#8006): 1200x630, served from the app's public assets. */
export const PUBLIC_EVENT_DEFAULT_PREVIEW_IMAGE_PATH = '/images/event-card-default.png';

/** Everything the public event page writes to the head for a link preview (#7940). */
export const PUBLIC_EVENT_PREVIEW_TAG_SELECTORS = [
  'meta[name="description"]',
  'meta[property^="og:"]',
  'meta[name^="twitter:"]',
  'link[rel="canonical"]',
  'script[type="application/ld+json"]',
];

/** How long Register waits for the signed-in reads before going ahead without them. */
export const PUBLIC_EVENT_VIEWER_READ_TIMEOUT_MS = 10_000;
