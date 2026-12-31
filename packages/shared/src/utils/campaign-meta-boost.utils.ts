// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_BOOST_OBJECTIVES, META_BOOST_POST_PATTERN } from '../constants/campaign.constants';
import type { MetaConfigRefusal, MetaCreateControlsDraft } from '../interfaces/campaign.interface';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';

/**
 * Promoting an existing Facebook Page post (#7981), as campaign-service's `CheckBoost` has it (lfx-v2-campaign-service#1136).
 * campaign-service itself reads the post before it creates anything: that the connected Page published it, and that Meta lets it be
 * promoted.
 */

function held(value: unknown): boolean {
  return value !== undefined && value !== null && String(value).trim() !== '';
}

/** Whether the draft promotes an existing post, which then takes the place of the ad texts, the image and the videos. */
export function metaBoostPostChosen(draft: Pick<MetaCreateControlsDraft, 'boostPost'>): boolean {
  return draft.boostPost.trim() !== '';
}

/**
 * Why `value` cannot be sent as `metaConfig.boostPost` beside the rest of `meta`, or `null`: the id's shape, whatever gives the ad
 * content or a goal of its own, then the objective. Blank is none. Whatever itself needs Conversions or Leads is named before the
 * objective, so the form never asks for one objective and then for the other.
 */
export function metaBoostPostRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.boostPost', message });
  if (typeof value !== 'string') return refuse('The Facebook post must be text.');
  const post = value.trim();
  if (post === '') return null;
  if (!META_BOOST_POST_PATTERN.test(post)) return refuse('The Facebook post must be its id, <page id>_<post id>, both numbers. A link does not work.');
  const format = typeof meta['format'] === 'string' ? meta['format'].trim().toLowerCase() : '';
  const rules: readonly [boolean, string][] = [
    [format !== '' && format !== 'single', 'a carousel'],
    [Array.isArray(meta['variants']) && meta['variants'].length > 0, 'ads of its own'],
    [held(meta['leadFormId']), 'a lead form'],
    [held(meta['callToAction']), 'a call to action'],
    [held(meta['customConversionId']), 'a custom conversion'],
    [held(meta['pixelId']), 'a pixel'],
    [meta['valueBidding'] !== undefined && meta['valueBidding'] !== null, 'the purchase value switch'],
    [meta['advantagePlus'] === true, 'the Advantage+ sales or leads switch'],
    [meta['dynamicCreative'] === true, 'dynamic creative'],
    [meta['advantageCreative'] === true, 'Advantage+ creative'],
    [metaConfigRecord(meta['bidding'])?.['strategy'] === 'manual', 'manual bidding'],
  ];
  const conflict = rules.find(([isHeld]) => isHeld);
  if (conflict) return refuse(`A campaign that promotes an existing Facebook post can't use ${conflict[1]}. Remove one of the two.`);
  const objective = typeof meta['objective'] === 'string' ? meta['objective'].trim().toLowerCase() : '';
  // No objective runs as traffic.
  if (objective !== '' && !(META_BOOST_OBJECTIVES as readonly string[]).includes(objective)) {
    return refuse('Promoting an existing Facebook post needs the Awareness, Engagement or Traffic objective. Change the objective, or clear the post.');
  }
  return null;
}
