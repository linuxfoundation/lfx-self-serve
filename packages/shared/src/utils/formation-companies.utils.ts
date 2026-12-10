// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { FORMATION_V1_PLACEHOLDER_ACCOUNT_ID } from '../constants/formation-companies.constants';
import type { FormationCompaniesCounts, FormationCompanyRow, FormationCompanySource } from '../interfaces/formation-companies.interface';

/** Legal-form suffixes dropped from the end of a company name before comparing. A fixed list: anything fuzzier is a guess. */
const COMPANY_NAME_SUFFIXES = new Set([
  'inc',
  'incorporated',
  'llc',
  'ltd',
  'limited',
  'corp',
  'corporation',
  'co',
  'company',
  'gmbh',
  'plc',
  'sa',
  'ag',
  'bv',
  'lp',
]);

/**
 * The only normalization used to join a company name across sources: case-fold, drop punctuation, collapse whitespace and
 * drop trailing legal-form suffixes (Inc, LLC, Ltd, Corp, ...). Names that still differ after this stay separate companies.
 * A name that is only a suffix keeps it, so it never normalizes to an empty string.
 */
export function normalizeCompanyName(name: string | null | undefined): string {
  const words = (name ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  while (words.length > 1 && COMPANY_NAME_SUFFIXES.has(words[words.length - 1])) {
    words.pop();
  }
  return words.join(' ');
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
