// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The controller reaches an Angular package through its services, which needs the compiler outside an Angular build.
import '@angular/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const PAST_MEETING_UID = 'a0000000-0000-0000-0000-000000000001';

// Hoisted mocks — defined before any module is imported so vi.mock factories can reference them.
const {
  meetingSvc,
  reconciliationSvc,
  addAccessToResourceMock,
  addAccessToResourcesMock,
  addPastMeetingSummaryAccessMock,
  validateUidParameterMock,
  enrichAttendanceMock,
  getEffectiveEmailMock,
  attachArtifactsMock,
  attachAttendanceSummariesMock,
} = vi.hoisted(() => ({
  enrichAttendanceMock: vi.fn(),
  attachArtifactsMock: vi.fn(),
  attachAttendanceSummariesMock: vi.fn(),
  getEffectiveEmailMock: vi.fn<() => string | null>(() => null),
  meetingSvc: {
    getMeetings: vi.fn(),
    getPastMeetingById: vi.fn(),
    getPastMeetingParticipants: vi.fn(),
    getPastMeetingParticipantsPage: vi.fn(),
    canViewPastMeetingParticipants: vi.fn(),
    deletePastMeetingRecording: vi.fn(),
    deletePastMeetingTranscript: vi.fn(),
    deletePastMeetingSummary: vi.fn(),
    getPastMeetingSummaryWithEtag: vi.fn(),
    restorePastMeetingRecording: vi.fn(),
    restorePastMeetingTranscript: vi.fn(),
  },
  reconciliationSvc: {
    reconcilePastMeetingParticipants: vi.fn(),
  },
  addAccessToResourceMock: vi.fn(),
  addAccessToResourcesMock: vi.fn(),
  addPastMeetingSummaryAccessMock: vi.fn(),
  validateUidParameterMock: vi.fn(() => true),
}));

// The `@lfx-one/shared/*` path alias isn't wired into the server-side vitest config.
vi.mock('@lfx-one/shared/constants', async (importOriginal) => importOriginal());
vi.mock('@lfx-one/shared/enums', async (importOriginal) => importOriginal());
vi.mock('@lfx-one/shared/interfaces', async (importOriginal) => importOriginal());
vi.mock('@lfx-one/shared/utils', () => ({
  resolveMeetingOrganizer: vi.fn(() => null),
  resolveMeetingOwner: vi.fn(() => null),
}));

vi.mock('../helpers/validation.helper', () => ({
  validateUidParameter: validateUidParameterMock,
  validateRequiredParameter: vi.fn(() => true),
  getStringQueryParam: vi.fn((req: { query: Record<string, unknown> }, name: string) => (typeof req.query[name] === 'string' ? req.query[name] : undefined)),
}));
// enrichMeetingsWithCreatedBy/stripHostKey aren't exercised by the reconcile path under test.
vi.mock('../helpers/meeting.helper', () => ({
  enrichMeetingsWithCreatedBy: vi.fn(async (_req: unknown, meetings: unknown[]) => meetings),
  stripHostKey: vi.fn(),
}));
vi.mock('../helpers/meeting-attendance.helper', () => ({ attachPastMeetingAttendanceSummaries: attachAttendanceSummariesMock }));
vi.mock('../services/meeting.service', () => ({
  MeetingService: vi.fn(function () {
    return meetingSvc;
  }),
}));
vi.mock('../services/attendance-reconciliation.service', () => ({
  AttendanceReconciliationService: vi.fn(function () {
    return reconciliationSvc;
  }),
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: vi.fn(function () {
    return {
      addAccessToResource: addAccessToResourceMock,
      addAccessToResources: addAccessToResourcesMock,
      addPastMeetingSummaryAccessToResources: addPastMeetingSummaryAccessMock,
    };
  }),
}));
vi.mock('../services/user.service', () => ({
  UserService: vi.fn(function () {
    return { enrichPastMeetingsWithUserAttendance: enrichAttendanceMock, attachPastMeetingArtifacts: attachArtifactsMock };
  }),
}));
vi.mock('../utils/auth-helper', () => ({ getEffectiveEmail: getEffectiveEmailMock }));
vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    sanitize: vi.fn((value: unknown) => value),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

