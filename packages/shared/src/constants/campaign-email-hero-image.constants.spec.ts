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
  isCampaignEmailHeroImageMimeType,
  sniffCampaignEmailHeroImageMimeType,
} from './campaign-email-hero-image.constants';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];
const ascii = (text: string) => [...new TextEncoder().encode(text)];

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

describe('isCampaignEmailHeroImageMimeType', () => {
  it.each([
    ['image/png', true],
    ['image/jpeg', true],
    ['image/gif', true],
    ['image/webp', false],
    ['image/svg+xml', false],
    ['video/mp4', false],
    ['application/pdf', false],
    ['IMAGE/PNG', false],
    ['', false],
    [undefined, false],
    [42, false],
  ])('answers %s with %s', (value, expected) => {
    expect(isCampaignEmailHeroImageMimeType(value)).toBe(expected);
  });
});

describe('sniffCampaignEmailHeroImageMimeType', () => {
  it.each([
    ['a PNG', new Uint8Array(PNG), 'image/png'],
    ['a JPEG', new Uint8Array(JPEG), 'image/jpeg'],
    ['a GIF87a', new Uint8Array([...ascii('GIF87a'), 0x01, 0x00]), 'image/gif'],
    ['a GIF89a', new Uint8Array([...ascii('GIF89a'), 0x01, 0x00]), 'image/gif'],
    ['a GIF header with nothing after it', new Uint8Array(ascii('GIF89a')), 'image/gif'],
    ['a GIF cut off inside its signature', new Uint8Array(ascii('GIF89')), null],
    ['a GIF with an unknown version', new Uint8Array(ascii('GIF90a')), null],
    ['HTML dressed as an image', new Uint8Array(ascii('<html><script>')), null],
    ['an SVG', new Uint8Array(ascii('<svg xmlns="http://www.w3.org/2000/svg"/>')), null],
    ['a WebP', new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBP')]), null],
    ['an empty buffer', new Uint8Array(0), null],
    ['a plain array', [...ascii('GIF89a')], null],
    ['a string', 'GIF89a', null],
    ['nothing', undefined, null],
  ])('reads %s as %s', (_label, bytes, expected) => {
    expect(sniffCampaignEmailHeroImageMimeType(bytes)).toBe(expected);
  });

  it('reads a Node Buffer, which is what the BFF raw parser hands it', () => {
    expect(sniffCampaignEmailHeroImageMimeType(Buffer.from(ascii('GIF89a')))).toBe('image/gif');
    expect(sniffCampaignEmailHeroImageMimeType(Buffer.from(PNG))).toBe('image/png');
  });
});
