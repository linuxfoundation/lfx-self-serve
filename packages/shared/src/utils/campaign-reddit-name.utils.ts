// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_FUNNEL_STAGE_NAME_TOKENS,
  CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY,
  CAMPAIGN_PLATFORM_NAME_REGION_GLOBAL,
  CAMPAIGN_TACTIC_NAME_TOKENS,
  REDDIT_CAMPAIGN_NAME_MAX_LENGTH,
  REDDIT_OBJECTIVE_LABELS,
} from '../constants/campaign.constants';
import type { RedditCreatePreview, RedditCreatePreviewInput } from '../interfaces/campaign.interface';
import { googleAdsToUpperCode } from './campaign-google-assets.utils';
import { goTrimSpace } from './campaign-linkedin.utils';
import { redditSubCountryGeoCountry } from './campaign-reddit-subcountry-geo.utils';
import { redditUtmParams, redditUtmUrl } from './campaign-reddit-utm.utils';

/**
 * The Reddit campaign name campaign-service composes (#7303): `buildRedditCampaignName`, `redditTargetingSegment` and the
 * region choice in `CreateCampaign` (`internal/platform/reddit/client.go`), with `nameregion.OfCodes` and the name tokens
 * of `internal/domain/model/campaign.go`. Kept to those rules exactly, so the Implement tab previews the name Reddit gets.
 */

/** `replacePipes`: a `|` becomes `-`, so a value cannot add a segment to the name. */
function replacePipes(text: string): string {
  return text.replace(/\|/g, '-');
}

/** A code as campaign-service reads it: trimmed and upper-cased. */
function countryCode(code: string): string {
  return googleAdsToUpperCode(goTrimSpace(code));
}

/**
 * `nameregion.OfCodes`: the region of the first code {@link CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY} lists, passing over
 * any it does not; `Global` when none is listed.
 */
export function campaignPlatformNameRegion(codes: readonly string[]): string {
  for (const code of codes) {
    const key = countryCode(code);
    if (Object.hasOwn(CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY, key)) return CAMPAIGN_PLATFORM_NAME_REGION_BY_COUNTRY[key];
  }
  return CAMPAIGN_PLATFORM_NAME_REGION_GLOBAL;
}

/**
 * The Region segment of a Reddit name: from the countries sent, blanks skipped; with none, from the country of the first
 * region, city or DMA sent; with neither, from the `US` campaign-service then targets.
 */
export function redditCampaignNameRegion(geoTargets: readonly string[], subCountryGeoTargets: readonly string[]): string {
  const geos = geoTargets.map(countryCode).filter((code) => code !== '');
  if (geos.length > 0) return campaignPlatformNameRegion(geos);
  const locations = subCountryGeoTargets.map(countryCode).filter((id) => id !== '');
  if (locations.length === 0) return campaignPlatformNameRegion(['US']);
  const first = redditSubCountryGeoCountry(locations[0]);
  return campaignPlatformNameRegion(first === null ? [] : [first]);
}

/** `model.SlotNameToken`: `''` on slot 1 (and below), `#<n>` from slot 2 on. */
export function campaignSlotNameToken(slotVersion: number | undefined): string {
  return slotVersion !== undefined && Number.isInteger(slotVersion) && slotVersion > 1 ? `#${slotVersion}` : '';
}

/**
 * `buildRedditCampaignName`: `Events | <event> | <region> | <objective> | Intent[ <tactic>][ #<n>] | Social | <project> |
 * <funnel>`. The event and project are trimmed (as the create trims them) and pipe-stripped; an objective with no label
 * reads `Conversions`; the funnel is the stage's token, `ToFU` without one.
 */
export function redditCampaignName(input: RedditCreatePreviewInput): string {
  const event = replacePipes(goTrimSpace(input.eventName));
  const objective = input.objective === '' ? 'conversions' : input.objective;
  const objectiveLabel = Object.hasOwn(REDDIT_OBJECTIVE_LABELS, objective)
    ? REDDIT_OBJECTIVE_LABELS[objective as keyof typeof REDDIT_OBJECTIVE_LABELS]
    : 'Conversions';
  const project = replacePipes(goTrimSpace(input.project));
  const stage = input.funnelStage === undefined ? '' : (CAMPAIGN_FUNNEL_STAGE_NAME_TOKENS[input.funnelStage] ?? '');
  const funnel = goTrimSpace(replacePipes(stage)) || 'ToFU';
  const tactic = input.tactic === undefined ? '' : (CAMPAIGN_TACTIC_NAME_TOKENS[input.tactic] ?? '');
  const targeting = [
    'Intent',
    ...[tactic, campaignSlotNameToken(input.slotVersion)].map((part) => goTrimSpace(replacePipes(part))).filter((part) => part !== ''),
  ].join(' ');
  const region = redditCampaignNameRegion(input.geoTargets, input.subCountryGeoTargets);
  return `Events | ${event} | ${region} | ${objectiveLabel} | ${targeting} | Social | ${project} | ${funnel}`;
}

/**
 * The Reddit preview (#7303): the campaign name, whether campaign-service would refuse it as longer than
 * {@link REDDIT_CAMPAIGN_NAME_MAX_LENGTH} characters, and one final URL per ad (variant 1 alone when none is sent).
 */
export function redditCreatePreview(input: RedditCreatePreviewInput): RedditCreatePreview {
  const campaignName = redditCampaignName(input);
  const ads = input.adPerVariant ? Math.max(1, Math.floor(input.variantCount)) : 1;
  const hsToken = goTrimSpace(input.hsToken);
  // No registration URL, no final URL: the builder would print the bare query string, and the create is held anyway.
  const finalUrls = Array.from({ length: goTrimSpace(input.registrationUrl) === '' ? 0 : ads }, (_, i) =>
    redditUtmUrl(input.registrationUrl, redditUtmParams({ eventName: input.eventName, eventSlug: input.eventSlug, hsToken }, i), hsToken)
  );
  return { campaignName, campaignNameTooLong: [...campaignName].length > REDDIT_CAMPAIGN_NAME_MAX_LENGTH, finalUrls };
}
