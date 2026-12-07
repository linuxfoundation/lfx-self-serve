// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_VIEW_OUTCOME_LOCALS_KEY, ORG_LENS_DEFAULT_TIME_RANGE } from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody, CdpCompanyServiceResult } from '@lfx-one/shared/interfaces';
import { hasOrgTrainingFilter, orgTrainingStatsQuery, parseOrgTrainingViewState } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { getStringQueryParam } from '../helpers/validation.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { CdpOverviewService } from '../services/cdp-overview.service';
import { logger } from '../services/logger.service';

/**
 * The Company Lens Overview of a CDP company: the CDP branch of the Overview endpoints. Every handler runs behind the
 * Overview key resolver, so the caller is LF staff and the company is a listed CDP company. Each answers the response
 * type its account twin answers. Every answer is per caller: `Cache-Control: private, no-store` (set by the resolver).
 */
export class CdpOverviewController {
  private readonly service = new CdpOverviewService();

  // GET /api/analytics/org-foundation-coverage?accountId={CDP id}
  public async foundationCoverage(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_overview_foundation_coverage';
    const startTime = logger.startOperation(req, operation);
    try {
      const response = await this.service.getFoundationCoverage(cdpOverviewCompanyOf(res).cdpId);
      logger.success(req, operation, startTime, { foundation_count: response.foundationCount });
      send(res, response);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/analytics/org-involvement-contributors-monthly?accountId={CDP id}
  public async contributorsMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_overview_contributors_monthly';
    const startTime = logger.startOperation(req, operation);
    try {
      const response = await this.service.getContributorsMonthly(cdpOverviewCompanyOf(res).cdpId);
      logger.success(req, operation, startTime, { total_active_contributors: response.totalActiveContributors });
      send(res, response);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/analytics/org-involvement-maintainers-monthly?accountId={CDP id}
  public async maintainersMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_overview_maintainers_monthly';
    const startTime = logger.startOperation(req, operation);
    try {
      const response = await this.service.getMaintainersMonthly(cdpOverviewCompanyOf(res).cdpId);
      logger.success(req, operation, startTime, { maintainer_roles: response.maintainerRoles });
      send(res, response);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/analytics/org-involvement-event-attendance-monthly?accountId={CDP id}
  public async eventAttendanceMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_overview_event_attendance_monthly';
    const startTime = logger.startOperation(req, operation);
    try {
      const company = cdpOverviewCompanyOf(res);
      const response = await this.service.getEventAttendanceMonthly(company.cdpId, company.name);
      logger.success(req, operation, startTime, { total_attended: response.totalAttended, total_speakers: response.totalSpeakers });
      send(res, response);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/foundations-and-projects
  public async foundationsAndProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_overview_foundations_and_projects';
    const startTime = logger.startOperation(req, operation);
    try {
      const company = cdpOverviewCompanyOf(res);
      const result = await this.service.getFoundationsAndProjects(req, company.cdpId, company.name);
      logger.success(req, operation, startTime, { outcome: result.outcome, row_count: result.ok ? result.value.rows.length : 0 });
      sendResult(res, result);
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/training/stats: the Training page's default state only (Past 2 years, no filter).
  public async trainingStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_overview_training_stats';
    const startTime = logger.startOperation(req, operation);
    try {
      const query = orgTrainingStatsQuery(parseOrgTrainingViewState((param) => getStringQueryParam(req, param)));
      if (query.range !== ORG_LENS_DEFAULT_TIME_RANGE || hasOrgTrainingFilter(query)) {
        throw ServiceValidationError.forField('range', 'Only the default range without filters is available for this company', { operation });
      }
      const result = await this.service.getTrainingStats(cdpOverviewCompanyOf(res).cdpId);
      logger.success(req, operation, startTime, { outcome: result.outcome });
      sendResult(res, result);
    } catch (error) {
      next(error);
    }
  }
}

function send<T>(res: Response, value: T): void {
  res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = 'ok';
  res.json(value);
}

function sendResult<T>(res: Response, result: CdpCompanyServiceResult<T>): void {
  res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = result.outcome;
  if (result.ok) {
    res.json(result.value);
    return;
  }
  res.status(result.status).json({ code: result.code } satisfies CdpCompanyErrorBody);
}
