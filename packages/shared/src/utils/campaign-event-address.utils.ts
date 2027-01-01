// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CAMPAIGN_EVENT_SUBPAGE_SEGMENTS, CAMPAIGN_EVENT_TRACKING_PARAM_PATTERN } from '../constants/campaign-event-brief.constants';
import { CampaignEventAddressParts } from '../interfaces/campaign.interface';

/**
 * An event page's address, reduced to what names the event (#7859): host without `www.`, lower-case path segments
 * without a trailing sub-page (`/register/`, `/program/cfp/`), and the query without tracking parameters.
 * `null` for anything but an http(s) URL. Only trailing sub-pages go: a day listed under `/program/` keeps its own page.
 */
export function campaignEventAddressParts(url: string): CampaignEventAddressParts | null {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const segments = parsed.pathname
    .split('/')
    .filter((segment) => segment !== '')
    .map((segment) => decodedSegment(segment).toLowerCase());
  while (segments.length > 1 && CAMPAIGN_EVENT_SUBPAGE_SEGMENTS.has(segments[segments.length - 1])) {
    segments.pop();
  }
  const query = [...parsed.searchParams]
    .filter(([name]) => !CAMPAIGN_EVENT_TRACKING_PARAM_PATTERN.test(name))
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`)
    .sort()
    .join('&');
  return { host: parsed.host.toLowerCase().replace(/^www\./, ''), segments, query };
}

/** {@link campaignEventAddressParts} as one comparable string, or `null` when there is no address. */
export function campaignEventAddress(url: string): string | null {
  const parts = campaignEventAddressParts(url);
  return parts === null ? null : `${parts.host}/${parts.segments.map(encodeURIComponent).join('/')}?${parts.query}`;
}

/** Whether two stored page addresses name different events. An address missing on either side decides nothing. */
export function campaignEventAddressesDiffer(a: string | undefined, b: string | undefined): boolean {
  const [first, second] = [campaignEventAddress(a ?? ''), campaignEventAddress(b ?? '')];
  return first !== null && second !== null && first !== second;
}

/** A path segment as written, or as it stands when its escapes are malformed. */
function decodedSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
