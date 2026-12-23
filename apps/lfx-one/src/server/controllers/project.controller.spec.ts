// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Meeting, Project } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const SLUG = 'cncf';
const PROJECT_UID = 'project-2222';

// Hoisted, per-test-controllable mocks. The `@lfx-one/shared/*` path alias isn't wired
// into vitest (see vitest.config.ts), so the shared barrels the controller imports at
// module load are stubbed here. `computeIsFoundation` is mocked so each test can drive
// the foundation-vs-project branch without constructing a full Project graph.
const { computeIsFoundationMock, generateM2MTokenMock, isUuidMock, meetingSvc, projectSvc, committeeSvc } = vi.hoisted(() => ({
  computeIsFoundationMock: vi.fn(),
  generateM2MTokenMock: vi.fn(),
  isUuidMock: vi.fn(),
  meetingSvc: {
    getMeetings: vi.fn(),
  },
  committeeSvc: {
    getCommittees: vi.fn(),
  },
  projectSvc: {
    getProjectIdBySlug: vi.fn(),
    getProjectById: vi.fn(),
    getPubliclyDiscoverableProject: vi.fn(),
    getProjectBySlug: vi.fn(),
    getProjectSlugs: vi.fn(),
    getCompleteWriterSummary: vi.fn(),
    getProjectSettings: vi.fn(),
    getFormationDefinition: vi.fn(),
    updateFormationDefinition: vi.fn(),
    updateProjectStaff: vi.fn(),
    updateProjectPermissions: vi.fn(),
    getProjectDocumentMetadata: vi.fn(),
    getProjectDocumentStream: vi.fn(),
    deleteProjectDocument: vi.fn(),
    updateProjectDocument: vi.fn(),
    uploadProjectDocument: vi.fn(),
  },
}));

vi.mock('@lfx-one/shared/utils', () => ({
  // Minimal stand-in for ics.helper's only shared dependency, so calendar tests can render real VEVENTs.
  addMinutesToDate: (isoDate: string, minutes: number | null | undefined) => new Date(new Date(isoDate).getTime() + (minutes ?? 0) * 60_000),
  computeIsFoundation: computeIsFoundationMock,
  isFileTypeAllowed: vi.fn(),
  isUuid: isUuidMock,
  maskIdentifierForLogs: (identifier: string) => identifier,
}));
vi.mock('@lfx-one/shared/constants', async () => {
  // Deep-import the real allowlist so the drift guard below asserts the production
  // value, not a hardcoded copy that can drift. The barrel is mocked because it
  // re-exports Angular-dependent constants; `lens.constants.ts` itself only has a
  // type-only import from `../interfaces`, so importing it directly is safe.
  const actual = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/lens.constants')>(
    '../../../../../packages/shared/src/constants/lens.constants'
  );
  // Real editable-staff allowlist (same deep-import rationale as lens.constants above):
  // updateProjectStaff's role guard must be exercised against the production values.
  const staffConstants = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/project-staff.constants')>(
    '../../../../../packages/shared/src/constants/project-staff.constants'
  );
  // Real EMAIL_REGEX for the same reason: updateProjectStaff's assignee guard rejects malformed
  // emails at the trust boundary, so the test must exercise the production pattern.
  // regex.constants.ts has no imports at all, so deep-importing it is safe.
  const regexConstants = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/regex.constants')>(
    '../../../../../packages/shared/src/constants/regex.constants'
  );
  // Real delete-type allowlist: the delete route's `type` validation must be exercised against it.
  const documentConstants = await vi.importActual<typeof import('../../../../../packages/shared/src/constants/documents.constants')>(
    '../../../../../packages/shared/src/constants/documents.constants'
  );
  return {
    ALLOWED_FILE_TYPES: [],
    DOCUMENT_DELETE_TYPES: documentConstants.DOCUMENT_DELETE_TYPES,
    DOCUMENT_UPDATE_TYPES: documentConstants.DOCUMENT_UPDATE_TYPES,
    PROJECT_DOCUMENT_NAME_MAX_LENGTH: documentConstants.PROJECT_DOCUMENT_NAME_MAX_LENGTH,
    LENS_REDIRECT_RESOURCES: actual.LENS_REDIRECT_RESOURCES,
    EDITABLE_STAFF_ROLES: staffConstants.EDITABLE_STAFF_ROLES,
    EMAIL_REGEX: regexConstants.EMAIL_REGEX,
    HTTP_HEADERS: { ETAG: 'ETag', IF_MATCH: 'If-Match' },
  };
});
vi.mock('@lfx-one/shared/enums', () => ({ MeetingVisibility: { PUBLIC: 'public', PRIVATE: 'private' } }));
// validation.helper pulls in a heavy shared/constants + shared/enums graph; stub it
// wholesale so only the controller's getLensRedirect path loads.
vi.mock('../helpers/validation.helper', async () => {
  const { ServiceValidationError } = await import('../errors');
  return {
    getStringQueryParam: vi.fn((req: any, key: string) => (typeof req.query?.[key] === 'string' ? req.query[key] : undefined)),
    validateUidParameter: vi.fn(() => true),
    getValidatedDuplicateIdentifiers: vi.fn((duplicateIdentifiers: unknown, operation: string) => {
      if (duplicateIdentifiers === undefined) return undefined;
      if (
        !Array.isArray(duplicateIdentifiers) ||
        duplicateIdentifiers.length > 20 ||
        duplicateIdentifiers.some((id) => typeof id !== 'string' || id.trim() === '' || id.length > 320)
      ) {
        throw ServiceValidationError.forField('duplicateIdentifiers', 'duplicateIdentifiers must be an array of at most 20 non-blank strings', { operation });
      }
      return duplicateIdentifiers;
    }),
  };
});

