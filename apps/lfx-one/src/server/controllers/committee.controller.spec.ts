// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const COMMITTEE_ID = 'a0000000-0000-0000-0000-000000000001';
const INVITE_ID = 'b0000000-0000-0000-0000-000000000002';

// Hoisted mocks — defined before any module is imported so vi.mock factories can reference them.
const { getEffectiveEmailMock, assertCommitteeWriteMock, committeeSvc, lookupNamesMock, markFormationTeamManagersMock, markViewerMock } = vi.hoisted(() => ({
  markViewerMock: vi.fn((_req: unknown, _access: unknown, _projects: unknown, groups: unknown[]) => Promise.resolve(groups)),
  markFormationTeamManagersMock: vi.fn((_req: unknown, _nats: unknown, _uid: string, members: unknown[]) => Promise.resolve(members)),
  lookupNamesMock: vi.fn(),
  getEffectiveEmailMock: vi.fn(() => 'user@example.com'),
  assertCommitteeWriteMock: vi.fn(),
  committeeSvc: {
    getPendingInviteForUser: vi.fn(),
    acceptCommitteeInvite: vi.fn(),
    // Stub remaining methods so the constructor doesn't fail.
    getCommittees: vi.fn(),
    getCommitteeById: vi.fn(),
    getCommitteeMembers: vi.fn(),
    getCommitteeMemberById: vi.fn(),
    updateCommitteeMember: vi.fn(),
    deleteCommitteeMember: vi.fn(),
    resolveCommitteeUid: vi.fn((_req: unknown, id: string) => Promise.resolve(id)),
    getCommitteeSettings: vi.fn(),
    getPendingCommitteeInvites: vi.fn(),
    acceptPendingCommitteeInvitesAfterLfidAccept: vi.fn(),
    getMyCommittees: vi.fn(),
    uploadCommitteeDocument: vi.fn(),
    updateCommitteeDocument: vi.fn(),
    bulkCreateCommitteeMembers: vi.fn(),
    withdrawApplication: vi.fn(),
    lookupMemberAccountByEmail: vi.fn(),
    reconcileAccountInvites: vi.fn(),
  },
}));

// The `@lfx-one/shared/*` path alias isn't wired into the server-side vitest config.
// The real document-update allowlist and name limits: the PATCH route's validation must be exercised against the production values.
vi.mock('@lfx-one/shared/constants', async () => {
  const documentConstants = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/documents.constants')>(
    '../../../../../packages/shared/src/constants/documents.constants'
  );
  return {
    ALLOWED_FILE_TYPES: [],
    MEMBER_IMPORT_BULK_CHUNK_SIZE_MAX: 100,
    MEMBER_NAME_LOOKUP_MAX_EMAILS: 50,
    COMMITTEE_INVITE_ACCOUNT_RECONCILE_MAX_ITEMS: 100,
    DOCUMENT_DELETE_TYPES: documentConstants.DOCUMENT_DELETE_TYPES,
    COMMITTEE_DOCUMENT_NAME_MAX_LENGTH: documentConstants.COMMITTEE_DOCUMENT_NAME_MAX_LENGTH,
    DOCUMENT_UPDATE_TYPES: documentConstants.DOCUMENT_UPDATE_TYPES,
  };
});
vi.mock('@lfx-one/shared/enums', () => ({ MeetingVisibility: {} }));
vi.mock('@lfx-one/shared/interfaces', () => ({}));
// canViewCommitteeRoster is a faithful copy of the shared rule (exhaustively covered in
// packages/shared/src/utils/committee.utils.spec.ts) — importing the real module would pull in the
// mocked enums/constants barrels above.
vi.mock('@lfx-one/shared/utils', () => ({
  isFileTypeAllowed: vi.fn(() => true),
  isUuid: (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
  canViewCommitteeRoster: (committee: { member_visibility?: string; writer?: boolean; auditor?: boolean } | null | undefined) =>
    !!committee && (committee.member_visibility === 'basic_profile' || !!committee.writer || committee.auditor === true),
  // Faithful copy of identity.utils.ts's EMAIL_SHAPE_REGEX check (covered in identity.utils.spec.ts).
  isEmailShape: (value: string) => /^[^\s@]+@[^\s@.]+\.[^\s@]+$/.test(value.trim()),
}));

vi.mock('../helpers/formation-team-groups.helper', () => ({ markViewerFormationManagers: markViewerMock }));
vi.mock('../services/access-check.service', () => ({ AccessCheckService: vi.fn() }));
vi.mock('../services/project.service', () => ({ ProjectService: vi.fn() }));
vi.mock('../helpers/formation-team-roster.helper', () => ({ markFormationTeamManagers: markFormationTeamManagersMock }));
vi.mock('../services/nats.service', () => ({ NatsService: vi.fn() }));
vi.mock('../helpers/committee-write-access.helper', () => ({ assertCommitteeWrite: assertCommitteeWriteMock }));

vi.mock('../utils/auth-helper', () => ({ getEffectiveEmail: getEffectiveEmailMock }));
vi.mock('../services/committee.service', () => ({
  CommitteeService: vi.fn(function () {
    return committeeSvc;
  }),
}));
vi.mock('../services/committee-member-name-lookup.service', () => ({
  CommitteeMemberNameLookupService: vi.fn(function () {
    return { lookupNames: lookupNamesMock };
  }),
}));
vi.mock('../services/meeting.service', () => ({
  MeetingService: vi.fn(function () {
    return {};
  }),
}));
vi.mock('../services/groups-engagement-stats.service', () => ({
  GroupsEngagementStatsService: vi.fn(function () {
    return {};
  }),
}));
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
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: vi.fn() }));
vi.mock('../helpers/content-disposition.helper', () => ({ contentDispositionAttachment: vi.fn() }));
vi.mock('../helpers/ics.helper', () => ({
  buildVCalendar: vi.fn(),
  fetchAllMeetingPages: vi.fn(),
  meetingsToVEvents: vi.fn(),
}));
vi.mock('../helpers/validation.helper', async () => {
  const { ServiceValidationError } = await import('../errors');
  return {
    getStringQueryParam: vi.fn(),
    // Real regex-based check (mirrors formation.controller.spec.ts) so validation-bypass
    // behavior is actually exercised here rather than always passing through.
    validateFoundationUidParameter: vi.fn((value: unknown, req: any, next: (err: unknown) => void, options: { operation: string }) => {
      if (value === undefined) {
        return true;
      }
      if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
        next(
          new ServiceValidationError(
            [{ field: 'foundation_uid', message: 'foundation_uid must be a valid project uid', code: 'VALIDATION_ERROR' }],
            'Validation failed',
            { operation: options.operation, path: req.path }
          )
        );
        return false;
      }
      return true;
    }),
  };
});

