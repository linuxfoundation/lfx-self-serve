// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { formatInTimeZone, fromZonedTime, getTimezoneOffset, toZonedTime } from 'date-fns-tz';

// Direct file imports (not the '../constants' barrel): unlike activity-feed.utils.ts (see its
// comment, and constants/index.spec.ts for the invariant), this isn't just defensive — live paths
// already reach this file from constants, both indirectly (constants/index.ts ->
// committees.constants.ts -> '../utils/committee.utils' -> './date-time.utils') and directly
// (constants/index.ts -> mentorship-enroll.constants.ts -> './date-time.utils'), so importing the
// constants barrel here would close an actual cycle today. The two underlying constant files
// sidestep that entirely.
import { DAYS_IN_WEEK, DEFAULT_REPEAT_INTERVAL, MS_IN_DAY, WEEKDAY_CODES } from '../constants/meeting.constants';
import { LEGACY_VOTE_TIMEZONE, TIMEZONES } from '../constants/timezones.constants';
import { RecurrenceType } from '../enums';
import type { MeetingRecurrence, TimezoneOption } from '../interfaces';

// ============================================================================
// Date Formatting and Parsing Utilities
// ============================================================================

/**
 * Converts a Date object to ISO date string (YYYY-MM-DD format)
 */
export const formatDateToISOString = (date: Date | null | undefined): string | undefined => {
  if (!date) {
    return undefined;
  }

  return new Date(date).toISOString().split('T')[0];
};

/**
 * Formats a UTC ISO datetime range as a short human-readable label, e.g.
 * "May 17 – May 23, 2026". Pins `timeZone: 'UTC'` so callers in negative
 * offsets don't see the start shift to the prior day — used for windows that
 * are already UTC day boundaries (e.g. the WG Weekly Brief's Sunday–Saturday
 * window), not for user-local display.
 */
export const formatUtcDateRangeLabel = (startIso: string, endIso: string): string => {
  const start = new Date(startIso);
  const end = new Date(endIso);
  const startLabel = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const endLabel = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return `${startLabel} – ${endLabel}`;
};

/**
 * Converts a Date object or parseable date string to a full ISO 8601 UTC datetime string
 * (e.g. "2019-02-28T11:49:27.000Z").
 * Use this when an API requires a complete datetime string rather than a date-only string.
 */
export const formatDateToUTC = (date: Date | string | null | undefined): string | null => {
  if (!date) return null;
  const parsedDate = date instanceof Date ? new Date(date) : new Date(date);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }
  return parsedDate.toISOString();
};

/**
 * Converts a date string to Date object, handling null/undefined values
 */
export const parseISODateString = (dateString: string | null | undefined): Date | null => {
  if (!dateString) {
    return null;
  }

  return new Date(dateString);
};

/** Shape guard shared by {@link parseLocalDateString}, {@link tryParseLocalDateString}, and {@link isLocalDateOnlyString} — keep them in sync by referencing this rather than restating the pattern. */
const LOCAL_DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Parse a date string in YYYY-MM-DD format as a local date (not UTC)
 * This avoids timezone shifting issues when displaying dates from analytics data
 * @param dateString Date string in YYYY-MM-DD format
 * @returns Date object representing the local date
 * @throws Error if the date string is not in the expected format or is invalid
 */
export const parseLocalDateString = (dateString: string): Date => {
  if (!dateString || !LOCAL_DATE_ONLY_PATTERN.test(dateString)) {
    throw new Error(`Invalid date string format. Expected YYYY-MM-DD, got: ${dateString}`);
  }

  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day); // month is 0-indexed

  if (isNaN(date.getTime())) {
    throw new Error(`Invalid date: ${dateString}`);
  }

  return date;
};

/**
 * Nullable counterpart to {@link parseLocalDateString} for callers reading a date-only field they
 * cannot fail on — a malformed value comes back as `null` instead of throwing.
 */
export function tryParseLocalDateString(dateString: string | null | undefined): Date | null {
  if (!isLocalDateOnlyString(dateString)) {
    return null;
  }
  return parseLocalDateString(dateString);
}

/** True when `value` is exactly a `YYYY-MM-DD` date-only string (shape check only; no calendar validation). */
export function isLocalDateOnlyString(value: unknown): value is string {
  return typeof value === 'string' && LOCAL_DATE_ONLY_PATTERN.test(value);
}

/**
 * Formats a `Date` as a local-calendar `YYYY-MM-DD` string — the write-side counterpart to
 * {@link parseLocalDateString}. Built from local getters rather than `toISOString().slice(0, 10)`,
 * which reports the UTC calendar day and is a different day than the one a date picker showed for
 * any viewer not at UTC+0.
 */
