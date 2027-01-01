// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { EMPTY_META_AD_ADD_DRAFT } from '../constants/campaign-meta-ad-add-form.constants';
import type { MetaAdAddDraft } from '../interfaces/campaign-meta-ad-add-form.interface';
import type { StoredCreativeAsset } from '../interfaces/campaign.interface';
import {
  metaAdAddAnswer,
  metaAdAddConfirmation,
  metaAdAddContentFromDraft,
  metaAdAddDraftErrors,
  metaAdAddDraftFromContent,
  metaAdAddErrorSummary,
  metaAdAddFileOptions,
  metaAdAddReplaceOptions,
} from './campaign-meta-ad-add-form.utils';
import { readMetaAdAddContent } from './campaign-meta-ad-add.utils';

const IMAGE = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const VIDEO = '6f9619ff-8b86-d011-b42d-00c04fc964ff';

const storedImage = (overrides: Partial<StoredCreativeAsset> = {}): StoredCreativeAsset => ({
  id: IMAGE,
  projectId: 'p-1',
  briefId: 'b-1',
  mimeType: 'image/png',
  byteSize: 1,
  checksum: 'x',
  ...overrides,
});
const VALID: MetaAdAddDraft = { ...EMPTY_META_AD_ADD_DRAFT, primaryText: ' Join us ', headline: 'Open source summit' };
const ADS = [
  { id: '1', name: 'Ad one', listed: true, status: 'ACTIVE' },
  { id: '2', name: 'Ad two', listed: true, status: 'PAUSED' },
  { id: '3', name: 'Ad three', listed: false, status: 'ACTIVE' },
];

describe('metaAdAddDraftErrors (#7960)', () => {
  it.each<[string, Partial<MetaAdAddDraft>, string[]]>([
    ['a valid text ad', {}, []],
    ['missing text', { primaryText: ' ', headline: '' }, ['primaryText', 'headline']],
    [
      'text over the limits',
      { primaryText: 'x'.repeat(126), headline: 'x'.repeat(41), description: 'x'.repeat(31) },
      ['primaryText', 'headline', 'description'],
    ],
    ['emoji counted as one character', { headline: '🎉'.repeat(40) }, []],
    ['an image not chosen', { media: 'image', videoAssetId: VIDEO }, ['imageAssetId']],
    ['a video not chosen', { media: 'video', imageAssetId: IMAGE }, ['videoAssetId']],
  ])('%s', (_label, change, fields) => {
    const errors = metaAdAddDraftErrors({ ...VALID, ...change });
    expect(Object.keys(errors)).toEqual(fields);
    expect(metaAdAddErrorSummary(errors) === '').toBe(fields.length === 0);
  });
});

describe('metaAdAddContentFromDraft (#7960)', () => {
  it.each<[string, Partial<MetaAdAddDraft>, object]>([
    ['text only, paused', {}, { activate: false }],
    ['only the chosen kind of file', { media: 'video', imageAssetId: IMAGE, videoAssetId: VIDEO }, { videoAssetId: VIDEO, activate: false }],
    [
      'an image and a description',
      { media: 'image', imageAssetId: IMAGE, description: ' In May ' },
      { imageAssetId: IMAGE, description: 'In May', activate: false },
    ],
    ['a replaced ad with the new one on', { activate: true, replacesAdId: '1' }, { activate: true, replacesAdId: '1' }],
    ['no replaced ad once it is no longer on', { activate: true, replacesAdId: '2' }, { activate: true }],
    ['no replaced ad while the new one stays paused', { replacesAdId: '1' }, { activate: false }],
  ])('sends %s, as the server reads it back', (_label, change, expected) => {
    const ad = metaAdAddContentFromDraft({ ...VALID, ...change }, '12', ADS);
    expect(ad).toEqual({ primaryText: 'Join us', headline: 'Open source summit', adSetId: '12', ...expected });
    expect(readMetaAdAddContent({ ...ad })).toEqual(ad);
    // A refused ad goes back into the form and sends the same again (#7961).
    expect(ad && metaAdAddContentFromDraft(metaAdAddDraftFromContent(ad), '12', ADS)).toEqual(ad);
  });

  it('sends nothing while a field is refused', () => {
    expect(metaAdAddContentFromDraft(EMPTY_META_AD_ADD_DRAFT, '12', ADS)).toBeNull();
  });
});

describe('the form lists and confirm step (#7960)', () => {
  it('offers stored images and videos, and only ads that are on for replacing', () => {
    expect(
      metaAdAddFileOptions({ assets: [storedImage({ width: 1080, height: 1080 })], videos: [{ id: VIDEO, byteSize: 12_345_678, checksum: 'x' }] })
    ).toEqual({
      images: [{ value: IMAGE, label: 'PNG 1080×1080 (3f2504e0)' }],
      videos: [{ value: VIDEO, label: 'MP4 12.3 MB (6f9619ff)' }],
    });
    expect(metaAdAddReplaceOptions(ADS)).toEqual([{ value: '1', label: 'Ad one' }]);
  });

  it.each([
    [{ activate: false }, 'does not run until it is turned on'],
    [{ activate: true }, 'can start spending'],
    [{ activate: true, replacesAdId: '1' }, 'Then Ad one is paused.'],
  ])('says what %o does', (change, text) => {
    expect(metaAdAddConfirmation({ primaryText: 'a', headline: 'b', ...change }, 'Set A', ADS)).toContain(text);
  });
});

describe('metaAdAddAnswer (#7961)', () => {
  const paused = { primaryText: 'a', headline: 'b', activate: false, adSetId: '12' };
  const on = { ...paused, activate: true };
  const swap = { ...on, replacesAdId: '1' };

  it.each([
    ['a paused ad', paused, { ad_id: '9', ad_set_id: '12', status: 'PAUSED' }, 'added', 'Added a paused ad to Set A.'],
    ['an ad turned on', on, { ad_id: '9', ad_set_id: '12', status: 'ACTIVE' }, 'added', 'turned it on'],
    ['a replaced ad', swap, { ad_id: '9', ad_set_id: '12', status: 'ACTIVE', replaced_ad_id: '1' }, 'added', 'The ad it replaces is paused.'],
    ['an ad left off', on, { ad_id: '9', ad_set_id: '12', status: 'PAUSED' }, 'incomplete', 'Do not add it again'],
    ['a paused ad that is on', paused, { ad_id: '9', ad_set_id: '12', status: 'ACTIVE' }, 'incomplete', 'Do not add it again'],
    ['a paused ad with no status', paused, { ad_id: '9', ad_set_id: '12' }, 'incomplete', 'Do not add it again'],
    ['no word on the replaced ad', swap, { ad_id: '9', ad_set_id: '12', status: 'ACTIVE' }, 'incomplete', 'Do not add it again'],
    ['another ad set', on, { ad_id: '9', ad_set_id: '13', status: 'ACTIVE' }, 'unconfirmed', 'could not be confirmed'],
    ['no ad', on, { ad_set_id: '12', status: 'ACTIVE' }, 'unconfirmed', 'could not be confirmed'],
    ['an empty body', on, null, 'unconfirmed', 'could not be confirmed'],
  ] as const)('reads %s', (_name, ad, result, state, text) => {
    const answer = metaAdAddAnswer(ad, 'Set A', result);
    expect(answer.state).toBe(state);
    expect(answer.message).toContain(text);
  });
});
