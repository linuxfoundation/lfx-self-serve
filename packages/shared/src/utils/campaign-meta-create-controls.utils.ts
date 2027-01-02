// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_AUDIENCE_MAX_AGE,
  META_AUDIENCE_MIN_AGE,
  META_BRAND_SAFETY_KEYS,
  META_BRAND_SAFETY_LEVELS,
  META_BRAND_SAFETY_TIERS,
  META_CREATE_CONTROL_OFF_MESSAGES,
  META_CREATE_CONTROL_FAILED_MESSAGES,
  META_CREATE_CONTROL_PENDING_MESSAGES,
  META_CREATE_CONTROL_UNSAVED_MESSAGES,
  META_MAX_EXCLUDED_PUBLISHER_LISTS,
  META_MIN_ROAS_HIGHEST,
  META_MIN_ROAS_LOWEST,
  META_MIN_ROAS_STEPS_PER_UNIT,
  META_NUMERIC_ID_PATTERN,
  META_PUBLISHER_BLOCK_LISTS_REASONS,
  META_SPEND_CAP_MAX_MINOR_UNITS,
  META_SPEND_CAP_MIN_USD,
  META_SPECIAL_AD_CATEGORIES,
} from '../constants/campaign.constants';
import type {
  MetaBrandSafety,
  MetaBrandSafetyLevel,
  MetaBrandSafetyTier,
  CampaignListResult,
  MetaConfigRefusal,
  MetaCreateCapabilities,
  MetaCreateControlKey,
  MetaCreateControlsCheck,
  MetaCreateControlsContext,
  MetaCreateControls,
  MetaCreateControlsDraft,
  MetaCreateControlsEnabled,
  MetaMorePlacement,
  MetaPublisherBlockListOption,
  MetaPublisherBlockListPickerState,
  MetaPublisherBlockListPickerView,
  MetaPublisherBlockListsResult,
  MetaValueBidding,
} from '../interfaces/campaign.interface';
import { metaConfigText } from './campaign-meta-ad-options.utils';
import { compactMetaAdSets, metaAdSetsRefusal, metaAdSetsRuleRefusal, metaAdSetsToSend, metaAdSetViews } from './campaign-meta-ad-sets.utils';
import { metaAdSetsRequested, metaWithAdSets } from './campaign-meta-ad-sets-form.utils';
import { metaBoostInstagramRefusal, metaBoostPostRefusal } from './campaign-meta-boost.utils';
import { metaCallPhoneNumberRefusal } from './campaign-meta-call-ads.utils';
import { metaCostCapFromText, metaCostCapRefusal } from './campaign-meta-cost-cap.utils';
import { metaCustomConversionRefusal } from './campaign-meta-custom-conversions.utils';
import { metaDynamicCreativeRefusal } from './campaign-meta-dynamic-creative.utils';
import { metaMessageAppRefusal, metaMessageAppToSend } from './campaign-meta-message-ads.utils';
import { metaMorePlacementsRefusal, metaMorePlacementsToSend, metaPlacementsKeyRefusal } from './campaign-meta-more-placements.utils';
import { metaPartnerRefusal } from './campaign-meta-partner.utils';
import { metaStoryImageRefusal, metaStoryImageVariantRefusal } from './campaign-meta-story-image.utils';

/**
 * The Meta create controls of #7418: the campaign spend cap and the ad set's brand safety (brief E7,
 * lfx-v2-campaign-service#848) and Advantage+ creative (brief E8, #844); Advantage+ placements (#7972), the campaign budget (#7973) and Advantage+ sales
 * or leads (#7974); special ad categories (#7975); value bidding (#7976); a custom conversion (#7979); dynamic creative (#7980); a promoted Page post (#7981) or Instagram post (#7988); ads that open a chat (#7982); ads that call a phone number (#7984); a partner named on the ads (#7985); a cost per result goal (#7989); more placements (#7990); a separate Stories image (#7991, #7992); several ad sets (#7996). The create route and the Implement tab hold a
 * create to the same rules, so a bad value is caught before Create rather than by campaign-service.
 */

/** Every control, from the record the compiler holds complete, so a new one cannot slip past the present-while-off refusal. */
const CONTROL_KEYS = Object.keys(META_CREATE_CONTROL_OFF_MESSAGES) as MetaCreateControlKey[];

/** The on/off controls. Off is campaign-service's default, so `false` is never sent and never refused. */
const SWITCHES = [
  { key: 'advantageCreative', refusal: 'Advantage+ creative must be on or off.' },
  { key: 'advantagePlacements', refusal: 'Advantage+ placements must be on or off.' },
  { key: 'campaignBudget', refusal: 'The campaign budget must be on or off.' },
  { key: 'advantagePlus', refusal: 'Advantage+ sales or leads must be on or off.' },
  { key: 'dynamicCreative', refusal: 'Dynamic creative must be on or off.' },
] as const satisfies readonly { key: MetaCreateControlKey; refusal: string }[];

/** What a campaign budget cannot be combined with, as campaign-service's `CheckCampaignBudget` has it. */
const CAMPAIGN_BUDGET_CONFLICTS = [
  { key: 'spendCap', label: 'a spend cap' },
  { key: 'adSchedule', label: 'an ad schedule' },
  { key: 'frequencyCap', label: 'a frequency cap' },
] as const;

/** What holds Create for a control the page has no answer on, by where the check stands. */
const CHECK_MESSAGES: Readonly<Record<MetaCreateControlsCheck, Readonly<Record<MetaCreateControlKey, string>>>> = {
  pending: META_CREATE_CONTROL_PENDING_MESSAGES,
  unsaved: META_CREATE_CONTROL_UNSAVED_MESSAGES,
  failed: META_CREATE_CONTROL_FAILED_MESSAGES,
};

