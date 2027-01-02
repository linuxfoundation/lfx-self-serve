// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type {
  CreativeAssetLibraryState,
  MetaAdVariant,
  MetaVariantImageContext,
  MetaVariantImageDraft,
  StoredCreativeAsset,
} from '../interfaces/campaign.interface';
import {
  metaVariantImageChosen,
  metaVariantImageRefusal,
  metaVariantImagesFromDraft,
  metaVariantImagesNote,
  metaVariantImagesOwn,
  metaVariantImagesWith,
  metaVariantImageViews,
  metaVariantsWithOwnImages,
} from './campaign-meta-variant-image.utils';

const A = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const B = '9b2c1e7a-0d4f-4e8b-a1c2-334455667788';
const img = (assetId: string, assetBriefId = 'b-1'): MetaVariantImageDraft => ({ assetId, assetBriefId });
const none = img('', '');
const ON: MetaVariantImageContext = { available: true, briefId: 'b-1' };
const THUMBS: MetaVariantImageContext = { ...ON, thumbnails: true };
const ad = (extra: Partial<MetaAdVariant> = {}): MetaAdVariant => ({ primaryText: 'p', headline: 'h', ...extra });
const asset = (over: Partial<StoredCreativeAsset>): StoredCreativeAsset => ({
  id: '',
  projectId: 'p',
  briefId: 'b-1',
  mimeType: 'image/png',
  byteSize: 1,
  checksum: '',
  ...over,
});
const library = (ids: string[], status: CreativeAssetLibraryState['status'] = 'ready'): CreativeAssetLibraryState => ({
  status,
  assets: ids.map((id) => asset({ id, role: id === B ? 'logo' : 'image' })),
});

describe('an image per Meta ad (#8097)', () => {
  it('sets one variant, padding the earlier ones', () => {
    expect(metaVariantImagesWith([], 1, img(A))).toEqual([none, img(A)]);
    expect(metaVariantImageChosen([none, img(A)], 1)).toBe(false);
    expect(metaVariantImageChosen([none, img(A)], 2)).toBe(true);
  });

  it.each<[string, MetaAdVariant, MetaVariantImageDraft, MetaVariantImageContext, MetaAdVariant]>([
    ['its own image over the shared address', ad({ imageUrl: 'https://x' }), img(A), ON, ad({ imageAssetId: A })],
    ['its own image over the shared upload', ad({ imageAssetId: B }), img(A), ON, ad({ imageAssetId: A })],
    ['the shared image without one', ad({ imageUrl: 'https://x' }), none, ON, ad({ imageUrl: 'https://x' })],
    ['its video alone', ad({ videoAssetId: B }), img(A), ON, ad({ videoAssetId: B })],
    ['its video with a thumbnail where one is taken (#8099)', ad({ videoAssetId: B }), img(A), THUMBS, ad({ videoAssetId: B, imageAssetId: A })],
    ["nothing of another brief's", ad(), img(A, 'b-2'), ON, ad()],
    ['nothing while stored images are off', ad(), img(A), { ...ON, available: false }, ad()],
  ])('sends %s', (_case, variant, image, context, sent) => {
    expect(metaVariantsWithOwnImages([variant], [image], context)).toEqual([sent]);
  });

  it('says which variants the shared image is not wanted on', () => {
    expect(metaVariantImagesOwn([img(A), img(B, 'b-2')], 3, ON)).toEqual([true, false, false]);
    expect(metaVariantImagesOwn([img(A)], 1, { ...ON, available: false })).toEqual([false]);
  });

  it("offers the image above and the brief's stored ones, and keeps a held one the library lacks", () => {
    const [first, second] = metaVariantImageViews(2, [img(A), img('gone-1234567')], library([A, B]), 'b-1');
    expect(first.options.map((option) => option.value)).toEqual(['', A, B]);
    expect(first.options[2].label).toContain('logo');
    expect(first.problem).toBe('');
    expect(second.options[1]).toEqual({ value: 'gone-1234567', label: 'Stored image gone-123' });
    expect(second.problem).toContain('No longer in');
    // On a video ad the same pick is its thumbnail (#8099).
    expect(metaVariantImageViews(1, [], library([A]), 'b-1', [true])[0].options[0].label).toBe('Chosen by Meta');
    // Where no thumbnail is taken, the pick stays only to be cleared.
    expect(metaVariantImageViews(1, [img(A)], library([A, B]), 'b-1', [true], false)[0].options.map((option) => option.value)).toEqual(['', A]);
  });

  it.each<[string, MetaVariantImageDraft, Partial<Parameters<typeof metaVariantImageRefusal>[0]>, string | null]>([
    ['a stored image', img(A), {}, null],
    ['one of another brief', img(A, 'b-2'), {}, 'variant 1 cannot be sent. Stored for a different brief'],
    ['one while no brief is saved', img(A), { context: { ...ON, briefId: '' } }, 'variant 1 cannot be sent. Save the brief'],
    ['one no longer stored', img(B), {}, 'variant 1 cannot be sent. No longer in'],
    ['one the library was not read for', img(B), { library: library([], 'error') }, null],
    ['one while stored images are off', img(A), { context: { ...ON, available: false } }, 'stored images are not available'],
    ['a thumbnail where none is taken', img(A), { variants: [{ videoAssetId: A }] }, 'the thumbnail on variant 1 cannot be sent. Thumbnails for video ads'],
    ['a thumbnail no longer stored', img(B), { context: THUMBS, variants: [{ videoAssetId: A }] }, 'the thumbnail on variant 1 cannot be sent'],
  ])('takes or refuses %s', (_case, image, extra, message) => {
    const refusal = metaVariantImageRefusal({ context: ON, images: [image], variants: [{}], library: library([A]), ...extra });
    if (message === null) expect(refusal).toBeNull();
    else expect(refusal).toContain(message);
  });

  it.each<[CreativeAssetLibraryState, string | null]>([
    [library([], 'idle'), 'Save the brief'],
    [library([], 'loading'), 'Loading'],
    [library([], 'error'), "Couldn't load"],
    [library([]), 'No images are stored'],
    [library([A]), null],
  ])('says why there is nothing to pick (%#)', (state, note) => {
    if (note === null) expect(metaVariantImagesNote(state)).toBeNull();
    else expect(metaVariantImagesNote(state)).toContain(note);
  });

  it('restores a saved list, reading a malformed entry as no image', () => {
    expect(metaVariantImagesFromDraft({})).toBeUndefined();
    expect(metaVariantImagesFromDraft({ metaVariantImages: [img(A), null, { assetId: 5 }] as unknown as MetaVariantImageDraft[] })).toEqual([
      img(A),
      none,
      none,
    ]);
  });
});
