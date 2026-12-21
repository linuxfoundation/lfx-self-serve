// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Company Lens — CDP companies (lfx-self-serve#2092): warehouse row shapes the BFF selects from
// `PLATINUM_LFX_ONE.CDP_COMPANY_*` and the server-side audience answer.
// Read by the BFF only; the client contract lives in `cdp-company.interface.ts`.

import type { CdpCompanyErrorCode, CdpCompanyItem, CdpSectionKey } from './cdp-company.interface';
import type { OrgLensFoundationsRawRow } from './company-overview-foundations.internal.interface';
import type { OrgLensProjectRowColumns } from './org-lens-projects.interface';

/**
 * The strict CDP audience answer for one request: `in` (an LF staff member) admits the caller to every CDP
 * read, `out` is answered as an unknown address, `unverifiable` as "could not verify".
 */
export interface CdpAudienceAnswer {
  status: 'in' | 'out' | 'unverifiable';
}

/** The CDP company an Overview or Projects read is for, as the CDP key resolver stores it after the audience and page checks. */
export interface CdpOverviewCompany {
  cdpId: string;
  name: string;
  /** The engagement credit layer can credit records to this company; see `CdpCompanySummary.creditEligible`. */
  creditEligible: boolean;
}

/** A CDP page served by an account endpoint the CDP key resolver answers for a CDP id; its view is logged as this section. */
export type CdpAccountPageKey = Extract<
  CdpSectionKey,
  'overview' | 'projects' | 'people' | 'contributions' | 'profile' | 'events' | 'training' | 'meetings' | 'groups'
>;

/** The `outcome` of one `cdp_company_view` log event. */
export type CdpViewOutcome = 'ok' | 'redirect' | 'low_activity' | 'not_found' | 'not_measured' | 'could_not_verify' | 'could_not_load' | 'error';

/** What a CDP company service read answers: the value, or the refusal the controller sends as `{ code }`. */
export type CdpCompanyServiceResult<T> =
  | { ok: true; value: T; outcome: CdpViewOutcome }
  | { ok: false; status: 403 | 404 | 409 | 503; code: CdpCompanyErrorCode; outcome: CdpViewOutcome };

/** One row of the CDP search read: the list's build metadata on every row, the matched company's columns when any (no counts, domains, people or project columns). */
export interface CdpCompanySearchRow {
  CDP_ID: string | null;
  NAME: string | null;
  LOGO_URL: string | null;
  BUILT_AT: string | Date | null;
}

/** The cached answer of one search term: the rows with the list's build time, re-checked against the 48-hour limit on every hit. */
export interface CdpCompanySearchCacheEntry {
  items: CdpCompanyItem[];
  /** ISO timestamp of the list build the rows came from; null only when the list is empty (no build to serve). */
  builtAt: string | null;
}

/** One `CDP_COMPANY_PROFILE` row. */
export interface CdpCompanyProfileRow {
  NAME: string | null;
  LOGO_URL: string | null;
  TOP_PROJECT_SLUG: string | null;
  TOP_PROJECT_NAME: string | null;
  LAST_ACTIVE_MONTH: string | Date | null;
  IS_SEARCHABLE: boolean | null;
  /** Exactly 1 contributor in the last 730 days: listed and served like a searchable company. */
  IS_SMALL_GROUP: boolean | null;
  IS_ADDRESSABLE: boolean | null;
  /** Any counted activity in the last 730 days; tells the two low-activity states apart. */
  HAS_ACTIVITY_730D: boolean | null;
  /**
   * The engagement credit layer can credit records to this company. Read through the row's own object, so a warehouse
   * build without the column answers null (not eligible), never an error and never a zero.
   */
  IS_CREDIT_ELIGIBLE: boolean | string | null;
}

/** One `CDP_COMPANY_REDIRECTS` row. */
export interface CdpCompanyRedirectRow {
  TARGET_KIND: string | null;
  TARGET_ID: string | null;
}

/**
 * One `CDP_PROJECTS` row (lfx-self-serve#6610): the columns of an `ORG_LENS_PROJECTS` row, keyed by the CDP id instead
 * of the account, plus the company's contributor and participant counts per project. Counts and labels only: the table
 * has no person column. The slug keys the per-row `project#viewer` check. `IS_LF_PROJECT` is false for a project outside
 * the LF, which has no v2 project to check.
 */
export interface CdpProjectsRow extends OrgLensProjectRowColumns {
  CONTRIBUTORS_COUNT: number | null;
  PARTICIPANTS_COUNT: number | null;
  IS_LF_PROJECT: boolean | null;
}

