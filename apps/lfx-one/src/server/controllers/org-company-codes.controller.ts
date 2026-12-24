// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE,
  EVENT_COMPANY_CODE_ERROR_SOURCES,
  EVENT_COMPANY_CODES_OPERATION,
  ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE,
  UUID_REGEX,
} from '@lfx-one/shared/constants';
import type { OrgCompanyCodeList } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { AuthorizationError, MicroserviceError, ServiceValidationError } from '../errors';
import { resolveOrgLensEdit } from '../helpers/org-lens-edit-access.helper';
import { assertOrgUid } from '../helpers/org-uid.helper';
import { requireCompanyCodesOffered } from '../middleware/require-company-codes-offered.middleware';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { OrgCompanyCodesService } from '../services/org-company-codes.service';

/**
 * A company's event codes for its admins (#7721): `/api/orgs/:orgUid/lens/events/company-codes`. A code is never
 * logged: success lines carry ids only, and a failed reveal's upstream error is not logged whole.
 */
export class OrgCompanyCodesController {
  public constructor(
    private readonly service: Pick<OrgCompanyCodesService, 'list' | 'reveal'> = new OrgCompanyCodesService(),
    private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance()
  ) {}

  public requireOffered(req: Request, res: Response, next: NextFunction): Promise<void> {
    return requireCompanyCodesOffered(this.flags, req, res, next);
  }

  /**
   * Company admins only (`b2b_org#writer`). The lens read gate also admits viewers, key contacts and LF staff, so it is
   * not enough here. A roll-up or CDP id is refused: codes belong to one company.
   */
  public async requireAdmin(req: Request, _res: Response, next: NextFunction): Promise<void> {
    const operation = 'require_company_codes_admin';
    try {
      const orgUid = req.params['orgUid'];
      assertOrgUid(orgUid, operation);
      const decision = await resolveOrgLensEdit(req, orgUid, operation);
      if (decision.kind === 'unverifiable') {
        throw new MicroserviceError("Couldn't verify your permissions right now. Please try again.", 503, 'ROLE_GRANTS_UNAVAILABLE', {
          operation,
          service: 'LFX_V2_SERVICE',
          ...(decision.path ? { path: decision.path } : {}),
        });
      }
      if (decision.kind !== 'allowed') {
        throw new AuthorizationError('Only company admins can see event codes', { operation, service: EVENT_COMPANY_CODES_OPERATION });
      }
      next();
    } catch (error) {
      next(error);
    }
  }

  public async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_org_company_codes';
    const startTime = logger.startOperation(req, operation);
    try {
      const orgUid = req.params['orgUid'];
      assertOrgUid(orgUid, operation);
      const body: OrgCompanyCodeList = { codes: await this.service.list(req, orgUid) };
      res.json(body);
      logger.success(req, operation, startTime, { org_uid: orgUid, count: body.codes.length });
    } catch (error) {
      next(error);
    }
  }

  public async reveal(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'reveal_org_company_code';
    const startTime = logger.startOperation(req, operation);
    try {
      const orgUid = req.params['orgUid'];
      assertOrgUid(orgUid, operation);
      const codeUid = String(req.params['codeUid'] ?? '');
      if (!UUID_REGEX.test(codeUid)) {
        throw ServiceValidationError.forField('codeUid', 'Invalid codeUid format', { operation });
      }
      res.json(await this.service.reveal(req, orgUid, codeUid));
      // Which code, never the code.
      logger.success(req, operation, startTime, { org_uid: orgUid, code_uid: codeUid });
    } catch (error) {
      this.failReveal(req, res, next, error, operation);
    }
  }

  /** The upstream status with our own copy; its error object is not logged or passed on. */
  private failReveal(req: Request, res: Response, next: NextFunction, error: unknown, operation: string): void {
    if (
      !(error instanceof MicroserviceError) ||
      !EVENT_COMPANY_CODE_ERROR_SOURCES.includes(error.service ?? '') ||
      error.statusCode < 400 ||
      error.statusCode >= 600
    ) {
      next(error);
      return;
    }
    logger.warning(req, operation, 'A company code could not be revealed', { status: error.statusCode, error_code: error.code });
    const unavailable = error.statusCode === 403 || error.statusCode === 404;
    res.status(error.statusCode).json({ error: unavailable ? ORG_COMPANY_CODE_UNAVAILABLE_MESSAGE : EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE });
  }
}
