// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { FormationCompanySource } from '../interfaces/formation-companies.interface';

/** Past meetings a company's attendance is measured against (#5477). */
export const FORMATION_COMPANIES_MEETING_WINDOW = 6;

/** Concurrent past-meeting participant reads per request. */
export const FORMATION_COMPANIES_FETCH_CONCURRENCY = 3;

export const FORMATION_COMPANY_SOURCES: readonly FormationCompanySource[] = ['committee', 'meetings', 'mailing_list', 'profile', 'email_domain'];

export const FORMATION_COMPANY_SOURCE_LABELS: Record<FormationCompanySource, string> = {
  committee: 'Committee',
  meetings: 'Meetings',
  mailing_list: 'Mailing list',
  profile: 'From profile',
  email_domain: 'From email domain',
};

/** Filter sentinel meaning "no narrowing" on the companies table. */
export const FORMATION_COMPANIES_FILTER_ALL = 'all';

/** The Account id v1 assigns to members with no real organization (committee-service `IsV1PlaceholderOrgSFID`). Never a real company. */
export const FORMATION_V1_PLACEHOLDER_ACCOUNT_ID = '0014100001NrJWnAAN';

/** Most pages of a project's past meetings one request will read; reaching it with a page still pending fails the request rather than ranking a partial list. */
export const FORMATION_COMPANIES_MAX_MEETING_PAGES = 200;

/** Mailing-list membership statuses that are not a confirmed subscription (Groups.io `pending`). */
export const FORMATION_COMPANIES_UNCONFIRMED_LIST_STATUSES: readonly string[] = ['pending'];

/** Total time one request spends starting domain lookups (#7794); domains not reached stay uncounted. Each CDP and account read also has the CDP timeout. */
export const FORMATION_COMPANIES_DOMAIN_LOOKUP_BUDGET_MS = 8000;

/** Total time one request spends starting profile employer reads (#7800); people not reached fall back to their email domain. */
export const FORMATION_COMPANIES_PROFILE_LOOKUP_BUDGET_MS = 5000;

/** Relay domains whose registrable domain belongs to the relay's operator, not to the person's employer; never looked up (#7794). */
export const FORMATION_COMPANIES_RELAY_EMAIL_DOMAINS: ReadonlySet<string> = new Set(['privaterelay.appleid.com', 'users.noreply.github.com']);
