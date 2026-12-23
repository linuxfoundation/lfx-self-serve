// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/**
 * Company Lens: CDP companies, `/company/{CDP id}/{section}` (lfx-self-serve#2092).
 *
 * The harness logs in one identity, so per-identity UI states are stubbed at the network edge (`page.route`) and the
 * server guarantees are asserted against the real BFF with `page.request`, each guarded on the identity the harness
 * has (skipped with the reason when it does not apply). Other identities are checked by hand against a deployed environment.
 *
 * - Search and open: CDP rows load below the B2B rows, tagged "CDP"; a same-name B2B and CDP company are both listed,
 *   B2B rows unchanged; picking a CDP row opens `/company/{CDP id}`; under `/company`, a B2B slug and a static page
 *   (`/company/overview`) still open their B2B pages, and a CDP id opens the CDP page without reaching the B2B resolver.
 * - Outside the audience: availability false hides every CDP surface and `/company/{CDP id}` reads "no company"; a
 *   malformed address reads the same with no page request; callers outside the audience (global org admins and
 *   global-org-auditors included: the audience is LF staff only) get exactly what the server gives an outsider; against
 *   the real BFF an unknown and a malformed id get identical status and body, and search answers an outsider 404.
 * - Navigation: sections the page marks `on` are links, every other Company Lens section is greyed with "Not available
 *   for CDP companies"; off and refused sections render their state; against the real BFF every section is on and a
 *   low-activity company's sections 404; every CDP response, stubbed or real, carries only allow-listed keys (no
 *   person-level field).
 * - Overview: `/company/{CDP id}` opens `/company/{CDP id}/overview` (the Dashboard address redirects there), with the
 *   non-member page header and no CDP tag.
 * - Projects: the Company Lens Projects page, read-only (lfx-self-serve#6610): the default list with plain-text names
 *   and counts, no Add Project, row menu or More filters, the workspace selector and Employees filter shown disabled,
 *   and no account-only parameter sent; greyed in place when the page marks it off; against the real BFF its people are
 *   anonymous placeholders.
 * - Meetings and Groups: the Company Lens pages themselves (lfx-self-serve#6615, #6616), with a rank, an Event Sponsorships
 *   share and a group page that read "Not available" or are not offered rather than blank or 0, and a company only the
 *   activity lane admits (the credit layer never credits it records) reads "Not available" with no read, never an empty
 *   page; against the real BFF the staff identity reads the pages or the not-measured refusal.
 * - Redirects: merged (CDP redirect, same section), B2B-linked (the company's Company Lens home), unknown, no-activity
 *   and not-enough-activity ids.
 *
 * Optional environment for the real-BFF cases: `E2E_CDP_COMPANY_ID` (a searchable CDP id; otherwise one is found by
 * search) and `E2E_CDP_LOW_ACTIVITY_ID` (an addressable CDP id with no counted activity in the last 2 years: LF staff
 * also open a company with one contributor in full, so such an id is no longer "below the search rule" for them).
 */

import { APIResponse, expect, Page, test } from '@playwright/test';
import { CDP_COMPANY_OFF_BY_DESIGN_REASON, CDP_COMPANY_SEARCH_TAG } from '@lfx-one/shared/constants/cdp-company.constants';
import {
  CDP_COMPANY_ACCOUNT_PAGE_KEYS,
  ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE,
  ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE,
} from '@lfx-one/shared/constants';
import type {
  CdpCompanyPage,
  CdpCompanyResponse,
  CdpCompanySection,
  OrgContributionsResponse,
  OrgEvent,
  CommitteeMemberAssignment,
  OrgInfluenceRow,
  OrgLensGroupsResponse,
  OrgMeetingsKpiSummary,
  OrgMeetingsSpendBreakdown,
  OrgPeopleCommitteeMembersResponse,
  OrgEventSpeakersResponse,
  OrgLensProject,
  OrgLensProjectsResponse,
  OrgTrainingGroupsResponse,
  OrgTrainingStats,
} from '@lfx-one/shared/interfaces';

import { SYNTHETIC_ORG_ACCOUNT_ID, SYNTHETIC_ORG_DOMAIN, SYNTHETIC_ORG_NAME, SYNTHETIC_ORG_SLUG } from './fixtures/mock-data/synthetic-org.mock';

test.setTimeout(120_000);
test.use({ viewport: { width: 1440, height: 900 } });

const UI_TIMEOUT = 30_000;

// Made-up crowd.dev organization ids (lowercase UUIDs).
const OK_ID = '1a2b3c4d-0000-4000-8000-000000000001';
const MERGED_ID = '1a2b3c4d-0000-4000-8000-000000000002';
const B2B_LINKED_ID = '1a2b3c4d-0000-4000-8000-000000000003';
const UNKNOWN_ID = '1a2b3c4d-0000-4000-8000-000000000004';
const NO_ACTIVITY_ID = '1a2b3c4d-0000-4000-8000-000000000005';
const NOT_ENOUGH_ID = '1a2b3c4d-0000-4000-8000-000000000006';
const MALFORMED_ID = '1A2B3C4D-0000-4000-8000-000000000001';
// A company only the activity lane admits: the credit layer never credits it a meeting or a seat.
const ACTIVITY_LANE_ID = '1a2b3c4d-0000-4000-8000-000000000007';

const COMPANY_NAME = SYNTHETIC_ORG_NAME;
const TOP_PROJECT = 'Kubernetes';

// The B2B company a linked CDP id redirects to, and a B2B company sharing the CDP company's name.
const B2B_UID = SYNTHETIC_ORG_ACCOUNT_ID;
const B2B_SLUG = SYNTHETIC_ORG_SLUG;

const SEARCH_TERM = 'acme';

const ROLE_GRANTS_STAFF = {
  writers: [B2B_UID],
  auditors: [],
  cascadingWriters: [],
  cascadingAuditors: [],
  isStaff: true,
  username: 'e2e-cdp-companies',
  loaded_at: new Date().toISOString(),
};

const B2B_ROW = {
  uid: B2B_UID,
  accountId: B2B_UID,
  name: COMPANY_NAME,
  slug: B2B_SLUG,
  logoUrl: null,
  primaryDomain: SYNTHETIC_ORG_DOMAIN,
  isMember: true,
  parentName: null,
};

const ON_SECTIONS: CdpCompanySection[] = [
  { key: 'overview', state: 'on' },
  { key: 'projects', state: 'on' },
  { key: 'people', state: 'on' },
  { key: 'contributions', state: 'on' },
  { key: 'profile', state: 'on' },
  { key: 'events', state: 'on' },
  { key: 'training', state: 'on' },
  { key: 'meetings', state: 'on' },
  { key: 'groups', state: 'on' },
];

function okPage(creditEligible = true, cdpId = OK_ID): CdpCompanyPage {
  return {
    state: 'ok',
    company: { cdpId, name: COMPANY_NAME, topProjectName: TOP_PROJECT, lastActiveMonth: '2026-10', creditEligible },
    sections: ON_SECTIONS,
  };
}

/** A CDP Projects row as the BFF answers it: the account row's fields, people as anonymous placeholders of the counted length. */
function cdpProject(slug: string, name: string, contributors: number, participants: number): OrgLensProject {
  const people = (role: string, count: number) => Array.from({ length: count }, (_, index) => ({ id: `${slug}:${role}:${index}`, name: '', avatarUrl: '' }));
  return {
    slug,
    name,
    logoUrl: '',
    foundation: { slug: 'cncf', name: 'CNCF', logoUrl: '' },
    health: 'healthy',
    healthOverallScore: 81,
    healthMaxScore: 100,
    healthCoveredCategoryCount: 3,
    healthMaintainer: 30,
    healthSecurity: 28,
    healthDevelopment: 23,
    technicalInfluence: 'contributing',
    ecosystemInfluence: 'participating',
    influenceScore: 12.3,
    priorYearScore: 10,
    trend: { deltaPct: 23, technicalDeltaPct: 5.6, ecosystemDeltaPct: -1, direction: 'up', series: [1, 2.3, 3] },
    maintainers: [],
    contributors: people('contributor', contributors),
    participants: people('participant', participants),
    commits1y: 0,
    changeDriver: { label: 'Not calculated yet', direction: 'flat' },
    description: `${name} is an open source project.`,
    metricsState: 'full',
  };
}

const CDP_PROJECTS: OrgLensProjectsResponse = {
  orgSlug: OK_ID,
  orgName: COMPANY_NAME,
  dataUpdatedAt: '2026-12-01T06:00:00.000Z',
  projects: [cdpProject('kubernetes', TOP_PROJECT, 9, 12), cdpProject('envoy', 'Envoy', 3, 4)],
};

const CDP_COMMITTER = 'Mary Somerville';

/** The Code Contributions page reads the account endpoint with the CDP id (lfx-self-serve#6612); the Commits feed names the committer. */
const CDP_CONTRIBUTIONS: OrgContributionsResponse = {
  accountId: OK_ID,
  dateRange: '365d',
  kpis: { projectsWithActivity: 1, repositories: 1, commits: 2100 },
  repositories: [
    {
      repositoryId: 'https://github.com/kubernetes/kubernetes',
      repositoryPath: 'kubernetes/kubernetes',
      projectId: 'kubernetes',
      projectName: TOP_PROJECT,
      projectSlug: 'kubernetes',
      projectLogoUrl: null,
      source: 'github',
      upstreamUrl: 'https://github.com/kubernetes/kubernetes',
      commits: 2100,
      firstCommitTs: '2019-04-02T00:00:00.000Z',
      lastCommitTs: '2026-10-30T00:00:00.000Z',
    },
  ],
  commits: [
    {
      commitSha: 'abc123',
      contributorId: 'm-1',
      personKey: 'cdp:m-1',
      projectName: TOP_PROJECT,
      committerName: CDP_COMMITTER,
      committerAvatarUrl: null,
      committerTitle: null,
      username: 'example-gh-user',
      source: 'github',
      committedTs: '2026-10-30T00:00:00.000Z',
      message: 'Fix the scheduler',
      commitUrl: 'https://github.com/kubernetes/kubernetes/commit/abc123',
    },
  ],
  foundationOptions: [],
  projectOptions: [{ slug: 'kubernetes', projectId: 'kubernetes', name: TOP_PROJECT, commits: 2100, foundationId: null }],
  employeeOptions: [],
  totalRecords: 1,
  commitsTotalRecords: 1,
};

const CDP_EVENT_NAME = 'KubeCon + CloudNativeCon North America 2025';
const CDP_SPEAKER = 'Jo Speaker';
// A CDP company's event row: submitted talks and sponsorship are not measured (null), never 0 or false.
const CDP_EVENT: OrgEvent = {
  eventId: 'evt-1',
  eventName: CDP_EVENT_NAME,
  foundation: 'CNCF',
  eventStartDate: '2025-11-10',
  eventEndDate: '2025-11-13',
  eventLocation: null,
  eventCity: 'Atlanta',
  eventCountry: 'US',
  eventUrl: null,
  eventRegistrationUrl: null,
  orgAttendeeCount: 42,
  orgSpeakerAcceptedCount: 1,
  orgSpeakerSubmittedCount: null,
  isOrgSponsor: null,
};
const CDP_EVENT_SPEAKERS: OrgEventSpeakersResponse = {
  eventId: CDP_EVENT.eventId,
  eventName: CDP_EVENT_NAME,
  acceptedCount: 1,
  submittedCount: null,
  data: [{ contactId: '0', name: CDP_SPEAKER, jobTitle: null, status: 'ACCEPTED' }],
};
const CDP_TRAINING_STATS: OrgTrainingStats = {
  range: '730d',
  asOf: '2026-12-17T00:00:00.000Z',
  rosterMembers: null,
  rosterMembersAsOf: null,
  peopleWithTrainingActivity: 87,
  learnersOutsidePeopleList: 3,
  coursesTaken: 90,
  certifications: 12,
  certifiedPeople: 11,
  trainingsCompleted: 20,
  completionRatePct: 36,
  coursesInProgress: 58,
  peopleInTraining: 60,
};
const CDP_TRAINING_COURSE = 'Kubernetes and Cloud Native Associate';
const CDP_TRAINING_GROUPS: OrgTrainingGroupsResponse = {
  data: [
    {
      key: 'kcna',
      label: CDP_TRAINING_COURSE,
      people: 12,
      coursesTaken: 12,
      completed: 12,
      inProgress: 0,
      level: 'Beginner',
      foundation: 'CNCF',
      logoUrl: null,
    },
  ],
  total: 1,
  totals: { people: 12, coursesTaken: 12, completed: 12, inProgress: 0 },
};

const CDP_COMMITTEE_SFID = 'a09000000000001';
const CDP_COMMITTEE_NAME = 'Technical Oversight Committee';

// The CDP twin of the account Meetings reads: a rank and the Event Sponsorships share are not measured (null).
const CDP_MEETINGS_KPI: OrgMeetingsKpiSummary = {
  employeesActive: 7,
  employeesActiveDeltaLabel: '+16% vs. prior period',
  employeesActiveDeltaDirection: 'up',
  meetingsAttended: 31,
  meetingsAttendedDeltaLabel: 'New',
  meetingsAttendedDeltaDirection: 'up',
  projectsSupported: 2,
  projectsSupportedDeltaLabel: 'No change vs. prior period',
  projectsSupportedDeltaDirection: 'flat',
  foundationsSupported: 1,
  foundationsSupportedDeltaLabel: 'No change vs. prior period',
  foundationsSupportedDeltaDirection: 'flat',
};
const CDP_MEETINGS_SPEND: OrgMeetingsSpendBreakdown = {
  byFoundation: [{ label: 'CNCF', pct: 100, count: 31 }],
  byProject: [{ label: TOP_PROJECT, pct: 100, count: 31 }],
  byMeetingType: [{ label: 'Technical', pct: 100, count: 31 }],
  byRole: [{ label: 'Contributor', pct: 100, count: 31 }],
};
const CDP_MEETINGS_INFLUENCE: OrgInfluenceRow[] = [
  {
    project: TOP_PROJECT,
    projectSlug: 'kubernetes',
    ecosystemInfluence: 42,
    displayedInfluence: 40,
    band: 'contributing',
    rankLabel: null,
    rankTotalAll: null,
    fromAttendancePct: 20,
    deltaLabel: '+5.2%',
    deltaDirection: 'up',
    breakdown: [
      { label: 'Meeting Attendance', pct: 20 },
      { label: 'Collaboration Activity', pct: 80 },
      { label: 'Event Sponsorships', pct: null },
    ],
  },
];
const CDP_GROUPS: OrgLensGroupsResponse = {
  groups: [
    {
      uid: CDP_COMMITTEE_SFID,
      name: CDP_COMMITTEE_NAME,
      category: 'Technical Steering Committee',
      project_slug: 'kubernetes',
      project_name: TOP_PROJECT,
      org_seat_count: 4,
    },
  ],
  total_groups: 1,
  // Seat records, not holders: one person holds two seats on the group.
  total_seats: 5,
};

function cdpSeat(seatId: string, personKey: string, fullName: string, role: string): CommitteeMemberAssignment {
  return {
    seatId,
    memberUid: seatId,
    // The warehouse holds a v2 uid for this committee, so the Groups page's key is the committee id, not this uid.
    committeeUid: 'v2-committee-uid-1',
    committeeSfid: CDP_COMMITTEE_SFID,
    committeeName: CDP_COMMITTEE_NAME,
    committeeCategory: 'Technical Steering Committee',
    projectUid: 'p-k8s',
    foundationSlug: 'kubernetes',
    foundationName: TOP_PROJECT,
    role,
    votingStatus: 'Voting Rep',
    appointedBy: '',
    isOrgEditable: false,
    reason: null,
    person: { email: '', firstName: '', lastName: '', fullName, jobTitle: null, initials: fullName.slice(0, 2).toUpperCase(), username: null, personKey },
  };
}
// Four seats, three people: no seat carries an email, so the person key is what tells people apart.
const CDP_COMMITTEE_MEMBERS: OrgPeopleCommitteeMembersResponse = {
  orgUid: OK_ID,
  assignments: [
    cdpSeat('seat-1', 'person-a', 'Ada Lovelace', 'Chair'),
    cdpSeat('seat-2', 'person-a', 'Ada Lovelace', 'Member'),
    cdpSeat('seat-3', 'person-b', 'Grace Hopper', 'Member'),
    cdpSeat('seat-4', 'person-c', 'Mary Somerville', 'Member'),
  ],
  stats: { individualCount: 3, committeeCount: 1, foundationsCovered: 1 },
};

/** The Events, Training, Meetings and Groups reads a CDP company's account pages make with its CDP id (lfx-self-serve#6613 to #6616), by path suffix. */
const CDP_LENS_READS: Record<string, unknown> = {
  'events/summary': { totalEvents: 1, pastEvents: 1, upcomingEvents: 0 },
  'events/foundations': { data: [{ id: 'cncf', name: 'CNCF' }] },
  events: { data: [CDP_EVENT], total: 1, pageSize: 10, offset: 0 },
  [`events/${CDP_EVENT.eventId}/speakers`]: CDP_EVENT_SPEAKERS,
  'training/stats': CDP_TRAINING_STATS,
  'training/filter-options': { foundations: [], projects: [], courses: [], levels: [], formats: [] },
  'training/groups': CDP_TRAINING_GROUPS,
  'meetings/kpi': CDP_MEETINGS_KPI,
  'meetings/spend': CDP_MEETINGS_SPEND,
  'meetings/influence': CDP_MEETINGS_INFLUENCE,
  groups: CDP_GROUPS,
  'people/committee-members': CDP_COMMITTEE_MEMBERS,
};

const PROFILE_RECORD: StubAnswer = {
  status: 200,
  body: {
    uid: OK_ID,
    accountId: OK_ID,
    name: COMPANY_NAME,
    description: null,
    website: null,
    primaryDomain: null,
    logoUrl: null,
    industry: null,
    sector: null,
    numberOfEmployees: null,
    crunchBaseUrl: null,
    updatedAt: null,
    parentUid: null,
    slug: null,
    isMember: false,
    companyKind: 'cdp',
    fieldStates: ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE,
    cdpFacts: { topProjectName: TOP_PROJECT, topProjectState: 'measured', lastActiveMonth: '2026-10', lastActiveState: 'measured' },
  },
};

const PROFILE_ADDRESSES: StubAnswer = {
  status: 200,
  body: { primaryAddress: null, billingAddress: null, fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE },
};

type StubAnswer = { status: number; body: unknown };

interface CdpStub {
  availability: StubAnswer;
  pages: Record<string, StubAnswer>;
  /** `GET /api/orgs/uid/{CDP id}`; defaults to the CDP profile record above. */
  profile?: StubAnswer;
  /** `GET /api/orgs/uid/{CDP id}/addresses`; defaults to both addresses unavailable. */
  profileAddresses?: StubAnswer;
  /** `GET /api/orgs/{CDP id}/lens/projects`; defaults to `CDP_PROJECTS`. */
  projects?: StubAnswer;
  /** `GET /api/orgs/{CDP id}/lens/contributions`; defaults to `CDP_CONTRIBUTIONS`. */
  contributions?: StubAnswer;
  search?: StubAnswer;
}

interface CdpTraffic {
  /** Every `/api/orgs/uid/*` request the browser made: the path after `/uid/`. */
  profileReads: string[];
  /** Every `/api/companies/*` request path the browser made. */
  requests: string[];
  /** Every JSON body the browser received from `/api/companies/*`, for the key allow-list. */
  bodies: unknown[];
  /** Every B2B resolver segment the browser asked about. */
  resolved: string[];
  /** The query of every Projects request the browser made with a CDP id. */
  projectsQueries: URLSearchParams[];
  /** The query of every Code Contributions request the browser made with a CDP id. */
  contributionsQueries: URLSearchParams[];
  /** Every Events, Training, Meetings and Groups read the browser made with a CDP id: its path after `/lens/`, and its query. */
  lensReads: { path: string; query: URLSearchParams }[];
}

const NOT_FOUND: StubAnswer = { status: 404, body: { code: 'NOT_FOUND' } };

function skipWhenAuthMissing(page: Page): void {
  try {
    const { hostname } = new URL(page.url());
    if (hostname === 'auth0.com' || hostname.endsWith('.auth0.com')) {
      test.skip(true, 'TEST_USERNAME / TEST_PASSWORD not configured — see global-setup.ts');
    }
  } catch {
    // Malformed URL — keep the test running.
  }
}

/**
 * Stubs the CDP BFF and the B2B identity calls the shell makes. A merged id answers a CDP redirect to `OK_ID`, a
 * linked id a B2B redirect to `B2B_UID` (the server answers a B2B target by its SFID, never its slug), which the
 * stubbed resolver answers with the company's canonical slug.
 */
async function stubCdp(page: Page, stub: CdpStub): Promise<CdpTraffic> {
  const traffic: CdpTraffic = {
    profileReads: [],
    requests: [],
    bodies: [],
    resolved: [],
    projectsQueries: [],
    contributionsQueries: [],
    lensReads: [],
  };
  // The Company Profile reads the account profile endpoints with the CDP id (lfx-self-serve#6619).
  await page.route(
    (url) => /^\/api\/orgs\/uid\/[^/]+(\/addresses)?$/.test(url.pathname),
    (route) => {
      const parts = new URL(route.request().url()).pathname.split('/').filter(Boolean); // ['api', 'orgs', 'uid', id, 'addresses'?]
      const id = decodeURIComponent(parts[3] ?? '');
      traffic.profileReads.push(parts.slice(3).join('/'));
      const isAddresses = parts[4] === 'addresses';
      let answer: StubAnswer = NOT_FOUND;
      if (id === OK_ID) {
        if (isAddresses) answer = stub.profileAddresses ?? PROFILE_ADDRESSES;
        else answer = stub.profile ?? PROFILE_RECORD;
      }
      return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
    }
  );

  // The Projects page reads the account endpoint with the CDP id (lfx-self-serve#6610).
  await page.route(
    (url) => /^\/api\/orgs\/[^/]+\/lens\/projects$/.test(url.pathname),
    (route) => {
      traffic.projectsQueries.push(new URL(route.request().url()).searchParams);
      const answer = stub.projects ?? { status: 200, body: CDP_PROJECTS };
      return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
    }
  );
  // So do the Events, Training & Certification, Meetings and Groups pages (lfx-self-serve#6613 to #6616), and the Groups seat-holder panel.
  await page.route(
    (url) => /^\/api\/orgs\/[^/]+\/lens\/(events|training|meetings|groups|people\/committee-members)(\/|$)/.test(url.pathname),
    (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname.replace(/^\/api\/orgs\/[^/]+\/lens\//, '');
      traffic.lensReads.push({ path, query: url.searchParams });
      const body = CDP_LENS_READS[path];
      return body === undefined
        ? route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'NOT_FOUND' }) })
        : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
  );
  // So does the Code Contributions page (lfx-self-serve#6612).
  await page.route(
    (url) => /^\/api\/orgs\/[^/]+\/lens\/contributions$/.test(url.pathname),
    (route) => {
      traffic.contributionsQueries.push(new URL(route.request().url()).searchParams);
      const answer = stub.contributions ?? { status: 200, body: CDP_CONTRIBUTIONS };
      return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
    }
  );

  await page.route('**/api/orgs/me/role-grants', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ROLE_GRANTS_STAFF) })
  );
  await page.route('**/api/nav/org-items*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [B2B_ROW], next_page_token: null, upstream_failed: false, total: 1 }),
    })
  );
  await page.route('**/api/orgs/resolve/*', (route) => {
    const segment = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop() ?? '');
    traffic.resolved.push(segment);
    if (segment !== B2B_SLUG && segment !== B2B_UID) {
      return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: 'Organization not found' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ uid: B2B_UID, slug: B2B_SLUG, name: COMPANY_NAME }) });
  });

  await page.route('**/api/companies/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    traffic.requests.push(path);
    const parts = path.split('/').filter(Boolean); // ['api', 'companies', …]
    let answer: StubAnswer = NOT_FOUND;
    if (parts[2] === 'availability') {
      answer = stub.availability;
    } else if (parts[2] === 'search') {
      answer = stub.search ?? NOT_FOUND;
    } else if (parts.length === 3) {
      answer = stub.pages[decodeURIComponent(parts[2])] ?? NOT_FOUND;
    }
    traffic.bodies.push(answer.body);
    return route.fulfill({ status: answer.status, contentType: 'application/json', body: JSON.stringify(answer.body) });
  });

  return traffic;
}

