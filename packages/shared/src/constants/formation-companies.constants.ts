// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ProjectFunding } from '../enums/project-funding.enum';
import type { FormationCompanyEnrollmentStatus, FormationCompanyMembership, FormationCompanySource } from '../interfaces/formation-companies.interface';

/** Past meetings a company's attendance is measured against (#5477). */
export const FORMATION_COMPANIES_MEETING_WINDOW = 6;

/** Concurrent upstream reads per request: committees, mailing lists, past-meeting participants, profile employers and their accounts. */
export const FORMATION_COMPANIES_FETCH_CONCURRENCY = 3;

/** Concurrent email domain lookups per request (#7820). Higher than the other reads: there is one per distinct domain, each a CDP read plus, on a match, an account read. */
export const FORMATION_COMPANIES_DOMAIN_LOOKUP_CONCURRENCY = 6;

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

/** Accounts that stand for a person with no company: the v1 placeholder and the other "no account" records. None is a company (#7810). */
export const FORMATION_NO_COMPANY_ACCOUNT_IDS: readonly string[] = [
  FORMATION_V1_PLACEHOLDER_ACCOUNT_ID,
  '001Kc000002Scc2IAC',
  '001Kc000002THcsIAG',
  '001QP00000d1O8QYAU',
];

/** The same placeholders by name, as `normalizeCompanyName` folds them, for records that carry a name and no account id (#7810). */
export const FORMATION_NO_COMPANY_NAMES: ReadonlySet<string> = new Set(['individual no account', 'individual no account 20', 'individual with no account']);

/** The Linux Foundation's own account. LF staff are on formation groups, so LF is left off the companies list and its counts (#7810). */
export const FORMATION_LF_ACCOUNT_ID = '0014100000Te2ovAAB';

/** Explains a row whose only name is the email domain it was found from (#7810). */
export const FORMATION_COMPANY_DOMAIN_ONLY_TOOLTIP = 'Company name not on file; found from email domain';

/** Note under the companies table (#7810). */
export const FORMATION_COMPANIES_STAFF_NOTE = 'LF staff are not counted.';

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

/** `project_membership.status` values, lowercased, that mean the company's agreement for the project is signed (#7867). */
export const FORMATION_COMPANIES_SIGNED_STATUSES: ReadonlySet<string> = new Set(['active', 'purchased', 'at risk']);

/** `project.funding` values for a project companies do not enroll in (#7867). */
export const FORMATION_COMPANIES_UNFUNDED_VALUES: ReadonlySet<string> = new Set([ProjectFunding.Unfunded, ProjectFunding.SupportedByParent]);

/** The `project.funding_model` entry that means companies enroll as members. */
export const FORMATION_COMPANIES_MEMBERSHIP_FUNDING_MODEL = 'Membership';

/** Time one request spends on each of its enrollment reads: project, memberships and accounts (#7867). */
export const FORMATION_COMPANIES_ENROLLMENT_READ_BUDGET_MS = 5000;

/** `unknown` has no label: the table shows a dash and the CSV leaves the cell empty. */
export const FORMATION_COMPANY_ENROLLMENT_LABELS: Record<FormationCompanyEnrollmentStatus, string> = {
  signed: 'Fully signed',
  not_applicable: 'Not applicable',
  unknown: '',
};

export const FORMATION_COMPANY_MEMBERSHIP_LABELS: Record<FormationCompanyMembership, string> = {
  member: 'Member',
  not_member: 'Not a member',
  unknown: '',
};