import { ServiceValidationError } from '../errors';
import { PastMeetingController } from './past-meeting.controller';

function buildReq(authenticated: boolean): any {
  return {
    params: { uid: PAST_MEETING_UID },
    query: {},
    path: '/test',
    log: {},
    oidc: { isAuthenticated: () => authenticated },
  };
}

function buildRes(): any {
  return { json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn(), set: vi.fn() };
}

function buildPastMeeting(overrides: Record<string, unknown> = {}): any {
  return { meeting_and_occurrence_id: PAST_MEETING_UID, ...overrides };
}

describe('PastMeetingController.getPastMeetingById — attendance counts', () => {
  let controller: PastMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    validateUidParameterMock.mockReturnValue(true);
    controller = new PastMeetingController();
    meetingSvc.getPastMeetingById.mockResolvedValue(buildPastMeeting({ participant_count: 99, attended_count: 99 }));
    addPastMeetingSummaryAccessMock.mockResolvedValue([{ organizer: true, can_review_summary: true }]);
  });

  it('counts a complete participant read', async () => {
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([
      { is_invited: true, is_attended: true },
      { is_invited: false, is_attended: false },
    ]);
    const req = buildReq(true);
    const res = buildRes();
    const next = vi.fn();

    await controller.getPastMeetingById(req, res, next);

    expect(meetingSvc.getPastMeetingParticipants).toHaveBeenCalledWith(req, PAST_MEETING_UID, true);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ participant_count: 2, attended_count: 1, individual_registrants_count: 1 }));
    expect(next).not.toHaveBeenCalled();
  });

  it('retains genuine zero counts from a successful empty read', async () => {
    meetingSvc.getPastMeetingParticipants.mockResolvedValue([]);
    const res = buildRes();

    await controller.getPastMeetingById(buildReq(true), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ participant_count: 0, attended_count: 0, individual_registrants_count: 0 }));
  });

  it('omits all count fields when the complete participant read fails', async () => {
    meetingSvc.getPastMeetingParticipants.mockRejectedValue(new Error('participant page unavailable'));
    const req = buildReq(true);
    const res = buildRes();
    const next = vi.fn();

    await controller.getPastMeetingById(req, res, next);

    expect(meetingSvc.getPastMeetingParticipants).toHaveBeenCalledWith(req, PAST_MEETING_UID, true);
    expect(next).not.toHaveBeenCalled();
    const response = JSON.parse(JSON.stringify(res.json.mock.calls[0][0]));
    for (const field of ['participant_count', 'attended_count', 'individual_registrants_count', 'committee_members_count']) {
      expect(response).not.toHaveProperty(field);
    }
    expect(response.organizer).toBe(true);
  });
});

