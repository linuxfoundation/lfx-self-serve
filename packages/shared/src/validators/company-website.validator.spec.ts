// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { AbstractControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { companyWebsiteValidator, trimmedMinLengthValidator } from './company-website.validator';

describe('companyWebsiteValidator', () => {
  // ValidatorFn only reads control.value, so a bare object stands in for an AbstractControl.
  const validate = (value: unknown) => companyWebsiteValidator()({ value } as AbstractControl);

  it.each([['acme-motors.example'], ['https://www.acme-motors.example/about'], ['corp.k8s.example'], ['HTTPS://Acme-Motors.example']])(
    'accepts %s',
    (value) => {
      expect(validate(value)).toBeNull();
    }
  );

  it.each([['not a website'], ['https://'], ['ftp://acme-motors.example'], ['acme-motors'], ['ops@acme-motors.example'], ['   '], ['\u00a0']])(
    'refuses %j',
    (value) => {
      expect(validate(value)).toEqual({ companyWebsite: true });
    }
  );

  it('leaves an empty value to Validators.required', () => {
    expect(validate('')).toBeNull();
    expect(validate(null)).toBeNull();
  });
});

describe('trimmedMinLengthValidator', () => {
  const validate = (value: unknown) => trimmedMinLengthValidator(2)({ value } as AbstractControl);

  it('measures the trimmed value', () => {
    expect(validate(' a ')).toEqual({ minlength: { requiredLength: 2, actualLength: 1 } });
    expect(validate(' ab ')).toBeNull();
  });

  it('leaves an empty or blank value to trimmedRequired', () => {
    expect(validate('')).toBeNull();
    expect(validate('   ')).toBeNull();
  });
});
