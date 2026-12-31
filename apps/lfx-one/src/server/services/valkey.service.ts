// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_CACHE_NAMESPACE, VALKEY_CACHE } from '@lfx-one/shared/constants';
import { CacheCodec, CachePort, GetDelResult, LockAcquireResult } from '@lfx-one/shared/interfaces';
import { isFilterSafeIdentifier, isFilterSafeUsername } from '@lfx-one/shared/utils/org-selector.utils';
import { createHash, randomUUID } from 'crypto';
import Redis from 'ioredis';

import { isoDateReplacer } from '../helpers/date-format.helper';
import { addShutdownHook } from '../utils/shutdown';
import { logger } from './logger.service';

/** Cross-instance, TTL read-through cache backed by Valkey. Fail-soft, lazy-connect; disabled when VALKEY_URL is unset. */
export class ValkeyService implements CachePort {
  private static instance: ValkeyService | null = null;

  /** Compare-and-delete: only removes `KEYS[1]` when its current value still equals `ARGV[1]`. See `releaseLock`. */
  private static readonly lockReleaseScript = 'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';

  /** The only namespaces whose segment after the principal is a code-defined label rather than data — see `resolveSubResource`. */
  private static readonly subResourcedNamespaces: readonly string[] = [VALKEY_CACHE.ORG_LENS_SNOWFLAKE_NAMESPACE, VALKEY_CACHE.COMMITTEE_ENGAGEMENT_NAMESPACE];

  private readonly client: Redis | null = null;
  private shutdownHookRegistered = false;
  private connectingPromise: Promise<void> | null = null;

