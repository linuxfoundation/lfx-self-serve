// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_PLATFORMS } from '../constants/campaign.constants';
import type { CampaignBriefMergeRefusal, CampaignBriefMergeRequest, CampaignBriefOutput, CampaignPlatform } from '../interfaces/campaign.interface';

/**
 * One paid brief per event, with platforms as sections inside it (#7313).
 *
 * campaign-service keeps one paid brief per event, delivery type and stage. A brief generated for a platform the saved
 * brief does not have is MERGED into it rather than refused or written over it: the new platform's sections are added,
 * every other platform's are kept, and the event-level fields keep their saved values. These rules are pure so the
 * whole table is tested here; the BFF's `saveBrief` applies them onto a fresh read of the stored row.
 */

/** The platform each structured-copy block belongs to. Microsoft has no block: its content is the shared search keywords. */
export const CAMPAIGN_BRIEF_COPY_KEY_PLATFORM: Readonly<Record<string, CampaignPlatform>> = {
  google_search: 'google-ads',
  google_display: 'google-ads',
  demand_gen: 'google-ads',
  linkedin_sponsored: 'linkedin-ads',
  reddit_promoted: 'reddit-ads',
  meta_ads: 'meta-ads',
  x_promoted: 'twitter-ads',
};

/** The platforms whose ads read the brief's shared search keywords and negative keywords. */
const SEARCH_PLATFORMS: readonly CampaignPlatform[] = ['google-ads', 'microsoft-ads'];

/** A plain object, or `null`. */
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * The structured copy with its blocks at the top level. Stored copy may nest them under `platforms`; the top level wins
 * where both hold a key, as every reader takes it first. `null` stays `null`.
 */
export function flatBriefCopy(copy: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!copy) return null;
  const { platforms, ...top } = copy;
  const nested = record(platforms);
  return nested ? { ...nested, ...top } : { ...copy };
}

/** The structured-copy keys `copy` holds a block for that belong to `platform`. */
function platformCopyKeys(copy: Record<string, unknown> | null, platform: CampaignPlatform): string[] {
  if (!copy) return [];
  return Object.keys(copy).filter((key) => CAMPAIGN_BRIEF_COPY_KEY_PLATFORM[key] === platform && record(copy[key]) !== null);
}

/**
 * Whether the brief holds `platform`'s section, judged on the content a merge would write over, not on the platform
 * list: copy stored for a platform the list no longer names is still copy. Google: any Google block. Microsoft: search
 * keywords while Microsoft is one of its platforms, since a Search brief holds keywords too. LinkedIn, Reddit and Meta:
 * their block or their typed copy. X: its block.
 */
export function briefCoversPlatform(brief: CampaignBriefOutput, platform: CampaignPlatform): boolean {
  const copy = flatBriefCopy(brief.structuredCopy);
  switch (platform) {
    case 'microsoft-ads':
      return (brief.selectedPlatforms ?? []).includes(platform) && brief.keywords.length > 0;
    case 'linkedin-ads':
      return platformCopyKeys(copy, platform).length > 0 || brief.linkedInCopy !== undefined;
    case 'reddit-ads':
      return platformCopyKeys(copy, platform).length > 0 || brief.redditCopy !== undefined;
    case 'meta-ads':
      return platformCopyKeys(copy, platform).length > 0 || brief.metaCopy !== undefined;
    default:
      return platformCopyKeys(copy, platform).length > 0;
  }
}

/**
 * The platforms among `take` whose section `incoming` would write over in `base`: the ones `base` already covers. For
 * Google, only when a Google block `incoming` holds is also in `base`, so adding Demand Gen to a saved Search brief is
 * an add, not an overwrite. These need the user's confirm (rule 4) before a merge may replace them.
 */
