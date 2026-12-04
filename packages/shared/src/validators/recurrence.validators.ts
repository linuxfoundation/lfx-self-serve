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
 * Cross-field `ValidatorFn` for the meeting composer's top-level form group — reads `startDate` and
 * the nested `recurrence` group, and fails with `recurrenceStartDateMismatch` when
 * {@link recurrenceMatchesWallClockDate} does. Calls that directly, not {@link recurrenceMatchesStartDate}:
 * the composer's `startDate` is already a wall-clock carrier for the meeting's own timezone (hydrated
 * via `toZonedTime`, same as every other reader of this control), so zoning it again would double-shift
 * it whenever the browser's own timezone differs from the meeting's — see
 * {@link recurrenceMatchesWallClockDate}'s doc. `timezone` is only read as a readiness gate (the
 * organizer hasn't finished setting up the meeting until it's set), not passed into the check itself.
 * A no-op until `startDate`, `timezone` and `recurrence.type` are all set, so it never blocks an
 * in-progress create before the organizer has picked a pattern.
 */
export function recurrenceMatchesStartDateValidator(): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const startDate = group.get('startDate')?.value as Date | null;
    const timezone = group.get('timezone')?.value as string | null;
    const recurrence = group.get('recurrence')?.value as MeetingRecurrence | null;

    if (!startDate || !timezone || !recurrence?.type) {
      return null;
    }

    return recurrenceMatchesWallClockDate(startDate, recurrence) ? null : { recurrenceStartDateMismatch: true };
  };
}
