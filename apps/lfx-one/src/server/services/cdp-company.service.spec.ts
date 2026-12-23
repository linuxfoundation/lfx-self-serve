// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_SECTION_KEYS, ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE } from '@lfx-one/shared/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withCache, execute } = vi.hoisted(() => ({ withCache: vi.fn(), execute: vi.fn() }));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static isMissingObjectError = vi.fn(() => false);
    public static getInstance() {
      return { execute };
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

describe('CdpCompanyService small groups (1 contributor) open like any listed company', () => {
  const service = new CdpCompanyService();
  const smallGroup = {
    kind: 'profile',
    profile: {
      name: 'Solo Co',
      logoUrl: null,
      topProjectSlug: null,
      topProjectName: null,
      lastActiveMonth: '2026-11',
      isSearchable: false,
      isSmallGroup: true,
      hasActivity730d: true,
      creditEligible: true,
    },
  };

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    withCache.mockResolvedValue(smallGroup);
  });

  it('opens the page: the audience is LF staff only, so no group size hides it', async () => {
    const result = await service.getPage(req, CDP_ID);

    expect(result.ok && 'state' in result.value ? result.value.state : null).toBe('ok');
  });

  it('admits a published small group to the Overview', async () => {
    const result = await service.getOverviewCompany(req, CDP_ID);

    expect(result).toEqual({ ok: true, value: { cdpId: CDP_ID, name: 'Solo Co', creditEligible: true }, outcome: 'ok' });
  });

  it('links a small group while the warehouse publishes it', async () => {
    execute.mockResolvedValue({ rows: [{ CDP_ID: CDP_ID }] });

    await service.filterAddressableCdpIds([CDP_ID]);

    expect(execute.mock.calls[0][1]).toEqual([CDP_ID]);
    expect(execute.mock.calls[0][0]).toContain('(is_searchable OR NOT has_activity_730d OR is_small_group)');
    // A build without the new column fails the read without counting toward the shared circuit breaker.
    expect(execute.mock.calls[0][2]).toMatchObject({ expectInvalidIdentifier: 'IS_SMALL_GROUP' });
  });

  it('maps a small group warehouse row to a listed company', async () => {
    // Run the cache fetcher, so the real profile read and mapping are exercised.
    withCache.mockImplementation(async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher());
    execute.mockResolvedValue({
      rows: [
        {
          NAME: 'Solo Co',
          LOGO_URL: null,
          TOP_PROJECT_SLUG: null,
          TOP_PROJECT_NAME: null,
          LAST_ACTIVE_MONTH: '2026-11-01',
          IS_SEARCHABLE: false,
          IS_SMALL_GROUP: true,
          IS_ADDRESSABLE: true,
          HAS_ACTIVITY_730D: true,
        },
      ],
    });

    const result = await service.getOverviewCompany(req, CDP_ID);

    expect(result.ok).toBe(true);
    expect(execute.mock.calls[0][0]).toContain('is_small_group');
    expect(execute.mock.calls[0][2]).toMatchObject({ expectInvalidIdentifier: 'IS_SMALL_GROUP' });
  });

  it('reads a profile cached before the small-group shape existed as a miss', async () => {
    await service.getPage(req, CDP_ID);

    const accept = withCache.mock.calls[0][3] as (value: unknown) => boolean;
    const current = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false, isSmallGroup: true, creditEligible: false } };
    const oldShape = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false } };
    const beforeCreditEligibility = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false, isSmallGroup: true } };

    expect(accept(current)).toBe(true);
    expect(accept(oldShape)).toBe(false);
    // Served as "not eligible", an entry cached before the flag existed would hide Meetings and Groups from an eligible company.
    expect(accept(beforeCreditEligibility)).toBe(false);
  });

  it('reads the profile under a cache key that no entry cached before the credit flag can answer', async () => {
    await service.getPage(req, CDP_ID);

    expect(withCache.mock.calls[0][0]).toBe(`${CDP_ID}:profile:v2`);
  });
});

describe('CdpCompanyService credit eligibility', () => {
  const service = new CdpCompanyService();
  const profileRow = {
    NAME: 'Acme',
    LOGO_URL: null,
    TOP_PROJECT_SLUG: null,
    TOP_PROJECT_NAME: null,
    LAST_ACTIVE_MONTH: '2026-11-01',
    IS_SEARCHABLE: true,
    IS_SMALL_GROUP: false,
    IS_ADDRESSABLE: true,
    HAS_ACTIVITY_730D: true,
  };

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    // Run the cache fetcher, so the real profile read and mapping are exercised.
    withCache.mockImplementation(async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher());
  });

  it.each([
    ['a company the credit layer can credit', true, true],
    ['a company admitted only by the activity lane', false, false],
    ['a build without the column, which answers NULL', null, false],
  ])('answers %s with creditEligible %s', async (_label, flag, expected) => {
    execute.mockResolvedValue({ rows: [{ ...profileRow, IS_CREDIT_ELIGIBLE: flag }] });

    const result = await service.getOverviewCompany(req, CDP_ID);

    expect(result).toMatchObject({ ok: true, value: { creditEligible: expected } });
  });

  it('reads the flag out of the row itself, so a build without the column still loads the profile', async () => {
    execute.mockResolvedValue({ rows: [{ ...profileRow, IS_CREDIT_ELIGIBLE: null }] });

    await service.getOverviewCompany(req, CDP_ID);

    expect(execute.mock.calls[0][0]).toContain("GET(OBJECT_CONSTRUCT_KEEP_NULL(*), 'IS_CREDIT_ELIGIBLE')");
  });

  it('carries the flag to the page the browser decides Meetings and Groups from', async () => {
    execute.mockResolvedValue({ rows: [{ ...profileRow, IS_CREDIT_ELIGIBLE: false }] });

    const result = await service.getPage(req, CDP_ID);

    expect(result.ok && 'company' in result.value ? result.value.company.creditEligible : null).toBe(false);
  });
});