vi.mock('../services/project.service', () => ({
  ProjectService: vi.fn(function () {
    return projectSvc;
  }),
}));
vi.mock('../services/meeting.service', () => ({
  MeetingService: vi.fn(function () {
    return meetingSvc;
  }),
}));
vi.mock('../services/committee.service', () => ({
  CommitteeService: vi.fn(function () {
    return committeeSvc;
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
vi.mock('../utils/auth-helper', () => ({ getEffectiveEmail: vi.fn(), getEffectiveUsername: vi.fn(), getUsernameFromAuth: vi.fn() }));
vi.mock('../utils/m2m-token.util', () => ({ generateM2MToken: generateM2MTokenMock }));

import { readFileSync } from 'node:fs';
import { Writable } from 'node:stream';

import { LENS_REDIRECT_RESOURCES } from '@lfx-one/shared/constants';
import { ProjectController } from './project.controller';
import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';

function buildProject(overrides: Partial<Project> = {}): Project {
  return {
    uid: PROJECT_UID,
    slug: SLUG,
    name: 'CNCF',
    description: '',
    public: true,
    parent_uid: '',
    stage: 'Active',
    category: '',
    funding_model: ['Membership'],
    charter_url: '',
    legal_entity_type: 'Foundation',
    legal_entity_name: '',
    legal_parent_uid: '',
    autojoin_enabled: false,
    formation_date: '',
    logo_url: '',
    repository_url: '',
    website_url: '',
    created_at: '',
    updated_at: '',
    mailing_list_count: 0,
    ...overrides,
  } as Project;
}

function buildMeeting(overrides: Partial<Meeting> = {}): Meeting {
  return {
    id: 'meeting-1',
    project_uid: PROJECT_UID,
    visibility: 'public',
    restricted: false,
    committees: [],
    start_time: new Date().toISOString(),
    duration: 60,
    timezone: 'America/New_York',
    title: 'Meeting',
    description: '',
    created_by: { name: 'Organizer', email: 'organizer@example.com' },
    owner: { name: 'Owner', email: 'owner@example.com' },
    // Seeded so the public-feed tests assert these never reach an anonymous caller.
    organizers: ['organizer-lfid'],
    password: 'super-secret',
    passcode: '123456',
    host_key: '654321',
    zoom_config: { meeting_id: '99152950841', passcode: '123456' },
    ...overrides,
  } as Meeting;
}

function buildMeetingsReqRes(id: string = PROJECT_UID, query: Record<string, string> = {}) {
  const req = {
    params: { id },
    query,
    headers: {},
    bearerToken: undefined,
    path: `/public/api/projects/${id}/meetings`,
  } as any;
  const res = { json: vi.fn(), setHeader: vi.fn() } as any;
  const next = vi.fn();
  return { req, res, next };
}

function buildReqRes(slug: string = SLUG, resource: string = 'votes') {
  const req = {
    params: { slug, resource },
    query: {},
    headers: {},
    bearerToken: undefined,
    path: `/public/api/projects/${slug}/lens-redirect/${resource}`,
  } as any;
  const res = {
    redirect: vi.fn(),
    setHeader: vi.fn(),
  } as any;
  const next = vi.fn();
  return { req, res, next };
}

describe('ProjectController.getLensRedirect', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
  });

  it('redirects a foundation slug to /foundation/<resource>', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject());
    computeIsFoundationMock.mockReturnValue(true);
    const { req, res, next } = buildReqRes();

    await controller.getLensRedirect(req, res, next);

    expect(generateM2MTokenMock).toHaveBeenCalledTimes(1);
    expect(projectSvc.getPubliclyDiscoverableProject).toHaveBeenCalledWith(req, PROJECT_UID);
    expect(res.redirect).toHaveBeenCalledWith(302, '/foundation/votes?project=cncf');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(next).not.toHaveBeenCalled();
  });

  it('redirects a project slug to /project/<resource>', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject());
    computeIsFoundationMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes();

    await controller.getLensRedirect(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(302, '/project/votes?project=cncf');
    expect(next).not.toHaveBeenCalled();
  });

  it('carries the resource segment through to the lens-prefixed destination', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject());
    computeIsFoundationMock.mockReturnValue(true);
    const { req, res, next } = buildReqRes(SLUG, 'meetings');

    await controller.getLensRedirect(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(302, '/foundation/meetings?project=cncf');
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to the flat resource route when the slug is unresolvable', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: '', slug: SLUG, exists: false });
    const { req, res, next } = buildReqRes(SLUG, 'meetings');

    await controller.getLensRedirect(req, res, next);

    expect(projectSvc.getPubliclyDiscoverableProject).not.toHaveBeenCalled();
    expect(res.redirect).toHaveBeenCalledWith(302, '/meetings?project=cncf');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to the flat resource route when the slug lookup throws', async () => {
    projectSvc.getProjectIdBySlug.mockRejectedValue(new Error('upstream 503'));
    computeIsFoundationMock.mockReturnValue(true);
    const { req, res, next } = buildReqRes();

    await controller.getLensRedirect(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(302, '/votes?project=cncf');
    expect(next).not.toHaveBeenCalled();
  });

  it('falls back to the flat resource route when the discoverability lookup throws', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockRejectedValue(new Error('upstream 503'));
    const { req, res, next } = buildReqRes();

    await controller.getLensRedirect(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(302, '/votes?project=cncf');
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(computeIsFoundationMock).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  // lfx-self-serve-ops#437: a hidden project must redirect exactly like an unknown slug, so the response carries
  // no foundation-vs-project signal.
  it('redirects a non-discoverable project to the same flat route and headers as an unknown slug', async () => {
    computeIsFoundationMock.mockReturnValue(true);

    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: '', slug: SLUG, exists: false });
    const unknown = buildReqRes(SLUG, 'votes');
    await controller.getLensRedirect(unknown.req, unknown.res, unknown.next);

    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const hidden = buildReqRes(SLUG, 'votes');
    await controller.getLensRedirect(hidden.req, hidden.res, hidden.next);

    expect(hidden.res.redirect.mock.calls).toEqual(unknown.res.redirect.mock.calls);
    expect(hidden.res.setHeader.mock.calls).toEqual(unknown.res.setHeader.mock.calls);
    expect(hidden.res.redirect).toHaveBeenCalledWith(302, '/votes?project=cncf');
    expect(computeIsFoundationMock).not.toHaveBeenCalled();
    expect(hidden.next).not.toHaveBeenCalled();
  });

  it('rejects an invalid slug via next() without an M2M call', async () => {
    const { req, res, next } = buildReqRes('bad slug!');

    await controller.getLensRedirect(req, res, next);

    expect(generateM2MTokenMock).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects an unsupported resource via next() without an M2M call', async () => {
    const { req, res, next } = buildReqRes(SLUG, 'evil-open-redirect');

    await controller.getLensRedirect(req, res, next);

    expect(generateM2MTokenMock).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('passes hyphens and underscores through verbatim in the redirect location', async () => {
    const slug = 'my-project_1';
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject({ slug }));
    computeIsFoundationMock.mockReturnValue(false);
    const { req, res, next } = buildReqRes(slug);

    await controller.getLensRedirect(req, res, next);

    expect(res.redirect).toHaveBeenCalledWith(302, '/project/votes?project=my-project_1');
  });
});

