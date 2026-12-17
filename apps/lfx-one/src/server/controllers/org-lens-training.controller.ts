// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Generated with [Claude Code](https://claude.ai/code)

import {
  DEFAULT_ORG_TRAINING_GROUPS_PAGE_SIZE,
  DEFAULT_ORG_TRAINING_GROUPS_SORT_FIELD,
  DEFAULT_ORG_TRAINING_GROUPS_SORT_ORDER,
  DEFAULT_ORG_TRAINING_TAB_ID,
  MAX_ORG_TRAINING_GROUPS_PAGE_SIZE,
  ORG_LENS_EMPLOYEE_VIEW,
  ORG_TRAINING_COMPANY_QUERY_PARAM,
  VALID_ORG_TRAINING_GROUPS_SORT_FIELDS,
  VALID_ORG_TRAINING_TAB_IDS,
} from '@lfx-one/shared/constants';
import type {
  OrgTrainingFamilyScope,
  OrgTrainingGroupSortField,
  OrgTrainingGroupsParams,
  OrgTrainingGroupStatus,
  OrgTrainingStats,
  OrgTrainingTabId,
} from '@lfx-one/shared/interfaces';
import { orgTrainingStatsQuery } from '@lfx-one/shared/utils';
import { isOrgRollUpSegment } from '@lfx-one/shared/utils/org-lens-url.utils';
import { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { assertOrgLensRead, getOrgLensViewMode, type OrgLensReadQualification } from '../helpers/org-lens-read-access.helper';
import { resolveOrgLensRollUp } from '../helpers/org-lens-roll-up.helper';
import { assertWellFormedOrgTrainingFilterValue } from '../helpers/org-training-filter.helper';
import { parseOrgTrainingViewStateQuery } from '../helpers/org-training-view-query.helper';
import { assertOrgUid } from '../helpers/org-uid.helper';
import { getStrictStringQueryParam } from '../helpers/strict-query-param.helper';
import { getStringQueryParam, parseOffsetPagination } from '../helpers/validation.helper';
import { logger } from '../services/logger.service';
import { OrgLensTrainingService } from '../services/org-lens-training.service';

type OrgTrainingReadTarget = { family: OrgTrainingFamilyScope } | { orgUid: string; qualification: OrgLensReadQualification };

function parseTab(req: Request, operation: string): OrgTrainingTabId {
  const raw = getStringQueryParam(req, 'tab');
  if (raw === undefined) return DEFAULT_ORG_TRAINING_TAB_ID;
  if (!VALID_ORG_TRAINING_TAB_IDS.has(raw as OrgTrainingTabId)) {
    throw ServiceValidationError.forField('tab', 'tab query parameter must be "certifications" or "trainings"', { operation });
  }
  return raw as OrgTrainingTabId;
}

/** HTTP boundary for OrgLensTrainingService — validation, lifecycle logging, error propagation. */
export class OrgLensTrainingController {
  private readonly service: OrgLensTrainingService;

  public constructor() {
    this.service = new OrgLensTrainingService();
  }

  /** GET /api/orgs/:orgUid/lens/training/stats?range&foundation&trainingProject&course&level&format, plus company in a roll-up */
  public async getTrainingStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_training_stats';
    const startTime = logger.startOperation(req, operation, { org_uid: orgUid });

    try {
      const target = await this.readTarget(req, orgUid, operation);
      const query = orgTrainingStatsQuery(parseOrgTrainingViewStateQuery(req, operation));
      const fullResponse =
        'family' in target
          ? await this.service.getFamilyTrainingStats(req, target.family, query)
          : // orgUid is the canonical org account id (SFID); pass it straight to Snowflake.
            await this.service.getTrainingStats(target.orgUid, query, target.qualification);
      // The all employee view has no People page, so the learners-not-on-the-people-list count means nothing there: it never leaves the API.
      const response: OrgTrainingStats =
        'family' in target || getOrgLensViewMode(req, orgUid) !== ORG_LENS_EMPLOYEE_VIEW ? fullResponse : { ...fullResponse, learnersOutsidePeopleList: null };

      logger.success(req, operation, startTime, {
        org_uid: orgUid,
        time_range: query.range,
        roster_members: response.rosterMembers,
        people_with_training_activity: response.peopleWithTrainingActivity,
        courses_taken: response.coursesTaken,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/orgs/:orgUid/lens/training/monthly?range&…: the Overview Education charts' 24-month trend over the same pairs as `stats`, plus company in a roll-up */
  public async getTrainingMonthly(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_training_monthly';
    const startTime = logger.startOperation(req, operation, { org_uid: orgUid });

    try {
      const target = await this.readTarget(req, orgUid, operation);
      const query = orgTrainingStatsQuery(parseOrgTrainingViewStateQuery(req, operation));
      const response =
        'family' in target
          ? await this.service.getFamilyTrainingMonthly(target.family, query)
          : await this.service.getTrainingMonthly(target.orgUid, query, target.qualification);

      logger.success(req, operation, startTime, { org_uid: orgUid, time_range: query.range, month_count: response.monthlyLabels.length });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/orgs/:orgUid/lens/training/filter-options?range */
  public async getFilterOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_training_filter_options';
    const startTime = logger.startOperation(req, operation, { org_uid: orgUid });

    try {
      const target = await this.readTarget(req, orgUid, operation);
      const { range } = parseOrgTrainingViewStateQuery(req, operation);
      const response =
        'family' in target
          ? await this.service.getFamilyFilterOptions(req, target.family, range)
          : await this.service.getFilterOptions(target.orgUid, range, target.qualification);

      logger.success(req, operation, startTime, { org_uid: orgUid, time_range: range, course_count: response.courses.length });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/orgs/:orgUid/lens/training/groups?groupBy&tab&search&sortField&sortOrder&pageSize&offset + stats query, plus company in a roll-up */
  public async getGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_training_groups';
    const startTime = logger.startOperation(req, operation, { org_uid: orgUid });

    try {
      const target = await this.readTarget(req, orgUid, operation);

      const state = parseOrgTrainingViewStateQuery(req, operation);
      const tab = parseTab(req, operation);
      const { pageSize, offset } = parseOffsetPagination(req, {
        defaultPageSize: DEFAULT_ORG_TRAINING_GROUPS_PAGE_SIZE,
        maxPageSize: MAX_ORG_TRAINING_GROUPS_PAGE_SIZE,
      });
      const rawSortField = getStringQueryParam(req, 'sortField');
      const sortField = (
        rawSortField && VALID_ORG_TRAINING_GROUPS_SORT_FIELDS.has(rawSortField) ? rawSortField : DEFAULT_ORG_TRAINING_GROUPS_SORT_FIELD
      ) as OrgTrainingGroupSortField;
      const rawSortOrder = String(req.query['sortOrder'] ?? DEFAULT_ORG_TRAINING_GROUPS_SORT_ORDER).toUpperCase();
      const sortOrder = rawSortOrder === 'ASC' ? 'ASC' : 'DESC';

      const query = orgTrainingStatsQuery(state);
      const params: OrgTrainingGroupsParams = {
        groupBy: state.groupBy,
        tab,
        searchQuery: getStringQueryParam(req, 'search'),
        sortField,
        sortOrder,
        pageSize,
        offset,
      };
      const response =
        'family' in target
          ? await this.service.getFamilyGroups(req, target.family, query, params)
          : await this.service.getGroups(req, target.orgUid, query, params, target.qualification);

      logger.success(req, operation, startTime, { org_uid: orgUid, group_by: state.groupBy, tab, result_count: response.data.length, total: response.total });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  /** GET /api/orgs/:orgUid/lens/training/groups/employees?groupBy&groupValue&tab&status + stats query, plus company in a roll-up */
  public async getGroupEmployees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const orgUid = req.params['orgUid'];
    const operation = 'get_org_lens_training_group_employees';
    const startTime = logger.startOperation(req, operation, { org_uid: orgUid });

    try {
      const { accountId, qualification } =
        typeof orgUid === 'string' && isOrgRollUpSegment(orgUid)
          ? await this.rollUpDrawerAccount(req, orgUid, operation)
          : await this.orgTarget(req, orgUid, operation).then((target) => ({ accountId: target.orgUid, qualification: target.qualification }));

      const state = parseOrgTrainingViewStateQuery(req, operation);
      const tab = parseTab(req, operation);

      // '' is a real value (the group of pairs without the attribute), so only an absent param is rejected.
      const groupValue = getStringQueryParam(req, 'groupValue');
      if (groupValue === undefined) {
        throw ServiceValidationError.forField('groupValue', 'groupValue query parameter is required', { operation });
      }

      const rawStatus = getStringQueryParam(req, 'status');
      if (rawStatus !== 'completed' && rawStatus !== 'in-progress') {
        throw ServiceValidationError.forField('status', 'status query parameter must be "completed" or "in-progress"', { operation });
      }
      const status: OrgTrainingGroupStatus = rawStatus;

      // Malformed is a 400; the service then accepts only a group of the table, so no other string reaches a cache key or SQL.
      assertWellFormedOrgTrainingFilterValue(groupValue, 'groupValue', operation, 'groupKey');
      const response = await this.service.getGroupEmployees(
        req,
        accountId,
        orgTrainingStatsQuery(state),
        {
          groupBy: state.groupBy,
          groupValue,
          tab,
          status,
        },
        qualification
      );

      logger.success(req, operation, startTime, { org_uid: orgUid, account_id: accountId, group_by: state.groupBy, tab, status, total: response.total });

      res.setHeader('Cache-Control', 'no-store');
      res.json(response);
    } catch (error) {
      next(error);
    }
  }

  private async readTarget(req: Request, orgUid: string | undefined, operation: string): Promise<OrgTrainingReadTarget> {
    return typeof orgUid === 'string' && isOrgRollUpSegment(orgUid)
      ? { family: await this.familyScope(req, orgUid, operation) }
      : this.orgTarget(req, orgUid, operation);
  }

  private async orgTarget(req: Request, orgUid: string | undefined, operation: string): Promise<{ orgUid: string; qualification: OrgLensReadQualification }> {
    assertOrgUid(orgUid, operation);
    // Memoized per request: the route gate already ran it. The qualification decides whether the shared caches may serve this caller.
    return { orgUid, qualification: await assertOrgLensRead(req, orgUid, operation) };
  }

  /**
   * The roll-up gate's organizations for this caller, narrowed by the Company filter, which must name one of them. Absent is the
   * whole family; a repeated or empty value is a 400, never a silent widening.
   */
  private async familyScope(req: Request, rollUpKey: string, operation: string): Promise<OrgTrainingFamilyScope> {
    const rollUp = await resolveOrgLensRollUp(req, rollUpKey, operation);
    const company = getStrictStringQueryParam(req, ORG_TRAINING_COMPANY_QUERY_PARAM, operation);
    if (company !== undefined && !rollUp.members.some((member) => member.accountId === company)) {
      throw ServiceValidationError.forField(ORG_TRAINING_COMPANY_QUERY_PARAM, 'company must be an organization in this roll-up', { operation });
    }
    return this.service.familyScope(rollUp, company);
  }

  private async rollUpDrawerAccount(
    req: Request,
    rollUpKey: string,
    operation: string
  ): Promise<{ accountId: string; qualification: OrgLensReadQualification }> {
    const company = getStrictStringQueryParam(req, ORG_TRAINING_COMPANY_QUERY_PARAM, operation);
    if (company === undefined) {
      throw ServiceValidationError.forField(ORG_TRAINING_COMPANY_QUERY_PARAM, 'company is required for a roll-up drawer', { operation });
    }
    await this.familyScope(req, rollUpKey, operation);
    // Memoized per request: the roll-up gate checked this organization already; its answer decides the shared caches, as on the single-organization page.
    return { accountId: company, qualification: await assertOrgLensRead(req, company, operation) };
  }
}
