// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  OrgAccessListResponse,
  OrgAccessRole,
  OrgAccessTypeFilterOption,
  OrgAllEmployeeActivityOption,
  OrgAllEmployeeCompanyEmailFilter,
  OrgAllEmployeeCompanyEmailOption,
  OrgAllEmployeeEmploymentFilter,
  OrgAllEmployeeEmploymentOption,
  OrgAllEmployeeKeyContactFilter,
  OrgAllEmployeeKeyContactOption,
  OrgAllEmployeeStats,
  OrgAllEmployeesResponse,
  OrgContributorStatsBaseline,
  OrgContributorsResponse,
  OrgEmploymentFilter,
  OrgEmploymentOption,
  OrgEventAttendeesResponse,
  OrgMaintainersFilter,
  OrgMaintainersOption,
  OrgPeopleRelation,
  OrgScopeFilter,
  OrgScopeOption,
  OrgTeamMembersFilter,
  OrgTeamMembersOption,
  OrgTraineesResponse,
  PeopleTabConfig,
  PeopleTabId,
} from '../interfaces';
import { ORG_LENS_DEFAULT_TIME_RANGE } from './org-lens-time-range.constants';

/** Org People page tabs in visible order (`all` is the default). */
export const PEOPLE_TABS: readonly PeopleTabConfig[] = [
  { id: 'all', label: 'All Employees', icon: 'fa-light fa-users', noun: 'all employees' },
  { id: 'board', label: 'Board', icon: 'fa-light fa-user-tie', noun: 'board members' },
  { id: 'committee', label: 'Committee', icon: 'fa-light fa-users-rectangle', noun: 'committee members' },
  { id: 'contacts', label: 'Key Contacts', icon: 'fa-light fa-address-card', noun: 'key contacts' },
  { id: 'contributors', label: 'Contributors', icon: 'fa-light fa-code', noun: 'contributors' },
  { id: 'events', label: 'Event Attendees', icon: 'fa-light fa-calendar', noun: 'event attendees' },
  { id: 'training', label: 'Trainees', icon: 'fa-light fa-graduation-cap', noun: 'trainees' },
  // Spec 025 — Org Lens Access is always the LAST tab.
  { id: 'access', label: 'Company Lens Access', icon: 'fa-light fa-shield-halved', noun: 'company lens access' },
] as const;

/** Default tab — URL drops `?tab=` when active to keep deep links clean. */
export const DEFAULT_PEOPLE_TAB_ID: PeopleTabId = 'all';

/** Page-header description of the People page, an account's and a CDP company's. */
export const ORG_PEOPLE_PAGE_DESCRIPTION =
  'All employee involvement with the Linux Foundation — board, committees, maintainership, code, training, and events.';

/**
 * People tabs built on a company's Salesforce account (its key contacts and who may open Company Lens for it): a CDP
 * company has none, so these tabs show the unavailable state, never an empty list.
 */
export const PEOPLE_ACCOUNT_ONLY_TAB_IDS: ReadonlySet<PeopleTabId> = new Set<PeopleTabId>(['contacts', 'access']);

/** Why an account-only People tab is unavailable on a CDP company's page (under the shared "Not available for CDP companies"). */
export const PEOPLE_CDP_UNAVAILABLE_SUBTITLE = 'This company has no company account, so there are no key contacts or Company Lens Access to show.';

/**
 * The view a CDP company's training request comes from: the People → Trainees tab (`people`) or the Training &
 * Certification page (`training`). Either reads the people-list view of its training, not its Overview tile.
 */
export const ORG_TRAINING_PEOPLE_VIEW_QUERY_PARAM = 'view';
export const ORG_TRAINING_PEOPLE_VIEW = 'people';
export const ORG_TRAINING_PAGE_VIEW = 'training';

/** Derived from PEOPLE_TABS; used to validate `?tab=` query-param input. */
export const VALID_PEOPLE_TAB_IDS: ReadonlySet<PeopleTabId> = new Set(PEOPLE_TABS.map((t) => t.id));

/** Initial visible-row cap on the All Employees table before "Show All" is clicked. */
export const ORG_ALL_EMPLOYEES_INITIAL_LIMIT = 30;

export const ORG_PEOPLE_COMPANY_QUERY_PARAM = 'company';

export const ORG_PEOPLE_FAMILY_READ_CONCURRENCY = 4;