export function toLocalDateOnlyString(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Turns a `YYYY-MM-DD` calendar date into UTC midnight in RFC3339 form (e.g. "1990-05-10T00:00:00.000Z"), for
 * APIs that want a datetime but keep only its UTC day. Returns `null` for anything that isn't a real date-only value.
 */
export function dateOnlyToUtcMidnightIso(value: string | null | undefined): string | null {
  return value ? (parseIsoDateAsUtcMidnight(value)?.toISOString() ?? null) : null;
}

/**
 * Combines a date and time string into an ISO string in the specified timezone
 * @param date The date object
 * @param time The time string in 12-hour format (e.g., "12:45 AM")
 * @param timezone The IANA timezone identifier (e.g., "America/New_York")
 * @returns ISO string representing the datetime in UTC
 */
export function combineDateTime(date: Date, time: string, timezone?: string): string {
  if (!date || !time) return '';

  // Parse the 12-hour format time (e.g., "12:45 AM" or "1:30 PM")
  const match = time.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!match) {
    console.error('Invalid time format:', time);
    return '';
  }

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();

  // Convert to 24-hour format
  if (period === 'PM' && hours !== 12) {
    hours += 12;
  } else if (period === 'AM' && hours === 12) {
    hours = 0;
  }

  // Create a date object with the selected date and time
  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();

  // Create the datetime in local time first
  const localDateTime = new Date(year, month, day, hours, minutes, 0, 0);

  // If timezone is provided, convert to UTC for that timezone
  // Otherwise, treat as local timezone (backward compatibility)
  if (timezone) {
    try {
      // Build from unnormalized wall fields, not localDateTime: the host-local Date constructor
      // resolves a browser-zone spring-forward gap (2:30 AM becomes 3:30 on the US DST day) before
      // fromZonedTime reads the fields, persisting a deadline an hour off the organizer's pick.
      const wallTime = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;
      return fromZonedTime(wallTime, timezone).toISOString();
    } catch (error) {
      console.error('Invalid timezone:', timezone, error);
      // Fallback to local timezone
      return localDateTime.toISOString();
    }
  }

  // Backward compatibility: return local timezone ISO string
  return localDateTime.toISOString();
}

/**
 * Adds minutes to an ISO date string and returns a new Date.
 * Defaults to 60 minutes when the value is null or undefined.
 */
export const addMinutesToDate = (isoDate: string, minutes: number | null | undefined): Date =>
  // Elapsed time, not local setMinutes, so a span across a DST change keeps its length in any time zone.
  new Date(new Date(isoDate).getTime() + (minutes ?? 60) * 60_000);

// ============================================================================
// Time Formatting
// ============================================================================

/**
 * Formats a Date object to 12-hour time format
 */
export function formatTo12Hour(date: Date): string {
  const hours = date.getHours();
  const mins = date.getMinutes();
  const period = hours >= 12 ? 'PM' : 'AM';
  let displayHours = hours > 12 ? hours - 12 : hours;
  if (displayHours === 0) {
    displayHours = 12;
  }
  return `${displayHours.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')} ${period}`;
}

/**
 * Formats a Date object to 12-hour time format in a specific timezone.
 * Wall fields come from Intl.DateTimeFormat parts, NOT toZonedTime: toZonedTime rebuilds its
 * result through runtime-local setters, which normalize when the target zone's wall time falls
 * inside the BROWSER zone's own DST gap (a Tokyo 2:30 AM deadline would read 3:30 AM in a
 * New York browser) — and edit forms hydrated from this string would persist the shift on resave.
 * @param date The date to format (typically a UTC date)
 * @param timezone The IANA timezone identifier (e.g., "America/Chicago")
 * @returns Time string in 12-hour format (e.g., "11:30 AM")
 */
export function formatTo12HourInTimezone(date: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h12',
    }).formatToParts(date);
    const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
    return `${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`;
  } catch (error) {
    console.error('Error formatting time in timezone:', timezone, error);
    // Fallback to local timezone formatting
    return formatTo12Hour(date);
  }
}

/**
 * Builds a local `Date` carrier whose host-local calendar fields read the target zone's wall-clock
 * date for the given instant, pinned to local NOON. Consumers (the date picker, `combineDateTime`,
 * `buildTimezoneOptions`) only read the carrier's year/month/day fields, and noon never falls inside
 * an IANA spring-forward gap — unlike `toZonedTime`, whose runtime-local construction normalizes the
 * carrier when the target zone's wall time lands in the BROWSER zone's own DST gap. Prefer this over
 * `toZonedTime` whenever the carrier feeds editable wall-clock values.
 * @param date The instant to read (typically a UTC date)
 * @param timezone The IANA timezone identifier (e.g., "America/Chicago")
 * @returns Local Date at noon on the target zone's calendar day for that instant
 */
export function toZonedDateCarrier(date: Date, timezone: string): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(date);
    const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
    return new Date(get('year'), get('month') - 1, get('day'), 12, 0, 0, 0);
  } catch {
    // Invalid zone — keep the instant's local calendar day rather than throwing.
    return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0, 0);
  }
}

/**
 * Formats a Date object to a short month/day format ("Aug 17") in a specific timezone.
 * `toZonedTime` shifts the instant so the JS Date's *local-machine* getters read as the
 * target zone's wall-clock values — so
 * this reads the shifted date's local month/day rather than reformatting in UTC, which
 * `formatShortDate` does and would reintroduce the timezone mismatch this function exists to fix.
 * @param date The date to format (typically a UTC date)
 * @param timezone The IANA timezone identifier (e.g., "America/Chicago")
 * @returns Date string in short format (e.g., "Aug 17")
 */
