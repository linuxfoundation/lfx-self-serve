---
description: Server logging rules — logger service, controller vs service responsibility, log levels
paths:
  - '**/server/**'
---

# Logging

Full API, examples and Pino configuration: `docs/architecture/backend/logging-monitoring.md`. Read it before changing the logger itself or writing a new controller or service.

- Log through `logger` from `logger.service.ts`. Never call `serverLogger` or `req.log` directly.
- Pass `req` wherever one exists, so lines carry `request_id`. Pass `undefined` only for infrastructure (NATS, Snowflake pool, startup, shutdown).
- Operation names are snake_case. Never log tokens, passwords or raw PII.
- Keep usernames and email addresses out of logged URLs. When a new route includes either in its path, add a pattern to `apps/lfx-one/src/server/utils/redact-person-path.util.ts`.

## Who logs what

- **Controllers** own the operation: one `logger.startOperation()` per endpoint, `logger.success()` on the happy path, and a bare `return next(error)` in the catch block. `apiErrorHandler` logs every error centrally, so `logger.error()` before `next(error)` duplicates it.
  - Exception: a controller that ends its own response in the catch block (e.g. SSE with `res.end()`) logs the error itself, because `apiErrorHandler` never runs.
- **Services** use `debug`, `info` and `warning`. Never call `startOperation()` with the calling controller's operation name.
- **Infrastructure** code with no request may use the full `startOperation` / `success` / `error` lifecycle.

## Levels (ADR 0002)

`startOperation` and `success` pick their own level: reads log at DEBUG, writes log one INFO line on success, infrastructure logs at INFO.

- **INFO** in a service: significant business operations worth seeing in production (V1 to V2 transformations, enrichment, multi-step orchestration). Log it only when the work actually happens, not on every call: an enrichment step logs its count only when it enriched something.
- **DEBUG**: step-by-step tracing, lookups and simple fetches.
- **WARN**: recoverable problems, such as returning `null` or an empty array after a failure. `apiErrorHandler` logs validation errors at WARN.
  - Exception: if a caller can trigger a service fallback with invalid input (e.g. a malformed query param), log at DEBUG, so external input can't flood WARN (#1938). This does not apply to `ServiceValidationError`.
- **ERROR**: failures that stop the operation. Pass the error object itself, never `error.message`, so the stack trace is kept (in `warning`, `info` and `debug` metadata, use the `err` key).
