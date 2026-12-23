// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  addMinutesToDate,
  dateOnlyToUtcMidnightIso,
  daysUntilInTimezone,
  detectBrowserTimezoneOption,
  findSameWallClockZone,
  formatAnnouncementDateLabel,
  formatCompactRelativeTime,
  formatIsoDateLabel,
  formatIsoDateShortLabel,
  formatMemberSince,
  formatMemberSinceDate,
  formatYearMonth,
  formatTo12HourInTimezone,
  formatVoteDeadline,
  getLongTimezoneName,
  getStartOfNextDayInTimezone,
  getTimezoneAbbreviation,
  isLocalDateOnlyString,
  isSameMinute,
  localDateStamp,
  normalizeSnowflakeTimestamp,
  parseIsoDateAsUtcMidnight,
  parseLocalDateString,
  timeAgo,
  toLocalDateOnlyString,
  toZonedDateCarrier,
  tryParseLocalDateString,
  wallTimeExistsInTimezone,
} from './date-time.utils';

/**
 * The fallback contract is the whole point of this helper: anything that is not a real
 * `YYYY-MM-DD` date comes back untouched, so bad warehouse data reads as obviously broken rather
 * than as a plausible wrong date. Each case below is a way `Date.UTC` will happily invent one.
 */
describe('formatIsoDateLabel', () => {
  it('formats a real date', () => {
    expect(formatIsoDateLabel('2026-07-14')).toBe('Jul 14, 2026');
    expect(formatIsoDateLabel('2026-12-31')).toBe('Dec 31, 2026');
  });

  // Date.UTC rolls out-of-range parts over: month 13 lands in the next January.
  it('returns the input for out-of-range parts', () => {
    expect(formatIsoDateLabel('2026-13-45')).toBe('2026-13-45');
    expect(formatIsoDateLabel('2026-00-10')).toBe('2026-00-10');
  });

  // In range but not a real date — Feb 31 becomes March 3rd, which only a round-trip catches.
  it('returns the input for a date that does not exist', () => {
    expect(formatIsoDateLabel('2026-02-31')).toBe('2026-02-31');
  });

  // Date.UTC remaps years 0–99 into the 1900s, so 0001-01-01 would render as "Jan 1, 1901".
  it('returns the input for a two-digit-mapped year', () => {
    expect(formatIsoDateLabel('0001-01-01')).toBe('0001-01-01');
    expect(formatIsoDateLabel('0099-05-05')).toBe('0099-05-05');
  });

  // Splitting on '-' alone ignores trailing junk, so the shape has to be checked first.
  it('returns the input when the string is not exactly YYYY-MM-DD', () => {
    expect(formatIsoDateLabel('2026-07-14-extra')).toBe('2026-07-14-extra');
    expect(formatIsoDateLabel('2026-7-4')).toBe('2026-7-4');
    expect(formatIsoDateLabel('not-a-date')).toBe('not-a-date');
    expect(formatIsoDateLabel('')).toBe('');
  });

  // Parts are parsed explicitly rather than via new Date(iso), which renders UTC midnight in local
  // time — a day early for anyone west of Greenwich.
  it('does not drift across time zones', () => {
    expect(formatIsoDateLabel('2026-01-01')).toBe('Jan 1, 2026');
  });
});

describe('formatYearMonth', () => {
  it.each([
    ['2026-03-01', 'Mar 2026'],
    ['2026-03-01T00:00:00Z', 'Mar 2026'],
    ['2026-12-31T23:59:59Z', 'Dec 2026'],
    ['2026-13-01', ''],
    ['March 2026', ''],
    [undefined, ''],
  ])('formats %s as %j', (value, expected) => {
    expect(formatYearMonth(value)).toBe(expected);
  });
});

// Empty/unparseable input returns '' so callers can hide the field, never show a placeholder.
describe('formatMemberSinceDate', () => {
  it('formats the account-creation date as a full date in UTC', () => {
    expect(formatMemberSinceDate('2013-03-14T23:30:00Z')).toBe('March 14, 2013');
  });

  it('hides what formatMemberSince hides', () => {
    expect(formatMemberSinceDate('0001-01-01T00:00:00Z')).toBe('');
    expect(formatMemberSinceDate('2023-02-31T00:00:00Z')).toBe('');
    expect(formatMemberSinceDate(undefined)).toBe('');
  });
});

