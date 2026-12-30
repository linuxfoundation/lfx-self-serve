// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// meeting-privacy.utils (deep-imported into the shared-utils mock below) transitively imports
// @angular/common/http — the JIT facade must be present in this plain-Node environment.
import '@angular/compiler';

import { PUBLIC_REGISTRATION_FIELD_MAX_LENGTH } from '@lfx-one/shared/constants';
import { MeetingVisibility } from '@lfx-one/shared/enums';
import type { Meeting, PastMeeting } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS } from '../../../../../packages/shared/src/constants/public-live-meeting.constants';
import { PUBLIC_ANONYMOUS_PAST_MEETING_KEYS } from '../../../../../packages/shared/src/constants/public-past-meeting.constants';
import { AuthenticationError } from '../errors/authentication.error';
import type { ServiceValidationError } from '../errors/service-validation.error';

const MEETING_ID = 'meeting-1111';
const PROJECT_UID = 'project-2222';

// Hoisted, per-test-controllable mocks. The controller (and the real meeting.helper it delegates
// to for the host-key gate) reach these through the module mocks registered below.
const {
  checkSingleAccessMock,
  addAccessToResourceMock,
  addPastMeetingSummaryAccessMock,
  generateM2MTokenMock,
  getEffectiveEmailMock,
  getEffectiveUsernameMock,
  getRealEmailMock,
  getRealUsernameMock,
  isImpersonatingMock,
  validatePasswordMock,
  validateUidParameterMock,
  meetingSvc,
  projectSvc,
  addInvitedStatusToMeetingMock,
  viewerRegistrantsMock,
  checkPastMeetingAccessMock,
} = vi.hoisted(() => ({
  checkSingleAccessMock: vi.fn(),
  addAccessToResourceMock: vi.fn(),
  addPastMeetingSummaryAccessMock: vi.fn(),
  generateM2MTokenMock: vi.fn(),
  getEffectiveEmailMock: vi.fn(),
  getEffectiveUsernameMock: vi.fn(),
  getRealEmailMock: vi.fn(),
  getRealUsernameMock: vi.fn(),
  isImpersonatingMock: vi.fn(),
  validatePasswordMock: vi.fn(),
  validateUidParameterMock: vi.fn<(uid: unknown, req: unknown, next: (err: unknown) => void) => boolean>(() => true),
  meetingSvc: {
    getMeetingById: vi.fn(),
    getMeetingRegistrants: vi.fn(),
    getMeetingRegistrantsByEmail: vi.fn(),
    getMeetingRegistrantsByUsername: vi.fn(),
    getMeetingRegistrantsByVerifiedEmails: vi.fn(),
    getMeetingRegistrantCount: vi.fn(),
    getMeetingJoinUrl: vi.fn(),
    // Called by enrichMeetingsWithCreatedBy (#1155); empty map => enrich is a no-op.
    resolveCreatedByForMeetings: vi.fn().mockResolvedValue(new Map()),
    getMeetingHostKey: vi.fn(),
    getPastMeetingById: vi.fn(),
    getPastMeetingParticipants: vi.fn(),
    isPastMeetingParticipantViewer: vi.fn(),
    getPastMeetingHosts: vi.fn(),
    isCallerPastMeetingParticipant: vi.fn(),
    getPastOccurrencesForMeeting: vi.fn(),
    getMeetingHostCandidates: vi.fn(),
    getMeetingRsvpsForRegistrants: vi.fn(),
    addMeetingRegistrantSelf: vi.fn(),
  },
  projectSvc: { getProjectById: vi.fn() },
  addInvitedStatusToMeetingMock: vi.fn(),
  // The viewer's own registrant rows the invitation lookup returns alongside the invited flag (#6978).
  viewerRegistrantsMock: vi.fn((): { uid: string }[] => []),
  checkPastMeetingAccessMock: vi.fn(),
}));

// The `@lfx-one/shared/*` path alias isn't wired into vitest; stub the one runtime shared import
// the controller/gate use. validation.helper is mocked wholesale (see below) so its heavy
// shared/constants + shared/utils module graph never loads.
vi.mock('@lfx-one/shared/enums', async () => ({
  // The real enums: the deep-imported attendee-list gate below loads the meeting constants, which read several.
  ...(await import('../../../../../packages/shared/src/enums/index')),
  MeetingVisibility: { PUBLIC: 'public', PRIVATE: 'private' },
}));
// meeting.helper (kept real via importOriginal) imports resolveMeetingOrganizer and
// resolveMeetingOwner from shared/utils; stub them so the real barrel (and its MeetingType enum
// dependency) isn't pulled into the mock graph. Both null => the enrichment gate always opens,
// but the default empty resolveCreatedByForMeetings map keeps enrichment a pass-through.
vi.mock('@lfx-one/shared/utils', async () => ({
  resolveMeetingOrganizer: vi.fn(() => null),
  resolveMeetingOwner: vi.fn(() => null),
  // The real function rather than a hand-copy, so a change to its wording fails these assertions
  // instead of leaving them green against a stale duplicate. Imported by relative path (the idiom
  // `meeting.controller.spec.ts` already uses for `truncateToUtf16Units`): `string.utils.ts` has no
  // imports of its own, so this pulls in none of the aliased barrel graph the mock exists to avoid.
  joinAsSentenceList: (await import('../../../../../packages/shared/src/utils/string.utils')).joinAsSentenceList,
  // Real too, for the same reason: the field-length assertions are about what the controller sends
  // upstream, and a stub would make them assert nothing.
  truncateToUtf16Units: (await import('../../../../../packages/shared/src/utils/string.utils')).truncateToUtf16Units,
  // Real too, so the kept-real helper's host-key gate runs the actual window check. Deep import —
  // the barrel needs the Angular JIT compiler (loaded at the top of this spec) in plain Node.
  isWithinHostKeyWindow: (await import('@lfx-one/shared/utils/meeting-privacy.utils')).isWithinHostKeyWindow,
  getPastMeetingResourceId: (await import('@lfx-one/shared/utils/past-meeting.utils')).getPastMeetingResourceId,
  // Real too: the full read and include=hosts both build roster_hosts with it, which the host assertions check (#6979).
  toPastMeetingHosts: (await import('@lfx-one/shared/utils/past-meeting.utils')).toPastMeetingHosts,
  // Real too: the can_join tiered-access tests (#3999) assert on the actual join-window math,
  // including the occurrence-aware and end-buffer cases a stub would make meaningless.
  canJoinMeeting: (await import('../../../../../packages/shared/src/utils/meeting.utils')).canJoinMeeting,
  getCurrentOrNextOccurrence: (await import('../../../../../packages/shared/src/utils/meeting.utils')).getCurrentOrNextOccurrence,
  // Real too: they gate which join-page extras (#6978) a viewer gets, which is what those tests assert.
  isMeetingInviteResponsesEnabled: (await import('../../../../../packages/shared/src/utils/meeting.utils')).isMeetingInviteResponsesEnabled,
  isMeetingAttendeeListShared: (await import('../../../../../packages/shared/src/utils/meeting-attendee-lock.utils')).isMeetingAttendeeListShared,
}));
// The deep-imported shared meeting-privacy module reads HOST_KEY_* from this barrel; stub it so
// the full constants module graph (which re-imports shared/enums for ArtifactVisibility etc.) doesn't load.
vi.mock('@lfx-one/shared/constants', async () => ({
  // The real allowlist rather than a hand-copy, on the same reasoning as `joinAsSentenceList`
  // below: a duplicate here would let the leak test further down go green against a list the
  // controller no longer uses. `meeting-registrant.constants.ts` has no runtime imports of its own
  // (its only import is type-only), so this pulls in none of the aliased barrel graph the mock
  // exists to avoid.
  PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS: (await import('../../../../../packages/shared/src/constants/meeting-registrant.constants'))
    .PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS,
  ERROR_CODES: { SERVICE_ADVISORY: 'SERVICE_ADVISORY' },
  PUBLIC_ANONYMOUS_PAST_MEETING_KEYS: (await import('../../../../../packages/shared/src/constants/public-past-meeting.constants'))
    .PUBLIC_ANONYMOUS_PAST_MEETING_KEYS,
  PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS: (await import('../../../../../packages/shared/src/constants/public-live-meeting.constants'))
    .PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS,
  HOST_KEY_EARLY_MINUTES: 70,
  HOST_KEY_LATE_MINUTES: 40,
  MEETING_PASSWORD_HEADER: 'x-meeting-password',
  PUBLIC_MEETING_INCLUDE_JOIN_PAGE: 'join_page',
  PUBLIC_MEETING_INCLUDE_GUEST_FACTS: 'guest_facts',
  PUBLIC_PAST_MEETING_INCLUDE_HOSTS: 'hosts',
  PUBLIC_REGISTRATION_FIELD_MAX_LENGTH: 255,
  PUBLIC_REGISTRATION_FIELD_LABELS: {
    meeting_id: 'Meeting ID',
    occurrence_id: 'Occurrence ID',
    email: 'Email address',
    first_name: 'First name',
    last_name: 'Last name',
  },
  ROOT_PROJECT_SLUG: 'ROOT',
}));
vi.mock('../helpers/validation.helper', () => ({
  validateUidParameter: validateUidParameterMock,
  getStringQueryParam: (req: any, name: string) => (typeof req.query[name] === 'string' ? req.query[name] : undefined),
}));

vi.mock('../services/meeting.service', () => ({
  MeetingService: vi.fn(function () {
    return meetingSvc;
  }),
}));
vi.mock('../services/project.service', () => ({
  ProjectService: vi.fn(function () {
    return projectSvc;
  }),
}));
vi.mock('../services/committee.service', () => ({
  CommitteeService: vi.fn(function () {
    return {};
  }),
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: vi.fn(function () {
    return {
      checkSingleAccess: checkSingleAccessMock,
      addAccessToResource: addAccessToResourceMock,
      addPastMeetingSummaryAccessToResources: addPastMeetingSummaryAccessMock,
    };
  }),
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
  },
}));
// Only the two session accessors are stubbed — they are what these tests steer. `stripAuthPrefix` is
// passed through real so anything else the module graph pulls in keeps its actual behaviour rather
// than a stand-in's.
vi.mock('../utils/auth-helper', async () => {
  const actual = await vi.importActual<typeof import('../utils/auth-helper')>('../utils/auth-helper');

  return {
    getEffectiveEmail: getEffectiveEmailMock,
    getEffectiveUsername: getEffectiveUsernameMock,
    getRealEmail: getRealEmailMock,
    getRealUsername: getRealUsernameMock,
    isImpersonating: isImpersonatingMock,
    getUsernameFromAuth: vi.fn(),
    stripAuthPrefix: actual.stripAuthPrefix,
  };
});
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: generateM2MTokenMock }));
vi.mock('../utils/security.util', () => ({ validatePassword: validatePasswordMock }));

// Keep the real host-key gate (resolveOrganizerAndHostKey + applyOrganizerAndHostKeyResult +
// stripHostKey); stub only the registrant-lookup helpers so we don't need M2M/registrant plumbing.
vi.mock('../helpers/meeting.helper', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../helpers/meeting.helper')>();
  return {
    ...actual,
    addInvitedStatusToMeeting: addInvitedStatusToMeetingMock,
    // Same stubbed flag, plus the rows the controller reuses for the viewer's RSVPs.
    resolveInvitedStatusForMeeting: async (req: unknown, meeting: Meeting, email: string, m2mToken?: string) => ({
      meeting: await addInvitedStatusToMeetingMock(req, meeting, email, m2mToken),
      registrants: viewerRegistrantsMock(),
    }),
    checkPastMeetingAccess: checkPastMeetingAccessMock,
  };
});

import { PublicMeetingController } from './public-meeting.controller';

function buildMeeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: MEETING_ID,
    project_uid: PROJECT_UID,
    visibility: MeetingVisibility.PUBLIC,
    restricted: false,
    // host_key is NOT in the meeting API response — the controller fetches it separately
    // via getMeetingHostKey and sets it for authorized callers.
    committees: [],
    // Start 1 min from now, 60-min duration — inside the 70-min pre-window so host-key
    // tests exercise the actual fetch path rather than being rejected by the time gate.
    start_time: new Date(Date.now() + 60_000).toISOString(),
    duration: 60,
    ...overrides,
  } as Meeting;
}

function buildPastMeeting(overrides: Partial<PastMeeting> = {}): PastMeeting {
  return {
    id: MEETING_ID,
    project_uid: PROJECT_UID,
    visibility: MeetingVisibility.PUBLIC,
    restricted: false,
    committees: [],
    start_time: new Date(Date.now() - 60 * 60_000).toISOString(),
    duration: 60,
    scheduled_start_time: new Date(Date.now() - 60 * 60_000).toISOString(),
    scheduled_end_time: new Date(Date.now() - 30 * 60_000).toISOString(),
    meeting_id: 'meeting-orig-1111',
    occurrence_id: 'occurrence-1',
    platform_meeting_id: 'zoom-1111',
    sessions: [],
    ...overrides,
  } as PastMeeting;
}

function buildProject(overrides: Record<string, unknown> = {}) {
  return { name: 'Proj', slug: 'proj', logo_url: 'logo', uid: PROJECT_UID, parent_uid: 'parent', ...overrides };
}

function buildParentProject(overrides: Record<string, unknown> = {}) {
  return { name: 'Foundation', slug: 'foundation', logo_url: 'flogo', uid: 'parent', parent_uid: '', ...overrides };
}

function buildReqRes(authenticated: boolean, hasUserToken = true) {
  const req = {
    params: { id: MEETING_ID },
    query: {},
    headers: {},
    // Optional-auth routes can be authenticated with no user bearer token (refresh failure).
    bearerToken: hasUserToken ? 'user-token' : undefined,
    oidc: { isAuthenticated: () => authenticated },
    path: '/public/api/meetings/' + MEETING_ID,
    log: {},
  } as any;
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis(), setHeader: vi.fn() } as any;
  const next = vi.fn();
  return { req, res, next };
}

describe('PublicMeetingController.getMeetingById host_key gating', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    getEffectiveUsernameMock.mockReturnValue('user');
    projectSvc.getProjectById.mockResolvedValue(buildProject());
    meetingSvc.getMeetingRegistrants.mockResolvedValue([]);
    // Default: host key fetch returns null (unauthorized OR no doc yet — the query-service's
    // FGA gate on v1_meeting_host_credentials returns an empty resources array in both cases).
    // Authorized tests override this.
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    // Default: organizer FGA check returns false. Organizer tests override this.
    checkSingleAccessMock.mockResolvedValue(false);
    // Default invited helper: not invited, host_key preserved on the returned object.
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
  });

  it('strips host_key for an authenticated non-organizer on a PUBLIC non-restricted meeting (the leak regression)', async () => {
    // organizer=false + no host_key returned from the query-service (FGA denies) => can_view_host_key=false.
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBeUndefined();
    expect(payload.meeting.can_view_host_key).toBe(false);
  });

  it('keeps host_key for a meeting organizer', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.getMeetingHostKey.mockResolvedValue('123456');
    checkSingleAccessMock.mockResolvedValue(true);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBe('123456');
    expect(payload.meeting.can_view_host_key).toBe(true);
    expect(payload.meeting.organizer).toBe(true);
  });

  it('keeps host_key for a direct co-host who is not the meeting organizer (query-service FGA authorizes the fetch)', async () => {
    // organizer=false but the query-service returns a host_key because the FGA `host` relation
    // on v1_meeting_host_credentials covers registrants with Host=true independently of the
    // organizer chain. No local `host` access-check is needed.
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.getMeetingHostKey.mockResolvedValue('123456');
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBe('123456');
    expect(payload.meeting.can_view_host_key).toBe(true);
    expect(payload.meeting.organizer).toBe(false);
  });

  it('does not call getMeetingHostKey for an unauthenticated caller', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingHostKey).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBeUndefined();
  });

  it('responds without host_key when getMeetingHostKey throws a non-fatal error', async () => {
    // Query-service blip: fail closed with can_view_host_key=false and no host_key, but do not
    // 500 the meeting response. This is the exact NATS-degraded case that LFXV2-2885 targets.
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.getMeetingHostKey.mockRejectedValue(new Error('query service 503'));
    checkSingleAccessMock.mockResolvedValue(true);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    // The controller should not propagate the error — the meeting is still returned.
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBeUndefined();
    expect(payload.meeting.can_view_host_key).toBe(false);
    // organizer=true is still resolved from the FGA check even though the host-key fetch failed.
    expect(payload.meeting.organizer).toBe(true);
  });

  it('strips host_key for an unauthenticated caller and never runs an access check', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(checkSingleAccessMock).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingHostKey).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBeUndefined();
    expect(payload.meeting.can_view_host_key).toBe(false);
  });

  it('fails closed when authenticated but no user token was captured (never checks access as the M2M identity)', async () => {
    // Optional-auth refresh failure: isAuthenticated() true, but no user bearer token.
    meetingSvc.getMeetingById.mockResolvedValue(
      buildMeeting({
        organizers: ['meeting-organizer'],
        created_by: { username: 'meeting-organizer' },
        owner: { username: 'meeting-owner' },
      } as Partial<Meeting>)
    );
    const { req, res, next } = buildReqRes(true, /* hasUserToken */ false);

    await controller.getMeetingById(req, res, next);

    // Neither the access check nor the host-key fetch may run under the M2M identity — the
    // application identity could hold writer relations and leak the host key.
    expect(checkSingleAccessMock).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingHostKey).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.host_key).toBeUndefined();
    expect(payload.meeting.can_view_host_key).toBe(false);
    expect(payload.meeting.organizers).toBeUndefined();
    expect(payload.meeting.created_by).toBeUndefined();
    expect(payload.meeting.owner).toBeUndefined();
    expect(meetingSvc.resolveCreatedByForMeetings).not.toHaveBeenCalled();
  });

  it('passes the captured user token through to both parallel access-check and host-key calls', async () => {
    // Parallel-safe fan-out: the user token is passed per-call so it doesn't race with M2M
    // sibling calls in the same Promise.all that read req.bearerToken.
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.getMeetingHostKey.mockResolvedValue('123456');
    checkSingleAccessMock.mockResolvedValue(true);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(checkSingleAccessMock).toHaveBeenCalledWith(req, { resource: 'v1_meeting', id: MEETING_ID, access: 'organizer' }, { bearerToken: 'user-token' });
    expect(meetingSvc.getMeetingHostKey).toHaveBeenCalledWith(req, MEETING_ID, { bearerToken: 'user-token' });
  });

  it('strips host_key for an invited non-organizer on a private restricted meeting', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true }));
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: true }));
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.invited).toBe(true);
    expect(payload.meeting.host_key).toBeUndefined();
  });
});

// The client sends the passcode in a header so it stays out of request URLs; a `?password=` query
// param is ignored.
describe('PublicMeetingController.getMeetingById passcode source', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    projectSvc.getProjectById.mockResolvedValue(buildProject());
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, password: 'pw' } as Partial<Meeting>));
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    checkSingleAccessMock.mockResolvedValue(false);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    validatePasswordMock.mockImplementation((given: string, expected: string) => given === expected);
  });

  it('accepts the passcode from the x-meeting-password header', async () => {
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(validatePasswordMock).toHaveBeenCalledWith('pw', 'pw');
    expect(res.json).toHaveBeenCalled();
  });

  it('ignores a ?password= query param', async () => {
    const { req, res, next } = buildReqRes(false);
    req.query.password = 'pw';

    await controller.getMeetingById(req, res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('password') }));
  });

  it('uses the header even when a query param is also present', async () => {
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';
    req.query.password = 'wrong';

    await controller.getMeetingById(req, res, next);

    expect(validatePasswordMock).toHaveBeenCalledWith('pw', 'pw');
    expect(res.json).toHaveBeenCalled();
  });

  it('rejects a caller with no passcode header', async () => {
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('password') }));
  });

  it('forbids caching, since the passcode that gates the body is not part of the URL', async () => {
    const accepted = buildReqRes(false);
    accepted.req.headers['x-meeting-password'] = 'pw';
    await controller.getMeetingById(accepted.req, accepted.res, accepted.next);
    expect(accepted.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');

    const rejected = buildReqRes(false);
    await controller.getMeetingById(rejected.req, rejected.res, rejected.next);
    expect(rejected.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');

    const occurrences = buildReqRes(false);
    await controller.getMeetingOccurrences(occurrences.req, occurrences.res, occurrences.next);
    expect(occurrences.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
  });
});

// The tiered-access boundary for the live/upcoming endpoint (PR #4000, per @dealako): full_access
// gates whether the real meeting or the reduced anonymous/guest projection is returned, and this is
// the access-control surface itself, so it gets its own direct coverage rather than relying on the
// client-side spec's mocked HTTP responses.
describe('PublicMeetingController.getMeetingById tiered access (#3999)', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    projectSvc.getProjectById.mockResolvedValue(buildProject());
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    checkSingleAccessMock.mockResolvedValue(false);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    validatePasswordMock.mockImplementation((given: string, expected: string) => given === expected);
  });

  it('grants full access for a public, non-restricted meeting', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(true);
    expect(payload.meeting.id).toBe(MEETING_ID);
    expect(payload).toHaveProperty('can_join');
  });

  it('grants full access to an invited or organizer caller on a private meeting, without requiring a password', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true, password: 'pw' } as Partial<Meeting>));
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: true }));
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(true);
    // The full-access branch returns the real meeting object untouched — no allowlist projection.
    expect(payload.meeting.id).toBe(MEETING_ID);
    expect(payload).toHaveProperty('can_join');
  });

  it('reduces a password-only guest on a private meeting to the anonymous allowlist, with no description, start_time, password, or occurrences', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(
      buildMeeting({
        visibility: MeetingVisibility.PRIVATE,
        restricted: true,
        password: 'pw',
        description: 'Secret agenda',
        occurrences: [{ occurrence_id: 'occ-1' } as never],
      } as Partial<Meeting>)
    );
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(false);
    expect(payload.meeting.description).toBeUndefined();
    expect(payload.meeting.start_time).toBeUndefined();
    expect(payload.meeting.password).toBeUndefined();
    expect(payload.meeting.occurrences).toBeUndefined();
    expect(Object.keys(payload.meeting).every((key) => (PUBLIC_ANONYMOUS_LIVE_MEETING_KEYS as readonly string[]).includes(key))).toBe(true);
  });

  it('keeps a signed-in non-registrant on the guest projection when no verified-email row matches', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true, password: 'pw' } as Partial<Meeting>));
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValueOnce({ registrants: [], lookupFailed: false });
    isImpersonatingMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes(true);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].full_access).toBe(false);
  });

  it('falls through to the password gate when the verified-email lookup fails', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, restricted: true, password: 'pw' } as Partial<Meeting>));
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockRejectedValueOnce(new Error('auth-service down'));
    isImpersonatingMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes(true);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].full_access).toBe(false);
  });

  it('computes can_join from the full internal meeting before the anonymous projection strips start_time', async () => {
    // Starts 10 minutes ago, inside the join window — the allowlist would otherwise make
    // this unknowable to the client once start_time is stripped from the guest response.
    meetingSvc.getMeetingById.mockResolvedValue(
      buildMeeting({
        visibility: MeetingVisibility.PRIVATE,
        restricted: true,
        password: 'pw',
        start_time: new Date(Date.now() - 10 * 60_000).toISOString(),
        duration: 60,
      } as Partial<Meeting>)
    );
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(false);
    expect(payload.can_join).toBe(true);
  });

  it('closes can_join once the meeting has ended, past the 40-minute buffer (#3999 follow-up, per @dealako)', async () => {
    // Started 3 hours ago with a 30-minute duration — well past start + duration + 40min, which
    // isWithinJoinWindow (open-ended, start-only) would have missed entirely.
    meetingSvc.getMeetingById.mockResolvedValue(
      buildMeeting({
        visibility: MeetingVisibility.PRIVATE,
        restricted: true,
        password: 'pw',
        start_time: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
        duration: 30,
      } as Partial<Meeting>)
    );
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.can_join).toBe(false);
  });

  it('computes can_join from the current occurrence, not the series start, for a recurring meeting (#3999 follow-up, per @dealako)', async () => {
    // Series started a week ago (long past its own join window), but the next occurrence is
    // tomorrow — isWithinJoinWindow (series-start-only) would have left this stuck "joinable"
    // forever, while the current-occurrence-aware check correctly reports not-yet-joinable.
    const seriesStart = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
    const nextOccurrenceStart = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
    meetingSvc.getMeetingById.mockResolvedValue(
      buildMeeting({
        visibility: MeetingVisibility.PRIVATE,
        restricted: true,
        password: 'pw',
        start_time: seriesStart,
        duration: 30,
        occurrences: [{ occurrence_id: 'occ-next', start_time: nextOccurrenceStart, duration: 30 } as never],
      } as Partial<Meeting>)
    );
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingById(req, res, next);

    const payload = res.json.mock.calls[0][0];
    expect(payload.can_join).toBe(false);
  });
});

