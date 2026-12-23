// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mirrors meeting.service.spec.ts / session-store.service.spec.ts: the `@lfx-one/shared/*` alias
// isn't wired into this app's vitest config, so runtime collaborators need mocking. Only
// `AccessCheckAccessType`/`AccessCheckRequest`/etc. are imported from shared interfaces — all
// type-only, so no mock is needed for that subpath (esbuild elides type-only imports).
//
// `loggerError` is hoisted (not left as an inline `vi.fn()` in the `vi.mock` factory below) so it
// can be reset per test — Vitest/Jest treat two `Error` instances as equal when their message
// matches, so an unreset mock lets an unrelated earlier test's `logger.error(..., new Error('boom'))`
// call silently satisfy a later `toHaveBeenCalledWith(..., new Error('boom'), ...)` assertion even
// if the code path under test never ran.
const { proxyRequest, loggerError, loggerWarning } = vi.hoisted(() => ({ proxyRequest: vi.fn(), loggerError: vi.fn(), loggerWarning: vi.fn() }));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: loggerError,
    warning: loggerWarning,
    debug: vi.fn(),
    info: vi.fn(),
    sanitize: (v: unknown) => v,
  },
}));
// ACCESS_CHECK_BATCH_SIZE is imported at runtime by access-check.service.ts — the alias isn't
// wired into this app's vitest config, so it must be stubbed (same pattern as project.service.spec.ts).
vi.mock('@lfx-one/shared/constants', () => ({ ACCESS_CHECK_BATCH_SIZE: 100 }));

import type { Request } from 'express';

import { AccessCheckService } from './access-check.service';

const req = {} as unknown as Request;