describe('formatMemberSince', () => {
  it('formats a valid ISO timestamp as "Mon YYYY" in UTC', () => {
    expect(formatMemberSince('2023-03-15T10:00:00Z')).toBe('Mar 2023');
  });

  it('returns empty string for an empty string', () => {
    expect(formatMemberSince('')).toBe('');
  });

  it('returns empty string for null', () => {
    expect(formatMemberSince(null)).toBe('');
  });

  it('returns empty string for undefined', () => {
    expect(formatMemberSince(undefined)).toBe('');
  });

  it('returns empty string for a malformed date string', () => {
    expect(formatMemberSince('not-a-date')).toBe('');
  });

  // Go's zero time.Time sentinel — never a real join date.
  it('returns empty string for a zero-time sentinel', () => {
    expect(formatMemberSince('0001-01-01T00:00:00Z')).toBe('');
  });

  // JS's lenient Date parser accepts these as plausible-but-wrong dates; the ISO-prefix guard rejects them.
  it('returns empty string for non-ISO strings Date would otherwise parse leniently', () => {
    expect(formatMemberSince('1')).toBe('');
    expect(formatMemberSince('2023')).toBe('');
    expect(formatMemberSince('12/31/2022')).toBe('');
  });

  // Date normalizes impossible calendar dates (Feb 31 -> Mar 3) instead of rejecting them.
  it('returns empty string for an impossible calendar date', () => {
    expect(formatMemberSince('2023-02-31T00:00:00Z')).toBe('');
    expect(formatMemberSince('2023-04-31T00:00:00Z')).toBe('');
  });

  // Documents the UTC-normalized-input contract: offset timestamps whose UTC day
  // differs from the input digits are hidden rather than shifted.
  it('returns empty string for an offset timestamp whose UTC day differs from the input digits', () => {
    expect(formatMemberSince('2023-03-01T00:30:00+05:00')).toBe('');
  });
});

/**
 * The shared parse `formatIsoDateLabel` and `formatFormationAnnouncementLabel` both build on
 * (GH-1958 follow-up: the checklist header and the dashboard subtitle were once a calendar day
 * apart because the readiness strip built its own unpinned `new Date(iso)` instead of sharing
 * this parse).
 */
describe('parseIsoDateAsUtcMidnight', () => {
  it('parses a date-only string to UTC midnight, not local midnight', () => {
    const parsed = parseIsoDateAsUtcMidnight('2026-03-23');
    expect(parsed).not.toBeNull();
    expect(parsed?.toISOString()).toBe('2026-03-23T00:00:00.000Z');
  });

  it('returns null for a date that does not exist', () => {
    expect(parseIsoDateAsUtcMidnight('2026-02-31')).toBeNull();
  });

  it('returns null for out-of-range parts', () => {
    expect(parseIsoDateAsUtcMidnight('2026-13-45')).toBeNull();
  });

  it('returns null when the string is not exactly YYYY-MM-DD', () => {
    expect(parseIsoDateAsUtcMidnight('not-a-date')).toBeNull();
    expect(parseIsoDateAsUtcMidnight('')).toBeNull();
  });
});

/**
 * The unit thresholds use approximate month (30d) and year (365d) divisors, so the branch
 * boundaries are where they disagree — a 360-day gap is 12 "months" but 0 years.
 */
describe('normalizeSnowflakeTimestamp', () => {
  it('converts the zone-less space-separated Snowflake shape to explicit-UTC ISO', () => {
    expect(normalizeSnowflakeTimestamp('2026-08-01 15:30:00')).toBe('2026-08-01T15:30:00Z');
  });

  it('preserves fractional seconds', () => {
    expect(normalizeSnowflakeTimestamp('2026-08-01 15:30:00.123')).toBe('2026-08-01T15:30:00.123Z');
  });

  it('passes through values that already carry T or zone information', () => {
    expect(normalizeSnowflakeTimestamp('2026-08-01T15:30:00Z')).toBe('2026-08-01T15:30:00Z');
    expect(normalizeSnowflakeTimestamp('2026-08-01T15:30:00+05:00')).toBe('2026-08-01T15:30:00+05:00');
    expect(normalizeSnowflakeTimestamp('2026-08-01T15:30:00')).toBe('2026-08-01T15:30:00');
  });

  it('passes through empty and invalid input unchanged', () => {
    expect(normalizeSnowflakeTimestamp('')).toBe('');
    expect(normalizeSnowflakeTimestamp('not-a-date')).toBe('not-a-date');
  });

  // The whole point: new Date() would otherwise parse the zone-less form as browser-local.
  it('makes the converted value parse as UTC', () => {
    expect(new Date(normalizeSnowflakeTimestamp('2026-08-01 15:30:00')).getTime()).toBe(Date.UTC(2026, 7, 1, 15, 30, 0));
  });
});

