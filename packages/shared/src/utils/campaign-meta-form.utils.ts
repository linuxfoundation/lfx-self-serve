// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  META_WEBSITE_LEADS_PIXEL_ID_PATTERN,
  META_DEFAULT_PLACEMENTS,
  META_DSA_NAME_MAX_LENGTH,
  META_DSA_TERRITORIES,
  META_INELIGIBLE_COUNTRIES,
  META_NUMERIC_ID_PATTERN,
  META_SELECTABLE_PLACEMENTS,
  normalizeGeoTargets,
} from '../constants/campaign.constants';
import type {
  CampaignBiddingCapabilityBlock,
  CampaignBriefOutput,
  MetaBriefSeed,
  MetaBudgetFlight,
  MetaCampaignCreateRequest,
  MetaCreateRefusalInput,
  MetaInstagramDsaBlockInput,
  MetaInstagramDsaInput,
  MetaObjective,
  MetaPlacement,
} from '../interfaces/campaign.interface';
import { campaignFlightDays, dailyBudgetFromTotal } from './campaign.utils';

/**
 * The Meta create form's rules on the Implement tab (#5980, approach 4): geo, placements, pixel, and the
 * Instagram account and EU DSA disclosures. Pure, so their full input matrix is tested here; the
 * component reads them through its signals and keeps only wiring tests.
 */

/** Whether Meta will not target `code`. Matched after trim and upper-casing, as the chip input receives it raw. */
export function metaGeoIsIneligible(code: string): boolean {
  return META_INELIGIBLE_COUNTRIES.has(code.trim().toUpperCase());
}

/**
 * `codes` normalised through the shared `normalizeGeoTargets` (shape, ISO assignment, de-dupe) minus the
 * countries Meta will not target. The same rule on every write, so a chip the operator sees is a chip the
 * request buys.
 */
export function metaAcceptedGeos(codes: readonly string[]): string[] {
  return normalizeGeoTargets(codes).filter((c) => !META_INELIGIBLE_COUNTRIES.has(c));
}

/**
 * The geo list a Meta create actually sends: the eligible chips, or else the eligible `countryCode`.
 * The `countryCode` fallback is dropped when the create sends region or city picks
 * (`hasSentLocations`, #5904): those are then the whole targeting, and the fallback country would
 * both target a country nobody picked and overlap a location inside it, which campaign-service
 * refuses. Empty with no locations means nothing usable was supplied; Create blocks on it rather
 * than letting the server pick a country (it would pick `US`).
 */
export function metaEffectiveGeoTargets(chips: readonly string[], countryCode: string, hasSentLocations = false): string[] {
  const eligibleChips = metaAcceptedGeos(chips);
  if (eligibleChips.length > 0 || hasSentLocations) return eligibleChips;
  return metaAcceptedGeos([countryCode]);
}

/**
 * The targeted countries that make Meta require the EU DSA disclosures, in request order: the geo
 * targets, then the countries of the sent region and city picks (#5904), de-duplicated.
 */
export function metaDsaCountries(geos: readonly string[], locationCountries: readonly string[] = []): string[] {
  return [...new Set([...geos, ...locationCountries])].filter((c) => META_DSA_TERRITORIES.has(c));
}

/** Whether `key` is one the operator may toggle; `messengerInbox` is not, as campaign-service rejects it. */
export function metaPlacementIsSelectable(key: keyof MetaPlacement): boolean {
  return META_SELECTABLE_PLACEMENTS.includes(key);
}

/**
 * Whether at least one SELECTABLE placement is on. Mirrors campaign-service's `buildPlacementTargeting`,
 * which refuses an empty `publisher_platforms`; `messengerInbox` cannot contribute one, so it does not count.
 */
export function metaHasPlacement(placements: MetaPlacement): boolean {
  return META_SELECTABLE_PLACEMENTS.some((key) => placements[key]);
}

/**
 * The placements the form's rules read: the ones ticked, or the defaults while Meta chooses (Advantage+ placements, #7972).
 * That is how campaign-service judges such a create, and it leaves {@link metaPlacementOverrides} nothing to send beside it.
 */
export function metaPlacementsInForce(placements: MetaPlacement, metaChooses: boolean): MetaPlacement {
  return metaChooses ? { ...META_DEFAULT_PLACEMENTS } : placements;
}

