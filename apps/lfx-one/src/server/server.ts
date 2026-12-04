// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { APP_BASE_HREF } from '@angular/common';
import { REQUEST } from '@angular/core';
import { AngularNodeAppEngine, createNodeRequestHandler, isMainModule, writeResponseToNodeResponse } from '@angular/ssr/node';
import { GW_EMBED_ROUTE_PREFIXES, GW_EMBED_STYLESHEET_ROUTE } from '@lfx-one/shared/constants';
import { AuthContext, RuntimeConfig, ServerRequestContext, User } from '@lfx-one/shared/interfaces';
import { redactLoggedUrl } from '@lfx-one/shared/utils/credential-redaction.utils';
import express, { NextFunction, Request, Response } from 'express';
import { attemptSilentLogin, auth, ConfigParams } from 'express-openid-connect';
import { randomBytes } from 'node:crypto';
import { Server as HttpServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pinoHttp from 'pino-http';

import { ProfileController } from './controllers/profile.controller';
import { logAiModelConfig } from './helpers/ai-model.helper';
import { customErrorSerializer } from './helpers/error-serializer';
import { attachGwDrainGuard, gwMountPath, isGwProxyPath } from './helpers/gw-api.helper';
import { buildGwRuntimeConfig } from './helpers/gw-runtime-config.helper';
import { withMentorshipLoginId } from './helpers/mentorship-api.helper';
import { applySsrCacheHeaders } from './helpers/ssr-cache-headers.helper';
import { resolveStoredDisplayName } from './helpers/ssr-display-name.helper';
import { resolveSsrFlags } from './helpers/ssr-flags.helper';
import { applySsrRenderStatus } from './helpers/ssr-render-status.helper';
import { validateAndSanitizeUrl } from './helpers/url-validation';
import { AuthenticationError } from './errors';
import { authMiddleware } from './middleware/auth.middleware';
import { createBrowserAssetsMiddleware } from './middleware/browser-assets.middleware';
import { clearIntercomCookies } from './middleware/clear-intercom-cookies.middleware';
import { redirectLegacyUrls } from './middleware/redirect-legacy-urls.middleware';
import { endGatewazeSessionOnLogout } from './middleware/end-gatewaze-session-on-logout.middleware';
import { apiErrorHandler } from './middleware/error-handler.middleware';
import { openprofileRedirect } from './middleware/openprofile-redirect.middleware';
import { apiRateLimiter, authRateLimiter, publicApiRateLimiter } from './middleware/rate-limit.middleware';
import analyticsRouter from './routes/analytics.route';
import inviteRouter from './routes/invite.route';
import badgesRouter from './routes/badges.route';
import campaignsRouter from './routes/campaigns.route';
import changelogRouter from './routes/changelog.route';
import committeesRouter from './routes/committees.route';
import copilotRouter from './routes/copilot.route';
import createPickerRouter from './routes/create-picker.route';
import companiesRouter from './routes/companies.route';
import documentsRouter from './routes/documents.route';
import enrollmentRouter from './routes/enrollment.route';
import eventsRouter from './routes/events.route';
import { createEventsRegisterHandler } from './routes/events-register.route';
import formationPipelineRouter from './routes/formation-pipeline.route';
import formationsRouter from './routes/formations.route';
import gatewazeRouter from './routes/gatewaze.route';
import projectApplicationsRouter from './routes/project-applications.route';
import gwEmbedStylesheetRouter from './routes/gw-embed-stylesheet.route';
import impersonationRouter from './routes/impersonation.route';
import mailingListsRouter from './routes/mailing-lists.route';
import meetingsRouter from './routes/meetings.route';
import meetupsRouter from './routes/meetups.route';
import navigationRouter from './routes/navigation.route';
import newsletterPublicationsRouter from './routes/newsletter-publications.route';
import newslettersRouter from './routes/newsletters.route';
import organizationsRouter from './routes/organizations.route';
import orgsRouter from './routes/orgs.route';
import pastMeetingsRouter from './routes/past-meetings.route';
import personaRouter from './routes/persona.route';
import profileRouter from './routes/profile.route';
import projectsRouter from './routes/projects.route';
import publicCommitteesRouter from './routes/public-committees.route';
import publicFoundationsRouter from './routes/public-foundations.route';
import publicGroupsRouter from './routes/public-groups.route';
import publicMeetingsRouter from './routes/public-meetings.route';
import publicNewslettersRouter from './routes/public-newsletters.route';
import publicVotesRouter from './routes/public-votes.route';
import publicProfileRouter from './routes/public-profile.route';
import publicProjectsRouter from './routes/public-projects.route';
import publicShareKitsRouter from './routes/public-share-kits.route';
import rewardsRouter from './routes/rewards.route';
import searchRouter from './routes/search.route';
import sitemapRouter from './routes/sitemap.route';
import socialListeningRouter from './routes/social-listening.route';
import foundationParticipatingOrgsRouter from './routes/foundation-participating-orgs.route';
import surveysRouter from './routes/surveys.route';
import trainingRouter from './routes/training.route';
import crowdfundingRouter from './routes/crowdfunding.route';
import mentorshipRouter from './routes/mentorship.route';
import clasRouter from './routes/clas.route';
import orgClasRouter from './routes/org-clas.route';
import transactionRouter from './routes/transaction.route';
import userRouter from './routes/user.route';
import userNewslettersRouter from './routes/user-newsletters.route';
import votesRouter from './routes/votes.route';
import akritesRouter from './routes/akrites.route';
import mktgAgentsRouter from './routes/mktg-agents.route';
import weeklyBriefRouter from './routes/weekly-brief.route';
import { reqSerializer, resSerializer, serverLogger } from './server-logger';
import { getGatewazeRealtimeService } from './services/gatewaze-realtime.service';
import { LaunchDarklyServerService } from './services/launchdarkly-server.service';
import { logger } from './services/logger.service';
import { NatsService } from './services/nats.service';
import { sessionStoreService } from './services/session-store.service';
import { SnowflakeService } from './services/snowflake.service';
import { installAsyncRouteErrorBridge, installUnhandledRejectionLogger } from './utils/async-route-errors';
import {
  buildImpersonationIdentityOverride,
  clearImpersonationSession,
  decodeJwtPayload,
  isImpersonating,
  refreshExpiredSsrAccessToken,
} from './utils/auth-helper';
import { initializeServerConsoleOverride } from './utils/console-override';
import { checkBrowserBundleReady } from './utils/readiness';
import { isShuttingDown, markShuttingDown, runShutdownHooks } from './utils/shutdown';
import { resolvePersonaForSsr } from './utils/persona-helper';

if (process.env['NODE_ENV'] !== 'production') {
  try {
    process.loadEnvFile();
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[loadenvfile] failed to load .env:', err);
    }
  }
}

