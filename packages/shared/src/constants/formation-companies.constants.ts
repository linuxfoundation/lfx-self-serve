// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { FormationCompanySource } from '../interfaces/formation-companies.interface';

/** Past meetings a company's attendance is measured against (#5477). */
export const FORMATION_COMPANIES_MEETING_WINDOW = 6;

/** Concurrent past-meeting participant reads per request. */
export const FORMATION_COMPANIES_FETCH_CONCURRENCY = 3;

export const FORMATION_COMPANY_SOURCES: readonly FormationCompanySource[] = ['committee', 'meetings', 'mailing_list'];

export const FORMATION_COMPANY_SOURCE_LABELS: Record<FormationCompanySource, string> = {
  committee: 'Committee',
  meetings: 'Meetings',
  mailing_list: 'Mailing list',
};
