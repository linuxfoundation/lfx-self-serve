// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GOOGLE_ADS_GEO_TARGET_MAP,
  GOOGLE_EVENT_BIDDING_STRATEGY,
  GOOGLE_EVENT_CONVERSION_ACTION_NAME,
  GOOGLE_MAX_SEEDED_GEO_TARGETS,
} from '../constants/campaign.constants';
import type { CampaignImplementationDraft, GoogleAdsConversionActionOption } from '../interfaces/campaign.interface';

/**
 * The Google countries a brief seeds the Implement tab with (#6451), from the `recommended_geos` of the block that
 * carries its targeting (the Search copy, or the Demand Gen copy of a Demand Gen-only brief, #6901) (ISO 3166-1 alpha-2, host country first): upper-cased, de-duplicated, kept only where Google's
 * country picker offers the code ({@link GOOGLE_ADS_GEO_TARGET_MAP}) and capped at {@link GOOGLE_MAX_SEEDED_GEO_TARGETS}.
 * A chip the operator sees is then a chip the create can send. Takes the field itself; the caller finds the block with
 * `googleBriefTargetingBlock`. Empty when there is no usable recommendation, so the campaign
 * keeps its event-country fallback.
 */
export function googleBriefGeoSeed(recommendedGeos: unknown): string[] {
  if (!Array.isArray(recommendedGeos)) return [];
  const seen = new Set<string>();
  for (const entry of recommendedGeos) {
    if (typeof entry !== 'string') continue;
    const code = entry.trim().toUpperCase();
    if (Object.hasOwn(GOOGLE_ADS_GEO_TARGET_MAP, code)) seen.add(code);
    if (seen.size === GOOGLE_MAX_SEEDED_GEO_TARGETS) break;
  }
  return [...seen];
}

/**
 * The Google bidding strategy a brief seeds the Implement tab with (#6522): {@link GOOGLE_EVENT_BIDDING_STRATEGY} for an
 * events brief, and `''` (the channel default) otherwise. Only an explicit `'events'` counts: education briefs, and a
 * brief whose program is unknown, keep today's channel default.
 */
export function googleBriefBiddingSeed(programType: unknown): string {
  return programType === 'events' ? GOOGLE_EVENT_BIDDING_STRATEGY : '';
}

/**
 * The conversion action an events brief picks once the account's list has loaded (#6522): the id of the first action
 * named {@link GOOGLE_EVENT_CONVERSION_ACTION_NAME}, or `null` when the brief isn't an events brief or the account has
 * no such action. The name is compared trimmed, case-insensitively, with runs of spaces collapsed and en or em dashes
 * read as hyphens, so a hand-typed name in Google Ads still matches.
 */
export function googleEventConversionActionSeed(programType: unknown, actions: readonly GoogleAdsConversionActionOption[]): string | null {
  if (programType !== 'events') return null;
  const wanted = conversionActionNameKey(GOOGLE_EVENT_CONVERSION_ACTION_NAME);
  return actions.find((action) => conversionActionNameKey(action.name) === wanted)?.id ?? null;
}

/**
 * What a restored draft says about the Event Registrations seed (#6522): its saved `googleEventConversionSeedPending`
 * when it has one. A draft saved before that flag existed but holding the conversion-action box is the operator's
 * answer (`false`); any other draft says nothing (`null`), and the brief's own seed state stands.
 */
export function googleEventConversionSeedPendingFromDraft(
  draft: Pick<CampaignImplementationDraft, 'googleEventConversionSeedPending' | 'googleConversionActions'>
): boolean | null {
  if (typeof draft.googleEventConversionSeedPending === 'boolean') return draft.googleEventConversionSeedPending;
  return typeof draft.googleConversionActions === 'string' ? false : null;
}

function conversionActionNameKey(name: string): string {
  return name.replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
}
