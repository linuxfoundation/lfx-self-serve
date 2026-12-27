// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { FormationCompanyRow } from '../interfaces/formation-companies.interface';
import {
  buildFormationCompaniesCsvRows,
  countFormationCompanies,
  isLfAccountId,
  isPlaceholderAccountId,
  isPlaceholderCompany,
  isSfidShaped,
  normalizeAccountSfid,
  normalizeCompanyName,
} from './formation-companies.utils';

describe('normalizeCompanyName', () => {
  it.each([
    ['Acme', 'acme'],
    ['  ACME   Corp ', 'acme'],
    ['Acme, Inc.', 'acme'],
    ['Acme Inc', 'acme'],
    ['Acme L.L.C.', 'acme'],
    ['The Acme Company', 'acme'],
    ['Acme Corp.', 'acme'],
    ['Acme, Inc.', 'acme'],
    ["Acme's", 'acmes'],
    ['Société Générale S.A.', 'societe generale'],
    ['Ångström Technologies', 'angstrom technologies'],
    ['Acme\u00a0Inc', 'acme'],
    ['Acme LLC', 'acme'],
    ['Acme Ltd.', 'acme'],
    ['Acme Corporation', 'acme'],
    ['Acme Co., Ltd.', 'acme'],
    ['AT&T', 'at and t'],
    ['Zürich Versicherung AG', 'zurich versicherung'],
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
  domain_only: false,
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
      { committee: 'Committee', meetings: 'Meetings', mailing_list: 'Mailing list', email_domain: 'From email domain' },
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

describe('isPlaceholderCompany', () => {
  it('recognizes the no-account ids and names, and nothing else', () => {
    expect(isPlaceholderAccountId('001Kc000002Scc2IAC')).toBe(true);
    expect(isPlaceholderCompany('Acme', '001Kc000002THcsIAG')).toBe(true);
    expect(isPlaceholderCompany('Individual - No Account', null)).toBe(true);
    expect(isPlaceholderCompany('individual with no account', undefined)).toBe(true);
    expect(isPlaceholderCompany('Individual Robotics', null)).toBe(false);
    expect(isPlaceholderCompany('Acme', '0014100001AbCdEAAZ')).toBe(false);
    expect(isPlaceholderCompany('', null)).toBe(false);
  });
});

describe('isLfAccountId', () => {
  it('recognizes the LF account in both forms and nothing else', () => {
    expect(isLfAccountId('0014100000Te2ovAAB')).toBe(true);
    expect(isLfAccountId('0014100000te2ovaab')).toBe(true);
    expect(isLfAccountId('0014100000Te2ov')).toBe(true);
    expect(isLfAccountId('0014100000te2ov')).toBe(false);
    expect(isLfAccountId('0014100001AbCdEAAZ')).toBe(false);
    expect(isLfAccountId(null)).toBe(false);
  });
});

describe('account id helpers', () => {
  it('recognizes SFID-shaped ids and nothing else', () => {
    expect(isSfidShaped('0014100001AbCdEAAZ')).toBe(true);
    expect(isSfidShaped('0014100001AbCdE')).toBe(true);
    expect(isSfidShaped('123e4567-e89b-12d3-a456-426614174000')).toBe(false);
    expect(isSfidShaped('')).toBe(false);
    expect(isSfidShaped(null)).toBe(false);
  });

  it('upgrades a 15-character id with the Salesforce checksum and leaves 18-character ids alone', () => {
    expect(normalizeAccountSfid('001000000000000')).toBe('001000000000000AAA');
    expect(normalizeAccountSfid('A00000000000000')).toBe('A00000000000000BAA');
    expect(normalizeAccountSfid(' 0014100001AbCdEAAZ ')).toBe('0014100001AbCdEAAZ');
  });
});