export const ORG_PEOPLE_ROLL_UP_COUNT_NOTE = 'A person at more than one company is counted once.';

export const ORG_ALL_EMPLOYEES_EMPTY = 'No employees found for this company.';

export const ORG_ALL_EMPLOYEES_ROLL_UP_EMPTY = 'No employees found for these companies.';

/** Display name of a roster row whose stored name is blank or a bracketed placeholder and that carries no address. */
export const ORG_PEOPLE_UNKNOWN_MEMBER_NAME = 'Unknown member';

/** Zero-valued OrgAllEmployeeStats — fallback when the stats query returns no rows. */
export const EMPTY_ORG_ALL_EMPLOYEE_STATS: OrgAllEmployeeStats = {
  activeInOss: 0,
  inGovernance: 0,
  codeContributors: 0,
  eventAttendees: 0,
  trainees: 0,
};

/** Zero-valued OrgAllEmployeesResponse — used as the toSignal initialValue and the empty-account fallback. */
export const EMPTY_ORG_ALL_EMPLOYEES_RESPONSE: OrgAllEmployeesResponse = {
  accountId: '',
  rows: [],
  stats: EMPTY_ORG_ALL_EMPLOYEE_STATS,
  foundations: [],
};

/** Activity-filter dropdown options for the All Employees table. */
export const ORG_ALL_EMPLOYEE_ACTIVITY_OPTIONS: readonly OrgAllEmployeeActivityOption[] = [
  { label: 'All Activity', value: 'all' },
  { label: 'Board & Committee', value: 'governance' },
  { label: 'Code Contributions', value: 'code' },
  { label: 'Events', value: 'events' },
  { label: 'Training', value: 'training' },
] as const;

/** Employment-filter dropdown options for the All Employees table (lfx-self-serve#4311). */
export const ORG_ALL_EMPLOYEE_EMPLOYMENT_OPTIONS: readonly OrgAllEmployeeEmploymentOption[] = [
  { label: 'Current employees', value: 'current' },
  { label: 'Former employees', value: 'former' },
  { label: 'All employees', value: 'all' },
] as const;

/**
 * Default employment filter on All Employees — everyone credited to the org at the time, as LFX Insights counts
 * (lfx-self-serve#4694). The URL drops `?employment=` when it is active.
 */
export const DEFAULT_ORG_ALL_EMPLOYEE_EMPLOYMENT: OrgAllEmployeeEmploymentFilter = 'all';

/**
 * Company email filter options for the All Employees table: what the person drawer's company-email lookup answers for
 * each row. Rows without a status (the server could not read the company-email keys) are listed only under `all`.
 */
export const ORG_ALL_EMPLOYEE_COMPANY_EMAIL_OPTIONS: readonly OrgAllEmployeeCompanyEmailOption[] = [
  { label: 'All email statuses', value: 'all' },
  { label: 'Has company email', value: 'has' },
  { label: 'No verified company email', value: 'none' },
  { label: 'Unlinked profile', value: 'unconfirmed' },
] as const;

/** Default Company email filter on All Employees; the URL drops `?companyEmail=` when it is active. */
export const DEFAULT_ORG_ALL_EMPLOYEE_COMPANY_EMAIL: OrgAllEmployeeCompanyEmailFilter = 'all';

/** Most LF usernames bound in one All Employees Company email filter read of the LF-account views. */
export const ORG_LF_USERNAME_EMAIL_STATUS_BATCH_SIZE = 500;

/**
 * Key Contact filter options for the All Employees table: everyone, anyone holding a role, anyone holding none, then each
 * of the nine canonical roles. A role string outside the nine is matched only by `any`.
 */
export const ORG_ALL_EMPLOYEE_KEY_CONTACT_OPTIONS: readonly OrgAllEmployeeKeyContactOption[] = [
  { label: 'All key contact roles', value: 'all' },
  { label: 'Any key contact role', value: 'any' },
  { label: 'Not a key contact', value: 'none' },
  { label: 'Representative/Voting Contact', value: 'Representative/Voting Contact' },
  { label: 'Authorized Signatory', value: 'Authorized Signatory' },
  { label: 'Billing Contact', value: 'Billing Contact' },
  { label: 'Marketing Contact', value: 'Marketing Contact' },
  { label: 'Technical Contact', value: 'Technical Contact' },
  { label: 'PO Contact', value: 'PO Contact' },
  { label: 'PR Contact', value: 'PR Contact' },
  { label: 'Legal Contact', value: 'Legal Contact' },
  { label: 'Event Sponsorship Contact', value: 'Event Sponsorship Contact' },
] as const;