// An invitee may not see the guest list, but the invited count is not personal data, so the page
// response carries it for them instead of the rows.
describe('PublicMeetingController.getMeetingById registrant count', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    projectSvc.getProjectById.mockResolvedValue(buildProject());
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    meetingSvc.getMeetingRegistrantCount.mockResolvedValue(12);
    checkSingleAccessMock.mockResolvedValue(false);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: true }));
  });

  it('gives an invitee the registrant count under the M2M token', async () => {
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingRegistrantCount).toHaveBeenCalledWith(req, MEETING_ID, 'm2m-token', undefined);
    expect(res.json.mock.calls[0][0].meeting.registrant_count).toBe(12);
  });

  it("counts the requested date's guests when occurrence_id is sent (#7449)", async () => {
    const { req, res, next } = buildReqRes(true);
    req.query = { occurrence_id: '4070944800' };

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingRegistrantCount).toHaveBeenCalledWith(req, MEETING_ID, 'm2m-token', '4070944800');
    expect(res.json.mock.calls[0][0].meeting.registrant_count).toBe(12);
  });

  it.each([
    ['an empty value', ''],
    ['only whitespace', ' '],
    ['an array', ['4070944800', '4071031200']],
  ])('counts the whole series when occurrence_id is %s', async (_name, occurrenceId) => {
    const { req, res, next } = buildReqRes(true);
    req.query = { occurrence_id: occurrenceId };

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingRegistrantCount).toHaveBeenCalledWith(req, MEETING_ID, 'm2m-token', undefined);
  });

  it('preserves the default response for organizers without querying the count', async () => {
    checkSingleAccessMock.mockResolvedValue(true);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingRegistrantCount).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].meeting.registrant_count).toBeUndefined();
  });

  it('skips the count for a viewer who is not invited', async () => {
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingRegistrantCount).not.toHaveBeenCalled();
  });

  // The invited flag can miss someone; the email fallback then proves the invite, and the
  // count must follow it or the join page shows "0 invited".
  it('gives the count to an invitee found only by the email fallback', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE } as Partial<Meeting>));
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([{ uid: 'reg-self' }]);
    const { req, res, next } = buildReqRes(true);
    req.query = { occurrence_id: '4070944800' };

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const { meeting } = res.json.mock.calls[0][0];
    expect(meeting.invited).toBe(true);
    expect(meeting.registrant_count).toBe(12);
    expect(meetingSvc.getMeetingRegistrantCount).toHaveBeenCalledWith(req, MEETING_ID, 'm2m-token', '4070944800');
  });

  it('marks an alias-row invitee invited through the verified-email fallback', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE } as Partial<Meeting>));
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValueOnce({ registrants: [{ uid: 'reg-alias' }], lookupFailed: false });
    isImpersonatingMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com');
    expect(res.json.mock.calls[0][0].meeting.invited).toBe(true);
  });

  it('skips the verified-email fallback while impersonating', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE } as Partial<Meeting>));
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    isImpersonatingMock.mockReturnValue(true);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).not.toHaveBeenCalled();
    isImpersonatingMock.mockReturnValue(false);
  });

  it('still serves the meeting when the count is unavailable', async () => {
    meetingSvc.getMeetingRegistrantCount.mockRejectedValue(new Error('query service down'));
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].meeting.registrant_count).toBeUndefined();
  });

  // ITX puts its own whole-series count on the meeting. It can differ from the guest list, so it must never be sent.
  describe('when the upstream meeting carries its own count (#7738)', () => {
    beforeEach(() => {
      meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ registrant_count: 5 }));
    });

    it("gives an invitee the BFF's count instead", async () => {
      const { req, res, next } = buildReqRes(true);

      await controller.getMeetingById(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].meeting.registrant_count).toBe(12);
    });

    it('sends no count to an invitee when the count query fails', async () => {
      meetingSvc.getMeetingRegistrantCount.mockRejectedValue(new Error('query service down'));
      const { req, res, next } = buildReqRes(true);

      await controller.getMeetingById(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].meeting).not.toHaveProperty('registrant_count');
    });

    it.each([
      ['an organizer without include', true],
      ['a signed-in viewer who is not invited', false],
    ])('sends no count to %s', async (_name, organizer) => {
      checkSingleAccessMock.mockResolvedValue(organizer);
      addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
      const { req, res, next } = buildReqRes(true);

      await controller.getMeetingById(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.getMeetingRegistrantCount).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].meeting).not.toHaveProperty('registrant_count');
    });

    it('sends no count to an invitee found only by the email fallback when the count query fails', async () => {
      meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, registrant_count: 5 }));
      addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
      meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValueOnce([{ uid: 'reg-self' }]);
      meetingSvc.getMeetingRegistrantCount.mockRejectedValue(new Error('query service down'));
      const { req, res, next } = buildReqRes(true);

      await controller.getMeetingById(req, res, next);

      expect(next).not.toHaveBeenCalled();
      const { meeting } = res.json.mock.calls[0][0];
      expect(meeting.invited).toBe(true);
      expect(meetingSvc.getMeetingRegistrantCount).toHaveBeenCalledTimes(1);
      expect(meeting).not.toHaveProperty('registrant_count');
    });
  });
});

