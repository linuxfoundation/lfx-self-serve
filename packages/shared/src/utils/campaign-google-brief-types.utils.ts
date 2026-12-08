// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GoogleBriefCampaignType } from '../interfaces/campaign.interface';

/** Both Google campaign types, the plan when the request does not say (#6828). */
const GOOGLE_BRIEF_CAMPAIGN_TYPES: readonly GoogleBriefCampaignType[] = ['search', 'demand-gen'];

/** The keys a Demand Gen block can sit under: `google_display` today, `demand_gen` on older briefs. */
const DEMAND_GEN_COPY_KEYS = ['google_display', 'demand_gen'] as const;

/**
 * Whether the brief copy holds an object under any of `keys`, flat or nested under `platforms`, the two shapes a
 * stored brief can take.
 */
export function googleCopyHasBlock(copy: Record<string, unknown> | null | undefined, keys: readonly string[]): boolean {
  if (!copy) return false;
  const nested = copy['platforms'] as Record<string, unknown> | undefined;
  return [copy, nested].some((source) => keys.some((key) => source?.[key] !== null && typeof source?.[key] === 'object'));
}

/**
 * The Google campaign types a brief request plans (#6828, Google Ads reviewer A1). No list means both, which is what
 * every request meant before the field existed. A list plans Search plus Demand Gen when it names `demand-gen`, and
 * Search alone otherwise: Search is always planned, because the brief's keywords and targeting live in its block.
 */
export function googleBriefCampaignTypes(value: unknown): GoogleBriefCampaignType[] {
  if (!Array.isArray(value)) return [...GOOGLE_BRIEF_CAMPAIGN_TYPES];
  return value.includes('demand-gen') ? ['search', 'demand-gen'] : ['search'];
}

/** The copy keys the generator asks the model for, for the planned Google campaign types. */
export function googleBriefCopyKeys(types: readonly GoogleBriefCampaignType[]): string[] {
  return types.includes('demand-gen') ? ['google_search', 'google_display'] : ['google_search'];
}

/**
 * Drops the Demand Gen block from generated copy when Demand Gen is not planned, flat and nested alike. The prompt
 * already asks only for the planned blocks, and this makes that hold when the model returns one anyway. Mutates
 * `copy`, as the brief check that runs next does.
 */
export function withoutUnplannedGoogleCopy(copy: Record<string, unknown>, types: readonly GoogleBriefCampaignType[]): void {
  if (types.includes('demand-gen')) return;
  const nested = copy['platforms'];
  const sources = [copy, nested !== null && typeof nested === 'object' && !Array.isArray(nested) ? (nested as Record<string, unknown>) : undefined];
  for (const source of sources) {
    for (const key of DEMAND_GEN_COPY_KEYS) {
      if (source && key in source) delete source[key];
    }
  }
}

/**
 * The Google campaign types a saved or generated brief's copy plans, for the Plan step's choice and for Refine
 * (#6828). Copy with no Google block plans both, the default, so adding Google Ads to a brief that had none starts
 * where a new brief does. Otherwise Search, plus Demand Gen when the copy holds a Demand Gen block.
 */
export function googleBriefCampaignTypesFromCopy(copy: Record<string, unknown> | null | undefined): GoogleBriefCampaignType[] {
  const demandGen = googleCopyHasBlock(copy, DEMAND_GEN_COPY_KEYS);
  if (!demandGen && !googleCopyHasBlock(copy, ['google_search'])) return [...GOOGLE_BRIEF_CAMPAIGN_TYPES];
  return demandGen ? ['search', 'demand-gen'] : ['search'];
}
