// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MembershipTierClass,
  OrgLensFoundationsAndProjectsResponse,
  OrgLensFoundationsSectionState,
  OrgLensMembershipAvailability,
  OrgOverviewCardLink,
} from '../interfaces/org-lens.interface';
import type { OrgProfileAccountField, OrgProfileAddressField, OrgProfileFieldState } from '../interfaces/org-selector.interface';

/** Canonical 13-class membership tier order — used for breakdown rendering and any rank-aware comparator. */
export const MEMBERSHIP_TIER_ORDER: MembershipTierClass[] = [
  'Platinum',
  'Premier',
  'Founding',
  'Strategic',
  'Gold',
  'Steering',
  'Silver',
  'General',
  'Associate',
  'End User',
  'Academic',
  'Contributor',
  'Other',
];

/** Membership figures of an account company: always known. */
export const ORG_LENS_MEMBERSHIP_AVAILABLE: OrgLensMembershipAvailability = { available: true };

/** Membership figures of a company with no linked company account (a CDP company): not known, never "non-member". */
export const ORG_LENS_MEMBERSHIP_NO_LINKED_ACCOUNT: OrgLensMembershipAvailability = { available: false, reason: 'no-linked-account' };

/** Tag on a membership figure that is not known for the company, and its tooltip. */
export const ORG_LENS_MEMBERSHIP_UNAVAILABLE_TAG = 'Not available';
export const ORG_LENS_MEMBERSHIP_UNAVAILABLE_TOOLTIP = 'No linked company account';

/** Company Profile copy for fields that belong to a company account. */
export const ORG_PROFILE_UNAVAILABLE_VALUE = 'Not available';
export const ORG_PROFILE_NO_LINKED_ACCOUNT_LABEL = 'No linked company account';

/** State of every account-held Company Profile field on an account company's record. */
export const ORG_PROFILE_ACCOUNT_FIELD_STATES_MEASURED: Record<OrgProfileAccountField, OrgProfileFieldState> = {
  description: 'measured',
  website: 'measured',
  primaryDomain: 'measured',
  numberOfEmployees: 'measured',
  industry: 'measured',
  sector: 'measured',
  crunchBaseUrl: 'measured',
  updatedAt: 'measured',
};

/** State of every account-held Company Profile field on a CDP company's record. */
export const ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE: Record<OrgProfileAccountField, OrgProfileFieldState> = {
  description: 'unavailable',
  website: 'unavailable',
  primaryDomain: 'unavailable',
  numberOfEmployees: 'unavailable',
  industry: 'unavailable',
  sector: 'unavailable',
  crunchBaseUrl: 'unavailable',
  updatedAt: 'unavailable',
};

/** State of both addresses on an account company's address response. */
export const ORG_PROFILE_ADDRESS_FIELD_STATES_MEASURED: Record<OrgProfileAddressField, OrgProfileFieldState> = {
  primaryAddress: 'measured',
  billingAddress: 'measured',
};

/** State of both addresses on a CDP company's address response: they belong to a company account. */
export const ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE: Record<OrgProfileAddressField, OrgProfileFieldState> = {
  primaryAddress: 'unavailable',
  billingAddress: 'unavailable',
};

/** Empty-shaped Org Lens foundations-and-projects response — placeholder while the wire request resolves. */
export const ORG_LENS_FOUNDATIONS_EMPTY_RESPONSE: OrgLensFoundationsAndProjectsResponse = {
  accountId: '',
  accountName: '',
  membership: ORG_LENS_MEMBERSHIP_AVAILABLE,
  statStrip: {
    foundations: { total: 0, breakdown: {} },
    projects: { total: 0, leading: 0, contributing: 0, participating: 0, silent: 0 },
    meetingsThisWeek: { total: 0, board: 0, technical: 0, marketing: 0, workingGroup: 0, other: 0 },
  },
  rows: [],
};

/** Initial section state for the foundations-and-projects component — loading until the first response arrives. */
export const ORG_LENS_FOUNDATIONS_INITIAL_STATE: OrgLensFoundationsSectionState = { status: 'loading', data: null };

