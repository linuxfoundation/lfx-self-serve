// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { OrgLensRowOrganization } from './org-memberships.interface';
import type { OrgLensRollUpCoverage, OrgRollUpSetOrg } from './org-selector.interface';

export interface OrgOverviewFamilyScope {
  readonly rollUpKey: string;
  readonly members: readonly OrgRollUpSetOrg[];
  readonly organizations: readonly OrgRollUpSetOrg[];
  readonly coverage: OrgLensRollUpCoverage;
}

export interface OrgOverviewRollUpFields {
  organizations?: OrgLensRowOrganization[];
  rollUp?: OrgLensRollUpCoverage;
}

/** The companies, and the coverage, one family read served for a roll-up on the Company Overview. */
export interface OrgOverviewRollUpAnswer {
  rollUpKey: string;
  organizations: readonly OrgLensRowOrganization[];
  coverage: OrgLensRollUpCoverage | null;
}

/** What one company's foundations and projects section showed, for ordering the sections on a roll-up Overview. A failed read counts as no data. */
export interface OrgOverviewSectionCounts {
  foundations: number;
  projects: number;
}

/** Foundation entry in the org foundation coverage response. */
export interface OrgFoundationCoverageFoundation {
  foundationId: string;
  foundationSlug: string;
  foundationName: string;
}

/** GET /api/analytics/org-foundation-coverage — how many LF foundations this organization is involved in. */
export interface OrgFoundationCoverageResponse extends OrgOverviewRollUpFields {
  accountId: string;
  /** `null` when the count could not be read (a CDP company's table missing or failing); never a 0 that was not measured. */
  foundationCount: number | null;
  foundations: OrgFoundationCoverageFoundation[];
}

/** GET /api/analytics/org-involvement-contributors-monthly — active contributors in all projects (lfx-self-serve#4694). */
export interface OrgInvolvementContributorsMonthlyResponse extends OrgOverviewRollUpFields {
  accountId: string;
  /** `null` when the headline could not be read (a CDP company's table missing or failing); never a 0 that was not measured. */
  totalActiveContributors: number | null;
  monthlyData: number[];
  monthlyLabels: string[];
}

/** GET /api/analytics/org-involvement-maintainers-monthly — the account's maintainer roles in all projects (lfx-self-serve#4482, #4694). */
export interface OrgInvolvementMaintainersMonthlyResponse extends OrgOverviewRollUpFields {
  accountId: string;
  /**
   * Maintainer roles in all projects overlapping the last 2 years to today — the same count as People -> Contributors at its defaults.
   * `null` when the roles table is unavailable (never shown as zero).
   */
  maintainerRoles: number | null;
  /** Maintainer roles in all projects held in each month, oldest first. */
  monthlyData: number[];
  monthlyLabels: string[];
}

/** GET /api/analytics/org-involvement-event-attendance-monthly — cross-foundation event attendance (12-month window). */
export interface OrgInvolvementEventAttendanceMonthlyResponse extends OrgOverviewRollUpFields {
  accountId: string;
  accountName: string;
  /** Distinct people who registered or attended foundation events over the window — NOT the sum of the monthly points. */
  totalAttended: number | null;
  /** Distinct accepted speakers over the window — NOT the sum of the monthly points. `null` when it could not be read. */
  totalSpeakers: number | null;
  attendeesMonthlyData: number[];
  speakersMonthlyData: number[];
  monthlyLabels: string[];
}