/** Whether the ad set runs on Instagram: Feed, Stories or Reels, the placements campaign-service maps there (`meta.UsesInstagram`). */
export function metaUsesInstagram(placements: MetaPlacement): boolean {
  return placements.instagramFeed || placements.stories || placements.reels;
}

/**
 * The placement entries that differ from `META_DEFAULT_PLACEMENTS`: campaign-service merges the overrides
 * over the same defaults, so that is all the payload needs. `messengerInbox` is `false` in the defaults and
 * never set, so it never appears.
 */
export function metaPlacementOverrides(placements: MetaPlacement): Partial<MetaPlacement> {
  const overrides: Partial<MetaPlacement> = {};
  for (const key of Object.keys(placements) as (keyof MetaPlacement)[]) {
    if (placements[key] !== META_DEFAULT_PLACEMENTS[key]) overrides[key] = placements[key];
  }
  return overrides;
}

/** Whether the pixel applies: under `conversions`, unless a custom conversion takes its place (#7979), and for a website leads campaign (#8095). */
export function metaRequiresPixel(objective: MetaObjective, customConversion = false, websiteLeads = false): boolean {
  return websiteLeads || (objective === 'conversions' && !customConversion);
}

/**
 * Whether the pixel id is acceptable for `objective`: always when none is required (a stale value is not
 * sent), else non-empty and numeric after trimming, the two checks campaign-service's `buildPromotedObject`
 * applies before any mutating call. A website leads campaign's has at most 20 digits too (`CheckWebsiteLeads`).
 */
export function metaPixelValid(objective: MetaObjective, pixelId: string, customConversion = false, websiteLeads = false): boolean {
  if (!metaRequiresPixel(objective, customConversion, websiteLeads)) return true;
  const trimmed = pixelId.trim();
  return (websiteLeads ? META_WEBSITE_LEADS_PIXEL_ID_PATTERN : META_NUMERIC_ID_PATTERN).test(trimmed);
}

/**
 * The `pixelId` key a create carries: only where {@link metaRequiresPixel}, trimmed as upstream trims. Under any other
 * objective the promoted object is a page id or nothing, so a stale id left in the box is not sent.
 */
export function metaPixelField(
  objective: MetaObjective,
  pixelId: string,
  customConversion = false,
  websiteLeads = false
): Pick<MetaCampaignCreateRequest, 'pixelId'> {
  return metaRequiresPixel(objective, customConversion, websiteLeads) ? { pixelId: pixelId.trim() } : {};
}

/**
 * Why the Instagram account id cannot be sent, or `null`. Required only when the capability is on AND an
 * Instagram placement is on (Meta creates the ad without it but will not publish it); numeric after
 * trimming, as campaign-service's `numericIDRE` requires. `metaChooses` is Advantage+ placements (#7972), whose way out is
 * that switch: the placements themselves cannot be unticked then.
 */
export function metaInstagramUserIdError(available: boolean, usesInstagram: boolean, instagramUserId: string, metaChooses = false): string | null {
  if (!available || !usesInstagram) return null;
  const id = instagramUserId.trim();
  if (id === '' && metaChooses) return 'An Instagram account ID is required while Meta chooses the placements. Enter it, or turn off Advantage+ placements.';
  if (id === '') return 'An Instagram account ID is required for the Instagram placements. Enter it, or turn off every Instagram placement.';
  if (!META_NUMERIC_ID_PATTERN.test(id)) return 'The Instagram account ID must be numeric.';
  return null;
}

/**
 * Why one EU DSA disclosure cannot be sent, or `null` while the capability is off. Mirrors campaign-service's
 * `CheckPublishIdentity`: at most `META_DSA_NAME_MAX_LENGTH` code points (Go counts runes, so no native
 * `maxlength`), no C0/C1 control, line/paragraph separator or bidi control, and present whenever the other
 * one is OR an EU/EEA country is targeted. Both values are trimmed first, as upstream trims.
 */
export function metaDsaFieldError(available: boolean, value: string, other: string, dsaCountries: readonly string[]): string | null {
  if (!available) return null;
  const trimmed = value.trim();
  if ([...trimmed].length > META_DSA_NAME_MAX_LENGTH) return `Enter at most ${META_DSA_NAME_MAX_LENGTH} characters.`;
  // eslint-disable-next-line no-control-regex -- matching control characters is the point.
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(trimmed))
    return 'Enter the name on one line, without tabs, line breaks or invisible formatting characters.';
  if (trimmed !== '') return null;
  if (dsaCountries.length > 0) return `Required when targeting the EU/EEA (${dsaCountries.join(', ')}).`;
  if (other.trim() !== '') return 'Enter both the beneficiary and the payor, or neither.';
  return null;
}

