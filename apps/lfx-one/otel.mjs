// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Console } from 'node:console';

import otelApi from '@opentelemetry/api';
import otelExporterProto from '@opentelemetry/exporter-trace-otlp-proto';
import otelExpress from '@opentelemetry/instrumentation-express';
import otelHttp from '@opentelemetry/instrumentation-http';
import otelUndici from '@opentelemetry/instrumentation-undici';
import otelSdk from '@opentelemetry/sdk-node';
import otelSemconv from '@opentelemetry/semantic-conventions';
import { ATTR_DEPLOYMENT_ENVIRONMENT_NAME } from '@opentelemetry/semantic-conventions/incubating';

const { diag, DiagLogLevel } = otelApi;
const { OTLPTraceExporter: OTLPTraceExporterProto } = otelExporterProto;
const { ExpressInstrumentation } = otelExpress;
const { HttpInstrumentation } = otelHttp;
const { UndiciInstrumentation } = otelUndici;
const { NodeSDK, resources, core, tracing } = otelSdk;
const { resourceFromAttributes } = resources;
const { CompositePropagator, W3CTraceContextPropagator, W3CBaggagePropagator } = core;
const { AlwaysOnSampler, AlwaysOffSampler, TraceIdRatioBasedSampler, ParentBasedSampler } = tracing;
const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } = otelSemconv;

const otlpEndpoint = process.env['OTEL_EXPORTER_OTLP_ENDPOINT'];

// Pages whose `?token=` is a signed credential. Mirrors isInviteLandingPath and
// isMentorshipMentorInvitePath in packages/shared/src/utils/url.utils.ts; this bootstrap imports no app code.
const CREDENTIAL_URL_PATHS = new Set(['/invite', '/invite/error', '/mentorship/mentor/invites']);
// Wallet pass downloads (/api/events/:slug/my-pass/apple and /google): their `?token=` is a signed, user-bound credential (#6561).
// Mirrors WALLET_PASS_DOWNLOAD_PATH_PATTERN in packages/shared/src/utils/credential-redaction.utils.ts.
const WALLET_PASS_CREDENTIAL_PATH_PATTERN = /^\/api\/events\/[^/]+\/my-pass\/(?:apple|google)$/i;
// Levels of `returnTo` followed; a deeper one loses its query. Mirrors CREDENTIAL_REDACTION_MAX_URL_DEPTH.
const MAX_RETURN_TO_DEPTH = 4;
// Upstream path that carries the mentor invite token as a segment.
export const MENTOR_INVITE_UPSTREAM_PATH = '/mentorship/v1/mentor-invites/';
// Upstream mentor candidate search, whose `?search=` can be a full email address. Mirrors the path the BFF builds in
// MentorshipAdminService.getMentorCandidates (MENTORSHIP_PROGRAMS_PATH + /{id}/mentor-candidates).
export const MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN = /\/mentorship\/v1\/programs\/[^/]+\/mentor-candidates\/?$/;
// Upstream Cvent contact search (GET {CVENT_DEFAULT_API_BASE_URL}/contacts?filter=email eq '...' | sourceId eq '...'): the filter holds a person's
// email address or LFID username, and url.full keeps the query string. Matches the '/contacts' path CventService.listContacts requests; CVENT_API_BASE_URL can move the base, so only the trailing path is
// matched. Suppressing any `/contacts` upstream call is the safe direction.
export const CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN = /\/contacts\/?$/;
// Mirrors the incoming route in credential-redaction.utils.ts and the query-service shape in SearchService.
const PEOPLE_SEARCH_PATH = /^\/api\/search\/users\/?$/i;
// The upload name is private on both sides of the Marketing OS relay.
const MARKETING_OS_FILES_PATH = /^\/api\/marketing-os\/projects\/[^/]+\/files\/?$/i;
const MARKETING_OS_ADMIN_PATH = /^\/api\/+marketing-os\/+projects\/+[^/]+\/+admin\//i;
const MARKETING_OS_PERSON_PREFIX = /^\/api\/+marketing-os\/+projects\/+[^/]+\/+admin\/+org\/+people\/+(?=[^/])/i;

