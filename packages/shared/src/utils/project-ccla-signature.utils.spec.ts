// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { cclaApprovalCriteriaFrom, cclaManagerMailto, isCclaNextKey } from './project-ccla-signature.utils';

describe('isCclaNextKey', () => {
  it.each([
    ['base64 with padding', 'eyJzaWduYXR1cmVfaWQiOnsiUyI6ImFiYyJ9fQ=='],
    ['base64 with + and /', 'ab+cd/ef'],
    ['the longest accepted key', 'a'.repeat(2048)],
  ])('accepts %s', (_label, raw) => {
    expect(isCclaNextKey(raw)).toBe(true);
  });

  it.each([
    ['an empty string', ''],
    ['a key over 2048 characters', 'a'.repeat(2049)],
    ['a space, as a + decoded from a query string becomes', 'ab cd'],
    ['URL-safe base64', 'ab-cd_ef'],
    ['padding in the middle', 'ab=cd'],
    ['a number', 42],
    ['an array', ['abc']],
  ])('refuses %s', (_label, raw) => {
    expect(isCclaNextKey(raw)).toBe(false);
  });
});

describe('cclaApprovalCriteriaFrom', () => {
  it('flattens the lists in the shared criteria order', () => {
    expect(
      cclaApprovalCriteriaFrom({
        'gitlab-username': ['example-user'],
        email: ['contributor@example.org'],
        domain: ['example.org'],
        'github-org': ['example-org'],
      })
    ).toEqual([
      { kind: 'domain', value: 'example.org' },
      { kind: 'email', value: 'contributor@example.org' },
      { kind: 'github-org', value: 'example-org' },
      { kind: 'gitlab-username', value: 'example-user' },
    ]);
  });

  it('trims values and drops blanks, repeats and non-strings', () => {
    expect(cclaApprovalCriteriaFrom({ domain: [' example.org ', 'example.org', '', '   ', 7, null] })).toEqual([{ kind: 'domain', value: 'example.org' }]);
  });

  it('keeps the same value under two kinds', () => {
    expect(cclaApprovalCriteriaFrom({ 'github-org': ['example'], 'github-username': ['example'] })).toEqual([
      { kind: 'github-org', value: 'example' },
      { kind: 'github-username', value: 'example' },
    ]);
  });

  it('returns nothing for null, missing or non-array lists', () => {
    expect(cclaApprovalCriteriaFrom({ domain: null, email: 'contributor@example.org' })).toEqual([]);
  });
});

describe('cclaManagerMailto', () => {
  it('opens a blank e-mail to a plain address', () => {
    expect(cclaManagerMailto('manager@example.org')).toBe('mailto:manager@example.org');
  });

  it.each([
    ['an empty address', ''],
    ['no address', null],
    ['an address with a header injection', 'manager@example.org%0D%0ABcc:other@example.org'],
    ['two recipients', 'manager@example.org,other@example.org'],
    ['surrounding whitespace', ' manager@example.org '],
  ])('offers no link for %s', (_label, email) => {
    expect(cclaManagerMailto(email)).toBeNull();
  });
});
