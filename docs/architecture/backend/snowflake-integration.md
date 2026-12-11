# Snowflake Integration

## 🚀 Overview

The LFX One application integrates with **Snowflake** for read-only analytical queries against the DBT (Data Build Tool) data warehouse. This integration provides high-performance data access with enterprise-grade security, connection pooling, and intelligent query deduplication to optimize resource utilization and reduce costs.

### Key Features

- **Read-Only Access**: Multi-layer enforcement ensures only SELECT queries execute
- **SQL Injection Protection**: Parameterized queries with strict validation
- **Connection Pooling**: Efficient resource management with configurable pool sizing
- **Query Deduplication**: Intelligent fetch lock prevents duplicate execution of identical queries
- **Private Key Authentication**: Secure JWT-based authentication
- **Future-Ready**: Redis-ready architecture for distributed locking across service instances

## 🏗 Architecture

### Snowflake Integration Pattern

```text
LFX One ←→ Snowflake Service ←→ Connection Pool ←→ Snowflake DBT
    ↓              ↓                    ↓                ↓
Analytics      Query             Connection        Data
Services    Deduplication         Management      Warehouse
               (Lock Manager)
```

### Core Components

- **Snowflake Service** (`/server/services/snowflake.service.ts`): Main service managing queries, pooling, and security
- **Lock Manager** (`/server/utils/lock-manager.ts`): Query deduplication utility with in-memory and Redis strategies
- **Connection Pool**: Snowflake SDK managed pool for concurrent query execution
- **Shared Interfaces** (`@lfx-one/shared`): TypeScript interfaces, constants, and enums

## 🔧 Implementation Details

### Snowflake Service Architecture

```typescript
export class SnowflakeService {
  private pool: Pool<Connection> | null = null;
  private poolPromise: Promise<Pool<Connection>> | null = null;
  private lockManager: LockManager;

  public constructor() {
    // Lazy initialization - pool created on first query
    const lockStrategy = (process.env['SNOWFLAKE_LOCK_STRATEGY'] || 'memory') as SnowflakeLockStrategy;
    this.lockManager = new LockManager(lockStrategy);
  }
}
```

## 🏊 Connection Pooling

### Pool Configuration

The service uses Snowflake SDK's connection pooling for efficient resource management:

```typescript
private async createPool(): Promise<Pool<Connection>> {
  // Method 1: Try direct env var first (for containerized deployments)
  let privateKey: string | undefined = process.env['SNOWFLAKE_API_KEY'];

  // Method 2: Fall back to rsa_key.p8 file in app root (same location as .env)
  if (!privateKey) {
    const privateKeyPath = path.join(__dirname, '../../../rsa_key.p8');

    if (!existsSync(privateKeyPath)) {
      throw new Error('Either SNOWFLAKE_API_KEY or rsa_key.p8 file must be present');
    }

    const privateKeyFile = readFileSync(privateKeyPath);

    const privateKeyObject = crypto.createPrivateKey({
      key: privateKeyFile,
      format: 'pem',
      passphrase: process.env['SNOWFLAKE_PRIVATE_KEY_PASSPHRASE'],
    });

    privateKey = privateKeyObject.export({
      format: 'pem',
      type: 'pkcs8',
    }) as string;
  }

  const connectionOptions: ConnectionOptions = {
    account: process.env['SNOWFLAKE_ACCOUNT'] as string,
    username: process.env['SNOWFLAKE_USER'] as string,
    role: process.env['SNOWFLAKE_ROLE'] as string,
    authenticator: 'SNOWFLAKE_JWT',
    privateKey: privateKey,
    schema: 'PUBLIC', // Hardcoded schema
    database: process.env['SNOWFLAKE_DATABASE'] as string,
    warehouse: process.env['SNOWFLAKE_WAREHOUSE'] as string,
    timeout: SNOWFLAKE_CONFIG.CONNECTION_TIMEOUT,
  };

  const poolOptions: PoolOptions = {
    max: Number(process.env['SNOWFLAKE_MAX_CONNECTIONS']) || SNOWFLAKE_CONFIG.MAX_CONNECTIONS,
    min: Number(process.env['SNOWFLAKE_MIN_CONNECTIONS']) || SNOWFLAKE_CONFIG.MIN_CONNECTIONS,
  };

  const pool = createPool(connectionOptions, poolOptions);

  return pool;
}
```

### Pool Benefits

- **Concurrent Execution**: Multiple queries execute simultaneously without blocking
- **Resource Optimization**: Reuses connections instead of creating new ones
- **Auto-Management**: SDK handles connection health, timeouts, and lifecycle
- **Graceful Degradation**: Configurable behavior when pool exhausted

### Pool Monitoring

The Snowflake SDK uses the `generic-pool` library which exposes the following properties:

- **`borrowed`** - Resources currently in use
- **`available`** - Unused resources in the pool
- **`pending`** - Callers waiting to acquire a resource
- **`size`** - Total resources (borrowed + available)

```typescript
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

  // Snowflake SDK uses generic-pool which exposes: borrowed, available, pending, size
  const poolAny = this.pool as any;

  return {
    activeConnections: poolAny.borrowed || 0,
    idleConnections: poolAny.available || 0,
    waitingRequests: poolAny.pending || 0,
    totalConnections: poolAny.size || 0,
  };
}
```

## 🔒 Query Deduplication (Fetch Lock)

### Problem Statement

When multiple callers request the same data simultaneously (cache stampede), we want to execute the query once and share the result rather than hitting Snowflake multiple times with identical queries.

### Solution Architecture

```text
Request 1 (SELECT * FROM projects WHERE id = '123') ──┐
                                                       ├──> Query Hash ──> Check Lock
Request 2 (SELECT * FROM projects WHERE id = '123') ──┤         ↓              ↓
                                                       │    [abc123hash]   Lock Exists?
Request 3 (SELECT * FROM projects WHERE id = '123') ──┘         ↓              ↓
                                                            If EXISTS:     If NEW:
                                                            Return         Execute Query
                                                            Existing       Store Promise
                                                            Promise        Share Result
                                                                ↓              ↓
                                                            All requests get same result
```

