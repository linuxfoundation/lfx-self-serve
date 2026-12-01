// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withCache } = vi.hoisted(() => ({ withCache: vi.fn() }));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static isMissingObjectError = vi.fn(() => false);
    public static getInstance() {
      return {};
    }
  },
}));
vi.mock('./access-check.service', () => ({ AccessCheckService: class {} }));
vi.mock('./microservice-proxy.service', () => ({ MicroserviceProxyService: class {} }));
vi.mock('./project.service', () => ({ ProjectService: class {} }));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('./valkey.service', () => ({
  buildCdpCompanyCacheKey: (cdpId: string, section: string) => `${cdpId}:${section}`,
  buildCdpProjectUidCacheKey: (cdpId: string) => cdpId,
  valkeyService: { withCache },
}));
// The `@lfx-one/shared/utils` barrel cannot load in this server-only runtime; a redirect never reaches it.
vi.mock('@lfx-one/shared/utils', () => ({ orgUrlSegment: vi.fn() }));

import { CdpCompanyService } from './cdp-company.service';

import type { Request } from 'express';

const req = {} as Request;
const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const OTHER_CDP_ID = '9b2c5e1a-7d44-4f0e-8a31-6c1d2e3f4a55';

describe('CdpCompanyService.getPage redirects', () => {
  const service = new CdpCompanyService();

  beforeEach(() => {
    withCache.mockReset();
  });

  it('answers a CDP redirect to the requested id itself as no company, read or cached', async () => {
    withCache.mockResolvedValue({ kind: 'redirect', targetKind: 'cdp', targetId: CDP_ID.toUpperCase() });

    const result = await service.getPage(req, CDP_ID);

    expect(result.ok).toBe(false);
  });

  it('follows a CDP redirect to another company, lowercased', async () => {
    withCache.mockResolvedValue({ kind: 'redirect', targetKind: 'cdp', targetId: OTHER_CDP_ID.toUpperCase() });

    const result = await service.getPage(req, CDP_ID);

    expect(result).toEqual({ ok: true, value: { redirect: { kind: 'cdp', target: OTHER_CDP_ID } }, outcome: 'redirect' });
  });
});
