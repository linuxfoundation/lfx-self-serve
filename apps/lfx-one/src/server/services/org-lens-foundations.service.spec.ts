// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, withOrgCache } = vi.hoisted(() => ({
  execute: vi.fn(),
  // Pass-through that keeps the `storable` predicate the service hands over, so a test can ask it.
  withOrgCache: vi.fn<
    (accountId: string, key: string, ttl: number, fetcher: () => Promise<unknown>, accept?: unknown, storable?: (value: unknown) => boolean) => Promise<unknown>
  >(async (...args) => args[3]()),
}));

// The utils barrel pulls Angular into this plain-Node run; the real range helpers are what run here.
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
}));
vi.mock('./valkey.service', () => ({ withOrgCache }));
vi.mock('./snowflake.service', () => ({ SnowflakeService: { getInstance: () => ({ execute }) } }));
vi.mock('./logger.service', () => ({ logger: { warning: vi.fn(), info: vi.fn(), debug: vi.fn(), error: vi.fn() } }));

const { OrgLensFoundationsService } = await import('./org-lens-foundations.service');

const MISSING_ROLES = "SQL compilation error:\nObject 'ANALYTICS.PLATINUM_LFX_ONE.ORG_MAINTAINER_ROLES' does not exist or not authorized.";

function projectRow(projectId: string, isLf: boolean): Record<string, unknown> {
  return {
    ACCOUNT_ID: 'acc-1',
    ACCOUNT_NAME: 'Acme',
    FOUNDATION_ID: 'cncf',
    FOUNDATION_SLUG: 'cncf',
    FOUNDATION_NAME: 'CNCF',
    ROW_KIND: 'member',
    PROJECT_ID: projectId,
    PROJECT_SLUG: projectId,
    PROJECT_NAME: projectId,
    PROJECT_IS_LF_PROJECT: isLf,
    PROJECT_INFLUENCE_MAX_BUCKET: 'Leading',
    PROJECT_TECHNICAL_INFLUENCE: 'Participating',
  };
}