/** A typed minimum ROAS: digits, then any decimals; the rule below names one too fine. */
const MIN_ROAS_TEXT_PATTERN = /^\d+(\.\d+)?$/;

/** A typed spend cap: digits, then at most two decimals. */
const SPEND_CAP_TEXT_PATTERN = /^\d+(\.\d{1,2})?$/;

const LEVEL_SHAPE_MESSAGE = `Use ${META_BRAND_SAFETY_TIERS.map((t) => `${t.tier}_`).join(', ')} with ${META_BRAND_SAFETY_LEVELS.map((l) => l.level).join(', ')}.`;

function plainRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/** The tier of a `<TIER>_<LEVEL>` content filter level, matched ignoring case as campaign-service does, or `null` when unknown. */
function filterLevelTier(raw: string): MetaBrandSafetyTier | null {
  const value = raw.trim().toUpperCase();
  for (const { tier } of META_BRAND_SAFETY_TIERS) {
    if (META_BRAND_SAFETY_LEVELS.some(({ level }) => value === `${tier}_${level}`)) return tier;
  }
  return null;
}

/** The answer for a control that needs two capabilities: either no is a no, both yes a yes, anything else unanswered. */
function bothCapabilities(first: boolean | null | undefined, second: boolean | null | undefined): boolean | null {
  if (first === false || second === false) return false;
  return first === true && second === true ? true : null;
}

/** The #7418 capabilities of a list read, each `null` (unanswered) when the read is absent or predates it. */
export function metaCreateCapabilities(
  result: Partial<
    Pick<
      CampaignListResult,
      | 'metaPixelListEnabled'
      | 'metaInstagramAccountListEnabled'
      | 'metaAudienceEstimateEnabled'
      | 'metaSpendCapEnabled'
      | 'metaBrandSafetyEnabled'
      | 'metaAdvantageCreativeEnabled'
      | 'metaAdvantagePlacementsEnabled'
      | 'metaCampaignBudgetEnabled'
      | 'metaAdvantagePlusEnabled'
      | 'metaSpecialAdCategoriesEnabled'
      | 'metaValueBiddingEnabled'
      | 'metaCustomConversionEnabled'
      | 'metaDynamicCreativeEnabled'
      | 'metaBoostPostEnabled'
      | 'metaBoostInstagramEnabled'
      | 'metaMessageAppEnabled'
      | 'metaCallAdsEnabled'
      | 'metaPartnerAdsEnabled'
      | 'metaCostCapEnabled'
      | 'metaMorePlacementsEnabled'
      | 'metaStoryImageEnabled'
      | 'metaAssetUploadEnabled'
      | 'metaLeadFormsEnabled'
      | 'metaAdSetsEnabled'
    >
  > | null
): MetaCreateCapabilities {
  return {
    pixelList: result?.metaPixelListEnabled ?? null,
    instagramAccountList: result?.metaInstagramAccountListEnabled ?? null,
    audienceEstimate: result?.metaAudienceEstimateEnabled ?? null,
    spendCap: result?.metaSpendCapEnabled ?? null,
    brandSafety: result?.metaBrandSafetyEnabled ?? null,
    advantageCreative: result?.metaAdvantageCreativeEnabled ?? null,
    advantagePlacements: result?.metaAdvantagePlacementsEnabled ?? null,
    campaignBudget: result?.metaCampaignBudgetEnabled ?? null,
    advantagePlus: result?.metaAdvantagePlusEnabled ?? null,
    specialAdCategories: result?.metaSpecialAdCategoriesEnabled ?? null,
    valueBidding: result?.metaValueBiddingEnabled ?? null,
    customConversionId: result?.metaCustomConversionEnabled ?? null,
    dynamicCreative: result?.metaDynamicCreativeEnabled ?? null,
    boostPost: result?.metaBoostPostEnabled ?? null,
    boostInstagramMedia: result?.metaBoostInstagramEnabled ?? null,
    messageApp: result?.metaMessageAppEnabled ?? null,
    // It needs the Leads objective, offered to this caller on the lead form's own yes (`metaObjectiveChoices`).
    callPhoneNumber: bothCapabilities(result?.metaCallAdsEnabled, result?.metaLeadFormsEnabled),
    partnerPageId: result?.metaPartnerAdsEnabled ?? null,
    partnerInstagramUserId: result?.metaPartnerAdsEnabled ?? null,
    costCap: result?.metaCostCapEnabled ?? null,
    morePlacements: result?.metaMorePlacementsEnabled ?? null,
    storyImageUrl: result?.metaStoryImageEnabled ?? null,
    // A stored image also needs the deployment to take stored Meta images, as an ad's own does.
    storyImageAssetId: bothCapabilities(result?.metaStoryImageEnabled, result?.metaAssetUploadEnabled),
    adSets: result?.metaAdSetsEnabled ?? null,
  };
}

/** An empty draft: no spend cap, no content filter level, no block list, no special ad category, no custom conversion, no promoted post, no chat app, no phone number, no partner, no cost per result goal, no more placements, no Stories image, one ad set, every switch off. Sends nothing. */
export function emptyMetaCreateControlsDraft(): MetaCreateControlsDraft {
  return {
    spendCap: '',
    contentFilterLevels: {},
    excludedPublisherListIds: [],
    advantageCreative: false,
    advantagePlacements: false,
    campaignBudget: false,
    advantagePlus: false,
    specialAdCategories: [],
    valueBidding: false,
    minRoas: '',
    customConversionId: '',
    dynamicCreative: false,
    boostPost: '',
    boostInstagramMedia: '',
    messageApp: '',
    callPhoneNumber: '',
    partnerPageId: '',
    partnerInstagramUserId: '',
    costCap: '',
    morePlacements: [],
    storyImageUrl: '',
    storyImageAssetId: '',
    adSets: [],
  };
}

