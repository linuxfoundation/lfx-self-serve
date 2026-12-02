// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static isMissingObjectError = vi.fn(() => false);
    public static getInstance() {
      return { execute };
    }
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('../helpers/snowflake-schema.helper', () => ({ resolveLfxOnePlatinumSchema: () => 'PLATINUM_TEST' }));
// The real `valkey.service` (its cache-key builder is under test) loads with the same two stubs its own spec uses:
// the Angular-only `@lfx-one/shared/utils` barrel cannot load in this runtime, and no Redis connection is made.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/identity.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-selector.utils')),
}));
vi.mock('ioredis', () => ({
  default: class {
    public status = 'ready';
    public on(): this {
      return this;
    }
    public async quit(): Promise<void> {
      /* No real connection in this fixture. */
    }
  },
}));

import { CdpCompanySearchService } from './cdp-company-search.service';
import { buildCdpCompanySearchCacheKey, ValkeyService } from './valkey.service';

import type { Request } from 'express';

const req = {} as Request;
const SHARED_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const SMALL_GROUP_ID = '9b2c5e1a-7d44-4f0e-8a31-6c1d2e3f4a55';

describe('CdpCompanySearchService keeps the small-group audience apart, cache hits included', () => {
  const service = new CdpCompanySearchService();
  let store: Map<string, unknown>;

  beforeEach(() => {
    store = new Map();
    execute.mockReset();
    // The warehouse answers a small group only when the audience bind (the third bind) is true.
    execute.mockImplementation(async (_sql: string, binds: unknown[]) => {
      const builtAt = new Date();
      const rows = [{ BUILT_AT: builtAt, CDP_ID: SHARED_ID, NAME: 'Acme Shared', LOGO_URL: null }];
      if (binds[2] === true) rows.push({ BUILT_AT: builtAt, CDP_ID: SMALL_GROUP_ID, NAME: 'Acme Solo', LOGO_URL: null });
      return { rows };
    });
    // `valkeyService` is a proxy over an empty object, so the spies go on the singleton it forwards to.
    const cache = ValkeyService.getInstance();
    vi.spyOn(cache, 'getJson').mockImplementation(async (key: string) => (store.get(key) as never) ?? null);
    vi.spyOn(cache, 'setJson').mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value);
      return true as never;
    });
  });

  it('never serves the one-contributor company to a caller who is not LF staff, warm or cold', async () => {
    const names = async (lfStaff: boolean) => (await service.search(req, 'Acme', lfStaff)).items.map((item) => item.name);

    expect(await names(true)).toEqual(['Acme Shared', 'Acme Solo']);
    expect(await names(false)).toEqual(['Acme Shared']);

    // Both entries are warm now: the repeat answers come from the cache and must not cross audiences.
    expect(await names(false)).toEqual(['Acme Shared']);
    expect(await names(true)).toEqual(['Acme Shared', 'Acme Solo']);

    expect(execute).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls.map((call) => call[1][2])).toEqual([true, false]);
    // The warehouse audience filter is in the SQL itself, not only in the binds: dropping it would serve small groups to everyone.
    expect(execute.mock.calls[0][0]).toContain('AND (? OR NOT is_staff_only)');
    // A build without the new column answers unavailable without counting toward the shared circuit breaker.
    expect(execute.mock.calls[0][2]).toMatchObject({ expectInvalidIdentifier: 'IS_STAFF_ONLY' });
  });

  it('caches one entry per audience class under distinct keys, however the term was typed', async () => {
    await service.search(req, 'Acme', true);
    await service.search(req, '  ACME ', false);

    const staffKey = buildCdpCompanySearchCacheKey('acme', true);
    const sharedKey = buildCdpCompanySearchCacheKey('acme', false);
    expect(staffKey).not.toBe(sharedKey);
    expect([...store.keys()].sort()).toEqual([sharedKey, staffKey].sort());
  });
});
