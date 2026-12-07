# SSR Server Architecture

## 🖥 Express.js with Angular 20 SSR

The LFX application employs a hybrid architecture combining Express.js as the backend server with Angular 20's built-in server-side rendering capabilities. This design provides both traditional server functionality for API endpoints and modern client-side experience through SSR.

### Architectural Overview

The server architecture follows a **layered approach** where Express.js handles the HTTP layer while Angular Universal manages the application rendering. This separation allows for:

- **Clear separation of concerns** between server logic and client rendering
- **Optimal performance** through static asset serving and SSR optimization
- **Flexible authentication** that works for both API calls and page rendering
- **Production-ready monitoring** with structured logging and health checks

### Server Initialization Strategy

The server employs a **dual-mode startup strategy** that automatically detects its execution environment:

- **Development Mode**: Integrates with Angular CLI dev server for hot module replacement
- **Production Mode**: Runs as standalone Node.js application with PM2 process management
- **Build Integration**: Provides request handler for Angular CLI build processes

This approach eliminates the need for separate server configurations across development and production environments.

## 🔧 Angular 20 SSR Integration

### Static Asset Strategy

The server implements an **aggressive caching strategy** for static assets, serving pre-built Angular browser bundles with long-term cache headers. This approach:

- **Maximizes browser caching** with 1-year expiration for immutable assets
- **Reduces server load** by serving static content directly from filesystem
- **Improves performance** through efficient asset delivery before application logic

`createBrowserAssetsMiddleware` groups static serving with a missing-bundle boundary,
mounted before OIDC and selective authentication. Existing files retain their cache
policy: content-hashed assets are immutable for one year, non-hashed HTML/JS/CSS must
revalidate, and other files use a short cache lifetime.

If static serving cannot find a root-level hashed JavaScript or CSS file, GET and
HEAD return **404** with **`Cache-Control: no-store`**, without entering authentication
or Angular SSR. This prevents a stale-tab or mixed-version rollout asset miss from
becoming an SSO redirect and a browser CORS failure. The matcher excludes nested API
and page paths; it is not a general authentication exemption for file extensions.