/** Default Key Contact filter on All Employees; the URL drops `?keyContact=` when it is active. */
export const DEFAULT_ORG_ALL_EMPLOYEE_KEY_CONTACT: OrgAllEmployeeKeyContactFilter = 'all';

/** Most key-contact record ids one drawer company-email lookup takes (`by-key-contact/company-emails?ids=`). */
export const ORG_KEY_CONTACT_EMAIL_LOOKUP_MAX_IDS = 50;

/**
 * Hint on an All Employees row for someone with code credited to the company but no employment record there
 * (lfx-self-serve#4730): neither current nor former, so listed only under "All employees".
 */
export const ORG_ALL_EMPLOYEE_UNCLASSIFIED_ROW_NOTE =
  'No employment record at this company: listed for code credited to it, only under "All employees", not as a current or former employee.';

/** Employment-filter dropdown options for any People tab — the All Employees options, one list for every tab. */
export const ORG_EMPLOYMENT_OPTIONS: readonly OrgEmploymentOption[] = ORG_ALL_EMPLOYEE_EMPLOYMENT_OPTIONS;

/** Accessible label of a People tab's employment filter. */
export const ORG_EMPLOYMENT_LABEL = 'Employment';

/**
 * Default employment filter on People → Contributors and Org Lens Access (lfx-self-serve#4627) — the URL drops
 * `?employment=` when it is active. Everyone, former employees included: Contributors keeps matching the Overview's
 * Active Contributors card, and Access lists every principal. All Employees has the same default.
 */
export const DEFAULT_ORG_EMPLOYMENT: OrgEmploymentFilter = 'all';

/**
 * Team members filter on People → Contributors, People → All Employees, the Code Contributions page (lfx-self-serve#4685)
 * and the Projects page's Contributors column (lfx-self-serve-ops#1246): people marked as team members in the Community
 * Data Platform (CDP). Excluded by default, on LFX Insights' rule, which leaves them out of code-based numbers only: code
 * counts, contributors and maintainer roles. Seats, events and training are not affected. The Overview's contributors
 * and maintainer roles follow the default.
 */
export const ORG_TEAM_MEMBERS_OPTIONS: readonly OrgTeamMembersOption[] = [
  { label: 'Exclude team members', value: 'exclude' },
  { label: 'Include team members', value: 'include' },
] as const;

/**
 * Maintainers filter on People → Contributors (lfx-self-serve#7359): `only` narrows the list to people holding at least
 * one maintainer role (ORG_MAINTAINER_ROLES, the same roles, window and team-member rule as the tab's Maintainer roles
 * stat). The Overview's Maintainer roles card links to it as `?tab=contributors&maintainers=only`.
 */
export const ORG_MAINTAINERS_OPTIONS: readonly OrgMaintainersOption[] = [
  { label: 'All contributors', value: 'all' },
  { label: 'Maintainers only', value: 'only' },
] as const;

/** Default maintainers filter — everyone; the URL drops `?maintainers=` when it is active. */
export const DEFAULT_ORG_MAINTAINERS: OrgMaintainersFilter = 'all';

/** URL query parameter of the maintainers filter. */
export const ORG_MAINTAINERS_QUERY_PARAM = 'maintainers';

/** Accessible label of the maintainers filter. */
export const ORG_MAINTAINERS_LABEL = 'Maintainers';

/** Default team members filter — the URL drops `?teamMembers=` when it is active. */
export const DEFAULT_ORG_TEAM_MEMBERS: OrgTeamMembersFilter = 'exclude';

/** URL query parameter of the team members filter. */
export const ORG_TEAM_MEMBERS_QUERY_PARAM = 'teamMembers';

/** Accessible label of the team members filter. */
export const ORG_TEAM_MEMBERS_LABEL = 'Team members';

/** Tooltip on the team members filter. */
export const ORG_TEAM_MEMBERS_TOOLTIP =
  'People marked as team members in the Community Data Platform. LFX Insights leaves them out of code contributions and maintainer roles; Company Lens does too by default. Seats, events and training are not affected.';

