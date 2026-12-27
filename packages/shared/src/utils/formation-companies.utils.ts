// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_V1_PLACEHOLDER_ACCOUNT_ID } from '../constants/formation-companies.constants';
import type { FormationCompaniesCounts, FormationCompanyRow, FormationCompanySource } from '../interfaces/formation-companies.interface';
import type { WorkExperienceEntry } from '../interfaces/profile.interface';
import { monthYearToOrdinal } from './invitation.utils';

/** Legal-form suffixes dropped from the end of a company name before comparing. A fixed list: anything fuzzier is a guess. */
const COMPANY_NAME_SUFFIXES = new Set([
  'inc',
  'incorporated',
  'llc',
  'llp',
  'lp',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'gmbh',
  'plc',
  'sa',
  'sarl',
  'sas',
  'srl',
  'spa',
  'ag',
  'bv',
  'nv',
  'ab',
  'oy',
  'pty',
  'pte',
  'kk',
]);

/**
 * The only normalization used to join a company name across sources: fold accents and case, drop punctuation (so "Inc." and
 * "L.L.C." read as "inc" and "llc"), collapse whitespace, drop a leading "The" and trailing legal-form suffixes (Inc, LLC, Ltd,
 * Corp, ...). Names that still differ after this stay separate companies. A name that is only a suffix keeps it, so it never
 * normalizes to an empty string.
 */
export function normalizeCompanyName(name: string | null | undefined): string {
  const words = (name ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['\u2019`.]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length > 1 && words[0] === 'the') {
    words.shift();
  }
  while (words.length > 1 && COMPANY_NAME_SUFFIXES.has(words[words.length - 1])) {
    words.pop();
  }
  return words.join(' ');
}

const SFID_SUFFIX_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345';

/** Whether an id is shaped like a Salesforce id: 15 or 18 alphanumeric characters. Anything else (a UUID, a digest) is not an account id. */
export function isSfidShaped(id: string | null | undefined): boolean {
  return /^[A-Za-z0-9]{15}$|^[A-Za-z0-9]{18}$/.test((id ?? '').trim());
}

/** The 18-character, case-safe form of a Salesforce id (the form the Org Lens view is keyed on); an 18-character id is returned trimmed and unchanged. */
export function normalizeAccountSfid(id: string): string {
  const value = id.trim();
  if (value.length !== 15) {
    return value;
  }
  let suffix = '';
  for (let chunk = 0; chunk < 3; chunk++) {
    let bits = 0;
    for (let i = 0; i < 5; i++) {
      const char = value[chunk * 5 + i];
      if (char >= 'A' && char <= 'Z') {
        bits |= 1 << i;
      }
    }
    suffix += SFID_SUFFIX_ALPHABET[bits];
  }
  return value + suffix;
}

/** Counts derived from the rows so the cards can never disagree with the table. */
export function countFormationCompanies(rows: readonly FormationCompanyRow[]): FormationCompaniesCounts {
  return {
    companies: rows.length,
    on_mailing_list: rows.filter((row) => row.mailing_list_subscribers > 0).length,
    attending_meetings: rows.filter((row) => row.meetings_attended > 0).length,
    lf_members: rows.filter((row) => row.lf_membership === 'member').length,
  };
}

/** CSV rows for the companies table: names and counts only, no person or contact detail. */
export function buildFormationCompaniesCsvRows(
  rows: readonly FormationCompanyRow[],
  sourceLabels: Record<FormationCompanySource, string>,
  meetingsWindow: number
): string[][] {
  return [
    ['Company', 'Found in', 'Mailing list subscribers', `Meetings attended (of last ${meetingsWindow})`, 'LF membership', 'Membership level'],
    ...rows.map((row) => [
      row.name,
      row.found_in.map((source) => sourceLabels[source]).join('; '),
      String(row.mailing_list_subscribers),
      String(row.meetings_attended),
      row.lf_membership === 'member' ? 'Member' : '',
      row.membership_level ?? '',
    ]),
  ];
}

/**
 * Whether an account id is the v1 placeholder, in its 18-character form (case-insensitive) or its 15-character form
 * (case-sensitive, as in committee-service). A placeholder never identifies a company, so such a record is treated as name-only.
 */
export function isPlaceholderAccountId(id: string | null | undefined): boolean {
  const value = (id ?? '').trim();
  if (value.length === 15) {
    return value === FORMATION_V1_PLACEHOLDER_ACCOUNT_ID.slice(0, 15);
  }
  return value.toLowerCase() === FORMATION_V1_PLACEHOLDER_ACCOUNT_ID.toLowerCase();
}

/** The v1 stand-in employer for someone with no company; never a company to show. */
const NO_ACCOUNT_EMPLOYER = /^individual\s*-\s*no account$/i;

/**
 * The employer a profile says someone works for now (#7800), or null. Only jobs with no end date count: naming a company
 * someone has left would be wrong. With several, a job the person confirmed wins, then the latest started one.
 */
export function currentProfileEmployer(experiences: readonly WorkExperienceEntry[]): WorkExperienceEntry | null {
  const current = experiences.filter((entry) => {
    const name = entry.organization?.trim();
    return !entry.endDate && !!name && !NO_ACCOUNT_EMPLOYER.test(name);
  });
  const rank = (entry: WorkExperienceEntry): number => (entry.needsReview ? 0 : 1);
  return current.sort((a, b) => rank(b) - rank(a) || monthYearToOrdinal(b.startDate) - monthYearToOrdinal(a.startDate))[0] ?? null;
}
