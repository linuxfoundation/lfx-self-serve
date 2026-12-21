<!-- Copyright The Linux Foundation and each contributor to LFX. -->
<!-- SPDX-License-Identifier: MIT -->

# Backend Architecture

## Overview

The LFX One backend follows a modern **Controller-Service pattern** with an Express.js server handling SSR, authentication, and API routing. The architecture emphasizes separation of concerns, structured logging, maintainability, and integration with microservices.

## Architecture Components

### Server Stack

- **Express.js** server with Angular 20 built-in SSR
- **Auth0** authentication integration with express-openid-connect
- **Pino** structured JSON logging with sensitive data redaction
- **PM2** process management for production deployment

### Core Architecture

```text
Request → Controller → Service → Microservice/Data Layer
           ↓            ↓
        Validation    Business Logic
        Logging       Data Transformation
        next(error)   Error Handling
```

### Core Services

- **Logger Service**: Singleton service (`logger.service.ts`) providing unified logging interface for all application logging
- **ETag Service**: Concurrency control for safe data operations
- **Error Classes**: Custom error hierarchy (BaseApiError, AuthenticationError, AuthorizationError, MicroserviceError, ServiceValidationError)

### Architecture Roles

- **Controllers** handle HTTP boundary: validation, logging lifecycle, response
- **Services** handle business logic: API calls via `MicroserviceProxyService`, data transformation
- **Helpers** provide reusable utilities: validation type guards, pagination, polling

## Documentation

| Document                                                                              | Topics                                                                                                  |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [SSR Server](./ssr-server.md)                                                         | Express.js configuration, Angular SSR integration, static assets, health checks                         |
| [Authentication](./authentication.md)                                                 | Auth0 integration, selective auth middleware, M2M tokens, session management                            |
| [Logging & Monitoring](./logging-monitoring.md)                                       | Pino logger service, operation lifecycle, log levels, CloudWatch format                                 |
| [Error Handling](./error-handling-architecture.md)                                    | Error classification, ServiceValidationError, error middleware                                          |
| [Marketing OS Document Revisions](./mktg-document-revisions.md)                       | Immutable revision history, conditional current pointers, reads and attribution                         |
| [Marketing OS Downstream Rebuild](./mktg-rebuild.md)                                  | Current-revision staleness, ordered rebuild sessions, questions and Drafts                              |
| [Server Helpers](./server-helpers.md)                                                 | Validation type guards, pagination helper, polling, URL validation                                      |
| [Pagination](./pagination.md)                                                         | Cursor-based pagination, fetchAllQueryResources, frontend patterns                                      |
| [AI Service](./ai-service.md)                                                         | LiteLLM proxy, meeting agenda generation, JSON schema validation                                        |
| [NATS Integration](./nats-integration.md)                                             | Inter-service messaging, project slug resolution, lazy connections                                      |
| [Snowflake Integration](./snowflake-integration.md)                                   | Analytics queries, connection pooling, query deduplication                                              |
| [Public Meetings](./public-meetings.md)                                               | Unauthenticated meeting access, M2M token flow                                                          |
| [Meeting Messages](./meeting-messages.md)                                             | Organizer messages to guests, bulk invite resend, organizer check, send outcomes                        |
| [Login-Free Vote Links](./vote-links.md)                                              | Token-in-fragment ballots, public proxy routes, send-ballots flow                                       |
| [Mentorship Mentee Registration](./mentorship-mentee-registration.md)                 | Register BFF, replace-all upsert pre-check, error mapping, impersonation block                          |
| [Mentorship Mentor BFF](./mentorship-mentor.md)                                       | Mentor route map, sub-router, controller and services, data source                                      |
| [Mentorship Admin BFF](./mentorship-admin.md)                                         | Admin route map, sub-router, controller and services, shared mappers                                    |
| [EasyCLA Org Lens role-bridge](./easycla-org-lens-role-bridge.md)                     | Who sees Sign CLA vs who can mutate the approval list; ACS hop, not Help Center                         |
| [EasyCLA Project Lens server module](./easycla-project-lens.md)                       | Project-scoped EasyCLA routes, v2 to Salesforce project id, error codes, impersonation block            |
| [Company Lens all employee view](./company-lens-employee-view.md)                     | The `employee-view` read qualification, the view mode, and the redaction tools page stories apply       |
| [Employee view personal data register](./company-lens-employee-view-personal-data.md) | Every place a name or email could reach an employee, per page and endpoint, and the test that guards it |
| [LFX Insights API Tokens](./insights-tokens.md)                                       | PAT service proxy, server-side LaunchDarkly access flag                                                 |
| [Marketing OS Site Health pilot](./marketing-os-pilot.md)                             | Same-origin frame, exact-route gateway proxy, server-evaluated pilot flag                               |
| [Project Applications](./project-applications.md)                                     | Propose-a-project BFF, M2M create, If-Match, accept creates the project                                 |
| [LinkedIn Post Agent](./mktg-linkedin-post.md)                                        | User profile lifecycle, source ingestion, one-off documents, privacy boundaries                         |
| [One-off Result Hook](./mktg-one-off-landing.md)                                      | Current-turn terminal facts, root replies, creator-only failure text                                    |

