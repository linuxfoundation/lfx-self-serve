// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_DEFAULT_PLACEMENTS, META_MORE_PLACEMENTS, META_PLACEMENT_LABELS } from '../constants/campaign.constants';
import type { MetaConfigRefusal, MetaMorePlacement, MetaPlacement } from '../interfaces/campaign.interface';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';
import { metaHasPlacement } from './campaign-meta-form.utils';

/**
 * The Meta placements beyond the main ones (#7990), as campaign-service's `CheckPlacements` and `CheckPlacementObjective` have them
 * (lfx-v2-campaign-service#1145).
 */

/** The placements `raw` names, each once and in the list's own order; anything unknown is left out. */
export function metaMorePlacementsToSend(raw: unknown): MetaMorePlacement[] {
  const named = Array.isArray(raw) ? (raw as unknown[]) : [];
  return META_MORE_PLACEMENTS.filter(({ value }) => named.includes(value)).map(({ value }) => value);
}

/** Whether one of them puts the ad set on Instagram, as `meta.UsesInstagram` counts them. Threads needs Instagram Feed, so it is not asked about. */
export function metaMorePlacementsUseInstagram(raw: unknown): boolean {
  return metaMorePlacementsToSend(raw).some((placement) => placement.startsWith('instagram'));
}

/** `placements` with the picked ones turned on, as campaign-service reads them: a part of the request, empty when neither is there. */
export function metaPlacementsWithMore(placements: unknown, more: readonly MetaMorePlacement[] | undefined): { placements?: Record<string, unknown> } {
  if (!more || more.length === 0) return {};
  return { placements: { ...metaConfigRecord(placements), ...Object.fromEntries(more.map((placement) => [placement, true])) } };
}

/** Why `placements` cannot carry one of these itself, or `null`: they go in `morePlacements`, which the flag and the rules read. */
export function metaPlacementsKeyRefusal(placements: unknown): MetaConfigRefusal | null {
  const record = metaConfigRecord(placements);
  const key = META_MORE_PLACEMENTS.find(({ value }) => record?.[value] !== undefined && record[value] !== null)?.value;
  return key === undefined ? null : { field: `metaConfig.placements.${key}`, message: `Send ${key} in metaConfig.morePlacements.` };
}

/**
 * Why `value` cannot be sent as `metaConfig.morePlacements` beside the rest of `meta`, or `null`: the list itself, Advantage+
 * placements, no main placement, a feed one of them needs, then the objective. An empty list is none.
 */
export function metaMorePlacementsRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const refuse = (message: string): MetaConfigRefusal => ({ field: 'metaConfig.morePlacements', message });
  if (!Array.isArray(value)) return refuse('More placements must be a list.');
  if (!(value as unknown[]).every((item) => META_MORE_PLACEMENTS.some((known) => known.value === item))) {
    return refuse(`More placements must be from this list: ${META_MORE_PLACEMENTS.map((known) => known.value).join(', ')}.`);
  }
  if (value.length === 0) return null;
  if (meta['advantagePlacements'] === true) {
    return refuse('With Advantage+ placements on, Meta chooses the placements. Clear More placements, or turn it off.');
  }
  const main = { ...META_DEFAULT_PLACEMENTS, ...metaConfigRecord(meta['placements']) } as MetaPlacement;
  // campaign-service has rules of its own for an ad set with none of the main ones, which the form never sends.
  if (!metaHasPlacement(main)) return refuse('More placements need at least one of the main placements. Turn one on, or clear More placements.');
  const picked = META_MORE_PLACEMENTS.filter((known) => (value as unknown[]).includes(known.value));
  const alone = picked.find(({ needs }) => needs !== undefined && !main[needs]);
  if (alone?.needs) {
    return refuse(`Meta shows ads in ${alone.label} only together with ${META_PLACEMENT_LABELS[alone.needs]}. Turn that on, or clear ${alone.label}.`);
  }
  const objective = typeof meta['objective'] === 'string' ? meta['objective'].trim().toLowerCase() : '';
  const leadForm = typeof meta['leadFormId'] === 'string' && meta['leadFormId'].trim() !== '';
  const has = (placement: MetaMorePlacement): boolean => picked.some((known) => known.value === placement);
  if (has('facebookRightColumn') && (objective === 'awareness' || objective === 'engagement' || (objective === 'leads' && leadForm))) {
    return refuse('Meta offers Facebook right column only for traffic and conversions. Change the objective, or clear Facebook right column.');
  }
  if (has('facebookInstreamVideo') && objective === 'conversions') {
    return refuse("Meta doesn't offer Facebook in-stream videos for conversions. Change the objective, or clear Facebook in-stream videos.");
  }
  return null;
}
