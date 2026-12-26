// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DashboardMetricCard } from './dashboard-metric.interface';

/** Canonical Org Lens membership tier classes, declared in rank order (Platinum highest). */
export type MembershipTierClass =
  | 'Platinum'
  | 'Premier'
  | 'Founding'
  | 'Strategic'
  | 'Gold'
  | 'Steering'
  | 'Silver'
  | 'General'
  | 'Associate'
  | 'End User'
  | 'Academic'
  | 'Contributor'
  | 'Other';

export interface OrgLensAccountContextResponse {
  accountId: string;
  accountName: string;
  logoUrl: string | null;
  cdevOrgId: string | null;
  cdevOrgName: string | null;
  cdevOrgLogo: string | null;
  isMember: boolean;
  memberAccountType: string | null;
  membershipId: string | null;
  membershipProjectId: string | null;
  membershipProjectName: string | null;
  membershipTierDisplayName: string | null;
  membershipTierClass: MembershipTierClass | null;
}

// Foundations and Projects section
/**
 * `lf_membership_unknown`: an LF foundation row of a company with no linked company account, so nothing says whether
 * it is a member. Never rendered as "Non-member"; sorts like `non_member` rows. `outside_lf` says where the foundation
 * sits, not membership.
 */
export type OrgLensRowKind = 'member' | 'non_member' | 'lf_membership_unknown' | 'outside_lf';
export type OrgRoleBadge = 'Director' | 'Member' | 'Non-Member';
export type VotingStatusBadge = 'Voting' | 'Observer' | '—';
export type GovernanceParticipationBucket = 'Active' | 'Partial' | 'Inactive' | '—';
export type ProjectInfluenceBucket = 'Leading' | 'Contributing' | 'Participating' | 'Silent';

/**
 * Whether the membership figures of an Overview response are known. They need a linked company account: a company
 * without one answers `available: false` with the reason, and its membership fields are `null`, never a value that
 * reads as "not a member".
 */
export interface OrgLensMembershipAvailability {
  available: boolean;
  reason?: 'no-linked-account';
}

/**
 * The company the Company Lens Overview shows. `key` is what the `/api/analytics/org-*` rows are read by and `lensKey`
 * what the `/api/orgs/:orgUid/lens/*` rows are: an account company's account id and org uid, or a CDP company's CDP id
 * for both. Empty until the company is known.
 */
export interface OrgOverviewCompany {
  kind: 'account' | 'cdp';
  key: string;
  lensKey: string;
  name: string;
  membershipTier: string | null;
  /**
   * False only for a CDP company the engagement credit layer never credits records to: its Meetings and Groups pages
   * are "Not available" there, not an empty page. An account company is always measured.
   */
  engagementMeasured: boolean;
}

/** One project row inside a foundation's inline-detail table; sorted by commits DESC on the wire. */
export interface OrgLensFoundationProject {
  projectId: string;
  projectSlug: string;
  projectName: string;
  isLfProject: boolean;
  /** The higher of the technical and ecosystem levels; the Projects tile counts by it. */
  influence: ProjectInfluenceBucket;
  /** The technical (code) level alone, shown in the Overview's project table; the Memberships drawer does not read it. */
  technicalInfluence?: ProjectInfluenceBucket;
  /**
   * LF maintainer roles of the account on the project overlapping the last 2 years (0 for a non-LF project, which the UI shows as a dash).
   * `null` when the roles table is unavailable (the UI shows a dash, never zero).
   */
  maintainers: number | null;
  contributors: number;
  collaborators: number;
  commits: number;
}

