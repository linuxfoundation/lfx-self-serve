// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import express from 'express';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { isFlagEnabled, proxyRawRequest, impersonating } = vi.hoisted(() => ({
  isFlagEnabled: vi.fn(),
  proxyRawRequest: vi.fn(),
  impersonating: { value: false },
}));

vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled, isReady: () => true }) },
}));
vi.mock('../services/microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRawRequest = proxyRawRequest;
  },
}));
vi.mock('../utils/auth-helper', () => ({
  isImpersonating: () => impersonating.value,
  getEffectiveUsername: () => 'test-user',
  getEffectiveName: () => 'Test User',
  getEffectiveEmail: () => 'test@example.test',
}));

import type { BaseApiError } from '../errors';
import { marketingOsReadRateLimiter, marketingOsWriteRateLimiter } from '../middleware/rate-limit.middleware';
import router from '../routes/marketing-os.route';

const uid = '11111111-2222-4333-8444-555555555555';
const approvalId = '99999999-2222-4333-8444-555555555555';
const digest = 'a'.repeat(64);
const answer = (body: unknown = { ok: true }, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { 'Content-Type': 'application/json', 'MOS-Account': 'grant' } });

/** The real router, service and relay over HTTP; only the outgoing request, the flag and the session are stand-ins. */
describe('/api/marketing-os', () => {
  let server: Server;
  let base: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '15mb' }));
    app.use('/api/marketing-os', router);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express tells error handlers apart by their four parameters
    app.use((error: BaseApiError, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(error.statusCode ?? 500).json(error.toResponse?.() ?? { error: String(error) });
    });
    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/marketing-os/projects`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  beforeEach(async () => {
    // Each test uses the same loopback client. Keep the real limits independent between tests.
    await marketingOsWriteRateLimiter.resetKey('127.0.0.1');
    await marketingOsReadRateLimiter.resetKey('127.0.0.1');
    isFlagEnabled.mockReset().mockResolvedValue(true);
    proxyRawRequest.mockReset().mockImplementation(async () => answer());
    impersonating.value = false;
    vi.stubEnv('PCC_BASE_URL', 'https://app.example/');
    vi.stubEnv('LD_SDK_KEY', '');
  });

  afterEach(() => vi.unstubAllEnvs());

  const page = { 'MOS-Account': 'grant', 'X-MOS-Request': '1', 'Sec-Fetch-Site': 'same-origin' };
  const get = (path: string, project = uid) => fetch(`${base}/${project}${path}`, { headers: page });
  const post = (path: string, body: unknown = {}) =>
    fetch(`${base}/${uid}${path}`, {
      method: 'POST',
      headers: { ...page, Origin: 'https://app.example', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  /** `fetch` sets `Sec-Fetch-*` headers itself, so a request with other ones is made by hand. */
  const raw = (method: string, path: string, headers: Record<string, string>) =>
    new Promise<{ status: number; code?: string }>((resolve, reject) => {
      const outgoing = request(`${base}/${uid}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers } }, (incoming) => {
        let text = '';
        incoming.on('data', (piece) => (text += piece));
        incoming.on('end', () => resolve({ status: incoming.statusCode!, code: JSON.parse(text).code }));
      });
      outgoing.on('error', reject);
      outgoing.end(method === 'GET' ? undefined : '{}');
    });
  const sentBody = () => JSON.parse(proxyRawRequest.mock.calls[0][3].body);

  it('limits event selection to names, dates and valid identifiers in the current project', async () => {
    const event = { id: approvalId, title: 'Annual summit', date: '2027-02-02' };
    proxyRawRequest.mockResolvedValueOnce(
      answer({
        events: [
          { ...event, budget: 1000 },
          { ...event, id: 'invalid' },
        ],
        plans: ['private'],
      })
    );
    expect(await (await get('/journeys')).json()).toEqual({ events: [event] });
  });

  it('relays an explicit CMO event briefing without inline event data', async () => {
    const briefing = { kind: 'initiative-event', id: approvalId, section: 'briefing' };
    const run = {
      threadId: 't',
      runId: 'r',
      messages: [{ id: 'm', role: 'user', content: 'How are registrations?' }],
      forwardedProps: { page: briefing, outsideShown: true },
    };
    for (const selection of [
      { ...briefing, id: 'invalid' },
      { ...briefing, section: 'overview' },
      { ...briefing, body: 'unexpected' },
    ]) {
      expect((await post('/chat/agent/general-assistant/run', { ...run, forwardedProps: { page: selection } })).status).toBe(400);
    }
    expect((await post('/chat/agent/brand-manager/run', run)).status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();
    proxyRawRequest.mockResolvedValueOnce(new Response('data: {"type":"RUN_FINISHED"}\n\n', { headers: { 'Content-Type': 'text/event-stream' } }));
    expect((await post('/chat/agent/general-assistant/run', run)).status).toBe(200);
    expect(sentBody().forwardedProps.page).toEqual(briefing);
  });

  it.each(['/journeys', '/files', '/artifacts', '/creative-work', '/brand-decks/' + approvalId, '/conversations/thread/files'])(
    'requires the current account for %s',
    async (path) => {
      const response = await raw('GET', path, { 'X-MOS-Request': '1', 'Sec-Fetch-Site': 'same-origin' });
      expect(response.status).toBe(403);
      expect(proxyRawRequest).not.toHaveBeenCalled();
    }
  );

  it.each(['/files', '/files/' + approvalId + '/text', '/artifacts', '/creative-work', '/brand-decks/' + approvalId, '/conversations/thread/files'])(
    'uses an account-bound read for %s',
    async (path) => {
      expect((await get(path)).status).toBe(200);
      expect(proxyRawRequest.mock.calls[0][2]).toMatch(new RegExp('/api' + path + '$'));
      expect(proxyRawRequest.mock.calls[0][3].headers['MOS-Account']).toBe('grant');
    }
  );

  it('preserves file bytes and the original media type across the raw upload boundary', async () => {
    const bytes = '{  "name": "summit" }\n';
    const upload = (name: string) =>
      fetch(`${base}/${uid}/files?name=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: {
          ...page,
          Origin: 'https://app.example',
          'Idempotency-Key': approvalId,
          'Content-Type': 'application/octet-stream',
          'X-MOS-File-Type': 'application/json',
        },
        body: bytes,
      });
    expect((await upload('folder/data.json')).status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();
    expect((await upload('summit data.json')).status).toBe(200);
    const options = proxyRawRequest.mock.calls[0][3];
    expect(options).toMatchObject({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': approvalId },
      search: { name: 'summit data.json' },
    });
    expect(new TextDecoder().decode(options.body)).toBe(bytes);
  });

  it('downloads files only as private attachments', async () => {
    proxyRawRequest.mockResolvedValueOnce(
      new Response('report', { headers: { 'Content-Disposition': 'attachment; filename="report.txt"', 'Content-Type': 'text/plain' } })
    );
    const response = await get('/files/' + approvalId);
    expect(response.headers.get('content-disposition')).toBe('attachment');
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(response.headers.get('content-type')).toBe('application/octet-stream');
    expect(await response.text()).toBe('report');
  });

  it('preserves the document precondition and reports a stale revision without retrying it', async () => {
    const save = (version: string) =>
      fetch(`${base}/${uid}/artifacts/${'a'.repeat(22)}/content`, {
        method: 'PUT',
        headers: { ...page, Origin: 'https://app.example', 'If-Match': version, 'Idempotency-Key': approvalId, 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'New words' }),
      });
    expect((await save('*')).status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();
    proxyRawRequest.mockResolvedValueOnce(answer({ code: 'VERSION_CONFLICT' }, { status: 412 }));
    expect((await save('"1"')).status).toBe(412);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
    expect(proxyRawRequest.mock.calls[0][3]).toMatchObject({ method: 'PUT', headers: { 'If-Match': '"1"', 'Idempotency-Key': approvalId } });
  });

  it('saves a deck revision with the caller’s current grant', async () => {
    expect((await post('/brand-decks/' + approvalId + '/revisions', { expectedRevision: 1 })).status).toBe(200);
    expect(sentBody()).toEqual({ expectedRevision: 1 });
    expect(proxyRawRequest.mock.calls[0][3].headers['MOS-Account']).toBe('grant');
  });

  it.each(['/plans', `/plans/${uid}`, `/plans/${uid}/conversation`, `/plans/${uid}/materials/${approvalId}/slides`])(
    'relays the current grant for %s without forwarding arbitrary query parameters',
    async (path) => {
      expect((await get(path + '?owner=other')).status).toBe(200);
      expect(proxyRawRequest.mock.calls[0][2]).toBe(`/projects/${uid}/marketing-os/api${path}`);
      expect(proxyRawRequest.mock.calls[0][3]).toMatchObject({ method: 'GET', headers: { 'MOS-Account': 'grant' } });
      expect(proxyRawRequest.mock.calls[0][3].search).toBeUndefined();
    }
  );

  it.each(['/plans', `/plans/${uid}/save`, `/plans/${uid}/share`, `/plans/${uid}/conversation/${approvalId}/decline`])(
    'does not retry a stale plan write to %s',
    async (path) => {
      proxyRawRequest.mockResolvedValueOnce(answer({ code: 'PLAN_CHANGED' }, { status: 409 }));
      const body = path.endsWith('/decline') ? {} : { revision: 4 };
      expect((await post(path, body)).status).toBe(409);
      expect(proxyRawRequest).toHaveBeenCalledTimes(1);
      expect(proxyRawRequest.mock.calls[0][2]).toBe(`/projects/${uid}/marketing-os/api${path}`);
      expect(sentBody()).toEqual(body);
    }
  );

  it('requires a current grant, valid plan IDs and bounded plan updates', async () => {
    expect((await fetch(`${base}/${uid}/plans`, { headers: { 'X-MOS-Request': '1' } })).status).toBe(403);
    expect((await get('/plans/not-an-id')).status).toBe(400);
    expect((await post(`/plans/${uid}/conversation/invalid/decline`)).status).toBe(400);
    expect((await post(`/plans/${uid}/save`, { body: 'x'.repeat(256 * 1024) })).status).toBe(413);
    isFlagEnabled.mockResolvedValue(false);
    expect((await get('/plans')).status).toBe(404);
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it('answers 404 and calls nothing while the flag is off', async () => {
    isFlagEnabled.mockResolvedValue(false);
    const response = await get('/session');
    expect(response.status).toBe(404);
    expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), 'marketing-os-native', false, {
      key: 'test-user',
      name: 'Test User',
      email: 'test@example.test',
    });
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it('opens with the server setting alone, for a server without LaunchDarkly', async () => {
    isFlagEnabled.mockResolvedValue(false);
    vi.stubEnv('LFX_MARKETING_OS_NATIVE_ENABLED', 'true');
    expect((await get('/session')).status).toBe(200);
  });

  it.each([
    ['LaunchDarkly can be asked', 'LD_SDK_KEY', 'sdk-key'],
    ['it is a production server', 'NODE_ENV', 'production'],
  ])('ignores the server setting where %s', async (_name, variable, value) => {
    isFlagEnabled.mockResolvedValue(false);
    vi.stubEnv('LFX_MARKETING_OS_NATIVE_ENABLED', 'true');
    vi.stubEnv(variable, value);
    expect((await get('/session')).status).toBe(404);
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  const own = { 'X-MOS-Request': '1' };
  const origin = { Origin: 'https://app.example' };
  it.each<[string, string, string, Record<string, string>]>([
    ['a session read without the page’s header', 'GET', '/session', {}],
    ['a read with another value in it', 'GET', '/brand-book', { 'X-MOS-Request': 'true' }],
    ['a read from another site', 'GET', '/session', { ...own, 'Sec-Fetch-Site': 'cross-site' }],
    ['a read from a sibling domain', 'GET', '/session', { ...own, 'Sec-Fetch-Site': 'same-site' }],
    ['a change without the page’s header', 'POST', '/chat/threads', origin],
    ['a change without an origin', 'POST', '/chat/threads', own],
    ['a change from another origin', 'POST', '/brand-book/draft', { ...own, Origin: 'https://other.example' }],
    ['a change from this host on another scheme', 'POST', '/brand-book/draft', { ...own, Origin: 'http://app.example' }],
    ['a change that names its own host', 'POST', '/chat/threads', { ...own, Origin: 'https://other.example', 'X-Forwarded-Host': 'other.example' }],
    ['a stream from another origin', 'POST', '/chat/agent/cmo/run', { ...own, Origin: 'null' }],
    ['a rejoined stream without an origin', 'POST', '/chat/agent/cmo/connect', own],
    ['a model settings read without the page’s header', 'GET', '/model-settings', {}],
    ['a model test from another origin', 'POST', '/model-settings/test', { ...own, Origin: 'https://other.example' }],
    ['a model change without an origin', 'POST', '/model-settings', own],
  ])('refuses %s', async (_name, method, path, headers) => {
    expect(await raw(method, path, headers)).toEqual({ status: 403, code: 'CROSS_SITE_REQUEST' });
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it('accepts the page’s own requests from a browser that sends no fetch metadata', async () => {
    expect((await raw('GET', '/session', own)).status).toBe(200);
    expect((await raw('POST', '/chat/threads', { ...own, ...origin })).status).toBe(200);
  });

  it('keeps the page’s header and origin to itself', async () => {
    await post('/chat/threads');
    const names = Object.keys(proxyRawRequest.mock.calls[0][3].headers).map((name) => name.toLowerCase());
    expect(names).not.toContain('x-mos-request');
    expect(names).not.toContain('origin');
  });

  it('relays the account both ways and forbids caching', async () => {
    const response = await get('/session');
    expect(response.headers.get('mos-account')).toBe('grant');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(proxyRawRequest.mock.calls[0][3].headers).toMatchObject({ 'MOS-Account': 'grant' });
  });

  it('reads a history for the Bot it was asked for', async () => {
    await get('/chat/threads/t/messages?agentId=general-assistant');
    expect(proxyRawRequest.mock.calls[0]).toMatchObject([
      {},
      'LFX_V2_MARKETING_OS_SERVICE',
      expect.stringMatching(/\/api\/chat\/threads\/t\/messages$/),
      { search: { agentId: 'general-assistant' } },
    ]);
  });

  it('sends the project UID as it is', async () => {
    await get('/session');
    expect(proxyRawRequest.mock.calls[0][2]).toBe(`/projects/${uid}/marketing-os/session`);
  });

  it.each([
    ['a project that is not a UUID', () => get('/session', 'tlf')],
    ['the nil UUID', () => get('/session', '00000000-0000-0000-0000-000000000000')],
    ['the max UUID', () => get('/session', 'ffffffff-ffff-ffff-ffff-ffffffffffff')],
    ['a project in capitals', () => get('/session', 'ABCDEFAB-2222-4333-8444-555555555555')],
    ['a project of no known UUID version', () => get('/session', uid.replace('4333', '9333'))],
    ['a malformed access request ID', () => post('/brand-book/access-requests/no/respond')],
    ['a document sent as JSON', () => post('/brand-book/document')],
    ['a logo without its version', () => post('/brand-book/logo', { url: 'https://brand.example/a.png' })],
    ['a logo without an address', () => post('/brand-book/logo', { approvedId: approvalId })],
    ['an encoded path in a thread ID', () => get('/chat/threads/..%2F..%2Fsession/messages?agentId=cmo')],
    ['a history without its Bot', () => get('/chat/threads/t/messages')],
    ['an approval that is not a UUID', () => get('/approvals/next')],
    ['a repeated query value', () => get('/approvals?threadId=a&threadId=b')],
    ['a decision without a digest', () => post(`/approvals/${approvalId}/decision`, { decision: 'approve' })],
    ['an unknown decision', () => post(`/approvals/${approvalId}/decision`, { decision: 'maybe', digest })],
    ['a run without a message', () => post('/chat/agent/cmo/run', { threadId: 't', runId: 'r', messages: [] })],
    [
      'a run whose last message is not the person’s',
      () => post('/chat/agent/cmo/run', { threadId: 't', runId: 'r', messages: [{ id: 'm', role: 'assistant', content: 'Hi' }] }),
    ],
    ['a connect without a thread', () => post('/chat/agent/cmo/connect')],
    ['an unsupported export', () => get('/brand-book/export?approvedId=now&format=md')],
    ['an export without a version', () => get('/brand-book/export?format=pdf')],
    ['a brief without a version', () => get('/brand-book/brief')],
  ])('refuses %s', async (_name, call) => {
    const response = await call();
    expect(response.status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it.each(['/brand-book/draft/restore', '/brand-book/access-requests', `/brand-book/access-requests/${approvalId}/respond`])(
    'relays only the requested Brand Book action %s',
    async (path) => {
      const data = { note: 'Ready' };
      expect((await post(path, data)).status).toBe(200);
      expect(proxyRawRequest.mock.calls[0][2]).toBe(`/projects/${uid}/marketing-os/api${path}`);
    }
  );

  it.each([
    { canManage: false, canGenerateFromWebsite: true },
    { canManage: true, canGenerateFromWebsite: false },
  ])('checks the workspace before extracting text for %j', async (state) => {
    proxyRawRequest.mockResolvedValue(answer(state));
    const response = await fetch(`${base}/${uid}/brand-book/document`, {
      method: 'POST',
      headers: { ...page, Origin: 'https://app.example', 'Content-Type': 'application/octet-stream' },
      body: '%PDF-1.4',
    });
    expect(response.status).toBe(403);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
  });

  it('rejects an export after the selected edition was replaced', async () => {
    proxyRawRequest.mockResolvedValue(answer({ current: { id: 'new' } }));
    expect((await get('/brand-book/export?approvedId=old&format=pdf')).status).toBe(409);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
  });

  it.each(['html', 'pdf'])('exports the approved %s file for a reader', async (format) => {
    const current = {
      id: 'now',
      version: 2,
      approvedAt: '2026-12-01',
      guidance: {
        summary: 'One <script>alert(1)</script>',
        kit: { rules: ['One rule'], colors: [{ name: 'Blue', value: '#112233' }], links: [{ label: 'Unsafe', url: 'javascript:alert(1)' }] },
      },
    };
    proxyRawRequest
      .mockResolvedValueOnce(answer({ current, privateDraft: { draft: 'Unpublished' }, botKit: [{ label: 'Private', text: 'For editors' }] }))
      .mockResolvedValueOnce(answer({ foundation: { id: 'example', name: 'Example' } }));
    const response = await get('/brand-book/export?format=' + format + '&approvedId=now');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="brand-book.' + format + '"');
    expect(response.headers.get('cache-control')).toContain('no-store');
    const contents = await response.text();
    if (format === 'pdf') {
      expect(contents.startsWith('%PDF-')).toBe(true);
    } else {
      expect(contents).toContain('One &lt;script&gt;');
      expect(contents).toContain('One rule');
      expect(contents).toContain('background:#112233');
      expect(contents).toContain("default-src 'none'");
      expect(contents).not.toMatch(/<script|href="javascript:|Unpublished|For editors/i);
    }
  });

  it('refuses a Brand Book body over the service’s limit', async () => {
    expect((await post('/brand-book/draft', { text: 'x'.repeat(130 * 1024) })).status).toBe(413);
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it.each<[string, string]>([
    ['GET', '/session'],
    ['GET', '/chat/info'],
    ['GET', '/approvals'],
    ['GET', '/brand-book'],
    ['GET', '/brand-book/export?approvedId=now&format=html'],
    ['GET', '/brand-book/brief?approvedId=book-1'],
    ['POST', '/chat/threads'],
    ['POST', '/chat/agent/cmo/run'],
    ['POST', '/chat/agent/cmo/connect'],
    ['POST', '/chat/agent/cmo/stop/t'],
    ['POST', `/approvals/${approvalId}/decision`],
    ['POST', '/brand-book/logo'],
    ['POST', '/brand-book/draft'],
    ['POST', '/brand-book/approve'],
    ['POST', '/brand-book/document'],
    ['POST', '/brand-book/draft/restore'],
    ['POST', '/brand-book/access-requests'],
    ['POST', `/brand-book/access-requests/${approvalId}/respond`],
    ['GET', '/model-settings'],
    ['POST', '/model-settings/test'],
    ['POST', '/model-settings'],
  ])('refuses %s %s while impersonating', async (method, path) => {
    impersonating.value = true;
    const response = await (method === 'GET' ? get(path) : post(path));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'IMPERSONATION_NOT_ALLOWED' });
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  describe('campaign playbooks', () => {
    it('scopes each call to the active account and accepts no project or owner from the form', async () => {
      const input = { templateIdOrSlug: 'event-launch-campaign', inputs: { event_name: 'Summit' }, sourceExtract: null };
      const url = 'https://example.org/forum';
      proxyRawRequest.mockResolvedValueOnce(answer({ id: approvalId }, { status: 201 }));
      const created = await post('/playbooks/runs', { ...input, owner: 'other', projectUid: 'other' });
      expect(created.status).toBe(201);
      expect(sentBody()).toEqual(input);
      expect(created.headers.get('MOS-Account')).toBe('grant');
      await get('/playbooks/runs/' + approvalId);
      await get('/playbooks/overview');
      await post('/playbooks/ingest-url', { url, owner: 'other' });
      expect(proxyRawRequest.mock.calls.map(([, , path, options]) => [path, options.method, options.headers['MOS-Account']])).toEqual(
        [
          ['runs', 'POST'],
          ['runs/' + approvalId, 'GET'],
          ['overview', 'GET'],
          ['ingest-url', 'POST'],
        ].map(([suffix, method]) => [`/projects/${uid}/marketing-os/api/journeys/playbooks/${suffix}`, method, 'grant'])
      );
      expect(JSON.parse(proxyRawRequest.mock.calls[3][3].body)).toEqual({ url });
    });

    it('forwards only declared page details and rejects malformed extracts and answer names', async () => {
      const url = 'https://example.org/forum';
      const source = {
        url,
        finalUrl: url,
        title: 'Forum',
        description: '',
        headings: ['Agenda'],
        detectedDates: [],
        registrationLinks: [url],
        excerpt: '',
        fetchedAt: '2026-12-30',
      };
      const input = { templateIdOrSlug: 'event-launch-campaign', inputs: { event_name: 'Forum' } };
      for (const change of [
        { headings: [false] },
        { description: 'x'.repeat(601) },
        { detectedDates: Array(13).fill('date') },
        { registrationLinks: ['invalid'] },
      ]) {
        expect((await post('/playbooks/runs', { ...input, sourceExtract: { ...source, ...change } })).status).toBe(400);
      }
      expect((await post('/playbooks/runs', { ...input, inputs: { 'bad key': 'value' } })).status).toBe(400);
      expect(proxyRawRequest).not.toHaveBeenCalled();
      await post('/playbooks/runs', { ...input, sourceExtract: { ...source, owner: 'other', projectUid: 'other' } });
      expect(sentBody()).toEqual({ ...input, sourceExtract: source });
    });

    it('rejects missing access, invalid addresses, oversized inputs and malformed run ids before proxying', async () => {
      expect((await raw('GET', '/playbooks/overview', { 'X-MOS-Request': '1', 'Sec-Fetch-Site': 'same-origin' })).status).toBe(403);
      expect((await get('/playbooks/runs/not-a-uuid')).status).toBe(400);
      expect((await post('/playbooks/ingest-url', { url: 'bad' })).status).toBe(400);
      expect((await post('/playbooks/runs', { templateIdOrSlug: 'event-launch-campaign', inputs: { event_name: 'x'.repeat(4001) } })).status).toBe(400);
      expect(proxyRawRequest).not.toHaveBeenCalled();
    });
  });

  describe('administrator model settings', () => {
    const path = '/model-settings';
    const choice = { provider: 'openrouter', model: 'google/example', keyReference: 'OPENROUTER_API_KEY' };
    const apiKey = 'synthetic-test-key-only';
    const saved = { ...choice, revision: 2, createdAt: '2026-12-30T12:00:00Z' };

    it('reads public settings for the current grant, never a stored credential', async () => {
      const settings = {
        saved,
        standard: { provider: 'ollama', model: 'qwen', keyReference: null },
        paused: false,
        revision: 2,
        options: { openrouter: { keys: [choice.keyReference], models: [], paidCalls: 'available', exact: true, hasKey: true, requiresKey: false } },
      };
      proxyRawRequest.mockResolvedValue(answer({ ...settings, sealedKey: apiKey, saved: { ...saved, apiKey } }));
      const response = await get(path);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      expect(await response.json()).toEqual(settings);
      expect(proxyRawRequest.mock.calls[0][2]).toBe(`/projects/${uid}/marketing-os/api/model-settings`);
      expect(proxyRawRequest.mock.calls[0][3]).toMatchObject({ method: 'GET', headers: { 'MOS-Account': 'grant' } });
    });

    it('tests without saving and sends credentials only in the upstream JSON body', async () => {
      proxyRawRequest.mockResolvedValue(answer({ ok: true, apiKey }));
      expect(await (await post(path + '/test', { ...choice, apiKey })).json()).toEqual({ ok: true });
      expect(proxyRawRequest).toHaveBeenCalledTimes(1);
      const [req, , target, options] = proxyRawRequest.mock.calls[0];
      expect(target).toBe(`/projects/${uid}/marketing-os/api/model-settings/test`);
      expect(options).toMatchObject({ method: 'POST', headers: { 'MOS-Account': 'grant' } });
      expect(JSON.stringify(options.headers)).not.toContain(apiKey);
      expect(req.body).toBeUndefined();
      expect(sentBody()).toEqual({ ...choice, apiKey });
    });

    it('sends the revision and saves only the public model choice in the response', async () => {
      proxyRawRequest.mockResolvedValue(answer({ saved: { ...saved, sealedKey: apiKey }, apiKey }));
      const change = { choice, revision: 1, apiKey };
      expect(await (await post(path, change)).json()).toEqual({ saved });
      expect(proxyRawRequest.mock.calls[0][2]).toBe(`/projects/${uid}/marketing-os/api/model-settings`);
      expect(sentBody()).toEqual(change);
    });

    it('can keep an existing key or follow the server default without sending a key', async () => {
      proxyRawRequest.mockResolvedValueOnce(answer({ saved })).mockResolvedValueOnce(answer({ saved: null }));
      expect((await post(path, { choice, revision: 1 })).status).toBe(200);
      expect(sentBody()).toEqual({ choice, revision: 1 });
      proxyRawRequest.mockClear();
      expect(await (await post(path, { follow: 'ollama', revision: 2 })).json()).toEqual({ saved: null });
      expect(sentBody()).toEqual({ follow: 'ollama', revision: 2 });
    });

    it.each([
      [path + '/test', { ...choice, apiKey: 'too-short' }],
      [path + '/test', { ...choice, apiKey: apiKey + ' ' }],
      [path + '/test', { ...choice, keyReference: 'DATABASE_URL' }],
      [path + '/test', { ...choice, foundation: 'another' }],
      [path + '/test', { provider: 'ollama', model: 'qwen', keyReference: null, apiKey }],
      [path, { choice: { ...choice, apiKey }, revision: 1 }],
      [path, { choice, revision: -1 }],
      [path, { choice, revision: 1.5 }],
      [path, { follow: 'openrouter', apiKey, revision: 1 }],
      [path, { choice, follow: 'ollama', revision: 1 }],
    ])('rejects invalid submissions to %s before calling the gateway', async (endpoint, body) => {
      const response = await post(endpoint, body);
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain(apiKey);
      expect(proxyRawRequest).not.toHaveBeenCalled();
    });

    it('rejects an oversized request before the gateway', async () => {
      expect((await post(path, { choice, revision: 1, apiKey: 'x'.repeat(4096) })).status).toBe(413);
      expect(proxyRawRequest).not.toHaveBeenCalled();
    });

    it.each([200, 422])('does not relay a key in upstream diagnostics with status %i', async (status) => {
      proxyRawRequest.mockResolvedValue(answer({ ok: false, code: 'MODEL_KEY_REFUSED', message: apiKey }, { status }));
      const response = await post(path + '/test', { ...choice, apiKey });
      expect(response.status).toBe(status);
      const body = await response.json();
      expect(body.code).toBe('MODEL_KEY_REFUSED');
      expect(JSON.stringify(body)).not.toContain(apiKey);
    });

    it.each([
      [403, 'FORBIDDEN'],
      [403, 'ACCOUNT_CHANGED'],
      [409, 'MODEL_SETTINGS_CHANGED'],
    ] as const)('preserves %i %s from the gateway without retrying', async (status, code) => {
      proxyRawRequest.mockResolvedValue(answer({ code }, { status }));
      const response = await post(path, { choice, revision: 1, apiKey });
      expect(response.status).toBe(status);
      expect(await response.json()).toMatchObject({ code });
      expect(response.headers.has('mos-account-changed')).toBe(code === 'ACCOUNT_CHANGED');
      expect(proxyRawRequest).toHaveBeenCalledTimes(1);
    });
  });

  it('passes on only the known parts of a decision', async () => {
    await post(`/approvals/${approvalId}/decision`, { decision: 'decline', digest, note: ' Not yet ', extra: 1 });
    expect(sentBody()).toEqual({ decision: 'decline', digest, note: 'Not yet' });
    proxyRawRequest.mockClear();
    await post(`/approvals/${approvalId}/decision`, { decision: 'approve', digest, seen: 'Draft', note: 'ignored' });
    expect(sentBody()).toEqual({ decision: 'approve', digest, seen: 'Draft' });
  });

  it('relays a run, sending only the new message', async () => {
    proxyRawRequest.mockResolvedValue(new Response('data: {"type":"RUN_FINISHED"}\n\n', { headers: { 'Content-Type': 'text/event-stream' } }));
    const response = await post('/chat/agent/cmo/run', {
      threadId: 't',
      runId: 'r',
      messages: [
        { id: 'old', role: 'user', content: 'Before' },
        { id: 'm', role: 'user', content: 'Now' },
      ],
      forwardedProps: { outsideShown: 'yes', filesOutside: { message: true } },
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(await response.text()).toBe('data: {"type":"RUN_FINISHED"}\n\n');
    expect(sentBody()).toEqual({
      threadId: 't',
      runId: 'r',
      messages: [{ id: 'm', role: 'user', content: 'Now' }],
      forwardedProps: { outsideShown: false, filesOutside: { message: true, chat: false } },
    });
  });

  it('gives the page the service’s own code', async () => {
    proxyRawRequest.mockResolvedValue(answer({ code: 'ACCOUNT_CHANGED' }, { status: 403 }));
    const response = await get('/approvals');
    expect(response.status).toBe(403);
    expect(response.headers.get('mos-account-changed')).toBe('1');
    expect(await response.json()).toMatchObject({ code: 'ACCOUNT_CHANGED' });

    proxyRawRequest.mockResolvedValue(answer({ code: 'FORBIDDEN' }, { status: 403 }));
    expect((await get('/approvals')).headers.has('mos-account-changed')).toBe(false);
  });

  it('downloads the brief as Markdown', async () => {
    proxyRawRequest.mockResolvedValue(new Response('# Book', { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } }));
    const response = await get('/brand-book/brief?approvedId=book-1');
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="brand-book.md"');
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(await response.text()).toBe('# Book');
  });

  it('relays a logo’s bytes with the service’s own headers', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 0, 255]);
    proxyRawRequest.mockResolvedValue(
      new Response(bytes, { headers: { 'Content-Type': 'image/png', 'Content-Disposition': 'inline', 'Content-Security-Policy': "default-src 'none'" } })
    );
    const response = await post('/brand-book/logo', { approvedId: approvalId, url: 'https://brand.example/a.png', extra: 1 });
    expect(sentBody()).toEqual({ approvedId: approvalId, url: 'https://brand.example/a.png' });
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('content-disposition')).toBe('inline');
    expect(response.headers.get('content-security-policy')).toBe("default-src 'none'");
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
  });

  it('forwards create requestId for idempotent retries, rejects unknown create fields, and rejects requestId on update-item', async () => {
    const requestId = '550e8400-e29b-41d4-a716-446655440000';
    const siteId = '32f14d21-c024-4668-b1c4-7bc1197be580';
    proxyRawRequest.mockResolvedValue(answer({ item: { id: 101, type: 'page', status: 'draft', title: 'Draft Page' } }, { status: 201 }));

    const createPayload = { requestId, type: 'page', title: 'Draft Page', content: '<p>Hello</p>', status: 'draft' };
    const first = await post(`/site-drafts/sites/${siteId}/create`, createPayload);
    expect(first.status).toBe(201);
    expect(sentBody()).toEqual(createPayload);

    // Retry with identical requestId forwards cleanly through the proxy
    proxyRawRequest.mockClear();
    proxyRawRequest.mockResolvedValue(answer({ item: { id: 101, type: 'page', status: 'draft', title: 'Draft Page' } }, { status: 200 }));
    const retry = await post(`/site-drafts/sites/${siteId}/create`, createPayload);
    expect(retry.status).toBe(200);
    expect(sentBody()).toEqual(createPayload);

    // Unknown field on create is rejected before hitting the gateway
    proxyRawRequest.mockClear();
    const unknownField = await post(`/site-drafts/sites/${siteId}/create`, { ...createPayload, extraField: 'nope' });
    expect(unknownField.status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();

    // requestId is allowed ONLY on create, not on update-item
    proxyRawRequest.mockClear();
    const updateWithReqId = await post(`/site-drafts/sites/${siteId}/update-item`, {
      requestId,
      type: 'page',
      id: 101,
      title: 'Updated',
      expectedVersion: 'a'.repeat(32),
    });
    expect(updateWithReqId.status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it('allows up to 256 characters strictly for preview path while keeping 200-char cap on all other websiteRead params', async () => {
    const siteId = '32f14d21-c024-4668-b1c4-7bc1197be580';
    const makePath = (len: number) => '/' + 'a'.repeat(len - 1);

    // Preview path accepts 200, 201, and 256
    for (const len of [200, 201, 256]) {
      proxyRawRequest.mockClear();
      const res = await get(`/site-checks/sites/${siteId}/preview?path=${encodeURIComponent(makePath(len))}`);
      expect(res.status).toBe(200);
      expect(proxyRawRequest).toHaveBeenCalledTimes(1);
    }

    // Preview path rejects 257
    proxyRawRequest.mockClear();
    const overPath = await get(`/site-checks/sites/${siteId}/preview?path=${encodeURIComponent(makePath(257))}`);
    expect(overPath.status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();

    // Non-path preview query param (`source`) stays capped at 200 (200 ok, 201 rejected)
    proxyRawRequest.mockClear();
    expect((await get(`/site-checks/sites/${siteId}/preview?source=${'s'.repeat(200)}`)).status).toBe(200);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
    proxyRawRequest.mockClear();
    expect((await get(`/site-checks/sites/${siteId}/preview?source=${'s'.repeat(201)}`)).status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();

    // Other websiteRead routes (`items` `search`) stay capped at 200 (200 ok, 201 rejected)
    proxyRawRequest.mockClear();
    expect((await get(`/site-drafts/sites/${siteId}/items?type=page&search=${'q'.repeat(200)}`)).status).toBe(200);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
    proxyRawRequest.mockClear();
    expect((await get(`/site-drafts/sites/${siteId}/items?type=page&search=${'q'.repeat(201)}`)).status).toBe(400);
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });
});