describe('timeAgo', () => {
  const NOW = Date.UTC(2026, 0, 1);
  const daysAgo = (days: number): string => new Date(NOW - days * 86_400_000).toISOString();

  afterEach(() => vi.useRealTimers());

  const freeze = (): void => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  };

  it('reports months, not "0 years", just under a year', () => {
    freeze();
    expect(timeAgo(daysAgo(360))).toBe('12 months ago');
    expect(timeAgo(daysAgo(364))).toBe('12 months ago');
  });

  it('switches to years at 365 days', () => {
    freeze();
    expect(timeAgo(daysAgo(365))).toBe('1 year ago');
    expect(timeAgo(daysAgo(800))).toBe('2 years ago');
  });

  it('covers the smaller units', () => {
    freeze();
    expect(timeAgo(new Date(NOW - 30_000).toISOString())).toBe('Just now');
    expect(timeAgo(new Date(NOW - 5 * 60_000).toISOString())).toBe('5 minutes ago');
    expect(timeAgo(new Date(NOW - 3 * 3_600_000).toISOString())).toBe('3 hours ago');
    expect(timeAgo(daysAgo(1))).toBe('1 day ago');
    expect(timeAgo(daysAgo(14))).toBe('2 weeks ago');
    expect(timeAgo(daysAgo(60))).toBe('2 months ago');
  });

  it('returns an empty string for missing or unparseable input', () => {
    expect(timeAgo('')).toBe('');
    expect(timeAgo('not-a-date')).toBe('');
  });
});

describe('localDateStamp', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('stamps the local calendar date, not the UTC date', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    vi.useFakeTimers();
    // Still Aug 24 in America/Los_Angeles (UTC-7 in August) — this is exactly the case
    // `toISOString().slice(0, 10)` gets wrong, reporting the UTC date (Aug 25) instead.
    vi.setSystemTime(new Date('2026-08-25T02:30:00Z'));

    expect(localDateStamp()).toBe('20260824');
  });

  it('zero-pads single-digit months and days', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-05T20:00:00Z'));

    expect(localDateStamp()).toBe('20260105');
  });
});

describe('formatVoteDeadline', () => {
  // 2026-11-16T01:00Z is Nov 15, 5:00 PM in Los Angeles (PST, UTC-8) and 8:00 PM in New York (EST, UTC-5).
  const INSTANT = '2026-11-16T01:00:00.000Z';

  it('renders the deadline in the vote timezone', () => {
    expect(formatVoteDeadline(INSTANT, 'America/New_York')).toBe('Nov 15, 2026 8:00 PM EST');
  });

  it('falls back to Pacific for legacy votes with no stored zone', () => {
    expect(formatVoteDeadline(INSTANT, null)).toBe('Nov 15, 2026 5:00 PM PST');
    expect(formatVoteDeadline(INSTANT)).toBe('Nov 15, 2026 5:00 PM PST');
  });

  it('falls back to Pacific for an unparseable zone rather than throwing', () => {
    expect(formatVoteDeadline(INSTANT, 'Not/AZone')).toBe('Nov 15, 2026 5:00 PM PST');
  });

  it('returns an empty string for missing or invalid input', () => {
    expect(formatVoteDeadline(null)).toBe('');
    expect(formatVoteDeadline('not-a-date', 'America/New_York')).toBe('');
  });

  it.each([
    ['Europe/Lisbon', '2027-01-15T12:00:00.000Z', 'Jan 15, 2027 12:00 PM UTC'],
    ['Atlantic/Azores', '2027-07-15T12:00:00.000Z', 'Jul 15, 2027 12:00 PM UTC'],
  ])('shows a zero-offset zone with no abbreviation (%s) as UTC, not GMT+0 (#4767)', (zone, instant, expected) => {
    expect(formatVoteDeadline(instant, zone)).toBe(expected);
  });

  it('leaves zero-offset zones that have an abbreviation, and non-zero offsets, unchanged', () => {
    expect(formatVoteDeadline('2027-01-15T12:00:00.000Z', 'Europe/London')).toBe('Jan 15, 2027 12:00 PM GMT');
    expect(formatVoteDeadline('2027-07-15T12:00:00.000Z', 'Europe/London')).toBe('Jul 15, 2027 1:00 PM GMT+1');
    expect(formatVoteDeadline('2027-01-15T12:00:00.000Z', 'UTC')).toBe('Jan 15, 2027 12:00 PM UTC');
  });
});

