// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { SpanKind, SpanStatusCode } from '@opentelemetry/api';
import {
  ATTR_DB_NAMESPACE,
  ATTR_DB_OPERATION_NAME,
  ATTR_DB_QUERY_SUMMARY,
  ATTR_DB_SYSTEM_NAME,
  ATTR_SERVER_ADDRESS,
} from '@opentelemetry/semantic-conventions';
import { ATTR_DB_RESPONSE_RETURNED_ROWS } from '@opentelemetry/semantic-conventions/incubating';
import { SNOWFLAKE_CONFIG, SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE } from '@lfx-one/shared/constants';
import { SnowflakeCircuitState, SnowflakeLockStrategy } from '@lfx-one/shared/enums';
import { LockStats, SnowflakeCircuitStats, SnowflakePoolStats, SnowflakeQueryOptions, SnowflakeQueryResult } from '@lfx-one/shared/interfaces';
import crypto from 'crypto';
import snowflakeSdk from 'snowflake-sdk';

import { MicroserviceError } from '../errors';
import {
  isAccessLossError,
  isCompilationFaultError,
  isInvalidIdentifierError,
  isInvalidRowCountError,
  isMissingObjectError,
  isPoolQueueFullError,
  isStatementFaultError,
  isValueConversionError,
} from '../helpers/snowflake-error.helper';
import { tracer } from '../server-tracer';
import { LockManager } from '../utils/lock-manager';
import { logger } from './logger.service';

import type { Bind, Connection, ConnectionOptions, LogLevel, Pool, PoolOptions, RowStatement, SnowflakeError } from 'snowflake-sdk';
const { createPool } = snowflakeSdk;

/**
 * Service for executing read-only queries against Snowflake DBT
 *
 * Features:
 * - Connection pooling for efficient resource management
 * - Query deduplication to prevent duplicate execution
 * - SQL injection protection via parameterized queries
 * - Read-only enforcement at multiple layers
 * - Private key JWT authentication
 * - Singleton pattern for shared connection pool across all services
 */
export class SnowflakeService {
  private static instance: SnowflakeService | null = null;
  private pool: Pool<Connection> | null = null;
  private poolPromise: Promise<Pool<Connection>> | null = null;
  private lockManager: LockManager;

  // === Circuit Breaker ===
  private circuitState: SnowflakeCircuitState = SnowflakeCircuitState.CLOSED;
  private consecutiveFailures = 0;
  private lastFailureTime = 0;
  // True while a HALF_OPEN probe is in-flight; subsequent requests fail fast
  // rather than stampeding Snowflake with multiple concurrent probes.
  private probeInFlight = false;

  /**
   * Get the singleton instance of SnowflakeService
   * All services should use this method to share the same connection pool
   */
  public static getInstance(): SnowflakeService {
    if (!SnowflakeService.instance) {
      SnowflakeService.instance = new SnowflakeService();
      // Safe logging - logger may not be initialized during SSR build
      try {
        logger.debug(undefined, 'snowflake_singleton', 'SnowflakeService singleton instance created', {});
      } catch {
        // Silently ignore logging errors during SSR build
      }
    }
    return SnowflakeService.instance;
  }

  /**
   * Shuts down the singleton only if it was ever initialized.
   * Safe to call from server shutdown — avoids creating a pool just to tear it down.
   */
  public static shutdownIfInitialized(): Promise<void> {
    if (!SnowflakeService.instance) return Promise.resolve();
    return SnowflakeService.instance.shutdown();
  }

  /**
   * Reset the singleton instance (primarily for testing)
   */
  public static resetInstance(): void {
    if (SnowflakeService.instance) {
      SnowflakeService.instance.shutdown().catch((err) => {
        logger.error(undefined, 'snowflake_reset', Date.now(), err);
      });
      SnowflakeService.instance = null;
    }
  }

  public static isMissingObjectError(error: unknown, expectedObject?: string): boolean {
    return isMissingObjectError(error, expectedObject);
  }

  private constructor() {
    // Configure Snowflake SDK logging (defaults to ERROR to minimize verbose logs)
    // Valid levels: 'OFF', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE'
    const logLevel = (process.env['SNOWFLAKE_LOG_LEVEL'] || 'ERROR') as LogLevel;
    snowflakeSdk.configure({ logLevel });

    // Initialize lock manager with configured strategy
    const lockStrategy = (process.env['SNOWFLAKE_LOCK_STRATEGY'] || 'memory') as SnowflakeLockStrategy;
    this.lockManager = new LockManager(lockStrategy);
  }