/** Tooltip on the Projects page's team members filter, where only the Contributors column follows the pick (lfx-self-serve-ops#1246). */
export const ORG_TEAM_MEMBERS_PROJECTS_TOOLTIP = `${ORG_TEAM_MEMBERS_TOOLTIP} On this page it applies to the Contributors column only.`;

/** Note shown when Exclude team members is picked but the team-member data cannot be read (lfx-self-serve#4685). */
export const ORG_TEAM_MEMBERS_UNAVAILABLE_NOTE = 'Team-member data is unavailable; counts include team members.';

/** Hint on the Contributors empty state at the default view, where team members are excluded and may be the only coders (lfx-self-serve#4685). */
export const ORG_TEAM_MEMBERS_EMPTY_HINT = 'CDP team members are excluded. Choose Include team members to see them.';

/** The person-level CDP team-member flag lf-dbt adds to the Org Lens People, code and maintainer-roles models (lfx-self-serve#4685). */
export const ORG_CDP_TEAM_MEMBER_COLUMN = 'IS_CDP_TEAM_MEMBER';

/**
 * Organization-scope filter on the Org Lens pages with contributor counts — People → Contributors and All Employees (code
 * only), Code Contributions, Projects and Project Detail (lfx-self-serve-ops#1219); the Overview counts the default. `insights`, the default, counts
 * only the crowd.dev organization behind the account's LFX Insights page and only repositories LFX Insights counts, as
 * that page does; `all` counts every organization linked to the account in every repository. Maintainer roles, seats,
 * events and training are not affected.
 */
export const ORG_SCOPE_OPTIONS: readonly OrgScopeOption[] = [
  { label: 'Insights company', value: 'insights' },
  { label: 'All related companies', value: 'all' },
] as const;

/** Default organization scope — the URL drops `?orgScope=` when it is active. */
export const DEFAULT_ORG_SCOPE: OrgScopeFilter = 'insights';

/** URL query parameter of the organization-scope filter. */
export const ORG_SCOPE_QUERY_PARAM = 'orgScope';

/** Accessible label of the organization-scope filter. */
export const ORG_SCOPE_LABEL = 'Company scope';

/** Tooltip on the organization-scope filter while All related organizations is picked. */
export const ORG_SCOPE_ALL_TOOLTIP =
  'Counts every company linked to this company account (subsidiaries, acquisitions and duplicate records), in every repository.';

/** Added to the organization-scope tooltip on People → All Employees, whose other columns are not code. */
export const ORG_SCOPE_CODE_ONLY_NOTE = 'Applies to code contributions only.';

/** Added to the organization-scope tooltip on Projects, where only the Contributors column follows the pick. */
export const ORG_SCOPE_PROJECTS_NOTE = 'Applies to the Contributors column only.';

/** Added to the organization-scope tooltip on Project Detail, where maintainer roles, health and influence scores do not follow the pick. */
export const ORG_SCOPE_PROJECT_DETAIL_NOTE = "Applies to contributor, commit and pull request counts, and to which leaderboard row is this company's.";

/**
 * Note on the info button of a disabled organization-scope filter (its tooltip and accessible label): the account has no
 * Insights organization, or its Insights organization has no code activity on the account in the past 730 days (lf-dbt
 * `HAS_INSIGHTS_ORG`), so only All related organizations is offered.
 */
export const ORG_SCOPE_UNAVAILABLE_NOTE =
  'This company has no LFX Insights page with code activity in the past two years; counts include every related company.';

/** The sentence a count's caption or tooltip adds for the organization scope it counts (lfx-self-serve-ops#1219). */
export const ORG_SCOPE_CAPTION_PHRASE: Readonly<Record<OrgScopeFilter, string>> = {
  insights: "Only the company's LFX Insights page, in repositories LFX Insights counts.",
  all: 'Every company related to this one, in every repository.',
};

export const ORG_SCOPE_ROLL_UP_INSIGHTS_TOOLTIP =
  "Counts only each company's LFX Insights page, and only repositories LFX Insights counts. Maintainer roles are not affected.";

export const ORG_SCOPE_ROLL_UP_ALL_TOOLTIP =
  'Counts every company linked to each company account (subsidiaries, acquisitions and duplicate records), in every repository.';