describe('getLongTimezoneName', () => {
  // Same instant as formatVoteDeadline above: Nov 15, 2026 5:00 PM in Los Angeles.
  const INSTANT = '2026-11-16T01:00:00.000Z';

  it('returns the long name for the given zone', () => {
    expect(getLongTimezoneName(INSTANT, 'America/New_York')).toBe('Eastern Standard Time');
  });

  it('reads the name at the deadline instant, so DST votes show the daylight name', () => {
    expect(getLongTimezoneName(INSTANT, 'America/Los_Angeles')).toBe('Pacific Standard Time');
    expect(getLongTimezoneName('2026-07-16T01:00:00.000Z', 'America/Los_Angeles')).toBe('Pacific Daylight Time');
  });

  it('falls back to Pacific for legacy votes with no stored zone', () => {
    expect(getLongTimezoneName(INSTANT, null)).toBe('Pacific Standard Time');
    expect(getLongTimezoneName(INSTANT)).toBe('Pacific Standard Time');
  });

  it('falls back to Pacific for an unparseable zone rather than throwing', () => {
    expect(getLongTimezoneName(INSTANT, 'Not/AZone')).toBe('Pacific Standard Time');
  });

  it('returns an empty string for missing or invalid input', () => {
    expect(getLongTimezoneName(null)).toBe('');
    expect(getLongTimezoneName('not-a-date', 'America/New_York')).toBe('');
  });
});

describe('daysUntilInTimezone', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // Noon UTC on Aug 11; the due instant is Aug 11 11:59 PM Pacific but Aug 12 in UTC —
  // the one case where the zone decides whether a vote closes "today" or "tomorrow".
  it('counts day boundaries in the given zone, not the host zone', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-11T12:00:00Z'));
    const due = '2026-08-12T06:59:00.000Z';

    expect(daysUntilInTimezone(due, 'America/Los_Angeles')).toBe(0);
    expect(daysUntilInTimezone(due, 'UTC')).toBe(1);
  });

  it('falls back to Pacific when no zone is given', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-11T12:00:00Z'));

    expect(daysUntilInTimezone('2026-08-12T06:59:00.000Z', null)).toBe(0);
  });
});