/**
 * The three keys a create adds to `metaConfig`, or none while the capability is off. The Instagram id only
 * for an Instagram placement; the disclosures only as a pair (Create has already blocked a one-sided state).
 */
export function metaInstagramDsaFields(
  available: boolean,
  usesInstagram: boolean,
  input: MetaInstagramDsaInput
): Pick<MetaCampaignCreateRequest, 'instagramUserId' | 'dsaBeneficiary' | 'dsaPayor'> {
  if (!available) return {};
  const instagramUserId = input.instagramUserId.trim();
  const dsaBeneficiary = input.dsaBeneficiary.trim();
  const dsaPayor = input.dsaPayor.trim();
  return {
    ...(usesInstagram && instagramUserId !== '' ? { instagramUserId } : {}),
    ...(dsaBeneficiary !== '' && dsaPayor !== '' ? { dsaBeneficiary, dsaPayor } : {}),
  };
}

/**
 * Why Create is held for an Instagram account id or EU DSA disclosure the draft holds but this deployment has
 * not confirmed it sends, or `null` (#6986): {@link metaInstagramDsaFields} sends none of them until an
 * explicit yes, so a restored value would otherwise be dropped and Meta would create an ad it will not publish
 * for Instagram placements or EU geos. The Instagram id counts only with an Instagram placement on, as it is
 * sent only then. An explicit no (`unsupported`) offers Clear, since the fields are hidden; while the answer
 * is out or failed, Create waits or offers Retry.
 */
export function metaInstagramDsaBlock(input: MetaInstagramDsaBlockInput): CampaignBiddingCapabilityBlock | null {
  if (input.enabled === true) return null;
  const { instagramUserId, dsaBeneficiary, dsaPayor } = input.draft;
  const instagram = input.usesInstagram && instagramUserId.trim() !== '';
  const dsa = dsaBeneficiary.trim() !== '' || dsaPayor.trim() !== '';
  if (!instagram && !dsa) return null;
  const labels = [instagram ? 'Instagram account' : null, dsa ? 'EU DSA disclosures' : null].filter((label) => label !== null).join(' and ');
  const [object, subject] = dsa ? ['them', 'they are'] : ['it', 'it is'];
  if (input.enabled === false) {
    return { kind: 'unsupported', message: `This deployment cannot send the Meta ${labels} on this brief. Clear ${object} to create the campaign.` };
  }
  if (input.createCapabilityRead === 'pending') {
    return { kind: 'pending', message: `Checking whether the Meta ${labels} can be sent. Create waits so ${subject} not dropped.` };
  }
  if (!input.briefId) {
    return { kind: 'unsaved', message: `The Meta ${labels} can't be checked until this brief is saved. Save the brief.` };
  }
  return { kind: 'failed', message: `Could not confirm that the Meta ${labels} can be sent, so Create waits rather than dropping ${object}. Retry the check.` };
}

/**
 * Whether the restored `objective` is one the picker no longer offers (today only `leads` without lead
 * forms). The tab renders it as a disabled option so the screen and the payload agree.
 */
export function metaObjectiveIsUnavailable(options: readonly MetaObjective[], objective: MetaObjective): boolean {
  return !options.includes(objective);
}

/**
 * What a brief seeds the Meta section with, or `null` when it carries no Meta copy. The AI's
 * `structuredCopy.meta_ads` (snake_case, untyped JSON) wins over the typed `metaCopy`; geos go through
 * {@link metaAcceptedGeos}, so a chip the operator sees is a chip the request buys.
 */
export function metaBriefSeed(brief: Pick<CampaignBriefOutput, 'structuredCopy' | 'metaCopy'>): MetaBriefSeed | null {
  const metaCopy = brief.structuredCopy?.['meta_ads'] as Record<string, unknown> | undefined;
  if (metaCopy) {
    const rawVariants = metaCopy['variants'];
    const variants = Array.isArray(rawVariants) ? (rawVariants as { primary_text?: string; headline?: string; description?: string }[]) : [];
    const rawGeos = metaCopy['recommended_geos'];
    return {
      variants: variants.map((v) => ({ primaryText: v.primary_text ?? '', headline: v.headline ?? '', description: v.description })),
      geoTargets: metaAcceptedGeos(Array.isArray(rawGeos) ? (rawGeos as string[]) : []),
    };
  }
  if (brief.metaCopy) return { variants: brief.metaCopy.variants, geoTargets: metaAcceptedGeos(brief.metaCopy.recommendedGeos) };
  return null;
}

