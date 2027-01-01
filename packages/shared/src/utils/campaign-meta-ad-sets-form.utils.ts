// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DEFAULT_META_AUDIENCE_TARGETING, META_CUSTOM_AUDIENCES_RESTRICTED_MESSAGE, META_MAX_AD_SETS, META_MIN_AD_SETS } from '../constants/campaign.constants';
import type {
  CampaignMetaAudienceTargetingBlock,
  MetaAdSet,
  MetaAdSetAudienceDraft,
  MetaAdSetAudienceOffer,
  MetaAdSetDraft,
  MetaTargeting,
} from '../interfaces/campaign.interface';
import { metaConfigRecord } from './campaign-meta-ad-options.utils';
import { metaAdSetsRefusal } from './campaign-meta-ad-sets.utils';
import { compactMetaAudienceTargeting, metaAudienceTargetingBlock } from './campaign-meta-audience-targeting.utils';
import { copyMetaDetailedTargetingPicks, metaDetailedTargetingBlock, metaDetailedTargetingForCreate } from './campaign-meta-detailed-targeting.utils';
import { copyMetaAudienceTargeting } from './campaign-meta-draft.utils';
import { metaAcceptedGeos } from './campaign-meta-form.utils';

/**
 * The Implement tab's several Meta ad sets (#7998): what the editor keeps, what the rest of the tab reads in place of the
 * campaign's own budget and countries, and what the create sends. The rules are the create route's (`metaAdSetsRefusal`).
 */

/** A typed budget: digits, then at most two decimals. `Number` alone would read `1e3` as 1000. */
const BUDGET_TEXT_PATTERN = /^\d+(\.\d{1,2})?$/;

/** The codes in a typed list of countries, upper-cased and each once, whether or not Meta takes them. */
function typedCountries(text: string): string[] {
  return [
    ...new Set(
      text
        .toUpperCase()
        .split(/[\s,;]+/)
        .filter((code) => code !== '')
    ),
  ];
}

function typedBudget(text: string): number {
  return BUDGET_TEXT_PATTERN.test(text.trim()) ? Number(text.trim()) : Number.NaN;
}

/** Why a typed budget cannot be sent, or `null`: what the create route cannot say of text, and the $1 one ad set needs on the form. */
function budgetTextProblem(text: string): string | null {
  if (text.trim() !== '' && !BUDGET_TEXT_PATTERN.test(text.trim())) return 'Enter the budget as a plain amount, such as 50 or 50.25.';
  return typedBudget(text) >= 1 ? null : 'Set a budget of at least $1.';
}

/** The two ad sets a split starts with: the first as the campaign was, the second to fill in. */
export function metaAdSetsStarted(budgetUsd: number, countries: readonly string[]): MetaAdSetDraft[] {
  return [
    { key: 1, name: 'Ad set 1', budget: budgetUsd > 0 ? String(budgetUsd) : '', countries: countries.join(', ') },
    { key: 2, name: 'Ad set 2', budget: '', countries: '' },
  ];
}

/** `drafts` with an empty one more, under the first free number, or as they are at the most a campaign takes. */
export function metaAdSetsWithNew(drafts: readonly MetaAdSetDraft[]): MetaAdSetDraft[] {
  if (drafts.length >= META_MAX_AD_SETS) return [...drafts];
  const names = new Set(drafts.map((draft) => draft.name.trim().toLowerCase()));
  let number = drafts.length + 1;
  while (names.has(`ad set ${number}`)) number += 1;
  return [...drafts, { key: Math.max(0, ...drafts.map((draft) => draft.key)) + 1, name: `Ad set ${number}`, budget: '', countries: '' }];
}

/** `drafts` without the one at `index`, or as they are at the fewest a split has. */
export function metaAdSetsWithout(drafts: readonly MetaAdSetDraft[], index: number): MetaAdSetDraft[] {
  return drafts.length <= META_MIN_AD_SETS ? [...drafts] : drafts.filter((_, i) => i !== index);
}

/** An audience for one ad set to start from: a copy of the tab's, without its region and city picks. */
export function metaAdSetAudienceFrom({ targeting, picks }: MetaAdSetAudienceDraft): MetaAdSetAudienceDraft {
  return { targeting: copyMetaAudienceTargeting(targeting), picks: { ...copyMetaDetailedTargetingPicks(picks), regions: [], cities: [] } };
}

/** `drafts` after a foundation switch: as on the tab, an own audience keeps its picks and loses the rest, whose custom audiences belong to the previous one. */
export function metaAdSetsAfterFoundationSwitch(drafts: readonly MetaAdSetDraft[]): MetaAdSetDraft[] {
  return drafts.map((draft) =>
    draft.audience ? { ...draft, audience: { ...draft.audience, targeting: copyMetaAudienceTargeting(DEFAULT_META_AUDIENCE_TARGETING) } } : draft
  );
}

/** Whether any part of an own audience is offered. */
export function metaAdSetAudienceOffered(offer: MetaAdSetAudienceOffer): boolean {
  const { interest, behavior, locale } = offer.detailedEnabled;
  return [offer.targetingEnabled, interest, behavior, locale].includes(true);
}

/** An own audience as a create sends it, every field whatever this deployment takes ({@link audienceBlock} holds those); empty when it asks for nothing. */
function ownTargeting({ targeting, picks }: MetaAdSetAudienceDraft): MetaTargeting {
  const everyList = { interest: true, behavior: true, locale: true, region: false };
  return { ...compactMetaAudienceTargeting(targeting), ...metaDetailedTargetingForCreate(picks, everyList) };
}

