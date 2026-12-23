// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_VIEW_OUTCOME_LOCALS_KEY, ORG_PROJECTS_COMPANY_QUERY_PARAM, ORG_SCOPE_QUERY_PARAM, ORG_TEAM_MEMBERS_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { CdpProjectsService } from '../services/cdp-projects.service';
import { logger } from '../services/logger.service';

/**
 * Query parameters of the account Projects read a CDP company has no answer for: workspace slugs, the organization
 * scope and team-member picks, and the roll-up company filter. The CDP page asks for the default list only.
 */
const ACCOUNT_ONLY_QUERY_PARAMS = ['slugs', ORG_SCOPE_QUERY_PARAM, ORG_TEAM_MEMBERS_QUERY_PARAM, ORG_PROJECTS_COMPANY_QUERY_PARAM] as const;

/**
 * The Company Lens Projects page of a CDP company: the CDP branch of `GET /api/orgs/:orgUid/lens/projects`. It runs
 * behind the CDP key resolver, so the caller is LF staff and the company a listed CDP company, and answers the account
 * read's `OrgLensProjectsResponse`. Every answer is per caller: `Cache-Control: private, no-store` (set by the resolver).
 */
export class CdpProjectsController {
  private readonly service = new CdpProjectsService();

  // GET /api/orgs/{CDP id}/lens/projects: the default list only.
  public async getProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_projects';
    const startTime = logger.startOperation(req, operation);
    try {
      const unsupported = ACCOUNT_ONLY_QUERY_PARAMS.find((param) => req.query[param] !== undefined);
      if (unsupported) {
        throw ServiceValidationError.forField(unsupported, 'Only the default project list is available for this company', { operation });
      }

      const result = await this.service.getProjects(req, cdpOverviewCompanyOf(res));
      logger.success(req, operation, startTime, { outcome: result.outcome, project_count: result.ok ? result.value.projects.length : 0 });
      res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = result.outcome;
      if (result.ok) {
        res.json(result.value);
        return;
      }
      res.status(result.status).json({ code: result.code } satisfies CdpCompanyErrorBody);
    } catch (error) {
      next(error);
    }
  }
}
