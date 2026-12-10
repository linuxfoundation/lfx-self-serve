// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
// The `@lfx-one/shared/*` barrels pull in Angular-tainted modules under this vitest config, so the two this service uses come from their
// real leaf files (both import only types of their own).
vi.mock('@lfx-one/shared/constants', async () => {
  const api = await import('../../../../../packages/shared/src/constants/api.constants');
  return { CHANGELOG_CONFIG: api.CHANGELOG_CONFIG };
});
vi.mock('@lfx-one/shared/utils', async () => import('../../../../../packages/shared/src/utils/changelog.utils'));
vi.mock('../utils/auth-helper', () => ({ getEffectiveUsername: vi.fn(() => 'viewer') }));

import { CHANGELOG_CONFIG } from '../../../../../packages/shared/src/constants/api.constants';
import { MicroserviceError } from '../errors';
import { logger } from './logger.service';

const req = {} as Request;
const entry = {
  id: 'e1',
  slug: 'e1',
  title: 'Meetings & Votes',
  description: '## New Features\n- **Votes** — tabs.\n\n## Bug Fixes\n- fixed',
  version: '1.0.359',
  publishedAt: '2026-12-10T01:20:25.456Z',
  createdAt: '2026-12-09T01:17:24.729Z',
};

const jsonResponse = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

describe('ChangelogService.getReleases', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  // A fresh module per test resets the static cache.
  let ChangelogService: typeof import('./changelog.service').ChangelogService;

  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'));
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    ({ ChangelogService } = await import('./changelog.service'));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('fetches the self-serve feed and parses it into releases', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [entry] }));

    const result = await new ChangelogService().getReleases(req);

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.pathname).toBe(CHANGELOG_CONFIG.ENDPOINTS.PUBLIC_ENTRIES);
    expect(url.searchParams.get('productSlug')).toBe('self-serve');
    expect(url.searchParams.get('limit')).toBe('10');
    expect(result.fresh).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ version: '1.0.359', summary: 'Meetings & Votes' });
    expect(result.data[0].sections.map((s) => s.kind)).toEqual(['features', 'fixes']);
  });

  it('reuses the parsed feed within the cache window and refreshes after it', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [entry] }));
    const service = new ChangelogService();

    await service.getReleases(req);
    vi.setSystemTime(Date.now() + CHANGELOG_CONFIG.RELEASES_CACHE_MS - 1);
    expect((await service.getReleases(req)).fresh).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.setSystemTime(Date.now() + 2);
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [] }));
    expect(await service.getReleases(req)).toEqual({ data: [], fresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads the feed again within the cache window when asked for fresh releases', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: [] }));
    const service = new ChangelogService();
    await service.getReleases(req);

    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: [entry] }));
    const result = await service.getReleases(req, { fresh: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.fresh).toBe(true);
    expect(result.data).toHaveLength(1);
  });

  it('serves the last good releases when a refresh fails', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: [entry] }));
    const service = new ChangelogService();
    await service.getReleases(req);

    vi.setSystemTime(Date.now() + CHANGELOG_CONFIG.RELEASES_CACHE_MS + 1);
    fetchMock.mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    const result = await service.getReleases(req, { fresh: true });

    // Not fresh, so the drawer does not mark it seen: a release the cached copy lacks must stay unseen.
    expect(result).toMatchObject({ fresh: false });
    expect(result.data).toHaveLength(1);
    expect(logger.warning).toHaveBeenCalled();
  });

  it('waits RELEASES_RETRY_MS after a failed refresh before asking the feed again', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, data: [entry] }));
    const service = new ChangelogService();
    await service.getReleases(req);

    vi.setSystemTime(Date.now() + CHANGELOG_CONFIG.RELEASES_CACHE_MS + 1);
    fetchMock.mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
    await service.getReleases(req);
    // A fresh request within the back-off gets the last good copy too, without another read.
    expect((await service.getReleases(req, { fresh: true })).fresh).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    vi.setSystemTime(Date.now() + CHANGELOG_CONFIG.RELEASES_RETRY_MS + 1);
    fetchMock.mockResolvedValue(jsonResponse({ success: true, data: [] }));
    expect(await service.getReleases(req)).toEqual({ data: [], fresh: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('shares one upstream fetch between concurrent cache misses', async () => {
    let resolve: (value: Response) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise<Response>((r) => (resolve = r)));

    const pending = [new ChangelogService().getReleases(req), new ChangelogService().getReleases(req, { fresh: true })];
    resolve(jsonResponse({ success: true, data: [entry] }));
    const results = await Promise.all(pending);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map((r) => [r.data.length, r.fresh])).toEqual([
      [1, true],
      [1, true],
    ]);
  });

  it('reports a timeout with no cached copy as a 504 MicroserviceError', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));

    const error = await new ChangelogService().getReleases(req).catch((e: unknown) => e);

    // `resetModules` gives the service its own copy of the error class, so match by name.
    expect((error as Error).name).toBe(MicroserviceError.name);
    expect((error as MicroserviceError).statusCode).toBe(504);
    expect((error as MicroserviceError).code).toBe('CHANGELOG_RELEASES_UNAVAILABLE');
  });

  it('rejects an unsuccessful feed reply', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: false, message: 'nope' }));

    const error = await new ChangelogService().getReleases(req).catch((e: unknown) => e);

    expect((error as MicroserviceError).code).toBe('CHANGELOG_RELEASES_ERROR');
  });
});