// Reconciliation matching logic itself is tested at its source (attendance-reconciliation.service.spec.ts)
// per the three-file pattern. This spec covers only the controller's authorization gate: a non-organizer
// must never reach the AI-backed reconciliation call (GH-1672 item 4 organizer-only trigger).
describe('PastMeetingController.reconcilePastMeetingParticipants — organizer gate', () => {
  let controller: PastMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    validateUidParameterMock.mockReturnValue(true);
    controller = new PastMeetingController();
    meetingSvc.getPastMeetingById.mockResolvedValue(buildPastMeeting());
  });

  it('rejects with 403 and never calls the reconciliation service when the caller is not authenticated', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.reconcilePastMeetingParticipants(buildReq(false), res, next);

    expect(addAccessToResourceMock).not.toHaveBeenCalled();
    expect(reconciliationSvc.reconcilePastMeetingParticipants).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('rejects with 403 and never calls the reconciliation service when the caller is authenticated but not the organizer', async () => {
    addAccessToResourceMock.mockResolvedValue({ ...buildPastMeeting(), organizer: false });
    const res = buildRes();
    const next = vi.fn();

    await controller.reconcilePastMeetingParticipants(buildReq(true), res, next);

    expect(reconciliationSvc.reconcilePastMeetingParticipants).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('rejects with 403 and fails closed when the access check itself throws', async () => {
    addAccessToResourceMock.mockRejectedValue(new Error('access-check unavailable'));
    const res = buildRes();
    const next = vi.fn();

    await controller.reconcilePastMeetingParticipants(buildReq(true), res, next);

    expect(reconciliationSvc.reconcilePastMeetingParticipants).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('runs reconciliation and returns the result when the caller is the organizer', async () => {
    addAccessToResourceMock.mockResolvedValue({ ...buildPastMeeting(), organizer: true });
    const result = { results: [], candidate_pool_size: 5, auto_applied_count: 1, needs_review_count: 4 };
    reconciliationSvc.reconcilePastMeetingParticipants.mockResolvedValue(result);
    const res = buildRes();
    const next = vi.fn();

    await controller.reconcilePastMeetingParticipants(buildReq(true), res, next);

    expect(reconciliationSvc.reconcilePastMeetingParticipants).toHaveBeenCalledWith(expect.anything(), PAST_MEETING_UID, buildPastMeeting());
    expect(res.json).toHaveBeenCalledWith(result);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('PastMeetingController.getPastMeetings — viewer attendance enrichment', () => {
  let controller: PastMeetingController;
  const meetings = [buildPastMeeting()];

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PastMeetingController();
    meetingSvc.getMeetings.mockResolvedValue({ data: meetings, page_token: 'next' });
    enrichAttendanceMock.mockResolvedValue(undefined);
    // The plain list also resolves can_review_summary; these tests are about attendance, so no review rights here.
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: unknown, rows: { id: string }[]) =>
      rows.map((row) => ({ ...row, organizer: false, can_review_summary: false }))
    );
  });

  const reviewed = [{ ...meetings[0], can_review_summary: false }];
  const buildListReq = (authenticated: boolean, query: Record<string, string>): any => ({ ...buildReq(authenticated), query });

  it('enriches the page with the viewer attendance when the caller opts in', async () => {
    getEffectiveEmailMock.mockReturnValue('viewer@example.com');
    const res = buildRes();

    await controller.getPastMeetings(buildListReq(true, { include_viewer_attendance: 'true' }), res, vi.fn());

    expect(enrichAttendanceMock).toHaveBeenCalledWith(expect.anything(), 'viewer@example.com', meetings);
    expect(res.json).toHaveBeenCalledWith({ data: reviewed, page_token: 'next' });
  });

  it('still enriches a username-only viewer, passing an empty email so the service matches on username', async () => {
    getEffectiveEmailMock.mockReturnValue(null);
    const res = buildRes();

    await controller.getPastMeetings(buildListReq(true, { include_viewer_attendance: 'true' }), res, vi.fn());

    expect(enrichAttendanceMock).toHaveBeenCalledWith(expect.anything(), '', meetings);
  });

  it('skips the attendance scan when the caller does not opt in', async () => {
    getEffectiveEmailMock.mockReturnValue('viewer@example.com');
    const res = buildRes();

    await controller.getPastMeetings(buildListReq(true, {}), res, vi.fn());

    expect(enrichAttendanceMock).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ data: reviewed, page_token: 'next' });
  });

  it('does not forward the opt-in flag to the query service', async () => {
    getEffectiveEmailMock.mockReturnValue('viewer@example.com');

    await controller.getPastMeetings(buildListReq(true, { include_viewer_attendance: 'true', name: 'weekly' }), buildRes(), vi.fn());

    expect(meetingSvc.getMeetings).toHaveBeenCalledWith(expect.anything(), { name: 'weekly' }, 'v1_past_meeting');
  });
});

describe('PastMeetingController.getPastMeetings — meetings home include', () => {
  let controller: PastMeetingController;
  const meetings = [buildPastMeeting()];
  const withSummary = [{ ...meetings[0], attendance_summary: { invited: 4, attended: 3 } }];
  const listReq = (query: Record<string, string>): any => ({ ...buildReq(true), query });

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PastMeetingController();
    meetingSvc.getMeetings.mockResolvedValue({ data: meetings, page_token: 'next' });
    attachArtifactsMock.mockResolvedValue(undefined);
    attachAttendanceSummariesMock.mockResolvedValue(withSummary);
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: unknown, rows: { id: string }[]) =>
      rows.map((row) => ({ ...row, organizer: true, can_review_summary: true }))
    );
  });

  it('checks organizer access on the occurrence key and keeps the row id', async () => {
    meetingSvc.getMeetings.mockResolvedValue({
      data: [{ ...meetings[0], id: 'past-uid-1', meeting_and_occurrence_id: 'm-1:1', organizer: false }],
      page_token: undefined,
    });
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: unknown, rows: { id: string }[]) =>
      rows.map((row) => ({ ...row, organizer: row.id === 'm-1:1', can_review_summary: row.id === 'm-1:1' }))
    );

    await controller.getPastMeetings(listReq({ include: 'attendance' }), buildRes(), vi.fn());

    expect(addPastMeetingSummaryAccessMock).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ id: 'm-1:1' })]);
    expect(attachAttendanceSummariesMock).toHaveBeenCalledWith(expect.anything(), [
      expect.objectContaining({ id: 'past-uid-1', meeting_and_occurrence_id: 'm-1:1', organizer: true, can_review_summary: true }),
    ]);
  });

  it('adds artifacts and organizer attendance when both are included, without forwarding include upstream', async () => {
    const res = buildRes();

    await controller.getPastMeetings(listReq({ include: 'artifacts, attendance', name: 'weekly' }), res, vi.fn());

    expect(meetingSvc.getMeetings).toHaveBeenCalledWith(expect.anything(), { name: 'weekly' }, 'v1_past_meeting');
    const organized = [{ ...meetings[0], organizer: true, can_review_summary: true }];
    expect(attachArtifactsMock).toHaveBeenCalledWith(expect.anything(), organized, 'get_past_meetings');
    expect(attachAttendanceSummariesMock).toHaveBeenCalledWith(expect.anything(), organized);
    expect(res.json).toHaveBeenCalledWith({ data: withSummary, page_token: 'next' });
  });

  it('runs neither the artifact nor the attendance lookup without include', async () => {
    const res = buildRes();

    await controller.getPastMeetings(listReq({}), res, vi.fn());

    expect(attachArtifactsMock).not.toHaveBeenCalled();
    expect(attachAttendanceSummariesMock).not.toHaveBeenCalled();
  });

  // The project and committee Past tabs use the plain list. A Meeting Host needs can_review_summary there for the
  // Review Summary banner, but the row's own organizer must stay as the list query returned it.
  it("still sets can_review_summary on a plain list, keeping each row's own organizer", async () => {
    meetingSvc.getMeetings.mockResolvedValue({
      data: [{ ...meetings[0], id: 'past-uid-1', meeting_and_occurrence_id: 'm-1:1', organizer: false }],
      page_token: undefined,
    });
    addPastMeetingSummaryAccessMock.mockImplementation(async (_req: unknown, rows: { id: string }[]) =>
      rows.map((row) => ({ ...row, organizer: false, can_review_summary: true }))
    );
    const res = buildRes();

    await controller.getPastMeetings(listReq({}), res, vi.fn());

    expect(addPastMeetingSummaryAccessMock).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ id: 'm-1:1' })]);
    expect(res.json).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: 'past-uid-1', organizer: false, can_review_summary: true })],
      page_token: undefined,
    });
  });

  it('ignores unknown include values', async () => {
    await controller.getPastMeetings(listReq({ include: 'everything' }), buildRes(), vi.fn());

    expect(attachArtifactsMock).not.toHaveBeenCalled();
    expect(attachAttendanceSummariesMock).not.toHaveBeenCalled();
  });
});

