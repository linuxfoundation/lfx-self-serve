// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// The helper chain reaches Angular's partially-compiled @angular/common, so the JIT compiler is loaded first.
import '@angular/compiler';

import { CDP_OVERVIEW_COMPANY_LOCALS_KEY, CDP_VIEW_OUTCOME_LOCALS_KEY } from '@lfx-one/shared/constants';
import type { OrgAllEmployeeDetail, OrgContributorsResponse, SnowflakeQueryOptions } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, projectViewAccess } = vi.hoisted(() => ({ execute: vi.fn(), projectViewAccess: vi.fn() }));

vi.mock('../services/snowflake.service', () => ({
  SnowflakeService: { getInstance: () => ({ execute }) },
}));
// No cache: every request reaches the warehouse.
vi.mock('../services/valkey.service', () => ({
  withOrgCache: <T>(_key: string, _sub: string, _ttl: number, fetcher: () => Promise<T>) => fetcher(),
  withOrgCompactCache: <T>(_key: string, _sub: string, _ttl: number, fetcher: () => Promise<T>) => fetcher(),
}));
vi.mock('../services/cdp-company.service', () => ({
  CdpCompanyService: class {
    public projectViewAccess = (...args: unknown[]) => projectViewAccess(...args);
  },
}));
vi.mock('../services/logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

import { CdpPeopleController } from './cdp-people.controller';

const COMPANY = { cdpId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', name: 'Acme' };
const QUERY = { timeRange: '730d', projectScope: 'all', commitScope: 'all', metric: 'commits', teamMembers: 'include' };

/**
 * The company's projects: viewable LF, hidden LF, listed outside the LF with no v2 project, and one Insights has not
 * classified (not outside the LF) with no v2 project either.
 */
const PROJECTS = [
  { PROJECT_ID: 'p-kube', PROJECT_SLUG: 'kubernetes', IS_OUTSIDE_LF: false },
  { PROJECT_ID: 'p-hidden', PROJECT_SLUG: 'hidden-project', IS_OUTSIDE_LF: false },
  { PROJECT_ID: 'p-outside', PROJECT_SLUG: 'outside-project', IS_OUTSIDE_LF: true },
  { PROJECT_ID: 'p-unflagged', PROJECT_SLUG: 'unflagged-project', IS_OUTSIDE_LF: false },
];

function contributorRow(projectId: string, commits: number, personKey = 'person-1') {
  const project = PROJECTS.find((row) => row.PROJECT_ID === projectId)!;
  return {
    PERSON_KEY: personKey,
    PROJECT_ID: projectId,
    LFID: null,
    LF_USERNAME: null,
    CDP_MEMBER_ID: 'member-1',
    DISPLAY_NAME: 'Ada Lovelace',
    TITLE: null,
    PROJECT_NAME: `Project ${projectId}`,
    PROJECT_SLUG: project.PROJECT_SLUG,
    FOUNDATION_ID: `f-${projectId}`,
    FOUNDATION_NAME: `Foundation ${projectId}`,
    FOUNDATION_SLUG: null,
    COMMITS: commits,
    MERGED_COMMITS: commits,
    CODE_ACTIVITIES: commits,
    LAST_ACTIVE_DATE: '2026-11-30',
  };
}

function codeRow(projectId: string, commits: number) {
  return {
    ACCOUNT_ID: COMPANY.cdpId,
    PERSON_KEY: 'person-1',
    PROJECT_ID: projectId,
    PROJECT_NAME: `Project ${projectId}`,
    FOUNDATION_ID: 'f-1',
    FOUNDATION_NAME: 'Foundation',
    TOTAL_COMMITS: commits,
    PROJECT_COMMITS: commits,
    LAST_ACTIVITY_DATE: '2026-11-30',
  };
}

function warehouse(sql: string): unknown[] {
  if (sql.includes('BOOLAND_AGG(IS_OUTSIDE_LF)')) return PROJECTS;
  if (sql.includes('GROUP BY person_key, project_id')) {
    return [
      contributorRow('p-hidden', 50),
      contributorRow('p-kube', 20),
      contributorRow('p-outside', 10),
      contributorRow('p-unflagged', 5),
      contributorRow('p-hidden', 9, 'person-hidden'),
    ];
  }
  if (sql.includes('CDP_PEOPLE_CODE_CONTRIBUTIONS')) return [codeRow('p-hidden', 7), codeRow('p-kube', 3), codeRow('p-outside', 2)];
  return [];
}

async function run(handler: 'getContributors' | 'getEmployeeDetail', query: Record<string, string> = QUERY) {
  const res = {
    locals: { [CDP_OVERVIEW_COMPANY_LOCALS_KEY]: COMPANY } as Record<string, unknown>,
    status: vi.fn().mockReturnThis(),
    json: vi.fn(),
  };
  const next = vi.fn();
  const req = { query, params: { personKey: 'person-1' } } as unknown as Request;
  await new CdpPeopleController()[handler](req, res as unknown as Response, next as unknown as NextFunction);
  return { res, next, body: res.json.mock.calls[0]?.[0] };
}

describe('CdpPeopleController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    execute.mockImplementation(async (sql: string) => ({ rows: warehouse(sql) }));
    projectViewAccess.mockResolvedValue({ viewable: new Set(['kubernetes']), unresolved: new Set(['outside-project', 'unflagged-project']) });
  });

  describe('maintainers filter (lfx-self-serve#7359)', () => {
    it('rejects an unknown maintainers value with a 400 naming the field, before any read', async () => {
      const { next } = await run('getContributors', { ...QUERY, maintainers: 'bogus' });

      expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400 });
      expect((next.mock.calls[0][0] as Error).message).toContain('maintainers');
      expect(execute).not.toHaveBeenCalled();
    });

    it('accepts maintainers=only and lists nobody when no maintainer role is read', async () => {
      const { next, body } = await run('getContributors', { ...QUERY, maintainers: 'only' });

      expect(next).not.toHaveBeenCalled();
      expect((body as OrgContributorsResponse).contributors).toEqual([]);
    });
  });

  describe('project visibility', () => {
    it('keeps a Contributors project row only when the caller views it, or when the Projects page lists it outside the LF with no v2 project', async () => {
      const { res, next, body } = await run('getContributors');
      const response = body as OrgContributorsResponse;

      expect(next).not.toHaveBeenCalled();
      expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('ok');
      expect(projectViewAccess).toHaveBeenCalledWith(expect.anything(), ['kubernetes', 'hidden-project', 'outside-project', 'unflagged-project']);
      expect(response.projects.map((row) => row.projectId)).toEqual(['p-kube', 'p-outside']);
      expect(response.projectOptions.map((option) => option.projectId).sort()).toEqual(['p-kube', 'p-outside']);
      expect(response.foundationOptions.map((option) => option.foundationId).sort()).toEqual(['f-p-kube', 'f-p-outside']);
      // The most active project is the most active one the caller may see; a person with no project left is not listed;
      // the counts are not filtered.
      expect(response.contributors).toEqual([
        expect.objectContaining({ personKey: 'person-1', mostActiveProjectName: 'Project p-kube', commits: 85, projectsCount: 4 }),
      ]);
      expect(response.stats.projects).toBe(4);
      expect(JSON.stringify(response)).not.toMatch(/p-hidden|p-unflagged|person-hidden/);
    });

    it('names a contributor with no name by their LF username, else as an unknown member, never by member id', async () => {
      execute.mockImplementation(async (sql: string) => {
        if (sql.includes('GROUP BY person_key, project_id')) {
          return {
            rows: [
              { ...contributorRow('p-kube', 3, 'person-2'), DISPLAY_NAME: null, LF_USERNAME: 'adal', CDP_MEMBER_ID: 'member-2' },
              { ...contributorRow('p-kube', 2, 'person-3'), DISPLAY_NAME: null, LF_USERNAME: null, CDP_MEMBER_ID: 'member-3' },
            ],
          };
        }
        return { rows: warehouse(sql) };
      });

      const response = (await run('getContributors')).body as OrgContributorsResponse;

      expect(response.contributors.map((person) => [person.personKey, person.displayName])).toEqual([
        ['person-2', 'adal'],
        ['person-3', 'Unknown member'],
      ]);
    });

    it("keeps a person detail's code row only for a project the caller may see; the total is not filtered", async () => {
      const { body } = await run('getEmployeeDetail', {});
      const detail = body as OrgAllEmployeeDetail;

      expect(detail.code.map((project) => project.projectId)).toEqual(['p-kube', 'p-outside']);
      expect(detail.totalCommits).toBe(12);
    });

    it.each(['getContributors', 'getEmployeeDetail'] as const)('%s answers 503 SECTION_COULD_NOT_VERIFY when the viewer check fails', async (handler) => {
      projectViewAccess.mockRejectedValue(new Error('authorizer down'));

      const { res, next } = await run(handler, handler === 'getContributors' ? QUERY : {});

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_VERIFY' });
      expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_verify');
    });
  });

  describe('a CDP table not built yet', () => {
    const missing = (table: string) => new Error(`SQL compilation error:\nObject 'ANALYTICS.PLATINUM_LFX_ONE.${table}' does not exist or not authorized.`);

    it.each([
      ['getContributors', 'CDP_PEOPLE_CONTRIBUTORS_DAILY'],
      ['getEmployeeDetail', 'CDP_PEOPLE_CODE_CONTRIBUTIONS'],
    ] as const)('%s answers 503 SECTION_COULD_NOT_LOAD, named to the breaker as expected (%s)', async (handler, table) => {
      execute.mockImplementation(async (sql: string) => {
        if (sql.includes(table)) throw missing(table);
        return { rows: warehouse(sql) };
      });

      const { res, next } = await run(handler, handler === 'getContributors' ? QUERY : {});

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_LOAD' });
      expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_load');
      expect(projectViewAccess).not.toHaveBeenCalled();
      const reads = (execute.mock.calls as [string, unknown[], SnowflakeQueryOptions | undefined][]).filter(([sql]) => sql.includes(table));
      expect(reads.length).toBeGreaterThan(0);
      for (const [, , options] of reads) expect([options?.expectMissingObject].flat()).toContain(table);
    });

    it('answers 503 SECTION_COULD_NOT_LOAD when the project list cannot be read', async () => {
      execute.mockImplementation(async (sql: string) => {
        if (sql.includes('BOOLAND_AGG(IS_OUTSIDE_LF)')) throw missing('CDP_PEOPLE_CONTRIBUTORS_DAILY');
        return { rows: warehouse(sql) };
      });

      const { res } = await run('getContributors');

      expect(res.status).toHaveBeenCalledWith(503);
      expect(res.json).toHaveBeenCalledWith({ code: 'SECTION_COULD_NOT_LOAD' });
      expect(res.locals[CDP_VIEW_OUTCOME_LOCALS_KEY]).toBe('could_not_load');
    });
  });
});