/** Why an own audience holds something that cannot be sent from here, or not yet known to be, or `null`: the tab's own two blocks. */
function audienceBlock({ targeting, picks }: MetaAdSetAudienceDraft, offer: MetaAdSetAudienceOffer): CampaignMetaAudienceTargetingBlock | null {
  return metaAudienceTargetingBlock({ ...offer, targeting }) ?? metaDetailedTargetingBlock({ ...offer, picks, enabled: offer.detailedEnabled });
}

/** Whether an own audience waits on a check that failed: the only case a Retry can change. */
export function metaAdSetsAudienceUnconfirmed(drafts: readonly MetaAdSetDraft[], offer: MetaAdSetAudienceOffer): boolean {
  return drafts.some(({ audience }) => audience !== undefined && audienceBlock(audience, offer)?.kind === 'failed');
}

/** Whether every ad set has its own audience: the tab's is then sent to none ({@link metaWithAdSets}), so nothing in it may hold Create. */
export function metaAdSetsAllOwnAudience(drafts: readonly MetaAdSetDraft[]): boolean {
  return drafts.length > 0 && drafts.every(({ audience }) => audience !== undefined);
}

/** The ad sets the drafts ask for, an own audience as their `targeting` even when it is empty, a budget that is no amount as `NaN`, which the rule refuses; `undefined` for none. */
export function metaAdSetsRequested(drafts: readonly MetaAdSetDraft[], campaignBudget: boolean): MetaAdSet[] | undefined {
  if (drafts.length === 0) return undefined;
  return drafts.map(({ name, budget, countries, audience }) => ({
    name: name.trim(),
    ...(campaignBudget ? {} : { budgetUsd: typedBudget(budget) }),
    geoTargets: typedCountries(countries),
    ...(audience ? { targeting: ownTargeting(audience) } : {}),
  }));
}

/**
 * Why the drafts cannot be sent, or `null`: a budget as typed, the create route's rules, then an own audience `offer` does not
 * cover. `hasLocationPicks` is whether the tab sends region or city picks: they would go to every ad set.
 */
export function metaAdSetsDraftProblem(
  drafts: readonly MetaAdSetDraft[],
  campaignBudget: boolean,
  hasLocationPicks: boolean,
  offer: MetaAdSetAudienceOffer
): string | null {
  const adSets = metaAdSetsRequested(drafts, campaignBudget);
  if (adSets === undefined) return null;
  if (!campaignBudget) {
    for (const [index, { budget }] of drafts.entries()) {
      const problem = budgetTextProblem(budget);
      if (problem !== null) return `Ad set ${index + 1}: ${problem}`;
    }
  }
  const refusal = metaAdSetsRefusal(adSets, { adSets, campaignBudget });
  if (refusal !== null) return refusal.message;
  for (const [index, { audience }] of drafts.entries()) {
    const block = audience ? audienceBlock(audience, offer) : null;
    if (block !== null) return `Ad set ${index + 1}: ${block.message}`;
  }
  return hasLocationPicks ? 'Several ad sets each target their own countries. Remove the region and city picks, or go back to one ad set.' : null;
}

/** Every country the drafts name that Meta takes, once. */
export function metaAdSetsCountries(drafts: readonly MetaAdSetDraft[]): string[] {
  return metaAcceptedGeos(drafts.flatMap((draft) => typedCountries(draft.countries)));
}

/** What each ad set spends: the drafts' own budgets, one that is no amount as 0, or `budgetUsd` alone for one ad set or a campaign budget. */
export function metaAdSetBudgets(drafts: readonly MetaAdSetDraft[], campaignBudget: boolean, budgetUsd: number): number[] {
  if (drafts.length === 0 || campaignBudget) return [budgetUsd];
  return drafts.map((draft) => typedBudget(draft.budget) || 0);
}

/** What the Meta campaign spends in all, to the cent. */
export function metaTotalBudget(drafts: readonly MetaAdSetDraft[], campaignBudget: boolean, budgetUsd: number): number {
  return Math.round(metaAdSetBudgets(drafts, campaignBudget, budgetUsd).reduce((sum, budget) => sum + budget, 0) * 100) / 100;
}

/**
 * `meta` as a create sends it: with several ad sets, the campaign's own countries and audience give way to theirs, and so does its
 * budget unless the campaign holds it. Its audience goes to every ad set without its own, its devices and systems to all. Unchanged for one ad set.
 */
export function metaWithAdSets<T extends object>(meta: T): T {
  const { adSets, targeting, campaignBudget } = meta as Record<string, unknown>;
  if (!Array.isArray(adSets) || adSets.length === 0) return meta;
  const { targeting: _onAdSets, ...rest } = meta as Record<string, unknown>;
  const shared = metaConfigRecord(targeting) ?? {};
  const devices = Object.fromEntries(Object.entries(shared).filter(([key]) => key === 'devicePlatforms' || key === 'userOs'));
  return {
    ...rest,
    ...(campaignBudget === true ? {} : { budgetUsd: 0 }),
    geoTargets: [],
    adSets: (adSets as MetaAdSet[]).map(({ targeting: own, ...adSet }) => {
      const sent = own ? { ...devices, ...own } : { ...shared };
      return { ...adSet, ...(Object.keys(sent).length > 0 ? { targeting: sent } : {}) };
    }),
  } as T;
}
