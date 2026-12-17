// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Company Lens — CDP companies (lfx-self-serve#2092): the wire shapes of `/api/companies/*`.
// Counts and labels only: no person-level field.

import { CDP_COMPANY_DATA_SECTION_KEYS, CDP_COMPANY_ERROR_CODES, CDP_COMPANY_SECTION_KEYS } from '../constants/cdp-company.constants';

/** A CDP company page section. */
export type CdpSectionKey = (typeof CDP_COMPANY_SECTION_KEYS)[number];

/** A page whose data `GET /api/companies/:cdpId/sections/:section` serves: every CDP page but the Overview. */
export type CdpDataSectionKey = (typeof CDP_COMPANY_DATA_SECTION_KEYS)[number];

/** Whether the server serves a section for this company. */
export type CdpSectionState = 'on' | 'off-by-design';

/** `ok`: a listed company with counts (searchable, or a published small group); the other two: addressable but not listed, shown with no counts. */
export type CdpCompanyPageState = 'ok' | 'no-activity' | 'not-enough-activity';

/** A refusal code of the CDP company BFF. */
export type CdpCompanyErrorCode = (typeof CDP_COMPANY_ERROR_CODES)[keyof typeof CDP_COMPANY_ERROR_CODES];

/** `GET /api/companies/availability`: the browser's only CDP audience signal. */
export interface CdpCompanyAvailability {
  available: boolean;
}

/** The browser's reading of `/availability`: `unverifiable` when the server could not decide (503), so pages show "could not verify". */
export type CdpCompanyAudienceSignal = 'available' | 'unavailable' | 'unverifiable';

/** One CDP row of the org selector: name and logo only, never a top project, domain or count. */
export interface CdpCompanyItem {
  cdpId: string;
  name: string;
  logoUrl?: string;
}

/**
 * A CDP company search answer, from two entry points of `CdpCompanySearchService`:
 * - `search`: the body of `GET /api/companies/search?name=` (LF staff).
 * - `searchTypeahead`: internal only; `GET /api/organizations/search` merges its rows into the work-history
 *   suggestions when `cdp_partial=true`.
 */
export interface CdpCompanySearchResponse {
  /** At most `CDP_COMPANY_SEARCH_MAX_ROWS` from `search`, `CDP_COMPANY_TYPEAHEAD_MAX_ROWS` from `searchTypeahead`. */
  items: CdpCompanyItem[];
  /** True when the read missed its deadline, failed, or the list was built more than 48 hours ago. */
  unavailable?: boolean;
}

/** Company-level facts of a CDP page; the top project only behind the caller's `project#viewer`. */
export interface CdpCompanySummary {
  cdpId: string;
  name: string;
  logoUrl?: string;
  topProjectName?: string;
  /** `YYYY-MM` of the latest counted activity; null when none is on record. */
  lastActiveMonth: string | null;
}

export interface CdpCompanySection {
  key: CdpSectionKey;
  state: CdpSectionState;
}

/** `GET /api/companies/:cdpId` for an addressable company. Non-`ok` states carry no counts and no sections are served for them. */
export interface CdpCompanyPage {
  state: CdpCompanyPageState;
  company: CdpCompanySummary;
  sections: CdpCompanySection[];
}

/** Where an old or B2B-linked CDP id now lives: another CDP id, or a company's Company Lens segment. */
export interface CdpCompanyRedirectTarget {
  kind: 'cdp' | 'b2b';
  /** `cdp`: a CDP id. `b2b`: the company's Company Lens address segment (slug, or SFID when it has none). */
  target: string;
}

/** `GET /api/companies/:cdpId` for a merged or B2B-linked id whose target the caller can read. */
export interface CdpCompanyRedirect {
  redirect: CdpCompanyRedirectTarget;
}

export type CdpCompanyResponse = CdpCompanyPage | CdpCompanyRedirect;

/** Every refusal body of `/api/companies/*`. Never echoes the id. */
export interface CdpCompanyErrorBody {
  code: CdpCompanyErrorCode;
}

export interface CdpCompanyProfile {
  name: string;
  logoUrl?: string;
  topProjectName?: string;
  lastActiveMonth: string | null;
}

/** Contributions section: code activity per repository, LF and non-LF projects, over the last 2 years, counts only. */
export interface CdpCompanyContributionRow {
  projectName: string;
  /** NULL for a counted activity with no repository. */
  repositoryPath: string | null;
  /** github, gitlab, gerrit or git; NULL without a repository. */
  source: string | null;
  codeActivities: number;
  /** `YYYY-MM-DD`: the company's first counted activity in the repository over all time, not only the last 2 years; null when the warehouse has no date. */
  firstActivityDate: string | null;
  /** `YYYY-MM-DD`; null when the warehouse has no date. */
  lastActivityDate: string | null;
}

export interface CdpCompanyContributions {
  rows: CdpCompanyContributionRow[];
}

export interface CdpCompanyEventRow {
  eventName: string;
  /** `YYYY-MM-DD`; null when the warehouse has no date. */
  eventDate: string | null;
  attendees: number;
}

/** Events section: people who attended, per event, at least 5 per row. */
export interface CdpCompanyEvents {
  rows: CdpCompanyEventRow[];
}

/** Training & Certification section: each total absent under 5 people. */
export interface CdpCompanyTraining {
  enrollments?: number;
  certifications?: number;
}

export interface CdpCompanyMeetingRow {
  projectName: string;
  meetingType: string;
  attendance: number;
}

/** Meetings section (LF staff only, behind its flag): attendance per project and meeting type. */
export interface CdpCompanyMeetings {
  rows: CdpCompanyMeetingRow[];
}

export interface CdpCompanyGroupRow {
  committeeName: string;
  projectName: string;
  activeSeats: number;
}

/** Groups section (LF staff only, behind its flag): active seats per committee or board. */
export interface CdpCompanyGroups {
  rows: CdpCompanyGroupRow[];
}

/** `GET /api/companies/:cdpId/sections/:section` payload per section. */
export interface CdpCompanySectionPayloads {
  contributions: CdpCompanyContributions;
  profile: CdpCompanyProfile;
  events: CdpCompanyEvents;
  training: CdpCompanyTraining;
  meetings: CdpCompanyMeetings;
  groups: CdpCompanyGroups;
}

/** Any one section payload. */
export type CdpCompanySectionPayload = CdpCompanySectionPayloads[CdpDataSectionKey];
