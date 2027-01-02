// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  CampaignImplementationDraft,
  CreativeAssetLibraryState,
  MetaAdVariant,
  MetaVariantImageContext,
  MetaVariantImageDraft,
  MetaVariantImageView,
} from '../interfaces/campaign.interface';
import { storedCreativeAssetLabel } from './campaign-google-creative.utils';
import { metaConfigRecord, metaConfigText } from './campaign-meta-ad-options.utils';

/**
 * The image each Meta ad may carry in place of the one image every ad shares (#8097): a stored image of the open brief, sent as that
 * variant's `imageAssetId`. Held by the variant's position, as the videos are (`campaign-meta-video-form.utils`), since the
 * variants come from the brief's copy and are not edited on the tab. On a variant with a video it is the video's thumbnail, sent only
 * where this deployment takes one (#8099).
 */

const NO_IMAGE: MetaVariantImageDraft = { assetId: '', assetBriefId: '' };

/** `images` with variant `index` set to `image`, padded so every earlier variant has an entry. */
export function metaVariantImagesWith(images: readonly MetaVariantImageDraft[], index: number, image: MetaVariantImageDraft): MetaVariantImageDraft[] {
  const next = Array.from({ length: Math.max(images.length, index + 1) }, (_, i) => ({ ...(images[i] ?? NO_IMAGE) }));
  next[index] = { ...image };
  return next;
}

/** Whether any of the first `count` variants has an image of its own chosen, for this brief or another. */
export function metaVariantImageChosen(images: readonly MetaVariantImageDraft[], count: number): boolean {
  return images.slice(0, count).some((image) => image.assetId !== '');
}

/** Whether variant `index` sends its own image: stored images are offered (`available`) and it was picked for the open brief. */
function ownImage(images: readonly MetaVariantImageDraft[], index: number, context: MetaVariantImageContext): string {
  const image = images[index];
  return context.available && context.briefId !== '' && image?.assetBriefId === context.briefId ? image.assetId : '';
}

/** Whether each of the first `count` variants sends an image of its own, so the shared one is not wanted there. */
export function metaVariantImagesOwn(images: readonly MetaVariantImageDraft[], count: number, context: MetaVariantImageContext): boolean[] {
  return Array.from({ length: count }, (_, i) => ownImage(images, i, context) !== '');
}

/** The variants as a create sends them: one with its own image carries that in place of the shared one; a video ad carries it as its thumbnail, or keeps its video alone. */
export function metaVariantsWithOwnImages(
  variants: readonly MetaAdVariant[],
  images: readonly MetaVariantImageDraft[],
  context: MetaVariantImageContext
): MetaAdVariant[] {
  return variants.map((variant, i) => {
    const imageAssetId = ownImage(images, i, context);
    if (imageAssetId === '' || (variant.videoAssetId && !context.thumbnails)) return variant;
    const { imageUrl: _shared, ...rest } = variant;
    return { ...rest, imageAssetId };
  });
}

/** Why a picked thumbnail cannot be sent where video ads take none (#8099), on a single ad or a carousel card (#8101). */
export const META_THUMBNAILS_OFF_PROBLEM = 'Thumbnails for video ads are not available right now. Let Meta choose.';

/** Why variant `index`'s own image cannot be sent, or `''`: a thumbnail where none is taken, no saved brief, picked for another brief, or gone from a library that was read. */
function imageProblem(
  image: MetaVariantImageDraft | undefined,
  library: CreativeAssetLibraryState,
  briefId: string,
  video: boolean,
  thumbnails: boolean
): string {
  if (image === undefined || image.assetId === '') return '';
  if (video && !thumbnails) return META_THUMBNAILS_OFF_PROBLEM;
  // A failed re-save leaves the picks with no brief to send them for.
  if (briefId === '') return `Save the brief to send it, ${video ? 'or let Meta choose' : 'or choose the image above'}.`;
  const other = video ? 'or let Meta choose' : 'or the image above';
  if (image.assetBriefId !== briefId) return `Stored for a different brief. Choose one of this brief's images, ${other}.`;
  if (library.status === 'ready' && !library.assets.some((asset) => asset.id === image.assetId)) {
    return `No longer in the brief's stored images. Choose another one, ${other}.`;
  }
  return '';
}

