// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { loggerWarningMock, loggerDebugMock, loggerErrorMock } = vi.hoisted(() => ({
  loggerWarningMock: vi.fn(),
  loggerDebugMock: vi.fn(),
  loggerErrorMock: vi.fn(),
}));

vi.mock('../services/logger.service', () => ({
  logger: { warning: loggerWarningMock, debug: loggerDebugMock, error: loggerErrorMock },
}));

import { DashboardDiagnostic } from '../helpers/mktg-os-dashboard-diagnostic.helper';
import { exchangeRefreshTokenForAudience, populateApiGatewayToken } from './refresh-token-exchange.util';

describe('uncached dashboard exchange outcome', () => {
  const options = {
    issuerBaseUrl: 'https://issuer.invalid/',
    audience: 'https://audience.invalid/mcp',
    clientId: 'fixture',
    clientSecret: 'fixture',
    scope: 'read:all',
  };
  const request = () => ({ appSession: { refresh_token: 'fixture' } }) as unknown as Request;
  const fetchMock = vi.fn();
  const events: string[] = [];
  let diagnostic: DashboardDiagnostic;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    events.length = 0;
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      events.push(String(chunk));
      return true;
    });
    diagnostic = new DashboardDiagnostic();
    diagnostic.at('exchange');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    expect(loggerWarningMock).not.toHaveBeenCalled();
    expect(loggerErrorMock).not.toHaveBeenCalled();
    expect(loggerDebugMock).not.toHaveBeenCalled();
  });

  function expectTerminal(reason: string): void {
    diagnostic.finish('unavailable');
    expect(events).toEqual([JSON.stringify({ dashboardStage: 'exchange', reason }) + '\n']);
  }

  it.each(['issuer', 'refresh'])('has no request or extra log for missing %s', async (missing) => {
    const req = missing === 'refresh' ? ({} as Request) : request();
    const config = missing === 'issuer' ? { ...options, issuerBaseUrl: '' } : options;
    await expect(exchangeRefreshTokenForAudience(req, config, diagnostic)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
    expectTerminal('missing-prerequisite');
  });

  it.each([
    [401, 'http-denied'],
    [403, 'http-denied'],
    [429, 'rate-limit'],
    [400, 'other-http'],
    [503, 'other-http'],
  ] as const)('classifies HTTP %i without inspecting error content', async (status, reason) => {
    const response = new Response('private', { status });
    const cancel = vi.spyOn(response.body!, 'cancel').mockRejectedValue(new Error('private'));
    const read = vi.spyOn(response.body!, 'getReader');
    fetchMock.mockResolvedValue(response);
    await expect(exchangeRefreshTokenForAudience(request(), options, diagnostic)).resolves.toBeNull();
    expect(cancel).toHaveBeenCalledOnce();
    expect(read).not.toHaveBeenCalled();
    expectTerminal(reason);
  });

  it.each(['', 'private', '{}', '{"access_token":""}', '{"access_token":1}', 'x'.repeat(65537)])('rejects unusable body %#', async (body) => {
    fetchMock.mockResolvedValue(new Response(body));
    await expect(exchangeRefreshTokenForAudience(request(), options, diagnostic)).resolves.toBeNull();
    expectTerminal('unusable-body');
  });

  it('does not infer a timeout from a thrown message or name', async () => {
    fetchMock.mockRejectedValue(new DOMException('private', 'TimeoutError'));
    await expect(exchangeRefreshTokenForAudience(request(), options, diagnostic)).resolves.toBeNull();
    expectTerminal('transport');
  });

  it.each(['timeout', 'cancelled'])('keeps the first abort source for %s', async (reason) => {
    const timer = new AbortController();
    const caller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timer.signal);
    fetchMock.mockImplementation(async (_input, init: RequestInit) => {
      const sources = reason === 'timeout' ? [timer, caller] : [caller, timer];
      for (const source of sources) source.abort(new Error('private'));
      init.signal?.throwIfAborted();
    });
    await expect(exchangeRefreshTokenForAudience(request(), { ...options, signal: caller.signal }, diagnostic)).resolves.toBeNull();
    expect(timeout).toHaveBeenCalledWith(21_000);
    expectTerminal(reason);
  });

  it('retains ten seconds without a parent deadline, a dashboard or the read scope', async () => {
    const timer = vi.spyOn(AbortSignal, 'timeout');
    const signal = new AbortController().signal;
    fetchMock.mockImplementation(async () => Response.json({ access_token: 'fixture-result' }));
    await exchangeRefreshTokenForAudience(request(), options, diagnostic);
    await exchangeRefreshTokenForAudience(request(), { ...options, signal });
    await exchangeRefreshTokenForAudience(request(), { ...options, signal, scope: undefined }, diagnostic);
    expect(timer.mock.calls).toEqual([[10_000], [10_000], [10_000]]);
    expect(events).toEqual([]);
  });

  it('retains the real controller outcome when disconnect wins', async () => {
    const caller = new AbortController();
    fetchMock.mockImplementation(async () => {
      diagnostic.finish('disconnect');
      caller.abort();
      throw new Error('private');
    });
    await expect(exchangeRefreshTokenForAudience(request(), { ...options, signal: caller.signal }, diagnostic)).resolves.toBeNull();
    expectTerminal('disconnect');
  });

  it('returns an uncached successful result without ending the dashboard or changing the session', async () => {
    const req = request();
    fetchMock.mockResolvedValue(Response.json({ access_token: 'fixture-result' }));
    await expect(exchangeRefreshTokenForAudience(req, options, diagnostic)).resolves.toBe('fixture-result');
    expect(req.appSession).toEqual({ refresh_token: 'fixture' });
    expect(events).toEqual([]);
  });
});

