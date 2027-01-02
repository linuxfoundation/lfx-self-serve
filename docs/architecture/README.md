# Architecture Documentation

## 🏗 System Overview

LFX One is a modern Angular 20 SSR application built with stable zoneless change detection, featuring a sophisticated backend architecture and comprehensive design system integration.

## 📖 Architecture Documentation Guide

### 🧭 Placement Decisions

- **[Placement Decision Trees](./placement.md)** — where new components, modules, types, backend services go; user-token vs M2M; when to push work upstream first.

### 🎨 Frontend Architecture

- **[Frontend Overview](./frontend/README.md)** - Angular 20 architecture with zoneless change detection
- **[Angular Patterns](./frontend/angular-patterns.md)** - Modern Angular 20 development patterns with signals
- **[Project Marketing kit](./frontend/marketing-kit.md)** - Family catalog, document-state provenance, routed tabs and export integration slot
- **[Component Architecture](./frontend/component-architecture.md)** - PrimeNG wrapper components and design patterns
- **[Lens & Persona System](./frontend/lens-system.md)** - LensService, persona detection, ProjectContextService
- **[Persona Detection Pipeline](./frontend/persona-detection.md)** - Upstream persona-service NATS contract, detection→persona mapping, caching, SSR hydration
- **[Styling System](./frontend/styling-system.md)** - CSS layers, Tailwind, and LFX UI Core integration
- **[State Management](./frontend/state-management.md)** - Angular Signals and reactive programming
- **[Drawer Pattern](./frontend/drawer-pattern.md)** - Drawer components, lazy data, chart integration
- **[Feature Flags](./frontend/feature-flags.md)** - OpenFeature + LaunchDarkly wiring
- **[Marketing OS AEO/GEO Audits](./frontend/mktg-aeo-geo.md)** - One-off intake, generating-document handoff and stored report presentation
- **[Performance](./frontend/performance.md)** - SSR, build optimizations, and performance strategies
- **[Lazy Loading Strategy](./frontend/lazy-loading-preloading-strategy.md)** - Route optimization and code splitting
- **[Public Meeting Join](./frontend/public-meeting-join.md)** - Anonymous and authenticated join flows, access model, attachment gating
- **[Vote Presenter View](./frontend/vote-presenter.md)** - Chrome-less presenter route, `vote#writer` gate, visibility-aware polling, secrecy rules
- **[Member 360 Documents](./frontend/marketing-os-member-360.md)** - Form-only runs, live activity, typed rankings, tracker parsing and workbook export

### 🖥 Backend Architecture

- **[Backend Overview](./backend/README.md)** - Express.js with Controller-Service pattern
- **[SSR Server](./backend/ssr-server.md)** - Angular Universal and Express.js configuration
- **[Native Marketing OS](./backend/marketing-os-native.md)** - CMO Agent, Inbox and Brand Manager served through the gateway
- **[SSR Cold-Start Timeline](./backend/ssr-startup.md)** - Measured pod cold-start phase breakdown and probe budget rationale
- **[Authentication](./backend/authentication.md)** - Auth0 integration and JWT handling
- **[Impersonation](./backend/impersonation.md)** - Auth0 CTE flow and effective-identity helpers
- **[Rate Limiting](./backend/rate-limiting.md)** - `express-rate-limit` budgets for `/api`, `/public/api`, `/login`
- **[Observability](./backend/observability.md)** - OpenTelemetry auto-instrumentation and custom spans
- **[Logging & Monitoring](./backend/logging-monitoring.md)** - Pino structured logging and monitoring
- **[Server Helpers](./backend/server-helpers.md)** - Validation, pagination, URL validation, polling
- **[Pagination](./backend/pagination.md)** - Cursor-based pagination and `fetchAllQueryResources`
- **[AI Service](./backend/ai-service.md)** - Claude Sonnet integration for meeting agenda generation
- **[NATS Integration](./backend/nats-integration.md)** - Inter-service messaging and project resolution
- **[Snowflake Integration](./backend/snowflake-integration.md)** - Singleton pool, query deduplication
- **[Public Meetings](./backend/public-meetings.md)** - Unauthenticated meeting access, M2M tokens
- **[Public Event Page](./backend/public-event-page.md)** - Signed-out event page and its public read
- **[Meeting Messages](./backend/meeting-messages.md)** - Organizer messages to guests and bulk invite resend, authorization, send outcomes
- **[Mentorship Mentee Registration](./backend/mentorship-mentee-registration.md)** - Register BFF, existing-profile pre-check, error mapping
- **[Mentorship Mentor BFF](./backend/mentorship-mentor.md)** - Mentor route map, sub-router, controller and services, data source
- **[Mentorship Admin BFF](./backend/mentorship-admin.md)** - Admin route map, sub-router, controller and services, shared mappers
- **[Mentorship Task Writes](./backend/mentorship-tasks.md)** - Task create and edit routes shared by the admin and mentor program details
- **[LFX Insights API Tokens](./backend/insights-tokens.md)** - PAT service proxy, server-side LaunchDarkly access flag
- **[Error Handling](./backend/error-handling-architecture.md)** - Comprehensive error handling patterns
- **[LinkedIn Post Agent](./backend/mktg-linkedin-post.md)** - Per-user profile lifecycle, source ingestion, one-off documents and privacy boundaries

