// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { orgTrainingStatsQuery } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import { loadedCdpRead, sendCdpRead } from '../helpers/cdp-read.helper';
import {
  parseOrgTrainingGroupEmployeesRequest,
  parseOrgTrainingGroupsRequest,
  parseOrgTrainingViewStateQuery,
} from '../helpers/org-training-view-query.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { logger } from '../services/logger.service';
import { OrgLensTrainingService } from '../services/org-lens-training.service';

/**
 * The training reads of a CDP company (lfx-self-serve#2092, #6614): the CDP branch of `/api/orgs/:orgUid/lens/training/*`
 * for the Overview, the People → Trainees tab and the Training & Certification page, which read the same training pairs. It runs behind
 * the CDP key resolver, so the caller is LF staff outside a "view as" session and the company a listed CDP company, and
 * answers each account read's response shape from the CDP training tables. No small-group floor applies, and the group
 * drawer names people without a title. A failed read, a CDP table not built yet included, answers 503
 * `SECTION_COULD_NOT_LOAD`, never an empty list.
 */
export class CdpTrainingController {
  private readonly training = new OrgLensTrainingService();

  // GET /api/orgs/{CDP id}/lens/training/stats?view=people|training[&range][&filters]
  public async getStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_training_stats';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const query = orgTrainingStatsQuery(parseOrgTrainingViewStateQuery(req, operation));
      const startTime = logger.startOperation(req, operation, { time_range: query.range });
      const result = await loadedCdpRead(req, operation, () => this.training.getCdpTrainingStats(cdpId, query));
      sendCdpRead(req, res, operation, startTime, result, () => ({}));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/training/filter-options?range
  public async getFilterOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_training_filter_options';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const { range } = parseOrgTrainingViewStateQuery(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: range });
      const result = await loadedCdpRead(req, operation, () => this.training.getCdpFilterOptions(cdpId, range));
      sendCdpRead(req, res, operation, startTime, result, () => ({}));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/training/groups?groupBy&tab&search&sortField&sortOrder&pageSize&offset + stats query
  public async getGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_training_groups';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const { query, params } = parseOrgTrainingGroupsRequest(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: query.range, group_by: params.groupBy, tab: params.tab });
      const result = await loadedCdpRead(req, operation, () => this.training.getCdpGroups(req, cdpId, query, params));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ result_count: response.data.length, total: response.total }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/training/groups/employees?groupBy&groupValue&tab&status + stats query
  public async getGroupEmployees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_training_group_employees';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const { query, params } = parseOrgTrainingGroupEmployeesRequest(req, operation);
      const startTime = logger.startOperation(req, operation, { group_by: params.groupBy, tab: params.tab, status: params.status });
      // A group value that is not a group of the table is a 400, raised by the service before any cache key or statement, and passed on as one.
      const result = await loadedCdpRead(req, operation, () => this.training.getCdpGroupEmployees(req, cdpId, query, params));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ total: response.total }));
    } catch (error) {
      next(error);
    }
  }
}
