// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { META_AD_SET_NAME_MAX_LENGTH, META_MAX_AD_SETS, META_MIN_AD_SETS } from '../constants/campaign.constants';
import type { MetaAdSet, MetaAudienceTargeting, MetaConfigRefusal, MetaTargeting } from '../interfaces/campaign.interface';
import { META_TARGETING_KEYS, metaConfigRecord } from './campaign-meta-ad-options.utils';
import { compactMetaAudienceTargeting, metaAudienceTargetingRefusal } from './campaign-meta-audience-targeting.utils';
import { compactMetaDetailedTargeting, metaDetailedTargetingRefusal, metaDeviceOsRefusal } from './campaign-meta-detailed-targeting.utils';
import { metaAcceptedGeos } from './campaign-meta-form.utils';

/**
 * Several ad sets in one Meta campaign (#7996), `metaConfig.adSets`, as campaign-service's `NormalizeAdSets` has them
 * (lfx-v2-campaign-service#1161): each with its own name, budget, countries and audience, all running the same ads. Three rules
 * are this application's own: every ad set names a location, since campaign-service shows one without any in the United States;
 * a country is a two-letter code Meta takes, since campaign-service leaves out any other; and a targeting field this application
 * does not send is refused, since dropping it could widen the audience.
 */

const ENTRY_KEYS: readonly (keyof MetaAdSet)[] = ['name', 'budgetUsd', 'geoTargets', 'targeting'];

/** Anything but letters, marks, digits, punctuation, symbols and a plain space: what Go's `unicode.IsPrint` turns down. */
const UNPRINTABLE_PATTERN = /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]/u;
const COUNTRY_CODE_PATTERN = /^[A-Za-z]{2}$/;

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function entriesOf(meta: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(meta['adSets']) ? (meta['adSets'] as unknown[]).map((entry) => metaConfigRecord(entry) ?? {}) : [];
}

/** `refusal` of the ad set at `index`, naming it: the field moves into its entry, the message opens with its number. */
export function metaAdSetRefusal(index: number, refusal: MetaConfigRefusal): MetaConfigRefusal {
  return {
    field: refusal.field.replace(/^metaConfig\.targeting/, `metaConfig.adSets[${index}].targeting`),
    message: `Ad set ${index + 1}: ${refusal.message}`,
  };
}

/**
 * `meta` as each of its ad sets sees it: its own budget, countries and targeting in place of the campaign's, so a rule for a single
 * ad set reads the same on each. Empty without `adSets`.
 */
export function metaAdSetViews(meta: Record<string, unknown>): Record<string, unknown>[] {
  return entriesOf(meta).map(({ budgetUsd, geoTargets, targeting }) => ({ ...meta, adSets: undefined, budgetUsd, geoTargets, targeting }));
}

/** The first of `rule`'s refusals over `meta`'s ad sets, naming the ad set, or `null`. */
export function metaAdSetsRuleRefusal(
  meta: Record<string, unknown>,
  rule: (view: Record<string, unknown>) => MetaConfigRefusal | null
): MetaConfigRefusal | null {
  for (const [index, view] of metaAdSetViews(meta).entries()) {
    const refusal = rule(view);
    if (refusal !== null) return metaAdSetRefusal(index, refusal);
  }
  return null;
}

/** What `meta` holds that several ad sets cannot run beside, or `null`. */
function conflict(meta: Record<string, unknown>): string | null {
  const text = (key: string): string => (typeof meta[key] === 'string' ? (meta[key] as string).trim() : '');
  const format = text('format').toLowerCase();
  const rules: readonly [boolean, string][] = [
    [meta['dynamicCreative'] === true, 'dynamic creative'],
    [text('boostPost') !== '' || text('boostInstagramMedia') !== '' || format === 'boost', 'a promoted post'],
    [format !== '' && format !== 'single', 'a carousel'],
    [text('callPhoneNumber') !== '', 'ads that call a phone number'],
  ];
  return rules.find(([isHeld]) => isHeld)?.[1] ?? null;
}

/** The campaign-level field each ad set replaces that `meta` still sends, or `null`. A budget of 0 and an empty list are not sent. */
function replacedField(meta: Record<string, unknown>): string | null {
  const { budgetUsd, geoTargets, targeting } = meta;
  if (isSet(budgetUsd) && budgetUsd !== 0 && meta['campaignBudget'] !== true) return 'budgetUsd';
  if (isSet(geoTargets) && !(Array.isArray(geoTargets) && geoTargets.length === 0)) return 'geoTargets';
  return isSet(targeting) ? 'targeting' : null;
}

function nameProblem(value: unknown, earlier: readonly string[]): string | null {
  if (typeof value !== 'string' || value.trim() === '') return 'Give it a name.';
  const name = value.trim();
  if ([...name].length > META_AD_SET_NAME_MAX_LENGTH) return `The name can be at most ${META_AD_SET_NAME_MAX_LENGTH} characters.`;
  if (UNPRINTABLE_PATTERN.test(name)) return "The name has a character that can't be shown.";
  return earlier.includes(name.toLowerCase()) ? 'Another ad set has the same name. Each needs its own.' : null;
}

function budgetProblem(value: unknown, onCampaign: boolean): string | null {
  if (onCampaign) return isSet(value) && value !== 0 ? 'Leave its budget out: the campaign holds one budget for every ad set.' : null;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? null : 'Set a budget above 0.';
}