/** One project slug a CDP company's code rows name (`CDP_CODE_ACTIVITY_DAILY`), for the caller's project check on Code Contributions. */
export interface CdpContributionsProjectRow {
  PROJECT_SLUG: string;
  /** TRUE when the CDP Projects page lists the project outside the LF on every row; only then can it skip `project#viewer`. */
  IS_OUTSIDE_LF: boolean | null;
}

/**
 * One `CDP_GROUPS` row (lfx-self-serve#6615): a committee a CDP company holds current seats on. `HOLDERS` counts distinct
 * seat holders, `CREDITED_SEATS` distinct seat records; the Groups page shows the first per row and sums the second.
 * Counts and labels only: the table has no person column.
 */
export interface CdpGroupsRow {
  COMMITTEE_SFID: string;
  COMMITTEE_NAME: string | null;
  COMMITTEE_TYPE: string | null;
  PROJECT_SLUG: string | null;
  PROJECT_NAME: string | null;
  HOLDERS: number | null;
  CREDITED_SEATS: number | null;
}

/** One `CDP_COMPANY_PROFILE` row read by the Participating Companies links. */
export interface CdpCompanyAddressableRow {
  CDP_ID: string | null;
}

/** The cached, caller-independent profile of one CDP id: the profile row, or why there is none. */
export type CdpCompanyProfileCacheEntry =
  | { kind: 'profile'; profile: CdpCompanyCachedProfile }
  | { kind: 'redirect'; targetKind: 'cdp' | 'b2b'; targetId: string }
  | { kind: 'unknown' };

/** The profile columns a page needs, unfiltered; the top project is filtered per caller after the cache. */
export interface CdpCompanyCachedProfile {
  name: string;
  logoUrl: string | null;
  topProjectSlug: string | null;
  topProjectName: string | null;
  lastActiveMonth: string | null;
  isSearchable: boolean;
  /** Exactly 1 contributor in the last 730 days, published by the warehouse: served like a searchable company. */
  isSmallGroup: boolean;
  hasActivity730d: boolean;
  /** The engagement credit layer can credit records to the company; false when the warehouse build predates the column. */
  creditEligible: boolean;
}

/** One `CDP_OVERVIEW_FOUNDATION_COVERAGE` row. */
export interface CdpOverviewCoverageRow {
  FOUNDATION_ID: string;
  FOUNDATION_SLUG: string;
  FOUNDATION_NAME: string;
  FOUNDATION_COUNT: number | null;
}

/** The `CDP_OVERVIEW_CONTRIBUTORS` row of a company: its 2-year Active Contributors headline. */
export interface CdpOverviewContributorsHeadlineRow {
  ACTIVE_CONTRIBUTORS: number | null;
}

/** One `CDP_OVERVIEW_CONTRIBUTORS_MONTHLY` row, the count without CDP team members read as `UNIQUE_CONTRIBUTORS`. */
export interface CdpOverviewContributorsMonthlyRow {
  MONTH_START_DATE: Date | string;
  UNIQUE_CONTRIBUTORS: number | null;
}

/** One `CDP_OVERVIEW_MAINTAINER_ROLES` row: the company's roles on one project over the last 2 years. */
export interface CdpOverviewMaintainerRolesRow {
  PROJECT_ID: string | null;
  IS_LF_PROJECT: boolean | null;
  MAINTAINER_ROLES: number | null;
}

/** One `CDP_OVERVIEW_MAINTAINER_ROLES_MONTHLY` row, the count without CDP team members' roles read as `ACTIVE_ROLES`. */
export interface CdpOverviewMaintainerRolesMonthlyRow {
  METRIC_MONTH: Date | string;
  ACTIVE_ROLES: number | null;
}

/** One `CDP_OVERVIEW_EVENT_PARTICIPATION_MONTHLY` row; the totals repeat on every row of the company. */
export interface CdpOverviewEventsMonthlyRow {
  MONTH_START_DATE: Date | string;
  ATTENDEES: number | null;
  SPEAKERS: number | null;
  TOTAL_ATTENDEES: number | null;
  TOTAL_SPEAKERS: number | null;
}

/** The `CDP_OVERVIEW_TRAINING_STATS` row of a company. */
export interface CdpOverviewTrainingStatsRow {
  PEOPLE_WITH_TRAINING_ACTIVITY: number | null;
  COURSES_TAKEN: number | null;
  CERTIFICATIONS: number | null;
  CERTIFIED_PEOPLE: number | null;
  TRAININGS_COMPLETED: number | null;
  PEOPLE_IN_TRAINING: number | null;
  AS_OF_TS: Date | string | null;
}

/** The cached Foundations and Projects rows of a CDP company, unfiltered; `missing` (a table not built yet) is never stored. */
export interface CdpOverviewFoundationsCacheEntry {
  rows: OrgLensFoundationsRawRow[];
  missing: boolean;
}
