// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  DEFAULT_META_OBJECTIVE,
  META_AD_OPTION_FIELDS,
  META_ATTRIBUTION_SETTING_CHOICES,
  META_CLICK_OPTIMIZATION_GOALS,
  META_EVENT_CONVERSION_EVENT,
  META_MORE_PLACEMENTS,
  META_OPTIMIZATION_GOALS_BY_OBJECTIVE,
  META_REMOVED_PLACEMENT,
  META_WEBSITE_LEAD_EVENTS,
} from '../constants/campaign.constants';
import type {
  CampaignBiddingCapabilityBlock,
  CampaignCapabilityReadState,
  MetaAdOptionField,
  MetaAdOptionKey,
  MetaAdOptions,
  MetaAdOptionsEnabled,
  MetaAttributionSetting,
  MetaConfigRefusal,
  MetaObjective,
  MetaTargeting,
} from '../interfaces/campaign.interface';

/**
 * The Meta call to action, conversion event and optimization goal (#5934), and the attribution setting (#7590):
 * `metaConfig.callToAction`, `conversionEvent`, `optimizationGoal` and `attributionSetting`. One set of rules for the
 * Implement tab (which holds Create on a refusal) and the create route (which answers it with a 400), mirroring
 * campaign-service v1.0.38 (the attribution setting: lfx-v2-campaign-service#964).
 */

/** Whether `field` applies to a Meta create with this objective; matched ignoring case; an absent or blank objective is `traffic`, as upstream. */
export function metaAdOptionApplies(field: MetaAdOptionField, objective: unknown): boolean {
  return field.objectives === null || (field.objectives as readonly string[]).includes(resolvedObjective(objective));
}

/** `objective` as campaign-service reads it: trimmed, lower case, and the default when absent or blank. */
function resolvedObjective(objective: unknown): string {
  return metaConfigText(objective).toLowerCase() || DEFAULT_META_OBJECTIVE;
}

/** The optimization goals campaign-service takes on `objective` (#8094), its default first: none on leads without a lead form. */
export function metaOptimizationGoals(objective: unknown, leadForm: boolean): readonly string[] {
  const resolved = resolvedObjective(objective);
  return resolved === 'leads' && !leadForm ? [] : (META_OPTIMIZATION_GOALS_BY_OBJECTIVE[resolved as MetaObjective] ?? []);
}

/**
 * This deployment's answer for one Meta ad choice: `true` yes, `false` no, `null` or `undefined` unanswered. An optimization goal
 * answers to the flag of its group, link clicks and landing page views or the rest (#8094).
 */
export function metaAdOptionAnswer(enabled: MetaAdOptionsEnabled, key: MetaAdOptionKey, value: unknown): boolean | null | undefined {
  const goal = key === 'optimizationGoal' ? metaConfigText(value).toUpperCase() : '';
  return goal === '' || (META_CLICK_OPTIMIZATION_GOALS as readonly string[]).includes(goal) ? enabled[key] : enabled.moreOptimizationGoals;
}

/**
 * `enabled` as it stands on `objective`: a conversion event on leads is a website leads campaign, which answers to its own flag
 * (#8095). `leadsAllowed` is whether the caller may create a Leads campaign at all, `null` while that is unanswered: the event is
 * offered only on a yes, and one already chosen waits for the answer.
 */
export function metaAdOptionsEnabledFor(enabled: MetaAdOptionsEnabled, objective: unknown, leadsAllowed: boolean | null = true): MetaAdOptionsEnabled {
  if (resolvedObjective(objective) !== 'leads') return enabled;
  // A no from either settles it; only then does an unanswered one count.
  return { ...enabled, conversionEvent: leadsAllowed === true || enabled.websiteLeads === false ? enabled.websiteLeads : leadsAllowed };
}

/** `raw` as a key-value record when it is a plain object, else `undefined`: the untrusted request body narrowed at runtime, not cast. */
export function metaConfigRecord(raw: unknown): Record<string, unknown> | undefined {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : undefined;
}

/** `value` trimmed when it is text, else blank. `String()` would throw on a request body's `{ "toString": null }`. */
export function metaConfigText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** Whether a request field holds something: text that is not blank, or any other value but `null`, whose type its own rule refuses. */
export function metaValueHeld(value: unknown): boolean {
  return typeof value === 'string' ? value.trim() !== '' : value !== undefined && value !== null;
}

