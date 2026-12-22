// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { iclaInvalidationReasonFrom, iclaInvalidationReasonText } from './project-icla-signature.utils';

describe('iclaInvalidationReasonFrom', () => {
  it.each([
    ['a five-character reason', 'Typo.', 'Typo.'],
    ['surrounding whitespace, trimmed', '  Signed with a former employer address  ', 'Signed with a former employer address'],
    ['exactly 500 characters', 'a'.repeat(500), 'a'.repeat(500)],
    ['500 code points made of surrogate pairs', '😀'.repeat(500), '😀'.repeat(500)],
  ])('accepts %s', (_label, raw, expected) => {
    expect(iclaInvalidationReasonFrom(raw)).toBe(expected);
  });

  it.each([
    ['four characters', 'Typo'],
    ['five characters only after padding', '  abc  '],
    ['501 characters', 'a'.repeat(501)],
    ['an empty string', ''],
    ['a number', 12345],
    ['undefined', undefined],
    ['an object', { reason: 'Signed in error' }],
  ])('refuses %s', (_label, raw) => {
    expect(iclaInvalidationReasonFrom(raw)).toBeNull();
  });
});

describe('iclaInvalidationReasonText', () => {
  it('prefers the free-text note', () => {
    expect(iclaInvalidationReasonText('Should be covered by the company CCLA', 'should-be-corporate')).toBe('Should be covered by the company CCLA');
  });

  it('falls back to a label for the reason code when there is no note', () => {
    expect(iclaInvalidationReasonText('', 'signed-in-error')).toBe('Signed in error');
    expect(iclaInvalidationReasonText(null, 'should-be-corporate')).toBe('Should be covered by a corporate CLA');
  });

  it('shows an unknown reason code as EasyCLA sent it', () => {
    expect(iclaInvalidationReasonText(undefined, 'legal-hold')).toBe('legal-hold');
  });

  it('is null when EasyCLA has neither', () => {
    expect(iclaInvalidationReasonText(undefined, undefined)).toBeNull();
    expect(iclaInvalidationReasonText('  ', ' ')).toBeNull();
  });
});