  private constructor() {
    const url = process.env['VALKEY_URL'];
    if (!url) {
      logger.info(undefined, 'valkey_init', 'VALKEY_URL not set — shared cache disabled (direct-fetch fallback)');
      return;
    }

    // Non-blocking: never delays startup/readiness or stalls a request. A rediss:// URL enables TLS
    // with full certificate verification — the configured host matches the managed cache's certificate.
    this.client = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: VALKEY_CACHE.CONNECT_TIMEOUT_MS,
    });

    // Connection-level errors must never crash the process; log and continue (cache stays best-effort).
    this.client.on('error', (err: Error) => {
      logger.warning(undefined, 'valkey_client_error', 'Valkey client error — cache operating in degraded (fail-soft) mode', { err });
    });

    this.registerShutdown();
    logger.info(undefined, 'valkey_init', 'Shared Valkey cache enabled');
  }

  /** Singleton accessor — all services share one connection. */
  public static getInstance(): ValkeyService {
    if (!ValkeyService.instance) {
      ValkeyService.instance = new ValkeyService();
    }
    return ValkeyService.instance;
  }

  /** Reset the singleton (primarily for tests). */
  public static resetInstance(): void {
    if (ValkeyService.instance) {
      void ValkeyService.instance.shutdown();
      ValkeyService.instance = null;
    }
  }

  public isEnabled(): boolean {
    return this.client !== null;
  }

  public async getJson<T>(key: string, accept?: (value: unknown) => boolean, timeoutMs: number = VALKEY_CACHE.OP_TIMEOUT_MS): Promise<T | null> {
    if (!this.client) return null;
    try {
      const raw = (await this.withTimeout(
        this.runWhenConnected(() => this.client!.get(key), timeoutMs),
        timeoutMs
      )) as string | null;
      return this.parseCachedJson<T>(raw, key, 'valkey_get', accept);
    } catch (err) {
      logger.warning(undefined, 'valkey_get', 'Cache read failed — falling back to source', { err, cache_key: ValkeyService.redactKey(key) });
      return null;
    }
  }

  /**
   * Atomic read-and-delete (`GETDEL`) — the single-use counterpart to `getJson`. A plain `getJson`
   * followed by `del` is two round trips: two concurrent callers can both `GET` the same key before
   * either `DEL` lands, so both see it as valid. `GETDEL` closes that window server-side. Requires
   * Redis/Valkey 6.2+ — guaranteed here since Valkey forks Redis 7.2 and `ioredis` (pinned ^5.11.1)
   * types `getdel` natively.
   *
   * Returns a discriminated `GetDelResult`, not a bare `T | null` like `getJson` — a caller enforcing
   * single-use/expiry semantics (`AuthStateService.consume`) needs to tell an ordinary `miss` (expired,
   * already consumed, never existed — must be rejected outright) apart from a `fault` (the read itself
   * errored or timed out — the record's true state is unknown, and a fail-soft caller may fall back to
   * a secondary store here). Collapsing both to `null`, as this used to, let a caller's fallback path
   * be reached by an ordinary miss and silently bypass the primary store's replay/expiry enforcement
   * (#1938 review).
   */
  public async getdelJson<T>(key: string, accept?: (value: unknown) => boolean, timeoutMs: number = VALKEY_CACHE.OP_TIMEOUT_MS): Promise<GetDelResult<T>> {
    if (!this.client) return { status: 'miss' };
    try {
      const raw = (await this.withTimeout(
        this.runWhenConnected(() => this.client!.getdel(key), timeoutMs),
        timeoutMs
      )) as string | null;
      const value = this.parseCachedJson<T>(raw, key, 'valkey_getdel', accept);
      return value === null ? { status: 'miss' } : { status: 'hit', value };
    } catch (err) {
      logger.warning(undefined, 'valkey_getdel', 'Cache read-delete failed', { err, cache_key: ValkeyService.redactKey(key) });
      return { status: 'fault' };
    }
  }

  /**
   * Writes a JSON-serialized value with a TTL. `timeoutMs` (default `VALKEY_CACHE.OP_TIMEOUT_MS`)
   * bounds the whole operation, including establishing the connection on a cold client. Fails soft:
   * a timeout, an oversized value, or any cache fault returns `false` rather than throwing.
   */
  public async setJson(key: string, value: unknown, ttlSeconds: number, timeoutMs: number = VALKEY_CACHE.OP_TIMEOUT_MS): Promise<boolean> {
    if (!this.client) return false;
    try {
      const serialized = JSON.stringify(value, isoDateReplacer);
      const writeSize = Buffer.byteLength(serialized, 'utf8');
      const maxBytes = ValkeyService.maxBytesFor(key);
      if (writeSize > maxBytes) {
        // Same enrichment as the read-path oversize warning: `cache_namespace` gives log queries a
        // typed field to group by (rather than substring-matching the redacted `cache_key`, which
        // works in the default deployment but breaks when `VALKEY_KEY_NAMESPACE` is `vN`-shaped),
        // `cache_subresource` names *which* cached item was too big (the redacted key hides it, so
        // attribution otherwise needs an APM trace), and `size_bytes` is the actually-new
        // attribution — the existing warning didn't distinguish a payload just over the 1 MB cap
        // from one 10× over it, and that gap is exactly what determines whether the fix is a
        // slimmer projection or a different caching strategy. `max_bytes` is the *resolved* cap
        // (see `maxBytesFor`), not the global default, so the log states the limit actually applied.
        logger.warning(undefined, 'valkey_set', 'Skipping cache write — value exceeds max size', {
          cache_key: ValkeyService.redactKey(key),
          cache_namespace: ValkeyService.extractNamespace(key),
          cache_subresource: ValkeyService.extractSubresource(key),
          size_bytes: writeSize,
          max_bytes: maxBytes,
        });
        return false;
      }
      await this.withTimeout(
        this.runWhenConnected(() => this.client!.set(key, serialized, 'EX', ttlSeconds), timeoutMs),
        timeoutMs
      );
      return true;
    } catch (err) {
      logger.warning(undefined, 'valkey_set', 'Cache write failed — continuing without caching', { err, cache_key: ValkeyService.redactKey(key) });
      return false;
    }
  }

  /** Best-effort invalidation. A null key (fail-closed) or disabled cache is a no-op; a fault just leaves the entry to age out via TTL and reports back via the `deleted` boolean rather than throwing. */
  public async del(key: string | null, timeoutMs: number = VALKEY_CACHE.OP_TIMEOUT_MS): Promise<boolean> {
    if (key === null || !this.client) return false;
    try {
      await this.withTimeout(
        this.runWhenConnected(() => this.client!.del(key), timeoutMs),
        timeoutMs
      );
      return true;
    } catch (err) {
      logger.warning(undefined, 'valkey_del', 'Cache delete failed — entry will age out via TTL', { err, cache_key: ValkeyService.redactKey(key) });
      return false;
    }
  }

  /**
   * Attempts to acquire a distributed, cross-instance lock via `SET key <token> PX <ttlMs> NX`.
   * Returns a discriminated `LockAcquireResult` rather than a bare token so a caller (e.g.
   * `withMeetingInviteLock`) can tell "someone else holds this lock" (`contended` — the request must fail)
   * apart from "the lock backend is unusable right now" (`unavailable` — fall back to an
   * in-process lock instead of either silently proceeding unguarded or blocking every request).
   */
  public async acquireLock(key: string, ttlMs: number, timeoutMs: number = VALKEY_CACHE.LOCK_OP_TIMEOUT_MS): Promise<LockAcquireResult> {
    if (!this.client) return { status: 'unavailable' };
    const token = randomUUID();
    try {
      const result = await this.withTimeout(
        this.runWhenConnected(() => this.client!.set(key, token, 'PX', ttlMs, 'NX'), timeoutMs),
        timeoutMs
      );
      return result === 'OK' ? { status: 'acquired', token } : { status: 'contended' };
    } catch (err) {
      logger.warning(undefined, 'valkey_lock_acquire', 'Lock acquire failed — treating as unavailable', { err, cache_key: ValkeyService.redactKey(key) });
      // A timeout doesn't mean the SET never landed — deliberately do NOT release here. An eager
      // release would delete a lock that did land, re-opening exactly the cross-replica race this
      // lock exists to close, for no benefit: the caller (`withMeetingInviteLock`) already retries a
      // release with this same token in its own `finally`, after `fn()` completes, by which point the
      // backend has had the longest possible window to recover. Hand the token back so that later
      // release is the only cleanup path; the lock's `PX` TTL is the backstop beyond that.
      return { status: 'unavailable', token };
    }
  }

  /**
   * Releases a lock previously acquired via `acquireLock`, but only if `token` still matches the
   * value stored under `key` — a compare-and-delete via a small Lua script (atomic on the server),
   * not a bare `DEL`. Without the token check, a lock that already expired (TTL) and was
   * re-acquired by a second caller would be deleted out from under that second caller by the
   * first caller's late release. Fail-soft: a release failure just leaves the entry to age out via
   * its own TTL, matching this class's other write paths.
   */
  public async releaseLock(key: string, token: string, timeoutMs: number = VALKEY_CACHE.LOCK_OP_TIMEOUT_MS): Promise<void> {
    if (!this.client) return;
    try {
      await this.withTimeout(
        this.runWhenConnected(() => this.client!.eval(ValkeyService.lockReleaseScript, 1, key, token), timeoutMs),
        timeoutMs
      );
    } catch (err) {
      logger.warning(undefined, 'valkey_lock_release', 'Lock release failed — entry will age out via TTL', { err, cache_key: ValkeyService.redactKey(key) });
    }
  }

  /**
   * Read-through cache. `accept` gates a value read back from the cache (older shapes are a miss);
   * `storable` gates whether a freshly fetched value is written, so a well-shaped "lookup failed"
   * result is served once but never persisted for the TTL.
   */
  public async withCache<T>(
    key: string | null,
    ttlSeconds: number,
    fetcher: () => Promise<T>,
    accept?: (value: unknown) => boolean,
    storable?: (value: T) => boolean
  ): Promise<T> {
    // Fail-closed (no principal-bound key) or disabled cache → direct fetch, no read/write.
    if (key === null || !this.client) {
      logger.debug(undefined, 'cache_bypass', 'Cache bypassed (no key or disabled) — fetching directly', {
        cache_key: key ? ValkeyService.redactKey(key) : undefined,
      });
      return fetcher();
    }

    const hit = await this.getJson<T>(key, accept);
    if (hit !== null) {
      logger.debug(undefined, 'cache_hit', 'Cache hit', { cache_key: ValkeyService.redactKey(key) });
      return hit;
    }

    logger.debug(undefined, 'cache_miss', 'Cache miss — fetching from source', { cache_key: ValkeyService.redactKey(key) });
    const result = await fetcher();
    if (storable && !storable(result)) {
      logger.debug(undefined, 'cache_skip_write', 'Result not eligible for caching — serving without storing', {
        cache_key: ValkeyService.redactKey(key),
      });
      return result;
    }
    await this.setJson(key, result, ttlSeconds);
    return result;
  }

  /**
   * Read-through cache for a value whose STORED form differs from the form the caller uses — the
   * Org Lens payloads (GH-1906), which are held column-oriented and deduplicated and rebuilt on
   * read.
   *
   * Deliberately asymmetric: a miss returns the freshly fetched value itself, never the result of
   * encoding and immediately decoding it. That keeps the codec cost on the path it buys something
   * on (a hit) rather than adding an avoidable pass over tens of thousands of rows to the path that
   * is already slow, and it means a test comparing a hit against the miss that populated it is
   * comparing two genuinely different computations instead of the same one twice.
   *
   * `storable` mirrors `withCache`'s: a value that is well-formed but incomplete — a Projects
   * response whose optional no-activity hydration failed, say — is served to this caller and then
   * not written, so one upstream blip can't pin a degraded page in the cache for the whole TTL.
   */
  public async withCompactCache<T, S>(
    key: string | null,
    ttlSeconds: number,
    fetcher: () => Promise<T>,
    codec: CacheCodec<T, S>,
    storable?: (value: T) => boolean
  ): Promise<T> {
    // Fail-closed (no principal-bound key) or disabled cache → direct fetch, no read/write.
    if (key === null || !this.client) {
      logger.debug(undefined, 'cache_bypass', 'Cache bypassed (no key or disabled) — fetching directly', {
        cache_key: key ? ValkeyService.redactKey(key) : undefined,
      });
      return fetcher();
    }

    const hit = await this.getJson<S>(key, codec.accept);
    if (hit !== null) {
      logger.debug(undefined, 'cache_hit', 'Cache hit', { cache_key: ValkeyService.redactKey(key) });
      return codec.decode(hit);
    }

    logger.debug(undefined, 'cache_miss', 'Cache miss — fetching from source', { cache_key: ValkeyService.redactKey(key) });
    const result = await fetcher();
    if (storable && !storable(result)) {
      logger.debug(undefined, 'cache_skip_write', 'Result not eligible for caching — serving without storing', {
        cache_key: ValkeyService.redactKey(key),
      });
      return result;
    }
    await this.setJson(key, codec.encode(result), ttlSeconds);
    return result;
  }

  /** Closes the connection (best-effort). Registered as a shutdown hook. */
  public async shutdown(): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }

  /** Shared miss/oversize/shape-check handling for `getJson` and `getdelJson` — `op` labels which operation is logging. */
  private parseCachedJson<T>(raw: string | null, key: string, op: string, accept?: (value: unknown) => boolean): T | null {
    if (raw == null) return null;
    // The write path caps our own writes, but another client (or a manual write) could store an oversized
    // value. Parsing a very large JSON string blocks the event loop, so reject oversized reads as a miss
    // before parsing.
    const readSize = Buffer.byteLength(raw, 'utf8');
    const maxBytes = ValkeyService.maxBytesFor(key);
    if (readSize > maxBytes) {
      // `cache_namespace` is the code-defined `{domain}:v{N}` label as a typed field so CloudWatch
      // queries can group and filter oversize events by cache family without substring-matching
      // the redacted `cache_key` (which already carries the same segment in the default
      // deployment, but only until a caller sets `VALKEY_KEY_NAMESPACE` to a `vN`-shaped value —
      // `redactKey`'s header calls that edge case out; `extractNamespace` closes it).
      // `cache_subresource` narrows that to the individual cached item, which the redacted key
      // hides entirely. `size_bytes` is genuinely net-new attribution: the existing warning
      // couldn't distinguish a payload just over the 1 MB cap from one 10× over it, and that's
      // exactly what tells us whether a caller needs a slimmer projection or a fundamentally
      // different caching strategy. `max_bytes` is the resolved per-sub-resource cap (the same one
      // `setJson` enforces), not the global default.
      logger.warning(undefined, op, 'Cached value exceeds max size — treating as miss', {
        cache_key: ValkeyService.redactKey(key),
        cache_namespace: ValkeyService.extractNamespace(key),
        cache_subresource: ValkeyService.extractSubresource(key),
        size_bytes: readSize,
        max_bytes: maxBytes,
      });
      return null;
    }
    // A corrupt/legacy/partial entry must degrade to a miss, never surface as a fault to the caller —
    // including malformed JSON itself, which JSON.parse would otherwise throw on (#1938 review).
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      logger.warning(undefined, op, 'Cached value is not valid JSON — treating as miss', { cache_key: ValkeyService.redactKey(key) });
      return null;
    }
    if (accept && !accept(parsed)) {
      logger.warning(undefined, op, 'Cached value failed shape check — treating as miss', { cache_key: ValkeyService.redactKey(key) });
      return null;
    }
    return parsed as T;
  }

  /**
   * Redacts the per-user tail of a cache key for logging. Keys are
   * `${APP_PREFIX}[:${KEY_NAMESPACE}]:${domain}:v${N}:${principal}…` — the optional deployment
   * namespace segment may or may not be present, but the domain always ends in a `vN` version
   * segment that immediately precedes the principal. We anchor on that version segment, keeping the
   * full non-user prefix (app prefix, optional deployment namespace, domain, and version) and masking
   * everything from the principal onward, so logs preserve the full namespace/version without leaking
   * usernames regardless of whether the deployment namespace is set.
   *
   * Caveat: the anchor matches the first `vN`-shaped segment, so a deployment namespace that is itself
   * `vN` (e.g. `v5`) anchors early and over-masks the domain. This is harmless — it only reduces log
   * fidelity, never exposing the principal — so it is not worth special-casing.
   */
  private static redactKey(key: string): string {
    const parts = key.split(':');
    const versionIdx = parts.findIndex((p) => /^v\d+$/.test(p));
    if (versionIdx === -1 || versionIdx >= parts.length - 1) return key;
    return `${parts.slice(0, versionIdx + 1).join(':')}:***`;
  }

  /**
   * Returns the code-defined `{domain}:v{N}` namespace segment (e.g. `org-lens-sf:v1`, `org-seats:v1`)
   * for structured logging, so oversize/failure events can be attributed to a specific cache family
   * without leaking the principal or sub-resource. For keys built via this service's `build*CacheKey`
   * helpers, the namespace is one of the static, code-defined labels in `VALKEY_CACHE.*_NAMESPACE`
   * and therefore carries no PII. A foreign consumer that shares the Valkey backend could write a
   * key with any string at that position, so the returned value is only guaranteed PII-free for keys
   * our own helpers produced — the read-path warning that logs this field explicitly acknowledges
   * that possibility with its "another client (or a manual write) could store an oversized value"
   * comment, and either way the value is a colon-delimited path segment, not a user-supplied blob.
   *
   * Anchors on the *first* `vN`-shaped segment at index ≥ 2 rather than the first overall. The
   * app prefix (index 0) is never `vN`, and the optional deployment namespace (index 1, from
   * `VALKEY_KEY_NAMESPACE`) may itself be `vN`-shaped (a caveat `redactKey`'s header already calls
   * out) — skipping the first two positions lets a `v5`-style deployment namespace slide past
   * without over-anchoring on it. A first-match search (rather than last-match) is also required
   * because several sub-resource labels embed their own `:vN:` schema-version segments
   * (`projects:v3:...`, `meetings-kpi:v2:...`, `meetings-influence:v4:...`), so anchoring on the
   * last `vN` would mis-attribute to the sub-resource's version instead of the domain's.
   *
   * Returns `null` on any key that doesn't carry a `vN` at a valid position with at least one
   * segment after it (e.g. a manually-written entry from another consumer, or a truncated key).
   * Both call sites pass the return value through unconditionally, so a null lands in the log
   * payload as `cache_namespace: null` — deliberate for CloudWatch column consistency, so log
   * queries can uniformly filter on `cache_namespace != null` rather than the field being
   * present/absent based on key shape.
   */
  private static extractNamespace(key: string): string | null {
    const parts = key.split(':');
    // Skip index 0 (app prefix) and index 1 (optional deployment namespace, possibly `vN`-shaped).
    const versionIdx = parts.findIndex((p, i) => i >= 2 && /^v\d+$/.test(p));
    if (versionIdx === -1 || versionIdx + 1 >= parts.length) return null;
    return `${parts[versionIdx - 1]}:${parts[versionIdx]}`;
  }

  /**
   * Resolves the sub-resource portion of a key — the segments *after* the principal — but only for
   * the namespaces whose keys actually carry one, i.e. those built by `buildOrgCacheKey` /
   * `buildCommitteeCacheKey`, whose callers pass a code-defined sub-resource label. Returns `null`
   * for every other namespace.
   *
   * That gate is a leak guard, not a tidiness rule. The segment after the principal is only a
   * caller-chosen label in these two namespaces; elsewhere it is data. `org-seats:v1`, for
   * instance, puts an org uid there (`buildPerUserOrgKey`), and `social-listening-sf:v2` puts a
   * query digest — returning either as `cache_subresource` would put an identifier into a log
   * field whose whole point is that it is safe to log. Adding a namespace to
   * `subResourcedNamespaces` therefore means asserting its post-principal segment is code-defined.
   */
  private static resolveSubResource(key: string): { namespace: string; segments: string[] } | null {
    const parts = key.split(':');
    // Same anchor as `extractNamespace` — see its header for why the search starts at index 2.
    const versionIdx = parts.findIndex((p, i) => i >= 2 && /^v\d+$/.test(p));
    if (versionIdx === -1) return null;
    const namespace = `${parts[versionIdx - 1]}:${parts[versionIdx]}`;
    if (!ValkeyService.subResourcedNamespaces.includes(namespace)) return null;
    // `versionIdx + 1` is the principal; the sub-resource starts one past it.
    const segments = parts.slice(versionIdx + 2);
    return segments.length ? { namespace, segments } : null;
  }

  /**
   * Names *which* cached item an oversize (or otherwise attributed) event belongs to — e.g.
   * `people-all`, `projects`, `people-detail` — for structured logging. The redacted `cache_key`
   * masks everything from the principal onward, so without this an oversize event can only be
   * attributed to a whole cache family (`org-lens-sf:v1`), and pinning it to one of that family's
   * dozen sub-resources needs an APM trace.
   *
   * Returns only the FIRST segment of the sub-resource. Several labels append a per-request
   * discriminator (`people-detail:{personKey}`, `people-username:{digest}:emails`,
   * `people-contributors:v2:{timeRange}`, `projects:v7:{paramSignature}`), and those tails are
   * request data. Taking the head keeps the returned value inside the fixed set of labels the
   * callers hard-code, so it is impossible for this to return a person key, username, or org uid —
   * which, combined with the namespace gate in `resolveSubResource`, is what makes it loggable.
   *
   * Returns `null` when the namespace isn't sub-resourced or the key has no segment after the
   * principal. Like `extractNamespace`, the call sites pass that null straight through so the field
   * is always present in the log payload (CloudWatch column consistency).
   */
  private static extractSubresource(key: string): string | null {
    const resolved = ValkeyService.resolveSubResource(key);
    return resolved ? resolved.segments[0] : null;
  }

  /**
   * The size cap that applies to one key, resolved in order: a
   * `VALKEY_CACHE.MAX_VALUE_BYTES_BY_SUBRESOURCE` override when the key's sub-resource has one, then
   * a `VALKEY_CACHE.MAX_VALUE_BYTES_BY_NAMESPACE` override when the key's cache family has one, else
   * the global `MAX_VALUE_BYTES` default.
   *
   * Used by BOTH `setJson` and `parseCachedJson`, which is the whole point of routing the cap
   * through one resolver: the 1 MiB limit is enforced on the write *and* the read, so a cap raised
   * in only one of them would write entries that every subsequent read rejects as oversized — a
   * cache that silently never hits.
   *
   * The sub-resource lookup key is `{namespace}:{label}[:{version}]`: the sub-resource's own `vN`
   * schema segment is included (so `people-all:v2` can be capped independently of a future
   * `people-all:v3`), and everything after it — the time range, param signature, or person key — is
   * dropped, so one cap covers every variant of a cache and no identifier is ever used as a table
   * key. The namespace lookup key is the code-defined `{domain}:v{N}` from `extractNamespace`, which
   * covers namespaces whose post-principal segment is data (`org-seats:v2` puts an org uid there)
   * without ever reading that segment.
   */
  private static maxBytesFor(key: string): number {
    const resolved = ValkeyService.resolveSubResource(key);
    if (resolved) {
      const [label, next] = resolved.segments;
      const versioned = next && /^v\d+$/.test(next);
      const capKey = versioned ? `${resolved.namespace}:${label}:${next}` : `${resolved.namespace}:${label}`;
      const subResourceCap = VALKEY_CACHE.MAX_VALUE_BYTES_BY_SUBRESOURCE[capKey];
      if (subResourceCap !== undefined) return subResourceCap;
    }
    const namespace = ValkeyService.extractNamespace(key);
    const namespaceCap = namespace ? VALKEY_CACHE.MAX_VALUE_BYTES_BY_NAMESPACE[namespace] : undefined;
    return namespaceCap ?? VALKEY_CACHE.MAX_VALUE_BYTES;
  }

  /**
   * Awaits a live connection before issuing `command`. Needed because `lazyConnect` + `enableOfflineQueue:
   * false` means ioredis rejects a command synchronously ("Stream isn't writeable...") on any client that
   * isn't already `ready` — whether it's the initial `wait` state (cold pod) or `connecting`/`reconnecting`
   * after a dropped connection (ioredis's own retry timer, not something we trigger) — instead of waiting
   * out the handshake, so the per-op timeout never gets a chance to apply. Awaiting readiness first (deduped
   * via `connectingPromise` so concurrent callers share one in-flight wait) closes that gap for every
   * non-`ready` state.
   *
   * The wait is bounded by this caller's own `timeoutMs` rather than left to race only the outer
   * `withTimeout`: `Promise.race` never cancels the loser, so during a prolonged reconnect every
   * timed-out caller's `command()` would otherwise stay attached to the shared `connectingPromise` and
   * fire — all at once, with a potentially stale payload — the moment `ready` eventually arrives
   * (unbounded memory retention plus a write/delete storm right as Valkey recovers). Racing the wait
   * against this caller's own deadline means a caller that times out never reaches `command()` at all.
   */
  private async runWhenConnected<T>(command: () => Promise<T>, timeoutMs: number): Promise<T> {
    if (this.client && this.client.status !== 'ready') {
      if (!this.connectingPromise) {
        this.connectingPromise = this.waitUntilReady(this.client).finally(() => {
          this.connectingPromise = null;
        });
      }
      await this.withTimeout(this.connectingPromise, timeoutMs);
    }
    return command();
  }

  /** `wait`/`end` need an explicit `connect()`; any other non-`ready` status (`close`/`connecting`/`reconnecting`)
   * is already being driven by ioredis's own retry timer, so we just await its next `ready`. ioredis's `error`
   * event fires on every failed retry attempt while the client keeps retrying — it is not terminal — so it's
   * not treated as a rejection here; only `end` (ioredis giving up on reconnecting) is. The `client.status ===
   * 'ready'` re-check inside the executor closes the race where `ready` fires between `runWhenConnected`'s
   * status check and this listener being attached. */
  private waitUntilReady(client: Redis): Promise<void> {
    if (client.status === 'wait' || client.status === 'end') {
      return client.connect();
    }
    if (client.status === 'ready') {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      if (client.status === 'ready') {
        resolve();
        return;
      }
      const onReady = (): void => {
        client.off('end', onEnd);
        resolve();
      };
      const onEnd = (): void => {
        client.off('ready', onReady);
        reject(new Error('valkey_connection_ended'));
      };
      client.once('ready', onReady);
      client.once('end', onEnd);
    });
  }

  /** Races a cache op against the per-op cap; a lost race rejects and the caller treats it as a miss. */
  private async withTimeout<T>(op: Promise<T>, timeoutMs: number = VALKEY_CACHE.OP_TIMEOUT_MS): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('valkey_op_timeout')), timeoutMs);
    });
    // If the timeout wins the race, the underlying op is abandoned; swallow its eventual settlement
    // so a late rejection from a slow/faulty backend never surfaces as an unhandled rejection.
    op.catch(() => undefined);
    try {
      return await Promise.race([op, timeout]);
    } finally {
      clearTimeout(timer!);
    }
  }

  private registerShutdown(): void {
    if (this.shutdownHookRegistered) return;
    addShutdownHook(() => this.shutdown());
    this.shutdownHookRegistered = true;
  }
}