export function formatShortDateInTimezone(date: Date, timezone: string): string {
  try {
    const zonedDate = toZonedTime(date, timezone);
    return zonedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch (error) {
    console.error('Error formatting date in timezone:', timezone, error);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
}

/**
 * Formats a vote deadline as "MMM d, yyyy h:mm a zzz" (e.g. "Nov 15, 2026 5:00 PM PST") in the caller-supplied zone
 * (viewer-local on read surfaces, picked zone in the wizard) — LEGACY_VOTE_TIMEZONE only when the argument is null/invalid.
 */
export function formatVoteDeadline(value: string | Date | null | undefined, timezone?: string | null): string {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';

  try {
    return readableZeroOffset(formatInTimeZone(date, timezone || LEGACY_VOTE_TIMEZONE, 'MMM d, yyyy h:mm a zzz'));
  } catch {
    return readableZeroOffset(formatInTimeZone(date, LEGACY_VOTE_TIMEZONE, 'MMM d, yyyy h:mm a zzz'));
  }
}

/** Zones at a zero offset with no abbreviation (e.g. Europe/Lisbon in winter) format as "GMT+0"; say "UTC" instead. */
function readableZeroOffset(formatted: string): string {
  return formatted.replace(/ GMT[+-]0$/, ' UTC');
}

/**
 * Long English timezone name for the given instant in the caller-supplied zone, e.g. "Pacific Standard Time"
 * (DST-aware: read at the deadline instant, so a July date in America/Los_Angeles yields "Pacific Daylight Time") —
 * provides the full zone name for the hover tooltip, even when formatVoteDeadline normalizes a zero-offset label to UTC.
 * LEGACY_VOTE_TIMEZONE only when the argument is null/invalid.
 */
export function getLongTimezoneName(value: string | Date | null | undefined, timezone?: string | null): string {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';

  try {
    return longTimezoneNamePart(date, timezone || LEGACY_VOTE_TIMEZONE);
  } catch {
    return longTimezoneNamePart(date, LEGACY_VOTE_TIMEZONE);
  }
}

/** formatToParts extraction for getLongTimezoneName — throws on an invalid zone so the caller can fall back. */
function longTimezoneNamePart(date: Date, timezone: string): string {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'long' }).formatToParts(date).find((p) => p.type === 'timeZoneName');
  return part?.value ?? '';
}

/**
 * Whole calendar days from today to the given instant, both days read in the caller-supplied timezone
 * (LEGACY_VOTE_TIMEZONE only when null) — single source so the table chip and drawer countdown agree.
 */
export function daysUntilInTimezone(value: string | Date, timezone?: string | null): number {
  const zone = timezone || LEGACY_VOTE_TIMEZONE;
  const due = typeof value === 'string' ? new Date(value) : value;
  const zonedNow = toZonedTime(new Date(), zone);
  const zonedDue = toZonedTime(due, zone);
  const today = new Date(zonedNow.getFullYear(), zonedNow.getMonth(), zonedNow.getDate());
  const dueDay = new Date(zonedDue.getFullYear(), zonedDue.getMonth(), zonedDue.getDate());
  // round, not ceil: same-zone midnights differ by exact 24h multiples except across DST (23/25h days)
  return Math.round((dueDay.getTime() - today.getTime()) / MS_IN_DAY);
}

/**
 * Start of "today" in the given timezone as a browser-local Date — for date-only floors like a
 * calendar minDate, which compare in browser-local terms. A zone behind the browser (e.g. Honolulu
 * vs Sydney) keeps its valid "today" selectable. Falls back to local today on an invalid zone.
 */
export function startOfTodayInTimezone(timezone: string): Date {
  try {
    const zonedNow = toZonedTime(new Date(), timezone);
    zonedNow.setHours(0, 0, 0, 0);
    return zonedNow;
  } catch {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today;
  }
}

/**
 * First instant (epoch ms) of the calendar day after `nowMs`'s local date in `timeZone` (#6220) — where the viewer's "today" ends.
 * @description `fromZonedTime` is the fast path. A zone that skips local midnight (America/Santiago's DST start) has no 00:00, and
 * `fromZonedTime` then lands in the previous day, so a candidate is accepted only when it falls on the next local date and the
 * millisecond before it does not; otherwise the boundary is binary-searched within six hours of the candidate. An invalid zone
 * falls back to UTC.
 */
export function getStartOfNextDayInTimezone(nowMs: number, timeZone: string): number {
  try {
    const start = startOfNextLocalDay(nowMs, timeZone);
    if (Number.isFinite(start)) return start;
  } catch {
    // Invalid zone: fall through to UTC.
  }
  return startOfNextLocalDay(nowMs, 'UTC');
}

function startOfNextLocalDay(nowMs: number, zone: string): number {
  const localDate = (ms: number): string => formatInTimeZone(ms, zone, 'yyyy-MM-dd');
  const [year, month, day] = localDate(nowMs).split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  const candidate = fromZonedTime(`${next}T00:00:00`, zone).getTime();
  if (!Number.isFinite(candidate)) return Number.NaN;
  // ISO dates compare correctly as strings.
  if (localDate(candidate) >= next && localDate(candidate - 1) < next) return candidate;

  const searchWindowMs = 6 * 60 * 60 * 1000;
  let before = candidate - searchWindowMs;
  let after = candidate + searchWindowMs;
  while (after - before > 1) {
    const mid = Math.floor((before + after) / 2);
    if (localDate(mid) >= next) {
      after = mid;
    } else {
      before = mid;
    }
  }
  return after;
}

/**
 * Parses a 12-hour time string and returns hours and minutes.
 * Returns null for out-of-range input (e.g. '25:99 PM') — a 12-hour clock has hours 1–12, minutes 0–59.
 * Trimmed and anchored to mirror validTimeFormat(): callers like draft save bypass form validators,
 * so a string merely containing a time ('11:59 PM garbage') must be rejected, not parsed.
 */
export function parseTime12Hour(time: string): { hours: number; minutes: number } | null {
  const match = time.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) {
    return null;
  }

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();

  if (hours < 1 || hours > 12 || minutes > 59) {
    return null;
  }

  // Convert to 24-hour format
  if (period === 'PM' && hours !== 12) {
    hours += 12;
  } else if (period === 'AM' && hours === 12) {
    hours = 0;
  }

  return { hours, minutes };
}

// ============================================================================
// Timezone Utilities
// ============================================================================

