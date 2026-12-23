// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CAMPAIGN_NAME_REGION_BY_COUNTRY,
  GOOGLE_CAMPAIGN_NAME_TOKENS,
  GOOGLE_CAMPAIGN_TARGETING_DEFAULT,
  GOOGLE_CAMPAIGN_TARGETING_LABELS,
  GOOGLE_CAMPAIGN_TARGETINGS,
} from '../constants/campaign.constants';
import { GoogleCampaignChannel, GoogleCampaignTargeting } from '../interfaces/campaign.interface';
import { googleDemandGenAdGroupName, googleDemandGenSingleAdGroupName } from './campaign-google-demand-gen-ad-groups.utils';
import { campaignEventStartDate } from './campaign.utils';

/** A request body is untrusted, so anything but a string reads as empty rather than throwing. */
function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The region segment for an event's country (#6508): `EMEA` for `ES`, `Global` for one not listed. */
export function campaignNameRegion(countryCode: unknown): string {
  return CAMPAIGN_NAME_REGION_BY_COUNTRY[text(countryCode).trim().toUpperCase()] ?? 'Global';
}

/**
 * The foundation segment (#6508): `CNCF` for a KubeCon, CloudNativeCon or CNCF event, and `LF Events`
 * for every other event, such as Open Source Summit. Read from the event name alone, the one input the
 * preview and the create request share, so the two cannot name different foundations.
 */
export function campaignNameFoundation(eventName: unknown): string {
  return /\b(kubecon|cloudnativecon|cncf)\b/i.test(text(eventName)) ? 'CNCF' : 'LF Events';
}

/** A year an event name already carries, such as the `2027` of `KubeCon + CloudNativeCon Europe 2027`. */
const EVENT_NAME_YEAR = /\b(?:19|20)\d{2}\b/;
/** A usable event year: four digits, from 2000 on. */
const EVENT_YEAR = /^20\d{2}$/;
/** The first year written in a brief's event dates, such as the `2027` of `March 2027`. */
const DATES_YEAR = /\b(20\d{2})\b/;

/**
 * The event's year, `YYYY`, from a brief's event dates (#7126): the start day's year when a day can be
 * placed (so a range across New Year takes the year it starts in), otherwise the first year the dates
 * write, as for `March 2027` or `TBA 2027`. Empty when the dates name no year.
 */
export function campaignEventYear(dates: unknown): string {
  const value = text(dates);
  return campaignEventStartDate(value)?.slice(0, 4) ?? DATES_YEAR.exec(value)?.[1] ?? '';
}

/**
 * The event segment (#7126): the event name with its year, so the paid-media reviewer can tell one
 * year's campaigns from the next. The year is added only when the name has none, and only when it is
 * a usable year; otherwise the name is kept as it is.
 */
export function campaignNameEvent(eventName: string, eventYear: unknown): string {
  const year = text(eventYear).trim();
  return EVENT_NAME_YEAR.test(eventName) || !EVENT_YEAR.test(year) ? eventName : `${eventName} ${year}`;
}

/**
 * The Targeting segment (#7193): the label of the choice made on the create, `Prospecting`,
 * `Retargeting` or `Other` as the naming doc lists them, or `Intent` for both at once (#7198). Absent,
 * or anything that is not one of the four, reads as Prospecting, since a request body is untrusted and
 * an event campaign prospects unless told otherwise.
 */
export function campaignNameTargeting(targeting: unknown): string {
  const key = (GOOGLE_CAMPAIGN_TARGETINGS as readonly unknown[]).includes(targeting)
    ? (targeting as GoogleCampaignTargeting)
    : GOOGLE_CAMPAIGN_TARGETING_DEFAULT;
  return GOOGLE_CAMPAIGN_TARGETING_LABELS[key];
}

/**
 * The single Demand Gen ad group's name a video ad's name is length-checked against (#7206). On a
 * convention-named campaign campaign-service names the group by its Targeting label alone, so the longer
 * `<event name> - Demand Gen` stays the bound. Without a convention name (no event name on the create)
 * it names the group `<event name> - Demand Gen | <Targeting label>`, with the event name it reads from
 * the stored brief, so that whole name is the bound.
 */
