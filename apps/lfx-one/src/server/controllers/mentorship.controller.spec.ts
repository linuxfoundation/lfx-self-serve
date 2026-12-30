// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The import graph transitively reaches Angular's partially-compiled @angular/common,
// which needs the JIT compiler under vitest.
import '@angular/compiler';

import { MENTORSHIP_ENROLL_NAME_MAX } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('../utils/auth-helper', () => ({
  getUsernameFromAuth: vi.fn(async () => 'test-user'),
}));

const { MentorshipController } = await import('./mentorship.controller');
const { MentorshipService } = await import('../services/mentorship.service');
const { AuthenticationError, MicroserviceError, ServiceValidationError } = await import('../errors');
const { getUsernameFromAuth } = await import('../utils/auth-helper');
const { logger } = await import('../services/logger.service');

describe('MentorshipController program review', () => {
  const programId = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
  const review = { id: programId, name: 'Test Program', status: 'published' as const };
  let controller: InstanceType<typeof MentorshipController>;
  let res: Response;
  let next: NextFunction;

  const buildReq = (params: Record<string, string>, body?: unknown): Request => ({ params, body }) as unknown as Request;

  beforeEach(() => {
    controller = new MentorshipController();
    res = { json: vi.fn() } as unknown as Response;
    next = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the review for a program UUID', async () => {
    const details = {
      ...review,
      status: 'pending' as const,
      projectName: null,
      description: null,
      logoUrl: null,
      repoUrl: null,
      codeOfConductUrl: null,
      ciiProjectId: null,
      skills: [],
      createdOn: null,
      submitter: null,
      hasDetails: true,
    };
    const getProgramReview = vi.spyOn(MentorshipService.prototype, 'getProgramReview').mockResolvedValue(details);

    await controller.getProgramReview(buildReq({ programId }), res, next);

    expect(getProgramReview).toHaveBeenCalledWith(expect.anything(), programId);
    expect(res.json).toHaveBeenCalledWith(details);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['mp_gridflow_fall26', 'not-a-uuid', ' '])('rejects the non-UUID program id %j before calling upstream', async (badId) => {
    const getProgramReview = vi.spyOn(MentorshipService.prototype, 'getProgramReview');

    await controller.getProgramReview(buildReq({ programId: badId }), res, next);

    expect(getProgramReview).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('submits a valid decision and returns the updated review', async () => {
    const submit = vi.spyOn(MentorshipService.prototype, 'submitProgramDecision').mockResolvedValue(review);

    await controller.submitProgramDecision(buildReq({ programId }, { decision: 'approve' }), res, next);

    expect(submit).toHaveBeenCalledWith(expect.anything(), programId, 'approve');
    expect(res.json).toHaveBeenCalledWith(review);
  });

  it.each([{ decision: 'publish' }, { decision: 'published' }, {}, undefined])('rejects the decision body %j', async (body) => {
    const submit = vi.spyOn(MentorshipService.prototype, 'submitProgramDecision');

    await controller.submitProgramDecision(buildReq({ programId }, body), res, next);

    expect(submit).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  // The page maps 403 to forbidden and 409 to already decided, so the upstream status must reach the error handler unchanged.
  const upstreamError = (status: number, path: string) => MicroserviceError.fromMicroserviceResponse(status, 'Upstream', {}, 'LFX_V2_SERVICE', path);

  it.each([403, 404, 409])('passes an upstream %i on load to the error handler with its status', async (status) => {
    const error = upstreamError(status, `/mentorship/v1/programs/${programId}`);
    vi.spyOn(MentorshipService.prototype, 'getProgramReview').mockRejectedValue(error);

    await controller.getProgramReview(buildReq({ programId }), res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: status }));
    expect(res.json).not.toHaveBeenCalled();
  });

  it.each([403, 409])('passes an upstream %i on the decision to the error handler with its status', async (status) => {
    const error = upstreamError(status, `/mentorship/v1/programs/${programId}/decision`);
    vi.spyOn(MentorshipService.prototype, 'submitProgramDecision').mockRejectedValue(error);

    await controller.submitProgramDecision(buildReq({ programId }, { decision: 'approve' }), res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: status }));
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('MentorshipController enroll lookups', () => {
  let controller: InstanceType<typeof MentorshipController>;
  let res: Response;
  let next: NextFunction;

  // Express parses a repeated query param into an array.
  const buildReq = (query: Record<string, string | string[]>): Request => ({ query }) as unknown as Request;

  beforeEach(() => {
    controller = new MentorshipController();
    res = { json: vi.fn() } as unknown as Response;
    next = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('returns the upstream availability and logs only the flag', async () => {
    const isAvailable = vi.spyOn(MentorshipService.prototype, 'isProgramNameAvailable').mockResolvedValue({ available: false });

    await controller.isProgramNameAvailable(buildReq({ name: '  Secret Program Name ' }), res, next);

    expect(isAvailable).toHaveBeenCalledWith(expect.anything(), 'Secret Program Name', undefined);
    expect(res.json).toHaveBeenCalledWith({ available: false });
    expect(
      vi
        .mocked(logger.success)
        .mock.calls.map(([, , , metadata]) => JSON.stringify(metadata))
        .join()
    ).not.toContain('Secret Program Name');
  });

  it('passes a program to leave out of the check', async () => {
    const isAvailable = vi.spyOn(MentorshipService.prototype, 'isProgramNameAvailable').mockResolvedValue({ available: true });
    const programId = '3f2c1a9e-7b4d-4c1e-9a55-0d6e8f1a2b3c';

    await controller.isProgramNameAvailable(buildReq({ name: 'Program', excludeProgramId: programId }), res, next);

    expect(isAvailable).toHaveBeenCalledWith(expect.anything(), 'Program', programId);
  });

  it('rejects a program to leave out that is not a UUID before calling upstream', async () => {
    const isAvailable = vi.spyOn(MentorshipService.prototype, 'isProgramNameAvailable');

    await controller.isProgramNameAvailable(buildReq({ name: 'Program', excludeProgramId: 'program-1' }), res, next);

    expect(isAvailable).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('rejects a blank name before calling upstream', async () => {
    const isAvailable = vi.spyOn(MentorshipService.prototype, 'isProgramNameAvailable');

    await controller.isProgramNameAvailable(buildReq({ name: '   ' }), res, next);

    expect(isAvailable).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('rejects a name longer than the form allows before calling upstream', async () => {
    const isAvailable = vi.spyOn(MentorshipService.prototype, 'isProgramNameAvailable');

    await controller.isProgramNameAvailable(buildReq({ name: 'a'.repeat(MENTORSHIP_ENROLL_NAME_MAX + 1) }), res, next);

    expect(isAvailable).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('forwards an upstream name-check failure to the error handler', async () => {
    const failure = new MicroserviceError('upstream failed', 500, 'UPSTREAM_ERROR');
    vi.spyOn(MentorshipService.prototype, 'isProgramNameAvailable').mockRejectedValue(failure);

    await controller.isProgramNameAvailable(buildReq({ name: 'Program' }), res, next);

    expect(next).toHaveBeenCalledWith(failure);
    expect(res.json).not.toHaveBeenCalled();
  });

  it('parses the project search, page_token and page_size and returns the page', async () => {
    const page = { data: [{ id: 'uid-1', name: 'Alpha', slug: 'alpha' }], page_token: 'cursor-3' };
    const getLfProjects = vi.spyOn(MentorshipService.prototype, 'getLfProjects').mockResolvedValue(page);

    await controller.getLfProjects(buildReq({ search: ' alp ', page_token: ' cursor-2 ', page_size: '5' }), res, next);

    expect(getLfProjects).toHaveBeenCalledWith(expect.anything(), { search: 'alp', pageToken: 'cursor-2', limit: 5 });
    expect(res.json).toHaveBeenCalledWith(page);
  });

  it('passes a parent project through, so the Foundation lens picker lists its sub-projects only', async () => {
    const parentUid = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    const getLfProjects = vi.spyOn(MentorshipService.prototype, 'getLfProjects').mockResolvedValue({ data: [] });

    await controller.getLfProjects(buildReq({ parentUid: ` ${parentUid} ` }), res, next);

    expect(getLfProjects).toHaveBeenCalledWith(expect.anything(), { search: undefined, pageToken: undefined, limit: undefined, parentUid });
  });

  it.each([['cncf'], [['7c9e6679-7425-40de-944b-e07fc1f90ae7', '0b8a4c62-0d1e-4a55-9a3c-2f6e8d9b1c47']]])(
    'rejects a parent project %j that is not one UUID with a 400, rather than listing every project',
    async (parentUid) => {
      const getLfProjects = vi.spyOn(MentorshipService.prototype, 'getLfProjects');

      await controller.getLfProjects(buildReq({ parentUid }), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(getLfProjects).not.toHaveBeenCalled();
    }
  );
});

describe('MentorshipController LFX profile sync', () => {
  const fields = { firstName: 'Test', lastName: 'User', logoUrl: 'https://example.com/avatar.png' };
  let controller: InstanceType<typeof MentorshipController>;
  let res: Response;
  let next: NextFunction;

  const buildReq = (body?: unknown): Request => ({ params: {}, body }) as unknown as Request;

  beforeEach(() => {
    controller = new MentorshipController();
    res = { status: vi.fn().mockReturnThis(), send: vi.fn() } as unknown as Response;
    next = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('hands the checked fields to the sync and answers 204', async () => {
    const sync = vi.spyOn(MentorshipService.prototype, 'syncLfxProfileFields').mockResolvedValue(2);

    await controller.syncLfxProfile(buildReq(fields), res, next);

    expect(sync).toHaveBeenCalledWith(expect.anything(), fields);
    expect(res.status).toHaveBeenCalledWith(204);
    expect(next).not.toHaveBeenCalled();
  });

  it('ignores an email in the body, since the sync reads the verified primary email itself', async () => {
    const sync = vi.spyOn(MentorshipService.prototype, 'syncLfxProfileFields').mockResolvedValue(1);

    await controller.syncLfxProfile(buildReq({ ...fields, email: 'not-an-email' }), res, next);

    expect(sync).toHaveBeenCalledWith(expect.anything(), fields);
    expect(res.status).toHaveBeenCalledWith(204);
  });

  it.each([undefined, 'text', { logoUrl: 'http://example.com/avatar.png' }, { firstName: '' }])('rejects the body %j before calling upstream', async (body) => {
    const sync = vi.spyOn(MentorshipService.prototype, 'syncLfxProfileFields');

    await controller.syncLfxProfile(buildReq(body), res, next);

    expect(sync).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('refuses a caller with no session', async () => {
    vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(null as unknown as string);
    const sync = vi.spyOn(MentorshipService.prototype, 'syncLfxProfileFields');

    await controller.syncLfxProfile(buildReq(fields), res, next);

    expect(sync).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });
});

describe('MentorshipController mentee details', () => {
  const applicationId = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
  let res: Response;
  let next: NextFunction;

  const get = (id: string): Promise<void> => new MentorshipController().getMenteeDetails({ params: { applicationId: id } } as unknown as Request, res, next);

  beforeEach(() => {
    res = { json: vi.fn(), setHeader: vi.fn() } as unknown as Response;
    next = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the details, kept out of shared caches, and logs only the application id', async () => {
    const details = { userId: 'u1', name: 'Test Mentee' } as never;
    const read = vi.spyOn(MentorshipService.prototype, 'getMenteeDetails').mockResolvedValue(details);

    await get(applicationId);

    expect(read).toHaveBeenCalledWith(expect.anything(), applicationId);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(res.json).toHaveBeenCalledWith(details);
    expect(logger.success).toHaveBeenLastCalledWith(expect.anything(), 'get_mentorship_mentee_details', 0, { applicationId });
  });

  it('refuses an id that is not a UUID without calling upstream', async () => {
    const read = vi.spyOn(MentorshipService.prototype, 'getMenteeDetails');

    await get('12');

    expect(read).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
  });

  it('refuses a caller who is not signed in', async () => {
    vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(null);

    await get(applicationId);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it.each([403, 404])('passes upstream’s %i through', async (status) => {
    const error = new MicroserviceError('refused', status, 'REFUSED');
    vi.spyOn(MentorshipService.prototype, 'getMenteeDetails').mockRejectedValue(error);

    await get(applicationId);

    expect(next).toHaveBeenCalledWith(error);
    expect(res.json).not.toHaveBeenCalled();
  });
});
