// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Where a company was found on a formation project (#5477). */
export type FormationCompanySource = 'committee' | 'meetings' | 'mailing_list' | 'email_domain';

/** `member` only when a source says so; everything else is `unknown` and renders as a dash, never as "Not a member". */
export type FormationCompanyMembership = 'member' | 'unknown';

/** One company on a formation project. Names and counts only: no person, email or contact detail. */
export interface FormationCompanyRow {
  /** Stable row key: the account id when a source record or an email-domain match gives one, otherwise the normalized name. */
  key: string;
  name: string;
  /** True when no readable name is on file, so `name` is the email domain the company was found from. */
  domain_only: boolean;
  found_in: FormationCompanySource[];
  /** People from this company subscribed to the project's mailing lists; 0 when none. */
  mailing_list_subscribers: number;
  /** How many of the last `meetings_window` past meetings had at least one attendee from this company. */
  meetings_attended: number;
  lf_membership: FormationCompanyMembership;
  /** Membership tier name when the source gives one. */
  membership_level: string | null;
}

export interface FormationCompaniesCounts {
  companies: number;
  on_mailing_list: number;
  attending_meetings: number;
  lf_members: number;
}

export interface FormationCompaniesResponse {
  rows: FormationCompanyRow[];
  counts: FormationCompaniesCounts;
  /** Size of the past-meetings window `meetings_attended` is measured against (the last 6, or fewer if the project has fewer). */
  meetings_window: number;
}

/** A company row as the table renders it: the API row plus its precomputed "Found in" label. */
export interface FormationCompanyView extends FormationCompanyRow {
  found_in_label: string;
}

/** Load state of the companies section. `hidden` is the 403 for a viewer outside the formation team. */
export type FormationCompaniesState =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error' }
  | { status: 'ready'; data: FormationCompaniesResponse };

/** Per-company working state while the three sources are merged server-side. */
export interface FormationCompanyAccumulator {
  name: string;
  accountId: string | null;
  domainOnly: boolean;
  sources: Set<FormationCompanySource>;
  subscribers: number;
  meetingIds: Set<string>;
  memberFromSource: boolean;
  /** True once any record names this company itself; false means it was only inferred from email domains. */
  recorded: boolean;
}

/** One person as a source lists them, before rows are built. Server-only working state: `email` never leaves the BFF. */
export interface FormationCompanyPerson {
  source: Exclude<FormationCompanySource, 'email_domain'>;
  /** Company on the record, or the one inferred from the email domain; empty when neither gives one. */
  name: string;
  accountId: string | null;
  /** Trimmed and lowercased; empty when the record has none. */
  email: string;
  /** True when `name` was inferred from the email domain. */
  inferred: boolean;
  /** True when the inferred `name` is the email domain itself. */
  domainOnly?: boolean;
  /** Set for meeting attendees. */
  meetingId?: string;
  isMember?: boolean;
}

/** A company an email domain resolves to. */
export interface FormationInferredCompany {
  name: string;
  accountId: string | null;
  /** True when neither CDP nor the account has a readable name, so `name` is the domain. */
  domainOnly: boolean;
}