const AVAILABLE: StubAnswer = { status: 200, body: { available: true } };
const UNAVAILABLE: StubAnswer = { status: 200, body: { available: false } };

const STANDARD_PAGES: Record<string, StubAnswer> = {
  [OK_ID]: { status: 200, body: okPage() },
  [ACTIVITY_LANE_ID]: { status: 200, body: okPage(false, ACTIVITY_LANE_ID) },
  [MERGED_ID]: { status: 200, body: { redirect: { kind: 'cdp', target: OK_ID } } },
  [B2B_LINKED_ID]: { status: 200, body: { redirect: { kind: 'b2b', target: B2B_UID } } },
  [NO_ACTIVITY_ID]: {
    status: 200,
    body: { state: 'no-activity', company: { cdpId: NO_ACTIVITY_ID, name: 'Quiet Company', lastActiveMonth: '2023-03', creditEligible: false }, sections: [] },
  },
  [NOT_ENOUGH_ID]: {
    status: 200,
    body: {
      state: 'not-enough-activity',
      company: { cdpId: NOT_ENOUGH_ID, name: 'Small Company', lastActiveMonth: '2025-11', creditEligible: false },
      sections: [],
    },
  },
};

/** Every key a CDP response may carry: counts and labels only. */
const ALLOWED_KEYS: Record<string, true> = {
  available: true,
  code: true,
  items: true,
  unavailable: true,
  cdpId: true,
  name: true,
  logoUrl: true,
  state: true,
  company: true,
  sections: true,
  key: true,
  topProjectName: true,
  lastActiveMonth: true,
  creditEligible: true,
  redirect: true,
  kind: true,
  target: true,
  contributors: true,
  codeActivities: true,
  commits: true,
  repositoryPath: true,
  source: true,
  lastActivityDate: true,
  eventName: true,
  eventDate: true,
  attendees: true,
  enrollments: true,
  certifications: true,
};

