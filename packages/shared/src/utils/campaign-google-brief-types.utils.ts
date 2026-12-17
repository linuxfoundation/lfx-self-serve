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
 * every request meant before the field existed. Otherwise the types the list names, in a fixed order: Demand Gen alone
 * is a plan of its own (#6901), and its block then carries the brief's targeting. A list that names neither, empty
 * included, plans Search alone, as it did before Demand Gen could be planned without Search.
 */
export function googleBriefCampaignTypes(value: unknown): GoogleBriefCampaignType[] {
  if (!Array.isArray(value)) return [...GOOGLE_BRIEF_CAMPAIGN_TYPES];
  const named = GOOGLE_BRIEF_CAMPAIGN_TYPES.filter((type) => value.includes(type));
  return named.length > 0 ? named : ['search'];
}

/**
 * The Google campaign types the Plan step's two boxes plan (#6901): the ticked ones, in a fixed order. Search stays
 * planned when the deployment says it cannot create Demand Gen (`demandGenCreatable === false`), so a brief is never
 * written only for a type it cannot create; `null` (not known yet) does not hold it. With neither ticked, which the
 * step does not allow, Search alone, as {@link googleBriefCampaignTypes} reads an empty list.
 */
export function googlePlannedCampaignTypes(search: boolean, demandGen: boolean, demandGenCreatable: boolean | null = null): GoogleBriefCampaignType[] {
  const ticked = GOOGLE_BRIEF_CAMPAIGN_TYPES.filter((type) => (type === 'search' ? search || demandGenCreatable === false : demandGen));
  return ticked.length > 0 ? ticked : ['search'];
}

/** The copy keys the generator asks the model for, for the planned Google campaign types. */
export function googleBriefCopyKeys(types: readonly GoogleBriefCampaignType[]): string[] {
  return types.map((type) => (type === 'search' ? 'google_search' : 'google_display'));
}

/**
 * The block of generated Google copy that carries the brief's targeting (`recommended_geos`, `recommended_audience`,
 * `assets_note`) for the planned types: the Search block whenever Search is planned, the Demand Gen block when Demand
 * Gen is planned alone (#6901).
 */
export function googleBriefTargetingKey(types: readonly GoogleBriefCampaignType[]): 'google_search' | 'google_display' {
  return types.includes('search') ? 'google_search' : 'google_display';
}

/**
 * The block of a saved or generated brief's copy that holds its Google targeting, flat or nested under `platforms`:
 * the Search block when there is one, otherwise the Demand Gen block (`google_display`, or `demand_gen` on older
 * briefs), which carries it when Demand Gen is planned alone (#6901). `null` when the copy has neither.
 */
export function googleBriefTargetingBlock(copy: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!copy) return null;
  const sources = googleCopySources(copy);
  for (const keys of [['google_search'], DEMAND_GEN_COPY_KEYS]) {
    for (const source of sources) {
      for (const key of keys) {
        const block = source?.[key];
        if (block !== null && typeof block === 'object' && !Array.isArray(block)) return block as Record<string, unknown>;
      }
    }
  }
  return null;
}

/** The two places a Google block can sit in stored copy: the top level, and `platforms` when that is an object. */
function googleCopySources(copy: Record<string, unknown>): (Record<string, unknown> | undefined)[] {
  const nested = copy['platforms'];
  return [copy, nested !== null && typeof nested === 'object' && !Array.isArray(nested) ? (nested as Record<string, unknown>) : undefined];
}

/**
 * Drops the blocks of unplanned Google campaign types from generated copy, flat and nested alike: the Demand Gen block
 * when Demand Gen is not planned, and the Search block when Search is not (#6901). The prompt already asks only for
 * the planned blocks, and this makes that hold when the model returns one anyway. Mutates `copy`, as the brief check
 * that runs next does.
 */
export function withoutUnplannedGoogleCopy(copy: Record<string, unknown>, types: readonly GoogleBriefCampaignType[]): void {
  const unplanned: string[] = [...(types.includes('demand-gen') ? [] : DEMAND_GEN_COPY_KEYS), ...(types.includes('search') ? [] : ['google_search'])];
  for (const source of googleCopySources(copy)) {
    for (const key of unplanned) {
      if (source && key in source) delete source[key];
    }
  }
}

/**
 * The Google campaign types a saved or generated brief's copy plans, for the Plan step's choice and for Refine
 * (#6828). Copy with no Google block plans both, the default, so adding Google Ads to a brief that had none starts
 * where a new brief does. Otherwise the types whose blocks the copy holds: a Demand Gen block alone is a Demand Gen
 * plan (#6901).
 */
export function googleBriefCampaignTypesFromCopy(copy: Record<string, unknown> | null | undefined): GoogleBriefCampaignType[] {
  const search = googleCopyHasBlock(copy, ['google_search']);
  const demandGen = googleCopyHasBlock(copy, DEMAND_GEN_COPY_KEYS);
  if (!search && !demandGen) return [...GOOGLE_BRIEF_CAMPAIGN_TYPES];
  return GOOGLE_BRIEF_CAMPAIGN_TYPES.filter((type) => (type === 'search' ? search : demandGen));
}
