// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  FORMATION_COMPANIES_MEMBERSHIP_FUNDING_MODEL,
  FORMATION_COMPANIES_UNFUNDED_VALUES,
  FORMATION_COMPANY_ENROLLMENT_LABELS,
  FORMATION_COMPANY_MEMBERSHIP_LABELS,
  FORMATION_LF_ACCOUNT_ID,
  FORMATION_NO_COMPANY_ACCOUNT_IDS,
  FORMATION_NO_COMPANY_NAMES,
} from '../constants/formation-companies.constants';
import type {
  FormationCompaniesCounts,
  FormationCompaniesReadCompleteness,
  FormationCompanyRow,
  FormationCompanySource,
  FormationProjectFunding,
} from '../interfaces/formation-companies.interface';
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

/**
 * Whether companies enroll in a project, from its `funding` and `funding_model` (#7828 section 4). Unset funding is unknown
 * whatever the model says. A membership recorded on the project always wins over this rule.
 */
export function formationProjectFunding(funding: string | null | undefined, fundingModel: readonly string[] | null | undefined): FormationProjectFunding {
  if (!funding) return 'unknown';
  if (FORMATION_COMPANIES_UNFUNDED_VALUES.has(funding)) return 'not_applicable';
  const models = fundingModel ?? [];
  if (models.length > 0 && !models.includes(FORMATION_COMPANIES_MEMBERSHIP_FUNDING_MODEL)) return 'not_applicable';
  return funding === 'Funded' ? 'applies' : 'unknown';
}

/** Counts derived from the rows so the cards can never disagree with the table. A count over an incomplete read is null. */
export function countFormationCompanies(
  rows: readonly FormationCompanyRow[],
  { membershipsComplete, orgsComplete }: FormationCompaniesReadCompleteness = { membershipsComplete: true, orgsComplete: true }
): FormationCompaniesCounts {
  return {
    companies: rows.length,
    on_mailing_list: rows.filter((row) => row.mailing_list_subscribers > 0).length,
    attending_meetings: rows.filter((row) => row.meetings_attended > 0).length,
    lf_members: orgsComplete ? rows.filter((row) => row.lf_membership.status === 'member').length : null,
    fully_signed: membershipsComplete ? rows.filter((row) => row.enrollment.status === 'signed').length : null,
    not_member: orgsComplete ? rows.filter((row) => row.lf_membership.status === 'not_member').length : null,
  };
}

/** CSV rows for the companies table: names and counts only, no person or contact detail. */
export function buildFormationCompaniesCsvRows(
  rows: readonly FormationCompanyRow[],
  sourceLabels: Record<FormationCompanySource, string>,
  meetingsWindow: number
): string[][] {
  return [
    [
      'Company',
      'Found in',
      'Mailing list subscribers',
      `Meetings attended (of last ${meetingsWindow})`,
      'Enrollment',
      'Enrollment date',
      'LF membership',
      'Membership level',
    ],
    ...rows.map((row) => [
      row.name,
      row.found_in.map((source) => sourceLabels[source]).join('; '),
      String(row.mailing_list_subscribers),
      String(row.meetings_attended),
      FORMATION_COMPANY_ENROLLMENT_LABELS[row.enrollment.status],
      row.enrollment.date ?? '',
      FORMATION_COMPANY_MEMBERSHIP_LABELS[row.lf_membership.status],
      row.lf_membership.level ?? '',
    ]),
  ];
}

/** A 15-character Salesforce id is case-sensitive (as in committee-service); its 18-character form is not. */
function isSameAccount(value: string, accountId: string): boolean {
  if (value.length === 15) {
    return value === accountId.slice(0, 15);
  }
  return value.toLowerCase() === accountId.toLowerCase();
}

/** Whether an account id is The Linux Foundation's own (#7810). */
export function isLfAccountId(id: string | null | undefined): boolean {
  return isSameAccount((id ?? '').trim(), FORMATION_LF_ACCOUNT_ID);
}

/**
 * Whether an account id is a "no account" placeholder (see `FORMATION_NO_COMPANY_ACCOUNT_IDS`), in either form. A placeholder
 * never identifies a company.
 */
export function isPlaceholderAccountId(id: string | null | undefined): boolean {
  const value = (id ?? '').trim();
  return FORMATION_NO_COMPANY_ACCOUNT_IDS.some((placeholder) => isSameAccount(value, placeholder));
}

/** Whether a record's company is a placeholder for having none, by its account id or by its name (#7810). */
export function isPlaceholderCompany(name: string | null | undefined, accountId: string | null | undefined): boolean {
  return isPlaceholderAccountId(accountId) || FORMATION_NO_COMPANY_NAMES.has(normalizeCompanyName(name));
}

/**
 * The employer a profile says someone works for now (#7800), or null. Only a job the person confirmed and that has no end
 * date counts: naming a guessed company, or one they have left, would be wrong. With several, the latest started one wins.
 */
export function currentProfileEmployer(experiences: readonly WorkExperienceEntry[]): WorkExperienceEntry | null {
  const current = experiences.filter((entry) => {
    const name = entry.organization?.trim();
    return !entry.needsReview && !entry.endDate && !!name && !isPlaceholderCompany(name, null);
  });
  return current.sort((a, b) => monthYearToOrdinal(b.startDate) - monthYearToOrdinal(a.startDate))[0] ?? null;
}
