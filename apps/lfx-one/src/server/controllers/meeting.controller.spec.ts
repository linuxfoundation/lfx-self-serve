// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The controller reaches an Angular package through its services, which needs the compiler outside an Angular build.
import '@angular/compiler';
import type { ValidationError } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addInvitedStatusToMeeting, enrichMeetingsWithCreatedBy } from '../helpers/meeting.helper';

// Mirrors of the real `@lfx-one/shared/constants` values — the barrel is stubbed below, so these
// are what the controller under test actually reads.
const MEETING_AGENDA_MAX_LENGTH = 2000;
const MEETING_AGENDA_PROMPT_MAX_LENGTH = 1000;
const MEETING_REGISTRANT_BATCH_MAX = 100;
const MEETING_REGISTRANT_BATCH_CONCURRENCY = 5;

const MEETING_ID = 'meeting-1111';
const V2_COMMITTEE_UID = 'cmte-v2-aaaa';
const V1_COMMITTEE_SFID = 'a09v1SFIDaaaa';
const USER_TOKEN = 'user-bearer-token';
const M2M_TOKEN = 'm2m-bearer-token';

const {
  meetingSvc,
  aiSvc,
  committeeSvc,
  userSvc,
  attachRsvpSummariesMock,
  loadRsvpSummaryPatchesMock,
  resolveCommitteeV2UidsToV1IdsMock,
  resolveCommitteeV2UidMappingsMock,
  generateM2MTokenMock,
} = vi.hoisted(() => ({
  userSvc: { getUserMeetingRegistrations: vi.fn(), attachViewerRsvps: vi.fn(), loadViewerRsvps: vi.fn() },
  attachRsvpSummariesMock: vi.fn(),
  loadRsvpSummaryPatchesMock: vi.fn(),
  meetingSvc: {
    getMeetings: vi.fn(),
    getMeetingsByIds: vi.fn(),
    getMeetingById: vi.fn(),
    getMeetingRegistrants: vi.fn(),
    assertCommitteeAttributionAllowed: vi.fn(),
    canViewMeetingRoster: vi.fn(),
    getMeetingRsvps: vi.fn(),
    getMeetingRegistrantsForUser: vi.fn(),
    removeMeetingRegistrantSelf: vi.fn(),
    resendMeetingInvitationSelf: vi.fn(),
    addMeetingRegistrant: vi.fn(),
    updateMeetingRegistrant: vi.fn(),
    deleteMeetingRegistrant: vi.fn(),
    createMeetingRsvp: vi.fn(),
    updateOccurrence: vi.fn(),
    cancelOccurrence: vi.fn(),
    deleteMeeting: vi.fn(),
    uploadMeetingAttachment: vi.fn(),
    getMeetingAttachmentInfo: vi.fn(),
    updateMeetingAttachment: vi.fn(),
  },
  aiSvc: { generateMeetingAgenda: vi.fn() },
  committeeSvc: { getCommitteeBase: vi.fn(), getCommitteeMembers: vi.fn() },
  resolveCommitteeV2UidsToV1IdsMock: vi.fn(),
  resolveCommitteeV2UidMappingsMock: vi.fn(),
  generateM2MTokenMock: vi.fn(),
}));

// The `@lfx-one/shared/*` path alias isn't wired into vitest, and the controller only uses those
// imports as types — stub the barrels so their runtime module graphs never load.
vi.mock('@lfx-one/shared/interfaces', () => ({}));
// `MeetingType` is imported as a value (the controller narrows client input against
// `Object.values(MeetingType)`), so the stub has to carry the real members rather than being empty.
// Kept in sync with `MeetingType` in `packages/shared/src/enums/meeting.enum.ts` by hand — `vi.mock`
// factories are hoisted, so they can't import the real enum to derive from. A member added upstream
// and missed here shows up as a narrowing test that rejects a type the controller actually accepts,
// not as a false pass: every assertion below tests a value against the stub's own member list.
// The other members are the real enums: `isMeetingAttendeeListShared` is the real implementation and
// its constants module reads them at load.
vi.mock('@lfx-one/shared/enums', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MeetingType: {
    BOARD: 'Board',
    MAINTAINERS: 'Maintainers',
    MARKETING: 'Marketing',
    TECHNICAL: 'Technical',
    LEGAL: 'Legal',
    OTHER: 'Other',
    NONE: 'None',
  },
}));
// Literals rather than the consts above: `vi.mock` factories are hoisted, so they can't close over
// module-level bindings. Kept in sync with `MEETING_AGENDA_*`, `MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH`,
// `MEETING_REGISTRANT_BATCH_*`, `MEETING_REMOVAL_SOURCE*` and `*_CUSTOM_DURATION` in the shared constants barrel.
vi.mock('@lfx-one/shared/constants', () => ({
  HTTP_HEADERS: { ETAG: 'ETag', IF_MATCH: 'If-Match', CACHE_CONTROL: 'Cache-Control' },
  MEETING_AGENDA_MAX_LENGTH: 2000,
  MEETING_AGENDA_PROMPT_MAX_LENGTH: 1000,
  MEETING_OCCURRENCE_CANCEL_NOTE_MAX_LENGTH: 4000,
  MEETING_REGISTRANT_BATCH_MAX: 100,
  MEETING_REGISTRANT_BATCH_CONCURRENCY: 5,
  MEETING_REMOVAL_SOURCE_HEADER: 'x-lfx-removal-source',
  MEETING_REMOVAL_SOURCES: ['meeting-card', 'meeting-join', 'meetings-home'],
  MIN_CUSTOM_DURATION: 5,
  MAX_MEETING_DURATION: 600,
  MEETINGS_INCLUDE_VIEWER_RSVP: 'viewer_rsvp',
  MEETING_ID_PATTERN: /^[A-Za-z0-9_-]{1,64}$/,
  MEETING_RSVP_SUMMARIES_MAX_IDS: 50,
  USER_MEETINGS_INCLUDE_ATTENDANCE: 'attendance',
}));
// `truncateToUtf16Units` is the real implementation: the truncation assertions below are about what
// the controller sends upstream, so stubbing it would test the stub. `string.utils` has no imports of
// its own, so pulling it in directly doesn't drag the aliased barrel's graph along.
vi.mock('@lfx-one/shared/utils', async () => ({
  resolveMeetingOrganizer: vi.fn(() => null),
  isWithinHostKeyWindow: vi.fn(() => false),
  truncateToUtf16Units: (await import('../../../../../packages/shared/src/utils/string.utils')).truncateToUtf16Units,
  codePointLength: (await import('../../../../../packages/shared/src/utils/string.utils')).codePointLength,
  isMeetingAttendeeListShared: (await import('../../../../../packages/shared/src/utils/meeting-attendee-lock.utils')).isMeetingAttendeeListShared,
  isSameOccurrenceId: (await import('../../../../../packages/shared/src/utils/rsvp-calculator.util')).isSameOccurrenceId,
}));

vi.mock('../helpers/validation.helper', () => ({
  validateUidParameter: vi.fn(() => true),
  // Same contract as the real helper: a string value, or undefined for a missing or repeated key.
  getStringQueryParam: vi.fn((req: Request, name: string) => (typeof req.query[name] === 'string' ? (req.query[name] as string) : undefined)),
}));
vi.mock('../helpers/meeting.helper', () => ({
  addInvitedStatusToMeeting: vi.fn(),
  applyHostKeyVisibility: vi.fn(),
  applyOrganizerAndHostKeyResult: vi.fn(),
  enrichMeetingsWithCreatedBy: vi.fn(),
  stripHostKey: vi.fn(),
}));
vi.mock('../helpers/committee-v1-mapping.helper', () => ({
  resolveCommitteeV2UidsToV1Ids: resolveCommitteeV2UidsToV1IdsMock,
  resolveCommitteeV2UidMappings: resolveCommitteeV2UidMappingsMock,
}));
vi.mock('../utils/auth-helper', () => ({
  getEffectiveEmail: vi.fn(() => 'user@example.com'),
  getUsernameFromAuth: vi.fn(async () => null),
}));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: generateM2MTokenMock }));

vi.mock('../services/meeting.service', () => ({
  MeetingService: vi.fn(function () {
    return meetingSvc;
  }),
}));
vi.mock('../services/ai.service', () => ({
  AiService: vi.fn(function () {
    return aiSvc;
  }),
}));
vi.mock('../services/committee.service', () => ({
  CommitteeService: vi.fn(function () {
    return committeeSvc;
  }),
}));
vi.mock('../services/nats.service', () => ({
  NatsService: vi.fn(function () {
    return {};
  }),
}));
vi.mock('../services/user.service', () => ({
  UserService: vi.fn(function () {
    return userSvc;
  }),
}));
vi.mock('../helpers/meeting-attendance.helper', () => ({
  attachMeetingRsvpSummaries: attachRsvpSummariesMock,
  loadMeetingRsvpSummaryPatches: loadRsvpSummaryPatchesMock,
}));
vi.mock('../services/access-check.service', () => ({
  AccessCheckService: vi.fn(function () {
    return {};
  }),
}));
vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
    sanitize: vi.fn((value: unknown) => value),
  },
}));

/**
 * Stand-in for `ServiceValidationError`, mirroring the field the real class exposes.
 *
 * `../errors` is mocked so these tests don't drag in `BaseApiError` and the shared constants behind
 * it, but the double carries `validationErrors: ValidationError[]` — the real class's own property,
 * populated by its own factories' rules — rather than a convenient `fields` map. A double with a
 * shape of its own lets an assertion pin a contract that exists nowhere but this file: it would keep
 * passing after the production error changed.
 *
 * The two factories' `message` strings are mirrored too, and they do not agree with each other:
 * `forField` *discards* the message it is handed and reports `Validation failed for <field>`
 * instead, putting the caller's message only inside `validationErrors`, while `fromFieldErrors`
 * takes the message as its own second parameter and defaults it to `Validation failed`. Both halves
 * matter — an earlier version of this double passed `forField`'s message straight to `super()`, and
 * hard-coded `fromFieldErrors`' — so a handler reading `err.message` could pass here and report
 * something else in production, in either direction. Every `fromFieldErrors` call in this controller
 * names its own message (`RSVP data validation failed`, and so on), so the default is the arm that
 * is never taken.
 */
class FakeValidationError extends Error {
  public constructor(
    message: string,
    public readonly validationErrors: ValidationError[]
  ) {
    super(message);
  }
}
/** Only the fields the assertions read; the real class adds serialization the controller never touches. */
class FakeMicroserviceError extends Error {
  public constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
  }
}
vi.mock('../errors', () => ({
  MicroserviceError: FakeMicroserviceError,
  ServiceValidationError: {
    forField: (field: string, message: string) =>
      new FakeValidationError(`Validation failed for ${field}`, [{ field, message, code: 'FIELD_VALIDATION_ERROR' }]),
    fromFieldErrors: (fieldErrors: Record<string, string | string[]>, message = 'Validation failed') =>
      new FakeValidationError(
        message,
        Object.entries(fieldErrors).map(([field, messages]) => ({
          field,
          message: Array.isArray(messages) ? messages.join(', ') : messages,
          code: 'FIELD_VALIDATION_ERROR',
        }))
      ),
  },
}));

const { MeetingController } = await import('./meeting.controller');
// The stubbed logger, imported after the mock is registered, so the metadata assertions read the same
// object the controller writes to.
const { logger } = await import('../services/logger.service');
const { getEffectiveEmail, getUsernameFromAuth } = await import('../utils/auth-helper');

