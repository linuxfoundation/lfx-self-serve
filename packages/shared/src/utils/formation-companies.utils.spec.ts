// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { FormationCompanyRow } from '../interfaces/formation-companies.interface';
import { buildFormationCompaniesCsvRows, countFormationCompanies, isPlaceholderAccountId, normalizeCompanyName } from './formation-companies.utils';

describe('normalizeCompanyName', () => {
  it.each([
    ['Acme', 'acme'],
    ['  ACME   Corp ', 'acme'],
    ['Acme, Inc.', 'acme'],
    ['Acme Inc', 'acme'],
    ['Acme L.L.C.', 'acme l l c'],
    ['Acme LLC', 'acme'],
    ['Acme Ltd.', 'acme'],
    ['Acme Corporation', 'acme'],
    ['Acme Co., Ltd.', 'acme'],
    ['AT&T', 'at and t'],
    ['Zürich Versicherung AG', 'zürich versicherung'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeCompanyName(input)).toBe(expected);
  });

  it('keeps names that differ beyond punctuation and suffixes apart', () => {
    expect(normalizeCompanyName('Acme Technologies')).not.toBe(normalizeCompanyName('Acme'));
  });

  it('never reduces a name to an empty string', () => {
    expect(normalizeCompanyName('Inc')).toBe('inc');
    expect(normalizeCompanyName('')).toBe('');
    expect(normalizeCompanyName(null)).toBe('');
  });
});

const row = (overrides: Partial<FormationCompanyRow>): FormationCompanyRow => ({
  key: 'k',
  name: 'Acme',
  found_in: ['committee'],
  mailing_list_subscribers: 0,
  meetings_attended: 0,
  lf_membership: 'unknown',
  membership_level: null,
  ...overrides,
});

describe('countFormationCompanies', () => {
  it('derives every count from the rows', () => {
    const rows = [row({ mailing_list_subscribers: 2 }), row({ meetings_attended: 1, lf_membership: 'member' }), row({})];
    expect(countFormationCompanies(rows)).toEqual({ companies: 3, on_mailing_list: 1, attending_meetings: 1, lf_members: 1 });
  });
});

describe('buildFormationCompaniesCsvRows', () => {
  it('emits a header, then names and counts only', () => {
    const rows = buildFormationCompaniesCsvRows(
      [row({ found_in: ['committee', 'meetings'], lf_membership: 'member', membership_level: 'Premier' })],
      { committee: 'Committee', meetings: 'Meetings', mailing_list: 'Mailing list' },
      6
    );
    expect(rows[1]).toEqual(['Acme', 'Committee; Meetings', '0', '0', 'Member', 'Premier']);
  });
});

describe('isPlaceholderAccountId', () => {
  it('recognizes the v1 placeholder in both forms and nothing else', () => {
    expect(isPlaceholderAccountId('0014100001NrJWnAAN')).toBe(true);
    expect(isPlaceholderAccountId('0014100001nrjwnaan')).toBe(true);
    expect(isPlaceholderAccountId('0014100001NrJWn')).toBe(true);
    expect(isPlaceholderAccountId('0014100001nrjwn')).toBe(false);
    expect(isPlaceholderAccountId('0014100001AbCdEAAZ')).toBe(false);
    expect(isPlaceholderAccountId(null)).toBe(false);
    expect(isPlaceholderAccountId('')).toBe(false);
  });
});