// Suppress the whole Undici span, including the URL in exceptions recorded on 5xx.
export function isUpstreamMarketingOsAdminPii(url) {
  const path = routedPath(url.pathname);
  return /\/projects\/[^/]+\/marketing-os\/api\/admin\//i.test(path) &&
    (url.searchParams.has('search') || /\/admin\/org\/people\/[^/]+/i.test(path));
}

export function isUpstreamMarketingOsUpload(url) {
  return /\/projects\/[^/]+\/marketing-os\/api\/files\/?$/i.test(url.pathname) && url.searchParams.has('name');
}

// Project Lens ICLA search: `searchTerm` is a name, email or username. Mirrors the incoming route in credential-redaction.utils.ts.
const ICLA_SIGNATURE_SEARCH_PATH = /^\/api\/projects\/[^/]+\/easycla\/cla-groups\/[^/]+\/icla\/signatures\/?$/i;
// The EasyCLA request ProjectClaService.listIclaSignatures makes carries the same term.
export const ICLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN = /\/v4\/cla-group\/[^/]+\/icla\/signatures\/?$/;

export function isUpstreamIclaSignatureSearch(url) {
  return ICLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN.test(url.pathname) && url.searchParams.has('searchTerm');
}

const CCLA_SIGNATURE_SEARCH_PATH = /^\/api\/projects\/[^/]+\/easycla\/cla-groups\/[^/]+\/ccla\/signatures\/?$/i;
export const CCLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN = /\/v4\/signatures\/project\/[^/]+\/?$/;

export function isUpstreamCclaSignatureSearch(url) {
  return CCLA_SIGNATURE_SEARCH_UPSTREAM_PATH_PATTERN.test(url.pathname) && url.searchParams.has('searchTerm');
}

const CLA_ACTIVITY_SEARCH_PATH = /^\/api\/projects\/[^/]+\/easycla\/(?:cla-groups\/[^/]+\/)?activity\/?$/i;
const ORG_AUDIT_LOG_SEARCH_PATH = /^\/api\/orgs\/[^/]+\/lens\/audit-log\/?$/i;
export const CLA_EVENTS_SEARCH_UPSTREAM_PATH_PATTERN = /\/v4\/events\/(?:foundation|project)\/[^/]+\/?$/;

export function isUpstreamClaEventsSearch(url) {
  return CLA_EVENTS_SEARCH_UPSTREAM_PATH_PATTERN.test(url.pathname) && url.searchParams.has('searchTerm');
}

// Only `name` and the `email:` / `username:` tags hold a typed term. Other `tags` values (e.g. `committee_uid:<uuid>` on the roster read) carry no
// personal data, so those requests keep their outbound span.
const PEOPLE_SEARCH_TAG = /^(email|username):/i;
// The registrant name lookup for a pasted member list matches addresses with `filters_or` (#7154).
const PEOPLE_EMAIL_FILTER = /^(email|case_insensitive_email):/i;

export function isUpstreamPeopleSearch(url) {
  const type = url.searchParams.get('type');
  return (
    /\/query\/resources\/?$/.test(url.pathname) &&
    (type === 'committee_member' || type === 'v1_meeting_registrant') &&
    (url.searchParams.has('name') ||
      url.searchParams.getAll('tags').some((tag) => PEOPLE_SEARCH_TAG.test(tag)) ||
      url.searchParams.getAll('filters_or').some((filter) => PEOPLE_EMAIL_FILTER.test(filter)))
  );
}

// The `?code=` of the register page (#6555) and the public event page (#7936) is a discount code. Mirrors REGISTER_PAGE_PATH_PATTERN and
// PUBLIC_EVENT_PAGE_PATH_PATTERN in packages/shared/src/utils/credential-redaction.utils.ts.
const DISCOUNT_CODE_PAGE_PATH_PATTERN = /^\/events\/[^/]+(?:\/register)?\/?$/i;

// The sign-in callback's `state` carries the page to return to, discount code included (#7722). Mirrors SIGN_IN_CALLBACK_PATH_PATTERN there.
const SIGN_IN_CALLBACK_PATH_PATTERN = /^\/callback\/?$/i;

