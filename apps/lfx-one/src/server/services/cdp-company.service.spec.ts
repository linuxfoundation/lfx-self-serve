// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CDP_COMPANY_SECTION_KEYS } from '@lfx-one/shared/constants';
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

    expect(result).toEqual({ ok: true, value: { cdpId: CDP_ID, name: 'Solo Co' }, outcome: 'ok' });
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
    const current = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false, isSmallGroup: true } };
    const oldShape = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false } };

    expect(accept(current)).toBe(true);
    expect(accept(oldShape)).toBe(false);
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

describe('CdpCompanyService Meetings and Groups', () => {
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
    },
  };
  const rowsByKey: Record<string, unknown> = {
    [`${CDP_ID}:profile`]: searchable,
    [`${CDP_ID}:meetings`]: [{ PROJECT_NAME: 'Proj', MEETING_TYPE: 'TSC', ATTENDANCE: 12 }],
    [`${CDP_ID}:groups`]: [{ COMMITTEE_NAME: 'TSC', PROJECT_NAME: 'Proj', ACTIVE_SEATS: 5 }],
  };

  beforeEach(() => {
    withCache.mockReset();
    withCache.mockImplementation(async (key: string) => rowsByKey[key]);
  });

  it('serves the rows', async () => {
    const meetings = await service.getSection(req, CDP_ID, 'meetings');
    const groups = await service.getSection(req, CDP_ID, 'groups');

    expect(meetings).toMatchObject({ ok: true, value: { rows: [{ projectName: 'Proj', meetingType: 'TSC', attendance: 12 }] } });
    expect(groups).toMatchObject({ ok: true, value: { rows: [{ committeeName: 'TSC', projectName: 'Proj', activeSeats: 5 }] } });
  });

  it('lists every CDP section on, with no environment setting', async () => {
    const result = await service.getPage(req, CDP_ID);

    const sections = result.ok && 'sections' in result.value ? result.value.sections : [];
    expect(sections).toEqual(CDP_COMPANY_SECTION_KEYS.map((key) => ({ key, state: 'on' })));
  });
});