import { CommitteeController } from './committee.controller';
import { AuthorizationError } from '../errors';
import { buildVCalendar, fetchAllMeetingPages, meetingsToVEvents } from '../helpers/ics.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { generateM2MToken } from '../utils/m2m-token.util';

function buildReq(body: Record<string, unknown> = {}): any {
  return { params: { id: COMMITTEE_ID, inviteId: INVITE_ID }, body, query: {}, path: '/test', log: {} };
}

function buildQueryReq(query: Record<string, unknown> = {}): any {
  return { query, path: '/api/committees/my-committees', log: {} };
}

function buildRes(): any {
  return { status: vi.fn().mockReturnThis(), send: vi.fn(), setHeader: vi.fn() };
}

describe('CommitteeController.acceptCommitteeInvite — from_lfid_invite flag', () => {
  let controller: CommitteeController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    committeeSvc.acceptCommitteeInvite.mockResolvedValue(undefined);
  });

  describe('LFID invite path (from_lfid_invite === true)', () => {
    it('skips getPendingInviteForUser and forwards directly to acceptCommitteeInvite', async () => {
      const res = buildRes();
      const next = vi.fn();

      await controller.acceptCommitteeInvite(buildReq({ from_lfid_invite: true }), res, next);

      expect(committeeSvc.getPendingInviteForUser).not.toHaveBeenCalled();
      expect(committeeSvc.acceptCommitteeInvite).toHaveBeenCalledOnce();
      expect(res.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    });

    it('propagates upstream errors via next — committee-service is the real security gate', async () => {
      // A malicious client sending from_lfid_invite: true on an invalid invite still receives
      // a rejection from the committee-service, which is authoritative for invite existence.
      const upstreamError = new Error('upstream: invite not found');
      committeeSvc.acceptCommitteeInvite.mockRejectedValue(upstreamError);
      const next = vi.fn();

      await controller.acceptCommitteeInvite(buildReq({ from_lfid_invite: true }), buildRes(), next);

      expect(committeeSvc.getPendingInviteForUser).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(upstreamError);
    });

    it('treats non-boolean truthy values as the standard path (strict === true check)', async () => {
      committeeSvc.getPendingInviteForUser.mockResolvedValue({ organization_required: false });

      await controller.acceptCommitteeInvite(buildReq({ from_lfid_invite: 'true' as any }), buildRes(), vi.fn());

      // A string 'true' must not bypass the pre-check — only the literal boolean true does.
      expect(committeeSvc.getPendingInviteForUser).toHaveBeenCalledOnce();
    });

    it('requests the membership confirmation, since this path redirects to the committee page', async () => {
      const res = buildRes();

      await controller.acceptCommitteeInvite(buildReq({ from_lfid_invite: true }), res, vi.fn());

      expect(committeeSvc.acceptCommitteeInvite).toHaveBeenCalledWith(expect.anything(), COMMITTEE_ID, INVITE_ID, expect.anything(), {
        confirmMembership: true,
      });
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it('does not request the confirmation for a truthy non-boolean flag', async () => {
      committeeSvc.getPendingInviteForUser.mockResolvedValue({ organization_required: false });
      const res = buildRes();

      await controller.acceptCommitteeInvite(buildReq({ from_lfid_invite: 'true' as any }), res, vi.fn());

      expect(committeeSvc.acceptCommitteeInvite).toHaveBeenCalledWith(expect.anything(), COMMITTEE_ID, INVITE_ID, expect.anything(), {
        confirmMembership: false,
      });
      expect(res.status).toHaveBeenCalledWith(204);
    });
  });

  describe('standard path (from_lfid_invite absent or false)', () => {
    it('calls getPendingInviteForUser before forwarding to acceptCommitteeInvite', async () => {
      committeeSvc.getPendingInviteForUser.mockResolvedValue({ organization_required: false });
      const res = buildRes();
      const next = vi.fn();

      await controller.acceptCommitteeInvite(buildReq({}), res, next);

      expect(committeeSvc.getPendingInviteForUser).toHaveBeenCalledOnce();
      expect(committeeSvc.acceptCommitteeInvite).toHaveBeenCalledOnce();
      expect(res.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    });

    it('calls next with 400 when no matching pending invite is found', async () => {
      committeeSvc.getPendingInviteForUser.mockResolvedValue(null);
      const next = vi.fn();

      await controller.acceptCommitteeInvite(buildReq({}), buildRes(), next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          validationErrors: expect.arrayContaining([
            expect.objectContaining({ field: 'inviteId', message: expect.stringContaining('No matching pending invite') }),
          ]),
        })
      );
      expect(committeeSvc.acceptCommitteeInvite).not.toHaveBeenCalled();
    });
  });
});

describe('CommitteeController.getCommitteeCalendar', () => {
  let controller: CommitteeController;

  function buildCalendarReq(id: string = COMMITTEE_ID): any {
    return { params: { id }, headers: {}, bearerToken: undefined, path: `/public/api/committees/${id}/calendar.ics` };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    (generateM2MToken as any).mockResolvedValue('m2m-token');
    (fetchAllMeetingPages as any).mockResolvedValue([]);
    (meetingsToVEvents as any).mockReturnValue([]);
    (buildVCalendar as any).mockReturnValue('BEGIN:VCALENDAR\r\nEND:VCALENDAR');
  });

  it('passes the resolved committee name through to buildVCalendar as calname', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, name: 'Technical Steering Committee', public: true });
    const req = buildCalendarReq();
    const res = buildRes();
    const next = vi.fn();

    await controller.getCommitteeCalendar(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(buildVCalendar).toHaveBeenCalledWith(expect.anything(), expect.any(String), 'Technical Steering Committee');
    expect(res.send).toHaveBeenCalled();
  });

  // A committee UID is obtainable anonymously from the public meetings feed, so this endpoint must not
  // become a lookup that turns a UID the public group directory withholds into that group's name.
  it('withholds the calname for a committee the public group directory does not list', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, name: 'Private Security Committee', public: false });
    const req = buildCalendarReq();
    const res = buildRes();
    const next = vi.fn();

    await controller.getCommitteeCalendar(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(buildVCalendar).toHaveBeenCalledWith(expect.anything(), expect.any(String), undefined);
    expect(JSON.stringify((buildVCalendar as any).mock.calls)).not.toContain('Private Security Committee');
    // The feed itself is still served — its PUBLIC meetings are already discoverable elsewhere.
    expect(res.send).toHaveBeenCalled();
  });

  it('withholds the calname when the committee omits the public flag entirely', async () => {
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, name: 'Ambiguous Committee' });
    const req = buildCalendarReq();
    const res = buildRes();
    const next = vi.fn();

    await controller.getCommitteeCalendar(req, res, next);

    expect(buildVCalendar).toHaveBeenCalledWith(expect.anything(), expect.any(String), undefined);
  });

  it('falls back to an undefined calname (still 200) when the committee name lookup fails', async () => {
    committeeSvc.getCommitteeById.mockRejectedValue(new Error('upstream 503'));
    const req = buildCalendarReq();
    const res = buildRes();
    const next = vi.fn();

    await controller.getCommitteeCalendar(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(buildVCalendar).toHaveBeenCalledWith(expect.anything(), expect.any(String), undefined);
    expect(res.send).toHaveBeenCalled();
  });
});

