// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('CdpCompanyService Meetings and Groups follow their flag', () => {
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
  const sectionReads = () => withCache.mock.calls.map((call) => call[0]).filter((key) => key !== `${CDP_ID}:profile`);

  beforeEach(() => {
    withCache.mockReset();
    withCache.mockImplementation(async (key: string) => rowsByKey[key]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('serves the rows, flag on', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_MEETINGS_GROUPS', 'true');

    const meetings = await service.getSection(req, CDP_ID, 'meetings');
    const groups = await service.getSection(req, CDP_ID, 'groups');

    expect(meetings).toMatchObject({ ok: true, value: { rows: [{ projectName: 'Proj', meetingType: 'TSC', attendance: 12 }] } });
    expect(groups).toMatchObject({ ok: true, value: { rows: [{ committeeName: 'TSC', projectName: 'Proj', activeSeats: 5 }] } });
  });

  it('refuses with SECTION_OFF_BY_DESIGN and reads no section data, flag off', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_MEETINGS_GROUPS', 'false');

    const results = [await service.getSection(req, CDP_ID, 'meetings'), await service.getSection(req, CDP_ID, 'groups')];

    for (const result of results) {
      expect(result).toEqual({ ok: false, status: 403, code: 'SECTION_OFF_BY_DESIGN', outcome: 'off_by_design' });
    }
    expect(sectionReads()).toEqual([]);
  });

  it('lists every other page as on, and the Overview, Projects, Meetings and Groups by their flags', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_MEETINGS_GROUPS', 'false');
    vi.stubEnv('LFX_ORG_LENS_CDP_OVERVIEW', 'true');
    vi.stubEnv('LFX_ORG_LENS_CDP_PROJECTS', 'true');

    const result = await service.getPage(req, CDP_ID);

    const sections = result.ok && 'sections' in result.value ? result.value.sections : [];
    expect(sections.find((section) => section.key === 'overview')?.state).toBe('on');
    expect(sections.find((section) => section.key === 'projects')?.state).toBe('on');
    expect(sections.find((section) => section.key === 'contributions')?.state).toBe('on');
    expect(sections.find((section) => section.key === 'meetings')?.state).toBe('off-by-design');
  });

  it('reports the Overview and Projects off by design while their flags are unset', async () => {
    const result = await service.getPage(req, CDP_ID);

    const sections = result.ok && 'sections' in result.value ? result.value.sections : [];
    expect(sections.find((section) => section.key === 'overview')?.state).toBe('off-by-design');
    expect(sections.find((section) => section.key === 'projects')?.state).toBe('off-by-design');
    expect(sections.find((section) => section.key === 'contributions')?.state).toBe('on');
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

  const contributions = [
    {
      PROJECT_SLUG: 'kubernetes',
      PROJECT_NAME: ' Kubernetes ',
      REPOSITORY_PATH: 'kubernetes/kubernetes',
      SOURCE: 'github',
      CONTRIBUTORS: 320,
      CODE_ACTIVITIES: 2100,
      COMMITS: 1800,
      LAST_ACTIVITY_DATE: '2026-10-30',
    },
    {
      PROJECT_SLUG: 'envoy',
      PROJECT_NAME: 'Envoy',
      REPOSITORY_PATH: 'envoyproxy/envoy',
      SOURCE: 'github',
      CONTRIBUTORS: 40,
      CODE_ACTIVITIES: 90,
      COMMITS: 80,
      LAST_ACTIVITY_DATE: '2026-10-28',
    },
  ];

  const stubViewerCheck = (answer: Set<string> | Error) => {
    const spy = vi.spyOn(
      service as unknown as { viewableProjectSlugs: (req: Request, slugs: readonly string[]) => Promise<Set<string>> },
      'viewableProjectSlugs'
    );
    if (answer instanceof Error) spy.mockRejectedValue(answer);
    else spy.mockResolvedValue(answer);
    return spy;
  };

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    withCache.mockImplementation(async (key: string, _ttl: number, fetcher: () => Promise<unknown>) => (key.endsWith(':profile') ? searchable : fetcher()));
  });

  it('returns only the projects the caller can view, with no person column read', async () => {
    execute.mockResolvedValue({ rows: contributions });
    const viewer = stubViewerCheck(new Set(['kubernetes']));

    const result = await service.getSection(req, CDP_ID, 'contributions');

    expect(viewer).toHaveBeenCalledWith(req, ['kubernetes', 'envoy']);
    expect(result).toEqual({
      ok: true,
      outcome: 'ok',
      value: {
        rows: [
          {
            projectName: 'Kubernetes',
            repositoryPath: 'kubernetes/kubernetes',
            source: 'github',
            contributors: 320,
            codeActivities: 2100,
            commits: 1800,
            lastActivityDate: '2026-10-30',
          },
        ],
      },
    });
    expect(execute.mock.calls[0][0]).toContain('CDP_COMPANY_CONTRIBUTIONS');
    expect(execute.mock.calls[0][0]).not.toMatch(/member_id|person/i);
  });

  it('answers SECTION_COULD_NOT_VERIFY when the viewer check fails', async () => {
    execute.mockResolvedValue({ rows: contributions });
    stubViewerCheck(new Error('authorizer unavailable'));

    const result = await service.getSection(req, CDP_ID, 'contributions');

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });
  });
});