describe('CdpCompanyService contributions', () => {
  const service = new CdpCompanyService();
  const searchable = {
    kind: 'profile',
    profile: {
      name: 'Active Co',
      logoUrl: null,
      topProjectSlug: null,
      topProjectName: null,
      lastActiveMonth: '2026-10',
      isSearchable: true,
      isSmallGroup: false,
      hasActivity730d: true,
    },
  };

  const lfRow = (slug: string, name: string, overrides: Record<string, unknown> = {}) => ({
    PROJECT_SLUG: slug,
    PROJECT_NAME: name,
    IS_LF_PROJECT: true,
    REPOSITORY_PATH: `${slug}/${slug}`,
    SOURCE: 'github',
    CODE_ACTIVITIES: 90,
    FIRST_ACTIVITY_DATE: '2019-03-04',
    LAST_ACTIVITY_DATE: '2026-10-28',
    ...overrides,
  });

  const contributions = [
    lfRow('kubernetes', ' Kubernetes ', { CODE_ACTIVITIES: 2100, FIRST_ACTIVITY_DATE: new Date('2018-06-01T00:00:00Z'), LAST_ACTIVITY_DATE: '2026-10-30' }),
    lfRow('envoy', 'Envoy'),
    lfRow('outside-free', 'Outside Free', { IS_LF_PROJECT: false }),
    lfRow('outside-v2', 'Outside With v2 Project', { IS_LF_PROJECT: false }),
    lfRow('unflagged', 'Unflagged', { IS_LF_PROJECT: null }),
  ];

  const stubProjectAccess = (answer: { viewable: string[]; unresolved: string[] } | Error) => {
    const spy = vi.spyOn(
      service as unknown as { projectViewAccess: (req: Request, slugs: readonly string[]) => Promise<{ viewable: Set<string>; unresolved: Set<string> }> },
      'projectViewAccess'
    );
    if (answer instanceof Error) spy.mockRejectedValue(answer);
    else spy.mockResolvedValue({ viewable: new Set(answer.viewable), unresolved: new Set(answer.unresolved) });
    return spy;
  };

  /** The cache arguments the contributions read passed to `withCache`: key, validator and store decision. */
  const contributionsCache = () => {
    const call = withCache.mock.calls.find(([key]) => String(key).endsWith(':contributions:v2'));
    return { validate: call?.[3] as (value: unknown) => boolean, shouldStore: call?.[4] as (value: unknown) => boolean };
  };

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    withCache.mockImplementation(async (key: string, _ttl: number, fetcher: () => Promise<unknown>) => (key.endsWith(':profile') ? searchable : fetcher()));
  });

  it('keeps an LF project only when the caller can view it, and a project outside the LF only when no v2 project has its slug', async () => {
    execute.mockResolvedValue({ rows: contributions });
    const access = stubProjectAccess({ viewable: ['kubernetes'], unresolved: ['outside-free', 'unflagged'] });

    const result = await service.getSection(req, CDP_ID, 'contributions');

    expect(access).toHaveBeenCalledWith(req, ['kubernetes', 'envoy', 'outside-free', 'outside-v2', 'unflagged']);
    expect(result).toEqual({
      ok: true,
      outcome: 'ok',
      value: {
        rows: [
          {
            projectName: 'Kubernetes',
            repositoryPath: 'kubernetes/kubernetes',
            source: 'github',
            codeActivities: 2100,
            firstActivityDate: '2018-06-01',
            lastActivityDate: '2026-10-30',
          },
          {
            projectName: 'Outside Free',
            repositoryPath: 'outside-free/outside-free',
            source: 'github',
            codeActivities: 90,
            firstActivityDate: '2019-03-04',
            lastActivityDate: '2026-10-28',
          },
        ],
      },
    });
    // Neither the slug nor the LF flag reaches the wire, and no person column is read.
    const wireRows = result.ok && 'rows' in result.value ? result.value.rows : [];
    for (const row of wireRows) {
      expect(Object.keys(row).sort()).toEqual(['codeActivities', 'firstActivityDate', 'lastActivityDate', 'projectName', 'repositoryPath', 'source']);
    }
    expect(execute.mock.calls[0][0]).toContain('CDP_COMPANY_CONTRIBUTIONS');
    expect(execute.mock.calls[0][0]).not.toMatch(/member_id|person|contributors|commits/i);
  });

  it('answers SECTION_COULD_NOT_VERIFY when the viewer check fails', async () => {
    execute.mockResolvedValue({ rows: contributions });
    stubProjectAccess(new Error('authorizer unavailable'));

    const result = await service.getSection(req, CDP_ID, 'contributions');

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });
  });

  it('reads LF projects only, uncached and with every row needing project#viewer, until the warehouse adds the new columns', async () => {
    execute.mockRejectedValueOnce(new Error("SQL compilation error: invalid identifier 'IS_LF_PROJECT'")).mockResolvedValueOnce({
      rows: [
        lfRow('outside-free', 'Outside Free', { IS_LF_PROJECT: null, FIRST_ACTIVITY_DATE: null }),
        lfRow('kubernetes', 'Kubernetes', { IS_LF_PROJECT: null, FIRST_ACTIVITY_DATE: null }),
      ],
    });
    stubProjectAccess({ viewable: ['kubernetes'], unresolved: ['outside-free'] });

    const result = await service.getSection(req, CDP_ID, 'contributions');

    expect(execute.mock.calls[1][0]).toMatch(/NULL AS is_lf_project/);
    // A project with an unknown flag is not treated as outside the LF, so only the viewable one is kept, with no first date.
    expect(result).toMatchObject({ ok: true, value: { rows: [{ projectName: 'Kubernetes', firstActivityDate: null }] } });
    const { shouldStore } = contributionsCache();
    expect(shouldStore({ rows: [], withoutNewColumns: true })).toBe(false);
    expect(shouldStore({ rows: [] })).toBe(true);
  });

  it('does not take an entry cached before the new columns for the current shape', async () => {
    execute.mockResolvedValue({ rows: [] });
    stubProjectAccess({ viewable: [], unresolved: [] });
    await service.getSection(req, CDP_ID, 'contributions');
    const { validate } = contributionsCache();
    const current = {
      projectSlug: 'kubernetes',
      isLfProject: true,
      projectName: 'Kubernetes',
      repositoryPath: null,
      source: null,
      codeActivities: 1,
      firstActivityDate: '2018-06-01',
      lastActivityDate: null,
    };

    expect(validate({ rows: [current] })).toBe(true);
    // The pre-change entry: a bare array of rows with contributors and commits, and neither the flag nor the first date.
    expect(validate([{ projectSlug: 'kubernetes', projectName: 'Kubernetes', contributors: 3, codeActivities: 1, commits: 1, lastActivityDate: null }])).toBe(
      false
    );
    expect(validate({ rows: [{ ...current, firstActivityDate: undefined }] })).toBe(false);
  });
});
