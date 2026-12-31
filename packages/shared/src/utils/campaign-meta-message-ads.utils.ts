// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_DEFAULT_PLACEMENTS, META_MESSAGE_APPS } from '../constants/campaign.constants';
import type { MetaConfigRefusal, MetaMessageApp, MetaPlacement } from '../interfaces/campaign.interface';
import { metaConfigRecord, metaValueHeld as held } from './campaign-meta-ad-options.utils';
import { metaUsesInstagram } from './campaign-meta-form.utils';
import { metaMorePlacementsUseInstagram } from './campaign-meta-more-placements.utils';

/**
 * Meta ads whose button opens a chat (#7982), as campaign-service's `NormalizeMessageAd` and `CheckMessageCreatives` have it
 * (lfx-v2-campaign-service#1228).
 */

/** The app a create sends for `value`, matched ignoring case as campaign-service does, or `null` for none or an unknown one. */
export function metaMessageAppToSend(value: unknown): MetaMessageApp | null {
  const app = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return META_MESSAGE_APPS.find((known) => known.value === app)?.value ?? null;
}

/**
 * The apps the list offers. Instagram needs the campaign's Instagram account ID, so it is offered only where that field shows
 * (`instagramAccountShown`). A draft that already holds it keeps it in the list, marked, so the operator sees what to change.
 */
export function metaMessageAppChoices(chosen: MetaMessageApp | '', instagramAccountShown: boolean): { value: MetaMessageApp; label: string }[] {
  return META_MESSAGE_APPS.filter((app) => app.value !== 'instagram' || instagramAccountShown || chosen === 'instagram').map((app) =>
    app.value === 'instagram' && !instagramAccountShown ? { value: app.value, label: 'Instagram (not available yet, choose another)' } : { ...app }
  );
}

/**
 * What `meta` lacks to run as the campaign's Instagram account, or `null`: a placement on Instagram, then the account. The placement
 * comes first because the Implement tab leaves the account out while no placement is on Instagram.
 */
export function metaInstagramNeed(meta: Record<string, unknown>): string | null {
  const placements = { ...META_DEFAULT_PLACEMENTS, ...metaConfigRecord(meta['placements']) } as MetaPlacement;
  if (!metaUsesInstagram(placements) && !metaMorePlacementsUseInstagram(meta['morePlacements'])) return 'a placement on Instagram';
  return held(meta['instagramUserId']) ? null : "the campaign's Instagram account ID";
}

/** Why an Instagram chat cannot be opened by these ads, or `null`: {@link metaInstagramNeed}, then media in every ad. */
function instagramChatNeed(meta: Record<string, unknown>): string | null {
  const need = metaInstagramNeed(meta);
  if (need !== null) return need;
  const variants = Array.isArray(meta['variants']) ? (meta['variants'] as unknown[]) : [];
  const hasMedia = (entry: unknown): boolean => {
    const variant = metaConfigRecord(entry);
    return held(variant?.['imageUrl']) || held(variant?.['imageAssetId']) || held(variant?.['videoAssetId']);
  };
  return variants.every(hasMedia) ? null : 'an image or a video in every ad';
}

/**
 * Why `value` cannot be sent as `metaConfig.messageApp` beside the rest of `meta`, or `null`: an unknown app, whatever gives the
 * ads another button or content, the objective, then what an Instagram chat needs. Blank is none. Whatever itself needs
 * Conversions or Leads is named before the objective, so the form never asks for one objective and then for the other.
 */
export function metaMessageAppRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.messageApp', message });
  if (!held(value)) return null;
  const app = metaMessageAppToSend(value);
  if (app === null) return refuse(`The chat app must be ${META_MESSAGE_APPS.map((known) => known.value).join(' or ')}.`);
  const format = typeof meta['format'] === 'string' ? meta['format'].trim().toLowerCase() : '';
  const rules: readonly [boolean, string][] = [
    [held(meta['boostPost']), 'an existing Facebook post'],
    [held(meta['boostInstagramMedia']), 'an existing Instagram post'],
    [format !== '' && format !== 'single', 'a carousel'],
    [held(meta['callToAction']), 'a call to action'],
    [held(meta['leadFormId']), 'a lead form'],
    [held(meta['customConversionId']), 'a custom conversion'],
    [held(meta['callPhoneNumber']), 'a phone number'],
    [meta['valueBidding'] !== undefined && meta['valueBidding'] !== null, 'the purchase value switch'],
    [meta['advantagePlus'] === true, 'the Advantage+ sales or leads switch'],
    [meta['dynamicCreative'] === true, 'dynamic creative'],
  ];
  const conflict = rules.find(([isHeld]) => isHeld);
  if (conflict) return refuse(`Ads that open a chat can't use ${conflict[1]}. Remove one of the two.`);
  const objective = typeof meta['objective'] === 'string' ? meta['objective'].trim().toLowerCase() : '';
  if (objective !== 'engagement') return refuse('Ads that open a chat need the Engagement objective. Change the objective, or choose no chat.');
  const need = app === 'instagram' ? instagramChatNeed(meta) : null;
  return need === null ? null : refuse(`Ads that open an Instagram chat need ${need}. Add it, or choose another chat option.`);
}
