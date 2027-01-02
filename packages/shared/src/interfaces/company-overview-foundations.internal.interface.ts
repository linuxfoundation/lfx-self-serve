// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Company Lens Overview — warehouse row shapes the BFF selects for "Foundations and Projects".
// Read by the BFF only; the client contract lives in `org-lens.interface.ts`.

import type {
  GovernanceParticipationBucket,
  MembershipTierClass,
  OrgLensRowKind,
  OrgRoleBadge,
  ProjectInfluenceBucket,
  VotingStatusBadge,
} from './org-lens.interface';

/**
 * One row of the foundations rollup LEFT JOINed to its per-project detail: one row per (company, foundation, project);
 * a foundation with no involved project is a single row with every PROJECT_* column null. The sentinel foundation id
 * `__outside_lf__` is the Outside-LF umbrella row. The same shape for an account company (`ACCOUNT_ID` its account id)
 * and for a CDP company (`ACCOUNT_ID` its CDP id, membership columns NULL).
 */
export interface OrgLensFoundationsRawRow {
  ACCOUNT_ID: string;
  ACCOUNT_NAME: string;
  FOUNDATION_ID: string;
  FOUNDATION_SLUG: string | null;
  FOUNDATION_NAME: string;
  FOUNDATION_LOGO_URL: string | null;
  /** NULL when membership is not known for the company. */
  IS_MEMBER: boolean | null;
  IS_OUTSIDE_LF: boolean;
  MEMBERSHIP_TIER_CLASS: MembershipTierClass | null;
  MEMBERSHIP_TIER_DISPLAY_NAME: string | null;
  TIER_RANK: number | null;
  PROJECT_COUNT_LF: number;
  INFLUENCE_LEADING_COUNT: number;
  INFLUENCE_CONTRIBUTING_COUNT: number;
  INFLUENCE_PARTICIPATING_COUNT: number;
  INFLUENCE_SILENT_COUNT: number;
  BOARD_MEMBER_SEAT_COUNT: number;
  COMMITTEE_MEMBER_SEAT_COUNT: number;
  MEETINGS_THIS_WEEK_TOTAL: number;
  MEETINGS_THIS_WEEK_BOARD: number;
  MEETINGS_THIS_WEEK_TECHNICAL: number;
  MEETINGS_THIS_WEEK_MARKETING: number;
  MEETINGS_THIS_WEEK_WORKING_GROUP: number;
  MEETINGS_THIS_WEEK_OTHER: number;
  GOVERNANCE_ATTENDANCE_PCT: number | null;
  GOVERNANCE_PARTICIPATION_BUCKET: GovernanceParticipationBucket | null;
  /** NULL when membership is not known for the company. */
  ORG_ROLE: OrgRoleBadge | null;
  /** NULL when membership is not known for the company. */
  VOTING_STATUS: VotingStatusBadge | null;
  ROW_KIND: OrgLensRowKind;
  PROJECT_ID: string | null;
  PROJECT_SLUG: string | null;
  PROJECT_NAME: string | null;
  PROJECT_IS_LF_PROJECT: boolean | null;
  PROJECT_INFLUENCE_MAX_BUCKET: ProjectInfluenceBucket | null;
  PROJECT_TECHNICAL_INFLUENCE: ProjectInfluenceBucket | null;
  PROJECT_CONTRIBUTORS_COUNT: number | null;
  PROJECT_COLLABORATORS_COUNT: number | null;
  PROJECT_COMMITS_COUNT: number | null;
}
