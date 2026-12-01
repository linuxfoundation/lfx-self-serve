// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_NAME_REGION_BY_COUNTRY, GOOGLE_CAMPAIGN_NAME_TOKENS } from '../constants/campaign.constants';
import { GoogleCampaignChannel } from '../interfaces/campaign.interface';

/** The region segment for an event's country (#6508): `EMEA` for `ES`, `Global` for one not listed. */
export function campaignNameRegion(countryCode: string | undefined): string {
  return CAMPAIGN_NAME_REGION_BY_COUNTRY[(countryCode ?? '').trim().toUpperCase()] ?? 'Global';
}

/**
 * The foundation segment (#6508): `CNCF` for a KubeCon or CloudNativeCon event, or one whose project
 * is CNCF, and `LF Events` for every other event, such as Open Source Summit.
 */
export function campaignNameFoundation(eventName: string | undefined, project?: string): string {
  return /\b(kubecon|cloudnativecon|cncf)\b/i.test(`${eventName ?? ''} ${project ?? ''}`) ? 'CNCF' : 'LF Events';
}

/**
 * A Google campaign's name in the marketing convention (#6508), with no date:
 * `Events | <event> | <region> | Conversions | <targeting> | <ad format> | <foundation> | <funnel>`.
 * Targeting and funnel follow the convention the team already reports on: Search is `Prospecting`
 * and `BoFU`, every other type `Intent` and `MoFU`. A `|` in the event name becomes `-`, so it cannot
 * add a segment. campaign-service adds a short brief id to keep the name unique in the account
 * (linuxfoundation/lfx-v2-campaign-service#697). With no event name there is no name to give, so it
 * is `''`, and campaign-service keeps its own; a missing country is `Global`. Neither throws, since a
 * request body is untrusted.
 */
export function googleCampaignConventionName(input: {
  eventName: string | undefined;
  countryCode: string | undefined;
  channel: GoogleCampaignChannel;
  project?: string;
}): string {
  const eventName = (input.eventName ?? '').replace(/\|/g, '-').trim();
  if (eventName === '') return '';
  const search = input.channel === 'search';
  return [
    'Events',
    eventName,
    campaignNameRegion(input.countryCode),
    'Conversions',
    search ? 'Prospecting' : 'Intent',
    GOOGLE_CAMPAIGN_NAME_TOKENS[input.channel],
    campaignNameFoundation(input.eventName, input.project),
    search ? 'BoFU' : 'MoFU',
  ].join(' | ');
}