describe('CommitteeController.getCommitteeById — vanity slug resolution (GH-2072)', () => {
  let controller: CommitteeController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    committeeSvc.resolveCommitteeUid.mockImplementation((_req: unknown, id: string) => Promise.resolve(id));
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, category: 'Working Group' });
  });

  it('resolves the route param to a UID before fetching the committee', async () => {
    committeeSvc.resolveCommitteeUid.mockResolvedValueOnce(COMMITTEE_ID);
    const req = buildReq();
    req.params.id = 'cncf-toc';
    const res = { json: vi.fn() };
    const next = vi.fn();

    await controller.getCommitteeById(req, res as any, next);

    expect(committeeSvc.resolveCommitteeUid).toHaveBeenCalledWith(
      req,
      'cncf-toc',
      expect.objectContaining({ operation: 'get_committee_by_id', service: 'committee_controller' })
    );
    expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(
      req,
      COMMITTEE_ID,
      expect.objectContaining({ includeMembership: true, includeProjectMetadata: true })
    );
    expect(res.json).toHaveBeenCalledWith({ uid: COMMITTEE_ID, category: 'Working Group' });
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards includeAuditor: true when the auditor query flag is set', async () => {
    const req = buildReq();
    req.query = { auditor: 'true' };
    const res = { json: vi.fn() };
    const next = vi.fn();

    await controller.getCommitteeById(req, res as any, next);

    expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_ID, expect.objectContaining({ includeAuditor: true }));
    expect(res.json).toHaveBeenCalledWith({ uid: COMMITTEE_ID, category: 'Working Group' });
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards includeAuditor: false for any other auditor query value', async () => {
    const req = buildReq();
    req.query = { auditor: '1' };
    const res = { json: vi.fn() };
    const next = vi.fn();

    await controller.getCommitteeById(req, res as any, next);

    expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_ID, expect.objectContaining({ includeAuditor: false }));
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['true', true],
    ['1', false],
  ])('forwards strictWriter for strict_writer=%s (#5731)', async (flag, expected) => {
    const req = buildReq();
    req.query = { strict_writer: flag };
    const res = { json: vi.fn() };
    const next = vi.fn();

    await controller.getCommitteeById(req, res as any, next);

    expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_ID, expect.objectContaining({ strictWriter: expected }));
    expect(next).not.toHaveBeenCalled();
  });
});

describe('CommitteeController — formation team role on the Groups lists (#7894)', () => {
  let controller: CommitteeController;
  const rows = [{ uid: 'group-one' }];
  const flagged = [{ uid: 'group-one', viewer_is_formation_manager: true }];

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    committeeSvc.getCommittees.mockResolvedValue(rows);
    committeeSvc.getMyCommittees.mockResolvedValue(rows);
    markViewerMock.mockResolvedValue(flagged);
  });

  it('marks a project-scoped listing', async () => {
    const res = { json: vi.fn() };

    await controller.getCommittees(buildQueryReq({ tags: 'project_uid:project-one' }), res as any, vi.fn());

    expect(markViewerMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), rows);
    expect(res.json).toHaveBeenCalledWith(flagged);
  });

  it('leaves an unscoped listing alone', async () => {
    const res = { json: vi.fn() };

    await controller.getCommittees(buildQueryReq({}), res as any, vi.fn());

    expect(markViewerMock).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(rows);
  });

  it("marks the caller's own groups", async () => {
    const res = { json: vi.fn() };

    await controller.getMyCommittees(buildQueryReq({}), res as any, vi.fn());

    expect(res.json).toHaveBeenCalledWith(flagged);
  });
});

describe('CommitteeController.getMyCommittees — foundation_uid validation (PR #2436)', () => {
  let controller: CommitteeController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    committeeSvc.getMyCommittees.mockResolvedValue([]);
  });

  it('forwards a valid foundation_uid to the service', async () => {
    const res = { json: vi.fn() };
    const next = vi.fn();

    await controller.getMyCommittees(buildQueryReq({ foundation_uid: 'aaif-uid-1' }), res as any, next);

    expect(committeeSvc.getMyCommittees).toHaveBeenCalledWith(expect.anything(), undefined, 'aaif-uid-1');
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a malformed foundation_uid via next() instead of forwarding to the service', async () => {
    const next = vi.fn();

    await controller.getMyCommittees(buildQueryReq({ foundation_uid: 'has a space' }), { json: vi.fn() } as any, next);

    expect(committeeSvc.getMyCommittees).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
  });

  it('rejects a non-string foundation_uid (e.g. a repeated query param) via next()', async () => {
    const next = vi.fn();

    await controller.getMyCommittees(buildQueryReq({ foundation_uid: ['a', 'b'] }), { json: vi.fn() } as any, next);

    expect(committeeSvc.getMyCommittees).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'ServiceValidationError' }));
  });
});