describe('toLocalDateOnlyString', () => {
  it('formats a local-calendar date with zero-padded month and day', () => {
    expect(toLocalDateOnlyString(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('round-trips with parseLocalDateString', () => {
    expect(toLocalDateOnlyString(parseLocalDateString('2026-01-31'))).toBe('2026-01-31');
  });
});

// The Me-lens pending-action row's "due Aug 31" segment (#2732). Unlike `formatIsoDateLabel`, a
// bad value comes back as `null` so the caller can drop the segment — on that row a raw string
// would read as a due date, not as obviously broken data.
describe('formatIsoDateShortLabel', () => {
  it('formats a real date without the year', () => {
    expect(formatIsoDateShortLabel('2026-08-31')).toBe('Aug 31');
    expect(formatIsoDateShortLabel('2030-03-31')).toBe('Mar 31');
  });

  it('returns null for an absent value', () => {
    expect(formatIsoDateShortLabel(null)).toBeNull();
    expect(formatIsoDateShortLabel(undefined)).toBeNull();
    expect(formatIsoDateShortLabel('')).toBeNull();
  });

  it('returns null rather than a plausible wrong date for a malformed value', () => {
    expect(formatIsoDateShortLabel('not-a-date')).toBeNull();
    expect(formatIsoDateShortLabel('2026-13-40')).toBeNull();
    expect(formatIsoDateShortLabel('2026-02-30')).toBeNull();
  });
});

describe('tryParseLocalDateString', () => {
  it('parses a valid YYYY-MM-DD string', () => {
    expect(tryParseLocalDateString('2026-01-31')).toEqual(parseLocalDateString('2026-01-31'));
  });

  it('returns null instead of throwing for null, undefined, empty, or malformed input', () => {
    expect(tryParseLocalDateString(null)).toBeNull();
    expect(tryParseLocalDateString(undefined)).toBeNull();
    expect(tryParseLocalDateString('')).toBeNull();
    expect(tryParseLocalDateString('not-a-date')).toBeNull();
    expect(tryParseLocalDateString('2026-1-5')).toBeNull();
  });
});

// Visa request dates (#6052): the picked calendar day must reach user-service unchanged, which keeps
// only the UTC day of the RFC3339 value it receives.
describe('dateOnlyToUtcMidnightIso', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('turns a calendar date into UTC midnight', () => {
    expect(dateOnlyToUtcMidnightIso('1990-05-10')).toBe('1990-05-10T00:00:00.000Z');
  });

  it('returns null for empty input or a full timestamp', () => {
    expect(dateOnlyToUtcMidnightIso(null)).toBeNull();
    expect(dateOnlyToUtcMidnightIso(undefined)).toBeNull();
    expect(dateOnlyToUtcMidnightIso('')).toBeNull();
    expect(dateOnlyToUtcMidnightIso('1990-05-09T23:00:00.000Z')).toBeNull();
  });

  it('returns null for an impossible calendar date', () => {
    expect(dateOnlyToUtcMidnightIso('1990-02-31')).toBeNull();
    expect(dateOnlyToUtcMidnightIso('1990-13-01')).toBeNull();
  });

  it.each(['Africa/Lagos', 'Asia/Kolkata', 'Pacific/Auckland', 'America/Los_Angeles'])('keeps a date picked in %s on the same UTC day', (timeZone) => {
    vi.stubEnv('TZ', timeZone);
    const picked = new Date(1990, 4, 10);

    expect(dateOnlyToUtcMidnightIso(toLocalDateOnlyString(picked))).toBe('1990-05-10T00:00:00.000Z');
  });
});

// Gates which cached Snowflake `Date`s skip ISO normalization (server `isoDateReplacer`): only a bare
// DATE may pass; every timestamp shape, including Snowflake's own output format, must not.
describe('isLocalDateOnlyString', () => {
  it.each([
    ['2030-03-04', true],
    ['2030-03-04T00:00:00.000Z', false],
    ['2026-10-21 16:12:33.000 -0700', false],
    ['2030-3-4', false],
    ['', false],
    [null, false],
    [undefined, false],
    [20300304, false],
  ])('isLocalDateOnlyString(%s) → %s', (value, expected) => {
    expect(isLocalDateOnlyString(value)).toBe(expected);
  });
});

// The DST-gap cases pin a process timezone because the bug lives in the HOST zone, not the target
// zone: 2027-03-13T17:30Z is 2:30 AM on 2027-03-14 in Tokyo, a wall time that does not exist in
// America/New_York (spring forward at 2:00 AM that day). toZonedTime's host-local carrier
// normalized it to 3:30 — Intl DateTimeFormat parts with an explicit timeZone read it exactly.
describe('formatTo12HourInTimezone', () => {
  it('formats the wall time in the target zone, host-TZ independent', () => {
    // 2025-06-01T06:59Z is 2:59 AM in New York (EDT, UTC-4).
    expect(formatTo12HourInTimezone(new Date('2025-06-01T06:59:00.000Z'), 'America/New_York')).toBe('02:59 AM');
  });

  it('reads the target zone wall time even when it falls inside the host zone DST gap', () => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      expect(formatTo12HourInTimezone(new Date('2027-03-13T17:30:00.000Z'), 'Asia/Tokyo')).toBe('02:30 AM');
    } finally {
      // `process.env.TZ = previousTz` alone would coerce an originally-unset TZ into the string "undefined".
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });
});

describe('toZonedDateCarrier', () => {
  it('carries the target zone wall date at local noon, host-TZ independent', () => {
    // 2025-06-01T06:59Z is June 1 in New York (EDT, UTC-4).
    const carrier = toZonedDateCarrier(new Date('2025-06-01T06:59:00.000Z'), 'America/New_York');

    expect(carrier.getFullYear()).toBe(2025);
    expect(carrier.getMonth()).toBe(5);
    expect(carrier.getDate()).toBe(1);
    expect(carrier.getHours()).toBe(12);
  });

  it('carries the exact wall date when it falls inside the host zone DST gap', () => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const carrier = toZonedDateCarrier(new Date('2027-03-13T17:30:00.000Z'), 'Asia/Tokyo');

      expect(carrier.getFullYear()).toBe(2027);
      expect(carrier.getMonth()).toBe(2);
      expect(carrier.getDate()).toBe(14);
      expect(carrier.getHours()).toBe(12);
    } finally {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });

  it('falls back to the instant local calendar day at noon for an invalid zone', () => {
    const instant = new Date('2027-03-13T17:30:00.000Z');
    const carrier = toZonedDateCarrier(instant, 'Not/AZone');

    // Host-agnostic: both sides read the same host-local calendar fields of the instant.
    expect(carrier.getFullYear()).toBe(instant.getFullYear());
    expect(carrier.getMonth()).toBe(instant.getMonth());
    expect(carrier.getDate()).toBe(instant.getDate());
    expect(carrier.getHours()).toBe(12);
  });
});

/**
 * Pins the exact boundary a `<= 60_000` millisecond tolerance gets wrong (GH-4944 review feedback):
 * a genuine one-minute edit -- the smallest increment a time picker supports -- must count as a
 * real change, not get folded into "unchanged" alongside round-tripping seconds/ms noise.
 */
describe('isSameMinute', () => {
  it('treats sub-minute differences as the same minute (round-tripping noise)', () => {
    expect(isSameMinute('2026-11-11T20:00:00.000Z', '2026-11-11T20:00:45.000Z')).toBe(true);
  });

  it('treats an exact one-minute difference as a real change', () => {
    // The exact boundary a `<= 60_000` ms tolerance let through.
    expect(isSameMinute('2026-11-11T20:00:00.000Z', '2026-11-11T20:01:00.000Z')).toBe(false);
  });

  it('treats identical instants as the same minute', () => {
    expect(isSameMinute('2026-11-11T20:00:00.000Z', '2026-11-11T20:00:00.000Z')).toBe(true);
  });

  // Pins the DST fall-back collision review feedback caught: truncating with the local-time
  // `setSeconds` (rather than `setUTCSeconds`) reads and reconstructs through the host's
  // wall-clock fields, and the repeated local hour during a fall-back can make two UTC instants
  // a full hour apart reconstruct to the same result. 2027-11-07 05:30Z and 06:30Z are both
  // 1:30 AM America/New_York (once EDT, once EST, an hour apart in UTC) -- a real one-hour Start
  // time edit, not sub-minute noise, and must not be treated as unchanged.
  describe('across a DST fall-back transition', () => {
    const originalTz = process.env.TZ;

    afterEach(() => {
      process.env.TZ = originalTz;
    });

    it('does not collapse two UTC instants an hour apart that share a local wall-clock reading', () => {
      process.env.TZ = 'America/New_York';
      expect(isSameMinute('2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z')).toBe(false);
    });
  });
});

// Dates use the local constructor: the function reads host-local wall fields, so an ISO-string
// date would shift with the test machine's TZ (convention: vote.validators.spec.ts).
describe('wallTimeExistsInTimezone', () => {
  it('accepts a valid time just before a spring-forward gap', () => {
    // Mar 8 2026 1:59 AM exists in America/New_York — the gap starts at 2:00 AM.
    expect(wallTimeExistsInTimezone(new Date(2026, 2, 8), '1:59 AM', 'America/New_York')).toBe(true);
  });

  it('rejects a nonexistent time inside a spring-forward gap', () => {
    // Mar 8 2026 2:30 AM never happens in America/New_York — clocks jump 2:00 → 3:00.
    expect(wallTimeExistsInTimezone(new Date(2026, 2, 8), '2:30 AM', 'America/New_York')).toBe(false);
  });

  it('accepts a valid time just after a spring-forward gap', () => {
    expect(wallTimeExistsInTimezone(new Date(2026, 2, 8), '3:30 AM', 'America/New_York')).toBe(true);
  });

  it('accepts an ambiguous fall-back time that exists twice', () => {
    // Nov 1 2026 1:30 AM happens twice in America/New_York — it converges to a real instant.
    expect(wallTimeExistsInTimezone(new Date(2026, 10, 1), '1:30 AM', 'America/New_York')).toBe(true);
  });

  it('rejects an unparseable time', () => {
    expect(wallTimeExistsInTimezone(new Date(2026, 2, 8), '25:99 PM', 'America/New_York')).toBe(false);
  });

  it('rejects an invalid zone', () => {
    expect(wallTimeExistsInTimezone(new Date(2026, 2, 8), '2:30 AM', 'Not/AZone')).toBe(false);
  });

  it('validates a target-zone wall time that falls inside the HOST zone DST gap', () => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      // 2:30 AM on Mar 14 2027 does not exist in the host zone (New York spring forward) but
      // exists in Tokyo — the Intl-parts wall read must not be corrupted by the host gap.
      expect(wallTimeExistsInTimezone(new Date(2027, 2, 14), '2:30 AM', 'Asia/Tokyo')).toBe(true);
    } finally {
      // `process.env.TZ = previousTz` alone would coerce an originally-unset TZ into the string "undefined".
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });
});