// Redirect console.error/warn/log through Pino so all output in production is
// single-line structured JSON. Must run before any middleware or Angular SSR
// renders so Angular component console calls are captured.
initializeServerConsoleOverride();

// Express 4 ignores the promise an async handler returns; route its rejections to apiErrorHandler.
installAsyncRouteErrorBridge();

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const browserDistFolder = resolve(serverDistFolder, '../browser');

// @angular/ssr 20.3.42+ serves the client-only shell (no auth state, so authGuard loops through
// /login) for any request whose Host is not allowed or that carries an untrusted x-forwarded-*
// header. Trust exactly the headers our ingress sends (#4649).
const angularApp = new AngularNodeAppEngine({
  allowedHosts: [new URL(process.env['PCC_BASE_URL'] || 'http://localhost:4000').hostname],
  trustProxyHeaders: ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-port', 'x-forwarded-proto', 'x-forwarded-server'],
});
const app = express();

// Cold-start phase marks (see #1378) — performance.now() is monotonic and
// zeroed at process start, so each mark is elapsed-ms since the process spawned.
// Captured after engine/app construction so engine_ms reflects that work, not
// just the module-graph evaluation that precedes it.
const engineStartMs = performance.now();

// Trust first proxy so req.ip resolves from X-Forwarded-For.
app.set('trust proxy', 1);