/** Why a spend cap cannot be sent, or `null`. */
function spendCapRefusal(value: unknown): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'The spend cap must be an amount above 0.';
  const minor = Math.round(value * 100);
  // Checked first: a number this large has no exact cents, so the cent check below would misname it.
  if (minor >= META_SPEND_CAP_MAX_MINOR_UNITS) return 'The spend cap is too large.';
  // An exact round trip, as `isWholeMultiple` in campaign-bidding.utils.ts: campaign-service refuses any finer amount.
  if (minor / 100 !== value) return "The spend cap can't be finer than a cent.";
  if (value < META_SPEND_CAP_MIN_USD) return `Meta's smallest spend cap is ${META_SPEND_CAP_MIN_USD} USD.`;
  return null;
}

/** Why a brand-safety block cannot be sent, as a refusal naming the field, or `null`. */
function brandSafetyRefusal(value: unknown): MetaConfigRefusal | null {
  const field = 'metaConfig.brandSafety';
  const block = plainRecord(value);
  if (!block) return { field, message: 'Brand safety must be an object.' };
  const unknownKey = Object.keys(block).find((key) => !(META_BRAND_SAFETY_KEYS as readonly string[]).includes(key));
  if (unknownKey !== undefined) return { field: `${field}.${unknownKey}`, message: `Send only ${META_BRAND_SAFETY_KEYS.join(' and ')}, spelled exactly.` };
  const levels = block['contentFilterLevels'];
  if (levels !== undefined && levels !== null) {
    const levelsField = `${field}.contentFilterLevels`;
    if (!Array.isArray(levels)) return { field: levelsField, message: 'Content filter levels must be a list.' };
    const tiers = new Map<MetaBrandSafetyTier, string>();
    for (const level of levels as unknown[]) {
      const tier = typeof level === 'string' ? filterLevelTier(level) : null;
      if (tier === null) return { field: levelsField, message: LEVEL_SHAPE_MESSAGE };
      const upper = (level as string).trim().toUpperCase();
      const held = tiers.get(tier);
      if (held !== undefined && held !== upper) return { field: levelsField, message: 'Pick one content filter level per placement group.' };
      tiers.set(tier, upper);
    }
  }
  const ids = block['excludedPublisherListIds'];
  if (ids !== undefined && ids !== null) {
    const idsField = `${field}.excludedPublisherListIds`;
    if (!Array.isArray(ids)) return { field: idsField, message: 'Block lists must be a list of ids.' };
    if (!(ids as unknown[]).every((id) => typeof id === 'string' && META_NUMERIC_ID_PATTERN.test(id.trim()))) {
      return { field: idsField, message: 'Each block list id must be a number.' };
    }
    if (new Set((ids as string[]).map((id) => id.trim())).size > META_MAX_EXCLUDED_PUBLISHER_LISTS) {
      return { field: idsField, message: `Exclude at most ${META_MAX_EXCLUDED_PUBLISHER_LISTS} block lists.` };
    }
  }
  return null;
}

/**
 * The first setting that keeps Meta from counting `meta` as an Advantage+ sales or leads campaign, or `null`, as
 * campaign-service's `CheckAdvantagePlus` has it: of several ad sets, none may choose a device and one needs Advantage+ audience.
 */
function advantagePlusNeed(meta: Record<string, unknown>): string | null {
  const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
  const adSets = metaAdSetViews(meta);
  const audiences = (adSets.length > 0 ? adSets : [meta]).map((adSet) => plainRecord(adSet['targeting']));
  const lists = (key: string): boolean =>
    audiences.some((targeting) => {
      const value = targeting?.[key];
      return Array.isArray(value) && value.length > 0;
    });
  const objective = text(meta['objective']).toLowerCase();
  if (objective !== 'conversions' && objective !== 'leads') return 'the Conversions or Leads objective';
  if (objective === 'leads' && ['leadFormId', 'customConversionId', 'conversionEvent'].every((key) => text(meta[key]) === '')) {
    return 'a lead form, a conversion event or a custom conversion for Leads';
  }
  if (Array.isArray(meta['specialAdCategories']) && meta['specialAdCategories'].length > 0) return 'no special ad category';
  if (meta['campaignBudget'] !== true) return 'the budget on the campaign';
  if (meta['advantagePlacements'] !== true) return 'Advantage+ placements';
  if (lists('devicePlatforms') || lists('userOs')) return 'every device and operating system, so none can be chosen';
  if (!audiences.some((targeting) => targeting?.['advantageAudience'] === true)) return 'Advantage+ audience';
  return null;
}

/**
 * Why the special ad categories cannot be sent, or `null`: not a list of the known ones, or beside targeting a campaign in a
 * category may not use, as campaign-service's `CheckSpecialAdCategoryTargeting` has it. A city is always refused: it needs a
 * radius, which no create here sends.
 */
