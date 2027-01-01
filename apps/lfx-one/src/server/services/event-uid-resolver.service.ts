// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  EVENT_SERVICE_LINK_CODE_PATTERN,
  EVENT_SERVICE_REGISTRATION_SERVICE,
  EVENT_SERVICE_RESOLVE_PATH,
  PUBLIC_EVENT_SLUG_MAX_LENGTH,
  PUBLIC_EVENT_SLUG_PATTERN,
  SHARE_KIT_SLUG_PATTERN,
  WALLET_PASS_EVENT_UID_CACHE_MAX_ENTRIES,
  WALLET_PASS_EVENT_UID_CACHE_TTL_MS,
  WALLET_PASS_EVENT_UID_RESOLVE_OPERATION,
  WALLET_PASS_EVENT_UID_PATTERN,
} from '@lfx-one/shared/constants';
import {
  EventIdLookup,
  EventServiceResolveAnswer,
  EventUidCacheEntry,
  EventUidResolution,
  ResolvedEventUid,
  WarehouseEventUidAnswer,
  WarehouseEventRow,
} from '@lfx-one/shared/interfaces';
import {
  canonicalEventPageIdentity,
  extractEventSlugFromUrl,
  extractLinkCodeFromUrl,
  toSafeHttpsUrl,
} from '@lfx-one/shared/utils/event-registration-link.utils';
import { Request } from 'express';

import { MicroserviceError } from '../errors';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { SnowflakeService } from './snowflake.service';

/**
 * The one place that turns an event slug into the event service's `event_uid` (an opaque key that must equal the key of the event's entry in
 * the event service config). Nothing else builds it.
 *
 * Order (epic #6524, #7151): lfx-v2-event-service `GET /events/resolve` by slug; when the service has no such key (`not_found`) and the warehouse
 * row's register.linuxfoundation.org/d/<code> link carries a code, by `link_code`; otherwise the immutable `EVENT_ID` of
 * `ANALYTICS.SILVER_DIM.EVENTS`, never the slug. The warehouse stays the fallback for an event the service does not answer for (503, an outage,
 * a request it rejects). `not_served` carries the event's Cvent registration page for the fallback page. Nothing else may add a source here (not
 * LaunchDarkly, not a map): LaunchDarkly decides who sees a feature, not which events exist. An event with no answer from either has no `event_uid`.
 *
 * `resolve` returns null when no source names the event (or the warehouse names more than one), and throws when the warehouse had to be read and
 * could not be, so a caller can tell "no such event" from "could not look". A failed service call never throws: it falls back.
 */
export class EventUidResolver {
  /** Warehouse answers only (a hit, a miss or an ambiguity): they say nothing about the person. */
  private readonly cache = new Map<string, EventUidCacheEntry<WarehouseEventUidAnswer>>();
  /**
   * Event service answers per `slug:<slug>` / `link_code:<code>`. Never an outage, a rejected request or a malformed answer. Shared across callers
   * on purpose: it assumes `/events/resolve` answers identically for every authenticated caller (the contract says it says nothing about the caller).
   */
  private readonly serviceCache = new Map<string, EventUidCacheEntry<EventServiceResolveAnswer>>();

  public constructor(
    private readonly warehouse: Pick<SnowflakeService, 'execute'> = SnowflakeService.getInstance(),
    private readonly now: () => number = Date.now,
    private readonly proxy: Pick<MicroserviceProxyService, 'proxyRequest'> = new MicroserviceProxyService()
  ) {}

  public async resolve(req: Request | undefined, slug: string): Promise<ResolvedEventUid | null> {
    const resolution = await this.resolveDetailed(req, slug);
    return resolution.kind === 'found' ? resolution.value : null;
  }