describe('ProjectController.getProjectSlugs', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
  });

  it('responds with the slug array, logs success, and does not call next()', async () => {
    const slugs = ['cncf', 'kubernetes', 'linux'];
    projectSvc.getProjectSlugs.mockResolvedValue(slugs);
    const req = { headers: {}, bearerToken: undefined, method: 'GET' } as any;
    const res = { json: vi.fn() } as any;
    const next = vi.fn();

    await controller.getProjectSlugs(req, res, next);

    expect(res.json).toHaveBeenCalledWith(slugs);
    expect(logger.startOperation).toHaveBeenCalledWith(req, 'get_project_slugs');
    expect(logger.success).toHaveBeenCalledWith(req, 'get_project_slugs', 0, { slug_count: 3 });
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards errors to next() without calling res.json', async () => {
    const boom = new Error('upstream-down');
    projectSvc.getProjectSlugs.mockRejectedValue(boom);
    const req = { headers: {}, bearerToken: undefined, method: 'GET' } as any;
    const res = { json: vi.fn() } as any;
    const next = vi.fn();

    await controller.getProjectSlugs(req, res, next);

    expect(next).toHaveBeenCalledWith(boom);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('ProjectController.getWriterSummary', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
  });

  it('responds with the complete, server-cached summary rather than the direct-only one (#6419)', async () => {
    const summary = { hasWriterFoundation: true, hasWriterProject: true };
    projectSvc.getCompleteWriterSummary.mockResolvedValue(summary);
    const req = { headers: {}, bearerToken: undefined, method: 'GET' } as any;
    const res = { json: vi.fn() } as any;
    const next = vi.fn();

    await controller.getWriterSummary(req, res, next);

    expect(projectSvc.getCompleteWriterSummary).toHaveBeenCalledWith(req);
    expect(res.json).toHaveBeenCalledWith(summary);
    expect(logger.success).toHaveBeenCalledWith(req, 'get_writer_summary', 0, { has_writer_foundation: true, has_writer_project: true, incomplete: false });
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards errors to next() without calling res.json', async () => {
    const boom = new Error('fga-down');
    projectSvc.getCompleteWriterSummary.mockRejectedValue(boom);
    const req = { headers: {}, bearerToken: undefined, method: 'GET' } as any;
    const res = { json: vi.fn() } as any;
    const next = vi.fn();

    await controller.getWriterSummary(req, res, next);

    expect(next).toHaveBeenCalledWith(boom);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('ProjectController.getProjectBySlug', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
  });

  function buildSlugReqRes(slug: string, query: Record<string, string> = {}) {
    const req = { params: { slug }, query, headers: {}, bearerToken: undefined, method: 'GET' } as any;
    const res = { json: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  it('fetches by id, forwards optional role and strict-writer flags, and logs success', async () => {
    isUuidMock.mockReturnValue(true);
    const project = buildProject();
    projectSvc.getProjectById.mockResolvedValue(project);
    const { req, res, next } = buildSlugReqRes(PROJECT_UID, { meeting_coordinator: 'true', auditor: 'true', strict_writer: 'true' });

    await controller.getProjectBySlug(req, res, next);

    expect(projectSvc.getProjectById).toHaveBeenCalledWith(req, PROJECT_UID, true, true, true, true);
    expect(projectSvc.getProjectBySlug).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(project);
    expect(logger.success).toHaveBeenCalledWith(req, 'get_project_by_slug', 0, { slug: PROJECT_UID, project_uid: project.uid });
    expect(next).not.toHaveBeenCalled();
  });

  it('fetches by slug when not a uuid, defaulting the flags to false when the query params are absent', async () => {
    isUuidMock.mockReturnValue(false);
    const project = buildProject();
    projectSvc.getProjectBySlug.mockResolvedValue(project);
    const { req, res, next } = buildSlugReqRes(SLUG);

    await controller.getProjectBySlug(req, res, next);

    expect(projectSvc.getProjectBySlug).toHaveBeenCalledWith(req, SLUG, false, false, false);
    expect(projectSvc.getProjectById).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(project);
    expect(logger.success).toHaveBeenCalledWith(req, 'get_project_by_slug', 0, { slug: SLUG, project_uid: project.uid });
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['true', 'false'])('forwards strict_writer=%s for slug lookups', async (flag) => {
    isUuidMock.mockReturnValue(false);
    projectSvc.getProjectBySlug.mockResolvedValue(buildProject());
    const { req, res, next } = buildSlugReqRes(SLUG, { strict_writer: flag });

    await controller.getProjectBySlug(req, res, next);

    expect(projectSvc.getProjectBySlug).toHaveBeenCalledWith(req, SLUG, false, false, flag === 'true');
    expect(res.json).toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('forwards errors to next() without calling res.json', async () => {
    isUuidMock.mockReturnValue(false);
    const boom = new Error('upstream-down');
    projectSvc.getProjectBySlug.mockRejectedValue(boom);
    const { req, res, next } = buildSlugReqRes(SLUG);

    await controller.getProjectBySlug(req, res, next);

    expect(next).toHaveBeenCalledWith(boom);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('ProjectController.getProjectCalendar', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    meetingSvc.getMeetings.mockResolvedValue({ data: [], page_token: undefined });
  });

  function buildCalendarReqRes(id: string = PROJECT_UID) {
    const req = { params: { id }, headers: {}, bearerToken: undefined, path: `/public/api/projects/${id}/calendar.ics` } as any;
    const res = { send: vi.fn(), setHeader: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  it('includes X-WR-CALNAME when the project name resolves', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject({ name: 'CNCF' }));
    const { req, res, next } = buildCalendarReqRes();

    await controller.getProjectCalendar(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const ics = res.send.mock.calls[0][0] as string;
    expect(ics).toContain('X-WR-CALNAME:CNCF');
  });

  it('lists PUBLIC meetings of a discoverable project', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject({ name: 'CNCF' }));
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data: resourceType === 'v1_meeting' ? [buildMeeting({ id: 'public-1' }), buildMeeting({ id: 'private-1', visibility: 'private' as any })] : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildCalendarReqRes();

    await controller.getProjectCalendar(req, res, next);

    const ics = res.send.mock.calls[0][0] as string;
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  // lfx-self-serve-ops#437: a hidden project serves the calendar a non-existent UID gets — no name and no events —
  // with identical headers.
  it('serves a non-discoverable project the same empty, unnamed calendar as an unknown UID', async () => {
    meetingSvc.getMeetings.mockResolvedValue({ data: [], page_token: undefined });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const unknown = buildCalendarReqRes();
    await controller.getProjectCalendar(unknown.req, unknown.res, unknown.next);

    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting()] : [], page_token: undefined })
    );
    const hidden = buildCalendarReqRes();
    await controller.getProjectCalendar(hidden.req, hidden.res, hidden.next);

    expect(hidden.next).not.toHaveBeenCalled();
    const ics = hidden.res.send.mock.calls[0][0] as string;
    expect(ics).not.toContain('X-WR-CALNAME');
    expect(ics).not.toContain('BEGIN:VEVENT');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics.replace(/^DTSTAMP:.*$/gm, '')).toEqual((unknown.res.send.mock.calls[0][0] as string).replace(/^DTSTAMP:.*$/gm, ''));
    expect(hidden.res.setHeader.mock.calls).toEqual(unknown.res.setHeader.mock.calls);
  });

  it('gates before fetching meetings, so a hidden project does the same upstream work as an unknown UID', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const { req, res, next } = buildCalendarReqRes();

    await controller.getProjectCalendar(req, res, next);

    expect(meetingSvc.getMeetings).not.toHaveBeenCalled();
    expect(res.send).toHaveBeenCalledTimes(1);
  });

  // A transient lookup failure must not become a cacheable empty feed — calendar clients would sync it over
  // subscribers' copies until their next poll. It goes to the error handler instead.
  it('passes a transient project lookup failure to next() without serving a calendar', async () => {
    const boom = new Error('upstream 503');
    projectSvc.getPubliclyDiscoverableProject.mockRejectedValue(boom);
    const { req, res, next } = buildCalendarReqRes();

    await controller.getProjectCalendar(req, res, next);

    expect(next).toHaveBeenCalledWith(boom);
    expect(res.send).not.toHaveBeenCalled();
    expect(res.setHeader).not.toHaveBeenCalled();
  });
});

describe('ProjectController.getProjectMeetings', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    isUuidMock.mockImplementation((value: string) => value === PROJECT_UID || value === 'committee-uid-1234');
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject());
    meetingSvc.getMeetings.mockResolvedValue({ data: [], page_token: undefined });
    // Default: both fixture committees are publicly listed, so tests that are not about visibility
    // filtering see every association pass through.
    committeeSvc.getCommittees.mockResolvedValue([
      { uid: 'committee-uid-1234', name: 'Private Security Committee', public: true },
      { uid: 'committee-uid-5678', name: 'Board', public: true },
    ]);
  });

  it('returns only allowlisted calendar fields and the project envelope', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting()] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
    const response = res.json.mock.calls[0][0];
    expect(response.meetings).toHaveLength(1);
    // Exact key set, not a list of absent keys — a delete-based strip would pass an "is X absent"
    // check for every field named here while still shipping the next sensitive field added upstream.
    expect(Object.keys(response.meetings[0]).sort()).toEqual(
      [
        'cancelled_occurrences',
        'committee_uids',
        'duration',
        'id',
        'meeting_and_occurrence_id',
        'meeting_type',
        'next_occurrence_start_time',
        'occurrences',
        'recurrence',
        'restricted',
        'scheduled_start_time',
        'start_time',
        'timezone',
        'title',
      ].sort()
    );
    expect(response.total).toBe(1);
    expect(response.project).toEqual({ uid: PROJECT_UID, name: 'CNCF', logo_url: null });
  });

  it('projects the type, restricted flag, recurrence and description the calendar renders', async () => {
    const recurrence = { type: 2, repeat_interval: 1, weekly_days: '3' } as Meeting['recurrence'];
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data: resourceType === 'v1_meeting' ? [buildMeeting({ meeting_type: 'Technical', recurrence, description: 'Roadmap review' })] : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].meetings[0]).toMatchObject({ meeting_type: 'Technical', restricted: false, recurrence, description: 'Roadmap review' });
  });

  it('passes the next occurrence start time through and drops an empty value', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data:
          resourceType === 'v1_meeting'
            ? [buildMeeting({ id: 'moved', next_occurrence_start_time: '2027-01-04T15:30:00Z' }), buildMeeting({ id: 'unset', next_occurrence_start_time: '' })]
            : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    const { meetings } = res.json.mock.calls[0][0];
    expect(meetings.find((m: { id: string }) => m.id === 'moved').next_occurrence_start_time).toBe('2027-01-04T15:30:00Z');
    expect(meetings.find((m: { id: string }) => m.id === 'unset').next_occurrence_start_time).toBeUndefined();
  });

  it('restricted meeting has no description', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data: [buildMeeting({ id: `${resourceType}-1`, restricted: true, description: 'Invite-only agenda' })],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    const { meetings } = res.json.mock.calls[0][0];
    expect(meetings).toHaveLength(2);
    for (const meeting of meetings) {
      expect(meeting.restricted).toBe(true);
      expect(meeting).not.toHaveProperty('description');
    }
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('Invite-only agenda');
  });

  it('keeps the series agenda off past-occurrence rows', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_past_meeting' ? [buildMeeting({ description: 'Roadmap review' })] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].meetings[0]).not.toHaveProperty('description');
  });

  it('projects recurrence field by field, dropping unknown upstream keys', async () => {
    const recurrence = { type: 2, repeat_interval: 1, weekly_days: '3', internal_note: 'x' } as unknown as Meeting['recurrence'];
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting({ recurrence })] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].meetings[0].recurrence).toMatchObject({ type: 2, repeat_interval: 1, weekly_days: '3' });
    expect(res.json.mock.calls[0][0].meetings[0].recurrence).not.toHaveProperty('internal_note');
  });

  it('omits an empty description and defaults a missing type and recurrence to null', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting({ meeting_type: undefined, recurrence: undefined })] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    const [meeting] = res.json.mock.calls[0][0].meetings;
    expect(meeting).not.toHaveProperty('description');
    expect(meeting.meeting_type).toBeNull();
    expect(meeting.recurrence).toBeNull();
  });

  it('keeps cancelled occurrences identifiable by status and by the cancelled list', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data:
          resourceType === 'v1_meeting'
            ? [
                buildMeeting({
                  cancelled_occurrences: ['1630647000'],
                  occurrences: [
                    { occurrence_id: '1630560600', start_time: '2026-09-01T15:00:00Z', duration: 60, status: 'cancel' },
                    { occurrence_id: '1630647000', start_time: '2026-09-02T15:00:00Z', duration: 60, status: 'available' },
                  ],
                }),
              ]
            : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    const [meeting] = res.json.mock.calls[0][0].meetings;
    expect(meeting.occurrences[0].status).toBe('cancel');
    expect(meeting.cancelled_occurrences).toEqual(['1630647000']);
  });

  it('includes the project logo in the envelope', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject({ logo_url: 'https://example.com/cncf.svg' }));
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].project).toEqual({ uid: PROJECT_UID, name: 'CNCF', logo_url: 'https://example.com/cncf.svg' });
  });

  it('never serializes credentials or organizer PII to anonymous callers', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting()] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    // Serialized, not just key-checked — `password` on a nested object (e.g. zoom_config) would
    // still be on the wire while every top-level property assertion passed.
    const serialized = JSON.stringify(res.json.mock.calls[0][0]);
    for (const secret of ['super-secret', '123456', '654321', 'organizer@example.com', 'owner@example.com', 'organizer-lfid']) {
      expect(serialized).not.toContain(secret);
    }
    for (const key of ['password', 'passcode', 'host_key', 'zoom_config', 'organizers', 'created_by', 'owner']) {
      expect(serialized).not.toContain(key);
    }
  });

  it('publishes committee UIDs but never committee names', async () => {
    // The UID is opaque and already part of the `?committee=` contract; the name is not, so the client
    // resolves labels from the public group directory instead of trusting this payload.
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data:
          resourceType === 'v1_meeting'
            ? [
                buildMeeting({
                  committees: [
                    { uid: 'committee-uid-1234', name: 'Private Security Committee' },
                    { uid: 'committee-uid-5678', name: 'Board' },
                  ],
                }),
              ]
            : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].meetings[0].committee_uids).toEqual(['committee-uid-1234', 'committee-uid-5678']);
    const serialized = JSON.stringify(res.json.mock.calls[0][0]);
    expect(serialized).not.toContain('Private Security Committee');
    expect(serialized).not.toContain('Board');
  });

  it('drops committee entries with no UID and collapses duplicates', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data:
          resourceType === 'v1_meeting'
            ? [buildMeeting({ committees: [{ uid: 'committee-uid-1234' }, { uid: 'committee-uid-1234' }, { uid: '' }] as any })]
            : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].meetings[0].committee_uids).toEqual(['committee-uid-1234']);
  });

  // The UID of a committee the directory withholds is itself disclosive: it lets an anonymous caller
  // group meetings by a hidden committee, and hand that UID to other anonymous committee endpoints.
  it('withholds UIDs of committees the public directory does not list', async () => {
    committeeSvc.getCommittees.mockResolvedValue([
      { uid: 'committee-uid-1234', name: 'Private Security Committee', public: false },
      { uid: 'committee-uid-5678', name: 'Board', public: true },
    ]);
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data: resourceType === 'v1_meeting' ? [buildMeeting({ committees: [{ uid: 'committee-uid-1234' }, { uid: 'committee-uid-5678' }] as any })] : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.json.mock.calls[0][0].meetings[0].committee_uids).toEqual(['committee-uid-5678']);
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('committee-uid-1234');
  });

  it('fails closed on a committee lookup error, publishing no UIDs rather than every association', async () => {
    committeeSvc.getCommittees.mockRejectedValue(new Error('committee service 503'));
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data: resourceType === 'v1_meeting' ? [buildMeeting({ committees: [{ uid: 'committee-uid-1234' }] as any })] : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    // Still a 200 with the calendar — the outage costs attribution, not the feed.
    expect(next).not.toHaveBeenCalled();
    expect(res.json.mock.calls[0][0].meetings).toHaveLength(1);
    expect(res.json.mock.calls[0][0].meetings[0].committee_uids).toEqual([]);
  });

  it('returns no meetings when filtered by a committee the public directory does not list', async () => {
    committeeSvc.getCommittees.mockResolvedValue([{ uid: 'committee-uid-5678', name: 'Board', public: true }]);
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting()] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes(PROJECT_UID, { committee: 'committee-uid-1234' });

    await controller.getProjectMeetings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const response = res.json.mock.calls[0][0];
    expect(response.meetings).toEqual([]);
    expect(response.total).toBe(0);
    // The project envelope still resolves, so the page renders its header rather than an error state.
    expect(response.project.uid).toBe(PROJECT_UID);
  });

  it('projects occurrences down to timestamps and status, dropping per-occurrence titles', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data:
          resourceType === 'v1_meeting'
            ? [
                buildMeeting({
                  occurrences: [
                    { occurrence_id: '1630560600', start_time: '2026-09-01T15:00:00Z', duration: 30, status: 'available', title: 'Internal agenda' } as any,
                  ],
                }),
              ]
            : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    const [occurrence] = res.json.mock.calls[0][0].meetings[0].occurrences;
    expect(occurrence).toEqual({ occurrence_id: '1630560600', start_time: '2026-09-01T15:00:00Z', duration: 30, status: 'available' });
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('Internal agenda');
  });

  it('resolves an occurrence with no duration override to the series duration', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({
        data:
          resourceType === 'v1_meeting'
            ? [buildMeeting({ duration: 90, occurrences: [{ occurrence_id: '1630560600', start_time: '2026-09-01T15:00:00Z' } as any] })]
            : [],
        page_token: undefined,
      })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    // MeetingOccurrenceSummary types duration as required — an undefined on the wire would make the
    // client mapper compute a NaN past-state and a silent 60-minute end time.
    expect(res.json.mock.calls[0][0].meetings[0].occurrences[0].duration).toBe(90);
  });

  it('sets a public Cache-Control on the JSON feed', async () => {
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=300');
  });

  // lfx-self-serve-ops#437: a transient project-service failure says nothing about the project, so it reaches the
  // error handler rather than the cacheable unknown-UID envelope.
  it('passes a transient project lookup failure to next() without serving the envelope', async () => {
    const boom = new Error('upstream 503');
    projectSvc.getPubliclyDiscoverableProject.mockRejectedValue(boom);
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(next).toHaveBeenCalledWith(boom);
    expect(res.json).not.toHaveBeenCalled();
    expect(meetingSvc.getMeetings).not.toHaveBeenCalled();
  });

  it('answers a slug metadata outage exactly like an unknown slug, without caching the refusal', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValueOnce({ uid: '', slug: SLUG, exists: false });
    const unknown = buildMeetingsReqRes(SLUG);
    await controller.getProjectMeetings(unknown.req, unknown.res, unknown.next);

    projectSvc.getProjectIdBySlug.mockResolvedValueOnce({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockRejectedValueOnce(new Error('upstream 503'));
    const unavailable = buildMeetingsReqRes(SLUG);
    await controller.getProjectMeetings(unavailable.req, unavailable.res, unavailable.next);

    const [unknownError] = unknown.next.mock.calls[0];
    const [unavailableError] = unavailable.next.mock.calls[0];
    expect(unavailableError).toBeInstanceOf(ResourceNotFoundError);
    expect(unavailableError.statusCode).toBe(404);
    expect(unavailableError.toResponse()).toEqual(unknownError.toResponse());
    expect(unavailable.res.json).not.toHaveBeenCalled();
    expect(unavailable.res.setHeader.mock.calls).toEqual(unknown.res.setHeader.mock.calls);
    expect(unavailable.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });

  it('gates before the meeting/committee fan-out, so a hidden project does no upstream work an unknown one skips', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    expect(meetingSvc.getMeetings).not.toHaveBeenCalled();
    expect(committeeSvc.getCommittees).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({ meetings: [], total: 0, project: { uid: PROJECT_UID, name: '', logo_url: null } });
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=300');
  });

  it('answers a non-discoverable UID exactly like a non-existent UID', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    meetingSvc.getMeetings.mockResolvedValue({ data: [], page_token: undefined });
    const unknown = buildMeetingsReqRes();
    await controller.getProjectMeetings(unknown.req, unknown.res, unknown.next);

    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting()] : [], page_token: undefined })
    );
    const hidden = buildMeetingsReqRes();
    await controller.getProjectMeetings(hidden.req, hidden.res, hidden.next);

    expect(hidden.res.json.mock.calls).toEqual(unknown.res.json.mock.calls);
    expect(hidden.res.setHeader.mock.calls).toEqual(unknown.res.setHeader.mock.calls);
    expect(JSON.stringify(hidden.res.json.mock.calls[0][0])).not.toContain('CNCF');
  });

  it('withholds a hidden project even when filtered by one of its public committees', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const { req, res, next } = buildMeetingsReqRes(PROJECT_UID, { committee: 'committee-uid-1234' });

    await controller.getProjectMeetings(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ meetings: [], total: 0, project: { uid: PROJECT_UID, name: '', logo_url: null } });
  });

  it('passes next() the same not-found error for a non-discoverable slug as for an unknown slug', async () => {
    isUuidMock.mockReturnValue(false);

    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: '', slug: SLUG, exists: false });
    const unknown = buildMeetingsReqRes(SLUG);
    await controller.getProjectMeetings(unknown.req, unknown.res, unknown.next);

    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const hidden = buildMeetingsReqRes(SLUG);
    await controller.getProjectMeetings(hidden.req, hidden.res, hidden.next);

    expect(hidden.res.json).not.toHaveBeenCalled();
    expect(hidden.res.setHeader.mock.calls).toEqual(unknown.res.setHeader.mock.calls);
    expect(hidden.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    const [unknownError] = unknown.next.mock.calls[0];
    const [hiddenError] = hidden.next.mock.calls[0];
    expect(hiddenError).toBeInstanceOf(ResourceNotFoundError);
    expect(unknownError).toBeInstanceOf(ResourceNotFoundError);
    expect(hiddenError.message).toBe(unknownError.message);
    expect(hiddenError.toResponse()).toEqual(unknownError.toResponse());
  });

  it('filters out PRIVATE meetings from the public feed', async () => {
    meetingSvc.getMeetings.mockImplementation((_req: any, _query: any, resourceType: string) =>
      Promise.resolve({ data: resourceType === 'v1_meeting' ? [buildMeeting({ id: 'private-1', visibility: 'private' as any })] : [], page_token: undefined })
    );
    const { req, res, next } = buildMeetingsReqRes();

    await controller.getProjectMeetings(req, res, next);

    const response = res.json.mock.calls[0][0];
    expect(response.meetings).toHaveLength(0);
  });

  it('resolves a slug identifier to a UID before querying meetings', async () => {
    isUuidMock.mockReturnValue(false);
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    const { req, res, next } = buildMeetingsReqRes(SLUG);

    await controller.getProjectMeetings(req, res, next);

    expect(projectSvc.getProjectIdBySlug).toHaveBeenCalledWith(req, SLUG);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledTimes(1);
  });

  it('passes next() a not-found error when the slug is unresolvable', async () => {
    isUuidMock.mockReturnValue(false);
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: '', slug: SLUG, exists: false });
    const { req, res, next } = buildMeetingsReqRes(SLUG);

    await controller.getProjectMeetings(req, res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('uses tags_all with both project and committee tags when committee query param is a valid UUID', async () => {
    const { req, res, next } = buildMeetingsReqRes(PROJECT_UID, { committee: 'committee-uid-1234' });

    await controller.getProjectMeetings(req, res, next);

    expect(next).not.toHaveBeenCalled();
    const [, query] = meetingSvc.getMeetings.mock.calls[0];
    expect(query).toEqual({ tags_all: [`project_uid:${PROJECT_UID}`, 'committee_uid:committee-uid-1234'] });
  });

  it('rejects an invalid committee query param via next() without calling meeting service', async () => {
    const { req, res, next } = buildMeetingsReqRes(PROJECT_UID, { committee: 'not-a-uuid' });

    await controller.getProjectMeetings(req, res, next);

    expect(meetingSvc.getMeetings).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects an invalid project id via next() without an M2M call', async () => {
    const { req, res, next } = buildMeetingsReqRes('bad id!');

    await controller.getProjectMeetings(req, res, next);

    expect(generateM2MTokenMock).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });
});