/**
 * Returns true when the wall-clock date+time actually exists in the given timezone.
 * Syntactically valid times can be nonexistent during the spring-forward gap (e.g. Mar 8 2026
 * 2:30 AM in America/New_York) — fromZonedTime silently normalizes those to a different local
 * time, so the wall fields are resolved via a two-pass offset convergence and compared.
 *
 * Wall fields come from Intl.DateTimeFormat parts, NOT toZonedTime: toZonedTime rebuilds its
 * result through a runtime-local setHours(), which normalizes when the wall result falls inside
 * the BROWSER zone's own DST gap (Mar 8 2:30 AM in a US browser would corrupt a Tokyo check).
 * Ambiguous fall-back times converge to a real instant and return true.
 */
export function wallTimeExistsInTimezone(date: Date, time: string, timezone: string): boolean {
  const parsed = parseTime12Hour(time);
  if (!parsed) return false;

  try {
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    });
    // Wall fields of an instant as a pure UTC timestamp — no runtime-local Date construction
    const wallMs = (instant: Date): number => {
      const parts = dtf.formatToParts(instant);
      const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value);
      return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
    };

    const desired = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), parsed.hours, parsed.minutes);
    let instant = new Date(desired);
    for (let i = 0; i < 3; i++) {
      const wall = wallMs(instant);
      if (wall === desired) return true;
      instant = new Date(instant.getTime() + (desired - wall));
    }
    return false; // gap times oscillate around the missing hour and never converge
  } catch {
    return false;
  }
}

/**
 * Returns the UTC offset string for a timezone at a given date, reflecting DST.
 * e.g. 'America/Los_Angeles' on a July date → '-07:00'; on a January date → '-08:00'
 */
export function getTimezoneUtcOffsetString(timezone: string, date: Date): string {
  try {
    const offsetMs = getTimezoneOffset(timezone, date);
    if (!Number.isFinite(offsetMs)) return '';
    const sign = offsetMs >= 0 ? '+' : '-';
    const absMs = Math.abs(offsetMs);
    const hours = Math.floor(absMs / 3_600_000);
    const minutes = Math.floor((absMs % 3_600_000) / 60_000);
    return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

/**
 * Maps TIMEZONES to select options with each zone's UTC offset at the given date appended —
 * the catalog's static offsets lie across DST boundaries, so labels are computed per deadline date.
 */
export function buildTimezoneOptions(date: Date): { label: string; value: string }[] {
  return TIMEZONES.map((tz) => {
    const offset = getTimezoneUtcOffsetString(tz.value, date);
    return {
      label: offset ? `${tz.label} (${offset})` : tz.label,
      value: tz.value,
    };
  });
}

/**
 * Helper function to get timezone by value
 */
export function getTimezoneByValue(value: string): TimezoneOption | undefined {
  return TIMEZONES.find((tz) => tz.value === value);
}

/**
 * The browser's own timezone, as one of the {@link TIMEZONES} picker options.
 * @description Read from `Intl`, which reports the operating system's zone setting (pass `reportedZone` to
 * supply it instead, e.g. in tests). Matched in three passes, most exact first:
 * 1. the zone itself;
 * 2. the same zone under another name — engines may report a legacy alias (`Asia/Calcutta` for
 *    `Asia/Kolkata`), so both sides are compared in the engine's canonical form;
 * 3. a listed zone that keeps the same wall-clock time all year (Lisbon → London). Offsets are compared
 *    daily across the current year and on both sides of each of the reported zone's clock changes, located
 *    to the minute, so a zone whose DST starts or ends on a different day or hour does not match — a
 *    single "current offset" check would pair zones that drift apart for part of the year.
 * Returns `null` when no zone is reported or nothing matches, so a caller can leave the field empty
 * rather than guess.
 */
export function detectBrowserTimezoneOption(now: Date = new Date(), reportedZone?: string): string | null {
  try {
    const detected = reportedZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

    if (!detected) {
      return null;
    }

    const canonical = (zone: string): string | null => {
      try {
        return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone;
      } catch {
        return null;
      }
    };
    const detectedCanonical = canonical(detected);

    const sameZone =
      TIMEZONES.find((tz) => tz.value === detected) ?? TIMEZONES.find((tz) => detectedCanonical !== null && canonical(tz.value) === detectedCanonical);

    if (sameZone) {
      return sameZone.value;
    }

    return findSameWallClockZone(detected, now.getUTCFullYear());
  } catch {
    return null;
  }
}

/**
 * Pass 3 of {@link detectBrowserTimezoneOption}: the first of `candidates` whose UTC offset equals `zone`'s at
 * every probe instant of `year` — noon UTC daily, plus one minute before and at each of `zone`'s clock changes
 * (located to the minute). Candidates are checked lazily and drop out at their first mismatch, so the full set
 * of probes only runs for zones that already agree on the first ones.
 * @param candidates zone ids to try, in order; defaults to the {@link TIMEZONES} picker options.
 * @param offsetAt UTC offset (ms) of a zone at an instant; defaults to the runtime's tzdata. Injectable so the
 * matching can be tested against fixed transitions rather than whatever tzdata the runtime ships.
 */
export function findSameWallClockZone(
  zone: string,
  year: number,
  candidates: readonly string[] = TIMEZONES.map((tz) => tz.value),
  offsetAt: (zone: string, time: number) => number = (target, time) => getTimezoneOffset(target, new Date(time))
): string | null {
  const minute = 60 * 1000;
  const days = Array.from({ length: 366 }, (_, index) => Date.UTC(year, 0, 1 + index, 12)).filter((time) => new Date(time).getUTCFullYear() === year);
  const zoneOffsetAt = (time: number): number => offsetAt(zone, time);
  const probes: number[] = [];
  let previousOffset = zoneOffsetAt(days[0]);

  if (Number.isNaN(previousOffset)) {
    return null;
  }

  probes.push(days[0]);
  for (let index = 1; index < days.length; index++) {
    const offset = zoneOffsetAt(days[index]);
    probes.push(days[index]);

    if (offset !== previousOffset) {
      // Narrow the change down to the minute, then probe just before it and at it.
      let low = days[index - 1];
      let high = days[index];
      while (high - low > minute) {
        const middle = low + Math.floor((high - low) / 2 / minute) * minute;
        if (zoneOffsetAt(middle) === previousOffset) {
          low = middle;
        } else {
          high = middle;
        }
      }
      probes.push(high - minute, high);
    }

    previousOffset = offset;
  }

  const expected = probes.map(zoneOffsetAt);

  return candidates.find((candidate) => probes.every((time, index) => offsetAt(candidate, time) === expected[index])) ?? null;
}

/**
 * Helper function to get user's current timezone
 */
export function getUserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

/**
 * Short zone abbreviation for an instant in a timezone (e.g. `PST`, `PDT`), resolved for that
 * instant so DST is honoured. Zones without a locale abbreviation come back as `GMT+1`-style.
 * Falls back to the zone id when the zone is invalid and to '' when the date is invalid.
 */
export function getTimezoneAbbreviation(isoDate: string, timeZone: string): string {
  const date = new Date(isoDate);
  if (isNaN(date.getTime())) {
    return '';
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'short' }).formatToParts(date);
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? timeZone;
  } catch {
    return timeZone;
  }
}