### Query Hash Generation

```typescript
// In lock-manager.ts
public hashQuery(sqlText: string, binds?: (Bind | Date)[]): string {
  const normalized = {
    sql: sqlText.trim().toLowerCase().replace(/\s+/g, ' '),
    binds: this.normalizeBinds(binds),
  };

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(normalized))
    .digest('hex');
}

private normalizeBinds(binds?: (Bind | Date)[]): Bind[] {
  if (!binds) return [];

  return binds.map((bind) => {
    if (bind instanceof Date) {
      return bind.toISOString();
    }
    return bind;
  });
}
```

### Lock Manager Implementation

```typescript
// /server/utils/lock-manager.ts
export class LockManager {
  private strategy: SnowflakeLockStrategy;
  private memoryLocks: Map<string, LockEntry>;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(strategy: SnowflakeLockStrategy = SnowflakeLockStrategy.MEMORY) {
    this.strategy = strategy;
    this.memoryLocks = new Map();

    if (strategy === SnowflakeLockStrategy.MEMORY) {
      this.startCleanup();
    }

    // Future Redis integration:
    // if (strategy === SnowflakeLockStrategy.REDIS) {
    //   this.redisClient = new Redis(process.env['REDIS_URL']);
    // }
  }

  async executeLocked<T>(key: string, executor: () => Promise<T>): Promise<T> {
    if (this.strategy === SnowflakeLockStrategy.MEMORY) {
      return this.executeLockedMemory(key, executor);
    }

    // Future Redis implementation:
    // return this.executeLockedRedis(key, executor);

    throw new Error(`Unsupported lock strategy: ${this.strategy}`);
  }

  private async executeLockedMemory<T>(key: string, executor: () => Promise<T>): Promise<T> {
    const existing = this.memoryLocks.get(key);

    if (existing) {
      // Query already executing - wait for it
      existing.waiters++;
      serverLogger.info(
        {
          query_hash: key,
          waiters: existing.waiters,
          is_dedupe_hit: true,
        },
        'Query deduplication hit - reusing existing execution'
      );
      return existing.promise;
    }

    // New query - execute and store
    const promise = executor();
    const lockEntry: LockEntry = {
      promise,
      timestamp: Date.now(),
      waiters: 0,
    };

    this.memoryLocks.set(key, lockEntry);

    try {
      const result = await promise;
      return result;
    } finally {
      // Clean up lock after execution
      setTimeout(() => {
        this.memoryLocks.delete(key);
      }, SNOWFLAKE_CONFIG.LOCK_TTL_BUFFER);
    }
  }
}
```

### Memory Management

The in-memory lock manager automatically cleans up stale locks:

```typescript
private startCleanup(): void {
  this.cleanupInterval = setInterval(() => {
    const now = Date.now();
    const maxAge = SNOWFLAKE_CONFIG.DEFAULT_QUERY_TIMEOUT + SNOWFLAKE_CONFIG.LOCK_TTL_BUFFER;

    for (const [key, entry] of this.memoryLocks.entries()) {
      if (now - entry.timestamp > maxAge) {
        this.memoryLocks.delete(key);
        serverLogger.info({ query_hash: key }, 'Cleaned up stale lock');
      }
    }
  }, SNOWFLAKE_CONFIG.LOCK_CLEANUP_INTERVAL);
}
```

### Lock Statistics

```typescript
public getStats(): LockStats {
  return {
    activeLocks: this.memoryLocks.size,
    totalHits: this.totalHits,
    totalMisses: this.totalMisses,
    deduplicationRate: this.totalHits + this.totalMisses > 0
      ? (this.totalHits / (this.totalHits + this.totalMisses)) * 100
      : 0,
  };
}
```

### Related: per-caller request coalescing (`single-flight.ts`)

`apps/lfx-one/src/server/utils/single-flight.ts` applies the same in-flight deduplication to the per-caller Org Lens caches (committee/board seats and the merged People directory, GH-1906), whose producers can outlive their own 30-second cache entry. It is a separate primitive rather than a `LockManager` instance for two reasons:

- **Its keys carry a username.** Coalescing keys are `{namespace}:{username}:{orgUid}`, and `LockManager` logs its raw key as `query_hash` on every hit and miss.
- **Its stale-lock sweep is sized for Snowflake.** `LockManager` expires entries on an interval derived from Snowflake query timeouts, not from these upstreams.

Like `LockManager`, it is in-process and per replica, holds a promise only while it is pending, and drops the entry when the promise settles, so a rejection is never replayed.

Separately from the choice of primitive, callers go through `coalescePerUserOrgFetch`, which fails closed per principal: it never coalesces an empty or non-filter-safe username or org uid — the same predicates `buildPerUserOrgKey` uses — so one caller's permission-filtered result can never be handed to another. Such callers fetch directly instead.

## 🛡️ Security Features

### SQL Injection Protection

The service uses multiple layers of protection against SQL injection:

#### 1. Parameterized Queries (Primary Defense)

```typescript
public async execute<T = any>(
  sqlText: string,
  binds?: (Bind | Date)[],
  options?: SnowflakeQueryOptions
): Promise<SnowflakeQueryResult<T>> {
  // Validate read-only
  this.validateReadOnlyQuery(sqlText);

  // Generate query hash for deduplication
  const queryHash = this.lockManager.hashQuery(sqlText, binds);

  // Execute with lock to prevent duplicate queries
  return this.lockManager.executeLocked(queryHash, async () => {
    const pool = await this.ensurePool();

    const result: any = await new Promise((resolve, reject) => {
      pool.use(async (connection: Connection) => {
        connection.execute({
          sqlText,
          binds: binds as any[], // ← Parameterized binds prevent injection
          fetchAsString: options?.fetchAsString,
          complete: (err: SnowflakeError | undefined, stmt: RowStatement, rows: any[] | undefined) => {
            if (err) {
              reject(err);
            } else {
              resolve({
                rows,
                metadata: stmt.getColumns(),
                statementHandle: stmt.getQueryId(),
              });
            }
          },
        });
      });
    });

    return result as SnowflakeQueryResult<T>;
  });
}
```