/** The `metaConfig` keys the create route reads or rebuilds by their exact spelling. */
const META_CONFIG_EXACT_KEYS = [
  'targeting',
  'objective',
  'placements',
  'lifetimeBudget',
  'leadFormId',
  'pixelId',
  'adSchedule',
  'frequencyCap',
  'callToAction',
  'conversionEvent',
  'attributionSetting',
  'optimizationGoal',
  'bidding',
  'budget',
  'budgetUsd',
  'format',
  'variants',
  'spendCap',
  'brandSafety',
  'advantageCreative',
  'advantagePlacements',
  'campaignBudget',
  'advantagePlus',
  'specialAdCategories',
  'valueBidding',
  'minRoas',
  'customConversionId',
  'dynamicCreative',
  'boostPost',
  'boostInstagramMedia',
  'messageApp',
  'callPhoneNumber',
  'partnerPageId',
  'partnerInstagramUserId',
  'costCap',
  'morePlacements',
  'storyImageUrl',
  'storyImageAssetId',
  'adSets',
  'geoTargets',
  'instagramUserId',
] as const;
/** The `metaConfig.placements` keys, which the device rules read by their exact spelling. */
const META_PLACEMENT_KEYS = [
  'facebookFeed',
  'instagramFeed',
  'stories',
  'reels',
  'audienceNetwork',
  'messengerInbox',
  ...META_MORE_PLACEMENTS.map((more) => more.value),
  META_REMOVED_PLACEMENT,
] as const;
/**
 * Every `metaConfig.targeting` key, audience and detailed, which the targeting gates and rules read by their exact
 * spelling. A record over `keyof MetaTargeting`, so a key added to the interface fails the type-check until it is listed.
 */
const META_TARGETING_KEY_SET: Record<keyof MetaTargeting, true> = {
  ageMin: true,
  ageMax: true,
  genders: true,
  customAudiences: true,
  excludedCustomAudiences: true,
  advantageAudience: true,
  interests: true,
  behaviors: true,
  workPositions: true,
  locales: true,
  devicePlatforms: true,
  userOs: true,
  regions: true,
  cities: true,
};
export const META_TARGETING_KEYS = Object.keys(META_TARGETING_KEY_SET);

/** A key as Go's `encoding/json` matches it: Unicode case folding, which upper-casing first catches (`ſ` is `s`). */
function foldKey(key: string): string {
  return key.toUpperCase().toLowerCase();
}

/** The known key `record` sends under another spelling, or `null`. */
function keyVariantIn(record: Record<string, unknown>, known: readonly string[]): string | null {
  for (const key of Object.keys(record)) {
    const match = known.find((k) => key !== k && foldKey(key) === foldKey(k));
    if (match) return match;
  }
  return null;
}

/**
 * The `metaConfig` field `raw` sends under another spelling of its key, or `null` (#5904 row 6 review). campaign-service
 * decodes keys ignoring case (Unicode folding), but the create route reads and rebuilds each by its exact spelling and
 * forwards the rest untouched, so `Targeting` would reach campaign-service past every targeting gate here, and a
 * differently cased `objective`, `placements.audienceNetwork` or `targeting.regions` past the rules and flag gates
 * that read them (`targeting: { Regions: [...] }` would otherwise reach Meta with no region flag). The route refuses
 * any such key whatever the flags, naming the field it folds to.
 */
export function metaConfigKeyVariant(raw: unknown): string | null {
  const record = metaConfigRecord(raw);
  if (!record) return null;
  const top = keyVariantIn(record, META_CONFIG_EXACT_KEYS);
  if (top !== null) return `metaConfig.${top}`;
  const placements = metaConfigRecord(record['placements']);
  const placement = placements ? keyVariantIn(placements, META_PLACEMENT_KEYS) : null;
  if (placement !== null) return `metaConfig.placements.${placement}`;
  // Each ad set's own targeting (#7996) is read the same way. Its other keys are held to their exact spelling by `metaAdSetsRefusal`.
  const adSets = Array.isArray(record['adSets']) ? (record['adSets'] as unknown[]).map((entry) => metaConfigRecord(entry)?.['targeting']) : [];
  for (const [index, block] of [record['targeting'], ...adSets].entries()) {
    const targeting = metaConfigRecord(block);
    const target = targeting ? keyVariantIn(targeting, META_TARGETING_KEYS) : null;
    if (target !== null) return `metaConfig.${index === 0 ? '' : `adSets[${index - 1}].`}targeting.${target}`;
  }
  return null;
}

/**
 * Why `raw`'s Meta ad choices cannot be sent with this objective, or `null`. Typed runtime checks, since the
 * create route has no body validator: an absent, null or blank key is "Not set". Values are matched ignoring
 * case, as campaign-service does. `manualBidding` is a `bidding.strategy` of `manual`, a link-click bid cap,
 * which campaign-service refuses with every other goal. `leadForm` is whether the create carries a lead form, which a goal on leads
 * needs. What else a goal cannot be sent beside is `metaOptimizationGoalConflict`.
 */
