// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { isValidCompanyWebsite } from '../utils/event.utils';

/**
 * Refuses a company website organization-service would not accept (`isValidCompanyWebsite`). An empty value passes:
 * pair it with `Validators.required`.
 *
 * @returns ValidatorFn that returns { companyWebsite: true } if invalid
 */
export function companyWebsiteValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    // Only a truly empty value is left to Validators.required, which passes whitespace.
    if (typeof value !== 'string' || value === '') {
      return null;
    }
    return isValidCompanyWebsite(value) ? null : { companyWebsite: true };
  };
}

/**
 * Refuses a value shorter than `min` once trimmed, so the form agrees with a server that trims before it checks
 * length. An empty or whitespace-only value passes: pair it with `trimmedRequired`.
 *
 * @returns ValidatorFn that returns { minlength: { requiredLength, actualLength } } if invalid
 */
export function trimmedMinLengthValidator(min: number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (typeof value !== 'string') {
      return null;
    }
    const actualLength = value.trim().length;
    return actualLength > 0 && actualLength < min ? { minlength: { requiredLength: min, actualLength } } : null;
  };
}