describe('LENS_REDIRECT_RESOURCES drift guard', () => {
  // Every allowlisted resource must have both a /foundation/<x> and /project/<x> route,
  // otherwise the redirect would 302 to a 404. Read the real route table as text (mocking
  // it would defeat the check) and assert both lens variants exist for each entry.
  const routesSrc = readFileSync(new URL('../../app/app.routes.ts', import.meta.url), 'utf8');

  it.each([...LENS_REDIRECT_RESOURCES])('resource "%s" has both foundation and project routes', (resource) => {
    expect(routesSrc).toContain(`foundation/${resource}`);
    expect(routesSrc).toContain(`project/${resource}`);
  });
});

function buildStaffReqRes(uid: string = PROJECT_UID, body: unknown = {}) {
  const req = {
    params: { uid },
    body,
    query: {},
    headers: {},
    bearerToken: 'user-token',
    path: `/api/projects/${uid}/staff`,
  } as any;
  const res = { json: vi.fn() } as any;
  const next = vi.fn();
  return { req, res, next };
}

function buildPermissionsReqRes(uid: string, username: string, body: unknown = {}) {
  const req = {
    params: { uid, username },
    body,
    query: {},
    headers: {},
    bearerToken: 'user-token',
    path: `/api/projects/${uid}/permissions/${username}`,
  } as any;
  const res = { json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() } as any;
  const next = vi.fn();
  return { req, res, next };
}

