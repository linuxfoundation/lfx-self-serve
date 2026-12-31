// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { EventServiceEventDetails, EventServiceEventSummary } from '../interfaces/event-service-event.interface';
import { cleanEventLocation } from './org-events-filters.utils';

/** The calendar day of an instant where the event is held; UTC when the time zone is absent or unknown. */
function calendarDay(instant: string | undefined, timeZone: string | undefined): string | undefined {
  const date = new Date(instant ?? '');
  if (Number.isNaN(date.getTime())) return undefined;
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Today where the event is held: what its `YYYY-MM-DD` days are compared with. */
export function eventServiceToday(timeZone: string | undefined, now: Date = new Date()): string {
  return calendarDay(now.toISOString(), timeZone) as string;
}

export function toEventServiceSummary(details: EventServiceEventDetails | undefined): EventServiceEventSummary | undefined {
  if (!details) return undefined;
  const name = details.name?.trim();
  const startDate = calendarDay(details.start_date, details.timezone);
  const endDate = calendarDay(details.end_date, details.timezone);
  const location = [cleanEventLocation(details.venue_name), cleanEventLocation(details.venue_city)].filter(Boolean).join(', ');
  return {
    ...(name ? { name } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(location ? { location } : {}),
    ...(details.timezone ? { timezone: details.timezone } : {}),
  };
}
