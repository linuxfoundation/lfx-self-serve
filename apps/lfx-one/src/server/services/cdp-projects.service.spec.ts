// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The shared `@lfx-one/shared/utils` barrel reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { withCache, execute, projectViewAccess } = vi.hoisted(() => ({ withCache: vi.fn(), execute: vi.fn(), projectViewAccess: vi.fn() }));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static getInstance() {
      return { execute };
    }
  },
}));
vi.mock('./cdp-company.service', () => ({
  CdpCompanyService: class {
    public projectViewAccess = (...args: unknown[]) => projectViewAccess(...args);
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
vi.mock('./valkey.service', () => ({
  buildCdpCompanyCacheKey: (cdpId: string, section: string) => `cdp-company:v1:${cdpId}:${section}`,
  valkeyService: { withCache },
}));

import { CdpProjectsService } from './cdp-projects.service';

import type { CdpProjectsRow, OrgLensProjectsResponse } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

const req = {} as Request;
const CDP_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const COMPANY = { cdpId: CDP_ID, name: 'Acme', creditEligible: true };

/** Every key the CDP Projects response may carry on the wire: exactly the account `OrgLensProjectsResponse` fields. */
const ALLOWED = {
  response: ['orgSlug', 'orgName', 'dataUpdatedAt', 'projects', 'maintainerRolesUnavailable', 'teamMembersUnavailable', 'organizations', 'rollUp'],
  project: [
    'slug',
    'name',
    'logoUrl',
    'foundation',
    'health',
    'healthOverallScore',
    'healthMaxScore',
    'healthCoveredCategoryCount',
    'healthMaintainer',
    'healthSecurity',
    'healthDevelopment',
    'technicalInfluence',
    'ecosystemInfluence',
    'influenceScore',
    'priorYearScore',
    'trend',
    'maintainers',
    'contributors',
    'participants',
    'commits1y',
    'changeDriver',
    'description',
    'metricsState',
    'noActivityYet',
    'organization',
  ],
  foundation: ['slug', 'name', 'logoUrl'],
  trend: ['deltaPct', 'technicalDeltaPct', 'ecosystemDeltaPct', 'direction', 'series'],
  person: ['id', 'name', 'avatarUrl'],
};

function row(overrides: Partial<CdpProjectsRow> = {}): CdpProjectsRow {
  return {
    PROJECT_ID: 'p-kube',
    PROJECT_SLUG: 'kubernetes',
    PROJECT_NAME: 'Kubernetes',
    PROJECT_LOGO_URL: 'https://logo/kube.svg',
    FOUNDATION_ID: 'f-cncf',
    FOUNDATION_SLUG: 'cncf',
    FOUNDATION_NAME: 'CNCF',
    FOUNDATION_LOGO_URL: 'https://logo/cncf.svg',
    TECHNICAL_INFLUENCE: 'contributing',
    ECOSYSTEM_INFLUENCE: 'participating',
    INFLUENCE_SCORE: 12.345,
    PRIOR_YEAR_SCORE: 10.04,
    DELTA_PCT: 22.96,
    TECHNICAL_DELTA_PCT: 5.55,
    ECOSYSTEM_DELTA_PCT: -1.04,
    TREND_DIRECTION: 'up',
    COMBINED_SCORE_SERIES: '[1.04, 2.26, "x", 3]',
    DBT_RUN_AT: '2026-12-01T06:00:00.000Z',
    HEALTH_SCORE_CATEGORY_V2: 'Healthy',
    COVERED_CATEGORY_COUNT_V2: 3,
    HEALTH_MAX_SCORE_V2: 100,
    HEALTH_OVERALL_SCORE_V2: 81,
    HEALTH_MAINTAINER_V2: 30,
    HEALTH_SECURITY_V2: 28,
    HEALTH_DEVELOPMENT_V2: 23,
    DESCRIPTION: 'Container orchestration.',
    CONTRIBUTORS_COUNT: 3,
    PARTICIPANTS_COUNT: 2,
    IS_LF_PROJECT: true,
    ...overrides,
  };
}

function expectOnlyAllowedKeys(response: OrgLensProjectsResponse): void {
  expect(Object.keys(response).filter((key) => !ALLOWED.response.includes(key))).toEqual([]);
  for (const project of response.projects) {
    expect(Object.keys(project).filter((key) => !ALLOWED.project.includes(key))).toEqual([]);
    expect(Object.keys(project.foundation).filter((key) => !ALLOWED.foundation.includes(key))).toEqual([]);
    expect(Object.keys(project.trend).filter((key) => !ALLOWED.trend.includes(key))).toEqual([]);
    for (const person of [...project.maintainers, ...project.contributors, ...project.participants]) {
      expect(Object.keys(person).sort()).toEqual([...ALLOWED.person].sort());
      expect(person.name).toBe('');
      expect(person.avatarUrl).toBe('');
    }
  }
}

describe('CdpProjectsService', () => {
  const service = new CdpProjectsService();

  beforeEach(() => {
    withCache.mockReset();
    execute.mockReset();
    projectViewAccess.mockReset();
    withCache.mockImplementation(async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => fetcher());
  });

  it('reads the CDP rows by CDP id in rank order, cached in the CDP namespace, with no person column', async () => {
    execute.mockResolvedValue({ rows: [row()] });
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set() });

    await service.getProjects(req, COMPANY);

    const [sql, binds, options] = execute.mock.calls[0];
    expect(sql).toMatch(/FROM \S+\.CDP_PROJECTS\s+WHERE CDP_ID = \?\s+ORDER BY PROJECT_RANK ASC, PROJECT_NAME ASC, PROJECT_SLUG ASC\s+LIMIT 50\s*$/);
    expect(sql).not.toMatch(/\b(ACCOUNT_ID|MEMBER_ID|PARTICIPANT_(ID|NAME|AVATAR_URL)|MAINTAINER_(NAME|AVATAR_URL))\b/);
    expect(binds).toEqual([CDP_ID]);
    expect(options).toEqual({ expectMissingObject: 'CDP_PROJECTS', expectInvalidIdentifier: 'IS_LF_PROJECT' });
    expect(withCache.mock.calls[0][0]).toBe(`cdp-company:v1:${CDP_ID}:projects:v2`);
  });

  it('maps a row exactly as the account page does, with counts as anonymous people and no maintainers', async () => {
    execute.mockResolvedValue({ rows: [row()] });
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set() });

    const result = await service.getProjects(req, COMPANY);

    expect(result).toEqual({
      ok: true,
      outcome: 'ok',
      value: {
        orgSlug: CDP_ID,
        orgName: 'Acme',
        dataUpdatedAt: '2026-12-01T06:00:00.000Z',
        projects: [
          {
            slug: 'kubernetes',
            name: 'Kubernetes',
            logoUrl: 'https://logo/kube.svg',
            foundation: { slug: 'cncf', name: 'CNCF', logoUrl: 'https://logo/cncf.svg' },
            health: 'healthy',
            healthOverallScore: 81,
            healthMaxScore: 100,
            healthCoveredCategoryCount: 3,
            healthMaintainer: 30,
            healthSecurity: 28,
            healthDevelopment: 23,
            technicalInfluence: 'contributing',
            ecosystemInfluence: 'participating',
            influenceScore: 12.3,
            priorYearScore: 10,
            trend: { deltaPct: 23, technicalDeltaPct: 5.6, ecosystemDeltaPct: -1, direction: 'up', series: [1, 2.3, 3] },
            maintainers: [],
            contributors: [
              { id: 'kubernetes:contributor:0', name: '', avatarUrl: '' },
              { id: 'kubernetes:contributor:1', name: '', avatarUrl: '' },
              { id: 'kubernetes:contributor:2', name: '', avatarUrl: '' },
            ],
            participants: [
              { id: 'kubernetes:participant:0', name: '', avatarUrl: '' },
              { id: 'kubernetes:participant:1', name: '', avatarUrl: '' },
            ],
            commits1y: 0,
            changeDriver: { label: 'Not calculated yet', direction: 'flat' },
            description: 'Container orchestration.',
            metricsState: 'full',
          },
        ],
      },
    });
    if (result.ok) expectOnlyAllowedKeys(result.value);
  });

  it('keeps only the projects the caller passes project#viewer on, checked once per request', async () => {
    execute.mockResolvedValue({
      rows: [row(), row({ PROJECT_SLUG: 'envoy', PROJECT_NAME: 'Envoy', DBT_RUN_AT: '2026-12-02T06:00:00.000Z', CONTRIBUTORS_COUNT: 9 })],
    });
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set() });

    const result = await service.getProjects(req, COMPANY);

    expect(projectViewAccess).toHaveBeenCalledTimes(1);
    expect(projectViewAccess).toHaveBeenCalledWith(req, ['kubernetes', 'envoy']);
    expect(result.ok && result.value.projects.map((project) => project.slug)).toEqual(['kubernetes']);
    // The build time of the rows the caller sees, never of a hidden one.
    expect(result.ok && result.value.dataUpdatedAt).toBe('2026-12-01T06:00:00.000Z');
    if (result.ok) expectOnlyAllowedKeys(result.value);
  });

  it('keeps a project outside the LF that no v2 project has the slug of, without a viewer check on it', async () => {
    execute.mockResolvedValue({
      rows: [
        row(),
        row({ PROJECT_SLUG: 'posthog', PROJECT_NAME: 'PostHog', FOUNDATION_ID: '__outside_lf__', FOUNDATION_SLUG: '__outside_lf__', IS_LF_PROJECT: false }),
      ],
    });
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set(['posthog']) });

    const result = await service.getProjects(req, COMPANY);

    expect(result.ok && result.value.projects.map((project) => [project.slug, project.foundation.slug])).toEqual([
      ['kubernetes', 'cncf'],
      ['posthog', 'outside-lf'],
    ]);
  });

  it.each([
    ['a project outside the LF that a v2 project has the slug of, which the caller cannot view', { IS_LF_PROJECT: false }, new Set<string>()],
    ['an LF project no v2 project has the slug of', { IS_LF_PROJECT: true }, new Set(['envoy'])],
    ['a project with an unknown LF flag no v2 project has the slug of', { IS_LF_PROJECT: null }, new Set(['envoy'])],
  ])('hides %s', async (_label, overrides, unresolved) => {
    execute.mockResolvedValue({ rows: [row({ PROJECT_SLUG: 'envoy', PROJECT_NAME: 'Envoy', ...overrides })] });
    projectViewAccess.mockResolvedValue({ viewable: new Set(), unresolved });

    const result = await service.getProjects(req, COMPANY);

    expect(result.ok && result.value.projects).toEqual([]);
  });

  it('answers SECTION_COULD_NOT_VERIFY when the viewer check fails', async () => {
    execute.mockResolvedValue({ rows: [row()] });
    projectViewAccess.mockRejectedValue(new Error('authorizer unavailable'));

    const result = await service.getProjects(req, COMPANY);

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_VERIFY', outcome: 'could_not_verify' });
  });

  it('answers SECTION_COULD_NOT_LOAD for a table not built yet, and never stores that answer', async () => {
    execute.mockRejectedValue(new Error("SQL compilation error: Object 'ANALYTICS.PLATINUM_LFX_ONE.CDP_PROJECTS' does not exist or not authorized."));

    const result = await service.getProjects(req, COMPANY);

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD', outcome: 'could_not_load' });
    expect(projectViewAccess).not.toHaveBeenCalled();
    const storable = withCache.mock.calls[0][4] as (value: { rows: unknown }) => boolean;
    expect(storable({ rows: null })).toBe(false);
    expect(storable({ rows: [] })).toBe(true);
  });

  describe('before the warehouse build adds IS_LF_PROJECT', () => {
    const missingFlag = new Error("Snowflake query execution failed: SQL compilation error: error line 5 at position 8\ninvalid identifier 'IS_LF_PROJECT'");

    it('reads the LF projects without the flag, each behind project#viewer, and never stores them', async () => {
      const fetched: unknown[] = [];
      withCache.mockImplementation(async (_key: string, _ttl: number, fetcher: () => Promise<unknown>) => {
        const value = await fetcher();
        fetched.push(value);
        return value;
      });
      execute
        .mockRejectedValueOnce(missingFlag)
        .mockResolvedValueOnce({ rows: [row({ IS_LF_PROJECT: null }), row({ PROJECT_SLUG: 'envoy', PROJECT_NAME: 'Envoy', IS_LF_PROJECT: null })] });
      projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set(['envoy']) });

      const result = await service.getProjects(req, COMPANY);

      expect(result.ok && result.value.projects.map((project) => project.slug)).toEqual(['kubernetes']);
      expect(execute).toHaveBeenCalledTimes(2);
      expect(execute.mock.calls[1][0]).toMatch(/,\s*NULL AS IS_LF_PROJECT\s+FROM \S+\.CDP_PROJECTS\s+WHERE CDP_ID = \?/);
      const storable = withCache.mock.calls[0][4] as (value: unknown) => boolean;
      expect(fetched).toHaveLength(1);
      expect(storable(fetched[0])).toBe(false);
    });

    it('still fails closed when another column is missing', async () => {
      execute.mockRejectedValue(new Error("SQL compilation error: invalid identifier 'PROJECT_RANK'"));

      const result = await service.getProjects(req, COMPANY);

      expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD', outcome: 'could_not_load' });
      expect(execute).toHaveBeenCalledTimes(1);
    });
  });

  it('answers SECTION_COULD_NOT_LOAD when the read fails', async () => {
    execute.mockRejectedValue(new Error('warehouse down'));

    const result = await service.getProjects(req, COMPANY);

    expect(result).toEqual({ ok: false, status: 503, code: 'SECTION_COULD_NOT_LOAD', outcome: 'could_not_load' });
  });

  it.each([
    ['NaN', Number.NaN, 0],
    ['Infinity', Number.POSITIVE_INFINITY, 0],
    ['a negative count', -3, 0],
    ['a fractional count', 2.7, 2],
    ['null', null, 0],
  ])('builds placeholders from %s as a finite non-negative integer', async (_label, count, expected) => {
    execute.mockResolvedValue({ rows: [row({ CONTRIBUTORS_COUNT: count, PARTICIPANTS_COUNT: count })] });
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set() });

    const result = await service.getProjects(req, COMPANY);

    const [project] = result.ok ? result.value.projects : [];
    expect(project?.contributors).toHaveLength(expected);
    expect(project?.participants).toHaveLength(expected);
  });

  it('answers an empty list for a company with no listed project', async () => {
    execute.mockResolvedValue({ rows: [] });
    projectViewAccess.mockResolvedValue({ viewable: new Set(), unresolved: new Set() });

    const result = await service.getProjects(req, COMPANY);

    expect(result.ok && result.value.projects).toEqual([]);
  });
});