describe('PastMeetingController.getPastMeetingParticipants — visibility gate (#2827)', () => {
  let controller: PastMeetingController;
  const participants = [{ uid: 'p1', email: 'ada@example.com', is_invited: true, is_attended: true }];

  beforeEach(() => {
    vi.clearAllMocks();
    validateUidParameterMock.mockReturnValue(true);
    controller = new PastMeetingController();
    meetingSvc.getPastMeetingParticipants.mockResolvedValue(participants);
  });

  it('returns the participants to a caller who may see them', async () => {
    meetingSvc.canViewPastMeetingParticipants.mockResolvedValue(true);
    const req = buildReq(true);
    const res = buildRes();

    await controller.getPastMeetingParticipants(req, res, vi.fn());

    expect(meetingSvc.canViewPastMeetingParticipants).toHaveBeenCalledWith(req, PAST_MEETING_UID, participants);
    expect(res.json).toHaveBeenCalledWith(participants);
  });

  it('returns an empty list to a caller who is not an organizer or on the list', async () => {
    meetingSvc.canViewPastMeetingParticipants.mockResolvedValue(false);
    const res = buildRes();

    await controller.getPastMeetingParticipants(buildReq(true), res, vi.fn());

    expect(res.json).toHaveBeenCalledWith([]);
  });

  it('hides the participants rather than erroring when the check cannot be resolved', async () => {
    meetingSvc.canViewPastMeetingParticipants.mockRejectedValue(new Error('access-check unavailable'));
    const res = buildRes();
    const next = vi.fn();

    await controller.getPastMeetingParticipants(buildReq(true), res, next);

    expect(res.json).toHaveBeenCalledWith([]);
    expect(next).not.toHaveBeenCalled();
  });

  // #6978: the avatar row reads one page, and the gate then looks the caller up instead of scanning that page.
  it('reads one page for a page_size, gated on the caller rather than the page', async () => {
    meetingSvc.getPastMeetingParticipantsPage.mockResolvedValue(participants);
    meetingSvc.canViewPastMeetingParticipants.mockResolvedValue(true);
    const req = buildReq(true);
    req.query = { page_size: '16' };
    const res = buildRes();

    await controller.getPastMeetingParticipants(req, res, vi.fn());

    expect(meetingSvc.getPastMeetingParticipantsPage).toHaveBeenCalledWith(req, PAST_MEETING_UID, 16);
    expect(meetingSvc.getPastMeetingParticipants).not.toHaveBeenCalled();
    expect(meetingSvc.canViewPastMeetingParticipants).toHaveBeenCalledWith(req, PAST_MEETING_UID, undefined);
    expect(res.json).toHaveBeenCalledWith(participants);
  });

  it.each(['0', '101', '2.5', 'all'])('rejects page_size %s', async (pageSize) => {
    const req = buildReq(true);
    req.query = { page_size: pageSize };
    const res = buildRes();
    const next = vi.fn();

    await controller.getPastMeetingParticipants(req, res, next);

    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(meetingSvc.getPastMeetingParticipantsPage).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('PastMeetingController artifact deletes', () => {
  let controller: PastMeetingController;

  beforeEach(() => {
    vi.clearAllMocks();
    validateUidParameterMock.mockReturnValue(true);
    controller = new PastMeetingController();
  });

  it('answers 204 once each delete succeeds', async () => {
    const req = { ...buildReq(true), params: { uid: PAST_MEETING_UID, summaryUid: 'sum-1' } };
    for (const handler of ['deletePastMeetingRecording', 'deletePastMeetingTranscript', 'deletePastMeetingSummary'] as const) {
      const res = buildRes();
      const next = vi.fn();
      await controller[handler](req, res, next);

      expect(res.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    }
    expect(meetingSvc.deletePastMeetingRecording).toHaveBeenCalledWith(req, PAST_MEETING_UID);
    expect(meetingSvc.deletePastMeetingSummary).toHaveBeenCalledWith(req, PAST_MEETING_UID, 'sum-1');
  });

  it('answers 204 once each restore succeeds', async () => {
    const req = buildReq(true);
    for (const handler of ['restorePastMeetingRecording', 'restorePastMeetingTranscript'] as const) {
      const res = buildRes();
      const next = vi.fn();
      await controller[handler](req, res, next);

      expect(res.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    }
    expect(meetingSvc.restorePastMeetingRecording).toHaveBeenCalledWith(req, PAST_MEETING_UID);
    expect(meetingSvc.restorePastMeetingTranscript).toHaveBeenCalledWith(req, PAST_MEETING_UID);
  });

  it("forwards upstream's 409 on a restore to the error handler and sends nothing itself", async () => {
    const gone = Object.assign(new Error('Conflict'), { statusCode: 409 });
    meetingSvc.restorePastMeetingTranscript.mockRejectedValueOnce(gone);
    const res = buildRes();
    const next = vi.fn();

    await controller.restorePastMeetingTranscript(buildReq(true), res, next);

    expect(next).toHaveBeenCalledWith(gone);
    expect(res.status).not.toHaveBeenCalled();
  });

  it("forwards upstream's 403 to the error handler and sends nothing itself", async () => {
    const forbidden = Object.assign(new Error('Forbidden'), { statusCode: 403 });
    meetingSvc.deletePastMeetingRecording.mockRejectedValueOnce(forbidden);
    const res = buildRes();
    const next = vi.fn();

    await controller.deletePastMeetingRecording(buildReq(true), res, next);

    expect(next).toHaveBeenCalledWith(forbidden);
    expect(res.status).not.toHaveBeenCalled();
  });

  it('stops before the service when the summary uid fails validation', async () => {
    validateUidParameterMock.mockReturnValueOnce(true).mockReturnValueOnce(false);
    const req = { ...buildReq(true), params: { uid: PAST_MEETING_UID, summaryUid: '' } };

    await controller.deletePastMeetingSummary(req, buildRes(), vi.fn());

    expect(meetingSvc.deletePastMeetingSummary).not.toHaveBeenCalled();
  });
});

describe('PastMeetingController.getPastMeetingSummaryRecord — ETag', () => {
  let controller: PastMeetingController;
  const req = { ...buildReq(true), params: { uid: PAST_MEETING_UID, summaryUid: 'sum-1' } };

  beforeEach(() => {
    vi.clearAllMocks();
    validateUidParameterMock.mockReturnValue(true);
    controller = new PastMeetingController();
  });

  it('answers the summary with its ETag header when upstream sent one', async () => {
    meetingSvc.getPastMeetingSummaryWithEtag.mockResolvedValueOnce({ summary: { uid: 'sum-1' }, etag: '0' });
    const res = buildRes();

    await controller.getPastMeetingSummaryRecord(req, res, vi.fn());

    expect(meetingSvc.getPastMeetingSummaryWithEtag).toHaveBeenCalledWith(req, PAST_MEETING_UID, 'sum-1');
    expect(res.set).toHaveBeenCalledWith('ETag', '0');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.json).toHaveBeenCalledWith({ uid: 'sum-1' });
  });

  it('sets no ETag header when upstream sent none', async () => {
    meetingSvc.getPastMeetingSummaryWithEtag.mockResolvedValueOnce({ summary: { uid: 'sum-1' }, etag: undefined });
    const res = buildRes();

    await controller.getPastMeetingSummaryRecord(req, res, vi.fn());

    expect(res.set).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ uid: 'sum-1' });
  });

  it('stops before the service when a uid fails validation, and forwards upstream errors', async () => {
    validateUidParameterMock.mockReturnValueOnce(false);
    await controller.getPastMeetingSummaryRecord(req, buildRes(), vi.fn());
    expect(meetingSvc.getPastMeetingSummaryWithEtag).not.toHaveBeenCalled();

    const forbidden = Object.assign(new Error('Forbidden'), { statusCode: 403 });
    meetingSvc.getPastMeetingSummaryWithEtag.mockRejectedValueOnce(forbidden);
    const next = vi.fn();
    await controller.getPastMeetingSummaryRecord(req, buildRes(), next);
    expect(next).toHaveBeenCalledWith(forbidden);
  });
});
