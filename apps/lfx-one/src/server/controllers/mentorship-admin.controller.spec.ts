// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The import graph transitively reaches Angular's partially-compiled @angular/common,
// which needs the JIT compiler under vitest.
import '@angular/compiler';

import { MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX, MENTORSHIP_ADMIN_STATUS_NOTE_MAX, MENTORSHIP_MENTEE_NOTE_MAX } from '@lfx-one/shared/constants';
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

const { MentorshipAdminController } = await import('./mentorship-admin.controller');
const { MentorshipAdminService } = await import('../services/mentorship-admin.service');
const { MentorshipActivityService } = await import('../services/mentorship-activity.service');
const { AuthenticationError } = await import('../errors');
const { getUsernameFromAuth } = await import('../utils/auth-helper');
const { logger } = await import('../services/logger.service');

describe('MentorshipAdminController', () => {
  let controller: InstanceType<typeof MentorshipAdminController>;
  let res: Response;
  let next: NextFunction;

  const buildReq = (query: Record<string, unknown> = {}, params: Record<string, unknown> = {}): Request => ({ params, query }) as unknown as Request;

  beforeEach(() => {
    controller = new MentorshipAdminController();
    res = { json: vi.fn() } as unknown as Response;
    next = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getPrograms', () => {
    it('answers with the page, defaulting to offset 0 and limit 12', async () => {
      const page = { data: [], total: 0 };
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getPrograms').mockResolvedValue(page);

      await controller.getPrograms(buildReq(), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), { search: undefined, status: undefined, offset: 0, limit: 12 });
      expect(res.json).toHaveBeenCalledWith(page);
      expect(next).not.toHaveBeenCalled();
    });

    it('passes the trimmed search, status and paging to the service', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getPrograms').mockResolvedValue({ data: [], total: 0 });

      await controller.getPrograms(buildReq({ search: '  grid ', status: 'in-progress', offset: '12', limit: '24' }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), { search: 'grid', status: 'in-progress', offset: 12, limit: 24 });
    });

    it('never logs the search text', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'getPrograms').mockResolvedValue({ data: [], total: 0 });

      await controller.getPrograms(buildReq({ search: 'secret-name' }), res, next);

      expect(JSON.stringify(vi.mocked(logger.success).mock.calls.map((call) => call[3]))).not.toContain('secret-name');
    });

    it('rejects an unknown status with a 400', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getPrograms');

      await controller.getPrograms(buildReq({ status: 'bogus' }), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
    });

    it('rejects a limit above 50 and a non-integer offset with a 400', async () => {
      await controller.getPrograms(buildReq({ limit: '51' }), res, next);
      await controller.getPrograms(buildReq({ offset: 'x' }), res, next);

      expect(next).toHaveBeenCalledTimes(2);
      expect(vi.mocked(next).mock.calls.every(([error]) => (error as { statusCode?: number }).statusCode === 400)).toBe(true);
    });

    it('rejects a repeated search, status or offset with a 400', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getPrograms');

      await controller.getPrograms(buildReq({ search: ['a', 'b'] }), res, next);
      await controller.getPrograms(buildReq({ status: ['accepting', 'hidden'] }), res, next);
      await controller.getPrograms(buildReq({ offset: ['0', '12'] }), res, next);

      expect(vi.mocked(next).mock.calls.map(([error]) => (error as { statusCode?: number }).statusCode)).toEqual([400, 400, 400]);
      expect(read).not.toHaveBeenCalled();
    });

    it('passes a service failure to next', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'getPrograms').mockRejectedValue(error);

      await controller.getPrograms(buildReq(), res, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(res.json).not.toHaveBeenCalled();
    });

    it('passes an AuthenticationError to next when no user is signed in', async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(null as unknown as string);
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getPrograms');

      await controller.getPrograms(buildReq(), res, next);

      expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
      expect(read).not.toHaveBeenCalled();
    });
  });

  describe('getProjectPrograms', () => {
    const PROJECT_UID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

    it('passes the project and the parsed filters and paging to the service', async () => {
      const page = { data: [], total: 0 };
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms').mockResolvedValue(page);

      await controller.getProjectPrograms(buildReq({ search: ' grid ', status: 'hidden', offset: '12' }, { projectUid: ` ${PROJECT_UID} ` }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, { search: 'grid', status: 'hidden', offset: 12, limit: 12, includeSubprojects: false });
      expect(res.json).toHaveBeenCalledWith(page);
      expect(next).not.toHaveBeenCalled();
    });

    it('asks for the sub-projects’ programs too when includeSubprojects is true (the Foundation lens)', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms').mockResolvedValue({ data: [], total: 0 });

      await controller.getProjectPrograms(buildReq({ includeSubprojects: 'true' }, { projectUid: PROJECT_UID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, expect.objectContaining({ includeSubprojects: true }));
    });

    it('rejects an includeSubprojects that is not true or false with a 400', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms');

      await controller.getProjectPrograms(buildReq({ includeSubprojects: 'yes' }, { projectUid: PROJECT_UID }), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
    });

    it.each([['not-a-uuid'], ['']])('rejects the project %j with a 400', async (projectUid) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms');

      await controller.getProjectPrograms(buildReq({}, { projectUid }), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
    });

    it('rejects an unknown status with a 400', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms');

      await controller.getProjectPrograms(buildReq({ status: 'bogus' }, { projectUid: PROJECT_UID }), res, next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
    });

    it('passes a service failure, such as the gateway’s 403, to next', async () => {
      const error = Object.assign(new Error('Forbidden'), { statusCode: 403 });
      vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms').mockRejectedValue(error);

      await controller.getProjectPrograms(buildReq({}, { projectUid: PROJECT_UID }), res, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(res.json).not.toHaveBeenCalled();
    });

    it('passes an AuthenticationError to next when no user is signed in', async () => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(null as unknown as string);
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProjectPrograms');

      await controller.getProjectPrograms(buildReq({}, { projectUid: PROJECT_UID }), res, next);

      expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
      expect(read).not.toHaveBeenCalled();
    });
  });

  const PROGRAM_ID = '3f2b8c1e-7a44-4d0e-9b55-0c1d2e3f4a5b';
  const TERM_ID = '9a1c2d3e-4b5f-4a6b-8c7d-1e2f3a4b5c6d';
  const statusCodes = () => vi.mocked(next).mock.calls.map(([error]) => (error as { statusCode?: number }).statusCode);

  describe('getProgram', () => {
    it('answers with the program page', async () => {
      const page = { program: { id: PROGRAM_ID } } as never;
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramPage').mockResolvedValue(page);

      await controller.getProgram(buildReq({}, { programId: ` ${PROGRAM_ID} ` }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID);
      expect(res.json).toHaveBeenCalledWith(page);
    });

    it('rejects a program id that is not a UUID with a 400', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramPage');

      await controller.getProgram(buildReq({}, { programId: 'program-one' }), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });
  });

  describe('getEnrollTemplate', () => {
    const template = { name: 'private-program-name', prerequisites: [{ id: 'imported-0' }, { id: 'imported-1' }] } as never;

    it('answers with the mapped template and logs only the id and the prerequisite count', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getEnrollTemplate').mockResolvedValue(template);

      await controller.getEnrollTemplate(buildReq({}, { programId: ` ${PROGRAM_ID} ` }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID);
      expect(res.json).toHaveBeenCalledWith(template);
      expect(logger.success).toHaveBeenCalledWith(expect.anything(), 'get_mentorship_admin_enroll_template', expect.anything(), {
        programId: PROGRAM_ID,
        count: 2,
      });
    });

    it('rejects a program id that is not a UUID with a 400 and no upstream call', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getEnrollTemplate');

      await controller.getEnrollTemplate(buildReq({}, { programId: 'program-one' }), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });

    it.each([403, 404])('passes an upstream %i to next', async (status) => {
      const error = Object.assign(new Error('upstream'), { statusCode: status });
      vi.spyOn(MentorshipAdminService.prototype, 'getEnrollTemplate').mockRejectedValue(error);

      await controller.getEnrollTemplate(buildReq({}, { programId: PROGRAM_ID }), res, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(res.json).not.toHaveBeenCalled();
    });
  });

  describe('getProgramMentees', () => {
    const emptyPage = { data: [], total: 0 };

    it('passes the query to the service, defaulting to offset 0 and limit 10', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentees').mockResolvedValue(emptyPage);

      await controller.getProgramMentees(buildReq({ type: 'current' }, { programId: PROGRAM_ID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, {
        type: 'current',
        status: undefined,
        termId: undefined,
        search: undefined,
        offset: 0,
        limit: 10,
      });
      expect(res.json).toHaveBeenCalledWith(emptyPage);
    });

    it('passes the trimmed search, status, term and paging', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentees').mockResolvedValue(emptyPage);

      await controller.getProgramMentees(
        buildReq({ type: 'past', status: 'pending', termId: TERM_ID, search: '  ada ', offset: '10', limit: '50' }, { programId: PROGRAM_ID }),
        res,
        next
      );

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, {
        type: 'past',
        status: 'pending',
        termId: TERM_ID,
        search: 'ada',
        offset: 10,
        limit: 50,
      });
    });

    it.each([
      ['current', 'applied'],
      ['current', 'tasks-completed'],
      ['past', 'pending'],
    ])('takes the %s tab status filter %s', async (type, status) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentees').mockResolvedValue(emptyPage);

      await controller.getProgramMentees(buildReq({ type, status }, { programId: PROGRAM_ID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, expect.objectContaining({ type, status }));
    });

    it.each([
      ['a bad program id', {}, { programId: 'nope' }],
      ['a missing type', {}, { programId: PROGRAM_ID }],
      ['an unknown type', { type: 'all' }, { programId: PROGRAM_ID }],
      ['an unknown status', { type: 'current', status: 'hold' }, { programId: PROGRAM_ID }],
      ['the wire pending on the current tab', { type: 'current', status: 'pending' }, { programId: PROGRAM_ID }],
      ['a display status on the past tab', { type: 'past', status: 'tasks-completed' }, { programId: PROGRAM_ID }],
      ['the upstream tasks_submitted', { type: 'current', status: 'tasks_submitted' }, { programId: PROGRAM_ID }],
      ['a bad term id', { type: 'current', termId: 'spring' }, { programId: PROGRAM_ID }],
      ['a bad offset', { type: 'current', offset: '-1' }, { programId: PROGRAM_ID }],
      ['a limit above 50', { type: 'current', limit: '51' }, { programId: PROGRAM_ID }],
      ['a limit of 0', { type: 'current', limit: '0' }, { programId: PROGRAM_ID }],
      ['a repeated type', { type: ['current', 'past'] }, { programId: PROGRAM_ID }],
    ])('rejects %s with a 400', async (_label, query, params) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentees');

      await controller.getProgramMentees(buildReq(query, params), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });

    it('never logs the search text', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentees').mockResolvedValue(emptyPage);

      await controller.getProgramMentees(buildReq({ type: 'current', search: 'secret-name' }, { programId: PROGRAM_ID }), res, next);

      expect(JSON.stringify(vi.mocked(logger.success).mock.calls.map((call) => call[3]))).not.toContain('secret-name');
    });

    it('passes a service failure to next', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentees').mockRejectedValue(error);

      await controller.getProgramMentees(buildReq({ type: 'current' }, { programId: PROGRAM_ID }), res, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('exportProgramMentees', () => {
    const exportRes = () =>
      ({ setHeader: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn(), send: vi.fn() }) as unknown as Response & {
        setHeader: ReturnType<typeof vi.fn>;
        status: ReturnType<typeof vi.fn>;
        end: ReturnType<typeof vi.fn>;
        send: ReturnType<typeof vi.fn>;
      };

    it('sends the CSV as a private, named attachment with a byte order mark', async () => {
      const read = vi
        .spyOn(MentorshipAdminService.prototype, 'exportProgramMentees')
        .mockResolvedValue({ csv: 'csv-body', count: 1, truncated: false, fileLinksTruncated: false });
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'current', status: 'accepted' }, { programId: PROGRAM_ID }), out, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, 'current', 'accepted');
      expect(out.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
      expect(out.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('filename="current-mentees-accepted.csv"'));
      expect(out.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
      expect(out.send).toHaveBeenCalledWith('\ufeffcsv-body');
      expect(next).not.toHaveBeenCalled();
    });

    it('exports every status as <tab>-mentees-all.csv when no status is given', async () => {
      const read = vi
        .spyOn(MentorshipAdminService.prototype, 'exportProgramMentees')
        .mockResolvedValue({ csv: 'csv-body', count: 1, truncated: false, fileLinksTruncated: false });
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'current' }, { programId: PROGRAM_ID }), out, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, 'current', undefined);
      expect(out.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('filename="current-mentees-all.csv"'));
    });

    it('exports Past Mentees on their wire status as past-mentees-<status>.csv', async () => {
      const read = vi
        .spyOn(MentorshipAdminService.prototype, 'exportProgramMentees')
        .mockResolvedValue({ csv: 'csv-body', count: 1, truncated: false, fileLinksTruncated: false });
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'past', status: 'pending' }, { programId: PROGRAM_ID }), out, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, 'past', 'pending');
      expect(out.setHeader).toHaveBeenCalledWith('Content-Disposition', expect.stringContaining('filename="past-mentees-pending.csv"'));
      expect(next).not.toHaveBeenCalled();
    });

    it('sends a cut-short export with X-Export-Truncated set to its row count, and none when complete', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees').mockResolvedValueOnce({
        csv: 'csv-body',
        count: 2500,
        truncated: true,
        fileLinksTruncated: false,
      });
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'past' }, { programId: PROGRAM_ID }), out, next);

      expect(out.setHeader).toHaveBeenCalledWith('X-Export-Truncated', '2500');
      expect(out.send).toHaveBeenCalledWith('\ufeffcsv-body');

      vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees').mockResolvedValueOnce({
        csv: 'csv-body',
        count: 1,
        truncated: false,
        fileLinksTruncated: false,
      });
      const complete = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'past' }, { programId: PROGRAM_ID }), complete, next);

      expect(complete.setHeader).not.toHaveBeenCalledWith('X-Export-Truncated', expect.anything());
    });

    it('flags an export whose term task read was cut short with X-Export-File-Links-Truncated, and none otherwise', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees').mockResolvedValueOnce({
        csv: 'csv-body',
        count: 3,
        truncated: false,
        fileLinksTruncated: true,
      });
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'current' }, { programId: PROGRAM_ID }), out, next);

      expect(out.setHeader).toHaveBeenCalledWith('X-Export-File-Links-Truncated', 'true');
      expect(out.setHeader).not.toHaveBeenCalledWith('X-Export-Truncated', expect.anything());

      vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees').mockResolvedValueOnce({
        csv: 'csv-body',
        count: 3,
        truncated: false,
        fileLinksTruncated: false,
      });
      const complete = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'current' }, { programId: PROGRAM_ID }), complete, next);

      expect(complete.setHeader).not.toHaveBeenCalledWith('X-Export-File-Links-Truncated', expect.anything());
    });

    it('answers 204 with no body when no mentee matches', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees').mockResolvedValue({
        csv: 'Name',
        count: 0,
        truncated: false,
        fileLinksTruncated: false,
      });
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'past', status: 'graduated' }, { programId: PROGRAM_ID }), out, next);

      expect(out.status).toHaveBeenCalledWith(204);
      expect(out.end).toHaveBeenCalled();
      expect(out.send).not.toHaveBeenCalled();
      expect(out.setHeader).not.toHaveBeenCalledWith('Content-Type', expect.anything());
    });

    it.each([
      ['a missing type', {}, { programId: PROGRAM_ID }],
      ['an unknown type', { type: 'all' }, { programId: PROGRAM_ID }],
      ['a past-tab wire status on Current Mentees', { type: 'current', status: 'pending' }, { programId: PROGRAM_ID }],
      ['a Current Mentees display status on Past Mentees', { type: 'past', status: 'applied' }, { programId: PROGRAM_ID }],
      ['an unknown status', { type: 'current', status: 'bogus' }, { programId: PROGRAM_ID }],
      ['a repeated status', { type: 'current', status: ['accepted', 'declined'] }, { programId: PROGRAM_ID }],
      ['a program id that is not a UUID', { type: 'current' }, { programId: 'not-a-uuid' }],
    ])('rejects %s with a 400 before reading upstream', async (_case, query, params) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees');

      await controller.exportProgramMentees(buildReq(query, params), exportRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
    });

    it('passes a service failure to next without sending anything', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'exportProgramMentees').mockRejectedValue(error);
      const out = exportRes();

      await controller.exportProgramMentees(buildReq({ type: 'current' }, { programId: PROGRAM_ID }), out, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(out.send).not.toHaveBeenCalled();
      expect(out.setHeader).not.toHaveBeenCalled();
    });
  });

  describe('getProgramMentors', () => {
    const emptyPage = { data: [], total: 0 };

    it('passes the query to the service, defaulting to offset 0 and limit 10', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentors').mockResolvedValue(emptyPage);

      await controller.getProgramMentors(buildReq({}, { programId: PROGRAM_ID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { status: undefined, search: undefined, offset: 0, limit: 10 });
      expect(res.json).toHaveBeenCalledWith(emptyPage);
    });

    it('passes the trimmed search, status and paging', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentors').mockResolvedValue(emptyPage);

      await controller.getProgramMentors(buildReq({ status: 'approved', search: '  ada ', offset: '10', limit: '50' }, { programId: PROGRAM_ID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { status: 'approved', search: 'ada', offset: 10, limit: 50 });
    });

    it.each([
      ['a bad program id', {}, { programId: 'nope' }],
      ['an unknown status', { status: 'active' }, { programId: PROGRAM_ID }],
      ['a repeated status', { status: ['approved', 'invited'] }, { programId: PROGRAM_ID }],
      ['a bad offset', { offset: '-1' }, { programId: PROGRAM_ID }],
      ['a limit above 50', { limit: '51' }, { programId: PROGRAM_ID }],
      ['a limit of 0', { limit: '0' }, { programId: PROGRAM_ID }],
    ])('rejects %s with a 400', async (_label, query, params) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentors');

      await controller.getProgramMentors(buildReq(query, params), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });

    it('never logs the search text', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentors').mockResolvedValue(emptyPage);

      await controller.getProgramMentors(buildReq({ search: 'secret-name' }, { programId: PROGRAM_ID }), res, next);

      expect(JSON.stringify(vi.mocked(logger.success).mock.calls.map((call) => call[3]))).not.toContain('secret-name');
    });

    it('passes a service failure to next', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'getProgramMentors').mockRejectedValue(error);

      await controller.getProgramMentors(buildReq({}, { programId: PROGRAM_ID }), res, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('getMentorCandidates', () => {
    const buildSearch = (body: unknown, params: Record<string, unknown> = { programId: PROGRAM_ID }): Request =>
      ({ params, query: {}, body }) as unknown as Request;

    it('answers with the candidates of the trimmed search from the body', async () => {
      const found = { data: [{ lfid: 'ada', name: 'Ada Mentor' }] };
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getMentorCandidates').mockResolvedValue(found);

      await controller.getMentorCandidates(buildSearch({ search: '  ada ' }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, 'ada');
      expect(res.json).toHaveBeenCalledWith(found);
      expect(next).not.toHaveBeenCalled();
    });

    it.each([
      ['no body', undefined, { programId: PROGRAM_ID }],
      ['no search', {}, { programId: PROGRAM_ID }],
      ['a search under two characters once trimmed', { search: ' a ' }, { programId: PROGRAM_ID }],
      ['a single emoji, one code point though two UTF-16 units', { search: '😀' }, { programId: PROGRAM_ID }],
      ['a search over 254 characters', { search: `${'a'.repeat(250)}@example.org` }, { programId: PROGRAM_ID }],
      ['a non-string search', { search: ['ada', 'bob'] }, { programId: PROGRAM_ID }],
      ['a programId that is not a UUID', { search: 'ada' }, { programId: 'not-a-uuid' }],
    ])('rejects %s with a 400', async (_label, body, params) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getMentorCandidates');

      await controller.getMentorCandidates(buildSearch(body, params), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });

    it('keeps the search out of its own log metadata (the body is never in the logged URL)', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'getMentorCandidates').mockResolvedValue({ data: [] });

      await controller.getMentorCandidates(buildSearch({ search: 'secret-name@example.org' }), res, next);

      expect(JSON.stringify(vi.mocked(logger.success).mock.calls.map((call) => call[3]))).not.toContain('secret-name');
    });

    it('passes a service failure to next', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'getMentorCandidates').mockRejectedValue(error);

      await controller.getMentorCandidates(buildSearch({ search: 'ada' }), res, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('inviteProgramMentor', () => {
    const buildWrite = (body: unknown, params: Record<string, unknown> = { programId: PROGRAM_ID }): Request =>
      ({ params, query: {}, body }) as unknown as Request;
    let writeRes: Response;

    beforeEach(() => {
      writeRes = { status: vi.fn().mockReturnThis(), send: vi.fn() } as unknown as Response;
    });

    it('invites the trimmed LFID and answers 204', async () => {
      const invite = vi.spyOn(MentorshipAdminService.prototype, 'inviteProgramMentor').mockResolvedValue('mem_1');

      await controller.inviteProgramMentor(buildWrite({ lfid: '  ada ' }), writeRes, next);

      expect(invite).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { lfid: 'ada' });
      expect(writeRes.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    });

    it('forwards only the LFID, never a user id', async () => {
      const invite = vi.spyOn(MentorshipAdminService.prototype, 'inviteProgramMentor').mockResolvedValue('mem_1');

      await controller.inviteProgramMentor(buildWrite({ lfid: 'ada', user_id: 'u1' }), writeRes, next);

      expect(invite).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { lfid: 'ada' });
    });

    it('invites the trimmed email of someone with no LF account and answers 204', async () => {
      const invite = vi.spyOn(MentorshipAdminService.prototype, 'inviteProgramMentor').mockResolvedValue('mem_1');

      await controller.inviteProgramMentor(buildWrite({ email: ' new.mentor@example.org ', user_id: 'u1' }), writeRes, next);

      expect(invite).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { email: 'new.mentor@example.org' });
      expect(writeRes.status).toHaveBeenCalledWith(204);
    });

    it.each([
      ['no body', undefined, { programId: PROGRAM_ID }],
      ['a blank lfid', { lfid: '   ' }, { programId: PROGRAM_ID }],
      ['a non-string lfid', { lfid: 42 }, { programId: PROGRAM_ID }],
      ['an lfid over 100 characters', { lfid: 'a'.repeat(101) }, { programId: PROGRAM_ID }],
      ['both an lfid and an email', { lfid: 'ada', email: 'ada@example.org' }, { programId: PROGRAM_ID }],
      ['an invalid email', { email: 'not an email' }, { programId: PROGRAM_ID }],
      ['an email over 254 characters', { email: `${'a'.repeat(250)}@example.org` }, { programId: PROGRAM_ID }],
      ['a programId that is not a UUID', { lfid: 'ada' }, { programId: 'not-a-uuid' }],
    ])('rejects %s with a 400', async (_label, body, params) => {
      const invite = vi.spyOn(MentorshipAdminService.prototype, 'inviteProgramMentor');

      await controller.inviteProgramMentor(buildWrite(body, params), writeRes, next);

      expect(statusCodes()).toEqual([400]);
      expect(invite).not.toHaveBeenCalled();
    });

    it('passes a service failure to next', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'inviteProgramMentor').mockRejectedValue(error);

      await controller.inviteProgramMentor(buildWrite({ lfid: 'ada' }), writeRes, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('getProgramTerms', () => {
    const emptyPage = { data: [], total: 0 };

    it('passes the paging to the service, defaulting to offset 0 and limit 10', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramTerms').mockResolvedValue(emptyPage);

      await controller.getProgramTerms(buildReq({}, { programId: PROGRAM_ID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { offset: 0, limit: 10 });
      expect(res.json).toHaveBeenCalledWith(emptyPage);
    });

    it.each([
      ['a bad program id', {}, { programId: 'nope' }],
      ['a bad offset', { offset: 'x' }, { programId: PROGRAM_ID }],
      ['a limit above 50', { limit: '51' }, { programId: PROGRAM_ID }],
    ])('rejects %s with a 400', async (_label, query, params) => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getProgramTerms');

      await controller.getProgramTerms(buildReq(query, params), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });

    it('passes a service failure to next', async () => {
      const error = new Error('boom');
      vi.spyOn(MentorshipAdminService.prototype, 'getProgramTerms').mockRejectedValue(error);

      await controller.getProgramTerms(buildReq({}, { programId: PROGRAM_ID }), res, next);

      expect(next).toHaveBeenCalledWith(error);
    });
  });

  describe('getApplicationTasks', () => {
    it('answers with the tasks', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getApplicationTasks').mockResolvedValue([]);

      await controller.getApplicationTasks(buildReq({}, { applicationId: PROGRAM_ID }), res, next);

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID);
      expect(res.json).toHaveBeenCalledWith([]);
    });

    it('rejects an application id that is not a UUID with a 400', async () => {
      const read = vi.spyOn(MentorshipAdminService.prototype, 'getApplicationTasks');

      await controller.getApplicationTasks(buildReq({}, { applicationId: '12' }), res, next);

      expect(statusCodes()).toEqual([400]);
      expect(read).not.toHaveBeenCalled();
    });
  });

  describe('application decisions', () => {
    const APPLICATION_ID = '6f1c2d3e-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
    const TERM_ID = '7a9b1c3d-5e6f-4a8b-9c0d-1e2f3a4b5c6d';
    const writeRes = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() }) as unknown as Response;

    it('updateApplicationStatus passes the validated body and answers 204', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus').mockResolvedValue();
      const out = writeRes();
      const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body: { status: 'accepted', attendanceType: 'full_time', extra: 1 } } as Request;

      await controller.updateApplicationStatus(req, out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, { status: 'accepted', attendanceType: 'full_time' });
      expect(out.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    });

    it('updateApplicationStatus passes an accept without an attendance type, which undoes a graduation', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus').mockResolvedValue();
      const out = writeRes();
      const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body: { status: 'accepted' } } as Request;

      await controller.updateApplicationStatus(req, out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, { status: 'accepted' });
      expect(out.status).toHaveBeenCalledWith(204);
    });

    it('updateApplicationStatus passes a re-open as pending, dropping any attendance type', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus').mockResolvedValue();
      const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body: { status: 'pending', attendanceType: 'full_time' } } as Request;

      await controller.updateApplicationStatus(req, writeRes(), next);

      expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, { status: 'pending' });
    });

    it.each(['dropped_out', 'removed', 'admin_withdrawn', 'declined'])(
      'updateApplicationStatus passes %s with its trimmed note, which ends a mentorship without graduating',
      async (status) => {
        const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus').mockResolvedValue();
        const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body: { status, note: '  Stopped responding.  ' } } as Request;

        await controller.updateApplicationStatus(req, writeRes(), next);

        expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, { status, note: 'Stopped responding.' });
        expect(next).not.toHaveBeenCalled();
      }
    );

    it('updateApplicationStatus passes the longest reason followed by a full additional note', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus').mockResolvedValue();
      const note = `We asked the mentee to stop due to poor performance ${'x'.repeat(MENTORSHIP_ADMIN_END_MENTORSHIP_ADDITIONAL_NOTE_MAX)}`;
      const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body: { status: 'removed', note } } as Request;

      await controller.updateApplicationStatus(req, writeRes(), next);

      expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, { status: 'removed', note });
      expect(next).not.toHaveBeenCalled();
    });

    it('updateApplicationStatus passes a decline with no note, which a pending application needs none for', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus').mockResolvedValue();
      const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body: { status: 'declined', note: '  ' } } as Request;

      await controller.updateApplicationStatus(req, writeRes(), next);

      expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, { status: 'declined' });
    });

    it.each([
      ['an accept with an unknown attendance type', { status: 'accepted', attendanceType: 'weekends' }],
      ['an accept with a null attendance type', { status: 'accepted', attendanceType: null }],
      ['a status the admin cannot set', { status: 'withdrawn' }],
      ['dropped_out without a note', { status: 'dropped_out' }],
      ['removed with a blank note', { status: 'removed', note: '   ' }],
      ['admin_withdrawn with a note that is not a string', { status: 'admin_withdrawn', note: 42 }],
      ['a note over the status note limit', { status: 'dropped_out', note: 'x'.repeat(MENTORSHIP_ADMIN_STATUS_NOTE_MAX + 1) }],
      ['no body', undefined],
    ])('updateApplicationStatus rejects %s with a 400 and no upstream call', async (_label, body) => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationStatus');
      const req = { ...buildReq({}, { applicationId: APPLICATION_ID }), body } as Request;

      await controller.updateApplicationStatus(req, writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(write).not.toHaveBeenCalled();
    });

    describe('updateApplicationNote', () => {
      const noteReq = (body: unknown, applicationId = APPLICATION_ID): Request => ({ ...buildReq({}, { applicationId }), body }) as Request;

      it('passes the trimmed note and answers 204', async () => {
        const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationNote').mockResolvedValue();
        const out = writeRes();

        await controller.updateApplicationNote(noteReq({ note: '  needs a second look  ' }), out, next);

        expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, 'needs a second look');
        expect(out.status).toHaveBeenCalledWith(204);
        expect(next).not.toHaveBeenCalled();
      });

      it('passes an empty note on, which clears it', async () => {
        const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationNote').mockResolvedValue();

        await controller.updateApplicationNote(noteReq({ note: '   ' }), writeRes(), next);

        expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID, '');
      });

      it('accepts a note of exactly the largest length', async () => {
        const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationNote').mockResolvedValue();

        await controller.updateApplicationNote(noteReq({ note: 'a'.repeat(MENTORSHIP_MENTEE_NOTE_MAX) }), writeRes(), next);

        expect(write).toHaveBeenCalledTimes(1);
        expect(next).not.toHaveBeenCalled();
      });

      it.each([
        ['an application id that is not a UUID', { note: 'x' }, '12'],
        ['no body', undefined, APPLICATION_ID],
        ['a note that is not a string', { note: 5 }, APPLICATION_ID],
        ['a note over the largest length', { note: 'a'.repeat(MENTORSHIP_MENTEE_NOTE_MAX + 1) }, APPLICATION_ID],
      ])('rejects %s with a 400 and no upstream call', async (_label, body, applicationId) => {
        const write = vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationNote');

        await controller.updateApplicationNote(noteReq(body, applicationId), writeRes(), next);

        expect(statusCodes()).toEqual([400]);
        expect(write).not.toHaveBeenCalled();
      });

      it('passes an upstream 409 on to next', async () => {
        vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationNote').mockRejectedValue(Object.assign(new Error('changed'), { statusCode: 409 }));

        await controller.updateApplicationNote(noteReq({ note: 'x' }), writeRes(), next);

        expect(statusCodes()).toEqual([409]);
      });

      it('logs the application id and the note length, never the note', async () => {
        vi.spyOn(MentorshipAdminService.prototype, 'updateApplicationNote').mockResolvedValue();

        await controller.updateApplicationNote(noteReq({ note: 'private-reviewer-text' }), writeRes(), next);

        // The request is the first argument of every call, so only the rest is what the controller chose to log.
        const logged = JSON.stringify([...vi.mocked(logger.startOperation).mock.calls, ...vi.mocked(logger.success).mock.calls].map((call) => call.slice(1)));
        expect(logged).toContain(APPLICATION_ID);
        expect(logged).toContain(`"noteLength":${'private-reviewer-text'.length}`);
        expect(logged).not.toContain('private-reviewer-text');
      });
    });

    it('withdrawApplication answers 204', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'withdrawApplication').mockResolvedValue();
      const out = writeRes();

      await controller.withdrawApplication(buildReq({}, { applicationId: APPLICATION_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), APPLICATION_ID);
      expect(out.status).toHaveBeenCalledWith(204);
    });

    it('declinePendingForTerm answers with the declined count', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'declinePendingForTerm').mockResolvedValue({ declinedCount: 3 });
      const out = writeRes();

      await controller.declinePendingForTerm(buildReq({}, { programId: PROGRAM_ID, termId: TERM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, TERM_ID);
      expect(out.json).toHaveBeenCalledWith({ declinedCount: 3 });
    });

    it('rejects ids that are not UUIDs with a 400', async () => {
      const withdraw = vi.spyOn(MentorshipAdminService.prototype, 'withdrawApplication');
      const decline = vi.spyOn(MentorshipAdminService.prototype, 'declinePendingForTerm');

      await controller.withdrawApplication(buildReq({}, { applicationId: '12' }), writeRes(), next);
      await controller.declinePendingForTerm(buildReq({}, { programId: PROGRAM_ID, termId: 'x' }), writeRes(), next);

      expect(statusCodes()).toEqual([400, 400]);
      expect(withdraw).not.toHaveBeenCalled();
      expect(decline).not.toHaveBeenCalled();
    });

    it('passes an upstream failure to next', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'withdrawApplication').mockRejectedValue(Object.assign(new Error('changed'), { statusCode: 409 }));

      await controller.withdrawApplication(buildReq({}, { applicationId: APPLICATION_ID }), writeRes(), next);

      expect(statusCodes()).toEqual([409]);
    });
  });

  describe('updateProgramMentor', () => {
    const MEMBER_ID = '4e5f6a7b-8c9d-4e0f-9a1b-3c4d5e6f7a8b';
    const writeRes = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() }) as unknown as Response;
    const mentorReq = (body: unknown, params: Record<string, unknown> = { programId: PROGRAM_ID, memberId: MEMBER_ID }): Request =>
      ({ ...buildReq({}, params), body }) as Request;

    it('passes the validated status on and answers 204', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateProgramMentor').mockResolvedValue();
      const out = writeRes();

      await controller.updateProgramMentor(mentorReq({ status: 'approved', extra: 1 }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, MEMBER_ID, { status: 'approved' });
      expect(out.status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    });

    it.each([
      ['a program id that is not a UUID', { status: 'approved' }, { programId: '12', memberId: MEMBER_ID }],
      ['a member id that is not a UUID', { status: 'approved' }, { programId: PROGRAM_ID, memberId: 'abc' }],
      ['a status the admin cannot set', { status: 'requested' }, undefined],
      ['a status that is not a string', { status: 1 }, undefined],
      ['no body', undefined, undefined],
    ])('rejects %s with a 400 and no upstream call', async (_label, body, params) => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateProgramMentor');

      await controller.updateProgramMentor(mentorReq(body, params), writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(write).not.toHaveBeenCalled();
    });

    it('passes an upstream 409 on', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'updateProgramMentor').mockRejectedValue(Object.assign(new Error('changed'), { statusCode: 409 }));

      await controller.updateProgramMentor(mentorReq({ status: 'declined' }), writeRes(), next);

      expect(statusCodes()).toEqual([409]);
    });

    it('logs ids and the status only', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'updateProgramMentor').mockResolvedValue();

      await controller.updateProgramMentor(mentorReq({ status: 'withdrawn', name: 'private-mentor-name' }), writeRes(), next);

      const logged = JSON.stringify([...vi.mocked(logger.startOperation).mock.calls, ...vi.mocked(logger.success).mock.calls].map((call) => call.slice(1)));
      expect(logged).toContain(MEMBER_ID);
      expect(logged).toContain('withdrawn');
      expect(logged).not.toContain('private-mentor-name');
    });
  });

  describe('term writes', () => {
    const TERM = '7a9b1c3d-5e6f-4a8b-9c0d-1e2f3a4b5c6d';
    const termBody = {
      name: 'Fall 2026',
      startDate: '2026-09-01',
      endDate: '2026-12-01',
      applicationStartDate: '2026-07-01',
      applicationEndDate: '2026-08-15',
    };
    const writeRes = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() }) as unknown as Response;
    const termReq = (body: unknown, params: Record<string, unknown> = { programId: PROGRAM_ID, termId: TERM }): Request =>
      ({ ...buildReq({}, params), body }) as Request;
    const row = {
      id: TERM,
      name: 'Fall 2026',
      status: 'open',
      pending: 0,
      declined: 0,
      accepted: 0,
      graduated: 0,
      startDate: '',
      endDate: '',
      applicationStartDate: '',
      applicationEndDate: '',
    };

    it('creates a term and answers 201 with the row', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'createTerm').mockResolvedValue(row as never);
      const out = writeRes();

      await controller.createTerm(termReq({ ...termBody, name: '  Fall 2026 ', extra: 1 }, { programId: PROGRAM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, termBody);
      expect(out.status).toHaveBeenCalledWith(201);
      expect(out.json).toHaveBeenCalledWith(row);
    });

    it('edits a term and answers 200 with the row', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateTerm').mockResolvedValue(row as never);
      const out = writeRes();

      await controller.updateTerm(termReq(termBody), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, TERM, termBody);
      expect(out.json).toHaveBeenCalledWith(row);
    });

    it('accepts an application window that opens and closes on one date', async () => {
      const oneDay = { ...termBody, applicationEndDate: termBody.applicationStartDate };
      const write = vi.spyOn(MentorshipAdminService.prototype, 'createTerm').mockResolvedValue(row as never);
      const out = writeRes();

      await controller.createTerm(termReq(oneDay, { programId: PROGRAM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, oneDay);
      expect(out.status).toHaveBeenCalledWith(201);
    });

    it.each(['2026-10-15', '2026-12-31'])('accepts an application window that runs into the term, ending %s', async (applicationEndDate) => {
      const overlap = { ...termBody, applicationEndDate };
      const write = vi.spyOn(MentorshipAdminService.prototype, 'createTerm').mockResolvedValue(row as never);
      const out = writeRes();

      await controller.createTerm(termReq(overlap, { programId: PROGRAM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, overlap);
      expect(out.status).toHaveBeenCalledWith(201);
    });

    it('accepts a term that starts and ends in one month', async () => {
      const oneMonth = { ...termBody, endDate: termBody.startDate };
      const write = vi.spyOn(MentorshipAdminService.prototype, 'createTerm').mockResolvedValue(row as never);
      const out = writeRes();

      await controller.createTerm(termReq(oneMonth, { programId: PROGRAM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, oneMonth);
      expect(out.status).toHaveBeenCalledWith(201);
    });

    it.each([
      ['closeTerm', 'closeTerm'],
      ['reopenTerm', 'reopenTerm'],
      ['deleteTerm', 'deleteTerm'],
    ] as const)('%s answers 204', async (method, serviceMethod) => {
      const write = vi.spyOn(MentorshipAdminService.prototype, serviceMethod).mockResolvedValue();
      const out = writeRes();

      await controller[method](termReq(undefined), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, TERM);
      expect(out.status).toHaveBeenCalledWith(204);
    });

    it.each([
      ['a blank name', { ...termBody, name: '   ' }],
      ['a name over the limit', { ...termBody, name: 'x'.repeat(51) }],
      ['a date that is not ISO', { ...termBody, startDate: '09/01/2026' }],
      ['a date that is not on the calendar', { ...termBody, startDate: '2026-02-30' }],
      ['an application end before its start', { ...termBody, applicationEndDate: '2026-06-30' }],
      ['an application end after the end month', { ...termBody, applicationEndDate: '2027-01-01' }],
      ['an application start on the term start', { ...termBody, applicationStartDate: '2026-09-01', applicationEndDate: '2026-09-15' }],
      ['an end before the start', { ...termBody, endDate: '2026-08-01' }],
      ['no body', undefined],
    ])('rejects %s with a 400 and no upstream call', async (_label, body) => {
      const create = vi.spyOn(MentorshipAdminService.prototype, 'createTerm');
      const update = vi.spyOn(MentorshipAdminService.prototype, 'updateTerm');

      await controller.createTerm(termReq(body, { programId: PROGRAM_ID }), writeRes(), next);
      await controller.updateTerm(termReq(body), writeRes(), next);

      expect(statusCodes()).toEqual([400, 400]);
      expect(create).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    });

    it.each([
      ['a program id that is not a UUID', { programId: '12', termId: TERM }],
      ['a term id that is not a UUID', { programId: PROGRAM_ID, termId: 'abc' }],
    ])('rejects %s with a 400 and no upstream call', async (_label, params) => {
      const close = vi.spyOn(MentorshipAdminService.prototype, 'closeTerm');
      const del = vi.spyOn(MentorshipAdminService.prototype, 'deleteTerm');

      await controller.closeTerm(termReq(undefined, params), writeRes(), next);
      await controller.deleteTerm(termReq(undefined, params), writeRes(), next);

      expect(statusCodes()).toEqual([400, 400]);
      expect(close).not.toHaveBeenCalled();
      expect(del).not.toHaveBeenCalled();
    });

    it('passes an upstream 409 on', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'closeTerm').mockRejectedValue(Object.assign(new Error('accepted'), { statusCode: 409 }));

      await controller.closeTerm(termReq(undefined), writeRes(), next);

      expect(statusCodes()).toEqual([409]);
    });

    it.each([
      ['hideProgram', 'hide'],
      ['unhideProgram', 'unhide'],
    ] as const)('%s answers 204', async (method, action) => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'setProgramVisibility').mockResolvedValue();
      const out = writeRes();

      await controller[method](termReq(undefined, { programId: PROGRAM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, action);
      expect(out.status).toHaveBeenCalledWith(204);
    });

    it('rejects a hide whose program id is not a UUID with a 400 and no upstream call', async () => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'setProgramVisibility');

      await controller.hideProgram(termReq(undefined, { programId: '12' }), writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(write).not.toHaveBeenCalled();
    });

    it('passes an upstream 409 on a hide', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'setProgramVisibility').mockRejectedValue(Object.assign(new Error('active'), { statusCode: 409 }));

      await controller.hideProgram(termReq(undefined, { programId: PROGRAM_ID }), writeRes(), next);

      expect(statusCodes()).toEqual([409]);
    });

    it.each([true, false])('setMentorRequests saves accept %s and answers 204', async (accept) => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'setMentorRequests').mockResolvedValue();
      const out = writeRes();

      await controller.setMentorRequests(termReq({ accept }, { programId: PROGRAM_ID }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, accept);
      expect(out.status).toHaveBeenCalledWith(204);
    });

    it.each([
      ['a program id that is not a UUID', { accept: true }, { programId: '12' }],
      ['an accept that is not true or false', { accept: 'yes' }, { programId: PROGRAM_ID }],
    ])('rejects the mentor requests setting with %s with a 400 and no upstream call', async (_label, body, params) => {
      const write = vi.spyOn(MentorshipAdminService.prototype, 'setMentorRequests');

      await controller.setMentorRequests(termReq(body, params), writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(write).not.toHaveBeenCalled();
    });

    it('logs ids only, never the term name', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'createTerm').mockResolvedValue(row as never);

      await controller.createTerm(termReq({ ...termBody, name: 'private-term-name' }, { programId: PROGRAM_ID }), writeRes(), next);

      const logged = JSON.stringify([...vi.mocked(logger.startOperation).mock.calls, ...vi.mocked(logger.success).mock.calls].map((call) => call.slice(1)));
      expect(logged).toContain(PROGRAM_ID);
      expect(logged).not.toContain('private-term-name');
    });
  });

  describe('with no signed-in user', () => {
    it.each([
      ['getProgram', 'getProgramPage', { programId: PROGRAM_ID }, {}],
      ['getEnrollTemplate', 'getEnrollTemplate', { programId: PROGRAM_ID }, {}],
      ['getProgramMentees', 'getProgramMentees', { programId: PROGRAM_ID }, { type: 'current' }],
      ['exportProgramMentees', 'exportProgramMentees', { programId: PROGRAM_ID }, { type: 'current' }],
      ['getProgramMentors', 'getProgramMentors', { programId: PROGRAM_ID }, {}],
      ['getMentorCandidates', 'getMentorCandidates', { programId: PROGRAM_ID }, {}],
      ['getProgramTerms', 'getProgramTerms', { programId: PROGRAM_ID }, {}],
      ['getApplicationTasks', 'getApplicationTasks', { applicationId: PROGRAM_ID }, {}],
      ['updateApplicationNote', 'updateApplicationNote', { applicationId: PROGRAM_ID }, {}],
      ['updateProgramMentor', 'updateProgramMentor', { programId: PROGRAM_ID, memberId: PROGRAM_ID }, {}],
      ['inviteProgramMentor', 'inviteProgramMentor', { programId: PROGRAM_ID }, {}],
      ['updateProgram', 'updateProgram', { programId: PROGRAM_ID }, {}],
      ['createTerm', 'createTerm', { programId: PROGRAM_ID }, {}],
      ['updateTerm', 'updateTerm', { programId: PROGRAM_ID, termId: PROGRAM_ID }, {}],
      ['closeTerm', 'closeTerm', { programId: PROGRAM_ID, termId: PROGRAM_ID }, {}],
      ['reopenTerm', 'reopenTerm', { programId: PROGRAM_ID, termId: PROGRAM_ID }, {}],
      ['deleteTerm', 'deleteTerm', { programId: PROGRAM_ID, termId: PROGRAM_ID }, {}],
      ['hideProgram', 'setProgramVisibility', { programId: PROGRAM_ID }, {}],
      ['unhideProgram', 'setProgramVisibility', { programId: PROGRAM_ID }, {}],
      ['setMentorRequests', 'setMentorRequests', { programId: PROGRAM_ID }, {}],
    ] as const)('%s passes an AuthenticationError to next without reading upstream', async (method, serviceMethod, params, query) => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(null as unknown as string);
      const read = vi.spyOn(MentorshipAdminService.prototype, serviceMethod);

      await controller[method](buildReq(query, params), res, next);

      expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
      expect(read).not.toHaveBeenCalled();
    });
  });

  describe('program create and logo upload', () => {
    const writeRes = () => ({ json: vi.fn(), status: vi.fn().mockReturnThis(), send: vi.fn() }) as unknown as Response;
    const statusCodes = () => vi.mocked(next).mock.calls.map(([error]) => (error as { statusCode?: number }).statusCode);
    const PROJECT = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
    const createBody = {
      projectId: PROJECT,
      projectSlug: 'energy-project',
      projectName: 'Energy Project',
      name: 'private-program-name',
      description: '<p>private-program-description</p>',
      repositoryUrl: 'https://github.com/example/repo',
      skills: ['Go'],
      terms: [{ name: 'Fall 2026', startDate: '2026-09-01', endDate: '2026-12-31', applicationStartDate: '2026-07-01', applicationEndDate: '2026-08-15' }],
      prerequisites: [],
      termsAccepted: true,
      isPaid: false,
    };
    const createReq = (body: unknown): Request => ({ ...buildReq(), body }) as Request;
    const logoReq = (body: unknown, contentType = 'image/png', params: Record<string, unknown> = { programId: PROGRAM_ID }): Request =>
      ({
        ...buildReq({}, params),
        body,
        headers: contentType ? { 'content-type': contentType } : {},
        path: `/programs/${PROGRAM_ID}/logo`,
      }) as unknown as Request;

    it('creates a program and answers 201 with its id, slug and status', async () => {
      const ref = { id: PROGRAM_ID, slug: 'private-program-name', status: 'pending' };
      const write = vi.spyOn(MentorshipAdminService.prototype, 'createProgram').mockResolvedValue(ref);
      const out = writeRes();

      await controller.createProgram(createReq({ ...createBody, logo_url: 'https://x.example/a.png', status: 'published' }), out, next);

      expect(write).toHaveBeenCalledWith(expect.anything(), createBody);
      expect(out.status).toHaveBeenCalledWith(201);
      expect(out.json).toHaveBeenCalledWith(ref);
      expect(vi.mocked(logger.success)).toHaveBeenCalledWith(expect.anything(), 'create_mentorship_admin_program', 0, {
        programId: PROGRAM_ID,
        status: 'pending',
      });
    });

    it('never logs the program name or description', async () => {
      vi.spyOn(MentorshipAdminService.prototype, 'createProgram').mockResolvedValue({ id: PROGRAM_ID, slug: PROGRAM_ID, status: 'pending' });

      await controller.createProgram(createReq(createBody), writeRes(), next);

      const logged = JSON.stringify([...vi.mocked(logger.startOperation).mock.calls, ...vi.mocked(logger.success).mock.calls].map((call) => call.slice(1)));
      expect(logged).not.toContain('private-program-name');
      expect(logged).not.toContain('private-program-description');
    });

    it.each([
      ['no body', undefined],
      ['a project id that is not a UUID', { ...createBody, projectId: 'proj-1' }],
      ['no name', { ...createBody, name: '' }],
      ['no skills', { ...createBody, skills: [] }],
      ['five terms', { ...createBody, terms: Array.from({ length: 5 }, () => createBody.terms[0]) }],
      ['terms that are not accepted', { ...createBody, termsAccepted: false }],
    ])('rejects %s on create with a 400 and no upstream call', async (_label, body) => {
      const create = vi.spyOn(MentorshipAdminService.prototype, 'createProgram');

      await controller.createProgram(createReq(body), writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(create).not.toHaveBeenCalled();
    });

    it('passes an upstream conflict on create to next', async () => {
      const conflict = Object.assign(new Error('conflict'), { statusCode: 409 });
      vi.spyOn(MentorshipAdminService.prototype, 'createProgram').mockRejectedValue(conflict);

      await controller.createProgram(createReq(createBody), writeRes(), next);

      expect(next).toHaveBeenCalledWith(conflict);
    });

    it('updates a program from its known fields and answers with its id, slug and status', async () => {
      const ref = { id: PROGRAM_ID, slug: 'private-program-name', status: 'published' };
      const write = vi.spyOn(MentorshipAdminService.prototype, 'updateProgram').mockResolvedValue(ref);
      const out = writeRes();
      const updateReq = {
        ...buildReq({}, { programId: PROGRAM_ID }),
        body: { ...createBody, status: 'pending', logo_url: 'https://x.example/a.png' },
      } as Request;

      await controller.updateProgram(updateReq, out, next);

      const fields: Record<string, unknown> = { ...createBody };
      delete fields['termsAccepted'];
      expect(write).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, fields);
      expect(out.json).toHaveBeenCalledWith(ref);
      expect(vi.mocked(logger.success)).toHaveBeenCalledWith(expect.anything(), 'update_mentorship_admin_program', 0, {
        programId: PROGRAM_ID,
        status: 'published',
      });
      const logged = JSON.stringify([...vi.mocked(logger.startOperation).mock.calls, ...vi.mocked(logger.success).mock.calls].map((call) => call.slice(1)));
      expect(logged).not.toContain('private-program-description');
    });

    it.each([
      ['a program id that is not a UUID', { programId: 'program-1' }, createBody],
      ['no skills', { programId: PROGRAM_ID }, { ...createBody, skills: [] }],
    ])('rejects %s on update with a 400 and no upstream call', async (_label, params, body) => {
      const update = vi.spyOn(MentorshipAdminService.prototype, 'updateProgram');

      await controller.updateProgram({ ...buildReq({}, params), body } as Request, writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(update).not.toHaveBeenCalled();
    });

    it('sends a PNG on with its content type and answers 201 with the logo URL', async () => {
      const upload = vi.spyOn(MentorshipAdminService.prototype, 'uploadProgramLogo').mockResolvedValue({ logoUrl: 'https://cdn.example/logo.png' });
      const bytes = Buffer.from([1, 2, 3]);
      const out = writeRes();

      await controller.uploadProgramLogo(logoReq(bytes), out, next);

      expect(upload).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, bytes, 'image/png');
      expect(out.status).toHaveBeenCalledWith(201);
      expect(out.json).toHaveBeenCalledWith({ logoUrl: 'https://cdn.example/logo.png' });
      expect(vi.mocked(logger.success)).toHaveBeenCalledWith(expect.anything(), 'upload_mentorship_program_logo', 0, {
        programId: PROGRAM_ID,
        sizeBytes: 3,
        contentType: 'image/png',
      });
    });

    it('reads the base content type, ignoring its case and parameters', async () => {
      const upload = vi.spyOn(MentorshipAdminService.prototype, 'uploadProgramLogo').mockResolvedValue({ logoUrl: 'u' });

      await controller.uploadProgramLogo(logoReq(Buffer.from([1]), 'Image/JPEG; charset=binary'), writeRes(), next);

      expect(upload).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, expect.any(Buffer), 'image/jpeg');
    });

    it('rejects a program id that is not a UUID with a 400 and no upstream call', async () => {
      const upload = vi.spyOn(MentorshipAdminService.prototype, 'uploadProgramLogo');

      await controller.uploadProgramLogo(logoReq(Buffer.from([1]), 'image/png', { programId: '12' }), writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(upload).not.toHaveBeenCalled();
    });

    it.each(['text/plain', 'image/gif', 'image/svg+xml', 'application/json', ''])(
      'rejects the content type %s with a 415 and no upstream call',
      async (contentType) => {
        const upload = vi.spyOn(MentorshipAdminService.prototype, 'uploadProgramLogo');

        await controller.uploadProgramLogo(logoReq({}, contentType), writeRes(), next);

        expect(statusCodes()).toEqual([415]);
        expect(upload).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['an empty body', Buffer.alloc(0)],
      ['a body that is not bytes', {}],
      ['a string body', 'logo'],
      ['an array body', ['logo']],
    ])('rejects %s with a 400 and no upstream call', async (_label, body) => {
      const upload = vi.spyOn(MentorshipAdminService.prototype, 'uploadProgramLogo');

      await controller.uploadProgramLogo(logoReq(body), writeRes(), next);

      expect(statusCodes()).toEqual([400]);
      expect(upload).not.toHaveBeenCalled();
    });

    it('passes an upstream 503 on the logo upload to next', async () => {
      const unavailable = Object.assign(new Error('no storage'), { statusCode: 503 });
      vi.spyOn(MentorshipAdminService.prototype, 'uploadProgramLogo').mockRejectedValue(unavailable);

      await controller.uploadProgramLogo(logoReq(Buffer.from([1])), writeRes(), next);

      expect(next).toHaveBeenCalledWith(unavailable);
    });

    it.each([
      ['createProgram', 'createProgram'],
      ['uploadProgramLogo', 'uploadProgramLogo'],
    ] as const)('%s passes an AuthenticationError to next without calling upstream', async (method, serviceMethod) => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(null as unknown as string);
      const write = vi.spyOn(MentorshipAdminService.prototype, serviceMethod);
      const req = method === 'createProgram' ? createReq(createBody) : logoReq(Buffer.from([1]));

      await controller[method](req, writeRes(), next);

      expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
      expect(write).not.toHaveBeenCalled();
    });
  });

  describe('program activity', () => {
    const PROGRAM_ID = '00000000-0000-4000-8000-000000000001';
    const activityRes = (): Response => ({ json: vi.fn(), setHeader: vi.fn() }) as unknown as Response;

    it('answers the access check, uncached', async () => {
      vi.spyOn(MentorshipActivityService.prototype, 'canView').mockResolvedValue(false);
      const response = activityRes();

      await controller.getProgramActivityAccess(buildReq({}, { programId: PROGRAM_ID }), response, next);

      expect(response.json).toHaveBeenCalledWith({ canView: false });
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
      expect(next).not.toHaveBeenCalled();
    });

    it('passes the filters on, with the dates normalized to millisecond RFC 3339', async () => {
      const read = vi.spyOn(MentorshipActivityService.prototype, 'getProgramActivity').mockResolvedValue({ data: [] });
      const response = activityRes();

      await controller.getProgramActivity(
        buildReq({ action: 'program-approved', from: '2026-12-01T00:00:00+02:00', to: '2026-12-09T21:59:59.999Z' }, { programId: PROGRAM_ID }),
        response,
        next
      );

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, {
        action: 'program-approved',
        from: '2026-11-30T22:00:00.000Z',
        to: '2026-12-09T21:59:59.999Z',
      });
      expect(response.json).toHaveBeenCalledWith({ data: [] });
      expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    });

    it.each<[Record<string, unknown>, string]>([
      [{ action: 'approved' }, 'an unknown action'],
      [{ action: 'member-withdrew' }, 'a hidden label'],
      [{ from: 'yesterday' }, 'a date that is not RFC 3339'],
      [{ to: '2026-12-09' }, 'a date without a time'],
      [{ from: '2026-12-01T10:00:00' }, 'a time without an offset'],
      [{ from: '2026-02-30T00:00:00Z' }, 'a day the month does not have'],
      [{ from: '2026-13-01T00:00:00Z' }, 'a month out of range'],
      [{ to: '2026-12-09T24:00:00Z' }, 'hour 24'],
      [{ to: '2026-12-09T23:60:00Z' }, 'minute 60'],
      [{ from: '2026-12-01T00:00:00+24:00' }, 'an offset out of range'],
      [{ from: '2026-12-01T00:00:00.1239Z' }, 'more than millisecond precision'],
      [{ from: '2026-12-09T00:00:00Z', to: '2026-12-01T00:00:00Z' }, 'from later than to'],
      [{ action: ['term-closed', 'term-reopened'] }, 'a repeated parameter'],
    ])('refuses %j (%s) with a validation error, without reading', async (query) => {
      const read = vi.spyOn(MentorshipActivityService.prototype, 'getProgramActivity');

      await controller.getProgramActivity(buildReq(query, { programId: PROGRAM_ID }), activityRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
    });

    it('accepts a leap day and a millisecond fraction', async () => {
      const read = vi.spyOn(MentorshipActivityService.prototype, 'getProgramActivity').mockResolvedValue({ data: [] });

      await controller.getProgramActivity(
        buildReq({ from: '2028-02-29T00:00:00.5Z', to: '2028-02-29T23:59:59.999-05:00' }, { programId: PROGRAM_ID }),
        activityRes(),
        next
      );

      expect(read).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, { action: undefined, from: '2028-02-29T00:00:00.500Z', to: '2028-03-01T04:59:59.999Z' });
    });

    it.each(['getProgramActivity', 'getProgramActivityAccess'] as const)('%s refuses a program id that is not a UUID', async (handler) => {
      const read = vi.spyOn(MentorshipActivityService.prototype, 'getProgramActivity');
      const canView = vi.spyOn(MentorshipActivityService.prototype, 'canView');

      await controller[handler](buildReq({}, { programId: 'not-a-uuid' }), activityRes(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
      expect(read).not.toHaveBeenCalled();
      expect(canView).not.toHaveBeenCalled();
    });

    it('passes a service error to next', async () => {
      const failure = new Error('history unavailable');
      vi.spyOn(MentorshipActivityService.prototype, 'getProgramActivity').mockRejectedValue(failure);

      await controller.getProgramActivity(buildReq({}, { programId: PROGRAM_ID }), activityRes(), next);

      expect(next).toHaveBeenCalledWith(failure);
    });

    it.each(['getProgramActivity', 'getProgramActivityAccess'] as const)('%s requires a signed-in user', async (handler) => {
      vi.mocked(getUsernameFromAuth).mockResolvedValueOnce(undefined as unknown as string);
      const read = vi.spyOn(MentorshipActivityService.prototype, 'getProgramActivity');
      const canView = vi.spyOn(MentorshipActivityService.prototype, 'canView');

      await controller[handler](buildReq({}, { programId: PROGRAM_ID }), activityRes(), next);

      expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
      expect(read).not.toHaveBeenCalled();
      expect(canView).not.toHaveBeenCalled();
    });
  });
});
