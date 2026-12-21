// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_BIDDING_PLATFORMS,
  CAMPAIGN_BRIEF_BUDGET_PLATFORMS,
  CAMPAIGN_BRIEF_COPY_KEY_PLATFORM,
  CAMPAIGN_BRIEF_TYPED_COPY,
  CAMPAIGN_PLATFORMS,
} from '../constants/campaign.constants';
import type {
  CampaignBiddingDrafts,
  CampaignBriefMergeAdds,
  CampaignBriefMergeRefusal,
  CampaignBriefMergeRequest,
  CampaignBriefOutput,
  CampaignBriefPersistenceState,
  CampaignBriefPersistResult,
  CampaignImplementationDraft,
  CampaignPlatform,
} from '../interfaces/campaign.interface';
import { googleBriefChannelSeed } from './campaign-google-create-gate.utils';
import { redditBriefSeed } from './campaign-reddit-draft.utils';

/**
 * One paid brief per event, with platforms as sections inside it (#7313).
 *
 * campaign-service keeps one paid brief per event, delivery type and stage. A brief generated for a platform the saved
 * brief does not have is MERGED into it rather than refused or written over it: the new platform's sections are added,
 * every other platform's are kept, and the event-level fields keep their saved values. These rules are pure so the
 * whole table is tested here; the BFF's `saveBrief` applies them onto a fresh read of the stored row.
 */

/** The platforms whose ads read the brief's shared search keywords and negative keywords. */
const SEARCH_PLATFORMS: readonly CampaignPlatform[] = ['google-ads', 'microsoft-ads'];

/** The fields several platforms share, which a combined brief takes from the saved one (`CampaignBriefMergeAdds.inherited`). */
const INHERITABLE_FIELDS = ['keywords', 'negativeKeywords', 'googleCallouts', 'googleSitelinks', 'googleStructuredSnippets'] as const;

/**
 * Google keys that name ONE section. Older briefs store the Demand Gen copy as `demand_gen`, the generator writes
 * `google_display`, and every reader takes either (`DEMAND_GEN_COPY_KEYS`), so a merge treats them as one section:
 * either overlaps the other, and writing one removes the other so no reader is left on the stale alias.
 */
const COPY_KEY_SECTION: Readonly<Record<string, string>> = { google_display: 'demand-gen', demand_gen: 'demand-gen' };

/** The section a structured-copy key writes: its alias group, else the key itself. */
function copySection(key: string): string {
  return COPY_KEY_SECTION[key] ?? key;
}

/** The platform a structured-copy key belongs to; own keys only, so `constructor` or `toString` names no block. */
function copyKeyPlatform(key: string): CampaignPlatform | undefined {
  return Object.hasOwn(CAMPAIGN_BRIEF_COPY_KEY_PLATFORM, key) ? CAMPAIGN_BRIEF_COPY_KEY_PLATFORM[key] : undefined;
}

/** The Demand Gen aliases in reader precedence (`DEMAND_GEN_COPY_KEYS`): `google_display` wins when a copy holds both. */
const DEMAND_GEN_KEYS_BY_PRECEDENCE = ['google_display', 'demand_gen'];

/** A plain object, or `null`. */
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** A value a copy reader takes as a block: any non-null object, arrays included (`generatedCopy`). */
function readerBlock(value: unknown): boolean {
  return value !== null && typeof value === 'object';
}

/**
 * The structured copy with its blocks at the top level. Stored copy may nest them under `platforms`; the top level wins
 * where both hold a key, as every reader takes it first, but only with a block: readers pass over a top-level value
 * that is not an object to the nested one, so that nested block is the one kept. Readers search the top level for
 * either Demand Gen alias before the nested ones, so a top-level Demand Gen block drops both nested aliases. `null`
 * stays `null`.
 */
export function flatBriefCopy(copy: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  if (!copy) return null;
  const { platforms, ...top } = copy;
  const nested = record(platforms);
  if (!nested) return { ...copy };
  const flat: Record<string, unknown> = { ...nested };
  if (DEMAND_GEN_KEYS_BY_PRECEDENCE.some((alias) => readerBlock(top[alias]))) {
    for (const alias of DEMAND_GEN_KEYS_BY_PRECEDENCE) delete flat[alias];
  }
  for (const [key, value] of Object.entries(top)) {
    if (readerBlock(value) || !readerBlock(flat[key])) flat[key] = value;
  }
  return flat;
}

/** The structured-copy keys flat `copy` holds an object block for that belong to `platform`: what a merge writes. */
function platformCopyKeys(copy: Record<string, unknown> | null, platform: CampaignPlatform): string[] {
  if (!copy) return [];
  return Object.keys(copy).filter((key) => copyKeyPlatform(key) === platform && record(copy[key]) !== null);
}

/**
 * The structured-copy keys stored `copy` holds a block for that belong to `platform`, at the top level or nested under
 * `platforms`, counting any block some reader takes (arrays too, as `generatedCopy` does): a merge must not write over
 * any of them unconfirmed.
 */
