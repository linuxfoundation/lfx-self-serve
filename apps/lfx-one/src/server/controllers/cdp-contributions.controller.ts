// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_VIEW_OUTCOME_LOCALS_KEY, ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM, ORG_CONTRIBUTIONS_COMPANY_SORT } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { parseContributionsQuery } from '../helpers/org-contributions-query.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { CdpContributionsService } from '../services/cdp-contributions.service';
import { logger } from '../services/logger.service';

/**
 * The Company Lens Code Contributions page of a CDP company (lfx-self-serve#6612): the CDP branch of
 * `GET /api/orgs/:orgUid/lens/contributions`. It runs behind the CDP key resolver, so the caller is LF staff outside a
 * "view as" session and the company a listed CDP company, and answers the account read's `OrgContributionsResponse`
 * (`Cache-Control: private, no-store`, set by the resolver). The page is counts only: the Commits feed and the employee
 * filter name people and are refused, as is the roll-up company filter. The team-members and organization-scope
 * parameters are accepted and change nothing: the company is one organization, with CDP team members already left out.
 */
export class CdpContributionsController {
  private readonly service = new CdpContributionsService();

  // GET /api/orgs/{CDP id}/lens/contributions[?view=repositories&range&projectScope&commitScope&metric&foundation&projects&q&sort&dir&page&size]
  public async getContributions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_contributions';
    try {
      const query = parseContributionsQuery(req, operation);
      if (query.view === 'commits') {
        throw ServiceValidationError.forField('view', 'The Commits feed names people and is not available for this company', { operation });
      }
      if (query.employees.length > 0) {
        throw ServiceValidationError.forField('employees', 'The employee filter names people and is not available for this company', { operation });
      }
      if (req.query[ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM] !== undefined) {
        throw ServiceValidationError.forField(ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM, 'This company is not a roll-up', { operation });
      }
      if (query.sort === ORG_CONTRIBUTIONS_COMPANY_SORT || query.commitSort === ORG_CONTRIBUTIONS_COMPANY_SORT) {
        throw ServiceValidationError.forField(query.sort === ORG_CONTRIBUTIONS_COMPANY_SORT ? 'sort' : 'commitSort', 'Sorting by company needs a roll-up', {
          operation,
        });
      }

      const startTime = logger.startOperation(req, operation, {
        date_range: query.dateRange,
        project_scope: query.projectScope,
        commit_scope: query.commitScope,
        metric: query.metric,
        foundation_id: query.foundation || null,
        project_count: query.projects.length,
        page: query.page,
        size: query.size,
      });
      const result = await this.service.getContributions(req, cdpOverviewCompanyOf(res), query);
      logger.success(req, operation, startTime, {
        outcome: result.outcome,
        repository_count: result.ok ? result.value.repositories.length : 0,
        total_records: result.ok ? result.value.totalRecords : 0,
      });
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