/** One row in the foundations table; `projects` is pre-loaded so caret toggle never fetches. */
export interface OrgLensFoundationRow {
  foundationId: string;
  foundationSlug: string;
  foundationName: string;
  foundationLogoUrl: string | null;
  rowKind: OrgLensRowKind;
  membershipTierClass: MembershipTierClass | null;
  membershipTierDisplayName: string | null;
  projectCount: number;
  badges: {
    /** `null` when membership is not available for the company (see `OrgLensMembershipAvailability`). */
    orgRole: OrgRoleBadge | null;
    /** `null` when membership is not available for the company. */
    votingStatus: VotingStatusBadge | null;
    governanceParticipation: GovernanceParticipationBucket;
    /** 0..1; null on outside-lf rows (no LF governance to participate in). */
    governanceAttendancePct: number | null;
  };
  /**
   * Whether the company holds at least one seat of each kind on the foundation. A yes or no only, and no seat holder is named.
   * The Governance column shows `boardMember` and `tacTocMember`; the all employee view shows `boardMember` and `committeeMember`.
   */
  governanceSeats: {
    boardMember: boolean;
    committeeMember: boolean;
    /** A seat on the foundation's own Technical Oversight or Technical Advisory Committee. */
    tacTocMember: boolean;
  };
  /** Meetings this week on the foundation by type; zero on Outside LF rows. These add up to the Meetings This Week tile. Absent is the same as zero. */
  meetingsThisWeek?: OrgLensMeetingTypeCounts;
  projects: OrgLensFoundationProject[];
}

/** Meetings by type, as the Meetings This Week tile and each foundation row carry them. */
export interface OrgLensMeetingTypeCounts {
  total: number;
  board: number;
  technical: number;
  marketing: number;
  workingGroup: number;
  other: number;
}

export interface OrgLensGovernanceRoles {
  total: number;
  boardMembers: number;
  committeeMembers: number;
}

export type OrgLensGovernanceRolesState = { status: 'off' | 'loading' | 'error' } | { status: 'ready'; counts: OrgLensGovernanceRoles };

export interface OrgLensFoundationsStatStrip {
  foundations: {
    /** Foundations the company is a member of; `null` when membership is not available for the company. */
    total: number | null;
    /** Zero buckets MUST be omitted on the wire. */
    breakdown: Partial<Record<MembershipTierClass, number>>;
  };
  projects: {
    total: number;
    leading: number;
    contributing: number;
    participating: number;
    silent: number;
  };
  meetingsThisWeek: {
    total: number;
    board: number;
    technical: number;
    marketing: number;
    workingGroup: number;
    other: number;
  };
}

export interface OrgLensFoundationsAndProjectsResponse {
  /** The company the rows are for: its account id, or the CDP id of a company with no linked account. */
  accountId: string;
  accountName: string;
  /** Whether the membership figures (member-foundations count, Voting Status) are known for the company. */
  membership: OrgLensMembershipAvailability;
  statStrip: OrgLensFoundationsStatStrip;
  /** Render-ordered: member tier-ranked → non-member (and membership-unknown) by project count → outside-lf last. */
  rows: OrgLensFoundationRow[];
}

/** Loading lifecycle states for the foundations-and-projects section UI. */
export type OrgLensFoundationsSectionStatus = 'loading' | 'error' | 'ready' | 'empty';

/** Combined status + payload for the foundations-and-projects component's state signal. */
export interface OrgLensFoundationsSectionState {
  status: OrgLensFoundationsSectionStatus;
  data: OrgLensFoundationsAndProjectsResponse | null;
}

/** The four Foundations and Projects stat-strip tiles; each opens a right-side detail panel. */
export type OrgLensTilePanelKind = 'foundations' | 'projects' | 'governance' | 'meetings';

/** What a tile panel is opened with: the figures already on screen, so a panel's header is the tile's own number. */
export interface OrgLensTilePanelData {
  companyName: string;
  /** The key the `/api/orgs/:orgUid/lens/*` reads take: the org uid, or a CDP company's CDP id. */
  lensKey: string;
  isCdp: boolean;
  strip: OrgLensFoundationsStatStrip;
  rows: OrgLensFoundationRow[];
  /** Router commands of the panel footer's destination page; `null` where that page is hidden or does not exist for the company. */
  footerLink: string[] | null;
  /** Base router commands of the company's projects page (a project's slug is appended); `null` where there is none (a CDP company). */
  projectLinkBase: string[] | null;
}