function specialAdCategoriesRefusal(value: unknown, targeting: Record<string, unknown> | null): MetaConfigRefusal | null {
  const field = 'metaConfig.specialAdCategories';
  if (!Array.isArray(value)) return { field, message: 'Special ad categories must be a list.' };
  const known = (item: unknown): boolean => typeof item === 'string' && META_SPECIAL_AD_CATEGORIES.some((c) => c.value === item.trim().toUpperCase());
  if (!value.every(known)) return { field, message: `Special ad categories must be ${META_SPECIAL_AD_CATEGORIES.map((c) => c.value).join(', ')}.` };
  if (value.length === 0 || targeting === null) return null;
  const list = (key: string): unknown[] => {
    const items = targeting[key];
    return Array.isArray(items) ? items : [];
  };
  const other = (key: string, age: number): boolean => targeting[key] !== undefined && targeting[key] !== null && targeting[key] !== age;
  const rules: readonly [boolean, string][] = [
    [other('ageMin', META_AUDIENCE_MIN_AGE), `leave the minimum age at ${META_AUDIENCE_MIN_AGE}`],
    [other('ageMax', META_AUDIENCE_MAX_AGE), `leave the maximum age at ${META_AUDIENCE_MAX_AGE}`],
    [new Set(list('genders').map((gender) => metaConfigText(gender).toLowerCase())).size === 1, 'reach every gender'],
    [list('interests').length > 0, 'leave out interests'],
    [list('behaviors').length > 0, 'leave out behaviors'],
    [list('workPositions').length > 0, 'leave out job titles'],
    [list('cities').length > 0, 'leave out cities'],
    [targeting['advantageAudience'] === true, 'turn off Advantage+ audience'],
  ];
  const broken = rules.find(([isBroken]) => isBroken);
  return broken ? { field, message: `Meta limits who a special ad category campaign can target: ${broken[1]}.` } : null;
}

/**
 * Why value bidding cannot be sent beside the rest of `meta`, or `null`, as campaign-service has it: only conversions aims for
 * value, it counts the Purchase event (its default when none is sent) and not a custom conversion, and a manual bid is a bid per
 * link click.
 */
function valueBiddingRefusal(value: unknown, meta: Record<string, unknown>): MetaConfigRefusal | null {
  const field = 'metaConfig.valueBidding';
  const block = plainRecord(value);
  if (!block) return { field, message: 'Purchase value bidding must be an object.' };
  if (Object.keys(block).some((key) => key !== 'minRoas')) return { field, message: 'Send only minRoas, spelled exactly.' };
  const text = (key: string): string => (typeof meta[key] === 'string' ? (meta[key] as string).trim().toUpperCase() : '');
  let need: string | null = null;
  if (text('objective') !== 'CONVERSIONS') need = 'the Conversions objective';
  else if (text('customConversionId') !== '') need = 'no custom conversion';
  else if (text('conversionEvent') !== '' && text('conversionEvent') !== 'PURCHASE') need = 'the Purchase conversion event';
  else if (plainRecord(meta['bidding'])?.['strategy'] === 'manual') need = 'automatic bidding';
  if (need !== null) return { field, message: `Aiming for purchase value needs ${need}. Change that, or turn off the purchase value switch.` };
  const roas = block['minRoas'];
  if (roas === undefined || roas === null) return null;
  if (typeof roas !== 'number' || !(roas >= META_MIN_ROAS_LOWEST && roas <= META_MIN_ROAS_HIGHEST)) {
    return { field: `${field}.minRoas`, message: `The minimum ROAS must be a number from ${META_MIN_ROAS_LOWEST} to ${META_MIN_ROAS_HIGHEST}.` };
  }
  if (Math.round(roas * META_MIN_ROAS_STEPS_PER_UNIT) / META_MIN_ROAS_STEPS_PER_UNIT !== roas) {
    return { field: `${field}.minRoas`, message: 'The minimum ROAS takes at most four decimals.' };
  }
  return null;
}

/**
 * Why `raw`'s Meta create controls (`MetaCreateControlKey`) cannot be sent, or `null`. Typed runtime checks, since the
 * create route has no body validator; absent or null is "not set". In this order: a control present while this
 * deployment does not send it (never a silent drop; a switch's `false` is the default and passes), then each
 * value against campaign-service's rules, including what Advantage+ placements and the campaign budget cannot be combined with and what dynamic creative and Advantage+ need.
 */
