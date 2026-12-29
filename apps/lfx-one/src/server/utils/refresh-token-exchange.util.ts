// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MKTG_OS_DASHBOARD_EXCHANGE_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { RefreshTokenExchangeOptions, TokenRequestParams } from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import type { DashboardDiagnostic, DashboardFailure } from '../helpers/mktg-os-dashboard-diagnostic.helper';
import { readBoundedBody } from '../helpers/mktg-os-instance-call.helper';
import { logger } from '../services/logger.service';

const TOKEN_EXPIRY_BUFFER_SECONDS = 300;
const TOKEN_EXCHANGE_TIMEOUT_MS = 10_000;

/**
 * Populates `req.apiGatewayToken` with a user-scoped access token for the API Gateway
 * audience, exchanging the session's refresh token when the request does not already
 * carry one. Single owner of the API_GW_AUDIENCE / PCC_AUTH0_* env config and the
 * 'apiGatewayToken' session-key contract — call this instead of re-wiring the exchange
 * inline (the auth middleware and routes that skip it both populate the token here).
 *
 * Session-cached (with a 5-minute expiry buffer) and fail-open: misconfiguration or an
 * exchange failure logs and leaves the request without the token.
 */
export async function populateApiGatewayToken(req: Request): Promise<void> {
  const apiGatewayAudience = process.env['API_GW_AUDIENCE'];
  if (!apiGatewayAudience) {
    logger.warning(req, 'api_gateway_token', 'API_GW_AUDIENCE env var is not set, skipping secondary token fetch');
    return;
  }

  if (req.apiGatewayToken) {
    return;
  }

  const token = await exchangeRefreshTokenForAudience(req, {
    issuerBaseUrl: process.env['PCC_AUTH0_ISSUER_BASE_URL'] || '',
    clientId: process.env['PCC_AUTH0_CLIENT_ID'] || '',
    clientSecret: process.env['PCC_AUTH0_CLIENT_SECRET'] || '',
    audience: apiGatewayAudience,
    sessionKey: 'apiGatewayToken',
  });

  if (token) {
    req.apiGatewayToken = token;
    logger.debug(req, 'api_gateway_token', 'API Gateway token ready');
  }
}

/**
 * Exchanges the user's OIDC refresh token for an access token scoped to a
 * different audience. Produces a user-scoped token — the resulting token
 * carries the user's identity, not the application's.
 *
 * Returns null (non-throwing) when the refresh token is missing or the
 * exchange fails, so callers can degrade gracefully.
 */