describe('ProjectController permissions role validation', () => {
  const EMAIL = 'blair.chen@vendor-corp.example';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['view', 'manage', 'meeting_coordinator'])("addUserToProjectPermissions accepts role '%s' and forwards it", async (role) => {
    const controller = new ProjectController();
    projectSvc.updateProjectPermissions.mockResolvedValue({});
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { email: EMAIL, role });

    await controller.addUserToProjectPermissions(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(projectSvc.updateProjectPermissions).toHaveBeenCalledWith(req, PROJECT_UID, 'add', EMAIL, role, undefined);
  });

  it.each(['view', 'manage', 'meeting_coordinator'])("updateUserPermissionRole accepts role '%s' and forwards it", async (role) => {
    const controller = new ProjectController();
    projectSvc.updateProjectPermissions.mockResolvedValue({});
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { role });

    await controller.updateUserPermissionRole(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(projectSvc.updateProjectPermissions).toHaveBeenCalledWith(req, PROJECT_UID, 'update', 'blairchen', role, undefined, undefined);
  });

  it.each([['owner'], ['none'], [1]])('rejects role %j on add and update without calling the service', async (role) => {
    const controller = new ProjectController();
    const add = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { email: EMAIL, role });
    const update = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { role });

    await controller.addUserToProjectPermissions(add.req, add.res, add.next);
    await controller.updateUserPermissionRole(update.req, update.res, update.next);

    expect(projectSvc.updateProjectPermissions).not.toHaveBeenCalled();
    expect(add.next).toHaveBeenCalledTimes(1);
    expect(update.next).toHaveBeenCalledTimes(1);
  });
});

