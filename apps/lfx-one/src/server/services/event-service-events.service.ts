// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_SERVICE_EVENTS_OPERATION,
  EVENT_SERVICE_EVENTS_PATH,
  EVENT_SERVICE_REGISTRATION_SERVICE,
  EVENT_WORKSPACE_EVENT_ID_PATTERN,
  FOUNDATION_EVENTS_LISTED_STATUSES,
} from '@lfx-one/shared/constants';
import type {
  EventServiceEventDetails,
  EventServiceEventList,
  EventServiceEventSummary,
  EventServiceListedEvent,
  FoundationEvent,
  ServedEventFilters,
} from '@lfx-one/shared/interfaces';
import { formatCalendarDateRange } from '@lfx-one/shared/utils/calendar-date.utils';
import { extractEventSlugFromUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import { eventServiceToday, toEventServiceSummary } from '@lfx-one/shared/utils/event-service-event.utils';
import type { Request } from 'express';

import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';
import { SnowflakeService } from './snowflake.service';

/**
 * What the event service itself says about events (#7626), with the signed-in person's token. Every read is an extra to a
 * page built from the warehouse, so none throws: a failure is logged and reads as nothing.
 */
export class EventServiceEventsService {
  public constructor(
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService(),
    private readonly projects: Pick<ProjectService, 'getProjectIdBySlug'> = new ProjectService(),
    private readonly warehouse: Pick<SnowflakeService, 'execute'> = SnowflakeService.getInstance()
  ) {}

  /**
   * The event's details from its settings, which any signed-in person may read. `strict` throws on a failed read, for a
   * caller that stores the answer and must not mistake an outage for an event without one.
   */
  public async details(req: Request, eventUid: string, strict = false): Promise<EventServiceEventSummary | undefined> {
    try {
      const path = `${EVENT_SERVICE_EVENTS_PATH}/${encodeURIComponent(eventUid)}/settings`;
      const answer = await this.proxy.proxyRequest<{ details?: EventServiceEventDetails }>(req, EVENT_SERVICE_REGISTRATION_SERVICE, path, 'GET');
      return toEventServiceSummary(answer?.details);
    } catch (error) {
      this.warn(req, 'The event details could not be read', error);
      if (strict) throw error;
      return undefined;
    }
  }

  /** The foundation's own record of one event: its first key is the page slug the settings do not carry. */
  public async find(req: Request, foundationSlug: string, eventUid: string, strict = false): Promise<EventServiceListedEvent | undefined> {
    try {
      return (await this.list(req, foundationSlug, strict)).find((event) => event.event_uid === eventUid);
    } catch (error) {
      this.warn(req, "The foundation's event service events could not be read", error);
      if (strict) throw error;
      return undefined;
    }
  }

  /**
   * Foundation events list rows for the events the warehouse list does not show. A warehouse row wins, matched by event ID
   * (only a row this list shows, #7809) and then by page slug; a page slug is reused from one year to the next, so an earlier edition's row does not count. A
   * failed read adds no rows.
   */
  public async foundationRows(req: Request, foundationSlug: string, filters: ServedEventFilters): Promise<FoundationEvent[]> {
    try {
      const events = await this.list(req, foundationSlug);
      if (events.length === 0) return [];
      const search = filters.searchQuery?.toLowerCase();
      const rows = (await this.notInWarehouse(events, filters.projectNames))
        .map((event) => {
          const summary = toEventServiceSummary(event.details);
          const lastDay = summary?.endDate ?? summary?.startDate;
          return {
            startDate: summary?.startDate ?? '',
            row: {
              id: event.event_uid,
              name: summary?.name ?? event.keys?.[0] ?? event.event_uid,
              category: null,
              url: '',
              registrationUrl: null,
              date: summary?.startDate ? formatCalendarDateRange(summary.startDate, summary.endDate ?? null) : '',
              location: summary?.location ?? '',
              status: null,
              // Undated events are listed as upcoming.
              isPast: !!lastDay && lastDay < eventServiceToday(summary?.timezone),
              attendees: null,
              hasWorkspace: false,
              servedOnly: true as const,
            },
          };
        })
        .filter(({ row }) => filters.isPast === undefined || row.isPast === filters.isPast)
        .filter(({ row }) => !search || row.name.toLowerCase().includes(search));
      const direction = filters.sortOrder === 'DESC' ? -1 : 1;
      const sortValue = ({ startDate, row }: (typeof rows)[number]) => {
        if (filters.sortField === 'EVENT_NAME') return row.name;
        return filters.sortField === 'EVENT_CITY' ? row.location : startDate;
      };
      return rows.sort((a, b) => direction * sortValue(a).localeCompare(sortValue(b))).map(({ row }) => row);
    } catch (error) {
      this.warn(req, 'Event service events could not be added to the list', error);
      return [];
    }
  }

  private async list(req: Request, foundationSlug: string, strict = false): Promise<EventServiceListedEvent[]> {
    const project = await this.projects.getProjectIdBySlug(req, foundationSlug, { unavailableAsMissing: !strict });
    if (!project.exists) return [];
    const answer = await this.proxy.proxyRequest<EventServiceEventList>(req, EVENT_SERVICE_REGISTRATION_SERVICE, EVENT_SERVICE_EVENTS_PATH, 'GET', {
      project_uid: project.uid,
    });
    return (answer?.events ?? []).filter((event) => EVENT_WORKSPACE_EVENT_ID_PATTERN.test(event.event_uid));
  }

  private async notInWarehouse(events: EventServiceListedEvent[], projectNames: string[]): Promise<EventServiceListedEvent[]> {
    const ids = events.map((event) => event.event_uid);
    const slugs = events.flatMap((event) => [event.event_uid, ...(event.keys ?? [])]).map((slug) => slug.toLowerCase());
    const marks = (values: string[]) => values.map(() => '?').join(', ');
    const { rows } = await this.warehouse.execute<{
      EVENT_ID: string;
      EVENT_URL: string | null;
      LAST_DAY: string | null;
      PROJECT_NAME: string | null;
      EVENT_STATUS: string | null;
    }>(
      `
      SELECT EVENT_ID, EVENT_URL, TO_VARCHAR(COALESCE(EVENT_END_DATE, EVENT_START_DATE), 'YYYY-MM-DD') AS LAST_DAY, PROJECT_NAME, EVENT_STATUS
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_ID IN (${marks(ids)})
        OR LOWER(REGEXP_SUBSTR(RTRIM(REGEXP_REPLACE(EVENT_URL, '[?#].*$', ''), '/'), '[^/]+$')) IN (${marks(slugs)})
    `,
      [...ids, ...slugs]
    );
    const shown = rows.filter((row) => projectNames.includes(row.PROJECT_NAME ?? '') && FOUNDATION_EVENTS_LISTED_STATUSES.includes(row.EVENT_STATUS ?? ''));
    const listedIds = new Set(shown.map((row) => row.EVENT_ID));
    const today = new Date().toISOString().slice(0, 10);
    return events.filter((event) => {
      if (listedIds.has(event.event_uid)) return false;
      // A row that ended before this event starts is an earlier edition; without a start date, only a row still ahead counts.
      const from = toEventServiceSummary(event.details)?.startDate ?? today;
      const keys = [event.event_uid, ...(event.keys ?? [])].map((key) => key.toLowerCase());
      // The event's own row is judged by ID above; here only another event's row can stand for it.
      return !rows.some(
        (row) =>
          row.EVENT_ID !== event.event_uid &&
          keys.includes(extractEventSlugFromUrl(row.EVENT_URL)?.toLowerCase() ?? '') &&
          (!row.LAST_DAY || row.LAST_DAY >= from)
      );
    });
  }

  /** The status only: an upstream error is not logged whole. */
  private warn(req: Request, message: string, error: unknown): void {
    const status = (error as { statusCode?: unknown } | null)?.statusCode;
    logger.warning(req, EVENT_SERVICE_EVENTS_OPERATION, message, { status: typeof status === 'number' ? status : null });
  }
}