/**
 * What the Meta budget comes to over the flight on screen (#6879), or `null` while the budget or either date cannot be
 * counted. A daily budget runs every day of the flight, start and end days included; a lifetime budget is the total.
 */
export function metaBudgetFlight(budgetUsd: unknown, lifetime: boolean, startDate: string, endDate: string): MetaBudgetFlight | null {
  const days = campaignFlightDays(startDate, endDate);
  if (days === null || typeof budgetUsd !== 'number' || !Number.isFinite(budgetUsd) || budgetUsd <= 0) return null;
  if (!lifetime) return { days, total: Math.round(budgetUsd * days * 100) / 100, perDay: budgetUsd };
  const perDay = dailyBudgetFromTotal(budgetUsd, days);
  return perDay === null ? null : { days, total: budgetUsd, perDay };
}

/**
 * Why a Meta create is refused before the per-platform form checks, or `null`: the budget, then no
 * location at all, neither a usable country nor a sent region or city pick (which would let the
 * server default to `US`). Split from {@link metaCreateRefusal} because `createBlockedReason` checks
 * Reddit's budget and geo between the two.
 */
export function metaBasicsRefusal(budgetUsd: number, effectiveGeoTargets: readonly string[], hasSentLocations = false): string | null {
  if (budgetUsd < 1) return 'Meta Ads: set a budget of at least $1.';
  if (effectiveGeoTargets.length === 0 && !hasSentLocations) return 'Meta Ads: add a location, or a country code.';
  return null;
}

/** Why the Meta form refuses Create, or `null`. The first failing check wins, in this order. */
export function metaCreateRefusal(input: MetaCreateRefusalInput): string | null {
  // A carousel chosen but no longer offered is held, never sent as single ads instead (#6331).
  if (input.carouselUnavailable) return 'Meta Ads: carousel ads are not available right now. Choose single image ads as the ad format.';
  if (input.carousel) {
    // A carousel's cards take the variants' place: already a whole message.
    if (input.carousel.refusal !== null) return input.carousel.refusal;
  } else if (input.boostPost) {
    // A promoted post (#7981, #7988) needs neither copy nor a video.
  } else if (!input.dynamicCreative && !input.variants.some((v) => v.primaryText.trim() && v.headline.trim())) {
    return 'Meta Ads: give at least one ad both primary text and a headline.';
  } else if (input.video) {
    // The variants' videos (#6332): already a whole message (`metaVideoCreateRefusal`).
    return input.video;
  } else if (input.variantImage) {
    // Their own images (#8097): a whole message too (`metaVariantImageRefusal`).
    return input.variantImage;
  }
  // Dynamic creative (#7980) and an Instagram chat (#7982) ask for an image below, which would hide the notice saying why the
  // chosen one is not sent.
  if ((input.dynamicCreative || input.instagramChat) && input.imageHeld) return 'Meta Ads: resolve the image notice.';
  if (!input.hasPlacement) return 'Meta Ads: choose at least one placement.';
  // The create controls come before the fields an objective asks for: one can need another objective, which would make the
  // pixel or lead form asked for below one it cannot have (#7982).
  if (input.createControlsError) return `Meta Ads: ${input.createControlsError}`;
  if (!input.pixelValid) return 'Meta Ads: fix the pixel.';
  if (input.instagramDsaInvalid) return 'Meta Ads: fix the Instagram account or the EU disclosure fields.';
  const message =
    input.instagramDsaBlock ??
    input.audienceTargetingBlock ??
    input.audienceTargetingError ??
    input.detailedTargetingBlock ??
    input.detailedTargetingError ??
    input.deliveryBlock ??
    input.deliveryError ??
    input.deviceOsBlock ??
    input.deviceOsError ??
    input.adOptionsBlock ??
    input.adOptionsError ??
    input.leadFormError ??
    null;
  return message === null ? null : `Meta Ads: ${message}`;
}