/** Foundation-logo letter-square fallback palette: deterministic `djb2(foundationId) % 5` map into the chromatic LFX families (excludes `gray` so squares never blend into the Outside-LF umbrella row). */
export const FOUNDATION_LOGO_SQUARE_PALETTE: readonly string[] = [
  'bg-blue-600 text-white',
  'bg-emerald-600 text-white',
  'bg-amber-600 text-white',
  'bg-red-600 text-white',
  'bg-violet-600 text-white',
];

/** 503 copy when the BFF could not verify the caller's access to an organization (grant roster or authorizer unavailable). */
export const ORG_ACCESS_UNVERIFIABLE_MESSAGE = "Couldn't verify your access to this company right now. Please try again.";

/** How long a copy-to-clipboard confirmation stays on screen in the Org Lens person-detail drawer. */
export const PERSON_DRAWER_COPIED_RESET_MS = 2000;

/** lf-dbt's view of the Overview Active Contributors trend (lfx-self-serve#4694); a read names it so a missing view degrades the trend only. */
export const ORG_CONTRIBUTORS_MONTHLY_VIEW = 'ORG_CONTRIBUTORS_MONTHLY';

export const ORG_CONTRIBUTORS_MONTHLY_PEOPLE_VIEW = 'ORG_CONTRIBUTORS_MONTHLY_PEOPLE';

export const ORG_OVERVIEW_COMPANY_QUERY_PARAM = 'company';

/** The panel note of the Event Attendees card: the Events page counts events, and its Registered status leaves out events attended without a registration. */
export const ORG_OVERVIEW_ATTENDEES_PAGE_NOTE =
  'The Events page lists events, not people, and its Registered status leaves out events people attended without registering, so its totals differ from this number.';

/** The panel note of the Event Speakers card: the Events page counts events, not people. */
export const ORG_OVERVIEW_EVENTS_PAGE_NOTE = 'The Events page lists events, not people, so its totals differ from this number.';

/** The panel note of a CDP company's Events and Training cards: its page covers a longer period and does not show the card's figure. */
export const ORG_OVERVIEW_CDP_PAGE_NOTE = "This company's page covers a longer period and does not show this figure, so its totals differ from this number.";

/**
 * Where each Overview involvement card opens (epic #7355, story #7356), keyed by the card's testId: the Company Lens page, the
 * query that lands on the tab or filter behind the number, and whether a CDP company's section of that name reads the query.
 * No `?range=`: the cards count in the Past 2 years window, every destination's default, so the page's headline matches.
 * `maintainers=only` is read by the People Contributors tab once the Maintainers filter lands (#7359); until then it is ignored.
 */
export const ORG_OVERVIEW_CARD_LINKS: Readonly<Record<string, OrgOverviewCardLink>> = {
  'org-overview-involvement-card-active-contributors': {
    page: 'people',
    query: { tab: 'contributors' },
    cdpReadsQuery: true,
    footerLabel: 'View contributors',
  },
  'org-overview-involvement-card-maintainers': {
    page: 'people',
    query: { tab: 'contributors', maintainers: 'only' },
    cdpReadsQuery: true,
    footerLabel: 'View maintainers',
  },
  'org-overview-involvement-card-event-attendees': {
    page: 'events',
    query: { tab: 'past', status: 'registered' },
    cdpReadsQuery: false,
    footerLabel: 'View past events',
    note: ORG_OVERVIEW_ATTENDEES_PAGE_NOTE,
  },
  'org-overview-involvement-card-event-speakers': {
    page: 'events',
    query: { tab: 'past', status: 'speaker-accepted' },
    cdpReadsQuery: false,
    footerLabel: 'View past events',
    note: ORG_OVERVIEW_EVENTS_PAGE_NOTE,
  },
  'org-overview-involvement-card-certified-employees': {
    page: 'training',
    query: { tab: 'certifications' },
    cdpReadsQuery: false,
    footerLabel: 'View certifications',
  },
  'org-overview-involvement-card-training-enrollments': { page: 'training', query: { tab: 'trainings' }, cdpReadsQuery: false, footerLabel: 'View trainings' },
  'org-overview-involvement-card-people-with-training-activity': { page: 'training', query: {}, cdpReadsQuery: false, footerLabel: 'View training' },
};

