// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_COMPANY_CODE_MAX_NAME_LENGTH,
  EVENT_SERVICE_REGISTRATION_SERVICE,
  EVENT_COMPANY_CODES_OPERATION,
  SHARE_KIT_SLUG_PATTERN,
} from '@lfx-one/shared/constants';
import type {
  EventCompanyCodeEvent,
  EventCompanyCodeIssued,
  EventCompanyCodeList,
  EventCompanyCodeRequest,
  EventCompanyCodeRow,
  EventCompanyCodeStaffRow,
  EventServiceCompanyCode,
  EventServiceCompanyCodeCreateRequest,
  EventServiceCompanyCodeList,
  EventWorkspaceQuery,
  HealthMetricsEventsRevenueEvent,
} from '@lfx-one/shared/interfaces';
import { extractEventSlugFromUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import { eventServiceToday, toEventServiceSummary } from '@lfx-one/shared/utils/event-service-event.utils';
import type { Request } from 'express';

import { ResourceNotFoundError } from '../errors';
import { EventServiceEventsService } from './event-service-events.service';
import { EventUidResolver } from './event-uid-resolver.service';
import { HealthMetricsEventsService } from './health-metrics-events.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { SnowflakeService } from './snowflake.service';

/**
 * Company codes through lfx-v2-event-service (#7720). Every call carries the signed-in person's token; who may issue is
 * the event service's answer, so nothing here checks a role. A code is in the service's answers: only `create` passes
 * one on, and nothing here logs a body.
 */
export class EventCompanyCodesService {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly resolver: Pick<EventUidResolver, 'resolveDetailed' | 'servesEventUid'> = new EventUidResolver(),
    private readonly healthMetrics: Pick<HealthMetricsEventsService, 'getRevenue' | 'getFoundationEvent'> = new HealthMetricsEventsService(),
    private readonly warehouse: Pick<SnowflakeService, 'execute'> = SnowflakeService.getInstance(),
    private readonly events: Pick<EventServiceEventsService, 'details' | 'find'> = new EventServiceEventsService()
  ) {}

  public async list(req: Request, query: EventWorkspaceQuery): Promise<EventCompanyCodeList> {
    const event = await this.event(req, query);
    const answer = await this.proxy.proxyRequest<EventServiceCompanyCodeList>(req, EVENT_SERVICE_REGISTRATION_SERVICE, this.path(event), 'GET');
    const codes = (answer?.codes ?? []).map((code) => this.toStaffRow(code));
    const summary = event.unlisted ? event.summary : await this.events.details(req, event.eventUid);
    return { codes, ...(event.unlisted ? { unlisted: true as const } : {}), ...(summary ? { event: summary } : {}) };
  }

  public async create(req: Request, query: EventWorkspaceQuery, idempotencyKey: string, input: EventCompanyCodeRequest): Promise<EventCompanyCodeIssued> {
    // Strict: what is read here is stored on the code, and a retry under the same key must send the same body.
    const event = await this.event(req, query, true);
    // The listed path refuses a past event in `event`; an unlisted one by its details, or by its row when they have no dates.
    const lastDay = event.summary?.endDate ?? event.summary?.startDate;
    const over = lastDay ? lastDay < eventServiceToday(event.summary?.timezone) : event.rowPast;
    if (event.unlisted && over) {
      throw this.notFound(req, query.eventId, 'past event');
    }
    const body: EventServiceCompanyCodeCreateRequest = {
      company_uid: input.companyUid,
      company_name: input.companyName,
      event_slug: event.slug,
      event_name: event.name,
      method: input.method,
      value: input.value,
      capacity: input.capacity,
      expires_on: input.expiresOn,
    };
    const created = await this.proxy.proxyRequest<EventServiceCompanyCode>(req, EVENT_SERVICE_REGISTRATION_SERVICE, this.path(event), 'POST', undefined, body, {
      'Idempotency-Key': idempotencyKey,
    });
    return { companyName: created.company_name, code: created.code, row: this.toStaffRow(created) };
  }

  /** Raises a code's number of uses to `capacity` (#7832). The service's answer carries the code, which stays here. */
  public async addUses(req: Request, query: EventWorkspaceQuery, codeUid: string, idempotencyKey: string, capacity: number): Promise<EventCompanyCodeStaffRow> {
    const event = await this.event(req, query);
    const path = `${this.path(event)}/${encodeURIComponent(codeUid)}/capacity`;
    const raised = await this.proxy.proxyRequest<EventServiceCompanyCode>(
      req,
      EVENT_SERVICE_REGISTRATION_SERVICE,
      path,
      'POST',
      undefined,
      { capacity },
      { 'Idempotency-Key': idempotencyKey }
    );
    return this.toStaffRow(raised);
  }

  /** Moves a code's last day to `expiresOn` (#7866), an expired code's included. */
  public async extendExpiry(
    req: Request,
    query: EventWorkspaceQuery,
    codeUid: string,
    idempotencyKey: string,
    expiresOn: string
  ): Promise<EventCompanyCodeStaffRow> {
    const event = await this.event(req, query);
    const path = `${this.path(event)}/${encodeURIComponent(codeUid)}/expiry`;
    const extended = await this.proxy.proxyRequest<EventServiceCompanyCode>(
      req,
      EVENT_SERVICE_REGISTRATION_SERVICE,
      path,
      'POST',
      undefined,
      { expires_on: expiresOn },
      { 'Idempotency-Key': idempotencyKey }
    );
    return this.toStaffRow(extended);
  }

  /** Built field by field: the service's list carries every code, and none may reach the browser. */
  private toRow(code: EventServiceCompanyCode): EventCompanyCodeRow {
    return {
      uid: code.uid,
      companyName: code.company_name,
      method: code.method,
      value: code.value,
      currency: code.currency,
      capacity: code.capacity,
      used: code.used,
      expiresOn: code.expires_on,
    };
  }

  /** The workspace's row also says who issued the code; the company's rows never do. */
  private toStaffRow(code: EventServiceCompanyCode): EventCompanyCodeStaffRow {
    const issuedBy = code.issued_by?.name || code.issued_by?.username;
    return {
      ...this.toRow(code),
      ...(issuedBy ? { issuedBy } : {}),
      ...(code.company_uid ? { companyUid: code.company_uid } : {}),
      ...(code.adds_uses ? { addsUses: true } : {}),
      ...(code.extends_expiry ? { extendsExpiry: true } : {}),
    };
  }

  private path(event: EventCompanyCodeEvent): string {
    return `/events/${encodeURIComponent(event.eventUid)}/company-codes`;
  }

  /**
   * The server's own record of the event: the path foundation's (the check the workspace makes), still
   * ahead, with a page slug. Event pages reuse a slug from one year to the next, so a past event is refused, and so is a
   * slug that another event still ahead also has, or that the event service resolves to another event. The service also
   * issues codes for events native registration does not serve, so whether it has any is the codes call's answer. An
   * event that is not the foundation's in the warehouse is the exception, see {@link unlistedEvent}.
   */
  private async event(req: Request, query: EventWorkspaceQuery, strict = false): Promise<EventCompanyCodeEvent> {
    const { eventId } = query;
    const event = await this.foundationEvent(req, query);
    if (!event) {
      return this.unlistedEvent(req, query, strict);
    }
    if (event.isPastEvent) {
      throw this.notFound(req, eventId, 'past event');
    }
    const { rows } = await this.warehouse.execute<{ EVENT_URL: string | null }>(
      'SELECT EVENT_URL FROM ANALYTICS.SILVER_DIM.EVENTS WHERE EVENT_ID = ? LIMIT 1',
      [eventId]
    );
    const slug = extractEventSlugFromUrl(rows[0]?.EVENT_URL);
    if (!slug) {
      throw this.notFound(req, eventId, 'no page slug');
    }
    if (await this.sharesSlug(slug, eventId)) {
      throw this.notFound(req, eventId, 'page slug shared with another event still ahead');
    }
    const resolution = await this.resolver.resolveDetailed(req, slug);
    // The service keys events by LFX event ID. A slug alias can still name an earlier edition, whose codes these are not.
    if (resolution.kind === 'found' && resolution.value.eventUid !== eventId) {
      throw this.notFound(req, eventId, 'page slug resolves to another event');
    }
    // The company's register link is built from the stored slug. One nothing resolves (a reused one included) cannot open
    // this event, so the ID is stored: the register route takes an ID too (#7822).
    return { eventUid: eventId, slug: resolution.kind === 'none' ? eventId : slug, name: event.eventName.slice(0, EVENT_COMPANY_CODE_MAX_NAME_LENGTH) };
  }

  /**
   * The path foundation's event: Health Metrics' record, else its row in the events table (#7809). As in the workspace, a
   * failed Health Metrics read is thrown only when the events table has no row either.
   */
  private async foundationEvent(req: Request, query: EventWorkspaceQuery): Promise<HealthMetricsEventsRevenueEvent | null> {
    let revenueError: unknown;

    try {
      const revenue = await this.healthMetrics.getRevenue(req, { foundationSlug: query.foundationSlug });
      const listed = revenue.events.find((candidate) => candidate.eventId === query.eventId);
      if (listed) return listed;
    } catch (error) {
      revenueError = error;
      logger.warning(req, EVENT_COMPANY_CODES_OPERATION, 'The revenue read failed; trying the events table', { event_id: query.eventId, err: error });
    }

    const row = await this.healthMetrics.getFoundationEvent(req, query);
    if (!row && revenueError) throw revenueError;
    return row;
  }

  /**
   * An event the event service is configured for and the warehouse has no row for (#7791). With a row, under another
   * project or status, it is the foundation's only when the event service lists it for the path foundation, as in the
   * workspace. An ID that is another event's page slug stays a 404: the service can be keyed by a
   * slug too, which would skip every check the listed path makes. A code is stored with the event's first key that the
   * register page can open and no other event still ahead has as its page slug, and with the name in its details; the ID
   * stands in for whatever the service does not give. With neither a row nor a listing there is no foundation to check:
   * who may see or issue is the service's answer.
   */
  private async unlistedEvent(req: Request, { foundationSlug, eventId }: EventWorkspaceQuery, strict: boolean): Promise<EventCompanyCodeEvent> {
    const { rows } = await this.warehouse.execute<{ EVENT_ID: string; EVENT_IS_PAST?: boolean | null }>(
      `
      SELECT EVENT_ID, EVENT_IS_PAST
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_ID = ?
        OR LOWER(REGEXP_SUBSTR(RTRIM(REGEXP_REPLACE(EVENT_URL, '[?#].*$', ''), '/'), '[^/]+$')) = LOWER(?)
    `,
      [eventId, eventId]
    );
    if (rows.some((row) => row.EVENT_ID !== eventId)) {
      throw this.notFound(req, eventId, "another event's page slug");
    }
    const hasRow = rows.length > 0;
    if (!hasRow && !(await this.resolver.servesEventUid(req, eventId))) {
      throw this.notFound(req, eventId, 'not in the warehouse or the event service');
    }
    const listed = await this.events.find(req, foundationSlug, eventId, strict);
    if (hasRow && !listed) {
      throw this.notFound(req, eventId, 'not in the foundation');
    }
    const details = toEventServiceSummary(listed?.details) ?? (await this.events.details(req, eventId, strict));
    const slug = (await this.linkableKey(listed?.keys ?? [], eventId)) ?? eventId;
    const name = (details?.name ?? slug).slice(0, EVENT_COMPANY_CODE_MAX_NAME_LENGTH);
    return { eventUid: eventId, slug, name, unlisted: true, rowPast: !!rows[0]?.EVENT_IS_PAST, summary: { ...details, name } };
  }

  /** The first key the register page can open that no other event still ahead has as its page slug. */
  private async linkableKey(keys: string[], eventId: string): Promise<string | undefined> {
    for (const key of keys.filter((candidate) => SHARE_KIT_SLUG_PATTERN.test(candidate))) {
      if (!(await this.sharesSlug(key, eventId))) return key;
    }
    return undefined;
  }

  /** The event service knows one event per slug, so a second edition still ahead could be given this one's codes. */
  private async sharesSlug(slug: string, eventId: string): Promise<boolean> {
    const { rows } = await this.warehouse.execute<{ EVENT_ID: string; EVENT_URL: string | null }>(
      `
      SELECT EVENT_ID, EVENT_URL
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_STATUS IN ('Planned', 'Pending', 'Completed', 'Active')
        AND RTRIM(REGEXP_REPLACE(LOWER(EVENT_URL), '[?#].*$', ''), '/') LIKE ?
        AND COALESCE(EVENT_END_DATE, EVENT_START_DATE) >= CURRENT_DATE
    `,
      [`%/${slug}`]
    );
    return rows.some((row) => row.EVENT_ID !== eventId && extractEventSlugFromUrl(row.EVENT_URL) === slug);
  }

  private notFound(req: Request, eventId: string, reason: string): ResourceNotFoundError {
    logger.debug(req, EVENT_COMPANY_CODES_OPERATION, 'No company codes for this event', { event_id: eventId, reason });
    return new ResourceNotFoundError('Company codes', eventId, { operation: EVENT_COMPANY_CODES_OPERATION, service: EVENT_COMPANY_CODES_OPERATION });
  }
}