// require() avoids TS type conflicts with @types/compression.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const compression = require('compression');
app.use(
  compression({
    level: 6,
    threshold: 1024,
    // Exclude /api/gatewaze: gatewaze-proxy.controller.ts streams the upstream response body
    // straight through byte-for-byte, so this middleware must never re-compress or re-wrap it. The
    // body is still encoded, because @gatewaze/host-session forwards over node:http, and its
    // Content-Encoding is passed through with it, so compressing it again would corrupt it.
    //
    // This is the exclusion that silently did nothing, and `gwMountPath` is why it now works: the
    // filter is deferred to the first `res.write`, by which point `req.path` has been trimmed to
    // `/newsletters/123` and no longer names the mount. It returned false and gzipped every
    // proxied response.
    //
    // The cost was not only a re-compressed byte-for-byte stream: zlib buffers, so a streaming
    // endpoint behind this proxy (`ai` and `editor-ai-copilot` are both enabled modules) delivered
    // its whole response in one chunk at the end instead of incrementally.
    filter: (req: Request, res: Response) => {
      if (isGwProxyPath(gwMountPath(req))) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

// /api/gatewaze (gatewaze.route.ts) is excluded from both parsers below. Its proxies forward the
// request body upstream byte-for-byte and content-type-agnostically (JSON, multipart, or anything
// else), so they need the raw, unconsumed request stream rather than a parsed body they would have
// to re-serialize. The parsers run before authMiddleware, so exclusion by path is used here rather
// than mounting gatewazeRouter "before" them — see its own mount below, after authMiddleware, for
// the auth-ordering half of this.
const jsonBodyParser = express.json({ limit: '15mb' });
const urlencodedBodyParser = express.urlencoded({ extended: true, limit: '15mb' });
app.use((req: Request, res: Response, next: NextFunction) => {
  if (isGwProxyPath(gwMountPath(req))) {
    next();
    return;
  }
  jsonBodyParser(req, res, next);
});
app.use((req: Request, res: Response, next: NextFunction) => {
  if (isGwProxyPath(gwMountPath(req))) {
    next();
    return;
  }
  urlencodedBodyParser(req, res, next);
});

// See `attachGwDrainGuard`: /api/gatewaze is excluded from the body parsers above, so a middleware
// between here and the proxy router that answers on its own (401, 429) would otherwise leave an
// in-progress upload unread and the connection unable to close.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (isGwProxyPath(gwMountPath(req))) {
    attachGwDrainGuard(req, res);
  }
  next();
});

// Liveness and readiness endpoints registered before the static handler,
// logger, auth, and rate-limit middleware so:
//   - probes are served directly with no filesystem lookup (no I/O overhead
//     on frequent Kubernetes probe traffic)
//   - probe traffic is not request-logged
//   - endpoints are always reachable unauthenticated
// auth.middleware.ts lists /livez and /readyz as public.
app.get('/livez', (_req: Request, res: Response) => {
  res.send('OK');
});

// Readiness endpoint for Kubernetes (LFXV2-1640).
// Signals that this pod can serve the app: Express is listening, the Angular
// SSR engine loaded successfully (constructed at module load above — a load
// failure crashes the process before reaching this point), and the browser
// dist has the HTML shell plus the entry script and stylesheet (hashed or not).
// checkBrowserBundleReady caches its first success, so a ready pod does no
// filesystem work per probe.
// Intentionally does NOT probe NATS / Snowflake / microservice-proxy: those
// clients are lazy-initialized and report not-connected at startup even
// though many SSR pages render fine without them. Per-feature dependency
// failures are handled at the route level, not by pulling the whole pod out
// of the Service endpoints list.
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

// Public docs sitemap (LFXV2-2001) — served from a dedicated route so:
//   - the build script can regenerate dist-docs/sitemap.xml without touching the Angular browser bundle
//   - crawlers get a deterministic Content-Type and Cache-Control without going through Angular SSR
//   - it sits BEFORE the express.static() catch-all so the static handler never claims this path
// Auth middleware classifies /sitemap.xml as public (see auth.middleware.ts), so even though this
// handler is registered before authMiddleware below, the public classification is the source of truth
// for any code path that does fall through.
app.use(sitemapRouter);

// Bundle misses terminate here, before OIDC can redirect an unavailable asset to SSO.
app.use(createBrowserAssetsMiddleware(browserDistFolder));

// Company Lens moved from `/org/…` to `/company/…` (#5064). Old bookmarks and already-sent emails hit this as a
// full page load, so answer with a permanent redirect here, ahead of auth and SSR (the address carries nothing
// to protect, and a viewer who is not signed in should land on the new address, then sign in to it). The
// docs portal has no redirect mechanism, so the moved `/docs/organization/…` pages are redirected here too.
app.use(redirectLegacyUrls);

const httpLogger = pinoHttp({
  logger: serverLogger,
  serializers: {
    err: customErrorSerializer,
    error: customErrorSerializer,
    req: reqSerializer,
    res: resSerializer,
  },
  // LoggerService handles operation logging.
  autoLogging: false,
});

app.use(httpLogger);

// LFXV2-2666: move the session bundle out of the encrypted `appSession` cookie and into Valkey,
// keyed by an opaque session id, so cookie size stays flat as more tokens (impersonation,
// API-gateway, profile) are added onto req.appSession. Only wired up when
// SESSION_STORE_ENABLED is set and VALKEY_URL is present — without VALKEY_URL every store
// read/write would degrade to "session missing" (ValkeyService's fail-soft behavior) and silently
// log everyone out. Note: this only gates on URL presence, not live reachability — a Valkey outage
// after startup surfaces as failed session writes (401, forced re-login) rather than a silent miss
// (see SessionStoreService for the fail-soft read / fail-closed write behavior).
//
// Rollout note: toggling this flag changes what the `appSession` cookie *means* (encrypted JWE vs.
// opaque Valkey id). The chart's default RollingUpdate strategy means old and new pods coexist
// during the rollout window, so requests hitting different pods will flap between "valid session"
// and "invalid session" until the rollout completes — see the PR description's rollout-safety note
// for the accepted operational mitigation.
const valkeyUrl = process.env['VALKEY_URL'];
const sessionStoreEnabled = process.env['SESSION_STORE_ENABLED'] === 'true' && !!valkeyUrl;

// Production-only guard — the chart's values.yaml sets NODE_ENV=production unconditionally, so this
// only exempts genuinely local (non-chart) dev. AuthStateService writes the Auth0 sub to Valkey
// unconditionally whenever VALKEY_URL is set, with no separate opt-in flag, so this gates on
// VALKEY_URL alone rather than just SESSION_STORE_ENABLED. Rollout note: broadening this guard means
// a deployed env with an existing plaintext VALKEY_URL will now refuse to start until that value is
// updated to rediss:// — update it before deploying this change, not after.
if (valkeyUrl && process.env['NODE_ENV'] === 'production' && !valkeyUrl.startsWith('rediss://')) {
  throw new Error('VALKEY_URL requires a TLS-secured transport (rediss://) in production — refusing to start with an insecure transport.');
}

const authConfig: ConfigParams = {
  // Global auth disabled; selective middleware handles it.
  authRequired: false,
  auth0Logout: true,
  baseURL: process.env['PCC_BASE_URL'] || 'http://localhost:4000',
  clientID: process.env['PCC_AUTH0_CLIENT_ID'] || '1234',
  issuerBaseURL: process.env['PCC_AUTH0_ISSUER_BASE_URL'] || 'https://example.com',
  secret: process.env['PCC_AUTH0_SECRET'] || 'sufficiently-long-string',
  authorizationParams: {
    response_type: 'code',
    audience: process.env['PCC_AUTH0_AUDIENCE'] || 'https://example.com',
    scope: 'openid email profile access:api offline_access',
  },
  clientSecret: process.env['PCC_AUTH0_CLIENT_SECRET'] || 'bar',
  routes: {
    login: false,
  },
  // Each login gets a new mentorship login id, so its first mentorship request refreshes the user's mentorship record from
  // their current identity (see proxyMentorshipRequest). A same-user login would otherwise keep the session's custom keys.
  afterCallback: (_req, _res, session) => withMentorshipLoginId(session),
  ...(sessionStoreEnabled && {
    session: {
      store: sessionStoreService,
      // 256 bits of cryptographically strong randomness — sufficient entropy on its own, per the
      // library's genid docs, without needing signSessionStoreCookie. 64 hex chars is also the
      // exact cap enforced by isFilterSafeIdentifier (used to build the Valkey cache key) — don't
      // widen randomBytes() or change the encoding without raising that cap too, or every session
      // id will fail the cache-key safety check and every session will be treated as missing.
      genid: () => randomBytes(32).toString('hex'),
    },
  }),
};

// The native custom-store cookie writer (appSession.js's CustomStore.setCookie) only ever sets or
// clears the single unchunked `appSession` cookie — it has no awareness of the legacy
// `appSession.0`, `appSession.1`, ... chunk cookies a large pre-cutover session may have left in a
// user's browser. Left uncleared, those chunks stay valid (decryptable, unexpired) in the browser
// even after the user logs out under the store, and a later rollback to cookie mode would silently
// re-authenticate them from that stale, pre-cutover session snapshot. Proactively clear any such
// chunks on every request while the store is enabled, so nothing survives to be resurrected by a
// rollback.
//
// Registered BEFORE auth(authConfig): express-openid-connect's built-in /logout route completes
// the response inside its own router without calling next(), so cleanup registered after auth()
// would never run on a logout request — the exact request where clearing these chunks matters most.
if (sessionStoreEnabled) {
  // Mirror the attributes express-openid-connect used when it originally set these chunk cookies
  // (config.js's session.cookie defaults: httpOnly=true, sameSite='Lax', secure=true iff baseURL is
  // https) — a Set-Cookie clear with mismatched attributes can be silently ignored by the browser.
  const chunkCookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: /^https:/i.test(authConfig.baseURL as string) };
  app.use((req, res, next) => {
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      for (const pair of cookieHeader.split(';')) {
        const eqIndex = pair.indexOf('=');
        if (eqIndex === -1) continue;
        const name = pair.slice(0, eqIndex).trim();
        if (/^appSession\.\d+$/.test(name)) {
          res.clearCookie(name, chunkCookieOptions);
        }
      }
    }
    next();
  });
}

