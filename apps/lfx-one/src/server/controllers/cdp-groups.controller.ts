// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';

import { loadedEngagementRead, sendCdpRead } from '../helpers/cdp-read.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { logger } from '../services/logger.service';
import { OrgLensGroupsService } from '../services/org-lens-groups.service';

/**
 * The Company Lens Groups page of a CDP company (lfx-self-serve#6615): the CDP branch of `/api/orgs/:orgUid/lens/groups`.
 * It runs behind the CDP key resolver, and answers the account read's response shape from CDP_GROUPS. A company the warehouse
 * never credits records to is answered 409 `SECTION_NOT_MEASURED` without a warehouse read, and a failed read, a CDP table not
 * built yet included, 503 `SECTION_COULD_NOT_LOAD`, never an empty list.
 */
export class CdpGroupsController {
  private readonly groups = new OrgLensGroupsService();

  // GET /api/orgs/{CDP id}/lens/groups
  public async getGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_groups';
    try {
      const company = cdpOverviewCompanyOf(res);
      const startTime = logger.startOperation(req, operation);
      const result = await loadedEngagementRead(req, operation, company, () => this.groups.getCdpGroups(req, company.cdpId));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ total_groups: response.total_groups, total_seats: response.total_seats }));
    } catch (error) {
      next(error);
    }
  }
}
