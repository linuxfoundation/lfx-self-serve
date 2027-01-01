// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_BOOST_OBJECTIVES, META_BOOST_POST_PATTERN, META_LEAD_FORM_ID_PATTERN } from '../constants/campaign.constants';
import type { MetaConfigRefusal, MetaCreateControlsDraft } from '../interfaces/campaign.interface';
import { metaConfigRecord, metaValueHeld as held } from './campaign-meta-ad-options.utils';
import { metaInstagramNeed } from './campaign-meta-message-ads.utils';

/**
 * Promoting an existing Facebook Page post (#7981) or Instagram post (#7988), as campaign-service's `CheckBoost` has it
 * (lfx-v2-campaign-service#1136, #1202). campaign-service itself reads the post before it creates anything: that the connected Page,
 * or the campaign's Instagram account, published it, and that Meta lets it be promoted.
 */

/** Whether the draft promotes an existing post, which then takes the place of the ad texts, the image and the videos. */
export function metaBoostPostChosen(draft: Pick<MetaCreateControlsDraft, 'boostPost' | 'boostInstagramMedia'>): boolean {
  return draft.boostPost.trim() !== '' || draft.boostInstagramMedia.trim() !== '';
}

/**
 * Why a campaign that promotes an existing post of `network` cannot go beside the rest of `meta`, or `null`: a post of the other
 * network, whatever gives the ad content or a goal of its own, then the objective. Whatever itself needs Conversions or Leads is
 * named before the objective, so the form never asks for one objective and then for the other.
 */
function boostConflict(network: 'Facebook' | 'Instagram', meta: Record<string, unknown>): string | null {
  const format = typeof meta['format'] === 'string' ? meta['format'].trim().toLowerCase() : '';
  const rules: readonly [boolean, string][] = [
    [network === 'Instagram' && held(meta['boostPost']), 'an existing Facebook post'],
    [network === 'Facebook' && held(meta['boostInstagramMedia']), 'an existing Instagram post'],
    [format !== '' && format !== 'single', 'a carousel'],
    [Array.isArray(meta['variants']) && meta['variants'].length > 0, 'ads of its own'],
    [held(meta['leadFormId']), 'a lead form'],
    [held(meta['callToAction']), 'a call to action'],
    [held(meta['customConversionId']), 'a custom conversion'],
    [held(meta['callPhoneNumber']), 'a phone number'],
    [held(meta['pixelId']), 'a pixel'],
    [meta['valueBidding'] !== undefined && meta['valueBidding'] !== null, 'the purchase value switch'],
    [meta['advantagePlus'] === true, 'the Advantage+ sales or leads switch'],
    [meta['dynamicCreative'] === true, 'dynamic creative'],
    [meta['advantageCreative'] === true, 'Advantage+ creative'],
    [metaConfigRecord(meta['bidding'])?.['strategy'] === 'manual', 'manual bidding'],
  ];
  const conflict = rules.find(([isHeld]) => isHeld);
  if (conflict) return `A campaign that promotes an existing ${network} post can't use ${conflict[1]}. Remove one of the two.`;
  const objective = typeof meta['objective'] === 'string' ? meta['objective'].trim().toLowerCase() : '';
  // No objective runs as traffic.
  if (objective !== '' && !(META_BOOST_OBJECTIVES as readonly string[]).includes(objective)) {
    return `Promoting an existing ${network} post needs the Awareness, Engagement or Traffic objective. Change the objective, or clear the post.`;
  }
  return null;
}

/** Why `value` cannot be sent as `metaConfig.boostPost` beside the rest of `meta`, or `null`: the id's shape, then `boostConflict`. Blank is none. */
export function metaBoostPostRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.boostPost', message });
  if (typeof value !== 'string') return refuse('The Facebook post must be text.');
  const post = value.trim();
  if (post === '') return null;
  if (!META_BOOST_POST_PATTERN.test(post)) return refuse('The Facebook post must be its id, <page id>_<post id>, both numbers. A link does not work.');
  const conflict = boostConflict('Facebook', meta);
  return conflict === null ? null : refuse(conflict);
}

/**
 * Why `value` cannot be sent as `metaConfig.boostInstagramMedia` beside the rest of `meta`, or `null`: the id's shape,
 * `boostConflict`, then the placement on Instagram and the account that published the post. Blank is none.
 */
export function metaBoostInstagramRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.boostInstagramMedia', message });
  if (typeof value !== 'string') return refuse('The Instagram post must be text.');
  const post = value.trim();
  if (post === '') return null;
  // The same shape as a lead form id: digits, at most 20.
  if (!META_LEAD_FORM_ID_PATTERN.test(post)) return refuse('The Instagram post must be its id, a number of up to 20 digits. A link does not work.');
  const conflict = boostConflict('Instagram', meta);
  if (conflict !== null) return refuse(conflict);
  const need = metaInstagramNeed(meta);
  return need === null ? null : refuse(`Promoting an existing Instagram post needs ${need}. Add it, or clear the post.`);
}