/** Keys that name a person-level field; listed so a failure says what leaked. */
const PERSON_KEY_PATTERN = /e-?mail|avatar|title|user_?name|login|first_?name|last_?name|full_?name|person|people|member|github|linkedin|photo/i;

/**
 * Fails on any key outside the allow-list, on any person-level key, and on a `name` anywhere but a company: a search
 * item or page summary (they carry `cdpId`).
 */
function assertCompanyLevelOnly(body: unknown, where: string): void {
  if (Array.isArray(body)) {
    body.forEach((entry, index) => assertCompanyLevelOnly(entry, `${where}[${index}]`));
    return;
  }
  if (!body || typeof body !== 'object') return;
  const entries = Object.entries(body);
  const keys = entries.map(([key]) => key);
  for (const [key, value] of entries) {
    expect(PERSON_KEY_PATTERN.test(key), `${where}.${key} is a person-level field`).toBe(false);
    expect(ALLOWED_KEYS[key] === true, `${where}.${key} is not an allow-listed CDP key`).toBe(true);
    if (key === 'name') {
      expect(keys.includes('cdpId'), `${where}.name is not a company name`).toBe(true);
    }
    assertCompanyLevelOnly(value, `${where}.${key}`);
  }
}

async function openSelector(page: Page): Promise<void> {
  const trigger = page.getByTestId('org-selector');
  await expect(trigger).toBeVisible({ timeout: UI_TIMEOUT });
  await trigger.click();
  await expect(page.getByTestId('org-selector-list')).toBeVisible({ timeout: 10_000 });
}