  /**
   * Execute a read-only query with deduplication and connection pooling
   *
   * @param sqlText - SQL query text with ? placeholders for bind parameters
   * @param binds - Array of bind parameters (prevents SQL injection, Date objects will be converted to ISO strings)
   * @param options - Query execution options (timeout, fetchAsString)
   * @returns Query result with rows and metadata
   */
  public async execute<T = any>(sqlText: string, binds?: (Bind | Date)[], options?: SnowflakeQueryOptions): Promise<SnowflakeQueryResult<T>> {
    // Validate that query is read-only
    this.validateReadOnlyQuery(sqlText);

    // Reject request-sized or request-shaped statements before the breaker is consulted: they neither take
    // the HALF_OPEN probe slot nor count as a Snowflake failure.
    this.validateBindCount(binds);
    this.validateBindValues(binds);

    // Fail fast if the circuit is OPEN (Snowflake is known to be unreachable)
    this.checkCircuit();

    // Generate query hash for deduplication
    const queryHash = this.lockManager.hashQuery(sqlText, binds, options);

    // The statement without its leading comments: a commented query would otherwise be named `--` in traces.
    const statement = this.stripLeadingComments(sqlText);
    const sqlOp = statement.split(/\s+/)[0]?.toUpperCase() || 'QUERY';
    // Strip string literals from SQL for span attributes to avoid PII leaks
    const sanitizedSql = statement.replace(/'[^']*'/g, '?').substring(0, 100);

    // Lock first to deduplicate, then open span only for the executing query
    return this.lockManager.executeLocked(queryHash, async () => {
      return tracer.startActiveSpan(
        `Snowflake ${sqlOp}`,
        {
          kind: SpanKind.CLIENT,
          attributes: {
            [ATTR_DB_SYSTEM_NAME]: 'snowflake',
            [ATTR_DB_OPERATION_NAME]: sqlOp,
            [ATTR_DB_QUERY_SUMMARY]: sanitizedSql,
            [ATTR_DB_NAMESPACE]: process.env['SNOWFLAKE_DATABASE'] || '',
            [ATTR_SERVER_ADDRESS]: process.env['SNOWFLAKE_ACCOUNT'] || '',
          },
        },
        async (span) => {
          logger.debug(undefined, 'snowflake_query', 'Executing query', {
            query_hash: queryHash,
            sql_preview: statement.substring(0, 100).replace(/\s+/g, ' ').trim(),
            bind_count: binds?.length || 0,
            circuit_state: this.circuitState,
          });

          const startTime = Date.now();
          // Set when this query's own timeout fires (below); read by the catch so a caller that set
          // `expectTimeout` can have its own deadline miss left out of the breaker count.
          let timedOut = false;

          try {
            // ensurePool is inside try so a pool-creation failure during a HALF_OPEN
            // probe is caught by the catch below and calls recordFailure(), preventing
            // probeInFlight from getting stuck.
            const pool = await this.ensurePool();
            const queryTimeoutMs = options?.timeout ?? SNOWFLAKE_CONFIG.DEFAULT_QUERY_TIMEOUT;

            // Race the full pool.use() + query execution against a per-query timeout.
            // This bounds event-loop exposure to a slow/unresponsive Snowflake regardless
            // of the pool's own acquire timeout — whichever fires first wins.
            //
            // The pool.use callback returns a Promise that settles inside the Snowflake
            // complete callback so generic-pool holds the connection until the statement
            // finishes, keeping pool accounting (max, maxWaitingClients, acquireTimeout)
            // accurate for in-flight queries.
            //
            // A statement still running when the timeout fires is cancelled, so its complete
            // callback fires with an error and the connection goes back to the pool instead of
            // being held until Snowflake finishes. A timeout while still waiting for a pooled
            // connection has no statement to cancel; `timedOut` makes the callback release that
            // connection at once, without executing, when it finally arrives. A statement is kept
            // for cancelling only while not `completed` (`complete` may fire synchronously, before
            // `execute` returns), so a statement that finished is never cancelled.
            let runningStatement: Pick<RowStatement, 'cancel'> | undefined;
            const executePromise = pool.use(
              (connection: Connection) =>
                new Promise<SnowflakeQueryResult<T>>((resolve, reject) => {
                  if (timedOut) {
                    reject(new Error(`Snowflake query timed out after ${queryTimeoutMs}ms`));
                    return;
                  }
                  let completed = false;
                  const statement = connection.execute({
                    sqlText,
                    binds: binds as any[],
                    fetchAsString: options?.fetchAsString,
                    complete: (err: SnowflakeError | undefined, stmt: RowStatement, rows: any[] | undefined) => {
                      completed = true;
                      runningStatement = undefined;
                      if (err) {
                        reject(err);
                      } else {
                        resolve({
                          rows: rows ?? [],
                          metadata: stmt.getColumns() ?? [],
                          statementHandle: stmt.getQueryId(),
                        });
                      }
                    },
                  });
                  if (!completed) {
                    runningStatement = statement;
                  }
                })
            );

            let timeoutHandle: ReturnType<typeof setTimeout>;
            const timeoutPromise = new Promise<never>((_, reject) => {
              timeoutHandle = setTimeout(() => {
                timedOut = true;
                reject(new Error(`Snowflake query timed out after ${queryTimeoutMs}ms`));
                this.cancelTimedOutStatement(runningStatement, queryHash, queryTimeoutMs);
              }, queryTimeoutMs);
            });

            let result: SnowflakeQueryResult<T>;
            try {
              result = await Promise.race([executePromise, timeoutPromise]);
            } finally {
              clearTimeout(timeoutHandle!);
            }

            const rowCount = Array.isArray(result?.rows) ? result.rows.length : 0;
            const poolStats = this.getPoolStats();

            span.setStatus({ code: SpanStatusCode.OK });
            span.setAttribute(ATTR_DB_RESPONSE_RETURNED_ROWS, rowCount);

            this.recordSuccess();

            logger.debug(undefined, 'snowflake_query', 'Query completed', {
              query_hash: queryHash,
              row_count: rowCount,
              duration_ms: Date.now() - startTime,
              pool_active: poolStats.activeConnections,
              pool_idle: poolStats.idleConnections,
            });

            return result;
          } catch (error) {
            // Expected schema-rollout errors still reject so callers can use their fallback,
            // but they must not emit error telemetry or count toward the global circuit breaker.
            // A caller that named an object exempts only that one: a missing CORE table in the same
            // statement is a genuine fault and must keep its error telemetry and breaker failure.
            const expectedObject = options?.expectMissingObject;
            // A list exempts only an error blaming one of its objects, as a single name does.
            const listedMissingObject =
              typeof expectedObject === 'object' ? expectedObject.find((name) => SnowflakeService.isMissingObjectError(error, name)) : undefined;
            const expectedMissing =
              expectedObject !== undefined &&
              expectedObject !== false &&
              (typeof expectedObject === 'object'
                ? listedMissingObject !== undefined
                : SnowflakeService.isMissingObjectError(error, typeof expectedObject === 'string' ? expectedObject : undefined));
            const expectedIdentifier = [options?.expectInvalidIdentifier ?? []].flat().find((identifier) => isInvalidIdentifierError(error, identifier));
            const expectedInvalidIdentifier = expectedIdentifier !== undefined;
            const poolQueueFull = isPoolQueueFullError(error);
            const invalidRowCount = isInvalidRowCountError(error);
            const valueConversion = isValueConversionError(error);
            // Any other compilation or data error Snowflake reports for this statement (see isStatementFaultError).
            const statementFault = isStatementFaultError(error);
            // Only a miss of this query's own timer: a timeout reported by the SDK or the pool is a Snowflake fault.
            const expectedTimeout = options?.expectTimeout === true && timedOut;

            if (expectedMissing || expectedInvalidIdentifier) {
              span.setStatus({ code: SpanStatusCode.OK });
              if (expectedMissing) {
                span.setAttribute('snowflake.expected_missing_object', typeof expectedObject === 'string' ? expectedObject : (listedMissingObject ?? true));
              }
              if (expectedInvalidIdentifier) {
                span.setAttribute('snowflake.expected_invalid_identifier', expectedIdentifier);
              }
              // `releaseProbe`, NOT `recordSuccess`. This query did not succeed; it hit an error the
              // caller said to expect. `recordSuccess` resets `consecutiveFailures` to 0 POD-WIDE, so
              // it would discard failures accumulated by unrelated queries. That is reachable: when
              // the address table and a core table are both gone, Snowflake blames the exempt object
              // on the scoped statement, so every uncached drawer request clears the count here and
              // then books a single failure on the unscoped retry — the threshold is never reached and
              // the breaker never opens through a real outage. `releaseProbe` leaves the count and the
              // state alone and only frees the HALF_OPEN probe slot, which is what an error that says
              // nothing about Snowflake's health should do.
              this.releaseProbe();
              logger.warning(undefined, 'snowflake_query', 'Query hit an expected schema compatibility error', {
                query_hash: queryHash,
                sql_preview: sqlText.substring(0, 100).replace(/\s+/g, ' ').trim(),
                err: error,
              });
            } else if (expectedTimeout) {
              // The caller set a deadline it expects to miss: the miss says the statement was slower
              // than that caller can wait, not that Snowflake is down, so it frees the HALF_OPEN probe slot without
              // booking a failure. Logged at warning by the caller, which knows why it set the deadline.
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.message : String(error),
              });
              span.setAttribute('snowflake.expected_timeout', true);
              this.releaseProbe();
            } else if (poolQueueFull) {
              // Local backpressure: the query never reached Snowflake, so counting it would let a
              // traffic burst open the breaker and fail every query for the reset window. Not logged
              // here: the rethrown 500 is logged once by apiErrorHandler, with pool stats in errorBody.
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.message : String(error),
              });
              span.setAttribute('snowflake.pool_queue_full', true);
              this.releaseProbe();
            } else if (invalidRowCount || valueConversion) {
              // Out-of-range LIMIT/OFFSET and unrecognized values are request/data faults, not Snowflake
              // outages. Leave the breaker untouched; the rethrown 500 is logged once by apiErrorHandler.
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.message : String(error),
              });
              span.setAttribute(invalidRowCount ? 'snowflake.invalid_row_count' : 'snowflake.value_conversion', true);
              this.releaseProbe();
            } else if (statementFault) {
              // Snowflake rejected this statement's text or binds. That says nothing about Snowflake's health, so
              // the breaker is left untouched and only the HALF_OPEN probe slot is freed.
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.message : String(error),
              });
              span.setAttribute('snowflake.statement_fault', true);
              this.releaseProbe();
              const statementFaultLog = {
                query_hash: queryHash,
                sql_preview: sqlText.substring(0, 100).replace(/\s+/g, ' ').trim(),
                statement_fault: true,
              };
              if (isCompilationFaultError(error)) {
                // Request input can't shape the SQL text, so this is a broken query or schema drift. It stays at error,
                // so alerting still sees it when a caller swallows the rethrown error.
                span.recordException(error instanceof Error ? error : new Error(String(error)));
                logger.error(undefined, 'snowflake_query', startTime, error instanceof Error ? error : new Error(String(error)), statementFaultLog);
              } else {
                // A value fault can come from a request bind, so it is logged at debug rather than as a channel request
                // input could flood; the rethrown 500 is logged once by apiErrorHandler.
                logger.debug(undefined, 'snowflake_query', 'Snowflake could not handle a value in the statement; not counted toward the circuit breaker', {
                  ...statementFaultLog,
                  err: error,
                });
              }
            } else {
              // Counts toward the breaker: connection, network, authentication, session, timeout, warehouse and pool
              // failures, anything unclassified, and lost access to an object or warehouse (isAccessLossError), which
              // can mean a revoked GRANT. `access_loss` lets an alert tell that last case apart.
              const accessLoss = isAccessLossError(error);
              span.setStatus({
                code: SpanStatusCode.ERROR,
                message: error instanceof Error ? error.message : String(error),
              });
              span.recordException(error instanceof Error ? error : new Error(String(error)));
              this.recordFailure();

              logger.error(undefined, 'snowflake_query', startTime, error instanceof Error ? error : new Error(String(error)), {
                query_hash: queryHash,
                sql_preview: sqlText.substring(0, 100).replace(/\s+/g, ' ').trim(),
                circuit_state: this.circuitState,
                consecutive_failures: this.consecutiveFailures,
                ...(accessLoss && { access_loss: true }),
              });
            }

            // Wrap Snowflake SDK errors in MicroserviceError for proper error handling. `message` keeps the SDK
            // text because callers match on it (isMissingObjectError / isInvalidIdentifierError); the client
            // only ever sees `clientMessage`. Never pass the `originalMessage` option or add `details`/`errors`/`error`
            // keys to `errorBody` here: MicroserviceError.toResponse forwards those to the browser.
            const errorMessage = error instanceof Error ? error.message : String(error);
            throw new MicroserviceError(`Snowflake query execution failed: ${errorMessage}`, 500, 'SNOWFLAKE_QUERY_ERROR', {
              clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
              operation: 'snowflake_query_execution',
              service: 'snowflake',
              errorBody: {
                query_hash: queryHash,
                duration_ms: Date.now() - startTime,
                ...(poolQueueFull && { pool_queue_full: true, pool: this.getPoolStats(), circuit_state: this.circuitState }),
              },
              originalError: error instanceof Error ? error : undefined,
            });
          } finally {
            span.end();
          }
        }
      );
    });
  }

  /**
   * Check if service is connected to Snowflake
   */
  public isConnected(): boolean {
    return this.pool !== null;
  }

  /**
   * Get connection pool statistics
   *
   * Maps generic-pool properties to our interface:
   * - borrowed → activeConnections (resources currently in use)
   * - available → idleConnections (unused resources in pool)
   * - pending → waitingRequests (callers waiting for a resource)
   * - size → totalConnections (total resources: borrowed + available)
   */
  public getPoolStats(): SnowflakePoolStats {
    if (!this.pool) {
      return {
        activeConnections: 0,
        idleConnections: 0,
        waitingRequests: 0,
        totalConnections: 0,
      };
    }

    return {
      activeConnections: this.pool.borrowed || 0,
      idleConnections: this.pool.available || 0,
      waitingRequests: this.pool.pending || 0,
      totalConnections: this.pool.size || 0,
    };
  }

  /**
   * Get lock manager statistics
   */
  public getLockStats(): LockStats {
    return this.lockManager.getStats();
  }

  /**
   * Get circuit breaker statistics for observability
   */
  public getCircuitStats(): SnowflakeCircuitStats {
    const msUntilProbe =
      this.circuitState === SnowflakeCircuitState.OPEN
        ? Math.max(0, SNOWFLAKE_CONFIG.CIRCUIT_BREAKER_RESET_TIMEOUT_MS - (Date.now() - this.lastFailureTime))
        : 0;

    return {
      state: this.circuitState,
      consecutiveFailures: this.consecutiveFailures,
      lastFailureTime: this.lastFailureTime,
      msUntilProbe,
    };
  }

  /**
   * Gracefully shutdown the service
   */
  public async shutdown(): Promise<void> {
    const startTime = logger.startOperation(undefined, 'snowflake_shutdown');

    // Shutdown lock manager
    this.lockManager.shutdown();

    // Drain connection pool
    if (this.pool) {
      try {
        // Race drain operation against timeout
        const drainPromise = this.pool.drain();
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('Pool drain timeout after 30 seconds')), 30000);
        });

        await Promise.race([drainPromise, timeoutPromise]);
        logger.success(undefined, 'snowflake_shutdown', startTime, {
          message: 'Snowflake connection pool drained successfully',
        });
      } catch (error) {
        logger.error(undefined, 'snowflake_shutdown', startTime, error instanceof Error ? error : new Error(String(error)));
      }

      this.pool = null;
    }
  }

  /**
   * Ensure connection pool exists with lazy initialization
   * @private
   */
  private async ensurePool(): Promise<Pool<Connection>> {
    // Return existing pool if valid
    if (this.pool) {
      return this.pool;
    }

    // If already creating pool, wait for it
    if (this.poolPromise) {
      return this.poolPromise;
    }

    // Create new pool with thread safety
    this.poolPromise = this.createPool();

    try {
      this.pool = await this.poolPromise;
      return this.pool;
    } catch (error) {
      // Reset promise on failure
      this.poolPromise = null;
      throw error;
    } finally {
      // Reset promise after completion
      this.poolPromise = null;
    }
  }

  /**
   * Create a new Snowflake connection pool
   * @private
   */
  private async createPool(): Promise<Pool<Connection>> {
    const startTime = logger.startOperation(undefined, 'snowflake_pool_creation');

    // Validate all required environment variables
    const requiredEnvVars = {
      SNOWFLAKE_ACCOUNT: process.env['SNOWFLAKE_ACCOUNT'],
      SNOWFLAKE_USER: process.env['SNOWFLAKE_USER'],
      SNOWFLAKE_ROLE: process.env['SNOWFLAKE_ROLE'],
      SNOWFLAKE_DATABASE: process.env['SNOWFLAKE_DATABASE'],
      SNOWFLAKE_WAREHOUSE: process.env['SNOWFLAKE_WAREHOUSE'],
      SNOWFLAKE_API_KEY: process.env['SNOWFLAKE_API_KEY'],
    };

    const missingVars = Object.entries(requiredEnvVars)
      .filter(([, value]) => !value)
      .map(([key]) => key);

    if (missingVars.length > 0) {
      const errorMessage = `Snowflake configuration error: Missing required environment variables: ${missingVars.join(', ')}`;
      logger.error(undefined, 'snowflake_pool_creation', startTime, new Error(errorMessage), {
        missing_variables: missingVars,
        all_required: Object.keys(requiredEnvVars),
      });
      throw new MicroserviceError(errorMessage, 500, 'SNOWFLAKE_CONFIG_ERROR', {
        operation: 'snowflake_pool_creation',
        service: 'snowflake',
        errorBody: {
          missing_variables: missingVars,
          all_required: Object.keys(requiredEnvVars),
        },
      });
    }

    const rawKey = requiredEnvVars.SNOWFLAKE_API_KEY!;
    const passphrase = process.env['SNOWFLAKE_PRIVATE_KEY_PASSPHRASE'];
    let privateKey: string;

    if (passphrase) {
      // Decrypt the encrypted private key in memory before passing to the SDK
      const privateKeyObject = crypto.createPrivateKey({ key: rawKey, format: 'pem', passphrase });
      privateKey = privateKeyObject.export({ format: 'pem', type: 'pkcs8' }) as string;
      logger.debug(undefined, 'snowflake_pool_creation', 'Using encrypted SNOWFLAKE_API_KEY with passphrase', {});
    } else {
      privateKey = rawKey;
      logger.debug(undefined, 'snowflake_pool_creation', 'Using SNOWFLAKE_API_KEY from environment variable', {});
    }

    // Pool configuration
    const minConnections = Number(process.env['SNOWFLAKE_MIN_CONNECTIONS']) || SNOWFLAKE_CONFIG.MIN_CONNECTIONS;
    const maxConnections = Number(process.env['SNOWFLAKE_MAX_CONNECTIONS']) || SNOWFLAKE_CONFIG.MAX_CONNECTIONS;

    const connectionOptions: ConnectionOptions = {
      account: requiredEnvVars.SNOWFLAKE_ACCOUNT!,
      username: requiredEnvVars.SNOWFLAKE_USER!,
      role: requiredEnvVars.SNOWFLAKE_ROLE!,
      authenticator: 'SNOWFLAKE_JWT',
      privateKey: privateKey,
      schema: 'PUBLIC',
      database: requiredEnvVars.SNOWFLAKE_DATABASE!,
      warehouse: requiredEnvVars.SNOWFLAKE_WAREHOUSE!,
      timeout: SNOWFLAKE_CONFIG.CONNECTION_TIMEOUT,
      // snowflake-sdk 3.4 turned OCSP off by default; CRL validation replaces it. ADVISORY rejects
      // a revoked certificate but not a CRL fetch or parse error, the same fail-open stance OCSP had.
      certRevocationCheckMode: 'ADVISORY',
    };

    const poolOptions: PoolOptions = {
      max: maxConnections,
      min: minConnections,
      // Validate connections before borrowing from pool to catch terminated connections
      testOnBorrow: true,
      // Check for idle connections every 30 seconds
      evictionRunIntervalMillis: 30000,
      // Close idle connections after 10 minutes
      idleTimeoutMillis: SNOWFLAKE_CONFIG.IDLE_TIMEOUT,
      // Maximum waiting clients when pool is exhausted
      maxWaitingClients: Number(process.env['SNOWFLAKE_MAX_WAITING_CLIENTS']) || SNOWFLAKE_CONFIG.MAX_WAITING_CLIENTS,
      // Timeout for acquiring a connection from pool
      acquireTimeoutMillis: SNOWFLAKE_CONFIG.CONNECTION_ACQUIRE_TIMEOUT,
    };

    try {
      const pool = createPool(connectionOptions, poolOptions);

      logger.success(undefined, 'snowflake_pool_creation', startTime, {
        min_connections: minConnections,
        max_connections: maxConnections,
        idle_timeout_ms: SNOWFLAKE_CONFIG.IDLE_TIMEOUT,
        acquire_timeout_ms: SNOWFLAKE_CONFIG.CONNECTION_ACQUIRE_TIMEOUT,
        test_on_borrow: true,
        account: requiredEnvVars.SNOWFLAKE_ACCOUNT,
        warehouse: requiredEnvVars.SNOWFLAKE_WAREHOUSE,
        database: requiredEnvVars.SNOWFLAKE_DATABASE,
      });

      return pool;
    } catch (error) {
      logger.error(undefined, 'snowflake_pool_creation', startTime, error instanceof Error ? error : new Error(String(error)), {
        account: requiredEnvVars.SNOWFLAKE_ACCOUNT,
      });
      // Wrap SDK errors in MicroserviceError for proper error handling
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new MicroserviceError(`Snowflake connection pool creation failed: ${errorMessage}`, 500, 'SNOWFLAKE_CONNECTION_ERROR', {
        clientMessage: SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE,
        operation: 'snowflake_pool_creation',
        service: 'snowflake',
        errorBody: {
          account: requiredEnvVars.SNOWFLAKE_ACCOUNT,
        },
        originalError: error instanceof Error ? error : undefined,
      });
    }
  }

  /**
   * Cancel a statement that outlived its per-query timeout, so Snowflake stops it and its complete callback releases the
   * pooled connection. Runs on the timer: a cancel failure is logged, never thrown. No statement (still waiting for a
   * connection, or already complete) does nothing.
   * @private
   */
  private cancelTimedOutStatement(statement: Pick<RowStatement, 'cancel'> | undefined, queryHash: string, timeoutMs: number): void {
    if (!statement) {
      return;
    }
    const warn = (err: unknown): void =>
      logger.warning(undefined, 'snowflake_query', 'Failed to cancel a timed-out query', { query_hash: queryHash, timeout_ms: timeoutMs, err });
    try {
      statement.cancel((err) => {
        if (err) warn(err);
      });
    } catch (error) {
      warn(error);
    }
  }

  /**
   * Throw immediately if the circuit is OPEN and the reset timeout hasn't elapsed.
   * Transitions OPEN → HALF_OPEN once the timeout passes, allowing one probe query.
   * @private
   */
  private checkCircuit(): void {
    if (this.circuitState === SnowflakeCircuitState.OPEN) {
      const elapsed = Date.now() - this.lastFailureTime;
      if (elapsed < SNOWFLAKE_CONFIG.CIRCUIT_BREAKER_RESET_TIMEOUT_MS) {
        const secondsLeft = Math.ceil((SNOWFLAKE_CONFIG.CIRCUIT_BREAKER_RESET_TIMEOUT_MS - elapsed) / 1000);
        throw new MicroserviceError(`Snowflake circuit breaker OPEN — retrying in ${secondsLeft}s`, 503, 'SNOWFLAKE_CIRCUIT_OPEN', {
          operation: 'circuit_breaker_check',
          service: 'snowflake',
          errorBody: {
            state: this.circuitState,
            consecutive_failures: this.consecutiveFailures,
            seconds_until_probe: secondsLeft,
          },
        });
      }
      this.circuitState = SnowflakeCircuitState.HALF_OPEN;
      logger.info(undefined, 'snowflake_circuit_breaker', 'Circuit transitioned to HALF_OPEN — probing connection', {
        consecutive_failures: this.consecutiveFailures,
      });
    }

    // Allow only one concurrent probe in HALF_OPEN — reject additional callers until
    // the in-flight probe settles so we don't stampede Snowflake during recovery.
    if (this.circuitState === SnowflakeCircuitState.HALF_OPEN && this.probeInFlight) {
      throw new MicroserviceError('Snowflake circuit breaker HALF_OPEN — probe already in flight', 503, 'SNOWFLAKE_CIRCUIT_OPEN', {
        operation: 'circuit_breaker_check',
        service: 'snowflake',
        errorBody: { state: this.circuitState },
      });
    }

    if (this.circuitState === SnowflakeCircuitState.HALF_OPEN) {
      this.probeInFlight = true;
    }
  }

  /**
   * Record a successful query — close the circuit if it was HALF_OPEN.
   * @private
   */
  private recordSuccess(): void {
    if (this.circuitState !== SnowflakeCircuitState.CLOSED) {
      logger.info(undefined, 'snowflake_circuit_breaker', 'Circuit closed — Snowflake connection recovered', {
        consecutive_failures: this.consecutiveFailures,
      });
    }
    this.consecutiveFailures = 0;
    this.probeInFlight = false;
    this.circuitState = SnowflakeCircuitState.CLOSED;
  }

  /**
   * Record a query failure that says nothing about Snowflake's health — the local pool rejected it, it
   * carried an out-of-range row count/unrecognized value, or it hit a schema-rollout error the caller
   * named through `expectMissingObject`/`expectInvalidIdentifier`. Leaves failure count and state
   * untouched, but frees the HALF_OPEN probe slot so the next caller can probe.
   *
   * Deliberately not `recordSuccess` for the expected-error cases: none of them is a successful query, and
   * resetting the shared count would discard failures booked by unrelated queries. A HALF_OPEN probe that
   * ends here therefore stays HALF_OPEN, waiting for a real success to close the circuit.
   * @private
   */
  private releaseProbe(): void {
    this.probeInFlight = false;
  }

  /**
   * Record a failed query — open the circuit after reaching the failure threshold,
   * or immediately if the circuit was already HALF_OPEN (probe failed).
   * @private
   */
  private recordFailure(): void {
    this.consecutiveFailures++;
    this.lastFailureTime = Date.now();
    this.probeInFlight = false;

    const shouldOpen = this.circuitState === SnowflakeCircuitState.HALF_OPEN || this.consecutiveFailures >= SNOWFLAKE_CONFIG.CIRCUIT_BREAKER_FAILURE_THRESHOLD;

    if (shouldOpen) {
      this.circuitState = SnowflakeCircuitState.OPEN;
      logger.error(
        undefined,
        'snowflake_circuit_breaker',
        this.lastFailureTime,
        new Error('Snowflake circuit breaker OPENED — failing fast until recovery probe succeeds'),
        {
          consecutive_failures: this.consecutiveFailures,
          threshold: SNOWFLAKE_CONFIG.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
          reset_timeout_ms: SNOWFLAKE_CONFIG.CIRCUIT_BREAKER_RESET_TIMEOUT_MS,
        }
      );
    }
  }

  /**
   * Validate that a query is read-only
   * Blocks INSERT, UPDATE, DELETE, DROP, CREATE, ALTER, TRUNCATE, MERGE anywhere in query
   * This includes write operations inside CTEs (Common Table Expressions)
   * @private
   */
  private validateReadOnlyQuery(sqlText: string): void {
    const normalizedSql = sqlText.trim().toUpperCase();

    // Block write operations ANYWHERE in the query (including inside CTEs)
    // Using \b for word boundaries to avoid false positives in identifiers
    const writePatterns = [
      /\bINSERT\s+INTO\b/i,
      /\bUPDATE\s+/i,
      /\bDELETE\s+FROM\b/i,
      /\bDROP\s+/i,
      /\bCREATE\s+/i,
      /\bALTER\s+/i,
      /\bTRUNCATE\s+/i,
      /\bMERGE\s+INTO\b/i,
      /\bGRANT\s+/i,
      /\bREVOKE\s+/i,
      /\bEXECUTE\s+/i,
      /\bCALL\s+/i,
    ];

    for (const pattern of writePatterns) {
      if (pattern.test(normalizedSql)) {
        logger.warning(undefined, 'snowflake_validation', 'Blocked query with write operation (including CTEs)', {
          sql_preview: normalizedSql.substring(0, 100),
          matched_pattern: pattern.toString(),
        });
        throw new Error('Only SELECT queries are allowed. Write operations detected.');
      }
    }

    // Ensure query starts with SELECT or WITH (for CTEs). Leading comments are skipped so a query can be documented
    // above its SELECT; the write-operation scan above already covers the whole text, comments included.
    const statementStart = this.stripLeadingComments(normalizedSql);
    if (!/^SELECT\b/i.test(statementStart) && !/^WITH\b/i.test(statementStart)) {
      logger.warning(undefined, 'snowflake_validation', 'Blocked non-SELECT query (not starting with SELECT or WITH)', {
        sql_preview: normalizedSql.substring(0, 100),
      });
      throw new Error('Only SELECT queries are allowed');
    }
  }

  /**
   * Drop the whitespace, `--` line comments and slash-star block comments that precede a statement. An unterminated
   * block comment is left in place, so the caller's SELECT/WITH check still rejects it.
   * @private
   */
  private stripLeadingComments(sql: string): string {
    return sql.replace(/^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, '');
  }

  /**
   * Reject a statement carrying more than SNOWFLAKE_CONFIG.MAX_BIND_VARIABLES binds (400).
   * Bind count scales with caller-supplied filter lists, and Snowflake rejects an oversized statement as a
   * compilation error — a request fault that must not reach the pod-wide circuit breaker.
   * @private
   */
  private validateBindCount(binds: (Bind | Date)[] | undefined): void {
    const bindCount = binds?.length ?? 0;
    if (bindCount <= SNOWFLAKE_CONFIG.MAX_BIND_VARIABLES) {
      return;
    }
    throw new MicroserviceError(
      `Snowflake statement has ${bindCount} bind variables (max ${SNOWFLAKE_CONFIG.MAX_BIND_VARIABLES})`,
      400,
      'SNOWFLAKE_TOO_MANY_BINDS',
      {
        clientMessage: 'Too many filter values in this request. Narrow the selection and try again.',
        operation: 'snowflake_bind_validation',
        service: 'snowflake',
        errorBody: { bind_count: bindCount, max_bind_count: SNOWFLAKE_CONFIG.MAX_BIND_VARIABLES },
      }
    );
  }

  /**
   * Reject a statement whose binds are not all scalars (string, number, boolean, null or Date) with a 400.
   * A query parameter repeated or sent with brackets (`?slug[]=a`, `?slug[k]=a`) parses to an array or object,
   * and a handler that casts it to string passes it through. An array in the first position switches the SDK to
   * array binding, which Snowflake rejects as a compilation error. That is a request fault, so it must not reach
   * the pod-wide circuit breaker. Only the index and type of the bind are reported, never its value.
   * @private
   */
  private validateBindValues(binds: (Bind | Date)[] | undefined): void {
    const index = binds?.findIndex((bind) => !this.isScalarBind(bind)) ?? -1;
    if (index === -1) {
      return;
    }
    const bind: unknown = binds?.[index];
    throw new MicroserviceError(`Snowflake bind at index ${index} is not a scalar value`, 400, 'SNOWFLAKE_INVALID_BIND', {
      clientMessage: 'Invalid request parameters. Check the request and try again.',
      operation: 'snowflake_bind_validation',
      service: 'snowflake',
      errorBody: { bind_index: index, bind_type: Array.isArray(bind) ? 'array' : typeof bind },
    });
  }

  private isScalarBind(bind: unknown): boolean {
    return bind === null || bind instanceof Date || typeof bind === 'string' || typeof bind === 'number' || typeof bind === 'boolean';
  }
}
