// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MENTORSHIP_ACTIVITY_HISTORY_PAGE_SIZE,
  MENTORSHIP_ACTIVITY_HISTORY_PATH,
  MENTORSHIP_ACTIVITY_LOG_FLAG,
  MENTORSHIP_ACTIVITY_MAX_PAGES,
  MENTORSHIP_ACTIVITY_OPERATION,
} from '@lfx-one/shared/constants';
import {
  MentorshipActivityQuery,
  MentorshipActivityResponse,
  MentorshipHistoryEvent,
  MentorshipHistoryPage,
  MentorshipProgramActivity,
} from '@lfx-one/shared/interfaces';
import { findMentorshipActivityActionFilter, toMentorshipProgramActivity } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { AccessCheckService } from './access-check.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * The program Activity tab (lfx-mentorship#503): Mentorship's audit history for one program, read from query-service
 * with the user's token. Query-service hides every entry the caller may not audit, so a mentor (who reaches the admin
 * page through `manager`) would see an empty list; the tab is therefore gated here on `mentorship_program#auditor`.
 */
export class MentorshipActivityService {
  public constructor(
    private readonly microserviceProxy: MicroserviceProxyService = new MicroserviceProxyService(),
    private readonly accessCheckService: AccessCheckService = new AccessCheckService(),
    private readonly flags: LaunchDarklyServerService = LaunchDarklyServerService.getInstance()
  ) {}

  /**
   * Whether the viewer sees the Activity tab: the flag is on and they hold `mentorship_program#auditor`. A failed access
   * check reads as false, which hides the tab; the activity route itself reports the failure.
   */
  public async canView(req: Request, programId: string): Promise<boolean> {
    if (!(await this.flags.isFlagEnabled(req, MENTORSHIP_ACTIVITY_LOG_FLAG, false))) return false;
    try {
      return await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'mentorship_program', id: programId, access: 'auditor' });
    } catch (error) {
      logger.warning(req, 'get_mentorship_program_activity_access', 'Access-check lookup failed; hiding the Activity tab', { programId, err: error });
      return false;
    }
  }

  /**
   * The program's activity, newest first. Narrows the query-service read by the filters it supports (object type,
   * upstream action, date), follows `page_token` to the end, then keeps the rows whose label matches the action filter:
   * several labels share one upstream action. 404 while the flag is off, 403 without `auditor`, 503 when that cannot be
   * checked; upstream errors pass through as they are.
   */
  public async getProgramActivity(req: Request, programId: string, query: MentorshipActivityQuery): Promise<MentorshipActivityResponse> {
    if (!(await this.flags.isFlagEnabled(req, MENTORSHIP_ACTIVITY_LOG_FLAG, false))) {
      throw new ResourceNotFoundError('Program activity', programId, {
        operation: MENTORSHIP_ACTIVITY_OPERATION,
        service: 'mentorship_activity_service',
        path: req.path,
      });
    }
    await this.assertAuditor(req, programId);

    const filter = query.action ? findMentorshipActivityActionFilter(query.action) : undefined;
    const upstreamQuery: Record<string, unknown> = { parent: `mentorship_program:${programId}`, page_size: MENTORSHIP_ACTIVITY_HISTORY_PAGE_SIZE };
    if (filter) {
      upstreamQuery['type'] = filter.objectType;
      upstreamQuery['filters_or'] = filter.actions.map((action) => `action:${action}`);
    }
    if (query.from || query.to) {
      upstreamQuery['date_field'] = 'occurred_at';
      if (query.from) upstreamQuery['date_from'] = query.from;
      if (query.to) upstreamQuery['date_to'] = query.to;
    }

    const { events, truncated } = await this.readAllPages(req, programId, upstreamQuery);
    const rows = events
      .map(toMentorshipProgramActivity)
      .filter((row): row is MentorshipProgramActivity => row !== null && (!filter || row.label === filter.label))
      .reverse();

    logger.debug(req, MENTORSHIP_ACTIVITY_OPERATION, 'Program activity built', {
      programId,
      event_count: events.length,
      row_count: rows.length,
      action: query.action,
    });
    return truncated ? { data: rows, truncated } : { data: rows };
  }

  /**
   * Every history entry for the query, oldest first, as query-service returns them; `truncated` when the page limit
   * stopped the read, which leaves out the newest entries.
   */
  private async readAllPages(
    req: Request,
    programId: string,
    upstreamQuery: Record<string, unknown>
  ): Promise<{ events: MentorshipHistoryEvent[]; truncated?: true }> {
    const events: MentorshipHistoryEvent[] = [];
    let pageToken: string | undefined;
    let pages = 0;
    do {
      const page = await this.microserviceProxy.proxyRequest<MentorshipHistoryPage>(req, 'LFX_V2_SERVICE', MENTORSHIP_ACTIVITY_HISTORY_PATH, 'GET', {
        ...upstreamQuery,
        ...(pageToken ? { page_token: pageToken } : {}),
      });
      events.push(...(page.events ?? []));
      pageToken = page.page_token || undefined;
      pages++;
    } while (pageToken && pages < MENTORSHIP_ACTIVITY_MAX_PAGES);

    if (pageToken) {
      logger.warning(req, MENTORSHIP_ACTIVITY_OPERATION, 'Program history exceeds the page limit; showing the oldest part only', {
        programId,
        pages,
        event_count: events.length,
      });
      return { events, truncated: true };
    }
    return { events };
  }

  /**
   * 403 unless the viewer holds `mentorship_program#auditor`. Strict, so an access-check outage is a retriable 503 rather
   * than a denial, as in `assertCommitteeAccess`.
   */
  private async assertAuditor(req: Request, programId: string): Promise<void> {
    let hasAccess: boolean;
    try {
      hasAccess = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'mentorship_program', id: programId, access: 'auditor' });
    } catch (error) {
      logger.warning(req, MENTORSHIP_ACTIVITY_OPERATION, 'Access-check lookup failed; cannot verify program auditor access', { programId, err: error });
      throw new MicroserviceError("Couldn't verify your access to this program's activity right now. Please try again.", 503, 'ACCESS_CHECK_UNAVAILABLE', {
        operation: MENTORSHIP_ACTIVITY_OPERATION,
        service: 'LFX_V2_SERVICE',
        path: '/access-check',
        originalError: error instanceof Error ? error : undefined,
      });
    }
    if (!hasAccess) {
      throw new MicroserviceError("You do not have access to this program's activity.", 403, 'FORBIDDEN', {
        operation: MENTORSHIP_ACTIVITY_OPERATION,
        service: 'LFX_V2_SERVICE',
        path: '/access-check',
      });
    }
  }
}