// GH-3276: `duplicateIdentifiers` on the PUT/DELETE body must reach the service call
// unmodified so a collapsed dual-role row (#3218) is cleared in the same ETag-guarded
// write as the primary identifier, instead of a second non-atomic client call (Copilot
// #3244) that could also misresolve a stale duplicate through the NATS directory
// (Cursor Bugbot #3244).
describe('ProjectController permissions duplicateIdentifiers pass-through', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updateUserPermissionRole passes duplicateIdentifiers from the body through to the service', async () => {
    const controller = new ProjectController();
    projectSvc.updateProjectPermissions.mockResolvedValue({});
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { role: 'manage', duplicateIdentifiers: ['bchen@vendor-corp.example'] });

    await controller.updateUserPermissionRole(req, res, next);

    expect(projectSvc.updateProjectPermissions).toHaveBeenCalledWith(req, PROJECT_UID, 'update', 'blairchen', 'manage', undefined, [
      'bchen@vendor-corp.example',
    ]);
    expect(next).not.toHaveBeenCalled();
  });

  it('updateUserPermissionRole passes undefined when the body carries no duplicateIdentifiers', async () => {
    const controller = new ProjectController();
    projectSvc.updateProjectPermissions.mockResolvedValue({});
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { role: 'manage' });

    await controller.updateUserPermissionRole(req, res, next);

    expect(projectSvc.updateProjectPermissions).toHaveBeenCalledWith(req, PROJECT_UID, 'update', 'blairchen', 'manage', undefined, undefined);
  });

  it('removeUserFromProjectPermissions passes duplicateIdentifiers from the body through to the service', async () => {
    const controller = new ProjectController();
    projectSvc.updateProjectPermissions.mockResolvedValue({});
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { duplicateIdentifiers: ['bchen@vendor-corp.example'] });

    await controller.removeUserFromProjectPermissions(req, res, next);

    expect(projectSvc.updateProjectPermissions).toHaveBeenCalledWith(req, PROJECT_UID, 'remove', 'blairchen', undefined, undefined, [
      'bchen@vendor-corp.example',
    ]);
    expect(res.status).toHaveBeenCalledWith(204);
    expect(next).not.toHaveBeenCalled();
  });

  it('removeUserFromProjectPermissions tolerates a missing body (no duplicateIdentifiers)', async () => {
    const controller = new ProjectController();
    projectSvc.updateProjectPermissions.mockResolvedValue({});
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', undefined);

    await controller.removeUserFromProjectPermissions(req, res, next);

    expect(projectSvc.updateProjectPermissions).toHaveBeenCalledWith(req, PROJECT_UID, 'remove', 'blairchen', undefined, undefined, undefined);
    expect(next).not.toHaveBeenCalled();
  });

  // dealako + Copilot (PR #3244 review): a malformed duplicateIdentifiers must be rejected
  // with a 400 before it reaches the service's array .map()/.filter() calls, not thrown as
  // an uncaught TypeError that surfaces as a 500.
  it('updateUserPermissionRole rejects a non-array duplicateIdentifiers without calling the service', async () => {
    const controller = new ProjectController();
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { role: 'manage', duplicateIdentifiers: 'abc' });

    await controller.updateUserPermissionRole(req, res, next);

    expect(projectSvc.updateProjectPermissions).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('updateUserPermissionRole rejects a duplicateIdentifiers array with non-string elements without calling the service', async () => {
    const controller = new ProjectController();
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { role: 'manage', duplicateIdentifiers: [1, {}] });

    await controller.updateUserPermissionRole(req, res, next);

    expect(projectSvc.updateProjectPermissions).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('removeUserFromProjectPermissions rejects an oversized duplicateIdentifiers array without calling the service', async () => {
    const controller = new ProjectController();
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID, 'blairchen', { duplicateIdentifiers: Array.from({ length: 21 }, (_, i) => `id${i}`) });

    await controller.removeUserFromProjectPermissions(req, res, next);

    expect(projectSvc.updateProjectPermissions).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(res.status).not.toHaveBeenCalledWith(204);
  });
});

