// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mirrors access-check.service.spec.ts: the `@lfx-one/shared/*` alias isn't wired into this app's
// vitest config, so runtime collaborators (constants used at import time) and heavier services
// need mocking to isolate searchOrganizationsWithCdp from real network/DB behavior.
const {
  proxyRequest,
  findOrganizationByName,
  findOrganizationByDomain,
  searchTypeahead,
  loggerWarning,
  snowflakeExecute,
  withOrgCache,
  withCdpOrgDomainCache,
} = vi.hoisted(() => ({
  proxyRequest: vi.fn(),
  searchTypeahead: vi.fn(),
  snowflakeExecute: vi.fn(),
  // Pass-through: the cache is not what these tests are about, so the fetcher always runs.
  withOrgCache: vi.fn((_id: string, _sub: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher()),
  findOrganizationByName: vi.fn(),
  findOrganizationByDomain: vi.fn(),
  loggerWarning: vi.fn(),
  withCdpOrgDomainCache: vi.fn((...args: [string, () => Promise<unknown>, (value: unknown) => boolean]) => args[1]()),
}));

vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./cdp.service', () => ({
  CdpService: class {
    public findOrganizationByName = findOrganizationByName;
    public findOrganizationByDomain = findOrganizationByDomain;
  },
}));
vi.mock('./snowflake.service', () => ({
  SnowflakeService: { getInstance: () => ({ execute: snowflakeExecute }) },
}));
vi.mock('./cdp-company-search.service', () => ({
  CdpCompanySearchService: class {
    public searchTypeahead = searchTypeahead;
  },
}));
vi.mock('./valkey.service', () => ({ withOrgCache, withCdpOrgDomainCache, withOrgCompactCache: vi.fn(), valkeyService: {} }));
// The `@lfx-one/shared` barrel pulls in Angular-dependent modules that need `@angular/compiler`
// for JIT, unavailable in this plain vitest/Node runtime — mock the subset organization.service.ts
// actually imports (all type-only except isValidDomain, per the utils barrel exception below).
vi.mock('@lfx-one/shared', () => ({}));
vi.mock('@lfx-one/shared/constants', () => ({ ORG_LENS_ACCOUNT_CONTEXT_FETCH_CONCURRENCY: 5, VALKEY_CACHE: {}, CDP_LOOKUP_TIMEOUT_MS: 3000 }));
vi.mock('@lfx-one/shared/utils', () => ({
  isValidDomain: (value: string) => /^[^\s.]+(\.[^\s.]+)+$/.test(value),
}));
vi.mock('./logger.service', () => ({
  logger: {
    startOperation: vi.fn(() => 0),
    success: vi.fn(),
    error: vi.fn(),
    warning: loggerWarning,
    debug: vi.fn(),
    info: vi.fn(),
    sanitize: (v: unknown) => v,
  },
}));

import type { Request } from 'express';

import { OrganizationService } from './organization.service';

const req = {} as unknown as Request;

