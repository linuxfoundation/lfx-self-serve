// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgLensAccountContextResponse } from './org-lens.interface';

/** Where a company was found on a formation project (#5477). */
export type FormationCompanySource = 'committee' | 'meetings' | 'mailing_list' | 'profile' | 'email_domain';

/** How a company was worked out when no record names it: the person's LFX profile (#7800) or their email domain (#7794). */
export type FormationCompanyInference = Extract<FormationCompanySource, 'profile' | 'email_domain'>;

/** `member` only when a source says so; everything else is `unknown` and renders as a dash, never as "Not a member". */
export type FormationCompanyMembership = 'member' | 'unknown';

/** One company on a formation project. Names and counts only: no person, email or contact detail. */
export interface FormationCompanyRow {
  /** Stable row key: the account id when a source record, a profile employer or an email-domain match gives one, otherwise the normalized name. */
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
  /** True when a lookup was skipped or cut by a budget or timeout, so the list is not final (#7820). */
  partial: boolean;
  /** People whose company lookup was skipped or cut by a budget or timeout; 0 when none was. A lookup that fails for another reason is not counted. */
  unmatched_members: number;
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
  /** True once any record names this company itself; false means it was only inferred. */
  recorded: boolean;
  /** The inferences that put people in this row; shown only when `recorded` is false. */
  inferredFrom: Set<FormationCompanyInference>;
}

/** One person as a source lists them, before rows are built. Server-only working state: `email` never leaves the BFF. */
export interface FormationCompanyPerson {
  source: Exclude<FormationCompanySource, FormationCompanyInference>;
  /** Company on the record, or the inferred one; empty when nothing gives one. */
  name: string;
  accountId: string | null;
  /** Trimmed and lowercased; empty when the record has none. */
  email: string;
  /** Where `name` came from when no record gives one; `false` for a company on the record. */
  inferred: FormationCompanyInference | false;
  /** LFID username of a committee member, used only to read their profile employer (#7800). Never leaves the BFF. */
  username?: string;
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

/** A person's cached current profile employer (#7800); null when the profile names none. Server-only. */
export interface FormationProfileEmployerEntry {
  employer: { name: string; organizationId?: string } | null;
}

/** Profile employers by username, and the usernames whose profile or account read was skipped or timed out (#7820). Server-only. */
export interface FormationProfileLookupResult {
  employers: Map<string, FormationInferredCompany>;
  cut: Set<string>;
}

/** Companies by email domain, and the domains whose company or account lookup was skipped or timed out (#7820). Server-only. */
export interface FormationDomainLookupResult {
  companies: Map<string, FormationInferredCompany>;
  cut: Set<string>;
}

/** A company email domain lookup, and whether its account read timed out (#7820). Server-only. */
export interface FormationDomainCompany {
  company: FormationInferredCompany | null;
  accountCut: boolean;
}

/** An account read: the account when one was found, and whether the read timed out (#7820). Server-only. */
export interface FormationAccountRead {
  account: OrgLensAccountContextResponse | null;
  cut: boolean;
}

/** Milliseconds spent in each phase of one companies request (#7820). Durations only. */
export interface FormationCompaniesTimings {
  markers_ms: number;
  committee_ms: number;
  mailing_list_ms: number;
  meetings_ms: number;
  profile_ms: number;
  profile_account_ms: number;
  domain_ms: number;
  membership_ms: number;
}