export function metaAdOptionsRefusal(raw: unknown, objective: unknown, manualBidding: boolean, leadForm = false): MetaConfigRefusal | null {
  const record = metaConfigRecord(raw);
  for (const field of META_AD_OPTION_FIELDS) {
    const value = record?.[field.key];
    if (value === undefined || value === null) continue;
    const name = `metaConfig.${field.key}`;
    if (typeof value !== 'string') return { field: name, message: `${field.label} must be text.` };
    const token = value.trim().toUpperCase();
    if (token === '') continue;
    if (!field.values.includes(token)) {
      // Own labels may hold commas ("7-day click, 1-day view"), so those are listed with semicolons.
      const separator = field.optionLabels ? '; ' : ', ';
      return { field: name, message: `${field.label} must be one of ${field.values.map((v) => metaAdOptionValueLabel(field, v)).join(separator)}.` };
    }
    if (!metaAdOptionApplies(field, objective)) {
      return { field: name, message: `${field.label} applies only to the ${field.objectives?.join(' or ')} objective.` };
    }
    if (field.key !== 'optimizationGoal') continue;
    const goals = metaOptimizationGoals(objective, leadForm);
    if (goals.length === 0) return { field: name, message: `${field.label} needs a lead form on the leads objective.` };
    if (!goals.includes(token)) {
      const labels = goals.map((goal) => metaAdOptionValueLabel(field, goal)).join(', ');
      return { field: name, message: `${field.label} on the ${resolvedObjective(objective)} objective must be one of ${labels}.` };
    }
    if (token !== 'LINK_CLICKS' && manualBidding) {
      const label = metaAdOptionValueLabel(field, token);
      return {
        field: name,
        message: `${label} cannot be the optimization goal with manual bidding. Choose ${goals.includes('LINK_CLICKS') ? 'link clicks or ' : ''}automatic bidding.`,
      };
    }
  }
  return null;
}

/** The choices a create sends for ACCEPTED options ({@link metaAdOptionsRefusal} is `null`): trimmed, upper case, every "Not set" key dropped. */
export function compactMetaAdOptions(raw: unknown): MetaAdOptions {
  const record = metaConfigRecord(raw);
  const out: MetaAdOptions = {};
  for (const { key } of META_AD_OPTION_FIELDS) {
    const value = record?.[key];
    if (typeof value === 'string' && value.trim() !== '') out[key] = value.trim().toUpperCase();
  }
  return out;
}

/** The 400 a create gets for a Meta ad choice while its flag is off on this deployment. */
export function metaAdOptionOffMessage(field: MetaAdOptionField): string {
  return `${field.label} is not available for Meta on this deployment. Reload the page, then create again without it.`;
}

