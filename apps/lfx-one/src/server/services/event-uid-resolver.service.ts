// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_REGISTRATION_CONFIG_FLAG,
  SHARE_KIT_SLUG_PATTERN,
  WALLET_PASS_EVENT_UID_CACHE_MAX_ENTRIES,
  WALLET_PASS_EVENT_UID_CACHE_TTL_MS,
  WALLET_PASS_EVENT_UID_RESOLVE_OPERATION,
  WALLET_PASS_EVENT_UID_PATTERN,
} from '@lfx-one/shared/constants';
import { ResolvedEventUid, WarehouseEventUidAnswer } from '@lfx-one/shared/interfaces';
import { canonicalEventPageIdentity, extractEventSlugFromUrl } from '@lfx-one/shared/utils/event-registration-link.utils';
import { Request } from 'express';

import { LaunchDarklyServerService } from './launchdarkly-server.service';
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';

/**
 * The one place that turns an event slug into the event service's `event_uid` (an opaque key that must equal the key of the event's entry in
 * the event service config). Nothing else builds it. Real events: the immutable `EVENT_ID` of `ANALYTICS.SILVER_DIM.EVENTS`, never the slug.
 * Events that are not in that table (the dev test event): `lfxEventId` on the event's `event-registration-config` entry.
 *
 * `resolve` returns null when the slug names no event (and the config has none) or names more than one event in the warehouse (the config is then
 * not consulted), and throws when the warehouse cannot be read, so a caller can tell
 * "no such event" from "could not look".
 */
export class EventUidResolver {
  /** Warehouse answers only (a hit or a miss): they say nothing about the person. The config fallback is read per request, because the flag is targeted per user. */
  private readonly cache = new Map<string, { expires: number; value: WarehouseEventUidAnswer }>();

  public constructor(
    private readonly flags: Pick<LaunchDarklyServerService, 'getJsonFlag'> = LaunchDarklyServerService.getInstance(),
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
    if (answer.kind === 'found') {
      return answer.value;
    }
    return answer.kind === 'none' ? this.fromConfig(req, slug) : null;
  }

  /** Sweeps expired entries, then evicts oldest-first at the cap, so slugs taken from the URL cannot grow the cache for the life of the process. */
  private remember(slug: string, value: WarehouseEventUidAnswer): void {
    const now = this.now();
    for (const [existing, entry] of this.cache) {
      if (entry.expires <= now) {
        this.cache.delete(existing);
      }
    }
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
    const foundation = matches.find((row) => row.PROJECT_SLUG)?.PROJECT_SLUG?.toLowerCase();
    return { kind: 'found', value: { eventUid: [...ids][0], ...(foundation && SHARE_KIT_SLUG_PATTERN.test(foundation) ? { foundation } : {}) } };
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