// ---------------------------------------------------------------------------------------------------------------
// Real-BFF helpers
// ---------------------------------------------------------------------------------------------------------------

type Audience = 'available' | 'unavailable';

/** Skips the running test; typed `never` so the code after it is narrowed. */
function skip(reason: string): never {
  test.skip(true, reason);
  throw new Error(reason);
}

/** One field of a parsed JSON body, or undefined when the body is not an object carrying it. */
function jsonField(body: unknown, key: string): unknown {
  return body && typeof body === 'object' ? Reflect.get(body, key) : undefined;
}

async function readJson(response: APIResponse): Promise<unknown> {
  const body: unknown = JSON.parse(await response.text());
  return body;
}

/** The harness identity's audience answer, or a skip when the CDP BFF is not reachable in this environment. */
async function realAudience(page: Page): Promise<Audience> {
  const response = await page.request.get('/api/companies/availability', { failOnStatusCode: false });
  const contentType = response.headers()['content-type'] ?? '';
  if (response.status() === 503) skip('CDP audience check unavailable (503 ROLE_GRANTS_UNAVAILABLE) in this environment');
  if (response.status() !== 200 || !contentType.includes('application/json')) {
    skip(`CDP BFF not deployed here — /api/companies/availability answered ${response.status()}`);
  }
  const body = await readJson(response);
  assertCompanyLevelOnly(body, 'availability');
  return jsonField(body, 'available') === true ? 'available' : 'unavailable';
}

/** A searchable CDP id the harness identity can open: `E2E_CDP_COMPANY_ID`, else the first search hit. */
async function realCompanyId(page: Page): Promise<string> {
  const configured = process.env['E2E_CDP_COMPANY_ID'];
  if (configured) return configured;
  for (const term of ['tech', 'labs', 'soft', 'data']) {
    const response = await page.request.get(`/api/companies/search?name=${term}`, { failOnStatusCode: false });
    if (response.status() !== 200) continue;
    const body = await readJson(response);
    assertCompanyLevelOnly(body, `search(${term})`);
    const items = jsonField(body, 'items');
    const first = Array.isArray(items) ? jsonField(items[0], 'cdpId') : undefined;
    if (typeof first === 'string') return first;
  }
  return skip('No CDP company found by search in this environment — set E2E_CDP_COMPANY_ID');
}

async function realPage(page: Page, cdpId: string): Promise<CdpCompanyPage> {
  const response = await page.request.get(`/api/companies/${cdpId}`, { failOnStatusCode: false });
  expect(response.status(), `/api/companies/${cdpId}`).toBe(200);
  const parsed = await readJson(response);
  assertCompanyLevelOnly(parsed, 'page');
  // Shape checked by the allow-list above and the status; the contract types the rest.
  const body = parsed as CdpCompanyResponse;
  if ('redirect' in body) skip(`${cdpId} redirects — set E2E_CDP_COMPANY_ID to a current CDP id`);
  return body;
}

// ---------------------------------------------------------------------------------------------------------------
// Search and open
// ---------------------------------------------------------------------------------------------------------------