describe('ProjectController.updateProjectStaff', () => {
  let controller: ProjectController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
  });

  it('rejects a role outside the editable staff allowlist without calling the service', async () => {
    // opportunity_owner is displayed on the card but intentionally not editable from Self Serve.
    const { req, res, next } = buildStaffReqRes(PROJECT_UID, { role: 'opportunity_owner', assignee: null });

    await controller.updateProjectStaff(req, res, next);

    expect(projectSvc.updateProjectStaff).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects an assignee object whose email is blank', async () => {
    const { req, res, next } = buildStaffReqRes(PROJECT_UID, { role: 'executive_director', assignee: { email: '   ' } });

    await controller.updateProjectStaff(req, res, next);

    expect(projectSvc.updateProjectStaff).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects a malformed assignee email at the boundary, not only in the Angular form', async () => {
    // On the manual-entry path the service persists assignee.email verbatim, so a caller hitting
    // this endpoint directly must not be able to store a non-email as a project's ED/PM address.
    const { req, res, next } = buildStaffReqRes(PROJECT_UID, { role: 'executive_director', assignee: { email: 'not-an-email', name: 'Person Name' } });

    await controller.updateProjectStaff(req, res, next);

    expect(projectSvc.updateProjectStaff).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects a non-string assignee name instead of letting it throw downstream', async () => {
    // `assignee.name?.trim()` in the service only guards null/undefined — a numeric name
    // would TypeError into a 500. The boundary guard must answer a validation error first.
    const { req, res, next } = buildStaffReqRes(PROJECT_UID, { role: 'executive_director', assignee: { email: 'a@b.com', name: 1 } });

    await controller.updateProjectStaff(req, res, next);

    expect(projectSvc.updateProjectStaff).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('passes assignee null through to clear the role and answers with the updated settings', async () => {
    const updated = { executive_director: null };
    projectSvc.updateProjectStaff.mockResolvedValue(updated);
    const { req, res, next } = buildStaffReqRes(PROJECT_UID, { role: 'executive_director', assignee: null });

    await controller.updateProjectStaff(req, res, next);

    expect(projectSvc.updateProjectStaff).toHaveBeenCalledWith(req, PROJECT_UID, 'executive_director', null);
    expect(res.json).toHaveBeenCalledWith(updated);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a manual-entry assignee (email + name) through to the service', async () => {
    projectSvc.updateProjectStaff.mockResolvedValue({});
    const assignee = { email: 'person@example.com', name: 'Person Name' };
    const { req, res, next } = buildStaffReqRes(PROJECT_UID, { role: 'program_manager', assignee });

    await controller.updateProjectStaff(req, res, next);

    expect(projectSvc.updateProjectStaff).toHaveBeenCalledWith(req, PROJECT_UID, 'program_manager', assignee);
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});

// linuxfoundation/lfx-self-serve-ops#434 — uid is interpolated directly into the upstream
// request path, so a non-UUID value must be rejected before projectService is ever called.
describe('ProjectController.getProjectPermissions uid validation', () => {
  let controller: ProjectController;

  function buildPermissionsReqRes(uid: string) {
    const req = { params: { uid }, path: `/projects/${uid}/permissions` } as any;
    const res = { json: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    isUuidMock.mockImplementation((value: string) => value === PROJECT_UID);
  });

  it('rejects a non-UUID uid without calling the project service', async () => {
    const { req, res, next } = buildPermissionsReqRes('../committees/some-committee');

    await controller.getProjectPermissions(req, res, next);

    expect(projectSvc.getProjectSettings).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('passes a valid UUID through to the project service', async () => {
    const settings = { uid: PROJECT_UID };
    projectSvc.getProjectSettings.mockResolvedValue(settings);
    const { req, res, next } = buildPermissionsReqRes(PROJECT_UID);

    await controller.getProjectPermissions(req, res, next);

    expect(projectSvc.getProjectSettings).toHaveBeenCalledWith(req, PROJECT_UID);
    expect(res.json).toHaveBeenCalledWith(settings);
    expect(next).not.toHaveBeenCalled();
  });
});

// linuxfoundation/lfx-self-serve-ops#434 — uid and documentId are both interpolated directly
// into the upstream request path, so a non-UUID value for either must be rejected before
// projectService is ever called (flagged by @dealako on PR #3511 as missing coverage).
describe('ProjectController.downloadProjectDocument uid/documentId validation', () => {
  let controller: ProjectController;

  function buildDocumentReqRes(uid: string, documentId: string) {
    const req = { params: { uid, documentId }, path: `/projects/${uid}/documents/${documentId}` } as any;
    const res = { setHeader: vi.fn(), headersSent: false, writableEnded: false, end: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    isUuidMock.mockImplementation((value: string) => value === PROJECT_UID);
  });

  it('rejects a non-UUID uid without calling the project service', async () => {
    const { req, res, next } = buildDocumentReqRes('../committees/some-committee', PROJECT_UID);

    await controller.downloadProjectDocument(req, res, next);

    expect(projectSvc.getProjectDocumentMetadata).not.toHaveBeenCalled();
    expect(projectSvc.getProjectDocumentStream).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects a non-UUID documentId without calling the project service', async () => {
    const { req, res, next } = buildDocumentReqRes(PROJECT_UID, '../../secrets');

    await controller.downloadProjectDocument(req, res, next);

    expect(projectSvc.getProjectDocumentMetadata).not.toHaveBeenCalled();
    expect(projectSvc.getProjectDocumentStream).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  // Per @dealako on PR #3511: the rejection-only suites above wouldn't catch an
  // over-strict validator that also rejected valid UUIDs.
  it('passes a valid uid/documentId through to the project service', async () => {
    const { req } = buildDocumentReqRes(PROJECT_UID, PROJECT_UID);
    const next = vi.fn();
    projectSvc.getProjectDocumentMetadata.mockResolvedValue({ contentType: 'application/pdf', fileName: 'report.pdf' });
    projectSvc.getProjectDocumentStream.mockResolvedValue(new Response('file-bytes', { headers: { 'Content-Length': '10' } }));

    // A writable stand-in for the Express response, so the controller's pipeline really streams into it
    // (mirrors mentorship-task.controller.spec.ts's `streamRes` helper).
    const chunks: Buffer[] = [];
    const res = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.from(chunk));
        callback();
      },
    }) as Writable & { headersSent: boolean; setHeader: (name: string, value: string) => void };
    res.headersSent = false;
    res.setHeader = vi.fn();

    await controller.downloadProjectDocument(req, res as any, next);

    expect(projectSvc.getProjectDocumentMetadata).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID);
    expect(projectSvc.getProjectDocumentStream).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID);
    expect(next).not.toHaveBeenCalled();
    expect(Buffer.concat(chunks).toString()).toBe('file-bytes');
  });
});

describe('ProjectController.deleteProjectDocument uid/documentId validation', () => {
  let controller: ProjectController;

  function buildDeleteDocumentReqRes(uid: string, documentId: string, type = 'folder') {
    const req = {
      params: { uid, documentId },
      query: { type },
      path: `/projects/${uid}/documents/${documentId}`,
    } as any;
    const res = { json: vi.fn(), status: vi.fn(() => res), send: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    isUuidMock.mockImplementation((value: string) => value === PROJECT_UID);
  });

  it('rejects a non-UUID uid without calling the project service', async () => {
    const { req, res, next } = buildDeleteDocumentReqRes('../committees/some-committee', PROJECT_UID);

    await controller.deleteProjectDocument(req, res, next);

    expect(projectSvc.deleteProjectDocument).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  it('rejects a non-UUID documentId without calling the project service', async () => {
    const { req, res, next } = buildDeleteDocumentReqRes(PROJECT_UID, '../../secrets');

    await controller.deleteProjectDocument(req, res, next);

    expect(projectSvc.deleteProjectDocument).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });

  // Per @dealako on PR #3511: the rejection-only suites above wouldn't catch an
  // over-strict validator that also rejected valid UUIDs.
  it('passes a valid uid/documentId through to the project service', async () => {
    const { req, res, next } = buildDeleteDocumentReqRes(PROJECT_UID, PROJECT_UID);
    projectSvc.deleteProjectDocument.mockResolvedValue(undefined);

    await controller.deleteProjectDocument(req, res, next);

    expect(projectSvc.deleteProjectDocument).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID, 'folder');
    expect(res.status).toHaveBeenCalledWith(204);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['file', 'link', 'folder'])('accepts type=%s', async (type) => {
    const { req, res, next } = buildDeleteDocumentReqRes(PROJECT_UID, PROJECT_UID, type);
    projectSvc.deleteProjectDocument.mockResolvedValue(undefined);

    await controller.deleteProjectDocument(req, res, next);

    expect(projectSvc.deleteProjectDocument).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID, type);
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it('rejects an unknown type without calling the project service', async () => {
    const { req, res, next } = buildDeleteDocumentReqRes(PROJECT_UID, PROJECT_UID, 'meeting');

    await controller.deleteProjectDocument(req, res, next);

    expect(projectSvc.deleteProjectDocument).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
  });
});

// CodeQL js/type-confusion-through-parameter-tampering flags the later fileBuffer.length reads; the
// Buffer.isBuffer guard must reject a string, array, or object body before any of them runs.
describe('ProjectController.uploadProjectDocument body type', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['a string', 'abcd'],
    ['an array', [1, 2, 3, 4]],
    ['an object with a length', { length: 4 }],
  ])('rejects %s body as missing file data', async (_label, body) => {
    const controller = new ProjectController();
    const req = {
      params: { uid: PROJECT_UID },
      body,
      query: { name: 'Charter', file_name: 'charter.pdf', content_type: 'application/pdf', file_size: '4' },
      headers: {},
      path: `/api/projects/${PROJECT_UID}/documents`,
    } as any;
    const next = vi.fn();

    await controller.uploadProjectDocument(req, { json: vi.fn(), status: vi.fn().mockReturnThis() } as any, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ validationErrors: [expect.objectContaining({ field: 'body' })] }));
    expect(projectSvc.uploadProjectDocument).not.toHaveBeenCalled();
  });
});

