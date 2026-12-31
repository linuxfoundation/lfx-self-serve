# Logging & Monitoring

## 📝 Overview

The application uses a structured logging system built on Pino with operation lifecycle tracking, CloudWatch optimization, and automatic duplicate prevention. All logging is handled through the singleton `LoggerService` class, which supports both request-scoped operations (with `req`) and infrastructure operations (without `req`).

## 🏗️ LoggerService Architecture

### Singleton Pattern with Operation Tracking

The `LoggerService` is a singleton class that provides consistent, structured logging across the entire application:

```typescript
// Import the singleton instance
import { logger } from '../services/logger.service';

// Use in controllers and services
const startTime = logger.startOperation(req, 'fetch_projects', { filter: 'active' });
// ... perform operation
logger.success(req, 'fetch_projects', startTime, { count: projects.length });
```

### Key Features

- **Operation Lifecycle Tracking**: Pairs `startOperation()` → `success()`/`error()` for complete operation visibility
- **Automatic Duration Calculation**: Computes `duration_ms` via `Date.now() - startTime`
- **Duplicate Prevention**: Tracks logged errors to prevent duplicate logs in error middleware (request-scoped only)
- **CloudWatch Optimization**: Structured metadata for efficient AWS CloudWatch queries
- **Memory Safety**: WeakMap-based operation tracking prevents memory leaks
- **Error Serialization**: Custom serializer for clean error output in dev and detailed traces in production
- **Dual Mode Support**: Works with request context (`req`) or without (`undefined`) for infrastructure operations

### Logging Architecture Layers

```text
server-tracer.ts
  └─ Exports SERVICE_NAME and tracer (OpenTelemetry tracer instance)

server-logger.ts (breaks circular dependency)
  ├─ Imports SERVICE_NAME from server-tracer.ts
  └─ Creates and exports serverLogger (base Pino instance)
      └─ Configuration: levels, serializers, formatters, redaction

server.ts
  ├─ Imports serverLogger from server-logger.ts
  └─ Creates httpLogger (pinoHttp middleware)
      └─ Uses serverLogger as base
      └─ Attaches req.log to each request

logger.service.ts
  ├─ Imports serverLogger from server-logger.ts
  └─ Singleton LoggerService
      ├─ When req provided: uses req.log (request-scoped)
      ├─ When req = undefined: uses serverLogger (infrastructure)
      └─ Provides unified API for all logging
```

**Import Pattern:**

- ✅ Controllers/Services: `import { logger } from './logger.service'`
- ❌ Never import `serverLogger` directly (except in server.ts and logger.service.ts)

## 📊 Logging Methods

### Operation Lifecycle Methods

#### `startOperation(req | undefined, operation, metadata, options)`

Starts an operation and returns `startTime` for duration tracking.

```typescript
// Request-scoped operation
const startTime = logger.startOperation(req, 'create_meeting', {
  project_uid: projectId,
  meeting_type: 'board',
});

// Infrastructure operation (no request context)
const startTime = logger.startOperation(undefined, 'nats_connect', {
  url: natsUrl,
});
```

**Parameters:**

- `req`: Express Request object, or `undefined` for infrastructure operations (NATS, Snowflake, shutdown)
- `operation`: Snake_case operation name (e.g., `create_meeting`, `fetch_user_profile`, `nats_connect`)
- `metadata`: Contextual data (avoid sensitive information)
- `options`: Optional configuration
  - `silent`: If true, doesn't log the start (for silent tracking)

**Returns:** `number` - startTime for use with success/error calls

**Log Level:** DEBUG for request-scoped, INFO for infrastructure (unless `silent: true`)

#### `success(req | undefined, operation, startTime, metadata)`

Marks an operation as successful and logs with duration.

```typescript
// Request-scoped
logger.success(req, 'create_meeting', startTime, {
  meeting_uid: newMeeting.uid,
});

// Infrastructure
logger.success(undefined, 'nats_connect', startTime, {
  pool_size: connection.pool.size,
});
```

**Parameters:**

- `req`: Express Request object, or `undefined` for infrastructure operations
- `operation`: Same operation name from startOperation
- `startTime`: Value returned from startOperation
- `metadata`: Success-specific data (results, counts, IDs)