/**
 * Optional per-deployment cache-key namespace (e.g. a feature-branch id like `ui-pr-42`) inserted
 * after the app prefix so deployments sharing one Valkey instance never read or write each other's
 * keys. Characters outside the safe key-segment set are replaced with `-`; an unset value yields an
 * empty string (no namespace segment).
 */
export function cacheKeyNamespace(): string {
  return (process.env['VALKEY_KEY_NAMESPACE'] ?? '').replace(/[^A-Za-z0-9._-]/g, '-');
}

/** Joins the app prefix with the optional deployment namespace segment, matching the existing adopters. */
function keyPrefix(): string {
  const ns = cacheKeyNamespace();
  return ns ? `${VALKEY_CACHE.APP_PREFIX}:${ns}` : VALKEY_CACHE.APP_PREFIX;
}

/** Session-store cache key for an opaque session id; null (fail-closed) when the id isn't filter-safe, so it can't corrupt the `:`-delimited key. */
export function buildSessionCacheKey(sessionId: string): string | null {
  if (!isFilterSafeIdentifier(sessionId)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.SESSION_NAMESPACE}:${sessionId}`;
}

/** Flow C auth-state cache key for a CSRF state nonce (#1938); null (fail-closed) when the nonce isn't filter-safe, so it can't corrupt the `:`-delimited key. */
export function buildAuthStateCacheKey(state: string): string | null {
  if (!isFilterSafeIdentifier(state)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.AUTH_STATE_NAMESPACE}:${state}`;
}

