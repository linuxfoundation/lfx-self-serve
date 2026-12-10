// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The real ProjectService runs here over a mocked NATS transport, so `projectViewAccess` is exercised against the slug→uid
// responder's actual reply shapes rather than a stubbed lookup.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { request, checkAccessStrict } = vi.hoisted(() => ({ request: vi.fn(), checkAccessStrict: vi.fn() }));

vi.mock('./nats.service', () => ({
  NatsService: class {
    public getCodec() {
      return { encode: (value: string) => new TextEncoder().encode(value), decode: (data: Uint8Array) => new TextDecoder().decode(data) };
    }
    public request = (...args: unknown[]) => request(...args);
  },
}));
vi.mock('./access-check.service', () => ({
  AccessCheckService: class {
    public checkAccessStrict = (...args: unknown[]) => checkAccessStrict(...args);
  },
}));
vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static getInstance() {
      return { execute: vi.fn() };
    }
  },
}));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('./etag.service', () => ({ ETagService: class {} }));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('./valkey.service', () => ({
  buildCdpCompanyCacheKey: (cdpId: string, section: string) => `${cdpId}:${section}`,
  buildCdpProjectUidCacheKey: (slug: string) => slug,
  valkeyService: { withCache: async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher() },
}));
vi.mock('@lfx-one/shared/utils', () => ({ orgUrlSegment: vi.fn() }));

import { CdpCompanyService } from './cdp-company.service';

import type { Request } from 'express';

const req = {} as Request;
const reply = (body: string) => Promise.resolve({ data: new TextEncoder().encode(body) });

describe('CdpCompanyService.projectViewAccess over the slug→uid responder', () => {
  const service = new CdpCompanyService();

  beforeEach(() => {
    request.mockReset();
    checkAccessStrict.mockReset();
  });

  it('reports a slug the responder answers with a uid as viewable only when project#viewer passes', async () => {
    request.mockImplementation((_subject: string, data: Uint8Array) => reply(new TextDecoder().decode(data) === 'open' ? 'uid-open' : 'uid-closed'));
    checkAccessStrict.mockResolvedValue(
      new Map([
        ['uid-open#viewer', true],
        ['uid-closed#viewer', false],
      ])
    );

    const result = await service.projectViewAccess(req, ['open', 'closed']);

    expect([...result.viewable]).toEqual(['open']);
    expect([...result.unresolved]).toEqual([]);
  });

  it.each([
    ['a JSON not_found error, which also covers a project hidden from the responder', '{"error":"not_found","message":"project not found"}'],
    ['an empty reply', ''],
  ])('reports %s as unresolved, never as viewable', async (_label, body) => {
    request.mockImplementation(() => reply(body));

    const result = await service.projectViewAccess(req, ['ghost']);

    expect([...result.viewable]).toEqual([]);
    expect([...result.unresolved]).toEqual(['ghost']);
    expect(checkAccessStrict).not.toHaveBeenCalled();
  });

  it('throws on a responder timeout instead of reporting the slug as unresolved', async () => {
    request.mockRejectedValue(new Error('request timeout'));

    await expect(service.projectViewAccess(req, ['slow'])).rejects.toThrow('timeout');
  });
});