export const ORG_OVERVIEW_ROLL_UP_SCOPE_LOCALS_KEY = 'orgOverviewRollUpScope';

export const ORG_OVERVIEW_ROLL_UP_TOTALS_NOTE = 'A person in more than one company is counted once in the totals.';

export const ORG_OVERVIEW_ROLL_UP_SECTIONS_UNAVAILABLE = "Couldn't load the companies in this roll-up.";

/** ORG_CONTRIBUTORS_MONTHLY's monthly count without CDP team members, read under the default Team members = Exclude (lfx-self-serve#4685). */
export const ORG_CONTRIBUTORS_MONTHLY_EXCLUDING_COLUMN = 'UNIQUE_CONTRIBUTORS_EXCLUDING_TEAM_MEMBERS';

/** ORG_MAINTAINER_ROLES_MONTHLY's monthly roles without CDP team members, read under the default Team members = Exclude (lfx-self-serve#4685). */
export const ORG_MAINTAINER_ROLES_MONTHLY_EXCLUDING_COLUMN = 'ACTIVE_ROLES_EXCLUDING_TEAM_MEMBERS';

/** ORG_CODE_CONTRIBUTIONS' lifetime first commit per account and repository without CDP team members' commits, read under Exclude (lfx-self-serve#4685). */
export const ORG_REPO_FIRST_NON_TEAM_COMMIT_COLUMN = 'ORG_REPO_FIRST_NON_TEAM_COMMIT_TS';

/** ORG_CODE_ACTIVITY_DAILY's lifetime first code-contribution day per account and repository, by anyone (lfx-self-serve#6370). */
export const ORG_REPO_FIRST_CODE_CONTRIBUTION_COLUMN = 'org_repo_first_code_contribution_date';

/** The same day without CDP team members' activity, read under Exclude team members. */
export const ORG_REPO_FIRST_NON_TEAM_CODE_CONTRIBUTION_COLUMN = 'org_repo_first_non_team_code_contribution_date';

/**
 * Project Detail's sparkline tables: the account's value without CDP team members, read under the default
 * (lfx-self-serve#4685). Set only on the `maintainer-roles` series; NULL on every other series.
 */
export const ORG_LENS_PROJECT_ORG_VALUE_EXCLUDING_COLUMN = 'ORG_VALUE_EXCLUDING_TEAM_MEMBERS';

/** Project Detail's sparkline series (METRIC_KEY) of maintainer roles, drawn on the Maintainer roles card (lfx-self-serve#4605). */
export const ORG_LENS_PROJECT_MAINTAINER_ROLES_METRIC_KEY = 'maintainer-roles';

/** Page size of the Projects tile panel. */
export const ORG_LENS_PROJECTS_PANEL_PAGE_SIZE = 50;

/** The dot colour of each influence bucket in the Projects tile panel. */
export const ORG_LENS_INFLUENCE_DOT_CLASS: Record<'Leading' | 'Contributing' | 'Participating' | 'Silent', string> = {
  Leading: 'bg-emerald-700',
  Contributing: 'bg-blue-500',
  Participating: 'bg-amber-500',
  Silent: 'bg-gray-400',
};

/** Names that stand in for a missing one; a seat holder whose name parts are all one of these has no real name. */
export const ORG_LENS_PLACEHOLDER_SEAT_NAME = /^(unknown|unknown member|n\/a|none|null|-|—)$/i;

/**
 * Seats on a foundation's own TAC or TOC, as a Snowflake predicate over `ORG_PEOPLE_COMMITTEE_MEMBERSHIP` (and its CDP
 * twin). `PROJECT_ID = FOUNDATION_ID` leaves out subproject committees, as the board seat count does.
 */
export const ORG_LENS_TAC_TOC_SEAT_FILTER =
  "PROJECT_ID = FOUNDATION_ID AND COMMITTEE_TYPE IN ('Technical Oversight Committee/Technical Advisory Committee', 'Technical Oversight Committee', 'Technical Advisory Committee')";
