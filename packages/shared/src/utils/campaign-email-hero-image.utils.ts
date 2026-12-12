// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH,
  CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES,
  CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES,
  CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE,
} from '../constants/campaign-email-hero-image.constants';
import { sniffCreativeAssetMimeType } from '../constants/campaign.constants';
import type { CampaignEmailHeroImageMimeType } from '../interfaces/campaign-email-hero-image.interface';
import { sanitizeDisplayText } from './html-utils';

/**
 * Why a picked file cannot be the email hero image, or `''` when it can.
 *
 * Judged from what the browser knows before any upload: the declared type and the size. The bytes
 * are checked by the BFF (`sniffCampaignEmailHeroImageMimeType`) and again by campaign-service, so a
 * file whose name and type lie still stops there; this only spares the round trip for the common
 * mistakes. The order matches the BFF's, so the same file gets the same reason on both sides: type,
 * then empty, then too large.
 */
export function campaignEmailHeroImageFileError(file: { type: string; size: number }): string {
  if (!isCampaignEmailHeroImageMimeType(file.type)) return CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE;
  if (file.size <= 0) return CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE;
  if (file.size > CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES) return CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE;
  return '';
}

/**
 * The hero image's alt text as it is staged and as it is kept: `''` unless `value` is a string, trimmed, stripped of invisible
 * and direction-overriding characters (`sanitizeDisplayText`) because it becomes an `alt` attribute in a sent email, and
 * capped at `CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH` so a long campaign name cannot become a paragraph a screen reader reads
 * aloud. The cap is applied AFTER the strip, so it counts what is sent.
 *
 * ONE normalizer for both ends: the campaigns page stages its result and the BFF controller re-applies it to whatever a caller
 * sent, so the two cannot disagree about what the alt text is.
 */
export function normalizeCampaignEmailHeroAlt(value: unknown): string {
  return sanitizeDisplayText(typeof value === 'string' ? value.trim() : '').slice(0, CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH);
}

/** Whether a declared MIME type is one `CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES` admits. */
export function isCampaignEmailHeroImageMimeType(value: unknown): value is CampaignEmailHeroImageMimeType {
  return typeof value === 'string' && (CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

/**
 * The hero image type the leading bytes actually are, or `null`.
 *
 * Checked by the BFF before forwarding, because a declared `Content-Type` is the caller's claim:
 * campaign-service re-sniffs and refuses a mismatch anyway, so this turns that upstream 400 into the
 * same readable refusal the wrong-type case gets, without a base64 round trip. PNG and JPEG are read
 * by `sniffCreativeAssetMimeType`; GIF is its six-byte signature, `GIF87a` or `GIF89a`.
 */
export function sniffCampaignEmailHeroImageMimeType(bytes: unknown): CampaignEmailHeroImageMimeType | null {
  // Only a real byte buffer is read, as in `sniffCreativeAssetMimeType`: a request body tampered into
  // an array or a string would otherwise have its `length` and indexes read as bytes.
  if (Array.isArray(bytes) || !(bytes instanceof Uint8Array)) return null;
  const image = sniffCreativeAssetMimeType(bytes);
  if (image !== null) return image;
  const signature = String.fromCharCode(...bytes.subarray(0, 6));
  return signature === 'GIF87a' || signature === 'GIF89a' ? 'image/gif' : null;
}