export function googleDemandGenSingleAdGroupBoundName(eventName: string, conventionNamed: boolean, targeting: unknown): string {
  return conventionNamed ? googleDemandGenSingleAdGroupName(eventName) : googleDemandGenAdGroupName(eventName, campaignNameTargeting(targeting));
}

/**
 * The single Demand Gen ad group's name to send as `googleAdsConfig.demandGenAdGroupName` (#7206): the
 * create's Targeting label ({@link campaignNameTargeting}), so LF Ads can tell ad groups apart by
 * targeting type. campaign-service (lfx-v2-campaign-service#781) names the group by the label alone on
 * a convention-named campaign. `{}` when the campaign is split into named ad groups (a non-empty
 * `demandGenAdGroups`), where each group keeps the name the operator typed and campaign-service refuses
 * the field beside the list. Spread-ready.
 */
export function googleDemandGenAdGroupNameField(targeting: unknown, demandGenAdGroups: unknown): { demandGenAdGroupName?: string } {
  if (Array.isArray(demandGenAdGroups) && demandGenAdGroups.length > 0) return {};
  return { demandGenAdGroupName: campaignNameTargeting(targeting) };
}

/**
 * The single Display ad group's name to send as `googleAdsConfig.displayAdGroupName` (#7400): the create's
 * Targeting label ({@link campaignNameTargeting}), as Demand Gen sends its own ({@link googleDemandGenAdGroupNameField}).
 * campaign-service (lfx-v2-campaign-service#822, v1.0.67) names the group by the label alone on a convention-named
 * campaign, else `<event name> - Display Network | <label>`, instead of `<event name> - Display Network`. `{}` when the
 * campaign is split into named ad groups (a non-empty `displayAdGroups`), which campaign-service refuses the field
 * beside. Display only: the caller spreads it into the Display create, since every other type refuses it. Spread-ready.
 */
export function googleDisplayAdGroupNameField(targeting: unknown, displayAdGroups: unknown): { displayAdGroupName?: string } {
  if (Array.isArray(displayAdGroups) && displayAdGroups.length > 0) return {};
  return { displayAdGroupName: campaignNameTargeting(targeting) };
}

/**
 * A Google campaign's name in the marketing convention (#6508), with no date:
 * `Events | <event> | <region> | Conversions | <targeting> | <ad format> | <foundation> | <funnel>`.
 * Targeting is the choice made on the create ({@link campaignNameTargeting}, #7193), Prospecting unless
 * another was chosen. Funnel follows the convention the team already reports on: Search is `BoFU`,
 * every other type `MoFU`. A `|` in the event name becomes `-`, so it cannot
 * add a segment. campaign-service adds a short brief id to keep the name unique in the account
 * (linuxfoundation/lfx-v2-campaign-service#697). With no event name there is no name to give, so it
 * is `''`, and campaign-service keeps its own; a missing country is `Global`. A value that is not a
 * string counts as missing, since a request body is untrusted. The event segment carries the event's
 * year when the name has none ({@link campaignNameEvent}, #7126); the year is the event's, never the
 * campaign's start, since a 2027 event's campaign can start in 2026.
 */
export function googleCampaignConventionName(input: {
  eventName: unknown;
  countryCode: unknown;
  channel: GoogleCampaignChannel;
  eventYear?: unknown;
  targeting?: unknown;
}): string {
  const eventName = text(input.eventName).replace(/\|/g, '-').trim();
  if (eventName === '') return '';
  const search = input.channel === 'search';
  return [
    'Events',
    campaignNameEvent(eventName, input.eventYear),
    campaignNameRegion(input.countryCode),
    'Conversions',
    campaignNameTargeting(input.targeting),
    GOOGLE_CAMPAIGN_NAME_TOKENS[input.channel],
    campaignNameFoundation(eventName),
    search ? 'BoFU' : 'MoFU',
  ].join(' | ');
}