  /** Same lookup as `resolve`, keeping the event service's `not_served` answer (and its Cvent registration page) for the fallback page. */
  public async resolveDetailed(req: Request | undefined, slug: string): Promise<EventUidResolution> {
    const asId = req ? await this.lookUpEventId(req, slug) : 'not_id';
    if (asId === 'served') {
      return { kind: 'found', value: { eventUid: slug } };
    }
    if (asId === 'unknown') {
      return this.resolveUnchecked(req, slug);
    }
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      // The warehouse knows page slugs only, so any other key is the event service's to answer.
      const byKey = req ? await this.fromServedKey(req, slug) : null;
      return byKey ? { kind: 'found', value: { eventUid: byKey } } : { kind: 'none' };
    }
    const bySlug = req ? await this.fromService(req, 'slug', slug) : null;
    if (bySlug?.kind === 'found') {
      return { kind: 'found', value: { eventUid: bySlug.eventUid } };
    }
    if (bySlug?.kind === 'not_served') {
      return this.notServed(bySlug);
    }

    const answer = await this.warehouseAnswer(req, slug);
    // The service does not know this slug: the warehouse row's registration link may still name an event it serves.
    if (bySlug?.kind === 'not_found' && req && answer.linkCode) {
      const byLinkCode = await this.fromService(req, 'link_code', answer.linkCode);
      if (byLinkCode?.kind === 'found') {
        return { kind: 'found', value: { eventUid: byLinkCode.eventUid } };
      }
      if (byLinkCode?.kind === 'not_served') {
        return this.notServed(byLinkCode);
      }
    }
    return answer.kind === 'found' ? { kind: 'found', value: answer.value } : { kind: 'none' };
  }

  /**
   * The event service's answer alone, for list decisions (#7288): slug first, then `linkCode` (taken by the caller from the event's own registration
   * link) only when the service has no such slug. Never reads the warehouse and never returns an id the service did not give, so a caller that needs
   * "the service serves this event" cannot be fooled by the warehouse fallback in `resolveDetailed`. Null means no usable answer (400, 503, outage,
   * malformed): fail closed, never remembered.
   */
  public async resolveFromService(req: Request, slug: string, linkCode?: string | null): Promise<EventServiceResolveAnswer | null> {
    if (!SHARE_KIT_SLUG_PATTERN.test(slug)) {
      return null;
    }
    const bySlug = await this.fromService(req, 'slug', slug);
    if (bySlug?.kind !== 'not_found' || !linkCode) {
      return bySlug;
    }
    return (await this.fromService(req, 'link_code', linkCode)) ?? bySlug;
  }

  /**
   * Whether the event service serves this very LFX event ID, for an event the warehouse does not list (#7791). The ID is
   * asked as a configured key, and an alias that resolves to another event does not count. An ID holds capitals, so the
   * slug pattern is not applied. No warehouse fallback; an outage reads as false.
   */
  public async servesEventUid(req: Request, eventUid: string): Promise<boolean> {
    const answer = await this.fromService(req, 'slug', eventUid);
    return answer?.kind === 'found' && answer.eventUid === eventUid;
  }

  /**
   * Whether `value` is an LFX event ID the event service serves, so it can stand where a page slug does (#7822). Its case
   * is part of it. A value written like a slug is left to the slug path, which asks the service for it anyway.
   */
  public async lookUpEventId(req: Request, value: string): Promise<EventIdLookup> {
    if (SHARE_KIT_SLUG_PATTERN.test(value) || !WALLET_PASS_EVENT_UID_PATTERN.test(value)) {
      return 'not_id';
    }
    const answer = await this.fromService(req, 'slug', value);
    if (!answer) {
      return 'unknown';
    }
    return answer.kind === 'found' && answer.eventUid === value ? 'served' : 'not_id';
  }

  /**
   * Whether the event service serves `value` as written although it is not a page slug: a configured key with capitals or
   * `_`, which the public event page accepts (#8001). Its case is part of it. An outage reads as false.
   */
  public async isServedKey(req: Request, value: string): Promise<boolean> {
    return !SHARE_KIT_SLUG_PATTERN.test(value) && (await this.fromServedKey(req, value)) !== null;
  }

  /** The event a key in the public page's alphabet is served as, or null. */
  private async fromServedKey(req: Request, key: string): Promise<string | null> {
    if (key.length > PUBLIC_EVENT_SLUG_MAX_LENGTH || !PUBLIC_EVENT_SLUG_PATTERN.test(key)) {
      return null;
    }
    const answer = await this.fromService(req, 'slug', key);
    return answer?.kind === 'found' ? answer.eventUid : null;
  }

  /**
   * The ID could not be checked. The value may still be a page slug written with capitals, so that is tried; failing that
   * this throws, as for any lookup that could not be made, so the page says to try again rather than "not available".
   */
  private async resolveUnchecked(req: Request | undefined, value: string): Promise<EventUidResolution> {
    const asSlug = value.toLowerCase();
    const resolution: EventUidResolution = SHARE_KIT_SLUG_PATTERN.test(asSlug) ? await this.resolveDetailed(req, asSlug) : { kind: 'none' };
    if (resolution.kind === 'none') {
      throw new MicroserviceError('The event could not be checked', 503, 'SERVICE_UNAVAILABLE', {
        operation: WALLET_PASS_EVENT_UID_RESOLVE_OPERATION,
        service: EVENT_SERVICE_REGISTRATION_SERVICE,
      });
    }
    return resolution;
  }

  private notServed(answer: Extract<EventServiceResolveAnswer, { kind: 'not_served' }>): EventUidResolution {
    return {
      kind: 'not_served',
      ...(answer.cventEventId ? { cventEventId: answer.cventEventId } : {}),
      ...(answer.registrationUrl ? { registrationUrl: answer.registrationUrl } : {}),
    };
  }

  private async warehouseAnswer(req: Request | undefined, slug: string): Promise<WarehouseEventUidAnswer> {
    const cached = this.cache.get(slug);
    if (cached && cached.expires > this.now()) {
      return cached.value;
    }
    const answer = await this.fromWarehouse(req, slug);
    this.remember(this.cache, slug, answer);
    return answer;
  }

  /**
   * One `GET /events/resolve` call. Null means "no usable answer": a 400 (a bug on our side, logged), a 503 or any other failure (the warehouse
   * answers instead), or an answer without a usable `event_uid`. Those are never cached.
   */
  private async fromService(req: Request, key: 'slug' | 'link_code', value: string): Promise<EventServiceResolveAnswer | null> {
    if (key === 'link_code' && !EVENT_SERVICE_LINK_CODE_PATTERN.test(value)) {
      return null;
    }
    const cacheKey = `${key}:${value}`;
    const cached = this.serviceCache.get(cacheKey);
    if (cached && cached.expires > this.now()) {
      return cached.value;
    }

    let answer: EventServiceResolveAnswer;
    try {
      const body = await this.proxy.proxyRequest<{ event_uid?: unknown }>(req, EVENT_SERVICE_REGISTRATION_SERVICE, EVENT_SERVICE_RESOLVE_PATH, 'GET', {
        [key]: value,
      });
      // The service's own keys are any non-blank string (its config accepts `summit.2027` or a long key), so the warehouse id pattern does not apply
      // here; every downstream call encodes the key into its path.
      if (typeof body?.event_uid !== 'string' || body.event_uid.trim() === '') {
        logger.warning(req, WALLET_PASS_EVENT_UID_RESOLVE_OPERATION, 'Event service resolve answered without a usable event_uid; falling back', { key });
        return null;
      }
      answer = { kind: 'found', eventUid: body.event_uid };
    } catch (error) {
      const status = (error as { statusCode?: unknown } | null)?.statusCode;
      if (status !== 404) {
        // 400 is a bug on our side; 503 is the service unable to read Cvent yet; anything else (including no status: the network) is an outage.
        logger.warning(req, WALLET_PASS_EVENT_UID_RESOLVE_OPERATION, 'Event service resolve failed; falling back', {
          key,
          status: typeof status === 'number' ? status : null,
        });
        return null;
      }
      const errorBody = (error as { errorBody?: { code?: unknown; cvent_event_id?: unknown; registration_url?: unknown } }).errorBody;
      if (errorBody?.code !== 'not_served' && errorBody?.code !== 'not_found') {
        // A 404 whose body could not be read or has no known code is not an answer about the event: never remembered, so a retry can succeed.
        logger.warning(req, WALLET_PASS_EVENT_UID_RESOLVE_OPERATION, 'Event service resolve answered 404 without a known code; falling back', { key });
        return null;
      }
      if (errorBody.code === 'not_served') {
        const registrationUrl = typeof errorBody.registration_url === 'string' ? toSafeHttpsUrl(errorBody.registration_url)?.toString() : undefined;
        answer = {
          kind: 'not_served',
          ...(typeof errorBody.cvent_event_id === 'string' ? { cventEventId: errorBody.cvent_event_id } : {}),
          ...(registrationUrl ? { registrationUrl } : {}),
        };
      } else {
        answer = { kind: 'not_found' };
      }
    }
    this.remember(this.serviceCache, cacheKey, answer);
    return answer;
  }

  /** Drops expired entries on every write, then the oldest while at the cap, so a map cannot grow with the number of distinct keys asked about. */
  private remember<T>(map: Map<string, EventUidCacheEntry<T>>, key: string, value: T): void {
    const now = this.now();
    for (const [existing, entry] of map) {
      if (entry.expires <= now) {
        map.delete(existing);
      }
    }
    map.delete(key);
    while (map.size >= WALLET_PASS_EVENT_UID_CACHE_MAX_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) {
        break;
      }
      map.delete(oldest);
    }
    map.set(key, { expires: now + WALLET_PASS_EVENT_UID_CACHE_TTL_MS, value });
  }

  /** Same slug rule as the Register deep link: the last path segment of EVENT_URL. Two different pages sharing a slug is ambiguous, so none. */
  private async fromWarehouse(req: Request | undefined, slug: string): Promise<WarehouseEventUidAnswer> {
    // The slug holds only [a-z0-9-], so LIKE wildcards cannot occur in it.
    const sql = `
      SELECT EVENT_ID, EVENT_URL, EVENT_REGISTRATION_URL
      FROM ANALYTICS.SILVER_DIM.EVENTS
      WHERE EVENT_STATUS IN ('Planned', 'Pending', 'Completed', 'Active')
        AND RTRIM(REGEXP_REPLACE(LOWER(EVENT_URL), '[?#].*$', ''), '/') LIKE ?
      ORDER BY EVENT_START_DATE DESC
    `;
    let rows: WarehouseEventRow[];
    try {
      rows = (await this.warehouse.execute<WarehouseEventRow>(sql, [`%/${slug}`])).rows;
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
    // The `/d/<code>` link of the one page, for a `link_code` lookup; two different codes name nothing.
    const linkCodes = new Set(
      matches
        .flatMap((row) => [extractLinkCodeFromUrl(row.EVENT_REGISTRATION_URL), extractLinkCodeFromUrl(row.EVENT_URL)])
        .filter((code): code is string => !!code)
    );
    const linkCode = pages.size === 1 && linkCodes.size === 1 ? [...linkCodes][0] : undefined;
    if (pages.size !== 1 || ids.size !== 1) {
      logger.warning(req, WALLET_PASS_EVENT_UID_RESOLVE_OPERATION, 'Slug does not name exactly one event in the warehouse; no event_uid', {
        page_count: pages.size,
        id_count: ids.size,
      });
      return { kind: 'ambiguous', ...(linkCode ? { linkCode } : {}) };
    }
    // ANALYTICS.SILVER_DIM.EVENTS has no project slug column (PROJECT_SLUG made this query fail and the page say "unavailable"), so no foundation here.
    return { kind: 'found', value: { eventUid: [...ids][0] }, ...(linkCode ? { linkCode } : {}) };
  }
}
