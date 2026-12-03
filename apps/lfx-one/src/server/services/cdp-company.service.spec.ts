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

import type { CdpAudienceAnswer } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

const req = {} as Request;
const STAFF: CdpAudienceAnswer = { status: 'in', lfStaff: true };
const NON_STAFF: CdpAudienceAnswer = { status: 'in', lfStaff: false };
const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const OTHER_CDP_ID = '9b2c5e1a-7d44-4f0e-8a31-6c1d2e3f4a55';

describe('CdpCompanyService.getPage redirects', () => {
  const service = new CdpCompanyService();

  beforeEach(() => {
    withCache.mockReset();
  });

  it('answers a CDP redirect to the requested id itself as no company, read or cached', async () => {
    withCache.mockResolvedValue({ kind: 'redirect', targetKind: 'cdp', targetId: CDP_ID.toUpperCase() });

    const result = await service.getPage(req, STAFF, CDP_ID);

    expect(result.ok).toBe(false);
  });

  it('follows a CDP redirect to another company, lowercased', async () => {
    withCache.mockResolvedValue({ kind: 'redirect', targetKind: 'cdp', targetId: OTHER_CDP_ID.toUpperCase() });

    const result = await service.getPage(req, STAFF, CDP_ID);

    expect(result).toEqual({ ok: true, value: { redirect: { kind: 'cdp', target: OTHER_CDP_ID } }, outcome: 'redirect' });
  });
});

describe('CdpCompanyService small groups (1 contributor) are shown to LF staff only', () => {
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
      contributors730d: 1,
      activities730d: 277,
    },
  };

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    withCache.mockResolvedValue(smallGroup);
  });

  it('opens the page for LF staff', async () => {
    const result = await service.getPage(req, STAFF, CDP_ID);

    expect(result.ok && 'state' in result.value ? result.value.state : null).toBe('ok');
  });

  it('answers a caller who is not LF staff the not-enough-activity page, without sections', async () => {
    const result = await service.getPage(req, NON_STAFF, CDP_ID);

    expect(result.ok && 'state' in result.value ? [result.value.state, result.value.sections] : null).toEqual(['not-enough-activity', []]);
  });

  it('serves the dashboard counts to LF staff and answers a caller who is not LF staff no section', async () => {
    const staff = await service.getSection(req, STAFF, CDP_ID, 'dashboard');
    const other = await service.getSection(req, NON_STAFF, CDP_ID, 'dashboard');

    expect(staff).toMatchObject({ ok: true, value: { contributors730d: 1, activities730d: 277 } });
    expect(other.ok).toBe(false);
  });

  it('links a small group for LF staff only', async () => {
    execute.mockResolvedValue({ rows: [{ CDP_ID: CDP_ID }] });

    await service.filterAddressableCdpIds([CDP_ID], false);
    await service.filterAddressableCdpIds([CDP_ID], true);

    expect(execute.mock.calls.map((call) => call[1][0])).toEqual([false, true]);
    expect(execute.mock.calls[0][0]).toContain('(is_searchable OR NOT has_activity_730d OR (? AND is_small_group))');
    // A build without the new column fails the read without counting toward the shared circuit breaker.
    expect(execute.mock.calls[0][2]).toMatchObject({ expectInvalidIdentifier: 'IS_SMALL_GROUP' });
  });

  it('maps a small group warehouse row: counts kept for LF staff, none for anyone else', async () => {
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
          CONTRIBUTORS_730D: 1,
          ACTIVITIES_730D: 277,
        },
      ],
    });

    const staff = await service.getSection(req, STAFF, CDP_ID, 'dashboard');
    const other = await service.getSection(req, NON_STAFF, CDP_ID, 'dashboard');

    expect(staff).toMatchObject({ ok: true, value: { contributors730d: 1, activities730d: 277 } });
    expect(other.ok).toBe(false);
    expect(execute.mock.calls[0][0]).toContain('is_small_group');
    expect(execute.mock.calls[0][2]).toMatchObject({ expectInvalidIdentifier: 'IS_SMALL_GROUP' });
  });

  it('reads a profile cached before the small-group shape existed as a miss', async () => {
    await service.getPage(req, STAFF, CDP_ID);

    const accept = withCache.mock.calls[0][3] as (value: unknown) => boolean;
    const current = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false, isSmallGroup: true } };
    const oldShape = { kind: 'profile', profile: { name: 'Solo Co', isSearchable: false } };

    expect(accept(current)).toBe(true);
    expect(accept(oldShape)).toBe(false);
  });
});

describe('CdpCompanyService Meetings and Groups are LF staff only', () => {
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
      contributors730d: 12,
      activities730d: 900,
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

  it('refuses a caller who is not LF staff with SECTION_NO_ACCESS and reads no section data, flag on', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_MEETINGS_GROUPS', 'true');

    const meetings = await service.getSection(req, NON_STAFF, CDP_ID, 'meetings');
    const groups = await service.getSection(req, NON_STAFF, CDP_ID, 'groups');

    expect(meetings).toEqual({ ok: false, status: 403, code: 'SECTION_NO_ACCESS', outcome: 'no_access' });
    expect(groups).toEqual({ ok: false, status: 403, code: 'SECTION_NO_ACCESS', outcome: 'no_access' });
    expect(sectionReads()).toEqual([]);
  });

  it('serves the rows to LF staff, flag on', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_MEETINGS_GROUPS', 'true');

    const meetings = await service.getSection(req, STAFF, CDP_ID, 'meetings');
    const groups = await service.getSection(req, STAFF, CDP_ID, 'groups');

    expect(meetings).toMatchObject({ ok: true, value: { rows: [{ projectName: 'Proj', meetingType: 'TSC', attendance: 12 }] } });
    expect(groups).toMatchObject({ ok: true, value: { rows: [{ committeeName: 'TSC', projectName: 'Proj', activeSeats: 5 }] } });
  });

  it('refuses everyone with SECTION_OFF_BY_DESIGN and reads no section data, flag off', async () => {
    vi.stubEnv('LFX_ORG_LENS_CDP_MEETINGS_GROUPS', 'false');

    const results = [await service.getSection(req, STAFF, CDP_ID, 'meetings'), await service.getSection(req, NON_STAFF, CDP_ID, 'groups')];

    for (const result of results) {
      expect(result).toEqual({ ok: false, status: 403, code: 'SECTION_OFF_BY_DESIGN', outcome: 'off_by_design' });
    }
    expect(sectionReads()).toEqual([]);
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
      contributors730d: 79,
      activities730d: 329347,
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
    withCache.mockImplementation(async (key: string, _ttl: number, fetcher: () => Promise<unknown>) =>
      key.endsWith(':profile') ? searchable : fetcher()
    );
  });

  it('returns only the projects the caller can view, with no person column read', async () => {
    execute.mockResolvedValue({ rows: contributions });
    const viewer = stubViewerCheck(new Set(['kubernetes']));

    const result = await service.getSection(req, STAFF, CDP_ID, 'contributions');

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

    const result = await service.getSection(req, STAFF, CDP_ID, 'contributions');

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });
  });
});
