// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { META_AD_ADD_EXISTS_MARKER } from '../constants/campaign-meta-ad-add.constants';
import { readMetaAdAddContent, toCampaignServiceMetaAdAddBody } from './campaign-meta-ad-add.utils';

const ASSET = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const TEXT = { primaryText: 'Join us', headline: 'Open source summit' };

describe('readMetaAdAddContent (#7959)', () => {
  it('trims the text, leaves out what is not set and keeps the ad paused by default', () => {
    expect(readMetaAdAddContent({ primaryText: ' Join us ', headline: 'Open source summit', description: '  ' })).toEqual({ ...TEXT, activate: false });
  });

  it('keeps every member given', () => {
    const full = { ...TEXT, description: 'In May', imageAssetId: ASSET, videoAssetId: ASSET, activate: true, adSetId: '12', replacesAdId: '34' };
    expect(readMetaAdAddContent(full)).toEqual(full);
  });

  it('counts an emoji as one character, as campaign-service does', () => {
    expect(readMetaAdAddContent({ ...TEXT, headline: '🎉'.repeat(40) })).not.toHaveProperty('field');
  });

  it.each<[string, Record<string, unknown>]>([
    ['primaryText', { primaryText: ' ' }],
    ['primaryText', { primaryText: 'x'.repeat(126) }],
    ['headline', { headline: undefined }],
    ['headline', { headline: 'x'.repeat(41) }],
    ['description', { description: 'x'.repeat(31) }],
    ['description', { description: 5 }],
    ['imageAssetId', { imageAssetId: 'a/b' }],
    ['videoAssetId', { videoAssetId: null }],
    ['adSetId', { adSetId: '012' }],
    ['replacesAdId', { replacesAdId: '1/2', activate: true }],
    ['replacesAdId', { replacesAdId: '12' }],
    ['activate', { activate: 'true' }],
  ])('refuses a bad %s', (field, change) => {
    expect(readMetaAdAddContent({ ...TEXT, ...change })).toMatchObject({ field });
  });
});

describe('toCampaignServiceMetaAdAddBody (#7959)', () => {
  it('names only what is set', () => {
    expect(toCampaignServiceMetaAdAddBody({ ...TEXT, activate: false })).toEqual({ primary_text: 'Join us', headline: 'Open source summit', activate: false });
    expect(
      toCampaignServiceMetaAdAddBody({ ...TEXT, description: 'In May', imageAssetId: 'i', videoAssetId: 'v', activate: true, adSetId: '1', replacesAdId: '2' })
    ).toEqual({
      primary_text: 'Join us',
      headline: 'Open source summit',
      description: 'In May',
      image_asset_id: 'i',
      video_asset_id: 'v',
      activate: true,
      ad_set_id: '1',
      replaces_ad_id: '2',
    });
  });
});

describe('META_AD_ADD_EXISTS_MARKER (#7959)', () => {
  // campaign-service's own sentences (`internal/service/meta_ad_add.go`).
  it.each<[string, boolean]>([
    ['the new ad 1201 WAS added on Meta (active), but this campaign was modified or deleted by another request meanwhile', true],
    ['the new ad 1201 (creative 1202) was added but is still PAUSED: activating it failed', true],
    ['the new ad 1201 (creative 1202) was added PAUSED, but whether it is now ACTIVE is UNCONFIRMED', true],
    ['the creative 1202 was created, but its ad was not, so nothing was added to the ad set', false],
    ["the new ad's creative was not created, so no ad was created", false],
    ['the ad to replace is deleted or archived on Meta — nothing was added', false],
  ])('reads %j as added: %s', (message, exists) => {
    expect(META_AD_ADD_EXISTS_MARKER.test(message)).toBe(exists);
  });
});