export function metaCreateControlsRefusal(raw: unknown, enabled: Record<MetaCreateControlKey, boolean>): MetaConfigRefusal | null {
  const meta = plainRecord(raw);
  if (!meta) return null;
  for (const key of CONTROL_KEYS) {
    const value = meta[key];
    if (value === undefined || value === null || enabled[key]) continue;
    if (value === false && SWITCHES.some((control) => control.key === key)) continue;
    return { field: `metaConfig.${key}`, message: META_CREATE_CONTROL_OFF_MESSAGES[key] };
  }
  // campaign-service's own name for it. The route forwards keys it does not know, so this one would skip the rules below.
  if (meta['minRoas'] !== undefined && meta['minRoas'] !== null) {
    return { field: 'metaConfig.minRoas', message: 'Send the minimum ROAS as valueBidding.minRoas.' };
  }
  const placementKey = metaPlacementsKeyRefusal(meta['placements']);
  if (placementKey !== null) return placementKey;
  const variantKey = metaStoryImageVariantRefusal(meta['variants']);
  if (variantKey !== null) return variantKey;
  if (meta['morePlacements'] !== undefined && meta['morePlacements'] !== null) {
    const refusal = metaMorePlacementsRefusal(meta['morePlacements'], meta);
    if (refusal !== null) return refusal;
  }
  const storyRefusal = metaStoryImageRefusal(meta);
  if (storyRefusal !== null) return storyRefusal;
  if (meta['adSets'] !== undefined && meta['adSets'] !== null) {
    const refusal = metaAdSetsRefusal(meta['adSets'], meta);
    if (refusal !== null) return refusal;
  }
  if (meta['spendCap'] !== undefined && meta['spendCap'] !== null) {
    const message = spendCapRefusal(meta['spendCap']);
    if (message !== null) return { field: 'metaConfig.spendCap', message };
  }
  if (meta['brandSafety'] !== undefined && meta['brandSafety'] !== null) {
    const refusal = brandSafetyRefusal(meta['brandSafety']);
    if (refusal !== null) return refusal;
  }
  if (meta['specialAdCategories'] !== undefined && meta['specialAdCategories'] !== null) {
    const ruleFor = (adSet: Record<string, unknown>): MetaConfigRefusal | null =>
      specialAdCategoriesRefusal(meta['specialAdCategories'], plainRecord(adSet['targeting']));
    const refusal = ruleFor(meta) ?? metaAdSetsRuleRefusal(meta, ruleFor);
    if (refusal !== null) return refusal;
  }
  if (meta['boostPost'] !== undefined && meta['boostPost'] !== null) {
    const refusal = metaBoostPostRefusal(meta['boostPost'], meta);
    if (refusal !== null) return refusal;
  }
  if (meta['boostInstagramMedia'] !== undefined && meta['boostInstagramMedia'] !== null) {
    const refusal = metaBoostInstagramRefusal(meta['boostInstagramMedia'], meta);
    if (refusal !== null) return refusal;
  }
  if (meta['messageApp'] !== undefined && meta['messageApp'] !== null) {
    const refusal = metaMessageAppRefusal(meta['messageApp'], meta);
    if (refusal !== null) return refusal;
  }
  if (meta['callPhoneNumber'] !== undefined && meta['callPhoneNumber'] !== null) {
    const refusal = metaCallPhoneNumberRefusal(meta['callPhoneNumber'], meta);
    if (refusal !== null) return refusal;
  }
  const partnerRefusal = metaPartnerRefusal(meta);
  if (partnerRefusal !== null) return partnerRefusal;
  if (meta['customConversionId'] !== undefined && meta['customConversionId'] !== null) {
    const refusal = metaCustomConversionRefusal(meta['customConversionId'], meta);
    if (refusal !== null) return refusal;
  }
  if (meta['costCap'] !== undefined && meta['costCap'] !== null) {
    const refusal = metaCostCapRefusal(meta['costCap'], meta) ?? metaAdSetsRuleRefusal(meta, (adSet) => metaCostCapRefusal(meta['costCap'], adSet));
    if (refusal !== null) return refusal;
  }
  if (meta['valueBidding'] !== undefined && meta['valueBidding'] !== null) {
    const refusal = valueBiddingRefusal(meta['valueBidding'], meta);
    if (refusal !== null) return refusal;
  }
  for (const { key, refusal } of SWITCHES) {
    const value = meta[key];
    if (value !== undefined && value !== null && typeof value !== 'boolean') return { field: `metaConfig.${key}`, message: refusal };
  }
  if (meta['advantagePlacements'] === true && Object.values(plainRecord(meta['placements']) ?? {}).some((chosen) => chosen !== undefined && chosen !== null)) {
    return { field: 'metaConfig.placements', message: 'With Advantage+ placements on, Meta chooses the placements. Leave them out, or turn it off.' };
  }
  if (meta['campaignBudget'] === true) {
    const conflict = CAMPAIGN_BUDGET_CONFLICTS.find(({ key }) => meta[key] !== undefined && meta[key] !== null);
    if (conflict) {
      return {
        field: 'metaConfig.campaignBudget',
        message: `A Meta campaign budget can't be used with ${conflict.label}. Clear it, or turn the campaign budget off.`,
      };
    }
  }
  if (meta['dynamicCreative'] === true) {
    const refusal = metaDynamicCreativeRefusal(meta);
    if (refusal !== null) return refusal;
  }
  if (meta['advantagePlus'] === true) {
    const need = advantagePlusNeed(meta);
    if (need !== null)
      return {
        field: 'metaConfig.advantagePlus',
        message: `An Advantage+ sales or leads campaign needs ${need}. Change that, or turn off the Advantage+ sales or leads switch.`,
      };
  }
  return null;
}

/**
 * The #7418 fields a create forwards from a `raw` that passed {@link metaCreateControlsRefusal}: the spend cap and the cost per result goal as sent;
 * brand safety with its levels upper-cased and its ids trimmed, each de-duplicated, empty lists dropped and an empty block
 * left out; the special ad categories upper-cased and de-duplicated, and more placements each once, an empty list left out; value bidding with its minimum
 * ROAS only when it is a number; the custom conversion, the promoted post, the phone number, the partner's ids and the Stories image trimmed, a blank one left out; several ad sets as `compactMetaAdSets` has them; the chat app lower-cased; each switch only when on, since off is campaign-service's default.
 */
