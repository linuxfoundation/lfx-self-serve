// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { RecurrenceType } from '../enums';
import type { MeetingRecurrence } from '../interfaces';
import { toZonedDateCarrier } from '../utils/date-time.utils';

/**
 * Checks whether a start date falls on a day the recurrence pattern actually repeats on (e.g. a
 * `weekly_days` list, a `monthly_day`, or a `monthly_week`/`monthly_week_day` ordinal).
 * @description Ported from itx-service-zoom's `ValidateRecurrence` (itx-service-zoom#1102) and its
 * client-side PCC port (`lfx-pcc#3874`'s `recurrenceMatchesStartDate`) — kept in sync with both.
 * A mismatch (e.g. `start_date` on a 1st Monday while the pattern says "every 3 months on the 2nd
 * Monday") is what caused linuxfoundation/lfx-self-serve-ops#2143's incident: the meeting silently
 * displayed and resolved to two different dates across surfaces. Comparison is done in the meeting's
 * own IANA timezone via {@link toZonedDateCarrier}, not the instant's UTC calendar day, because a
 * recurrence pattern describes a wall-clock date. Daily recurrence and a weekly pattern with no
 * `weekly_days` set (not all UIs populate it) always match — there is nothing to check.
 */
export function recurrenceMatchesStartDate(
  startDate: Date,
  timezone: string,
  recurrence: Pick<MeetingRecurrence, 'type' | 'weekly_days' | 'monthly_day' | 'monthly_week' | 'monthly_week_day'>
): boolean {
  const zoned = toZonedDateCarrier(startDate, timezone);
  // Zoom's weekday numbering is 1=Sunday...7=Saturday; JS `getDay()` is 0=Sunday...6=Saturday.
  const zoomWeekday = zoned.getDay() + 1;
  const dayOfMonth = zoned.getDate();

  if (recurrence.type === RecurrenceType.WEEKLY && recurrence.weekly_days) {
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
        const daysInMonth = new Date(zoned.getFullYear(), zoned.getMonth() + 1, 0).getDate();
        return dayOfMonth + 7 > daysInMonth;
      }
      return Math.floor((dayOfMonth - 1) / 7) + 1 === recurrence.monthly_week;
    }
  }

  return true;
}

/**
 * Cross-field `ValidatorFn` for the meeting composer's top-level form group — reads `startDate`,
 * `timezone`, and the nested `recurrence` group, and fails with `recurrenceStartDateMismatch` when
 * {@link recurrenceMatchesStartDate} does. A no-op until all three are set, so it never blocks an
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

    return recurrenceMatchesStartDate(startDate, timezone, recurrence) ? null : { recurrenceStartDateMismatch: true };
  };
}
