// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Where a company was found on a formation project (#5477). */
export type FormationCompanySource = 'committee' | 'meetings' | 'mailing_list';

/** `member` only when a source says so; everything else is `unknown` and renders as a dash, never as "Not a member". */
export type FormationCompanyMembership = 'member' | 'unknown';

/** One company on a formation project. Names and counts only: no person, email or contact detail. */
export interface FormationCompanyRow {
  /** Stable row key: the account id when a source carries one, otherwise the normalized name. */
  key: string;
  name: string;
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
  sources: Set<FormationCompanySource>;
  subscribers: number;
  meetingIds: Set<string>;
  memberFromSource: boolean;
}