describe('OrgLensFoundationsService maintainer roles (lfx-self-serve#4482)', () => {
  beforeEach(() => {
    execute.mockReset();
    withOrgCache.mockClear();
  });

  it('reads LF roles over the last 2 years on their own, binding the account then 730 days', async () => {
    execute.mockImplementation(async (sql: string) =>
      sql.includes('ORG_MAINTAINER_ROLES')
        ? {
            rows: [
              { PROJECT_ID: 'lf-project', MAINTAINER_ROLES: 4 },
              { PROJECT_ID: 'non-lf-project', MAINTAINER_ROLES: 9 },
            ],
          }
        : { rows: [projectRow('lf-project', true), projectRow('non-lf-project', false)] }
    );

    const response = await new OrgLensFoundationsService().getFoundationsAndProjects('acc-1');

    expect(response.rows[0]?.projects.map((project) => [project.projectId, project.maintainers])).toEqual([
      ['lf-project', 4],
      ['non-lf-project', 0],
    ]);
    const [rolesSql, rolesBinds] = execute.mock.calls.find(([sql]) => String(sql).includes('ORG_MAINTAINER_ROLES'))!;
    expect(rolesSql).toContain('IS_LF_PROJECT = TRUE');
    expect(rolesBinds).toEqual(['acc-1', 730]);
    const [mainSql, mainBinds] = execute.mock.calls.find(([sql]) => String(sql).includes('ORG_LENS_FOUNDATIONS_AND_PROJECTS'))!;
    expect(mainSql).not.toContain('ORG_MAINTAINER_ROLES');
    expect(mainSql).toMatch(/p\.TECH_INFLUENCE_NORMALIZED\s+AS PROJECT_TECHNICAL_INFLUENCE/);
    expect(mainBinds).toEqual(['acc-1']);
  });

  it("reads TAC/TOC seats from the foundation's own committees, bound to the account", async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) return { rows: [] };
      if (sql.includes('ORG_PEOPLE_COMMITTEE_MEMBERSHIP')) return { rows: [{ FOUNDATION_ID: 'cncf' }] };
      return { rows: [projectRow('lf-project', true)] };
    });

    const response = await new OrgLensFoundationsService().getFoundationsAndProjects('acc-1');

    expect(response.rows[0]?.governanceSeats.tacTocMember).toBe(true);
    const [sql, binds] = execute.mock.calls.find(([statement]) => String(statement).includes('ORG_PEOPLE_COMMITTEE_MEMBERSHIP'))!;
    expect(sql).toContain('PROJECT_ID = FOUNDATION_ID');
    expect(sql).toContain("'Technical Oversight Committee/Technical Advisory Committee'");
    expect(binds).toEqual(['acc-1']);
  });

  it('reports only whether the company holds a board seat and a committee seat on each foundation, as yes or no', async () => {
    execute.mockImplementation(async (sql: string) =>
      sql.includes('ORG_MAINTAINER_ROLES') || sql.includes('ORG_PEOPLE_COMMITTEE_MEMBERSHIP')
        ? { rows: [] }
        : { rows: [{ ...projectRow('lf-project', true), BOARD_MEMBER_SEAT_COUNT: 2, COMMITTEE_MEMBER_SEAT_COUNT: 0 }] }
    );

    const response = await new OrgLensFoundationsService().getFoundationsAndProjects('acc-1');

    expect(response.rows[0]?.governanceSeats).toEqual({ boardMember: true, committeeMember: false, tacTocMember: false });
    expect(response.statStrip).not.toHaveProperty('governanceRoles');
  });

  it('serves the section with unavailable (null) roles, not zero, and never stores it, when the roles table is missing', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) throw new Error(MISSING_ROLES);
      return { rows: [projectRow('lf-project', true), projectRow('non-lf-project', false)] };
    });

    const response = await new OrgLensFoundationsService().getFoundationsAndProjects('acc-1');

    expect(response.rows[0]?.projects.map((project) => [project.projectId, project.maintainers])).toEqual([
      ['lf-project', null],
      ['non-lf-project', 0],
    ]);
    const storable = withOrgCache.mock.calls[0]?.[5];
    expect(storable?.(response)).toBe(false);
  });

  // lfx-self-serve#4685: the company's per-project roles leave team members out, as the Overview's Maintainer roles card.
  it("leaves CDP team members' roles out of the per-project counts", async () => {
    execute.mockImplementation(async (sql: string) =>
      sql.includes('ORG_MAINTAINER_ROLES') ? { rows: [{ PROJECT_ID: 'lf-project', MAINTAINER_ROLES: 2 }] } : { rows: [projectRow('lf-project', true)] }
    );

    await new OrgLensFoundationsService().getFoundationsAndProjects('acc-1');

    const [rolesSql, , options] = execute.mock.calls.find(([sql]) => String(sql).includes('ORG_MAINTAINER_ROLES'))!;
    expect(rolesSql).toContain('AND NOT COALESCE(IS_CDP_TEAM_MEMBER, FALSE)');
    expect(options).toMatchObject({ expectMissingObject: 'ORG_MAINTAINER_ROLES', expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER' });
  });

  it('counts team members, and never stores the section, while the roles table has no team-member flag yet', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('IS_CDP_TEAM_MEMBER'))
        throw Object.assign(new Error("SQL compilation error:\ninvalid identifier 'IS_CDP_TEAM_MEMBER'"), { code: '000904' });
      return sql.includes('ORG_MAINTAINER_ROLES') ? { rows: [{ PROJECT_ID: 'lf-project', MAINTAINER_ROLES: 5 }] } : { rows: [projectRow('lf-project', true)] };
    });

    const response = await new OrgLensFoundationsService().getFoundationsAndProjects('acc-1');

    expect(response.rows[0]?.projects.map((project) => project.maintainers)).toEqual([5]);
    expect(withOrgCache.mock.calls[0]?.[5]?.(response)).toBe(false);
  });

  it('still fails on any other error from the roles read', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) throw new Error('Warehouse timeout');
      return { rows: [projectRow('lf-project', true)] };
    });

    await expect(new OrgLensFoundationsService().getFoundationsAndProjects('acc-1')).rejects.toThrow('Warehouse timeout');
  });
});
