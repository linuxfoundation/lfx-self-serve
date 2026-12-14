// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  SHARE_KIT_SLUG_PATTERN,
  WALLET_PASS_EVENT_UID_CACHE_MAX_ENTRIES,
  WALLET_PASS_EVENT_UID_CACHE_TTL_MS,
  WALLET_PASS_EVENT_UID_RESOLVE_OPERATION,
  WALLET_PASS_EVENT_UID_PATTERN,
} from '@lfx-one/shared/constants';
import { ResolvedEventUid, WarehouseEventUidAnswer } from '@lfx-one/shared/interfaces';
import { canonicalEventPageIdentity, extractEventSlugFromUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import { Request } from 'express';

import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

/**
 * The one place that turns an event slug into the event service's `event_uid` (an opaque key that must equal the key of the event's entry in
 * the event service config). Nothing else builds it. Real events: the immutable `EVENT_ID` of `ANALYTICS.SILVER_DIM.EVENTS`, never the slug.
 * INTERIM until the event service resolves an event by its Cvent event id or code: lfx-v2-event-service has no resolve endpoint today (its API is
 * keyed by `event_uid` only, and its own config maps the LFX event id to the Cvent event id), so the warehouse is the only place a slug can be
 * turned into an id. Nothing else may add a source here (not LaunchDarkly, not a map). LaunchDarkly never supplies it: it decides who sees a feature, not which events exist. An event with no warehouse row has no `event_uid`.
 *
 * `resolve` returns null when the slug names no event or names more than one event in the warehouse, and throws when the warehouse cannot be read,
 * so a caller can tell "no such event" from "could not look".
 */
export class EventUidResolver {
  /** Warehouse answers only (a hit, a miss or an ambiguity): they say nothing about the person. */
  private readonly cache = new Map<string, { expires: number; value: WarehouseEventUidAnswer }>();

  public constructor(
    private readonly warehouse: Pick<SnowflakeService, 'execute'> = SnowflakeService.getInstance(),
    private readonly now: () => number = Date.now
  ) {}

  public async resolve(req: Request | undefined, slug: string): Promise<ResolvedEventUid | null> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      return null;
    }
    let answer: WarehouseEventUidAnswer;
    const cached = this.cache.get(slug);
    if (cached && cached.expires > this.now()) {
      answer = cached.value;
    } else {
      answer = await this.fromWarehouse(req, slug);
      this.remember(slug, answer);
    }
    return answer.kind === 'found' ? answer.value : null;
  }

  /** Drops expired entries on every write, then the oldest while at the cap, so the map cannot grow with the number of distinct slugs asked about. */
  private remember(slug: string, value: WarehouseEventUidAnswer): void {
    const now = this.now();
    for (const [existing, entry] of this.cache) {
      if (entry.expires <= now) {
        this.cache.delete(existing);
      }
    }
    this.cache.delete(slug);
    while (this.cache.size >= WALLET_PASS_EVENT_UID_CACHE_MAX_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      this.cache.delete(oldest);
    }
    this.cache.set(slug, { expires: now + WALLET_PASS_EVENT_UID_CACHE_TTL_MS, value });
  }

  /** Same slug rule as the Register deep link: the last path segment of EVENT_URL. Two different pages sharing a slug is ambiguous, so none. */
  private async fromWarehouse(req: Request | undefined, slug: string): Promise<WarehouseEventUidAnswer> {
    // The slug holds only [a-z0-9-], so LIKE wildcards cannot occur in it.
    const sql = `
      SELECT EVENT_ID, EVENT_URL
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_STATUS IN ('Planned', 'Pending', 'Completed', 'Active')
        AND RTRIM(REGEXP_REPLACE(LOWER(EVENT_URL), '[?#].*$', ''), '/') LIKE ?
      ORDER BY EVENT_START_DATE DESC
    `;
    let rows: { EVENT_ID: string | null; EVENT_URL: string | null }[];
    try {
      rows = (await this.warehouse.execute<{ EVENT_ID: string | null; EVENT_URL: string | null }>(sql, [`%/${slug}`])).rows;
    } catch (error) {
      logger.warning(req, WALLET_PASS_EVENT_UID_RESOLVE_OPERATION, 'Warehouse lookup failed', { err: error });
      throw error;
    }

    const matches = rows.filter((row) => extractEventSlugFromUrl(row.EVENT_URL) === slug);
    if (matches.length === 0) {
      return { kind: 'none' };
    }
    const pages = new Set(matches.map((row) => canonicalEventPageIdentity(row.EVENT_URL)));
    const ids = new Set(matches.map((row) => row.EVENT_ID).filter((id): id is string => typeof id === 'string' && WALLET_PASS_EVENT_UID_PATTERN.test(id)));
    if (pages.size !== 1 || ids.size !== 1) {
      logger.warning(req, WALLET_PASS_EVENT_UID_RESOLVE_OPERATION, 'Slug does not name exactly one event in the warehouse; no event_uid', {
        page_count: pages.size,
        id_count: ids.size,
      });
      return { kind: 'ambiguous' };
    }
    // ANALYTICS.SILVER_DIM.EVENTS has no project slug column (PROJECT_SLUG made this query fail and the page say "unavailable"), so no foundation here.
    return { kind: 'found', value: { eventUid: [...ids][0] } };
  }
}
