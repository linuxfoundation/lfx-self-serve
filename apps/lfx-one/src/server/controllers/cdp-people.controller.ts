// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CDP_COMPANY_ERROR_CODES,
  CDP_VIEW_OUTCOME_LOCALS_KEY,
  ORG_LENS_DEFAULT_TIME_RANGE,
  ORG_PERSON_MAINTAINER_ROLES_DEFAULT_RANGE,
} from '@lfx-one/shared/constants';
import type { CdpCompanyErrorBody, CdpCompanyServiceResult } from '@lfx-one/shared/interfaces';
import { orgTrainingStatsQuery } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import { parseOptionalOrgCommitFilters, parseOrgCommitFilters, parseOrgScope, parseOrgTeamMembers } from '../helpers/org-commit-filters.helper';
import { parseOrgEventsFilters } from '../helpers/org-events-filters.helper';
import {
  assertPersonKey,
  parseContributorsEmployment,
  parseContributorsMaintainers,
  parsePeopleTimeRange,
  readEventAttendeesTotal,
  withEventAttendeesTotal,
} from '../helpers/org-people-request.helper';
import { parseOrgTrainingViewStateQuery } from '../helpers/org-training-view-query.helper';
import { isMissingObjectError } from '../helpers/snowflake-error.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { CdpPeopleProjectsService } from '../services/cdp-people-projects.service';
import { logger } from '../services/logger.service';
import { OrgLensPeopleService } from '../services/org-lens-people.service';
import { OrgLensTrainingService } from '../services/org-lens-training.service';
import { OrgPeopleCdpSeatsService } from '../services/org-people-cdp-seats.service';
import { OrgPeopleContributorsService } from '../services/org-people-contributors.service';
import { OrgPeopleEventAttendeesService } from '../services/org-people-event-attendees.service';
import { OrgPeopleTraineesService } from '../services/org-people-trainees.service';

/**
 * The Company Lens People page of a CDP company (lfx-self-serve#2092): the CDP branch of the `/api/orgs/:orgUid/lens/people/*`
 * reads and of the Trainees tab's training reads. It runs behind the CDP key resolver, so the caller is LF staff outside
 * a "view as" session and the company a listed CDP company, and answers each account read's response shape from the CDP
 * People tables through the account services. Every answer is per caller (`Cache-Control: private, no-store`, set by the
 * resolver), and rows naming a project are kept per caller ({@link CdpPeopleProjectsService}). A failed read, a CDP table
 * not built yet included, answers 503 `SECTION_COULD_NOT_LOAD`, never an empty list. A CDP company has no Salesforce
 * account, so it has no key contacts, Company Lens Access, company addresses or live directory: those reads are never
 * served for it, and the page shows them unavailable.
 */
export class CdpPeopleController {
  private readonly people = new OrgLensPeopleService('cdp');
  private readonly contributors = new OrgPeopleContributorsService('cdp');
  private readonly eventAttendees = new OrgPeopleEventAttendeesService('cdp');
  private readonly trainees = new OrgPeopleTraineesService('cdp');
  private readonly seats = new OrgPeopleCdpSeatsService();
  private readonly training = new OrgLensTrainingService();
  private readonly projects = new CdpPeopleProjectsService();