function buildRes(): Response {
  const res = {
    status: vi.fn(() => res),
    json: vi.fn(() => res),
    send: vi.fn(() => res),
    setHeader: vi.fn(() => res),
    set: vi.fn(() => res),
  } as unknown as Response;
  return res;
}

function buildReq(overrides: Partial<Request> = {}, headers: Record<string, string> = {}): Request {
  // `get` is stubbed because the registrant batch endpoints read `content-length` off the request for
  // their `request_content_length` log field. These reqs are built by hand rather than sent over HTTP, so no
  // header exists unless a test asks for one — which is also the state a chunked request arrives in,
  // and what exercises `readContentLength`'s `null` fallback.
  return {
    params: { uid: MEETING_ID },
    query: {},
    body: {},
    path: '/api/meetings',
    get: (name: string) => headers[name.toLowerCase()],
    ...overrides,
  } as unknown as Request;
}

describe('MeetingController', () => {
  let controller: InstanceType<typeof MeetingController>;
  let next: NextFunction;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new MeetingController();
    next = vi.fn();
  });

  describe('generateAgenda', () => {
    beforeEach(() => {
      aiSvc.generateMeetingAgenda.mockResolvedValue({ agenda: 'Roll call', estimatedDuration: 30 });
    });

    // GH-1464: in edit mode the rail imposes no section locking, so the organizer can reach Agenda &
    // Resources with the title cleared; the project context also resolves asynchronously. A title /
    // type / project must therefore not be requirements.
    it('generates from a free-text goal alone, with no title, type, or project', async () => {
      const req = buildReq({ body: { context: 'Plan the Q3 release' } });

      await controller.generateAgenda(req, buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(aiSvc.generateMeetingAgenda).toHaveBeenCalledWith(
        req,
        expect.objectContaining({ context: 'Plan the Q3 release', title: undefined, meetingType: undefined, projectName: undefined })
      );
    });

    it('generates from a title alone, with no goal', async () => {
      await controller.generateAgenda(buildReq({ body: { title: 'TAC Monthly' } }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(aiSvc.generateMeetingAgenda).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ title: 'TAC Monthly' }));
    });

    it('rejects only when neither a title nor a goal is provided', async () => {
      await controller.generateAgenda(buildReq({ body: { projectName: 'ASWF' } }), buildRes(), next);

      expect(aiSvc.generateMeetingAgenda).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
    });

    it('rejects a whitespace-only title and goal rather than prompting on blanks', async () => {
      await controller.generateAgenda(buildReq({ body: { title: '   ', context: '\n\t' } }), buildRes(), next);

      expect(aiSvc.generateMeetingAgenda).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
    });

    it('trims the descriptors it forwards, since both land verbatim in the prompt', async () => {
      await controller.generateAgenda(buildReq({ body: { title: '  TAC Monthly  ', context: ' Plan Q3 ' } }), buildRes(), next);

      expect(aiSvc.generateMeetingAgenda).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ title: 'TAC Monthly', context: 'Plan Q3' }));
    });

    // An over-budget descriptor is truncated, not dropped. Dropping made the endpoint's contract
    // impossible for the client to satisfy: the client guard tests for the *presence* of a title or
    // goal, so an over-budget title with no goal passed the client and then failed `!title && !context`
    // here as an unfixable "could not generate an agenda".
    it('truncates a goal that exceeds the prompt budget instead of dropping it', async () => {
      const req = buildReq({ body: { title: 'TAC Monthly', context: 'x'.repeat(MEETING_AGENDA_PROMPT_MAX_LENGTH + 50) } });

      await controller.generateAgenda(req, buildRes(), next);

      // Asserted on the actual argument rather than `objectContaining`, which would also pass if the
      // key were present with a value stripped elsewhere.
      const [, request] = aiSvc.generateMeetingAgenda.mock.calls[0];
      expect(request.context).toBe('x'.repeat(MEETING_AGENDA_PROMPT_MAX_LENGTH));
      expect(request.title).toBe('TAC Monthly');
    });

    it('truncates an over-budget title and still generates when it is the only descriptor', async () => {
      const req = buildReq({ body: { title: 'y'.repeat(MEETING_AGENDA_PROMPT_MAX_LENGTH + 50) } });

      await controller.generateAgenda(req, buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      const [, request] = aiSvc.generateMeetingAgenda.mock.calls[0];
      expect(request.title).toBe('y'.repeat(MEETING_AGENDA_PROMPT_MAX_LENGTH));
    });

    // The controller used to drop maxCharacters, so the client's agenda cap never reached the model.
    it('forwards the caller-supplied maxCharacters cap', async () => {
      await controller.generateAgenda(buildReq({ body: { title: 'TAC Monthly', maxCharacters: 1200 } }), buildRes(), next);

      expect(aiSvc.generateMeetingAgenda).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ maxCharacters: 1200 }));
    });

    // maxCharacters reaches the model twice — as the response schema's maxLength and inside the
    // prompt — so an unvalidated body value would surface as an opaque upstream failure.
    it.each([
      ['a non-numeric value', 'abc', MEETING_AGENDA_MAX_LENGTH],
      ['an absent value', undefined, MEETING_AGENDA_MAX_LENGTH],
      ['a value above the agenda cap', MEETING_AGENDA_MAX_LENGTH + 500, MEETING_AGENDA_MAX_LENGTH],
      ['a negative value', -1, MEETING_AGENDA_MAX_LENGTH],
      ['a zero cap', 0, MEETING_AGENDA_MAX_LENGTH],
      ['a fractional value', 900.7, 900],
    ])('resolves %s to a usable agenda cap', async (_label, supplied, expected) => {
      await controller.generateAgenda(buildReq({ body: { title: 'TAC Monthly', maxCharacters: supplied } }), buildRes(), next);

      expect(aiSvc.generateMeetingAgenda).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ maxCharacters: expected }));
    });

    // `meetingType` is the one prompt input with a closed value set, and it lands in two log lines
    // (this route's start line and `AiService`'s own) plus the prompt. Narrowing to the enum bounds all
    // three at once — a 15mb string on a route behind `express.json({ limit: '15mb' })` would otherwise
    // reach CloudWatch verbatim, and `getMeetingTypeDescription` falls back to a generic descriptor for
    // anything off the enum anyway, so an unrecognized value carries no signal worth keeping.
    it('forwards a recognized meeting type verbatim', async () => {
      await controller.generateAgenda(buildReq({ body: { title: 'TAC Monthly', meetingType: 'Technical' } }), buildRes(), next);

      expect(aiSvc.generateMeetingAgenda).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ meetingType: 'Technical' }));
    });

    it.each([
      ['an unrecognized string', 'Definitely Not A Meeting Type'],
      ['an oversized string', 'z'.repeat(50_000)],
      ['a non-string value', { toString: (): string => 'Technical' }],
    ])('drops %s rather than logging or prompting on it', async (_label, supplied) => {
      const req = buildReq({ body: { title: 'TAC Monthly', meetingType: supplied } });

      await controller.generateAgenda(req, buildRes(), next);

      const [, request] = aiSvc.generateMeetingAgenda.mock.calls[0];
      expect(request.meetingType).toBeUndefined();
      // Dropped, not truncated: a prefix of an invalid type is still an invalid type.
      expect(logger.startOperation).toHaveBeenCalledWith(req, 'generate_agenda', expect.objectContaining({ meeting_type: null }));
    });
  });

  describe('addMeetingRegistrants', () => {
    beforeEach(() => {
      meetingSvc.addMeetingRegistrant.mockImplementation((_req: Request, registrant: Record<string, unknown>) => Promise.resolve(registrant));
      // Committee attribution is allowlisted against the meeting's own committees, so the meeting has
      // to actually carry the group the request attributes a guest to.
      meetingSvc.getMeetingById.mockResolvedValue({ committees: [{ uid: V2_COMMITTEE_UID }] });
    });

    // lfx-self-serve-ops#1514: lfx-v2-meeting-service owns the v2→v1 translation for this field
    // internally (CreateRegistrant/UpdateRegistrant call mapCommitteeFieldV2ToV1 on whatever
    // committee_uid they receive, and translate the response back to v2). Substituting the v1 SFID
    // here too, as this used to, was a double translation: upstream's own resolver then tried to
    // translate the already-v1 SFID as if it were still v2, which can never succeed, and surfaced
    // in production as "invalid ID: mapping not found for committee.uid.<v1_sfid>". The resolution
    // lookup itself still runs (and still gates a committee with no v1 counterpart) — only the
    // substitution of its resolved value is gone.
    it('forwards a group guest committee_uid as the v2 UID once it resolves, instead of substituting the v1 SFID', async () => {
      resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map([[V2_COMMITTEE_UID, V1_COMMITTEE_SFID]]), confirmedUnresolved: new Set() });
      const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: V2_COMMITTEE_UID }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(meetingSvc.addMeetingRegistrant).toHaveBeenCalledWith(req, expect.objectContaining({ committee_uid: V2_COMMITTEE_UID }));
    });

    // A caller can attribute a guest to any committee UID it likes; only the ones the meeting is
    // actually scoped to may be resolved, or the lookup becomes an unauthorized cross-project read.
    it('strips a committee_uid the meeting is not scoped to without looking it up', async () => {
      const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: 'cmte-v2-someone-elses' }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(resolveCommitteeV2UidMappingsMock).not.toHaveBeenCalled();
      const [, forwarded] = meetingSvc.addMeetingRegistrant.mock.calls[0];
      expect(forwarded).not.toHaveProperty('committee_uid');
    });

    // An unknown allowlist fails the batch rather than downgrading it: nothing has been written yet,
    // and a 201 that silently dropped every group attribution has no recovery path (the update
    // contract carries no `committee_uid`).
    it('fails the batch when the meeting committees cannot be loaded', async () => {
      const upstreamError = new Error('upstream down');
      meetingSvc.getMeetingById.mockRejectedValue(upstreamError);
      const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: V2_COMMITTEE_UID }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(next).toHaveBeenCalledWith(upstreamError);
      expect(meetingSvc.addMeetingRegistrant).not.toHaveBeenCalled();
    });

    // The key is deleted, not nulled: upstream declares `committee_uid` a non-nullable optional
    // `string`, so omission is on-contract and an explicit `null` is not.
    it('strips a confirmed-unresolvable committee_uid rather than forwarding a v2 UID upstream', async () => {
      resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map(), confirmedUnresolved: new Set([V2_COMMITTEE_UID]) });
      const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: V2_COMMITTEE_UID }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      const [, forwarded] = meetingSvc.addMeetingRegistrant.mock.calls[0];
      expect(forwarded).not.toHaveProperty('committee_uid');
    });

    // The counterpart to the test above, and the reason the two are told apart at all: "no v1
    // counterpart exists" is permanent and degrades, while "the lookup didn't answer" is transient.
    // Downgrading the second writes a `direct` row and answers 201, and the update contract declares
    // no `committee_uid` to repair it with — so it has to fail before the first write instead.
    it('fails the batch when an allowlisted committee_uid lookup is indeterminate', async () => {
      resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map(), confirmedUnresolved: new Set() });
      const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: V2_COMMITTEE_UID }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(meetingSvc.addMeetingRegistrant).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 503 }));
    });

    it('drops a client-sent null committee_uid instead of proxying it upstream', async () => {
      const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: null }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      const [, forwarded] = meetingSvc.addMeetingRegistrant.mock.calls[0];
      expect(forwarded).not.toHaveProperty('committee_uid');
    });

    // PCC-1745: the strip above used to be silent — the organizer saw "added" and had no way to know
    // the guest was not linked to the group they picked. The response now names those guests.
    describe('guests added without their group (PCC-1745)', () => {
      beforeEach(() => {
        meetingSvc.getMeetingById.mockResolvedValue({ project_uid: 'proj-1', committees: [{ uid: V2_COMMITTEE_UID, name: 'Security WG' }] });
      });

      it('reports guests whose group has no v1 counterpart and logs the occurrence', async () => {
        resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map(), confirmedUnresolved: new Set([V2_COMMITTEE_UID]) });
        const res = buildRes();
        const req = buildReq({
          body: [
            { email: 'a@example.com', committee_uid: V2_COMMITTEE_UID },
            { email: 'b@example.com', committee_uid: V2_COMMITTEE_UID },
            { email: 'c@example.com' },
          ],
        });

        await controller.addMeetingRegistrants(req, res, next);

        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({
            without_group: [
              { email: 'a@example.com', committee_uid: V2_COMMITTEE_UID, committee_name: 'Security WG' },
              { email: 'b@example.com', committee_uid: V2_COMMITTEE_UID, committee_name: 'Security WG' },
            ],
          })
        );
        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'add_meeting_registrants',
          'Guests added without their group',
          expect.objectContaining({
            project_uid: 'proj-1',
            guest_count: 2,
            no_v1_mapping_count: 2,
            not_in_meeting_count: 0,
            group_uids: [V2_COMMITTEE_UID],
          })
        );
      });

      it('reports a guest picked from a group that is not on the meeting, without logging the client UID', async () => {
        const res = buildRes();
        const req = buildReq({ body: [{ email: 'a@example.com', committee_uid: 'cmte-v2-someone-elses' }] });

        await controller.addMeetingRegistrants(req, res, next);

        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ without_group: [{ email: 'a@example.com', committee_uid: 'cmte-v2-someone-elses' }] }));
        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'add_meeting_registrants',
          'Guests added without their group',
          expect.objectContaining({ not_in_meeting_count: 1, no_v1_mapping_count: 0, group_uids: [] })
        );
      });

      it('does not report a guest whose add failed, since that row is already in failures', async () => {
        resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map(), confirmedUnresolved: new Set([V2_COMMITTEE_UID]) });
        meetingSvc.addMeetingRegistrant.mockImplementation((_req: Request, registrant: { email: string }) =>
          registrant.email === 'a@example.com' ? Promise.reject(new Error('duplicate')) : Promise.resolve(registrant)
        );
        const res = buildRes();
        const req = buildReq({
          body: [
            { email: 'a@example.com', committee_uid: V2_COMMITTEE_UID },
            { email: 'b@example.com', committee_uid: V2_COMMITTEE_UID },
          ],
        });

        await controller.addMeetingRegistrants(req, res, next);

        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ without_group: [{ email: 'b@example.com', committee_uid: V2_COMMITTEE_UID, committee_name: 'Security WG' }] })
        );
      });

      it('builds the log from the guests that were added, not the ones whose add failed', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({
          project_uid: 'proj-1',
          committees: [
            { uid: V2_COMMITTEE_UID, name: 'Security WG' },
            { uid: 'cmte-v2-other', name: 'Other WG' },
          ],
        });
        resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map(), confirmedUnresolved: new Set([V2_COMMITTEE_UID, 'cmte-v2-other']) });
        meetingSvc.addMeetingRegistrant.mockImplementation((_req: Request, registrant: { email: string }) =>
          registrant.email === 'a@example.com' ? Promise.reject(new Error('duplicate')) : Promise.resolve(registrant)
        );
        const req = buildReq({
          body: [
            { email: 'a@example.com', committee_uid: 'cmte-v2-other' },
            { email: 'b@example.com', committee_uid: V2_COMMITTEE_UID },
            { email: 'c@example.com', committee_uid: 'cmte-v2-not-on-meeting' },
          ],
        });

        await controller.addMeetingRegistrants(req, buildRes(), next);

        expect(logger.warning).toHaveBeenCalledWith(
          req,
          'add_meeting_registrants',
          'Guests added without their group',
          expect.objectContaining({ guest_count: 2, no_v1_mapping_count: 1, not_in_meeting_count: 1, group_uids: [V2_COMMITTEE_UID] })
        );
      });

      it('leaves without_group off when every group guest kept their group, and for a null committee_uid', async () => {
        resolveCommitteeV2UidMappingsMock.mockResolvedValue({ resolved: new Map([[V2_COMMITTEE_UID, V1_COMMITTEE_SFID]]), confirmedUnresolved: new Set() });
        const res = buildRes();
        const req = buildReq({
          body: [
            { email: 'a@example.com', committee_uid: V2_COMMITTEE_UID },
            { email: 'b@example.com', committee_uid: null },
          ],
        });

        await controller.addMeetingRegistrants(req, res, next);

        expect(res.json).toHaveBeenCalledWith(expect.not.objectContaining({ without_group: expect.anything() }));
        expect(logger.warning).not.toHaveBeenCalledWith(req, 'add_meeting_registrants', 'Guests added without their group', expect.anything());
      });
    });

    it('skips the mapping lookup entirely for directly-added guests', async () => {
      const req = buildReq({ body: [{ email: 'a@example.com' }] });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(resolveCommitteeV2UidMappingsMock).not.toHaveBeenCalled();
      expect(meetingSvc.addMeetingRegistrant).toHaveBeenCalledWith(req, expect.objectContaining({ email: 'a@example.com' }));
    });

    // Same unprotected position as the update endpoint's body map — see the note there.
    it('rejects a non-array body as a validation error rather than throwing', async () => {
      const req = buildReq({ body: { email: 'a@example.com' } });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
      expect(meetingSvc.addMeetingRegistrant).not.toHaveBeenCalled();
    });

    // `email` is the only identity a new registrant has, and the per-failure log line is keyed by it —
    // so an entry without one used to reach upstream as a create with a literal `{}` body (the mapper
    // deletes the `meeting_id` added here) and be logged against `undefined`. Spreading `null` is
    // legal, so the mapping itself never threw; the entry just stopped looking empty once
    // `meeting_id` was added.
    //
    // The asserted field name is what distinguishes the email guard from the two checks that run
    // before it — without it these cases would keep passing if the guard were deleted.
    it.each([
      ['a null entry', [null]],
      ['an empty object', [{}]],
      ['a blank email', [{ email: '   ' }]],
      ['a non-string email', [{ email: 42 }]],
    ])('rejects %s rather than creating a registrant with no email', async (_label, body) => {
      const req = buildReq({ body });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(next).not.toHaveBeenCalledWith(expect.any(TypeError));
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrants.email' })] }));
      expect(meetingSvc.addMeetingRegistrant).not.toHaveBeenCalled();
    });

    it('records the declared content length on the operation when the request carries the header', async () => {
      const req = buildReq({ body: [{ email: 'a@example.com' }] }, { 'content-length': '2048' });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(logger.startOperation).toHaveBeenCalledWith(req, 'add_meeting_registrants', expect.objectContaining({ request_content_length: 2048 }));
    });

    // `null`, not `0`: a chunked request omits the header, and logging it as `0` would make it
    // indistinguishable from a declared empty body. The empty-string case is the one that regresses
    // silently — `Number('')` is `0`, so a header that arrives blank lands on exactly the value the
    // `null` exists to stay distinct from — and the malformed cases would otherwise log a byte count
    // no real request can produce.
    //
    // The last two rows are all digits, so they clear a shape check and still can't be logged
    // honestly: past `2^53 - 1` the parsed number is no longer the one the header carried, and a long
    // enough run overflows to `Infinity`, which `JSON.stringify` writes as `null` anyway — the same
    // log line as an absent header, arrived at by accident rather than by the guard.
    it.each([
      ['declares none', undefined],
      ['sends an empty header', ''],
      ['sends a whitespace-only header', '   '],
      ['sends a non-numeric header', 'abc'],
      ['sends a negative header', '-1'],
      ['sends a fractional header', '12.5'],
      ['sends a hexadecimal header', '0x10'],
      ['sends an exponent-notation header', '1e3'],
      ['sends a signed header', '+8'],
      ['sends a header past the safe integer range', '9007199254740993'],
      ['sends a header long enough to overflow to Infinity', '9'.repeat(400)],
    ])('records a null content length when the request %s', async (_label, header) => {
      const req = buildReq({ body: [{ email: 'a@example.com' }] }, header === undefined ? {} : { 'content-length': header });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      expect(logger.startOperation).toHaveBeenCalledWith(req, 'add_meeting_registrants', expect.objectContaining({ request_content_length: null }));
    });

    it('records a zero content length when the request explicitly declares one', async () => {
      const req = buildReq({ body: [{ email: 'a@example.com' }] }, { 'content-length': '0' });

      await controller.addMeetingRegistrants(req, buildRes(), next);

      // A declared `0` is a measurement, not a missing header, so it is kept as `0` — that is the
      // distinction the `null` above is protecting.
      expect(logger.startOperation).toHaveBeenCalledWith(req, 'add_meeting_registrants', expect.objectContaining({ request_content_length: 0 }));
    });

    // lfx-self-serve-ops#439: each entry is one upstream write, so an over-long array is refused before
    // the meeting is loaded or any registrant is created. The rows carry a committee_uid so the meeting
    // lookup would run if the cap didn't come first.
    it('rejects more than the batch maximum before loading the meeting or creating anyone', async () => {
      const body = Array.from({ length: MEETING_REGISTRANT_BATCH_MAX + 1 }, (_, i) => ({ email: `guest-${i}@example.com`, committee_uid: V2_COMMITTEE_UID }));

      await controller.addMeetingRegistrants(buildReq({ body }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrants' })] }));
      expect(meetingSvc.getMeetingById).not.toHaveBeenCalled();
      expect(meetingSvc.addMeetingRegistrant).not.toHaveBeenCalled();
    });

    it('processes a batch of exactly the maximum', async () => {
      const body = Array.from({ length: MEETING_REGISTRANT_BATCH_MAX }, (_, i) => ({ email: `guest-${i}@example.com` }));

      await controller.addMeetingRegistrants(buildReq({ body }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.addMeetingRegistrant).toHaveBeenCalledTimes(MEETING_REGISTRANT_BATCH_MAX);
    });
  });

  describe('updateMeetingRegistrants', () => {
    // The edit endpoint is the one path that isn't allowlisted against the meeting's committees —
    // `UpdateMeetingRegistrantRequest` declares no `committee_uid`, but that's a compile-time
    // guarantee and `req.body` is untyped JSON that the service forwards key-for-key.
    it('strips a runtime committee_uid instead of forwarding it upstream', async () => {
      meetingSvc.updateMeetingRegistrant.mockImplementation((_req: Request, _uid: string, _regUid: string, changes: Record<string, unknown>) =>
        Promise.resolve(changes)
      );
      const req = buildReq({ body: [{ uid: 'reg-1', changes: { email: 'a@example.com', committee_uid: V1_COMMITTEE_SFID } }] });

      await controller.updateMeetingRegistrants(req, buildRes(), next);

      const [, , , forwarded] = meetingSvc.updateMeetingRegistrant.mock.calls[0];
      expect(forwarded).not.toHaveProperty('committee_uid');
      expect(forwarded).toMatchObject({ email: 'a@example.com', meeting_id: MEETING_ID });
    });

    // The body map runs before `startOperation` and outside the `try`, and `routes/meetings.route.ts`
    // registers a bare async arrow that Express 4 does not catch — so a throw here is an unhandled
    // rejection that kills the SSR worker with no log line at all. `changes` and the array-ness of the
    // body are compile-time guarantees only; every body below is reachable over HTTP.
    //
    // Rejected rather than forwarded, and both halves matter. Not throwing is the unhandled-rejection
    // guarantee; the 400 is what stops an entry with nothing to apply from reaching upstream as a
    // `PUT .../registrants/reg-1` carrying a literal `{}` — an empty write whose field semantics are
    // ITX's to define, echoed back to the client as the "updated" registrant.
    // Each case asserts `registrants.changes` specifically. Asserting only `FakeValidationError`
    // would let a case pass on one of the two checks that run first — `[null]` in particular is
    // rejected for its missing UID and never reaches this guard at all, which is why it's a separate
    // test below rather than a row here.
    it.each([
      ['omits changes', [{ uid: 'reg-1' }]],
      ['sends an empty changes object', [{ uid: 'reg-1', changes: {} }]],
      // `Object.keys('ab')` is `['0', '1']`, so a primitive would count as two changes if the guard
      // read keys without checking the type first.
      ['sends a primitive as changes', [{ uid: 'reg-1', changes: 'ab' }]],
      // `committee_uid` is stripped before forwarding, so an entry carrying only that key still
      // forwards an empty write.
      ['sends only a committee_uid', [{ uid: 'reg-1', changes: { committee_uid: V1_COMMITTEE_SFID } }]],
      // The three keys below survive `stripCommitteeUid` but not `toUpstreamRegistrantBody`:
      // `meeting_id` is absent from its allowlist, and the renamed fields are dropped when nullish.
      // Counting raw keys let all three through the guard and into the empty `PUT` it exists to
      // reject.
      ['sends only a meeting_id', [{ uid: 'reg-1', changes: { meeting_id: MEETING_ID } }]],
      ['sends only a null org_name', [{ uid: 'reg-1', changes: { org_name: null } }]],
      ['sends only nullish renamed fields', [{ uid: 'reg-1', changes: { org_name: null, avatar_url: undefined, occurrence_id: null } }]],
      // Undeclared keys are the case the allowlist added: `req.body` is untyped JSON, so a client
      // can name anything. Under the old denylist the mapper forwarded whatever it didn't recognise
      // and this guard counted it, so `{ uid: 'other' }` produced a `PUT` carrying a client-chosen
      // identity. Now neither list contains the key and both agree it changes nothing.
      ['sends only keys no request shape declares', [{ uid: 'reg-1', changes: { uid: 'other', totally_made_up: 'x' } }]],
      // `linkedin_profile` is the inverse case: the mapper *does* forward it, deliberately and under
      // its own name, but ITX declares no such field, so Goa discards the key and the `PUT` applies
      // nothing. Being on the passthrough allowlist used to be enough to clear this guard, which made
      // it the one remaining spelling of the empty write the guard exists to reject.
      ['sends only a linkedin_profile', [{ uid: 'reg-1', changes: { linkedin_profile: 'https://in.example/alice' } }]],
    ])('rejects an entry that %s instead of forwarding an empty write', async (_label, body) => {
      const req = buildReq({ body });

      await controller.updateMeetingRegistrants(req, buildRes(), next);

      expect(next).not.toHaveBeenCalledWith(expect.any(TypeError));
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrants.changes' })] }));
      expect(meetingSvc.updateMeetingRegistrant).not.toHaveBeenCalled();
    });

    // The body map reads the entry rather than spreading it — `update?.uid ?? ''` and
    // `stripCommitteeUid(update?.changes)`, both null-safe — so a `null` entry doesn't throw. It
    // simply arrives with an empty UID, and the UID check is what turns it away.
    it('rejects a null entry on the missing-UID check rather than throwing', async () => {
      const req = buildReq({ body: [null] });

      await controller.updateMeetingRegistrants(req, buildRes(), next);

      expect(next).not.toHaveBeenCalledWith(expect.any(TypeError));
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrants.uid' })] }));
      expect(meetingSvc.updateMeetingRegistrant).not.toHaveBeenCalled();
    });

    // A non-nullish value on a renamed field is a real change, so the guard has to let it through —
    // the drop list is about nullish values, not about the keys themselves.
    it('forwards an entry whose only change is a renamed field with a value', async () => {
      const req = buildReq({ body: [{ uid: 'reg-1', changes: { org_name: 'Acme' } }] });

      await controller.updateMeetingRegistrants(req, buildRes(), next);

      expect(next).not.toHaveBeenCalledWith(expect.any(FakeValidationError));
      expect(meetingSvc.updateMeetingRegistrant).toHaveBeenCalledWith(req, MEETING_ID, 'reg-1', expect.objectContaining({ org_name: 'Acme' }));
    });

    // The exclusion is about counting, not about forwarding: `linkedin_profile` still travels in the
    // outbound body so the day ITX declares it nothing has to change. What it must not do is make an
    // otherwise-empty update look like a change, and it must not suppress one that carries a real key
    // alongside it.
    it('forwards a linkedin_profile that rides along with a change that does land', async () => {
      const req = buildReq({ body: [{ uid: 'reg-1', changes: { linkedin_profile: 'https://in.example/alice', first_name: 'Alice' } }] });

      await controller.updateMeetingRegistrants(req, buildRes(), next);

      expect(next).not.toHaveBeenCalledWith(expect.any(FakeValidationError));
      expect(meetingSvc.updateMeetingRegistrant).toHaveBeenCalledWith(
        req,
        MEETING_ID,
        'reg-1',
        expect.objectContaining({ first_name: 'Alice', linkedin_profile: 'https://in.example/alice' })
      );
    });

    it('rejects a non-array body as a validation error rather than throwing', async () => {
      const req = buildReq({ body: { uid: 'reg-1' } });

      await controller.updateMeetingRegistrants(req, buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
      expect(meetingSvc.updateMeetingRegistrant).not.toHaveBeenCalled();
    });

    it('rejects more than the batch maximum before updating anyone', async () => {
      const body = Array.from({ length: MEETING_REGISTRANT_BATCH_MAX + 1 }, (_, i) => ({ uid: `reg-${i}`, changes: { first_name: 'Alice' } }));

      await controller.updateMeetingRegistrants(buildReq({ body }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrants' })] }));
      expect(meetingSvc.updateMeetingRegistrant).not.toHaveBeenCalled();
    });

    it('processes a batch of exactly the maximum', async () => {
      meetingSvc.updateMeetingRegistrant.mockImplementation((_req: Request, _uid: string, regUid: string) => Promise.resolve({ uid: regUid }));
      const body = Array.from({ length: MEETING_REGISTRANT_BATCH_MAX }, (_, i) => ({ uid: `reg-${i}`, changes: { first_name: 'Alice' } }));

      await controller.updateMeetingRegistrants(buildReq({ body }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.updateMeetingRegistrant).toHaveBeenCalledTimes(MEETING_REGISTRANT_BATCH_MAX);
    });
  });

  describe('deleteMeetingRegistrants', () => {
    const uids = (count: number): string[] => Array.from({ length: count }, (_, i) => `reg-${i}`);

    /** Resolves each delete on a later macrotask and records how many were in flight at once. */
    function trackInFlight(rejectUid?: (registrantUid: string) => Error | undefined): { maxInFlight: () => number } {
      let inFlight = 0;
      let maxInFlight = 0;
      meetingSvc.deleteMeetingRegistrant.mockImplementation(async (_req: Request, _uid: string, registrantUid: string) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 0));
        inFlight -= 1;
        const error = rejectUid?.(registrantUid);
        if (error) throw error;
      });
      return { maxInFlight: () => maxInFlight };
    }

    beforeEach(() => {
      meetingSvc.deleteMeetingRegistrant.mockResolvedValue(undefined);
    });

    it('rejects more than the batch maximum before deleting anyone', async () => {
      await controller.deleteMeetingRegistrants(buildReq({ body: uids(MEETING_REGISTRANT_BATCH_MAX + 1) }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrantUids' })] }));
      expect(meetingSvc.deleteMeetingRegistrant).not.toHaveBeenCalled();
    });

    it.each([
      ['a string', 'reg-0,reg-1'],
      ['an object with a length', { length: 2, 0: 'reg-0', 1: 'reg-1' }],
    ])('rejects %s body without counting it as registrants', async (_label, body) => {
      const req = buildReq({ body });

      await controller.deleteMeetingRegistrants(req, buildRes(), next);

      expect(logger.startOperation).toHaveBeenCalledWith(req, 'delete_meeting_registrants', expect.objectContaining({ registrant_count: 0 }));
      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'registrantUids', message: 'Array of registrant UIDs is required' })] })
      );
      expect(meetingSvc.deleteMeetingRegistrant).not.toHaveBeenCalled();
    });

    it('processes a batch of exactly the maximum', async () => {
      await controller.deleteMeetingRegistrants(buildReq({ body: uids(MEETING_REGISTRANT_BATCH_MAX) }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.deleteMeetingRegistrant).toHaveBeenCalledTimes(MEETING_REGISTRANT_BATCH_MAX);
    });

    // The header is read instead of re-serializing a body that hasn't been validated yet.
    it('records the declared content length rather than re-serializing the body', async () => {
      const req = buildReq({ body: uids(2) }, { 'content-length': '512' });

      await controller.deleteMeetingRegistrants(req, buildRes(), next);

      expect(logger.startOperation).toHaveBeenCalledWith(req, 'delete_meeting_registrants', expect.not.objectContaining({ body_size: expect.anything() }));
      expect(logger.startOperation).toHaveBeenCalledWith(req, 'delete_meeting_registrants', expect.objectContaining({ request_content_length: 512 }));
    });

    // lfx-self-serve-ops#439: the remaining items used to be fired all at once.
    it('never has more than the concurrency limit of upstream deletes in flight', async () => {
      const tracker = trackInFlight();
      const res = buildRes();

      await controller.deleteMeetingRegistrants(buildReq({ body: uids(MEETING_REGISTRANT_BATCH_MAX) }), res, next);

      expect(tracker.maxInFlight()).toBeLessThanOrEqual(MEETING_REGISTRANT_BATCH_CONCURRENCY);
      expect(meetingSvc.deleteMeetingRegistrant).toHaveBeenCalledTimes(MEETING_REGISTRANT_BATCH_MAX);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ summary: { total: MEETING_REGISTRANT_BATCH_MAX, successful: MEETING_REGISTRANT_BATCH_MAX, failed: 0 } })
      );
    });

    it('keeps the concurrency limit on the path where the first item fails with a non-403 error', async () => {
      const tracker = trackInFlight((registrantUid) => (registrantUid === 'reg-0' ? Object.assign(new Error('upstream down'), { status: 502 }) : undefined));
      const res = buildRes();

      await controller.deleteMeetingRegistrants(buildReq({ body: uids(MEETING_REGISTRANT_BATCH_MAX) }), res, next);

      expect(tracker.maxInFlight()).toBeLessThanOrEqual(MEETING_REGISTRANT_BATCH_CONCURRENCY);
      expect(meetingSvc.deleteMeetingRegistrant).toHaveBeenCalledTimes(MEETING_REGISTRANT_BATCH_MAX);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ summary: { total: MEETING_REGISTRANT_BATCH_MAX, successful: MEETING_REGISTRANT_BATCH_MAX - 1, failed: 1 } })
      );
    });

    it('still fails the whole request when the first item is forbidden', async () => {
      const forbidden = Object.assign(new Error('Forbidden'), { status: 403 });
      meetingSvc.deleteMeetingRegistrant.mockRejectedValueOnce(forbidden);

      await controller.deleteMeetingRegistrants(buildReq({ body: uids(10) }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(forbidden);
      expect(meetingSvc.deleteMeetingRegistrant).toHaveBeenCalledTimes(1);
    });

    // `createBatchResponse` pairs results with inputs by index, so the sliced fan-out has to keep
    // input order for a failure to be reported against the right registrant.
    it('reports a failure against the input that failed', async () => {
      trackInFlight((registrantUid) => (registrantUid === 'reg-7' ? new Error('Not found') : undefined));
      const res = buildRes();

      await controller.deleteMeetingRegistrants(buildReq({ body: uids(12) }), res, next);

      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          failures: [expect.objectContaining({ input: 'reg-7', error: expect.objectContaining({ message: 'Not found' }) })],
          summary: { total: 12, successful: 11, failed: 1 },
        })
      );
    });
  });

  describe('getMeetingById', () => {
    const meeting = { id: MEETING_ID, uid: MEETING_ID, title: 'Weekly sync', project_uid: 'p-1' };

    beforeEach(() => {
      vi.mocked(addInvitedStatusToMeeting).mockResolvedValue(meeting as never);
      vi.mocked(enrichMeetingsWithCreatedBy).mockResolvedValue([meeting] as never);
    });

    it('returns the meeting revision as the ETag and refuses browser caching of the body', async () => {
      meetingSvc.getMeetingById.mockImplementationOnce(async (_req, _uid, _type, options) => {
        options.onEtag('4');
        return meeting;
      });
      const res = buildRes();

      await controller.getMeetingById(buildReq(), res, next);

      expect(res.set).toHaveBeenCalledWith('ETag', '4');
      expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(res.json).toHaveBeenCalledWith(meeting);
    });

    it('sets neither header when upstream sent no ETag', async () => {
      meetingSvc.getMeetingById.mockResolvedValueOnce(meeting);
      const res = buildRes();

      await controller.getMeetingById(buildReq(), res, next);

      expect(res.set).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(meeting);
    });
  });

  describe('getMeetingRegistrants', () => {
    const registrant = { uid: 'reg-1', email: 'a@example.com', committee_uid: V1_COMMITTEE_SFID };

    beforeEach(() => {
      meetingSvc.getMeetingRegistrants.mockResolvedValue([{ ...registrant }]);
      meetingSvc.canViewMeetingRoster.mockResolvedValue(true);
      meetingSvc.assertCommitteeAttributionAllowed.mockResolvedValue(undefined);
      meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, committees: [{ uid: V2_COMMITTEE_UID }] });
      resolveCommitteeV2UidsToV1IdsMock.mockResolvedValue(new Map([[V2_COMMITTEE_UID, V1_COMMITTEE_SFID]]));
      committeeSvc.getCommitteeBase.mockResolvedValue({ uid: V2_COMMITTEE_UID, name: 'TAC', category: 'Technical' });
      committeeSvc.getCommitteeMembers.mockResolvedValue([{ email: 'a@example.com', role: { name: 'Chair' }, voting: { status: 'Voting Rep' } }]);
    });

    // GH-1463: the composer's Guests rows render a "via [Group]" chip, which needs this metadata at
    // open time — the plain projection omits it.
    it('enriches committee metadata when include_committee=true', async () => {
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq({ query: { include_committee: 'true' } }), res, next);

      expect(res.json).toHaveBeenCalledWith([expect.objectContaining({ committee_name: 'TAC', committee_role: 'Chair', committee_category: 'Technical' })]);
    });

    // Upstream stores the v1 SFID, but every client-side comparison (and the create path) works in
    // v2 UIDs — handing back the SFID would make one field mean two things by direction.
    it('normalizes the enriched committee_uid from the v1 SFID back to the v2 UID', async () => {
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq({ query: { include_committee: 'true' } }), res, next);

      expect(res.json).toHaveBeenCalledWith([expect.objectContaining({ committee_uid: V2_COMMITTEE_UID })]);
    });

    // The rows on this branch come back on the caller's own bearer token, and the query service
    // applies no per-user filtering to `v1_meeting_registrant` — so the only thing standing between
    // a non-organizer replaying this URL with `include_committee=true` and the committee attribution
    // is this check. A denial has to leave the roster intact and the attribution off it: this
    // listing's contract is that it may come back short, not that it errors.
    it('withholds the attribution from a caller who is not an organizer, rows and all', async () => {
      meetingSvc.assertCommitteeAttributionAllowed.mockRejectedValue(new Error('not an organizer'));
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq({ query: { include_committee: 'true' } }), res, next);

      expect(meetingSvc.getMeetingById).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([registrant]);
    });

    // The tolerant listing reads on the caller's own token, and query-service FGA lets anyone who
    // can view the meeting list its registrants, so the guest-visibility rule has to hold here.
    it('returns no rows to a caller who may not see the guests', async () => {
      meetingSvc.canViewMeetingRoster.mockResolvedValue(false);
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq(), res, next);

      expect(meetingSvc.getMeetingRegistrants).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([]);
    });

    it('hides the rows rather than erroring when the visibility check cannot be resolved', async () => {
      meetingSvc.canViewMeetingRoster.mockRejectedValue(new Error('access-check timeout'));
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq(), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.getMeetingRegistrants).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([]);
    });

    it('leaves registrants unenriched by default, without fetching the meeting', async () => {
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq(), res, next);

      expect(meetingSvc.getMeetingById).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([registrant]);
    });

    it('degrades to unenriched rows when the meeting fetch fails', async () => {
      meetingSvc.getMeetingById.mockRejectedValue(new Error('upstream down'));
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq({ query: { include_committee: 'true' } }), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([registrant]);
    });

    // `getCommitteeBase` is a committee-service read gated on the caller being a committee reader,
    // so an organizer who is not one gets nothing back from it. The meeting's own committee entry
    // already carries the name (`getMeetingById` resolves it off the query service), which is what
    // keeps the "via [Group]" chip rendering for them.
    it('names the group from the meeting when the caller cannot read the committee itself', async () => {
      meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, committees: [{ uid: V2_COMMITTEE_UID, name: 'TAC' }] });
      committeeSvc.getCommitteeBase.mockRejectedValue(new Error('forbidden'));
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq({ query: { include_committee: 'true' } }), res, next);

      expect(res.json).toHaveBeenCalledWith([expect.objectContaining({ committee_name: 'TAC' })]);
    });

    // The fallback is a name only. Role, voting status and appointment come off the committee's
    // member records, and those stay gated on the caller's own token — a chip that says which group
    // someone came in with is not a licence to read that group's roster.
    it('leaves the member-level committee fields empty for that same caller', async () => {
      meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, committees: [{ uid: V2_COMMITTEE_UID, name: 'TAC' }] });
      committeeSvc.getCommitteeBase.mockRejectedValue(new Error('forbidden'));
      committeeSvc.getCommitteeMembers.mockRejectedValue(new Error('forbidden'));
      const res = buildRes();

      await controller.getMeetingRegistrants(buildReq({ query: { include_committee: 'true' } }), res, next);

      expect(res.json).toHaveBeenCalledWith([
        expect.objectContaining({ committee_name: 'TAC', committee_role: null, committee_voting_status: null, committee_appointed_by: null }),
      ]);
    });
  });

  describe('getMeetingRsvps', () => {
    const rsvp = { id: 'rsvp-1', registrant_id: 'reg-1', response: 'accepted' };

    beforeEach(() => {
      meetingSvc.getMeetingRsvps.mockResolvedValue([rsvp]);
    });

    it('returns the RSVPs to a caller who may see the guests', async () => {
      meetingSvc.canViewMeetingRoster.mockResolvedValue(true);
      const res = buildRes();

      await controller.getMeetingRsvps(buildReq(), res, next);

      expect(res.json).toHaveBeenCalledWith([rsvp]);
    });

    it('returns no RSVPs to a caller who may not see the guests', async () => {
      meetingSvc.canViewMeetingRoster.mockResolvedValue(false);
      const res = buildRes();

      await controller.getMeetingRsvps(buildReq(), res, next);

      expect(meetingSvc.getMeetingRsvps).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([]);
    });
  });

  describe('getMyMeetingRegistrants', () => {
    const registrant = { uid: 'reg-1', email: 'a@example.com', committee_uid: V1_COMMITTEE_SFID };

    beforeEach(() => {
      meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: true, committees: [{ uid: V2_COMMITTEE_UID }] });
      meetingSvc.getMeetingRegistrantsForUser.mockResolvedValue([{ uid: 'reg-self', email: 'user@example.com' }]);
      meetingSvc.getMeetingRegistrants.mockResolvedValue([{ ...registrant }]);
      resolveCommitteeV2UidsToV1IdsMock.mockResolvedValue(new Map([[V2_COMMITTEE_UID, V1_COMMITTEE_SFID]]));
      committeeSvc.getCommitteeBase.mockResolvedValue({ uid: V2_COMMITTEE_UID, name: 'TAC', category: 'Technical' });
      committeeSvc.getCommitteeMembers.mockResolvedValue([{ email: 'a@example.com', role: { name: 'Chair' }, voting: { status: 'Voting Rep' } }]);
      generateM2MTokenMock.mockResolvedValue(M2M_TOKEN);
    });

    it('enriches committee metadata for an organizer of the meeting', async () => {
      const res = buildRes();

      await controller.getMyMeetingRegistrants(buildReq(), res, next);

      expect(res.json).toHaveBeenCalledWith([expect.objectContaining({ committee_name: 'TAC', committee_uid: V2_COMMITTEE_UID })]);
    });

    // Group attribution is committee membership (role, voting status, appointment), not the guest list,
    // so a guest of a meeting that shares its list gets the plain roster, as on `getMeetingRegistrants`.
    it.each([
      ['an open meeting', {}],
      ['an invite-only meeting', { restricted: true }],
    ])('returns the plain roster without committee lookups to a guest of %s that shares its list', async (_label, access) => {
      meetingSvc.getMeetingById.mockResolvedValue({
        uid: MEETING_ID,
        organizer: false,
        show_meeting_attendees: true,
        committees: [{ uid: V2_COMMITTEE_UID }],
        ...access,
      });
      const res = buildRes();

      await controller.getMyMeetingRegistrants(buildReq(), res, next);

      expect(res.json).toHaveBeenCalledWith([registrant]);
      expect(resolveCommitteeV2UidsToV1IdsMock).not.toHaveBeenCalled();
      expect(committeeSvc.getCommitteeBase).not.toHaveBeenCalled();
      expect(committeeSvc.getCommitteeMembers).not.toHaveBeenCalled();
    });

    // Card avatar previews only draw a few faces, so they skip the committee fan-out and accept a
    // partial roster instead of failing the whole preview.
    it('skips enrichment and tolerates a partial roster for a preview', async () => {
      const res = buildRes();

      await controller.getMyMeetingRegistrants(buildReq({ query: { preview: 'true' } }), res, next);

      expect(resolveCommitteeV2UidsToV1IdsMock).not.toHaveBeenCalled();
      expect(committeeSvc.getCommitteeBase).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([registrant]);
    });

    // Group attribution is decoration; the guest list is not. The v2 → v1 mapping goes over NATS, so a
    // transient committee-service problem must not turn this listing into a 500 — and this is the
    // degradation `MeetingRegistrant.committee_uid`'s docstring promises on both read paths.
    it('degrades to unenriched rows when the committee mapping lookup fails', async () => {
      resolveCommitteeV2UidsToV1IdsMock.mockRejectedValue(new Error('nats timeout'));
      const res = buildRes();

      await controller.getMyMeetingRegistrants(buildReq(), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith([registrant]);
    });

    it.each([
      ['reads a whitespace-only occurrence_id as absent', ' ', undefined],
      ['forwards the requested occurrence_id', '4070944800', '4070944800'],
    ])('%s (#7449)', async (_name, occurrenceId, expected) => {
      await controller.getMyMeetingRegistrants(buildReq({ query: { occurrence_id: occurrenceId } }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.getMeetingRegistrants).toHaveBeenCalledTimes(1);
      expect(meetingSvc.getMeetingRegistrants.mock.calls[0][3]).toBe(expected);
    });

    // The roster is read under an M2M token, so this handler is the only place the organizer's
    // attendee-visibility choice can hold: a UI-only gate lets any invitee read the list via the API.
    describe('attendee visibility', () => {
      it('returns no roster to an invitee when the meeting hides its attendees', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: false, show_meeting_attendees: false, committees: [] });
        const res = buildRes();

        await controller.getMyMeetingRegistrants(buildReq({ query: { preview: 'true' } }), res, next);

        expect(res.json).toHaveBeenCalledWith([]);
        expect(meetingSvc.getMeetingRegistrants).not.toHaveBeenCalled();
      });

      it('returns the roster to an invitee when the meeting shares its attendees', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: false, show_meeting_attendees: true, committees: [] });
        const res = buildRes();

        await controller.getMyMeetingRegistrants(buildReq({ query: { preview: 'true' } }), res, next);

        expect(res.json).toHaveBeenCalledWith([registrant]);
      });

      it('returns no roster to an invitee of a Board meeting that still carries a legacy opt-in', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: false, show_meeting_attendees: true, committees: [], meeting_type: 'Board' });
        const res = buildRes();

        await controller.getMyMeetingRegistrants(buildReq({ query: { preview: 'true' } }), res, next);

        expect(res.json).toHaveBeenCalledWith([]);
        expect(meetingSvc.getMeetingRegistrants).not.toHaveBeenCalled();
      });

      // #5438: an invite-only meeting can opt in from the composer, so the roster honours it.
      it('returns the roster to an invitee of a restricted meeting that shares its attendees', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: false, show_meeting_attendees: true, committees: [], restricted: true });
        const res = buildRes();

        await controller.getMyMeetingRegistrants(buildReq({ query: { preview: 'true' } }), res, next);

        expect(res.json).toHaveBeenCalledWith([registrant]);
      });

      it('returns the roster to an organizer even when the meeting hides its attendees', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: true, show_meeting_attendees: false, committees: [] });
        const res = buildRes();

        await controller.getMyMeetingRegistrants(buildReq({ query: { preview: 'true' } }), res, next);

        expect(res.json).toHaveBeenCalledWith([registrant]);
      });
    });

    // The privileged registrant and committee reads run under the M2M token, but that token is
    // scoped to each individual upstream call via `ApiRequestOptions.bearerToken` rather than
    // swapped onto `req` (#1903). `req` outlives this handler — SSR rendering and any later
    // middleware read `req.bearerToken` — and the old save/swap/restore could both race other work
    // in flight on the same req and leak the application token out of an unhandled exception path.
    // These cover every way out of the handler, so a regression back to mutating `req` is caught
    // rather than passing silently.
    describe('caller identity on req', () => {
      it('leaves the user bearer token in place through the privileged reads', async () => {
        const req = buildReq({ bearerToken: USER_TOKEN } as Partial<Request>);

        await controller.getMyMeetingRegistrants(req, buildRes(), next);

        // Proof the privileged reads actually ran, so the assertion below isn't vacuous.
        expect(meetingSvc.getMeetingRegistrants).toHaveBeenCalled();
        expect(req.bearerToken).toBe(USER_TOKEN);
      });

      it('leaves it in place on the non-registrant, non-organizer early return', async () => {
        meetingSvc.getMeetingById.mockResolvedValue({ uid: MEETING_ID, organizer: false, committees: [] });
        meetingSvc.getMeetingRegistrantsForUser.mockResolvedValue([]);
        const req = buildReq({ bearerToken: USER_TOKEN } as Partial<Request>);
        const res = buildRes();

        await controller.getMyMeetingRegistrants(req, res, next);

        expect(res.json).toHaveBeenCalledWith([]);
        expect(req.bearerToken).toBe(USER_TOKEN);
      });

      it('leaves it in place when a privileged read throws', async () => {
        meetingSvc.getMeetingRegistrants.mockRejectedValue(new Error('upstream 503'));
        const req = buildReq({ bearerToken: USER_TOKEN } as Partial<Request>);

        await controller.getMyMeetingRegistrants(req, buildRes(), next);

        expect(next).toHaveBeenCalledWith(expect.any(Error));
        expect(req.bearerToken).toBe(USER_TOKEN);
      });

      it('never plants a token on a request that arrived without one', async () => {
        // Anonymous-ish callers reach here with no bearer token at all. The handler must not leave
        // the M2M token behind on `req` for later middleware to pick up — assert the key is absent
        // entirely, not merely undefined.
        const req = buildReq();

        await controller.getMyMeetingRegistrants(req, buildRes(), next);

        expect('bearerToken' in req).toBe(false);
      });

      it('threads the M2M token into CommitteeService via ApiRequestOptions instead (#1903)', async () => {
        const req = buildReq({ bearerToken: USER_TOKEN } as Partial<Request>);

        await controller.getMyMeetingRegistrants(req, buildRes(), next);

        expect(next).not.toHaveBeenCalled();
        expect(committeeSvc.getCommitteeBase).toHaveBeenCalledWith(expect.anything(), V2_COMMITTEE_UID, { bearerToken: M2M_TOKEN });
        expect(committeeSvc.getCommitteeMembers).toHaveBeenCalledWith(expect.anything(), V2_COMMITTEE_UID, {}, {}, { bearerToken: M2M_TOKEN });
        expect(req.bearerToken).toBe(USER_TOKEN);
      });
    });
  });

  // The one handler covered here that raises through `fromFieldErrors` rather than `forField`, which
  // is why it is tested at all: the two factories treat their `message` argument differently, and only
  // this one reports it as the error's own message. Without a case here the double is free to
  // hard-code a message the real class would never produce.
  describe('createMeetingRsvp', () => {
    it("reports the caller's own message when required RSVP fields are missing", async () => {
      const req = buildReq({ body: { scope: 'occurrence' } });

      await controller.createMeetingRsvp(req, buildRes(), next);

      expect(next).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'RSVP data validation failed',
          validationErrors: expect.arrayContaining([expect.objectContaining({ field: 'response', message: 'Response is required' })]),
        })
      );
      expect(meetingSvc.createMeetingRsvp).not.toHaveBeenCalled();
    });
  });

  describe('cancelOccurrence', () => {
    const OCCURRENCE_ID = '1893456000';
    const buildCancelReq = (body: unknown): Request => buildReq({ params: { uid: MEETING_ID, occurrenceId: OCCURRENCE_ID }, body } as Partial<Request>);
    const fieldsIn = (error: unknown): string[] => ((error as FakeValidationError).validationErrors ?? []).map((e) => e.field);

    beforeEach(() => {
      meetingSvc.cancelOccurrence.mockResolvedValue(undefined);
    });

    it('forwards a trimmed note and answers 204', async () => {
      const res = buildRes();

      await controller.cancelOccurrence(buildCancelReq({ note: '  Holiday week ' }), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.cancelOccurrence).toHaveBeenCalledWith(expect.anything(), MEETING_ID, OCCURRENCE_ID, 'Holiday week');
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it.each([[undefined], [{}], [{ note: null }], [{ note: '   ' }]])('cancels without a note for body %o', async (body) => {
      await controller.cancelOccurrence(buildCancelReq(body), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.cancelOccurrence).toHaveBeenCalledWith(expect.anything(), MEETING_ID, OCCURRENCE_ID, undefined);
    });

    it.each([[{ note: 42 }], [{ note: 'x'.repeat(4001) }]])('rejects %o without calling upstream', async (body) => {
      await controller.cancelOccurrence(buildCancelReq(body), buildRes(), next);

      expect(meetingSvc.cancelOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['note']);
    });

    // A cancel is destructive: a malformed body must fail rather than cancel with the reason dropped.
    it.each([[['note']], ['reason'], [42]])('rejects the non-object body %o without calling upstream', async (body) => {
      await controller.cancelOccurrence(buildCancelReq(body), buildRes(), next);

      expect(meetingSvc.cancelOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['body']);
    });
  });

  describe('deleteMeeting', () => {
    const buildDeleteReq = (body: unknown): Request => buildReq({ params: { uid: MEETING_ID }, body } as Partial<Request>);
    const fieldsIn = (error: unknown): string[] => ((error as FakeValidationError).validationErrors ?? []).map((e) => e.field);

    beforeEach(() => {
      meetingSvc.deleteMeeting.mockResolvedValue(undefined);
    });

    it('forwards a trimmed note and answers 204', async () => {
      const res = buildRes();

      await controller.deleteMeeting(buildDeleteReq({ note: '  Series ended ' }), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.deleteMeeting).toHaveBeenCalledWith(expect.anything(), MEETING_ID, 'Series ended');
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it.each([[undefined], [{}], [{ note: null }], [{ note: '   ' }]])('deletes without a note for body %o', async (body) => {
      await controller.deleteMeeting(buildDeleteReq(body), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.deleteMeeting).toHaveBeenCalledWith(expect.anything(), MEETING_ID, undefined);
    });

    it.each([[{ note: 42 }], [{ note: 'x'.repeat(4001) }]])('rejects %o without calling upstream', async (body) => {
      await controller.deleteMeeting(buildDeleteReq(body), buildRes(), next);

      expect(meetingSvc.deleteMeeting).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['note']);
    });

    it.each([[['note']], ['reason'], [42]])('rejects the non-object body %o without calling upstream', async (body) => {
      await controller.deleteMeeting(buildDeleteReq(body), buildRes(), next);

      expect(meetingSvc.deleteMeeting).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['body']);
    });
  });

  describe('updateOccurrence', () => {
    const OCCURRENCE_ID = '1893456000';
    const futureStart = (): string => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const buildOccurrenceReq = (body: unknown, occurrenceId = OCCURRENCE_ID): Request =>
      buildReq({ params: { uid: MEETING_ID, occurrenceId }, body } as Partial<Request>);

    const fieldsIn = (error: unknown): string[] => ((error as FakeValidationError).validationErrors ?? []).map((e) => e.field);

    beforeEach(() => {
      meetingSvc.updateOccurrence.mockResolvedValue(undefined);
    });

    it('forwards the normalized start time and duration, never a recurrence, and answers 204', async () => {
      const start = futureStart();
      const res = buildRes();

      await controller.updateOccurrence(buildOccurrenceReq({ start_time: start, duration: 45, recurrence: { type: 2 } }), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.updateOccurrence).toHaveBeenCalledWith(expect.anything(), MEETING_ID, OCCURRENCE_ID, { start_time: start, duration: 45 }, undefined);
      expect(res.status).toHaveBeenCalledWith(204);
    });

    it('forwards the If-Match the client sent, which is the meeting ETag its form was built from', async () => {
      const start = futureStart();

      await controller.updateOccurrence(
        buildReq({ params: { uid: MEETING_ID, occurrenceId: OCCURRENCE_ID }, body: { start_time: start, duration: 45 } } as Partial<Request>, {
          'if-match': '3',
        }),
        buildRes(),
        next
      );

      expect(meetingSvc.updateOccurrence).toHaveBeenCalledWith(expect.anything(), MEETING_ID, OCCURRENCE_ID, { start_time: start, duration: 45 }, '3');
    });

    it('forwards a trimmed title and agenda when they are sent', async () => {
      const start = futureStart();

      await controller.updateOccurrence(
        buildOccurrenceReq({ start_time: start, duration: 45, title: '  Special session ', description: ' Demo day ' }),
        buildRes(),
        next
      );

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.updateOccurrence).toHaveBeenCalledWith(
        expect.anything(),
        MEETING_ID,
        OCCURRENCE_ID,
        {
          start_time: start,
          duration: 45,
          title: 'Special session',
          description: 'Demo day',
        },
        undefined
      );
    });

    // Upstream drops an empty agenda, so accepting one would answer 204 for a change that never happens.
    it.each([
      [{ title: '   ' }, 'title'],
      [{ title: 42 }, 'title'],
      [{ description: '' }, 'description'],
      [{ description: 'x'.repeat(MEETING_AGENDA_MAX_LENGTH + 1) }, 'description'],
    ])('rejects %o without calling upstream', async (extra, field) => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: futureStart(), duration: 30, ...extra }), buildRes(), next);

      expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual([field]);
    });

    it("accepts an occurrence's own start once it has begun, so a live occurrence can still be retitled", async () => {
      const liveOccurrenceId = String(Math.floor((Date.now() - 10 * 60_000) / 1000));
      const ownStart = new Date(Number(liveOccurrenceId) * 1000).toISOString();

      await controller.updateOccurrence(buildOccurrenceReq({ start_time: ownStart, duration: 30, title: 'Live demo' }, liveOccurrenceId), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.updateOccurrence).toHaveBeenCalledWith(
        expect.anything(),
        MEETING_ID,
        liveOccurrenceId,
        {
          start_time: ownStart,
          duration: 30,
          title: 'Live demo',
        },
        undefined
      );
    });

    it('rejects a start time in the past without calling upstream', async () => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: new Date(Date.now() - 60_000).toISOString(), duration: 30 }), buildRes(), next);

      expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['start_time']);
    });

    it('rejects an unparsable start time', async () => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: 'next tuesday', duration: 30 }), buildRes(), next);

      expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['start_time']);
    });

    // `Date.parse` accepts each of these, reading the missing zone with server semantics, so the instant
    // forwarded would depend on where the BFF runs.
    it.each([['2030-01-02'], ['2030-01-02T03:04:05'], ['2030-01-02 03:04:05Z'], ['2030-01-02T03:04Z'], ['Wed, 02 Jan 2030 03:04:05 GMT']])(
      'rejects the non-RFC3339 date-time %s',
      async (start) => {
        await controller.updateOccurrence(buildOccurrenceReq({ start_time: start, duration: 30 }), buildRes(), next);

        expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
        expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['start_time']);
      }
    );

    // Each of these parses, but `Date.parse` rolls it onto a different day than the one sent.
    it.each([
      ['2030-02-30T10:00:00Z'],
      ['2030-04-31T10:00:00Z'],
      ['2031-02-29T10:00:00Z'],
      ['2030-02-28T24:00:00Z'],
      ['2030-03-01T10:00:60Z'],
      ['2030-03-01T10:00:00+24:00'],
    ])('rejects the impossible calendar date-time %s', async (start) => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: start, duration: 30 }), buildRes(), next);

      expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['start_time']);
    });

    it.each([['2032-02-29T10:00:00Z'], ['2030-12-31T23:59:59+05:30'], ['2030-06-01t09:30:00z']])('accepts the valid RFC3339 date-time %s', async (start) => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: start, duration: 30 }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.updateOccurrence).toHaveBeenCalledWith(
        expect.anything(),
        MEETING_ID,
        OCCURRENCE_ID,
        {
          start_time: new Date(start).toISOString(),
          duration: 30,
        },
        undefined
      );
    });

    it('accepts a 10-hour occurrence, the v2 composer maximum', async () => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: futureStart(), duration: 600 }), buildRes(), next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.updateOccurrence).toHaveBeenCalledWith(
        expect.anything(),
        MEETING_ID,
        OCCURRENCE_ID,
        expect.objectContaining({ duration: 600 }),
        undefined
      );
    });

    it.each([[0], [4], [601], [30.5], ['30'], [undefined]])('rejects duration %s', async (duration) => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: futureStart(), duration }), buildRes(), next);

      expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['duration']);
    });

    it('rejects an occurrence id that is not a Unix timestamp', async () => {
      await controller.updateOccurrence(buildOccurrenceReq({ start_time: futureStart(), duration: 30 }, '../1893456000'), buildRes(), next);

      expect(meetingSvc.updateOccurrence).not.toHaveBeenCalled();
      expect(fieldsIn(vi.mocked(next).mock.calls[0][0])).toEqual(['occurrenceId']);
    });

    it('passes upstream failures to the error handler', async () => {
      const upstream = new FakeMicroserviceError('occurrence not found', 404, 'NOT_FOUND');
      meetingSvc.updateOccurrence.mockRejectedValue(upstream);

      await controller.updateOccurrence(buildOccurrenceReq({ start_time: futureStart(), duration: 30 }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(upstream);
    });
  });

  describe('removeMyMeetingRegistration', () => {
    beforeEach(() => {
      generateM2MTokenMock.mockResolvedValue(M2M_TOKEN);
      meetingSvc.removeMeetingRegistrantSelf.mockResolvedValue({ removed_registrant_ids: ['reg-1'], remaining_registrant_ids: [] });
    });

    it('uses session identity while forwarding the optional saved UID for upstream ownership validation', async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce('alice');
      const req = buildReq({
        body: { email: 'other@example.com', username: 'other', registrant_id: 'reg-other' },
        query: { email: 'other@example.com', username: 'other', registrant_id: 'reg-other' },
      });
      const res = buildRes();

      await controller.removeMyMeetingRegistration(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.removeMeetingRegistrantSelf).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com', 'alice', M2M_TOKEN, 'reg-other');
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ removed_registrant_ids: ['reg-1'], remaining_registrant_ids: [] });
    });

    it.each([{ value: '' }, { value: '   ' }, { value: ['reg-a', 'reg-b'] }, { value: { nested: 'reg-a' } }, { value: null }, { value: 123 }])(
      'rejects malformed present registrant IDs: %j',
      async ({ value: registrantUid }) => {
        const req = buildReq({ query: { registrant_id: registrantUid } } as unknown as Partial<Request>);
        await controller.removeMyMeetingRegistration(req, buildRes(), next);
        expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
        expect(meetingSvc.removeMeetingRegistrantSelf).not.toHaveBeenCalled();
        expect(generateM2MTokenMock).not.toHaveBeenCalled();
      }
    );

    it('trims a saved UID and omits the hint when absent', async () => {
      const req = buildReq({ query: { registrant_id: ' saved-self ' } });
      await controller.removeMyMeetingRegistration(req, buildRes(), next);
      expect(meetingSvc.removeMeetingRegistrantSelf).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com', undefined, M2M_TOKEN, 'saved-self');
      meetingSvc.removeMeetingRegistrantSelf.mockClear();
      const withoutHint = buildReq();
      await controller.removeMyMeetingRegistration(withoutHint, buildRes(), next);
      expect(meetingSvc.removeMeetingRegistrantSelf).toHaveBeenCalledWith(withoutHint, MEETING_ID, 'user@example.com', undefined, M2M_TOKEN, undefined);
    });

    it.each(['meeting-card', 'meetings-home'])('logs the UI surface named in the removal-source header (%s) on start and success', async (source) => {
      const req = buildReq({}, { 'x-lfx-removal-source': source });

      await controller.removeMyMeetingRegistration(req, buildRes(), next);

      expect(logger.startOperation).toHaveBeenCalledWith(req, 'remove_my_meeting_registration', expect.objectContaining({ source }));
      expect(logger.success).toHaveBeenCalledWith(
        req,
        'remove_my_meeting_registration',
        expect.anything(),
        expect.objectContaining({ source, removed_count: 1, remaining_count: 0 })
      );
    });

    it("logs the removed registrant IDs on success without the removing user's username or email", async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce('alice');
      const req = buildReq();

      await controller.removeMyMeetingRegistration(req, buildRes(), next);

      expect(logger.success).toHaveBeenCalledWith(
        req,
        'remove_my_meeting_registration',
        expect.anything(),
        expect.objectContaining({ removed_registrant_ids: ['reg-1'] })
      );
      const logged = vi.mocked(logger.success).mock.calls[0][3];
      expect(logged).not.toHaveProperty('username');
      expect(logged).not.toHaveProperty('email');
    });

    it.each([[undefined], ['some-other-page'], ['']])('logs an unrecognised or missing removal source (%s) as unknown', async (header) => {
      const req = buildReq({}, header === undefined ? {} : { 'x-lfx-removal-source': header });

      await controller.removeMyMeetingRegistration(req, buildRes(), next);

      expect(logger.startOperation).toHaveBeenCalledWith(req, 'remove_my_meeting_registration', expect.objectContaining({ source: 'unknown' }));
      expect(next).not.toHaveBeenCalled();
    });

    it('answers 200 with both removed and remaining registration IDs after partial success', async () => {
      const result = { removed_registrant_ids: ['reg-2'], remaining_registrant_ids: ['reg-1'] };
      meetingSvc.removeMeetingRegistrantSelf.mockResolvedValueOnce(result);
      const res = buildRes();

      await controller.removeMyMeetingRegistration(buildReq(), res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(result);
    });

    it('rejects a caller whose identity cannot be resolved, without touching the service', async () => {
      vi.mocked(getEffectiveEmail).mockReturnValueOnce('');

      await controller.removeMyMeetingRegistration(buildReq(), buildRes(), next);

      expect(meetingSvc.removeMeetingRegistrantSelf).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
    });

    it('passes service failures to the error handler', async () => {
      const failure = new FakeMicroserviceError('forbidden', 403, 'FORBIDDEN');
      meetingSvc.removeMeetingRegistrantSelf.mockRejectedValue(failure);
      const res = buildRes();

      await controller.removeMyMeetingRegistration(buildReq(), res, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('resendMyMeetingInvitation', () => {
    beforeEach(() => {
      generateM2MTokenMock.mockResolvedValue(M2M_TOKEN);
      meetingSvc.resendMeetingInvitationSelf.mockResolvedValue('reg-1');
    });

    it('ignores client-supplied identity and IDs and answers 200', async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce('alice');
      const req = buildReq({
        body: { email: 'other@example.com', username: 'other', registrant_id: 'reg-other' },
        query: { email: 'other@example.com', username: 'other', registrant_id: 'reg-other' },
      });
      const res = buildRes();

      await controller.resendMyMeetingInvitation(req, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(meetingSvc.resendMeetingInvitationSelf).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com', 'alice', M2M_TOKEN, undefined);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({ message: 'Invitation resent successfully' });
    });

    it('forwards the occurrence the caller is viewing, trimmed, so the matching registration is chosen', async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce('alice');
      const req = buildReq({ body: { occurrence_id: '  1700000000  ' } });

      await controller.resendMyMeetingInvitation(req, buildRes(), next);

      expect(meetingSvc.resendMeetingInvitationSelf).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com', 'alice', M2M_TOKEN, '1700000000');
      expect(logger.success).toHaveBeenCalledWith(
        req,
        'resend_my_meeting_invitation',
        expect.anything(),
        expect.objectContaining({ occurrence_id: '1700000000' })
      );
    });

    it.each([[undefined], [''], ['   '], [42], [{ id: 'x' }], [['occ-1']], [null]])(
      'treats a body occurrence_id of %j as absent rather than refusing the request',
      async (occurrenceId) => {
        vi.mocked(getUsernameFromAuth).mockResolvedValueOnce('alice');
        const req = buildReq({ body: { occurrence_id: occurrenceId } });
        const res = buildRes();

        await controller.resendMyMeetingInvitation(req, res, next);

        expect(next).not.toHaveBeenCalled();
        expect(meetingSvc.resendMeetingInvitationSelf).toHaveBeenCalledWith(req, MEETING_ID, 'user@example.com', 'alice', M2M_TOKEN, undefined);
        expect(res.status).toHaveBeenCalledWith(200);
      }
    );

    it("logs the registrant ID on success without the user's username or email", async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce('alice');
      const req = buildReq();

      await controller.resendMyMeetingInvitation(req, buildRes(), next);

      expect(logger.success).toHaveBeenCalledWith(req, 'resend_my_meeting_invitation', expect.anything(), {
        meeting_id: MEETING_ID,
        registrant_id: 'reg-1',
        occurrence_id: undefined,
      });
      const logged = vi.mocked(logger.success).mock.calls[0][3];
      expect(logged).not.toHaveProperty('username');
      expect(logged).not.toHaveProperty('email');
    });

    it('rejects a caller whose identity cannot be resolved, without touching the service', async () => {
      vi.mocked(getEffectiveEmail).mockReturnValueOnce('');

      await controller.resendMyMeetingInvitation(buildReq(), buildRes(), next);

      expect(meetingSvc.resendMeetingInvitationSelf).not.toHaveBeenCalled();
      expect(next).toHaveBeenCalledWith(expect.any(FakeValidationError));
    });

    it('passes service failures to the error handler', async () => {
      const failure = new FakeMicroserviceError('forbidden', 403, 'FORBIDDEN');
      meetingSvc.resendMeetingInvitationSelf.mockRejectedValue(failure);
      const res = buildRes();

      await controller.resendMyMeetingInvitation(buildReq(), res, next);

      expect(next).toHaveBeenCalledWith(failure);
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe('uploadMeetingAttachment', () => {
    function buildUploadReq(query: Record<string, string> = {}): Request {
      return buildReq({
        params: { uid: MEETING_ID },
        query: { name: 'notes.pdf', file_size: '4', file_type: 'application/pdf', ...query },
        body: Buffer.from('data'),
        path: `/meetings/${MEETING_ID}/attachments/upload`,
      });
    }

    beforeEach(() => {
      meetingSvc.uploadMeetingAttachment.mockResolvedValue({ uid: 'attachment-1' });
    });

    it('scopes the upload to the occurrence named in the query', async () => {
      await controller.uploadMeetingAttachment(buildUploadReq({ occurrence_id: '1893456000' }), buildRes(), next);

      expect(meetingSvc.uploadMeetingAttachment).toHaveBeenCalledWith(
        expect.anything(),
        MEETING_ID,
        expect.any(Buffer),
        expect.objectContaining({ name: 'notes.pdf', occurrence_id: '1893456000' })
      );
    });

    it('ignores a repeated occurrence_id rather than forwarding an array', async () => {
      const req = buildUploadReq();
      req.query['occurrence_id'] = ['1893456000', '1894060800'];

      await controller.uploadMeetingAttachment(req, buildRes(), next);

      expect(meetingSvc.uploadMeetingAttachment.mock.calls[0][3]).not.toHaveProperty('occurrence_id');
    });

    it('leaves the upload series-wide when no occurrence is named', async () => {
      await controller.uploadMeetingAttachment(buildUploadReq(), buildRes(), next);

      expect(meetingSvc.uploadMeetingAttachment.mock.calls[0][3]).not.toHaveProperty('occurrence_id');
    });
  });

  describe('getMeetings — meetings home include', () => {
    const listed = [{ id: 'meeting-a', organizer: true }];
    const summarized = [{ id: 'meeting-a', organizer: true, invited: true, invited_via_committee: false, rsvp_summary: { yes: 1 } }];

    beforeEach(() => {
      meetingSvc.getMeetings.mockResolvedValue({ data: listed, page_token: 'next' });
      userSvc.getUserMeetingRegistrations.mockResolvedValue(new Map([['meeting-a', false]]));
      userSvc.attachViewerRsvps.mockResolvedValue(new Set());
      userSvc.loadViewerRsvps.mockResolvedValue(null);
      attachRsvpSummariesMock.mockResolvedValue(summarized);
    });

    it('adds the viewer RSVP and organizer summaries when included, without forwarding include upstream', async () => {
      const lookup = { userRsvps: [], activeRegistrants: {} };
      userSvc.loadViewerRsvps.mockResolvedValue(lookup);
      const res = buildRes();

      await controller.getMeetings(buildReq({ query: { include: 'viewer_rsvp, attendance', project_uid: 'p1' } }), res, next);

      expect(meetingSvc.getMeetings).toHaveBeenCalledWith(expect.anything(), { project_uid: 'p1' }, 'v1_meeting', true);
      const rows = [{ id: 'meeting-a', organizer: true, invited: true, invited_via_committee: false }];
      expect(userSvc.attachViewerRsvps).toHaveBeenCalledWith(expect.anything(), rows, 'get_meetings', expect.any(Promise));
      await expect(userSvc.attachViewerRsvps.mock.calls[0][3]).resolves.toBe(lookup);
      expect(attachRsvpSummariesMock).toHaveBeenCalledWith(expect.anything(), rows);
      expect(res.json).toHaveBeenCalledWith({ data: summarized, page_token: 'next' });
    });

    it('starts the viewer RSVP walk before the meeting list answers', async () => {
      let answer: (value: unknown) => void = () => undefined;
      meetingSvc.getMeetings.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      const res = buildRes();

      const done = controller.getMeetings(buildReq({ query: { include: 'viewer_rsvp' } }), res, next);
      await Promise.resolve();

      expect(userSvc.loadViewerRsvps).toHaveBeenCalledTimes(1);
      answer({ data: listed, page_token: undefined });
      await done;
      expect(userSvc.loadViewerRsvps).toHaveBeenCalledTimes(1);
      expect(attachRsvpSummariesMock).not.toHaveBeenCalled();
    });

    it('runs neither lookup without include', async () => {
      const res = buildRes();

      await controller.getMeetings(buildReq({ query: {} }), res, next);

      expect(userSvc.attachViewerRsvps).not.toHaveBeenCalled();
      expect(userSvc.loadViewerRsvps).not.toHaveBeenCalled();
      expect(attachRsvpSummariesMock).not.toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith({ data: [{ id: 'meeting-a', organizer: true, invited: true, invited_via_committee: false }], page_token: 'next' });
    });
  });

  describe('getMeetingRsvpSummaries', () => {
    const patch = { rsvp_summary: { invited: 2, yes: 1, maybe: 0, no: 0, no_response: 1 }, occurrences: {} };

    beforeEach(() => {
      meetingSvc.getMeetingsByIds.mockReset().mockResolvedValue([{ id: 'm-1', organizer: true }]);
      loadRsvpSummaryPatchesMock.mockReset().mockResolvedValue(new Map([['m-1', patch]]));
    });

    it('re-reads the listed meetings and returns their counts by meeting id', async () => {
      const res = buildRes();

      await controller.getMeetingRsvpSummaries(buildReq({ query: { meeting_ids: 'm-1, m-2,m-1' } }), res, next);

      expect(meetingSvc.getMeetingsByIds).toHaveBeenCalledWith(expect.anything(), ['m-1', 'm-2']);
      expect(loadRsvpSummaryPatchesMock).toHaveBeenCalledWith(expect.anything(), [{ id: 'm-1', organizer: true }]);
      expect(res.json).toHaveBeenCalledWith({ data: { 'm-1': patch } });
    });

    it.each([
      ['no ids', ''],
      ['an id that is not a meeting id', 'm-1,project_uid:p1'],
      ['more ids than one request takes', Array.from({ length: 51 }, (_, i) => `m-${i}`).join(',')],
    ])('rejects %s without reading upstream', async (_case, meetingIds) => {
      await controller.getMeetingRsvpSummaries(buildReq({ query: { meeting_ids: meetingIds } }), buildRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ message: 'Validation failed for meeting_ids' }));
      expect(meetingSvc.getMeetingsByIds).not.toHaveBeenCalled();
    });
  });
});

describe('MeetingController attachment ETag and If-Match', () => {
  let controller: InstanceType<typeof MeetingController>;
  const next = vi.fn();
  const attachmentReq = (headers: Record<string, string> = {}, body: Record<string, unknown> = {}) =>
    buildReq({ params: { uid: MEETING_ID, attachmentId: 'att-1' } as never, body }, headers);

  beforeEach(() => {
    controller = new MeetingController();
    next.mockReset();
    meetingSvc.getMeetingAttachmentInfo.mockReset();
    meetingSvc.updateMeetingAttachment.mockReset();
  });

  it('returns the attachment ETag with no-store when upstream sent one, 0 included', async () => {
    meetingSvc.getMeetingAttachmentInfo.mockImplementation(async (_req: unknown, _uid: string, _att: string, options: { onEtag: (v: string) => void }) => {
      options.onEtag('0');
      return { uid: 'att-1' };
    });
    const res = buildRes();

    await controller.getMeetingAttachment(attachmentReq(), res, next);

    expect(res.set).toHaveBeenCalledWith('ETag', '0');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.json).toHaveBeenCalledWith({ uid: 'att-1' });
  });

  it('sets no ETag headers when upstream sent none', async () => {
    meetingSvc.getMeetingAttachmentInfo.mockResolvedValue({ uid: 'att-1' });
    const res = buildRes();

    await controller.getMeetingAttachment(attachmentReq(), res, next);

    expect(res.set).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ uid: 'att-1' });
  });

  it('forwards the caller If-Match on the update', async () => {
    meetingSvc.updateMeetingAttachment.mockResolvedValue(undefined);
    const body = { type: 'link', category: 'Other', name: 'Agenda' };
    const res = buildRes();

    await controller.updateMeetingAttachment(attachmentReq({ 'if-match': '7' }, body), res, next);

    expect(meetingSvc.updateMeetingAttachment).toHaveBeenCalledWith(expect.anything(), MEETING_ID, 'att-1', body, '7');
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it('passes no If-Match when the caller sent none', async () => {
    meetingSvc.updateMeetingAttachment.mockResolvedValue(undefined);

    await controller.updateMeetingAttachment(attachmentReq({}, { type: 'link', category: 'Other', name: 'Agenda' }), buildRes(), next);

    expect(meetingSvc.updateMeetingAttachment.mock.calls[0][4]).toBeUndefined();
  });
});