// The join page reads the organizer chip, the viewer's own RSVP and the series timeline from the
// meeting response instead of loading the guest list, /rsvp/me and /occurrences on open (#6978).
describe('PublicMeetingController.getMeetingById join-page extras (#6978)', () => {
  let controller: PublicMeetingController;
  const hosts = [{ first_name: 'Ada', last_name: 'Host', username: 'ada', email: 'ada@example.com', avatar_url: null, host: true }];
  const ownRsvps = [{ id: 'rsvp-1', registrant_id: 'reg-self', response_type: 'accepted', scope: 'all' }];
  const past = [{ meeting_and_occurrence_id: `${MEETING_ID}-1700000000000`, scheduled_start_time: '2023-11-14T22:13:20Z' }];
  const occurrences = [{ occurrence_id: '1800000000', start_time: '2027-01-15T08:00:00Z', duration: 60, status: 'available', title: 'secret' }];

  const asInvitee = (invited: boolean) => addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited }));

  async function respond(
    meetingOverrides: Partial<Meeting>,
    { authenticated = true, organizer = false, passcode = '', include = 'join_page' as unknown } = {}
  ) {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting(meetingOverrides));
    checkSingleAccessMock.mockResolvedValue(organizer);
    const { req, res, next } = buildReqRes(authenticated);
    req.query = { include };
    if (passcode) {
      req.headers['x-meeting-password'] = passcode;
    }
    await controller.getMeetingById(req, res, next);
    expect(next).not.toHaveBeenCalled();
    return { req, body: res.json.mock.calls[0][0] };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    isImpersonatingMock.mockReturnValue(false);
    validatePasswordMock.mockReturnValue(true);
    projectSvc.getProjectById.mockResolvedValue(buildProject());
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    meetingSvc.getMeetingRegistrantCount.mockResolvedValue(3);
    meetingSvc.getMeetingHostCandidates.mockResolvedValue(hosts);
    meetingSvc.getMeetingRsvpsForRegistrants.mockResolvedValue(ownRsvps);
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(past);
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValue({ registrants: [], lookupFailed: false });
    viewerRegistrantsMock.mockReturnValue([{ uid: 'reg-self' }]);
    asInvitee(true);
  });

  it.each([undefined, 'everything', ['join_page'], { join_page: true }])(
    'skips join-page-only reads without a valid opt-in (%j), preserving the invitee count',
    async (include) => {
      // Explicit undefined is passed as no include, not respond's default.
      const { req, res, next } = buildReqRes(true);
      req.query = { include };
      meetingSvc.getMeetingById.mockResolvedValue(
        buildMeeting({
          is_invite_responses_enabled: true,
          show_meeting_attendees: true,
          meeting_type: 'Technical',
          recurrence: { type: 2 },
        } as Partial<Meeting>)
      );
      checkSingleAccessMock.mockResolvedValue(false);
      await controller.getMeetingById(req, res, next);
      expect(next).not.toHaveBeenCalled();
      expect(res.json.mock.calls[0][0].meeting.registrant_count).toBe(3);
      expect(meetingSvc.getMeetingHostCandidates).not.toHaveBeenCalled();
      expect(meetingSvc.getMeetingRsvpsForRegistrants).not.toHaveBeenCalled();
      expect(meetingSvc.getPastOccurrencesForMeeting).not.toHaveBeenCalled();
    }
  );

  it('opts into the organizer count and timeline with a comma-separated include', async () => {
    asInvitee(false);
    const { body } = await respond({ recurrence: { type: 2 } } as Partial<Meeting>, { organizer: true, include: 'unknown,join_page' });
    expect(body.meeting.registrant_count).toBe(3);
    expect(body.meeting.series_timeline.past).toEqual(past);
  });

  it('gives an anonymous public recurring viewer the timeline only with opt-in', async () => {
    const { body } = await respond({ recurrence: { type: 2 } } as Partial<Meeting>, { authenticated: false });
    expect(body.meeting.series_timeline.past).toEqual(past);
    expect(meetingSvc.getMeetingHostCandidates).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRsvpsForRegistrants).not.toHaveBeenCalled();
    vi.clearAllMocks();
    await respond({ recurrence: { type: 2 } } as Partial<Meeting>, { authenticated: false, include: '' });
    expect(meetingSvc.getPastOccurrencesForMeeting).not.toHaveBeenCalled();
  });

  it('admits an alias-only invitee with own RSVP, count and timeline but no host identities', async () => {
    asInvitee(false);
    viewerRegistrantsMock.mockReturnValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValue({ registrants: [{ uid: 'reg-alias' }], lookupFailed: false });
    const { req, body } = await respond({
      visibility: MeetingVisibility.PRIVATE,
      is_invite_responses_enabled: true,
      show_meeting_attendees: true,
      meeting_type: 'Technical',
      recurrence: { type: 2 },
    } as Partial<Meeting>);
    expect(body.full_access).toBe(true);
    expect(body.meeting.invited).toBe(true);
    expect(body.meeting.registrant_count).toBe(3);
    expect(body.meeting.my_rsvps).toEqual(ownRsvps);
    expect(body.meeting.series_timeline.past).toEqual(past);
    expect(meetingSvc.getMeetingRsvpsForRegistrants).toHaveBeenCalledWith(req, MEETING_ID, ['reg-alias'], { bearerToken: 'user-token' }, true);
    expect(meetingSvc.getMeetingHostCandidates).not.toHaveBeenCalled();
    expect(body.meeting.roster_hosts).toBeUndefined();
    // /my-meeting-registrants returns them an empty list, so the page must not offer one.
    expect(body.meeting.can_view_guests).toBe(false);
  });

  it('gives an organizer the hosts under the M2M token, and no RSVPs when not invited', async () => {
    asInvitee(false);
    viewerRegistrantsMock.mockReturnValue([]);
    const { req, body } = await respond({ is_invite_responses_enabled: true }, { organizer: true });

    expect(meetingSvc.getMeetingHostCandidates).toHaveBeenCalledWith(req, MEETING_ID, 'm2m-token');
    expect(body.meeting.roster_hosts).toEqual(hosts);
    expect(body.meeting.can_view_guests).toBe(true);
    expect(body.meeting.my_rsvps).toBeUndefined();
  });

  it.each([
    { name: 'an organizer', organizer: true, invited: false, overrides: {} },
    { name: 'a shared-list invitee', organizer: false, invited: true, overrides: { show_meeting_attendees: true, meeting_type: 'Technical' } },
  ])('gives $name only the count, hosts and guest-list flag with the drawer opt-in', async ({ organizer, invited, overrides }) => {
    asInvitee(invited);
    const { body } = await respond({ is_invite_responses_enabled: true, recurrence: { type: 2 }, ...overrides } as Partial<Meeting>, {
      organizer,
      include: 'guest_facts',
    });
    expect(body.meeting.registrant_count).toBe(3);
    expect(body.meeting.roster_hosts).toEqual(hosts);
    expect(body.meeting.can_view_guests).toBe(true);
    // The drawer reads neither, so the server skips the RSVP read and the past-occurrence scan.
    expect(meetingSvc.getMeetingRsvpsForRegistrants).not.toHaveBeenCalled();
    expect(meetingSvc.getPastOccurrencesForMeeting).not.toHaveBeenCalled();
    expect(body.meeting.my_rsvps).toBeUndefined();
    expect(body.meeting.series_timeline).toBeUndefined();
  });

  it('lets join_page win when both opt-ins are sent', async () => {
    const { body } = await respond({ is_invite_responses_enabled: true, recurrence: { type: 2 } } as Partial<Meeting>, {
      include: 'guest_facts,join_page',
    });
    expect(body.meeting.my_rsvps).toEqual(ownRsvps);
    expect(body.meeting.series_timeline.past).toEqual(past);
  });

  it('gives an invitee the hosts only when the meeting shares its guest list', async () => {
    const shared = await respond({ show_meeting_attendees: true, meeting_type: 'Technical' } as Partial<Meeting>);
    expect(shared.body.meeting.roster_hosts).toEqual(hosts);
    expect(shared.body.meeting.can_view_guests).toBe(true);

    vi.clearAllMocks();
    const hidden = await respond({ show_meeting_attendees: false, meeting_type: 'Technical' } as Partial<Meeting>);
    expect(meetingSvc.getMeetingHostCandidates).not.toHaveBeenCalled();
    expect(hidden.body.meeting.roster_hosts).toBeUndefined();
    expect(hidden.body.meeting.can_view_guests).toBe(false);
  });

  it('keeps the guest-list flag when the host read fails, and omits it without the opt-in', async () => {
    meetingSvc.getMeetingHostCandidates.mockRejectedValue(new Error('down'));
    const failed = await respond({ show_meeting_attendees: true, meeting_type: 'Technical' } as Partial<Meeting>);
    expect(failed.body.meeting.roster_hosts).toBeUndefined();
    expect(failed.body.meeting.can_view_guests).toBe(true);

    const plain = await respond({ show_meeting_attendees: true, meeting_type: 'Technical' } as Partial<Meeting>, { include: '' });
    expect(plain.body.meeting).not.toHaveProperty('can_view_guests');
  });

  it("reads an invitee's own RSVPs from the rows the invitation lookup returned, under the user's token", async () => {
    const { req, body } = await respond({ is_invite_responses_enabled: true });

    expect(meetingSvc.getMeetingRsvpsForRegistrants).toHaveBeenCalledWith(req, MEETING_ID, ['reg-self'], { bearerToken: 'user-token' }, true);
    expect(body.meeting.my_rsvps).toEqual(ownRsvps);
    // One invitation lookup and one meeting read per page load.
    expect(addInvitedStatusToMeetingMock).toHaveBeenCalledTimes(1);
    expect(meetingSvc.getMeetingById).toHaveBeenCalledTimes(1);
    expect(meetingSvc.getMeetingRegistrantsByEmail).not.toHaveBeenCalled();
  });

  it('leaves the RSVPs unset when invite responses are off', async () => {
    const { body } = await respond({ is_invite_responses_enabled: false });

    expect(meetingSvc.getMeetingRsvpsForRegistrants).not.toHaveBeenCalled();
    expect(body.meeting.my_rsvps).toBeUndefined();
  });

  it('uses the rows the email fallback found for an invitee the first lookup missed', async () => {
    asInvitee(false);
    viewerRegistrantsMock.mockReturnValue([]);
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([{ uid: 'reg-fallback' }]);
    const { req, body } = await respond({
      visibility: MeetingVisibility.PRIVATE,
      is_invite_responses_enabled: true,
      show_meeting_attendees: true,
      meeting_type: 'Technical',
    } as Partial<Meeting>);
    expect(body.meeting.roster_hosts).toEqual(hosts);

    expect(meetingSvc.getMeetingRsvpsForRegistrants).toHaveBeenCalledWith(req, MEETING_ID, ['reg-fallback'], { bearerToken: 'user-token' }, true);
    expect(body.meeting.my_rsvps).toEqual(ownRsvps);
  });

  it('carries the series timeline for a recurring meeting, timestamps only', async () => {
    const { req, body } = await respond({ recurrence: { type: 2 }, occurrences, cancelled_occurrences: ['1700000000'] } as unknown as Partial<Meeting>);

    expect(meetingSvc.getPastOccurrencesForMeeting).toHaveBeenCalledWith(req, MEETING_ID, { throwOnFailure: true });
    expect(body.meeting.series_timeline).toEqual({
      past,
      future: [{ occurrence_id: '1800000000', start_time: '2027-01-15T08:00:00Z', duration: 60, status: 'available' }],
      cancelled_occurrences: ['1700000000'],
    });
  });

  it('gives a signed-in viewer who is neither invited nor an organizer none of the guest facts', async () => {
    asInvitee(false);
    viewerRegistrantsMock.mockReturnValue([]);
    const { body } = await respond({ is_invite_responses_enabled: true, show_meeting_attendees: true, meeting_type: 'Technical' } as Partial<Meeting>);

    expect(body.meeting.registrant_count).toBeUndefined();
    expect(body.meeting.roster_hosts).toBeUndefined();
    expect(body.meeting.my_rsvps).toBeUndefined();
  });

  it('gives the password-only tier none of the extras', async () => {
    asInvitee(false);
    viewerRegistrantsMock.mockReturnValue([]);
    const { body } = await respond(
      { visibility: MeetingVisibility.PRIVATE, password: 'pw', recurrence: { type: 2 }, occurrences } as unknown as Partial<Meeting>,
      {
        authenticated: false,
        passcode: 'pw',
      }
    );

    expect(body.full_access).toBe(false);
    expect(meetingSvc.getPastOccurrencesForMeeting).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingHostCandidates).not.toHaveBeenCalled();
    expect(body.meeting.series_timeline).toBeUndefined();
  });

  it.each([
    ['getMeetingRegistrantCount', 'registrant_count'],
    ['getMeetingHostCandidates', 'roster_hosts'],
    ['getMeetingRsvpsForRegistrants', 'my_rsvps'],
    ['getPastOccurrencesForMeeting', 'series_timeline'],
  ] as const)('isolates a failed %s read from the other enrichments', async (method, field) => {
    meetingSvc[method].mockRejectedValue(new Error('down'));
    const { body } = await respond({
      is_invite_responses_enabled: true,
      show_meeting_attendees: true,
      meeting_type: 'Technical',
      recurrence: { type: 2 },
    } as Partial<Meeting>);
    expect(body.full_access).toBe(true);
    expect(body.meeting[field]).toBeUndefined();
    for (const other of ['registrant_count', 'roster_hosts', 'my_rsvps', 'series_timeline']) {
      if (other !== field) expect(body.meeting[other]).toBeDefined();
    }
  });

  it('leaves each field unset when its query fails, and still serves the meeting', async () => {
    meetingSvc.getMeetingRegistrantCount.mockRejectedValue(new Error('down'));
    meetingSvc.getMeetingHostCandidates.mockRejectedValue(new Error('down'));
    meetingSvc.getMeetingRsvpsForRegistrants.mockRejectedValue(new Error('down'));
    meetingSvc.getPastOccurrencesForMeeting.mockRejectedValue(new Error('down'));
    const { body } = await respond({
      is_invite_responses_enabled: true,
      show_meeting_attendees: true,
      meeting_type: 'Technical',
      recurrence: { type: 2 },
      occurrences,
    } as unknown as Partial<Meeting>);

    expect(body.full_access).toBe(true);
    expect(body.meeting).not.toHaveProperty('registrant_count');
    expect(body.meeting).not.toHaveProperty('roster_hosts');
    expect(body.meeting).not.toHaveProperty('my_rsvps');
    expect(body.meeting).not.toHaveProperty('series_timeline');
  });
});

describe('PublicMeetingController.getMeetingById parent project resolution (LFXV2-3266)', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    getEffectiveUsernameMock.mockReturnValue('user');
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.getMeetingRegistrants.mockResolvedValue([]);
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    checkSingleAccessMock.mockResolvedValue(false);
  });

  it('resolves and returns the foundation project', async () => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) => (uid === PROJECT_UID ? buildProject() : buildParentProject()));
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toEqual({ uid: 'parent', name: 'Foundation', slug: 'foundation' });
  });

  it('returns parent: null when the project has no parent_uid', async () => {
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toBeNull();
    // Only the project's own lookup should have run — no parent lookup to skip.
    expect(projectSvc.getProjectById).toHaveBeenCalledTimes(1);
  });

  it('returns parent: null and still responds 200 when the parent lookup throws', async () => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) => {
      if (uid === PROJECT_UID) return buildProject();
      throw new Error('upstream 500');
    });
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toBeNull();
  });

  it('maps a root-slug parent to null', async () => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) =>
      uid === PROJECT_UID ? buildProject() : buildParentProject({ slug: 'ROOT' })
    );
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toBeNull();
  });
});

describe('PublicMeetingController.getPublicPastMeetingById parent project resolution (LFXV2-3266)', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    getEffectiveUsernameMock.mockReturnValue('user');
    meetingSvc.getPastMeetingById.mockResolvedValue(buildPastMeeting());
    checkSingleAccessMock.mockResolvedValue(false);
  });

  it('resolves and returns the foundation project', async () => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) => (uid === PROJECT_UID ? buildProject() : buildParentProject()));
    const { req, res, next } = buildReqRes(false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toEqual({ uid: 'parent', name: 'Foundation', slug: 'foundation' });
  });

  it('returns parent: null when the project has no parent_uid', async () => {
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    const { req, res, next } = buildReqRes(false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toBeNull();
    // Only the project's own lookup should have run — no parent lookup to skip.
    expect(projectSvc.getProjectById).toHaveBeenCalledTimes(1);
  });

  it('returns parent: null and still responds 200 when the parent lookup throws', async () => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) => {
      if (uid === PROJECT_UID) return buildProject();
      throw new Error('upstream 500');
    });
    const { req, res, next } = buildReqRes(false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toBeNull();
  });

  it('maps a root-slug parent to null', async () => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) =>
      uid === PROJECT_UID ? buildProject() : buildParentProject({ slug: 'ROOT' })
    );
    const { req, res, next } = buildReqRes(false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.project.parent).toBeNull();
  });
});

