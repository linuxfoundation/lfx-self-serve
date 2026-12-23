// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { RecurrenceType } from '../enums';
import type { MeetingRecurrence } from '../interfaces';
import { toZonedDateCarrier } from '../utils/date-time.utils';

type RecurrencePattern = Pick<MeetingRecurrence, 'type' | 'weekly_days' | 'monthly_day' | 'monthly_week' | 'monthly_week_day'>;

/**
 * Checks whether a start date falls on a day the recurrence pattern actually repeats on (e.g. a
 * `weekly_days` list, a `monthly_day`, or a `monthly_week`/`monthly_week_day` ordinal), reading
 * `wallDate`'s own `getDay()`/`getDate()` directly — no timezone conversion.
 * @description Ported from itx-service-zoom's `ValidateRecurrence` (itx-service-zoom#1102) and its
 * client-side PCC port (`lfx-pcc#3874`'s `recurrenceMatchesStartDate`) — kept in sync with both.
 * A mismatch (e.g. `start_date` on a 1st Monday while the pattern says "every 3 months on the 2nd
 * Monday") is what caused linuxfoundation/lfx-self-serve-ops#2143's incident: the meeting silently
 * displayed and resolved to two different dates across surfaces. `wallDate` must already carry the
 * date to check in its own local getters — a raw instant needs {@link toZonedDateCarrier} first (see
 * {@link recurrenceMatchesStartDate}); re-zoning an already-zoned carrier a second time double-shifts
 * it whenever the caller's own system timezone differs from the meeting's, which is exactly the
 * composer form's `startDate` (hydrated via `toZonedTime` so its local getters already read the
 * meeting's wall clock — see `meeting-composer-form.service.ts`'s `populateRecurrenceGroup`/hydration
 * and `composer-date-schedule.component.ts`, which both read `getDay()`/`getDate()` off it the same
 * way). Daily recurrence and a weekly pattern with no `weekly_days` set (not all UIs populate it)
 * always match — there is nothing to check.
 */
export function recurrenceMatchesWallClockDate(wallDate: Date, recurrence: RecurrencePattern): boolean {
  // Zoom's weekday numbering is 1=Sunday...7=Saturday; JS `getDay()` is 0=Sunday...6=Saturday.
  const zoomWeekday = wallDate.getDay() + 1;
  const dayOfMonth = wallDate.getDate();

  // `typeof` guard, not just truthiness: this also runs server-side against an unvalidated request
  // body (meeting.service.ts), where a direct API caller could send `weekly_days` as something other
  // than a string — `.split` would otherwise throw a TypeError instead of failing the check cleanly.
  if (recurrence.type === RecurrenceType.WEEKLY && typeof recurrence.weekly_days === 'string' && recurrence.weekly_days) {
    const allowedDays = recurrence.weekly_days.split(',').map((day) => Number(day));
    return allowedDays.includes(zoomWeekday);
  }

  if (recurrence.type === RecurrenceType.MONTHLY) {
    if (recurrence.monthly_day) {
      return dayOfMonth === recurrence.monthly_day;
    }

    if (recurrence.monthly_week && recurrence.monthly_week_day) {
      if (zoomWeekday !== recurrence.monthly_week_day) {
        return false;
      }
      if (recurrence.monthly_week === -1) {
        const daysInMonth = new Date(wallDate.getFullYear(), wallDate.getMonth() + 1, 0).getDate();
        return dayOfMonth + 7 > daysInMonth;
      }
      return Math.floor((dayOfMonth - 1) / 7) + 1 === recurrence.monthly_week;
    }
  }

  return true;
}

/**
 * {@link recurrenceMatchesWallClockDate}, for a `startDate` that is a genuine instant (e.g. a
 * meeting's `start_time` parsed with `new Date(...)`) rather than an already-zoned wall-clock
 * carrier — zones it into `timezone` first via {@link toZonedDateCarrier}. This is the BFF's shape
 * (`meeting.service.ts`); the composer form's `startDate` is already a carrier and must call
 * {@link recurrenceMatchesWallClockDate} directly instead — see that function's doc for why.
 */
export function recurrenceMatchesStartDate(startDate: Date, timezone: string, recurrence: RecurrencePattern): boolean {
  return recurrenceMatchesWallClockDate(toZonedDateCarrier(startDate, timezone), recurrence);
}

/**
 * Cross-field `ValidatorFn` for the meeting composer's top-level form group — fails with
 * `recurrenceStartDateMismatch` when {@link recurrenceMatchesWallClockDate} does for the group's
 * `recurrence` and whatever `resolveStartDate` reads.
 *
 * `resolveStartDate` defaults to the group's raw `startDate` control, but the composer's own caller
 * must override it: editing an entire series hydrates `startDate`/`startTime` from the *next
 * occurrence* (GH-4944), not the series' own `start_time`, and `prepareMeetingData()` substitutes
 * the true series origin back in when the organizer never touched those fields (see that method's
 * own doc for why). A next occurrence is allowed to diverge from the base pattern — that is what a
 * single-occurrence override is — so validating the raw displayed field would block an untouched,
 * perfectly consistent series purely because its next occurrence happens to be a moved one. The
 * caller must resolve the same value `prepareMeetingData()` will actually submit, already as a
 * wall-clock carrier (zone a genuine instant like the series origin via `toZonedDateCarrier` first;
 * the raw displayed `startDate` is already a carrier — see {@link recurrenceMatchesWallClockDate}'s
 * doc for why neither may be re-zoned twice).
 *
 * `timezone` is only read as a readiness gate (the organizer hasn't finished setting up the meeting
 * until it's set), not passed into the check itself. A no-op until the resolved start date,
 * `timezone` and `recurrence.type` are all set, so it never blocks an in-progress create before the
 * organizer has picked a pattern.
 */
export function recurrenceMatchesStartDateValidator(
  resolveStartDate: (group: AbstractControl) => Date | null = (group) => group.get('startDate')?.value ?? null
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const startDate = resolveStartDate(group);
    const timezone = group.get('timezone')?.value as string | null;
    const recurrence = group.get('recurrence')?.value as MeetingRecurrence | null;

    if (!startDate || !timezone || !recurrence?.type) {
      return null;
    }

    return recurrenceMatchesWallClockDate(startDate, recurrence) ? null : { recurrenceStartDateMismatch: true };
  };
}