test.describe('CDP companies — search and open', () => {
  test('CDP rows load below the B2B rows, tagged CDP, and a pick opens the CDP page', async ({ page }) => {
    const traffic = await stubCdp(page, {
      availability: AVAILABLE,
      pages: STANDARD_PAGES,
      search: { status: 200, body: { items: [{ cdpId: OK_ID, name: COMPANY_NAME }] } },
    });
    await page.goto('/company/overview', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);

    await openSelector(page);
    await page.getByTestId('org-search-input').fill(SEARCH_TERM);

    const group = page.getByTestId('org-selector-cdp-group');
    await expect(group).toBeVisible({ timeout: UI_TIMEOUT });
    const cdpRow = page.getByTestId(`org-selector-cdp-row-${OK_ID}`);
    await expect(cdpRow).toBeVisible({ timeout: UI_TIMEOUT });
    await expect(cdpRow).toContainText(COMPANY_NAME);
    await expect(page.getByTestId(`org-selector-cdp-row-${OK_ID}-tag`)).toHaveText(CDP_COMPANY_SEARCH_TAG);

    // Same name, both kinds: no de-duplication. The B2B row is unchanged and sits above the CDP group.
    const b2bRow = page.getByTestId(`org-item-${B2B_UID}`);
    await expect(b2bRow).toBeVisible();
    await expect(b2bRow).toContainText(COMPANY_NAME);
    await expect(b2bRow).not.toContainText(CDP_COMPANY_SEARCH_TAG);
    const b2bBox = await b2bRow.boundingBox();
    const groupBox = await group.boundingBox();
    expect(b2bBox && groupBox && b2bBox.y < groupBox.y).toBe(true);

    expect(traffic.requests.some((path) => path === '/api/companies/search')).toBe(true);

    await cdpRow.click();
    await expect(page).toHaveURL(new RegExp(`/company/${OK_ID}/overview$`), { timeout: UI_TIMEOUT });
    // The Overview renders the page header a non-member company with an account gets: the company's name, no CDP tag.
    await expect(page.getByTestId('org-overview-title')).toHaveText(`${COMPANY_NAME} Overview`, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-overview-tier-badge')).toHaveCount(0);
    await expect(page.getByTestId('cdp-company-tag')).toHaveCount(0);

    for (const body of traffic.bodies) assertCompanyLevelOnly(body, 'stub');
  });

  test('a slow CDP search shows its loading state while the B2B rows are already listed', async ({ page }) => {
    await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    // Registered after `stubCdp`, so it answers search first: held for 3 s.
    await page.route('**/api/companies/search*', async (route) => {
      await page.waitForTimeout(3_000);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], unavailable: true }) });
    });
    await page.goto('/company/overview', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);

    await openSelector(page);
    await page.getByTestId('org-search-input').fill(SEARCH_TERM);
    await expect(page.getByTestId('org-selector-cdp-loading')).toBeVisible({ timeout: UI_TIMEOUT });
    await expect(page.getByTestId(`org-item-${B2B_UID}`)).toBeVisible();
    await expect(page.getByTestId('org-selector-cdp-unavailable')).toBeVisible({ timeout: UI_TIMEOUT });
  });

  test('under /company, a B2B slug and a static page open their B2B pages and a CDP id opens the CDP page', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });

    await page.goto(`/company/${B2B_SLUG}`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect.poll(() => traffic.resolved, { timeout: UI_TIMEOUT }).toContain(B2B_SLUG);
    await expect(page).toHaveURL(new RegExp(`/company/${B2B_SLUG}(/|$)`), { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('cdp-company-page')).toHaveCount(0);
    await expect(page.getByTestId('org-not-found')).toHaveCount(0);

    await page.goto('/company/overview', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/company\/overview(\?|$)/, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('cdp-company-page')).toHaveCount(0);
    expect(traffic.resolved).not.toContain('overview');

    await page.goto(`/company/${OK_ID}`, { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(new RegExp(`/company/${OK_ID}/overview$`), { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('cdp-company-page')).toHaveAttribute('data-state', 'ok', { timeout: UI_TIMEOUT });
    expect(traffic.resolved.filter((segment) => segment.toLowerCase() === OK_ID)).toEqual([]);
    await expect(page.getByTestId('org-not-found')).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Outside the audience
// ---------------------------------------------------------------------------------------------------------------

test.describe('CDP companies — outside the audience', () => {
  // What the server answers each of these callers is the same as for any outsider; the browser
  // only ever sees `available: false` and 404s. Stubbed per caller so each case names what it stands for.
  const OUTSIDERS = ['a caller in no CDP audience team', 'a non-staff global_org_admin member (the audience is LF staff only)', 'a global-org-auditors member'];

  for (const caller of OUTSIDERS) {
    test(`${caller}: no CDP rows, and a CDP address reads "no company"`, async ({ page }) => {
      const traffic = await stubCdp(page, { availability: UNAVAILABLE, pages: {}, search: NOT_FOUND });
      await page.goto('/company/overview', { waitUntil: 'domcontentloaded' });
      skipWhenAuthMissing(page);

      await openSelector(page);
      await page.getByTestId('org-search-input').fill(SEARCH_TERM);
      await expect(page.getByTestId(`org-item-${B2B_UID}`)).toBeVisible({ timeout: UI_TIMEOUT });
      await expect(page.getByTestId('org-selector-cdp-group')).toHaveCount(0);
      expect(traffic.requests.some((path) => path.startsWith('/api/companies/search'))).toBe(false);

      await page.goto(`/company/${OK_ID}`, { waitUntil: 'domcontentloaded' });
      const state = page.getByTestId('cdp-company-state');
      await expect(state).toHaveAttribute('data-state', 'no-company', { timeout: UI_TIMEOUT });
      await expect(page.getByTestId('cdp-company-page')).not.toContainText(OK_ID);
      await expect(page.getByTestId('cdp-company-header')).toHaveCount(0);
      // An outsider's browser never asks for the company.
      expect(traffic.requests.includes(`/api/companies/${OK_ID}`)).toBe(false);
    });
  }

  test('a malformed and an unknown address read the same, and the malformed one is never sent', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${UNKNOWN_ID}`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    const state = page.getByTestId('cdp-company-state');
    await expect(state).toHaveAttribute('data-state', 'no-company', { timeout: UI_TIMEOUT });
    const unknownText = await page.getByTestId('cdp-company-page').innerText();

    await page.goto(`/company/${MALFORMED_ID}`, { waitUntil: 'domcontentloaded' });
    await expect(state).toHaveAttribute('data-state', 'no-company', { timeout: UI_TIMEOUT });
    expect(await page.getByTestId('cdp-company-page').innerText()).toBe(unknownText);
    expect(unknownText).not.toContain(UNKNOWN_ID);
    expect(traffic.requests.some((path) => path.includes(MALFORMED_ID))).toBe(false);
  });

  test('a failed audience check reads "could not verify", with a retry', async ({ page }) => {
    await stubCdp(page, { availability: { status: 503, body: { code: 'ROLE_GRANTS_UNAVAILABLE' } }, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('cdp-company-state')).toHaveAttribute('data-state', 'section-could-not-verify', { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('cdp-company-retry')).toBeVisible();
  });

  test('real BFF: an unknown and a malformed id get identical status and body; search refuses outsiders', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    const audience = await realAudience(page);

    const unknown = await page.request.get(`/api/companies/${UNKNOWN_ID}`, { failOnStatusCode: false });
    const malformed = await page.request.get('/api/companies/not-a-cdp-id', { failOnStatusCode: false });
    expect(malformed.status()).toBe(unknown.status());
    expect(await malformed.text()).toBe(await unknown.text());
    expect(unknown.status()).toBe(404);
    expect(await readJson(unknown)).toEqual({ code: 'NOT_FOUND' });

    if (audience === 'unavailable') {
      const search = await page.request.get(`/api/companies/search?name=${SEARCH_TERM}`, { failOnStatusCode: false });
      expect(search.status()).toBe(404);
      expect(await readJson(search)).toEqual({ code: 'NOT_FOUND' });
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Reduced page and navigation
// ---------------------------------------------------------------------------------------------------------------

test.describe('CDP companies — reduced page', () => {
  test('on sections are links; every other Company Lens section is greyed with its reason', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}/projects`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.locator('[data-testid^="org-projects-row-"]')).toHaveCount(2, { timeout: UI_TIMEOUT });

    for (const key of ['overview', 'projects', 'people', 'contributions', 'profile', 'events', 'training', 'meetings', 'groups', 'easycla', 'roi']) {
      await expect(page.getByTestId(`sidebar-cdp-${key}`)).toHaveAttribute('href', `/company/${OK_ID}/${key}`);
    }
    for (const key of ['memberships', 'initiatives']) {
      const item = page.getByTestId(`sidebar-cdp-off-${key}`);
      await expect(item).toBeVisible();
      await expect(item).toHaveAttribute('aria-disabled', 'true');
      await expect(item).toHaveAttribute('data-disabled-reason', CDP_COMPANY_OFF_BY_DESIGN_REASON);
      await expect(item).not.toHaveAttribute('href', /.*/);
    }
    // No B2B navigation alongside it, and nothing that edits, invites or sets permissions.
    await expect(page.getByTestId('sidebar-org-easycla')).toHaveCount(0);
    await expect(page.getByTestId('cdp-company-page').getByRole('button', { name: /edit|invite|permission|settings/i })).toHaveCount(0);

    // The Meetings and Groups pages are the Company Lens pages: neither reads a counts-only section.
    expect(traffic.requests.some((path) => path.endsWith('/sections/meetings') || path.endsWith('/sections/groups'))).toBe(false);

    for (const body of traffic.bodies) assertCompanyLevelOnly(body, 'stub');
  });

  test('EasyCLA and ROI Metrics open "no linked company account" and read neither page', async ({ page }) => {
    await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    const pageReads: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (/^\/api\/.*\/lens\/(cla-groups|roi)(\/|$)/.test(path)) pageReads.push(path);
    });

    for (const [key, title] of [
      ['easycla', 'EasyCLA'],
      ['roi', 'ROI Metrics'],
    ] as const) {
      await page.goto(`/company/${OK_ID}/${key}`, { waitUntil: 'domcontentloaded' });
      skipWhenAuthMissing(page);
      await expect(page).toHaveURL(new RegExp(`/company/${OK_ID}/${key}$`));
      await expect(page.getByTestId(`cdp-company-${key}-page-title`)).toHaveText(title, { timeout: UI_TIMEOUT });
      await expect(page.getByTestId('cdp-company-name')).toHaveText(COMPANY_NAME);
      const state = page.getByTestId(`cdp-company-${key}-state`);
      await expect(state).toHaveAttribute('data-state', 'no-company-account');
      await expect(state).toContainText('Not available: no linked company account');
      await expect(page.getByTestId(`sidebar-cdp-${key}`)).toHaveAttribute('href', `/company/${OK_ID}/${key}`);
    }
    expect(pageReads).toEqual([]);
  });

  test('Projects is the Company Lens Projects page, read-only: the default list with no account control', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: { [OK_ID]: { status: 200, body: okPage() } } });
    await page.goto(`/company/${OK_ID}/projects`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('org-projects-title')).toHaveText(`Projects — ${COMPANY_NAME}`, { timeout: UI_TIMEOUT });
    const row = page.getByTestId('org-projects-row-kubernetes');
    await expect(row).toContainText(TOP_PROJECT);
    await expect(page.getByTestId('org-projects-contributors-kubernetes')).toHaveText('9');
    await expect(page.getByTestId('org-projects-participants-kubernetes')).toHaveText('12');
    // No project detail page, no contributors drawer: names and counts are plain text.
    await expect(row.getByRole('link')).toHaveCount(0);
    for (const id of ['org-projects-workspace-trigger', 'org-projects-add-project', 'org-projects-more-filters-toggle', 'org-projects-row-menu-kubernetes']) {
      await expect(page.getByTestId(id)).toHaveCount(0);
    }
    // The workspace selector and the Employees filter keep the account page's layout, disabled.
    await expect(page.getByTestId('org-projects-workspace-disabled')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('org-projects-workspace-disabled')).toContainText('All Projects with Activities');
    await expect(page.getByTestId('org-projects-employee-filter').locator('.p-disabled, [aria-disabled="true"]').first()).toBeVisible();
    // The default list only: no account-only parameter reaches the server.
    expect(traffic.projectsQueries.length).toBeGreaterThan(0);
    for (const query of traffic.projectsQueries) expect([...query.keys()]).toEqual(['orgName']);
  });

  test('Code Contributions is the Company Lens page with the Commits tab, but no employee filter, person panel or account filter', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: { [OK_ID]: { status: 200, body: okPage() } } });
    await page.goto(`/company/${OK_ID}/contributions`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    const table = page.getByTestId('org-contributions-repositories-table');
    await expect(table).toContainText('kubernetes/kubernetes', { timeout: UI_TIMEOUT });
    await expect(table).toContainText(TOP_PROJECT);
    await expect(page.getByTestId('org-contributions-kpis')).toContainText('2,100');
    for (const id of ['org-contributions-team-members-filter', 'org-contributions-org-scope-filter']) {
      await expect(page.getByTestId(id)).toHaveCount(0);
    }
    await expect(page.getByTestId('org-contributions-filter-bar').getByText('All Employees')).toHaveCount(0);

    await page
      .getByTestId('org-contributions-tabs')
      .getByText(/^Commits/)
      .click();
    const commits = page.getByTestId('org-contributions-commits-table');
    await expect(commits).toContainText(CDP_COMMITTER, { timeout: UI_TIMEOUT });
    // The committer is named, but opens no person panel.
    await expect(commits.getByRole('button', { name: `View details for ${CDP_COMMITTER}` })).toHaveCount(0);
    // No employee pick ever reaches the server.
    expect(traffic.contributionsQueries.some((query) => query.get('view') === 'commits')).toBe(true);
    for (const query of traffic.contributionsQueries) expect(query.has('employees')).toBe(false);
    expect(traffic.requests.some((path) => path.endsWith('/sections/contributions'))).toBe(false);
  });

  test('Projects with no project: the CDP empty state, with nothing to add', async ({ page }) => {
    await stubCdp(page, {
      availability: AVAILABLE,
      pages: { [OK_ID]: { status: 200, body: okPage() } },
      projects: { status: 200, body: { ...CDP_PROJECTS, projects: [] } },
    });
    await page.goto(`/company/${OK_ID}/projects`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    const empty = page.getByTestId('org-projects-empty-state');
    await expect(empty).toContainText('No projects with activity yet', { timeout: UI_TIMEOUT });
    await expect(empty).not.toContainText('Add Project');
    await expect(page.locator('[data-testid^="org-projects-row-"]')).toHaveCount(0);
  });

  test('Projects off: greyed in place, with no Projects request', async ({ page }) => {
    const off = okPage();
    const traffic = await stubCdp(page, {
      availability: AVAILABLE,
      pages: { [OK_ID]: { status: 200, body: { ...off, sections: off.sections.map((s) => (s.key === 'projects' ? { ...s, state: 'off-by-design' } : s)) } } },
    });
    await page.goto(`/company/${OK_ID}/projects`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('cdp-company-state')).toHaveAttribute('data-state', 'off-by-design', { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-projects-page')).toHaveCount(0);
    expect(traffic.projectsQueries).toEqual([]);
  });

  test('Company Profile is the Company Lens page: account fields unavailable, CDP facts shown, no Edit', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}/profile`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('org-profile-name')).toHaveText(COMPANY_NAME, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-profile-no-linked-account-label')).toHaveText('No linked company account');
    await expect(page.getByTestId('org-profile-cdp-top-project')).toContainText(TOP_PROJECT);
    await expect(page.getByTestId('org-profile-cdp-last-active')).toContainText('October 2026');
    await expect(page.getByTestId('org-profile-description')).toHaveText('Not available');
    await expect(page.getByTestId('org-profile-meta-employees')).toContainText('Not available');
    await expect(page.getByTestId('org-profile-meta-industry')).toContainText('Not available');
    await expect(page.getByTestId('org-profile-meta-sector')).toContainText('Not available');
    await expect(page.getByTestId('org-profile-meta-website-unavailable')).toHaveText('Not available');
    await expect(page.getByTestId('org-profile-billing-address-unavailable')).toHaveText('Not available');
    await expect(page.getByTestId('org-profile-edit-button')).toHaveCount(0);
    await expect(page.getByTestId('cdp-company-header')).toHaveCount(0);
    expect(traffic.profileReads).toEqual(expect.arrayContaining([OK_ID, `${OK_ID}/addresses`]));
    expect(traffic.profileReads.some((path) => path.includes(B2B_UID))).toBe(false);
  });

  test('Events is the Company Lens page; submitted talks and sponsorship read "Not available", never 0 or "No"', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}/events?tab=past`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId(`org-event-name-${CDP_EVENT.eventId}`)).toContainText(CDP_EVENT_NAME, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId(`org-event-attendees-${CDP_EVENT.eventId}`)).toContainText('42');
    await expect(page.getByTestId(`org-event-sponsor-${CDP_EVENT.eventId}`)).toHaveText('Not available');
    const speakers = page.getByTestId(`org-event-speakers-${CDP_EVENT.eventId}`);
    await expect(speakers).toHaveText('1 / —');

    await speakers.getByRole('button').click();
    await expect(page.getByTestId('event-speakers-drawer-subtitle')).toHaveText(`${CDP_EVENT_NAME} · 1 accepted`, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('event-speakers-drawer')).toContainText(CDP_SPEAKER);

    // The unmeasured statuses are never asked for, and the old CDP section is never read.
    expect(traffic.lensReads.some(({ path }) => path === 'events')).toBe(true);
    for (const { query } of traffic.lensReads) expect(['speaker-submitted', 'event-sponsor']).not.toContain(query.get('status'));
    expect(traffic.requests.some((path) => path.endsWith('/sections/events'))).toBe(false);
  });

  test('Training & Certification is the Company Lens page, read as the Training view', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}/training`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('org-training-group-name-kcna')).toContainText(CDP_TRAINING_COURSE, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-training-groups-totals-people')).toContainText('12');

    const stats = traffic.lensReads.filter(({ path }) => path === 'training/stats');
    expect(stats.length).toBeGreaterThan(0);
    for (const { query } of stats) expect(query.get('view')).toBe('training');
    expect(traffic.requests.some((path) => path.endsWith('/sections/training'))).toBe(false);
  });

  test('a failed Company Profile read renders the shared Company Lens empty state by its code', async ({ page }) => {
    await stubCdp(page, {
      availability: AVAILABLE,
      pages: { [OK_ID]: { status: 200, body: okPage() } },
      profile: { status: 503, body: { code: 'SECTION_COULD_NOT_LOAD' } },
    });
    await page.goto(`/company/${OK_ID}/profile`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('org-profile-cdp-error-state')).toHaveAttribute('data-state', 'section-could-not-load', { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-profile-cdp-error-retry')).toBeVisible();
  });

  test('real BFF: every section is on, and every section answer is company-level only', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    test.skip((await realAudience(page)) !== 'available', 'The harness identity is outside the CDP audience');

    const cdpId = await realCompanyId(page);
    const companyPage = await realPage(page, cdpId);
    test.skip(companyPage.state !== 'ok', `${cdpId} is not a searchable company`);

    expect(companyPage.sections.every((section) => section.state === 'on')).toBe(true);
    // Every CDP page is a Company Lens account page now: no counts-only section endpoint remains.
    expect(companyPage.sections.map((section) => section.key).sort()).toEqual([...CDP_COMPANY_ACCOUNT_PAGE_KEYS].sort());
    const removedSection = await page.request.get(`/api/companies/${cdpId}/sections/profile`, { failOnStatusCode: false });
    expect(removedSection.status()).toBe(404);
    const profileResponse = await page.request.get(`/api/orgs/uid/${encodeURIComponent(cdpId)}`, { failOnStatusCode: false });
    expect(profileResponse.status()).toBe(200);
    const profileBody = (await readJson(profileResponse)) as {
      uid?: unknown;
      companyKind?: unknown;
      fieldStates?: Record<string, unknown>;
      cdpFacts?: { topProjectState?: unknown; lastActiveState?: unknown };
    };
    expect(profileBody.uid).toBe(cdpId);
    expect(profileBody.companyKind).toBe('cdp');
    for (const state of Object.values(profileBody.fieldStates ?? {})) expect(state).toBe('unavailable');
    expect(['measured', 'unavailable']).toContain(profileBody.cdpFacts?.topProjectState);
    expect(['measured', 'unavailable']).toContain(profileBody.cdpFacts?.lastActiveState);
    const profileAddresses = await page.request.get(`/api/orgs/uid/${encodeURIComponent(cdpId)}/addresses`, { failOnStatusCode: false });
    expect(profileAddresses.status()).toBe(200);
    expect((await readJson(profileAddresses)) as unknown).toEqual({
      primaryAddress: null,
      billingAddress: null,
      fieldStates: ORG_PROFILE_ADDRESS_FIELD_STATES_UNAVAILABLE,
    });
    const coverage = await page.request.get(`/api/analytics/org-foundation-coverage?accountId=${cdpId}`, { failOnStatusCode: false });
    expect(coverage.status()).toBe(200);
    // The coverage response's own shape: the CDP id, a count (or null when unread) and foundation labels only.
    const coverageBody = (await readJson(coverage)) as { accountId?: unknown; foundationCount?: unknown; foundations?: unknown };
    expect(Object.keys(coverageBody).sort()).toEqual(['accountId', 'foundationCount', 'foundations']);
    expect(coverageBody.accountId).toBe(cdpId);
    expect(coverageBody.foundationCount === null || typeof coverageBody.foundationCount === 'number').toBe(true);
    for (const foundation of Array.isArray(coverageBody.foundations) ? coverageBody.foundations : []) {
      expect(Object.keys(foundation as object).sort()).toEqual(['foundationId', 'foundationName', 'foundationSlug']);
    }
    // Code Contributions: the Commits feed names committers (no email or photo); the employee filter is refused.
    const contributionsUrl = `/api/orgs/${encodeURIComponent(cdpId)}/lens/contributions`;
    const contributions = await page.request.get(`${contributionsUrl}?view=commits`, { failOnStatusCode: false });
    expect(contributions.status()).toBe(200);
    const contributionsBody = (await readJson(contributions)) as OrgContributionsResponse;
    expect(contributionsBody.employeeOptions).toEqual([]);
    for (const row of contributionsBody.repositories) expect(row.organization).toBeUndefined();
    for (const commit of contributionsBody.commits) {
      expect(commit.committerAvatarUrl).toBeNull();
      expect(commit.committerName ?? '').not.toContain('@');
      // An '@' right after a character that does not open a mention is an address; an @mention, alone or bracketed, is kept.
      expect(commit.message ?? '').not.toMatch(/[^\][(){}<>"'`\s]@[^<>\s]/);
    }
    const refused = await page.request.get(`${contributionsUrl}?employees=someone`, { failOnStatusCode: false });
    expect(refused.status()).toBe(400);
    // Every person the Projects page lists is an anonymous placeholder.
    const projects = await page.request.get(`/api/orgs/${encodeURIComponent(cdpId)}/lens/projects`, { failOnStatusCode: false });
    expect(projects.status()).toBe(200);
    const projectsBody = (await readJson(projects)) as OrgLensProjectsResponse;
    for (const project of projectsBody.projects) {
      expect(project.maintainers).toEqual([]);
      for (const person of [...project.contributors, ...project.participants]) {
        expect(person.name).toBe('');
        expect(person.avatarUrl).toBe('');
      }
    }
  });

  test('real BFF: a low-activity company has no counts and its sections 404', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    test.skip((await realAudience(page)) !== 'available', 'The harness identity is outside the CDP audience');
    const lowActivityId = process.env['E2E_CDP_LOW_ACTIVITY_ID'];
    if (!lowActivityId) skip('Set E2E_CDP_LOW_ACTIVITY_ID to an addressable CDP id with no counted activity in the last 2 years');

    const lowPage = await realPage(page, lowActivityId);
    expect(lowPage.state, 'E2E_CDP_LOW_ACTIVITY_ID must have no counted activity; LF staff see a one-contributor company in full').toBe('no-activity');
    const profile = await page.request.get(`/api/orgs/uid/${encodeURIComponent(lowActivityId)}`, { failOnStatusCode: false });
    expect(profile.status(), 'profile of a low-activity company').toBe(404);
    expect(await readJson(profile)).toEqual({ code: 'NOT_FOUND' });
    for (const path of ['events', 'training/stats?view=training']) {
      const read = await page.request.get(`/api/orgs/${encodeURIComponent(lowActivityId)}/lens/${path}`, { failOnStatusCode: false });
      expect(read.status(), `${path} of a low-activity company`).toBe(404);
      expect(await readJson(read)).toEqual({ code: 'NOT_FOUND' });
    }
    const contributions = await page.request.get(`/api/orgs/${encodeURIComponent(lowActivityId)}/lens/contributions`, { failOnStatusCode: false });
    expect(contributions.status(), 'Code Contributions of a low-activity company').toBe(404);
    expect(await readJson(contributions)).toEqual({ code: 'NOT_FOUND' });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Meetings and Groups
// ---------------------------------------------------------------------------------------------------------------

test.describe('CDP companies — Meetings and Groups', () => {
  test('Meetings is the Company Lens page: estimates labelled, rank and sponsorship read "Not available", no project link', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}/meetings`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('org-meetings-cdp-estimate-note')).toBeVisible({ timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-meetings-kpi-cards')).toContainText('31', { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-meetings-kpi-cards')).toContainText('People Active');
    await expect(page.getByTestId('org-spend-bar-by-project')).toContainText(TOP_PROJECT, { timeout: UI_TIMEOUT });

    // The rank is not measured for this company: not a blank cell, not "#0 of 0".
    await expect(page.getByTestId('org-meetings-influence-row-kubernetes-rank')).toHaveText('Not available', { timeout: UI_TIMEOUT });
    // A project of this company has no project page to open.
    await expect(page.getByTestId('org-meetings-influence-row-kubernetes').getByRole('link')).toHaveCount(0);

    // Event Sponsorships has no share: "Not available", never 0%.
    await page.getByTestId('org-meetings-influence-row-kubernetes-caret').click();
    const detail = page.getByTestId('org-meetings-influence-row-kubernetes-detail');
    await expect(detail).toContainText('Meeting Attendance');
    await expect(detail).toContainText('Event Sponsorships');
    await expect(page.getByTestId('org-meetings-influence-row-kubernetes-measure-not-available')).toHaveText('Not available');
    await expect(page.getByTestId('org-meetings-influence-row-kubernetes-unmeasured-note')).toBeVisible();
    await expect(detail).not.toContainText('0%');

    // Read by the CDP id, as the page of an account company is, and never as a counts-only section.
    expect(traffic.lensReads.map(({ path }) => path)).toEqual(expect.arrayContaining(['meetings/kpi', 'meetings/spend', 'meetings/influence']));
    expect(traffic.requests.some((path) => path.endsWith('/sections/meetings'))).toBe(false);
  });

  test('Groups is the Company Lens page: rows without a group page, and the seat-holder panel lists people, never merging blank-email holders', async ({
    page,
  }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${OK_ID}/groups`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('org-groups-cdp-estimate-note')).toBeVisible({ timeout: UI_TIMEOUT });
    await expect(page.getByTestId(`org-groups-item-name-${CDP_COMMITTEE_SFID}`)).toHaveText(CDP_COMMITTEE_NAME, { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('org-groups-stat-seats')).toContainText('5');
    await expect(page.getByTestId(`org-groups-item-seats-${CDP_COMMITTEE_SFID}`)).toContainText('4');
    // A company like this has no group page and no membership page to open.
    await expect(page.getByTestId(`org-groups-row-link-${CDP_COMMITTEE_SFID}`)).toHaveCount(0);
    await expect(page.getByTestId(`org-groups-item-project-${CDP_COMMITTEE_SFID}`)).toHaveText(TOP_PROJECT);
    await expect(page.getByTestId(`org-groups-item-project-${CDP_COMMITTEE_SFID}`).getByRole('link')).toHaveCount(0);

    await page.getByTestId(`org-groups-item-seats-${CDP_COMMITTEE_SFID}`).click();
    const drawer = page.getByTestId('group-seat-holders-drawer');
    // Four seats, three people: a person with two roles is one row, and no two people share one.
    await expect(page.getByTestId('group-seat-holders-drawer-subtitle')).toHaveText('3 seat holders', { timeout: UI_TIMEOUT });
    await expect(drawer.locator('[data-testid^="group-seat-holder-"]')).toHaveCount(3);
    await expect(drawer).toContainText('Ada Lovelace');
    await expect(drawer).toContainText('Chair, Member');
    await expect(drawer).toContainText('Grace Hopper');
    await expect(drawer).toContainText('Mary Somerville');
    await expect(page.getByTestId('group-seat-holders-drawer-cdp-note')).toBeVisible();
    await expect(page.getByTestId('group-seat-holders-drawer-view-group-link')).toHaveCount(0);

    expect(traffic.lensReads.map(({ path }) => path)).toEqual(expect.arrayContaining(['groups', 'people/committee-members']));
    expect(traffic.requests.some((path) => path.endsWith('/sections/groups'))).toBe(false);
  });

  test('a company only the activity lane admits reads "Not available" on both pages, with no read, never an empty page', async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${ACTIVITY_LANE_ID}/meetings`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    const meetings = page.getByTestId('org-meetings-not-available-state');
    await expect(meetings).toContainText('Not available', { timeout: UI_TIMEOUT });
    await expect(meetings).toContainText('not even zero');
    for (const empty of ['org-meetings-kpi-cards-empty', 'org-meetings-spend-breakdown-empty', 'org-meetings-influence-empty']) {
      await expect(page.getByTestId(empty)).toHaveCount(0);
    }

    await page.getByTestId('sidebar-cdp-groups').click();
    const groups = page.getByTestId('org-groups-not-available-state');
    await expect(groups).toContainText('Not available', { timeout: UI_TIMEOUT });
    await expect(groups).toContainText('not even zero');
    await expect(page.getByTestId('org-groups-empty-state')).toHaveCount(0);

    // Neither page asked for a count that does not exist.
    expect(traffic.lensReads.filter(({ path }) => path.startsWith('meetings') || path === 'groups')).toEqual([]);
  });

  test('real BFF: the staff identity reads both pages, or the not-measured refusal for a company the credit layer never credits', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    test.skip((await realAudience(page)) !== 'available', 'The harness identity is outside the CDP audience');
    const grants = await page.request.get('/api/orgs/me/role-grants', { failOnStatusCode: false });
    const isStaff = grants.status() === 200 && jsonField(await readJson(grants), 'isStaff') === true;
    test.skip(!isStaff, 'The harness identity is not LF staff');

    const cdpId = await realCompanyId(page);
    const companyPage = await realPage(page, cdpId);
    test.skip(companyPage.state !== 'ok', `${cdpId} is not a searchable company`);
    const base = `/api/orgs/${encodeURIComponent(cdpId)}/lens`;
    for (const path of ['meetings/kpi', 'meetings/spend', 'meetings/influence', 'groups']) {
      const response = await page.request.get(`${base}/${path}`, { failOnStatusCode: false });
      if (companyPage.company.creditEligible) {
        expect(response.status(), `${path} as staff`).toBe(200);
      } else {
        expect(response.status(), `${path} of a company the credit layer never credits`).toBe(409);
        expect(await readJson(response)).toEqual({ code: 'SECTION_NOT_MEASURED' });
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Redirects and low activity
// ---------------------------------------------------------------------------------------------------------------

test.describe('CDP companies — redirects and low activity', () => {
  test('a merged id moves to its surviving CDP id on the same section, replacing the address', async ({ page }) => {
    await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto('/company/overview', { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await page.goto(`/company/${MERGED_ID}/projects`, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(new RegExp(`/company/${OK_ID}/projects$`), { timeout: UI_TIMEOUT });
    await expect(page.locator('[data-testid^="org-projects-row-"]')).toHaveCount(2, { timeout: UI_TIMEOUT });
    // Replaced, not pushed: Back leaves the CDP page rather than returning to the merged address.
    await page.goBack();
    await expect(page).not.toHaveURL(new RegExp(MERGED_ID));
  });

  test("a B2B-linked id moves to that company's Company Lens home", async ({ page }) => {
    const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${B2B_LINKED_ID}/events`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    // The SFID is resolved, then the address is canonicalized to the slug.
    await expect.poll(() => traffic.resolved, { timeout: UI_TIMEOUT }).toContain(B2B_UID);
    await expect(page).toHaveURL(new RegExp(`/company/${B2B_SLUG}(/|$)`), { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('cdp-company-page')).toHaveCount(0);
  });

  test('an unknown id reads "no company", naming neither the id nor any company', async ({ page }) => {
    await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
    await page.goto(`/company/${UNKNOWN_ID}/overview`, { waitUntil: 'domcontentloaded' });
    skipWhenAuthMissing(page);
    await expect(page.getByTestId('cdp-company-state')).toHaveAttribute('data-state', 'no-company', { timeout: UI_TIMEOUT });
    await expect(page.getByTestId('cdp-company-page')).not.toContainText(UNKNOWN_ID);
    await expect(page.getByTestId('cdp-company-page')).not.toContainText(COMPANY_NAME);
    await expect(page.getByTestId('sidebar-cdp-overview')).toHaveCount(0);
  });

  const LOW_ACTIVITY: { id: string; state: string; headline: RegExp }[] = [
    { id: NO_ACTIVITY_ID, state: 'low-activity-none', headline: /No activity in the last 2 years — last active March 2023/ },
    { id: NOT_ENOUGH_ID, state: 'low-activity-not-enough', headline: /Not enough activity to show — last active November 2025/ },
  ];

  for (const { id, state, headline } of LOW_ACTIVITY) {
    test(`${state}: the company is named, with no counts and no section`, async ({ page }) => {
      const traffic = await stubCdp(page, { availability: AVAILABLE, pages: STANDARD_PAGES });
      await page.goto(`/company/${id}/projects`, { waitUntil: 'domcontentloaded' });
      skipWhenAuthMissing(page);
      await expect(page.getByTestId('cdp-company-state')).toHaveAttribute('data-state', state, { timeout: UI_TIMEOUT });
      await expect(page.getByTestId('cdp-company-title')).toHaveText(headline);
      await expect(page.getByTestId('org-projects-page')).toHaveCount(0);
      expect(traffic.requests.some((path) => path.includes('/sections/'))).toBe(false);
    });
  }
});