// can_review_summary maps to FGA v1_past_meeting#summary_approver (organizer or Meeting Host). It is UI gating for the
// AI summary review actions; the gateway enforces the real write. It must only reach a viewer with full access, and
// must fail closed.
describe('PublicMeetingController.getPublicPastMeetingById can_review_summary', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    meetingSvc.getPastMeetingById.mockResolvedValue(buildPastMeeting({ meeting_and_occurrence_id: 'occ-key' } as Partial<PastMeeting>));
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([]);
    checkPastMeetingAccessMock.mockResolvedValue(true);
  });

  it('lets a host who is not an organizer review the summary, checking the occurrence key with the user token', async () => {
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, resources: any[]) =>
      resources.map((resource) => ({ ...resource, organizer: false, can_review_summary: true }))
    );
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const { meeting } = res.json.mock.calls[0][0];
    expect(meeting.can_review_summary).toBe(true);
    expect(meeting.organizer).toBe(false);
    expect(addPastMeetingSummaryAccessMock).toHaveBeenCalledWith(req, [expect.objectContaining({ id: 'occ-key' })]);
    expect(req.bearerToken).toBe('m2m-token');
  });

  it('does not expose the flag without full access', async () => {
    checkPastMeetingAccessMock.mockResolvedValue(false);
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, resources: any[]) =>
      resources.map((resource) => ({ ...resource, organizer: false, can_review_summary: true }))
    );
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(res.json.mock.calls[0][0].meeting.can_review_summary).toBeUndefined();
  });

  it('fails closed, and still restores the M2M token, when the access check throws', async () => {
    addPastMeetingSummaryAccessMock.mockRejectedValue(new Error('access-check unavailable'));
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const { meeting } = res.json.mock.calls[0][0];
    expect(meeting.can_review_summary).toBe(false);
    expect(meeting.organizer).toBe(false);
    expect(req.bearerToken).toBe('m2m-token');
  });

  it('never runs the check or sets the flag for an anonymous caller', async () => {
    const { req, res, next } = buildReqRes(false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(addPastMeetingSummaryAccessMock).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].meeting.can_review_summary).toBeUndefined();
  });
});

describe('PublicMeetingController.getMeetingById organizer privacy (LFXV2-2802)', () => {
  let controller: PublicMeetingController;

  const createdBy = { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' };
  const owner = { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' };

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    getEffectiveUsernameMock.mockReturnValue('user');
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ organizers: ['meeting-organizer'], created_by: createdBy, owner } as Partial<Meeting>));
    meetingSvc.getMeetingRegistrants.mockResolvedValue([]);
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    checkSingleAccessMock.mockResolvedValue(false);
  });

  it('strips organizer identity fields for an anonymous caller without querying the index', async () => {
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.organizers).toBeUndefined();
    expect(payload.meeting.created_by).toBeUndefined();
    expect(payload.meeting.owner).toBeUndefined();
    expect(meetingSvc.resolveCreatedByForMeetings).not.toHaveBeenCalled();
  });

  it('keeps created_by and owner for an authenticated caller', async () => {
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.organizers).toEqual(['meeting-organizer']);
    expect(payload.meeting.created_by).toEqual(createdBy);
    expect(payload.meeting.owner).toEqual(owner);
  });

  // GH-1731: registrant counts removed from this hot path — the roster read here existed only to
  // derive two integers with no remaining consumer.
  it('issues zero registrant-roster queries and carries no registrant count fields on the response', async () => {
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrants).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.meeting.individual_registrants_count).toBeUndefined();
    expect(payload.meeting.committee_members_count).toBeUndefined();
  });
});

describe('PublicMeetingController.getPublicPastMeetingById organizer privacy (LFXV2-2802)', () => {
  let controller: PublicMeetingController;

  const createdBy = { name: 'Ada Lovelace', username: 'alovelace', email: 'ada@example.com' };
  const owner = { name: 'Grace Hopper', username: 'ghopper', email: 'grace@example.com' };

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    meetingSvc.getPastMeetingById.mockResolvedValue(
      buildPastMeeting({ organizers: ['meeting-organizer'], created_by: createdBy, owner } as Partial<PastMeeting>)
    );
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, resources: any[]) =>
      resources.map((resource) => ({ ...resource, organizer: false, can_review_summary: false }))
    );
    checkSingleAccessMock.mockResolvedValue(false);
    checkPastMeetingAccessMock.mockResolvedValue(false);
  });

  it('projects an anonymous full-access response through the anonymous allowlist (lfx-self-serve-ops#51)', async () => {
    checkPastMeetingAccessMock.mockResolvedValue(true);
    meetingSvc.getPastMeetingById.mockResolvedValue(
      buildPastMeeting({
        organizers: ['meeting-organizer'],
        created_by: createdBy,
        owner,
        meeting_and_occurrence_id: 'meeting-orig-1111-occurrence-1',
        start_time: '2026-01-01T10:00:00Z',
        scheduled_start_time: '2026-01-01T10:00:00Z',
        scheduled_end_time: '2026-01-01T11:00:00Z',
        show_meeting_attendees: true,
        recording_enabled: true,
        transcript_enabled: false,
        youtube_upload_enabled: false,
        ai_summary_enabled: true,
        title: 'Public sync',
        description: 'Agenda',
        password: 'pass-123',
        zoom_config: { ai_companion_enabled: true },
        future_identity_field: 'leak',
      } as Partial<PastMeeting>)
    );
    const { req, res, next } = buildReqRes(false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(true);
    expect(payload.meeting.organizers).toBeUndefined();
    expect(payload.meeting.created_by).toBeUndefined();
    expect(payload.meeting.owner).toBeUndefined();
    expect(payload.meeting.platform_meeting_id).toBeUndefined();
    expect(payload.meeting.sessions).toBeUndefined();
    expect(payload.meeting.zoom_config).toBeUndefined();
    expect(payload.meeting.host_key).toBeUndefined();
    expect(payload.meeting.future_identity_field).toBeUndefined();
    expect(Object.keys(payload.meeting).every((key) => (PUBLIC_ANONYMOUS_PAST_MEETING_KEYS as readonly string[]).includes(key))).toBe(true);
    expect(payload.meeting).toMatchObject({
      id: MEETING_ID,
      meeting_id: 'meeting-orig-1111',
      meeting_and_occurrence_id: 'meeting-orig-1111-occurrence-1',
      project_uid: PROJECT_UID,
      committees: [],
      title: 'Public sync',
      description: 'Agenda',
      password: 'pass-123',
      visibility: MeetingVisibility.PUBLIC,
      restricted: false,
      start_time: '2026-01-01T10:00:00Z',
      scheduled_start_time: '2026-01-01T10:00:00Z',
      scheduled_end_time: '2026-01-01T11:00:00Z',
      duration: 60,
      show_meeting_attendees: true,
      recording_enabled: true,
      transcript_enabled: false,
      youtube_upload_enabled: false,
      ai_summary_enabled: true,
      organizer: false,
    });
    expect(meetingSvc.resolveCreatedByForMeetings).not.toHaveBeenCalled();
  });

  it('strips organizer identity fields after an optional-auth refresh failure, even with full access', async () => {
    checkPastMeetingAccessMock.mockResolvedValue(true);
    const { req, res, next } = buildReqRes(true, /* hasUserToken */ false);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(true);
    expect(payload.meeting.organizers).toBeUndefined();
    expect(payload.meeting.created_by).toBeUndefined();
    expect(payload.meeting.owner).toBeUndefined();
    expect(Object.keys(payload.meeting).every((key) => (PUBLIC_ANONYMOUS_PAST_MEETING_KEYS as readonly string[]).includes(key))).toBe(true);
    expect(meetingSvc.resolveCreatedByForMeetings).not.toHaveBeenCalled();
  });

  it('keeps organizer identity fields for an authenticated full-access response', async () => {
    checkPastMeetingAccessMock.mockResolvedValue(true);
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.full_access).toBe(true);
    expect(payload.meeting.organizers).toEqual(['meeting-organizer']);
    expect(payload.meeting.created_by).toEqual(createdBy);
    expect(payload.meeting.owner).toEqual(owner);
  });

  it('includes authenticated creator and owner fields in the non-full-access projection', async () => {
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    // checkPastMeetingAccess is mocked to undefined => the reduced non-full-access projection.
    expect(payload.full_access).toBeFalsy();
    expect(payload.meeting.platform_meeting_id).toBeUndefined();
    // The reduced projection is an allowlist and does not include usernames.
    expect(payload.meeting.organizers).toBeUndefined();
    expect(payload.meeting.created_by).toEqual(createdBy);
    expect(payload.meeting.owner).toEqual(owner);
  });
});

describe('PublicMeetingController.getPublicPastMeetingById participant counts (#2827)', () => {
  let controller: PublicMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    meetingSvc.getPastMeetingById.mockResolvedValue(buildPastMeeting({ meeting_and_occurrence_id: 'occ-key' } as Partial<PastMeeting>));
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, resources: any[]) =>
      resources.map((resource) => ({ ...resource, organizer: false, can_review_summary: false }))
    );
    checkPastMeetingAccessMock.mockResolvedValue(true);
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([
      { uid: 'p1', is_invited: true, is_attended: true },
      { uid: 'p2', is_invited: true, is_attended: false },
      { uid: 'p3', is_invited: false, is_attended: true },
    ]);
  });

  // The participants endpoint hides the rows from a viewer who is not on them, so the join
  // page's attendance stats come from these counts.
  it('counts the participants for a full-access viewer who is not an organizer', async () => {
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getPastMeetingParticipants).toHaveBeenCalledWith(req, 'occ-key', true);
    const { meeting } = res.json.mock.calls[0][0];
    expect(meeting.participant_count).toBe(3);
    expect(meeting.attended_count).toBe(2);
    expect(meeting.individual_registrants_count).toBe(2);
  });

  // The ended-meeting drawer and join page read organizers' counts from here too, so neither loads the list (#6978).
  it('counts the participants and lists the hosts for organizers', async () => {
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, resources: any[]) =>
      resources.map((resource) => ({ ...resource, organizer: true, can_review_summary: true }))
    );
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([
      { uid: 'p1', is_invited: true, is_attended: true, host: true, first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host@acme.example' },
      { uid: 'p2', is_invited: true, is_attended: false },
    ]);
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const { meeting } = res.json.mock.calls[0][0];
    expect(meeting.participant_count).toBe(2);
    expect(meeting.attended_count).toBe(1);
    expect(meeting.roster_hosts).toEqual([
      { first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host@acme.example', avatar_url: undefined, host: true },
    ]);
    expect(meetingSvc.isPastMeetingParticipantViewer).not.toHaveBeenCalled();
  });

  it('lists the hosts only for a non-organizer who appears on the participants', async () => {
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([{ uid: 'p1', is_invited: true, is_attended: true, host: true, username: 'host-one' }]);
    // A fresh past meeting per request, so the first response's hosts cannot carry into the second.
    meetingSvc.getPastMeetingById.mockImplementation(async () => buildPastMeeting({ meeting_and_occurrence_id: 'occ-key' } as Partial<PastMeeting>));

    meetingSvc.isPastMeetingParticipantViewer.mockResolvedValue(true);
    const onList = buildReqRes(true);
    await controller.getPublicPastMeetingById(onList.req, onList.res, onList.next);
    expect(meetingSvc.isPastMeetingParticipantViewer).toHaveBeenCalledWith(onList.req, expect.any(Array));
    expect(onList.res.json.mock.calls[0][0].meeting.roster_hosts).toEqual([expect.objectContaining({ username: 'host-one', host: true })]);

    meetingSvc.isPastMeetingParticipantViewer.mockResolvedValue(false);
    const offList = buildReqRes(true);
    await controller.getPublicPastMeetingById(offList.req, offList.res, offList.next);
    const hidden = offList.res.json.mock.calls[0][0].meeting;
    expect(hidden.participant_count).toBe(1);
    expect(hidden.roster_hosts).toBeUndefined();
  });

  it('skips the count without full access', async () => {
    checkPastMeetingAccessMock.mockResolvedValue(false);
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].meeting.participant_count).toBeUndefined();
  });

  it('still serves the past meeting when the count fails', async () => {
    meetingSvc.getPastMeetingParticipants.mockRejectedValue(new Error('query-service down'));
    const { req, res, next } = buildReqRes(true);

    await controller.getPublicPastMeetingById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].full_access).toBe(true);
    expect(res.json.mock.calls[0][0].meeting.participant_count).toBeUndefined();
  });
});