describe('detectBrowserTimezoneOption', () => {
  // The reported zone is passed in, so no `Intl` stub is needed; `now` pins the sampled year.
  const june2026 = new Date('2026-06-01T00:00:00Z');

  it('returns the reported zone when it is one of the picker options', () => {
    expect(detectBrowserTimezoneOption(june2026, 'Europe/Berlin')).toBe('Europe/Berlin');
  });

  it('maps a legacy alias onto the picker option for the same zone', () => {
    expect(detectBrowserTimezoneOption(june2026, 'Asia/Calcutta')).toBe('Asia/Kolkata');
  });

  it('falls back to a listed zone that keeps the same wall-clock time all year', () => {
    expect(detectBrowserTimezoneOption(june2026, 'Europe/Lisbon')).toBe('Europe/London');
  });

  it('does not pair zones that share an offset only part of the year', () => {
    // Same offset as Europe/London in winter, but no DST: only UTC matches it all year.
    expect(detectBrowserTimezoneOption(june2026, 'Africa/Abidjan')).toBe('UTC');
  });

  it('returns null when no zone is reported', () => {
    expect(detectBrowserTimezoneOption(june2026, '')).toBeNull();
  });

  it('returns null when no picker option matches the reported zone', () => {
    expect(detectBrowserTimezoneOption(june2026, 'Antarctica/Troll')).toBeNull();
  });

  it('reads the browser zone when none is passed', () => {
    const reported = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(detectBrowserTimezoneOption(june2026)).toBe(detectBrowserTimezoneOption(june2026, reported));
  });
});

