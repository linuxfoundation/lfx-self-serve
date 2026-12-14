// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  OrgActiveMembership,
  OrgActiveMembershipsResponse,
  OrgAllEmployeeRow,
  OrgAllEmployeesResponse,
  OrgContributionRepoRow,
  OrgContributionsResponse,
  OrgEvent,
  OrgEventFoundationsResponse,
  OrgEventsResponse,
  OrgEventsSummary,
  OrgLensFoundationsAndProjectsResponse,
  OrgLensProject,
  OrgLensProjectsResponse,
  OrgLensRowOrganization,
  OrgTrainingFilterOptions,
  OrgTrainingGroupRow,
  OrgTrainingGroupsResponse,
  OrgTrainingStats,
} from '@lfx-one/shared/interfaces';

import { SYNTHETIC_ORG_ACCOUNT_ID, SYNTHETIC_ORG_LEGAL_NAME, SYNTHETIC_SECOND_ORG_ACCOUNT_ID, SYNTHETIC_SECOND_ORG_LEGAL_NAME } from './synthetic-org.mock';

/**
 * Successful family roll-up answers for the Org Lens pages that combine a family's companies: one row per
 * company, labelled with that company, so a spec can tell a rendered roll-up table from an error state.
 */
export const ROLL_UP_COMPANIES: readonly OrgLensRowOrganization[] = [
  { accountId: SYNTHETIC_ORG_ACCOUNT_ID, name: SYNTHETIC_ORG_LEGAL_NAME },
  { accountId: SYNTHETIC_SECOND_ORG_ACCOUNT_ID, name: SYNTHETIC_SECOND_ORG_LEGAL_NAME },
];

const organizations = [...ROLL_UP_COMPANIES];
const rollUp = { complete: true, excludedCount: 0 };
const perCompany = <T>(row: (organization: OrgLensRowOrganization, index: number) => T): T[] => organizations.map(row);

export const rollUpMemberships = (accountId: string): OrgActiveMembershipsResponse => ({
  accountId,
  summary: { activeMemberships: 2, renewingWithin90Days: 0, governanceRoles: 2 },
  memberships: perCompany<OrgActiveMembership>((organization) => ({
    foundationId: 'fdn-example',
    foundationName: 'Example Foundation',
    foundationSlug: 'example-foundation',
    foundationLogo: null,
    projectCount: 3,
    memberCount: 40,
    membershipTier: 'Gold',
    tierStartDate: '2025-01-01',
    tierEndDate: '2027-12-31',
    memberSince: '2020-01-01',
    boardMembers: 1,
    committeeMembers: 1,
    orgProjects: 2,
    organization,
  })),
  organizations,
  rollUp,
});

export const rollUpProjects = (): OrgLensProjectsResponse => ({
  orgSlug: 'roll-up',
  orgName: 'Roll-up',
  dataUpdatedAt: new Date().toISOString(),
  projects: perCompany<OrgLensProject>((organization) => ({
    slug: 'example-project',
    name: 'Example Project',
    logoUrl: '',
    foundation: { slug: 'example-foundation', name: 'Example Foundation', logoUrl: '' },
    health: 'excellent',
    healthOverallScore: 88,
    healthMaxScore: 100,
    healthCoveredCategoryCount: 3,
    healthMaintainer: 35,
    healthSecurity: 30,
    healthDevelopment: 23,
    technicalInfluence: 'contributing',
    ecosystemInfluence: 'contributing',
    influenceScore: 60,
    priorYearScore: 50,
    trend: { deltaPct: 20, technicalDeltaPct: 10, ecosystemDeltaPct: 10, direction: 'up', series: [50, 55, 60] },
    maintainers: [],
    contributors: [],
    participants: [],
    commits1y: 12,
    changeDriver: { label: 'Not calculated yet', direction: 'flat' },
    description: 'Example Project description.',
    metricsState: 'full',
    organization,
  })),
  organizations,
  rollUp,
});

export const rollUpPeople = (accountId: string, current: boolean): OrgAllEmployeesResponse => ({
  accountId,
  rows: current
    ? perCompany<OrgAllEmployeeRow>((organization, index) => ({
        personKey: `roll-up-person-${index}`,
        lfid: null,
        lfUsername: null,
        cdpMemberId: null,
        name: `Employee ${index + 1}`,
        firstName: 'Employee',
        lastName: `${index + 1}`,
        title: null,
        email: `employee${index + 1}@example.org`,
        avatarUrl: null,
        sources: ['snowflake'],
        seatsCount: 0,
        boardSeatsCount: 0,
        committeeSeatsCount: 0,
        keyContactRoles: [],
        commitsCount: 3,
        codeActivitiesCount: 3,
        eventsCount: 0,
        coursesCount: 0,
        engagedFoundationIds: [],
        organization,
      }))
    : [],
  stats: { activeInOss: 2, inGovernance: 0, codeContributors: 2, eventAttendees: 0, trainees: 0 },
  foundations: [],
  organizations,
  rollUp,
});

