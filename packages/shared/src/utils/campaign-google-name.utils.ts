// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_NAME_REGION_BY_COUNTRY, GOOGLE_CAMPAIGN_NAME_TOKENS } from '../constants/campaign.constants';
import { GoogleCampaignChannel } from '../interfaces/campaign.interface';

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

/**
 * A Google campaign's name in the marketing convention (#6508), with no date:
 * `Events | <event> | <region> | Conversions | <targeting> | <ad format> | <foundation> | <funnel>`.
 * Targeting and funnel follow the convention the team already reports on: Search is `Prospecting`
 * and `BoFU`, every other type `Intent` and `MoFU`. A `|` in the event name becomes `-`, so it cannot
 * add a segment. campaign-service adds a short brief id to keep the name unique in the account
 * (linuxfoundation/lfx-v2-campaign-service#697). With no event name there is no name to give, so it
 * is `''`, and campaign-service keeps its own; a missing country is `Global`. A value that is not a
 * string counts as missing, since a request body is untrusted.
 */
export function googleCampaignConventionName(input: { eventName: unknown; countryCode: unknown; channel: GoogleCampaignChannel }): string {
  const eventName = text(input.eventName).replace(/\|/g, '-').trim();
  if (eventName === '') return '';
  const search = input.channel === 'search';
  return [
    'Events',
    eventName,
    campaignNameRegion(input.countryCode),
    'Conversions',
    search ? 'Prospecting' : 'Intent',
    GOOGLE_CAMPAIGN_NAME_TOKENS[input.channel],
    campaignNameFoundation(eventName),
    search ? 'BoFU' : 'MoFU',
  ].join(' | ');
}