describe('findSameWallClockZone', () => {
  // Fixed, synthetic zones so the matching is tested independently of the runtime's tzdata: each is UTC+2 in
  // winter and UTC+3 in summer, differing only in the instant the clocks change.
  const hour = 60 * 60 * 1000;
  const reference = Date.UTC(2026, 2, 29, 1); // last Sunday of March, 01:00 UTC
  const springForward: Record<string, number> = {
    REF: reference,
    SAME: reference,
    HOUR_LATER: reference + hour,
    DAY_LATER: reference + 24 * hour,
  };
  const offsetAt = (zone: string, time: number): number => (time >= springForward[zone] ? 3 : 2) * hour;

  it('pairs a zone whose clocks change at the same instant', () => {
    expect(findSameWallClockZone('REF', 2026, ['HOUR_LATER', 'DAY_LATER', 'SAME'], offsetAt)).toBe('SAME');
  });

  it('does not pair zones whose clocks change an hour or a day apart', () => {
    expect(findSameWallClockZone('REF', 2026, ['HOUR_LATER', 'DAY_LATER'], offsetAt)).toBeNull();
  });
});

describe('getTimezoneAbbreviation', () => {
  it('returns the standard abbreviation in winter and the daylight one in summer', () => {
    expect(getTimezoneAbbreviation('2026-01-15T20:00:00Z', 'America/Los_Angeles')).toBe('PST');
    expect(getTimezoneAbbreviation('2026-07-15T20:00:00Z', 'America/Los_Angeles')).toBe('PDT');
  });

  it('resolves the abbreviation for the instant, across a DST boundary', () => {
    expect(getTimezoneAbbreviation('2026-03-08T09:59:00Z', 'America/Los_Angeles')).toBe('PST');
    expect(getTimezoneAbbreviation('2026-03-08T10:01:00Z', 'America/Los_Angeles')).toBe('PDT');
  });

  it('returns UTC for the UTC zone', () => {
    expect(getTimezoneAbbreviation('2026-01-15T20:00:00Z', 'UTC')).toBe('UTC');
  });

  it('falls back to the zone id for an invalid zone', () => {
    expect(getTimezoneAbbreviation('2026-01-15T20:00:00Z', 'Not/AZone')).toBe('Not/AZone');
  });

  it('returns an empty string for an invalid date', () => {
    expect(getTimezoneAbbreviation('not-a-date', 'America/New_York')).toBe('');
  });
});