### Committee Management

- **CommitteeController**: HTTP request handling and validation
- **CommitteeService**: Business logic and microservice integration
- **CRUD Operations**: Create, Read, Update, Delete with ETag concurrency control

### Meeting Management

- **MeetingController**: Meeting CRUD, scheduling, and calendar integration
- **PastMeetingController**: Past meeting recordings and attendance
- **PublicMeetingController**: Public meeting join page (unauthenticated)

### Survey & Vote Management

- **SurveyController/Service**: Survey CRUD, response collection, NPS analytics
- **VoteController/Service**: Poll creation, vote casting, results tabulation

### User & Organization

- **UserController/Service**: User management and preferences
- **ProfileController/Service**: User profile management
- **OrganizationController/Service**: Organization data and membership

### Search & Analytics

- **SearchController/Service**: Cross-entity search functionality
- **AnalyticsController**: Snowflake-powered analytics queries

### Mailing List Management

- **MailingListController/Service**: Mailing list CRUD, subscription management

### AI Integration Service

- **AI Service**: Claude Sonnet integration for meeting agenda generation
- **LiteLLM Proxy**: OpenAI-compatible API proxy for AI model access
- **JSON Schema Validation**: Strict response validation with fallback parsing

### NATS Messaging Service

- **NATS Service**: High-performance inter-service messaging (generic infrastructure)
- **Project Service**: Business logic consuming NATS for project slug resolution, user lookup
- **Lazy Connection Management**: On-demand connection with automatic reconnection
- **Kubernetes Service Discovery**: Native cluster DNS integration for NATS access

### Authentication & Session Management

- **Auth Middleware**: Unified authentication middleware with route classification (public/optional/required)
- **M2M Token Utility**: Machine-to-machine token management for server-side API calls
- **User Context**: Request-scoped AuthContext with user, persona, and organizations

## Key Features

### Architecture & Design Patterns

- **Controller-Service Pattern**: Clean separation between HTTP handling and business logic
- **Logger Service**: Singleton service with request-scoped and infrastructure logging modes
- **Microservice Integration**: Seamless integration with LFX Query Service and other microservices
- **ETag Concurrency Control**: Safe concurrent operations with optimistic locking
- **Custom Error Hierarchy**: Typed error classes for authentication, authorization, validation, and microservice errors

### Core Platform Services

- **Server-Side Rendering**: Angular 20 built-in SSR with Express.js for optimal SEO and performance
- **Authentication**: Auth0 integration with selective route protection (public/optional/required)
- **Structured Logging**: Pino with request correlation, timing, and sensitive data redaction
- **Process Management**: PM2 for production deployment with health monitoring
- **Health Monitoring**: Built-in health check endpoints with detailed system status
- **AI Integration**: Claude Sonnet model integration via LiteLLM proxy for intelligent features

### Development & Quality

- **TypeScript**: Full type safety with shared interfaces across frontend and backend
- **Validation**: Comprehensive input validation with detailed error responses
- **Error Handling**: Custom error class hierarchy with centralized error handler middleware
- **Testing**: E2E testing with Playwright

## Directory Structure

```text
apps/lfx-one/src/server/
├── constants/                # Server-only constants (rewards, etc.)
├── controllers/              # HTTP request handling layer
├── errors/                   # Custom error class hierarchy
├── helpers/                  # Pure utility functions (error serialization, HTTP status, ICS, meeting, poll-endpoint, query-service, URL + input validation)
├── middleware/               # Express middleware (auth, error-handler, rate-limit)
├── pdf-templates/            # PDF generation templates (e.g., visa letters)
├── routes/                   # Express route definitions
├── services/                 # Business logic layer
├── utils/                    # Shared server utilities (auth, lock manager, per-user lock, M2M token, persona, security)
├── server.ts                 # Server bootstrap and route registration
├── server-logger.ts          # Base Pino logger instance
└── server-tracer.ts          # OpenTelemetry tracer and SERVICE_NAME
```