/** Each of the first `count` variants' image control: its pick, the brief's stored images (a logo marked as one), and why the pick cannot be sent. */
export function metaVariantImageViews(
  count: number,
  images: readonly MetaVariantImageDraft[],
  library: CreativeAssetLibraryState,
  briefId: string,
  /** Whether each variant is a video ad, whose image is its thumbnail (#8099). */
  videos: readonly boolean[] = [],
  thumbnails = true
): MetaVariantImageView[] {
  const stored = library.assets.map((asset) => ({ value: asset.id, label: `${storedCreativeAssetLabel(asset)}${asset.role === 'logo' ? ' · logo' : ''}` }));
  return Array.from({ length: count }, (_, i) => {
    const held = images[i]?.assetId ?? '';
    // Where no thumbnail is taken, a video ad's pick can only be cleared.
    const offered = videos[i] && !thumbnails ? [] : stored;
    // A held image the library does not list stays as its own option, so it can be seen and cleared.
    const unlisted = held !== '' && !offered.some((option) => option.value === held) ? [{ value: held, label: `Stored image ${held.slice(0, 8)}` }] : [];
    return {
      assetId: held,
      options: [{ value: '', label: videos[i] ? 'Chosen by Meta' : 'The image above' }, ...unlisted, ...offered],
      problem: imageProblem(images[i], library, briefId, videos[i] === true, thumbnails),
    };
  });
}

/** Why the variants' own images hold Create, or `null`: never sent without a word as the shared image. `variants` are those the create would send, whose videos take an image as their thumbnail. */
export function metaVariantImageRefusal(input: {
  context: MetaVariantImageContext;
  images: readonly MetaVariantImageDraft[];
  variants: readonly Pick<MetaAdVariant, 'videoAssetId'>[];
  library: CreativeAssetLibraryState;
}): string | null {
  for (const [i, variant] of input.variants.entries()) {
    const image = input.images[i];
    if (image === undefined || image.assetId === '') continue;
    const video = Boolean(variant.videoAssetId);
    if (!input.context.available) {
      return `Meta Ads: stored images are not available right now. Set variant ${i + 1} to ${video ? 'the thumbnail Meta chooses' : 'the image above'}.`;
    }
    const problem = imageProblem(image, input.library, input.context.briefId, video, input.context.thumbnails === true);
    if (problem !== '') return `Meta Ads: the ${video ? 'thumbnail' : 'image'} on variant ${i + 1} cannot be sent. ${problem}`;
  }
  return null;
}

/** The variants' own images a restored draft sets back, each entry read field by field, or `undefined` when the draft carries no list. */
export function metaVariantImagesFromDraft(draft: Pick<CampaignImplementationDraft, 'metaVariantImages'>): MetaVariantImageDraft[] | undefined {
  const raw: unknown = draft.metaVariantImages;
  if (!Array.isArray(raw)) return undefined;
  return raw.map((entry: unknown) => {
    const record = metaConfigRecord(entry);
    return { assetId: metaConfigText(record?.['assetId']), assetBriefId: metaConfigText(record?.['assetBriefId']) };
  });
}

/** Why the variants' image lists have nothing stored to offer, or `null` when they do. A failed read is never shown as an empty library. */
export function metaVariantImagesNote(library: CreativeAssetLibraryState): string | null {
  if (library.status === 'idle') return 'Save the brief to pick one of its stored images for an ad.';
  if (library.status === 'loading') return "Loading the brief's stored images…";
  if (library.status === 'error') return "Couldn't load the brief's stored images. Reload the page to pick one for an ad.";
  return library.assets.length === 0 ? 'No images are stored for this brief yet.' : null;
}