describe('AccessCheckService.checkAccess', () => {
  let service: AccessCheckService;

  beforeEach(() => {
    proxyRequest.mockReset();
    loggerError.mockReset();
    loggerWarning.mockReset();
    service = new AccessCheckService();
  });

  it('matches results back to requests by tuple content, not array position', async () => {
    // Upstream reorders relative to the request order it was sent in.
    proxyRequest.mockResolvedValueOnce({
      results: ['project:b#writer@user:alice\ttrue', 'project:a#writer@user:alice\tfalse'],
    });

    const result = await service.checkAccess(req, [
      { resource: 'project', id: 'a', access: 'writer' },
      { resource: 'project', id: 'b', access: 'writer' },
    ]);

    expect(result.get('a#writer')).toBe(false);
    expect(result.get('b#writer')).toBe(true);
  });

  it('deduplicates identical tuples without misattributing them to different resources', async () => {
    // Two distinct resource ids requesting the exact same relation happen to produce the same
    // tuple string only when ids match — this checks the id is part of the matched key, not just
    // resource+access.
    proxyRequest.mockResolvedValueOnce({
      results: ['committee:x#writer@user:alice\ttrue', 'committee:y#writer@user:alice\tfalse'],
    });

    const result = await service.checkAccess(req, [
      { resource: 'committee', id: 'x', access: 'writer' },
      { resource: 'committee', id: 'y', access: 'writer' },
    ]);

    expect(result.get('x#writer')).toBe(true);
    expect(result.get('y#writer')).toBe(false);
  });

  it('does not let a duplicated request tuple misalign a later distinct resource', async () => {
    // 'a' is requested twice; upstream dedupes the repeated tuple server-side, returning only 2
    // result lines for 3 requests. The old index-based implementation would misalign
    // resources[1] (the duplicate 'a') against results[1] (actually resource 'b''s line),
    // corrupting 'a' and losing 'b' entirely.
    proxyRequest.mockResolvedValueOnce({
      results: ['project:a#writer@user:alice\ttrue', 'project:b#writer@user:alice\tfalse'],
    });

    const result = await service.checkAccess(req, [
      { resource: 'project', id: 'a', access: 'writer' },
      { resource: 'project', id: 'a', access: 'writer' },
      { resource: 'project', id: 'b', access: 'writer' },
    ]);

    expect(result.get('a#writer')).toBe(true);
    expect(result.get('b#writer')).toBe(false);
  });

  it('fails closed when the upstream response omits a tuple entirely', async () => {
    // Only one of two requested tuples came back — e.g. a partial/short response.
    proxyRequest.mockResolvedValueOnce({
      results: ['project:a#writer@user:alice\ttrue'],
    });

    const result = await service.checkAccess(req, [
      { resource: 'project', id: 'a', access: 'writer' },
      { resource: 'project', id: 'b', access: 'writer' },
    ]);

    expect(result.get('a#writer')).toBe(true);
    expect(result.get('b#writer')).toBe(false);
  });

  it('returns an empty map without calling upstream for an empty input', async () => {
    const result = await service.checkAccess(req, []);

    expect(result.size).toBe(0);
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('falls back to all-false on upstream error', async () => {
    proxyRequest.mockRejectedValueOnce(new Error('boom'));

    const result = await service.checkAccess(req, [{ resource: 'project', id: 'a', access: 'writer' }]);

    expect(result.get('a#writer')).toBe(false);
  });

  it('threads options.bearerToken into the proxy call, distinct from req.bearerToken', async () => {
    const reqWithToken = { bearerToken: 'req-token' } as unknown as Request;
    proxyRequest.mockResolvedValueOnce({ results: ['project:a#writer@user:alice\ttrue'] });

    await service.checkAccess(reqWithToken, [{ resource: 'project', id: 'a', access: 'writer' }], { bearerToken: 'override-token' });

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    // proxyRequest signature: (req, service, path, method, query, data, customHeaders, options)
    const options = proxyRequest.mock.calls[0][7];
    expect(options).toEqual({ bearerToken: 'override-token' });
  });
});

describe('AccessCheckService.checkAccessStrict / checkSingleAccessStrict', () => {
  let service: AccessCheckService;

  beforeEach(() => {
    proxyRequest.mockReset();
    loggerError.mockReset();
    loggerWarning.mockReset();
    service = new AccessCheckService();
  });

  it('resolves the same as checkAccess on success', async () => {
    proxyRequest.mockResolvedValueOnce({ results: ['committee:x#viewer@user:alice\ttrue'] });

    const result = await service.checkSingleAccessStrict(req, { resource: 'committee', id: 'x', access: 'viewer' });

    expect(result).toBe(true);
  });

  it('propagates the upstream error instead of degrading to false, and still logs it', async () => {
    const upstreamError = new Error('strict-path-upstream-failure');
    proxyRequest.mockRejectedValueOnce(upstreamError);

    await expect(service.checkSingleAccessStrict(req, { resource: 'committee', id: 'x', access: 'viewer' })).rejects.toThrow('strict-path-upstream-failure');
    // checkAccess degrades and never throws, so its failure path always has a terminal log; a
    // rethrow path needs its own logger.error call or a failed strict check leaves a
    // started-but-never-finished operation with no error record. Asserts exactly one call (not
    // just "called with") since `loggerError` is reset per test in beforeEach.
    expect(loggerError).toHaveBeenCalledTimes(1);
    expect(loggerError).toHaveBeenCalledWith(req, expect.any(String), expect.any(Number), upstreamError, expect.objectContaining({ request_count: 1 }));
  });

  it('rejects when the upstream response omits the requested tuple, instead of reading the gap as denied', async () => {
    // Strict callers turn `false` into a 403 — so a tuple upstream never answered must not
    // become one. `checkAccess` keeps its fail-closed `false` for the same input (see above).
    proxyRequest.mockResolvedValueOnce({ results: ['committee:other#viewer@user:alice\ttrue'] });

    await expect(service.checkSingleAccessStrict(req, { resource: 'committee', id: 'x', access: 'viewer' })).rejects.toThrow('committee:x#viewer');
    expect(loggerError).toHaveBeenCalledTimes(1);
  });

  it('rejects when the upstream status is neither true nor false, instead of reading it as denied', async () => {
    proxyRequest.mockResolvedValueOnce({ results: ['committee:x#viewer@user:alice\tgarbage'] });

    await expect(service.checkSingleAccessStrict(req, { resource: 'committee', id: 'x', access: 'viewer' })).rejects.toThrow('committee:x#viewer');
  });

  it('keeps the lenient false for a malformed status outside strict mode', async () => {
    proxyRequest.mockResolvedValueOnce({ results: ['committee:x#viewer@user:alice\tgarbage'] });

    await expect(service.checkSingleAccess(req, { resource: 'committee', id: 'x', access: 'viewer' })).resolves.toBe(false);
  });

  it('returns an empty map without calling upstream for an empty input', async () => {
    const result = await service.checkAccessStrict(req, []);

    expect(result.size).toBe(0);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('AccessCheckService — batching', () => {
  let service: AccessCheckService;

  // Build N access-check requests for distinct project IDs.
  function makeResources(count: number): { resource: 'project'; id: string; access: 'writer' }[] {
    return Array.from({ length: count }, (_, i) => ({ resource: 'project' as const, id: `proj-${i}`, access: 'writer' as const }));
  }

  // Build a mock upstream response granting access to each of the given requests.
  function mockResponse(resources: { resource: string; id: string; access: string }[], granted = true): { results: string[] } {
    return { results: resources.map((r) => `${r.resource}:${r.id}#${r.access}@user:alice\t${granted}`) };
  }

  beforeEach(() => {
    proxyRequest.mockReset();
    loggerError.mockReset();
    loggerWarning.mockReset();
    service = new AccessCheckService();
  });

  it('issues exactly one POST when the resource count is at the batch size limit (100)', async () => {
    const resources = makeResources(100);
    proxyRequest.mockResolvedValueOnce(mockResponse(resources, true));

    const result = await service.checkAccess(req, resources);

    expect(proxyRequest).toHaveBeenCalledTimes(1);
    expect(result.get('proj-0#writer')).toBe(true);
    expect(result.get('proj-99#writer')).toBe(true);
    // Single-batch path should emit no warnings — all resources resolved in one POST.
    expect(loggerWarning).not.toHaveBeenCalled();
  });

  it('fans out to two POSTs when the resource count exceeds the batch size (101 resources → chunks of 100 and 1)', async () => {
    const resources = makeResources(101);
    // First chunk: resources 0–99, second chunk: resource 100.
    proxyRequest.mockResolvedValueOnce(mockResponse(resources.slice(0, 100), true));
    proxyRequest.mockResolvedValueOnce(mockResponse(resources.slice(100), false));

    const result = await service.checkAccess(req, resources);

    expect(proxyRequest).toHaveBeenCalledTimes(2);
    // Results from both chunks are merged into one map.
    expect(result.get('proj-0#writer')).toBe(true);
    expect(result.get('proj-99#writer')).toBe(true);
    expect(result.get('proj-100#writer')).toBe(false);
  });

  it('throws from checkAccessStrict when a chunk in the multi-batch path rejects', async () => {
    // The strict contract holds regardless of batch count: any chunk failure causes a throw
    // after all chunks settle and per-chunk WARNs are logged.
    const resources = makeResources(101);
    const chunkError = new Error('chunk-failure');
    // First chunk (0-based index 0, resources 0–99) succeeds;
    // second chunk (0-based index 1, resource 100) fails.
    proxyRequest.mockResolvedValueOnce(mockResponse(resources.slice(0, 100), true));
    proxyRequest.mockRejectedValueOnce(chunkError);

    await expect(service.checkAccessStrict(req, resources)).rejects.toThrow('chunk-failure');
    // Per-chunk and terminal partial-result WARNs are still emitted before the throw so the
    // terminal warning always appears in logs even on the strict path.
    expect(loggerWarning).toHaveBeenCalledTimes(2);
    expect(loggerWarning).toHaveBeenCalledWith(
      req,
      expect.any(String),
      expect.stringContaining('chunk 1 failed'),
      expect.objectContaining({ chunk_index: 1, chunk_count: 2, err: chunkError })
    );
    expect(loggerWarning).toHaveBeenCalledWith(
      req,
      expect.any(String),
      expect.stringContaining('partial'),
      expect.objectContaining({ failed_chunks: 1, batch_count: 2, duration_ms: expect.any(Number) })
    );
    // checkAccessStrict's catch block logs at ERROR before rethrowing — exactly one call.
    expect(loggerError).toHaveBeenCalledTimes(1);
    expect(loggerError).toHaveBeenCalledWith(req, expect.any(String), expect.any(Number), chunkError, expect.objectContaining({ request_count: 101 }));
  });

  it('fails the rejected chunk closed but preserves results from fulfilled chunks', async () => {
    const resources = makeResources(101);
    const chunkError = new Error('chunk-failure');
    // First chunk (0-based index 0, resources 0–99) succeeds;
    // second chunk (0-based index 1, resource 100) fails.
    proxyRequest.mockResolvedValueOnce(mockResponse(resources.slice(0, 100), true));
    proxyRequest.mockRejectedValueOnce(chunkError);

    const result = await service.checkAccess(req, resources);

    // Fulfilled chunk results are present.
    expect(result.get('proj-0#writer')).toBe(true);
    expect(result.get('proj-99#writer')).toBe(true);
    // The failed chunk's key is intentionally not written to the map (not set to false) —
    // callers using `get(...) ?? false` or `get(...) || false` both default correctly.
    expect(result.has('proj-100#writer')).toBe(false);
    expect(result.get('proj-100#writer')).toBeUndefined();
    // Two warnings: one per-chunk warning and one terminal partial-result warning.
    expect(loggerWarning).toHaveBeenCalledTimes(2);
    // Per-chunk warning preserves the rejection value as `err` for full Pino serialization.
    expect(loggerWarning).toHaveBeenCalledWith(
      req,
      expect.any(String),
      expect.stringContaining('chunk 1 failed'),
      expect.objectContaining({ chunk_index: 1, chunk_count: 2, err: chunkError })
    );
    // Terminal warning signals partial results so monitoring alerts on "success" do not fire.
    // Also asserts duration_ms is present — logger.warning has no startTime param so it is
    // injected manually; this assertion catches a future accidental removal.
    expect(loggerWarning).toHaveBeenCalledWith(
      req,
      expect.any(String),
      expect.stringContaining('partial'),
      expect.objectContaining({ failed_chunks: 1, batch_count: 2, duration_ms: expect.any(Number) })
    );
  });
});

// The frontend's edit affordances read `project.writer`, so the relation checked (`writer_guard`,
// which admits per-project global-team grants) must not leak into the field name.
describe('AccessCheckService.addProjectWriterToResources / addProjectWriterToResource', () => {
  let service: AccessCheckService;

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AccessCheckService();
  });

  it('checks `writer_guard` and writes the result to `writer`', async () => {
    proxyRequest.mockResolvedValueOnce({
      results: ['project:a#writer_guard@user:alice\ttrue', 'project:b#writer_guard@user:alice\tfalse'],
    });

    const result = await service.addProjectWriterToResources(req, [{ uid: 'a' }, { uid: 'b' }]);

    expect(proxyRequest.mock.calls[0][5]).toEqual({ requests: ['project:a#writer_guard', 'project:b#writer_guard'] });
    expect(result).toEqual([
      { uid: 'a', writer: true },
      { uid: 'b', writer: false },
    ]);
    expect(result[0]).not.toHaveProperty('writer_guard');
  });

  it('decorates a single project the same way', async () => {
    proxyRequest.mockResolvedValueOnce({ results: ['project:a#writer_guard@user:alice\ttrue'] });

    await expect(service.addProjectWriterToResource(req, { uid: 'a', slug: 'a' })).resolves.toEqual({ uid: 'a', slug: 'a', writer: true });
  });

  it('keys a project that carries `id` instead of `uid`, as addAccessToResources does', async () => {
    proxyRequest.mockResolvedValueOnce({ results: ['project:c#writer_guard@user:alice\ttrue'] });

    const result = await service.addProjectWriterToResources(req, [{ id: 'c' }]);

    expect(proxyRequest.mock.calls[0][5]).toEqual({ requests: ['project:c#writer_guard'] });
    expect(result).toEqual([{ id: 'c', writer: true }]);
  });

  it('keys a single project that carries `id` instead of `uid`', async () => {
    proxyRequest.mockResolvedValueOnce({ results: ['project:c#writer_guard@user:alice\ttrue'] });

    const result = await service.addProjectWriterToResource(req, { id: 'c' });

    expect(proxyRequest.mock.calls[0][5]).toEqual({ requests: ['project:c#writer_guard'] });
    expect(result).toEqual({ id: 'c', writer: true });
  });

  it('returns an empty list without an upstream call', async () => {
    await expect(service.addProjectWriterToResources(req, [])).resolves.toEqual([]);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});

describe('AccessCheckService.addPastMeetingSummaryAccessToResources', () => {
  let service: AccessCheckService;

  // Answers each of the two parallel checks by the relation it asks for, so the test does not depend on call order.
  // `grants` maps a relation to the past meeting ids that hold it; a relation set to `'error'` fails its upstream call.
  const answerChecks = (grants: { organizer: string[] | 'error'; summary_approver: string[] | 'error' }): void => {
    proxyRequest.mockImplementation(async (_req: unknown, _svc: string, _path: string, _method: string, _query: unknown, body: { requests: string[] }) => {
      const relation = body.requests[0].split('#')[1] as 'organizer' | 'summary_approver';
      const granted = grants[relation];
      if (granted === 'error') throw new Error(`${relation} check failed`);
      return { results: body.requests.map((request) => `${request}@user:alice\t${granted.includes(request.split('#')[0].split(':')[1])}`) };
    });
  };

  beforeEach(() => {
    proxyRequest.mockReset();
    service = new AccessCheckService();
  });

  it('checks organizer and summary_approver on v1_past_meeting in separate calls', async () => {
    answerChecks({ organizer: [], summary_approver: [] });

    await service.addPastMeetingSummaryAccessToResources(req, [{ id: 'pm1' }]);

    const asked = proxyRequest.mock.calls.map((call) => (call[5] as { requests: string[] }).requests);
    expect(asked).toHaveLength(2);
    expect(asked).toContainEqual(['v1_past_meeting:pm1#organizer']);
    expect(asked).toContainEqual(['v1_past_meeting:pm1#summary_approver']);
  });

  it('lets a host review the summary without making them an organizer', async () => {
    answerChecks({ organizer: [], summary_approver: ['pm1'] });

    const [result] = await service.addPastMeetingSummaryAccessToResources(req, [{ id: 'pm1' }]);

    expect(result).toEqual({ id: 'pm1', organizer: false, can_review_summary: true });
  });

  it('lets an organizer review the summary even if the summary_approver check says no', async () => {
    answerChecks({ organizer: ['pm1'], summary_approver: [] });

    const [result] = await service.addPastMeetingSummaryAccessToResources(req, [{ id: 'pm1' }]);

    expect(result).toEqual({ id: 'pm1', organizer: true, can_review_summary: true });
  });

  it('keeps organizer when the summary_approver check fails, e.g. before that relation is deployed', async () => {
    answerChecks({ organizer: ['pm1'], summary_approver: 'error' });

    const [result] = await service.addPastMeetingSummaryAccessToResources(req, [{ id: 'pm1' }]);

    expect(result).toEqual({ id: 'pm1', organizer: true, can_review_summary: true });
  });

  it('denies both for a viewer with neither, and tells rows apart', async () => {
    answerChecks({ organizer: [], summary_approver: ['pm2'] });

    const result = await service.addPastMeetingSummaryAccessToResources(req, [{ id: 'pm1' }, { uid: 'pm2' }]);

    expect(result).toEqual([
      { id: 'pm1', organizer: false, can_review_summary: false },
      { uid: 'pm2', organizer: false, can_review_summary: true },
    ]);
  });

  it('returns an empty list without an upstream call', async () => {
    await expect(service.addPastMeetingSummaryAccessToResources(req, [])).resolves.toEqual([]);
    expect(proxyRequest).not.toHaveBeenCalled();
  });
});
