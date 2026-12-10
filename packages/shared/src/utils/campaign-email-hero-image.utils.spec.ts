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
import { campaignEmailHeroImageFileError, normalizeCampaignEmailHeroAlt } from './campaign-email-hero-image.utils';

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