export function briefPlatformOverlap(base: CampaignBriefOutput, incoming: CampaignBriefOutput, take: readonly CampaignPlatform[]): CampaignPlatform[] {
  const baseCopy = flatBriefCopy(base.structuredCopy);
  const incomingCopy = flatBriefCopy(incoming.structuredCopy);
  return take.filter((platform) => {
    if (!briefCoversPlatform(base, platform)) return false;
    if (platform !== 'google-ads') return true;
    const saved = new Set(platformCopyKeys(baseCopy, platform));
    return platformCopyKeys(incomingCopy, platform).some((key) => saved.has(key));
  });
}

/**
 * Why `incoming` cannot be merged into `base`, or `null`. `owned` is whether the caller proved it holds the stored brief:
 * only then may it take the generated event-level fields, which every platform's campaigns are built on (the total
 * budget is split across all of them). The refusals that depend on the stored row's state are the caller's to report.
 */
export function briefMergeRefusal(
  base: CampaignBriefOutput,
  incoming: CampaignBriefOutput,
  options: Readonly<Pick<CampaignBriefMergeRequest, 'eventFields'>>,
  owned: boolean
): Exclude<CampaignBriefMergeRefusal, 'unreadable-brief' | 'moved'> | null {
  if ((base.programType ?? 'events') !== (incoming.programType ?? 'events')) return 'program-type';
  if (options.eventFields === 'incoming' && !owned) return 'unowned-event-fields';
  // Copy the generator could not parse is kept as `{ raw }`, with no platform blocks to merge.
  if (incoming.structuredCopy && 'raw' in incoming.structuredCopy) return 'unparsed-copy';
  return null;
}

/**
 * `incoming`'s sections for `options.take` merged into `base` (#7313).
 *
 * - Structured copy: `incoming`'s blocks for the taken platforms over `base`'s; every other block, unknown keys included,
 *   from `base`. Written flat.
 * - LinkedIn, Reddit and Meta typed copy, and Google's callouts, sitelinks and snippets: from `incoming` when their
 *   platform is taken and either `base` has none or the platform is confirmed in `replace`; else `base`. So adding
 *   Demand Gen to a saved Search brief keeps the Search extensions, and nothing saved is written over unconfirmed.
 *   Absent and empty stay distinct.
 * - Search keywords and negative keywords: shared by Google and Microsoft, so from `incoming` only when a search platform
 *   is taken, `incoming` has keywords, and `base` has none or a search platform is confirmed in `replace`.
 * - Platforms: `base`'s, then the taken ones. Never fewer: a platform is never removed by a merge. Every taken platform
 *   is one of `incoming`'s (`parseBriefMergeQuery` refuses the rest).
 * - Event details, UTM token, goal and total budget: per `eventFields`, falling back to the other side when unset. The
 *   total is the event's, split at Implement across all the brief's platforms.
 * - Program, delivery type and stage: `base`'s; `briefMergeRefusal` refuses a differing program first.
 */
