// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MENTORSHIP_ENROLL_NAME_MAX } from '@lfx-one/shared/constants';
import { isUuid } from '@lfx-one/shared/utils';
import { NextFunction, Request, Response } from 'express';

import { AuthenticationError, ServiceValidationError } from '../errors';
import { readMentorshipLfxProfileFields } from '../helpers/mentorship-lfx-profile.helper';
import { parseIntQuery, parseTrimmedString } from '../helpers/mentorship-params.helper';
import { getStrictStringQueryParam } from '../helpers/strict-query-param.helper';
import { isMentorshipProgramReviewDecision, MentorshipService } from '../services/mentorship.service';
import { logger } from '../services/logger.service';
import { getUsernameFromAuth } from '../utils/auth-helper';

export class MentorshipController {
  private readonly mentorshipService = new MentorshipService();

  // GET /api/mentorship/programs/name-available — `excludeProgramId` lets the edit wizard check a program's name without the program itself
  public async isProgramNameAvailable(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_mentorship_name_available');

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation: 'get_mentorship_name_available' });
      }

      const name = parseTrimmedString(req.query['name']) ?? '';
      if (!name) {
        throw ServiceValidationError.forField('name', 'Program name is required.', { operation: 'get_mentorship_name_available' });
      }
      if (name.length > MENTORSHIP_ENROLL_NAME_MAX) {
        throw ServiceValidationError.forField('name', `Program name must be at most ${MENTORSHIP_ENROLL_NAME_MAX} characters.`, {
          operation: 'get_mentorship_name_available',
        });
      }

      const excludeProgramId = parseTrimmedString(req.query['excludeProgramId']);
      if (excludeProgramId !== undefined && !isUuid(excludeProgramId)) {
        throw ServiceValidationError.forField('excludeProgramId', 'excludeProgramId must be a UUID.', { operation: 'get_mentorship_name_available' });
      }

      const result = await this.mentorshipService.isProgramNameAvailable(req, name, excludeProgramId);
      logger.success(req, 'get_mentorship_name_available', startTime, { available: result.available });
      res.json(result);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/mentorship/applications/:applicationId/mentee-details
  // Auth: logged-in user required (401 otherwise). The id must be a UUID (400). Upstream's 403 (not an admin or mentor of
  // the program) and 404 pass through. Only the application id is logged, never the mentee's details.
  public async getMenteeDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_mentorship_mentee_details';
    const startTime = logger.startOperation(req, operation);

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation });
      }

      const applicationId = parseTrimmedString(req.params['applicationId']);
      if (!applicationId || !isUuid(applicationId)) {
        throw ServiceValidationError.forField('applicationId', 'applicationId must be a UUID.', { operation });
      }

      const details = await this.mentorshipService.getMenteeDetails(req, applicationId);

      logger.success(req, operation, startTime, { applicationId });
      // Personal data the viewer was authorized for; it must not be kept by a shared cache.
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(details);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/mentorship/lf-projects
  public async getLfProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_mentorship_lf_projects');

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation: 'get_mentorship_lf_projects' });
      }

      // The Foundation lens wizard lists the foundation's direct sub-projects here (lfx-mentorship#398).
      // A repeated parentUid is a 400, so a scoping filter never silently drops to every project.
      const parentUid = parseTrimmedString(getStrictStringQueryParam(req, 'parentUid', 'get_mentorship_lf_projects'));
      if (parentUid !== undefined && !isUuid(parentUid)) {
        throw ServiceValidationError.forField('parentUid', 'parentUid must be a UUID.', { operation: 'get_mentorship_lf_projects' });
      }

      const projects = await this.mentorshipService.getLfProjects(req, {
        search: parseTrimmedString(req.query['search']),
        pageToken: parseTrimmedString(req.query['page_token']),
        limit: parseIntQuery(req.query['page_size']),
        ...(parentUid && { parentUid }),
      });

      logger.success(req, 'get_mentorship_lf_projects', startTime, { result_count: projects.data.length, parentUid });
      res.json(projects);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/mentorship/program-review/:programId
  public async getProgramReview(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_mentorship_program_review');

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation: 'get_mentorship_program_review' });
      }

      const programId = this.parseReviewProgramId(req, 'get_mentorship_program_review');
      const review = await this.mentorshipService.getProgramReview(req, programId);

      logger.success(req, 'get_mentorship_program_review', startTime, { programId, status: review.status });
      res.json(review);
    } catch (error) {
      next(error);
    }
  }

  // POST /api/mentorship/program-review/:programId/decision  { decision: 'approve' | 'reject' }
  public async submitProgramDecision(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'submit_mentorship_program_decision');

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation: 'submit_mentorship_program_decision' });
      }

      const programId = this.parseReviewProgramId(req, 'submit_mentorship_program_decision');
      const decision: unknown = req.body?.decision;
      if (!isMentorshipProgramReviewDecision(decision)) {
        throw ServiceValidationError.forField('decision', 'decision must be one of: approve, reject', { operation: 'submit_mentorship_program_decision' });
      }

      const review = await this.mentorshipService.submitProgramDecision(req, programId, decision);

      logger.success(req, 'submit_mentorship_program_decision', startTime, { programId, decision, status: review.status });
      res.json(review);
    } catch (error) {
      next(error);
    }
  }

  // PATCH /api/mentorship/me/lfx-profile
  // Auth: logged-in user required (401 otherwise); refused while impersonating by the route. The
  // body is the name and logo the profile card shows after an Edit LFX Profile save, empty after a
  // Connect, or, from Profile & Account, only the name parts or picture that save changed. It is
  // checked with the rules the browser applies (400 with per-field errors); any email or link in
  // it is ignored. Copies them, with the caller's verified primary email and connected
  // GitHub link, onto every mentor and mentee profile the caller holds; 204 whether or not there
  // were any.
  public async syncLfxProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'sync_mentorship_lfx_profile');

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation: 'sync_mentorship_lfx_profile' });
      }

      const { fields, errors } = readMentorshipLfxProfileFields(req.body);
      if (Object.keys(errors).length > 0) {
        throw ServiceValidationError.fromFieldErrors(errors, 'Validation failed', { operation: 'sync_mentorship_lfx_profile' });
      }

      const syncedCount = await this.mentorshipService.syncLfxProfileFields(req, fields);
      logger.success(req, 'sync_mentorship_lfx_profile', startTime, { synced_count: syncedCount, field_count: Object.keys(fields).length });
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }

  // GET /api/mentorship/cii/:projectId
  public async getCiiBadge(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_mentorship_cii_badge');

    try {
      if (!(await getUsernameFromAuth(req))) {
        throw new AuthenticationError('User authentication required', { operation: 'get_mentorship_cii_badge' });
      }

      const projectId = typeof req.params['projectId'] === 'string' ? req.params['projectId'] : '';
      const badge = await this.mentorshipService.getCiiBadge(req, projectId);

      logger.success(req, 'get_mentorship_cii_badge', startTime, { projectId: badge.projectId });

      res.json(badge);
    } catch (error) {
      next(error);
    }
  }

  /** Review links carry the program UUID: upstream checks access on `mentorship_program:<id>`, so a slug cannot work. */
  private parseReviewProgramId(req: Request, operation: string): string {
    const programId = parseTrimmedString(req.params['programId']);
    if (!programId || !isUuid(programId)) {
      throw ServiceValidationError.forField('programId', 'programId must be a program UUID', { operation });
    }
    return programId;
  }
}
