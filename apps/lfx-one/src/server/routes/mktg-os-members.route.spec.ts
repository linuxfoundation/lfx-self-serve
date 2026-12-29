// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';
import { MKTG_OS_SUMMARY_ORIGINS } from '@lfx-one/shared/constants';

import { generateKeyPairSync, sign, verify } from 'node:crypto';
import type { Server } from 'node:http';

import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { DashboardDiagnostic } from '../helpers/mktg-os-dashboard-diagnostic.helper';
import * as tickets from '../helpers/mktg-os-embed-ticket.helper';
import { apiErrorHandler } from '../middleware/error-handler.middleware';
import { MktgOsEmbedService } from '../services/mktg-os-embed.service';
import router from './mktg-os-embed.route';

const issuer = 'https://linuxfoundation-dev.auth0.com/';
const audience = 'https://lfx-mcp.dev.v2.cluster.linuxfound.info/mcp';
const api = 'https://lfx-api.dev.v2.cluster.linuxfound.info/';
const origin = 'http://localhost:9301';
const resolver = api + 'projects/slug-to-uid/tlf';
let actorId = 0;
const site = 'https://lfx.example.org';
const body = { type: 'lfx-member-search', username: 'demo', project: 'tlf', origin, searchName: 'Sample' };
const member = {
  type: 'project_membership',
  data: { project_uid: 'project-1', company_name: 'Sample Co', tier_name: 'Gold', status: 'Active', contact: 'excluded' },
};
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const realFetch = globalThis.fetch;

function token(overrides: Record<string, unknown> = {}): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'RS256', kid: 'test', typ: 'at+jwt' });
  const claims = encode({
    iss: issuer,
    aud: audience,
    sub: `auth0|demo-${actorId}`,
    exp: Math.floor(Date.now() / 1000) + 600,
    scope: 'read:all',
    client_id: 'client',
    ...overrides,
  });
  const data = `${header}.${claims}`;
  return `${data}.${sign('sha256', Buffer.from(data), privateKey).toString('base64url')}`;
}

