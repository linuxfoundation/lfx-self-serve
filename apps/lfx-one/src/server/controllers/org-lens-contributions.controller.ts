// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM,
  ORG_CONTRIBUTIONS_COMPANY_SORT,
  ORG_LENS_EMPLOYEE_VIEW,
  ORG_LENS_EMPLOYEE_VIEW_FORBIDDEN_CODE,
  ORG_LENS_EMPLOYEE_VIEW_FORBIDDEN_MESSAGE,
} from '@lfx-one/shared/constants';
import type { OrgContributionsFamilyScope } from '@lfx-one/shared/interfaces';
import { isOrgRollUpSegment } from '@lfx-one/shared/utils/org-lens-url.utils';
import { NextFunction, Request, Response } from 'express';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { parseContributionsQuery } from '../helpers/org-contributions-query.helper';
import { redactForEmployeeView } from '../helpers/org-lens-employee-view.helper';
import { getOrgLensViewMode } from '../helpers/org-lens-read-access.helper';
import { resolveOrgLensRollUp } from '../helpers/org-lens-roll-up.helper';
import { assertOrgUid } from '../helpers/org-uid.helper';
import { getStrictStringQueryParam } from '../helpers/strict-query-param.helper';
import { logger } from '../services/logger.service';
import { OrgContributionsService } from '../services/org-contributions.service';

/** HTTP boundary for the OrgContributionsService (LFXV2-1894) — validation, lifecycle logging, error propagation. */
export class OrgLensContributionsController {
  private readonly service: OrgContributionsService;

  public constructor() {
    this.service = new OrgContributionsService();
  }

  /** GET /api/orgs/:orgUid/lens/contributions[?...&teamMembers=include|exclude&orgScope=insights|all] — KPI strip + repositories table + filter options, server-paginated. */
  public async getContributions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_contributions';

    try {
      if (typeof orgUid === 'string' && isOrgRollUpSegment(orgUid)) {
        await this.getFamilyContributions(req, res, orgUid, operation);
        return;
      }
      assertOrgUid(orgUid, operation);
      const query = parseContributionsQuery(req, operation);
      if (query.sort === ORG_CONTRIBUTIONS_COMPANY_SORT || query.commitSort === ORG_CONTRIBUTIONS_COMPANY_SORT) {
        throw ServiceValidationError.forField(query.sort === ORG_CONTRIBUTIONS_COMPANY_SORT ? 'sort' : 'commitSort', 'Sorting by company needs a roll-up', {
          operation,
        });
      }
      // All employee view (epic #5845, #5850): aggregates only. The per-person Commits feed and the employee filter are
      // refused outright, and the service never reads them for this caller, so no name leaves the API.
      const employeeView = getOrgLensViewMode(req, orgUid) === ORG_LENS_EMPLOYEE_VIEW;
      if (employeeView && (query.view === 'commits' || query.employees.length > 0)) {
        throw new MicroserviceError(ORG_LENS_EMPLOYEE_VIEW_FORBIDDEN_MESSAGE, 403, ORG_LENS_EMPLOYEE_VIEW_FORBIDDEN_CODE, {
          operation,
          service: 'LFX_V2_SERVICE',
          path: req.path,
        });
      }
      const startTime = logger.startOperation(req, operation, {
        org_uid: orgUid,
        view: query.view,
        date_range: query.dateRange,
        project_scope: query.projectScope,
        commit_scope: query.commitScope,
        metric: query.metric,
        foundation_id: query.foundation || null,
        project_count: query.projects.length,
        employee_count: query.employees.length,
        team_members: query.teamMembers,
        org_scope: query.orgScope,
        page: query.page,
        size: query.size,
      });

      const response = await this.service.getContributions(orgUid, query, employeeView);

      logger.success(req, operation, startTime, {
        org_uid: orgUid,
        date_range: query.dateRange,
        repository_count: response.repositories.length,
        total_records: response.totalRecords,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(redactForEmployeeView(req, orgUid, response, { page: 'contributions' }));
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/orgs/:orgUid/lens/org-scope — the account's organization scope (lfx-self-serve-ops#1219): its LFX Insights
   * organization and how many organizations have code activity on it, for the Organization scope picker every page with
   * contributor counts shows. `hasInsightsOrg: false` (also for an account with no row) offers only All related organizations.
   */
  public async getOrgScope(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_org_scope';

    try {
      const family = typeof orgUid === 'string' && isOrgRollUpSegment(orgUid) ? await this.familyScope(req, orgUid, operation) : null;
      if (!family) {
        assertOrgUid(orgUid, operation);
      }
      const startTime = logger.startOperation(req, operation, { org_uid: orgUid });

      const response = family ? await this.service.getFamilyOrgScope(req, family) : await this.service.getOrgScope(orgUid as string);

      logger.success(req, operation, startTime, { org_uid: orgUid, has_insights_org: response.hasInsightsOrg, related_org_count: response.relatedOrgCount });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** A family roll-up's contributions: the all employee view never reaches here, since the roll-up gate serves no company read that way. */
  private async getFamilyContributions(req: Request, res: Response, rollUpKey: string, operation: string): Promise<void> {
    const family = await this.familyScope(req, rollUpKey, operation);
    const query = parseContributionsQuery(req, operation);
    const startTime = logger.startOperation(req, operation, {
      org_uid: rollUpKey,
      member_count: family.members.length,
      view: query.view,
      date_range: query.dateRange,
      metric: query.metric,
      org_scope: query.orgScope,
      page: query.page,
      size: query.size,
    });

    const response = await this.service.getFamilyContributions(req, family, query);

    logger.success(req, operation, startTime, {
      org_uid: rollUpKey,
      date_range: query.dateRange,
      repository_count: response.repositories.length,
      total_records: response.totalRecords,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json(response);
  }

  /** A repeated or empty Company filter is a 400, never a silent widening to the whole family. */
  private async familyScope(req: Request, rollUpKey: string, operation: string): Promise<OrgContributionsFamilyScope> {
    const rollUp = await resolveOrgLensRollUp(req, rollUpKey, operation);
    const company = getStrictStringQueryParam(req, ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM, operation);
    if (company !== undefined && !rollUp.members.some((member) => member.accountId === company)) {
      throw ServiceValidationError.forField(ORG_CONTRIBUTIONS_COMPANY_QUERY_PARAM, "company must be one of this roll-up's companies", { operation });
    }
    return this.service.familyScope(rollUp, company);
  }
}