// Also registered before auth(authConfig), for the same /logout reason as above.
app.use('/logout', clearIntercomCookies(authConfig.baseURL as string));
// Same reason: revokes and deletes the user's Gatewaze host session. Bounded, and always calls
// next(), so a Gatewaze or Valkey fault never blocks the LFX logout.
app.use('/logout', endGatewazeSessionOnLogout);

// Old openprofile.dev paths (ID-1147). Before auth so signed-out visitors are redirected, then logged in on the new URL.
app.use(openprofileRedirect);

app.use(auth(authConfig));

// Public pages are optional-auth; silent login picks up any existing SSO session.
app.use('/meetings/', attemptSilentLogin());
app.use('/groups/', attemptSilentLogin());

// Must precede the /login handler below, which always ends the response.
app.use('/login', authRateLimiter);
app.use('/login', (req: Request, res: Response) => {
  if (req.oidc?.isAuthenticated() && !req.oidc?.accessToken?.isExpired()) {
    const returnTo = req.query['returnTo'] as string;
    const validatedReturnTo = validateAndSanitizeUrl(returnTo, [process.env['PCC_BASE_URL'] as string]);
    if (validatedReturnTo) {
      res.redirect(validatedReturnTo);
    } else {
      res.redirect('/');
    }
  } else {
    const returnTo = req.query['returnTo'] as string;
    const validatedReturnTo = validateAndSanitizeUrl(returnTo, [process.env['PCC_BASE_URL'] as string]);
    if (validatedReturnTo) {
      res.oidc.login({ returnTo: validatedReturnTo });
    } else {
      res.oidc.login({ returnTo: '/' });
    }
  }
});

app.use(authMiddleware);

app.use('/public/api/', publicApiRateLimiter);
app.use('/api/', apiRateLimiter);

