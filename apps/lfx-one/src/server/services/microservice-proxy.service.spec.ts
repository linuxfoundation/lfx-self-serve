// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mirrors access-check.service.spec.ts / meeting.service.spec.ts: the `@lfx-one/shared/*` alias
// isn't wired into this app's vitest config, so the real collaborator (ApiClientService) is
// mocked to isolate the bearerToken-override precedence logic under test.
const { request, streamRequest } = vi.hoisted(() => ({ request: vi.fn(), streamRequest: vi.fn() }));

vi.mock('./api-client.service', () => ({
  ApiClientService: class {
    public request = request;
    public streamRequest = streamRequest;
  },
}));

import type { Request } from 'express';

import { MicroserviceError, ServiceValidationError } from '../errors';
import { MicroserviceProxyService } from './microservice-proxy.service';

const req = { bearerToken: 'req-token' } as unknown as Request;

describe('MicroserviceProxyService bearerToken override precedence', () => {
  let service: MicroserviceProxyService;

  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue({ data: {}, status: 200, statusText: 'OK', headers: {} });
    service = new MicroserviceProxyService();
  });

  it('proxyRequest sends options.bearerToken instead of req.bearerToken when set', async () => {
    await service.proxyRequest(req, 'LFX_V2_SERVICE', '/path', 'GET', undefined, undefined, undefined, { bearerToken: 'override-token' });

    expect(request).toHaveBeenCalledTimes(1);
    const [, , bearerToken] = request.mock.calls[0];
    expect(bearerToken).toBe('override-token');
  });

  it('proxyRequest falls back to req.bearerToken when no override is given', async () => {
    await service.proxyRequest(req, 'LFX_V2_SERVICE', '/path', 'GET');

    const [, , bearerToken] = request.mock.calls[0];
    expect(bearerToken).toBe('req-token');
  });

  it('proxyRequestWithResponse sends options.bearerToken instead of req.bearerToken when set', async () => {
    await service.proxyRequestWithResponse(req, 'LFX_V2_SERVICE', '/path', 'GET', undefined, undefined, undefined, { bearerToken: 'override-token' });

    const [, , bearerToken] = request.mock.calls[0];
    expect(bearerToken).toBe('override-token');
  });

  it('proxyRequestWithResponse falls back to req.bearerToken when no override is given', async () => {
    await service.proxyRequestWithResponse(req, 'LFX_V2_SERVICE', '/path', 'GET');

    const [, , bearerToken] = request.mock.calls[0];
    expect(bearerToken).toBe('req-token');
  });
});

describe('MicroserviceProxyService.proxyStreamRequest options', () => {
  let service: MicroserviceProxyService;

  beforeEach(() => {
    streamRequest.mockReset();
    streamRequest.mockResolvedValue(new Response(''));
    service = new MicroserviceProxyService();
  });

  it('passes the headers and the timeout option through to the stream request', async () => {
    await service.proxyStreamRequest(req, 'LFX_V2_SERVICE', '/path', 'GET', undefined, { Range: 'bytes=0-9' }, { timeoutMs: 120_000 });

    expect(streamRequest).toHaveBeenCalledTimes(1);
    const [method, , bearerToken, , customHeaders, options] = streamRequest.mock.calls[0];
    expect(method).toBe('GET');
    expect(bearerToken).toBe('req-token');
    expect(customHeaders).toEqual({ Range: 'bytes=0-9' });
    expect(options).toEqual({ timeoutMs: 120_000 });
  });

  it('passes no options when none are given, so the client keeps its own timeout', async () => {
    await service.proxyStreamRequest(req, 'LFX_V2_SERVICE', '/path');

    const [, , , , , options] = streamRequest.mock.calls[0];
    expect(options).toBeUndefined();
  });
});

describe('MicroserviceProxyService.proxyExactRequest', () => {
  const fetchMock = vi.fn();
  const signal = new AbortController().signal;

  beforeEach(() => {
    vi.stubEnv('LFX_V2_SERVICE', 'https://gateway.example');
    vi.stubGlobal('fetch', fetchMock.mockReset().mockResolvedValue(new Response('refused', { status: 409 })));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sends only the path, the user token and the JSON body, and returns a refusal as it came', async () => {
    const response = await new MicroserviceProxyService().proxyExactRequest(req, 'LFX_V2_SERVICE', '/path', 'POST', { id: 1 }, signal);

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://gateway.example/path', {
      method: 'POST',
      headers: { Authorization: 'Bearer req-token', 'Content-Type': 'application/json' },
      body: '{"id":1}',
      redirect: 'error',
      signal,
    });
    expect(response.status).toBe(409);
  });

  it('sends no body or content type on a read', async () => {
    await new MicroserviceProxyService().proxyExactRequest(req, 'LFX_V2_SERVICE', '/path', 'GET', undefined, signal);

    expect(fetchMock.mock.calls[0][1]).toEqual({ method: 'GET', headers: { Authorization: 'Bearer req-token' }, redirect: 'error', signal });
  });
});