describe('CdpCompanyService.getOverviewCompany', () => {
  const service = new CdpCompanyService();

  beforeEach(() => {
    withCache.mockReset();
  });

  it.each([
    ['a company below the search rule', { kind: 'profile', profile: { name: 'Quiet Co', isSearchable: false, isSmallGroup: false, hasActivity730d: true } }],
    ['a redirected id', { kind: 'redirect', targetKind: 'cdp', targetId: OTHER_CDP_ID }],
    ['an unknown id', { kind: 'unknown' }],
  ])('refuses %s with 404 and names no company', async (_label, entry) => {
    withCache.mockResolvedValue(entry);

    const result = await service.getOverviewCompany(req, CDP_ID);

    expect(result).toEqual({ ok: false, status: 404, code: 'NOT_FOUND', outcome: 'not_found' });
  });

  it('answers 503 when the profile cannot be read', async () => {
    withCache.mockRejectedValue(new Error('warehouse down'));

    const result = await service.getOverviewCompany(req, CDP_ID);

    expect(result).toMatchObject({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD' });
  });
});

describe('CdpCompanyService.getProfile', () => {
  const service = new CdpCompanyService();
  const listed = {
    kind: 'profile',
    profile: {
      name: 'Acme',
      logoUrl: 'https://cdn.example.com/acme.png',
      topProjectSlug: null,
      topProjectName: null,
      lastActiveMonth: '2026-11',
      isSearchable: true,
      isSmallGroup: false,
      hasActivity730d: true,
      creditEligible: true,
    },
  };

  beforeEach(() => {
    withCache.mockReset();
  });

  it('answers the shared profile record of a listed company, with account fields unavailable and no top project when none is viewable', async () => {
    withCache.mockResolvedValue(listed);

    const result = await service.getProfile(req, CDP_ID);

    expect(result).toEqual({
      ok: true,
      outcome: 'ok',
      value: {
        uid: CDP_ID,
        accountId: CDP_ID,
        name: 'Acme',
        description: null,
        website: null,
        primaryDomain: null,
        logoUrl: 'https://cdn.example.com/acme.png',
        industry: null,
        sector: null,
        numberOfEmployees: null,
        crunchBaseUrl: null,
        updatedAt: null,
        parentUid: null,
        slug: null,
        isMember: false,
        companyKind: 'cdp',
        fieldStates: ORG_PROFILE_ACCOUNT_FIELD_STATES_UNAVAILABLE,
        cdpFacts: {
          topProjectName: null,
          topProjectState: 'unavailable',
          lastActiveMonth: '2026-11',
          lastActiveState: 'measured',
        },
      },
    });
  });

  it('marks an absent last active month unavailable, never measured empty', async () => {
    withCache.mockResolvedValue({ kind: 'profile', profile: { ...listed.profile, lastActiveMonth: null } });

    const result = await service.getProfile(req, CDP_ID);

    expect(result.ok && result.value.cdpFacts).toMatchObject({ lastActiveMonth: null, lastActiveState: 'unavailable' });
  });

  it.each([
    ['a company below the search rule', { kind: 'profile', profile: { name: 'Quiet Co', isSearchable: false, isSmallGroup: false, hasActivity730d: true } }],
    ['a redirected id', { kind: 'redirect', targetKind: 'cdp', targetId: OTHER_CDP_ID }],
    ['an unknown id', { kind: 'unknown' }],
  ])('refuses %s with 404 and names no company', async (_label, entry) => {
    withCache.mockResolvedValue(entry);

    const result = await service.getProfile(req, CDP_ID);

    expect(result).toEqual({ ok: false, status: 404, code: 'NOT_FOUND', outcome: 'not_found' });
  });

  it('answers 503 when the profile cannot be read', async () => {
    withCache.mockRejectedValue(new Error('warehouse down'));

    const result = await service.getProfile(req, CDP_ID);

    expect(result).toMatchObject({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD' });
  });
});

describe('CdpCompanyService page sections', () => {
  const service = new CdpCompanyService();
  const searchable = {
    kind: 'profile',
    profile: {
      name: 'Acme',
      logoUrl: null,
      topProjectSlug: null,
      topProjectName: null,
      lastActiveMonth: '2026-11',
      isSearchable: true,
      isSmallGroup: false,
      hasActivity730d: true,
      creditEligible: true,
    },
  };

  beforeEach(() => {
    withCache.mockReset();
    withCache.mockResolvedValue(searchable);
  });

  it('lists every CDP section on, with no environment setting', async () => {
    const result = await service.getPage(req, CDP_ID);

    const sections = result.ok && 'sections' in result.value ? result.value.sections : [];
    expect(sections).toEqual(CDP_COMPANY_SECTION_KEYS.map((key) => ({ key, state: 'on' })));
  });
});
