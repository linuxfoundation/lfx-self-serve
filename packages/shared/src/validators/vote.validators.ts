// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { PollType } from '../enums/poll.enum';
import type { CommitteeReference } from '../interfaces/committee.interface';
import { combineDateTime, wallTimeExistsInTimezone } from '../utils/date-time.utils';
import { parseMajorityPercent } from '../utils/vote-majority.utils';
import { meekStvSeatsOptionsShortfall, parseMeekStvSeats } from '../utils/vote-meek-stv.utils';

/**
 * Validator that checks if a string value is non-empty after trimming whitespace.
 * Unlike Validators.required which passes for whitespace-only strings,
 * this validator ensures the value contains actual content.
 *
 * @returns ValidatorFn that returns { trimmedRequired: true } if invalid
 */
export function trimmedRequired(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;

    // Allow null/undefined to pass (use with Validators.required if needed)
    if (value === null || value === undefined) {
      return null;
    }

    // For strings, check trimmed length
    if (typeof value === 'string') {
      return value.trim().length > 0 ? null : { trimmedRequired: true };
    }

    // For non-strings, just check truthiness
    return value ? null : { trimmedRequired: true };
  };
}

/**
 * Validator that checks if a string value meets a minimum length after trimming whitespace.
 *
 * @param minLength - The minimum length the trimmed value must be
 * @returns ValidatorFn that returns { trimmedMinLength: { requiredLength, actualLength } } if invalid
 */
export function trimmedMinLength(minLength: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;

    // Allow null/undefined to pass (use with Validators.required if needed)
    if (value === null || value === undefined || value === '') {
      return null;
    }

    // For strings, check trimmed length
    if (typeof value === 'string') {
      const trimmedLength = value.trim().length;
      return trimmedLength >= minLength ? null : { trimmedMinLength: { requiredLength: minLength, actualLength: trimmedLength } };
    }

    return null;
  };
}

/**
 * Validator that checks if a CommitteeReference object is valid.
 * A valid CommitteeReference must have a 'uid' property that is a non-empty string.
 *
 * @returns ValidatorFn that returns { invalidCommittee: true } if invalid
 */
export function validCommitteeReference(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value as CommitteeReference | null | undefined;

    // Allow null/undefined to pass (use with Validators.required if needed)
    if (value === null || value === undefined) {
      return null;
    }

    // Check if it's an object with a valid uid
    if (typeof value !== 'object') {
      return { invalidCommittee: true };
    }

    // Check for required uid property
    if (!value.uid || typeof value.uid !== 'string' || value.uid.trim().length === 0) {
      return { invalidCommittee: true };
    }

    return null;
  };
}

/** Group validator: the vote close date/time must be in the future in the chosen timezone (same-day deadlines allowed). Mirrors futureDateTimeValidator with vote control names. */
export function voteDeadlineValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const formGroup = control as any; // FormGroup
    const closeDate = formGroup.get?.('close_date')?.value;
    const closeTime = formGroup.get?.('close_time')?.value;
    const timezone = formGroup.get?.('timezone')?.value;

    if (!closeDate || !closeTime || !timezone) {
      return null; // Don't validate if values are not set
    }

    const combinedDateTime = combineDateTime(closeDate, closeTime, timezone);
    if (!combinedDateTime) {
      return null; // Invalid time format
    }

    // A syntactically valid wall time can be nonexistent in the selected zone during the spring-forward
    // gap (e.g. Mar 8 2026 2:30 AM in America/New_York) — fromZonedTime normalizes it to a different
    // local time, so reject rather than store a deadline ~1h off the organizer's exact selection.
    if (!wallTimeExistsInTimezone(closeDate, closeTime, timezone)) {
      return { nonexistentWallTime: true };
    }

    // combinedDateTime is already the resolved UTC instant (fromZonedTime in combineDateTime), so
    // compare instants directly. Projecting both sides back to wall clocks accepts a past deadline
    // during the fall-back repeated hour: an ambiguous wall time resolves to its EARLIER occurrence,
    // which can be in the past while still reading later than the current wall clock (1:30 AM entered
    // at 1:10 AM EST on Nov 1 2026 resolves to 1:30 AM EDT — 40 minutes earlier).
    if (new Date(combinedDateTime).getTime() <= Date.now()) {
      return { futureDateTime: true };
    }

    return null;
  };
}

/**
 * Group validator for a Majority vote's rules (#6303): a rule set to Custom needs a whole number from 1 to 100.
 * Presets and None always pass, and non-Majority votes are never checked, so a hidden custom value never blocks them.
 * @returns ValidatorFn that returns `{ majorityRules: { quorum?: true, threshold?: true } }` if invalid
 */
export function majorityRulesValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (control.get('poll_type')?.value !== PollType.MAJORITY) {
      return null;
    }

    const isInvalidCustom = (choiceName: string, customName: string): boolean =>
      control.get(choiceName)?.value === 'custom' && parseMajorityPercent(control.get(customName)?.value) === null;

    const errors: { quorum?: true; threshold?: true } = {};
    if (isInvalidCustom('quorum_percentage', 'quorum_percentage_custom')) errors.quorum = true;
    if (isInvalidCustom('winning_threshold_percentage', 'winning_threshold_percentage_custom')) errors.threshold = true;

    return errors.quorum || errors.threshold ? { majorityRules: errors } : null;
  };
}

/**
 * Group validator for a Meek STV vote's Seats to fill (#6630): a whole number from 2 to 50, lower than the option count of every question.
 * Non-Meek STV votes are never checked, so a hidden seat value never blocks them. The options rule is skipped while the range is invalid.
 * @returns ValidatorFn that returns `{ meekStvSeats: { range?: true, options?: number[] } }` (one-based question numbers) if invalid
 */
export function meekStvSeatsValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    if (control.get('poll_type')?.value !== PollType.MEEK_STV) {
      return null;
    }

    const seats = control.get('num_winners')?.value;
    if (parseMeekStvSeats(seats) === null) {
      return { meekStvSeats: { range: true } };
    }

    const options = meekStvSeatsOptionsShortfall(control.get('questions')?.value, seats);
    return options.length > 0 ? { meekStvSeats: { options } } : null;
  };
}

/**
 * Group validator for the extend-deadline dialog: the new close date/time must be strictly later than
 * the vote's current end_time (not merely "in the future", per `voteDeadlineValidator` — an active
 * vote already has a future deadline, so "extend" must compare against it, not against now).
 */
export function voteExtendDeadlineValidator(currentEndTime: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const formGroup = control as any; // FormGroup
    const closeDate = formGroup.get?.('close_date')?.value;
    const closeTime = formGroup.get?.('close_time')?.value;
    const timezone = formGroup.get?.('timezone')?.value;

    if (!closeDate || !closeTime || !timezone) {
      return null; // Don't validate if values are not set
    }

    const combinedDateTime = combineDateTime(closeDate, closeTime, timezone);
    if (!combinedDateTime) {
      return null; // Invalid time format
    }

    if (!wallTimeExistsInTimezone(closeDate, closeTime, timezone)) {
      return { nonexistentWallTime: true };
    }

    const currentEndTimeMs = new Date(currentEndTime).getTime();
    if (new Date(combinedDateTime).getTime() <= currentEndTimeMs) {
      return { notAfterCurrentDeadline: true };
    }

    return null;
  };
}
