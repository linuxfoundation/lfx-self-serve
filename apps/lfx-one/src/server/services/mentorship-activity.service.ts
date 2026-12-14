// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  MENTORSHIP_ACTIVITY_EMAIL_INVITATION_NAME,
  MENTORSHIP_ACTIVITY_HISTORY_PAGE_SIZE,
  MENTORSHIP_ACTIVITY_HISTORY_PATH,
  MENTORSHIP_ACTIVITY_LOG_FLAG,
  MENTORSHIP_ACTIVITY_MAX_PAGES,
  MENTORSHIP_ACTIVITY_NAME_CACHE_MAX_ENTRIES,
  MENTORSHIP_ACTIVITY_NAME_CACHE_TTL_MS,
  MENTORSHIP_ACTIVITY_NAME_LOOKUP_BATCH_SIZE,
  MENTORSHIP_ACTIVITY_NAME_LOOKUP_BUDGET_MS,
  MENTORSHIP_ACTIVITY_OPERATION,
  NATS_CONFIG,
} from '@lfx-one/shared/constants';
import { NatsSubjects } from '@lfx-one/shared/enums';
import {
  MentorshipActivityQuery,
  MentorshipActivityResponse,
  MentorshipHistoryEvent,
  MentorshipHistoryPage,
  MentorshipProgramActivity,
  UserMetadataUpdateResponse,
} from '@lfx-one/shared/interfaces';
import { findMentorshipActivityActionFilter, toMentorshipProgramActivity } from '@lfx-one/shared/utils';
import { Request } from 'express';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { BatchDeadlineExceededError, settleInBatches } from '../helpers/settle-in-batches.helper';
import { AccessCheckService } from './access-check.service';
import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { NatsService } from './nats.service';

/**
 * The program Activity tab (lfx-mentorship#503): Mentorship's audit history for one program, read from query-service
 * with the user's token. Query-service hides every entry the caller may not audit, so a mentor (who reaches the admin
 * page through `manager`) would see an empty list; the tab is therefore gated here on `mentorship_program#auditor`.
 */
export class MentorshipActivityService {
  /**
   * Member display names by LF username, shared across requests so reopening the tab or changing a filter looks nobody
   * up twice within the TTL. The lookup in flight is cached, so concurrent loads share one request. A miss (no such
   * user) is cached as null; a failed lookup is dropped, so it is retried. Bounded: expired entries go first, then the
   * oldest, before a new one is added.
   */
  private static readonly nameCache = new Map<string, { name: Promise<string | null>; expiresAt: number }>();

  public constructor(
    private readonly microserviceProxy: MicroserviceProxyService = new MicroserviceProxyService(),
    private readonly accessCheckService: AccessCheckService = new AccessCheckService(),
    private readonly flags: LaunchDarklyServerService = LaunchDarklyServerService.getInstance(),
    private readonly natsService: NatsService = new NatsService()
  ) {}

  /** Test hook: empties the process-wide name cache between specs. */
  public static clearNameCacheForTests(): void {
    MentorshipActivityService.nameCache.clear();
  }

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
    await this.nameMembers(req, rows);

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
   * Replaces each member row's LF username with the member's display name, looked up in batches within a time budget
   * (contracts/activity-tab.md, mapping rule 5). Best effort: a failed or late lookup keeps the username, and an email
   * invitation (no username) is never looked up. Actor names need no lookup: query-service returns them.
   */
  private async nameMembers(req: Request, rows: MentorshipProgramActivity[]): Promise<void> {
    const memberRows = rows.filter((row) => (row.subject === 'mentor' || row.subject === 'program-admin') && row.objectName !== null);
    const usernames = [...new Set(memberRows.map((row) => row.objectName as string))].filter(
      (username) => username !== MENTORSHIP_ACTIVITY_EMAIL_INVITATION_NAME
    );
    if (usernames.length === 0) return;

    const results = await settleInBatches(usernames, MENTORSHIP_ACTIVITY_NAME_LOOKUP_BATCH_SIZE, (username) => this.lookUpName(username), {
      deadlineAt: Date.now() + MENTORSHIP_ACTIVITY_NAME_LOOKUP_BUDGET_MS,
    });
    const names = new Map<string, string>();
    let failed = 0;
    let skipped = 0;
    let firstError: unknown;
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        if (result.value) names.set(usernames[index], result.value);
      } else if (result.reason instanceof BatchDeadlineExceededError) {
        skipped++;
      } else {
        failed++;
        firstError ??= result.reason;
      }
    });
    if (failed > 0 || skipped > 0) {
      // Counts and the first error only: usernames stay out of the logs.
      logger.warning(req, MENTORSHIP_ACTIVITY_OPERATION, 'Some member names could not be looked up; showing their LF usernames', {
        failed,
        skipped_by_budget: skipped,
        err: firstError,
      });
    }

    for (const row of memberRows) {
      const name = row.objectName ? names.get(row.objectName) : undefined;
      if (name) row.objectName = name;
    }
  }

  /** One member's display name, cached with the lookup in flight; see {@link nameCache}. */
  private lookUpName(username: string): Promise<string | null> {
    const now = Date.now();
    const cache = MentorshipActivityService.nameCache;
    const cached = cache.get(username);
    if (cached && cached.expiresAt > now) return cached.name;

    for (const [key, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(key);
    }
    cache.delete(username);
    if (cache.size >= MENTORSHIP_ACTIVITY_NAME_CACHE_MAX_ENTRIES) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
    const entry = {
      name: this.readName(username).catch((error: unknown) => {
        // A failure is not remembered: the next request retries it.
        if (cache.get(username) === entry) cache.delete(username);
        throw error;
      }),
      expiresAt: now + MENTORSHIP_ACTIVITY_NAME_CACHE_TTL_MS,
    };
    cache.set(username, entry);
    return entry.name;
  }

  /**
   * One `user_metadata.read`: given and family name, else the profile name. Null only for a confirmed miss: auth-service
   * answers every failure with `success: false`, and only its own "user not found" or the provider's "The user does not
   * exist." (an Auth0 404 on the by-ID read) means the user is unknown. Any other unsuccessful reply is thrown, so it is
   * logged, not cached, and retried on the next request.
   */
  private async readName(username: string): Promise<string | null> {
    const codec = this.natsService.getCodec();
    const response = await this.natsService.request(NatsSubjects.USER_METADATA_READ, codec.encode(username), { timeout: NATS_CONFIG.REQUEST_TIMEOUT });
    const body = JSON.parse(codec.decode(response.data)) as UserMetadataUpdateResponse | null;
    if (body?.success === false) {
      if (/not found|does not exist/i.test(body.error ?? '')) return null;
      // The upstream text stays out of the error: it may name the user.
      throw new Error('User metadata lookup failed');
    }
    const profile = body?.data;
    const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
    const given = text(profile?.given_name);
    const family = text(profile?.family_name);
    return (given && family ? `${given} ${family}` : text(profile?.name) || given || family) || null;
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