describe('CommitteeController roster reads — member_visibility', () => {
  const MEMBER_ID = 'c0000000-0000-0000-0000-000000000003';
  const ROSTER = [{ uid: MEMBER_ID, first_name: 'Ada', last_name: 'Example', email: 'ada@example.com' }];
  let controller: CommitteeController;

  function buildMemberReq(): any {
    return { params: { id: COMMITTEE_ID, memberId: MEMBER_ID }, query: {}, path: '/test', log: {} };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    committeeSvc.resolveCommitteeUid.mockImplementation((_req: unknown, id: string) => Promise.resolve(id));
    committeeSvc.getCommitteeMembers.mockResolvedValue(ROSTER);
    committeeSvc.getCommitteeMemberById.mockResolvedValue(ROSTER[0]);
  });

  function buildSlugReq(): any {
    return { params: { id: 'tsc', memberId: MEMBER_ID }, query: {}, path: '/test', log: {} };
  }

  describe('getCommitteeMembers', () => {
    it('never marks formation team managers for a plain member of a visible roster (#7742)', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, writer: false, auditor: false, member_visibility: 'basic_profile' });
      const res = { json: vi.fn() };

      await controller.getCommitteeMembers(buildMemberReq(), res as any, vi.fn());

      expect(markFormationTeamManagersMock).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(ROSTER);
    });

    it('marks them for an auditor who is not a writer, who may already read the settings grants (#7742)', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, writer: false, auditor: true });

      await controller.getCommitteeMembers(buildMemberReq(), { json: vi.fn() } as any, vi.fn());

      expect(markFormationTeamManagersMock).toHaveBeenCalledOnce();
    });

    it('returns the roster with formation team managers marked (#7742)', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, writer: true });
      const marked = [{ ...ROSTER[0], inherited_manager: true }];
      markFormationTeamManagersMock.mockResolvedValueOnce(marked);
      const res = { json: vi.fn() };

      await controller.getCommitteeMembers(buildMemberReq(), res as any, vi.fn());

      expect(markFormationTeamManagersMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), COMMITTEE_ID, ROSTER);
      expect(res.json).toHaveBeenCalledWith(marked);
    });

    it.each([
      ['hidden', { member_visibility: 'hidden' }],
      ['unset', {}],
      ['an unknown value', { member_visibility: 'everyone' }],
    ])('returns an empty list to a non-manager when visibility is %s', async (_label, settings) => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, writer: false, auditor: false, ...settings });
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMembers(req, res as any, next);

      expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_ID, expect.objectContaining({ includeAuditor: true }));
      expect(committeeSvc.getCommitteeMembers).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([]);
      expect(next).not.toHaveBeenCalled();
    });

    it.each([
      ['a writer', { writer: true }],
      ['an auditor', { auditor: true }],
    ])('returns the roster to %s when visibility is hidden', async (_label, access) => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'hidden', ...access });
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMembers(req, res as any, next);

      expect(committeeSvc.getCommitteeMembers).toHaveBeenCalledWith(req, COMMITTEE_ID, req.query);
      expect(res.json).toHaveBeenCalledWith(ROSTER);
    });

    it('returns the roster to any viewer when visibility is basic_profile', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'basic_profile', writer: false });
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMembers(req, res as any, next);

      expect(res.json).toHaveBeenCalledWith(ROSTER);
    });

    it('propagates a committee lookup failure without reading the roster', async () => {
      const failure = new Error('upstream 403');
      committeeSvc.getCommitteeById.mockRejectedValue(failure);
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMembers(req, res as any, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(committeeSvc.getCommitteeMembers).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('resolves a vanity slug before checking access and reading the roster', async () => {
      committeeSvc.resolveCommitteeUid.mockResolvedValueOnce(COMMITTEE_ID);
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'hidden', writer: true });
      const req = buildSlugReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMembers(req, res as any, next);

      expect(committeeSvc.resolveCommitteeUid).toHaveBeenCalledWith(req, 'tsc', expect.objectContaining({ operation: 'get_committee_members' }));
      expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_ID, expect.objectContaining({ includeAuditor: true }));
      expect(committeeSvc.getCommitteeMembers).toHaveBeenCalledWith(req, COMMITTEE_ID, req.query);
      expect(res.json).toHaveBeenCalledWith(ROSTER);
    });
  });

  describe('getCommitteeMemberById', () => {
    it('rejects a non-manager with 403 when visibility is hidden', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'hidden', writer: false });
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMemberById(req, res as any, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
      expect(committeeSvc.getCommitteeMemberById).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it('returns the member to a writer when visibility is hidden', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'hidden', writer: true });
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMemberById(req, res as any, next);

      expect(res.json).toHaveBeenCalledWith(ROSTER[0]);
      expect(next).not.toHaveBeenCalled();
    });

    it('returns the member to any viewer when visibility is basic_profile', async () => {
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'basic_profile' });
      const req = buildMemberReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMemberById(req, res as any, next);

      expect(res.json).toHaveBeenCalledWith(ROSTER[0]);
    });

    it('resolves a vanity slug before checking access and reading the member', async () => {
      committeeSvc.resolveCommitteeUid.mockResolvedValueOnce(COMMITTEE_ID);
      committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'hidden', auditor: true });
      const req = buildSlugReq();
      const res = { json: vi.fn() };
      const next = vi.fn();

      await controller.getCommitteeMemberById(req, res as any, next);

      expect(committeeSvc.resolveCommitteeUid).toHaveBeenCalledWith(req, 'tsc', expect.objectContaining({ operation: 'get_committee_member_by_id' }));
      expect(committeeSvc.getCommitteeById).toHaveBeenCalledWith(req, COMMITTEE_ID, expect.objectContaining({ includeAuditor: true }));
      expect(committeeSvc.getCommitteeMemberById).toHaveBeenCalledWith(req, COMMITTEE_ID, MEMBER_ID);
      expect(res.json).toHaveBeenCalledWith(ROSTER[0]);
    });
  });
});

// CodeQL js/type-confusion-through-parameter-tampering flags the later fileBuffer.length reads; the
// Buffer.isBuffer guard must reject a string, array, or object body before any of them runs.
describe('CommitteeController.uploadCommitteeDocument body type', () => {
  let controller: CommitteeController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    const query: Record<string, string> = { name: 'Charter', file_name: 'charter.pdf', content_type: 'application/pdf', file_size: '4' };
    vi.mocked(getStringQueryParam).mockImplementation((_req, key: string) => query[key]);
  });

  it.each([
    ['a string', 'abcd'],
    ['an array', [1, 2, 3, 4]],
    ['an object with a length', { length: 4 }],
  ])('rejects %s body as missing file data', async (_label, body) => {
    const next = vi.fn();

    await controller.uploadCommitteeDocument({ ...buildReq(), body } as any, buildRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'body' })] }));
    expect(committeeSvc.uploadCommitteeDocument).not.toHaveBeenCalled();
  });
});