export function mergeBriefPlatforms(
  base: CampaignBriefOutput,
  incoming: CampaignBriefOutput,
  options: Readonly<CampaignBriefMergeRequest>
): CampaignBriefOutput {
  const taken = new Set(options.take);
  const baseCopy = flatBriefCopy(base.structuredCopy);
  const incomingCopy = flatBriefCopy(incoming.structuredCopy);
  let structuredCopy: Record<string, unknown> | null = baseCopy ? { ...baseCopy } : null;
  for (const [key, block] of Object.entries(incomingCopy ?? {})) {
    const platform = CAMPAIGN_BRIEF_COPY_KEY_PLATFORM[key];
    if (platform !== undefined && taken.has(platform)) structuredCopy = { ...(structuredCopy ?? {}), [key]: block };
  }

  const confirmed = new Set(options.replace);
  // The side a platform-owned field comes from: `incoming` only for a taken platform, and over a saved value only once
  // the user confirmed that platform.
  const from = (platform: CampaignPlatform, key: keyof CampaignBriefOutput): CampaignBriefOutput =>
    taken.has(platform) && (base[key] === undefined || confirmed.has(platform)) ? incoming : base;
  const searchTaken = options.take.some((platform) => SEARCH_PLATFORMS.includes(platform));
  const searchConfirmed = options.replace.some((platform) => SEARCH_PLATFORMS.includes(platform));
  const searchFromIncoming = searchTaken && incoming.keywords.length > 0 && (base.keywords.length === 0 || searchConfirmed);
  const event = options.eventFields === 'base' ? { primary: base, fallback: incoming } : { primary: incoming, fallback: base };

  const selectedPlatforms = [...(base.selectedPlatforms ?? [])];
  for (const platform of options.take) {
    if (!selectedPlatforms.includes(platform)) selectedPlatforms.push(platform);
  }

  const merged: CampaignBriefOutput = {
    ...base,
    eventDetails: event.primary.eventDetails ?? event.fallback.eventDetails,
    structuredCopy,
    keywords: searchFromIncoming ? incoming.keywords : base.keywords,
    hsUtm: event.primary.hsUtm ?? event.fallback.hsUtm,
    totalBudget: event.primary.totalBudget ?? event.fallback.totalBudget,
    campaignGoal: event.primary.campaignGoal ?? event.fallback.campaignGoal,
    selectedPlatforms,
  };
  withField(merged, 'negativeKeywords', searchFromIncoming ? incoming : base);
  withField(merged, 'linkedInCopy', from('linkedin-ads', 'linkedInCopy'));
  withField(merged, 'redditCopy', from('reddit-ads', 'redditCopy'));
  withField(merged, 'metaCopy', from('meta-ads', 'metaCopy'));
  for (const key of ['googleCallouts', 'googleSitelinks', 'googleStructuredSnippets'] as const) {
    withField(merged, key, incoming[key] === undefined ? base : from('google-ads', key));
  }
  return merged;
}

/** `target[key]` set to `source[key]`, or removed when `source` has none, so an absent field stays absent rather than `undefined`. */
function withField<K extends keyof CampaignBriefOutput>(target: CampaignBriefOutput, key: K, source: CampaignBriefOutput): void {
  if (source[key] === undefined) delete target[key];
  else target[key] = source[key];
}

/** A comma-separated list of platform ids, or `null` when any entry is not a paid platform. Empty for an absent value. */
function platformList(value: unknown): CampaignPlatform[] | null {
  if (value === undefined || value === '') return [];
  if (typeof value !== 'string') return null;
  const ids = value.split(',').map((id) => id.trim());
  const platforms = ids.filter((id): id is CampaignPlatform => CAMPAIGN_PLATFORMS.some((platform) => platform.id === id));
  return platforms.length === ids.length ? [...new Set(platforms)] : null;
}

/**
 * The merge a save asks for (#7313), read from its query: `merge_take` and `merge_replace` are comma-separated
 * platform ids, `merge_event_fields` is `base` or `incoming`. `null` when the save asks for no merge (no
 * `merge_take`), `'invalid'` when it asks for one that cannot be honoured: an unknown platform or event-fields value,
 * an empty take, a taken platform the brief does not plan, a `replace` naming a platform not taken, or a brief that is
 * not paid (email briefs have no platform sections).
 */
export function parseBriefMergeQuery(
  query: Record<string, unknown>,
  brief: { deliveryType?: string; selectedPlatforms?: readonly string[] }
): CampaignBriefMergeRequest | null | 'invalid' {
  if (query['merge_take'] === undefined) return null;
  const take = platformList(query['merge_take']);
  const replace = platformList(query['merge_replace']);
  const eventFields = query['merge_event_fields'] ?? 'base';
  if (take === null || take.length === 0 || replace === null || (eventFields !== 'base' && eventFields !== 'incoming')) return 'invalid';
  if (replace.some((platform) => !take.includes(platform))) return 'invalid';
  if (take.some((platform) => !(brief.selectedPlatforms ?? []).includes(platform))) return 'invalid';
  if ((brief.deliveryType ?? 'paid-marketing') !== 'paid-marketing') return 'invalid';
  return { take, replace, eventFields };
}
