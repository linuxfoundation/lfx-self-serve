// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import {
  companyCodeDiscountLabel,
  companyCodeEventWhen,
  isCompanyCodeCapacity,
  isCompanyCodeValue,
  parseShareEmails,
  toShareChip,
  companyCodeDaysLeft,
  isCompanyCodeExpiringSoon,
  isPastCompanyCodeEvent,
  orgEventCodeChip,
} from './event-company-codes.utils';

describe('isCompanyCodeValue', () => {
  it.each([
    ['percent', 0.5, true],
    ['percent', 100, true],
    ['percent', 100.01, false],
    ['percent', 0, false],
    ['percent', -1, false],
    ['percent', Number.NaN, false],
    ['amount', 0.01, true],
    ['amount', 1_000_000, true],
    ['amount', 1_000_000.01, false],
    ['amount', 1.005, false],
    ['amount', Number.POSITIVE_INFINITY, false],
    ['amount', '5', false],
  ] as const)('%s %s is %s', (method, value, valid) => {
    expect(isCompanyCodeValue(method, value)).toBe(valid);
  });
});

describe('isCompanyCodeCapacity', () => {
  it.each([
    [1, true],
    [32767, true],
    [32768, false],
    [0, false],
    [1.5, false],
    [null, false],
  ])('%s is %s', (capacity, valid) => {
    expect(isCompanyCodeCapacity(capacity)).toBe(valid);
  });
});

describe('company code sharing', () => {
  it.each([
    ['percent', 100, '', 'Free ticket'],
    ['percent', 25, '', '25% off'],
    ['amount', 50, 'USD', '$50.00 off'],
  ] as const)('labels a %s discount of %s', (method, value, currency, label) => {
    expect(companyCodeDiscountLabel(method, value, currency)).toBe(label);
  });

  it('splits pasted addresses and drops repeats and name wrappers', () => {
    expect(parseShareEmails('Priya <Priya@Acme.example>, tom@acme.example\nTOM@acme.example; li@acme.example')).toEqual([
      'priya@acme.example',
      'tom@acme.example',
      'li@acme.example',
    ]);
  });

  it('keeps a bare address written before a named one', () => {
    expect(parseShareEmails('alice@acme.example Bob <bob@acme.example>')).toEqual(['alice@acme.example', 'bob@acme.example']);
  });

  it('marks an address over the length limit invalid', () => {
    expect(toShareChip(`${'a'.repeat(250)}@acme.example`, ['acme.example']).problem).toBe('invalid');
  });

  it.each([
    ['a'.repeat(64), undefined],
    ['a'.repeat(65), 'invalid'],
    ['é'.repeat(33), 'invalid'],
  ])('limits the part before the @ to 64 bytes: %s', (local, problem) => {
    expect(toShareChip(`${local}@acme.example`, ['acme.example']).problem).toBe(problem);
  });

  it('marks addresses outside the company domains, exactly', () => {
    expect(toShareChip('sam@mail.example', ['acme.example']).problem).toBe('not_company_domain');
    expect(toShareChip('sam@evil-acme.example', ['acme.example']).problem).toBe('not_company_domain');
    expect(toShareChip('sam@acme.example', ['acme.example']).problem).toBeUndefined();
    expect(toShareChip('sam', ['acme.example']).problem).toBe('invalid');
    expect(toShareChip('sam@mail.example', []).problem).toBeUndefined();
  });
});

describe('companyCodeEventWhen', () => {
  it('joins the days and the city, leaving out what is unknown', () => {
    expect(companyCodeEventWhen('2027-03-01', '2027-03-03', 'Amsterdam')).toBe('Mar 1, 2027 – Mar 3, 2027 · Amsterdam');
    expect(companyCodeEventWhen('2027-03-01', '2027-03-01')).toBe('Mar 1, 2027');
    expect(companyCodeEventWhen(undefined, undefined, 'Amsterdam')).toBe('Amsterdam');
    expect(companyCodeEventWhen()).toBe('');
  });
});

describe('company code status for the events table (#7832)', () => {
  const row = { method: 'percent' as const, value: 100, currency: '', active: true, expiresOn: '2027-03-01', capacity: 10, used: 3 };

  it.each([
    ['inactive', { active: false }, 7, 0, 'Free · no longer active'],
    ['nothing left', {}, 0, 2, 'Free · used up'],
    ['expiring', { expiresOn: '2027-01-05' }, 7, 2, 'Free · expires in 8 days'],
    ['never shared or used', { used: 0 }, 10, 0, 'Free · not shared yet'],
    ['shared', {}, 5, 2, 'Free · 5 of 10 left'],
    ['held uses unknown', {}, null, 2, 'Free'],
    ['held uses unknown, all taken', { used: 10 }, null, 2, 'Free · used up'],
  ])('labels a code that is %s', (_name, overrides, usesLeft, shared, label) => {
    expect(orgEventCodeChip({ ...row, ...overrides }, usesLeft, shared, '2026-12-28').label).toBe(label);
  });

  it.each([
    ['2027-01-11', 14, true],
    ['2027-01-12', 15, false],
    ['2026-12-27', -1, false],
  ])('counts the days to %s', (expiresOn, days, soon) => {
    expect(companyCodeDaysLeft(expiresOn, '2026-12-28')).toBe(days);
    expect(isCompanyCodeExpiringSoon({ ...row, expiresOn }, 1, '2026-12-28')).toBe(soon);
  });

  it('puts a code on the Past tab once its event is over', () => {
    expect(isPastCompanyCodeEvent({ startDate: '2026-12-01', endDate: '2026-12-27', expiresOn: '2027-03-01' }, '2026-12-28')).toBe(true);
    expect(isPastCompanyCodeEvent({ startDate: '2026-12-27', endDate: '2026-12-28', expiresOn: '2026-12-01' }, '2026-12-28')).toBe(false);
  });
});
