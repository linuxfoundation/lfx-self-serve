// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { RecurrenceType } from '../enums';
import type { MeetingRecurrence } from '../interfaces';
import { recurrenceMatchesStartDate, recurrenceMatchesStartDateValidator, recurrenceMatchesWallClockDate } from './recurrence.validators';

// ValidatorFn only reads control.get(...)?.value, so a bare nested-group stand-in is enough.
function group(values: { startDate?: Date | null; timezone?: string | null; recurrence?: Partial<MeetingRecurrence> | null }): AbstractControl {
  return {
    get: (name: string) => ({ value: (values as Record<string, unknown>)[name] }),
  } as unknown as AbstractControl;
}

function recurrence(overrides: Partial<MeetingRecurrence>): MeetingRecurrence {
  return { type: RecurrenceType.WEEKLY, repeat_interval: 1, ...overrides };
}

// Local-constructor dates: their getDay()/getDate() are deterministic regardless of the test
// runner's own system timezone — exactly the "already a wall-clock carrier" shape production passes
// (see recurrenceMatchesWallClockDate's doc). An ISO 'Z' string would make these tests depend on
// whatever TZ the runner happens to be in, which is the bug this suite exists to catch.
const wallClock = (year: number, month: number, day: number): Date => new Date(year, month - 1, day, 12, 0, 0);

describe('recurrenceMatchesWallClockDate', () => {
  it('matches daily recurrence regardless of date (nothing to check)', () => {
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 4), recurrence({ type: RecurrenceType.DAILY }))).toBe(true);
  });

  it('matches weekly recurrence when the date falls on one of weekly_days', () => {
    // 2026-12-04 is a Friday (Zoom weekday 6).
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 4), recurrence({ type: RecurrenceType.WEEKLY, weekly_days: '2,6' }))).toBe(true);
  });

  it('rejects weekly recurrence when the date is not one of weekly_days', () => {
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 4), recurrence({ type: RecurrenceType.WEEKLY, weekly_days: '2,3' }))).toBe(false);
  });

  it('passes weekly recurrence with no weekly_days set (nothing to check)', () => {
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 4), recurrence({ type: RecurrenceType.WEEKLY }))).toBe(true);
  });

  it('passes weekly recurrence when weekly_days is not a string (malformed input fails closed, not with a TypeError)', () => {
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 4), recurrence({ type: RecurrenceType.WEEKLY, weekly_days: 6 as unknown as string }))).toBe(true);
  });

  it('matches monthly_day when the date lands on that day of month', () => {
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 7), recurrence({ type: RecurrenceType.MONTHLY, monthly_day: 7 }))).toBe(true);
  });

  it('rejects monthly_day when the date lands on a different day of month', () => {
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 7), recurrence({ type: RecurrenceType.MONTHLY, monthly_day: 14 }))).toBe(false);
  });

  it("rejects monthly_week/monthly_week_day when the date's weekday is right but the ordinal is wrong (lfx-self-serve-ops#2143's incident shape)", () => {
    // 2026-12-07 is a Monday (Zoom weekday 2), and the 1st Monday of December 2026 — not the 2nd.
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 7), recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 2 }))).toBe(
      false
    );
  });

  it('matches monthly_week/monthly_week_day when both the weekday and the ordinal match', () => {
    // 2026-12-14 is the 2nd Monday of December 2026.
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 14), recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 2 }))).toBe(
      true
    );
  });

  it('rejects monthly_week/monthly_week_day when the weekday itself is wrong', () => {
    // 2026-12-14 is a Monday (Zoom weekday 2), not a Tuesday (Zoom weekday 3).
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 14), recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 3 }))).toBe(
      false
    );
  });

  it('matches monthly_week = -1 ("last") when the date is in the final 7 days of the month', () => {
    // 2026-12-28 is the last Monday of December 2026 (Dec has 31 days).
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 28), recurrence({ type: RecurrenceType.MONTHLY, monthly_week: -1, monthly_week_day: 2 }))).toBe(
      true
    );
  });

  it('rejects monthly_week = -1 ("last") when a later matching weekday still exists in the month', () => {
    // 2026-12-07 is a Monday but not the last one in December 2026.
    expect(recurrenceMatchesWallClockDate(wallClock(2026, 12, 7), recurrence({ type: RecurrenceType.MONTHLY, monthly_week: -1, monthly_week_day: 2 }))).toBe(
      false
    );
  });
});

describe('recurrenceMatchesStartDate (a genuine instant, zoned into timezone first)', () => {
  it('compares in the given IANA timezone, not the instant`s UTC calendar day', () => {
    // 2026-12-07T02:00:00Z is still 2026-12-06 (Sunday) in America/Los_Angeles (UTC-8 in December).
    const recurrenceSunday = recurrence({ type: RecurrenceType.WEEKLY, weekly_days: '1' });
    expect(recurrenceMatchesStartDate(new Date('2026-12-07T02:00:00Z'), 'America/Los_Angeles', recurrenceSunday)).toBe(true);
    expect(recurrenceMatchesStartDate(new Date('2026-12-07T02:00:00Z'), 'UTC', recurrenceSunday)).toBe(false);
  });

  it('matches a consistent monthly_week/monthly_week_day pattern once zoned', () => {
    expect(
      recurrenceMatchesStartDate(
        new Date('2026-12-14T17:00:00Z'),
        'America/New_York',
        recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 2 })
      )
    ).toBe(true);
  });
});

describe('recurrenceMatchesStartDateValidator', () => {
  const validate = recurrenceMatchesStartDateValidator();

  it('passes when startDate, timezone, or recurrence.type is missing (nothing to validate yet)', () => {
    expect(validate(group({ startDate: null, timezone: 'America/New_York', recurrence: recurrence({}) }))).toBeNull();
    expect(validate(group({ startDate: wallClock(2026, 12, 4), timezone: null, recurrence: recurrence({}) }))).toBeNull();
    expect(validate(group({ startDate: wallClock(2026, 12, 4), timezone: 'America/New_York', recurrence: null }))).toBeNull();
  });

  it('passes a consistent monthly_week/monthly_week_day pattern', () => {
    expect(
      validate(
        group({
          startDate: wallClock(2026, 12, 14),
          timezone: 'America/New_York',
          recurrence: recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 2 }),
        })
      )
    ).toBeNull();
  });

  it('fails an inconsistent monthly_week/monthly_week_day pattern with recurrenceStartDateMismatch', () => {
    expect(
      validate(
        group({
          startDate: wallClock(2026, 12, 7),
          timezone: 'America/New_York',
          recurrence: recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 2 }),
        })
      )
    ).toEqual({ recurrenceStartDateMismatch: true });
  });

  it("reads startDate's own local date directly, regardless of the timezone control's value — startDate is already a wall-clock carrier (GH-self-serve-ops#2143 follow-up: double-zoning bug)", () => {
    // 2026-12-14 is the 2nd Monday of December 2026 — consistent with the pattern below. If this were
    // re-zoned against `timezone` (as `recurrenceMatchesStartDate` does for a genuine instant), a
    // timezone far from the test runner's own would shift the effective day and wrongly fail this.
    const consistent = group({
      startDate: wallClock(2026, 12, 14),
      timezone: 'Pacific/Kiritimati', // UTC+14 — as far as a timezone gets from a typical CI runner's own zone.
      recurrence: recurrence({ type: RecurrenceType.MONTHLY, monthly_week: 2, monthly_week_day: 2 }),
    });
    expect(validate(consistent)).toBeNull();
  });
});