// Vote pages can carry a login-free vote link token in the URL fragment. Browsers never send the fragment, but the
// document must also never leak the page URL via Referer to anything it links to or loads (#4363).
app.use('/votes', (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use('/public/api/meetings', publicMeetingsRouter);
app.use('/public/api/newsletters', publicNewslettersRouter);
app.use('/public/api/votes', publicVotesRouter);
app.use('/public/api/committees', publicCommitteesRouter);
app.use('/public/api/foundations', publicFoundationsRouter);
app.use('/public/api/groups', publicGroupsRouter);
app.use('/public/api/profile', publicProfileRouter);
app.use('/public/api/projects', publicProjectsRouter);
app.use('/public/api/events', publicShareKitsRouter);
// The Gatewaze embed's stylesheet, scoped to the LFX chrome and cached by hashed name. Public:
// the loader fetches it without credentials and the content is public (see the controller).
app.use(GW_EMBED_STYLESHEET_ROUTE, gwEmbedStylesheetRouter);

app.use('/api/projects', projectsRouter);
app.use('/api/committees', committeesRouter);
app.use('/api/create-picker', createPickerRouter);
app.use('/api/committees', weeklyBriefRouter);
app.use('/api/mailing-lists', mailingListsRouter);
app.use('/api/meetings', meetingsRouter);
app.use('/api/meetups', meetupsRouter);
app.use('/api/organizations', organizationsRouter);
// Ahead of orgsRouter deliberately: both mount on /api/orgs, and orgsRouter's
// `/:orgUid/lens` guard matches the CLA path without owning a route for it, so mounting
// second would run the grant lookup there and again on the route that finally handles it.
app.use('/api/orgs', orgClasRouter);
app.use('/api/orgs', orgsRouter);
// CDP companies (LF staff, plus global org admins behind a server switch); every route but
// `/availability` runs the strict CDP audience gate first.
app.use('/api/companies', companiesRouter);
app.use('/api/past-meetings', pastMeetingsRouter);
app.use('/api/profile', profileRouter);
app.use('/api/search', searchRouter);
app.use('/api/analytics', analyticsRouter);
// Foundation Lens Social Listening (ED, LF Staff, members of opted-in foundation groups) — the router applies requireSocialListeningAccess to every endpoint except the /access probe.
app.use('/api/social-listening', socialListeningRouter);
// Foundation Lens → Participating Companies (#5697): executive director or LF staff, like Health Metrics.
app.use('/api/foundation-participating-orgs', foundationParticipatingOrgsRouter);
app.use('/api/user', userRouter);
app.use('/api/user', personaRouter);
app.use('/api/nav', navigationRouter);
app.use('/api/votes', votesRouter);
app.use('/api/surveys', surveysRouter);
app.use('/api/copilot', copilotRouter);
app.use('/api/documents', documentsRouter);
app.use('/api/events', eventsRouter);
// Formation checklist + Formations queue (GH-1958/GH-2267) — router's own paths
// (/projects/:slug/formation, /formations/:projectUid/items/:itemKey, /formations) don't share one
// resource prefix, so it's mounted bare at /api rather than under a single resource segment like the
// routers above.
app.use('/api', formationsRouter);
// Formation team's project pipeline (#5475) — its own router so the checklist router and its specs stay untouched.
app.use('/api/formations/pipeline', formationPipelineRouter);
app.use('/api/project-applications', projectApplicationsRouter);
app.use('/api/badges', badgesRouter);
app.use('/api/campaigns', campaignsRouter);
app.use('/api/impersonate', impersonationRouter);
app.use('/api/training', trainingRouter);
app.use('/api/rewards', rewardsRouter);
app.use('/api/enrollments', enrollmentRouter);
app.use('/api/crowdfunding', crowdfundingRouter);
app.use('/api/mentorship', mentorshipRouter);
app.use('/api/me', clasRouter);
app.use('/api/transactions', transactionRouter);
app.use('/api/changelog', changelogRouter);
// User-scoped newsletter feed (Me lens). Mounted alongside the project-scoped
// manager router below — different prefixes, no overlap.
app.use('/api/newsletters', userNewslettersRouter);
app.use('/api/projects/:projectUid/newsletters', newslettersRouter);
app.use('/api/projects/:projectUid/newsletter-publications', newsletterPublicationsRouter);
app.use('/api/invite', inviteRouter);
// Akrites (formerly OSSPREY): LD-flag-controlled rollout for all authenticated LFX users (akritesEnabledGuard).
// Not role-restricted — if per-role access is needed in future, add requireExecutiveDirector here.
app.use('/api/akrites', akritesRouter);
// Redirect old /api/ossprey/* paths to /api/akrites/* for backwards compatibility.
app.use('/api/ossprey', (req, res) => {
  res.redirect(308, `/api/akrites${req.url}`);
});
// Marketing OS Agents: Guild proxy, gated to authenticated users (LD flag controls UI visibility).
app.use('/api/mktg-agents', mktgAgentsRouter);
// Gatewaze host-session mode, the embed's only server surface: its session check and sign-out, and
// its Supabase and API proxies (the latter forwards to GW_API_URL), answered with the session LFX
// One holds for the user (gw-host-session.md). A uniform 404 unless LFX_GATEWAZE_HOST_SESSION,
// LFX_GATEWAZE_EMBED_ENABLED and the host-session config are all on, then `requireGwEmbedAccess`.
// Mounted here, after authMiddleware and the rate limiters above. The proxies stream the raw body,
// so `isGwProxyPath` gives this mount the body-parser, compression and drain-guard exclusions above.
app.use('/api/gatewaze', gatewazeRouter);

// Register deep link (#6530): after authMiddleware so sign-in returns to the full URL; cvent/other 302 here, native/mixed fall through to SSR.
app.get('/events/:slug/register', apiRateLimiter, createEventsRegisterHandler());

app.use('/public/api/*', apiErrorHandler);
app.use('/api/*', apiErrorHandler);

// Profile auth callback registered in Auth0 Profile Client. Sits outside the /api error-handler
// mount, so its impersonation guard lives in-handler rather than via blockDuringImpersonation
// — see ProfileController.blockCallbackDuringImpersonation.
const profileCallbackController = new ProfileController();
app.get('/passwordless/callback', authRateLimiter, (req, res) => profileCallbackController.handleProfileAuthCallback(req, res));

// GitHub/LinkedIn OAuth redirect target. Same in-handler impersonation guard as above.
app.get('/social/callback', authRateLimiter, (req, res) => profileCallbackController.handleSocialCallback(req, res));

// Minimal frame protection for the embedded Gatewaze admin pilot pages only — NOT applied
// globally. Scoped narrowly because the rest of the app's framing behavior is out of scope for
// this pilot; a global change here would be a much bigger blast radius than this task calls for.
//
// Driven by the shared prefix list rather than a literal: the embed is mounted twice (foundation
// lens and project lens), and the two drifted apart once already — the project mount shipped with
// no framing headers at all because this was written when there was only one.
for (const prefix of GW_EMBED_ROUTE_PREFIXES) {
  app.use(prefix, (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
    next();
  });
}

app.use('/**', async (req: Request, res: Response, next: NextFunction) => {
  const ssrStartTime = Date.now();
  const auth: AuthContext = {
    authenticated: false,
    user: null,
    persona: null,
    organizations: [],
  };

  // See refreshExpiredSsrAccessToken's docstring — this is what makes an idle-but-valid session
  // render as authenticated on a full page load instead of tripping the GH-4179 LaunchDarkly stall.
  await refreshExpiredSsrAccessToken(req);

  if (req.oidc?.isAuthenticated() && !req.oidc?.accessToken?.isExpired()) {
    auth.authenticated = true;
    try {
      auth.user = req.oidc?.user as User;

      if (!auth.user?.name) {
        auth.user = await req.oidc.fetchUserInfo();
      }
    } catch (error) {
      logger.warning(req, 'ssr_user_info', 'Failed to fetch user info, using basic user data', {
        err: error,
        path: req.path,
      });

      res.oidc.logout();
      return;
    }
  }

  if (auth.authenticated) {
    // The stored-name lookup is bounded and fail-open, and runs alongside persona resolution so a
    // healthy NATS adds no serial round trip. Skipped while impersonating: that identity is
    // overridden below.
    const [personaResult, storedName] = await Promise.all([
      resolvePersonaForSsr(req, res),
      auth.user && !isImpersonating(req)
        ? resolveStoredDisplayName(req, {
            given_name: auth.user.given_name || auth.user.first_name,
            family_name: auth.user.family_name || auth.user.last_name,
          })
        : Promise.resolve(null),
    ]);
    if (auth.user && storedName) {
      auth.user = { ...auth.user, name: storedName };
    }
    auth.persona = personaResult.persona;
    auth.personas = personaResult.personas;
    auth.organizations = personaResult.organizations ?? [];
    auth.projects = personaResult.projects;
    auth.personaProjects = personaResult.personaProjects;
  }

  if (req.oidc?.accessToken?.access_token) {
    try {
      const payload = decodeJwtPayload(req.oidc.accessToken.access_token);
      if (payload) {
        auth.canImpersonate = payload['http://lfx.dev/claims/can_impersonate'] === true;
      }
    } catch {
      /* canImpersonate stays false */
    }
  }

  if (req.appSession?.['impersonationToken'] && req.appSession?.['impersonationUser']) {
    const impersonationExpiresAt = req.appSession['impersonationExpiresAt'];
    if (impersonationExpiresAt && Date.now() < impersonationExpiresAt) {
      try {
        const targetClaims = decodeJwtPayload(req.appSession['impersonationToken']);
        if (!targetClaims) throw new Error('Invalid token format');

        const impersonationUser = req.appSession['impersonationUser'];
        if (!auth.user) throw new Error('No authenticated user for impersonation override');
        Object.assign(auth.user, buildImpersonationIdentityOverride(targetClaims, impersonationUser));
        auth.impersonating = true;
        auth.impersonator = req.appSession['impersonator'];
      } catch {
        clearImpersonationSession(req);
      }
    }
  }

  // After the impersonation override, so the flag context is the identity the browser evaluates.
  const flags = await resolveSsrFlags(req, auth.authenticated ? auth.user : null);

  const runtimeConfig: RuntimeConfig = {
    launchDarklyClientId: process.env['LD_CLIENT_ID'] || '',
    dataDogRumClientId: process.env['DD_RUM_CLIENT_ID'] || '',
    dataDogRumApplicationId: process.env['DD_RUM_APPLICATION_ID'] || '',
    allowedTracingUrls: [process.env['LFX_V2_SERVICE'], process.env['PCC_BASE_URL']].filter(Boolean) as string[],
    intercomAppId: process.env['INTERCOM_APP_ID'] || '',
    stripePublishableKey: process.env['STRIPE_PUBLISHABLE_KEY'] || '',
    ...buildGwRuntimeConfig(req),
  };

  logger.debug(req, 'intercom_ssr_context', 'Intercom SSR inputs resolved', {
    has_app_id: !!runtimeConfig.intercomAppId,
    has_intercom_jwt: !!auth.user?.['http://lfx.dev/claims/intercom'],
    has_user_id: !!(auth.user?.['https://sso.linuxfoundation.org/claims/username'] || auth.user?.sub),
    authenticated: auth.authenticated,
    impersonating: !!auth.impersonating,
  });

  // Mutable per-request context — a not-found view sets `notFound` during SSR (via REQUEST_CONTEXT,
  // the same object reference) so we emit a real 404 at the originally-requested path (no redirect).
  const renderContext: ServerRequestContext = {
    auth,
    runtimeConfig,
    flags,
    notFound: false,
    unavailable: false,
    providers: [
      { provide: APP_BASE_HREF, useValue: process.env['PCC_BASE_URL'] },
      { provide: REQUEST, useValue: req },
    ],
  };

  angularApp
    .handle(req, renderContext)
    .then(async (response) => {
      if (!response) {
        return next();
      }

      applySsrCacheHeaders(response);

      return writeResponseToNodeResponse(await applySsrRenderStatus(response, renderContext), res);
    })
    .catch((error) => {
      logger.error(req, 'ssr_render', ssrStartTime, error, {
        error_message: error.message,
        code: error.code,
        url: redactLoggedUrl(req.url, 'http://localhost'),
        method: req.method,
        user_agent: req.get('User-Agent'),
      });

      if (error.code === 'NOT_FOUND') {
        res.status(404).send('Not Found');
      } else if (error.code === 'UNAUTHORIZED') {
        res.status(401).send('Unauthorized');
      } else {
        res.status(500).send('Internal Server Error');
      }
    });
});

// Global error handler — must be last.
app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
  // Clear the in-memory session before this headersSent guard so a failed session write's
  // clearSession still takes effect on SSR/auth-redirect routes that flush headers before
  // apiErrorHandler would otherwise run — mirrors the same guard inside apiErrorHandler itself.
  if (error instanceof AuthenticationError && error.clearSession) {
    req.appSession = null;
  }

  if (res.headersSent) {
    next(error);
    return;
  }

  // Everything reaching this handler (as opposed to the dedicated `/api/*` and `/public/api/*`
  // mounts above) is either a browser navigation — /login, /callback and its siblings, or the SSR
  // catch-all — or a non-GET SSR request that auth.middleware deliberately routed to a 401 instead
  // of a redirect (so XHR/Fetch clients aren't handed an HTML redirect they can't follow). Redirect
  // to the branded error page only for the session-store failures this page exists for, and only
  // on GET (so XHR/Fetch clients still get JSON); everything else falls through to
  // apiErrorHandler's structured JSON response.
  //
  // `auth()` is mounted globally (no path filter), so it attempts the same rolling session write on
  // every request — including a GET to /auth-error itself. Without the path guard below, a Valkey
  // outage would make /auth-error fail exactly the same way it just redirected here for, issuing
  // another redirect to itself (with a growing `returnTo`) until the browser's redirect limit kicks
  // in. Skip the redirect for that one case and fall through to apiErrorHandler's JSON response
  // instead — an edge case (Valkey still down on the very next request to the error page) that's a
  // fair trade for not looping.
  if (error instanceof AuthenticationError && req.method === 'GET' && error.operation?.startsWith('session_store') && !/^\/auth-error\/?$/.test(req.path)) {
    // A session-store write can fail while handling an OAuth callback (/callback and its
    // /*.../callback siblings), whose query string carries a one-time `code`/`state` pair. Forwarding
    // that URL as `returnTo` would send the user back to an already-consumed callback after re-login
    // instead of a fresh OAuth round trip, so omit it there — only carry `returnTo` for ordinary pages.
    const returnTo = /\/callback$/.test(req.path) ? '' : `&returnTo=${encodeURIComponent(req.originalUrl)}`;
    res.redirect(`/auth-error?reason=session${returnTo}`);
    return;
  }

  apiErrorHandler(error, req, res, next);
});