/** User/attempt-bound support context; only the digest is stored in the key, never the address or subject. */
export function buildLinkedEmailSupportCacheKey(sub: string, handle: string): string {
  const digest = createHash('sha256').update(sub).update('\0').update(handle).digest('hex');
  return `${keyPrefix()}:${VALKEY_CACHE.EMAIL_LINKED_SUPPORT_NAMESPACE}:${digest}`;
}

/** Per-org Snowflake-namespace cache key (account id + caller-chosen sub-resource); null (fail-closed → direct fetch) when the account id isn't filter-safe, so it can't corrupt the `:`-delimited key. */
export function buildOrgCacheKey(accountId: string, subResource: string): string | null {
  if (!isFilterSafeIdentifier(accountId)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.ORG_LENS_SNOWFLAKE_NAMESPACE}:${accountId}:${subResource}`;
}

/**
 * Per-org Org Lens Groups-aggregate cache key (GH-1809); null (fail-closed → direct fetch) when the
 * org uid isn't filter-safe, so it can't corrupt the `:`-delimited key.
 *
 * A sibling of `buildOrgCacheKey` rather than a reuse of it: that one hardcodes the Snowflake
 * namespace, and this value comes from committee-service, so sharing it would misfile a
 * committee-service value under the Snowflake family (and inherit its 1-hour TTL).
 *
 * The org uid is the whole key. This read takes no project scope — `getGroups(req, orgUid)` drains
 * the org-wide roster — so there is no second input that varies the value. If a project-scoped
 * Groups read is ever added it MUST take its own key rather than reusing this one, the same line
 * `fetchAllOrgSeats` already draws by caching only the full, non-truncated drain.
 */
export function buildOrgGroupsCacheKey(orgUid: string): string | null {
  if (!isFilterSafeIdentifier(orgUid)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.ORG_LENS_GROUPS_NAMESPACE}:${orgUid}`;
}

