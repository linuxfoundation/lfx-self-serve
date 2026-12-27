// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { CONFIRM_COMPANY_SNOOZE_MS } from '../constants/confirm-company.constants';
import { canSaveConfirmCompany, isConfirmCompanyDismissed } from './confirm-company.utils';

const NOW = 1_800_000_000_000;

describe('isConfirmCompanyDismissed', () => {
  it.each([
    ['nothing stored', null, false],
    ['"Don\'t ask again"', JSON.stringify({ never: true }), true],
    ['"Not now" still inside 30 days', JSON.stringify({ until: NOW + 1 }), true],
    ['"Not now" after 30 days', JSON.stringify({ until: NOW }), false],
    ['unreadable text', '{oops', false],
    ['an unrelated value', '42', false],
    ['a null document', 'null', false],
  ])('%s', (_label, raw, expected) => {
    expect(isConfirmCompanyDismissed(raw, NOW)).toBe(expected);
  });

  it('snoozes for 30 days', () => {
    expect(CONFIRM_COMPANY_SNOOZE_MS).toBe(30 * 24 * 60 * 60 * 1000);
  });
});

describe('canSaveConfirmCompany (#7801)', () => {
  const today = new Date(2026, 5, 15);
  const value = {
    firstName: 'Test',
    lastName: 'Person',
    individual: false,
    organization: 'Vendor Corp',
    jobTitle: 'Engineer',
    startMonth: '06',
    startYear: '2026',
  };

  it.each([
    ['everything is filled in', {}, true, true],
    ['there is no first name', { firstName: '  ' }, true, false],
    ['there is no last name', { lastName: '' }, true, false],
    ['there is no company', { organization: '' }, true, false],
    ['the picker cleared the company', { organization: null as unknown as string }, true, false],
    ['the website is invalid', {}, false, false],
    ['there is no job title', { jobTitle: ' ' }, true, false],
    ['there is no start month', { startMonth: '' }, true, false],
    ['the start date is in the future', { startMonth: '07' }, true, false],
    ['the person has no company, whatever the company fields hold', { individual: true, organization: '', jobTitle: '' }, false, true],
  ])('when %s', (_label, overrides, websiteValid, expected) => {
    expect(canSaveConfirmCompany({ ...value, ...overrides }, websiteValid, today)).toBe(expected);
  });
});