**Log Level:** Method-aware — DEBUG for reads (GET/HEAD/OPTIONS), INFO for writes (POST/PUT/DELETE/PATCH), INFO for infrastructure

**Output Example (write operation):**

```json
{
  "level": "INFO",
  "operation": "create_meeting",
  "status": "success",
  "duration_ms": 145,
  "meeting_uid": "abc123",
  "msg": "Operation completed successfully"
}
```

#### `error(req | undefined, operation, startTime, error, metadata, options)`

Marks an operation as failed and logs error details.

```typescript
try {
  const meeting = await getMeeting(id);
  logger.success(req, 'fetch_meeting', startTime, { meeting_uid: id });
} catch (error) {
  logger.error(req, 'fetch_meeting', startTime, error, {
    meeting_uid: id,
    attempted_action: 'fetch',
  });
  throw error;
}
```

**Parameters:**

- `req`: Express Request object, or `undefined` for infrastructure operations
- `operation`: Same operation name from startOperation
- `startTime`: Value returned from startOperation
- `error`: Error object or unknown error
- `metadata`: Error-specific context
- `options`: Optional configuration
  - `skipIfLogged`: If true, skips logging if already logged (for error middleware, request-scoped only)

**Log Level:** ERROR

**Output Example:**

```json
{
  "level": "ERROR",
  "operation": "fetch_meeting",
  "status": "failed",
  "duration_ms": 52,
  "err": {
    "type": "ResourceNotFoundError",
    "message": "Meeting not found",
    "stack": "Error: Meeting not found\n    at MeetingService.getMeeting..."
  },
  "meeting_uid": "xyz789",
  "msg": "Operation failed"
}
```

### Informational Logging Methods

#### `debug(req | undefined, operation, message, metadata)`

Logs debug-level information for development and troubleshooting.

```typescript
// Request-scoped
logger.debug(req, 'committee_member_lookup', 'Checking committee membership', {
  username,
  category: 'Board',
});

// Infrastructure
logger.debug(undefined, 'snowflake_pool', 'Pool connection acquired', {
  active_connections: pool.size,
});
```

**When to Use:**

- Internal operation steps that don't need lifecycle tracking
- Informational logging within loops
- Intermediate processing steps
- Infrastructure state logging
- Development troubleshooting

**Log Level:** DEBUG

#### `warning(req | undefined, operation, message, metadata)`

Logs warning-level information for concerning but non-critical issues.

```typescript
// Request-scoped
logger.warning(req, 'token_refresh', 'Token refresh failed - user needs re-authentication', {
  err: error,
  path: req.path,
});

// Infrastructure
logger.warning(undefined, 'nats_connect', 'NATS connection slow', {
  connection_time_ms: 5000,
});
```

**When to Use:**

- Recoverable errors that don't fail the operation
- Data quality issues
- Fallback behavior activation
- User not found scenarios
- Token refresh failures
- Infrastructure performance issues

**Log Level:** WARN

## 🎯 Log Level Guidelines (ADR 0002)

