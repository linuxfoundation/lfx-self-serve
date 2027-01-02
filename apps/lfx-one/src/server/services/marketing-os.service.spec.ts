// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { MARKETING_OS_MAX_AUDIT_EXPORT_BYTES } from '@lfx-one/shared/constants';
import type { RawProxyRequestOptions } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({ logger: { debug: vi.fn(), info: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

import { MicroserviceError } from '../errors';
import { logger } from './logger.service';
import { MarketingOsService } from './marketing-os.service';
import type { MicroserviceProxyService } from './microservice-proxy.service';

const uid = '11111111-2222-4333-8444-555555555555';
const base = `/projects/${uid}/marketing-os`;

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) } });

const fileHeaders = { 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-origin' };

describe('MarketingOsService', () => {
  const proxyRawRequest = vi.fn<(req: Request, service: string, path: string, options: RawProxyRequestOptions) => Promise<Response>>();
  let service: MarketingOsService;

  const request = (account?: string) =>
    ({ bearerToken: 'user-token', get: (name: string) => (name === 'MOS-Account' ? account : undefined) }) as unknown as Request;
  const sent = () => {
    const [, target, path, options] = proxyRawRequest.mock.calls[0];
    return { target, path, options };
  };
  const sentJson = (): unknown => {
    const { body } = sent().options;
    if (typeof body !== 'string') throw new Error('Expected a JSON request body');
    return JSON.parse(body);
  };

  beforeEach(() => {
    proxyRawRequest.mockReset().mockImplementation(async () => json({ ok: true }));
    service = new MarketingOsService({ proxyRawRequest } as unknown as MicroserviceProxyService);
  });

  it('reads the session and returns the account the service gave', async () => {
    proxyRawRequest.mockResolvedValue(json({ role: 'viewer' }, { headers: { 'MOS-Account': 'grant-1' } }));
    expect(await service.getSession(request(), uid)).toEqual({ status: 200, data: { role: 'viewer' }, account: 'grant-1' });
    expect(sent()).toMatchObject({ target: 'LFX_V2_MARKETING_OS_SERVICE', path: `${base}/session`, options: { method: 'GET' } });
    expect(sent().options.headers).toEqual({ Accept: 'application/json' });
  });

  it('sends the account back, and drops one that could not be a header value it issued', async () => {
    await service.getChatInfo(request('grant-1'), uid);
    expect(sent().options.headers).toMatchObject({ 'MOS-Account': 'grant-1' });
    proxyRawRequest.mockClear();
    await service.getChatInfo(request('two words'), uid);
    expect(sent().options.headers).not.toHaveProperty('MOS-Account');
  });

  it.each([
    ['chat info', () => service.getChatInfo(request('g'), uid), 'GET', '/api/chat/info'],
    ['conversations', () => service.getConversations(request('g'), uid, 'cmo', undefined), 'GET', '/api/conversations'],
    ['a new thread', () => service.createThread(request('g'), uid), 'POST', '/api/conversation-threads'],
    ['messages', () => service.getMessages(request('g'), uid, 't1', 'cmo'), 'GET', '/api/chat/threads/t1/messages'],
    ['stop', () => service.stopRun(request('g'), uid, 'cmo', 't1', 'r1'), 'POST', '/api/chat/agent/cmo/stop/t1'],
    ['approvals', () => service.getApprovals(request('g'), uid, undefined), 'GET', '/api/approvals'],
    ['one approval', () => service.getApproval(request('g'), uid, 'a1'), 'GET', '/api/approvals/a1'],
    ['a live value', () => service.getApprovalLive(request('g'), uid, 'a1'), 'GET', '/api/approvals/a1/live'],
    ['a decision', () => service.decideApproval(request('g'), uid, 'a1', { decision: 'decline', digest: 'd' }), 'POST', '/api/approvals/a1/decision'],
    ['the Brand Book', () => service.getBrandBook(request('g'), uid), 'GET', '/api/brand-book'],
    ['a draft submit', () => service.brandBookAction(request('g'), uid, 'draft/submit', {}), 'POST', '/api/brand-book/draft/submit'],
  ])('calls the service’s address for %s', async (_name, call, method, path) => {
    await call();
    expect(sent().path).toBe(base + path);
    expect(sent().options.method).toBe(method);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
  });

  it('names the Brand Book version it can draw', async () => {
    await service.getBrandBook(request('g'), uid);
    expect(sent().options.headers).toMatchObject({ 'MOS-Brand-Schema': '7' });
  });

  it('gives writes 150 seconds and reads 30', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await service.brandBookAction(request('g'), uid, 'generate', {});
    await service.decideApproval(request('g'), uid, 'a1', { decision: 'approve', digest: 'd' });
    await service.getApprovals(request('g'), uid, undefined);
    expect(timeout.mock.calls.map(([ms]) => ms)).toEqual([150_000, 150_000, 30_000]);
    timeout.mockRestore();
  });

  it('rejects a model settings write with no grant before forwarding its body', async () => {
    await expect(service.testModelSettings(request(), uid, { provider: 'ollama', model: 'qwen', keyReference: null })).rejects.toMatchObject({
      statusCode: 403,
      code: 'ACCOUNT_CHANGED',
    });
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });

  it.each(['transport', 'malformed', 'refusal', 'wrong saved model'])('keeps submitted keys out of logs and responses on %s', async (failure) => {
    const apiKey = 'SYNTHETIC_TEST_KEY_ONLY';
    const choice = { provider: 'openrouter' as const, keyReference: 'OPENROUTER_API_KEY', model: 'google/example' };
    if (failure === 'transport') proxyRawRequest.mockRejectedValue(Object.assign(new Error(apiKey), { statusCode: 503 }));
    if (failure === 'malformed') proxyRawRequest.mockResolvedValue(new Response(apiKey, { headers: { 'Content-Type': 'application/json' } }));
    if (failure === 'refusal') proxyRawRequest.mockResolvedValue(json({ code: apiKey, message: apiKey }, { status: 422 }));
    if (failure === 'wrong saved model') {
      proxyRawRequest.mockResolvedValue(json({ saved: { ...choice, model: apiKey, revision: 1, createdAt: new Date().toISOString() } }));
    }
    const error = await service.saveModelSettings(request('g'), uid, { choice, apiKey, revision: 0 }).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MicroserviceError);
    expect(JSON.stringify((error as MicroserviceError).getLogContext())).not.toContain(apiKey);
    expect(JSON.stringify((error as MicroserviceError).toResponse())).not.toContain(apiKey);
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
  });

  it('keeps the service’s code and words for the page, and its words out of the logged message', async () => {
    proxyRawRequest.mockResolvedValue(json({ code: 'SOMETHING_NEW', message: 'Private detail' }, { status: 409 }));
    const error = await service.getBrandBook(request('g'), uid).catch((reason: unknown) => reason as MicroserviceError);
    expect(error).toBeInstanceOf(MicroserviceError);
    expect((error as MicroserviceError).toResponse()).toMatchObject({ code: 'SOMETHING_NEW', error: 'Private detail' });
    expect((error as MicroserviceError).message).not.toContain('Private detail');
    expect(JSON.stringify((error as MicroserviceError).getLogContext())).not.toContain('Private detail');
  });

  it.each([
    ['an HTML error page', new Response('<html>', { status: 502 }), 502, 'BAD_GATEWAY'],
    ['a code that is not one', json({ code: 'not a code', error: 'No' }, { status: 403 }), 403, 'FORBIDDEN'],
    ['an endless error body', new Response('x'.repeat(100_000), { status: 503 }), 503, 'SERVICE_UNAVAILABLE'],
    ['a success that is not JSON', new Response('<html>', { headers: { 'Content-Type': 'text/html' } }), 502, 'BAD_GATEWAY'],
  ])('maps %s', async (_name, response, statusCode, code) => {
    proxyRawRequest.mockResolvedValue(response);
    await expect(service.getApprovals(request('g'), uid, undefined)).rejects.toMatchObject({ statusCode, code });
  });

  it.each([
    [new DOMException('late', 'TimeoutError'), 504, 'UPSTREAM_TIMEOUT'],
    [new TypeError('fetch failed'), 503, 'SERVICE_UNAVAILABLE'],
  ])('maps a transport failure, without trying again', async (failure, statusCode, code) => {
    proxyRawRequest.mockRejectedValue(failure);
    await expect(service.brandBookAction(request('g'), uid, 'approve', {})).rejects.toMatchObject({ statusCode, code, transportFailure: true });
    expect(proxyRawRequest).toHaveBeenCalledTimes(1);
  });

  it('opens a run once with the caller’s signal', async () => {
    const stream = new Response('data: 1\n\n', { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
    proxyRawRequest.mockResolvedValue(stream);
    const { signal } = new AbortController();
    const body = { threadId: 't', runId: 'r', messages: [], forwardedProps: { outsideShown: false, filesOutside: { message: false, chat: false } } };
    expect(await service.openRun(request('g'), uid, 'cmo', body, signal)).toBe(stream);
    expect(sent()).toMatchObject({ path: `${base}/api/chat/agent/cmo/run`, options: { method: 'POST', signal } });
    expect(sent().options.headers).toMatchObject({ Accept: 'text/event-stream', 'MOS-Account': 'g' });
    expect(sentJson()).toEqual(body);
  });

  it('refuses a run that did not answer with a stream', async () => {
    await expect(service.openConnect(request('g'), uid, 'cmo', 't', new AbortController().signal)).rejects.toMatchObject({ statusCode: 502 });
  });

  it('asks for the approved book’s Markdown with a POST', async () => {
    proxyRawRequest.mockResolvedValue(
      new Response('# Book', {
        headers: { ...fileHeaders, 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="b.md"' },
      })
    );
    expect(await service.getBrief(request('g'), uid, 'book-1')).toEqual({
      markdown: '# Book',
      contentDisposition: 'attachment; filename="b.md"',
      contentSecurityPolicy: fileHeaders['Content-Security-Policy'],
      crossOriginResourcePolicy: 'same-origin',
    });
    expect(sent()).toMatchObject({ path: `${base}/api/brand-book/brief`, options: { method: 'POST' } });
    expect(sentJson()).toEqual({ kind: 'approved', approvedId: 'book-1' });
  });

  it('asks for a logo as an image of the approved book', async () => {
    proxyRawRequest.mockResolvedValue(new Response('png', { headers: { ...fileHeaders, 'Content-Type': 'image/png', 'Content-Disposition': 'inline' } }));
    const logo = await service.getLogo(request('g'), uid, { approvedId: 'book-1', url: 'https://brand.example/a.png' });
    expect(logo).toMatchObject({ contentType: 'image/png', contentDisposition: 'inline', crossOriginResourcePolicy: 'same-origin' });
    expect(Buffer.from(logo.bytes).toString()).toBe('png');
    expect(sent()).toMatchObject({
      path: `${base}/api/brand-book/logo`,
      options: { method: 'POST', headers: { 'MOS-Brand-Schema': '7', 'MOS-Account': 'g' } },
    });
    expect(sentJson()).toEqual({ approvedId: 'book-1', url: 'https://brand.example/a.png' });
  });

  it.each([
    ['an SVG, which can hold script', new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } })],
    ['more than a logo may weigh', new Response(new Uint8Array(1024 * 1024 + 1), { headers: { 'Content-Type': 'image/png' } })],
  ])('passes on no logo that is %s', async (_name, response) => {
    proxyRawRequest.mockResolvedValue(response);
    await expect(service.getLogo(request('g'), uid, { approvedId: 'b', url: 'https://brand.example/a' })).rejects.toMatchObject({ statusCode: 502 });
  });

  it.each(['refusal', 'unexpected', 'transport'])('keeps the person identifier out of debug metadata and %s errors', async (failure) => {
    const path = '/api/admin/org/people/test%40example.test/assignments';
    // The base branch uses [person] and earlier logger versions use [redacted].
    const safePath = expect.stringMatching(/^\/api\/admin\/org\/people\/\[(?:person|redacted)\]\/assignments$/);
    if (failure === 'refusal') proxyRawRequest.mockResolvedValue(json({}, { status: 403 }));
    if (failure === 'unexpected') proxyRawRequest.mockResolvedValue(new Response('unexpected'));
    if (failure === 'transport') proxyRawRequest.mockRejectedValue(new Error(path));
    await expect(service.adminJson(request('grant'), uid, path, 'PUT')).rejects.toMatchObject({ path: safePath, originalError: undefined });
    expect(sent().path).toBe(base + path);
    expect(logger.debug).toHaveBeenLastCalledWith(expect.anything(), 'marketing_os_request', expect.any(String), {
      method: 'PUT',
      path: safePath,
      has_account: true,
    });
  });

  it('passes a compute usage CSV on, and refuses any other answer', async () => {
    const range = { from: '2026-12-01', to: '2026-12-30' };
    const answer = (body: string, type: string) => new Response(body, { headers: { 'Content-Type': type, ...fileHeaders } });
    proxyRawRequest.mockResolvedValueOnce(answer('day_utc,person\n', 'text/csv; charset=utf-8'));
    expect(await service.exportComputeCsv(request('g'), uid, range)).toMatchObject({ csv: 'day_utc,person\n' });
    expect(sent()).toMatchObject({ path: `${base}/api/admin/computer-usage/export`, options: { method: 'GET', search: range } });
    proxyRawRequest.mockResolvedValueOnce(answer('<p>Sign in', 'text/html'));
    await expect(service.exportComputeCsv(request('g'), uid, range)).rejects.toBeInstanceOf(MicroserviceError);
    proxyRawRequest.mockResolvedValueOnce(answer('x'.repeat(MARKETING_OS_MAX_AUDIT_EXPORT_BYTES + 1), 'text/csv'));
    await expect(service.exportComputeCsv(request('g'), uid, range)).rejects.toBeInstanceOf(MicroserviceError);
  });

  it('refuses admin control calls without a MOS-Account header with 403 ACCOUNT_CHANGED', async () => {
    await expect(service.adminJson(request(), uid, '/api/admin/controls/credentials', 'GET')).rejects.toMatchObject({
      statusCode: 403,
      code: 'ACCOUNT_CHANGED',
    });
    expect(proxyRawRequest).not.toHaveBeenCalled();
  });
});
