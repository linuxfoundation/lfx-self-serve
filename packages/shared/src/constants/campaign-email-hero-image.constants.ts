// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * The image types the email hero upload accepts — campaign-service's hero-upload `content_type`
 * enum, which re-sniffs the bytes and refuses anything else.
 *
 * Kept apart from `CREATIVE_ASSET_MIME_TYPES` on purpose: that list is every ad image slot's
 * allowlist (PNG and JPEG), and an email banner is the one place a GIF is accepted. Widening the
 * ad list instead would change what every ad slot accepts.
 *
 * The one list both sides of this app check against: the browser's file picker and pre-upload check,
 * and the BFF route that refuses a body before it is base64-encoded and forwarded.
 */
export const CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif'] as const;

/** The value of the file picker's `accept` attribute: the same list, so the picker and the check cannot disagree. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT = CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES.join(',');

/**
 * The largest hero image this app uploads, in bytes (2 MiB).
 *
 * Bounded by campaign-service, not by taste: the image rides to it as a base64 JSON body (a third
 * larger), and campaign-service caps every JSON body that is not a creative-asset upload at 4 MiB
 * before it authenticates the caller. 2 MiB of image is about 2.7 MiB of base64, inside that cap with
 * room for the JSON around it; 3 MiB would not be. It is also far above what an email banner needs.
 */
export const CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

/** The picker's format line, kept beside the limit and the messages it must agree with. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_FORMAT_HINT = 'PNG, JPEG or GIF, up to 2 MB.';

/** Shown, and answered by the BFF, when an image exceeds `CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES`. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE = 'The image is larger than 2 MB. Choose a smaller PNG, JPEG or GIF.';

/** Shown, and answered by the BFF, when a file is not one of `CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES`. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE = 'Only PNG, JPEG and GIF images can be uploaded.';

/** Shown, and answered by the BFF, when the picked file has no bytes. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE = 'The image is empty. Choose another file.';

/** Shown when an upload fails and the server gave no reason the page can use. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_FAILED_MESSAGE = 'The image could not be uploaded. Please try again.';

/** The longest alt text the hero carries. The alt text is the campaign name, which can be long; a screen reader reads all of it. */
export const CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH = 200;