describe('addMinutesToDate', () => {
  const originalTz = process.env['TZ'];

  afterEach(() => {
    // Assigning undefined would set the literal string "undefined".
    if (originalTz === undefined) {
      delete process.env['TZ'];
    } else {
      process.env['TZ'] = originalTz;
    }
  });

  it('adds the minutes, defaulting to 60', () => {
    expect(addMinutesToDate('2030-01-08T15:00:00Z', 45).toISOString()).toBe('2030-01-08T15:45:00.000Z');
    expect(addMinutesToDate('2030-01-08T15:00:00Z', null).toISOString()).toBe('2030-01-08T16:00:00.000Z');
  });

  it('keeps the length across a fall-back DST change in the viewer time zone', () => {
    process.env['TZ'] = 'America/New_York';

    // 1:30 EDT on the night clocks go back; 60 minutes later is 1:30 EST, 06:30Z.
    expect(addMinutesToDate('2027-11-07T05:30:00Z', 60).toISOString()).toBe('2027-11-07T06:30:00.000Z');
  });
});

describe('formatAnnouncementDateLabel timestamps (#7028)', () => {
  it('renders a UTC-midnight timestamp as its calendar date, unshifted', () => {
    expect(formatAnnouncementDateLabel('2026-06-01T00:00:00Z')).toBe('Jun 1, 2026');
    expect(formatAnnouncementDateLabel('2026-06-01T00:00:00.000+00:00')).toBe('Jun 1, 2026');
  });

  it('still handles a date-only value and an absent one', () => {
    expect(formatAnnouncementDateLabel('2026-06-01')).toBe('Jun 1, 2026');
    expect(formatAnnouncementDateLabel(null)).toBe('Not set');
  });
});

describe('getStartOfNextDayInTimezone (#6220)', () => {
  it.each([
    ['UTC', '2026-06-01T12:00:00Z', '2026-06-02T00:00:00.000Z'],
    // 23-hour spring-forward day, from noon and from 1ms before the midnight that starts it
    ['America/New_York', '2026-03-08T12:00:00Z', '2026-03-09T04:00:00.000Z'],
    ['America/New_York', '2026-03-08T04:59:59.999Z', '2026-03-08T05:00:00.000Z'],
    // 25-hour fall-back day
    ['America/New_York', '2026-11-01T12:00:00Z', '2026-11-02T05:00:00.000Z'],
    ['Asia/Kolkata', '2026-06-01T12:00:00Z', '2026-06-01T18:30:00.000Z'],
    ['Pacific/Kiritimati', '2026-06-01T12:00:00Z', '2026-06-02T10:00:00.000Z'],
    ['Pacific/Pago_Pago', '2026-06-01T12:00:00Z', '2026-06-02T11:00:00.000Z'],
    // DST starts at local midnight, so 00:00 never happens: the day starts at 01:00 -03 (fromZonedTime alone says 03:00Z, still Sept 5)
    ['America/Santiago', '2026-09-05T15:00:00Z', '2026-09-06T04:00:00.000Z'],
    // DST ends at local midnight, repeating 23:00–24:00
    ['America/Santiago', '2026-04-04T15:00:00Z', '2026-04-05T04:00:00.000Z'],
    ['Not/AZone', '2026-06-01T12:00:00Z', '2026-06-02T00:00:00.000Z'],
  ])('%s at %s ends the day at %s', (zone, now, expected) => {
    expect(new Date(getStartOfNextDayInTimezone(Date.parse(now), zone)).toISOString()).toBe(expected);
  });

  it('moves to the following day exactly at local midnight', () => {
    const midnight = Date.parse('2026-06-01T18:30:00Z');
    expect(getStartOfNextDayInTimezone(midnight - 1, 'Asia/Kolkata')).toBe(midnight);
    expect(getStartOfNextDayInTimezone(midnight, 'Asia/Kolkata')).toBe(Date.parse('2026-06-02T18:30:00Z'));
  });
});

describe('formatCompactRelativeTime', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

  it.each([
    [0, 'Today'],
    [1, '1d ago'],
    [6, '6d ago'],
    [7, '1w ago'],
    [29, '4w ago'],
    [30, '1mo ago'],
    [364, '12mo ago'],
    [365, '1y ago'],
    [800, '2y ago'],
  ])('%i days ago reads %s', (days, expected) => {
    expect(formatCompactRelativeTime(daysAgo(days), now)).toBe(expected);
  });

  it('returns an empty label for an invalid date', () => {
    expect(formatCompactRelativeTime(new Date('nope'), now)).toBe('');
  });
});