export async function exchangeRefreshTokenForAudience(
  req: Request,
  options: RefreshTokenExchangeOptions,
  diagnostic?: DashboardDiagnostic
): Promise<string | null> {
  // Only the uncached dashboard passes its existing single terminal sink.
  const dashboard = options.sessionKey ? undefined : diagnostic;
  const unavailable = (reason: (typeof DashboardFailure.exchangeReasons)[number]): null => {
    dashboard?.finish(reason);
    return null;
  };
  const issuerBaseUrl = options.issuerBaseUrl.replace(/\/+$/, '');
  if (!issuerBaseUrl) {
    if (dashboard) return unavailable('missing-prerequisite');
    logger.warning(req, 'exchange_refresh_token', 'issuerBaseUrl is not configured — skipping token exchange', { audience: options.audience });
    return null;
  }
  const { clientId, clientSecret, audience, scope, sessionKey } = options;

  // Serve from session cache if still valid
  if (sessionKey) {
    const now = Math.floor(Date.now() / 1000);
    const cachedToken = req.appSession?.[sessionKey] as string | undefined;
    const cachedExpiresAt = req.appSession?.[`${sessionKey}ExpiresAt`] as number | undefined;

    if (cachedToken && cachedExpiresAt && now < cachedExpiresAt) {
      logger.debug(req, 'exchange_refresh_token', 'Using cached token from session', { audience, sessionKey });
      return cachedToken;
    }
  }

  const refreshToken = req.appSession?.['refresh_token'] as string | undefined;
  if (!refreshToken) {
    if (dashboard) return unavailable('missing-prerequisite');
    logger.warning(req, 'exchange_refresh_token', 'No refresh_token in OIDC session — ensure offline_access scope is requested', { audience });
    return null;
  }

  let deadline: AbortSignal | undefined;
  let signal: AbortSignal | undefined;
  try {
    const config = createTokenRequest({ issuerBaseUrl, clientId, clientSecret, refreshToken, audience, scope });
    // Only the uncached dashboard supplies this sink and the controller's 28s cancellation signal.
    const timeout = dashboard && options.signal && scope === 'read:all' ? MKTG_OS_DASHBOARD_EXCHANGE_TIMEOUT_MS : TOKEN_EXCHANGE_TIMEOUT_MS;
    deadline = AbortSignal.timeout(timeout);
    signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;

    const response = await fetch(config.endpoint, {
      method: config.method,
      ...(!sessionKey && { redirect: 'error' as const }),
      headers: config.createHeaders(),
      body: config.createBody(),
      signal,
    });

    // The short-lived member lookup never caches credentials or logs a provider response.
    if (!sessionKey) {
      if (!response.ok) {
        // Cleanup failure must not obscure a known HTTP result. Never read the error body.
        await response.body?.cancel().catch(() => undefined);
        if (response.status === 401 || response.status === 403) return unavailable('http-denied');
        if (response.status === 429) return unavailable('rate-limit');
        return unavailable('other-http');
      }
      const body = await readBoundedBody(response, 64 * 1024);
      let token: unknown;
      try {
        token = body && JSON.parse(body)?.access_token;
      } catch {
        return unavailable('unusable-body');
      }
      return typeof token === 'string' && token ? token : unavailable('unusable-body');
    }

    if (!response.ok) {
      const errorBody = await response.json().catch(() => null);
      logger.warning(req, 'exchange_refresh_token', 'Token exchange returned non-OK status', {
        status: response.status,
        audience,
        error: (errorBody as Record<string, unknown>)?.['error'],
        error_description: (errorBody as Record<string, unknown>)?.['error_description'],
      });
      return null;
    }

    const data = (await response.json()) as { access_token: string; expires_in: number };

    if (sessionKey) {
      const now = Math.floor(Date.now() / 1000);
      const rawExpiresAt = now + data.expires_in - TOKEN_EXPIRY_BUFFER_SECONDS;

      // Guard: if expires_in is too short to survive the buffer, fall back to half the raw
      // expires_in to avoid an immediate-expiry hot loop hammering the IdP on every request.
      const expiresAt = rawExpiresAt <= now ? now + Math.floor(data.expires_in / 2) : rawExpiresAt;

      if (rawExpiresAt <= now) {
        logger.warning(req, 'exchange_refresh_token', 'Token expires_in too short for buffer, using half of raw expiry as fallback', {
          expires_in: data.expires_in,
          buffer: TOKEN_EXPIRY_BUFFER_SECONDS,
          sessionKey,
        });
      }

      if (!req.appSession) req.appSession = {};
      req.appSession[sessionKey] = data.access_token;
      req.appSession[`${sessionKey}ExpiresAt`] = expiresAt;
    }

    logger.debug(req, 'exchange_refresh_token', 'Token exchange successful', { audience, sessionKey });
    return data.access_token;
  } catch (error) {
    if (!sessionKey) {
      // Use the first abort source, never the exception name, message or provider text.
      if (signal?.aborted) {
        if (deadline?.aborted && signal.reason === deadline.reason) return unavailable('timeout');
        return unavailable('cancelled');
      }
      return unavailable('transport');
    }
    logger.warning(req, 'exchange_refresh_token', 'Token exchange failed, returning null', {
      audience,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
    return null;
  }
}

/** Builds the refresh-grant request for the configured issuer: Authelia locally (chosen by issuer host), Auth0 everywhere else. */
function createTokenRequest(params: TokenRequestParams) {
  return params.issuerBaseUrl.includes('auth.k8s.orb.local') ? createAutheliaTokenRequest(params) : createAuth0TokenRequest(params);
}

function createAuth0TokenRequest({ issuerBaseUrl, clientId, clientSecret, refreshToken, audience, scope }: TokenRequestParams) {
  return {
    endpoint: `${issuerBaseUrl}/oauth/token`,
    method: 'POST',
    createHeaders: () => ({
      ['Content-Type']: 'application/x-www-form-urlencoded',
    }),
    createBody: () => {
      const params: Record<string, string> = {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
        audience,
      };
      if (scope) params['scope'] = scope;
      return new URLSearchParams(params).toString();
    },
  };
}

function createAutheliaTokenRequest({ issuerBaseUrl, clientId, clientSecret, refreshToken, audience, scope }: TokenRequestParams) {
  return {
    endpoint: `${issuerBaseUrl}/api/oidc/token`,
    method: 'POST',
    createHeaders: () => {
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      return {
        ['Authorization']: `Basic ${basicAuth}`,
        ['Content-Type']: 'application/x-www-form-urlencoded',
      };
    },
    createBody: () => {
      const params: Record<string, string> = {
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        audience,
      };
      if (scope) params['scope'] = scope;
      return new URLSearchParams(params).toString();
    },
  };
}