describe('CommitteeController.bulkCreateCommitteeMembers', () => {
  let controller: CommitteeController;
  const members = [{ email: 'ada@example.com' }];
  const result = { results: [{ index: 0, email: 'ada@example.com', status: 'added', retryable: false }], added: 1, skipped: 0, failed: 0 };

  function buildJsonRes(): any {
    return { status: vi.fn().mockReturnThis(), json: vi.fn() };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    vi.mocked(getStringQueryParam).mockReturnValue(undefined);
  });

  it('passes the upstream result through with 200', async () => {
    committeeSvc.bulkCreateCommitteeMembers.mockResolvedValueOnce(result);
    const res = buildJsonRes();
    const next = vi.fn();

    await controller.bulkCreateCommitteeMembers(buildReq({ members }), res, next);

    expect(committeeSvc.bulkCreateCommitteeMembers).toHaveBeenCalledWith(expect.anything(), COMMITTEE_ID, members, false);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(result);
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards skip_notification=true', async () => {
    vi.mocked(getStringQueryParam).mockImplementation((_req, key: string) => (key === 'skip_notification' ? 'true' : undefined));
    committeeSvc.bulkCreateCommitteeMembers.mockResolvedValueOnce(result);

    await controller.bulkCreateCommitteeMembers(buildReq({ members }), buildJsonRes(), vi.fn());

    expect(committeeSvc.bulkCreateCommitteeMembers).toHaveBeenCalledWith(expect.anything(), COMMITTEE_ID, members, true);
  });

  it.each([
    ['missing', {}],
    ['not an array', { members: { email: 'ada@example.com' } }],
    ['empty', { members: [] }],
    ['over 100 rows', { members: Array.from({ length: 101 }, (_, i) => ({ email: `person${i}@example.com` })) }],
  ])('rejects %s members with a validation error', async (_label, body) => {
    const next = vi.fn();

    await controller.bulkCreateCommitteeMembers(buildReq(body), buildJsonRes(), next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'members' })] }));
    expect(committeeSvc.bulkCreateCommitteeMembers).not.toHaveBeenCalled();
  });

  it('logs counts, never the submitted rows', async () => {
    committeeSvc.bulkCreateCommitteeMembers.mockResolvedValueOnce(result);
    const { logger } = await import('../services/logger.service');

    await controller.bulkCreateCommitteeMembers(buildReq({ members }), buildJsonRes(), vi.fn());

    // Metadata only: argument 0 is the request itself.
    const logged = JSON.stringify([vi.mocked(logger.startOperation).mock.calls[0][2], vi.mocked(logger.success).mock.calls[0][3]]);
    expect(logged).toContain('"row_count":1');
    expect(logged).not.toContain('@example.com');
    expect(logger.sanitize).not.toHaveBeenCalled();
  });

  it('sends an upstream error to next', async () => {
    const error = new Error('upstream failed');
    committeeSvc.bulkCreateCommitteeMembers.mockRejectedValueOnce(error);
    const next = vi.fn();

    await controller.bulkCreateCommitteeMembers(buildReq({ members }), buildJsonRes(), next);

    expect(next).toHaveBeenCalledWith(error);
  });
});

describe('CommitteeController.withdrawApplication', () => {
  const APPLICATION_ID = 'c0000000-0000-0000-0000-000000000003';
  const withdrawReq = (id: string, applicationId: string): any => ({ params: { id, applicationId }, path: '/test', log: {} });

  beforeEach(() => vi.clearAllMocks());

  it('returns the withdrawn application', async () => {
    const withdrawn = { uid: APPLICATION_ID, committee_uid: COMMITTEE_ID, status: 'withdrawn' };
    committeeSvc.withdrawApplication.mockResolvedValueOnce(withdrawn);
    const res = { json: vi.fn() } as any;
    const next = vi.fn();

    await new CommitteeController().withdrawApplication(withdrawReq(COMMITTEE_ID, APPLICATION_ID), res, next);

    expect(committeeSvc.withdrawApplication).toHaveBeenCalledWith(expect.anything(), COMMITTEE_ID, APPLICATION_ID);
    expect(res.json).toHaveBeenCalledWith(withdrawn);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['..', APPLICATION_ID],
    [COMMITTEE_ID, '..%2Fapprove'],
    [COMMITTEE_ID, ''],
  ])('rejects ids that are not UUIDs (%s, %s) before calling upstream', async (id, applicationId) => {
    const next = vi.fn();

    await new CommitteeController().withdrawApplication(withdrawReq(id, applicationId), { json: vi.fn() } as any, next);

    expect(committeeSvc.withdrawApplication).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0].constructor.name).toBe('ServiceValidationError');
  });
});