### 📦 Shared Package Architecture

- **[Shared Package Overview](./shared/README.md)** - Centralized types and constants
- **[Package Architecture](./shared/package-architecture.md)** - Interface patterns and module design
- **[Development Workflow](./shared/development-workflow.md)** - Hot reloading and build processes

### 🧪 Testing Architecture

- **[E2E Testing](./testing/e2e-testing.md)** - Comprehensive end-to-end testing with dual architecture
- **[Testing Best Practices](./testing/testing-best-practices.md)** - Testing patterns and implementation guide

## 🎯 Quick Navigation by Use Case

### New Developer Onboarding

1. **[System Overview](../architecture.md)** - Start here for complete technical overview
2. **[Development Setup](../../AGENTS.md)** - Environment setup and development patterns
3. **[Frontend Overview](./frontend/README.md)** - Frontend architecture and patterns
4. **[Backend Overview](./backend/README.md)** - Backend architecture and services

### Frontend Development

1. **[Angular Patterns](./frontend/angular-patterns.md)** - Modern Angular 20 patterns
2. **[Component Architecture](./frontend/component-architecture.md)** - Component patterns and wrappers
3. **[Styling System](./frontend/styling-system.md)** - CSS, Tailwind, and design system
4. **[State Management](./frontend/state-management.md)** - Angular Signals patterns

### Backend Development

1. **[Backend Overview](./backend/README.md)** - Architecture and patterns
2. **[SSR Server](./backend/ssr-server.md)** - Express.js and SSR setup
3. **[Authentication](./backend/authentication.md)** - Auth0 integration
4. **[AI Service](./backend/ai-service.md)** - AI integration patterns

### Testing & Quality

1. **[E2E Testing](./testing/e2e-testing.md)** - Playwright testing with dual architecture
2. **[Testing Best Practices](./testing/testing-best-practices.md)** - Testing patterns and guidelines
3. **[Performance](./frontend/performance.md)** - Performance optimization strategies

### DevOps & Deployment

1. **[Deployment Architecture](./deployment.md)** — Full CI/CD pipeline: build environments, main-branch dev deployment, PR branch previews, and the release (tag → staging/prod) flow. Start here.
2. **[Deploy Preview](../../CONTRIBUTING.md#deploy-preview)** — Step-by-step guide: how to add the `deploy-preview` label, what the workflow does, cleanup, and troubleshooting.
3. **[Feature Branch Deployment Runbook](../runbooks/feature-branch-deployment.md)** — Detailed runbook: branch selection, environment setup, verification, teardown, and common scenarios (adding secrets, changing resource limits).
4. **[Helm Chart](../../charts/lfx-self-serve/README.md)** — Chart parameter reference, values schema, and local installation. Deployed values, environment promotion, and ApplicationSets live in the `lfx-v2-argocd` sibling repo.
5. **[Logging & Monitoring](./backend/logging-monitoring.md)** - Production monitoring
6. **[Error Handling](./backend/error-handling-architecture.md)** - Error management

## 🔧 Technology Stack Summary

### Frontend

- **Angular 20** with stable zoneless change detection
- **Angular Signals** for reactive state management
- **PrimeNG 20** with custom LFX UI Core preset
- **Tailwind CSS v3** with CSS layers architecture

### Backend

- **Express.js** server with Angular Universal SSR
- **Auth0** authentication integration
- **Pino** structured JSON logging
- **PM2** production process management

### Development Tools

- **Turborepo** monorepo build system
- **TypeScript** strict mode with path mappings
- **ESLint** with Angular-specific rules
- **Playwright** for E2E testing

## 📚 Related Documentation

- **[Main Project README](../../README.md)** - Project overview and getting started
- **[Development Guide](../../AGENTS.md)** - Claude Code assistant and development patterns
- **[Troubleshooting](../troubleshooting.md)** - Common issues and solutions
- **[Testing Guide](./testing/e2e-testing.md)** - Comprehensive E2E testing with Playwright

---

_This documentation reflects the current state of the LFX v2 UI application architecture. For questions or updates, file a GitHub Issue on [`linuxfoundation/lfx-self-serve`](https://github.com/linuxfoundation/lfx-self-serve/issues)._