function savedCopyKeys(copy: Record<string, unknown> | null | undefined, platform: CampaignPlatform): string[] {
  const keys = new Set<string>();
  for (const source of [copy, record(copy?.['platforms'])]) {
    for (const [key, value] of Object.entries(source ?? {})) {
      if (copyKeyPlatform(key) === platform && readerBlock(value)) keys.add(key);
    }
  }
  return [...keys];
}

/**
 * `copy` without the keys `drop` names, removed at the top level and under `platforms` alike, every other key left
 * where it was stored: readers differ in where they look first (`generatedCopy` takes a top-level array, the Google
 * targeting reader passes over it to the nested block), so an untouched section keeps its stored layout.
 */
function withoutCopyKeys(copy: Record<string, unknown>, drop: (key: string) => boolean): Record<string, unknown> {
  const kept = Object.fromEntries(Object.entries(copy).filter(([key]) => !drop(key)));
  const nested = record(copy['platforms']);
  if (nested) kept['platforms'] = Object.fromEntries(Object.entries(nested).filter(([key]) => !drop(key)));
  return kept;
}

/**
 * The saved brief's fields that hold a value: neither absent nor `null`, and for `keywords` a non-empty list. By default
 * read off `brief`; the BFF passes the fields its STORED row holds instead, because its defensive reading drops a value
 * it cannot parse (a LinkedIn copy with no `variants`, a goal outside this build's list, a keyword list of bare
 * strings), and a value the reader dropped is still saved content a merge must not write over unconfirmed.
 */
export function definedFields(brief: CampaignBriefOutput): ReadonlySet<keyof CampaignBriefOutput> {
  const keys = (Object.keys(brief) as (keyof CampaignBriefOutput)[]).filter((key) => brief[key] !== undefined && brief[key] !== null);
  return new Set(keys.filter((key) => key !== 'keywords' || brief.keywords.length > 0));
}

/**
 * Whether the brief holds `platform`'s section, judged on the content a merge would write over, not on the platform
 * list: copy stored for a platform the list no longer names is still copy. Google: any Google block. Microsoft: search
 * keywords while Microsoft is one of its platforms, since a Search brief holds keywords too. LinkedIn, Reddit and Meta:
 * their block or their typed copy. X: its block. `saved` is as `mergeBriefPlatforms` takes it.
 */
export function briefCoversPlatform(
  brief: CampaignBriefOutput,
  platform: CampaignPlatform,
  saved: ReadonlySet<keyof CampaignBriefOutput> = definedFields(brief)
): boolean {
  const copy = brief.structuredCopy;
  switch (platform) {
    case 'microsoft-ads':
      return (brief.selectedPlatforms ?? []).includes(platform) && saved.has('keywords');
    case 'linkedin-ads':
      return savedCopyKeys(copy, platform).length > 0 || saved.has('linkedInCopy');
    case 'reddit-ads':
      return savedCopyKeys(copy, platform).length > 0 || saved.has('redditCopy');
    case 'meta-ads':
      return savedCopyKeys(copy, platform).length > 0 || saved.has('metaCopy');
    default:
      return savedCopyKeys(copy, platform).length > 0;
  }
}

/**
 * Whether the Plan tab may offer the saved brief for the platforms ticked (#7313, rule 1): it covers every one of them
 * (`briefCoversPlatform`). Otherwise the missing platforms are generated and merged into it on save (rule 2), so
 * Restore and Open to edit would hand over a brief without them. No platform ticked offers it as it is.
 */
export function savedBriefCoversSelection(saved: CampaignBriefOutput, selected: Iterable<CampaignPlatform>): boolean {
  return [...selected].every((platform) => briefCoversPlatform(saved, platform));
}

/**
 * The tiles the Plan tab starts on when it finds a saved brief and nobody has touched them (#7313, rule 8): the saved
 * brief's platforms that it holds a section for (`briefCoversPlatform`, so the seed never withholds its own offer under
 * rule 1) and that can still be picked (`selectable`, so a platform that lost its capability is not ticked with no way to
 * pick it), or `null` to leave the tiles alone when none is left.
 */
export function savedBriefTileSeed(saved: CampaignBriefOutput, selectable: ReadonlySet<CampaignPlatform>): CampaignPlatform[] | null {
  const seed = [...new Set(saved.selectedPlatforms ?? [])].filter((platform) => selectable.has(platform) && briefCoversPlatform(saved, platform));
  return seed.length > 0 ? seed : null;
}

/**
 * What untouched Plan tab tiles do when the saved brief on screen changes (#7313, rule 8): start on its platforms
 * (`savedBriefTileSeed`); go back to `defaults` when the tiles were seeded from a brief that is gone or seeds nothing,
 * so one event's platforms never carry into the next; otherwise stay as they are (`tiles: null`). `seeded` says whether
 * the tiles now come from a saved brief.
 */