// Cold-start phase mark (see #1378) — router mounting + middleware complete,
// including the SSR catch-all and global error handler above.
const routesReadyMs = performance.now();

let httpServer: HttpServer | undefined;

async function gracefulShutdown(signal: string): Promise<void> {
  if (isShuttingDown()) return;
  markShuttingDown(); // flip /readyz to 503 synchronously before anything async runs

  const startTime = logger.startOperation(undefined, 'graceful_shutdown', { signal });

  // Mandatory LB drain window: after readyz flips to 503, the load balancer
  // continues routing requests until its next probe fires (readyz periodSeconds: 10s).
  // Wait 1.5× that interval before closing the HTTP listener so no new requests
  // land on an already-closed server. SSE shutdown hooks run concurrently so
  // clients are notified and can reconnect within this window.
  //
  // Hooks are best-effort: if they exceed the LB drain window we log a warning
  // and proceed — we never wait beyond LB_DRAIN_MS for hooks. `await lbDrain`
  // after the race guarantees the full 15s always elapses (no-op when lbDrain
  // already resolved via the race) while placing a hard ceiling on how long
  // hooks can delay the HTTP drain.
  const LB_DRAIN_MS = 15_000; // 1.5 × readyz periodSeconds (10s)
  const lbDrain = new Promise<void>((resolve) => setTimeout(resolve, LB_DRAIN_MS));
  let hooksCompleted = false;
  const hooksStartTime = Date.now();
  const hooks = runShutdownHooks()
    .then(() => {
      hooksCompleted = true;
    })
    .catch((err: unknown) => {
      logger.error(undefined, 'shutdown_hooks_error', hooksStartTime, err as Error, {});
    });
  await Promise.race([hooks, lbDrain]);
  if (!hooksCompleted) {
    logger.warning(undefined, 'shutdown_hooks_slow', 'Shutdown hooks exceeded LB drain window', { budget_ms: LB_DRAIN_MS });
  }
  await lbDrain; // hard ceiling: never wait beyond LB_DRAIN_MS for hooks

  if (!httpServer) {
    logger.success(undefined, 'graceful_shutdown', startTime, { reason: 'no_http_server' });
    process.exit(0);
    return;
  }

  // Stop accepting new connections and drain in-flight requests (25s window).
  await new Promise<void>((resolve) => {
    const drainTimeout = setTimeout(() => {
      httpServer!.closeAllConnections();
      resolve();
    }, 25_000);

    httpServer!.closeIdleConnections();
    httpServer!.close(() => {
      clearTimeout(drainTimeout);
      resolve();
    });
  });

  logger.info(undefined, 'shutdown_http_drained', 'HTTP server drained', {});

  // Drain NATS and Snowflake *after* HTTP is fully closed. This ordering ensures any
  // in-flight HTTP request that issues a NATS request/reply can complete before the
  // connection is torn down — draining NATS before HTTP would break those requests.
  // Each drain is race'd against a 15s budget so a hung drain cannot exceed PM2's kill_timeout.
  // SnowflakeService.shutdownIfInitialized() skips pool creation for pods that never used Snowflake.
  const SERVICE_DRAIN_BUDGET_MS = 15_000;
  const raceDrain = (name: string, p: Promise<void>): Promise<void> => {
    let completed = false;
    const tracked = p.then(
      () => {
        completed = true;
      },
      () => {
        completed = true;
      }
    );
    return Promise.race([
      tracked,
      new Promise<void>((resolve) =>
        setTimeout(() => {
          if (!completed) {
            logger.warning(undefined, 'shutdown_drain_timeout', `${name} drain budget exceeded`, { budget_ms: SERVICE_DRAIN_BUDGET_MS });
          }
          resolve();
        }, SERVICE_DRAIN_BUDGET_MS)
      ),
    ]);
  };

  await Promise.allSettled([
    raceDrain(
      'nats',
      // shutdownAll() uses Promise.allSettled — always resolves regardless of individual
      // drain outcomes. Per-connection failures are already logged at ERROR inside
      // NatsService.shutdown(). Log "complete" here (not "drained") to avoid implying
      // all drains succeeded when some may have been swallowed.
      NatsService.shutdownAll().then(() => {
        logger.info(undefined, 'shutdown_nats_complete', 'NATS shutdown complete', {});
      })
    ),
    raceDrain(
      'snowflake',
      // shutdown() has an internal try/catch that logs pool drain errors and resolves.
      // Per-drain failures are already logged at ERROR inside SnowflakeService.shutdown().
      // Log "complete" here (not "drained") for the same reason as NATS above.
      // Keep the rejection handler: unlike shutdownAll(), shutdownIfInitialized() can
      // reject if pre-pool code throws before the internal try/catch.
      SnowflakeService.shutdownIfInitialized().then(
        () => {
          logger.info(undefined, 'shutdown_snowflake_complete', 'Snowflake shutdown complete', {});
        },
        (err) => {
          logger.warning(undefined, 'shutdown_snowflake_failed', 'Snowflake shutdown failed', { err });
        }
      )
    ),
    // Closes the LaunchDarkly streaming connection only if a flag was ever evaluated on this pod.
    raceDrain('launchdarkly', LaunchDarklyServerService.shutdownIfInitialized()),
  ]);

  logger.success(undefined, 'graceful_shutdown', startTime, {});
  process.exit(0);
}