export function compactMetaCreateControls(raw: unknown): MetaCreateControls {
  const meta = plainRecord(raw);
  if (!meta) return {};
  const out: MetaCreateControls = {};
  if (typeof meta['spendCap'] === 'number') out.spendCap = meta['spendCap'];
  if (typeof meta['costCap'] === 'number') out.costCap = meta['costCap'];
  const block = plainRecord(meta['brandSafety']);
  if (block) {
    const brandSafety: MetaBrandSafety = {};
    const levels = Array.isArray(block['contentFilterLevels']) ? (block['contentFilterLevels'] as string[]).map((level) => level.trim().toUpperCase()) : [];
    const ids = Array.isArray(block['excludedPublisherListIds']) ? (block['excludedPublisherListIds'] as string[]).map((id) => id.trim()) : [];
    if (levels.length > 0) brandSafety.contentFilterLevels = [...new Set(levels)];
    if (ids.length > 0) brandSafety.excludedPublisherListIds = [...new Set(ids)];
    if (brandSafety.contentFilterLevels || brandSafety.excludedPublisherListIds) out.brandSafety = brandSafety;
  }
  const categories = Array.isArray(meta['specialAdCategories']) ? (meta['specialAdCategories'] as string[]).map((c) => c.trim().toUpperCase()) : [];
  if (categories.length > 0) out.specialAdCategories = [...new Set(categories)];
  const morePlacements = metaMorePlacementsToSend(meta['morePlacements']);
  if (morePlacements.length > 0) out.morePlacements = morePlacements;
  for (const key of ['storyImageUrl', 'storyImageAssetId'] as const) {
    const image = typeof meta[key] === 'string' ? (meta[key] as string).trim() : '';
    if (image !== '') out[key] = image;
  }
  const adSets = compactMetaAdSets(meta);
  if (adSets.length > 0) out.adSets = adSets;
  const valueBidding = plainRecord(meta['valueBidding']);
  if (valueBidding) out.valueBidding = typeof valueBidding['minRoas'] === 'number' ? { minRoas: valueBidding['minRoas'] } : {};
  const customConversionId = typeof meta['customConversionId'] === 'string' ? meta['customConversionId'].trim() : '';
  if (customConversionId !== '') out.customConversionId = customConversionId;
  const boostPost = typeof meta['boostPost'] === 'string' ? meta['boostPost'].trim() : '';
  if (boostPost !== '') out.boostPost = boostPost;
  const boostInstagramMedia = typeof meta['boostInstagramMedia'] === 'string' ? meta['boostInstagramMedia'].trim() : '';
  if (boostInstagramMedia !== '') out.boostInstagramMedia = boostInstagramMedia;
  const messageApp = metaMessageAppToSend(meta['messageApp']);
  if (messageApp !== null) out.messageApp = messageApp;
  const callPhoneNumber = typeof meta['callPhoneNumber'] === 'string' ? meta['callPhoneNumber'].trim() : '';
  if (callPhoneNumber !== '') out.callPhoneNumber = callPhoneNumber;
  for (const key of ['partnerPageId', 'partnerInstagramUserId'] as const) {
    const partner = typeof meta[key] === 'string' ? (meta[key] as string).trim() : '';
    if (partner !== '') out[key] = partner;
  }
  for (const { key } of SWITCHES) if (meta[key] === true) out[key] = true;
  return out;
}

/**
 * The checked controls as campaign-service takes them: each as its own field, except value bidding, an optimization goal and a
 * minimum ROAS; dynamic creative, which the create route builds from the variants (`metaDynamicCreativeFromVariants`); more placements,
 * which it turns on in `placements` (`metaPlacementsWithMore`); a Stories image, which it sets on the variants (`metaVariantsWithStoryImage`); several ad sets, whose budgets it renames; and a
 * promoted post, which also takes the `boost` format.
 */
export function metaCreateControlsToSend(controls: MetaCreateControls): Record<string, unknown> {
  const {
    valueBidding,
    dynamicCreative: _fromVariants,
    morePlacements: _inPlacements,
    storyImageUrl: _onVariants,
    storyImageAssetId: _alsoOnVariants,
    adSets,
    ...rest
  } = controls;
  return {
    ...rest,
    ...(adSets === undefined ? {} : { adSets: metaAdSetsToSend(adSets) }),
    ...(valueBidding === undefined ? {} : { optimizationGoal: 'VALUE', ...valueBidding }),
    ...(rest.boostPost === undefined && rest.boostInstagramMedia === undefined ? {} : { format: 'boost' }),
  };
}

/** Whether `raw` names Publisher Block Lists of the shared ad account, which only `global_marketing_ops` may send (#848). */
export function metaCreateControlsNameBlockLists(raw: unknown): boolean {
  const ids = plainRecord(plainRecord(raw)?.['brandSafety'])?.['excludedPublisherListIds'];
  return Array.isArray(ids) && ids.length > 0;
}

/** Value bidding with the minimum ROAS as typed: none when blank, and `NaN`, which the rule refuses, when not plain decimal text. */
function draftValueBidding(typed: string): MetaValueBidding {
  const text = typed.trim();
  if (text === '') return {};
  return { minRoas: MIN_ROAS_TEXT_PATTERN.test(text) ? Number(text) : Number.NaN };
}

/** The #7418 controls a draft asks for, before any flag: what the tab would send if every control were on. */
export function metaCreateControlsRequested(draft: MetaCreateControlsDraft): MetaCreateControls {
  const out: MetaCreateControls = {};
  const cap = draft.spendCap.trim();
  // Plain decimal text only: `Number` would read `0x100` as 256 or `1e3` as 1000, a cap the operator never typed.
  if (cap !== '') out.spendCap = SPEND_CAP_TEXT_PATTERN.test(cap) ? Number(cap) : Number.NaN;
  const levels = META_BRAND_SAFETY_TIERS.flatMap(({ tier }) => {
    const level: MetaBrandSafetyLevel | undefined = draft.contentFilterLevels[tier];
    return level === undefined ? [] : [`${tier}_${level}`];
  });
  if (levels.length > 0 || draft.excludedPublisherListIds.length > 0) {
    out.brandSafety = {
      ...(levels.length > 0 ? { contentFilterLevels: levels } : {}),
      ...(draft.excludedPublisherListIds.length > 0 ? { excludedPublisherListIds: [...draft.excludedPublisherListIds] } : {}),
    };
  }
  if (draft.specialAdCategories.length > 0) out.specialAdCategories = [...draft.specialAdCategories];
  if (draft.valueBidding) out.valueBidding = draftValueBidding(draft.minRoas);
  if (draft.customConversionId.trim() !== '') out.customConversionId = draft.customConversionId.trim();
  if (draft.boostPost.trim() !== '') out.boostPost = draft.boostPost.trim();
  if (draft.boostInstagramMedia.trim() !== '') out.boostInstagramMedia = draft.boostInstagramMedia.trim();
  if (draft.messageApp !== '') out.messageApp = draft.messageApp;
  if (draft.callPhoneNumber.trim() !== '') out.callPhoneNumber = draft.callPhoneNumber.trim();
  if (draft.partnerPageId.trim() !== '') out.partnerPageId = draft.partnerPageId.trim();
  if (draft.partnerInstagramUserId.trim() !== '') out.partnerInstagramUserId = draft.partnerInstagramUserId.trim();
  const costCap = metaCostCapFromText(draft.costCap);
  if (costCap !== undefined) out.costCap = costCap;
  // A pick the list no longer knows is kept, so the rule refuses it rather than dropping it.
  if (draft.morePlacements.length > 0) out.morePlacements = [...draft.morePlacements] as MetaMorePlacement[];
  if (draft.storyImageUrl.trim() !== '') out.storyImageUrl = draft.storyImageUrl.trim();
  if (draft.storyImageAssetId !== '') out.storyImageAssetId = draft.storyImageAssetId;
  const adSets = metaAdSetsRequested(draft.adSets, draft.campaignBudget);
  if (adSets !== undefined) out.adSets = adSets;
  for (const { key } of SWITCHES) if (draft[key]) out[key] = true;
  return out;
}