describe('CommitteeController.updateCommitteeDocument', () => {
  const DOCUMENT_ID = 'c0000000-0000-0000-0000-000000000003';
  const FOLDER_ID = 'd0000000-0000-0000-0000-000000000004';
  let controller: CommitteeController;

  function buildUpdateReqRes(overrides: { id?: string; documentId?: string; type?: string; body?: unknown } = {}) {
    const type = 'type' in overrides ? overrides.type : 'link';
    const req = {
      params: { id: overrides.id ?? COMMITTEE_ID, documentId: overrides.documentId ?? DOCUMENT_ID },
      query: type === undefined ? {} : { type },
      body: 'body' in overrides ? overrides.body : { name: 'Renamed' },
      path: '/api/committees/documents',
      log: {},
    } as any;
    const res = { json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    vi.mocked(getStringQueryParam).mockImplementation((req: any, key: string) => (typeof req.query?.[key] === 'string' ? req.query[key] : undefined));
  });

  it('passes a rename through to the committee service and returns the updated document', async () => {
    const { req, res, next } = buildUpdateReqRes();
    const updated = { uid: DOCUMENT_ID, type: 'link', name: 'Renamed' };
    committeeSvc.updateCommitteeDocument.mockResolvedValue(updated);

    await controller.updateCommitteeDocument(req, res, next);

    expect(committeeSvc.updateCommitteeDocument).toHaveBeenCalledWith(req, COMMITTEE_ID, DOCUMENT_ID, 'link', { name: 'Renamed' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(updated);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a move into a folder and a move to the root (null) through as given', async () => {
    const move = buildUpdateReqRes({ type: 'file', body: { parent_uid: FOLDER_ID } });
    const root = buildUpdateReqRes({ type: 'file', body: { parent_uid: null } });
    committeeSvc.updateCommitteeDocument.mockResolvedValue({});

    await controller.updateCommitteeDocument(move.req, move.res, move.next);
    await controller.updateCommitteeDocument(root.req, root.res, root.next);

    expect(committeeSvc.updateCommitteeDocument).toHaveBeenNthCalledWith(1, move.req, COMMITTEE_ID, DOCUMENT_ID, 'file', { parent_uid: FOLDER_ID });
    expect(committeeSvc.updateCommitteeDocument).toHaveBeenNthCalledWith(2, root.req, COMMITTEE_ID, DOCUMENT_ID, 'file', { parent_uid: null });
  });

  it.each(['file', 'link', 'folder'])('accepts type=%s', async (type) => {
    const { req, res, next } = buildUpdateReqRes({ type, body: { name: 'Renamed' } });
    committeeSvc.updateCommitteeDocument.mockResolvedValue({});

    await controller.updateCommitteeDocument(req, res, next);

    expect(committeeSvc.updateCommitteeDocument).toHaveBeenCalledWith(req, COMMITTEE_ID, DOCUMENT_ID, type, { name: 'Renamed' });
  });

  it.each([
    ['a committee id that is not a UUID', { id: '../projects/some-project' }],
    ['a document id that is not a UUID', { documentId: '../../secrets' }],
    ['no type', { type: undefined }],
    ['an unknown type', { type: 'meeting' }],
    ['no body', { body: undefined }],
    ['an empty body', { body: {} }],
    ['a blank name', { body: { name: '   ' } }],
    ['a link name over its limit', { type: 'link', body: { name: 'x'.repeat(501) } }],
    ['a folder name over its limit', { type: 'folder', body: { name: 'x'.repeat(201) } }],
    ['a folder id that is not a UUID', { body: { parent_uid: 'nope' } }],
    ['a move of a folder', { type: 'folder', body: { parent_uid: FOLDER_ID } }],
    ['a field that cannot be edited', { body: { name: 'Ok', url: 'https://example.com' } }],
  ])('rejects %s without calling the committee service', async (_label, overrides) => {
    const { req, res, next } = buildUpdateReqRes(overrides);

    await controller.updateCommitteeDocument(req, res, next);

    expect(committeeSvc.updateCommitteeDocument).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0].constructor.name).toBe('ServiceValidationError');
    expect(res.json).not.toHaveBeenCalled();
  });

  it('accepts a file name up to the group limit, which is longer than a folder name', async () => {
    const { req, res, next } = buildUpdateReqRes({ type: 'file', body: { name: 'x'.repeat(500) } });
    committeeSvc.updateCommitteeDocument.mockResolvedValue({});

    await controller.updateCommitteeDocument(req, res, next);

    expect(committeeSvc.updateCommitteeDocument).toHaveBeenCalledTimes(1);
  });

  it('passes an upstream failure to the error handler', async () => {
    const { req, res, next } = buildUpdateReqRes();
    const failure = new Error('upstream down');
    committeeSvc.updateCommitteeDocument.mockRejectedValue(failure);

    await controller.updateCommitteeDocument(req, res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});

/**
 * linuxfoundation/lfx-self-serve-ops#1861: `id` and `memberId` are interpolated into the upstream
 * `/committees/:id/members/:memberId` path, and Express percent-decodes route params. Anything
 * other than the UUIDs the committee service issues is refused before any upstream call.
 */
describe('CommitteeController member routes: route id shape', () => {
  const MEMBER_ID = 'c0000000-0000-0000-0000-000000000003';
  const TRAVERSAL = '../../query/resources?type=committee_member';

  let controller: CommitteeController;

  function buildMemberReqRes(id: string, memberId: string) {
    const req: any = { params: { id, memberId }, body: { role: { name: 'None' } }, query: {}, path: '/test', log: {} };
    const res: any = { json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() };
    return { req, res, next: vi.fn() };
  }

  const handlers = [
    ['getCommitteeMemberById', () => committeeSvc.getCommitteeMemberById],
    ['updateCommitteeMember', () => committeeSvc.updateCommitteeMember],
    ['deleteCommitteeMember', () => committeeSvc.deleteCommitteeMember],
  ] as const;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    committeeSvc.resolveCommitteeUid.mockImplementation((_req: unknown, id: string) => Promise.resolve(id));
    committeeSvc.getCommitteeById.mockResolvedValue({ uid: COMMITTEE_ID, member_visibility: 'basic_profile' });
    committeeSvc.getCommitteeMemberById.mockResolvedValue({ uid: MEMBER_ID });
    committeeSvc.updateCommitteeMember.mockResolvedValue({ uid: MEMBER_ID });
    committeeSvc.deleteCommitteeMember.mockResolvedValue(undefined);
  });

  it.each(handlers)('%s rejects a member id that is not a UUID before any upstream call', async (handler, serviceMethod) => {
    const { req, res, next } = buildMemberReqRes(COMMITTEE_ID, TRAVERSAL);

    await controller[handler](req, res, next);

    expect(next.mock.calls[0][0].constructor.name).toBe('ServiceValidationError');
    expect(committeeSvc.resolveCommitteeUid).not.toHaveBeenCalled();
    expect(committeeSvc.getCommitteeById).not.toHaveBeenCalled();
    expect(serviceMethod()).not.toHaveBeenCalled();
  });

  it.each(handlers.slice(1))('%s rejects a committee id that is not a UUID before any upstream call', async (handler, serviceMethod) => {
    const { req, res, next } = buildMemberReqRes(`${COMMITTEE_ID}/../other`, MEMBER_ID);

    await controller[handler](req, res, next);

    expect(next.mock.calls[0][0].constructor.name).toBe('ServiceValidationError');
    expect(serviceMethod()).not.toHaveBeenCalled();
  });

  it.each(handlers)('%s forwards UUID ids to the service', async (handler, serviceMethod) => {
    const { req, res, next } = buildMemberReqRes(COMMITTEE_ID, MEMBER_ID);

    await controller[handler](req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(serviceMethod()).toHaveBeenCalledWith(req, COMMITTEE_ID, MEMBER_ID, ...(handler === 'updateCommitteeMember' ? [req.body] : []));
  });

  // GET resolves a vanity slug to the committee UID, so only the member id has to be a UUID there.
  it('getCommitteeMemberById still accepts a committee slug', async () => {
    committeeSvc.resolveCommitteeUid.mockResolvedValueOnce(COMMITTEE_ID);
    const { req, res, next } = buildMemberReqRes('cncf-toc', MEMBER_ID);

    await controller.getCommitteeMemberById(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(committeeSvc.getCommitteeMemberById).toHaveBeenCalledWith(req, COMMITTEE_ID, MEMBER_ID);
    expect(res.json).toHaveBeenCalledWith({ uid: MEMBER_ID });
  });
});

describe('CommitteeController.lookupCommitteeMemberAccount (#7229)', () => {
  const EMAIL = 'ada@acme-motors.example';
  const ROW = {
    uid: 'ada-lovelace',
    email: EMAIL,
    first_name: 'Ada',
    last_name: 'Lovelace',
    job_title: null,
    organization: null,
    committee: null,
    type: 'committee_member',
    username: 'ada-lovelace',
  };

  let controller: CommitteeController;

  function buildLookupReqRes(body: unknown, id: string = COMMITTEE_ID) {
    const req: any = { params: { id }, body, query: {}, path: '/test', log: {} };
    const res: any = { json: vi.fn(), status: vi.fn().mockReturnThis() };
    return { req, res, next: vi.fn() };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    assertCommitteeWriteMock.mockResolvedValue(undefined);
  });

  it.each([
    ['a committee id that is not a UUID', { email: EMAIL }, `${COMMITTEE_ID}/../other`, 'id'],
    ['a missing email', {}, COMMITTEE_ID, 'email'],
    ['an array email', { email: [EMAIL, 'grace@acme-motors.example'] }, COMMITTEE_ID, 'email'],
    ['a partial email', { email: 'ada@acme' }, COMMITTEE_ID, 'email'],
    ['a name', { email: 'Ada Lovelace' }, COMMITTEE_ID, 'email'],
  ])('rejects %s with a 400 before the write gate or any lookup', async (_label, body, id, field) => {
    const { req, res, next } = buildLookupReqRes(body, id);

    await controller.lookupCommitteeMemberAccount(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, validationErrors: [expect.objectContaining({ field })] }));
    expect(assertCommitteeWriteMock).not.toHaveBeenCalled();
    expect(committeeSvc.lookupMemberAccountByEmail).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('sends a non-writer to next with the 403 and never looks the email up', async () => {
    const forbidden = new AuthorizationError('You do not have permission to manage this group');
    assertCommitteeWriteMock.mockRejectedValueOnce(forbidden);
    const { req, res, next } = buildLookupReqRes({ email: EMAIL });

    await controller.lookupCommitteeMemberAccount(req, res, next);

    expect(assertCommitteeWriteMock).toHaveBeenCalledWith(req, COMMITTEE_ID, 'lookup_committee_member_account');
    expect(next).toHaveBeenCalledWith(forbidden);
    expect(committeeSvc.lookupMemberAccountByEmail).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('checks write access first, then answers 200 with the matching account row', async () => {
    committeeSvc.lookupMemberAccountByEmail.mockResolvedValueOnce(ROW);
    const { req, res, next } = buildLookupReqRes({ email: EMAIL });

    await controller.lookupCommitteeMemberAccount(req, res, next);

    expect(assertCommitteeWriteMock.mock.invocationCallOrder[0]).toBeLessThan(committeeSvc.lookupMemberAccountByEmail.mock.invocationCallOrder[0]);
    expect(committeeSvc.lookupMemberAccountByEmail).toHaveBeenCalledWith(req, EMAIL);
    expect(res.json).toHaveBeenCalledWith({ result: ROW });
    expect(next).not.toHaveBeenCalled();
  });

  it('answers 200 with a null result on a directory miss', async () => {
    committeeSvc.lookupMemberAccountByEmail.mockResolvedValueOnce(null);
    const { req, res, next } = buildLookupReqRes({ email: EMAIL });

    await controller.lookupCommitteeMemberAccount(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ result: null });
    expect(next).not.toHaveBeenCalled();
  });

  it('never logs the email', async () => {
    committeeSvc.lookupMemberAccountByEmail.mockResolvedValueOnce(ROW);
    const { logger } = await import('../services/logger.service');
    const { req, res, next } = buildLookupReqRes({ email: EMAIL });

    await controller.lookupCommitteeMemberAccount(req, res, next);

    const logged = JSON.stringify([vi.mocked(logger.startOperation).mock.calls[0][2], vi.mocked(logger.success).mock.calls[0][3]]);
    expect(logged).toContain('"found":true');
    expect(logged).not.toContain('acme-motors.example');
  });

  it('sends a directory outage to next', async () => {
    const outage = new Error('directory unavailable');
    committeeSvc.lookupMemberAccountByEmail.mockRejectedValueOnce(outage);
    const { req, res, next } = buildLookupReqRes({ email: EMAIL });

    await controller.lookupCommitteeMemberAccount(req, res, next);

    expect(next).toHaveBeenCalledWith(outage);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('CommitteeController.reconcileCommitteeInviteAccounts (#7277)', () => {
  const MEMBER_EMAIL = 'ada@acme-motors.example';
  const VALID_BODY = { member_emails: [MEMBER_EMAIL], invite_uids: [INVITE_ID] };

  let controller: CommitteeController;

  function buildReconcileReqRes(body: unknown, id: string = COMMITTEE_ID) {
    const req: any = { params: { id }, body, query: {}, path: '/test', log: {} };
    const res: any = { json: vi.fn(), status: vi.fn().mockReturnThis() };
    return { req, res, next: vi.fn() };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    assertCommitteeWriteMock.mockResolvedValue(undefined);
  });

  it.each([
    ['a committee id that is not a UUID', VALID_BODY, `${COMMITTEE_ID}/../other`, 'id'],
    ['missing member emails', { invite_uids: [INVITE_ID] }, COMMITTEE_ID, 'member_emails'],
    ['a string instead of a member email list', { ...VALID_BODY, member_emails: MEMBER_EMAIL }, COMMITTEE_ID, 'member_emails'],
    ['an empty member email list', { ...VALID_BODY, member_emails: [] }, COMMITTEE_ID, 'member_emails'],
    ['a partial member email', { ...VALID_BODY, member_emails: ['ada@acme'] }, COMMITTEE_ID, 'member_emails'],
    ['a non-string member email', { ...VALID_BODY, member_emails: [42] }, COMMITTEE_ID, 'member_emails'],
    [
      'too many member emails',
      { ...VALID_BODY, member_emails: Array.from({ length: 101 }, (_, i) => `member${i}@acme-motors.example`) },
      COMMITTEE_ID,
      'member_emails',
    ],
    ['missing invite uids', { member_emails: [MEMBER_EMAIL] }, COMMITTEE_ID, 'invite_uids'],
    ['an empty invite uid list', { ...VALID_BODY, invite_uids: [] }, COMMITTEE_ID, 'invite_uids'],
    ['an invite uid that is not a UUID', { ...VALID_BODY, invite_uids: ['invite-1'] }, COMMITTEE_ID, 'invite_uids'],
    ['too many invite uids', { ...VALID_BODY, invite_uids: Array.from({ length: 101 }, () => INVITE_ID) }, COMMITTEE_ID, 'invite_uids'],
  ])('rejects %s with a 400 before the write gate or any lookup', async (_label, body, id, field) => {
    const { req, res, next } = buildReconcileReqRes(body, id);

    await controller.reconcileCommitteeInviteAccounts(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, validationErrors: [expect.objectContaining({ field })] }));
    expect(assertCommitteeWriteMock).not.toHaveBeenCalled();
    expect(committeeSvc.reconcileAccountInvites).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('accepts lists at the cap', async () => {
    committeeSvc.reconcileAccountInvites.mockResolvedValueOnce({ revoked: 0, unresolved: 0, failed: 0 });
    const emails = Array.from({ length: 100 }, (_, i) => `member${i}@acme-motors.example`);
    const { req, res, next } = buildReconcileReqRes({ member_emails: emails, invite_uids: Array.from({ length: 100 }, () => INVITE_ID) });

    await controller.reconcileCommitteeInviteAccounts(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ revoked: 0, unresolved: 0, failed: 0 });
  });

  it('sends a non-writer to next with the 403 and never reconciles', async () => {
    const forbidden = new AuthorizationError('You do not have permission to manage this group');
    assertCommitteeWriteMock.mockRejectedValueOnce(forbidden);
    const { req, res, next } = buildReconcileReqRes(VALID_BODY);

    await controller.reconcileCommitteeInviteAccounts(req, res, next);

    expect(assertCommitteeWriteMock).toHaveBeenCalledWith(req, COMMITTEE_ID, 'reconcile_committee_invite_accounts');
    expect(next).toHaveBeenCalledWith(forbidden);
    expect(committeeSvc.reconcileAccountInvites).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('checks write access first, then answers with the counts only', async () => {
    committeeSvc.reconcileAccountInvites.mockResolvedValueOnce({ revoked: 1, unresolved: 0, failed: 0, email: MEMBER_EMAIL, username: 'ada-lovelace' });
    const { req, res, next } = buildReconcileReqRes(VALID_BODY);

    await controller.reconcileCommitteeInviteAccounts(req, res, next);

    expect(assertCommitteeWriteMock.mock.invocationCallOrder[0]).toBeLessThan(committeeSvc.reconcileAccountInvites.mock.invocationCallOrder[0]);
    expect(committeeSvc.reconcileAccountInvites).toHaveBeenCalledWith(req, COMMITTEE_ID, [MEMBER_EMAIL], [INVITE_ID]);
    expect(res.json).toHaveBeenCalledWith({ revoked: 1, unresolved: 0, failed: 0 });
    expect(Object.keys(res.json.mock.calls[0][0])).toEqual(['revoked', 'unresolved', 'failed']);
    expect(next).not.toHaveBeenCalled();
  });

  it('never logs the emails', async () => {
    committeeSvc.reconcileAccountInvites.mockResolvedValueOnce({ revoked: 1, unresolved: 0, failed: 0 });
    const { logger } = await import('../services/logger.service');
    const { req, res, next } = buildReconcileReqRes(VALID_BODY);

    await controller.reconcileCommitteeInviteAccounts(req, res, next);

    const logged = JSON.stringify([vi.mocked(logger.startOperation).mock.calls[0][2], vi.mocked(logger.success).mock.calls[0][3]]);
    expect(logged).toContain('"revoked":1');
    expect(logged).not.toContain('acme-motors.example');
  });

  it('sends an invite-list failure to next', async () => {
    const outage = new Error('query service unavailable');
    committeeSvc.reconcileAccountInvites.mockRejectedValueOnce(outage);
    const { req, res, next } = buildReconcileReqRes(VALID_BODY);

    await controller.reconcileCommitteeInviteAccounts(req, res, next);

    expect(next).toHaveBeenCalledWith(outage);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('CommitteeController.lookupCommitteeMemberNames (#7154)', () => {
  const EMAILS = ['ada@acme-motors.example', 'grace@acme-motors.example'];
  const RESULTS = [{ email: EMAILS[0], first_name: 'Ada', last_name: 'Lovelace', source: 'account' }];

  let controller: CommitteeController;

  function buildNamesReqRes(body: unknown, id: string = COMMITTEE_ID) {
    const req: any = { params: { id }, body, query: {}, path: '/test', log: {} };
    const res: any = { json: vi.fn(), status: vi.fn().mockReturnThis() };
    return { req, res, next: vi.fn() };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new CommitteeController();
    assertCommitteeWriteMock.mockResolvedValue(undefined);
    lookupNamesMock.mockResolvedValue(RESULTS);
  });

  it.each([
    ['a committee id that is not a UUID', { emails: EMAILS }, `${COMMITTEE_ID}/../other`, 'id'],
    ['no list', {}, COMMITTEE_ID, 'emails'],
    ['an empty list', { emails: [] }, COMMITTEE_ID, 'emails'],
    ['a string instead of a list', { emails: EMAILS[0] }, COMMITTEE_ID, 'emails'],
    ['an entry that is not an address', { emails: [EMAILS[0], 'Ada Lovelace'] }, COMMITTEE_ID, 'emails'],
    ['more than the per-request cap', { emails: Array.from({ length: 51 }, (_, i) => `p${i}@acme-motors.example`) }, COMMITTEE_ID, 'emails'],
  ])('rejects %s with a 400 before the write gate or any lookup', async (_label, body, id, field) => {
    const { req, res, next } = buildNamesReqRes(body, id);

    await controller.lookupCommitteeMemberNames(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400, validationErrors: [expect.objectContaining({ field })] }));
    expect(assertCommitteeWriteMock).not.toHaveBeenCalled();
    expect(lookupNamesMock).not.toHaveBeenCalled();
  });

  it('sends a non-writer to next with the 403 and never looks anything up', async () => {
    const forbidden = new AuthorizationError('You do not have permission to manage this group');
    assertCommitteeWriteMock.mockRejectedValueOnce(forbidden);
    const { req, res, next } = buildNamesReqRes({ emails: EMAILS });

    await controller.lookupCommitteeMemberNames(req, res, next);

    expect(assertCommitteeWriteMock).toHaveBeenCalledWith(req, COMMITTEE_ID, 'lookup_committee_member_names');
    expect(next).toHaveBeenCalledWith(forbidden);
    expect(lookupNamesMock).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('trims each address before looking it up', async () => {
    const { req, res, next } = buildNamesReqRes({ emails: [`  ${EMAILS[0]}  `, `\t${EMAILS[1]}\n`] });

    await controller.lookupCommitteeMemberNames(req, res, next);

    expect(lookupNamesMock).toHaveBeenCalledWith(req, EMAILS);
  });

  it('answers with the found names and logs counts only', async () => {
    const { logger } = await import('../services/logger.service');
    const { req, res, next } = buildNamesReqRes({ emails: EMAILS });

    await controller.lookupCommitteeMemberNames(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ results: RESULTS });
    const logged = JSON.stringify([vi.mocked(logger.startOperation).mock.calls[0][2], vi.mocked(logger.success).mock.calls[0][3]]);
    expect(logged).not.toMatch(/acme-motors|Ada|Lovelace/);
    expect(next).not.toHaveBeenCalled();
  });
});
