// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { ZOOM_EXPIRY_HORIZON_DAYS } from '../constants/meeting.constants';
import { combineDateTime, isDateTimeInFutureForTimezone } from '../utils/date-time.utils';

/**
 * Validator to ensure meeting date/time is in the future in the specified timezone
 */
export function futureDateTimeValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const formGroup = control as any; // FormGroup
    const startDate = formGroup.get?.('startDate')?.value;
    const startTime = formGroup.get?.('startTime')?.value;
    const timezone = formGroup.get?.('timezone')?.value;

    if (!startDate || !startTime || !timezone) {
      return null; // Don't validate if values are not set
    }

    // Combine the date and time with timezone awareness
    const combinedDateTime = combineDateTime(startDate, startTime, timezone);
    if (!combinedDateTime) {
      return null; // Invalid time format
    }

    // Check if the datetime is in the future for the specified timezone
    const isInFuture = isDateTimeInFutureForTimezone(combinedDateTime, timezone);

    if (!isInFuture) {
      return { futureDateTime: true };
    }

    return null;
  };
}

/**
 * Validator for a new meeting: the start must not be more than ZOOM_EXPIRY_HORIZON_DAYS ahead.
 * @description Zoom deletes a meeting that is not started for about 12 months. A new meeting has never been
 * started, so the limit is measured from now. Edit mode does not use this: an edit is measured from the
 * meeting's last start, which only the API can read, so the API's refusal is shown instead (PCC-1739).
 */
export function zoomExpiryHorizonValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const formGroup = control as any; // FormGroup
    const startDate = formGroup.get?.('startDate')?.value;
    const startTime = formGroup.get?.('startTime')?.value;
    const timezone = formGroup.get?.('timezone')?.value;

    if (!startDate || !startTime || !timezone) {
      return null; // Don't validate if values are not set
    }

    const combinedDateTime = combineDateTime(startDate, startTime, timezone);
    if (!combinedDateTime) {
      return null; // Invalid time format
    }

    const startMs = new Date(combinedDateTime).getTime();
    if (Number.isNaN(startMs)) {
      return null;
    }

    // Exactly the limit is allowed, which matches the API.
    return startMs > Date.now() + ZOOM_EXPIRY_HORIZON_DAYS * 24 * 60 * 60 * 1000 ? { zoomExpiryHorizon: true } : null;
  };
}

/**
 * Validator for edit mode - allows past dates only if they match the original meeting start time
 */
export function editModeDateTimeValidator(originalStartTime?: string): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const formGroup = control as any; // FormGroup
    const startDate = formGroup.get?.('startDate')?.value;
    const startTime = formGroup.get?.('startTime')?.value;
    const timezone = formGroup.get?.('timezone')?.value;

    if (!startDate || !startTime || !timezone) {
      return null; // Don't validate if values are not set
    }

    // Combine the date and time with timezone awareness
    const combinedDateTime = combineDateTime(startDate, startTime, timezone);
    if (!combinedDateTime) {
      return null; // Invalid time format
    }

    // Check if the datetime is in the future for the specified timezone
    const isInFuture = isDateTimeInFutureForTimezone(combinedDateTime, timezone);

    if (!isInFuture) {
      // If in the past, check if it matches the original start time
      if (originalStartTime) {
        // Compare the combined datetime with the original start time
        const originalDate = new Date(originalStartTime);
        const newDate = new Date(combinedDateTime);

        // Allow past date only if it matches the original (within 1 minute to account for formatting differences)
        const timeDifferenceMs = Math.abs(originalDate.getTime() - newDate.getTime());
        const oneMinuteMs = 60 * 1000;

        if (timeDifferenceMs <= oneMinuteMs) {
          return null; // Allow the original date/time even if in the past
        }
      }

      return { futureDateTime: true };
    }

    return null;
  };
}

/**
 * Validator to check if a time string is in valid 12-hour format
 */
export function timeFormatValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (!value) {
      return null; // Don't validate empty values
    }

    // Check if time matches 12-hour format (e.g., "12:45 AM" or "1:30 PM")
    const timeRegex = /^(0?[1-9]|1[0-2]):[0-5][0-9]\s*(AM|PM)$/i;
    if (!timeRegex.test(value)) {
      return { invalidTimeFormat: true };
    }

    return null;
  };
}

/**
 * Validator for meeting topic/title
 */
export function meetingTopicValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (!value) {
      return null; // Required validator handles empty values
    }

    // Check minimum length
    if (value.trim().length < 3) {
      return { minLength: { requiredLength: 3, actualLength: value.trim().length } };
    }

    // Check maximum length
    if (value.length > 255) {
      return { maxLength: { requiredLength: 255, actualLength: value.length } };
    }

    return null;
  };
}

/**
 * Validator for meeting agenda
 */
export function meetingAgendaValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (!value) {
      return null; // Required validator handles empty values
    }

    // Check minimum length
    if (value.trim().length < 10) {
      return { minLength: { requiredLength: 10, actualLength: value.trim().length } };
    }

    // Check maximum length
    if (value.length > 5000) {
      return { maxLength: { requiredLength: 5000, actualLength: value.length } };
    }

    return null;
  };
}

/**
 * Validator for custom duration
 */
export function customDurationValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (!value) {
      return null; // Don't validate if not set
    }

    const duration = Number(value);

    if (isNaN(duration)) {
      return { invalidNumber: true };
    }

    if (duration < 15) {
      return { min: { min: 15, actual: duration } };
    }

    if (duration > 480) {
      // 8 hours max
      return { max: { max: 480, actual: duration } };
    }

    return null;
  };
}
