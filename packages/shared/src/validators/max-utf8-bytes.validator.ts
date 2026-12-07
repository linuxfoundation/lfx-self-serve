// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

import { utf8ByteLength } from '../utils/string.utils';

/**
 * Caps a string control by UTF-8 byte count (like Go's `len(s)`), not the UTF-16 units
 * `Validators.maxLength` counts, with the maxlength error shape `{ maxUtf8Bytes: { requiredLength, actualLength } }`.
 * @param max - The maximum allowed number of UTF-8 bytes
 * @param options.trim - Count the trimmed value, for fields whose consumer trims before applying the same cap
 */
export function maxUtf8BytesValidator(max: number, options: { trim?: boolean } = {}): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'string') return null;

    const actualLength = utf8ByteLength(options.trim ? value.trim() : value);
    return actualLength > max ? { maxUtf8Bytes: { requiredLength: max, actualLength } } : null;
  };
}