function locationProblem(entry: Record<string, unknown>): string | null {
  const countries = entry['geoTargets'];
  if (isSet(countries) && !(Array.isArray(countries) && countries.every((code) => typeof code === 'string' && COUNTRY_CODE_PATTERN.test(code.trim())))) {
    return 'Countries must be a list of two-letter codes.';
  }
  const codes = ((countries ?? []) as string[]).map((code) => code.trim().toUpperCase());
  const accepted = metaAcceptedGeos(codes);
  const refused = codes.find((code) => !accepted.includes(code));
  if (refused !== undefined) return `Meta can't target ${refused}. Remove it, or correct the code.`;
  const targeting = metaConfigRecord(entry['targeting']);
  const places = [countries, targeting?.['regions'], targeting?.['cities']];
  return places.some((list) => Array.isArray(list) && list.length > 0) ? null : 'Add a country, region or city.';
}

/**
 * Why `meta`'s several ad sets cannot be sent, or `null`: the list and its size, what the entries replace, what cannot run in
 * several ad sets, then each entry in turn: its keys, name, budget, targeting and location. Whether this deployment takes a
 * targeting field the create route asks `metaTargetingFlagRefusal` itself.
 */
export function metaAdSetsRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const field = 'metaConfig.adSets';
  if (!Array.isArray(value) || value.length < META_MIN_AD_SETS || value.length > META_MAX_AD_SETS) {
    return { field, message: `Send ${META_MIN_AD_SETS} to ${META_MAX_AD_SETS} ad sets, or none for a single one.` };
  }
  const replaced = replacedField(meta);
  if (replaced !== null) return { field: `metaConfig.${replaced}`, message: 'With several ad sets, set this on each ad set instead.' };
  const other = conflict(meta);
  if (other !== null) return { field, message: `Several ad sets can't be used with ${other}. Remove one of the two.` };
  const names: string[] = [];
  for (const [index, raw] of (value as unknown[]).entries()) {
    const refuse = (key: string, message: string): MetaConfigRefusal => ({ field: `${field}[${index}]${key}`, message: `Ad set ${index + 1}: ${message}` });
    const entry = metaConfigRecord(raw);
    if (!entry || Object.keys(entry).some((key) => !(ENTRY_KEYS as readonly string[]).includes(key))) {
      return refuse('', `Send only ${ENTRY_KEYS.join(', ')}, spelled exactly.`);
    }
    const name = nameProblem(entry['name'], names);
    if (name !== null) return refuse('.name', name);
    names.push((entry['name'] as string).trim().toLowerCase());
    const budget = budgetProblem(entry['budgetUsd'], meta['campaignBudget'] === true);
    if (budget !== null) return refuse('.budgetUsd', budget);
    const targeting = entry['targeting'];
    const unknown = Object.keys(metaConfigRecord(targeting) ?? {}).find((key) => !(META_TARGETING_KEYS as readonly string[]).includes(key));
    if (unknown !== undefined) return refuse('.targeting', 'Its targeting has a field that cannot be sent from here. Leave it out.');
    const targetingRefusal =
      metaAudienceTargetingRefusal(targeting) ??
      metaDetailedTargetingRefusal(targeting) ??
      metaDeviceOsRefusal(targeting, meta['objective'], meta['placements']);
    if (targetingRefusal !== null) return metaAdSetRefusal(index, targetingRefusal);
    const location = locationProblem(entry);
    if (location !== null) return refuse('.geoTargets', location);
  }
  return null;
}

/** An accepted targeting block as a create sends it, every default dropped, or `null` when nothing is left. */
export function compactMetaTargeting(raw: unknown): MetaTargeting | null {
  const audience = compactMetaAudienceTargeting(metaConfigRecord(raw) as MetaAudienceTargeting | null);
  const detailed = compactMetaDetailedTargeting(raw);
  return audience === null && detailed === null ? null : { ...audience, ...detailed };
}

/** The ad sets of a `meta` that passed {@link metaAdSetsRefusal}: names trimmed, countries upper-cased and each once, targeting compacted, and whatever is empty left out. */
export function compactMetaAdSets(meta: Record<string, unknown>): MetaAdSet[] {
  return entriesOf(meta).map((entry) => {
    const countries = Array.isArray(entry['geoTargets']) ? (entry['geoTargets'] as string[]).map((code) => code.trim().toUpperCase()) : [];
    const targeting = compactMetaTargeting(entry['targeting']);
    return {
      name: String(entry['name']).trim(),
      ...(typeof entry['budgetUsd'] === 'number' && entry['budgetUsd'] > 0 ? { budgetUsd: entry['budgetUsd'] } : {}),
      ...(countries.length > 0 ? { geoTargets: [...new Set(countries)] } : {}),
      ...(targeting === null ? {} : { targeting }),
    };
  });
}

/** The ad sets as campaign-service takes them, whose name for the budget is `budget`. */
export function metaAdSetsToSend(adSets: readonly MetaAdSet[]): Record<string, unknown>[] {
  return adSets.map(({ budgetUsd, ...rest }) => ({ ...rest, ...(budgetUsd === undefined ? {} : { budget: budgetUsd }) }));
}