export const rollUpEvents = (): OrgEventsResponse => ({
  data: perCompany<OrgEvent>((organization) => ({
    eventId: 'example-summit',
    eventName: 'Example Summit',
    foundation: 'Example Foundation',
    eventStartDate: '2027-06-01',
    eventEndDate: '2027-06-03',
    eventLocation: null,
    eventCity: null,
    eventCountry: null,
    eventUrl: null,
    eventRegistrationUrl: null,
    orgAttendeeCount: 2,
    orgSpeakerAcceptedCount: 0,
    orgSpeakerSubmittedCount: 0,
    isOrgSponsor: false,
    organization,
  })),
  total: organizations.length,
  pageSize: 10,
  offset: 0,
});

export const rollUpEventsSummary = (): OrgEventsSummary => ({ totalEvents: 1, pastEvents: 0, upcomingEvents: 1, organizations, rollUp });

export const rollUpEventFoundations = (): OrgEventFoundationsResponse => ({ data: [] });

export const rollUpContributions = (accountId: string): OrgContributionsResponse => ({
  accountId,
  dateRange: '365d',
  kpis: { projectsWithActivity: 1, repositories: 1, commits: 20 },
  repositories: perCompany<OrgContributionRepoRow>((organization) => ({
    repositoryId: 'repo-example',
    repositoryPath: 'example/example',
    projectId: 'proj-example',
    projectName: 'Example Project',
    projectSlug: 'example-project',
    projectLogoUrl: null,
    source: 'github',
    upstreamUrl: null,
    commits: 10,
    firstCommitTs: '2024-01-01T00:00:00.000Z',
    lastCommitTs: '2026-11-01T00:00:00.000Z',
    organization,
  })),
  commits: [],
  foundationOptions: [],
  projectOptions: [],
  employeeOptions: [],
  totalRecords: organizations.length,
  commitsTotalRecords: 0,
  organizations,
  rollUp,
});

export const rollUpTrainingStats = (): OrgTrainingStats => ({
  range: '365d',
  asOf: null,
  rosterMembers: 2,
  rosterMembersAsOf: null,
  peopleWithTrainingActivity: 2,
  learnersOutsidePeopleList: 0,
  coursesTaken: 2,
  certifications: 1,
  certifiedPeople: 1,
  trainingsCompleted: 0,
  completionRatePct: 50,
  coursesInProgress: 1,
  peopleInTraining: 1,
  organizations,
  rollUp,
});

export const rollUpTrainingFilterOptions = (): OrgTrainingFilterOptions => ({ foundations: [], projects: [], courses: [], levels: [], formats: [] });

export const rollUpTrainingGroups = (): OrgTrainingGroupsResponse => ({
  data: perCompany<OrgTrainingGroupRow>((organization) => ({
    key: 'example-course',
    label: 'Example Course',
    people: 1,
    coursesTaken: 1,
    completed: 1,
    inProgress: 0,
    level: null,
    foundation: null,
    logoUrl: null,
    organization,
  })),
  total: organizations.length,
  totals: { people: 2, coursesTaken: 2, completed: 2, inProgress: 0 },
});

export const rollUpFoundationsAndProjects = (organization: OrgLensRowOrganization): OrgLensFoundationsAndProjectsResponse => ({
  accountId: organization.accountId,
  accountName: organization.name,
  membership: { available: true },
  statStrip: {
    foundations: { total: 1, breakdown: { Gold: 1 } },
    projects: { total: 1, leading: 0, contributing: 1, participating: 0, silent: 0 },
    governanceRoles: { total: 0, boardMembers: 0, committeeMembers: 0 },
    meetingsThisWeek: { total: 0, board: 0, technical: 0, marketing: 0, workingGroup: 0, other: 0 },
  },
  rows: [
    {
      foundationId: 'fdn-example',
      foundationSlug: 'example-foundation',
      foundationName: 'Example Foundation',
      foundationLogoUrl: null,
      rowKind: 'member',
      membershipTierClass: 'Gold',
      membershipTierDisplayName: 'Gold',
      projectCount: 1,
      badges: { orgRole: 'Member', votingStatus: 'Voting', governanceParticipation: 'Active', governanceAttendancePct: 1 },
      governanceSeats: { boardMember: false, committeeMember: false },
      projects: [],
    },
  ],
});