export function startServer() {
  const port = process.env['PORT'] || 4000;
  httpServer = app.listen(port, () => {
    logger.info(undefined, 'server_startup', 'Node Express server started', {
      port,
      url: `http://localhost:${port}`,
      node_env: process.env['NODE_ENV'] || 'development',
      pm2: process.env['PM2'] === 'true',
      // Cold-start phase breakdown (see #1378) — ms elapsed since process start.
      engine_ms: Math.round(engineStartMs),
      routes_ms: Math.round(routesReadyMs),
      boot_ms: Math.round(performance.now()),
    });
    // Once per process: which model AI_MODEL resolved to and which sampling params it gets.
    logAiModelConfig();
  });
  // Gatewaze Realtime WebSocket upgrades. Hooked here because only this server sees them: under
  // `ng serve` Express is mounted through `createNodeRequestHandler` and upgrades go to the dev
  // server, so Realtime works only on a built server. Each upgrade runs through `app`.
  getGatewazeRealtimeService().attach(httpServer, app);
}

const metaUrl = import.meta.url;
const isMain = isMainModule(metaUrl);
const isPM2 = process.env['PM2'] === 'true';

if (isMain || isPM2) {
  installUnhandledRejectionLogger();
  startServer();
  const handleSignal = (sig: string): void => {
    gracefulShutdown(sig).catch((err) => {
      logger.error(undefined, 'shutdown_fatal', Date.now(), err, { signal: sig });
      process.exit(1);
    });
  };
  process.on('SIGTERM', () => handleSignal('SIGTERM'));
  process.on('SIGINT', () => handleSignal('SIGINT'));
}

export const reqHandler = createNodeRequestHandler(app);
