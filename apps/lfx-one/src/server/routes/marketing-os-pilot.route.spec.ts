// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express, { NextFunction, Request, Response } from 'express';
import { createServer, IncomingMessage, request as httpRequest, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { logger } from '../services/logger.service';
import { ProjectService } from '../services/project.service';

const TLF_UID = '5f0c2f6e-3f0b-4b8e-8f0d-0a4f5d7c9e11';
const ID = '0b9f6a52-7c1e-4d3a-9f58-2e6d1c4b8a70';
const API = '/marketing-os/api/site-health';
const LIST = `${API}?project=tlf`;
const ORIGIN = 'https://app.lfx.example';
const MARKER = { 'X-MOS-Request': '1' };
const POST_HEADERS = { ...MARKER, Origin: ORIGIN, 'Content-Type': 'application/json' };

interface Reply {
  status: number;
  headers: IncomingMessage['headers'];
  body: string;
}

// Real sockets on both hops: the point of this proxy is which bytes and headers cross each one.
describe('Marketing OS pilot routes', () => {
  let app: Server;
  let gateway: Server;
  const received: { method?: string; url?: string; headers: IncomingMessage['headers']; body: string }[] = [];
  let answer: (req: IncomingMessage, res: ServerResponse) => void;
  let impersonating = false;
  let username: string | undefined;
  const isFlagEnabled = vi.spyOn(LaunchDarklyServerService.prototype, 'isFlagEnabled');
  const getProjectBySlug = vi.spyOn(ProjectService.prototype, 'getProjectBySlug');

  const listen = (server: Server): Promise<number> =>
    new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)));

  /** `node:http`, because fetch forbids setting Origin and Sec-Fetch-* and normalises the path. */
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Reply> =>
    new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port: (app.address() as AddressInfo).port, method, path, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      req.end(body);
    });

  const json = (status: number, value: unknown) => (_req: IncomingMessage, res: ServerResponse) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Set-Cookie': 'upstream=1', 'X-Internal': 'pod-1' }).end(JSON.stringify(value));
  };

  beforeAll(async () => {
    gateway = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        received.push({ method: req.method, url: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') });
        answer(req, res);
      });
    });
    vi.stubEnv('LFX_V2_SERVICE', `http://127.0.0.1:${await listen(gateway)}`);
    vi.stubEnv('PCC_BASE_URL', ORIGIN);

    const { default: router, marketingOsPilotErrorHandler } = await import('./marketing-os-pilot.route');
    const server = express();
    server.use((req: Request, _res: Response, next: NextFunction) => {
      const noop = (): void => undefined;
      Object.assign(req, {
        bearerToken: 'user-token',
        impersonationActive: impersonating,
        oidc: { user: { 'https://sso.linuxfoundation.org/claims/username': username } },
        log: { debug: noop, info: noop, warn: noop, error: noop },
      });
      next();
    });
    server.use('/marketing-os', router);
    server.use('/marketing-os', marketingOsPilotErrorHandler);
    server.use((_req: Request, res: Response) => res.status(200).send('angular'));
    app = createServer(server);
    await listen(app);
  });

  beforeEach(() => {
    received.length = 0;
    impersonating = false;
    username = 'pilot-user';
    answer = json(200, { sites: [], canAssess: true, requests: [] });
    vi.stubEnv('MARKETING_OS_PILOT_PROJECT_UID', TLF_UID);
    isFlagEnabled.mockReset().mockResolvedValue(true);
    getProjectBySlug.mockReset().mockResolvedValue({ uid: TLF_UID, slug: 'tlf' } as never);
  });

  afterAll(async () => {
    await Promise.all([app, gateway].map((server) => new Promise((resolve) => server.close(resolve))));
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('relays the list to the exact gateway path with only the user token', async () => {
    const reply = await send('GET', LIST, { ...MARKER, Cookie: 'appSession=secret', 'X-Forwarded-User': 'someone-else' });

    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.body)).toEqual({ sites: [], canAssess: true, requests: [] });
    expect(reply.headers['cache-control']).toBe('private, no-store');
    expect(reply.headers['x-content-type-options']).toBe('nosniff');
    expect(reply.headers['set-cookie']).toBeUndefined();
    expect(reply.headers['x-internal']).toBeUndefined();
    expect(received).toHaveLength(1);
    expect(received[0].url).toBe(`/projects/${TLF_UID}/marketing-os/site-health`);
    expect(received[0].headers.authorization).toBe('Bearer user-token');
    expect(received[0].headers.cookie).toBeUndefined();
    expect(received[0].headers['x-forwarded-user']).toBeUndefined();
  });

  it('relays a decision once with its JSON body and keeps the 201 or 200 it gets', async () => {
    answer = json(201, { id: ID, status: 'awaiting_approval' });

    const reply = await send('POST', `${API}/requests?project=tlf`, POST_HEADERS, '{"siteId":"docs-demo"}');

    expect(reply.status).toBe(201);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'POST', body: '{"siteId":"docs-demo"}' });
  });

  it('serves the document under its own policy', async () => {
    answer = (_req, res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><div id="root"></div>');

    const reply = await send('GET', '/marketing-os/site-health?project=tlf', { 'Sec-Fetch-Site': 'none' });

    expect(reply.status).toBe(200);
    expect(reply.body).toBe('<!doctype html><div id="root"></div>');
    expect(reply.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(reply.headers['content-security-policy']).not.toContain('unsafe');
    expect(received[0].url).toBe(`/projects/${TLF_UID}/marketing-os/site-health/page`);
  });

  it('lets the browser reuse an asset only after access is checked again', async () => {
    answer = (_req, res) => res.writeHead(200, { 'Content-Type': 'application/javascript' }).end('export {};');
    const path = '/marketing-os/assets/app-0123456789abcdef.js';

    const first = await send('GET', path);
    expect(first.headers['cache-control']).toBe('private, no-cache');
    expect((await send('GET', path, { 'If-None-Match': String(first.headers['etag']) })).status).toBe(304);

    isFlagEnabled.mockResolvedValue(false);
    expect((await send('GET', path, { 'If-None-Match': String(first.headers['etag']) })).status).toBe(404);
  });

  it('returns a brief byte for byte as a sandboxed download', async () => {
    const brief = '# Brief\n\n– naïve “quotes”\n';
    answer = (_req, res) => res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8' }).end(brief);

    const reply = await send('POST', `${API}/requests/${ID}/brief?project=tlf`, POST_HEADERS, '{"ids":["title"]}');

    expect(reply.body).toBe(brief);
    expect(reply.headers['content-disposition']).toBe('attachment; filename="site-health-brief.md"');
    expect(reply.headers['content-security-policy']).toBe("default-src 'none'; sandbox");
  });

  it.each([
    ['no marker header', 'GET', LIST, {}, undefined, 403],
    ['a browser Authorization header', 'GET', LIST, { ...MARKER, Authorization: 'Bearer x' }, undefined, 403],
    ['a cross-site call', 'GET', LIST, { ...MARKER, 'Sec-Fetch-Site': 'cross-site' }, undefined, 403],
    ['a cross-site frame', 'GET', '/marketing-os/site-health?project=tlf', { 'Sec-Fetch-Site': 'cross-site' }, undefined, 403],
    ['a POST with no Origin', 'POST', `${API}/requests?project=tlf`, { ...MARKER, 'Content-Type': 'application/json' }, '{}', 403],
    ['a POST from another origin', 'POST', `${API}/requests?project=tlf`, { ...POST_HEADERS, Origin: `${ORIGIN}.evil.example` }, '{}', 403],
    ['a form POST', 'POST', `${API}/requests?project=tlf`, { ...POST_HEADERS, 'Content-Type': 'text/plain' }, '{}', 400],
    ['invalid JSON', 'POST', `${API}/requests?project=tlf`, POST_HEADERS, '{', 400],
    ['a body over 4,096 bytes', 'POST', `${API}/requests?project=tlf`, POST_HEADERS, JSON.stringify({ siteId: 'x'.repeat(4096) }), 413],
    ['another project', 'GET', `${API}?project=acme-foundation`, MARKER, undefined, 404],
    ['an unknown path', 'GET', '/marketing-os/api/other?project=tlf', MARKER, undefined, 404],
  ])('refuses %s without calling the gateway', async (_name, method, path, headers, body, status) => {
    const reply = await send(method, path, headers as Record<string, string>, body);

    expect(reply.status).toBe(status);
    expect(Object.keys(JSON.parse(reply.body))).toEqual(['code']);
    expect(received).toHaveLength(0);
  });

  it('refuses an impersonated session before looking anything up', async () => {
    impersonating = true;

    const reply = await send('GET', LIST, MARKER);

    expect([reply.status, JSON.parse(reply.body)]).toEqual([403, { code: 'IMPERSONATION' }]);
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });

  it('refuses a session without an LFID', async () => {
    username = undefined;
    expect((await send('GET', LIST, MARKER)).status).toBe(403);
  });

  it.each([
    ['the flag is off', () => isFlagEnabled.mockResolvedValue(false), 404],
    ['no project UID is configured', () => vi.stubEnv('MARKETING_OS_PILOT_PROJECT_UID', ''), 404],
    ['the lookup returns another UID', () => getProjectBySlug.mockResolvedValue({ uid: ID, slug: 'tlf' } as never), 404],
    ['the lookup returns another slug', () => getProjectBySlug.mockResolvedValue({ uid: TLF_UID, slug: 'ROOT' } as never), 404],
    ['the user cannot read the project', () => getProjectBySlug.mockRejectedValue(new MicroserviceError('no', 403, 'FORBIDDEN')), 404],
    ['the project is missing', () => getProjectBySlug.mockRejectedValue(new ResourceNotFoundError('Project')), 404],
    ['the session has expired', () => getProjectBySlug.mockRejectedValue(new MicroserviceError('expired', 401, 'UNAUTHORIZED')), 401],
    ['the lookup fails', () => getProjectBySlug.mockRejectedValue(new MicroserviceError('down', 502, 'BAD_GATEWAY')), 503],
  ])('answers and sends nothing upstream when %s', async (_name, arrange, status) => {
    arrange();

    expect((await send('GET', LIST, MARKER)).status).toBe(status);
    expect(received).toHaveLength(0);
  });

  it('keeps a Marketing OS error code and drops its other fields', async () => {
    answer = json(409, { code: 'SNAPSHOT_CHANGED', message: 'Reload first.', stack: 'at secret.ts' });

    const reply = await send('GET', LIST, MARKER);

    expect([reply.status, JSON.parse(reply.body)]).toEqual([409, { code: 'SNAPSHOT_CHANGED', message: 'Reload first.' }]);
  });

  it.each([
    ['a gateway refusal', 403, 'application/json', '{"code":"authorizationError","message":"token abc rejected"}', 403, 'FORBIDDEN'],
    ['an HTML error', 401, 'text/html', '<h1>Log in</h1>', 401, 'UNAUTHORIZED'],
    ['a gateway outage', 502, 'text/html', 'bad gateway', 503, 'UNAVAILABLE'],
    ['a login page sent as a success', 200, 'text/html', '<h1>Log in</h1>', 503, 'UNAVAILABLE'],
  ])('replaces %s with a fixed answer', async (_name, status, type, body, expectedStatus, code) => {
    answer = (_req, res) => res.writeHead(status, { 'Content-Type': type }).end(body);

    const reply = await send('GET', LIST, MARKER);

    expect(reply.status).toBe(expectedStatus);
    expect(JSON.parse(reply.body).code).toBe(code);
    expect(reply.body).not.toMatch(/token|Log in/);
  });

  it('shortens a long Marketing OS message', async () => {
    answer = json(409, { code: 'SNAPSHOT_CHANGED', message: 'x'.repeat(301) });

    expect(JSON.parse((await send('GET', LIST, MARKER)).body).message).toHaveLength(300);
  });

  it('logs a relayed refusal as a warning that names the action, not as a success', async () => {
    const success = vi.spyOn(logger, 'success');
    const warning = vi.spyOn(logger, 'warning');
    answer = json(403, { code: 'FORBIDDEN' });

    await send('POST', `${API}/requests/${ID}/approve?project=tlf`, POST_HEADERS, '{}');

    expect(success).not.toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith(expect.anything(), 'marketing_os_pilot_relay', expect.any(String), {
      kind: 'api',
      upstream_path: `/requests/${ID}/approve`,
      status_code: 403,
    });
  });

  it('logs why the pilot is unavailable', async () => {
    const error = vi.spyOn(logger, 'error');
    answer = (_req, res) => res.writeHead(502).end();

    await send('GET', LIST, MARKER);

    expect(error.mock.calls[0][4]).toMatchObject({ status_code: 503, original_error: 'Upstream answered 502' });
  });

  it('does not follow a redirect', async () => {
    answer = (_req, res) => res.writeHead(302, { Location: '/elsewhere' }).end();

    expect((await send('GET', LIST, MARKER)).status).toBe(503);
    expect(received).toHaveLength(1);
  });

  it('stops relaying a response over the size limit', async () => {
    answer = (_req, res) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(`"${'x'.repeat(5 * 1024 * 1024)}"`);

    expect((await send('GET', LIST, MARKER)).status).toBe(503);
  });

  it('cancels the gateway call when the browser goes away', async () => {
    const cancelled = new Promise<void>((resolve) => {
      answer = (_req, res) => res.on('close', resolve);
    });
    const client = httpRequest({ host: '127.0.0.1', port: (app.address() as AddressInfo).port, path: LIST, headers: MARKER });
    client.on('error', () => undefined);
    client.end();
    await vi.waitFor(() => expect(received).toHaveLength(1));

    client.destroy();

    await cancelled;
  });

  it.each(['/marketing-os', '/marketing-os/?project=tlf'])('leaves %s to Angular', async (path) => {
    expect((await send('GET', path)).body).toBe('angular');
    expect(isFlagEnabled).not.toHaveBeenCalled();
  });
});