#### 2. Read-Only Validation (Secondary Defense)

The service validates queries are read-only by checking for write operations **anywhere** in the query, including inside CTEs (Common Table Expressions):

```typescript
/**
 * Validate that a query is read-only
 * Blocks INSERT, UPDATE, DELETE, DROP, CREATE, ALTER, TRUNCATE, MERGE anywhere in query
 * This includes write operations inside CTEs (Common Table Expressions)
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
      serverLogger.error(
        {
          sql_preview: normalizedSql.substring(0, 100),
          matched_pattern: pattern.toString(),
        },
        'Blocked query with write operation (including CTEs)'
      );
      throw new Error('Only SELECT queries are allowed. Write operations detected.');
    }
  }

  // Ensure query starts with SELECT or WITH (for CTEs). Leading comments are skipped so a query can be documented
  // above its SELECT; the write-operation scan above already covers the whole text, comments included.
  const statementStart = this.stripLeadingComments(normalizedSql);
  if (!/^SELECT\b/i.test(statementStart) && !/^WITH\b/i.test(statementStart)) {
    throw new Error('Only SELECT queries are allowed');
  }
}

// Drops the whitespace, `--` line comments and block comments that precede a statement. `execute()` uses the same
// helper to name its trace span, so a commented query is not traced as `--`.
private stripLeadingComments(sql: string): string {
  return sql.replace(/^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, '');
}
```

**Security Enhancement**: This validation prevents CTE-based bypass attempts like:

```sql
-- ❌ BLOCKED: Write operation inside CTE
WITH updated AS (
  UPDATE users SET active = false RETURNING *
)
SELECT * FROM updated;

-- ✅ ALLOWED: Read-only retrieval CTE
WITH active_users AS (
  SELECT user_id, display_name
  FROM users
  WHERE is_active = TRUE
)
SELECT user_id, display_name FROM active_users;
```

The validation uses word boundaries (`\b`) to avoid false positives while catching write operations anywhere in the query text.

#### 3. Database-Level Permissions (Tertiary Defense)

The Snowflake role used by the service should have SELECT-only permissions:

```sql
-- Snowflake DBA Setup
GRANT USAGE ON DATABASE analytics_db TO ROLE lfx_one_reader;
GRANT USAGE ON SCHEMA analytics_db.dbt TO ROLE lfx_one_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics_db.dbt TO ROLE lfx_one_reader;
GRANT SELECT ON FUTURE TABLES IN SCHEMA analytics_db.dbt TO ROLE lfx_one_reader;

-- Revoke any write permissions
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA analytics_db.dbt FROM ROLE lfx_one_reader;
```

### Private Key Authentication

The service uses JWT-based authentication with RSA key pairs:

#### Key Generation

```bash
# Generate private key
openssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out snowflake_rsa_key.p8 -nocrypt

# Generate public key
openssl rsa -in snowflake_rsa_key.p8 -pubout -out snowflake_rsa_key.pub

# Get public key fingerprint for Snowflake
openssl rsa -pubin -in snowflake_rsa_key.pub -outform DER | openssl dgst -sha256 -binary | openssl enc -base64
```

#### Snowflake Configuration

```sql
-- Add public key to Snowflake user
ALTER USER lfx_one_service_user SET RSA_PUBLIC_KEY='MIIBIjANBgk...';
```

#### Service Configuration

The service supports two authentication methods:

**Method 1: Direct API Key** (recommended for containers/Docker)

```typescript
// Set in environment variable
SNOWFLAKE_API_KEY = your - private - key - here;
```

**Method 2: File-based** (recommended for local development)

```typescript
// Place rsa_key.p8 file in app root directory (apps/lfx-one/)
// Service automatically looks for it at: path.join(__dirname, '../../../rsa_key.p8')
// Optional passphrase can be set via:
SNOWFLAKE_PRIVATE_KEY_PASSPHRASE = your_passphrase;
```

## ⚙️ Configuration

### Environment Variables

```bash
############### SNOWFLAKE CONFIG ###############
# Snowflake Connection Configuration
# Account identifier in format: orgname-accountname
SNOWFLAKE_ACCOUNT=
SNOWFLAKE_USER=
SNOWFLAKE_WAREHOUSE=
SNOWFLAKE_DATABASE=
SNOWFLAKE_ROLE=

# Snowflake Authentication (choose one method)
# Method 1: Direct API Key (recommended for containers/Docker)
# SNOWFLAKE_API_KEY=your-private-key-here

# Method 2: Private Key File (recommended for local development)
# Place rsa_key.p8 file in app root directory (same location as .env)
# The service will automatically detect and use it
# SNOWFLAKE_PRIVATE_KEY_PASSPHRASE=your-passphrase-here

# Optional: Connection Pool Configuration (defaults shown)
# SNOWFLAKE_MIN_CONNECTIONS=2
# SNOWFLAKE_MAX_CONNECTIONS=10

# Optional: Lock Strategy for Query Deduplication (defaults to 'memory')
# SNOWFLAKE_LOCK_STRATEGY=memory
############### END SNOWFLAKE CONFIG ###############

# Redis (future - for distributed locking)
# REDIS_URL=redis://localhost:6379
```

**Example values shown above are for development environment. For production:**

- Use production account identifier
- Configure appropriate warehouse size
- Use production-specific role with audited permissions
- Store private keys in secure secrets management (Kubernetes Secrets, AWS Secrets Manager, etc.)

### Configuration Constants

