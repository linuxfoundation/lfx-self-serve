// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SHARE_KIT_SLUG_PATTERN } from '@lfx-one/shared/constants';
import { extractEventSlugFromUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import type { Request } from 'express';

import { EventServiceEventsService } from './event-service-events.service';
import { EventUidResolver } from './event-uid-resolver.service';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

/**
 * The page slug of an LFX event ID (#7822), for `/events/<id>/register` links. The event service has no lookup from an ID
 * to its keys, so the slug comes from the event's warehouse page, else from its project's event service list. A slug is
 * used only when it resolves back to that event. Best effort: with none, the register page is served under the ID.
 */
export class EventPageSlugService {
  public constructor(
    private readonly warehouse: Pick<SnowflakeService, 'execute'> = SnowflakeService.getInstance(),
    private readonly events: Pick<EventServiceEventsService, 'find'> = new EventServiceEventsService(),
    private readonly resolver: Pick<EventUidResolver, 'resolveDetailed'> = new EventUidResolver()
  ) {}

  public async forEventId(req: Request, eventId: string): Promise<string | undefined> {
    try {
      const { rows } = await this.warehouse.execute<{ EVENT_URL: string | null; PROJECT_ID: string | null }>(
        'SELECT EVENT_URL, PROJECT_ID FROM ANALYTICS.SILVER_DIM.EVENTS WHERE EVENT_ID = ? LIMIT 1',
        [eventId]
      );
      const pageSlug = extractEventSlugFromUrl(rows[0]?.EVENT_URL);
      if (pageSlug && (await this.names(req, pageSlug, eventId))) return pageSlug;
      return await this.configuredSlug(req, rows[0]?.PROJECT_ID, eventId);
    } catch (error) {
      logger.warning(req, 'event_page_slug', 'No page slug for the event ID', { event_id: eventId, err: error });
      return undefined;
    }
  }

  private async configuredSlug(req: Request, projectId: string | null | undefined, eventId: string): Promise<string | undefined> {
    if (!projectId) return undefined;
    // `SILVER_DIM.EVENTS` has no project slug column; the registrations of the same project do.
    const { rows } = await this.warehouse.execute<{ PROJECT_SLUG: string | null }>(
      'SELECT PROJECT_SLUG FROM ANALYTICS.PLATINUM_LFX_ONE.EVENT_REGISTRATIONS WHERE PROJECT_ID = ? AND PROJECT_SLUG IS NOT NULL LIMIT 1',
      [projectId]
    );
    const foundationSlug = rows[0]?.PROJECT_SLUG?.toLowerCase();
    if (!foundationSlug) return undefined;
    const listed = await this.events.find(req, foundationSlug, eventId);
    for (const key of listed?.keys ?? []) {
      if (await this.names(req, key, eventId)) return key;
    }
    return undefined;
  }

  private async names(req: Request, slug: string, eventId: string): Promise<boolean> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) return false;
    const resolution = await this.resolver.resolveDetailed(req, slug);
    return resolution.kind === 'found' && resolution.value.eventUid === eventId;
  }
}