// `pathname` as the Angular router matches it: matrix parameters dropped, each segment percent-decoded. Mirrors routedPath in
// packages/shared/src/utils/credential-redaction.utils.ts.
function routedPath(pathname) {
  return pathname
    .split('/')
    .map((segment) => {
      const bare = segment.split(';')[0];
      try {
        // An encoded slash stays inside its segment, as the router keeps it.
        return decodeURIComponent(bare).replace(/\//g, '%2F');
      } catch {
        return bare;
      }
    })
    .join('/');
}

/**
 * Redacts credentials, upload filenames and search terms from inbound span URLs,
 * including nested URLs. A URL nested more than {@link MAX_RETURN_TO_DEPTH} levels deep loses its query string.
 */
export function redactCredentialUrl(rawUrl) {
  return redactCredentialUrlAt(rawUrl, 0);
}

function redactCredentialUrlAt(rawUrl, depth) {
  try {
    const url = new URL(rawUrl, 'http://localhost');
    const path = url.pathname.length > 1 && url.pathname.endsWith('/') ? url.pathname.slice(0, -1) : url.pathname;
    const normalizedPath = routedPath(url.pathname);
    const isCredentialPath = CREDENTIAL_URL_PATHS.has(path) || WALLET_PASS_CREDENTIAL_PATH_PATTERN.test(path);
    const personPrefix = MARKETING_OS_PERSON_PREFIX.exec(normalizedPath)?.[0];
    if (personPrefix) {
      const segments = url.pathname.split('/');
      segments[personPrefix.split('/').length - 1] = 'redacted';
      url.pathname = segments.join('/');
    }
    let redacted = !!personPrefix;
    // Walk every entry rather than get/set by key, so each value of a repeated key is redacted and kept in place.
    const entries = [...url.searchParams].map(([key, value]) => {
      if (
        (isCredentialPath && key === 'token') ||
        (PEOPLE_SEARCH_PATH.test(path) && (key === 'name' || key === 'tags')) ||
        (MARKETING_OS_FILES_PATH.test(normalizedPath) && key === 'name') ||
        (MARKETING_OS_ADMIN_PATH.test(normalizedPath) && key === 'search') ||
        (ICLA_SIGNATURE_SEARCH_PATH.test(path) && key === 'searchTerm') ||
        (CCLA_SIGNATURE_SEARCH_PATH.test(path) && key === 'searchTerm') ||
        (CLA_ACTIVITY_SEARCH_PATH.test(path) && key === 'searchTerm') ||
        (ORG_AUDIT_LOG_SEARCH_PATH.test(path) && key === 'search') ||
        (DISCOUNT_CODE_PAGE_PATH_PATTERN.test(normalizedPath) && key.toLowerCase() === 'code') ||
        (SIGN_IN_CALLBACK_PATH_PATTERN.test(path) && key === 'state')
      ) {
        redacted = true;
        return [key, 'redacted'];
      }
      if ((key === 'returnTo' && value) || isNestedUrlWithQuery(value)) {
        const next = depth < MAX_RETURN_TO_DEPTH ? redactCredentialUrlAt(value, depth + 1) : value.split('?')[0];
        if (next !== value) {
          redacted = true;
          return [key, next];
        }
      }
      return [key, value];
    });
    if (!redacted) {
      return rawUrl;
    }
    url.search = new URLSearchParams(entries).toString();
    return `${url.pathname}${url.search}`;
  } catch {
    return rawUrl.includes('token') || rawUrl.includes('/register') || rawUrl.includes('/events/') ? rawUrl.split('?')[0] : rawUrl;
  }
}

// A query value that is itself a root-relative or absolute URL with a query. Mirrors isNestedUrlWithQuery in
// packages/shared/src/utils/credential-redaction.utils.ts.
function isNestedUrlWithQuery(value) {
  return (value.startsWith('/') || /^https?:\/\//i.test(value)) && value.includes('?');
}

// Minimal JSON logger for otel.mjs — serverLogger is not available here since
// this module runs via --import before the server module loads.
// JSON.stringify is wrapped in try/catch so non-serializable values (bigint,
// circular structures) never crash the process; falls back to a minimal line.
// The replacer normalizes Error instances so their message and stack are
// captured — by default JSON.stringify serializes Error as {}.
// Console is constructed with ignoreErrors:true (the default) so async stream
// errors (e.g. EPIPE when stdout is piped to a closed consumer) are suppressed
// and never crash the boot path — try/catch alone cannot catch async pipe errors.
function otelReplacer(_key, value) {
  if (value instanceof Error) {
    return { message: value.message, stack: value.stack, name: value.name };
  }
  return value;
}
const _otelConsole = new Console({ stdout: process.stdout, ignoreErrors: true });
function otelWrite(level, msg, extra) {
  let line;
  try {
    line = JSON.stringify({ level, msg, ...extra }, otelReplacer);
  } catch {
    line = JSON.stringify({ level, msg });
  }
  _otelConsole.log(line);
}
const otelLog = {
  info: (msg, extra) => otelWrite('INFO', msg, extra),
  warn: (msg, extra) => otelWrite('WARN', msg, extra),
  error: (msg, extra) => otelWrite('ERROR', msg, extra),
  debug: (msg, extra) => otelWrite('DEBUG', msg, extra),
};

if (!otlpEndpoint) {
  otelLog.info('[otel] OTEL_EXPORTER_OTLP_ENDPOINT not set, tracing disabled');
} else {
  const logLevel = (process.env['OTEL_LOG_LEVEL'] || 'info').toLowerCase();
  const diagLevelMap = {
    none: DiagLogLevel.NONE,
    error: DiagLogLevel.ERROR,
    warn: DiagLogLevel.WARN,
    info: DiagLogLevel.INFO,
    debug: DiagLogLevel.DEBUG,
    verbose: DiagLogLevel.VERBOSE,
    all: DiagLogLevel.ALL,
  };

  // Custom JSON diag logger so OTel diagnostic output stays single-line JSON.
  const jsonDiagLogger = {
    error: (msg, ...args) => otelLog.error(`[otel] ${msg}`, args.length ? { args } : undefined),
    warn: (msg, ...args) => otelLog.warn(`[otel] ${msg}`, args.length ? { args } : undefined),
    info: (msg, ...args) => otelLog.info(`[otel] ${msg}`, args.length ? { args } : undefined),
    debug: (msg, ...args) => otelLog.debug(`[otel] ${msg}`, args.length ? { args } : undefined),
    verbose: (msg, ...args) => otelLog.debug(`[otel] ${msg}`, args.length ? { args } : undefined),
  };
  if (diagLevelMap[logLevel] !== undefined) {
    diag.setLogger(jsonDiagLogger, diagLevelMap[logLevel]);
  } else {
    otelLog.warn(`[otel] Unknown OTEL_LOG_LEVEL: ${logLevel}, defaulting to info`);
    diag.setLogger(jsonDiagLogger, DiagLogLevel.INFO);
  }

  const serviceName = process.env['OTEL_SERVICE_NAME'] || 'lfx-self-serve';
  const serviceVersion = process.env['APP_VERSION'] || 'development';

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: serviceName,
    [ATTR_SERVICE_VERSION]: serviceVersion,
    [ATTR_DEPLOYMENT_ENVIRONMENT_NAME]: ({ dev: 'development', stage: 'staging', prod: 'production' })[process.env['NODE_ENV']] ?? (process.env['NODE_ENV'] || 'development'),
  });

  const traceExporter = new OTLPTraceExporterProto({ url: `${otlpEndpoint}/v1/traces` });

  // Trace sampling ratio (0.0 to 1.0, default 1.0 = sample everything)
  const rawRatio = parseFloat(process.env['OTEL_TRACES_SAMPLER_ARG'] || '1.0');
  const traceRatio = Number.isFinite(rawRatio) ? Math.min(1.0, Math.max(0.0, rawRatio)) : 1.0;
  if (process.env['OTEL_TRACES_SAMPLER_ARG'] && (!Number.isFinite(rawRatio) || rawRatio < 0 || rawRatio > 1)) {
    otelLog.warn(`[otel] Invalid OTEL_TRACES_SAMPLER_ARG=${process.env['OTEL_TRACES_SAMPLER_ARG']}, using ${traceRatio}`);
  }

  // OTEL_TRACES_SAMPLER selects the sampler strategy (default: parentbased_always_on)
  const samplerName = (process.env['OTEL_TRACES_SAMPLER'] || 'parentbased_always_on').toLowerCase();
  const knownSamplers = ['always_on', 'always_off', 'traceidratio', 'parentbased_always_on', 'parentbased_always_off', 'parentbased_traceidratio'];
  if (!knownSamplers.includes(samplerName)) {
    otelLog.warn(`[otel] Unknown sampler: ${samplerName}, falling back to parentbased_always_on`);
  }
  let sampler;
  switch (samplerName) {
    case 'always_on':
      sampler = new AlwaysOnSampler();
      break;
    case 'always_off':
      sampler = new AlwaysOffSampler();
      break;
    case 'traceidratio':
      sampler = new TraceIdRatioBasedSampler(traceRatio);
      break;
    case 'parentbased_always_on':
      sampler = new ParentBasedSampler({ root: new AlwaysOnSampler() });
      break;
    case 'parentbased_always_off':
      sampler = new ParentBasedSampler({ root: new AlwaysOffSampler() });
      break;
    case 'parentbased_traceidratio':
      sampler = new ParentBasedSampler({ root: new TraceIdRatioBasedSampler(traceRatio) });
      break;
    default:
      sampler = new ParentBasedSampler({ root: new AlwaysOnSampler() });
      break;
  }

  const textMapPropagator = new CompositePropagator({
    propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()],
  });

  const sdk = new NodeSDK({
    resource,
    traceExporter,
    sampler,
    textMapPropagator,
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => {
          const url = req.url || '';
          return url === '/livez' || url === '/readyz' || url.startsWith('/.well-known');
        },
        // The path can carry a Marketing OS LFID, and the query can carry credentials or typed searches.
        requestHook: (span, request) => {
          if (typeof request.url !== 'string') return;
          const redacted = redactCredentialUrl(request.url);
          if (redacted === request.url) return;
          if (MARKETING_OS_PERSON_PREFIX.test(routedPath(redacted.split('?')[0]))) {
            span.setAttribute('url.path', redacted.split('?')[0]);
          }
          span.setAttribute('url.query', redacted.split('?')[1] ?? '');
        },
        applyCustomAttributesOnSpan: (span, request, response) => {
          const req = 'req' in response ? response.req : undefined;
          if (!req) return;

          const routePath = req.route?.path;
          // Skip pure wildcard route paths ('**', '*', '/*', '/**') leaked from
          // static-asset fallthrough — they collapse SSR traffic into a single bucket.
          const isWildcardOnly = typeof routePath === 'string' && /^\/?\*+$/.test(routePath);

          if (routePath && !isWildcardOnly) {
            const baseUrl = req.baseUrl || '';
            let fullRoute = `${baseUrl}${routePath}`;
            // Strip trailing slash from mounted router root (e.g. `/api/meetings/` → `/api/meetings`).
            if (fullRoute.length > 1 && fullRoute.endsWith('/')) {
              fullRoute = fullRoute.slice(0, -1);
            }
            span.setAttribute('http.route', fullRoute);
            span.updateName(`${request.method} ${fullRoute}`);
            return;
          }

          const url = (req.originalUrl || req.url || '').split('?')[0];
          const segments = url.split('/').filter(Boolean);
          let bucket;
          if (segments.length === 0) {
            bucket = '/';
          } else if (segments.length === 1) {
            // Single-segment URLs (e.g. `/login`) are concrete endpoints, not prefixes.
            bucket = `/${segments[0]}`;
          } else {
            bucket = `/${segments[0]}/*`;
          }
          span.setAttribute('http.route', bucket);
          span.updateName(`${request.method} ${bucket}`);
        },
      }),
      new ExpressInstrumentation(),
      new UndiciInstrumentation({
        // Skip instrumentation entirely for Slack incoming-webhook requests (LFXV2-3080): the
        // URL path itself carries a bearer credential (https://hooks.slack.com/services/T…/B…/<secret>),
        // and this instrumentation records url.full/url.path as span attributes with no
        // redaction — the SENSITIVE_FIELDS/logger.sanitize() defense elsewhere in this repo has
        // no reach into the OTel pipeline. ignoreRequestHook returning true suppresses span
        // creation entirely, which also prevents responseHook below from ever seeing this
        // request (it looks up a per-request record that's only populated when a span exists).
        // The 'hooks.slack.com' host below is intentionally duplicated from
        // SLACK_INCOMING_WEBHOOK_URL_PATTERN in packages/shared/src/constants/committees.constants.ts
        // rather than importing it: that constant is a full-URL regex anchored on the exact
        // credential-bearing path, while this check only compares the derived URL's .hostname —
        // deliberately broader, since suppressing every request to the host is the safe direction
        // for a redaction guard (a well-formed-webhook-only check would fail open on a malformed
        // but still credential-bearing URL). This OTel bootstrap also deliberately avoids
        // importing any app-side package, so no app code loads before instrumentations are
        // registered. If the allowlisted host ever changes there, update it here too.
        //
        // Builds the exact same URL undici's own span code exports as url.full — new
        // URL(request.path, request.origin) (@opentelemetry/instrumentation-undici's
        // build/src/undici.js) — and checks its .hostname, rather than comparing request.origin
        // to the literal string 'https://hooks.slack.com'. request.path can itself be absolute
        // and override request.origin entirely, so comparing origin alone could disagree with
        // what's actually exported; deriving from the identical expression means this guard
        // can't diverge from it. On a malformed input this falls back to normal instrumentation
        // (undici's own construction would throw on the same input and skip the span anyway, so
        // that fallback is provably harmless here, not merely assumed safe).
        // The mentor-invite upstream call carries the signed invite token as a path segment, so it
        // is suppressed the same way: url.full/url.path would export the credential. The mentor
        // candidate search is suppressed too: its query can be a full email address, and url.full
        // keeps the query string. So is the Cvent contact search, whose filter holds an email or an LFID username.
        ignoreRequestHook: (request) => {
          try {
            const url = new URL(request.path, request.origin);
            return (
              url.hostname === 'hooks.slack.com' ||
              url.pathname.includes(MENTOR_INVITE_UPSTREAM_PATH) ||
              MENTOR_CANDIDATES_UPSTREAM_PATH_PATTERN.test(url.pathname) ||
              CVENT_CONTACT_SEARCH_UPSTREAM_PATH_PATTERN.test(url.pathname) ||
              // The query-service request URL carries the same search term as the inbound people search.
              isUpstreamPeopleSearch(url) ||
              isUpstreamMarketingOsUpload(url) ||
              isUpstreamMarketingOsAdminPii(url) ||
              isUpstreamIclaSignatureSearch(url) ||
              isUpstreamCclaSignatureSearch(url) ||
              isUpstreamClaEventsSearch(url)
            );
          } catch {
            return false;
          }
        },
        headersToSpanAttributes: {
          requestHeaders: ['content-type'],
          responseHeaders: ['content-type'],
        },
        responseHook: (span, { request, response }) => {
          if (response.statusCode >= 500) {
            const path = request.path.split('?')[0];
            const err = new Error(
              `HTTP ${response.statusCode} ${request.method} ${request.origin}${path}`
            );
            err.name = 'HttpClientError';
            span.recordException(err);
          }
        },
      }),
    ],
  });

  try {
    await sdk.start();
    otelLog.info('[otel] Tracing enabled', { service: serviceName, version: serviceVersion, sampler: samplerName, ratio: traceRatio });
  } catch (err) {
    otelLog.error('[otel] Failed to start SDK', { err: err instanceof Error ? { message: err.message, stack: err.stack } : { message: String(err) } });
  }

  const shutdown = async () => {
    try {
      await sdk.shutdown();
      otelLog.info('[otel] SDK shut down successfully');
    } catch (err) {
      otelLog.error('[otel] Error shutting down SDK', { err: err instanceof Error ? { message: err.message, stack: err.stack } : { message: String(err) } });
    }
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

// Cold-start boot marker (see #1378) — fires on both the OTEL-enabled and
// OTEL-disabled paths above, since --import completes before server.mjs loads
// and this is otherwise the only place the otel import cost is observable.
otelLog.info('[otel] import complete', { elapsed_ms: Math.round(performance.now()) });
