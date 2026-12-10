// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_REGISTRATION_CONFIG_FLAG,
  SHARE_KIT_SLUG_PATTERN,
  WALLET_PASS_EVENT_UID_CACHE_TTL_MS,
  WALLET_PASS_EVENT_UID_PATTERN,
} from '@lfx-one/shared/constants';
import { canonicalEventPageIdentity, extractEventSlugFromUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import { Request } from 'express';

import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

/** The event service's key for an event, and the foundation slug when LFX's event data names one. */
export interface ResolvedEventUid {
  eventUid: string;
  foundation?: string;
}

const OPERATION = 'resolve_event_uid';

/**
 * The one place that turns an event slug into the event service's `event_uid` (an opaque key that must equal the key of the event's entry in
 * the event service config). Nothing else builds it. Real events: the immutable `EVENT_ID` of `ANALYTICS.SILVER_DIM.EVENTS`, never the slug.
 * Events that are not in that table (the dev test event): `lfxEventId` on the event's `event-registration-config` entry.
 *
 * `resolve` returns null when the slug names no event or more than one, and throws when the warehouse cannot be read, so a caller can tell
 * "no such event" from "could not look".
 */
export class EventUidResolver {
  private readonly cache = new Map<string, { expires: number; value: ResolvedEventUid }>();

  public constructor(
    private readonly flags: Pick<LaunchDarklyServerService, 'getJsonFlag'> = LaunchDarklyServerService.getInstance(),
    private readonly warehouse: Pick<SnowflakeService, 'execute'> = SnowflakeService.getInstance(),
    private readonly now: () => number = Date.now
  ) {}

  public async resolve(req: Request | undefined, slug: string): Promise<ResolvedEventUid | null> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      return null;
    }
    const cached = this.cache.get(slug);
    if (cached && cached.expires > this.now()) {
      return cached.value;
    }

    const resolved = (await this.fromWarehouse(req, slug)) ?? (await this.fromConfig(req, slug));
    if (resolved) {
      this.cache.set(slug, { expires: this.now() + WALLET_PASS_EVENT_UID_CACHE_TTL_MS, value: resolved });
    }
    return resolved;
  }

  /** Same slug rule as the Register deep link: the last path segment of EVENT_URL. Two different pages sharing a slug is ambiguous, so none. */
  private async fromWarehouse(req: Request | undefined, slug: string): Promise<ResolvedEventUid | null> {
    // The slug holds only [a-z0-9-], so LIKE wildcards cannot occur in it.
    const sql = `
      SELECT EVENT_ID, EVENT_URL, PROJECT_SLUG
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_STATUS IN ('Planned', 'Pending', 'Completed', 'Active')
        AND RTRIM(REGEXP_REPLACE(LOWER(EVENT_URL), '[?#].*$', ''), '/') LIKE ?
      ORDER BY EVENT_START_DATE DESC
    `;
    let rows: { EVENT_ID: string | null; EVENT_URL: string | null; PROJECT_SLUG: string | null }[];
    try {
      rows = (await this.warehouse.execute<{ EVENT_ID: string | null; EVENT_URL: string | null; PROJECT_SLUG: string | null }>(sql, [`%/${slug}`])).rows;
    } catch (error) {
      logger.warning(req, OPERATION, 'Warehouse lookup failed', { err: error });
      throw error;
    }

    const matches = rows.filter((row) => extractEventSlugFromUrl(row.EVENT_URL) === slug);
    if (matches.length === 0) {
      return null;
    }
    const pages = new Set(matches.map((row) => canonicalEventPageIdentity(row.EVENT_URL)));
    const ids = new Set(matches.map((row) => row.EVENT_ID).filter((id): id is string => typeof id === 'string' && WALLET_PASS_EVENT_UID_PATTERN.test(id)));
    if (pages.size !== 1 || ids.size !== 1) {
      logger.warning(req, OPERATION, 'Slug does not name exactly one event in the warehouse; no event_uid', { page_count: pages.size, id_count: ids.size });
      return null;
    }
    const foundation = matches.find((row) => row.PROJECT_SLUG)?.PROJECT_SLUG?.toLowerCase();
    return { eventUid: [...ids][0], ...(foundation && SHARE_KIT_SLUG_PATTERN.test(foundation) ? { foundation } : {}) };
  }

  /** Same entry lookup registration setup uses: the flag key is the slug, or the entry names its `slug`. */
  private async fromConfig(req: Request | undefined, slug: string): Promise<ResolvedEventUid | null> {
    const config = await this.flags.getJsonFlag<unknown>(req as Request, EVENT_REGISTRATION_CONFIG_FLAG, {});
    if (typeof config !== 'object' || config === null || Array.isArray(config)) {
      return null;
    }
    const entries = config as Record<string, unknown>;
    const raw = Object.hasOwn(entries, slug) ? entries[slug] : Object.values(entries).find((entry) => (entry as { slug?: unknown } | null)?.slug === slug);
    const id = (raw as { lfxEventId?: unknown } | null | undefined)?.lfxEventId;
    return typeof id === 'string' && WALLET_PASS_EVENT_UID_PATTERN.test(id) ? { eventUid: id } : null;
  }
}