/** A value as the dropdown shows it: `SIGN_UP` is "Sign up". */
export function metaAdOptionLabel(value: string): string {
  const words = value.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A value as `field`'s dropdown shows it: its own label where the field names one, else {@link metaAdOptionLabel}. */
export function metaAdOptionValueLabel(field: MetaAdOptionField, value: string): string {
  return field.optionLabels?.[value] ?? metaAdOptionLabel(value);
}

/** The `metaConfig.attributionSetting` campaign-service takes for a dropdown value (#7590), or `null` for an unknown one. */
export function metaAttributionSettingFor(value: string): MetaAttributionSetting | null {
  const choice = META_ATTRIBUTION_SETTING_CHOICES.find((c) => c.value === value.trim().toUpperCase());
  return choice ? { ...choice.setting } : null;
}

/**
 * The ACCEPTED Meta ad choices ({@link compactMetaAdOptions}) as campaign-service takes them: each as its value, except
 * the attribution setting, sent as its windows object (campaign-service #964).
 */
export function metaAdOptionsToSend(options: MetaAdOptions): Record<string, unknown> {
  const { attributionSetting, ...rest } = options;
  const setting = attributionSetting === undefined ? null : metaAttributionSettingFor(attributionSetting);
  return setting === null ? rest : { ...rest, attributionSetting: setting };
}

/** The Meta ad choices a create sends: compacted, and each only on an explicit yes. "Not set" is never sent. */
export function metaAdOptionsForCreate(options: MetaAdOptions, enabled: MetaAdOptionsEnabled): MetaAdOptions {
  return Object.fromEntries(
    Object.entries(compactMetaAdOptions(options)).filter(([key, value]) => metaAdOptionAnswer(enabled, key as MetaAdOptionKey, value) === true)
  );
}

/**
 * Whether choosing this Meta ad option is the operator's own answer to the objective (#6976, #7590): each of these is
 * cleared when the objective moves off Conversions, so once the operator picks one the events objective seed stands down.
 */
export function metaAdOptionStandsDownObjectiveSeed(key: MetaAdOptionKey): boolean {
  return key === 'conversionEvent' || key === 'optimizationGoal' || key === 'attributionSetting';
}

/** The choices after one dropdown change: an empty value ("Not set") removes the key. */
export function metaAdOptionsWithChoice(options: MetaAdOptions, key: MetaAdOptionKey, value: string | null): MetaAdOptions {
  const next = { ...options };
  if (!value) delete next[key];
  else next[key] = value;
  return next;
}

/** The choices the objective still takes; the rest are cleared when the objective changes or a draft is restored. */
export function metaAdOptionsForObjective(options: MetaAdOptions, objective: string): MetaAdOptions {
  const goals = metaOptimizationGoals(objective, true);
  return Object.fromEntries(
    Object.entries(options).filter(
      ([key, value]) =>
        META_AD_OPTION_FIELDS.some((f) => f.key === key && metaAdOptionApplies(f, objective)) &&
        (key !== 'optimizationGoal' || goals.includes(metaConfigText(value).toUpperCase())) &&
        (key !== 'conversionEvent' || objective !== 'leads' || META_WEBSITE_LEAD_EVENTS.includes(metaConfigText(value).toUpperCase()))
    )
  );
}

/**
 * The choices after the objective changes (#6879): those the new objective does not take cleared, as
 * {@link metaAdOptionsForObjective}, and a switch to `conversions` with no event chosen started on
 * `META_EVENT_CONVERSION_EVENT` while this deployment sends one. A chosen event is kept, and "Not set" stays choosable. A switch to
 * `leads` starts without one, since an event there replaces the lead form (#8095), and a switch away from it leaves that event behind.
 */
export function metaAdOptionsAfterObjectiveChange(options: MetaAdOptions, previous: string, objective: string, enabled: MetaAdOptionsEnabled): MetaAdOptions {
  // An event picked on Leads replaced the lead form there; it is no answer for the next objective.
  const from = previous === 'leads' ? metaAdOptionsWithChoice(options, 'conversionEvent', null) : options;
  const kept = metaAdOptionsForObjective(from, objective);
  if (objective === 'leads') return metaAdOptionsWithChoice(kept, 'conversionEvent', null);
  if (objective !== 'conversions' || enabled.conversionEvent !== true || kept.conversionEvent) return kept;
  return { ...kept, conversionEvent: META_EVENT_CONVERSION_EVENT };
}

/** The choices without those this deployment answered no to: the way past an `unsupported` {@link metaAdOptionsBlock}. */
export function metaAdOptionsWithoutUnsupported(options: MetaAdOptions, enabled: MetaAdOptionsEnabled): MetaAdOptions {
  return Object.fromEntries(Object.entries(options).filter(([key, value]) => metaAdOptionAnswer(enabled, key as MetaAdOptionKey, value) !== false));
}

/**
 * Why Create is held for a Meta ad choice the draft holds but this deployment has not confirmed, or `null`.
 * Held rather than dropped, since the choice changes the ads. Only an explicit no on every held choice
 * (`unsupported`) offers Clear; while an answer is out or failed, Create waits or offers Retry.
 */
export function metaAdOptionsBlock(
  options: MetaAdOptions,
  enabled: MetaAdOptionsEnabled,
  createCapabilityRead: CampaignCapabilityReadState,
  briefId: string | null
): CampaignBiddingCapabilityBlock | null {
  const compact = compactMetaAdOptions(options);
  const held = META_AD_OPTION_FIELDS.filter(({ key }) => compact[key] !== undefined && metaAdOptionAnswer(enabled, key, compact[key]) !== true);
  if (held.length === 0) return null;
  const labels = held.map((field) => field.label.toLowerCase()).join(', ');
  if (held.every(({ key }) => metaAdOptionAnswer(enabled, key, compact[key]) === false)) {
    return { kind: 'unsupported', message: `This deployment cannot send the Meta ${labels} on this brief. Clear it to create the campaign.` };
  }
  if (createCapabilityRead === 'pending') {
    return { kind: 'pending', message: `Checking whether the Meta ${labels} can be sent. Create waits so it is not dropped.` };
  }
  if (!briefId) {
    return { kind: 'unsaved', message: `The Meta ${labels} can't be checked until this brief is saved. Save the brief.` };
  }
  return { kind: 'failed', message: `Could not confirm that the Meta ${labels} can be sent, so Create waits rather than dropping it. Retry the check.` };
}