```typescript
// packages/shared/src/constants/snowflake.constant.ts
export const SNOWFLAKE_CONFIG = {
  // Timeouts
  DEFAULT_QUERY_TIMEOUT: 60000, // 60 seconds
  CONNECTION_TIMEOUT: 30000, // 30 seconds

  // Pool configuration
  MIN_CONNECTIONS: 2,
  MAX_CONNECTIONS: 10,

  // Lock management
  LOCK_CLEANUP_INTERVAL: 60000, // 60 seconds
  LOCK_TTL_BUFFER: 5000, // 5 seconds

  // Retry
  MAX_RETRIES: 3,
} as const;
```

## 📦 TypeScript Interfaces

### Core Interfaces

```typescript
// packages/shared/src/interfaces/snowflake.interface.ts
import type { Column, DataType } from 'snowflake-sdk';

export interface SnowflakeQueryResult<T> {
  rows: T[];
  metadata: Column[]; // Using SDK's Column type
  statementHandle?: string;
}

export interface SnowflakeQueryOptions {
  timeout?: number;
  fetchAsString?: DataType[]; // SDK's DataType enum for type conversion
}

export interface SnowflakePoolStats {
  activeConnections: number;
  idleConnections: number;
  waitingRequests: number;
  totalConnections: number;
}

export interface LockStats {
  activeLocks: number;
  totalHits: number;
  totalMisses: number;
  deduplicationRate: number; // Percentage
}

interface LockEntry {
  promise: Promise<any>;
  timestamp: number;
  waiters: number;
}
```

### Enums

```typescript
// packages/shared/src/enums/snowflake.enum.ts

export enum SnowflakeLockStrategy {
  MEMORY = 'memory',
  REDIS = 'redis',
}
```

## 🔗 Service Integration

### Using the Snowflake Service

The `SnowflakeService` provides a simple, secure interface for executing read-only analytical queries:

```typescript
import { SnowflakeService } from '../services/snowflake.service';
import type { Bind } from 'snowflake-sdk';

export class AnalyticsController {
  private snowflakeService: SnowflakeService | null = null;

  /**
   * Lazy initialization of SnowflakeService
   */
  private getSnowflakeService(): SnowflakeService {
    if (!this.snowflakeService) {
      this.snowflakeService = new SnowflakeService();
    }
    return this.snowflakeService;
  }

  /**
   * Example: Query user activity data
   */
  async getUserActivity(userEmail: string, startDate: Date) {
    // Execute parameterized query with automatic connection pooling and deduplication
    const result = await this.getSnowflakeService().execute<ActivityRow>(
      `SELECT
        activity_date,
        activity_count
      FROM analytics_db.user_activity
      WHERE email = ?
        AND activity_date >= ?
      ORDER BY activity_date ASC`,
      [userEmail, startDate] // Date objects are automatically normalized
    );

    return result.rows;
  }
}
```

### Best Practices for Callers