/** Per-committee Snowflake-namespace cache key (committee uid + caller-chosen sub-resource); null (fail-closed → direct fetch) when the uid isn't filter-safe, so it can't corrupt the `:`-delimited key. */
export function buildCommitteeCacheKey(committeeUid: string, subResource: string): string | null {
  if (!isFilterSafeIdentifier(committeeUid)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.COMMITTEE_ENGAGEMENT_NAMESPACE}:${committeeUid}:${subResource}`;
}

/** Per-user cache key (caller username + org uid under a caller-chosen namespace); null (fail-closed → direct fetch) when the username or org uid isn't filter-safe, keeping cache identity aligned with the authz principal and the `:`-delimited key uncorruptible. */
export function buildPerUserOrgKey(namespace: string, username: string, orgUid: string): string | null {
  if (!isFilterSafeUsername(username) || !isFilterSafeIdentifier(orgUid)) return null;
  return `${keyPrefix()}:${namespace}:${username}:${orgUid}`;
}

/** Per-user cache key with no org scoping (caller username only, under a caller-chosen namespace); null (fail-closed → direct fetch) when the username isn't filter-safe. For "mine semantics" data that isn't scoped to any org/project. */
export function buildUserCacheKey(namespace: string, username: string): string | null {
  if (!isFilterSafeUsername(username)) return null;
  return `${keyPrefix()}:${namespace}:${username}`;
}

/** Per-user lock key for the meeting-invite-email guard (LFXV2 #2241); null when the username isn't filter-safe — the caller (`withMeetingInviteLock`) degrades to a per-replica in-memory-only lock rather than skipping locking entirely. */
export function buildMeetingInviteLockCacheKey(username: string): string | null {
  if (!isFilterSafeUsername(username)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.MEETING_INVITE_LOCK_NAMESPACE}:${username}`;
}