// The meetings-list drawer has the counts from its row and asks for the hosts alone, so no full participant walk runs (#6979).
describe('PublicMeetingController.getPublicPastMeetingById include=hosts (#6979)', () => {
  const host = { first_name: 'Host', last_name: 'One', username: 'host-one', email: 'host@acme.example', avatar_url: undefined, host: true };
  let controller: PublicMeetingController;

  const asOrganizer = (organizer: boolean) =>
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, resources: any[]) =>
      resources.map((resource) => ({ ...resource, organizer, can_review_summary: organizer }))
    );

  const requestHosts = async (include = 'hosts', authenticated = true) => {
    const { req, res, next } = buildReqRes(authenticated);
    req.query.include = include;
    await controller.getPublicPastMeetingById(req, res, next);
    expect(next).not.toHaveBeenCalled();
    return { req, meeting: res.json.mock.calls[0][0].meeting };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    projectSvc.getProjectById.mockResolvedValue(buildProject({ parent_uid: '' }));
    meetingSvc.getPastMeetingById.mockImplementation(async () => buildPastMeeting({ meeting_and_occurrence_id: 'occ-key' } as Partial<PastMeeting>));
    asOrganizer(false);
    checkPastMeetingAccessMock.mockResolvedValue(true);
    meetingSvc.getPastMeetingHosts.mockResolvedValue([host]);
    meetingSvc.isCallerPastMeetingParticipant.mockResolvedValue(false);
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([{ uid: 'p1', is_invited: true, is_attended: true, host: true, username: 'host-one' }]);
  });

  it('gives an organizer the hosts without a lookup, the full walk or the counts', async () => {
    asOrganizer(true);

    const { req, meeting } = await requestHosts();

    expect(meetingSvc.getPastMeetingHosts).toHaveBeenCalledWith(req, 'occ-key', 'm2m-token');
    expect(meetingSvc.isCallerPastMeetingParticipant).not.toHaveBeenCalled();
    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(meeting.roster_hosts).toEqual([host]);
    expect(meeting).not.toHaveProperty('participant_count');
    expect(meeting).not.toHaveProperty('attended_count');
    expect(meeting).not.toHaveProperty('individual_registrants_count');
  });

  it('gives an invitee on the participant rows the hosts, found by one lookup', async () => {
    meetingSvc.isCallerPastMeetingParticipant.mockResolvedValue(true);

    const { req, meeting } = await requestHosts();

    // Both reads carry the M2M token themselves rather than relying on req.bearerToken.
    expect(meetingSvc.isCallerPastMeetingParticipant).toHaveBeenCalledWith(req, 'occ-key', 'm2m-token');
    expect(meetingSvc.getPastMeetingHosts).toHaveBeenCalledWith(req, 'occ-key', 'm2m-token');
    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(meeting.roster_hosts).toEqual([host]);
    expect(meeting).not.toHaveProperty('participant_count');
  });

  it('withholds the hosts from a full-access viewer who is not on the rows, without reading them', async () => {
    const { meeting } = await requestHosts();

    expect(meetingSvc.getPastMeetingHosts).not.toHaveBeenCalled();
    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(meeting.roster_hosts).toBeUndefined();
  });

  it('reads nothing for an anonymous caller', async () => {
    const { meeting } = await requestHosts('hosts', false);

    expect(meetingSvc.isCallerPastMeetingParticipant).not.toHaveBeenCalled();
    expect(meetingSvc.getPastMeetingHosts).not.toHaveBeenCalled();
    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(meeting.roster_hosts).toBeUndefined();
  });

  it('still serves the past meeting, without hosts, when the host read fails', async () => {
    asOrganizer(true);
    meetingSvc.getPastMeetingHosts.mockRejectedValue(new Error('query-service down'));

    const { meeting } = await requestHosts();

    expect(meeting.roster_hosts).toBeUndefined();
    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
  });

  it('ignores an unknown include value and keeps the full read, but honours hosts in a list', async () => {
    asOrganizer(true);

    const unknown = await requestHosts('everything');
    expect(meetingSvc.getPastMeetingParticipants).toHaveBeenCalledTimes(1);
    expect(meetingSvc.getPastMeetingHosts).not.toHaveBeenCalled();
    expect(unknown.meeting.participant_count).toBe(1);

    const listed = await requestHosts('everything,hosts');
    expect(meetingSvc.getPastMeetingHosts).toHaveBeenCalledTimes(1);
    expect(meetingSvc.getPastMeetingParticipants).toHaveBeenCalledTimes(1);
    expect(listed.meeting).not.toHaveProperty('participant_count');
  });
});

describe('PublicMeetingController.getMeetingOccurrences', () => {
  let controller: PublicMeetingController;

  const T1 = Date.UTC(2026, 6, 16, 9, 30);
  const T2 = Date.UTC(2026, 6, 30, 9, 30);

  const pastSummaries = [
    {
      meeting_and_occurrence_id: `${MEETING_ID}-${T1}`,
      scheduled_start_time: new Date(T1).toISOString(),
      scheduled_end_time: new Date(T1 + 30 * 60000).toISOString(),
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
  });

  it('returns past summaries plus a minimal projection of live occurrences without leaking sensitive fields', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(pastSummaries);
    meetingSvc.getMeetingById.mockResolvedValue(
      buildMeeting({
        password: 'secret',
        cancelled_occurrences: ['1784323800'],
        occurrences: [
          {
            occurrence_id: String(Math.floor(T2 / 1000)),
            start_time: new Date(T2).toISOString(),
            duration: 30,
            status: 'available',
            title: 'should not leak',
            description: 'should not leak',
            registrant_count: 12,
          },
        ],
      } as Partial<Meeting>)
    );
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingOccurrences(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const payload = res.json.mock.calls[0][0];
    expect(payload.past).toEqual(pastSummaries);
    expect(payload.cancelled_occurrences).toEqual(['1784323800']);
    expect(payload.future).toHaveLength(1);
    // Minimal projection only — timestamps and status, no titles/descriptions/counts
    expect(Object.keys(payload.future[0]).sort()).toEqual(['duration', 'occurrence_id', 'start_time', 'status']);
    expect(JSON.stringify(payload)).not.toContain('secret');
    expect(JSON.stringify(payload)).not.toContain('should not leak');
  });

  it('fails closed when the live series fetch fails (visibility cannot be verified)', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(pastSummaries);
    meetingSvc.getMeetingById.mockRejectedValue(new Error('itx 404'));
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingOccurrences(req, res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].statusCode).toBe(403);
    expect(meetingSvc.getPastOccurrencesForMeeting).not.toHaveBeenCalled();
  });

  it('denies an anonymous caller for a private meeting without a password', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE } as Partial<Meeting>));
    validatePasswordMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes(false);

    await controller.getMeetingOccurrences(req, res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].statusCode).toBe(403);
    expect(meetingSvc.getPastOccurrencesForMeeting).not.toHaveBeenCalled();
  });

  it('allows a private meeting with a valid password', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(pastSummaries);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE, password: 'pw' } as Partial<Meeting>));
    validatePasswordMock.mockReturnValue(true);
    const { req, res, next } = buildReqRes(false);
    req.headers['x-meeting-password'] = 'pw';

    await controller.getMeetingOccurrences(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].past).toEqual(pastSummaries);
  });

  it('allows an authenticated registrant on a restricted meeting via the M2M email check', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(pastSummaries);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ restricted: true } as Partial<Meeting>));
    validatePasswordMock.mockReturnValue(false);
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([{ email: 'user@example.com' }]);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingOccurrences(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByEmail).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com', 'm2m-token');
    expect(res.json.mock.calls[0][0].past).toEqual(pastSummaries);
  });

  it('allows an alias-row registrant on a restricted meeting via the verified-email check', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(pastSummaries);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ restricted: true } as Partial<Meeting>));
    validatePasswordMock.mockReturnValue(false);
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValueOnce({ registrants: [{ email: 'alias@example.com' }], lookupFailed: false });
    isImpersonatingMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingOccurrences(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].past).toEqual(pastSummaries);
  });

  it('skips the verified-email check while impersonating', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ restricted: true } as Partial<Meeting>));
    validatePasswordMock.mockReturnValue(false);
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    isImpersonatingMock.mockReturnValue(true);
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingOccurrences(req, res, next);

    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0].statusCode).toBe(403);
    isImpersonatingMock.mockReturnValue(false);
  });

  it('allows an authenticated organizer on a private meeting and restores the M2M token', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue(pastSummaries);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE } as Partial<Meeting>));
    validatePasswordMock.mockReturnValue(false);
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    addAccessToResourceMock.mockImplementation(async (_req: any, resource: any) => ({ ...resource, organizer: true }));
    const { req, res, next } = buildReqRes(true);

    await controller.getMeetingOccurrences(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].past).toEqual(pastSummaries);
    expect(req.bearerToken).toBe('m2m-token');
  });

  it('runs with an M2M token (public endpoint, no user session required)', async () => {
    meetingSvc.getPastOccurrencesForMeeting.mockResolvedValue([]);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    const { req, res } = buildReqRes(false);
    const next = vi.fn();

    await controller.getMeetingOccurrences(req, res, next);

    expect(generateM2MTokenMock).toHaveBeenCalledTimes(1);
    expect(req.bearerToken).toBe('m2m-token');
  });
});

/**
 * The route requires a session and registers the caller through the meeting service's `self`
 * endpoint, so identity comes off the JWT — but the request body still supplies every descriptive
 * field, and the caller controls all of it.
 */