1. **Lazy Initialization**: Create `SnowflakeService` instances on-demand to avoid startup overhead
2. **Parameterized Queries**: Always use `?` placeholders with bind parameters - never concatenate user input. `LIMIT`/`OFFSET` are the one exception — Snowflake cannot bind them — so interpolate only values bounded by `parseOffsetPagination` (HTTP layer) or `clampInteger` (service layer), capped at `MAX_SNOWFLAKE_PAGINATION_PAGE` (see Common Issues §5). Cap caller-supplied lists that expand into `IN (?, …)` at the HTTP layer too (400 above a small fixed count, e.g. `CONTRIBUTIONS_MAX_FILTER_VALUES`), since bind count grows with list length (see Common Issues §6)
3. **Date Handling**: Pass `Date` objects directly as bind parameters - they're automatically converted to ISO strings
4. **Type Safety**: Define TypeScript interfaces for query result rows
5. **Error Handling**: Catch and handle Snowflake-specific errors appropriately. Errors from `SnowflakeService` already carry the generic `SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE` as `clientMessage`; replace it with a more specific one if needed, never with the SDK text or `message`
6. **Query Optimization**: Use specific column selection, appropriate WHERE clauses, and leverage Snowflake features
7. **Logic Ownership**: Define metrics and reusable transformations in [`lf-dbt`](https://github.com/linuxfoundation/lf-dbt); application queries retrieve the modeled columns

### OCG Meetup Display and Routing Identity

`MeetupsService` consumes `COMMUNITY` for display and Community filters, and `COMMUNITY_SLUG` for the community URL segment in both Upcoming and Past queries. Despite its column name, `COMMUNITY_SLUG` is the raw OCG source `community.name`, not a normalized display label: the [pinned OCG event handler](https://github.com/cncf/open-community-groups/blob/e12e92a5b0b84be824449f7cef2a5b7490e70f73/ocg-server/src/handlers/event.rs#L63-L77) resolves it through an [exact source-name lookup](https://github.com/cncf/open-community-groups/blob/e12e92a5b0b84be824449f7cef2a5b7490e70f73/database/migrations/functions/community/get_community_id_by_name.sql#L4-L7). The mapper preserves canonical case and encodes each community, group and event segment once, returning the existing `MyMeetup.url` contract.

The warehouse contract is supplied by [dbt prerequisite #3330](https://github.com/linuxfoundation/lfx-self-serve/issues/3330), implemented in `lf-dbt`. Deploy and refresh it before deploying the consumer: both `OCG_UPCOMING_MEETUPS` and `OCG_PAST_MEETUPS` in the configured `MEETUPS_SNOWFLAKE_SCHEMA` (default `ANALYTICS.PLATINUM_LFX_ONE`) must expose populated `COMMUNITY_SLUG` values matching canonical source names. Verify column metadata, canonical completeness and non-personal source-address comparisons before rollout. Missing, null or whitespace-only canonical values use the existing malformed-row behavior: warn and drop the row without a display-name fallback, while retaining the warehouse total count. Upstream completeness checks are required to keep this an exceptional data-quality path.

### Project Lens Participating Organizations

`ProjectParticipatingOrgsService` reads `PROJECT_PARTICIPATING_ORGS` and `PROJECT_PARTICIPATING_ORGS_SUMMARY` in `resolveLfxOnePlatinumSchema()` (lf-dbt `project_lens` models) for `GET /api/projects/:slug/participating-orgs{,/summary,/export,/org-lens-links}`. `requireExecutiveOrLFStaff` runs first on every route: slug format (400); LF Staff pass; everyone without the executive-director persona gets 403 (`DASHBOARD_ACCESS_REQUIRED`); for an executive director the slug is resolved to a project uid (a lookup outage → 503 `ACCESS_CHECK_UNAVAILABLE`, an unknown project → 404) and the ED passes only for a project that is, or sits under, a foundation they direct (the parent chain is read with metadata-only reads and fails closed: an unreadable ancestor ends the climb as out of scope, so 403); an ED persona with no scoped projects (e.g. a root writer who is not LF Staff) gets 403 with no project lookups, since the page is view-only and write grants play no part. A failed read of the requested project is likewise a 503 unless upstream gave a definite answer below 500. `requireProjectParticipatingOrgsAccess` then gates every route in order: slug format (400), slug → project uid over NATS (an unknown slug or a `{"error":"not_found"}` reply → 404; a NATS timeout or any other lookup error → 503, except that `getProjectIdBySlug` reports NATS no-responders as not-found, so that one outage answers 404), strict FGA `project#viewer` (false → 403, authorizer failure → 503). The reads stay keyed by `project_slug`: the warehouse carries Salesforce project ids rather than v2 uids, so the slug is the key both sides share. On a foundation's own project the list holds every current member of the foundation in every range, contributing or not (zero commits when inactive), so the Members tab and `members_count` are the full roster; `orgs_count` (the Contributing Orgs tile) counts companies with activity only, the Members tile names `contributing_members_count` beneath the roster count (so contributing members plus non-members equal Contributing Orgs), and the All tab counts members plus non-members. The list and export take `contribution=contributing|not_contributing` (omitted for All), filtering on the modeled `commits` / `contributors` counts; only a foundation's own project lists members without activity, so the page offers it only there, and not on Non-Members. The list returns the page, filtered total and foundation slug in one totals-`LEFT JOIN`-page query; sort keys map to allowlisted expressions (tier ranks members only; `commits_change` / `contributors_change` are columns modeled in lf-dbt, NULL for All Time or a zero baseline, never computed in the BFF; names sort and display trimmed), every key `NULLS LAST` both ways, and ties break on `commits DESC, participant_key ASC`. Summary and list pages carry no per-caller data, so they are shared-cached in Valkey per project under `project-participating-orgs-sf:v2` for an hour (`withProjectParticipatingOrgsCache`, keyed on every query dimension after clamping); the gate still runs on every request. Org Lens links are per caller and resolved separately: `/org-lens-links?accountIds=` takes the shown page's member account ids (canonical, at most one max page) and answers the subset `filterConfirmedReadableAccountIds` confirms (`Cache-Control: private, no-store`); an authorizer failure answers no links, so member names show the no-access hint instead of the list failing. The page asks for it only in the browser, after the rows render, so this page's own reads never hold server rendering on the caller's grant roster. The CSV export reads one row past `PROJECT_PARTICIPATING_ORGS_EXPORT_MAX_ROWS` to set `X-Export-Truncated: true`, and answers 204 when nothing matches.

`FoundationParticipatingOrgsService` (Foundation Lens → Participating Companies, `GET /api/foundation-participating-orgs{,/summary,/projects,/breakdown,/export}`) reads the same `PROJECT_PARTICIPATING_ORGS` table through `FoundationParticipatingOrgsSnowflakeSource`, filtering on `foundation_slug` and `time_range` (the page offers the table's ranges: `12mo`, `90d`, `30d`, `all`). The model fans each project's activity out to its ancestors, so the foundation's own project row (`project_id = foundation_id`) already carries each company's foundation-wide commits and distinct contributors, with the previous-period change from the same build; the BFF never sums contributor counts across projects and never reads person keys. A foundation costs two queries per range (the foundation's own row per company, and the project list), shared-cached for an hour in the `foundation-participating-orgs-sf:v1` namespace; a project scope or a company breakdown is one more cached line read in the same namespace; the foundation-scope by-project CSV reads its matching companies' lines uncached, bounded by `FOUNDATION_PARTICIPATING_ORGS_EXPORT_MAX_ROWS + 1`, and a project-scoped CSV reuses the project lines the table already read. The table has no maturity stage or other-membership data, so the project picker is one group and the other-membership badge is empty.

### Example with Dynamic Retrieval Filters

Application services own retrieval concerns, not metric definitions. Columns such as `event_count` and `total_value` must already be defined and tested in an `lf-dbt` model. Embedded SQL may add parameterized filters, sorting, and pagination without recalculating those values. See the canonical [Snowflake SQL review rule](../../reviews/shared-and-sql-checklist.md#10-no-business-logic-in-embedded-snowflake-sql-should-fix) for the narrow display-scope roll-up exception.

```typescript
async getAggregatedMetrics(filters: MetricFilters) {
  const binds: (Bind | Date)[] = [filters.startDate, filters.endDate];

  // Retrieve metrics already modeled at daily project grain in lf-dbt
  let sql = `
    SELECT
      metric_date,
      project_id,
      event_count,
      total_value
    FROM analytics_db.platinum_lfx_one.daily_metrics
    WHERE metric_date BETWEEN ? AND ?
  `;

  // Add optional filters with proper parameterization
  if (filters.projectIds?.length) {
    sql += ` AND project_id IN (${filters.projectIds.map(() => '?').join(',')})`;
    binds.push(...filters.projectIds);
  }

  sql += ' ORDER BY metric_date';

  // Execute with type-safe result
  const result = await this.getSnowflakeService().execute<AggregatedMetric>(sql, binds);

  return result.rows;
}
```

### Service Lifecycle Management

```typescript
// Graceful shutdown on application termination
async shutdown(): Promise<void> {
  if (this.snowflakeService) {
    await this.snowflakeService.shutdown();
  }
}
```

## 📊 Monitoring and Logging

### Structured Logging

```typescript
// Query execution logging
serverLogger.info(
  {
    query_hash: 'abc123...',
    is_dedupe_hit: false,
    pool_active: 5,
    pool_idle: 3,
    pool_waiting: 0,
    execution_time_ms: 1234,
    row_count: 150,
  },
  'Snowflake query executed successfully'
);

// Deduplication hit
serverLogger.info(
  {
    query_hash: 'def456...',
    is_dedupe_hit: true,
    waiters: 3,
    saved_queries: 3,
  },
  'Query deduplication hit - reused existing execution'
);

// Pool exhaustion warning
serverLogger.warn(
  {
    pool_active: 10,
    pool_idle: 0,
    pool_waiting: 5,
    pool_utilization: 100,
  },
  'Snowflake pool exhausted - consider increasing max connections'
);
```

### Key Metrics

Track these metrics for operational visibility:

- **Query Performance**:
  - Average query execution time
  - P95/P99 query latency
  - Slow query count (>5s)

- **Pool Utilization**:
  - Active connections / Max connections (%)
  - Average idle connections
  - Pool exhaustion events
  - Connection acquire wait time

- **Deduplication Effectiveness**:
  - Deduplication hit rate (%)
  - Average waiters per deduplicated query
  - Queries saved per minute
  - Active locks count

- **Error Rates**:
  - Query failures (%)
  - Connection failures (%)
  - Timeout errors
  - Authentication failures

### Health Check Integration

```typescript
// Add to server liveness endpoint
app.get('/livez', (req, res) => {
  const snowflakeStats = snowflakeService.getPoolStats();
  const lockStats = snowflakeService.getLockStats();

  const healthStatus = {
    snowflake: {
      connected: snowflakeService.isConnected(),
      pool: {
        active: snowflakeStats.activeConnections,
        idle: snowflakeStats.idleConnections,
        waiting: snowflakeStats.waitingRequests,
        total: snowflakeStats.totalConnections,
        utilization: (snowflakeStats.activeConnections / snowflakeStats.totalConnections) * 100,
      },
      locks: {
        active: lockStats.activeLocks,
        deduplication_rate: lockStats.deduplicationRate,
      },
    },
  };

  res.json(healthStatus);
});
```

## 🔧 Development and Troubleshooting

### Local Development Setup

For local development, ensure you have:

1. **Private Key File**: Store securely outside repository
2. **Environment Variables**: Configure in `.env` file (see [Environment Variables](#environment-variables) above)
3. **Snowflake Access**: Verify role has SELECT permissions

### Common Issues and Solutions

#### 1. Authentication Failures

```text
Error: JWT token verification failed
Cause: Invalid private key or public key not registered in Snowflake
Solution:
  1. Verify private key file exists and is readable
  2. Check public key is correctly added to Snowflake user
  3. Ensure key fingerprint matches
```

#### 2. Pool Exhaustion

```text
Error: Timeout acquiring connection from pool
Cause: All connections busy, max pool size reached
Solution:
  1. Increase SNOWFLAKE_MAX_CONNECTIONS
  2. Optimize slow queries
  3. Implement query result caching
  4. Check for connection leaks (unreleased connections)
```

```text
Error: Snowflake query execution failed: max waitingClients count exceeded
Cause: All connections busy and the pod's waiting queue is full (SNOWFLAKE_MAX_WAITING_CLIENTS)
Solution:
  1. Raise SNOWFLAKE_MAX_WAITING_CLIENTS and/or SNOWFLAKE_MAX_CONNECTIONS for the environment
  2. Reduce per-page query fan-out
```

The query never reached Snowflake, so this rejection does not count toward the circuit breaker's
consecutive-failure threshold. The request still fails with 500 `SNOWFLAKE_QUERY_ERROR`, logged once by
`apiErrorHandler` with `error_body.pool_queue_full: true` and the pool stats at rejection time. Acquire timeouts
still count, because they also occur when Snowflake is unreachable and no connection can be created.

#### 3. Query Timeout

```text
Error: Query execution timeout
Cause: Query taking longer than configured timeout
Solution:
  1. Optimize query with indexes/partitions
  2. Increase SNOWFLAKE_CONFIG.DEFAULT_QUERY_TIMEOUT
  3. Consider breaking into smaller queries
  4. Check Snowflake warehouse size
```

#### 4. Read-Only Validation Failure

```text
Error: Only SELECT queries are allowed
Cause: Attempted to execute write operation
Solution:
  1. Verify query is a SELECT statement
  2. Check for CTEs or subqueries with writes
  3. Review application logic for query construction
```

#### 5. Out-of-Range LIMIT/OFFSET

```text
Error: Snowflake query execution failed: SQL compilation error: Invalid row count '…' in result offset clause
Cause: An out-of-range LIMIT (002010) or OFFSET (002011) literal — Snowflake cannot bind either, so both are interpolated
Solution:
  1. Bound pagination at the HTTP layer with parseOffsetPagination / clampInteger (helpers/validation.helper.ts),
     capped at MAX_SNOWFLAKE_PAGINATION_PAGE pages
```

This is a request fault, not a Snowflake outage, so it does not count toward the circuit breaker; like a full pool
queue, it only frees the HALF_OPEN probe slot. Unrecognized value-conversion errors have the same exemption (see §7),
and so does any other statement Snowflake rejects as a compilation or value error (see §9). Lost access still counts,
including "does not exist or not authorized", which can mean a revoked GRANT, unless the caller passed
`expectMissingObject` (or `expectInvalidIdentifier`, for an invalid identifier it names). `SnowflakeService` then treats
it like the request faults above: the failure count and circuit state are left untouched and only the HALF_OPEN probe slot
is freed. It does NOT record a success, which would reset the pod-wide count other queries have accumulated — reachable
whenever an exempt object and a core table are missing together, since Snowflake blames only one of them. That caller
must alert on the error itself.
A dashboard reading one view does both through `executeSnowflakeViewRead` (`helpers/snowflake-view-read.helper.ts`),
which logs the missing object under its own operation key and swaps in the widget's `clientMessage`.

Every `SNOWFLAKE_QUERY_ERROR` / `SNOWFLAKE_CONNECTION_ERROR` that `SnowflakeService` throws carries the generic
`SNOWFLAKE_QUERY_ERROR_CLIENT_MESSAGE` as its `clientMessage` (a caller may replace it with a more specific one); the
SDK text stays in `message` (which callers such as `isMissingObjectError` match on) and in the logs, never in the
response body.

#### 6. Too Many Bind Variables

```text
Error: Snowflake statement has N bind variables (max 10000)   [400 SNOWFLAKE_TOO_MANY_BINDS]
Cause: A caller-supplied list expanded into more than SNOWFLAKE_CONFIG.MAX_BIND_VARIABLES `?` placeholders
Solution:
  1. Cap the list at the HTTP layer with a 400 (see Best Practices for Callers §2)
```

`SnowflakeService.execute` rejects such a statement before `checkCircuit`, so it never reaches Snowflake, never takes
the HALF_OPEN probe slot, and never counts toward the circuit breaker — an oversized request cannot open the pod-wide
breaker for every other Snowflake-backed route.

#### 7. Unrecognized Date/Timestamp/Numeric Value

```text
Error: Snowflake query execution failed: Date 'x' is not recognized
Cause: A malformed bind cannot be converted to the column's Date/Time/Timestamp/Numeric/Boolean type
Solution:
  1. Validate optional date filters at the HTTP layer with getValidatedIsoDateQueryParam (helpers/validation.helper.ts)
     before invoking the events service; malformed dates receive a field-specific 400
```

Both `GET /api/events` and `GET /api/events/travel-fund-events` validate `startDateFrom` / `startDateTo` before querying.
Accepted strings are `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ss(.sss)?Z`, with no fraction or exactly three fractional digits;
UTC calendar checks also reject impossible dates/times. Valid strings are passed to the existing binds unchanged.

For conversion errors that still reach Snowflake, `isValueConversionError` matches the typed "is not recognized"
message family or confirmed numeric conversion code `100038`. Other compilation and data errors fall under §9, and
authorization errors still count. The query still rejects with the existing 500 `SNOWFLAKE_QUERY_ERROR` and generic client message, logged once
by `apiErrorHandler`; the span is marked erroneous with `snowflake.value_conversion`. Failure count and circuit state
stay untouched, and the HALF_OPEN probe slot is released so another query can probe recovery. Dirty table values can
produce the same conversion error and are also exempted: a data fault is not evidence of a Snowflake outage.

#### 8. Non-Scalar Bind Value

```text
Error: Snowflake bind at index N is not a scalar value   [400 SNOWFLAKE_INVALID_BIND]
Cause: A bind was an array, object or undefined, typically a query parameter sent as `?slug[]=a` or `?slug[k]=a`
       that a handler cast to string
Solution:
  1. Read query parameters with getStringQueryParam (helpers/validation.helper.ts) instead of
     `req.query[...] as string`; it returns undefined for a non-string value, so the handler's own
     required/format check answers with a field-specific 400
```

Binds must be string, number, boolean, `null` or `Date`, matching the `execute` signature. An array in the first
position would switch snowflake-sdk to array binding, which Snowflake rejects as a compilation error. Like §6,
`SnowflakeService.execute` rejects the statement before `checkCircuit`, so it never reaches Snowflake, never takes the
HALF_OPEN probe slot, and never counts toward the circuit breaker. `errorBody` carries only the bind's index and type,
never its value.

#### 9. What Counts Toward the Circuit Breaker

The breaker is pod-wide: `CIRCUIT_BREAKER_FAILURE_THRESHOLD` consecutive failures open it, and every Snowflake-backed
route on the pod then fails fast for `CIRCUIT_BREAKER_RESET_TIMEOUT_MS`. So it counts only failures that say Snowflake,
or the path to it, is unhealthy. A statement that request input can break must not be able to open it for everyone.

**Does not count** (frees the HALF_OPEN probe slot; failure count and state untouched):

- Statement faults (`isStatementFaultError` in `helpers/snowflake-error.helper.ts`): a snowflake-sdk
  `OperationFailedError` whose SQLSTATE is either:
  - class `42`, a compilation error such as a syntax error or an invalid identifier. Request input can't shape the SQL
    text, so this usually means a broken query or schema drift. The service still logs it at error, with
    `statement_fault: true`, so alerting sees it even when a caller swallows the rethrown error.
  - one of the value-fault subclasses in `SNOWFLAKE_VALUE_FAULT_SQLSTATES` (string too long, numeric overflow, bad date
    or time, division by zero, uncastable value, out-of-range row count). A request bind can cause these, so the
    service logs them at debug and `apiErrorHandler` logs the rethrown 500 once. The generic `22000` is not on the
    list, because Snowflake also uses it for environment faults such as stage access errors.

  The span gets `snowflake.statement_fault` in both cases.

- The narrower exemptions above: a full pool queue (§2), an out-of-range row count (§5), a value conversion (§7), and
  the caller-declared `expectMissingObject`, `expectInvalidIdentifier` and `expectTimeout`.
- Requests rejected before `checkCircuit` (§6, §8) never reach the breaker at all.

**Counts** (`recordFailure`), including anything unclassified:

- Network and HTTP errors from the SDK (`NetworkError`, `RequestFailedError`, for example 401001 and 401002), which
  carry no SQLSTATE.
- Authentication and session errors (§1), statement and pool acquire timeouts (§2, §3), and pool creation failures.
- Any other `OperationFailedError`, including class `22` SQLSTATEs outside the value-fault list (such as `22000`
  for stage and remote-file errors), or one without a SQLSTATE.
- Lost access (`isAccessLossError`), even though Snowflake reports some of it as a class-42 or class-22 error: "does
  not exist or not authorized" (002003 / 42S02), insufficient privileges (003001 / 42501), a session with no current
  database or schema (090105 / 090106), no active warehouse (000606), or a resource monitor stopping the warehouse.
  Any of these can mean a revoked GRANT or an unusable warehouse, which breaks every query. The message match applies
  only to errors Snowflake returned.
  The `snowflake_query` error log carries `access_loss: true` for these, so an alert can tell them apart from an
  outage.

When you add a new exemption, keep it this narrow: an error that matches nothing must keep counting, so an outage that
shows up in a new shape still opens the breaker.

## 🎯 Best Practices

### Performance Optimization

1. **Query Design**:
   - Use specific column selection instead of `SELECT *`
   - Add appropriate WHERE clauses to limit data scanned
   - Leverage Snowflake clustering keys for large tables
   - Use result_scan() for repeated access to same result

2. **Connection Management**:
   - Monitor pool utilization and adjust sizing
   - Release connections promptly in finally blocks
   - Use connection pooling for all queries
   - Avoid long-running transactions

3. **Deduplication Strategy**:
   - Enable for frequently-requested data
   - Monitor hit rate and adjust as needed
   - Consider result caching for extremely hot queries
   - Use appropriate TTL based on data freshness requirements

4. **Warehouse Sizing**:
   - Start with smaller warehouse, scale as needed
   - Use auto-suspend and auto-resume
   - Consider dedicated warehouse for service queries
   - Monitor query queue time

### Security Best Practices

1. **Key Management**:
   - Never commit private keys to repository
   - Use Kubernetes secrets for production
   - Rotate keys regularly (every 90 days)
   - Restrict file permissions (chmod 600)

2. **Role Permissions**:
   - Grant minimum required permissions (SELECT only)
   - Use separate roles for different services
   - Audit permissions regularly
   - Enable Snowflake session policies

3. **Query Validation**:
   - Always use parameterized queries
   - Never concatenate user input into SQL; the only interpolated values are `LIMIT`/`OFFSET`, bounded by `parseOffsetPagination` / `clampInteger`
   - Validate input data types
   - Log all query attempts with context

### Code Quality

1. **Type Safety**:
   - Use TypeScript interfaces for query results
   - Define result types explicitly
   - Leverage SDK's `Bind` type for parameters (accepts `Bind | Date`)
   - Use const assertions for configuration

2. **Error Handling**:
   - Catch and log all errors with context
   - Provide meaningful error messages
   - Implement retry logic for transient failures
   - Use try-finally for resource cleanup

3. **Testing**:
   - Mock SnowflakeService for unit tests
   - Use test database for integration tests
   - Test SQL injection protection
   - Verify read-only enforcement
   - Load test connection pool behavior

## 🔮 Future Enhancements

### Redis Distributed Locking

When scaling to multiple service instances, migrate to Redis-based locking:

#### Architecture

```text
Service Instance 1 ──┐
Service Instance 2 ──┼──> Redis ──> Distributed Lock ──> Snowflake
Service Instance 3 ──┘
```

#### Implementation

```typescript
// Future: lock-manager.ts with Redis strategy
private async executeLockedRedis<T>(
  key: string,
  executor: () => Promise<T>
): Promise<T> {
  const lockKey = `snowflake:query:${key}`;
  const lockValue = uuidv4();
  const ttl = SNOWFLAKE_CONFIG.DEFAULT_QUERY_TIMEOUT + SNOWFLAKE_CONFIG.LOCK_TTL_BUFFER;

  // Try to acquire lock
  const acquired = await this.redisClient.set(lockKey, lockValue, 'NX', 'PX', ttl);

  if (!acquired) {
    // Lock held by another instance - wait and poll
    return this.waitForLock(lockKey, executor);
  }

  try {
    const result = await executor();
    return result;
  } finally {
    // Release lock if we still own it
    const script = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    await this.redisClient.eval(script, 1, lockKey, lockValue);
  }
}
```

#### Migration Path

1. Add `ioredis` dependency
2. Implement `RedisLockManager` strategy in `lock-manager.ts`
3. Configure `REDIS_URL` and `SNOWFLAKE_LOCK_STRATEGY=redis`
4. Deploy with zero downtime (both strategies supported)
5. Monitor deduplication effectiveness across instances

### Query Result Caching

Future enhancement to cache query results in Redis:

```typescript
async execute<T>(sql: string, binds?: (Bind | Date)[]): Promise<T> {
  const cacheKey = this.generateCacheKey(sql, binds);

  // Check cache
  const cached = await this.cache.get<T>(cacheKey);
  if (cached) return cached;

  // Execute with deduplication
  const result = await this.executeLocked(sql, binds);

  // Store in cache
  await this.cache.set(cacheKey, result, { ttl: 300 }); // 5 min TTL

  return result;
}
```

## 🔗 Related Documentation

- [Backend Architecture Overview](./README.md)
- [NATS Integration](./nats-integration.md)
- [Authentication & Authorization](./authentication.md)
- [Environment Configuration](#environment-variables)

## 📚 External Resources

- [Snowflake Node.js Driver Documentation](https://docs.snowflake.com/en/user-guide/nodejs-driver)
- [Snowflake Key Pair Authentication](https://docs.snowflake.com/en/user-guide/key-pair-auth)
- [Snowflake Query Performance Optimization](https://docs.snowflake.com/en/user-guide/ui-snowsight-query-profile)
- [Connection Pooling Best Practices](https://docs.snowflake.com/en/developer-guide/node-js/nodejs-driver-use#using-connection-pools)
- [Redis Distributed Locks](https://redis.io/docs/manual/patterns/distributed-locks/)