  // GET /api/orgs/{CDP id}/lens/people/all[?range][&projectScope][&commitScope][&metric][&teamMembers][&orgScope]: the stored roster; `live` reads the same.
  public async getAllEmployees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_all';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const range = parsePeopleTimeRange(getStringQueryParam(req, 'range'), 'range', operation) ?? ORG_LENS_DEFAULT_TIME_RANGE;
      const filters = parseOrgCommitFilters(req, operation);
      const teamMembers = parseOrgTeamMembers(req, operation);
      const orgScope = parseOrgScope(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: range, project_scope: filters.projectScope });
      const result = await loaded(req, operation, async () => {
        const [roster, eventAttendeesTotal] = await Promise.all([
          this.people.getAllEmployees(cdpId, range, filters, teamMembers, orgScope),
          readEventAttendeesTotal(req, operation, this.eventAttendees, cdpId, range, filters.projectScope),
        ]);
        return withEventAttendeesTotal(roster, eventAttendeesTotal);
      });
      send(req, res, operation, startTime, result, (response) => ({ row_count: response.rows.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/former: former employees and people with code but no employment record.
  public async getFormerEmployees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_former';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const range = parsePeopleTimeRange(getStringQueryParam(req, 'range'), 'range', operation) ?? ORG_LENS_DEFAULT_TIME_RANGE;
      const filters = parseOrgCommitFilters(req, operation);
      const teamMembers = parseOrgTeamMembers(req, operation);
      const orgScope = parseOrgScope(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: range, project_scope: filters.projectScope });
      const result = await loaded(req, operation, () => this.people.getFormerEmployees(cdpId, range, filters, teamMembers, orgScope));
      send(req, res, operation, startTime, result, (response) => ({ row_count: response.rows.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/{personKey}/detail: seats, code, events and courses of one person.
  public async getEmployeeDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_detail';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const personKey = req.params['personKey'];
      assertPersonKey(personKey, operation);
      const range = parsePeopleTimeRange(getStringQueryParam(req, 'range'), 'range', operation) ?? ORG_PERSON_MAINTAINER_ROLES_DEFAULT_RANGE;
      const codeFilters = parseOptionalOrgCommitFilters(req, operation);
      const teamMembers = codeFilters ? parseOrgTeamMembers(req, operation) : 'include';
      const orgScope = codeFilters ? parseOrgScope(req, operation) : 'all';
      const startTime = logger.startOperation(req, operation, { person_key: personKey });
      const detail = await loaded(req, operation, () => this.people.getEmployeeDetail(req, cdpId, personKey, range, codeFilters, teamMembers, orgScope));
      const result = detail.ok ? await this.projects.gateDetail(req, cdpId, detail.value) : detail;
      send(req, res, operation, startTime, result, (response) => ({ person_key: personKey, code_rows: response.code.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/board-members
  public async getBoardMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_board_members';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const startTime = logger.startOperation(req, operation);
      const result = await loaded(req, operation, () => this.seats.getBoardMembers(cdpId));
      send(req, res, operation, startTime, result, (response) => ({ assignment_count: response.assignments.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/committee-members
  public async getCommitteeMembers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_committee_members';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const startTime = logger.startOperation(req, operation);
      const result = await loaded(req, operation, () => this.seats.getCommitteeMembers(cdpId));
      send(req, res, operation, startTime, result, (response) => ({ assignment_count: response.assignments.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/contributors?timeRange[&projectScope][&commitScope][&metric][&employment][&teamMembers][&orgScope][&maintainers]
  public async getContributors(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_contributors';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const timeRange = parsePeopleTimeRange(getStringQueryParam(req, 'timeRange'), 'timeRange', operation) ?? ORG_LENS_DEFAULT_TIME_RANGE;
      const filters = parseOrgCommitFilters(req, operation);
      const employment = parseContributorsEmployment(getStringQueryParam(req, 'employment'), operation);
      const teamMembers = parseOrgTeamMembers(req, operation);
      const orgScope = parseOrgScope(req, operation);
      const maintainers = parseContributorsMaintainers(getStringQueryParam(req, 'maintainers'), operation);
      const startTime = logger.startOperation(req, operation, { time_range: timeRange, project_scope: filters.projectScope });
      const contributors = await loaded(req, operation, () =>
        this.contributors.getContributors(cdpId, timeRange, filters, employment, teamMembers, orgScope, maintainers)
      );
      const result = contributors.ok ? await this.projects.gateContributors(req, cdpId, contributors.value, filters) : contributors;
      send(req, res, operation, startTime, result, (response) => ({ contributor_count: response.contributors.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/event-attendees?range&participation
  public async getEventAttendees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_event_attendees';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const { range, participation } = parseOrgEventsFilters(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: range, participation });
      const result = await loaded(req, operation, () => this.eventAttendees.getEventAttendees(cdpId, { range, participation }));
      send(req, res, operation, startTime, result, (response) => ({ detail_count: response.details.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/people/trainees[?range]
  public async getTrainees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_trainees';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const range = parsePeopleTimeRange(getStringQueryParam(req, 'range'), 'range', operation) ?? ORG_LENS_DEFAULT_TIME_RANGE;
      const startTime = logger.startOperation(req, operation, { time_range: range });
      const result = await loaded(req, operation, () => this.trainees.getCdpTrainees(cdpId, range));
      send(req, res, operation, startTime, result, (response) => ({
        trainee_count: response.trainees.length,
        outside_learner_count: response.outsideLearners.length,
      }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/training/stats?view=people[&range][&filters]: the Trainees tab's cards.
  public async getTrainingStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_training_stats';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const query = orgTrainingStatsQuery(parseOrgTrainingViewStateQuery(req, operation));
      const startTime = logger.startOperation(req, operation, { time_range: query.range });
      const result = await loaded(req, operation, () => this.training.getCdpTrainingStats(cdpId, query));
      send(req, res, operation, startTime, result, () => ({}));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/training/filter-options?range: the Trainees tab's dropdowns.
  public async getTrainingFilterOptions(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_people_training_filter_options';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const { range } = parseOrgTrainingViewStateQuery(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: range });
      const result = await loaded(req, operation, () => this.training.getCdpFilterOptions(cdpId, range));
      send(req, res, operation, startTime, result, () => ({}));
    } catch (error) {
      next(error);
    }
  }
}

/** Runs one CDP People read; any failure, a CDP table not built yet included, is 503 `SECTION_COULD_NOT_LOAD`. */
async function loaded<T>(req: Request, operation: string, read: () => Promise<T>): Promise<CdpCompanyServiceResult<T>> {
  try {
    return { ok: true, outcome: 'ok', value: await read() };
  } catch (error) {
    logger.warning(req, operation, 'CDP People read failed', { err: error, missing_table: isMissingObjectError(error) });
    return { ok: false, status: 503, code: CDP_COMPANY_ERROR_CODES.SECTION_COULD_NOT_LOAD, outcome: 'could_not_load' };
  }
}

function send<T>(
  req: Request,
  res: Response,
  operation: string,
  startTime: number,
  result: CdpCompanyServiceResult<T>,
  metadata: (value: T) => Record<string, unknown>
): void {
  logger.success(req, operation, startTime, { outcome: result.outcome, ...(result.ok ? metadata(result.value) : {}) });
  res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY] = result.outcome;
  if (result.ok) {
    res.json(result.value);
    return;
  }
  res.status(result.status).json({ code: result.code } satisfies CdpCompanyErrorBody);
}