describe('PublicMeetingController.registerForPublicMeeting', () => {
  let controller: PublicMeetingController;

  function buildRegisterReq(authenticated: boolean, body: Record<string, any> = {}, hasUserToken = true) {
    const req = {
      body: { meeting_id: MEETING_ID, first_name: 'Alice', last_name: 'Liddell', ...body },
      headers: {},
      bearerToken: hasUserToken ? 'user-token' : undefined,
      oidc: { isAuthenticated: () => authenticated },
      path: '/public/api/meetings/register',
      log: {},
    } as any;
    const res = { json: vi.fn(), status: vi.fn().mockReturnThis() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting());
    meetingSvc.addMeetingRegistrantSelf.mockResolvedValue({ uid: 'reg-1' });
  });

  it('calls addMeetingRegistrantSelf with user token and returns 201', async () => {
    const { req, res, next } = buildRegisterReq(true);

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.addMeetingRegistrantSelf).toHaveBeenCalledWith(
      req,
      MEETING_ID,
      expect.objectContaining({ meeting_id: MEETING_ID, first_name: 'Alice', last_name: 'Liddell', host: false })
    );
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({ uid: 'reg-1' });
  });

  it("answers with the registrant's own row and drops the audit fields upstream attached", async () => {
    meetingSvc.addMeetingRegistrantSelf.mockResolvedValue({
      uid: 'reg-1',
      meeting_id: MEETING_ID,
      email: 'alice@acme-motors.example',
      first_name: 'Alice',
      last_name: 'Liddell',
      host: false,
      avatar_url: 'https://avatars.example/alice.png',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      // Upstream attaches these as nested user objects, not identifier strings. This route is the one
      // registrant write an anonymous-by-default surface serves, so a roster editor's name, address
      // and username must not ride the response back out.
      created_by: { username: 'roster-admin', email: 'admin@acme-motors.example', name: 'Roster Admin' },
      updated_by: { username: 'roster-admin', email: 'admin@acme-motors.example', name: 'Roster Admin' },
    });
    const { req, res, next } = buildRegisterReq(true);

    await controller.registerForPublicMeeting(req, res, next);

    expect(res.json).toHaveBeenCalledWith({
      uid: 'reg-1',
      meeting_id: MEETING_ID,
      email: 'alice@acme-motors.example',
      first_name: 'Alice',
      last_name: 'Liddell',
      host: false,
      avatar_url: 'https://avatars.example/alice.png',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
  });

  /*
   * The allowlist is the whole defence on this route, and it is one line to widen. This asserts the
   * consequence rather than the list: nothing upstream attaches about *other* people, and nothing the
   * registrant is not entitled to assert about themselves, comes back out of the write — so adding any
   * of these keys to `PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS` fails here instead of shipping. The
   * caller is authenticated (the handler rejects anonymous requests by name, covered separately); what
   * is being withheld is roster context about a person, not access to the endpoint.
   */
  it('never lets a roster field back out of a self-registration, whatever upstream attached', async () => {
    const leakable = {
      username: 'alice.liddell',
      committee_uid: 'committee-9',
      committee_name: 'Technical Steering',
      type: 'committee',
      invite_accepted: true,
      attended: true,
      org_is_member: true,
      org_is_project_member: true,
      created_by: { username: 'roster-admin', email: 'admin@acme-motors.example', name: 'Roster Admin' },
      updated_by: { username: 'roster-admin', email: 'admin@acme-motors.example', name: 'Roster Admin' },
      rsvp: { status: 'yes' },
    };
    meetingSvc.addMeetingRegistrantSelf.mockResolvedValue({ uid: 'reg-1', meeting_id: MEETING_ID, ...leakable });
    const { req, res, next } = buildRegisterReq(true);

    await controller.registerForPublicMeeting(req, res, next);

    const body = res.json.mock.calls[0][0] as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['meeting_id', 'uid']);
    for (const key of Object.keys(leakable)) {
      expect(body).not.toHaveProperty(key);
    }
  });

  it('omits a field the write response never carried rather than stating it as undefined', async () => {
    meetingSvc.addMeetingRegistrantSelf.mockResolvedValue({ uid: 'reg-1', job_title: null });
    const { req, res, next } = buildRegisterReq(true);

    await controller.registerForPublicMeeting(req, res, next);

    // `null` is a value upstream stated; a missing key means the write response didn't say.
    const payload = res.json.mock.calls[0][0];
    expect(payload).toEqual({ uid: 'reg-1', job_title: null });
    expect('org_name' in payload).toBe(false);
  });

  it('fetches meeting with M2M token then restores user token for self-register', async () => {
    const { req, res, next } = buildRegisterReq(true);
    let tokenAtMeetingFetch: string | undefined;
    let tokenAtSelfRegister: string | undefined;
    meetingSvc.getMeetingById.mockImplementation((r: any) => {
      tokenAtMeetingFetch = r.bearerToken;
      return Promise.resolve(buildMeeting());
    });
    meetingSvc.addMeetingRegistrantSelf.mockImplementation((r: any) => {
      tokenAtSelfRegister = r.bearerToken;
      return Promise.resolve({ uid: 'reg-1' });
    });

    await controller.registerForPublicMeeting(req, res, next);

    expect(tokenAtMeetingFetch).toBe('m2m-token');
    expect(tokenAtSelfRegister).toBe('user-token');
  });

  it('unauthenticated request returns 401 without calling the service', async () => {
    const { req, res, next } = buildRegisterReq(false);

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
  });

  // Order matters, not just the outcome: the body checks below name the exact fields, their labels and
  // the cap, and an anonymous caller has no business being told any of it. A request that is both
  // unauthenticated and malformed has to come back as the authentication failure.
  it.each([
    ['over-length', { meeting_id: 'm'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH + 1) }],
    ['missing a required name', { first_name: '' }],
  ])('answers an unauthenticated request with %s as 401 rather than describing the body', async (_label, overrides) => {
    const { req, res, next } = buildRegisterReq(false, overrides);

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(AuthenticationError);
  });

  it('missing first_name returns validation error without calling the service', async () => {
    const { req, res, next } = buildRegisterReq(true, { first_name: '' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
  });

  it('non-public meeting returns authorization error', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ visibility: MeetingVisibility.PRIVATE }));
    const { req, res, next } = buildRegisterReq(true);

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
  });

  it('restricted meeting returns authorization error', async () => {
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ restricted: true }));
    const { req, res, next } = buildRegisterReq(true);

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
  });

  it('missing meeting_id returns validation error', async () => {
    const { req, res, next } = buildRegisterReq(true, { meeting_id: '' });
    validateUidParameterMock.mockImplementationOnce((_uid, _req, nextFn) => {
      nextFn(new Error('Meeting ID is required'));
      return false;
    });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
  });

  it('restores user token when getMeetingById throws', async () => {
    const { req, res, next } = buildRegisterReq(true);
    meetingSvc.getMeetingById.mockRejectedValue(new Error('upstream error'));

    await controller.registerForPublicMeeting(req, res, next);

    expect(req.bearerToken).toBe('user-token');
    expect(next).toHaveBeenCalledTimes(1);
  });

  // `host` grants "access to host key for the meeting" upstream, and `committee_uid` claims committee
  // membership. Neither is the caller's to assert about themselves, so `toSelfRegistration` drops both
  // before the body reaches the meeting service.
  it('does not let a caller grant itself host access or claim a committee', async () => {
    const { req, res, next } = buildRegisterReq(true, { host: true, committee_uid: 'committee-1' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const forwarded = meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2];
    expect(forwarded.host).toBe(false);
    expect(forwarded).not.toHaveProperty('committee_uid');
  });

  it('drops any other field the caller invents', async () => {
    const { req, res, next } = buildRegisterReq(true, { username: 'someone-else', uid: 'reg-hijack', type: 'committee' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const forwarded = meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2];
    for (const key of ['username', 'uid', 'type']) {
      expect(forwarded).not.toHaveProperty(key);
    }
  });

  // The route mounts the handler with no express-validator, so a non-string is what actually gets to
  // choose whether it clears the required-field gate. Narrowing to a string is the only thing that
  // stops an object or array being forwarded upstream.
  it.each([[{ nested: 'x' }], [['Alice']], [42], [null]])('rejects a non-string first_name (%j) instead of forwarding it', async (firstName) => {
    const { req, res, next } = buildRegisterReq(true, { first_name: firstName });

    await controller.registerForPublicMeeting(req, res, next);

    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('does not throw on a missing body', async () => {
    const { req, res, next } = buildRegisterReq(true);
    req.body = undefined;

    await controller.registerForPublicMeeting(req, res, next);

    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  // Query-service tag matching is case-sensitive and every read path lowercases, so a mixed-case
  // registration would be indexed under a tag no later invited-status lookup matches.
  it('lowercases and trims the fields it forwards', async () => {
    const { req, res, next } = buildRegisterReq(true, { email: '  A@Example.COM ', first_name: ' Alice ', org_name: ' Acme ' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2]).toMatchObject({ email: 'a@example.com', first_name: 'Alice', org_name: 'Acme' });
  });

  it.each(['first_name', 'last_name', 'job_title', 'org_name'])('caps %s so nothing unbounded reaches upstream', async (field) => {
    const { req, res, next } = buildRegisterReq(true, { [field]: 'x'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH * 2) });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2][field]).toHaveLength(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH);
  });

  // The three identifiers are rejected rather than capped: truncating one would turn an unusable value
  // into a different, valid-looking one — a lookup against the wrong meeting, an invite to the wrong
  // address, or a registration scoped to the wrong occurrence.
  //
  // Both the field array and the top-level message are asserted. The array alone isn't enough: the
  // modal shows the top-level message — serialized as the body's `error` key — and discards
  // `errors[]`, so a generic message there would leave the registrant with nothing to act on, which is
  // exactly what the old "Registration data validation failed" path did.
  it.each([
    ['email', 'Email address', { email: `${'x'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH)}@example.com` }],
    ['meeting_id', 'Meeting ID', { meeting_id: 'm'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH + 1) }],
    ['occurrence_id', 'Occurrence ID', { occurrence_id: '1'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH + 1) }],
  ])('rejects an over-length %s by name rather than truncating it', async (field, label, overrides) => {
    const { req, res, next } = buildRegisterReq(true, overrides);

    await controller.registerForPublicMeeting(req, res, next);

    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);

    const error = next.mock.calls[0][0] as ServiceValidationError;

    // `errors[]` keeps the wire key; the message a person reads gets the label.
    expect(error.validationErrors).toEqual([expect.objectContaining({ field, message: expect.stringContaining(`${PUBLIC_REGISTRATION_FIELD_MAX_LENGTH}`) })]);
    expect(error.message).toBe(`${label} must be ${PUBLIC_REGISTRATION_FIELD_MAX_LENGTH} characters or fewer.`);
  });

  // Two at once, because the join is what a single-field case can't catch: an `and`-joined message has
  // to still read as one sentence, and both fields have to survive into `errors[]`.
  it('names every over-length identifier in one message', async () => {
    const { req, res, next } = buildRegisterReq(true, {
      meeting_id: 'm'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH + 1),
      email: `${'x'.repeat(PUBLIC_REGISTRATION_FIELD_MAX_LENGTH)}@example.com`,
    });

    await controller.registerForPublicMeeting(req, res, next);

    const error = next.mock.calls[0][0] as ServiceValidationError;

    expect(error.validationErrors.map((entry) => entry.field)).toEqual(['meeting_id', 'email']);
    expect(error.message).toBe(`Meeting ID and Email address must be ${PUBLIC_REGISTRATION_FIELD_MAX_LENGTH} characters or fewer.`);
  });

  // The required-field path had the same defect the length path was fixed for: its top-level message
  // was a generic "Registration data validation failed", so the registrant saw nothing actionable.
  //
  // Only the name fields are covered because they are the only ones this route requires:
  // `meeting_id` is rejected earlier by `validateMeetingId`, and `email` never reaches upstream —
  // `/registrants/self` takes identity off the caller's JWT.
  it.each([
    ['first_name', { first_name: '  ' }, 'First name is required.'],
    ['last_name', { last_name: '' }, 'Last name is required.'],
  ])('names a missing %s in the message the registrant sees', async (field, overrides, expected) => {
    const { req, res, next } = buildRegisterReq(true, overrides);

    await controller.registerForPublicMeeting(req, res, next);

    expect(meetingSvc.addMeetingRegistrantSelf).not.toHaveBeenCalled();

    const error = next.mock.calls[0][0] as ServiceValidationError;

    expect(error.validationErrors.map((entry) => entry.field)).toEqual([field]);
    expect(error.message).toBe(expected);
  });

  // The plural join, on the path a registrant is most likely to hit: an empty form.
  it('names both missing names in one sentence', async () => {
    const { req, res, next } = buildRegisterReq(true, { first_name: '', last_name: '' });

    await controller.registerForPublicMeeting(req, res, next);

    const error = next.mock.calls[0][0] as ServiceValidationError;

    expect(error.validationErrors.map((entry) => entry.field)).toEqual(['first_name', 'last_name']);
    expect(error.message).toBe('First name and Last name are required.');
  });

  // Which occurrences the registration covers is part of what a registrant states about their own
  // attendance. No in-app caller sends it yet, so only this test keeps it from falling out again.
  it('still forwards a single-occurrence scope', async () => {
    const { req, res, next } = buildRegisterReq(true, { occurrence_id: '1666848600' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2].occurrence_id).toBe('1666848600');
  });

  // The address is narrowed here even though upstream reads the real one off the caller's JWT: the
  // over-length guard measures this value and the shared request type requires it, so a padded,
  // differently-cased submission must still normalise rather than reach the guard as typed.
  it('trims and lowercases the submitted email', async () => {
    const { req, res, next } = buildRegisterReq(true, { email: '  A@Example.COM  ' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2].email).toBe('a@example.com');
  });

  // Identity belongs to the `self` endpoint, which takes it off the caller's token. Forwarding a
  // username would be this handler asserting an identity on the registrant's behalf — the exact
  // thing that endpoint exists to prevent — and `addMeetingRegistrantSelf` drops it regardless.
  it('never forwards a username, whoever the session belongs to', async () => {
    getEffectiveUsernameMock.mockReturnValue('auth0|realuser');
    getEffectiveEmailMock.mockReturnValue('a@example.com');
    const { req, res, next } = buildRegisterReq(true, { email: 'a@example.com', username: 'someone-else' });

    await controller.registerForPublicMeeting(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.addMeetingRegistrantSelf.mock.calls[0][2]).not.toHaveProperty('username');
  });
});