/** Per-login mentorship user refresh marker key; null when the login id isn't filter-safe, so the caller falls back to its per-replica marker. */
export function buildMentorshipUserSyncKey(loginId: string): string | null {
  if (!isFilterSafeIdentifier(loginId)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.MENTORSHIP_USER_SYNC_NAMESPACE}:${loginId}`;
}

/**
 * Per-committee-member v1-id-mapping bridge cache key (LFXV2-1705); null (fail-closed → skip cache,
 * still attempt NATS) when the member uid isn't filter-safe, so it can't corrupt the `:`-delimited
 * key. One entry per v2 uid (no sub-resource) — unlike `buildCommitteeCacheKey`, there's exactly one
 * mapping value per member, not multiple sub-resources to distinguish. TODO(LFXV2-2973): remove once
 * the bridge is deleted.
 */
export function buildMemberV1MappingCacheKey(memberUid: string): string | null {
  if (!isFilterSafeIdentifier(memberUid)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.MEMBER_V1_MAPPING_NAMESPACE}:${memberUid}`;
}

/**
 * Per-committee, per-brief-revision weekly-brief action-items cache key (LFXV2-3043); null
 * (fail-closed) when either identifier isn't filter-safe. Unlike most `build*CacheKey` helpers,
 * a null key here means the caller (`WeeklyBriefService.getActionItems`) skips extraction
 * entirely rather than hitting the AI proxy uncached on every read — there is no cache-bypassed
 * direct-extract fallback for this namespace. `committeeId` is included even though `briefUid`
 * is already globally unique upstream, because the mock-mode brief fixture (`buildMockBrief`)
 * hardcodes the same `uid`/`revision` for every committee — without the committee segment, two
 * committees would collide on one cache entry in mock mode. Revision is part of the key (not a
 * sub-resource) so a regenerated/re-edited brief naturally misses and re-extracts — there is no
 * explicit invalidation path either.
 */
export function buildWeeklyBriefActionItemsCacheKey(committeeId: string, briefUid: string, revision: number): string | null {
  if (!isFilterSafeIdentifier(committeeId) || !isFilterSafeIdentifier(briefUid)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.WEEKLY_BRIEF_ACTION_ITEMS_NAMESPACE}:${committeeId}:${briefUid}:${revision}`;
}

/** Status-line cache key (#7927), scoped like the action items: one entry per committee, brief and revision. */
export function buildWeeklyBriefStatusCacheKey(committeeId: string, briefUid: string, revision: number): string | null {
  if (!isFilterSafeIdentifier(committeeId) || !isFilterSafeIdentifier(briefUid)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.WEEKLY_BRIEF_STATUS_NAMESPACE}:${committeeId}:${briefUid}:${revision}`;
}

