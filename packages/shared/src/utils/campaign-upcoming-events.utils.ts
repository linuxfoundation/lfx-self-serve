// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CampaignUpcomingEvent } from '../interfaces/campaign.interface';

const MONTHS: readonly string[] = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface Day {
  year: number;
  month: number;
  day: number;
}

/** A `YYYY-MM-DD` string as its parts, or null for anything else. No `Date`: a day has no time zone. */
function parseDay(value: string | undefined): Day | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!match) {
    return null;
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { year, month, day } : null;
}

/**
 * An event's dates as one short range: `Dec 7–9, 2026`, `Nov 30 – Dec 2, 2026`,
 * `Dec 30, 2026 – Jan 2, 2027`, or a single day. Empty when there is no usable start date.
 */
export function campaignUpcomingEventDates(event: Pick<CampaignUpcomingEvent, 'startDate' | 'endDate'>): string {
  const start = parseDay(event.startDate);
  if (!start) {
    return '';
  }
  const end = parseDay(event.endDate) ?? start;
  const startMonth = MONTHS[start.month - 1];
  const endMonth = MONTHS[end.month - 1];

  if (start.year !== end.year) {
    return `${startMonth} ${start.day}, ${start.year} – ${endMonth} ${end.day}, ${end.year}`;
  }
  if (start.month !== end.month) {
    return `${startMonth} ${start.day} – ${endMonth} ${end.day}, ${start.year}`;
  }
  if (start.day !== end.day) {
    return `${startMonth} ${start.day}–${end.day}, ${start.year}`;
  }
  return `${startMonth} ${start.day}, ${start.year}`;
}

/** Where an event is held: `City, Country`, either alone, `Virtual`, or empty. */
export function campaignUpcomingEventPlace(event: Pick<CampaignUpcomingEvent, 'city' | 'country' | 'virtual'>): string {
  const parts = [event.city, event.country].filter((part): part is string => typeof part === 'string' && part !== '');
  if (parts.length > 0) {
    return parts.join(', ');
  }
  return event.virtual ? 'Virtual' : '';
}

/**
 * The picker row for an event: its name, dates and place, e.g.
 * `Open Source Summit Japan · Dec 7–9, 2026 · Tokyo, Japan`. The picker filters on this text, so
 * typing a city or a month finds the event as well as typing its name.
 */
export function campaignUpcomingEventLabel(event: CampaignUpcomingEvent): string {
  return [event.name, campaignUpcomingEventDates(event), campaignUpcomingEventPlace(event)].filter((part) => part !== '').join(' · ');
}

/**
 * A page address reduced to `host/path` for comparison: no scheme, `www.`, query, fragment or
 * trailing slash, lower-cased. Empty when the value is not an http(s) address.
 */
export function campaignEventPageKey(url: string | null | undefined): string {
  try {
    const parsed = new URL((url ?? '').trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.toLowerCase().replace(/^\/+|\/+$/g, '');
    return host === '' ? '' : `${host}/${path}`;
  } catch {
    return '';
  }
}

/** The upcoming event whose page is `url`, if it is one of them. */
export function findCampaignUpcomingEvent(events: readonly CampaignUpcomingEvent[], url: string | null | undefined): CampaignUpcomingEvent | null {
  const key = campaignEventPageKey(url);
  if (key === '') {
    return null;
  }
  return events.find((event) => campaignEventPageKey(event.url) === key) ?? null;
}
