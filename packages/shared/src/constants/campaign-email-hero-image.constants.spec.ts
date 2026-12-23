// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CREATIVE_ASSET_MIME_TYPES } from './campaign.constants';
import {
  CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT,
  CAMPAIGN_EMAIL_HERO_IMAGE_FORMAT_HINT,
  CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES,
  CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES,
  CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
} from './campaign-email-hero-image.constants';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];

describe('email hero image constants', () => {
  it('admits a GIF that the ad-creative image list does not, and every type that list does', () => {
    expect([...CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES]).toEqual(['image/png', 'image/jpeg', 'image/gif']);
    // The ad list stays PNG and JPEG: widening it would let a GIF reach platforms that refuse one.
    expect([...CREATIVE_ASSET_MIME_TYPES]).not.toContain('image/gif');
    for (const type of CREATIVE_ASSET_MIME_TYPES) {
      expect(CAMPAIGN_EMAIL_HERO_IMAGE_MIME_TYPES).toContain(type);
    }
  });

  it('feeds the file picker the same list the check uses', () => {
    expect(CAMPAIGN_EMAIL_HERO_IMAGE_ACCEPT).toBe('image/png,image/jpeg,image/gif');
  });

  it('caps the image at 2 MiB, which keeps its base64 JSON body inside campaign-service 4 MiB cap on a non-asset body', () => {
    expect(CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES).toBe(2 * 1024 * 1024);
    // base64 grows 4/3; the body is the encoded image plus a little JSON.
    expect(Math.ceil(CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES / 3) * 4).toBeLessThan(4 * 1024 * 1024);
  });

  it('states the limit in the words the picker and the 413 show, so they cannot drift from the number', () => {
    const megabytes = `${CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES / (1024 * 1024)} MB`;
    expect(CAMPAIGN_EMAIL_HERO_IMAGE_FORMAT_HINT).toContain(megabytes);
    expect(CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE).toContain(megabytes);
  });
});