/** The #7418 fields a create carries from the draft: each only on its explicit yes. Anything else holds Create ({@link metaCreateControlsDraftRefusal}). */
export function metaCreateControlsForCreate(draft: MetaCreateControlsDraft, enabled: MetaCreateControlsEnabled): MetaCreateControls {
  const requested = metaCreateControlsRequested(draft);
  const out: MetaCreateControls = {};
  if (requested.spendCap !== undefined && enabled.spendCap === true) out.spendCap = requested.spendCap;
  if (requested.brandSafety !== undefined && enabled.brandSafety === true) out.brandSafety = requested.brandSafety;
  if (requested.specialAdCategories !== undefined && enabled.specialAdCategories === true) out.specialAdCategories = requested.specialAdCategories;
  if (requested.valueBidding !== undefined && enabled.valueBidding === true) out.valueBidding = requested.valueBidding;
  if (requested.customConversionId !== undefined && enabled.customConversionId === true) out.customConversionId = requested.customConversionId;
  if (requested.boostPost !== undefined && enabled.boostPost === true) out.boostPost = requested.boostPost;
  if (requested.boostInstagramMedia !== undefined && enabled.boostInstagramMedia === true) out.boostInstagramMedia = requested.boostInstagramMedia;
  if (requested.messageApp !== undefined && enabled.messageApp === true) out.messageApp = requested.messageApp;
  if (requested.callPhoneNumber !== undefined && enabled.callPhoneNumber === true) out.callPhoneNumber = requested.callPhoneNumber;
  if (requested.partnerPageId !== undefined && enabled.partnerPageId === true) out.partnerPageId = requested.partnerPageId;
  if (requested.partnerInstagramUserId !== undefined && enabled.partnerInstagramUserId === true) {
    out.partnerInstagramUserId = requested.partnerInstagramUserId;
  }
  if (requested.costCap !== undefined && enabled.costCap === true) out.costCap = requested.costCap;
  if (requested.morePlacements !== undefined && enabled.morePlacements === true) out.morePlacements = requested.morePlacements;
  if (requested.storyImageUrl !== undefined && enabled.storyImageUrl === true) out.storyImageUrl = requested.storyImageUrl;
  if (requested.storyImageAssetId !== undefined && enabled.storyImageAssetId === true) out.storyImageAssetId = requested.storyImageAssetId;
  if (requested.adSets !== undefined && enabled.adSets === true) out.adSets = requested.adSets;
  for (const { key } of SWITCHES) if (requested[key] === true && enabled[key] === true) out[key] = true;
  return out;
}

/** Whether the draft holds a control the page has no answer on yet: the only case a capability Retry can change. */
export function metaCreateControlsUnanswered(draft: MetaCreateControlsDraft, enabled: MetaCreateControlsEnabled): boolean {
  const requested = metaCreateControlsRequested(draft);
  return CONTROL_KEYS.some((key) => {
    return requested[key] !== undefined && enabled[key] === null;
  });
}

/**
 * Why the draft's Meta create controls (`MetaCreateControlKey`) hold Create, or `null`: one the page is still checking, one this
 * deployment answered no to (never dropped; clear it), else the create route's own rules ({@link metaCreateControlsRefusal}).
 * `rest` is what else the same create carries that those rules read.
 */
export function metaCreateControlsDraftRefusal(
  draft: MetaCreateControlsDraft,
  enabled: MetaCreateControlsEnabled,
  check: MetaCreateControlsCheck = 'pending',
  rest: MetaCreateControlsContext = {}
): string | null {
  const requested = metaCreateControlsRequested(draft);
  const unanswered = CONTROL_KEYS.find((key) => {
    return requested[key] !== undefined && enabled[key] === null;
  });
  if (unanswered !== undefined) return CHECK_MESSAGES[check][unanswered];
  const flags = {
    spendCap: enabled.spendCap === true,
    brandSafety: enabled.brandSafety === true,
    advantageCreative: enabled.advantageCreative === true,
    advantagePlacements: enabled.advantagePlacements === true,
    campaignBudget: enabled.campaignBudget === true,
    advantagePlus: enabled.advantagePlus === true,
    specialAdCategories: enabled.specialAdCategories === true,
    valueBidding: enabled.valueBidding === true,
    customConversionId: enabled.customConversionId === true,
    dynamicCreative: enabled.dynamicCreative === true,
    boostPost: enabled.boostPost === true,
    boostInstagramMedia: enabled.boostInstagramMedia === true,
    messageApp: enabled.messageApp === true,
    callPhoneNumber: enabled.callPhoneNumber === true,
    partnerPageId: enabled.partnerPageId === true,
    partnerInstagramUserId: enabled.partnerInstagramUserId === true,
    costCap: enabled.costCap === true,
    morePlacements: enabled.morePlacements === true,
    storyImageUrl: enabled.storyImageUrl === true,
    storyImageAssetId: enabled.storyImageAssetId === true,
    adSets: enabled.adSets === true,
  };
  return metaCreateControlsRefusal(metaWithAdSets({ ...rest, ...requested }), flags)?.message ?? null;
}

