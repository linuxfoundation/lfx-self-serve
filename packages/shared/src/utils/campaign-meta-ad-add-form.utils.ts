// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_AD_ADD_INCOMPLETE_MESSAGE, META_AD_ADD_UNCONFIRMED_OUTCOME } from '../constants/campaign-meta-ad-add.constants';
import { META_CHAR_LIMITS } from '../constants/campaign.constants';
import type { MetaAdAddAnswer, MetaAdAddDraft, MetaAdAddFieldErrors, MetaAdAddOption } from '../interfaces/campaign-meta-ad-add-form.interface';
import type { CampaignServiceMetaAdAdd, MetaAdAddContent } from '../interfaces/campaign-meta-ad-add.interface';
import type { MetaAdDisplayRow } from '../interfaces/campaign-optimize.interface';
import type { CreativeAssetLibrary } from '../interfaces/campaign.interface';
import { redditAdCreativeAssetOptions } from './campaign-reddit-ad-creative.utils';
import { codePointLength } from './string.utils';

// Rules of the **Add ad** form in the Optimize tab's Meta ad sets panel (#7960). The server holds the same ad to
// `readMetaAdAddContent`, and campaign-service to its own.

const TEXT_LABELS = { primaryText: 'Primary text', headline: 'Headline', description: 'Description' } as const;

/** Why each field cannot be sent; empty when the ad can be added. */
export function metaAdAddDraftErrors(draft: MetaAdAddDraft): MetaAdAddFieldErrors {
  const errors: MetaAdAddFieldErrors = {};
  for (const field of ['primaryText', 'headline', 'description'] as const) {
    const length = codePointLength(draft[field].trim());
    if (length === 0 && field !== 'description') errors[field] = `${TEXT_LABELS[field]} is required.`;
    if (length > META_CHAR_LIMITS[field]) errors[field] = `${TEXT_LABELS[field]} must be at most ${META_CHAR_LIMITS[field]} characters (now ${length}).`;
  }
  if (draft.media === 'image' && draft.imageAssetId === '') errors.imageAssetId = 'Choose a stored image.';
  if (draft.media === 'video' && draft.videoAssetId === '') errors.videoAssetId = 'Choose a stored video.';
  return errors;
}

/** Every refusal in one sentence, for the form's live region; `''` when there is none. */
export function metaAdAddErrorSummary(errors: MetaAdAddFieldErrors): string {
  const messages = Object.values(errors);
  return messages.length === 0 ? '' : `The ad cannot be added yet. ${messages.join(' ')}`;
}

/**
 * The ad a valid form adds to `adSetId`, or `null` when it cannot be sent. Only the chosen kind of file is sent, and an ad
 * is replaced only when the new one is turned on and `ads`, which may be re-read while the form is open, still offers it.
 */
export function metaAdAddContentFromDraft(
  draft: MetaAdAddDraft,
  adSetId: string,
  ads: readonly Pick<MetaAdDisplayRow, 'id' | 'name' | 'listed' | 'status'>[]
): MetaAdAddContent | null {
  if (Object.keys(metaAdAddDraftErrors(draft)).length > 0) return null;
  const description = draft.description.trim();
  const replaces = draft.activate && metaAdAddReplaceOptions(ads).some(({ value }) => value === draft.replacesAdId);
  return {
    primaryText: draft.primaryText.trim(),
    headline: draft.headline.trim(),
    ...(description !== '' && { description }),
    ...(draft.media === 'image' && { imageAssetId: draft.imageAssetId }),
    ...(draft.media === 'video' && { videoAssetId: draft.videoAssetId }),
    activate: draft.activate,
    adSetId,
    ...(replaces && { replacesAdId: draft.replacesAdId }),
  };
}

/** The form's values for an ad that was refused, so its text survives the list refresh a refusal can ask for (#7961). */
export function metaAdAddDraftFromContent(ad: MetaAdAddContent): MetaAdAddDraft {
  let media: MetaAdAddDraft['media'] = 'none';
  if (ad.imageAssetId !== undefined) media = 'image';
  if (ad.videoAssetId !== undefined) media = 'video';
  return {
    primaryText: ad.primaryText,
    headline: ad.headline,
    description: ad.description ?? '',
    media,
    imageAssetId: ad.imageAssetId ?? '',
    videoAssetId: ad.videoAssetId ?? '',
    activate: ad.activate,
    replacesAdId: ad.replacesAdId ?? '',
  };
}

/** The brief's stored PNG and JPEG images and MP4 videos, as the form's lists offer them. */
export function metaAdAddFileOptions(library: Pick<CreativeAssetLibrary, 'assets' | 'videos'>): { images: MetaAdAddOption[]; videos: MetaAdAddOption[] } {
  return {
    images: redditAdCreativeAssetOptions(library.assets),
    videos: (library.videos ?? []).map(({ id, byteSize }) => ({ value: id, label: `MP4 ${(byteSize / 1_000_000).toFixed(1)} MB (${id.slice(0, 8)})` })),
  };
}

/** The ads that can be replaced: those Meta lists as on. Replacing pauses the ad, so a paused one is not offered. */
export function metaAdAddReplaceOptions(ads: readonly Pick<MetaAdDisplayRow, 'id' | 'name' | 'listed' | 'status'>[]): MetaAdAddOption[] {
  return ads.filter((ad) => ad.listed && ad.status === 'ACTIVE').map(({ id, name }) => ({ value: id, label: name }));
}

/** What the confirm step says will happen to the live campaign. */
export function metaAdAddConfirmation(ad: MetaAdAddContent, adSetName: string, ads: readonly Pick<MetaAdDisplayRow, 'id' | 'name'>[]): string {
  if (!ad.activate) return `This adds a paused ad to ${adSetName}. It does not run until it is turned on.`;
  const added = `This adds an ad to ${adSetName} and turns it on, so it can start spending the campaign's budget.`;
  if (ad.replacesAdId === undefined) return added;
  const replaced = ads.find(({ id }) => id === ad.replacesAdId)?.name ?? ad.replacesAdId;
  return `${added} Then ${replaced} is paused.`;
}

/**
 * What a 2xx answer to an add proves (#7961). It counts as added only when it names an ad in the ad set asked for, in the
 * status asked for (on, or paused), with the replaced ad named. An answer that names the ad but not the rest is `incomplete`; any other is
 * `unconfirmed`. Neither may be repeated.
 */
export function metaAdAddAnswer(ad: MetaAdAddContent, adSetName: string, result: Partial<CampaignServiceMetaAdAdd> | null | undefined): MetaAdAddAnswer {
  if (!result?.ad_id || result.ad_set_id !== ad.adSetId) return { state: 'unconfirmed', message: META_AD_ADD_UNCONFIRMED_OUTCOME.message };
  const asAsked = result.status === (ad.activate ? 'ACTIVE' : 'PAUSED');
  const replaced = ad.replacesAdId === undefined || result.replaced_ad_id === ad.replacesAdId;
  if (!asAsked || !replaced) return { state: 'incomplete', message: META_AD_ADD_INCOMPLETE_MESSAGE };
  const added = ad.activate ? `Added an ad to ${adSetName} and turned it on.` : `Added a paused ad to ${adSetName}.`;
  return { state: 'added', message: ad.replacesAdId === undefined ? added : `${added} The ad it replaces is paused.` };
}
