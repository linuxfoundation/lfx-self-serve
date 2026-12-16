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
import { logger } from './logger.service';
import { SnowflakeService } from './snowflake.service';
import { buildCdpCompanySearchCacheKey, buildCdpCompanyTypeaheadCacheKey, ValkeyService } from './valkey.service';

import type { Request } from 'express';

const req = {} as Request;
const SHARED_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const SMALL_GROUP_ID = '9b2c5e1a-7d44-4f0e-8a31-6c1d2e3f4a55';

describe('CdpCompanySearchService serves one list to the LF-staff audience, cache hits included', () => {
  const service = new CdpCompanySearchService();
  let store: Map<string, unknown>;

  beforeEach(() => {
    store = new Map();
    execute.mockReset();
    execute.mockImplementation(async () => {
      const builtAt = new Date();
      const rows = [{ BUILT_AT: builtAt, CDP_ID: SHARED_ID, NAME: 'Acme Shared', LOGO_URL: null }];
      rows.push({ BUILT_AT: builtAt, CDP_ID: SMALL_GROUP_ID, NAME: 'Acme Solo', LOGO_URL: null });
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

  it('serves every listed company, the one-contributor company included, warm or cold', async () => {
    const names = async () => (await service.search(req, 'Acme')).items.map((item) => item.name);

    expect(await names()).toEqual(['Acme Shared', 'Acme Solo']);
    // The entry is warm now: the repeat answer comes from the cache.
    expect(await names()).toEqual(['Acme Shared', 'Acme Solo']);

    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0][1]).toEqual(['acme%', '%acme%']);
    expect(execute.mock.calls[0][0]).not.toContain('is_staff_only');
  });

  it('caches one entry per term, however the term was typed', async () => {
    await service.search(req, 'Acme');
    await service.search(req, '  ACME ');

    expect([...store.keys()]).toEqual([buildCdpCompanySearchCacheKey('acme')]);
  });
});

describe('CdpCompanySearchService.searchTypeahead lists CDP companies on part of their name, for every signed-in user', () => {
  const service = new CdpCompanySearchService();
  const B2B_ID = '7c1e4a2b-5d3f-4e6a-9b8c-1d2e3f4a5b6c';
  let store: Map<string, unknown>;

  const freshRows = (builtAt: Date = new Date()) => ({
    rows: [
      { BUILT_AT: builtAt, CDP_ID: SHARED_ID, NAME: 'Acme Motors Inc', LOGO_URL: 'https://logos.example/acme.png' },
      { BUILT_AT: builtAt, CDP_ID: B2B_ID.toUpperCase(), NAME: 'Beta Coastal, Inc.', LOGO_URL: null },
    ],
  });

  beforeEach(() => {
    store = new Map();
    execute.mockReset();
    execute.mockImplementation(async () => freshRows());
    vi.mocked(logger.warning).mockClear();
    vi.mocked(SnowflakeService.isMissingObjectError).mockReset().mockReturnValue(false);
    const cache = ValkeyService.getInstance();
    vi.spyOn(cache, 'getJson').mockImplementation(async (key: string) => (store.get(key) as never) ?? null);
    vi.spyOn(cache, 'setJson').mockImplementation(async (key: string, value: unknown) => {
      store.set(key, value);
      return true as never;
    });
  });

  it('answers the matched rows with their CDP id, name and logo, ids lowercased', async () => {
    expect(await service.searchTypeahead(req, 'acme')).toEqual({
      items: [
        { cdpId: SHARED_ID, name: 'Acme Motors Inc', logoUrl: 'https://logos.example/acme.png' },
        { cdpId: B2B_ID, name: 'Beta Coastal, Inc.' },
      ],
    });
  });

  it('drops "." and "," from the term, so a punctuated legal name binds the same contains and prefix patterns', async () => {
    await service.searchTypeahead(req, '  Acme,   Inc. ');

    expect(execute.mock.calls[0][1]).toEqual(['%acme inc%', '%acme inc%', 'acme inc%']);
    const sql = execute.mock.calls[0][0] as string;
    expect(sql).toContain("TRANSLATE(name, '.,', '')");
    expect(sql).toContain("TRANSLATE(cdev_org_name, '.,', '')");
  });

  it('escapes LIKE metacharacters in the term', async () => {
    await service.searchTypeahead(req, '50%_off!');

    expect(execute.mock.calls[0][1]).toEqual(['%50!%!_off!!%', '%50!%!_off!!%', '50!%!_off!!%']);
    expect((execute.mock.calls[0][0] as string).match(/ESCAPE '!'/g)).toHaveLength(3);
  });

  it('leaves out the small groups and selects only the crowd.dev id, name and logo from the account context', async () => {
    await service.searchTypeahead(req, 'acme');

    const sql = execute.mock.calls[0][0] as string;
    expect(sql).toContain('FROM PLATINUM_TEST.CDP_COMPANY_SEARCH');
    expect(sql).toContain('NOT is_staff_only');
    expect(sql).toContain('FROM PLATINUM_TEST.ORG_LENS_ACCOUNT_CONTEXT');
    expect(sql).toContain('SELECT cdev_org_id AS cdp_id, cdev_org_name AS name, cdev_org_logo AS logo_url');
    expect(sql).toContain('cdev_org_id IS NOT NULL');
    expect(sql).toMatch(/PARTITION BY LOWER\(cdp_id\)/);
    expect(sql).toContain('LIMIT 8');
    for (const column of ['account_id', 'account_name', 'is_member', 'membership', 'tier']) {
      expect(sql.toLowerCase()).not.toContain(column);
    }
    expect(execute.mock.calls[0][2]).toEqual({
      timeout: 1000,
      expectTimeout: true,
      expectMissingObject: ['CDP_COMPANY_SEARCH', 'ORG_LENS_ACCOUNT_CONTEXT'],
    });
  });

  it('chooses a prefix match over an alphabetically earlier contains match for the same CDP ID before limiting results', async () => {
    await service.searchTypeahead(req, 'acme');

    const sql = (execute.mock.calls[0][0] as string).replace(/\s+/g, ' ');
    expect(sql).toContain(
      'FROM ranked QUALIFY ROW_NUMBER() OVER (PARTITION BY LOWER(cdp_id) ORDER BY prefix_rank, LOWER(name), name) = 1 ' +
        'ORDER BY prefix_rank, LOWER(name), cdp_id LIMIT 8'
    );
  });

  it('caches under its own typeahead key, apart from the LF-staff search, one entry however the term was typed', async () => {
    await service.searchTypeahead(req, 'Acme, Inc.');
    await service.searchTypeahead(req, 'acme inc');

    expect(execute).toHaveBeenCalledTimes(1);
    expect([...store.keys()]).toEqual([buildCdpCompanyTypeaheadCacheKey('acme inc')]);
    expect(buildCdpCompanyTypeaheadCacheKey('acme inc')).not.toBe(buildCdpCompanySearchCacheKey('acme inc'));
  });

  it('makes no read for a term over the length limit or one with nothing left once normalized', async () => {
    expect(await service.searchTypeahead(req, 'a'.repeat(101))).toEqual({ items: [] });
    expect(await service.searchTypeahead(req, ' ., ')).toEqual({ items: [] });

    expect(execute).not.toHaveBeenCalled();
  });

  it.each([
    ['a missed deadline', 'deadline', () => execute.mockRejectedValueOnce(new Error('query timed out after 1000ms'))],
    [
      'a missing table',
      'missing_table',
      () => {
        execute.mockRejectedValueOnce(new Error('Object does not exist'));
        vi.mocked(SnowflakeService.isMissingObjectError).mockReturnValue(true);
      },
    ],
    ['a list built over 48 hours ago', 'stale_list', () => execute.mockResolvedValueOnce(freshRows(new Date(Date.now() - 49 * 3_600_000)))],
  ])('answers unavailable on %s, warns with the reason, and caches nothing', async (_case, reason, arrange) => {
    arrange();

    expect(await service.searchTypeahead(req, 'acme')).toEqual({ items: [], unavailable: true });
    expect(store.size).toBe(0);
    expect(logger.warning).toHaveBeenCalledWith(req, 'search_cdp_companies_typeahead', expect.any(String), expect.objectContaining({ reason }));
  });
});
