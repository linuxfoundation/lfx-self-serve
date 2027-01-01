// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_EVENT_GROUPING_SEGMENTS } from '../constants/campaign-event-brief.constants';
import { CampaignServiceBriefIndexDoc } from '../interfaces/campaign-optimize.interface';
import { CampaignBriefEditionFacts, CampaignDeliveryType, CampaignEventBriefMatch } from '../interfaces/campaign.interface';
import { campaignBriefIsOtherEdition, campaignEventEditionYear } from './campaign-brief-edition.utils';
import { campaignEventAddress, campaignEventAddressParts } from './campaign-event-address.utils';

/**
 * The slug an event's brief is keyed on, from its page address rather than the generator's wording (#7859): the last
 * path segment, then the pages it sits under. `/kubecon-cloudnativecon-europe/` gives `kubecon-cloudnativecon-europe`,
 * and `/kubecon-cloudnativecon-europe/co-located-events/opentofu-day/` gives
 * `opentofu-day-kubecon-cloudnativecon-europe`, so the same co-located day at two KubeCons never shares a key.
 *
 * `''` when the path does not name the event: no path, or a query parameter that picks the event.
 */
export function campaignEventUrlSlug(url: string): string {
  const parts = campaignEventAddressParts(url);
  if (parts === null || parts.segments.length === 0 || parts.query !== '') return '';
  const parents = parts.segments.slice(0, -1).filter((segment) => !CAMPAIGN_EVENT_GROUPING_SEGMENTS.has(segment));
  return [parts.segments[parts.segments.length - 1], ...parents]
    .map((segment) => segment.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter((segment) => segment !== '')
    .join('-');
}

/**
 * Generated event details keyed on the page they were generated from ({@link campaignEventUrlSlug}), with that page's
 * address. A year only the generator's slug named is kept, so the edition is not lost with the wording. When the address
 * gives no slug, the generator's stands.
 */
export function campaignEventKeyedDetails<T extends CampaignBriefEditionFacts>(details: T, url: string): T {
  const keyed = { ...details, eventPageUrl: url };
  const base = campaignEventUrlSlug(url);
  if (base === '') return keyed;
  const year = campaignEventEditionYear(details);
  const slug = year !== null && campaignEventEditionYear({ ...details, slug: base }) === null ? `${base}-${year}` : base;
  return { ...keyed, slug };
}

/**
 * The indexed briefs planned from the event page at `url`, for one surface and stage (#7859). Matched on the stored page
 * address, so a brief filed under any slug is found. A brief saved before the address was stored is not matched: its
 * registration link may be another event's page. An absent `delivery_type` means paid, as in the index contract.
 */
export function campaignEventBriefMatches(
  docs: readonly CampaignServiceBriefIndexDoc[],
  url: string,
  deliveryType: CampaignDeliveryType,
  stage: string
): CampaignEventBriefMatch[] {
  const address = campaignEventAddress(url);
  if (address === null) return [];
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  const matches = new Map<string, CampaignEventBriefMatch>();
  for (const doc of docs) {
    const details = doc?.event_details;
    if (typeof details !== 'object' || details === null || doc.status === 'archived') continue;
    const eventSlug = text(doc.event_slug);
    if (eventSlug.trim() === '' || (doc.delivery_type ?? 'paid-marketing') !== deliveryType || (doc.stage ?? '') !== stage) continue;
    if (campaignEventAddress(text(details['eventPageUrl'])) !== address) continue;
    matches.set(eventSlug, {
      eventSlug,
      name: text(details['name']),
      dates: text(details['dates']),
      platforms: Array.isArray(doc.platforms) ? doc.platforms.filter((platform): platform is string => typeof platform === 'string') : [],
    });
  }
  return [...matches.values()].sort((a, b) => a.eventSlug.localeCompare(b.eventSlug));
}

/** The matches that can be the edition being planned; the rule is {@link campaignBriefIsOtherEdition}. */
export function campaignEventBriefsForEdition(
  matches: readonly CampaignEventBriefMatch[],
  now: Date,
  options: { postEvent?: boolean; generated?: CampaignBriefEditionFacts | null } = {}
): CampaignEventBriefMatch[] {
  return matches.filter((match) => !campaignBriefIsOtherEdition({ name: match.name, dates: match.dates, slug: match.eventSlug }, now, options));
}

/**
 * The slug of the one brief to offer, or `null` when there is none, or several and the operator must choose. A brief
 * already on offer (`currentSlug`) stays the answer, so a refresh does not ask again.
 */
export function campaignEventBriefPick(matches: readonly CampaignEventBriefMatch[], currentSlug: string | null): string | null {
  if (matches.length === 1) return matches[0].eventSlug;
  return matches.find((match) => match.eventSlug === currentSlug)?.eventSlug ?? null;
}