/**
 * Whether the tab shows each #7418 control: on its explicit yes, or while the draft still holds a value for it, so it can be cleared.
 * An existing Instagram post also needs the campaign's Instagram account ID, so it waits for that field too (`instagramAccountShown`).
 */
export function metaCreateControlsShown(
  draft: MetaCreateControlsDraft,
  enabled: MetaCreateControlsEnabled,
  instagramAccountShown = true
): Record<MetaCreateControlKey, boolean> {
  const requested = metaCreateControlsRequested(draft);
  return {
    spendCap: enabled.spendCap === true || requested.spendCap !== undefined,
    brandSafety: enabled.brandSafety === true || requested.brandSafety !== undefined,
    advantageCreative: enabled.advantageCreative === true || requested.advantageCreative === true,
    advantagePlacements: enabled.advantagePlacements === true || requested.advantagePlacements === true,
    campaignBudget: enabled.campaignBudget === true || requested.campaignBudget === true,
    advantagePlus: enabled.advantagePlus === true || requested.advantagePlus === true,
    specialAdCategories: enabled.specialAdCategories === true || requested.specialAdCategories !== undefined,
    valueBidding: enabled.valueBidding === true || requested.valueBidding !== undefined,
    customConversionId: enabled.customConversionId === true || requested.customConversionId !== undefined,
    dynamicCreative: enabled.dynamicCreative === true || requested.dynamicCreative === true,
    boostPost: enabled.boostPost === true || requested.boostPost !== undefined,
    boostInstagramMedia: (enabled.boostInstagramMedia === true && instagramAccountShown) || requested.boostInstagramMedia !== undefined,
    messageApp: enabled.messageApp === true || requested.messageApp !== undefined,
    callPhoneNumber: enabled.callPhoneNumber === true || requested.callPhoneNumber !== undefined,
    partnerPageId: enabled.partnerPageId === true || requested.partnerPageId !== undefined,
    partnerInstagramUserId: enabled.partnerInstagramUserId === true || requested.partnerInstagramUserId !== undefined,
    costCap: enabled.costCap === true || requested.costCap !== undefined,
    morePlacements: enabled.morePlacements === true || requested.morePlacements !== undefined,
    storyImageUrl: enabled.storyImageUrl === true || requested.storyImageUrl !== undefined,
    storyImageAssetId: enabled.storyImageAssetId === true || requested.storyImageAssetId !== undefined,
    adSets: enabled.adSets === true || requested.adSets !== undefined,
  };
}

/**
 * campaign-service's block list read (`GET /projects/{project_id}/meta-ads/publisher-block-lists`), camel-cased, or `null`
 * when unreadable (no `block_lists` array). A row with a non-numeric id is dropped, a repeated id offered once, and
 * upstream order (by name) kept.
 */
export function metaPublisherBlockListsFromPayload(payload: unknown): MetaPublisherBlockListsResult | null {
  const body = plainRecord(payload);
  if (!body || !Array.isArray(body['block_lists'])) return null;
  const seen = new Set<string>();
  const blockLists: MetaPublisherBlockListOption[] = [];
  for (const row of body['block_lists'] as unknown[]) {
    const list = plainRecord(row);
    const id = list?.['id'];
    if (!list || typeof id !== 'string' || !META_NUMERIC_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    blockLists.push({ id, name: typeof list['name'] === 'string' ? list['name'] : '' });
  }
  return { accountId: typeof body['account_id'] === 'string' ? body['account_id'] : '', blockLists, blockListCount: blockLists.length };
}

/** Why the block lists cannot be offered for a failed read with this HTTP status: the 403 without `global_marketing_ops`, or any other failure. */
export function metaPublisherBlockListPickerReason(status: number): string {
  return status === 403 ? META_PUBLISHER_BLOCK_LISTS_REASONS.restricted : META_PUBLISHER_BLOCK_LISTS_REASONS.failed;
}

/**
 * What the block list picker shows: a multi-select over the listed block lists (each `name (id)`, or the id alone),
 * keeping every held id the list lacks as its own option so it stays visible and can be removed; otherwise why not. A
 * failed or empty read still shows the held ids, so they can be cleared.
 */
export function metaPublisherBlockListPickerView(state: MetaPublisherBlockListPickerState, heldIds: readonly string[]): MetaPublisherBlockListPickerView {
  if (state.status === 'loading' || state.status === 'idle') return { mode: 'loading', choices: [], note: null };
  const listed = state.status === 'loaded' ? state.blockLists : [];
  const choices = listed.map((list) => {
    const name = list.name.trim();
    return { value: list.id, label: name === '' || name === list.id ? list.id : `${name} (${list.id})` };
  });
  for (const id of heldIds) {
    if (!listed.some((list) => list.id === id)) choices.push({ value: id, label: `Block list ${id} (not listed)` });
  }
  let note = state.reason;
  if (state.status === 'loaded') note = listed.length === 0 ? META_PUBLISHER_BLOCK_LISTS_REASONS.empty : null;
  return { mode: choices.length > 0 ? 'select' : 'note', choices, note };
}