// populateApiGatewayToken is the single owner of the API_GW_AUDIENCE / PCC_AUTH0_* wiring and the
// 'apiGatewayToken' session-key contract shared by the auth middleware and routes that skip it.
// The exchange itself is exercised end-to-end here via a mocked fetch.
describe('populateApiGatewayToken', () => {
  const fetchMock = vi.fn();

  function buildReq(overrides: Record<string, unknown> = {}): Request {
    return { appSession: { refresh_token: 'rt-1' }, ...overrides } as unknown as Request;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('API_GW_AUDIENCE', 'https://gw.test/');
    vi.stubEnv('PCC_AUTH0_ISSUER_BASE_URL', 'https://auth.example.com/');
    vi.stubEnv('PCC_AUTH0_CLIENT_ID', 'client-id');
    vi.stubEnv('PCC_AUTH0_CLIENT_SECRET', 'client-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('warns and skips the exchange when API_GW_AUDIENCE is not set', async () => {
    vi.stubEnv('API_GW_AUDIENCE', '');
    const req = buildReq();

    await populateApiGatewayToken(req);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(req.apiGatewayToken).toBeUndefined();
    expect(loggerWarningMock).toHaveBeenCalledWith(req, 'api_gateway_token', expect.stringContaining('API_GW_AUDIENCE'));
  });

  it('does nothing when the request already carries a gateway token', async () => {
    const req = buildReq({ apiGatewayToken: 'existing-token' });

    await populateApiGatewayToken(req);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(req.apiGatewayToken).toBe('existing-token');
  });

  it('fails open without a refresh token in the session', async () => {
    const req = { appSession: {} } as unknown as Request;

    await populateApiGatewayToken(req);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(req.apiGatewayToken).toBeUndefined();
  });

  it('serves the session-cached token without an exchange', async () => {
    const now = Math.floor(Date.now() / 1000);
    const req = buildReq({
      appSession: { refresh_token: 'rt-1', apiGatewayToken: 'cached-token', apiGatewayTokenExpiresAt: now + 600 },
    });

    await populateApiGatewayToken(req);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(req.apiGatewayToken).toBe('cached-token');
  });

  it('exchanges the refresh token, then assigns and session-caches the gateway token', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ access_token: 'new-gw-token', expires_in: 3600 }) });
    const req = buildReq();

    await populateApiGatewayToken(req);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://auth.example.com/oauth/token');
    expect(init.body).toContain('grant_type=refresh_token');
    expect(init.body).toContain(`audience=${encodeURIComponent('https://gw.test/')}`);
    expect(req.apiGatewayToken).toBe('new-gw-token');
    expect(req.appSession?.['apiGatewayToken']).toBe('new-gw-token');
    expect(req.appSession?.['apiGatewayTokenExpiresAt']).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  it('fails open (no throw, no token) when the exchange errors', async () => {
    const timer = vi.spyOn(AbortSignal, 'timeout');
    fetchMock.mockRejectedValue(new Error('network down'));
    const req = buildReq();

    try {
      await expect(populateApiGatewayToken(req)).resolves.toBeUndefined();
      expect(req.apiGatewayToken).toBeUndefined();
      expect(timer.mock.calls).toEqual([[10_000]]);
    } finally {
      timer.mockRestore();
    }
  });

  it('fails open (no throw, no token) when the exchange returns a non-OK status', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: 'invalid_grant' }) });
    const req = buildReq();

    await populateApiGatewayToken(req);

    expect(req.apiGatewayToken).toBeUndefined();
  });
});
