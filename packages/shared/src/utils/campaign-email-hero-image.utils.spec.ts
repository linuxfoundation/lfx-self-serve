// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH,
  CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES,
  CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE,
  CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE,
} from '../constants/campaign-email-hero-image.constants';
import {
  campaignEmailHeroImageFileError,
  isCampaignEmailHeroImageMimeType,
  normalizeCampaignEmailHeroAlt,
  sniffCampaignEmailHeroImageMimeType,
} from './campaign-email-hero-image.utils';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00];
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10];
const ascii = (text: string) => [...new TextEncoder().encode(text)];

describe('campaignEmailHeroImageFileError', () => {
  it.each([
    ['a PNG', { type: 'image/png', size: 1024 }],
    ['a JPEG', { type: 'image/jpeg', size: 1 }],
    ['a GIF', { type: 'image/gif', size: 4096 }],
    ['an image exactly at the limit', { type: 'image/png', size: CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES }],
  ])('accepts %s', (_label, file) => {
    expect(campaignEmailHeroImageFileError(file)).toBe('');
  });

  it.each([
    ['a WebP', { type: 'image/webp', size: 1024 }],
    ['an SVG', { type: 'image/svg+xml', size: 1024 }],
    ['an MP4', { type: 'video/mp4', size: 1024 }],
    ['a file the browser could not type', { type: '', size: 1024 }],
  ])('refuses %s as the wrong type', (_label, file) => {
    expect(campaignEmailHeroImageFileError(file)).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE);
  });

  it('refuses an empty file', () => {
    expect(campaignEmailHeroImageFileError({ type: 'image/png', size: 0 })).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_EMPTY_MESSAGE);
  });

  it('refuses an image one byte over the limit', () => {
    expect(campaignEmailHeroImageFileError({ type: 'image/jpeg', size: CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES + 1 })).toBe(
      CAMPAIGN_EMAIL_HERO_IMAGE_TOO_LARGE_MESSAGE
    );
  });

  it('judges the type before the size, as the BFF does, so the same file gets the same reason on both sides', () => {
    expect(campaignEmailHeroImageFileError({ type: 'image/webp', size: CAMPAIGN_EMAIL_HERO_IMAGE_MAX_BYTES + 1 })).toBe(
      CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE
    );
    expect(campaignEmailHeroImageFileError({ type: 'image/webp', size: 0 })).toBe(CAMPAIGN_EMAIL_HERO_IMAGE_WRONG_TYPE_MESSAGE);
  });
});

describe('normalizeCampaignEmailHeroAlt', () => {
  it('keeps an ordinary campaign name as it is', () => {
    expect(normalizeCampaignEmailHeroAlt('State of Open Source Survey 2026')).toBe('State of Open Source Survey 2026');
  });

  it('trims the ends', () => {
    expect(normalizeCampaignEmailHeroAlt('  OpenSSF Report  ')).toBe('OpenSSF Report');
  });

  it('strips direction overrides and zero-width characters, which would reorder or hide text in a sent email', () => {
    expect(normalizeCampaignEmailHeroAlt('Survey\u202Egnirts\u200B Name')).toBe('Surveygnirts Name');
  });

  it('keeps the joiners that spell names in scripts that need them', () => {
    expect(normalizeCampaignEmailHeroAlt('क्\u200Dष')).toBe('क्\u200Dष');
  });

  it('caps the length, counting what is left after the strip', () => {
    const long = `${'a\u200B'.repeat(CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH + 50)}`;

    expect(normalizeCampaignEmailHeroAlt(long)).toBe('a'.repeat(CAMPAIGN_EMAIL_HERO_IMAGE_ALT_MAX_LENGTH));
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
    ['an array', ['Survey']],
    ['an object', { name: 'Survey' }],
  ])('answers an empty string for %s, not a coerced one', (_label, value) => {
    expect(normalizeCampaignEmailHeroAlt(value)).toBe('');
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
