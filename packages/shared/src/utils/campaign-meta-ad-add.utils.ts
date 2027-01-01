// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_AD_ID_PATTERN, META_AD_SET_ID_PATTERN } from '../constants/campaign-optimize.constants';
import { META_CHAR_LIMITS } from '../constants/campaign.constants';
import { UUID_REGEX } from '../constants/regex.constants';
import type { CampaignServiceMetaAdAddBody, MetaAdAddContent } from '../interfaces/campaign-meta-ad-add.interface';

/** The optional ids of a new Meta ad: the field, the form it must have and what to say otherwise. */
const META_AD_ADD_IDS = [
  ['imageAssetId', UUID_REGEX, 'imageAssetId must be an image stored for this brief'],
  ['videoAssetId', UUID_REGEX, 'videoAssetId must be a video stored for this brief'],
  ['adSetId', META_AD_SET_ID_PATTERN, 'adSetId must be a Meta ad set id: 1-32 digits without a leading zero'],
  ['replacesAdId', META_AD_ID_PATTERN, 'replacesAdId must be a Meta ad id: 1-32 digits without a leading zero'],
] as const;

/**
 * The new ad in a request body (#7959), trimmed, or the first field that cannot be sent and why. campaign-service holds an
 * ad to the same limits and also checks what depends on the campaign (its ad sets, its format, the stored files).
 */
export function readMetaAdAddContent(body: Partial<Record<keyof MetaAdAddContent, unknown>>): MetaAdAddContent | { field: string; message: string } {
  const text = { primaryText: '', headline: '', description: '' };
  for (const field of ['primaryText', 'headline', 'description'] as const) {
    const raw = body[field] ?? '';
    if (typeof raw !== 'string') return { field, message: `${field} must be text` };
    text[field] = raw.trim();
    if (text[field] === '' && field !== 'description') return { field, message: `${field} is required` };
    // Characters, not UTF-16 units, as campaign-service counts them: an emoji is one.
    if ([...text[field]].length > META_CHAR_LIMITS[field]) return { field, message: `${field} must be at most ${META_CHAR_LIMITS[field]} characters` };
  }
  const ids: Partial<Record<(typeof META_AD_ADD_IDS)[number][0], string>> = {};
  for (const [field, pattern, message] of META_AD_ADD_IDS) {
    const raw = body[field];
    if (raw === undefined) continue;
    if (typeof raw !== 'string' || !pattern.test(raw)) return { field, message };
    ids[field] = raw;
  }
  const activate = body.activate ?? false;
  if (typeof activate !== 'boolean') return { field: 'activate', message: 'activate must be true or false' };
  if (ids.replacesAdId !== undefined && !activate) {
    return { field: 'replacesAdId', message: 'replacing an ad needs activate: the old ad is paused only once the new one is on' };
  }
  return {
    primaryText: text.primaryText,
    headline: text.headline,
    ...(text.description !== '' && { description: text.description }),
    ...ids,
    activate,
  };
}

/** The new ad as campaign-service's `add-meta-ad` takes it. A member that is not set is left out. */
export function toCampaignServiceMetaAdAddBody(ad: MetaAdAddContent): CampaignServiceMetaAdAddBody {
  return {
    primary_text: ad.primaryText,
    headline: ad.headline,
    ...(ad.description !== undefined && { description: ad.description }),
    ...(ad.imageAssetId !== undefined && { image_asset_id: ad.imageAssetId }),
    ...(ad.videoAssetId !== undefined && { video_asset_id: ad.videoAssetId }),
    activate: ad.activate,
    ...(ad.adSetId !== undefined && { ad_set_id: ad.adSetId }),
    ...(ad.replacesAdId !== undefined && { replaces_ad_id: ad.replacesAdId }),
  };
}