describe('PublicMeetingController.postMeetingJoinUrl restricted registrant match (PCC-1570)', () => {
  const PRIMARY = 'user@acme-motors.example';
  const ALIAS = 'user+meetings@example.com';
  let controller: PublicMeetingController;

  function buildJoinReq(body: Record<string, unknown> = {}) {
    const { req, res, next } = buildReqRes(true);
    req.body = body;
    req.headers = { 'x-meeting-password': 'pw' };
    return { req, res, next };
  }

  function expectNotRegistered(next: ReturnType<typeof vi.fn>) {
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({ code: 'NOT_REGISTERED_FOR_MEETING' });
    expect(meetingSvc.getMeetingJoinUrl).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    validatePasswordMock.mockReturnValue(true);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ restricted: true, password: 'pw' } as Partial<Meeting>));
    meetingSvc.getMeetingJoinUrl.mockResolvedValue({ link: 'https://zoom.example/j/1' });
    meetingSvc.getMeetingRegistrantsByUsername.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([]);
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValue({ registrants: [{ uid: 'reg-1', email: ALIAS }], lookupFailed: false });
    getEffectiveEmailMock.mockReturnValue(PRIMARY);
    getEffectiveUsernameMock.mockReturnValue(null);
    isImpersonatingMock.mockReturnValue(false);
  });

  it("joins with the registrant's alias when only another verified email matches", async () => {
    const { req, res, next } = buildJoinReq({ email: PRIMARY });

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByEmail).toHaveBeenCalledWith(req, MEETING_ID, PRIMARY);
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).toHaveBeenCalledWith(req, MEETING_ID, PRIMARY);
    expect(meetingSvc.getMeetingJoinUrl).toHaveBeenCalledWith(req, MEETING_ID, ALIAS);
    expect(res.json).toHaveBeenCalledWith({ link: 'https://zoom.example/j/1' });
  });

  it('skips the verified-email lookup when the username matches', async () => {
    getEffectiveUsernameMock.mockReturnValue('someuser');
    meetingSvc.getMeetingRegistrantsByUsername.mockResolvedValue([{ uid: 'reg-1', email: PRIMARY }]);
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingJoinUrl).toHaveBeenCalledWith(req, MEETING_ID, PRIMARY);
  });

  it('skips the verified-email lookup when the email matches', async () => {
    meetingSvc.getMeetingRegistrantsByEmail.mockResolvedValue([{ uid: 'reg-1', email: PRIMARY }]);
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).not.toHaveBeenCalled();
  });

  it('skips the verified-email lookup while impersonating, since the operator joins as themselves', async () => {
    isImpersonatingMock.mockReturnValue(true);
    getRealEmailMock.mockReturnValue(PRIMARY);
    getRealUsernameMock.mockReturnValue(null);
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expectNotRegistered(next);
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).not.toHaveBeenCalled();
  });

  it('still refuses a user registered under none of their emails', async () => {
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValue({ registrants: [], lookupFailed: false });
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expectNotRegistered(next);
  });

  it('returns 503 instead of not-registered when an email source is down', async () => {
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValue({ registrants: [], lookupFailed: true });
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 503, code: 'SERVICE_ADVISORY' });
    expect(meetingSvc.getMeetingJoinUrl).not.toHaveBeenCalled();
  });

  it('passes a query-service failure through instead of reporting not-registered', async () => {
    const failure = new Error('query service down');
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockRejectedValue(failure);
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).toHaveBeenCalledWith(failure);
  });

  it('still requires an email or username before any lookup', async () => {
    getEffectiveEmailMock.mockReturnValue(null);
    const { req, res, next } = buildJoinReq();

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect((next.mock.calls[0][0] as Error).message).toBe('Validation failed for email');
    expect(meetingSvc.getMeetingRegistrantsByVerifiedEmails).not.toHaveBeenCalled();
  });

  it('does not join with a typed email that matches nobody', async () => {
    meetingSvc.getMeetingRegistrantsByVerifiedEmails.mockResolvedValue({ registrants: [], lookupFailed: false });
    const { req, res, next } = buildJoinReq({ email: 'someone-else@example.com' });

    await controller.postMeetingJoinUrl(req, res, next);

    expectNotRegistered(next);
  });
});

describe('PublicMeetingController.postMeetingJoinUrl identity while impersonating', () => {
  let controller: PublicMeetingController;

  function buildJoinReq(body: Record<string, any> = {}) {
    const req = {
      params: { id: MEETING_ID },
      body,
      query: {},
      headers: { 'x-meeting-password': 'meeting-pass' },
      bearerToken: 'user-token',
      oidc: { isAuthenticated: () => true },
      path: `/public/api/meetings/${MEETING_ID}/join-url`,
      log: {},
    } as any;
    const res = { json: vi.fn(), status: vi.fn().mockReturnThis() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    validateUidParameterMock.mockReturnValue(true);
    validatePasswordMock.mockReturnValue(true);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ password: 'meeting-pass' } as Partial<Meeting>));
    meetingSvc.getMeetingJoinUrl.mockResolvedValue({ link: 'https://zoom.example/j/1' });
    getEffectiveEmailMock.mockReturnValue('target@acme-motors.example');
    getEffectiveUsernameMock.mockReturnValue('targetuser');
    getRealEmailMock.mockReturnValue('operator@acme-motors.example');
    getRealUsernameMock.mockReturnValue('operatoruser');
  });

  it('joins with the email from the request body when not impersonating', async () => {
    isImpersonatingMock.mockReturnValue(false);
    const { req, res, next } = buildJoinReq({ email: 'guest@acme-motors.example' });

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingJoinUrl).toHaveBeenCalledWith(req, MEETING_ID, 'guest@acme-motors.example');
    expect(getRealEmailMock).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ link: 'https://zoom.example/j/1' });
  });

  it("joins with the impersonator's own email, ignoring the target email the client sends", async () => {
    isImpersonatingMock.mockReturnValue(true);
    const { req, res, next } = buildJoinReq({ email: 'target@acme-motors.example' });

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingJoinUrl).toHaveBeenCalledWith(req, MEETING_ID, 'operator@acme-motors.example');
    expect(getEffectiveEmailMock).not.toHaveBeenCalled();
    expect(getEffectiveUsernameMock).not.toHaveBeenCalled();
  });

  it("matches a restricted meeting's registrants by the impersonator's own username, not the target's", async () => {
    isImpersonatingMock.mockReturnValue(true);
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting({ password: 'meeting-pass', restricted: true } as Partial<Meeting>));
    meetingSvc.getMeetingRegistrantsByUsername.mockResolvedValue([{ uid: 'reg-1', email: 'operator-invite@acme-motors.example' }]);
    const { req, res, next } = buildJoinReq({ email: 'target@acme-motors.example' });

    await controller.postMeetingJoinUrl(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetingRegistrantsByUsername).toHaveBeenCalledWith(req, MEETING_ID, 'operatoruser');
    expect(meetingSvc.getMeetingJoinUrl).toHaveBeenCalledWith(req, MEETING_ID, 'operator-invite@acme-motors.example');
  });
});

describe('PublicMeetingController Confidential project disclosure (#7834)', () => {
  let controller: PublicMeetingController;

  const CONFIDENTIAL = 'Formation - Confidential';
  const endpoints = [
    { name: 'live', call: (c: PublicMeetingController, req: any, res: any, next: any) => c.getMeetingById(req, res, next) },
    { name: 'past', call: (c: PublicMeetingController, req: any, res: any, next: any) => c.getPublicPastMeetingById(req, res, next) },
  ];

  const projects = (project: Record<string, unknown>, parent: Record<string, unknown> = {}) => {
    projectSvc.getProjectById.mockImplementation(async (_req: any, uid: string) => (uid === 'parent' ? buildParentProject(parent) : buildProject(project)));
  };
  // Grants are per project, and the check must run as the caller, never as the application.
  const grants = (...uids: string[]) => {
    checkSingleAccessMock.mockImplementation(
      async (_req: any, check: any, options: any) => check.access === 'auditor_guard' && options?.bearerToken === 'user-token' && uids.includes(check.id)
    );
  };
  const projectAccessChecks = () => checkSingleAccessMock.mock.calls.filter(([, check]) => check.resource === 'project' && check.access === 'auditor_guard');

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PublicMeetingController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    getEffectiveEmailMock.mockReturnValue('user@example.com');
    getEffectiveUsernameMock.mockReturnValue('user');
    meetingSvc.getMeetingRegistrants.mockResolvedValue([]);
    meetingSvc.getMeetingHostKey.mockResolvedValue(null);
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([]);
    addInvitedStatusToMeetingMock.mockImplementation(async (_req: any, meeting: Meeting) => ({ ...meeting, invited: false }));
    checkPastMeetingAccessMock.mockResolvedValue(true);
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: any, meetings: any[]) => meetings);
    const named = () => ({ project_name: 'Proj', project_slug: 'proj', committees: [{ uid: 'committee-1', name: 'Proj TSC' }] });
    meetingSvc.getMeetingById.mockResolvedValue(buildMeeting(named() as Partial<Meeting>));
    meetingSvc.getPastMeetingById.mockResolvedValue(buildPastMeeting(named() as Partial<PastMeeting>));
    grants();
  });

  describe.each(endpoints)('$name meeting', ({ call }) => {
    const run = async (authenticated: boolean, hasUserToken = true) => {
      const { req, res, next } = buildReqRes(authenticated, hasUserToken);
      await call(controller, req, res, next);
      expect(next).not.toHaveBeenCalled();
      return res.json.mock.calls[0][0];
    };

    it.each([
      ['an anonymous visitor', false, true],
      ['a signed-in caller with no grant', true, true],
      ['a signed-in caller with no user token', true, false],
    ])('does not name a Confidential project to %s', async (_label, authenticated, hasUserToken) => {
      projects({ stage: CONFIDENTIAL });

      const payload = await run(authenticated, hasUserToken);

      expect(payload.project).toBeNull();
      expect(payload.meeting.project_name).toBeUndefined();
      expect(payload.meeting.project_slug).toBeUndefined();
      expect(payload.meeting.committees).toEqual([{ uid: 'committee-1' }]);
    });

    it('names a Confidential project to a caller with a grant on it', async () => {
      projects({ stage: CONFIDENTIAL });
      grants(PROJECT_UID);

      const payload = await run(true);

      expect(payload.project).toMatchObject({ name: 'Proj', slug: 'proj', logo_url: 'logo' });
      expect(payload.meeting.committees).toEqual([{ uid: 'committee-1', name: 'Proj TSC' }]);
    });

    it('drops a Confidential parent the caller has no grant on', async () => {
      projects({ stage: 'Active' }, { stage: CONFIDENTIAL });

      const payload = await run(true);

      expect(payload.project).toMatchObject({ name: 'Proj', parent: null });
    });

    it('keeps a Confidential parent for a caller with a grant on it', async () => {
      projects({ stage: 'Active' }, { stage: CONFIDENTIAL });
      grants('parent');

      const payload = await run(true);

      expect(payload.project.parent).toEqual({ uid: 'parent', name: 'Foundation', slug: 'foundation' });
    });

    it('leaves other stages unchanged, with no extra access check', async () => {
      projects({ stage: 'Active' }, { stage: 'Active' });

      const payload = await run(false);

      expect(payload.project).toMatchObject({ name: 'Proj', parent: { name: 'Foundation' } });
      expect(projectAccessChecks()).toHaveLength(0);
    });
  });
});