/**
 * Helper function to format timezone display with current time
 */
export function formatTimezoneWithCurrentTime(timezone: string): string {
  try {
    const now = new Date();
    const timeString = now.toLocaleTimeString('en-US', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `(${timeString})`;
  } catch {
    return '';
  }
}

/**
 * Compares two datetimes in the context of a specific timezone
 * @param dateTime1 First datetime (ISO string or Date)
 * @param dateTime2 Second datetime (ISO string or Date)
 * @param timezone IANA timezone identifier
 * @returns Comparison result: negative if dateTime1 < dateTime2, positive if dateTime1 > dateTime2, 0 if equal
 */
export function compareDateTimesInTimezone(dateTime1: string | Date, dateTime2: string | Date, timezone: string): number {
  try {
    const date1 = typeof dateTime1 === 'string' ? new Date(dateTime1) : dateTime1;
    const date2 = typeof dateTime2 === 'string' ? new Date(dateTime2) : dateTime2;

    // Convert both dates to the specified timezone for comparison
    const zonedDate1 = toZonedTime(date1, timezone);
    const zonedDate2 = toZonedTime(date2, timezone);

    return zonedDate1.getTime() - zonedDate2.getTime();
  } catch (error) {
    console.error('Error comparing dates in timezone:', timezone, error);
    // Fallback to direct comparison
    const date1 = typeof dateTime1 === 'string' ? new Date(dateTime1) : dateTime1;
    const date2 = typeof dateTime2 === 'string' ? new Date(dateTime2) : dateTime2;
    return date1.getTime() - date2.getTime();
  }
}

/**
 * Whether two ISO datetime strings fall in the same minute (seconds and milliseconds ignored).
 * @description Tells a genuine edit from round-tripping noise: a stored value's seconds/ms and a
 * freshly-combined date+time value's zeroed seconds should not count as a change, but any
 * difference of a full minute or more -- the smallest increment a time picker supports -- should.
 * A plain `<= 60_000` millisecond tolerance is the wrong shape for this: it also accepts a genuine
 * one-minute edit (exactly 60000ms), silently discarding it.
 *
 * Truncates in UTC (`setUTCSeconds`), not local time (`setSeconds`): local truncation reads and
 * reconstructs through the host's wall-clock fields, and during a DST fall-back the repeated local
 * hour makes two UTC instants a full hour apart reconstruct to the same result -- not the
 * sub-minute noise this is meant to absorb. UTC has no repeated or skipped hours, so truncating
 * there can never collapse two genuinely different minutes together.
 * @param a First ISO datetime string
 * @param b Second ISO datetime string
 */
export function isSameMinute(a: string, b: string): boolean {
  const toMinuteEpoch = (iso: string): number => {
    const date = new Date(iso);
    date.setUTCSeconds(0, 0);
    return date.getTime();
  };
  return toMinuteEpoch(a) === toMinuteEpoch(b);
}

/**
 * Gets the current date and time in a specific timezone
 * @param timezone IANA timezone identifier
 * @returns Date object representing current time in the specified timezone
 */
export function getCurrentTimeInTimezone(timezone: string): Date {
  try {
    return toZonedTime(new Date(), timezone);
  } catch (error) {
    console.error('Error getting current time in timezone:', timezone, error);
    return new Date();
  }
}

/**
 * Checks if a datetime is in the future relative to the current time in a specific timezone
 * @param dateTime The datetime to check (ISO string or Date)
 * @param timezone IANA timezone identifier
 * @returns true if the datetime is in the future in the specified timezone
 */
export function isDateTimeInFutureForTimezone(dateTime: string | Date, timezone: string): boolean {
  try {
    const date = typeof dateTime === 'string' ? new Date(dateTime) : dateTime;
    const now = new Date();

    // Convert both to the specified timezone for comparison
    const zonedDateTime = toZonedTime(date, timezone);
    const zonedNow = toZonedTime(now, timezone);

    return zonedDateTime.getTime() > zonedNow.getTime();
  } catch (error) {
    console.error('Error checking future date in timezone:', timezone, error);
    // Fallback to direct comparison
    const date = typeof dateTime === 'string' ? new Date(dateTime) : dateTime;
    return date.getTime() > Date.now();
  }
}

// ============================================================================
// Month/Year Conversion Utilities
// ============================================================================

/**
 * Converts month and year dropdown values to an ISO date string (YYYY-MM-01)
 * @param month Two-digit month string ('01' through '12')
 * @param year Four-digit year string (e.g., '2024')
 * @returns ISO date string in format 'YYYY-MM-01'
 */
export function monthYearToIsoDate(month: string, year: string): string {
  return `${year}-${month.padStart(2, '0')}-01`;
}

/**
 * Converts an ISO date string to abbreviated month-year format (e.g., "Mar 2023")
 * @param isoDate ISO date string (e.g., "2023-03-15T00:00:00Z")
 * @returns Formatted string like "Mar 2023"
 */
export function isoDateToMonthYear(isoDate: string): string {
  const date = new Date(isoDate);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/**
 * Converts an abbreviated month-year string (e.g., "Mar 2023") to ISO date (YYYY-MM-01)
 * @param monthYear Abbreviated month-year string like "Mar 2023"
 * @returns ISO date string like "2023-03-01", or the original string if parsing fails
 */
export function abbreviatedMonthYearToIsoDate(monthYear: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [monthAbbr, year] = monthYear.split(' ');
  const monthIndex = months.indexOf(monthAbbr);
  if (monthIndex === -1) return monthYear;
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
}

// ============================================================================
// Date Calculation Utilities
// ============================================================================

/**
 * Gets the week of month for a given date
 */
export function getWeekOfMonth(date: Date): { weekOfMonth: number; isLastWeek: boolean } {
  // Find the first occurrence of this day of week in the month
  const targetDayOfWeek = date.getDay();
  let firstOccurrence = 1;
  while (new Date(date.getFullYear(), date.getMonth(), firstOccurrence).getDay() !== targetDayOfWeek) {
    firstOccurrence++;
  }

  // Calculate which week this date is in
  const weekOfMonth = Math.floor((date.getDate() - firstOccurrence) / DAYS_IN_WEEK) + 1;

  // Check if this is the last occurrence of this day in the month
  const nextWeekDate = new Date(date.getTime() + DAYS_IN_WEEK * MS_IN_DAY);
  const isLastWeek = nextWeekDate.getMonth() !== date.getMonth();

  return { weekOfMonth, isLastWeek };
}

// ============================================================================
// Meeting Recurrence Utilities
// ============================================================================

/**
 * Generates a recurrence object based on type and start date
 */
export function generateRecurrenceObject(recurrenceType: string, startDate: Date): MeetingRecurrence | undefined {
  if (recurrenceType === 'none') {
    return undefined;
  }

  const dayOfWeek = startDate.getDay() + 1; // Zoom API uses 1-7 (Sunday=1)
  const { weekOfMonth } = getWeekOfMonth(startDate);

  switch (recurrenceType) {
    case 'daily':
      return {
        type: RecurrenceType.DAILY,
        repeat_interval: DEFAULT_REPEAT_INTERVAL,
      };

    case 'weekly':
      return {
        type: RecurrenceType.WEEKLY,
        repeat_interval: DEFAULT_REPEAT_INTERVAL,
        weekly_days: dayOfWeek.toString(),
      };

    case 'monthly_nth':
      return {
        type: RecurrenceType.MONTHLY,
        repeat_interval: DEFAULT_REPEAT_INTERVAL,
        monthly_week: weekOfMonth,
        monthly_week_day: dayOfWeek,
      };

    case 'monthly_last':
      return {
        type: RecurrenceType.MONTHLY,
        repeat_interval: DEFAULT_REPEAT_INTERVAL,
        monthly_week: -1,
        monthly_week_day: dayOfWeek,
      };

    case 'weekdays':
      return {
        type: RecurrenceType.WEEKLY,
        repeat_interval: DEFAULT_REPEAT_INTERVAL,
        weekly_days: WEEKDAY_CODES, // Monday through Friday
      };

    default:
      return undefined;
  }
}

/**
 * Maps a meeting recurrence object back to form value
 */
export function mapRecurrenceToFormValue(recurrence: MeetingRecurrence | null | undefined): string {
  if (!recurrence) {
    return 'none';
  }

  switch (recurrence.type) {
    case RecurrenceType.DAILY:
      return 'daily';
    case RecurrenceType.WEEKLY:
      return recurrence.weekly_days === WEEKDAY_CODES ? 'weekdays' : 'weekly';
    case RecurrenceType.MONTHLY:
      return recurrence.monthly_week === -1 ? 'monthly_last' : 'monthly_nth';
    default:
      return 'none';
  }
}

/**
 * Formats a duration in seconds into a human-readable string.
 * Examples: 90s → "1m", 3720s → "1h 2m", 30s → "< 1m"
 */
export function formatDuration(seconds: number): string {
  if (seconds < 60) return '< 1m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/**
 * Short relative-time label suitable for inline status text ("just now",
 * "12s ago", "5 min ago", "2 hr ago", "3 days ago"). Coarser than a full
 * `formatDistanceToNow` — meant for autosave indicators and similar UI.
 */
export function formatRelativeTime(date: Date): string {
  const timestamp = date.getTime();
  if (!Number.isFinite(timestamp)) {
    return 'unknown';
  }
  // Derive each unit from diffMs with floor so 59m 31s reads "59 min ago", not "1 hr ago".
  const diffMs = Date.now() - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.floor(diffMs / 3_600_000);
  if (diffHr < 24) return `${diffHr} hr ago`;
  const diffDay = Math.floor(diffMs / 86_400_000);
  return `${diffDay} day${diffDay === 1 ? '' : 's'} ago`;
}

/** Compact age for timelines: "Today", "3d ago", "2w ago", "5mo ago", "1y ago". */
export function formatCompactRelativeTime(date: Date, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - date.getTime()) / MS_IN_DAY);
  if (!Number.isFinite(days)) return '';
  if (days < 1) return 'Today';
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

/** Short date label for range previews, e.g. "Apr 18, 2026". */
export function formatShortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** Guards {@link formatMemberSince} against JS's lenient `Date` parser accepting non-ISO input (e.g. `'2023'`, `'1'`) — captures y/m/d for the round-trip check below. */
const ISO_DATE_PREFIX_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;

/** The account-creation date behind the "Member since" labels, or null when it fails a check {@link formatMemberSince} lists. */
function parseMemberSince(iso: string | null | undefined): Date | null {
  const match = iso ? ISO_DATE_PREFIX_PATTERN.exec(iso) : null;
  if (!match) {
    return null;
  }
  const date = parseISODateString(iso);
  if (!date || Number.isNaN(date.getTime()) || date.getUTCFullYear() < 1990) {
    return null;
  }
  const [, year, month, day] = match;
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() + 1 !== Number(month) || date.getUTCDate() !== Number(day)) {
    return null;
  }
  return date;
}

/**
 * "Member since" label, e.g. "Mar 2023", for an account-creation ISO timestamp. Returns '' when
 * absent, non-ISO, unparseable, before 1990 (a pre-1990 result means the upstream sent a zero-time
 * sentinel, e.g. Go's zero `time.Time` — `'0001-01-01T00:00:00Z'` — never a real join date), or an
 * impossible calendar date (`Date` normalizes e.g. `'2023-02-31'` to Mar 3 instead of rejecting it,
 * so the parsed y/m/d must round-trip to the input's digits) so callers can hide the field rather
 * than show a placeholder or a silently-shifted date. Pins `timeZone: 'UTC'` like
 * {@link formatShortDate} so the month doesn't shift for viewers west of UTC. Assumes `iso` is
 * UTC-normalized (`Z`-terminated, as every current caller sends) — a non-UTC offset whose UTC
 * calendar day differs from the input digits fails the round-trip check and is hidden rather than
 * shifted.
 */
export function formatMemberSince(iso: string | null | undefined): string {
  return parseMemberSince(iso)?.toLocaleDateString('en-US', { year: 'numeric', month: 'short', timeZone: 'UTC' }) ?? '';
}

/** "Member since" as a full date, e.g. "March 14, 2013", hidden ('') on the same inputs as {@link formatMemberSince}. */
export function formatMemberSinceDate(iso: string | null | undefined): string {
  return parseMemberSince(iso)?.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }) ?? '';
}