/**
 * Per-caller weekly-brief rating cache key (LFXV2-3042) — one entry per (committee_uid, brief_uid,
 * revision, username), so a new revision (post-regenerate) never inherits the prior revision's
 * rating. `committeeUid` is included even though `briefUid` is already globally unique in live
 * mode: mock mode (the default dev/CI mode) hard-codes the same brief uid and starts every
 * committee's brief at revision 1 (see `buildMockBrief`), so a committee-less key would let one
 * committee's rating pre-light an unrelated committee's identical thumbs (PR #1361 review).
 * Null (fail-closed → skip cache) when the committee uid, brief uid, or username isn't
 * filter-safe, so none of them can corrupt the `:`-delimited key.
 */
export function buildWeeklyBriefRatingCacheKey(committeeUid: string, briefUid: string, revision: number, username: string): string | null {
  if (!isFilterSafeIdentifier(committeeUid) || !isFilterSafeIdentifier(briefUid) || !isFilterSafeUsername(username)) return null;
  return `${keyPrefix()}:${VALKEY_CACHE.WEEKLY_BRIEF_RATING_NAMESPACE}:${committeeUid}:${briefUid}:${revision}:${username}`;
}

/**
 * Per-foundation Social Listening cache key: the query's binds are sha256-hashed (not concatenated)
 * so a filter value can't corrupt the key, and null (fail-closed → direct fetch) for unsafe slugs.
 */
function buildSocialListeningCacheKey(foundationSlug: string, resource: string, discriminator: readonly (string | number)[]): string | null {
  if (!isFilterSafeIdentifier(foundationSlug)) return null;
  const digest = createHash('sha256').update(JSON.stringify(discriminator)).digest('hex').slice(0, 16);
  return `${keyPrefix()}:${VALKEY_CACHE.SOCIAL_LISTENING_NAMESPACE}:${foundationSlug}:${resource}:${digest}`;
}

/** Read-through helper for the per-foundation Social Listening namespace; a null key (unsafe slug) fetches directly. */
export function withSocialListeningCache<T>(
  foundationSlug: string,
  resource: string,
  discriminator: readonly (string | number)[],
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  accept?: (value: unknown) => boolean
): Promise<T> {
  return valkeyService.withCache(buildSocialListeningCacheKey(foundationSlug, resource, discriminator), ttlSeconds, fetcher, accept);
}

/**
 * Participating-orgs cache key for the given namespace (project page #2091, Foundation Lens #5697): the discriminator is
 * sha256-hashed so a search value can't corrupt the key; null (fail-closed → direct fetch) for an unsafe slug.
 */
function buildParticipatingOrgsCacheKey(namespace: string, slug: string, resource: string, discriminator: readonly (string | number)[]): string | null {
  if (!isFilterSafeIdentifier(slug)) return null;
  const digest = createHash('sha256').update(JSON.stringify(discriminator)).digest('hex').slice(0, 16);
  return `${keyPrefix()}:${namespace}:${slug}:${resource}:${digest}`;
}

/** Read-through helper for the per-project Participating Organizations namespace; a null key (unsafe slug) fetches directly. */
export function withProjectParticipatingOrgsCache<T>(
  projectSlug: string,
  resource: string,
  discriminator: readonly (string | number)[],
  fetcher: () => Promise<T>,
  accept: (value: unknown) => boolean
): Promise<T> {
  return valkeyService.withCache(
    buildParticipatingOrgsCacheKey(VALKEY_CACHE.PROJECT_PARTICIPATING_ORGS_NAMESPACE, projectSlug, resource, discriminator),
    VALKEY_CACHE.PROJECT_PARTICIPATING_ORGS_TTL_SECONDS,
    fetcher,
    accept
  );
}

/**
 * CDP company cache key, `cdp-company:v1:<cdp id>:<sub-resource>`: unfiltered warehouse rows per CDP id,
 * shared across callers and read or filled only behind the CDP audience check. Null (fail-closed → direct
 * fetch) when the id isn't filter-safe, so it can't corrupt the `:`-delimited key.
 */
export function buildCdpCompanyCacheKey(cdpId: string, subResource: string): string | null {
  if (!isFilterSafeIdentifier(cdpId)) return null;
  return `${keyPrefix()}:${CDP_COMPANY_CACHE_NAMESPACE}:${cdpId}:${subResource}`;
}

/**
 * CDP search cache key for one normalized term, `cdp-company:v1:search:<digest>`. The term is sha256-hashed, not
 * concatenated, so a typed value can't corrupt the key (as the participating-orgs search key does). One entry per
 * term: every caller in the audience is LF staff and is offered the same companies.
 */
export function buildCdpCompanySearchCacheKey(normalizedTerm: string): string {
  const digest = createHash('sha256').update(normalizedTerm).digest('hex').slice(0, 32);
  return `${keyPrefix()}:${CDP_COMPANY_CACHE_NAMESPACE}:search:${digest}`;
}

/**
 * CDP typeahead cache key for one normalized term, `cdp-company:v1:typeahead:<digest>`: the all-users work-history
 * company search, kept apart from the LF-staff `search` entries (a different row set: no small groups, B2B-linked
 * companies included). Hashed like the search key, so a typed value can't corrupt the key.
 */
export function buildCdpCompanyTypeaheadCacheKey(normalizedTerm: string): string {
  const digest = createHash('sha256').update(normalizedTerm).digest('hex').slice(0, 32);
  return `${keyPrefix()}:${CDP_COMPANY_CACHE_NAMESPACE}:typeahead:${digest}`;
}

/** A project slug's v2 uid, for the CDP Projects `project#viewer` check; null for an unsafe slug (direct lookup). */
export function buildCdpProjectUidCacheKey(projectSlug: string): string | null {
  if (!isFilterSafeIdentifier(projectSlug)) return null;
  return `${keyPrefix()}:${CDP_COMPANY_CACHE_NAMESPACE}:project-uid:${projectSlug}`;
}

/**
 * Read-through helper for the Foundation Lens participating-companies reads (the roster and the project lines). They have their
 * own namespace so `MAX_VALUE_BYTES_BY_NAMESPACE` can size them (a roster, or the lines of a flagship project, is larger than
 * the 1 MiB default at the largest foundations) without raising the cap for the per-project entries.
 */