/** One row of the Foundations panel: a member foundation, which is what the Foundations tile counts. */
export interface OrgLensFoundationPanelRow {
  foundationId: string;
  foundationName: string;
  foundationSlug: string;
  foundationLogoUrl: string | null;
  tier: string;
  tierClass: MembershipTierClass;
  votingStatus: string;
  boardSeat: boolean;
}

/** One row of the Meetings panel: a foundation with meetings scheduled this week, which is what the Meetings This Week tile counts. */
export interface OrgLensMeetingPanelRow {
  foundationId: string;
  foundationName: string;
  foundationSlug: string;
  foundationLogoUrl: string | null;
  counts: OrgLensMeetingTypeCounts;
  /** The meetings by type, for example "3 Board · 2 Working Group". */
  summary: string;
}

/** One row of the Projects panel: a project of the company on one foundation, which is what the Projects tile counts. */
export interface OrgLensProjectPanelRow {
  key: string;
  projectId: string;
  projectSlug: string;
  projectName: string;
  foundationName: string;
  influence: ProjectInfluenceBucket;
  isLfProject: boolean;
  /** `null` for a non-LF project or unavailable roles: shown as a dash, never zero. */
  maintainers: number | null;
  contributors: number;
  commits: number;
  /** Router commands to the project's Company Lens page; `null` for a non-LF project or where the page is hidden. */
  link: string[] | null;
}

/** One row of the Governance Roles panel: one committee seat. */
export interface OrgLensGovernancePanelRow {
  key: string;
  personKey: string;
  personName: string;
  foundationName: string;
  committeeName: string;
  role: string;
  votingStatus: string;
  kind: 'Board' | 'Committee';
}

/** One count chip of a tile panel header; the chips of a panel sum to its total. */
export interface OrgLensTilePanelChip {
  label: string;
  count: number;
}

/** One tile of the Foundations and Projects stat strip as rendered. */
export interface OrgLensStatTile {
  kind: OrgLensTilePanelKind;
  label: string;
  total: number | null;
  /** Shows the "Not available" tag beside the number. */
  notAvailable: boolean;
  detail: string;
  /** The tile button's accessible name, which says when the figure is a fallback. */
  ariaLabel: string;
  icon: string;
  iconClass: string;
  borderClass: string;
  openable: boolean;
}

/** One person of the Governance Roles panel with their seats, when the panel groups by person. */
export interface OrgLensGovernancePersonGroup {
  personKey: string;
  personName: string;
  seats: OrgLensGovernancePanelRow[];
}

export type OrgLensGovernancePanelState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; seats: OrgLensGovernancePanelRow[] };

/** The sorts of the Governance Roles panel. */
export type OrgLensGovernancePanelSort = 'person' | 'foundation';

/** The sorts of the Projects panel. */
export type OrgLensProjectsPanelSort = 'commits' | 'contributors' | 'name';

/** The sorts of the Foundations panel. */
export type OrgLensFoundationsPanelSort = 'name' | 'tier';

/** The sorts of the Meetings panel. */
export type OrgLensMeetingsPanelSort = 'meetings' | 'name';

/** Where an Overview involvement card's panel links: a Company Lens page and the query that selects the tab or filter behind its number. */
export interface OrgOverviewCardLink {
  page: 'people' | 'events' | 'training';
  query: Readonly<Record<string, string>>;
  /** A CDP company's section of that name reads the query (the People page does; its Events and Training sections have no tabs or filters). */
  cdpReadsQuery: boolean;
  /** The card panel's footer link text. */
  footerLabel: string;
  /** Why the page's figures can differ from the card's, shown in the panel. */
  note?: string;
}

/** An Overview card's link resolved for the selected company: router commands plus the query that selects the tab or filter. */
export interface ResolvedOrgOverviewCardLink {
  commands: string[];
  queryParams: Record<string, string>;
}

/** What an Overview card's side panel is opened with: the card as shown, and its page link (null where the card has none for this view). */
export interface OrgOverviewCardDrawerData {
  card: DashboardMetricCard;
  link: ResolvedOrgOverviewCardLink | null;
  footerLabel: string;
  /** Why the linked page's figures can differ from the card's, or null when they match. */
  note: string | null;
}