export const ORG_SCOPE_ROLL_UP_UNAVAILABLE_NOTE =
  'None of these companies has an LFX Insights page with code activity in the past two years; counts include every related company.';

export const ORG_SCOPE_ROLL_UP_CAPTION_PHRASE: Readonly<Record<OrgScopeFilter, string>> = {
  insights: "Only each company's LFX Insights page, in repositories LFX Insights counts.",
  all: 'Every company related to each of these companies, in every repository.',
};

export const ORG_SCOPE_ROLL_UP_NAMED_NOTE_LIMIT = 3;

export const ORG_SCOPE_ROLL_UP_FALLBACK_NOTE = 'Companies with no LFX Insights page count all their related companies.';

// Trainees tab (LFXV2-1876) — bulk-load + client-side filter pattern.

/** Rows-per-page options of the Trainees table and of its learners-not-on-the-people-list section. */
export const ORG_TRAINEES_PAGE_SIZE_OPTIONS: readonly number[] = [10, 25, 50];

/** Default rows per page of the Trainees table and of its learners-not-on-the-people-list section. */
export const ORG_TRAINEES_DEFAULT_PAGE_SIZE = 10;

/**
 * Prefix of the per-response key the BFF gives a Trainees learner not on the people list (`outside:1`, `outside:2`, …)
 * in place of their warehouse key (lfx-self-serve#4287). The `:` fails `PERSON_KEY_PATTERN`, so the person endpoints
 * reject it with a 400.
 */
export const ORG_TRAINEE_OUTSIDE_KEY_PREFIX = 'outside:';

/** Zero-valued Trainees response — `toSignal` initialValue + empty-account fallback. */
export const EMPTY_ORG_TRAINEES_RESPONSE: OrgTraineesResponse = {
  accountId: '',
  timeRange: ORG_LENS_DEFAULT_TIME_RANGE,
  trainees: [],
  pairs: [],
  details: [],
  outsideLearners: [],
  formerOnPeopleList: { people: 0, pairs: 0 },
  asOf: null,
};

// Event Attendees tab (LFXV2-1875) — same bundle-then-client-filter pattern as Trainees.

/** Initial visible-row cap on the Event Attendees table before "Show All" is clicked. */
export const ORG_EVENT_ATTENDEES_INITIAL_LIMIT = 30;

/** Zero-valued Event Attendees response — `toSignal` initialValue + empty-account fallback. */
export const EMPTY_ORG_EVENT_ATTENDEES_RESPONSE: OrgEventAttendeesResponse = {
  accountId: '',
  details: [],
  summary: { attendeesCount: 0, speakersCount: 0, eventsCount: 0, foundationsCount: 0 },
  foundationOptions: [],
  eventOptions: [],
};

// Contributors tab (LFXV2-1874) — A1: one BFF slice per range, filter trio client-side; stats anchored on BFF (Item 3).

/** Initial visible-row cap on the Contributors table before "Show All" is clicked. */
export const ORG_CONTRIBUTORS_INITIAL_LIMIT = 30;

/** Zero-valued Contributors stats baseline — fallback when stats query returns no rows. */
export const EMPTY_ORG_CONTRIBUTOR_STATS: OrgContributorStatsBaseline = {
  maintainerRoles: 0,
  contributors: 0,
  projects: 0,
  foundations: 0,
};

/** Zero-valued Contributors response — `toSignal` initialValue + empty-account fallback. */
export const EMPTY_ORG_CONTRIBUTORS_RESPONSE: OrgContributorsResponse = {
  accountId: '',
  timeRange: ORG_LENS_DEFAULT_TIME_RANGE,
  contributors: [],
  projects: [],
  foundationOptions: [],
  projectOptions: [],
  stats: EMPTY_ORG_CONTRIBUTOR_STATS,
};

// Org Lens Access tab (spec 025) ----------------------------------------------

/** Single-select Type-filter options (wireframe labels); semantics in specs/025-org-lens-access-tab (FR-007a). */
export const ORG_ACCESS_TYPE_FILTER_OPTIONS: readonly OrgAccessTypeFilterOption[] = [
  { label: 'All types', value: 'all' },
  { label: 'Company Admin - Editor', value: 'admin' },
  { label: 'Company Admin - Viewer', value: 'viewer' },
  { label: 'Invited', value: 'invited' },
] as const;