describe('OrganizationService.searchOrganizationsWithCdp', () => {
  let service: OrganizationService;

  beforeEach(() => {
    proxyRequest.mockReset();
    findOrganizationByName.mockReset();
    findOrganizationByDomain.mockReset();
    searchTypeahead.mockReset();
    loggerWarning.mockReset();
    service = new OrganizationService();
  });

  it('prepends a CDP name hit ahead of Clearbit results and skips the domain lookup for a non-host-shaped query', async () => {
    proxyRequest.mockResolvedValueOnce({ suggestions: [{ name: 'Acme Corp Inc', domain: 'acme-corp.example', logo: '' }] });
    findOrganizationByName.mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', domain: '', logo: '' });

    const result = await service.searchOrganizationsWithCdp(req, 'Acme Corp');

    expect(findOrganizationByDomain).not.toHaveBeenCalled();
    expect(result[0]).toEqual({ id: 'cdp-1', name: 'Acme Corp', domain: '', logo: '' });
    expect(result).toHaveLength(2);
  });

  it('calls the domain lookup for a host-shaped query and dedupes when both lookups hit the same org', async () => {
    proxyRequest.mockResolvedValueOnce({ suggestions: [] });
    findOrganizationByName.mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', domain: 'acme-corp.example', logo: '' });
    findOrganizationByDomain.mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', domain: 'acme-corp.example', logo: '' });

    const result = await service.searchOrganizationsWithCdp(req, 'acme-corp.example');

    expect(findOrganizationByDomain).toHaveBeenCalledWith(req, 'acme-corp.example');
    expect(result).toHaveLength(1);
  });

  it('strips the path from a scheme-less host+path query before the domain lookup', async () => {
    proxyRequest.mockResolvedValueOnce({ suggestions: [] });
    findOrganizationByName.mockResolvedValueOnce(null);
    findOrganizationByDomain.mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', domain: 'acme-corp.example', logo: '' });

    await service.searchOrganizationsWithCdp(req, 'acme-corp.example/careers');

    expect(findOrganizationByDomain).toHaveBeenCalledWith(req, 'acme-corp.example');
  });

  it('returns CDP-only results when Clearbit rejects but a CDP hit exists', async () => {
    proxyRequest.mockRejectedValueOnce(new Error('upstream down'));
    findOrganizationByName.mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', domain: '', logo: '' });
    findOrganizationByDomain.mockResolvedValueOnce(null);

    const result = await service.searchOrganizationsWithCdp(req, 'Acme Corp');

    expect(result).toEqual([{ id: 'cdp-1', name: 'Acme Corp', domain: '', logo: '' }]);
    expect(loggerWarning).toHaveBeenCalled();
  });

  it('rethrows the Clearbit error when Clearbit rejects and no CDP hit exists', async () => {
    const clearbitError = new Error('upstream down');
    proxyRequest.mockRejectedValueOnce(clearbitError);
    findOrganizationByName.mockResolvedValueOnce(null);
    findOrganizationByDomain.mockResolvedValueOnce(null);

    await expect(service.searchOrganizationsWithCdp(req, 'Acme Corp')).rejects.toThrow('upstream down');
  });

  it('returns the unaffected Clearbit result when both CDP lookups reject', async () => {
    proxyRequest.mockResolvedValueOnce({ suggestions: [{ name: 'Acme Corp Inc', domain: 'acme-corp.example', logo: '' }] });
    findOrganizationByName.mockRejectedValueOnce(new Error('cdp down'));
    findOrganizationByDomain.mockRejectedValueOnce(new Error('cdp down'));

    const result = await service.searchOrganizationsWithCdp(req, 'acme-corp.example');

    expect(result).toEqual([{ name: 'Acme Corp Inc', domain: 'acme-corp.example', logo: '' }]);
    expect(loggerWarning).toHaveBeenCalled();
  });

  it('degrades to the Clearbit-only result when a CDP lookup hangs past the timeout budget', async () => {
    vi.useFakeTimers();
    try {
      proxyRequest.mockResolvedValueOnce({ suggestions: [{ name: 'Acme Corp Inc', domain: 'acme-corp.example', logo: '' }] });
      findOrganizationByName.mockReturnValueOnce(
        new Promise(() => {
          // never resolves — simulates a stalled CDP lookup for the timeout test below
        })
      );
      findOrganizationByDomain.mockResolvedValueOnce(null);

      const resultPromise = service.searchOrganizationsWithCdp(req, 'Acme Corp');
      await vi.advanceTimersByTimeAsync(3000);
      const result = await resultPromise;

      expect(result).toEqual([{ name: 'Acme Corp Inc', domain: 'acme-corp.example', logo: '' }]);
      expect(loggerWarning).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('CDP partial-name matches (cdp_partial opt-in)', () => {
    const CLEARBIT_ROW = { name: 'Acme Corp Inc', domain: 'acme-corp.example', logo: '' };
    const EXACT_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
    const PARTIAL_ID = '7c1e4a2b-5d3f-4e6a-9b8c-1d2e3f4a5b6c';

    it('never runs the partial lookup without the option, leaving the answer as before', async () => {
      proxyRequest.mockResolvedValueOnce({ suggestions: [CLEARBIT_ROW] });
      findOrganizationByName.mockResolvedValueOnce(null);

      const result = await service.searchOrganizationsWithCdp(req, 'Acme Corp');

      expect(searchTypeahead).not.toHaveBeenCalled();
      expect(result).toEqual([CLEARBIT_ROW]);
    });

    it('lists partial rows after the exact hits and before Clearbit, deduped by CDP id, with no domain', async () => {
      proxyRequest.mockResolvedValueOnce({ suggestions: [CLEARBIT_ROW] });
      findOrganizationByName.mockResolvedValueOnce({ id: EXACT_ID, name: 'Acme Corp', domain: '', logo: '' });
      searchTypeahead.mockResolvedValueOnce({
        items: [
          { cdpId: EXACT_ID, name: 'Acme Corp' },
          { cdpId: PARTIAL_ID, name: 'Acme Corp Holdings, Inc.', logoUrl: 'https://logos.example/acme.png' },
        ],
      });

      const result = await service.searchOrganizationsWithCdp(req, 'Acme Corp', { includeCdpPartial: true });

      expect(searchTypeahead).toHaveBeenCalledWith(req, 'Acme Corp');
      expect(result).toEqual([
        { id: EXACT_ID, name: 'Acme Corp', domain: '', logo: '' },
        { id: PARTIAL_ID, name: 'Acme Corp Holdings, Inc.', domain: '', cdpPartial: true, logo: 'https://logos.example/acme.png' },
        CLEARBIT_ROW,
      ]);
    });

    it.each([
      ['rejects', () => searchTypeahead.mockRejectedValueOnce(new Error('warehouse down'))],
      ['answers unavailable', () => searchTypeahead.mockResolvedValueOnce({ items: [], unavailable: true })],
    ])('leaves the exact and Clearbit rows unchanged when the partial lookup %s', async (_case, arrange) => {
      proxyRequest.mockResolvedValueOnce({ suggestions: [CLEARBIT_ROW] });
      findOrganizationByName.mockResolvedValueOnce({ id: EXACT_ID, name: 'Acme Corp', domain: '', logo: '' });
      arrange();

      const result = await service.searchOrganizationsWithCdp(req, 'Acme Corp', { includeCdpPartial: true });

      expect(result).toEqual([{ id: EXACT_ID, name: 'Acme Corp', domain: '', logo: '' }, CLEARBIT_ROW]);
    });

    it('logs a rejected partial lookup at WARN', async () => {
      proxyRequest.mockResolvedValueOnce({ suggestions: [] });
      findOrganizationByName.mockResolvedValueOnce(null);
      searchTypeahead.mockRejectedValueOnce(new Error('warehouse down'));

      await service.searchOrganizationsWithCdp(req, 'Acme Corp', { includeCdpPartial: true });

      expect(loggerWarning).toHaveBeenCalledWith(req, 'search_organizations_with_cdp', expect.stringContaining('partial-name'), expect.anything());
    });

    it('returns the partial rows alone when Clearbit rejects and no exact hit exists', async () => {
      proxyRequest.mockRejectedValueOnce(new Error('upstream down'));
      findOrganizationByName.mockResolvedValueOnce(null);
      searchTypeahead.mockResolvedValueOnce({ items: [{ cdpId: PARTIAL_ID, name: 'Acme Corp Holdings, Inc.' }] });

      const result = await service.searchOrganizationsWithCdp(req, 'Acme Corp', { includeCdpPartial: true });

      expect(result).toEqual([{ id: PARTIAL_ID, name: 'Acme Corp Holdings, Inc.', domain: '', cdpPartial: true }]);
    });
  });
});

// #4225 — `CDEV_ORG_ID` is not the view's grain, so this read can match several accounts and the
// caller takes the first. The ordering is the whole correctness story; assert the SQL shape.
describe('OrganizationService.getOrgLensAccountContextByCdevOrgId', () => {
  const CDEV_ORG = '0b7d6b1e-6a2f-4a1f-9c66-9d9a0f0d1234';

  beforeEach(() => {
    snowflakeExecute.mockReset();
    withOrgCache.mockClear();
  });

  it('pins a deterministic single row, preferring a member account over a sibling', async () => {
    snowflakeExecute.mockResolvedValue({ rows: [] });

    await new OrganizationService().getOrgLensAccountContextByCdevOrgId(CDEV_ORG);

    const [sql, binds] = snowflakeExecute.mock.calls[0];
    expect(sql).toContain('WHERE CDEV_ORG_ID = ?');
    expect(sql).toContain('ORDER BY IS_MEMBER DESC NULLS LAST, ACCOUNT_ID ASC');
    expect(sql).toContain('LIMIT 1');
    // One placeholder, one bind — the id is never interpolated into the SQL.
    expect(sql.match(/\?/g)).toHaveLength(1);
    expect(binds).toEqual([CDEV_ORG]);
  });

  it('maps the row to the account context the caller reads `isMember` from', async () => {
    snowflakeExecute.mockResolvedValue({ rows: [{ ACCOUNT_ID: '001', ACCOUNT_NAME: 'Acme Motors', IS_MEMBER: true, CDEV_ORG_ID: CDEV_ORG }] });

    const result = await new OrganizationService().getOrgLensAccountContextByCdevOrgId(CDEV_ORG);

    expect(result).toMatchObject({ accountId: '001', accountName: 'Acme Motors', isMember: true });
  });

  it('answers null for an organization no LF account points at, rather than throwing', async () => {
    snowflakeExecute.mockResolvedValue({ rows: [] });

    await expect(new OrganizationService().getOrgLensAccountContextByCdevOrgId(CDEV_ORG)).resolves.toBeNull();
  });

  it('never queries for an empty id', async () => {
    await expect(new OrganizationService().getOrgLensAccountContextByCdevOrgId('')).resolves.toBeNull();

    expect(snowflakeExecute).not.toHaveBeenCalled();
  });
});

describe('OrganizationService.findOrganizationByEmailDomain', () => {
  let service: OrganizationService;

  beforeEach(() => {
    findOrganizationByDomain.mockReset();
    withCdpOrgDomainCache.mockClear();
    service = new OrganizationService();
  });

  afterEach(() => vi.useRealTimers());

  it('reads through the per-domain cache, keeping a miss as a cacheable answer', async () => {
    findOrganizationByDomain.mockResolvedValueOnce(null);

    await expect(service.findOrganizationByEmailDomain(req, 'unknown.example')).resolves.toBeNull();

    expect(withCdpOrgDomainCache).toHaveBeenCalledWith('unknown.example', expect.any(Function), expect.any(Function));
    await expect(withCdpOrgDomainCache.mock.results[0].value).resolves.toEqual({ organization: null });
  });

  it('returns the CDP company on a hit', async () => {
    findOrganizationByDomain.mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', logo: '' });

    await expect(service.findOrganizationByEmailDomain(req, 'acme-corp.example')).resolves.toMatchObject({ id: 'cdp-1', name: 'Acme Corp' });
  });

  it('cancels the CDP request itself at the lookup timeout, not only the wait for it', async () => {
    findOrganizationByDomain.mockResolvedValueOnce(null);
    const timeout = vi.spyOn(AbortSignal, 'timeout');

    await service.findOrganizationByEmailDomain(req, 'acme-corp.example');

    expect(timeout).toHaveBeenCalledWith(3000);
    expect(findOrganizationByDomain).toHaveBeenCalledWith(req, 'acme-corp.example', timeout.mock.results[0].value);
    timeout.mockRestore();
  });

  it('cancels the account statement at the timeout a caller asks for', async () => {
    snowflakeExecute.mockResolvedValueOnce({ rows: [] });

    await service.getOrgLensAccountContextByCdevOrgId('cdp-1', 3000);

    expect(snowflakeExecute).toHaveBeenCalledWith(expect.any(String), ['cdp-1'], { timeout: 3000, expectTimeout: true });
  });

  it('rejects a cached value of the wrong shape', async () => {
    findOrganizationByDomain.mockResolvedValueOnce(null);
    await service.findOrganizationByEmailDomain(req, 'acme-corp.example');
    const accept = withCdpOrgDomainCache.mock.calls[0][2];

    expect([null, [], {}, { organization: 'x' }, { organization: { id: 'cdp-1' } }].map((value) => accept(value))).toEqual([false, false, false, false, false]);
    expect(accept({ organization: null })).toBe(true);
    expect(accept({ organization: { id: 'cdp-1', name: 'Acme Corp' } })).toBe(true);
  });

  it('reuses a domain answer across requests and never stores a failure', async () => {
    const store = new Map<string, unknown>();
    const readThrough = async (key: string, fetcher: () => Promise<unknown>) => {
      if (!store.has(key)) store.set(key, await fetcher());
      return store.get(key);
    };
    withCdpOrgDomainCache.mockImplementationOnce(readThrough).mockImplementationOnce(readThrough).mockImplementationOnce(readThrough);
    findOrganizationByDomain.mockRejectedValueOnce(new Error('CDP unavailable')).mockResolvedValueOnce({ id: 'cdp-1', name: 'Acme Corp', logo: '' });

    await expect(service.findOrganizationByEmailDomain(req, 'acme-corp.example')).rejects.toThrow('CDP unavailable');
    expect(store.size).toBe(0);
    await expect(service.findOrganizationByEmailDomain(req, 'acme-corp.example')).resolves.toMatchObject({ id: 'cdp-1' });
    await expect(new OrganizationService().findOrganizationByEmailDomain(req, 'acme-corp.example')).resolves.toMatchObject({ id: 'cdp-1' });

    expect(findOrganizationByDomain).toHaveBeenCalledTimes(2);
  });

  it('gives up on a lookup that exceeds the CDP timeout', async () => {
    vi.useFakeTimers();
    findOrganizationByDomain.mockReturnValueOnce(new Promise(() => undefined));

    const lookup = expect(service.findOrganizationByEmailDomain(req, 'slow.example')).rejects.toMatchObject({
      name: 'TimeoutError',
      message: expect.stringMatching(/3000ms/),
    });
    await vi.advanceTimersByTimeAsync(3000);
    await lookup;
  });
});