The boundary also runs before `pino-http`, so sampled misses use infrastructure
`logger.info(undefined, 'browser_asset_miss', ...)`, never `req.log`. Logging
is limited to generated `main`, `chunk`, `styles`, and `polyfills` hashed JS/CSS
names, without narrowing the 404 matcher. One monotonic, constant-memory gate per
middleware instance logs the first eligible miss and throttles subsequent samples
across all filenames and callers. The app mounts one instance per process; there
are no per-path/IP maps or timers. Samples include the decoded `asset_path`
(length-capped), explicit `APP_VERSION || 'development'` as `version`,
`method`, and `status_code: 404`, with no request context. Logger failures do not
change the 404. This is a sampled availability signal, **not an exact miss count**;
see [Logging & Monitoring](./logging-monitoring.md#browser-asset-miss-sampling)
for the canonical sampling constants, event fields, and limitations.

This boundary does not retain previous releases' assets or invalidate redirects
already cached in browsers/CDNs. Deployment asset availability and CDN rules must
be addressed separately; the CDN must respect `no-store` for these responses.

### Health Monitoring Architecture

The application includes **dedicated health endpoints** designed for load balancers and monitoring systems. These endpoints:

- **Bypass authentication** to allow unrestricted health checks
- **Exclude from logging** to prevent log noise from monitoring systems
- **Provide immediate responses** without application dependency checks

### Structured Logging Strategy

The server implements **production-ready logging** using Pino for high-performance structured JSON logs. The logging architecture provides:

- **Automatic request/response logging** with performance metrics and status codes
- **Security-first redaction** automatically removes sensitive headers (authorization, cookies)
- **Smart filtering** excludes health check endpoints from logs to reduce noise
- **Configurable log levels** supporting development debugging and production monitoring

### Authentication Architecture

Authentication follows a **session-based approach** using Auth0 with express-openid-connect middleware. This design choice provides:

- **Seamless user experience** through secure session management with encrypted cookies
- **Automatic token refresh** to maintain user sessions without interruption
- **Flexible scope management** supporting both UI access and API authentication
- **Standards compliance** following OAuth 2.0 and OpenID Connect specifications

The authentication layer operates at the Express middleware level, ensuring all routes benefit from consistent security policies.

## 🚀 API Routes and Middleware Strategy

### Middleware Pipeline Architecture

After compression, the server registers handlers in this order:

1. **Health Monitoring** - Unobstructed monitoring endpoints, before filesystem lookups, logging, and authentication
2. **Public Docs Sitemap** - Dedicated handler before static serving and authentication
3. **Static Asset Serving** - Fast path for pre-built resources; missing root-level hashed JS/CSS terminates with a non-cacheable 404 before authentication
4. **Structured Logging** - Request/response tracking and metrics
5. **Authentication** - Session management and user context
6. **Rate Limiting and Body Parsing** - The `/public/api` and `/api` rate limiters, then the JSON and urlencoded parsers for those two prefixes only (`body-parser.middleware.ts`). Bodies are capped at 2 MB on `/public/api`, which accepts anonymous callers, and at 15 MB on `/api`, which requires a session (`constants/body-parser.constants.ts`). Compressed request bodies are refused with 415. A request that `authMiddleware` or the `/public/api` and `/api` rate limiters refuse never has its body read; a limiter mounted inside a router (for example the vote-link and share-kit limiters, which the `/public/api` limiter skips) runs after parsing, so those requests are bounded by the 2 MB limit instead. The attachment and document upload routes read raw file bodies through `uploadBodyParser` (`upload-body.middleware.ts`): each request must declare its `Content-Length` (411 otherwise), stay within `MAX_FILE_SIZE_BYTES` (413), and fit in a per-process budget of received upload bytes, two shares of `UPLOAD_CALLER_MAX_BYTES` (one file at that limit), of which one caller may hold one share (503), all checked before the body is read. The client upload services start a file only once it fits in that share alongside the files the tab is already sending (`UploadQueueService`), so a batch of large files uploads one at a time instead of being refused. A body that sends nothing for `UPLOAD_BODY_IDLE_MS` is dropped. Otherwise a reservation lasts until the route ends its response, or `UPLOAD_RESERVATION_MAX_HOLD_MS` at most. The budget counts received bytes, not process memory: forwarding a file upstream copies it up to twice more, so the budget is set to stay well inside the container's memory limit. Compressed upload bodies are refused with 415.
7. **API Routes** - Business logic endpoints with bearer token validation
8. **Angular SSR** - Universal rendering for all remaining routes

### Selective Authentication

The server implements selective authentication using Auth0/Authelia:

**Configuration Location**: `apps/lfx-one/src/server/server.ts`

Key features:

- **Selective Authentication**: `authRequired: false` allows custom middleware control
- **Custom Login Handler**: Disabled default login route for custom implementation
- **Protected Routes Middleware**: Replaces global auth requirement with selective protection

```typescript
// Authentication configuration
const authConfig: ConfigParams = {
  authRequired: false, // Selective authentication
  auth0Logout: true,
  routes: {
    login: false, // Custom login handler
  },
  // ... other configuration
};

app.use(auth(authConfig));
app.use(protectedRoutesMiddleware); // Selective route protection
```

### API Authentication Strategy

API endpoints use **dual authentication modes**:

- **Session-based** for browser requests from authenticated users
- **Bearer token** for programmatic API access and service-to-service communication

This hybrid approach supports both interactive user sessions and automated system integrations.

## 🔄 Server-Side Rendering Integration

### Authentication Context Injection

The SSR integration represents the **fallback handler** in the middleware chain, ensuring:

- **Universal application rendering** for all non-API routes
- **Authentication context injection** making user state available during SSR
- **Comprehensive error handling** with appropriate HTTP status codes
- **SEO optimization** through server-side content generation

Angular's `AngularNodeAppEngine` receives the complete request context, including user authentication state, enabling fully personalized server-side rendering.

### Allowed Hosts and Trusted Proxy Headers

`AngularNodeAppEngine` is constructed with an explicit `allowedHosts` and `trustProxyHeaders`, which also disables Angular's `NG_ALLOWED_HOSTS` / `NG_TRUST_PROXY_HEADERS` env fallbacks:

- **`allowedHosts`** is only the hostname of `PCC_BASE_URL`. Serving the app on a second hostname means adding it here.
- **`trustProxyHeaders`** lists exactly the headers the ingress sends: `x-forwarded-for`, `-host`, `-port`, `-proto` and `-server`. If the ingress starts sending another `x-forwarded-*` header, add it here.

Getting either wrong does not fail loudly. Angular serves the client-only shell (`<lfx-root></lfx-root>` with no `ng-state`), which carries no auth state, so `authGuard` bounces signed-in users from `/` to `/login` and back in a loop (#4649). The server logs `Received "x-forwarded-…" header but "trustProxyHeaders" was not set up to allow it` or `Header "host" with value "…" is not allowed`.

### Error Handling Strategy

The server implements **graceful degradation** for rendering errors:

- **404 Not Found**: Proper HTTP status for missing routes
- **503 Service Unavailable**: in-place retry view when a page's project couldn't be loaded (transient upstream failure)
- **401 Unauthorized**: Authentication-required responses
- **500 Internal Server Error**: Comprehensive error logging with fallback responses

In-place not-found and unavailable views set `ServerRequestContext.notFound` or
`ServerRequestContext.unavailable` during rendering. The SSR handler rewrites a
200 response to 404 or 503 respectively, retaining the requested URL and rendered
shell. `applySsrRenderStatus` preserves response headers and gives 404 precedence if
both flags are set; existing non-200 responses remain unchanged.
The unavailable view's **Try again** action reads the latest failed destination from
`ProjectRecoveryService`, including query parameters and fragments. Guards update it
before redirecting, so repeated failures refresh the target even when Angular skips
the same-URL recovery redirect. Selected-project newsletter access and Formation
CanMatch lookups share the strict lookup/retry policy without bypassing their access,
stage or feature-flag checks. Non-transient selected-project lookup failures show
not-found in-place; successful permission or stage denials still redirect to overview.
Query-selected Formation overview and checklist routes use the same strict cache to
avoid conflicting stage redirects. A cancelled Formation navigation cannot overwrite
a newer recovery target. The service owns destination writes and clearing, and the
view clears it on destruction. The target is distinct from the previous SPA address.
When recovery state is absent (SSR/hydration), it falls back to the current browser
path with its fragment, which retains the directly requested address.

## 🚀 Production Deployment Architecture

### Process Management Strategy

The server supports **multiple deployment scenarios** through environment detection:

- **Development Mode**: Integrates with Angular CLI dev server for hot module replacement
- **Production Mode**: Runs as standalone Node.js application with PM2 process management
- **Build Integration**: Provides request handler for Angular CLI build processes

```typescript
// Environment detection enables seamless deployment
const isPM2 = process.env['PM2'] === 'true';
const isMain = isMainModule(import.meta.url);
```

This strategy eliminates the need for separate server configurations across environments.

### Key Architectural Decisions and Trade-offs

#### 1. Hybrid Authentication Model

**Decision**: Implement both session-based and bearer token authentication
**Trade-offs**:

- ✅ **Benefits**: Supports both browser users and API integrations seamlessly
- ⚠️ **Complexity**: Requires maintaining two authentication paths
- 🎯 **Rationale**: Enables flexible integration patterns while maintaining security

#### 2. Middleware Pipeline Ordering

**Decision**: Health → Sitemap → Static assets → Logging → Auth → API → SSR
**Trade-offs**:

- ✅ **Benefits**: Optimal performance with fast static asset serving
- ✅ **Benefits**: Unobstructed health monitoring for production systems
- ⚠️ **Complexity**: Pipeline order is critical for correct functionality

#### 3. Angular Universal Integration

**Decision**: Use Angular's built-in SSR engine rather than custom solution
**Trade-offs**:

- ✅ **Benefits**: Official Angular support with automatic optimizations
- ✅ **Benefits**: Seamless integration with Angular CLI development workflow
- ⚠️ **Vendor Lock-in**: Tightly coupled to Angular ecosystem

#### 4. Pino Logging Choice

**Decision**: Structured JSON logging over traditional text logs
**Trade-offs**:

- ✅ **Benefits**: High performance, structured queries, security redaction
- ⚠️ **Learning Curve**: Requires JSON log analysis tools for development debugging

## 📡 OpenTelemetry Tracing

### Overview

The server supports distributed tracing via OpenTelemetry. Tracing is **opt-in** — it is only enabled when `OTEL_EXPORTER_OTLP_ENDPOINT` is set. The instrumentation is loaded before the application via Node.js `--import` flag in `otel.mjs`.

### Configuration

| Variable                      | Default                      | Description                                                                                                                                |
| ----------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | _(unset — tracing disabled)_ | OTLP collector endpoint (e.g., `http://localhost:4318`)                                                                                    |
| `OTEL_SERVICE_NAME`           | `lfx-self-serve`             | Service name reported in traces                                                                                                            |
| `OTEL_TRACES_SAMPLER`         | `parentbased_always_on`      | Sampler strategy: `always_on`, `always_off`, `traceidratio`, `parentbased_always_on`, `parentbased_always_off`, `parentbased_traceidratio` |
| `OTEL_TRACES_SAMPLER_ARG`     | `1.0`                        | Sampling ratio (0.0–1.0), clamped and validated                                                                                            |
| `OTEL_LOG_LEVEL`              | `info`                       | Diagnostic log level: `none`, `error`, `warn`, `info`, `debug`, `verbose`, `all`                                                           |
| `APP_VERSION`                 | `development`                | Reported as `service.version` in traces                                                                                                    |

### Instrumentations

- **HTTP** — traces incoming requests (excludes `/livez`, `/readyz`, `/.well-known`)
- **Express** — traces Express route and middleware execution
- **Undici** — traces outgoing `fetch()` requests with header propagation

### Architecture

```text
Node.js startup
  └─ --import ./otel.mjs          # Loaded before application code
      ├─ Checks OTEL_EXPORTER_OTLP_ENDPOINT
      ├─ Configures exporter, sampler, propagators
      ├─ Registers HTTP, Express, Undici instrumentations
      └─ Starts NodeSDK
          └─ server.ts (application code loads with tracing active)
```

## 📁 Modular Architecture

### Server Organization Strategy

The server follows a **domain-driven structure** that separates concerns:

- **server.ts** - Core application bootstrap and middleware orchestration
- **middleware/** - Reusable cross-cutting concerns (auth, logging, error handling)
- **routes/** - Domain-specific API endpoint handlers (projects, meetings)
- **services/** - Business logic and external integrations (AI, microservices)

This organization enables **independent testing** and **scalable development** as the application grows.

### Environment Configuration

The server uses **environment-aware configuration** supporting development, staging, and production deployment patterns with sensible defaults for local development.