/** Initial visible-row cap before "Show all N users" is clicked (reuses the All-Employees cap). */
export const ORG_ACCESS_INITIAL_LIMIT = ORG_ALL_EMPLOYEES_INITIAL_LIMIT;

/** UI role → FGA/settings relation (`invited_as`). */
export const ORG_ACCESS_ROLE_RELATION: Readonly<Record<OrgAccessRole, 'writer' | 'auditor'>> = {
  admin: 'writer',
  viewer: 'auditor',
} as const;

/** Settings relation (`invited_as`) → UI role. */
export const ORG_ACCESS_RELATION_ROLE: Readonly<Record<'writer' | 'auditor', OrgAccessRole>> = {
  writer: 'admin',
  auditor: 'viewer',
} as const;

/** Compact row-badge label per UI role. */
export const ORG_ACCESS_ROLE_BADGE_LABEL: Readonly<Record<OrgAccessRole, string>> = {
  admin: 'Admin',
  viewer: 'Viewer',
} as const;

/** Info-tooltip copy per role badge (FR-005). */
export const ORG_ACCESS_ROLE_BADGE_TOOLTIP: Readonly<Record<OrgAccessRole, string>> = {
  admin: 'Company Admin – Editor: can view and manage this company in Company Lens.',
  viewer: 'Company Admin – Viewer: read-only access to this company in Company Lens.',
} as const;

/** Empty list payload — used as the initial value and the no-account fallback. */
export const EMPTY_ORG_ACCESS_LIST_RESPONSE: OrgAccessListResponse = {
  orgUid: '',
  users: [],
  summary: { totalUsers: 0, administrators: 0, viewers: 0 },
  canManage: false,
};

/**
 * lfx-dbt's code-free former-employees table (lfx-self-serve#7061): the account's former employees with an LF
 * identity. The People directory and the Org Lens Access tab tag a live seat or access row from this set, so a
 * former employee who still holds governance or access is not listed as current. Missing until lf-dbt first
 * deploys it; the read names it as an expected missing object and falls back to the code-gated ranges table.
 * The bare table name, so `isMissingObjectError` can match the object Snowflake blames whether it prints the
 * name alone or qualified; the query qualifies it with `DEFAULT_LFX_ONE_PLATINUM_SCHEMA`.
 */
export const ORG_PEOPLE_FORMER_EMPLOYEES_TABLE = 'ORG_PEOPLE_FORMER_EMPLOYEES';

/**
 * The People tables of a CDP company (lfx-self-serve#2092): the account tables' twins, keyed by the CDP id in `CDP_ID`
 * instead of the account in `ACCOUNT_ID`, with the columns the People reads select.
 */
export const CDP_PEOPLE_RELATIONS: Readonly<Record<OrgPeopleRelation, string>> = {
  ORG_PEOPLE_ALL_RANGES: 'CDP_PEOPLE_ALL_RANGES',
  ORG_PEOPLE_CONTRIBUTORS_DAILY: 'CDP_PEOPLE_CONTRIBUTORS_DAILY',
  ORG_PEOPLE_CODE_CONTRIBUTIONS: 'CDP_PEOPLE_CODE_CONTRIBUTIONS',
  ORG_MAINTAINER_ROLES: 'CDP_MAINTAINER_ROLES',
  ORG_PEOPLE_COMMITTEE_MEMBERSHIP: 'CDP_PEOPLE_COMMITTEE_MEMBERSHIP',
  ORG_PEOPLE_EVENTS: 'CDP_PEOPLE_EVENTS',
  ORG_EVENTS: 'CDP_EVENTS',
  ORG_EVENT_PARTICIPATION: 'CDP_EVENT_PARTICIPATION',
  ORG_EVENT_PARTICIPATION_SUMMARY: 'CDP_EVENT_PARTICIPATION_SUMMARY',
  ORG_PEOPLE_TRAINING: 'CDP_PEOPLE_TRAINING',
  ORG_PEOPLE_TRAINING_PAIRS: 'CDP_PEOPLE_TRAINING_PAIRS',
  ORG_PEOPLE_TRAINING_COURSE_STATUS: 'CDP_PEOPLE_TRAINING_COURSE_STATUS',
  ORG_TRAINING_OUTSIDE_LEARNERS: 'CDP_TRAINING_OUTSIDE_LEARNERS',
};
