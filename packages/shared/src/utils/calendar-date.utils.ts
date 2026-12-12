// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CALENDAR_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

function parseCalendarDate(value: string | null | undefined): CalendarDate | null {
  const match = value ? CALENDAR_DATE.exec(value) : null;
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { year, month, day } : null;
}

const monthDay = (date: CalendarDate): string => `${MONTHS[date.month - 1]} ${date.day}`;

/**
 * A `YYYY-MM-DD` calendar date, or a range of two, as the events list writes it ("Apr 28 – 29, 2027"). Reads the
 * digits, never a `Date`, so the viewer's timezone cannot move the day. A missing or malformed start is an empty string.
 */
export function formatCalendarDateRange(start: string | null | undefined, end?: string | null): string {
  const from = parseCalendarDate(start);
  if (!from) return '';

  const to = parseCalendarDate(end);
  const isSameDay = to !== null && to.year === from.year && to.month === from.month && to.day === from.day;
  const isRange = to !== null && !isSameDay && Date.UTC(to.year, to.month - 1, to.day) > Date.UTC(from.year, from.month - 1, from.day);
  if (!to || !isRange) return `${monthDay(from)}, ${from.year}`;

  if (to.year === from.year && to.month === from.month) return `${monthDay(from)} – ${to.day}, ${from.year}`;
  if (to.year === from.year) return `${monthDay(from)} – ${monthDay(to)}, ${from.year}`;
  return `${monthDay(from)}, ${from.year} – ${monthDay(to)}, ${to.year}`;
}