The logger service automatically selects correct log levels based on HTTP method. See [ADR 0002](https://github.com/linuxfoundation/lfx-architecture-decisions/blob/main/decisions/0002-structured-json-logging.md) for the full decision.

### Method-Aware Log Levels

The `startOperation` and `success` methods automatically choose the correct log level:

| Scenario                          | `startOperation` | `success` | `error` |
| --------------------------------- | ---------------- | --------- | ------- |
| **Read** (GET/HEAD/OPTIONS)       | DEBUG            | DEBUG     | ERROR   |
| **Write** (POST/PUT/DELETE/PATCH) | DEBUG            | INFO      | ERROR   |
| **Infrastructure** (no `req`)     | INFO             | INFO      | ERROR   |

This means: 0 INFO lines for read endpoints, 1 INFO line for write endpoints, always ERROR for failures.

### ERROR

**When:** Critical failures requiring immediate attention

- **In Controllers**: HTTP operation failures are logged centrally by `apiErrorHandler` middleware. Controllers should NOT call `logger.error()` in catch blocks — use bare `return next(error)`. (Exception: SSE/streaming controllers that handle their own response.)
- System failures, unhandled exceptions
- Operations that cannot continue
- **NOT** for validation errors (handled at WARN by `apiErrorHandler`)

### WARN

**When:** Recoverable issues and invalid user input

- Validation errors from user input (logged by `apiErrorHandler` via `getSeverity()`)
- Error conditions with graceful degradation (returning null/empty arrays)
- Data quality issues, user not found
- Fallback behaviors, NATS failures with graceful handling
- Service errors that don't propagate to controller
- **Exception (service-level fallback logging only — does not apply to `ServiceValidationError`s, which `apiErrorHandler` always logs at WARN via `getSeverity()`):** when a _service_ fallback branch can be entered by caller-controlled/attacker-controllable invalid input (e.g. a malformed query param), not just a genuine internal fault, log at DEBUG instead — WARN is for on-call-relevant degradation, not a channel external input can flood (see `auth-state.service.ts`'s `consume()`, #1938)

### INFO

**When:** Write completions and significant business operations

- **In Controllers**: Automatically emitted by `logger.success()` for write requests only
- **In Services**: Significant business operations visible in production (via `logger.info()`):
  - Data transformations (V1 to V2 conversions)
  - Data enrichment (project names, committee data)
  - Complex orchestrations
  - Operations with notable business impact

### DEBUG

**When:** Internal operations, tracing, and read endpoints

- **In Controllers**: Read endpoint start/success (automatically via `startOperation` / `success`)
- **In Services**: Step-by-step operation tracing
- Method entry/exit with key parameters
- Preparation steps (sanitizing, creating payload)
- Internal lookups (NATS, database queries)
- Simple data fetches
- Infrastructure operations (connections, pool state)

## 🔄 Operation Lifecycle Patterns

### Standard Controller Pattern

Controllers own HTTP lifecycle logging (`startOperation` → `success`/`error`). Validation errors are handled by throwing structured errors — the `apiErrorHandler` middleware logs them at the appropriate level (WARN for validation, ERROR for system failures).

```typescript
export class MeetingController {
  public async createMeeting(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'create_meeting', {
      project_uid: req.body.project_uid,
      meeting_type: req.body.type,
    });

    try {
      // Perform operation (validation handled by helpers that throw on failure)
      const meeting = await meetingService.createMeeting(req, req.body);

      // Log success — automatically INFO for writes, DEBUG for reads
      logger.success(req, 'create_meeting', startTime, {
        meeting_uid: meeting.uid,
        attendee_count: meeting.attendees?.length || 0,
      });

      res.status(201).json(meeting);
    } catch (error) {
      // Do NOT call logger.error() here — apiErrorHandler logs all errors centrally
      // with full structured context. Use bare next(error).
      return next(error);
    }
  }
}
```

### Service Layer Pattern

Services use `debug()` for step-by-step tracing, `info()` for significant business operations, and `warning()` for graceful error handling. Services should **not** use `startOperation()`/`success()` — controllers own the HTTP lifecycle and duration tracking.

```typescript
export class MeetingService {
  public async getMeetingById(req: Request, meetingId: string): Promise<Meeting> {
    logger.debug(req, 'get_meeting_by_id', 'Fetching meeting from upstream', { meeting_id: meetingId });

    const meeting = await this.microserviceProxy.proxyRequest<Meeting>(req, 'LFX_V2_SERVICE', `/meetings/${meetingId}`, 'GET');

    if (!meeting) {
      throw new ResourceNotFoundError('Meeting', meetingId, {
        operation: 'get_meeting_by_id',
      });
    }

    return meeting;
  }

  public async getMeetings(req: Request, query: QueryParams): Promise<Meeting[]> {
    logger.debug(req, 'get_meetings', 'Starting meeting fetch', { query });

    const { resources } = await this.microserviceProxy.proxyRequest(...);

    // Significant transformation — use INFO for production visibility
    if (isV1) {
      logger.info(req, 'transform_v1_meetings', 'Transforming V1 meetings to V2 format', {
        count: resources.length,
      });
      meetings = meetings.map(transformV1MeetingToV2);
    }

    logger.debug(req, 'get_meetings', 'Completed meeting fetch', { final_count: meetings.length });
    return meetings;
  }

  public async getRecording(req: Request, meetingUid: string): Promise<Recording | null> {
    logger.debug(req, 'get_recording', 'Fetching recording', { meeting_uid: meetingUid });

    try {
      const { resources } = await this.microserviceProxy.proxyRequest(...);
      if (!resources?.length) {
        // Graceful error — use warning, return null
        logger.warning(req, 'get_recording', 'No recording found', { meeting_uid: meetingUid });
        return null;
      }
      return resources[0].data;
    } catch (error) {
      logger.warning(req, 'get_recording', 'Failed to fetch recording, returning null', {
        meeting_uid: meetingUid,
        err: error,
        error_message: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }
}
```

### Informational Logging (No Lifecycle)

```typescript
// Use debug() for informational logging without lifecycle tracking
for (const [category, persona] of Object.entries(COMMITTEE_CATEGORY_TO_PERSONA)) {
  logger.debug(req, 'check_committee_category', 'Checking category', { category });

  const memberships = await committeeService.getCommitteeMembersByCategory(req, username, category);

  logger.debug(req, 'committee_memberships_retrieved', 'Found memberships', {
    category,
    count: memberships.length,
  });
}
```

## 🚨 Error Handling & Duplicate Prevention

### Controller-Level Error Logging

**Standard controllers (default, preferred):** Prefer bare `next(error)` in catch blocks rather than calling `logger.error()` first. The `apiErrorHandler` middleware logs all errors centrally with full structured context (error type, status code, request ID, path, method), so a plain delegation keeps logging in one place and avoids duplicate logs. Adding a `logger.error()` call before `next(error)` purely to restate what the middleware already records is the pattern to avoid.

```typescript
try {
  // ... operation
} catch (error) {
  // Prefer delegating — apiErrorHandler logs centrally
  return next(error); // Pass to error middleware
}
```

**Legitimate exceptions:** Some controller paths do log in catch blocks for good reason, and that is fine:

- **Controllers that handle their own response** — any path that never calls `next(error)` / never reaches `apiErrorHandler` (SSE / streaming controllers calling `res.end()`, redirect-based flows such as auth callbacks, or any path where headers are already sent) must log errors itself.
- **Partial-failure / batch paths** — helpers that log a failure and continue processing remaining items, or that record per-item failures, legitimately log even when they later delegate.
- **Added context** — logging to attach context the middleware cannot see (e.g. a specific error classification) before delegating is acceptable.

The middleware's `skipIfLogged` option below makes the delegating-after-logging paths safe by preventing a double log; it is not an invitation to restate the middleware's log in every catch block.

### Error Middleware with Severity-Based Logging

The error middleware uses `getSeverity()` to log at the correct level per ADR 0002 — validation errors log at WARN, system errors at ERROR:

```typescript
export function apiErrorHandler(error: Error, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(error);
    return;
  }

  const operation = getOperationFromPath(req.path);
  const startTime = logger.getOperationStartTime(req, operation) || Date.now();

  if (isBaseApiError(error)) {
    const logLevel = error.getSeverity();
    const logContext = {
      error_type: error.code,
      status_code: error.statusCode,
      ...error.getLogContext(),
      request_id: req.id,
      path: req.path,
      method: req.method,
    };

    if (logLevel === 'error') {
      // Skip if already logged by controller
      logger.error(req, operation, startTime, error, logContext, { skipIfLogged: true });
    } else if (logLevel === 'warn') {
      // Validation errors log at WARN, not ERROR (ADR 0002)
      logger.warning(req, operation, `API error: ${error.message}`, { ...logContext, err: error });
    } else {
      logger.debug(req, operation, `API error: ${error.message}`, { ...logContext, err: error });
    }

    res.status(error.statusCode).json({ ...error.toResponse(), path: req.path });
    return;
  }

  // Unhandled errors always log at ERROR
  logger.error(
    req,
    operation,
    startTime,
    error,
    {
      error_type: 'unhandled',
      path: req.path,
      method: req.method,
    },
    { skipIfLogged: true }
  );
  res.status(500).json({ error: 'Internal server error', code: 'INTERNAL_ERROR', path: req.path });
}
```

### How Duplicate Prevention Works

When standard controllers delegate with a bare `next(error)`, `apiErrorHandler` is the single source of error logs. For the paths where a controller does call `logger.error()` before delegating to the middleware (SSE / self-responding flows, partial-failure helpers, or added-context logging), `skipIfLogged` prevents a double log:

1. (Self-responding / partial-failure / added-context paths) Controller logs error: `logger.error(req, 'create_meeting', startTime, error, metadata)`
2. LoggerService marks operation as "logged" in WeakMap
3. Error middleware tries to log: `logger.error(req, operation, Date.now(), error, metadata, { skipIfLogged: true })`
4. LoggerService checks if already logged → skips if true
5. Result: Single error log, no duplicates

For the **default** case (bare `next(error)` in catch), step 1 does not happen and step 3 is the only log emitted.

## ⏱️ Duration Tracking

### Correct Usage

```typescript
// ✅ CORRECT: Capture startTime, use for duration calculation
const startTime = logger.startOperation(req, 'fetch_meetings');
// ... operation
logger.success(req, 'fetch_meetings', startTime, { count });
```

### Incorrect Usage

```typescript
// ❌ WRONG: startTime=0 causes incorrect duration (time since epoch)
logger.error(req, 'ssr_render', 0, error, metadata);
// Results in duration_ms: 1702915200000 (millions of milliseconds!)

// ✅ CORRECT: Use Date.now() if no operation was started
logger.error(req, 'ssr_render', Date.now(), error, metadata);
// Results in duration_ms: 0 (acceptable for error-only logging)
```

### SSR Error Handler Example

```typescript
app.use('/**', async (req: Request, res: Response, next: NextFunction) => {
  const ssrStartTime = Date.now(); // Capture at handler start

  // ... SSR operations

  angularApp.handle(req, { auth }).catch((error) => {
    // Use captured startTime for accurate duration
    logger.error(req, 'ssr_render', ssrStartTime, error, {
      code: error.code,
      url: req.url,
    });
  });
});
```

## 🔧 Base Pino Configuration

### Server Logger (Base Logger)

Defined in `server-logger.ts` with whitelist-based serializers to prevent sensitive data leakage:

```typescript
export const serverLogger = pino({
  base: { service: SERVICE_NAME, ... },   // SERVICE_NAME from server-tracer.ts
  mixin: () => ({
    aws_trace_id: ...,                     // AWS X-Ray trace ID when available
    trace_id, span_id, trace_flags: ...,   // Active OTEL span context for correlation
  }),
  serializers: {
    req: reqSerializer,  // Whitelist-based — only safe fields
    res: resSerializer,  // statusCode only
    err: customErrorSerializer,
  },
  mixinMergeStrategy: mergeMixin,   // Object.assign with guarded reads and key listing (a throwing getter or Proxy trap → [Unserializable])
  redact: {
    paths: ['access_token', 'refresh_token', 'id_token', 'authorization', 'cookie', 'err.command.args', 'error.command.args'],
    remove: true,          // Drop the key entirely; the array form would write "[Redacted]" instead
  },
  formatters: {
    log: /* deep-scrubs every non-serializer field via scrubLogRecord (one budget per call) */,
  },
  prettyStream,          // Pretty-printed in dev, raw JSON in production
});
```

### HTTP Logger Middleware

The pinoHttp middleware inherits serializers from the base `serverLogger`:

```typescript
// apps/lfx-one/src/server/server.ts
const httpLogger = pinoHttp({
  logger: serverLogger, // Inherits serializers, formatters, redaction from base
  serializers: {
    err: customErrorSerializer,
    error: customErrorSerializer,
    req: reqSerializer,
    res: resSerializer,
  },
  autoLogging: false, // LoggerService handles operation logging
});

app.use(httpLogger);
```

### Custom Error Serializer

Includes stack traces in development and when DEBUG logging is enabled. Production logs omit stacks for cleaner CloudWatch output:

```typescript
// apps/lfx-one/src/server/helpers/error-serializer.ts
export const customErrorSerializer = (err: any) => {
  if (!err) return err;

  // Every read is guarded (readLogField / try-catch): pino does not catch a throwing serializer,
  // so one throwing getter would otherwise make the whole logger.error(...) call throw.
  const read = (key: string): any => readLogField(err, key);
  const ctor = read('constructor');

  const serialized: any = {
    type: (ctor ? readLogField(ctor, 'name') : undefined) || read('name') || 'Error',
    message: read('message') || describe(err), // String(err), or [Unserializable] if toString throws
  };

  for (const key of ['code', 'statusCode', 'status']) {
    const value = read(key);
    if (value) serialized[key] = value;
  }

  // Stack traces in dev or when debug logging is enabled
  if (process.env['NODE_ENV'] !== 'production' || process.env['LOG_LEVEL'] === 'debug') {
    serialized.stack = read('stack');
  }

  // A thrown string has no custom properties
  if (typeof err !== 'object') return serialized;

  // Preserve custom error properties, deep-scrubbed (credential keys redacted, Redis commands reduced
  // to their name) under a LOG_SCRUB_LIMITS node budget of their own
  let keys: string[];
  try {
    keys = Object.keys(err).filter((key) => !['message', 'stack', 'name', 'constructor'].includes(key));
  } catch {
    return serialized;
  }
  return scrubProperties(err, keys, 1, { ancestors: new WeakSet([err]), visited: 0 }, serialized);
};
```

## 📈 CloudWatch Optimization

### Structured Metadata

```typescript
// ✅ Good: Structured for CloudWatch filtering
logger.success(req, 'fetch_meetings', startTime, {
  project_uid: 'abc123',
  meeting_type: 'board',
  count: 5,
  duration_ms: 142,
});

// Enables CloudWatch queries like:
// fields @timestamp, operation, duration_ms, project_uid
// | filter operation = "fetch_meetings"
// | filter duration_ms > 1000
// | stats avg(duration_ms) by project_uid
```

### Operation Naming Convention

Use snake_case for operation names to ensure CloudWatch compatibility:

```typescript
// ✅ Good
logger.startOperation(req, 'create_committee_member');
logger.startOperation(req, 'fetch_user_profile');
logger.startOperation(req, 'update_meeting_attendees');

// ❌ Bad
logger.startOperation(req, 'createCommitteeMember'); // camelCase
logger.startOperation(req, 'fetch-user-profile'); // kebab-case
```

## 🔒 Security & Redaction

### Automatic Redaction

The following top-level paths are removed via Pino's `redact` config:

- `access_token`, `refresh_token`, `id_token`
- `authorization`
- `cookie`
- `err.command.args`, `error.command.args`

`redact` only matches exact paths, so credentials are also scrubbed at **any nesting depth** by `scrubLogRecord` / `customErrorSerializer` (`helpers/error-serializer.ts`). It is wired in three places: `formatters.log` for every non-serializer field of a log call, an override of `serverLogger.child` for child-logger bindings (pino serializes those once, outside `formatters.log`; every child inherits the override), and the `err`/`error` serializer for errors:

- Any key whose normalised name (lowercased, non-alphanumerics stripped) is in `LOG_CREDENTIAL_KEYS` (`authorization`, `cookie`, `set-cookie`, `jwt`, `sid`, meeting `passcode`, `host_key`, `chat_webhook_url`, the session's email-verification `otp` and OAuth CSRF nonces `profileAuthState` / `socialAuthState`, …) or ends in one of `LOG_CREDENTIAL_KEY_SUFFIXES` (`access_token`, `refreshToken`, `tokens`, `client_secret`, `password`, `current_password`, `confirmPassword`, `apiKey`, `x-api-key`, `SNOWFLAKE_API_KEY`, `privateKey`, `SNOWFLAKE_PRIVATE_KEY_PASSPHRASE`, …) is replaced with `[REDACTED]`. Pagination cursors such as `next_page_token` are redacted too.
- A Redis client command — any object with a string `name` and an array `args`, which ioredis attaches as `command` to every `ReplyError` with the raw cache key and the full stored value in `args` (for the session store, the user's OIDC tokens) — is reduced to `{ name }`.
- The walk mirrors `JSON.stringify` (own enumerable keys, `toJSON` called once with the key `JSON.stringify` would pass — `''` for a top-level field or binding, which pino stringifies on its own, else the property name or array index — and functions dropped so no `toJSON` survives on the scrubbed copy), turns a value that throws while being read or listed — a getter or Proxy trap, top-level or nested — into `[Unserializable]`, and is bounded by `LOG_SCRUB_LIMITS`. `MAX_NODES` is one budget per log call (per error for the `err` serializer, per set of child bindings), charged per top-level field, array element and object property: once spent, the rest of the container — or of the log call's fields — collapses into a single `[Truncated]` array entry or object key. Anything nested deeper than `MAX_DEPTH` is logged as `[Truncated]`. Log counts or samples rather than whole result sets.
- Keys are matched, string contents are not. A credential interpolated into a log message or held in a string value (e.g. a pre-serialized request body) is **not** detected — never build log text from credentials.

Additionally, whitelist-based serializers prevent sensitive data leakage:

- **Request serializer** (`reqSerializer`): Only emits `id`, `method`, `url`, `remoteAddress`, `userAgent` and `utm` — no headers, cookies, or auth data. `url` is redacted before being cut to `LOGGED_URL_MAX_LENGTH`; `utm` carries up to four redacted, length-capped UTM tags. The same URL redactor used by Datadog RUM masks `name` and `tags` on `/api/search/users`, where those parameters can contain names or complete email addresses. The redactor does not change the search request. A username or email in the path is replaced with `[person]` by `redactPersonPath`; a new route that names a person in its path needs a pattern there.
- **Response serializer** (`resSerializer`): Only emits `statusCode` — no `set-cookie` or other response headers

OpenTelemetry separately redacts the same people-search parameters on inbound spans and skips outbound query-service spans for people searches that carry those terms.

### Safe Metadata Practices

```typescript
// ✅ Good: No sensitive data
logger.success(req, 'user_login', startTime, {
  username: user.username,
  login_method: 'oauth',
});

// ❌ Bad: Contains sensitive data
logger.success(req, 'user_login', startTime, {
  username: user.username,
  password: user.password, // Never log passwords
  access_token: token.value, // Will be redacted but shouldn't be included
});
```

## Browser Asset Miss Sampling

`createBrowserAssetsMiddleware` terminates root-level hashed JS/CSS GET/HEAD
misses before `pino-http`, OIDC, or SSR. It emits best-effort INFO samples via
`logger.info(undefined, 'browser_asset_miss', 'Browser bundle unavailable', metadata)`.
Anonymous clients can manufacture eligible misses, so INFO preserves production
visibility without making every sample an on-call WARN. Filter on the operation
name for analysis; neither the level nor a sample alone establishes user impact.
It never passes `req` or reads `req.log`, which is not yet attached. The logger
service forwards the allowlisted metadata under `data` in the real Pino output:

```json
{
  "level": "INFO",
  "operation": "browser_asset_miss",
  "status": "info",
  "data": {
    "asset_path": "/chunk-ABCDEFGH.js",
    "version": "release-identifier",
    "status_code": 404,
    "method": "GET"
  }
}
```

- **Path privacy and size:** only generated `main`, `chunk`, `styles`, and
  `polyfills` prefixes followed by an alphanumeric hash (at least eight characters)
  and `.js`/`.css` are logged, case-insensitively. The decoded root pathname is
  truncated to `BROWSER_ASSET_MISS_LOG_PATH_MAX_LENGTH` (160 characters). Arbitrary
  prefixes still receive the existing 404 but are not logged and do not consume
  the sample window. No full URL, query, headers, cookies, username, IP, request
  Host, or request logger context is included.
- **Version:** `data.version` explicitly contains `APP_VERSION || 'development'`.
  Do not rely on the base Pino `version` binding: the current bindings formatter
  drops it. This event does not change global logger configuration.
- **Bounded volume and state:** the first eligible miss is sampled immediately,
  then at most once per `BROWSER_ASSET_MISS_LOG_INTERVAL_MS` (30 seconds), using
  monotonic `performance.now()`. One scalar gate per middleware instance covers
  every filename and caller; the app mounts one instance per process. There are
  no maps, per-user/per-path tracking, or timers, and idle time does not accumulate
  a burst allowance. The window is consumed before attempting the logger call,
  so a throwing logger neither floods retries nor prevents the non-cacheable 404.
- **Interpretation:** event counts are **not exact miss counts** and no suppression
  total is emitted. Other misses within the window, ineligible prefixes, disabled
  INFO logging, and failed logger calls are not represented. Quiet windows emit
  nothing; process restarts reset the gate, and multiple workers/pods each have
  their own gate. A sampled filename is not a per-file frequency measurement and
  caller-controlled eligible misses can occupy the window. This is a rollout /
  stale-browser availability clue, not an unsampled request metric or unique-user
  count.

Static hits, nonmatching paths, and non-GET/HEAD methods do not emit this event.
Static caching, authentication matching, and middleware ordering are unchanged;
see [SSR Server Architecture](./ssr-server.md#static-asset-strategy).

## 📊 Health Check Filtering

Automatic per-request logging is off for every route (`autoLogging: false`); request lines come only from `LoggerService` calls. Liveness and readiness endpoints are also registered before the `pino-http` middleware, so they never get a `req.log`:

```typescript
// Liveness and readiness endpoints (registered before logger middleware)
app.get('/livez', (_req: Request, res: Response) => {
  res.send('OK');
});
app.get('/readyz', (_req: Request, res: Response) => {
  if (isShuttingDown()) {
    res.status(503).json({ status: 'shutting_down' });
    return;
  }

  const bundle = checkBrowserBundleReady(browserDistFolder);
  if (!bundle.ready) {
    res.status(503).json({ status: 'not_ready', reason: bundle.reason });
    return;
  }

  res.status(200).json({ status: 'ready' });
});

// HTTP logger middleware (added after probe endpoints)
app.use(httpLogger);
```

`/readyz` reports not ready while the browser dist lacks the HTML shell, `main.js` or `styles.css` (the filenames carry a content hash in builds with `outputHashing`, and the check accepts either form). `checkBrowserBundleReady` caches its first success, so a ready pod does no filesystem work per probe, and it logs `readiness_check_failed` once per distinct reason rather than once per probe.

## 🎯 Best Practices

### DO ✅

1. **Always pair operations**: Every `startOperation()` must have a corresponding `success()` or `error()` call
2. **Capture startTime properly**: Store the return value from `startOperation()`
3. **Use correct methods**: `startOperation` for lifecycle, `debug()` for informational
4. **Include context**: Add relevant metadata for troubleshooting
5. **Follow naming conventions**: Use snake_case for operation names
6. **Use err field**: Always pass errors to the `error` parameter, not in metadata

### DON'T ❌

1. **Don't use startTime=0**: This causes incorrect duration calculations
2. **Don't use startOperation in loops**: Use `debug()` for repeated informational logs
3. **Don't use startOperation/success in services**: Services use `debug()`/`info()`/`warning()` — controllers own the lifecycle
4. **Don't log validation errors at ERROR**: They're WARN (handled by `apiErrorHandler` via `getSeverity()`)
5. **Don't log sensitive data**: Never log passwords, tokens, or PII
6. **Don't skip error handling**: Always log errors before throwing/passing to middleware

### Code Review Checklist

- [ ] All `startOperation()` calls are paired with `success()` or `error()`
- [ ] `startOperation()`/`success()` only used in controllers, not services
- [ ] startTime is captured and used correctly (not 0)
- [ ] Services use `debug()` for tracing, `info()` for significant operations
- [ ] Error middleware uses `{ skipIfLogged: true }`
- [ ] Validation errors handled at WARN, not ERROR
- [ ] No sensitive data in log metadata
- [ ] Operation names use snake_case
- [ ] Errors use `err` parameter, not metadata fields

## 🔧 Environment Configuration

```bash
# Log level (trace, debug, info, warn, error, fatal)
LOG_LEVEL=info

# Node environment (affects error stack traces)
NODE_ENV=production

# AWS X-Ray trace ID (auto-injected in AWS environments)
_X_AMZN_TRACE_ID=Root=1-67890-abc123
```

## 📊 What's Implemented

- LoggerService singleton with operation lifecycle tracking (startOperation → success/error)
- Method-aware log levels per ADR 0002 (reads at DEBUG, writes at INFO)
- Duplicate log prevention via WeakMap-based tracking
- CloudWatch-optimized structured logging with automatic duration calculation
- Whitelist-based req/res serializers to prevent sensitive data leakage
- Custom error serializer with environment-aware stack traces
- Validation errors logged at WARN by `apiErrorHandler` via `getSeverity()`
