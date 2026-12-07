// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { AbstractControl } from '@angular/forms';
import { describe, expect, it } from 'vitest';

import { maxUtf8BytesValidator } from './max-utf8-bytes.validator';

// ValidatorFn only reads control.value, so a bare object stands in for an AbstractControl.
function control(value: unknown): AbstractControl {
  return { value } as AbstractControl;
}

describe('maxUtf8BytesValidator', () => {
  const validate = maxUtf8BytesValidator(255);

  it('passes for null, undefined, and empty string (optional field)', () => {
    expect(validate(control(null))).toBeNull();
    expect(validate(control(undefined))).toBeNull();
    expect(validate(control(''))).toBeNull();
  });

  it('passes an ASCII value exactly at the byte limit', () => {
    expect(validate(control('a'.repeat(255)))).toBeNull();
  });

  it('fails an ASCII value one byte over the limit with the maxlength-style error shape', () => {
    expect(validate(control('a'.repeat(256)))).toEqual({ maxUtf8Bytes: { requiredLength: 255, actualLength: 256 } });
  });

  it('counts a two-byte letter twice, so 128 of them fail although String.length is 128', () => {
    expect(validate(control('é'.repeat(127)))).toBeNull();
    expect(validate(control('é'.repeat(128)))).toEqual({ maxUtf8Bytes: { requiredLength: 255, actualLength: 256 } });
  });

  it('counts an emoji as four bytes', () => {
    expect(validate(control('😀'.repeat(63)))).toBeNull();
    expect(validate(control('😀'.repeat(64)))).toEqual({ maxUtf8Bytes: { requiredLength: 255, actualLength: 256 } });
  });

  it('ignores non-string values (other validators own type-shape errors)', () => {
    expect(validate(control(12345))).toBeNull();
  });

  it('counts the untrimmed value by default', () => {
    expect(validate(control(` ${'a'.repeat(255)} `))).toEqual({ maxUtf8Bytes: { requiredLength: 255, actualLength: 257 } });
  });

  it('counts the trimmed value when asked, matching consumers that trim first', () => {
    const validateTrimmed = maxUtf8BytesValidator(255, { trim: true });

    expect(validateTrimmed(control(` ${'a'.repeat(255)} `))).toBeNull();
    expect(validateTrimmed(control(` ${'a'.repeat(256)} `))).toEqual({ maxUtf8Bytes: { requiredLength: 255, actualLength: 256 } });
  });
});