/**
 * "Mon YYYY" for the year and month a date string starts with, e.g. "Mar 2026" for `'2026-03-01'` or
 * `'2026-03-01T00:00:00Z'`, read as written so neither a date-only value nor a UTC timestamp moves to another month in
 * the viewer's time zone. Returns '' for a value that doesn't start with `YYYY-MM`.
 */
export function formatYearMonth(value: string | null | undefined): string {
  const match = value ? /^(\d{4})-(\d{2})/.exec(value) : null;
  if (!match) return '';
  const month = Number(match[2]);
  if (month < 1 || month > 12) return '';
  return new Date(Date.UTC(Number(match[1]), month - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Today's date as `YYYYMMDD` in the caller's local timezone — for stamping CSV/report export
 * filenames. Deliberately local, not `toISOString()` (which reports the UTC date and stamps
 * tomorrow's date for any viewer west of UTC exporting in the evening).
 */
export function localDateStamp(): string {
  return toLocalDateOnlyString(new Date()).replace(/-/g, '');
}

/**
 * Short relative-time label for a future instant ("in 5 min", "in 2 hr", "in
 * 3 days") — the forward-looking counterpart to `formatRelativeTime`, which
 * only reads correctly for past instants (negative diffs there collapse to
 * "just now"). Meant for scheduling summaries, not live countdowns.
 */
export function formatFutureRelativeTime(date: Date): string {
  const timestamp = date.getTime();
  if (!Number.isFinite(timestamp)) {
    return 'unknown';
  }
  const diffMs = timestamp - Date.now();
  if (diffMs <= 0) return 'now';
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'in less than a minute';
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 60) return `in ${diffMin} min`;
  const diffHr = Math.floor(diffMs / 3_600_000);
  if (diffHr < 24) return `in ${diffHr} hr`;
  const diffDay = Math.floor(diffMs / 86_400_000);
  return `in ${diffDay} day${diffDay === 1 ? '' : 's'}`;
}

/**
 * Parses a date-only `YYYY-MM-DD` string into the UTC midnight instant it represents, or `null`
 * when it is not a real date.
 *
 * Parts are parsed explicitly rather than handed to `new Date(iso)` and read back with plain
 * (local) getters — that combination renders UTC midnight in local time, a day early for anyone
 * west of Greenwich. Every caller that needs a `Date` for a date-only value shares this parse
 * (`formatIsoDateLabel` below, and `formatFormationAnnouncementLabel`'s formation countdowns) so a
 * single date-only value can never resolve to two different calendar days on the same page. The
 * range and round-trip checks matter because `Date.UTC` silently rolls invalid parts over: month
 * 13 becomes January of the next year, Feb 31 becomes March 3rd, and years 0–99 remap into the
 * 1900s. Returning `null` makes bad warehouse data visible instead of plausible.
 */
export function parseIsoDateAsUtcMidnight(iso: string): Date | null {
  // Shape-checked first: splitting alone accepts trailing junk, so "2026-07-14-extra" would parse
  // to a valid-looking date and pass every check below.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split('-').map(Number);
  if (!year || !month || !day) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return parsed;
}

/**
 * Formats a date-only `YYYY-MM-DD` string as "Jul 14, 2026", or returns the input unchanged when
 * it is not a real date (see `parseIsoDateAsUtcMidnight` for why the parse is UTC-anchored).
 */
export function formatIsoDateLabel(iso: string): string {
  const parsed = parseIsoDateAsUtcMidnight(iso);
  if (!parsed) return iso;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * `formatIsoDateLabel` without the year — "Aug 31" — for a compact due-date segment (#2732, the
 * Me-lens pending-action row). Returns `null` rather than echoing a malformed input: on that row an
 * unparsed string would read as a due date, so the caller drops the segment instead.
 */
export function formatIsoDateShortLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = parseIsoDateAsUtcMidnight(iso);
  if (!parsed) return null;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** `formatIsoDateLabel`, with a `'Not set'` fallback for an absent date — shared by the project dashboard's Formation subtitle and the Formation sidebar card (GH-1955). */
export function formatAnnouncementDateLabel(date: string | null | undefined): string {
  if (!date) return 'Not set';
  // The summary read sends a UTC-midnight timestamp ("2026-06-01T00:00:00Z"); keep its calendar date as-is, so no timezone shifts it.
  const calendarDate = /^(\d{4}-\d{2}-\d{2})T/.exec(date)?.[1];
  return formatIsoDateLabel(calendarDate ?? date);
}

/**
 * Render a HubSpot `updatedAt` for a marketing-email row.
 *
 * Two templates routinely share a name, so without a date two same-name rows are visually
 * identical and an operator cannot tell which one they are cloning.
 *
 * Returns '' rather than a placeholder when the field is absent: `updatedAt` is optional on the
 * interface, and a dash in the metadata line would read as a value the portal reported. HubSpot
 * also sends a date-only form, which `new Date` would parse as UTC midnight and render as the
 * previous day in western timezones — normalising to local midnight avoids the off-by-one.
 */
export function formatHubSpotUpdatedAt(value: string | undefined): string {
  if (!value) return '';

  // A date-only value goes through formatIsoDateLabel, which ROUND-TRIPS year/month/day.
  // Shape-checking alone is not enough: `2026-02-31` matches the pattern, and JS silently
  // rolls the excess day into the next month, so `isNaN` never fires and the picker renders
  // a confident "Mar 3, 2026" for a date that does not exist. An operator uses this value to
  // tell two same-named templates apart, so a fabricated date is worse than none.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const label = formatIsoDateLabel(value);
    // formatIsoDateLabel returns its input unchanged when it rejects; render nothing rather
    // than echoing a raw ISO string into a metadata line that reads as a portal value.
    return label === value ? '' : label;
  }

  // A TIMESTAMP carries the same hazard as the date-only form, and the earlier fix guarded only
  // the latter: `new Date('2026-02-31T10:00:00Z')` rolls over to Mar 3 exactly as the bare date
  // does, so the fabrication survived in this branch while the spec pinned the other one. Split
  // the date portion off and round-trip it through the same validator before formatting.
  const datePart = value.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart) && formatIsoDateLabel(datePart) === datePart) {
    // formatIsoDateLabel echoes its input when it rejects, so an equal result means the calendar
    // date does not exist — Feb 31st, year 0001, and the like.
    return '';
  }
  const date = new Date(value);
  if (isNaN(date.getTime())) return '';
  // Pinned to UTC for the same reason the date-only branch is: without an explicit `timeZone`,
  // `toLocaleDateString` renders in the HOST zone, and this is an SSR app. A timestamp near
  // midnight then formats to one date in the Node process and another in the browser, so the row
  // text and its accessible label both change during hydration. Pinning also keeps the two
  // branches agreeing: `2026-08-14` and `2026-08-14T23:30:00Z` must not render different days.
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Snowflake `TIMESTAMP_NTZ` values arrive zone-less and space-separated (`2026-08-01 15:30:00`), which
 * `new Date()` parses as browser-local — skewing display ages and any comparison against a real instant
 * by the viewer's offset. Normalize that exact shape to explicit-UTC ISO; anything else (already-ISO,
 * zoned, or invalid) passes through unchanged so `new Date()` keeps its native behavior for it.
 */
export function normalizeSnowflakeTimestamp(timestamp: string): string {
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(timestamp)) return timestamp;
  return `${timestamp.replace(' ', 'T')}Z`;
}

/** Long-form relative-time label ("Just now", "5 minutes ago", "3 weeks ago"). Returns '' for missing/invalid input; re-evaluate on a tick to refresh (e.g. MENTION_TIME_TICK_INTERVAL_MS). */
export function timeAgo(timestamp: string): string {
  if (!timestamp) return '';

  const then = new Date(timestamp);
  if (isNaN(then.getTime())) return '';

  const diffMs = Math.max(0, Date.now() - then.getTime());
  const diffMinutes = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  const diffWeeks = Math.floor(diffDays / 7);
  const diffMonths = Math.floor(diffDays / 30);
  const diffYears = Math.floor(diffDays / 365);

  const pluralize = (value: number, unit: string): string => `${value} ${unit}${value === 1 ? '' : 's'} ago`;

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return pluralize(diffMinutes, 'minute');
  if (diffHours < 24) return pluralize(diffHours, 'hour');
  if (diffDays < 7) return pluralize(diffDays, 'day');
  if (diffDays < 30) return pluralize(diffWeeks, 'week');
  // Gate on days, not months: 360–364 days is 12 "30-day months" but still 0 years.
  if (diffDays < 365) return pluralize(diffMonths, 'month');
  return pluralize(diffYears, 'year');
}
