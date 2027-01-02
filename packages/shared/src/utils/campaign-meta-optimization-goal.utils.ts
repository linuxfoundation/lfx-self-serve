// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { MetaConfigRefusal } from '../interfaces/campaign.interface';
import { metaConfigRecord, metaConfigText, metaValueHeld } from './campaign-meta-ad-options.utils';

/**
 * Why the optimization goal cannot be sent beside the rest of `raw` (#8094), or `null`, as campaign-service's `CheckGoalDelivery` and
 * `CheckGoalCreatives` have it (lfx-v2-campaign-service#1159): a frequency cap, a cost goal, then the ads. `metaAdOptionsRefusal`
 * checks the goal itself. No goal is the objective's own, which the other fields' rules cover.
 */
export function metaOptimizationGoalConflict(raw: unknown): MetaConfigRefusal | null {
  const meta = metaConfigRecord(raw) ?? {};
  const goal = metaConfigText(meta['optimizationGoal']).toUpperCase();
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.optimizationGoal', message });
  if (goal === '') return null;
  if (metaValueHeld(meta['frequencyCap']) && goal !== 'REACH' && goal !== 'THRUPLAY') {
    return refuse('A frequency cap needs the Reach or ThruPlay optimization goal. Change the goal, or remove the cap.');
  }
  if (metaValueHeld(meta['costCap']) && (goal === 'REACH' || goal === 'IMPRESSIONS')) {
    return refuse("A cost per result goal can't be used with the Reach or Impressions optimization goal. Remove one of the two.");
  }
  if (goal !== 'THRUPLAY' && goal !== 'AD_RECALL_LIFT') return null;
  // A promoted post is the ad itself: the create sends no variants with it.
  const promotesPost = metaValueHeld(meta['boostPost']) || metaValueHeld(meta['boostInstagramMedia']);
  const variants = !promotesPost && Array.isArray(meta['variants']) ? (meta['variants'] as unknown[]) : [];
  const videos = variants.filter((variant) => metaValueHeld(metaConfigRecord(variant)?.['videoAssetId'])).length;
  if (goal === 'AD_RECALL_LIFT') {
    return videos > 0 && videos < variants.length ? refuse('The Ad recall lift optimization goal needs ads that are all images or all videos.') : null;
  }
  if (promotesPost || metaConfigText(meta['format']).toLowerCase() === 'carousel') {
    return refuse("The ThruPlay optimization goal counts plays of a video ad, so it can't be used with a carousel or an existing post.");
  }
  return variants.length === 0 || videos < variants.length
    ? refuse('The ThruPlay optimization goal counts plays of a video, so every ad needs a video.')
    : null;
}