export function withFoundationParticipatingOrgsCache<T>(
  foundationSlug: string,
  resource: string,
  discriminator: readonly (string | number)[],
  fetcher: () => Promise<T>,
  accept: (value: unknown) => boolean
): Promise<T> {
  return valkeyService.withCache(
    buildParticipatingOrgsCacheKey(VALKEY_CACHE.FOUNDATION_PARTICIPATING_ORGS_NAMESPACE, foundationSlug, resource, discriminator),
    VALKEY_CACHE.PROJECT_PARTICIPATING_ORGS_TTL_SECONDS,
    fetcher,
    accept
  );
}

/** Read-through helper for the per-org Snowflake-backed namespace; a null key (unsafe account id) fetches directly. */
export function withOrgCache<T>(
  accountId: string,
  subResource: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  accept?: (value: unknown) => boolean,
  storable?: (value: T) => boolean
): Promise<T> {
  return valkeyService.withCache(buildOrgCacheKey(accountId, subResource), ttlSeconds, fetcher, accept, storable);
}

/**
 * Employer name-key lookup cache key (#4314): the match keys are sha256-hashed as a set, so neither a
 * profile-supplied company name nor its length can shape the key. No principal segment, by design —
 * see `ORG_EMPLOYER_AFFILIATION_NAMESPACE`: the answer is a property of the key set, not of the caller.
 */
function buildEmployerAffiliationCacheKey(matchKeys: readonly string[]): string {
  const digest = createHash('sha256')
    .update(JSON.stringify([...matchKeys].sort()))
    .digest('hex')
    .slice(0, 16);
  return `${keyPrefix()}:${VALKEY_CACHE.ORG_EMPLOYER_AFFILIATION_NAMESPACE}:${digest}`;
}

/** Read-through helper for the employer name-key lookup (#4314). */
export function withEmployerAffiliationCache<T>(matchKeys: readonly string[], fetcher: () => Promise<T>, accept?: (value: unknown) => boolean): Promise<T> {
  return valkeyService.withCache(buildEmployerAffiliationCacheKey(matchKeys), VALKEY_CACHE.ORG_EMPLOYER_AFFILIATION_TTL_SECONDS, fetcher, accept);
}

/**
 * Read-through helper for the CDP company-by-email-domain lookup (#7794). The domain is sha256-hashed into the key, and the
 * answer is a property of the domain, so there is no principal segment.
 */
export function withCdpOrgDomainCache<T>(domain: string, fetcher: () => Promise<T>, accept: (value: unknown) => boolean): Promise<T> {
  const digest = createHash('sha256').update(domain).digest('hex').slice(0, 32);
  const key = `${keyPrefix()}:${VALKEY_CACHE.CDP_ORG_DOMAIN_NAMESPACE}:${digest}`;
  return valkeyService.withCache(key, VALKEY_CACHE.CDP_ORG_DOMAIN_TTL_SECONDS, fetcher, accept);
}

/**
 * Read-through helper for a person's current profile employer (#7800). The username is sha256-hashed into the key, and the
 * answer is a property of that person, so there is no principal segment; the caller authorizes before reading.
 */
export function withCdpProfileEmployerCache<T>(username: string, fetcher: () => Promise<T>, accept: (value: unknown) => boolean): Promise<T> {
  const digest = createHash('sha256').update(username).digest('hex').slice(0, 32);
  const key = `${keyPrefix()}:${VALKEY_CACHE.CDP_PROFILE_EMPLOYER_NAMESPACE}:${digest}`;
  return valkeyService.withCache(key, VALKEY_CACHE.CDP_PROFILE_EMPLOYER_TTL_SECONDS, fetcher, accept);
}

/** Read-through helper for a per-org Snowflake-backed cache whose stored form differs from the caller's (GH-1906); a null key (unsafe account id) fetches directly. */
export function withOrgCompactCache<T, S>(
  accountId: string,
  subResource: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  codec: CacheCodec<T, S>,
  storable?: (value: T) => boolean
): Promise<T> {
  return valkeyService.withCompactCache(buildOrgCacheKey(accountId, subResource), ttlSeconds, fetcher, codec, storable);
}

/** Read-through helper for the per-org Groups-aggregate namespace; a null key (unsafe org uid) fetches directly. */
export function withOrgGroupsCache<T>(orgUid: string, ttlSeconds: number, fetcher: () => Promise<T>, accept?: (value: unknown) => boolean): Promise<T> {
  return valkeyService.withCache(buildOrgGroupsCacheKey(orgUid), ttlSeconds, fetcher, accept);
}

/** Best-effort discard of an org's Groups aggregate after an org-scoped seat write, so the next load reflects the change instead of waiting out the 15-minute window; an unsafe org uid yields a null key → no-op. */
export function invalidateOrgGroupsCache(orgUid: string): Promise<boolean> {
  return valkeyService.del(buildOrgGroupsCacheKey(orgUid));
}

/** Best-effort invalidation of a per-user org key (e.g. after a write so the caller's own next read is fresh); an unsafe identity yields a null key → no-op. */
export function invalidatePerUserCache(namespace: string, username: string, orgUid: string): Promise<boolean> {
  return valkeyService.del(buildPerUserOrgKey(namespace, username, orgUid));
}

/** Read-through helper for a per-user org namespace; a null key (unsafe username) fetches directly. `storable` is forwarded to `withCache` (e.g. a single-flight `isCurrent` fence). */
export function withPerUserCache<T>(
  namespace: string,
  username: string,
  orgUid: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  accept?: (value: unknown) => boolean,
  storable?: (value: T) => boolean
): Promise<T> {
  return valkeyService.withCache(buildPerUserOrgKey(namespace, username, orgUid), ttlSeconds, fetcher, accept, storable);
}

/** Read-through helper for a per-user, org-independent namespace; a null key (unsafe username) fetches directly. */
export function withUserCache<T>(
  namespace: string,
  username: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>,
  accept?: (value: unknown) => boolean
): Promise<T> {
  return valkeyService.withCache(buildUserCacheKey(namespace, username), ttlSeconds, fetcher, accept);
}

/** Shared accessor — forwards to the current singleton so resetInstance() is always honored (no stale binding). */
export const valkeyService: ValkeyService = new Proxy({} as ValkeyService, {
  get: (_target, prop: string | symbol, receiver) => {
    const instance = ValkeyService.getInstance();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});
