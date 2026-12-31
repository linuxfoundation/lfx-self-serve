// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE, EVENT_COMPANY_CODE_ERROR_SOURCES } from '@lfx-one/shared/constants';
import type { MyCompanyCodeList } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { MicroserviceError } from '../errors';
import { requireCompanyCodesOffered } from '../middleware/require-company-codes-offered.middleware';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { MyCompanyCodesService } from '../services/my-company-codes.service';

/** `GET /api/events/company-codes/mine` (#7814): the company codes shared with the signed-in person. */
export class MyCompanyCodesController {
  public constructor(
    private readonly service: Pick<MyCompanyCodesService, 'list'> = new MyCompanyCodesService(),
    private readonly flags: Pick<LaunchDarklyServerService, 'isFlagEnabled'> = LaunchDarklyServerService.getInstance()
  ) {}

  public requireOffered(req: Request, res: Response, next: NextFunction): Promise<void> {
    return requireCompanyCodesOffered(this.flags, req, res, next);
  }

  public async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_my_company_codes';
    const startTime = logger.startOperation(req, operation);
    try {
      const body: MyCompanyCodeList = { codes: await this.service.list(req) };
      res.json(body);
      logger.success(req, operation, startTime, { count: body.codes.length });
    } catch (error) {
      // The upstream answer carries codes: its error object is not logged or passed on.
      if (!(error instanceof MicroserviceError) || !EVENT_COMPANY_CODE_ERROR_SOURCES.includes(error.service ?? '') || error.statusCode < 400) {
        next(error);
        return;
      }
      logger.warning(req, operation, 'Company codes could not be read upstream', { status: error.statusCode, error_code: error.code });
      res.status(error.statusCode).json({ error: EVENT_COMPANY_CODE_DEFAULT_ERROR_MESSAGE });
    }
  }
}