export function savedBriefTileReseed(
  saved: CampaignBriefOutput | null,
  selectable: ReadonlySet<CampaignPlatform>,
  seededBefore: boolean,
  defaults: readonly CampaignPlatform[]
): { tiles: CampaignPlatform[] | null; seeded: boolean } {
  const seed = saved === null ? null : savedBriefTileSeed(saved, selectable);
  if (seed !== null) return { tiles: seed, seeded: true };
  return { tiles: seededBefore ? [...defaults] : null, seeded: false };
}

/**
 * The platforms among `take` whose section `incoming` would write over in `base`: the ones `base` already covers. For
 * Google, only when a Google block `incoming` holds is also in `base`, so adding Demand Gen to a saved Search brief is
 * an add, not an overwrite. These need the user's confirm (rule 4) before a merge may replace them.
 */
export function briefPlatformOverlap(
  base: CampaignBriefOutput,
  incoming: CampaignBriefOutput,
  take: readonly CampaignPlatform[],
  saved: ReadonlySet<keyof CampaignBriefOutput> = definedFields(base)
): CampaignPlatform[] {
  const incomingCopy = flatBriefCopy(incoming.structuredCopy);
  return take.filter((platform) => {
    if (!briefCoversPlatform(base, platform, saved)) return false;
    if (platform !== 'google-ads') return true;
    const sections = new Set(savedCopyKeys(base.structuredCopy, platform).map(copySection));
    return platformCopyKeys(incomingCopy, platform).some((key) => sections.has(copySection(key)));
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
  // Copy the generator could not parse is kept as `{ raw }`, with no platform blocks to merge. A brief the paid editor
  // repaired keeps `raw` beside the blocks it added, and those blocks merge like any others.
  const copy = flatBriefCopy(incoming.structuredCopy);
  if (copy !== null && Object.hasOwn(copy, 'raw') && !Object.keys(copy).some((key) => copyKeyPlatform(key) !== undefined && record(copy[key]) !== null)) {
    return 'unparsed-copy';
  }
  return null;
}

/**
 * `incoming`'s sections for `options.take` merged into `base` (#7313).
 *
 * - Structured copy: `incoming`'s blocks for the taken platforms over `base`'s; every other block, unknown keys included,
 *   from `base` in the layout it was stored in. A written block goes to the top level and its section is removed at
 *   both levels. A block that is not an object writes nothing. Writing one Demand Gen alias removes the other
 *   (`COPY_KEY_SECTION`).
 * - LinkedIn, Reddit and Meta: a taken platform's section (typed copy and blocks together) comes whole from `incoming`
 *   when `incoming` brings any of it and either `base` has no typed copy or the platform is confirmed; else `base`'s.
 * - Google's callouts, sitelinks and snippets: from `incoming` when Google is taken and either `base` has none or the
 *   platform is confirmed in `replace`; else `base`. So adding
 *   Demand Gen to a saved Search brief keeps the Search extensions, and nothing saved is written over unconfirmed.
 *   Absent and empty stay distinct.
 * - Search keywords: shared by Google and Microsoft, so from `incoming` only when a search platform is taken, `incoming`
 *   has keywords, and `base` has none or a search platform is confirmed in `replace`. Without `eventFields: 'incoming'`
 *   (an owner's save), the confirm must cover every saved section that reads the list (`sharedKeywordReaders`), so
 *   confirming Google does not change the keywords a saved Microsoft or Reddit section still reads. Negative keywords
 *   decide on their own by the same rule, so saved negatives with no keywords beside them are not written over
 *   unconfirmed.
 * - `saved`: the saved brief's optional fields that hold a value (see `definedFields`), deciding what counts as "none".
 * - Platforms: `base`'s, then the taken ones. Never fewer: a platform is never removed by a merge. Every taken platform
 *   is one of `incoming`'s (`parseBriefMergeQuery` refuses the rest).
 * - Event details, UTM token, goal and total budget: per `eventFields`. Adding a platform keeps every saved one and takes
 *   the generated one only where nothing is saved; an owner's edit takes the generated ones. The total is the event's,
 *   split at Implement across all the brief's platforms.
 * - Program, delivery type and stage: `base`'s; `briefMergeRefusal` refuses a differing program first.
 */
export function mergeBriefPlatforms(
  base: CampaignBriefOutput,
  incoming: CampaignBriefOutput,
  options: Readonly<CampaignBriefMergeRequest>,
  saved: ReadonlySet<keyof CampaignBriefOutput> = definedFields(base)
): CampaignBriefOutput {
  const taken = new Set(options.take);
  const incomingCopy = flatBriefCopy(incoming.structuredCopy);
  let structuredCopy: Record<string, unknown> | null = base.structuredCopy ? { ...base.structuredCopy } : null;
  for (const [key, block] of Object.entries(incomingCopy ?? {})) {
    const platform = copyKeyPlatform(key);
    if (platform === undefined || !taken.has(platform) || record(block) === null) continue;
    // Of two Demand Gen aliases in the generated copy, the one readers take: the other is not written at all.
    const preferred = DEMAND_GEN_KEYS_BY_PRECEDENCE.find((alias) => record(incomingCopy?.[alias]) !== null);
    if (DEMAND_GEN_KEYS_BY_PRECEDENCE.includes(key) && key !== preferred) continue;
    // The section goes wherever it was stored, and its block is written at the top level, which every reader takes first.
    structuredCopy = { ...withoutCopyKeys(structuredCopy ?? {}, (savedKey) => copySection(savedKey) === copySection(key)), [key]: block };
  }

  const confirmed = new Set(options.replace);
  // The side a platform-owned field comes from: `incoming` only for a taken platform, and over a saved value only once
  // the user confirmed that platform.
  const from = (platform: CampaignPlatform, key: keyof CampaignBriefOutput): CampaignBriefOutput =>
    taken.has(platform) && (!saved.has(key) || confirmed.has(platform)) ? incoming : base;
  const searchTaken = options.take.some((platform) => SEARCH_PLATFORMS.includes(platform));
  // The keyword lists are shared, so a scoped save-over (rule 4) takes them only when it confirms every saved section
  // that reads them (`sharedKeywordReaders`); an owner's save takes its own edits.
  const searchConfirmed =
    options.replace.some((platform) => SEARCH_PLATFORMS.includes(platform)) &&
    (options.eventFields === 'incoming' || sharedKeywordReaders(base, 'keywords').every((platform) => confirmed.has(platform)));
  const negativesConfirmed =
    options.replace.some((platform) => SEARCH_PLATFORMS.includes(platform)) &&
    (options.eventFields === 'incoming' || sharedKeywordReaders(base, 'negativeKeywords').every((platform) => confirmed.has(platform)));
  const searchFromIncoming = searchTaken && incoming.keywords.length > 0 && (!saved.has('keywords') || searchConfirmed);
  const negativesFromIncoming = searchTaken && incoming.negativeKeywords !== undefined && (!saved.has('negativeKeywords') || negativesConfirmed);
  // An event field: the generated one for an owner's edit (falling back to the saved one when it has none); otherwise the
  // saved one, and the generated one only where nothing is saved, even if the reader could not make sense of what is.
  const eventField = <K extends 'eventDetails' | 'hsUtm' | 'totalBudget' | 'campaignGoal'>(key: K): CampaignBriefOutput[K] => {
    if (options.eventFields === 'incoming') return incoming[key] ?? base[key];
    return saved.has(key) ? base[key] : (base[key] ?? incoming[key]);
  };

  const selectedPlatforms = [...(base.selectedPlatforms ?? [])];
  for (const platform of options.take) {
    if (!selectedPlatforms.includes(platform)) selectedPlatforms.push(platform);
  }

  const merged: CampaignBriefOutput = {
    ...base,
    eventDetails: eventField('eventDetails'),
    structuredCopy,
    keywords: searchFromIncoming ? incoming.keywords : base.keywords,
    hsUtm: eventField('hsUtm'),
    totalBudget: eventField('totalBudget'),
    campaignGoal: eventField('campaignGoal'),
    selectedPlatforms,
  };
  withField(merged, 'negativeKeywords', negativesFromIncoming ? incoming : base);
  for (const [platform, key] of CAMPAIGN_BRIEF_TYPED_COPY) {
    if (!briefTypedSectionReplaced(incoming, options, saved, key)) {
      withField(merged, key, base);
      continue;
    }
    withField(merged, key, incoming);
    if (incoming[key] === null) delete merged[key];
    if (platformCopyKeys(incomingCopy, platform).length === 0 && merged.structuredCopy) {
      merged.structuredCopy = withoutCopyKeys(merged.structuredCopy, (copyKey) => copyKeyPlatform(copyKey) === platform);
    }
  }
  for (const key of ['googleCallouts', 'googleSitelinks', 'googleStructuredSnippets'] as const) {
    withField(merged, key, incoming[key] === undefined ? base : from('google-ads', key));
  }
  return merged;
}

/**
 * The saved brief's sections that read its shared `keywords` or `negativeKeywords` (#7313): Microsoft; Google when it
 * plans Search (`googleBriefChannelSeed`, so an older brief with no Google block counts); and, for the positive list
 * only, Reddit when its own copy (typed or the legacy `reddit_promoted` block, as `redditBriefSeed` reads it)
 * recommends no keywords, since Implement then targets the shared list.
 */
function sharedKeywordReaders(base: CampaignBriefOutput, list: 'keywords' | 'negativeKeywords'): CampaignPlatform[] {
  const planned = base.selectedPlatforms ?? [];
  return planned.filter((platform) => {
    if (platform === 'microsoft-ads') return true;
    if (platform === 'google-ads') return googleBriefChannelSeed(base.structuredCopy).includeSearch;
    if (platform === 'reddit-ads') return list === 'keywords' && (redditBriefSeed(base)?.keywords ?? []).length === 0;
    return false;
  });
}

/**
 * Whether a merge replaces the section of the platform whose typed copy is `key` whole, typed copy and blocks together:
 * the platform is taken, `incoming` brings any of its section (a null typed copy is none), and either the saved brief
 * has no typed copy for it or the platform is confirmed in `replace`. Then no saved half is left beside the new one
 * for a reader to prefer, and the BFF does not restore the stored typed copy (`storedWhereKept`).
 */
export function briefTypedSectionReplaced(
  incoming: CampaignBriefOutput,
  options: Readonly<CampaignBriefMergeRequest>,
  saved: ReadonlySet<keyof CampaignBriefOutput>,
  key: (typeof CAMPAIGN_BRIEF_TYPED_COPY)[number][1]
): boolean {
  const platform = CAMPAIGN_BRIEF_TYPED_COPY.find(([, field]) => field === key)?.[0];
  if (platform === undefined || !options.take.includes(platform)) return false;
  const blocks = platformCopyKeys(flatBriefCopy(incoming.structuredCopy), platform).length > 0;
  const typed = incoming[key] !== undefined && incoming[key] !== null;
  return (blocks || typed) && (!saved.has(key) || options.replace.includes(platform));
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
 * an empty take, a taken platform the brief does not plan, a `replace` naming a platform not taken, a brief whose
 * keywords are not a list or whose copy is not an object, or a brief that is not paid (email briefs have no platform
 * sections).
 */
export function parseBriefMergeQuery(
  query: Record<string, unknown>,
  brief: { deliveryType?: unknown; selectedPlatforms?: unknown; keywords?: unknown; structuredCopy?: unknown }
): CampaignBriefMergeRequest | null | 'invalid' {
  if (query['merge_take'] === undefined) return null;
  const take = platformList(query['merge_take']);
  const replace = platformList(query['merge_replace']);
  const eventFields = query['merge_event_fields'] ?? 'base';
  if (take === null || take.length === 0 || replace === null || (eventFields !== 'base' && eventFields !== 'incoming')) return 'invalid';
  if (replace.some((platform) => !take.includes(platform))) return 'invalid';
  // The body is untrusted JSON, and the merge reads these two: a non-list keyword list or a non-object copy is refused
  // here rather than thrown on mid-merge.
  if (!Array.isArray(brief.keywords) || (brief.structuredCopy !== null && record(brief.structuredCopy) === null)) return 'invalid';
  const planned = Array.isArray(brief.selectedPlatforms) ? (brief.selectedPlatforms as unknown[]) : [];
  if (take.some((platform) => !planned.includes(platform))) return 'invalid';
  if ((brief.deliveryType ?? 'paid-marketing') !== 'paid-marketing') return 'invalid';
  return { take, replace, eventFields };
}

/**
 * The merge a paid brief's save asks for (#7313), or `null` for an ordinary save. One paid brief per event holds every
 * platform as a section, so a save adds the brief's platforms to whatever is stored and never removes one: a platform
 * unticked while editing stays saved, only hidden.
 *
 * It takes the platforms a brief the Plan tab combined with the saved one adds (`mergeAdds`), else every platform on it.
 * A combined brief never writes the saved sections it shows: they come from the loader's reading of the row, which drops
 * what it cannot parse, and a newer save may have changed them since.
 *
 * - The caller's own current brief (`known` names it with a validator): those sections replace their saved ones, and
 *   the event fields on screen are taken.
 * - Anyone else: those platforms are added and the saved event fields are kept. A platform the saved brief already
 *   covers comes back as `platform-exists`; after the user confirms saving over those sections, the same save goes again
 *   with them in `confirmed`, and only they are replaced (rule 4). With no stored brief the BFF creates one.
 * - `null` for a brief that is not paid (email briefs have no platform sections), one with no platforms, and a save the
 *   user already allowed to replace whatever is stored (`absence: 'overwrite'`): that save keeps its replace.
 */
export function briefSaveMergeRequest(
  brief: CampaignBriefOutput,
  known: { id: string; etag: string | null; absence?: 'overwrite' | 'unknown' } | null,
  confirmed: readonly CampaignPlatform[] = []
): CampaignBriefMergeRequest | null {
  if (known?.absence === 'overwrite') return null;
  const owned = known !== null && known.id !== '' && known.etag !== null;
  const merge = mergeRequestFor(brief, brief.mergeAdds?.platforms ?? brief.selectedPlatforms, owned);
  if (merge === null || owned) return merge;
  // Rule 4: the saved sections the user confirmed saving over, and only those this save takes, are replaced.
  return { ...merge, replace: merge.take.filter((platform) => confirmed.includes(platform)) };
}

/**
 * What a save sends (#7313): the brief on screen, operator edits and event fields included, without the client-only
 * `mergeAdds`. A merge of a combined brief sends only the sections it adds (`mergeAdds`), whoever owns the saved brief:
 * the saved sections Implement shows beside them would be offered back as new and refused (a saved Search block beside a
 * generated Demand Gen one is `platform-exists`), or, for the owner, written back from a stale or partial reading. Copy
 * keys that belong to no platform go as they are.
 */
export function briefSaveBody(brief: CampaignBriefOutput, merge: CampaignBriefMergeRequest | null): CampaignBriefOutput {
  const { mergeAdds: adds, ...shown } = brief;
  if (adds === undefined) return brief;
  if (merge === null) return shown;
  const keys = new Set(adds.copyKeys);
  const copy = flatBriefCopy(shown.structuredCopy);
  const body: CampaignBriefOutput = {
    ...shown,
    selectedPlatforms: [...adds.platforms],
    structuredCopy: copy && Object.fromEntries(Object.entries(copy).filter(([key]) => copyKeyPlatform(key) === undefined || keys.has(key))),
  };
  // A shared field still as it was taken from the saved brief is left out: no keywords and no list is "none brought",
  // which keeps the saved value (`mergeBriefPlatforms`).
  for (const field of INHERITABLE_FIELDS) {
    if (!(field in adds.inherited) || JSON.stringify(shown[field]) !== JSON.stringify(adds.inherited[field])) continue;
    if (field === 'keywords') body.keywords = [];
    else delete body[field];
  }
  return body;
}

/**
 * The brief the Plan tab hands to Implement at Proceed (#7313): `generated` combined with the event's saved brief by
 * the merge a save that does not own it asks for, so Implement opens on every platform the brief holds and splits the
 * event's total across all of them. The saved sections and event fields are kept, and `mergeAdds` names what
 * `generated` brings, which is all such a save sends (`briefSaveBody`).
 *
 * `generated` as it is when there is nothing to combine: not a paid brief, no platforms, a merge the BFF would refuse
 * (`briefMergeRefusal`), or a platform the saved brief already covers. That save comes back as `platform-exists`
 * (unless this session owns the brief), and Implement keeps showing what was generated.
 */
export function briefCombinedWithSaved(saved: CampaignBriefOutput, generated: CampaignBriefOutput): CampaignBriefOutput {
  if ((saved.deliveryType ?? 'paid-marketing') !== 'paid-marketing') return generated;
  const request = mergeRequestFor(generated, generated.selectedPlatforms, false);
  if (request === null || briefMergeRefusal(saved, generated, request, false) !== null) return generated;
  if (briefPlatformOverlap(saved, generated, request.take).length > 0) return generated;
  const copyKeys = Object.keys(flatBriefCopy(generated.structuredCopy) ?? {}).filter((key) => copyKeyPlatform(key) !== undefined);
  const combined = mergeBriefPlatforms(saved, generated, request);
  const held = definedFields(saved);
  const inherited: CampaignBriefMergeAdds['inherited'] = {};
  for (const field of INHERITABLE_FIELDS) {
    if (held.has(field) && JSON.stringify(combined[field]) === JSON.stringify(saved[field])) Object.assign(inherited, { [field]: saved[field] });
  }
  return { ...combined, mergeAdds: { platforms: request.take, copyKeys, inherited } };
}

/**
 * The Implement draft keys other platforms own, by prefix (#7313). Every other key that is not event-level
 * (`EVENT_DRAFT_KEYS`) is Google's, so a Google field added to the draft later is reseeded with the rest of Google.
 */
const DRAFT_KEY_PREFIX_PLATFORM: ReadonlyArray<readonly [string, CampaignPlatform]> = [
  ['linkedIn', 'linkedin-ads'],
  ['meta', 'meta-ads'],
  ['reddit', 'reddit-ads'],
  ['twitter', 'twitter-ads'],
  ['microsoft', 'microsoft-ads'],
];

/** The draft keys no platform owns: the event, the flight, bidding (keyed by platform) and the reseed markers. */
const EVENT_DRAFT_KEYS: ReadonlySet<string> = new Set([
  'eventName',
  'countryCode',
  'registrationUrl',
  'startDate',
  'endDate',
  'eventSlug',
  'bidding',
  'reseedPlatforms',
  'reseedKeys',
]);

/** The event identity the brief's event details seed. */
const DRAFT_EVENT_KEYS: ReadonlySet<string> = new Set(['eventName', 'countryCode', 'registrationUrl']);

/**
 * The event-total split across Google, LinkedIn, Meta and Reddit (`campaignBriefBudgetSplit`): each share with its
 * budget mode, and the flight the daily amounts are worked out over. Re-seeded together whenever the total, the event
 * dates or (with a total) the split platforms change, so no amount is paired with another mode or flight.
 */
const DRAFT_BUDGET_SPLIT_KEYS: ReadonlySet<string> = new Set([
  'budgetUsd',
  'googleLifetimeBudget',
  'metaBudgetUsd',
  'metaLifetimeBudget',
  'linkedInBudgetUsd',
  'linkedInLifetimeBudget',
  'linkedInDailyCapUsd',
  'redditBudgetUsd',
  'redditBudgetType',
  'startDate',
  'endDate',
]);

/** The platform an Implement draft key belongs to, or `undefined` for an event-level one. */
function draftKeyPlatform(key: string): CampaignPlatform | undefined {
  if (EVENT_DRAFT_KEYS.has(key)) return undefined;
  return DRAFT_KEY_PREFIX_PLATFORM.find(([prefix]) => key.startsWith(prefix))?.[1] ?? 'google-ads';
}

/** The draft keys seeded from the brief's shared positive keywords (`populateFromBrief`). */
const DRAFT_KEYWORD_KEYS: readonly string[] = ['microsoftKeywords'];

/** Microsoft's negatives draft key: seeded from the shared negatives and, by the I16 rule, the event name. */
const DRAFT_MICROSOFT_NEGATIVES_KEY = 'microsoftNegativeKeywordsText';

/** The draft keys seeded from the brief's shared negatives. */
const DRAFT_NEGATIVE_KEYWORD_KEYS: readonly string[] = ['googleNegativeKeywordsText', DRAFT_MICROSOFT_NEGATIVES_KEY];

/** Whether two brief values differ, compared as stored. */
function briefValueChanged(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
}

/**
 * The event-level draft keys whose seed differs between the brief on screen and the adopted one (#7313): the event
 * identity when the event details differ; the budget split with its flight when the total or the event dates differ, or
 * when a split platform joins a brief that has a total to split (`campaignBriefBudgetSplit`); and the draft keys seeded from the shared keywords or negatives when those lists differ (a scoped save can keep the
 * saved lists while a platform on screen was seeded from the generated ones).
 */
function draftKeysToReseed(shown: CampaignBriefOutput, adopted: CampaignBriefOutput, added: readonly CampaignPlatform[]): string[] {
  const keys: string[] = [];
  const splitJoined = adopted.totalBudget != null && added.some((platform) => (CAMPAIGN_BRIEF_BUDGET_PLATFORMS as readonly string[]).includes(platform));
  const shownEvent = shown.eventDetails;
  const adoptedEvent = adopted.eventDetails;
  if (briefValueChanged(adoptedEvent, shownEvent)) keys.push(...DRAFT_EVENT_KEYS);
  if (splitJoined || briefValueChanged(adopted.totalBudget, shown.totalBudget) || briefValueChanged(adoptedEvent?.dates, shownEvent?.dates)) {
    keys.push(...DRAFT_BUDGET_SPLIT_KEYS);
  }
  if (briefValueChanged(adopted.keywords, shown.keywords)) keys.push(...DRAFT_KEYWORD_KEYS);
  if (briefValueChanged(adopted.negativeKeywords, shown.negativeKeywords)) keys.push(...DRAFT_NEGATIVE_KEYWORD_KEYS);
  else if (briefValueChanged(adoptedEvent?.name, shownEvent?.name)) keys.push(DRAFT_MICROSOFT_NEGATIVES_KEY);
  return keys;
}

/**
 * The Implement draft to keep when the Implement tab adopts a merge's result (#7313), or `null` to drop it.
 *
 * - Unchanged when the merged brief changes nothing Implement seeds from the parts compared here.
 * - `null` when it holds a copy block for a platform already on screen, because someone saved that block in between:
 *   the draft's copy for that platform predates it.
 * - Otherwise the draft is kept and marked for `implementationDraftForReplay`: platforms the merged brief adds (a save
 *   over one section of a brief that holds others, or a platform saved in between) in `reseedPlatforms`, and in
 *   `reseedKeys` the event-level keys whose seed the merged brief changes (`draftKeysToReseed`: a scoped save keeps
 *   the saved event details, total, dates or shared keyword lists). The edits made on Implement stay; what is marked
 *   comes from the merged brief.
 */
export function implementationDraftForAdoption(
  draft: CampaignImplementationDraft | null,
  shown: CampaignBriefOutput,
  adopted: CampaignBriefOutput
): CampaignImplementationDraft | null {
  if (draft === null || adopted === shown) return draft;
  const onScreen = new Set(shown.selectedPlatforms ?? []);
  const blocks = new Set(Object.keys(flatBriefCopy(shown.structuredCopy) ?? {}));
  const newBlocks = Object.keys(flatBriefCopy(adopted.structuredCopy) ?? {}).filter((key) => !blocks.has(key));
  const staleCopy = newBlocks.some((key) => {
    const platform = copyKeyPlatform(key);
    return platform !== undefined && onScreen.has(platform);
  });
  if (staleCopy) return null;
  const added = (adopted.selectedPlatforms ?? []).filter((platform) => !onScreen.has(platform));
  const changed = draftKeysToReseed(shown, adopted, added);
  if (added.length === 0 && changed.length === 0) return draft;
  const reseedKeys = [...new Set([...(draft.reseedKeys ?? []), ...changed])];
  return {
    ...draft,
    ...(added.length > 0 ? { reseedPlatforms: [...new Set([...(draft.reseedPlatforms ?? []), ...added])] } : {}),
    ...(reseedKeys.length > 0 ? { reseedKeys } : {}),
  };
}

/**
 * What the Implement tab replays over the brief it just seeded (#7313): `draft`, except that these come from `seeded`
 * (the form as the seed left it): each `reseedPlatforms` platform's keys and bidding, and every key in `reseedKeys` (the
 * budget split among them when `implementationDraftForAdoption` found it changed). Unmarked,
 * `draft` as it is. The result never carries the markers, so the next emit drops them.
 */
export function implementationDraftForReplay(draft: CampaignImplementationDraft, seeded: CampaignImplementationDraft): CampaignImplementationDraft {
  const reseed = draft.reseedPlatforms ?? [];
  const reseedKeys = new Set(draft.reseedKeys ?? []);
  if (reseed.length === 0 && reseedKeys.size === 0) return draft;
  const replay: CampaignImplementationDraft = { ...draft };
  delete replay.reseedPlatforms;
  delete replay.reseedKeys;
  const target = replay as unknown as Record<string, unknown>;
  const source = seeded as unknown as Record<string, unknown>;
  const fromSeed = (key: string): boolean => {
    if (key === 'bidding' || key === 'reseedPlatforms' || key === 'reseedKeys') return false;
    if (reseedKeys.has(key)) return true;
    const platform = draftKeyPlatform(key);
    return platform !== undefined && reseed.includes(platform);
  };
  for (const key of new Set([...Object.keys(replay), ...Object.keys(seeded)])) {
    if (!fromSeed(key)) continue;
    if (source[key] === undefined) delete target[key];
    else target[key] = source[key];
  }
  // Bidding is one object keyed by platform: only the reseeded platforms' entries come from the seed.
  const bidding: CampaignBiddingDrafts = { ...replay.bidding };
  for (const platform of CAMPAIGN_BIDDING_PLATFORMS.filter((id) => reseed.includes(id))) {
    if (seeded.bidding?.[platform] === undefined) delete bidding[platform];
    else bidding[platform] = seeded.bidding[platform];
  }
  if (replay.bidding !== undefined || Object.keys(bidding).length > 0) replay.bidding = bidding;
  return replay;
}

/** The merge taking `platforms`: an owner's replaces its own sections and takes its event fields; anyone else's adds. */
function mergeRequestFor(
  brief: Pick<CampaignBriefOutput, 'deliveryType'>,
  platforms: readonly CampaignPlatform[] | undefined,
  owned: boolean
): CampaignBriefMergeRequest | null {
  if ((brief.deliveryType ?? 'paid-marketing') !== 'paid-marketing') return null;
  const take = [...new Set(platforms ?? [])].filter((id) => CAMPAIGN_PLATFORMS.some((platform) => platform.id === id));
  if (take.length === 0) return null;
  return owned ? { take, replace: [...take], eventFields: 'incoming' } : { take, replace: [], eventFields: 'base' };
}

/**
 * The brief a save leaves on screen (#7313): the merged brief when a merge wrote one, since the row now holds every
 * platform's section and the Implement tab splits the event's total across all of them; after a full replace that wrote
 * (`replacedWith`, the body it sent), that body, which carries no `mergeAdds`, so the next save of the brief, now the
 * caller's, is a whole one; otherwise the brief on screen. The caller adopts it before treating the row's id as its own.
 */
export function briefAfterSave(
  shown: CampaignBriefOutput,
  result: Pick<CampaignBriefPersistResult, 'conflict' | 'mergedBrief'>,
  replacedWith?: CampaignBriefOutput
): CampaignBriefOutput {
  if (result.conflict !== undefined) return shown;
  return result.mergedBrief ?? replacedWith ?? shown;
}

/**
 * Whether a refused paid save leaves "Replace saved brief" as the way out (#7313): another brief is saved for the event
 * (`unowned-brief-exists`), or the merge found platforms that brief already holds (`platform-exists`). Proceeding with
 * the same brief is refused again on both, so Edit brief is not offered there either.
 */
export function briefRefusalOffersReplace(conflict: CampaignBriefPersistResult['conflict']): boolean {
  return conflict === 'unowned-brief-exists' || conflict === 'platform-exists';
}

/**
 * The saved sections a refused merge offers to save over (rule 4, #7313), with their names for the confirm, or `null`
 * when there is no such offer: only on a `platform-exists` refusal that named them, and never while a save is in flight.
 */
export function briefSaveOverOffer(
  state: Pick<CampaignBriefPersistenceState, 'status' | 'conflict' | 'conflictPlatforms'>,
  saveInFlight: boolean
): { platforms: CampaignPlatform[]; names: string } | null {
  if (saveInFlight || state.status !== 'error' || state.conflict !== 'platform-exists') return null;
  const platforms = (state.conflictPlatforms ?? []).filter((id) => CAMPAIGN_PLATFORMS.some((platform) => platform.id === id));
  if (platforms.length === 0) return null;
  const names = platforms.map((id) => CAMPAIGN_PLATFORMS.find((platform) => platform.id === id)?.label ?? id);
  return { platforms, names: names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` };
}

/**
 * The sections a `platform-exists` refusal offers to save over (rule 4, #7313): the ones it named, plus the ones the
 * refused save had already confirmed. The server names only the overlap it was not told to replace, so after another
 * writer adds a section, offering just that one would drop the earlier confirm and the two refusals would alternate.
 */
export function briefSaveOverPlatforms(confirmed: readonly CampaignPlatform[], refused: readonly CampaignPlatform[] | undefined): CampaignPlatform[] {
  return [...new Set([...confirmed, ...(refused ?? [])])];
}