describe('embedded member search', () => {
  let server: Server;
  let url: string;
  let impersonating = false;
  let accessToken: string;
  let rows: unknown[];
  const roots = {
    tlf: 'a27394a3-7a6c-4d0f-9e0f-692d8753924f',
    'agentic-ai-foundation': 'dd3528a3-9be1-4a77-bf91-2c0b704ac211',
    pytorch: '00d582b6-496d-4a92-9091-842324348e20',
  };
  let countOverride: object | undefined;
  const signer = generateKeyPairSync('ed25519');
  const challenge = '3dd61ace-9381-49ee-a77c-a85956391c77';
  let measurement: object;
  let dimensions: object[];
  let truncation = false;
  let resolverVisits = 0;
  let drift = false;
  let failedRpc: number | null | undefined;
  let rpcResponse: Response | undefined;
  const diagnostics: string[] = [];
  const upstream = vi.fn(async (input: string, options: RequestInit) => {
    for (const [slug, uid] of Object.entries(roots)) {
      if (String(input) === api + 'projects/' + uid + '?v=1') return Response.json({ uid, slug, stage: 'Active' });
      if (String(input) === api + 'projects/slug-to-uid/' + slug + '?v=1') {
        resolverVisits++;
        return Response.json({ uid: drift && resolverVisits === 2 ? 'changed' : uid });
      }
    }
    if (input === resolver) return Response.json({ uid: 'project-1' });
    if (input === issuer + 'oauth/token') return Response.json({ access_token: accessToken, expires_in: 600 });
    if (input === issuer + '.well-known/jwks.json')
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', use: 'sig', alg: 'RS256' }] });
    if (input !== audience) throw new Error('Unexpected destination');
    const { id, method } = JSON.parse(String(options.body));
    if (rpcResponse && (id ?? null) === failedRpc) return rpcResponse;
    if (method === 'initialize') return Response.json({ jsonrpc: '2.0', id, result: { protocolVersion: '2025-06-18' } });
    if (method === 'notifications/initialized') return new Response(null, { status: 202 });
    const { name } = JSON.parse(String(options.body)).params;
    if (name === 'explore_lfx_semantic_layer' || name === 'query_lfx_semantic_layer') {
      const data =
        name === 'explore_lfx_semantic_layer'
          ? dimensions
          : {
              row_count: 1,
              data: [measurement],
              columns: Object.keys(measurement),
              truncated: truncation,
              compiled_sql: 'excluded',
            };
      return Response.json({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(data) }] } });
    }
    if (JSON.parse(String(options.body)).params.name === 'count_lfx_resources') {
      const count = { count: id === 2 ? 50 : id, complete: true, visibility: 'caller', note: 'never forward', ...(id === 4 && countOverride) };
      const result = { content: [{ type: 'text', text: JSON.stringify(count) }] };
      return new Response(`data: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`, { headers: { 'content-type': 'text/event-stream' } });
    }
    const reply = {
      jsonrpc: '2.0',
      id,
      result: { structuredContent: { resources: rows, page_token: rows.length ? 'opaque' : undefined }, content: [{ type: 'text', text: 'excluded' }] },
    };
    return new Response(`event: message\r\ndata: ${JSON.stringify(reply)}\r\n\r\n`, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  });
  const post = (params: object = {}, from = site, signal?: AbortSignal) =>
    realFetch(url, {
      signal,
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: from, 'sec-fetch-site': 'same-origin' },
      body: JSON.stringify({ ...body, ...params }),
    });

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      Object.assign(req, {
        oidc: { isAuthenticated: () => true, user: { sub: `auth0|demo-${actorId}`, 'https://sso.linuxfoundation.org/claims/username': 'demo' } },
        log: { warn: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() },
        appSession: { refresh_token: 'fixture' },
        bearerToken: 'fixture',
        impersonationActive: impersonating,
      });
      next();
    });
    app.use('/api/mktg-os-embed', router);
    app.use(apiErrorHandler);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (address && typeof address !== 'string') url = `http://127.0.0.1:${address.port}/api/mktg-os-embed/members`;
        resolve();
      });
    });
  });
  afterAll(() => {
    server.close();
  });
  beforeEach(() => {
    actorId++;
    diagnostics.length = 0;
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      if (String(chunk).startsWith('{"dashboardStage":')) diagnostics.push(String(chunk));
      return true;
    });
    rpcResponse = undefined;
    failedRpc = undefined;
    countOverride = undefined;
    dimensions = [{ name: 'touch_key__foundation_slug' }, { name: 'metric_time', queryable_time_granularities: ['MONTH'] }];
    truncation = false;
    measurement = {
      TOUCH_KEY__FOUNDATION_SLUG: 'tlf',
      METRIC_TIME__MONTH: '2026-12-01T00:00:00',
      MEMBER_ORGS_ACTIVE: 10,
      MEMBER_ORGS_WITH_ANY_TOUCH: 6,
      MEMBER_ORGS_ZERO_ACTIVITY: 4,
    };
    resolverVisits = 0;
    drift = false;
    impersonating = false;
    rows = [member];
    accessToken = token();
    upstream.mockClear();
    vi.stubGlobal('fetch', upstream);
    for (const [key, value] of Object.entries({
      PCC_BASE_URL: site,
      MKTG_OS_EMBED_TICKET_KEY: signer.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      MKTG_OS_EMBED_INSTANCES: JSON.stringify(MKTG_OS_SUMMARY_ORIGINS),
      MKTG_OS_MCP_DEV_ENABLED: 'true',
      PCC_AUTH0_ISSUER_BASE_URL: issuer,
      PCC_AUTH0_AUDIENCE: api,
      PCC_AUTH0_CLIENT_ID: 'client',
      PCC_AUTH0_CLIENT_SECRET: 'fixture',
    }))
      vi.stubEnv(key, value);
    vi.spyOn(tickets, 'signDashboardProof');
    vi.spyOn(MktgOsEmbedService.prototype, 'hasInstances').mockReturnValue(true);
    vi.spyOn(MktgOsEmbedService.prototype, 'resolveOrg').mockResolvedValue({ slug: 'tlf', origin });
    vi.spyOn(MktgOsEmbedService.prototype, 'membership').mockResolvedValue('active');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const summary = (params: object = {}) => post({ type: 'lfx-member-summary', challenge, days: 30, searchName: undefined, ...params });
  const engagement = (params: object = {}) => post({ type: 'lfx-member-engagement', challenge, searchName: undefined, ...params });
  const complete = { active: 'complete', started: 'complete', ending: 'complete', created: 'complete', updated: 'complete' };
  const countIds = () =>
    upstream.mock.calls
      .filter(([to]) => to === audience)
      .map(([, options]) => JSON.parse(String(options.body)))
      .filter((call) => call.params?.name === 'count_lfx_resources')
      .map((call) => call.id);
  const unattempted = { created: 'not-attempted', updated: 'not-attempted' };
  function terminal(
    stage: string,
    reason: string,
    counts = Object.hasOwn(complete, stage) ? { ...complete, ...(['started', 'ending'].includes(stage) ? unattempted : {}), [stage]: reason } : undefined
  ): void {
    expect(diagnostics.splice(0)).toEqual([JSON.stringify({ dashboardStage: stage, reason, counts }) + '\n']);
  }

  it('emits exactly one categorical outcome without a request, subject, response or exception', async () => {
    expect((await post()).status).toBe(200);
    expect(diagnostics).toEqual([]);
    expect((await summary()).status).toBe(200);
    terminal('delivery', 'success');
    expect((await summary({ days: 42 })).status).toBe(400);
    terminal('request', 'invalid');
    expect((await summary({ username: 'other' })).status).toBe(403);
    terminal('binding', 'denied');
    vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValueOnce('removed');
    expect((await summary()).status).toBe(403);
    terminal('membership', 'denied');
    upstream.mockRejectedValueOnce(new Error('do not log any upstream details'));
    expect((await summary()).status).toBe(503);
    terminal('directory', 'failure');
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', undefined);
    expect((await summary()).status).toBe(503);
    terminal('signing', 'failure');
  });

  it('separates the scoped exchange, key lookup and authorization checks', async () => {
    upstream
      .mockResolvedValueOnce(Response.json({ uid: roots.tlf, slug: 'tlf', stage: 'Active' }))
      .mockResolvedValueOnce(Response.json({ uid: roots.tlf }))
      .mockResolvedValueOnce(new Response('private', { status: 403 }));
    expect((await summary()).status).toBe(503);
    terminal('exchange', 'http-denied');
    upstream
      .mockResolvedValueOnce(Response.json({ uid: roots.tlf, slug: 'tlf', stage: 'Active' }))
      .mockResolvedValueOnce(Response.json({ uid: roots.tlf }))
      .mockResolvedValueOnce(Response.json({ access_token: accessToken }))
      .mockResolvedValueOnce(new Response('', { status: 503 }));
    expect((await summary()).status).toBe(503);
    terminal('keys', 'unavailable');
    accessToken = token({ scope: 'wrong' });
    expect((await summary()).status).toBe(503);
    terminal('claims', 'denied');
  });

  it('keeps one exchange reason on both dashboards without changing lookup errors', async () => {
    const original = upstream.getMockImplementation()!;
    upstream.mockImplementation(async (input, options) => {
      if (input === issuer + 'oauth/token') return new Response('private', { status: 429 });
      return original(input, options);
    });
    try {
      expect((await post()).status).toBe(503);
      expect(diagnostics).toEqual([]);
      expect((await engagement()).status).toBe(503);
      terminal('exchange', 'rate-limit');
      vi.stubEnv('PCC_AUTH0_CLIENT_ID', '');
      expect((await summary()).status).toBe(503);
      terminal('exchange', 'missing-prerequisite');
    } finally {
      upstream.mockImplementation(original);
    }
  });

  it.each([
    [1, 'initialize', 'http-auth', () => new Response('sensitive', { status: 403 })],
    [1, 'initialize', 'version', () => Response.json({ id: 1, jsonrpc: '2.0', result: { protocolVersion: 'old' } })],
    [null, 'initialized', 'notification', () => new Response('sensitive')],
    [2, 'active-read', 'rpc-error', () => Response.json({ jsonrpc: '2.0', id: 2, error: { message: 'secret' } })],
    [3, 'started', 'tool-error', () => Response.json({ jsonrpc: '2.0', id: 3, result: { isError: true, content: [{ type: 'text', text: 'secret' }] } })],
    [4, 'ending', 'shape', () => Response.json({ jsonrpc: '2.0', id: 4, result: { structuredContent: { secret: true } } })],
    [5, 'created', 'http-limit', () => new Response('sensitive', { status: 429 })],
    [6, 'updated', 'envelope', () => new Response('sensitive')],
  ] as const)('preserves the failing stage %s / %s for %s', async (id, stage, reason, make) => {
    failedRpc = id;
    rpcResponse = make();
    const res = await summary();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
    terminal(stage, reason);
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
  });

  it.each([
    ['unknown tool "count_lfx_resources"', 'tool-missing'],
    ['Method not found', 'tool-missing'],
    ['Error: count tool not configured', 'tool-config'],
    ['Error: failed to extract MCP token: private', 'tool-caller'],
    ['Error: type "project_membership" is not countable; valid types: private', 'tool-validation'],
    ['Failed to count resources: Unauthorized (HTTP 401)', 'tool-unauthenticated'],
    [
      'Failed to count resources: this resource may not exist or you may not have enough access to complete this operation. Request support @ https://support.lfx.dev',
      'tool-denied-or-missing',
    ],
    ['Failed to count resources: BadRequest: invalid filters_all: private', 'tool-validation'],
    ['Failed to count resources: [query-svc query-resources-count]: invalid response code 429, body: private', 'tool-rate'],
    ['Failed to count resources: context deadline exceeded', 'tool-timeout'],
    ['Failed to count resources: [query-svc query-resources-count]: failed to decode response body: EOF', 'tool-query-decode'],
    ['Failed to count resources: [query-svc query-resources-count]: invalid response code 400, body: failed to decode response body: EOF', 'tool-query'],
    ['Failed to count resources: failed to decode response body: EOF', 'tool-query'],
    ['Failed to count resources: [query-svc query-resources-count]: Get "https://fixture.invalid/wrong?x=y": EOF', 'tool-query'],
    ['Failed to count resources: Get "https://fixture.invalid/private": context deadline exceeded', 'tool-timeout'],
    ['Failed to count resources: invalid response code 504', 'tool-timeout'],
    ['Failed to count resources: InternalServerError: private', 'tool-internal'],
    ['Failed to count resources: ServiceUnavailable: InternalServerError: private', 'tool-unavailable'],
    ['Failed to count resources: InternalServerError', 'tool-internal'],
    ['Failed to count resources: ServiceUnavailable', 'tool-unavailable'],
    ['Failed to count resources: ServiceUnavailableError: private', 'tool-query'],
    ['Failed to count resources: InternalServerErrorExtra: private', 'tool-query'],
    ['Failed to count resources: invalid response code 503, body: ServiceUnavailable: private', 'tool-http-server'],
    ['Failed to count resources: [query-svc query-resources-count]: invalid response code 502', 'tool-http-server'],
    ['Failed to count resources: invalid response code 599', 'tool-http-server'],
    ['Failed to count resources: invalid response code 504, body: InternalServerError: private', 'tool-timeout'],
    ['Failed to count resources: invalid response code 5030', 'tool-query'],
    ['Failed to count resources: invalid response code 500: private', 'tool-query'],
    ['Failed to count resources: invalid response code 400, body: invalid response code 503', 'tool-query'],
    ['Failed to count resources: wrapped: invalid response code 503, body: private', 'tool-query'],
    ['Failed to count resources: wrapped: ServiceUnavailable: private', 'tool-query'],
    ['Failed to count resources: BadRequest: invalid count criteria: private', 'tool-criteria'],
    ['Failed to count resources: invalid count criteria', 'tool-criteria'],
    ['Failed to count resources: BadRequest: date_field "end_date" is not carried by any indexed project_membership document', 'tool-dimension'],
    ['Failed to count resources: BadRequest: filter field "project_uid" is not carried by any indexed project_membership document', 'tool-dimension'],
    ['Failed to count resources: BadRequest: date_field "private" is not carried by any indexed project_membership document', 'tool-validation'],
    ['Failed to count resources: BadRequest: date_field "end_date" is not carried by any indexed project_membership document, private', 'tool-validation'],
    ['Failed to count resources: invalid response code 500, body: Unauthorized (HTTP 401)', 'tool-http-server'],
    ['Failed to count resources: invalid response code 4290', 'tool-query'],
    ['private Error: count tool not configured', 'tool-error'],
    ['Error (HTTP 403): private', 'tool-error'],
    ['{"ok":true,"count":0,"complete":true}', 'tool-error'],
  ])('keeps only a fixed count rejection category for case %#', async (text, reason) => {
    failedRpc = 2;
    rpcResponse = Response.json({ jsonrpc: '2.0', id: 2, result: { isError: true, content: [{ type: 'text', text }] } });
    const res = await summary();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
    terminal('active-read', reason);
    expect(countIds()).toEqual([2]);
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
  });

  it('keeps malformed or mixed rejections opaque and ignores text outside explicit tool errors', async () => {
    const block = { type: 'text', text: 'Error: count tool not configured' };
    failedRpc = 2;
    for (const [result, reason] of [
      [{ isError: true }, 'tool-error'],
      [{ isError: true, content: [null] }, 'tool-error'],
      [{ isError: true, content: [block, block] }, 'tool-error'],
      [{ isError: true, content: [{ ...block, text: 0 }] }, 'tool-error'],
      [{ isError: true, content: [{ ...block, type: 'image' }] }, 'tool-error'],
      [{ isError: true, content: [{ ...block, extra: 'private' }] }, 'tool-error'],
      [{ isError: true, content: [block], structuredContent: {} }, 'tool-error'],
      [{ isError: true, content: [{ ...block, text: 'Failed to count resources: ' + 'x'.repeat(4097) }] }, 'tool-error'],
      [{ isError: 'true', content: [block] }, 'shape'],
      [{ isError: false, content: [block] }, 'shape'],
      [{ content: [block] }, 'shape'],
    ] as const) {
      rpcResponse = Response.json({ jsonrpc: '2.0', id: 2, result });
      expect(await (await summary()).json()).toEqual({ ok: false });
      terminal('active-read', reason);
    }
    rpcResponse = Response.json({ jsonrpc: '2.0', id: 2, error: { code: -32601, message: 'Method not found' } });
    expect(await (await summary()).json()).toEqual({ ok: false });
    terminal('active-read', 'rpc-error');
  });

  it.each(['first', 'second'])('collects failures and a slower sibling in the %s pair without retries', async (pair) => {
    const original = upstream.getMockImplementation()!;
    const called: number[] = [];
    const rejected = (id: number, detail: string) =>
      Response.json({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: 'Failed to count resources: ' + detail }] } });
    countOverride = { count: 0 };
    upstream.mockImplementation(async (input, options) => {
      if (input === audience) {
        const { id, method } = JSON.parse(String(options.body));
        if (method === 'tools/call') {
          called.push(id);
          if (id === 4 || id === 6) await new Promise<void>((resolve) => setImmediate(resolve));
          if (id === 3 && pair === 'first') return rejected(id, 'InternalServerError: private');
          if (id === 5) return rejected(id, 'Unauthorized (HTTP 401)');
          if (id === 6) return rejected(id, 'BadRequest: invalid count criteria: private');
        }
      }
      return original(input, options);
    });
    try {
      const response = await summary();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false });
      expect(called).toEqual(pair === 'first' ? [2, 3, 4] : [2, 3, 4, 5, 6]);
      expect(resolverVisits).toBe(1);
      expect(tickets.signDashboardProof).not.toHaveBeenCalled();
      if (pair === 'first') terminal('started', 'tool-internal');
      else terminal('created', 'tool-unauthenticated', { ...complete, created: 'tool-unauthenticated', updated: 'tool-criteria' });
    } finally {
      upstream.mockImplementation(original);
    }
  });

  it.each(['cold', 'cold disconnect', 'first', 'first disconnect', 'partial', 'late active', 'disconnect'])(
    'freezes the count diagnostic at the dashboard deadline or disconnect (%s)',
    async (mode) => {
      const original = upstream.getMockImplementation()!;
      const client = new AbortController();
      const cold = mode.startsWith('cold');
      const disconnect = mode.endsWith('disconnect');
      const first = mode.startsWith('first');
      const dateReads = first ? 2 : 4;
      const expectedReads = cold ? 1 : 1 + dateReads;
      const signals: AbortSignal[] = [];
      let ready!: () => void;
      const launched = new Promise<void>((resolve) => {
        ready = resolve;
      });
      let release!: () => void;
      const late = new Promise<void>((resolve) => {
        release = resolve;
      });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      upstream.mockImplementation(async (input, options) => {
        if (input === audience) {
          const { id, method } = JSON.parse(String(options.body));
          if (method === 'tools/call') {
            signals.push(options.signal!);
            if (mode === 'late active' && id === 2) {
              ready();
              await new Promise<void>((resolve) => setTimeout(resolve, 27_999));
            } else if (signals.length === expectedReads) ready();
            if (cold || id === (first ? 4 : 6)) await late;
            else if (id === (first ? 3 : 5)) return new Response('private', { status: 403 });
          }
        }
        return original(input, options);
      });
      try {
        const response = post({ type: 'lfx-member-summary', challenge, days: 30, searchName: undefined }, site, client.signal);
        await launched;
        if (mode === 'late active') expect(countIds()).toEqual([2]);
        await vi.advanceTimersByTimeAsync(27_999);
        if (mode === 'late active') expect(countIds()).toEqual([2, 3, 4, 5, 6]);
        expect(diagnostics).toEqual([]);
        if (disconnect) {
          // Waiting on the abort event keeps the fake clock one millisecond short of expiry.
          const closed = new Promise<void>((resolve) => signals[0].addEventListener('abort', () => resolve(), { once: true }));
          client.abort();
          await expect(response).rejects.toMatchObject({ name: 'AbortError' });
          await closed;
        } else {
          await vi.advanceTimersByTimeAsync(1);
          const failed = await response;
          expect(failed.status).toBe(503);
          expect(await failed.json()).toEqual({ ok: false });
        }
        expect(signals).toHaveLength(expectedReads);
        expect(signals.every((signal) => signal.aborted)).toBe(true);
        if (cold) {
          terminal('active-read', disconnect ? 'disconnect' : 'timeout');
        } else {
          if (first) terminal('ending', disconnect ? 'disconnect' : 'timeout', { ...complete, started: 'http-auth', ending: 'pending', ...unattempted });
          else terminal('updated', disconnect ? 'disconnect' : 'timeout', { ...complete, created: 'http-auth', updated: 'pending' });
        }
        release();
        await new Promise<void>((resolve) => setImmediate(resolve));
        expect(signals).toHaveLength(expectedReads);
        expect(tickets.signDashboardProof).not.toHaveBeenCalled();
        expect(diagnostics).toEqual([]);
        expect(resolverVisits).toBe(1);
        expect(MktgOsEmbedService.prototype.membership).toHaveBeenCalledTimes(1);
      } finally {
        release();
        vi.useRealTimers();
        upstream.mockImplementation(original);
      }
    }
  );

  it('distinguishes partial and inconsistent counts and both revalidation boundaries', async () => {
    countOverride = { complete: false };
    expect((await summary()).status).toBe(503);
    terminal('ending', 'incomplete');
    countOverride = { count: 51 };
    expect((await summary()).status).toBe(503);
    terminal('ending', 'inconsistent');
    expect(countIds()).toEqual([2, 3, 4, 2, 3, 4]);
    countOverride = undefined;
    resolverVisits = 0;
    drift = true;
    expect((await summary()).status).toBe(503);
    terminal('directory-recheck', 'failure');
    drift = false;
    vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValueOnce('active').mockResolvedValueOnce('removed');
    expect((await summary()).status).toBe(503);
    terminal('access-recheck', 'denied');
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
  });

  it('records one terminal category for an aggregate disconnect', async () => {
    const client = new AbortController();
    upstream.mockImplementationOnce(
      async (_url, opts) =>
        new Promise<Response>((_resolve, reject) => {
          opts.signal?.addEventListener('abort', () => reject(new Error('sensitive')), { once: true });
          client.abort();
        })
    );
    await expect(post({ type: 'lfx-member-summary', days: 30, challenge, searchName: undefined }, site, client.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await vi.waitFor(() => expect(diagnostics).toHaveLength(1));
    terminal('directory', 'disconnect');
  });

  it('records timeout once when abort also rejects the pending directory call', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let ready!: () => void;
      const pending = new Promise<void>((resolve) => {
        ready = resolve;
      });
      upstream.mockImplementationOnce(
        async (_url, opts) =>
          new Promise<Response>((_resolve, reject) => {
            opts.signal?.addEventListener('abort', () => reject(new Error('sensitive')), { once: true });
            ready();
          })
      );
      const response = summary();
      await pending;
      await vi.advanceTimersByTimeAsync(28_000);
      expect((await response).status).toBe(503);
      terminal('directory', 'timeout');
    } finally {
      vi.useRealTimers();
    }
  });
  const proof = async (response: Response, use: string, project: keyof typeof roots) => {
    const reply = await response.json();
    expect(Object.keys(reply).sort()).toEqual(['ok', 'ticket']);
    expect(reply.ok).toBe(true);
    const [header, payload, sig] = reply.ticket.split('.');
    expect(verify(null, Buffer.from(header + '.' + payload), signer.publicKey, Buffer.from(sig, 'base64url'))).toBe(true);
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'EdDSA', typ: 'JWT' });
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    expect(claims).toEqual({
      ver: 2,
      iss: 'lfx-one',
      sub: 'demo',
      aud: MKTG_OS_SUMMARY_ORIGINS[project],
      org: project,
      challenge,
      use,
      iat: expect.any(Number),
      exp: claims.iat + 30,
      jti: expect.any(String),
      summary: expect.any(Object),
    });
    return claims.summary;
  };
  it.each(['success', 'expired', 'revoked', 'denied', 'outer timeout', 'disconnect'])('bounds a delayed dashboard exchange on %s', async (scenario) => {
    const client = new AbortController();
    const original = upstream.getMockImplementation()!;
    const timers = vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    let directoryReady!: () => void;
    const directory = new Promise<void>((resolve) => {
      directoryReady = resolve;
    });
    let ready!: () => void;
    const pending = new Promise<void>((resolve) => {
      ready = resolve;
    });
    let aborted = false;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      if (scenario === 'expired') accessToken = token({ exp: Math.floor(Date.now() / 1000) + 5 });
      if (scenario === 'revoked') vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValueOnce('active').mockResolvedValue('removed');
      upstream.mockImplementation(async (input, options) => {
        if (scenario === 'outer timeout' && String(input) === resolver + '?v=1') {
          directoryReady();
          await new Promise<void>((resolve) => setTimeout(resolve, 9_000));
        }
        if (input !== issuer + 'oauth/token') return original(input, options);
        return new Promise<Response>((resolve, reject) => {
          options.signal?.addEventListener(
            'abort',
            () => {
              aborted = true;
              reject(new Error('aborted'));
            },
            { once: true }
          );
          if (scenario !== 'outer timeout' && scenario !== 'disconnect') {
            setTimeout(() => resolve(scenario === 'denied' ? new Response(null, { status: 403 }) : Response.json({ access_token: accessToken })), 19_500);
          }
          ready();
        });
      });
      const pendingResponse = post({ type: 'lfx-member-summary', days: 30, challenge, searchName: undefined }, site, client.signal);
      if (scenario === 'outer timeout') {
        await directory;
        await vi.advanceTimersByTimeAsync(9_000);
      }
      await pending;
      expect(timers).toHaveBeenCalledWith(21_000);
      if (scenario === 'disconnect') {
        client.abort();
        await expect(pendingResponse).rejects.toMatchObject({ name: 'AbortError' });
        await vi.waitFor(() => expect(aborted).toBe(true));
        terminal('exchange', 'disconnect');
        return;
      }
      await vi.advanceTimersByTimeAsync(scenario === 'outer timeout' ? 19_000 : 19_500);
      const response = await pendingResponse;
      if (scenario === 'success') {
        expect(response.status).toBe(200);
        await proof(response, 'lfx-member-summary', 'tlf');
        terminal('delivery', 'success');
      } else {
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ ok: false });
        if (scenario === 'outer timeout') {
          expect(aborted).toBe(true);
          terminal('exchange', 'timeout');
        }
        if (scenario === 'denied') terminal('exchange', 'http-denied');
        if (scenario === 'revoked') terminal('access-recheck', 'denied');
        if (scenario === 'expired' || scenario === 'denied') expect(upstream.mock.calls.some(([target]) => target === audience)).toBe(false);
      }
    } finally {
      upstream.mockImplementation(original);
      vi.useRealTimers();
      expect(upstream.mock.calls.filter(([target]) => target === issuer + 'oauth/token')).toHaveLength(1);
    }
  });
  const staff = (instant = '2027-01-01T08:00:00Z') => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(instant));
    accessToken = token({ 'http://lfx.dev/claims/lf_staff': true });
  };
  it.each([
    ['MEMBER_ORGS_ACTIVE', 'active-companies'],
    ['MEMBER_ORGS_WITH_ANY_TOUCH', 'engaged-companies'],
    ['MEMBER_ORGS_ZERO_ACTIVITY', 'inactive-companies'],
  ])('reports only the metric category for a malformed %s', async (key, stage) => {
    staff();
    measurement = { ...measurement, [key]: 'sensitive' };
    expect((await engagement()).status).toBe(503);
    terminal(stage, 'shape');
  });
  it.each([
    [2, 'Error (HTTP 403): private', 'engagement-denied'],
    [3, 'Error (HTTP 503): Error (HTTP 403): private', 'engagement-unavailable'],
    [3, 'Error (HTTP 404): private', 'engagement-unavailable'],
    [2, 'Error (HTTP 401): private', 'tool-unauthenticated'],
    [3, 'Error (HTTP 429): private', 'tool-rate'],
    [2, 'Error (HTTP 504): private', 'tool-timeout'],
    [2, 'Error (HTTP 400): private', 'tool-validation'],
    [3, 'LFX Lens tools not configured', 'tool-config'],
    [3, 'query API call failed: private', 'engagement-unavailable'],
    [2, 'Failed to count resources: private', 'tool-error'],
  ] as const)('withholds rejected engagement case %#', async (id, text, reason) => {
    staff();
    failedRpc = id;
    rpcResponse = Response.json({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text }] } });
    const res = await engagement();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false });
    terminal(id === 2 ? 'dimensions' : 'metrics', reason);
  });

  it('distinguishes dimensions, truncation and metric scope', async () => {
    staff();
    truncation = true;
    expect((await engagement()).status).toBe(503);
    terminal('metrics', 'incomplete');
    truncation = false;
    measurement = { ...measurement, TOUCH_KEY__FOUNDATION_SLUG: 'other' };
    expect((await engagement()).status).toBe(503);
    terminal('metrics', 'scope');
    dimensions = [];
    expect((await engagement()).status).toBe(503);
    terminal('dimensions', 'shape');
  });
  it.each([
    ['2027-01-01T00:00:00Z', '2026-11'],
    ['2027-01-01T07:59:59Z', '2026-11'],
    ['2027-01-01T08:00:00Z', '2026-12'],
    ['2027-07-01T06:59:59Z', '2027-05'],
    ['2027-07-01T07:00:00Z', '2027-06'],
    ['2028-03-01T07:59:59Z', '2028-01'],
    ['2028-03-01T08:00:00Z', '2028-02'],
    ['2027-03-14T10:00:00Z', '2027-02'],
    ['2027-11-07T09:00:00Z', '2027-10'],
  ])('anchors reporting month at %s to %s while keeping asOf in UTC', async (instant, month) => {
    staff(instant);
    dimensions = [
      { name: 'touch_key__foundation_slug', type: 'CATEGORICAL', queryable_time_granularities: [] },
      { name: 'metric_time', type: 'TIME', queryable_time_granularities: ['month'] },
    ];
    measurement = { ...measurement, METRIC_TIME__MONTH: month + '-01' };
    const result = await proof(await engagement(), 'lfx-member-engagement', 'tlf');
    expect(result).toMatchObject({ month, asOf: new Date(instant).toISOString() });
    const query = upstream.mock.calls.filter(([target]) => target === audience).at(-1)!;
    expect(JSON.parse(String(query[1].body)).params.arguments.where).toContain("TimeDimension('metric_time','MONTH') }} = '" + month + "-01'");
  });

  it('uses the same reporting month if midnight passes while dimensions are pending', async () => {
    staff('2027-01-01T07:59:59.950Z');
    const original = upstream.getMockImplementation()!;
    upstream.mockImplementation(async (input, options) => {
      if (input === audience && JSON.parse(String(options.body)).id === 2) vi.setSystemTime(new Date('2027-01-01T08:00:01Z'));
      return original(input, options);
    });
    try {
      measurement = { ...measurement, METRIC_TIME__MONTH: '2026-11-01' };
      const response = await engagement();
      const { ticket } = await response.clone().json();
      const result = await proof(response, 'lfx-member-engagement', 'tlf');
      expect(result).toMatchObject({ month: '2026-11', asOf: '2027-01-01T07:59:59.000Z' });
      expect(JSON.parse(Buffer.from(ticket.split('.')[1], 'base64url').toString()).iat).toBe(Date.parse('2027-01-01T08:00:01Z') / 1000);
      measurement = { ...measurement, METRIC_TIME__MONTH: '2026-12-01' };
      expect((await proof(await engagement(), 'lfx-member-engagement', 'tlf')).month).toBe('2026-12');
    } finally {
      upstream.mockImplementation(original);
    }
  });

  it('rejects unavailable month metadata, a UTC-only match and ambiguous truncation', async () => {
    staff('2027-01-01T07:59:59Z');
    expect((await engagement()).status).toBe(503);
    terminal('metrics', 'scope');
    dimensions = [{ name: 'touch_key__foundation_slug' }, { name: 'metric_time', queryable_time_granularities: ['DAY'] }];
    expect((await engagement()).status).toBe(503);
    terminal('dimensions', 'shape');
    dimensions = [{ name: 'touch_key__foundation_slug' }, { name: 'metric_time__month' }];
    const row = { ...measurement, METRIC_TIME__MONTH: '2026-11-01' };
    failedRpc = 3;
    for (const truncated of [undefined, 0, 'false', true]) {
      const text = JSON.stringify({ columns: Object.keys(row), data: [row], row_count: 1, truncated });
      rpcResponse = Response.json({ jsonrpc: '2.0', id: 3, result: { content: [{ type: 'text', text }] } });
      expect(await (await engagement()).json()).toEqual({ ok: false });
      terminal('metrics', 'incomplete');
    }
  });

  it.each(['tlf', 'agentic-ai-foundation', 'pytorch'] as const)('binds a staff measurement to the prior Pacific reporting month and %s', async (project) => {
    staff();
    const workspace = MKTG_OS_SUMMARY_ORIGINS[project];
    vi.mocked(MktgOsEmbedService.prototype.resolveOrg).mockResolvedValue({ slug: project, origin: workspace });
    measurement = { ...measurement, TOUCH_KEY__FOUNDATION_SLUG: project };
    const response = await engagement({ project, origin: workspace });
    expect(response.status).toBe(200);
    expect(await proof(response, 'lfx-member-engagement', project)).toEqual({
      ok: true,
      visibility: 'staff',
      project,
      month: '2026-12',
      asOf: '2027-01-01T08:00:00.000Z',
      activeCompanies: 10,
      engagedCompanies: 6,
      inactiveCompanies: 4,
    });
    const calls = upstream.mock.calls
      .filter(([target]) => target === audience)
      .slice(2)
      .map(([, opts]) => JSON.parse(String(opts.body)).params);
    expect(calls.map((q) => q.name)).toEqual(['explore_lfx_semantic_layer', 'query_lfx_semantic_layer']);
    expect(calls[1].arguments).toEqual({
      group_by: 'touch_key__foundation_slug,metric_time__month',
      limit: 1,
      metrics: 'member_orgs_active,member_orgs_with_any_touch,member_orgs_zero_activity',
      where: `{{ Dimension('touch_key__foundation_slug') }} = '${project}' AND {{ TimeDimension('metric_time','MONTH') }} = '2026-12-01'`,
    });
  });
  it.each([
    { TOUCH_KEY__FOUNDATION_SLUG: 'pytorch' },
    { METRIC_TIME__MONTH: '2027-01-01' },
    { MEMBER_ORGS_ACTIVE: 11 },
    { MEMBER_ORGS_ACTIVE: 0, MEMBER_ORGS_WITH_ANY_TOUCH: 0, MEMBER_ORGS_ZERO_ACTIVITY: 0 },
    { MEMBER_ORGS_ACTIVE: null },
    { name: 'excluded' },
  ])('withholds incorrect engagement %j', async (overrides) => {
    staff();
    measurement = { ...measurement, ...overrides };
    expect(await (await engagement()).json()).toEqual({ ok: false });
  });
  it.each([
    [{}, 'staff-required'],
    [{ 'http://lfx.dev/claims/lf_staff': false }, 'staff-required'],
    [{ 'http://lfx.dev/claims/lf_staff': 'true' }, 'denied'],
    [{ scope: 'manage:all' }, 'denied'],
    [{ client_id: 'other' }, 'denied'],
    [{ aud: [audience, api] }, 'denied'],
  ] as const)('classifies staff access only after verifying the human caller (%#)', async (claims, reason) => {
    accessToken = token(claims);
    const response = await engagement();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false });
    terminal('claims', reason);
    expect(upstream.mock.calls.some(([to]) => to === audience)).toBe(false);
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
  });

  it('refuses missing staff grants, missing metadata, truncated results and unavailable signing', async () => {
    expect((await engagement()).status).toBe(503);
    expect(upstream.mock.calls.some(([to]) => to === audience)).toBe(false);
    staff();
    truncation = true;
    expect((await engagement()).status).toBe(503);
    dimensions = [];
    expect((await engagement()).status).toBe(503);
    vi.stubEnv('MKTG_OS_EMBED_TICKET_KEY', undefined);
    expect(await (await summary()).json()).toEqual({ ok: false });
  });
  it('rejects caller-selected months, invalid challenges and stale users', async () => {
    for (const params of [{ month: '2026-12' }, { days: 7 }, { challenge: undefined }, { challenge: 'invalid' }])
      expect((await engagement(params)).status).toBe(400);
    expect((await summary({ challenge: undefined })).status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
    vi.mocked(MktgOsEmbedService.prototype.membership)
      .mockResolvedValueOnce('active')
      .mockImplementationOnce(async (req) => {
        req.bearerToken = 'changed';
        return 'active';
      });
    expect(await (await summary()).json()).toEqual({ ok: false });
  });

  it.each([
    ['tlf', 7],
    ['agentic-ai-foundation', 30],
    ['pytorch', 90],
  ] as const)('counts only scoped active memberships for %s', async (project, days) => {
    const workspace = MKTG_OS_SUMMARY_ORIGINS[project];
    vi.mocked(MktgOsEmbedService.prototype.resolveOrg).mockResolvedValue({ slug: project, origin: workspace });
    const response = await summary({ project, origin: workspace, days });
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const result = await proof(response, 'lfx-member-summary', project);
    expect(result).toEqual({
      ok: true,
      project,
      days,
      activeMemberships: 50,
      started: 3,
      ending: 4,
      created: 5,
      updated: 6,
      visibility: 'caller',
      asOf: expect.any(String),
    });
    const stamp = (offset: number) => new Date(Date.parse(result.asOf) + offset * 86400000).toISOString();
    const date = (offset: number) => stamp(offset).slice(0, 10);
    const calls = upstream.mock.calls.filter(([to]) => to === audience).slice(2);
    expect(countIds()).toEqual([2, 3, 4, 5, 6]);
    const scope = { type: 'project_membership', filters_all: ['project_uid:' + roots[project], 'status:Active'] };
    expect(calls.map(([, options]) => JSON.parse(String(options.body)).params)).toEqual(
      [
        {},
        { date_field: 'start_date', date_from: date(1 - days), date_to: date(0) },
        { date_field: 'end_date', date_from: date(0), date_to: date(days - 1) },
        { date_field: 'created_at', date_from: stamp(-days), date_to: stamp(0) },
        { date_field: 'updated_at', date_from: stamp(-days), date_to: stamp(0) },
      ].map((range) => ({ name: 'count_lfx_resources', arguments: { ...scope, ...range } }))
    );
    expect(resolverVisits).toBe(2);
    expect(MktgOsEmbedService.prototype.membership).toHaveBeenCalledTimes(2);
  });

  it.each(['before', 'between'])('checks the same cancellation signal %s count groups', async (when) => {
    const controller = new AbortController();
    const read = vi.fn(async () => {
      controller.abort();
      return 0;
    });
    if (when === 'before') controller.abort();
    await expect(new DashboardDiagnostic().readCounts(controller.signal, read)).rejects.toMatchObject({ name: 'AbortError' });
    expect(read).toHaveBeenCalledTimes(when === 'before' ? 0 : 1);
  });

  it.each([1, 2, 3, 4])('starts no later read after cancellation at date index %i', async (abortAt) => {
    const controller = new AbortController();
    const read = vi.fn(async (index: number) => {
      if (index === abortAt) controller.abort();
      return 0;
    });
    await expect(new DashboardDiagnostic().readCounts(controller.signal, read)).rejects.toMatchObject({ name: 'AbortError' });
    expect(read).toHaveBeenCalledTimes(abortAt + 1);
  });

  it.each([3, 4, 5, 6])('stops after the pair with a downstream token limit on RPC %i', async (id) => {
    const prefix = 'Failed to count resources: [query-svc query-resources-count]: ';
    const text =
      prefix + 'Get "https://fixture.invalid/query/resources/count?q=private": failed to get LFX token: token exchange failed with status 429: private';
    failedRpc = id;
    rpcResponse = Response.json({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text }] } });
    const response = await summary();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false });
    expect(countIds()).toEqual(id < 5 ? [2, 3, 4] : [2, 3, 4, 5, 6]);
    expect(resolverVisits).toBe(1);
    expect(MktgOsEmbedService.prototype.membership).toHaveBeenCalledTimes(1);
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
    terminal(['started', 'ending', 'created', 'updated'][id - 3], 'tool-token-limit');
  });

  it('withholds all counts from an inactive caller', async () => {
    vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValueOnce('removed');
    const response = await summary();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false });
    expect(upstream).not.toHaveBeenCalled();
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
    terminal('membership', 'denied');
  });

  it.each([
    { complete: false },
    { visibility: 'all' },
    { count: false },
    { count: -1 },
    { count: 2147483648 },
    { count: null },
    { note: null },
    { extra: true },
  ])('stops after a rejected active count %j', async (invalid) => {
    failedRpc = 2;
    const text = JSON.stringify({ count: 0, complete: true, visibility: 'caller', note: 'private', ...invalid });
    rpcResponse = Response.json({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text }] } });
    const response = await summary();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false });
    expect(countIds()).toEqual([2]);
    expect(resolverVisits).toBe(1);
    expect(MktgOsEmbedService.prototype.membership).toHaveBeenCalledTimes(1);
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
    terminal('active-read', 'complete' in invalid ? 'incomplete' : 'shape');
  });

  it.each([0, 1])('requires all four dates even when active is zero and updated is %i', async (updated) => {
    const original = upstream.getMockImplementation()!;
    const releases = new Map<number, () => void>();
    upstream.mockImplementation(async (input, options) => {
      if (input === audience) {
        const { id, method } = JSON.parse(String(options.body));
        if (method === 'tools/call') {
          await new Promise<void>((resolve) => releases.set(id, resolve));
          const text = JSON.stringify({ count: id === 6 ? updated : 0, complete: true, visibility: 'caller', note: 'private' });
          return Response.json({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
        }
      }
      return original(input, options);
    });
    try {
      const pending = summary();
      await vi.waitFor(() => expect(releases.has(2)).toBe(true));
      expect(countIds()).toEqual([2]);
      releases.get(2)!();
      await vi.waitFor(() => expect(releases.size).toBe(3));
      releases.get(4)!();
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(countIds()).toEqual([2, 3, 4]);
      releases.get(3)!();
      await vi.waitFor(() => expect(releases.size).toBe(5));
      expect(countIds()).toEqual([2, 3, 4, 5, 6]);
      releases.get(6)!();
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(tickets.signDashboardProof).not.toHaveBeenCalled();
      releases.get(5)!();
      const response = await pending;
      if (updated) {
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ ok: false });
        expect(tickets.signDashboardProof).not.toHaveBeenCalled();
        terminal('updated', 'inconsistent');
      } else {
        expect(await proof(response, 'lfx-member-summary', 'tlf')).toMatchObject({ activeMemberships: 0, started: 0, ending: 0, created: 0, updated: 0 });
        expect(tickets.signDashboardProof).toHaveBeenCalledTimes(1);
        terminal('delivery', 'success');
      }
      expect(countIds()).toEqual([2, 3, 4, 5, 6]);
    } finally {
      for (const release of releases.values()) release();
      upstream.mockImplementation(original);
    }
  });

  it.each([
    ['failed to get LFX token: failed to generate client assertion: private', 'tool-token-setup'],
    ['failed to get LFX token: failed to create token request: private', 'tool-token-setup'],
    ['failed to get LFX token: token exchange client not configured', 'tool-token-setup'],
    ['failed to get LFX token: failed to execute token request: private', 'tool-token-transport'],
    ['failed to get LFX token: failed to read token response: private', 'tool-token-transport'],
    ['failed to get LFX token: failed to parse token response: private', 'tool-token-decode'],
    ['failed to get LFX token: token exchange failed with status 429: private', 'tool-token-limit'],
    ['failed to get LFX token: token exchange failed with status 401: private', 'tool-token-denied'],
    ['failed to get LFX token: token exchange failed with status 403: private', 'tool-token-denied'],
    ['failed to get LFX token: token exchange failed with status 503: token exchange failed with status 429: private', 'tool-token-http'],
    ['failed to get LFX token: token exchange failed with status 4290: private', 'tool-query'],
    ['wrapped: failed to get LFX token: failed to parse token response: private', 'tool-query'],
    ['EOF', 'tool-query-transport'],
    ['unexpected EOF', 'tool-query-transport'],
    ['net/http: TLS handshake timeout', 'tool-query-transport'],
    ['EOF: private', 'tool-query'],
  ])('keeps only the immediate count GET cause for case %#', async (cause, reason) => {
    const prefix = 'Failed to count resources: [query-svc query-resources-count]: ';
    const message = 'Get "https://fixture.invalid/query/resources/count?filters_all=private": ' + cause;
    failedRpc = 2;
    for (const [detail, expected] of [
      [message, reason],
      ['invalid response code 400, body: ' + message, 'tool-query'],
    ] as const) {
      const result = { isError: true, content: [{ type: 'text', text: prefix + detail }] };
      rpcResponse = Response.json({ jsonrpc: '2.0', id: 2, result });
      expect(await (await summary()).json()).toEqual({ ok: false });
      terminal('active-read', expected);
    }
    expect(countIds()).toEqual([2, 2]);
    expect(tickets.signDashboardProof).not.toHaveBeenCalled();
  });

  it('preserves a verified zero and refuses false or incomplete zeros', async () => {
    countOverride = { count: 0 };
    expect((await proof(await summary(), 'lfx-member-summary', 'tlf')).ending).toBe(0);
    terminal('delivery', 'success');
    for (const [invalid, reason] of [
      [{ count: false }, 'shape'],
      [{ count: 0, complete: false }, 'incomplete'],
    ] as const) {
      countOverride = invalid;
      expect(await (await summary()).json()).toEqual({ ok: false });
      terminal('ending', reason);
    }
  });

  it.each([{ complete: false }, { visibility: 'all' }, { count: '0' }, { count: null }, { count: -1 }, { count: 1.5 }, { count: 51 }, { row: 'secret' }])(
    'withholds the whole summary for %j',
    async (invalid) => {
      countOverride = invalid;
      const response = await summary();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false });
    }
  );
  it('denies malformed windows, extra filters, other origins, child projects, stale users and unexpected workspace mappings before exchange', async () => {
    for (const params of [{ days: 1 }, { days: '30' }, { filters_all: [] }, { source: 'openbot-embed' }, { project: 'child' }, { searchName: 'x' }])
      expect((await summary(params)).status).toBe(400);
    expect((await summary({ username: 'other' })).status).toBe(403);
    expect((await summary({ project: 'pytorch' })).status).toBe(403);
    vi.stubEnv('MKTG_OS_EMBED_INSTANCES', JSON.stringify({ ...MKTG_OS_SUMMARY_ORIGINS, extra: 'http://localhost:9304' }));
    expect((await summary()).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
  it('rechecks the directory and live membership and drops results on any change', async () => {
    drift = true;
    expect(await (await summary()).json()).toEqual({ ok: false });
    expect(resolverVisits).toBe(2);
    drift = false;
    vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValueOnce('active').mockResolvedValue('removed');
    expect((await summary()).status).toBe(503);
    expect(resolverVisits).toBe(4);
  });
  it('rejects the wrong grant before counting', async () => {
    accessToken = token({ scope: 'manage:all' });
    expect((await summary()).status).toBe(503);
    expect(upstream.mock.calls.some(([to]) => to === audience)).toBe(false);
  });

  it('uses the user refresh grant, pins the tool and project, and returns only company data', async () => {
    const res = await post({ tool: 'send_email', project_uid: 'override' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ ok: true, companies: [{ name: 'Sample Co', tier: 'Gold' }], hasMore: true });
    const [project, ...calls] = upstream.mock.calls;
    expect(project[0]).toBe(resolver);
    expect(project[1].headers).toMatchObject({ Authorization: 'Bearer fixture' });
    expect(upstream.mock.calls.every(([, options]) => options.redirect === 'error')).toBe(true);
    expect(Object.fromEntries(new URLSearchParams(String(calls[0][1].body)))).toMatchObject({
      audience,
      scope: 'read:all',
      grant_type: 'refresh_token',
      refresh_token: 'fixture',
    });
    expect(calls[4][0]).toBe(audience);
    expect(calls[4][1].headers).toMatchObject({ Authorization: `Bearer ${accessToken}` });
    expect(JSON.parse(String(calls[4][1].body)).params).toEqual({
      name: 'search_members',
      arguments: { project_uid: 'project-1', search_name: 'Sample', page_size: 10 },
    });
  });
  it.each([
    { aud: api, scope: 'access:api' },
    { aud: [audience, api] },
    { azp: 'different' },
    { sub: 'auth0|different' },
    { iss: 'https://other.example.org/' },
    { exp: 0 },
    { exp: undefined },
    { scope: 'read:all manage:all' },
    { client_id: 'other' },
  ])('rejects a signed token with invalid claims %j before contacting MCP', async (overrides) => {
    accessToken = token(overrides);
    expect((await post()).status).toBe(503);
    expect(upstream.mock.calls.map(([target]) => target)).toEqual([resolver, issuer + 'oauth/token', issuer + '.well-known/jwks.json']);
  });
  it('rejects a modified signature', async () => {
    accessToken = accessToken.slice(0, -5) + 'aaaaa';
    expect((await post()).status).toBe(503);
    expect(upstream).toHaveBeenCalledTimes(3);
  });
  it('fails closed on a different project in a returned row', async () => {
    rows = [{ ...member, data: { ...member.data, project_uid: 'other' } }];
    expect((await post()).status).toBe(503);
  });
  it('discards results when membership is revoked while the tool runs', async () => {
    vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValueOnce('active').mockResolvedValue('removed');
    expect(await (await post()).json()).toEqual({ ok: false });
    expect(upstream).toHaveBeenCalledTimes(6);
  });
  it('denies a stale actor, mismatched origin, impersonation, revoked membership and cross-origin POST before exchange', async () => {
    expect((await post({ username: 'different' })).status).toBe(403);
    expect((await post({ origin: site })).status).toBe(403);
    impersonating = true;
    expect((await post()).status).toBe(403);
    impersonating = false;
    vi.mocked(MktgOsEmbedService.prototype.membership).mockResolvedValue('removed');
    expect((await post()).status).toBe(403);
    expect((await post({}, origin)).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
  it('rejects child projects, other foundations, alternate ports and a mismatched instance', async () => {
    for (const project of ['aaif', 'pytorch', 'tlf-child']) expect((await post({ project })).status).toBe(403);
    expect((await post({ origin: 'http://localhost:9302' })).status).toBe(403);
    vi.mocked(MktgOsEmbedService.prototype.resolveOrg).mockResolvedValue({ slug: 'aaif', origin });
    expect((await post()).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
  it('distinguishes a valid empty resource list from unavailable data', async () => {
    rows = [];
    expect(await (await post()).json()).toEqual({ ok: true, companies: [], hasMore: false });
    upstream.mockRejectedValueOnce(new Error('synthetic network failure'));
    expect(await (await post()).json()).toEqual({ ok: false });
  });
  it('withholds results after session replacement during the final access check', async () => {
    vi.mocked(MktgOsEmbedService.prototype.membership)
      .mockResolvedValueOnce('active')
      .mockImplementationOnce(async (req) => {
        if (req.appSession) req.appSession['refresh_token'] = 'replacement';
        return 'active';
      });
    expect(await (await post()).json()).toEqual({ ok: false });
    expect(upstream).toHaveBeenCalledTimes(6);
  });
  it('aborts a pending resolver on client disconnect without making a token call', async () => {
    const client = new AbortController();
    let cancelled = false;
    upstream.mockImplementationOnce(
      async (_url, options) =>
        new Promise<Response>((_resolve, reject) => {
          options.signal?.addEventListener(
            'abort',
            () => {
              cancelled = true;
              reject(new Error('cancelled'));
            },
            { once: true }
          );
          client.abort();
        })
    );
    await expect(post({}, site, client.signal)).rejects.toMatchObject({ name: 'AbortError' });
    await vi.waitFor(() => expect(cancelled).toBe(true));
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it('rejects invalid inputs and stays disabled without the explicit dev flag', async () => {
    expect((await post({ searchName: 'x'.repeat(101) })).status).toBe(400);
    vi.stubEnv('MKTG_OS_MCP_DEV_ENABLED', undefined);
    expect((await post()).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });
});
