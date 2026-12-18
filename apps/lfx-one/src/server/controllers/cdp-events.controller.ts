// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES, ORG_EVENTS_COMPANY_QUERY_PARAM } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';

import { ServiceValidationError } from '../errors';
import { loadedCdpRead, sendCdpRead } from '../helpers/cdp-read.helper';
import { parseOrgEventsFilters, parseOrgEventsListOptions } from '../helpers/org-events-filters.helper';
import { getStringQueryParam } from '../helpers/validation.helper';
import { cdpOverviewCompanyOf } from '../middleware/require-cdp-overview.middleware';
import { logger } from '../services/logger.service';
import { OrgLensEventsService } from '../services/org-lens-events.service';

/**
 * The Company Lens Events page of a CDP company (lfx-self-serve#6613): the CDP branch of `/api/orgs/:accountId/lens/events*`.
 * It runs behind the CDP key resolver, so the caller is LF staff outside a "view as" session and the company a listed CDP
 * company, and answers each account read's response shape from CDP_EVENTS and CDP_EVENT_PARTICIPATION. The attendee and
 * speaker drawers name people without a title. Submitted talks and sponsorship are not measured: the rows carry `null`
 * and the matching status filters are refused, as is the roll-up company filter. A failed read, a CDP table not built yet
 * included, answers 503 `SECTION_COULD_NOT_LOAD`, never an empty list.
 */
export class CdpEventsController {
  private readonly events = new OrgLensEventsService('cdp');

  // GET /api/orgs/{CDP id}/lens/events/summary[?range&foundation&eventScope&participation]
  public async getSummary(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_events_summary';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      refuseRollUpCompany(req, operation);
      const filters = parseOrgEventsFilters(req, operation);
      const startTime = logger.startOperation(req, operation, { time_range: filters.range, event_scope: filters.scope });
      const result = await loadedCdpRead(req, operation, () => this.events.getOrgEventsSummary(req, cdpId, filters));
      sendCdpRead(req, res, operation, startTime, result, (summary) => ({ past_events: summary.pastEvents, upcoming_events: summary.upcomingEvents }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/events/foundations[?eventScope]
  public async getFoundations(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_event_foundations';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      refuseRollUpCompany(req, operation);
      const { scope } = parseOrgEventsFilters(req, operation);
      const startTime = logger.startOperation(req, operation, { event_scope: scope });
      const result = await loadedCdpRead(req, operation, () => this.events.getOrgEventFoundations(req, cdpId, { scope }));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ result_count: response.data.length }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/events?isPast&searchQuery&status&pageSize&offset&sortField&sortOrder + filters
  public async getEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_events';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      refuseRollUpCompany(req, operation);
      const options = parseOrgEventsListOptions(req, operation);
      if (options.status && ORG_EVENTS_CDP_UNMEASURED_STATUS_VALUES.has(options.status)) {
        throw ServiceValidationError.forField('status', 'This status is not measured for this company', { operation });
      }
      const startTime = logger.startOperation(req, operation, { is_past: options.isPast, status: options.status, time_range: options.range });
      const result = await loadedCdpRead(req, operation, () => this.events.getOrgEvents(req, cdpId, options));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ result_count: response.data.length, total: response.total }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/events/{eventId}/attendees?participation[&searchQuery]
  public async getAttendees(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_event_attendees';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const eventId = requiredEventId(req, operation);
      refuseRollUpCompany(req, operation);
      const { participation } = parseOrgEventsFilters(req, operation);
      const searchQuery = getStringQueryParam(req, 'searchQuery');
      const startTime = logger.startOperation(req, operation, { event_id: eventId, participation });
      const result = await loadedCdpRead(req, operation, () => this.events.getEventAttendees(req, cdpId, eventId, { participation, searchQuery }));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ event_id: eventId, count: response.total }));
    } catch (error) {
      next(error);
    }
  }

  // GET /api/orgs/{CDP id}/lens/events/{eventId}/speakers[?searchQuery]
  public async getSpeakers(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_cdp_event_speakers';
    try {
      const cdpId = cdpOverviewCompanyOf(res).cdpId;
      const eventId = requiredEventId(req, operation);
      refuseRollUpCompany(req, operation);
      const searchQuery = getStringQueryParam(req, 'searchQuery');
      const startTime = logger.startOperation(req, operation, { event_id: eventId });
      const result = await loadedCdpRead(req, operation, () => this.events.getEventSpeakers(req, cdpId, eventId, searchQuery));
      sendCdpRead(req, res, operation, startTime, result, (response) => ({ event_id: eventId, accepted: response.acceptedCount }));
    } catch (error) {
      next(error);
    }
  }
}

/** A CDP company is one organization, never a roll-up: a Company filter names nothing it can narrow to. */
function refuseRollUpCompany(req: Request, operation: string): void {
  if (req.query[ORG_EVENTS_COMPANY_QUERY_PARAM] !== undefined) {
    throw ServiceValidationError.forField(ORG_EVENTS_COMPANY_QUERY_PARAM, 'This company is not a roll-up', { operation });
  }
}

function requiredEventId(req: Request, operation: string): string {
  const eventId = req.params['eventId'];
  if (!eventId) {
    throw ServiceValidationError.forField('eventId', 'eventId path parameter is required', { operation });
  }
  return eventId;
}
