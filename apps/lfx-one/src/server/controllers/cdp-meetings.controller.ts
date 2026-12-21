// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { NextFunction, Request, Response } from 'express';

import { loadedEngagementRead, sendCdpRead } from '../helpers/cdp-read.helper';
import { parseOrgMeetingsRange } from '../helpers/org-meetings-range.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { logger } from '../services/logger.service';
import { OrgLensMeetingsService } from '../services/org-lens-meetings.service';

/**
 * The Company Lens Meetings page of a CDP company (lfx-self-serve#6616): the CDP branch of `/api/orgs/:orgUid/lens/meetings/*`.
 * It runs behind the CDP key resolver, so the caller is LF staff outside a "view as" session and the company a listed CDP
 * company, and answers each account read's response shape from CDP_MEETINGS_KPI, CDP_MEETINGS_SPEND and CDP_MEETINGS_INFLUENCE.
 * A company the warehouse never credits records to is answered 409 `SECTION_NOT_MEASURED` without a warehouse read, and a failed
 * read, a CDP table not built yet included, 503 `SECTION_COULD_NOT_LOAD`, never an empty answer.
 */
export class CdpMeetingsController {
  private readonly meetings = new OrgLensMeetingsService('cdp');

  // GET /api/orgs/{CDP id}/lens/meetings/kpi?range
  public async getKpi(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_meetings_kpi';
    try {
      const company = cdpOverviewCompanyOf(res);
      const range = parseOrgMeetingsRange(req.query['range'], operation);
      const startTime = logger.startOperation(req, operation, { range });
      const result = await loadedEngagementRead(req, operation, company, () => this.meetings.getKpiSummary(req, company.cdpId, range));
      sendCdpRead(req, res, operation, startTime, result, () => ({ range }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/meetings/spend?range
  public async getSpend(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_meetings_spend';
    try {
      const company = cdpOverviewCompanyOf(res);
      const range = parseOrgMeetingsRange(req.query['range'], operation);
      const startTime = logger.startOperation(req, operation, { range });
      const result = await loadedEngagementRead(req, operation, company, () => this.meetings.getSpendBreakdown(req, company.cdpId, range));
      sendCdpRead(req, res, operation, startTime, result, (breakdown) => ({
        range,
        foundation_segments: breakdown.byFoundation.length,
        project_segments: breakdown.byProject.length,
        meeting_type_segments: breakdown.byMeetingType.length,
        role_segments: breakdown.byRole.length,
      }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/meetings/influence?range
  public async getInfluence(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_meetings_influence';
    try {
      const company = cdpOverviewCompanyOf(res);
      const range = parseOrgMeetingsRange(req.query['range'], operation);
      const startTime = logger.startOperation(req, operation, { range });
      const result = await loadedEngagementRead(req, operation, company, () => this.meetings.getInfluenceRows(req, company.cdpId, range));
      sendCdpRead(req, res, operation, startTime, result, (rows) => ({ range, rows: rows.length }));
    } catch (error) {
      next(error);
    }
  }
}