describe('MicroserviceProxyService.buildEndpoint path-traversal guard (linuxfoundation/lfx-self-serve-ops#434)', () => {
  let service: MicroserviceProxyService;

  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue({ data: {}, status: 200, statusText: 'OK', headers: {} });
    service = new MicroserviceProxyService();
  });

  it.each([
    '/projects/../secrets',
    '/projects/./x',
    '/a?b=1',
    '/a#b',
    '/projects/%2e%2e/x',
    '/projects/%2E%2E/x',
    '/p/.%2e/x',
    '/p/%2e./x',
    '/p/%2e/x',
    '/p/..\\secrets',
    '/surveys/id\\responses',
    '/projects/.\t./x',
    '/projects/.%09./x',
    '/projects/.%0a./x',
    '/projects/.%0d./x',
    '/projects/.. ',
  ])('rejects a malicious path %s before calling the API client', async (path) => {
    await expect(service.proxyRequest(req, 'LFX_V2_SERVICE', path, 'GET')).rejects.toBeInstanceOf(ServiceValidationError);
    expect(request).not.toHaveBeenCalled();
  });

  it('does not reject a normal UUID path', async () => {
    await service.proxyRequest(req, 'LFX_V2_SERVICE', '/projects/550e8400-e29b-41d4-a716-446655440000/settings', 'GET');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not reject a raw unencoded path containing WHATWG-re-encoded characters (e.g. a space)', async () => {
    await service.proxyRequest(req, 'LFX_V2_SERVICE', '/committees/abc def/invites/xyz', 'GET');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('MicroserviceProxyService LFX_V2_EVENT_SERVICE', () => {
  const original = process.env['LFX_V2_EVENT_SERVICE'];
  const originalGateway = process.env['LFX_V2_SERVICE'];
  let service: MicroserviceProxyService;

  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue({ data: {}, status: 200, statusText: 'OK', headers: {} });
    service = new MicroserviceProxyService();
  });

  afterEach(() => {
    for (const [key, value] of [
      ['LFX_V2_EVENT_SERVICE', original],
      ['LFX_V2_SERVICE', originalGateway],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('has no fallback to the gateway: unset (or blank) refuses the call without reaching the API client', async () => {
    process.env['LFX_V2_SERVICE'] = 'https://gateway.example';
    for (const value of [undefined, '', '  ']) {
      if (value === undefined) delete process.env['LFX_V2_EVENT_SERVICE'];
      else process.env['LFX_V2_EVENT_SERVICE'] = value;
      await expect(service.proxyRequest(req, 'LFX_V2_EVENT_SERVICE', '/events/e1/settings', 'GET')).rejects.toMatchObject({ statusCode: 503 });
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('calls the configured base URL, trailing slash stripped', async () => {
    process.env['LFX_V2_EVENT_SERVICE'] = 'https://events.example/';
    await service.proxyRequest(req, 'LFX_V2_EVENT_SERVICE', '/events/e1/settings', 'GET');
    expect(request.mock.calls[0][1]).toBe('https://events.example/events/e1/settings');
  });
});

describe('MicroserviceProxyService error pass-through', () => {
  it('rethrows the API client error as it came, keeping a failed body read as originalError', async () => {
    const readError = new TypeError('terminated');
    const cut = new MicroserviceError('Not Found', 404, 'NOT_FOUND', {
      operation: 'api_client_request',
      service: 'api_client_service',
      path: '/x',
      originalError: readError,
    });
    request.mockReset();
    request.mockRejectedValue(cut);

    const err = await new MicroserviceProxyService().proxyRequest(req, 'LFX_V2_SERVICE', '/path', 'GET').catch((e: unknown) => e);

    expect(err).toBe(cut);
    expect((err as MicroserviceError).originalError).toBe(readError);
  });
});