describe('ProjectController.getPublicProjectSummary', () => {
  let controller: ProjectController;

  const summaryReqRes = (identifier: string) => {
    const req = { params: { identifier }, query: {}, headers: {}, bearerToken: undefined, path: `/public/api/projects/${identifier}/summary` } as any;
    const res = { json: vi.fn(), setHeader: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    generateM2MTokenMock.mockResolvedValue('m2m-token');
    isUuidMock.mockImplementation((value: string) => value === PROJECT_UID);
    computeIsFoundationMock.mockReturnValue(true);
  });

  it('returns exactly the branding fields for a public project, cacheable, using the M2M token', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(
      buildProject({
        name: 'Cloud Native',
        slug: SLUG,
        logo_url: 'https://cdn.example/cncf.svg',
        description: 'private-ish',
        parent_uid: 'parent-1',
      } as Partial<Project>)
    );
    const { req, res, next } = summaryReqRes(PROJECT_UID);

    await controller.getPublicProjectSummary(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(req.bearerToken).toBe('m2m-token');
    // Exact key set: nothing else the project record carries (or the caller) can reach an anonymous response.
    expect(res.json).toHaveBeenCalledWith({ name: 'Cloud Native', slug: SLUG, logo_url: 'https://cdn.example/cncf.svg', is_foundation: true });
    expect(res.setHeader).toHaveBeenLastCalledWith('Cache-Control', 'public, max-age=300');
  });

  it('resolves a slug and reports a missing logo as null', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(buildProject({ name: 'Cloud Native', slug: SLUG, logo_url: '' } as Partial<Project>));
    computeIsFoundationMock.mockReturnValue(false);
    const { req, res, next } = summaryReqRes(SLUG);

    await controller.getPublicProjectSummary(req, res, next);

    expect(res.json).toHaveBeenCalledWith({ name: 'Cloud Native', slug: SLUG, logo_url: null, is_foundation: false });
  });

  it('answers a non-public project with a non-cacheable 404 and no body', async () => {
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const { req, res, next } = summaryReqRes(PROJECT_UID);

    await controller.getPublicProjectSummary(req, res, next);

    expect(res.json).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ResourceNotFoundError));
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.setHeader).not.toHaveBeenCalledWith('Cache-Control', 'public, max-age=300');
  });

  it('answers an unknown slug exactly like a hidden project', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: '', slug: 'nope', exists: false });
    const unknown = summaryReqRes('nope');
    await controller.getPublicProjectSummary(unknown.req, unknown.res, unknown.next);

    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: 'hidden', exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockResolvedValue(null);
    const hidden = summaryReqRes('hidden');
    await controller.getPublicProjectSummary(hidden.req, hidden.res, hidden.next);

    const unknownError = unknown.next.mock.calls[0][0];
    const hiddenError = hidden.next.mock.calls[0][0];
    expect(unknownError).toBeInstanceOf(ResourceNotFoundError);
    expect(hiddenError).toBeInstanceOf(ResourceNotFoundError);
    expect(hiddenError.statusCode).toBe(unknownError.statusCode);
    expect(unknown.res.json).not.toHaveBeenCalled();
    expect(hidden.res.json).not.toHaveBeenCalled();
  });

  it('answers a slug whose metadata lookup fails like an unknown slug', async () => {
    projectSvc.getProjectIdBySlug.mockResolvedValue({ uid: PROJECT_UID, slug: SLUG, exists: true });
    projectSvc.getPubliclyDiscoverableProject.mockRejectedValue(new Error('upstream down'));
    const { req, res, next } = summaryReqRes(SLUG);

    await controller.getPublicProjectSummary(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ResourceNotFoundError));
    expect(res.json).not.toHaveBeenCalled();
  });

  it('rejects a malformed identifier without any upstream call', async () => {
    const { req, res, next } = summaryReqRes('bad id/..');

    await controller.getPublicProjectSummary(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(generateM2MTokenMock).not.toHaveBeenCalled();
  });
});

describe('ProjectController.updateProjectDocument', () => {
  let controller: ProjectController;

  function buildUpdateDocumentReqRes(overrides: { uid?: string; documentId?: string; type?: string | undefined; body?: unknown } = {}) {
    const uid = overrides.uid ?? PROJECT_UID;
    const documentId = overrides.documentId ?? PROJECT_UID;
    const req = {
      params: { uid, documentId },
      query: 'type' in overrides ? { type: overrides.type } : { type: 'link' },
      body: 'body' in overrides ? overrides.body : { name: 'Renamed' },
      path: `/projects/${uid}/documents/${documentId}`,
    } as any;
    const res = { json: vi.fn(), status: vi.fn(() => res), send: vi.fn() } as any;
    const next = vi.fn();
    return { req, res, next };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
    isUuidMock.mockImplementation((value: string) => value === PROJECT_UID);
  });

  it('passes a rename through to the project service and returns the updated document', async () => {
    const { req, res, next } = buildUpdateDocumentReqRes();
    const updated = { uid: PROJECT_UID, type: 'link', name: 'Renamed' };
    projectSvc.updateProjectDocument.mockResolvedValue(updated);

    await controller.updateProjectDocument(req, res, next);

    expect(projectSvc.updateProjectDocument).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID, 'link', { name: 'Renamed' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(updated);
    expect(next).not.toHaveBeenCalled();
  });

  it('passes a move to the root (a null folder) through as null, not as a missing field', async () => {
    const { req, res, next } = buildUpdateDocumentReqRes({ body: { parent_uid: null } });
    projectSvc.updateProjectDocument.mockResolvedValue({});

    await controller.updateProjectDocument(req, res, next);

    expect(projectSvc.updateProjectDocument).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID, 'link', { parent_uid: null });
  });

  it.each(['file', 'link', 'folder'])('accepts type=%s', async (type) => {
    const { req, res, next } = buildUpdateDocumentReqRes({ type, body: { name: 'Renamed' } });
    projectSvc.updateProjectDocument.mockResolvedValue({});

    await controller.updateProjectDocument(req, res, next);

    expect(projectSvc.updateProjectDocument).toHaveBeenCalledWith(req, PROJECT_UID, PROJECT_UID, type, { name: 'Renamed' });
  });

  it.each([
    ['a non-UUID uid', { uid: '../committees/some-committee' }],
    ['a non-UUID documentId', { documentId: '../../secrets' }],
    ['no type', { type: undefined }],
    ['an unknown type', { type: 'meeting' }],
    ['no body', { body: undefined }],
    ['an empty body', { body: {} }],
    ['a blank name', { body: { name: '   ' } }],
    ['a name over the project limit', { body: { name: 'x'.repeat(256) } }],
    ['a folder id that is not a UUID', { body: { parent_uid: 'nope' } }],
    ['a move of a folder', { type: 'folder', body: { parent_uid: PROJECT_UID } }],
    ['a field that cannot be edited', { body: { name: 'Ok', url: 'https://example.com' } }],
  ])('rejects %s without calling the project service', async (_label, overrides) => {
    const { req, res, next } = buildUpdateDocumentReqRes(overrides);

    await controller.updateProjectDocument(req, res, next);

    expect(projectSvc.updateProjectDocument).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('passes an upstream failure to the error handler', async () => {
    const { req, res, next } = buildUpdateDocumentReqRes();
    const failure = new Error('upstream down');
    projectSvc.updateProjectDocument.mockRejectedValue(failure);

    await controller.updateProjectDocument(req, res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('ProjectController — formation definition', () => {
  let controller: ProjectController;

  function reqRes(headers: Record<string, string> = {}) {
    const req = { params: { uid: PROJECT_UID }, body: { software_license: 'MIT' }, get: (name: string) => headers[name] } as any;
    const res = { json: vi.fn(), set: vi.fn() } as any;
    return { req, res, next: vi.fn() };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new ProjectController();
  });

  it('returns the definition with its ETag, excluded from HTTP caching', async () => {
    projectSvc.getFormationDefinition.mockResolvedValue({ definition: { uid: PROJECT_UID }, etag: '3' });
    const { req, res, next } = reqRes();

    await controller.getFormationDefinition(req, res, next);

    expect(res.set).toHaveBeenCalledWith('ETag', '3');
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.json).toHaveBeenCalledWith({ uid: PROJECT_UID });
    expect(next).not.toHaveBeenCalled();
  });

  it('passes If-Match to the write', async () => {
    projectSvc.updateFormationDefinition.mockResolvedValue({ uid: PROJECT_UID });
    const { req, res, next } = reqRes({ 'If-Match': '3' });

    await controller.updateFormationDefinition(req, res, next);

    expect(projectSvc.updateFormationDefinition).toHaveBeenCalledWith(req, PROJECT_UID, '3', { software_license: 'MIT' });
    expect(res.json).toHaveBeenCalledWith({ uid: PROJECT_UID });
  });

  it('refuses a write without If-Match before calling the service', async () => {
    const { req, res, next } = reqRes();

    await controller.updateFormationDefinition(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
    expect(projectSvc.updateFormationDefinition).not.toHaveBeenCalled();
  });
});