Per-file inventories rot quickly — run `ls apps/lfx-one/src/server/<dir>/` for the canonical listing. The category descriptions above stay stable even as specific files come and go.

### Controllers & Services

Each HTTP boundary typically has a `{domain}.controller.ts` + `{domain}.route.ts` pair (e.g. `meeting.controller.ts` ↔ `meetings.route.ts`) and a backing `{domain}.service.ts`. This three-file pattern is the standard backend convention used throughout the codebase. Domains currently include analytics, badges, committees, copilot, documents, events, impersonation, mailing-lists, meetings (+ past-meetings, public-meetings), navigation, organizations, persona, profile, projects, rewards, search, surveys, training, transactions, user, and votes.

Infrastructure services that don't map to a single HTTP boundary:

- **`logger.service.ts`** — singleton logging service (always prefer over the raw `serverLogger`).
- **`microservice-proxy.service.ts`** — HTTP gateway for every upstream microservice call.
- **`nats.service.ts`** — generic NATS request/reply client (consumed by `project.service.ts` and others for slug resolution, user lookup, etc.).
- **`snowflake.service.ts`** — singleton Snowflake connection pool with query deduplication.
- **`etag.service.ts`** — ETag-based optimistic concurrency control for CRUD resources.
- **`launchdarkly-server.service.ts`** — lazy singleton LaunchDarkly Node SDK client for per-user flag evaluation on the server (needs `LD_SDK_KEY`; fails closed to the caller's default).
- **`persona-detection.service.ts` / `persona-enrichment.service.ts`** — persona classification used by the lens system.
- **`auth0.service.ts`, `cdp.service.ts`, `credly.service.ts`, `ti.service.ts`** — third-party integrations (authentication, analytics, badging).

### Errors

Custom error hierarchy under `errors/`: `BaseApiError` is the root; `AuthenticationError` (401) and `AuthorizationError` (403) live in `authentication.error.ts`; `MicroserviceError` wraps upstream failures; `ServiceValidationError` represents input-validation problems. All errors are exported via `index.ts` and handled centrally by the error-handler middleware.

### Routes

All feature routes are mounted under `/api/<domain>` from `server.ts` — e.g. `/api/meetings`, `/api/committees`, `/api/votes`. Public, unauthenticated surfaces are under `/public/api/*` (currently public meetings and public committees). Health and telemetry endpoints are wired directly in `server.ts`.

## Key Patterns

### Controller Pattern

```typescript
export const getItems = async (req: Request, res: Response, next: NextFunction) => {
  const startTime = logger.startOperation(req, 'get_items', { query: req.query });

  try {
    const result = await itemService.getItems(req, req.query);
    logger.success(req, 'get_items', startTime, { count: result.data.length });
    res.json(result);
  } catch (error) {
    // Do NOT call logger.error() here — apiErrorHandler logs centrally.
    // Use bare `next(error)`. Never `res.status(500).json()`.
    return next(error);
  }
};
```

### Service Pattern

```typescript
export class ItemService {
  public async getItems(req: Request, query: Record<string, any>): Promise<{ data: Item[]; page_token?: string }> {
    logger.debug(req, 'get_items', 'Fetching items', { query_params: Object.keys(query) });

    const { resources, page_token } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Item>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      ...query,
      type: 'item',
    });

    return { data: resources.map((r) => r.data), page_token };
  }
}
```

### Logging Rules

- **Controllers**: `logger.startOperation()` → `logger.success()` on success; prefer a bare `return next(error)` in catch blocks so `apiErrorHandler` logs all errors centrally and no duplicate log is emitted. Logging in a catch block is still legitimate where it earns its place: controllers that handle their own response and never delegate to `next(error)` / `apiErrorHandler` (SSE/streaming, redirect-based auth callbacks, or paths where headers are already sent), partial-failure / batch helpers that log and continue, and cases that attach context the middleware cannot see.
- **Services**: `logger.debug()` for tracing, `logger.info()` for significant operations, `logger.warning()` for graceful errors
- **Never** import `serverLogger` directly — always use `logger` from `logger.service.ts`

See [Logging & Monitoring](./logging-monitoring.md) for full details.

## Best Practices

- **TypeScript**: Strict type checking enabled
- **Interfaces**: All interfaces in shared package (`@lfx-one/shared/interfaces`)
- **Validation**: Comprehensive input validation with detailed error responses
- **Linting**: ESLint with Prettier formatting
- **License Headers**: Required on all source files

## Quick Links

- [Server Configuration](#server-stack)
- [Logging System](#logging-rules)
- [Shared Interfaces](../shared/package-architecture.md)
- [Frontend Integration](../frontend/README.md)
