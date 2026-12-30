// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The middleware's import graph transitively reaches Angular's partially-compiled @angular/common
// (via the shared logging/service chain). Under vitest that needs the JIT compiler as a fallback,
// so load it before importing the module under test.
import '@angular/compiler';

import { LOGGED_URL_MAX_LENGTH } from '@lfx-one/shared/constants';
import type { NextFunction, Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { createAuthMiddleware } from './auth.middleware';

// Minimal Express stand-ins. On the code paths exercised here the middleware only reads
// req.oidc.isAuthenticated(), req.path, req.method, req.originalUrl, req.cookies, and logs
// through req.log; the login-redirect path calls res.oidc.login(). Everything else is omitted.
function buildReq(opts: { path: string; method?: string; authenticated?: boolean; originalUrl?: string }): Request {
  const log = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  return {
    path: opts.path,
    originalUrl: opts.originalUrl ?? opts.path,
    method: opts.method ?? 'GET',
    cookies: {},
    log,
    oidc: { isAuthenticated: () => opts.authenticated ?? false },
  } as unknown as Request;
}

function buildRes(): Response {
  return { oidc: { login: vi.fn(), logout: vi.fn() } } as unknown as Response;
}

describe('authMiddleware route classification', () => {
  const middleware = createAuthMiddleware();

  it('extracts the bearer token for the event register page so its gate can call the event service', async () => {
    const req = buildReq({ path: '/events/summit-2026/register', authenticated: true });
    (req.oidc as unknown as { accessToken: unknown }).accessToken = { isExpired: () => false, access_token: 'tok' };
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, buildRes(), next);

    expect(req.bearerToken).toBe('tok');
    expect(next).toHaveBeenCalledWith();
  });

  it('extracts the bearer token for a mixed-case register link, which the handler lowercases', async () => {
    const req = buildReq({ path: '/events/Summit-2026/register', authenticated: true });
    (req.oidc as unknown as { accessToken: unknown }).accessToken = { isExpired: () => false, access_token: 'tok' };

    await middleware(req, buildRes(), vi.fn() as unknown as NextFunction);

    expect(req.bearerToken).toBe('tok');
  });

  it('extracts the bearer token for a register link built from an LFX event ID with an underscore (#7822)', async () => {
    const req = buildReq({ path: '/events/event_2027/register', authenticated: true });
    (req.oidc as unknown as { accessToken: unknown }).accessToken = { isExpired: () => false, access_token: 'tok' };

    await middleware(req, buildRes(), vi.fn() as unknown as NextFunction);

    expect(req.bearerToken).toBe('tok');
  });

  it('does not treat a differently cased register segment as the register page', async () => {
    const req = buildReq({ path: '/events/summit-2026/Register', authenticated: true });
    (req.oidc as unknown as { accessToken: unknown }).accessToken = { isExpired: () => false, access_token: 'tok' };

    await middleware(req, buildRes(), vi.fn() as unknown as NextFunction);

    expect(req.bearerToken).toBeUndefined();
  });

  it('leaves other SSR event paths without a bearer token', async () => {
    const req = buildReq({ path: '/events/summit-2026/register/extra', authenticated: true });
    (req.oidc as unknown as { accessToken: unknown }).accessToken = { isExpired: () => false, access_token: 'tok' };
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, buildRes(), next);

    expect(req.bearerToken).toBeUndefined();
  });

  it.each([
    ['/webhooks/stripe', 'allowed'],
    ['/webhooks/stripe/', 'allowed'],
    ['/webhooks/stripe-anything', 'blocked'],
    ['/webhooks/stripe/extra', 'blocked'],
  ])('classifies %s as %s for a signed-out request', async (path, outcome) => {
    const req = buildReq({ path, authenticated: false });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    if (outcome === 'allowed') {
      expect(next).toHaveBeenCalledWith();
    } else {
      expect(next).not.toHaveBeenCalledWith();
    }
  });

  it.each([
    ['active', 60_000],
    ['expired', -60_000],
  ])('logs no username or email for a permission path under an %s impersonation (#7869)', async (_state, expiresIn) => {
    const req = buildReq({ path: '/api/projects/p-1/permissions/synthetic-user', method: 'DELETE', authenticated: true });
    req.appSession = {
      impersonationToken: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0YXJnZXQifQ.',
      impersonationExpiresAt: Date.now() + expiresIn,
      impersonator: { sub: 'auth0|admin', email: 'admin@example.com' },
      impersonationUser: { sub: 'auth0|target', email: 'target@example.com' },
    };

    await middleware(req, buildRes(), vi.fn() as unknown as NextFunction);

    const logged = JSON.stringify(Object.values(req.log).flatMap((log) => vi.mocked(log as () => void).mock.calls));
    expect(logged).toContain('/api/projects/p-1/permissions/[redacted]');
    expect(logged).not.toMatch(/synthetic-user|example\.com/);
  });

  it('logs no username after `next()` while a prefix mount still has the path shortened (#7869)', async () => {
    const req = buildReq({ path: '/api/projects/p-1/permissions/synthetic-user', method: 'PUT', authenticated: true });
    (req.oidc as unknown as { accessToken: unknown }).accessToken = { isExpired: () => false, access_token: 'tok' };
    // As `app.use('/api/', ...)` leaves it until the body parser finishes: the `/api` prefix is gone.
    const next = vi.fn(() => {
      (req as { path: string }).path = '/projects/p-1/permissions/synthetic-user';
    }) as unknown as NextFunction;

    await middleware(req, buildRes(), next);

    const logged = JSON.stringify(Object.values(req.log).flatMap((log) => vi.mocked(log as () => void).mock.calls));
    expect(logged).toContain('Authentication decision made');
    expect(logged).not.toContain('synthetic-user');
  });

  it('captures impersonation as immutable request state during authentication', async () => {
    const req = buildReq({ path: '/api/rewards/summary', authenticated: true });
    req.appSession = {
      impersonationToken: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0YXJnZXQifQ.',
      impersonationExpiresAt: Date.now() + 60_000,
      impersonationUser: { username: 'targetuser' },
    };
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(req.impersonationActive).toBe(true);
    expect(req.bearerToken).toBe('eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0YXJnZXQifQ.');
    expect(next).toHaveBeenCalledWith();
  });

  it('captures impersonation for required routes that do not extract a bearer token', async () => {
    const req = buildReq({ path: '/api/profile/auth/start', authenticated: true });
    req.appSession = {
      impersonationToken: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0YXJnZXQifQ.',
      impersonationExpiresAt: Date.now() + 60_000,
      impersonationUser: { username: 'targetuser' },
    };
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(req.impersonationActive).toBe(true);
    expect(req.bearerToken).toBeUndefined();
    expect(next).toHaveBeenCalledWith();
  });

  it('allows an anonymous GET to a public contributor profile (/u/:username)', async () => {
    const req = buildReq({ path: '/u/johndoe' });
    req.appSession = {
      impersonationToken: 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJ0YXJnZXQifQ.',
      impersonationExpiresAt: Date.now() + 60_000,
      impersonationUser: { username: 'targetuser' },
    };
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Public route → allow (next with no error), never a login redirect.
    expect(req.impersonationActive).toBe(false);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('allows an anonymous GET to /u/not-found', async () => {
    const req = buildReq({ path: '/u/not-found' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('signs an anonymous Register deep link in and returns to the same URL, query string included', async () => {
    const originalUrl = '/events/my-event-2027/register?utm_source=x&ref=friend&gclid=G1';
    const req = buildReq({ path: '/events/my-event-2027/register', originalUrl });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledWith({ returnTo: originalUrl });
    expect(next).not.toHaveBeenCalled();
  });

  it('does not treat a nested /u/<username>/<sub> path as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/u/johndoe/settings' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Two-segment path is outside the anchored `/u/<segment>` rule, so it falls through to the
    // catch-all `required` row and an unauthenticated SSR GET redirects to login.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to the single-segment vote link page (/votes/:id)', async () => {
    const req = buildReq({ path: '/votes/abc123' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it.each(['/votes/create', '/votes/create;source=link', '/votes/%63reate', '/votes/abc123/edit', '/votes/abc123/present', '/votes/%ZZ'])(
    'keeps %s on required auth',
    async (path) => {
      const req = buildReq({ path });
      const res = buildRes();
      const next = vi.fn() as unknown as NextFunction;

      await middleware(req, res, next);

      expect(res.oidc.login).toHaveBeenCalledTimes(1);
    }
  );

  it('allows an anonymous GET to the newsletter permalink (/newsletters/:projectSlug/:id) for link previews', async () => {
    const req = buildReq({ path: '/newsletters/acme/news-123' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('allows an anonymous GET to the newsletter invite landing (/newsletters/invite)', async () => {
    const req = buildReq({ path: '/newsletters/invite' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it.each([
    '/newsletters/my/acme',
    '/newsletters/my;x=1/acme',
    '/newsletters/%6Dy/acme',
    '/newsletters/my',
    '/newsletters/list',
    '/newsletters/create',
    '/newsletters/proj-1/news-123/edit',
    '/newsletters/proj-1/news-123/analytics',
  ])('keeps %s on required auth', async (path) => {
    const req = buildReq({ path });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to a public meeting join (/meetings/:id)', async () => {
    const req = buildReq({ path: '/meetings/abc123' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('does not treat a nested /meetings/<id>/<sub> path as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/meetings/abc123/extra' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Deeper than the anchored `/meetings/<segment>` rule → falls through to the catch-all `required`
    // row, so an unauthenticated visitor reaches login before the in-shell catch-all 404 (LFXV2-3095).
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('does not treat the reserved /meetings/create segment as public (lookahead exclusion)', async () => {
    const req = buildReq({ path: '/meetings/create' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // `create` is excluded via `(?!create(?:[/;]|$))`, so it falls through to the catch-all `required`
    // row and an unauthenticated SSR GET redirects to login — matching the Angular `writerGuard` boundary.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('does not treat /meetings/create with a matrix-parameter suffix as public (lookahead delimiter)', async () => {
    const req = buildReq({ path: '/meetings/create;source=link' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Express leaves the `;source=link` matrix suffix in `req.path` while Angular strips it and routes
    // the segment as the protected `create`. The `[/;]` delimiter in the lookahead excludes this case too,
    // so an anonymous SSR GET still redirects to login rather than fail-opening to optional auth.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('does not treat a percent-encoded /meetings/%63reate as public (decode before classify)', async () => {
    const req = buildReq({ path: '/meetings/%63reate' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Express leaves `req.path` percent-encoded, so classification decodes each segment (`%63reate` →
    // `create`) to match Angular's decoded routing. The `create` lookahead then fires and the anonymous
    // SSR GET redirects to login instead of fail-opening to optional auth.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('fails closed for an encoded path separator (/u%2Fsomeone) instead of fail-opening to public', async () => {
    const req = buildReq({ path: '/u%2Fsomeone' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Per-segment decoding: `%2F` decodes to `/` within a single segment, which would shift boundaries
    // and match the public `/u/:username` regex. Angular keeps `/u%2Fsomeone` as one segment and falls
    // through to the protected catch-all, so classification fails closed to `required` — an anonymous SSR
    // GET redirects to login rather than fail-opening onto the public profile route.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('fails closed to required auth for a malformed percent-escape path', async () => {
    const req = buildReq({ path: '/meetings/%ZZ' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // A malformed escape throws in `decodeURIComponent`, so classification fails closed to the default
    // `required` row — an anonymous SSR GET redirects to login rather than being misclassified as public.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('returns a 401 (not a login redirect) for a malformed /api path so XHR clients get JSON', async () => {
    const req = buildReq({ path: '/api/foo/%ZZ' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // Decoding fails on the malformed escape, but a raw `/api`-prefixed path fails closed to the API
    // classification (`type: 'api'`, `required`, `tokenRequired`) rather than the SSR fallback. An
    // unauthenticated API route returns a 401 via `next(AuthenticationError)` — never an HTML login
    // redirect that a fetch/XHR client can't follow.
    expect(res.oidc.login).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'AuthenticationError' }));
  });

  it('returns a 401 (not a login redirect) for an encoded separator on an /api path', async () => {
    const req = buildReq({ path: '/api/foo/bar%2Fbaz' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // The catch block's other throw site: `bar%2Fbaz` decodes to `bar/baz`, reintroducing a separator (the `%ZZ`
    // cases throw inside `decodeURIComponent`). Still `apiFallback` → JSON 401, never an HTML login redirect.
    expect(res.oidc.login).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'AuthenticationError' }));
  });

  it('returns a 401 (not a login redirect) for a malformed /public/api path so XHR clients get JSON', async () => {
    const req = buildReq({ path: '/public/api/foo/%ZZ' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // `/public/api` normally allows anonymous (optional auth), but an undecodable path can't be trusted to
    // be that public route. It fails closed to the API classification (`type: 'api'`, `required`,
    // `tokenRequired`), so an unauthenticated request returns a JSON 401 via `next(AuthenticationError)`
    // rather than an HTML login redirect a fetch/XHR client can't follow.
    expect(res.oidc.login).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'AuthenticationError' }));
  });

  it('fails closed for an encoded separator on a /public/api path instead of fail-opening to optional auth', async () => {
    const req = buildReq({ path: '/public/api/foo%2Fbar' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // The sharp end of the `encoded path separator` throw: without it this would decode to `/public/api/foo/bar`,
    // match the `optional` row, and allow the request. Failing closed makes it a JSON 401 instead.
    expect(res.oidc.login).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ name: 'AuthenticationError' }));
  });

  it('does not treat a nested /groups/<id>/<sub> path as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/groups/abc123/edit' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to a public foundation group directory (/foundations/:slug/groups)', async () => {
    const req = buildReq({ path: '/foundations/acme/groups' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('does not treat a nested /foundations/:slug/groups/<sub> path as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/foundations/acme/groups/extra' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // No `/foundations/:slug/groups/<sub>` route exists in app.routes.ts — the anchor is now a single
    // trailing segment, so this falls through to the catch-all `required` row and redirects to login.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to a public project group directory (/projects/:slug/groups)', async () => {
    const req = buildReq({ path: '/projects/acme/groups' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('does not treat a nested /projects/:slug/groups/<sub> path as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/projects/acme/groups/extra' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to the public project calendar (/projects/:slug/calendar)', async () => {
    const req = buildReq({ path: '/projects/acme/calendar' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('does not treat a nested /projects/:slug/calendar/<sub> path as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/projects/acme/calendar/extra' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to a public event share kit (/events/:eventSlug/share-kit)', async () => {
    const req = buildReq({ path: '/events/example-summit-2027/share-kit' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('allows an anonymous GET to the public event page for any key the event service accepts', async () => {
    const req = buildReq({ path: '/events/Evt_123--B' });
    const res = buildRes();
    const next = vi.fn();

    await createAuthMiddleware()(req, res, next);

    expect(next).toHaveBeenCalledWith();
  });

  it('allows an anonymous GET to the public event page with matrix parameters, which the router drops', async () => {
    const req = buildReq({ path: '/events/test-one-page-form-2027;source=mail' });
    const res = buildRes();
    const next = vi.fn();

    await createAuthMiddleware()(req, res, next);

    expect(next).toHaveBeenCalledWith();
  });

  it('allows an anonymous GET to the public event page (/events/:slug)', async () => {
    const req = buildReq({ path: '/events/test-one-page-form-2027' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it.each([
    ['a nested path', '/events/example-summit-2027/extra'],
    ['an encoded slash in the slug', '/events/example%2Fsummit'],
    ['the register page', '/events/example-summit-2027/register'],
  ])('does not treat %s as the public event page (%s)', async (_label, path) => {
    const req = buildReq({ path });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a nested path', '/events/example-summit-2027/share-kit/extra'],
    ['an encoded slash in the slug', '/events/example%2Fsummit/share-kit'],
    ['the in-shell events dashboard', '/events'],
  ])('does not treat %s as a public share kit (%s)', async (_label, path) => {
    const req = buildReq({ path });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('allows an anonymous GET to the invite error page (/invite/error)', async () => {
    const req = buildReq({ path: '/invite/error' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(res.oidc.login).not.toHaveBeenCalled();
  });

  it('does not treat /invite/error-extra as public (anchored regex, no fail-open)', async () => {
    const req = buildReq({ path: '/invite/error-extra' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    // A bare-string pattern would `startsWith`-match this; the anchored regex requires an exact
    // (optionally trailing-slash) path, so this falls through to the catch-all and redirects to login.
    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });

  it('still redirects an anonymous GET to a protected SSR route', async () => {
    const req = buildReq({ path: '/foundation/overview' });
    const res = buildRes();
    const next = vi.fn() as unknown as NextFunction;

    await middleware(req, res, next);

    expect(res.oidc.login).toHaveBeenCalledTimes(1);
  });
});

describe('authMiddleware logout after a failed token refresh', () => {
  // No default route is both SSR and token-required, so the logout path needs a route table that has one.
  const middleware = createAuthMiddleware({
    routes: [{ pattern: '/', type: 'ssr', auth: 'required', tokenRequired: true }],
    defaultAuth: 'required',
    defaultType: 'ssr',
  });

  function buildExpiredSessionReq(originalUrl: string): Request {
    const req = buildReq({ path: '/foundation/overview', originalUrl, authenticated: true });
    (req.oidc as unknown as Record<string, unknown>)['accessToken'] = {
      isExpired: () => true,
      refresh: () => Promise.reject(new Error('refresh failed')),
    };
    return req;
  }

  function loggedOriginalUrl(req: Request): string {
    const call = vi.mocked(req.log.debug).mock.calls.find(([, message]) => String(message).endsWith('Executing logout due to token refresh failure'));
    return (call?.[0] as { data: { originalUrl: string } }).data.originalUrl;
  }

  it('logs the redacted original url and logs the user out', async () => {
    const req = buildExpiredSessionReq('/meetings/abc?password=secret-value');
    const res = buildRes();

    await middleware(req, res, vi.fn() as unknown as NextFunction);

    expect(res.oidc.logout).toHaveBeenCalledWith({ returnTo: '/' });
    expect(loggedOriginalUrl(req)).not.toContain('secret-value');
  });

  it('cuts a long original url at the logged url limit after redaction', async () => {
    const req = buildExpiredSessionReq(`/meetings/abc?password=secret-value&pad=${'a'.repeat(LOGGED_URL_MAX_LENGTH * 2)}`);
    const res = buildRes();

    await middleware(req, res, vi.fn() as unknown as NextFunction);

    const logged = loggedOriginalUrl(req);
    expect(logged).toHaveLength(LOGGED_URL_MAX_LENGTH);
    expect(logged).not.toContain('secret-value');
  });
});
