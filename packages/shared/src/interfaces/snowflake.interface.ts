// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Column, DataType } from 'snowflake-sdk';

import type { SnowflakeCircuitState } from '../enums/snowflake.enum';

/**
 * Result of a Snowflake query execution
 * Uses SDK's Column type for metadata
 */
export interface SnowflakeQueryResult<T> {
  rows: T[];
  metadata: Column[];
  statementHandle?: string;
}

/**
 * Options for Snowflake query execution
 * Extends SDK's StatementOption properties
 */
export interface SnowflakeQueryOptions {
  /**
   * Query execution timeout in milliseconds
   */
  timeout?: number;

  /**
   * Array of data types to fetch as strings (for large numbers, etc.)
   */
  fetchAsString?: DataType[];

  /**
   * An "object does not exist" error is expected here (e.g. a table not yet created): it is not counted toward the
   * circuit breaker, though the query still rejects so the caller can degrade gracefully. Prefer the object's name —
   * only that object is then exempt, so a missing CORE table in the same statement keeps its normal failure handling.
   * The name matches the object Snowflake blames, either exactly or as the last segment of its qualified name, and an
   * error that names no object never matches. A list exempts an error blaming any one of its objects, and no other.
   * `true` exempts any missing object in the statement.
   */
  expectMissingObject?: boolean | string | readonly string[];

  /**
   * Identifier(s) that may be absent during a coordinated schema rollout. An error blaming one of them is not counted
   * toward the circuit breaker; the query still rejects so the caller can retry a legacy query.
   */
  expectInvalidIdentifier?: string | readonly string[];

  /**
   * This caller set a deadline it expects to miss sometimes (the CDP search): when the query times out
   * on the service's own `timeout` timer, the miss is not counted toward the circuit breaker — the HALF_OPEN probe slot
   * is released, as for pool backpressure — and the query still rejects so the caller can degrade. Every other
   * service-health error still counts (a rejected statement never does; see `isStatementFaultError`), and an OPEN
   * breaker still fails the query fast. Scoped to the caller that sets it, never global.
   */
  expectTimeout?: boolean;
}

/**
 * Statistics for the Snowflake connection pool
 */
export interface SnowflakePoolStats {
  /**
   * Number of connections currently executing queries
   */
  activeConnections: number;

  /**
   * Number of idle connections available in the pool
   */
  idleConnections: number;

  /**
   * Number of requests waiting for a connection
   */
  waitingRequests: number;

  /**
   * Total number of connections in the pool
   */
  totalConnections: number;
}

/**
 * Statistics for the lock manager (query deduplication)
 */
export interface LockStats {
  /**
   * Number of currently active locks
   */
  activeLocks: number;

  /**
   * Total number of deduplication hits (queries reused)
   */
  totalHits: number;

  /**
   * Total number of deduplication misses (new queries)
   */
  totalMisses: number;

  /**
   * Deduplication effectiveness as a percentage
   */
  deduplicationRate: number;
}

/**
 * Circuit breaker statistics for observability
 */
export interface SnowflakeCircuitStats {
  /** Current circuit state */
  state: SnowflakeCircuitState;
  /** Number of consecutive failures since last success */
  consecutiveFailures: number;
  /** Epoch ms of the last recorded failure (0 if none) */
  lastFailureTime: number;
  /** Milliseconds until the circuit allows a probe request (0 when CLOSED or HALF_OPEN) */
  msUntilProbe: number;
}

/**
 * Internal lock entry structure for in-memory locking
 */
export interface LockEntry {
  promise: Promise<any>;
  timestamp: number;
  waiters: number;
}

/** Identifies one guarded view read for its error path: what was queried, and how it is reported. */
export interface SnowflakeViewReadContext {
  /** Fully-qualified view, logged when the object is missing. */
  view: string;
  operation: string;
  /** Generic sentence that replaces the SDK's message, which names the view. */
  clientMessage: string;
}
