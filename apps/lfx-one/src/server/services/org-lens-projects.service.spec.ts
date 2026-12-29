// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { execute, proxyRequest, cacheValues, resolveOrgScope } = vi.hoisted(() => ({
  execute: vi.fn(),
  proxyRequest: vi.fn(),
  cacheValues: new Map<string, string>(),
  resolveOrgScope: vi.fn(),
}));

// The organization scope (lfx-self-serve-ops#1219) resolves to `all` (an account without an Insights organization)
// unless a test says otherwise, so the scope row read never touches the cache the projects tests inspect.
vi.mock('../helpers/org-scope.helper', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../helpers/org-scope.helper')>()),
  resolveOrgScope,
}));

vi.mock('./snowflake.service', () => ({
  SnowflakeService: class {
    public static getInstance() {
      return { execute };
    }
  },
}));
vi.mock('./microservice-proxy.service', () => ({
  MicroserviceProxyService: class {
    public proxyRequest = proxyRequest;
  },
}));
vi.mock('./logger.service', () => ({
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));
// A minimal in-memory Valkey so a write really is serialized and a read really is parsed back —
// the only way a warm-vs-cold divergence can show up at all. Cleared before every test, so the
// describes that don't care about caching always see a miss.
vi.mock('ioredis', () => ({
  default: class {
    public status = 'ready';
    public on(): this {
      return this;
    }
    public async get(key: string): Promise<string | null> {
      return cacheValues.get(key) ?? null;
    }
    public async set(key: string, value: string): Promise<void> {
      cacheValues.set(key, value);
    }
    public async quit(): Promise<void> {
      /* No connection in this fixture. */
    }
  },
}));
vi.mock('../utils/shutdown', () => ({ addShutdownHook: vi.fn() }));
// The real barrel (`@lfx-one/shared/utils`) re-exports every shared util, some of which touch Angular
// platform APIs that aren't available under this server-only, non-Angular vitest environment. Mock the
// barrel but delegate to the real implementations via a direct relative import, so this spec exercises
// actual classification logic instead of stubs.
vi.mock('@lfx-one/shared/utils', async () => {
  const insights = await import('../../../../../packages/shared/src/utils/insights.utils');
  // The compact-cache helpers are real too: `getProjects` encodes through them on every write, so
  // stubbing them here would make the round-trip assertions below vacuous.
  const compactCache = await import('../../../../../packages/shared/src/utils/compact-cache.utils');
  // `valkey.service`'s own key builders need these.
  const orgSelector = await import('../../../../../packages/shared/src/utils/org-selector.utils');
  return {
    ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
    ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
    normalizeHealthScoreCategoryV2: insights.normalizeHealthScoreCategoryV2,
    ...compactCache,
    ...orgSelector,
  };
});

import { DEFAULT_ORG_PROJECTS_WORKSPACE_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_NAME } from '@lfx-one/shared/constants';
import type { CompactOrgLensProjectsCache } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import { OrgLensProjectsService } from './org-lens-projects.service';
import { buildOrgCacheKey, ValkeyService } from './valkey.service';

const ACCOUNT_ID = '0014100000AcmeAAAA';
const ORG_NAME = 'Acme Corp';

beforeEach(() => {
  vi.stubEnv('VALKEY_KEY_NAMESPACE', '');
  vi.stubEnv('VALKEY_URL', 'redis://localhost:6379');
  cacheValues.clear();
  ValkeyService.resetInstance();
  resolveOrgScope.mockReset();
  resolveOrgScope.mockResolvedValue('all');
});

afterEach(() => {
  ValkeyService.resetInstance();
  vi.unstubAllEnvs();
});

function projectsRow(overrides: Record<string, unknown> = {}) {
  return {
    ACCOUNT_ID,
    PROJECT_ID: 'proj-1',
    PROJECT_SLUG: 'k8s',
    PROJECT_NAME: 'Kubernetes',
    PROJECT_LOGO_URL: null,
    FOUNDATION_ID: null,
    FOUNDATION_SLUG: 'cncf',
    FOUNDATION_NAME: 'CNCF',
    FOUNDATION_LOGO_URL: null,
    TECHNICAL_INFLUENCE: null,
    ECOSYSTEM_INFLUENCE: null,
    INFLUENCE_SCORE: 0,
    PRIOR_YEAR_SCORE: 0,
    DELTA_PCT: 0,
    TECHNICAL_DELTA_PCT: 0,
    ECOSYSTEM_DELTA_PCT: 0,
    TREND_DIRECTION: null,
    COMBINED_SCORE_SERIES: null,
    DBT_RUN_AT: null,
    HEALTH_OVERALL_SCORE_V2: null,
    HEALTH_SCORE_CATEGORY_V2: null,
    COVERED_CATEGORY_COUNT_V2: null,
    HEALTH_MAX_SCORE_V2: null,
    HEALTH_MAINTAINER_V2: null,
    HEALTH_SECURITY_V2: null,
    HEALTH_DEVELOPMENT_V2: null,
    DESCRIPTION: null,
    ...overrides,
  };
}

function mockProjectsRow(row: ReturnType<typeof projectsRow>): void {
  execute.mockImplementation(async (sql: string) => {
    if (sql.includes('ORG_LENS_PROJECTS')) {
      return { rows: [row] };
    }
    return { rows: [] };
  });
}

describe('OrgLensProjectsService health score mapping', () => {
  const service = new OrgLensProjectsService();

  beforeEach(() => {
    execute.mockReset();
  });

  it('uses the warehouse v2 category when present', async () => {
    mockProjectsRow(projectsRow({ HEALTH_OVERALL_SCORE_V2: 65, HEALTH_SCORE_CATEGORY_V2: 'Fair' }));

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('fair');
  });

  it('marks health unavailable when the v2 category is unrecognized (LFXV2-3379)', async () => {
    mockProjectsRow(projectsRow({ HEALTH_SCORE_CATEGORY_V2: 'Typo' }));

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('unavailable');
  });

  it('marks health unavailable when no v2 category is present', async () => {
    mockProjectsRow(projectsRow());

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('unavailable');
  });

  // Split rows: label and score must come from the same snapshot; either one missing is unavailable and every
  // health field is nulled so badge, popup, accessible name and CSV cannot disagree.
  it('marks health unavailable and nulls every health field when the label has no same-row score', async () => {
    mockProjectsRow(
      projectsRow({
        HEALTH_SCORE_CATEGORY_V2: 'Healthy',
        HEALTH_OVERALL_SCORE_V2: null,
        COVERED_CATEGORY_COUNT_V2: 2,
        HEALTH_MAX_SCORE_V2: 65,
        HEALTH_MAINTAINER_V2: 30,
      })
    );

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('unavailable');
    expect(response.projects[0]?.healthOverallScore).toBeNull();
    expect(response.projects[0]?.healthMaxScore).toBeNull();
    expect(response.projects[0]?.healthCoveredCategoryCount).toBeNull();
    expect(response.projects[0]?.healthMaintainer).toBeNull();
  });

  it('marks health unavailable and nulls every health field when the score has no same-row label', async () => {
    mockProjectsRow(
      projectsRow({
        HEALTH_SCORE_CATEGORY_V2: null,
        HEALTH_OVERALL_SCORE_V2: 52,
        COVERED_CATEGORY_COUNT_V2: 2,
        HEALTH_MAX_SCORE_V2: 65,
        HEALTH_MAINTAINER_V2: 30,
        HEALTH_SECURITY_V2: null,
        HEALTH_DEVELOPMENT_V2: 22,
      })
    );

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('unavailable');
    expect(response.projects[0]?.healthOverallScore).toBeNull();
    expect(response.projects[0]?.healthMaxScore).toBeNull();
    expect(response.projects[0]?.healthCoveredCategoryCount).toBeNull();
    expect(response.projects[0]?.healthMaintainer).toBeNull();
    expect(response.projects[0]?.healthSecurity).toBeNull();
    expect(response.projects[0]?.healthDevelopment).toBeNull();
  });

  it('passes the v2 score, max, covered count and category scores straight through from the warehouse', async () => {
    mockProjectsRow(
      projectsRow({
        HEALTH_OVERALL_SCORE_V2: 52,
        HEALTH_SCORE_CATEGORY_V2: 'Healthy',
        COVERED_CATEGORY_COUNT_V2: 2,
        HEALTH_MAX_SCORE_V2: 65,
        HEALTH_MAINTAINER_V2: 30,
        HEALTH_SECURITY_V2: null,
        HEALTH_DEVELOPMENT_V2: 22,
      })
    );

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('healthy');
    expect(response.projects[0]?.healthCoveredCategoryCount).toBe(2);
    expect(response.projects[0]?.healthMaxScore).toBe(65);
    expect(response.projects[0]?.healthOverallScore).toBe(52);
    expect(response.projects[0]?.healthMaintainer).toBe(30);
    expect(response.projects[0]?.healthSecurity).toBeNull();
    expect(response.projects[0]?.healthDevelopment).toBe(22);
  });

  it('passes through a full (3-category) score unchanged, not marked partial', async () => {
    mockProjectsRow(
      projectsRow({ HEALTH_OVERALL_SCORE_V2: 88, HEALTH_SCORE_CATEGORY_V2: 'Excellent', COVERED_CATEGORY_COUNT_V2: 3, HEALTH_MAX_SCORE_V2: 100 })
    );

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.health).toBe('excellent');
    expect(response.projects[0]?.healthCoveredCategoryCount).toBe(3);
    expect(response.projects[0]?.healthMaxScore).toBe(100);
  });
});

describe('OrgLensProjectsService.getWorkspaces', () => {
  const service = new OrgLensProjectsService();
  const req = {} as Request;
  const DEFAULT_WORKSPACE_UID = 'ws-default';

  interface QueryPage {
    resources: { data: Record<string, unknown> }[];
  }

  /** Routes query-service reads by `type`; member-service calls fall through to `onMemberService`. */
  function mockProxy(reads: { org_workspace: () => QueryPage; org_workspace_project: () => QueryPage }, onMemberService?: (path: string) => unknown): void {
    proxyRequest.mockImplementation(async (_req: Request, serviceName: string, path: string, _method: string, query?: Record<string, string>) => {
      if (serviceName === 'LFX_V2_SERVICE') {
        return reads[query?.['type'] as keyof typeof reads]();
      }
      if (!onMemberService) {
        throw new Error(`unexpected member-service call: ${path}`);
      }
      return onMemberService(path);
    });
  }

  function memberServiceCalls(): string[] {
    return proxyRequest.mock.calls.filter((call) => call[1] === 'LFX_V2_MEMBER_SERVICE').map((call) => `${call[3]} ${call[2]}`);
  }

  beforeEach(() => {
    execute.mockReset();
    proxyRequest.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('derives the all employee view default from the company activity and never touches the workspace store', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }] });

    const response = await service.getEmployeeViewWorkspaces(ACCOUNT_ID);

    expect(response.workspaces).toHaveLength(1);
    expect(response.workspaces[0]).toMatchObject({ projectSlugs: ['k8s', 'envoy'] });
    expect(proxyRequest).not.toHaveBeenCalled();
  });

  it('derives the read-only default workspace without any member-service write when a non-editor has no workspaces', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }] });
    mockProxy({ org_workspace: () => ({ resources: [] }), org_workspace_project: () => ({ resources: [] }) });

    const response = await service.getWorkspaces(req, ACCOUNT_ID, false);

    expect(response).toEqual(await service.getEmployeeViewWorkspaces(ACCOUNT_ID));
    expect(response.workspaces).toHaveLength(1);
    expect(response.workspaces[0]).toMatchObject({ name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: ['k8s', 'envoy'] });
    expect(memberServiceCalls()).toEqual([]);
  });

  it('derives the slugs of an empty default workspace without seeding or retrying for a non-editor', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }] });
    const projectReads = vi.fn(() => ({ resources: [] }));
    mockProxy({
      org_workspace: () => ({ resources: [{ data: { uid: DEFAULT_WORKSPACE_UID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME } }] }),
      org_workspace_project: projectReads,
    });

    // No fake timers: the empty-retry (two 1 s waits) exists for a seed write this caller never
    // performs, so the read must resolve on the first indexed answer.
    const response = await service.getWorkspaces(req, ACCOUNT_ID, false);

    expect(response).toEqual({ workspaces: [{ id: DEFAULT_WORKSPACE_UID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: ['k8s'] }] });
    expect(projectReads).toHaveBeenCalledTimes(1);
    expect(memberServiceCalls()).toEqual([]);
  });

  it('keeps an empty custom workspace empty for a non-editor', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }] });
    mockProxy({
      org_workspace: () => ({ resources: [{ data: { uid: 'ws-custom', name: 'Security' } }] }),
      org_workspace_project: () => ({ resources: [] }),
    });

    const response = await service.getWorkspaces(req, ACCOUNT_ID, false);

    expect(response).toEqual({ workspaces: [{ id: 'ws-custom', name: 'Security', projectSlugs: [] }] });
    expect(execute).not.toHaveBeenCalled();
    expect(memberServiceCalls()).toEqual([]);
  });

  it('rejects without any member-service write when the derived default list read fails for a non-editor with no workspaces', async () => {
    execute.mockRejectedValue(new Error('warehouse down'));
    mockProxy({ org_workspace: () => ({ resources: [] }), org_workspace_project: () => ({ resources: [] }) });

    await expect(service.getWorkspaces(req, ACCOUNT_ID, false)).rejects.toThrow('warehouse down');
    expect(memberServiceCalls()).toEqual([]);
  });

  it('rejects without any member-service write when the derived default list read fails for an empty default workspace', async () => {
    execute.mockRejectedValue(new Error('warehouse down'));
    mockProxy({
      org_workspace: () => ({ resources: [{ data: { uid: DEFAULT_WORKSPACE_UID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME } }] }),
      org_workspace_project: () => ({ resources: [] }),
    });

    await expect(service.getWorkspaces(req, ACCOUNT_ID, false)).rejects.toThrow('warehouse down');
    expect(memberServiceCalls()).toEqual([]);
  });

  it('bootstraps the default workspace for an editor with no workspaces', async () => {
    let created = false;
    execute.mockResolvedValue({ rows: [] });
    mockProxy(
      {
        org_workspace: () =>
          created ? { resources: [{ data: { uid: DEFAULT_WORKSPACE_UID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME } }] } : { resources: [] },
        org_workspace_project: () => ({ resources: [{ data: { project_slug: 'k8s' } }] }),
      },
      () => {
        created = true;
        return { workspace: { uid: DEFAULT_WORKSPACE_UID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME } };
      }
    );

    const response = await service.getWorkspaces(req, ACCOUNT_ID, true);

    expect(memberServiceCalls()).toEqual([`POST /b2b_orgs/${ACCOUNT_ID}/workspaces`]);
    expect(response.workspaces).toEqual([{ id: DEFAULT_WORKSPACE_UID, name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME, projectSlugs: ['k8s'] }]);
  });
});

describe('OrgLensProjectsService explicit edits of an empty default workspace (lfx-self-serve#6681)', () => {
  const service = new OrgLensProjectsService();
  const req = {} as Request;
  const DEFAULT_WORKSPACE = { uid: 'ws-default', name: DEFAULT_ORG_PROJECTS_WORKSPACE_NAME };

  /**
   * One workspace store behind both services: bulk writes add slugs, a DELETE removes one, and the index reads it back.
   * `record: false` starts with no workspace record, which a POST to `/workspaces` creates.
   */
  function mockWorkspaceStore(stored: string[], { record = true }: { record?: boolean } = {}): void {
    let created = record;
    const projects = () => stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` }));
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            return { resources: created ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: projects().map((data) => ({ data })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          created = true;
          return { workspace: DEFAULT_WORKSPACE };
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: projects() } };
        }
        if (method === 'DELETE') {
          stored.splice(stored.indexOf(path.split('/').pop()!.replace(/^pk-/, '')), 1);
          return undefined;
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );
  }

  beforeEach(() => {
    execute.mockReset();
    proxyRequest.mockReset();
  });

  it('removes one project from the derived list a writer was shown, keeping the rest', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }, { PROJECT_SLUG: 'etcd' }] });
    const stored: string[] = [];
    mockWorkspaceStore(stored);

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, 'envoy');

    expect(stored).toEqual(['k8s', 'etcd']);
    expect(workspace.projectSlugs).toEqual(['k8s', 'etcd']);
  });

  it('adds a project to the derived list a writer was shown instead of replacing it', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }] });
    const stored: string[] = [];
    mockWorkspaceStore(stored);

    const workspace = await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium']);

    expect(stored).toEqual(['k8s', 'envoy', 'cilium']);
    expect(workspace.projectSlugs).toEqual(['k8s', 'envoy', 'cilium']);
  });

  it('uses the default workspace a competing request created while the index has not caught up', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }] });
    const stored: string[] = [];
    let indexReads = 0;
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            indexReads += 1;
            // The competing request's workspace exists from the first read, but the index lists it only later.
            return { resources: indexReads >= 3 ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: stored.map((slug) => ({ data: { project_slug: slug, project_uid: `pk-${slug}` } })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          throw new Error('a workspace with this name already exists');
        }
        if (method === 'DELETE') {
          stored.splice(stored.indexOf(path.split('/').pop()!.replace(/^pk-/, '')), 1);
          return undefined;
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, 'envoy');

    expect(stored).toEqual(['k8s']);
    expect(workspace.projectSlugs).toEqual(['k8s']);
  });

  it('answers with the probe that hides an earlier seed snapshot', async () => {
    // The seed snapshot still lists etcd, which another hide already removed; only member-service knows.
    const stored = ['k8s'];
    const indexRows = ['k8s', 'etcd'];
    let indexReads = 0;
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            indexReads += 1;
            return { resources: indexReads >= 2 ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: indexRows.map((slug) => ({ data: { project_slug: slug, project_uid: `pk-${slug}` } })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          throw new Error('a workspace with this name already exists');
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
        }
        if (method === 'DELETE') {
          stored.splice(stored.indexOf(path.split('/').pop()!.replace(/^pk-/, '')), 1);
          return undefined;
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'etcd' }] });

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, 'envoy');

    expect(stored).toEqual(['k8s']);
    expect(workspace.projectSlugs).toEqual(['k8s']);
  });

  it('answers with the fuller membership when the index shows only part of the seed', async () => {
    // The winner seeded [k8s, etcd]; the index lists only k8s, so the delete lookup has to ask member-service.
    const stored = ['k8s', 'etcd'];
    let indexReads = 0;
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            indexReads += 1;
            return { resources: indexReads >= 2 ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: ['k8s'].map((slug) => ({ data: { project_slug: slug, project_uid: `pk-${slug}` } })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          throw new Error('a workspace with this name already exists');
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
        }
        if (method === 'DELETE') {
          stored.splice(stored.indexOf(path.split('/').pop()!.replace(/^pk-/, '')), 1);
          return undefined;
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'etcd' }] });

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, 'envoy');

    expect(stored).toEqual(['k8s', 'etcd']);
    expect(workspace.projectSlugs).toEqual(['k8s', 'etcd']);
  });

  it('applies a hide over the workspace the winning hide already seeded', async () => {
    // The winner created the default, seeded [k8s, envoy, etcd] and hid envoy before the index listed the workspace.
    const stored = ['k8s', 'etcd'];
    let indexReads = 0;
    let bulkAdds = 0;
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            indexReads += 1;
            return { resources: indexReads >= 2 ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: stored.map((slug) => ({ data: { project_slug: slug, project_uid: `pk-${slug}` } })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          throw new Error('a workspace with this name already exists');
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          bulkAdds += 1;
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
        }
        if (method === 'DELETE') {
          stored.splice(stored.indexOf(path.split('/').pop()!.replace(/^pk-/, '')), 1);
          return undefined;
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }, { PROJECT_SLUG: 'etcd' }] });

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, 'etcd');

    expect(bulkAdds).toBe(0);
    expect(stored).toEqual(['k8s']);
    expect(workspace.projectSlugs).toEqual(['k8s']);
  });

  it('does not seed the default a competing create already filled', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }, { PROJECT_SLUG: 'etcd' }] });
    const stored = ['k8s'];
    let indexReads = 0;
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            indexReads += 1;
            return { resources: indexReads >= 2 ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: stored.map((slug) => ({ data: { project_slug: slug, project_uid: `pk-${slug}` } })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          throw new Error('a workspace with this name already exists');
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );

    const workspace = await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, ['cilium']);

    expect(stored).toEqual(['k8s', 'cilium']);
    expect(workspace.projectSlugs).toEqual(['k8s', 'cilium']);
  });

  it('answers with the seeded membership when the index holds only the removed slug', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }, { PROJECT_SLUG: 'etcd' }] });
    const stored: string[] = [];
    let created = false;
    // Projects are indexed one at a time: right after the seed only the slug being removed is readable there.
    const indexRows = ['envoy'];
    proxyRequest.mockImplementation(
      async (
        _req: Request,
        serviceName: string,
        path: string,
        method: string,
        query?: Record<string, string>,
        body?: { projects: { project_slug: string }[] }
      ) => {
        if (serviceName === 'LFX_V2_SERVICE') {
          if (query?.['type'] === 'org_workspace') {
            return { resources: created ? [{ data: DEFAULT_WORKSPACE }] : [] };
          }
          return { resources: indexRows.map((slug) => ({ data: { project_slug: slug, project_uid: `pk-${slug}` } })) };
        }
        if (method === 'POST' && path.endsWith('/workspaces')) {
          created = true;
          return { workspace: DEFAULT_WORKSPACE };
        }
        if (method === 'POST' && path.endsWith('/projects/bulk')) {
          for (const { project_slug } of body?.projects ?? []) {
            if (!stored.includes(project_slug)) stored.push(project_slug);
          }
          return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
        }
        if (method === 'DELETE') {
          stored.splice(stored.indexOf(path.split('/').pop()!.replace(/^pk-/, '')), 1);
          return undefined;
        }
        throw new Error(`unexpected member-service call: ${method} ${path}`);
      }
    );

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, 'envoy');

    expect(stored).toEqual(['k8s', 'etcd']);
    expect(workspace.projectSlugs).toEqual(['k8s', 'etcd']);
  });

  it('edits a default workspace that holds projects without deriving its list again', async () => {
    const stored = ['k8s', 'envoy'];
    mockWorkspaceStore(stored);

    await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, 'envoy');

    expect(stored).toEqual(['k8s']);
    expect(execute).not.toHaveBeenCalled();
  });

  it('does not edit, and stores nothing, when the derived list cannot be read first', async () => {
    execute.mockRejectedValue(new Error('warehouse down'));
    const stored: string[] = [];
    mockWorkspaceStore(stored);

    await expect(service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium'])).rejects.toThrow('warehouse down');
    await expect(service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, 'envoy')).rejects.toThrow('warehouse down');

    expect(stored).toEqual([]);
    expect(proxyRequest.mock.calls.filter((call) => call[1] === 'LFX_V2_MEMBER_SERVICE')).toEqual([]);
  });

  it('does not edit when storing the derived list fails', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }] });
    const stored: string[] = [];
    mockWorkspaceStore(stored);
    const store = proxyRequest.getMockImplementation()!;
    let writes = 0;
    proxyRequest.mockImplementation(async (...args: Parameters<typeof store>) => {
      if (args[1] === 'LFX_V2_MEMBER_SERVICE') {
        writes += 1;
        throw new Error('member-service down');
      }
      return store(...args);
    });

    await expect(service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium'])).rejects.toThrow('member-service down');

    expect(writes).toBe(1);
    expect(stored).toEqual([]);
  });

  it('creates the real default workspace for a writer shown the synthetic one, and edits it', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }, { PROJECT_SLUG: 'etcd' }] });
    const stored: string[] = [];
    mockWorkspaceStore(stored, { record: false });

    const workspace = await service.removeProjectFromWorkspace(req, ACCOUNT_ID, DEFAULT_ORG_PROJECTS_WORKSPACE_ID, 'envoy');

    expect(stored).toEqual(['k8s', 'etcd']);
    expect(workspace.id).toBe(DEFAULT_WORKSPACE.uid);
    const writes = proxyRequest.mock.calls.filter((call) => call[1] === 'LFX_V2_MEMBER_SERVICE').map((call) => `${call[3]} ${call[2]}`);
    expect(writes.filter((write) => write.endsWith('/workspaces'))).toHaveLength(1);
    expect(writes.some((write) => write.includes(DEFAULT_ORG_PROJECTS_WORKSPACE_ID))).toBe(false);
  });

  it('seeds the shown list with one bulk add and no single-slug probe', async () => {
    execute.mockResolvedValue({ rows: [{ PROJECT_SLUG: 'k8s' }, { PROJECT_SLUG: 'envoy' }] });
    const stored: string[] = [];
    mockWorkspaceStore(stored);

    await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium']);

    const bulkBodies = proxyRequest.mock.calls
      .filter((call) => call[1] === 'LFX_V2_MEMBER_SERVICE' && String(call[2]).endsWith('/projects/bulk'))
      .map((call) => call[5].projects.map((p: { project_slug: string }) => p.project_slug));
    expect(bulkBodies).toEqual([['k8s', 'envoy'], ['cilium']]);
  });

  describe('when the derived list needs two bulk adds (lfx-self-serve-ops#2615)', () => {
    const derived = Array.from({ length: 150 }, (_, index) => `project-${index}`);

    /** Fails the given bulk-add requests, counted from 1, and passes everything else to the store. */
    function failBulkAdds(failing: number | number[], onFailure?: () => void): void {
      const store = proxyRequest.getMockImplementation()!;
      let bulkAdds = 0;
      proxyRequest.mockImplementation(async (...args: Parameters<typeof store>) => {
        if (String(args[2]).endsWith('/projects/bulk')) {
          bulkAdds += 1;
          if ([failing].flat().includes(bulkAdds)) {
            onFailure?.();
            throw new Error('member-service down');
          }
        }
        return store(...args);
      });
    }

    beforeEach(() => {
      execute.mockResolvedValue({ rows: derived.map((slug) => ({ PROJECT_SLUG: slug })) });
    });

    it('stores the whole list before the edit', async () => {
      const stored: string[] = [];
      mockWorkspaceStore(stored);

      await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium']);

      expect(stored).toEqual([...derived, 'cilium']);
    });

    it('completes the list when the second bulk add fails once', async () => {
      const stored: string[] = [];
      mockWorkspaceStore(stored);
      failBulkAdds(2);

      await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium']);

      expect(stored).toEqual([...derived, 'cilium']);
    });

    it('completes the list an editor loads when the second bulk add fails once', async () => {
      const stored: string[] = [];
      mockWorkspaceStore(stored, { record: false });
      failBulkAdds(2);

      const response = await service.getWorkspaces(req, ACCOUNT_ID, true);

      expect(response.workspaces[0]?.projectSlugs).toEqual(derived);
    });

    it('does not restore a project another request removed before the retry', async () => {
      const stored: string[] = [];
      mockWorkspaceStore(stored);
      failBulkAdds(2, () => stored.splice(stored.indexOf('project-7'), 1));

      await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium']);

      expect(stored).toEqual([...derived.filter((slug) => slug !== 'project-7'), 'cilium']);
    });

    it('does not restore a project removed before a partial-success response', async () => {
      const stored: string[] = [];
      mockWorkspaceStore(stored);
      const store = proxyRequest.getMockImplementation()!;
      let bulkAdds = 0;
      proxyRequest.mockImplementation(async (...args: Parameters<typeof store>) => {
        if (String(args[2]).endsWith('/projects/bulk')) {
          bulkAdds += 1;
          if (bulkAdds === 2) {
            stored.splice(stored.indexOf('project-7'), 1);
            stored.push(...derived.slice(100, 110));
            return { workspace: { ...DEFAULT_WORKSPACE, projects: stored.map((slug) => ({ project_slug: slug, project_uid: `pk-${slug}` })) } };
          }
        }
        return store(...args);
      });

      await service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium']);

      expect(stored).toEqual([...derived.slice(0, 100).filter((slug) => slug !== 'project-7'), ...derived.slice(100), 'cilium']);
    });

    it('does not run the edit when the retry fails too', async () => {
      const stored: string[] = [];
      mockWorkspaceStore(stored);
      failBulkAdds([2, 3]);

      await expect(service.addProjectsToWorkspace(req, ACCOUNT_ID, DEFAULT_WORKSPACE.uid, ['cilium'])).rejects.toThrow('member-service down');

      expect(stored).toEqual(derived.slice(0, 100));
    });
  });
});

describe('OrgLensProjectsService.getProjects compact cache (GH-1906)', () => {
  const service = new OrgLensProjectsService();
  const SLUGS = ['k8s', 'etcd', 'ghost'];

  /** One shared person across two projects, so a round trip has to survive the people dictionary. */
  function person(slug: string, id: string | null, role: string, name: string | null, avatar: string | null) {
    return { PROJECT_SLUG: slug, PARTICIPANT_ID: id, INVOLVEMENT_ROLE: role, PARTICIPANT_NAME: name, PARTICIPANT_AVATAR_URL: avatar };
  }

  /** A maintainer roles row, keyed on the catalog's lowercased Insights slug. */
  function maintainer(slug: string, id: string, name: string | null, avatar: string | null) {
    return { INSIGHTS_PROJECT_SLUG: slug, MEMBER_ID: id, MAINTAINER_NAME: name, MAINTAINER_AVATAR_URL: avatar };
  }

  function storedValue(): CompactOrgLensProjectsCache {
    return JSON.parse([...cacheValues.values()][0]) as CompactOrgLensProjectsCache;
  }

  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      // First: the roles read joins ORG_LENS_PROJECT_PEOPLE for avatars, so it matches that check too.
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return { rows: [maintainer('k8s', 'p-1', 'Ada Lovelace', 'https://avatars.example.com/ada.png')] };
      }
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) {
        return {
          rows: [person('k8s', 'p-2', 'contributor', null, null), person('etcd', 'p-1', 'participant', 'Ada Lovelace', 'https://avatars.example.com/ada.png')],
        };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) {
        return {
          rows: [
            projectsRow({ HEALTH_OVERALL_SCORE_V2: 88, HEALTH_SCORE_CATEGORY_V2: 'Excellent', COMBINED_SCORE_SERIES: [1, 2, 3] }),
            projectsRow({ PROJECT_ID: 'proj-2', PROJECT_SLUG: 'etcd', PROJECT_NAME: 'etcd', DESCRIPTION: 'A distributed key-value store.' }),
          ],
        };
      }
      // ONBOARDED_PROJECTS — hydrates the requested-but-absent slug as a no-activity row, which is
      // the only producer of the optional `noActivityYet` flag.
      return { rows: [projectsRow({ PROJECT_ID: 'proj-3', PROJECT_SLUG: 'ghost', PROJECT_NAME: 'Ghost' })] };
    });
  });

  it('serves a cache hit that is byte-identical to the miss that populated it', async () => {
    const fromMiss = await service.getProjects(ACCOUNT_ID, ORG_NAME, SLUGS);
    const warehouseReads = execute.mock.calls.length;

    // The second call decodes the entry the first one stored, through the real serialize/parse
    // round trip the in-memory Valkey fixture performs — and, because `withCompactCache` returns a
    // miss's value uncoded, these two really are different computations.
    const fromHit = await service.getProjects(ACCOUNT_ID, ORG_NAME, SLUGS);

    expect(execute).toHaveBeenCalledTimes(warehouseReads);
    // `toStrictEqual` distinguishes null from undefined from an absent key — the absent-vs-null
    // distinction this fixture exercises via `noActivityYet`, which the two real rows omit and the
    // hydrated `ghost` row sets.
    expect(fromHit).toStrictEqual(fromMiss);
    // The serialized comparison additionally pins key ORDER: `decodeProjectsResponse` deliberately
    // rebuilds each project in `mapProject`'s field order and appends `noActivityYet` last, exactly
    // as `mapNoActivityProject` does. Reordering either list breaks this — deliberately, since a
    // warm and a cold cache must put the same bytes on the wire.
    expect(JSON.stringify(fromHit)).toBe(JSON.stringify(fromMiss));
    expect(fromMiss.projects.map((project) => project.noActivityYet)).toEqual([undefined, undefined, true]);
    expect(fromMiss.projects[0]?.maintainers).toEqual([{ id: 'p-1', name: 'Ada Lovelace', avatarUrl: 'https://avatars.example.com/ada.png' }]);
  });

  it('stores each person once no matter how many projects reference them', async () => {
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    // `p-1` appears in two projects; the dictionary is what keeps the largest org's payload under
    // the write cap, so a regression that inlined people again must fail here.
    expect(storedValue().people.r).toEqual([
      ['p-1', 'Ada Lovelace', 'https://avatars.example.com/ada.png'],
      ['p-2', 'p-2', ''],
    ]);
  });

  it('serves but does not store a response whose no-activity hydration failed', async () => {
    // `fetchProjects` degrades to activity rows only when the onboarded-catalog read fails, which
    // is the right answer for one request and the wrong one for an hour: the response is silently
    // missing projects the caller explicitly asked for. Now that compaction brings the largest orgs
    // under the write cap for the first time, that response would actually get stored.
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ONBOARDED_PROJECTS')) {
        throw new Error('onboarded catalog unavailable');
      }
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) {
        return { rows: [] };
      }
      return { rows: [projectsRow()] };
    });

    const degraded = await service.getProjects(ACCOUNT_ID, ORG_NAME, ['k8s', 'ghost']);

    expect(degraded.projects.map((project) => project.slug)).toEqual(['k8s']);
    expect(cacheValues.size).toBe(0);

    // And the next call refetches rather than replaying the gap.
    const warehouseReads = execute.mock.calls.length;
    await service.getProjects(ACCOUNT_ID, ORG_NAME, ['k8s', 'ghost']);
    expect(execute.mock.calls.length).toBeGreaterThan(warehouseReads);
  });

  it('keeps two people whose fields differ only in where a NUL falls', async () => {
    // Any single-character separator is a legal character inside a display name or an avatar URL,
    // so joining the triple with one is ambiguous: these two people join to the same string and a
    // delimiter-keyed dictionary would store one and hand it back for both.
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return { rows: [maintainer('k8s', 'p-1', 'a\u0000b', 'c'), maintainer('k8s', 'p-1', 'a', 'b\u0000c')] };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) {
        return { rows: [projectsRow()] };
      }
      return { rows: [] };
    });
    const fromMiss = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    const fromHit = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(storedValue().people.r).toHaveLength(2);
    expect(fromHit.projects[0]?.maintainers).toEqual([
      { id: 'p-1', name: 'a\u0000b', avatarUrl: 'c' },
      { id: 'p-1', name: 'a', avatarUrl: 'b\u0000c' },
    ]);
    expect(fromHit).toStrictEqual(fromMiss);
  });

  it.each([
    ['a non-string slug', 'slug', 42],
    ['an unknown metricsState', 'metricsState', 'partial'],
    ['a non-numeric healthOverallScore', 'healthOverallScore', '88'],
    ['an unrecognized health band', 'health', 'golden'],
    ['a non-numeric healthMaxScore', 'healthMaxScore', 'many'],
  ])('treats a stored entry with %s as a miss', async (_label, column, corruptValue) => {
    // Exact columns prove the shape, not the values. Without the per-value checks the pre-change
    // guard made, a corrupt entry decodes into a project the browser then renders — a blank badge,
    // a broken popup denominator, or a slug that is not a string at all.
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);
    const [key] = [...cacheValues.keys()];
    const stored = storedValue();
    stored.projects.r = stored.projects.r.map((row) => {
      const corrupted = [...row];
      corrupted[stored.projects.k.indexOf(column)] = corruptValue;
      return corrupted;
    });
    cacheValues.set(key, JSON.stringify(stored));
    const warehouseReads = execute.mock.calls.length;

    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(execute.mock.calls.length).toBeGreaterThan(warehouseReads);
  });

  it('rejects a stored entry whose columns drifted from what the writer emits', async () => {
    // `fromColumnar` decodes a duplicated, reordered or short-rowed table "successfully" into
    // projects missing data, so the guard has to reject the entry up front rather than render a
    // page with holes in it for the rest of the TTL.
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);
    const [key] = [...cacheValues.keys()];
    const stored = storedValue();
    stored.people.k = [...stored.people.k, 'id'];
    cacheValues.set(key, JSON.stringify(stored));
    const warehouseReads = execute.mock.calls.length;

    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(execute.mock.calls.length).toBeGreaterThan(warehouseReads);
  });

  it.each([
    ['an index past the end of the people dictionary', (stored: CompactOrgLensProjectsCache) => (stored.maintainers = [[stored.people.r.length]])],
    ['a negative index', (stored: CompactOrgLensProjectsCache) => (stored.maintainers = [[-1]])],
    ['a non-integer index', (stored: CompactOrgLensProjectsCache) => (stored.maintainers = [[1.5]])],
    ['an index list shorter than the projects', (stored: CompactOrgLensProjectsCache) => (stored.maintainers = [])],
  ])('treats a stored entry with %s as a miss', async (_label, corrupt) => {
    // The decode resolves each reference without a fallback, so an unresolvable one would emit a
    // project whose maintainers are `undefined`. The guard has to reject the entry instead.
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => (sql.includes('ORG_LENS_PROJECTS') ? { rows: [projectsRow()] } : { rows: [] }));
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);
    const [key] = [...cacheValues.keys()];
    const stored = storedValue();
    corrupt(stored);
    cacheValues.set(key, JSON.stringify(stored));
    const warehouseReads = execute.mock.calls.length;

    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(execute.mock.calls.length).toBeGreaterThan(warehouseReads);
  });

  it('round-trips an org with no projects unchanged', async () => {
    // The empty envelope has to survive its own guard: rejecting it would make an org with no
    // onboarded projects refetch on every request forever.
    execute.mockReset();
    execute.mockResolvedValue({ rows: [] });
    const fromMiss = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    const fromHit = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(fromHit).toStrictEqual(fromMiss);
    expect(JSON.stringify(fromHit)).toBe(JSON.stringify(fromMiss));
    expect(cacheValues.size).toBe(1);
  });

  it('fetches directly, reading and writing nothing, when Valkey is disabled', async () => {
    // `withCompactCache` must bypass entirely rather than encode into a client that is not there.
    vi.stubEnv('VALKEY_URL', '');
    ValkeyService.resetInstance();

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects.map((project) => project.slug)).toEqual(['k8s', 'etcd']);
    expect(cacheValues.size).toBe(0);
  });

  it('caches a project person whose PARTICIPANT_ID is null instead of missing forever', async () => {
    // `mapPeople` passes a null participant id and name straight through, and main's guard never
    // inspected these cells at all — so a guard demanding strings here would be stricter than the
    // uncached path and make one such person a permanent miss for the org.
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return { rows: [] };
      }
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) {
        return { rows: [person('k8s', null, 'contributor', null, null)] };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) {
        return { rows: [projectsRow()] };
      }
      return { rows: [] };
    });
    const fromMiss = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);
    const warehouseReads = execute.mock.calls.length;

    const fromHit = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(execute.mock.calls.length).toBe(warehouseReads);
    expect(fromHit).toStrictEqual(fromMiss);
  });

  it('treats a pre-compaction cached response as a miss rather than decoding it', async () => {
    // A `v6` entry is the full response object. Nothing evicts it on deploy other than the key
    // change, so the guard has to reject the shape too — decoding one would read `projects.k`/
    // `projects.r` off an array and serve an empty page for the whole TTL.
    const legacy = { orgSlug: 'acme', orgName: ORG_NAME, dataUpdatedAt: '2026-01-01T00:00:00.000Z', projects: [{ slug: 'k8s', name: 'Kubernetes' }] };
    cacheValues.set(buildOrgCacheKey(ACCOUNT_ID, `projects:v8:${encodeURIComponent(ORG_NAME)}|__top__:all:exclude`)!, JSON.stringify(legacy));

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects.map((project) => project.slug)).toEqual(['k8s', 'etcd']);
    expect(execute).toHaveBeenCalled();
  });
});

describe('OrgLensProjectsService.getProjects maintainers (lfx-self-serve#4482)', () => {
  const service = new OrgLensProjectsService();

  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return {
          rows: [
            { INSIGHTS_PROJECT_SLUG: 'k8s', MEMBER_ID: 'm-1', MAINTAINER_NAME: 'Ada Lovelace', MAINTAINER_AVATAR_URL: null },
            { INSIGHTS_PROJECT_SLUG: 'etcd', MEMBER_ID: 'm-2', MAINTAINER_NAME: null, MAINTAINER_AVATAR_URL: 'https://avatars.example.com/m-2.png' },
          ],
        };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) {
        return { rows: [projectsRow({ PROJECT_SLUG: 'K8s' }), projectsRow({ PROJECT_ID: 'proj-2', PROJECT_SLUG: 'etcd', PROJECT_NAME: 'etcd' })] };
      }
      return { rows: [] };
    });
  });

  it('lists the maintainer roles overlapping the past 2 years per project, matched on the lowercased Insights slug', async () => {
    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.maintainerRolesUnavailable).toBeUndefined();
    expect(response.projects.map((project) => project.maintainers)).toEqual([
      [{ id: 'm-1', name: 'Ada Lovelace', avatarUrl: '' }],
      [{ id: 'm-2', name: 'Unknown maintainer', avatarUrl: 'https://avatars.example.com/m-2.png' }],
    ]);
    const [sql, binds] = execute.mock.calls.find(([query]) => String(query).includes('ORG_MAINTAINER_ROLES'))!;
    expect(sql).toContain('r.INSIGHTS_PROJECT_SLUG IN (?, ?)');
    expect(sql).toContain('r.ROLE_START_DATE <= CURRENT_DATE() AND (r.ROLE_END_DATE IS NULL OR r.ROLE_END_DATE >= DATEADD(day, 0 - ?, CURRENT_DATE()))');
    expect(binds).toEqual([ACCOUNT_ID, 'k8s', 'etcd', 730]);
  });

  it('matches avatars on the lowercased project-people slug and names an unnamed maintainer neutrally', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return { rows: [{ INSIGHTS_PROJECT_SLUG: 'k8s', MEMBER_ID: 'm-1', MAINTAINER_NAME: null, MAINTAINER_AVATAR_URL: null }] };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) return { rows: [projectsRow({ PROJECT_SLUG: 'K8s' })] };
      return { rows: [] };
    });

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.projects[0]?.maintainers).toEqual([{ id: 'm-1', name: 'Unknown maintainer', avatarUrl: '' }]);
    const [sql, binds] = execute.mock.calls.find(([query]) => String(query).includes('ORG_MAINTAINER_ROLES'))!;
    expect(sql).toContain('AND LOWER(pp.PROJECT_SLUG) = r.INSIGHTS_PROJECT_SLUG');
    expect(binds).toEqual([ACCOUNT_ID, 'k8s', 730]);
  });

  it('flags maintainer roles as unavailable, and stores nothing, when the roles table is missing', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        throw new Error("SQL compilation error:\nObject 'ANALYTICS.PLATINUM_LFX_ONE.ORG_MAINTAINER_ROLES' does not exist or not authorized.");
      }
      if (sql.includes('ORG_LENS_PROJECTS')) return { rows: [projectsRow()] };
      return { rows: [] };
    });

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    expect(response.maintainerRolesUnavailable).toBe(true);
    expect(response.projects.map((project) => project.maintainers)).toEqual([[]]);
    expect(cacheValues.size).toBe(0);
  });

  it('lists the maintainer roles on a requested project hydrated from the catalog for want of activity rows', async () => {
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return {
          rows: [
            { INSIGHTS_PROJECT_SLUG: 'k8s', MEMBER_ID: 'm-1', MAINTAINER_NAME: 'Ada Lovelace', MAINTAINER_AVATAR_URL: null },
            { INSIGHTS_PROJECT_SLUG: 'ghost', MEMBER_ID: 'm-3', MAINTAINER_NAME: 'Grace Hopper', MAINTAINER_AVATAR_URL: null },
          ],
        };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) return { rows: [projectsRow({ PROJECT_SLUG: 'K8s' })] };
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) return { rows: [] };
      // The onboarded catalog hydrates the requested slug the account has no activity row for.
      return { rows: [projectsRow({ PROJECT_ID: 'proj-3', PROJECT_SLUG: 'Ghost', PROJECT_NAME: 'Ghost' })] };
    });

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, ['K8s', ' Ghost ']);

    expect(response.projects.map((project) => [project.slug, project.noActivityYet, project.maintainers])).toEqual([
      ['K8s', undefined, [{ id: 'm-1', name: 'Ada Lovelace', avatarUrl: '' }]],
      ['Ghost', true, [{ id: 'm-3', name: 'Grace Hopper', avatarUrl: '' }]],
    ]);
    const [sql, binds] = execute.mock.calls.find(([query]) => String(query).includes('ORG_MAINTAINER_ROLES'))!;
    expect(sql).toContain('r.INSIGHTS_PROJECT_SLUG IN (?, ?)');
    expect(binds).toEqual([ACCOUNT_ID, 'k8s', 'ghost', 730]);
  });

  it('no longer reads maintainers from the project people table', async () => {
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null);

    const [peopleSql] = execute.mock.calls.find(
      ([query]) => String(query).includes('ORG_LENS_PROJECT_PEOPLE') && !String(query).includes('ORG_MAINTAINER_ROLES')
    )!;
    expect(peopleSql).toContain("AND INVOLVEMENT_ROLE <> 'maintainer'");
  });
});

describe('OrgLensProjectsService.getProjects organization scope (lfx-self-serve-ops#1219)', () => {
  const service = new OrgLensProjectsService();

  const peopleSql = (): string =>
    String(execute.mock.calls.find(([query]) => String(query).includes('ORG_LENS_PROJECT_PEOPLE') && !String(query).includes('ORG_MAINTAINER_ROLES'))![0]);

  beforeEach(() => {
    resolveOrgScope.mockImplementation(async (_snowflake: unknown, _accountId: string, scope: string) => scope);
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) return { rows: [] };
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) return { rows: [] };
      if (sql.includes('ORG_LENS_PROJECTS')) return { rows: [projectsRow()] };
      return { rows: [] };
    });
  });

  it('lists only Insights-scoped contributors under insights, participants unscoped, under a key ending in the scope', async () => {
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'insights', 'include');

    expect(resolveOrgScope).toHaveBeenLastCalledWith(expect.anything(), ACCOUNT_ID, 'insights');

    expect(peopleSql()).toContain("AND INVOLVEMENT_ROLE <> 'maintainer' AND (INVOLVEMENT_ROLE <> 'contributor' OR COALESCE(IS_INSIGHTS_SCOPE, FALSE))\n");
    expect(cacheValues.has(buildOrgCacheKey(ACCOUNT_ID, `projects:v8:${encodeURIComponent(ORG_NAME)}|__top__:insights:include`)!)).toBe(true);
  });

  it("reads today's people SQL under all", async () => {
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'include');

    expect(peopleSql()).toContain("AND INVOLVEMENT_ROLE <> 'maintainer'\n");
    expect(peopleSql()).not.toContain('IS_INSIGHTS_SCOPE');
    expect(resolveOrgScope).toHaveBeenLastCalledWith(expect.anything(), ACCOUNT_ID, 'all');
    expect(cacheValues.has(buildOrgCacheKey(ACCOUNT_ID, `projects:v8:${encodeURIComponent(ORG_NAME)}|__top__:all:include`)!)).toBe(true);
  });

  it('serves all to an account without an Insights organization', async () => {
    resolveOrgScope.mockResolvedValue('all');

    await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'insights', 'include');

    expect(peopleSql()).not.toContain('IS_INSIGHTS_SCOPE');
    expect(cacheValues.has(buildOrgCacheKey(ACCOUNT_ID, `projects:v8:${encodeURIComponent(ORG_NAME)}|__top__:all:include`)!)).toBe(true);
  });
});

describe('OrgLensProjectsService.getProjects team members (lfx-self-serve-ops#1246)', () => {
  const service = new OrgLensProjectsService();
  const TEAM_MEMBER_GATE = "AND (INVOLVEMENT_ROLE <> 'contributor' OR NOT COALESCE(IS_CDP_TEAM_MEMBER, FALSE))";

  const peopleCalls = (): unknown[][] =>
    execute.mock.calls.filter(([query]) => String(query).includes('ORG_LENS_PROJECT_PEOPLE') && !String(query).includes('ORG_MAINTAINER_ROLES'));
  const keyFor = (scope: string, teamMembers: string): string =>
    buildOrgCacheKey(ACCOUNT_ID, `projects:v8:${encodeURIComponent(ORG_NAME)}|__top__:${scope}:${teamMembers}`)!;

  beforeEach(() => {
    resolveOrgScope.mockImplementation(async (_snowflake: unknown, _accountId: string, scope: string) => scope);
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) return { rows: [] };
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) {
        // A team member's contributor row is left out by the gate, as the warehouse would.
        const rows = [
          { PROJECT_SLUG: 'k8s', PARTICIPANT_ID: 'p-1', INVOLVEMENT_ROLE: 'contributor', PARTICIPANT_NAME: 'Ada', PARTICIPANT_AVATAR_URL: null },
          { PROJECT_SLUG: 'k8s', PARTICIPANT_ID: 'p-team', INVOLVEMENT_ROLE: 'contributor', PARTICIPANT_NAME: 'Team', PARTICIPANT_AVATAR_URL: null },
          { PROJECT_SLUG: 'k8s', PARTICIPANT_ID: 'p-team', INVOLVEMENT_ROLE: 'participant', PARTICIPANT_NAME: 'Team', PARTICIPANT_AVATAR_URL: null },
        ];
        return {
          rows: sql.includes('IS_CDP_TEAM_MEMBER') ? rows.filter((row) => !(row.PARTICIPANT_ID === 'p-team' && row.INVOLVEMENT_ROLE === 'contributor')) : rows,
        };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) return { rows: [projectsRow({ PROJECT_SLUG: 'k8s' })] };
      return { rows: [] };
    });
  });

  it('leaves team members out of the contributors by default, keeping them as participants, under a key ending in exclude', async () => {
    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all');

    const [sql, , options] = peopleCalls()[0];
    expect(String(sql)).toContain(`AND INVOLVEMENT_ROLE <> 'maintainer' ${TEAM_MEMBER_GATE}\n`);
    expect(options).toEqual({ expectInvalidIdentifier: 'IS_CDP_TEAM_MEMBER' });
    expect(response.projects[0]?.contributors.map((person) => person.id)).toEqual(['p-1']);
    expect(response.projects[0]?.participants.map((person) => person.id)).toEqual(['p-team']);
    expect(response.teamMembersUnavailable).toBeUndefined();
    expect(cacheValues.has(keyFor('all', 'exclude'))).toBe(true);
  });

  it('applies both contributor gates under insights and exclude', async () => {
    await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'insights', 'exclude');

    expect(String(peopleCalls()[0][0])).toContain(
      `AND INVOLVEMENT_ROLE <> 'maintainer' AND (INVOLVEMENT_ROLE <> 'contributor' OR COALESCE(IS_INSIGHTS_SCOPE, FALSE)) ${TEAM_MEMBER_GATE}\n`
    );
  });

  it('counts team members under include, without the flag in the SQL, under its own key', async () => {
    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'include');

    const [sql, , options] = peopleCalls()[0];
    expect(String(sql)).not.toContain('IS_CDP_TEAM_MEMBER');
    expect(options).toBeUndefined();
    expect(response.projects[0]?.contributors.map((person) => person.id)).toEqual(['p-1', 'p-team']);
    expect(cacheValues.has(keyFor('all', 'include'))).toBe(true);
    expect(cacheValues.has(keyFor('all', 'exclude'))).toBe(false);
  });

  it('serves each pick from its own cache entry', async () => {
    const excluded = await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'exclude');
    const included = await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'include');
    const reads = execute.mock.calls.length;

    expect((await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'exclude')).projects[0]?.contributors).toEqual(excluded.projects[0]?.contributors);
    expect((await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'include')).projects[0]?.contributors).toEqual(included.projects[0]?.contributors);
    expect(execute.mock.calls.length).toBe(reads);
  });

  it('falls back to include, flags it and stores nothing while the team-member flag is not in the warehouse', async () => {
    const people = execute.getMockImplementation()!;
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('IS_CDP_TEAM_MEMBER')) {
        throw new Error("SQL compilation error: error line 9 at position 70\ninvalid identifier 'IS_CDP_TEAM_MEMBER'");
      }
      return people(sql);
    });

    const response = await service.getProjects(ACCOUNT_ID, ORG_NAME, null, 'all', 'exclude');

    expect(response.teamMembersUnavailable).toBe(true);
    expect(response.projects[0]?.contributors.map((person) => person.id)).toEqual(['p-1', 'p-team']);
    expect(cacheValues.size).toBe(0);
  });
});

describe('OrgLensProjectsService.getFamilyProjects (lfx-self-serve#5396)', () => {
  const service = new OrgLensProjectsService();
  const LABS = '0014100000LabsAAAA';
  const ROLL_UP_KEY = 'family-0014100000AcmeAAAA';
  const req = {} as Request;

  const family = (names: Record<string, string> = {}, company?: string) =>
    service.familyScope(
      {
        rollUpKey: ROLL_UP_KEY,
        rootUid: ACCOUNT_ID,
        members: [
          { uid: LABS, accountId: LABS, name: names[LABS] ?? 'Acme Labs', logoUrl: null },
          { uid: ACCOUNT_ID, accountId: ACCOUNT_ID, name: names[ACCOUNT_ID] ?? 'Acme', logoUrl: null },
        ],
        complete: false,
        excludedCount: 1,
      },
      company
    );
  const familyKeys = (): string[] => [...cacheValues.keys()].filter((key) => key.includes('projects-family'));
  const callFor = (needle: string, without?: string): unknown[] =>
    execute.mock.calls.find(([query]) => String(query).includes(needle) && (!without || !String(query).includes(without)))!;

  beforeEach(() => {
    execute.mockReset();
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_LENS_ACCOUNT_CONTEXT')) {
        return { rows: [{ ACCOUNT_ID, CDEV_ORG_ID: 'cdev-acme', CDEV_ORG_NAME: 'Acme Insights', RELATED_ORG_COUNT: 2, HAS_INSIGHTS_ORG: true }] };
      }
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        return { rows: [{ ACCOUNT_ID: LABS, INSIGHTS_PROJECT_SLUG: 'k8s', MEMBER_ID: 'm-1', MAINTAINER_NAME: 'Maintainer One', MAINTAINER_AVATAR_URL: null }] };
      }
      if (sql.includes('ORG_LENS_PROJECT_PEOPLE')) {
        return {
          rows: [
            {
              ACCOUNT_ID,
              PROJECT_SLUG: 'k8s',
              PARTICIPANT_ID: 'p-1',
              INVOLVEMENT_ROLE: 'contributor',
              PARTICIPANT_NAME: 'Person One',
              PARTICIPANT_AVATAR_URL: null,
            },
            {
              ACCOUNT_ID: LABS,
              PROJECT_SLUG: 'k8s',
              PARTICIPANT_ID: 'p-1',
              INVOLVEMENT_ROLE: 'contributor',
              PARTICIPANT_NAME: 'Person One',
              PARTICIPANT_AVATAR_URL: null,
            },
          ],
        };
      }
      if (sql.includes('ORG_LENS_PROJECTS')) {
        return {
          rows: [
            projectsRow({ HEALTH_SCORE_CATEGORY_V2: 'Healthy', HEALTH_OVERALL_SCORE_V2: 80 }),
            projectsRow({ ACCOUNT_ID: LABS, HEALTH_SCORE_CATEGORY_V2: 'Healthy', HEALTH_OVERALL_SCORE_V2: 80, TECHNICAL_INFLUENCE: 'leading' }),
          ],
        };
      }
      return { rows: [] };
    });
  });

  it('lists each company on its own row with its own figures, alphabetical by company, without merging a shared project', async () => {
    const response = await service.getFamilyProjects(req, family(), 'All Acme Companies', 'all', 'exclude');

    expect(response.projects.map((project) => [project.organization?.name, project.slug, project.technicalInfluence, project.health])).toEqual([
      ['Acme', 'k8s', 'silent', 'healthy'],
      ['Acme Labs', 'k8s', 'leading', 'healthy'],
    ]);
    expect(response.projects.map((project) => [project.contributors.length, project.maintainers.length, project.participants.length])).toEqual([
      [1, 0, 0],
      [1, 1, 0],
    ]);
    expect(response.organizations).toEqual([
      { accountId: ACCOUNT_ID, name: 'Acme' },
      { accountId: LABS, name: 'Acme Labs' },
    ]);
    expect(response.rollUp).toEqual({ complete: false, excludedCount: 1 });
    expect(response.orgName).toBe('All Acme Companies');
  });

  it('ranks each company separately, reads contributors only, and applies the Insights gate to the company that has one', async () => {
    await service.getFamilyProjects(req, family(), '', 'insights', 'include');

    const [projectsSql, projectsBinds] = callFor('ORG_LENS_PROJECTS');
    expect(String(projectsSql)).toContain('WHERE ACCOUNT_ID IN (?, ?)');
    expect(String(projectsSql)).toContain(
      'QUALIFY ROW_NUMBER() OVER (PARTITION BY ACCOUNT_ID ORDER BY ORG_PROJECT_RANK ASC, PROJECT_NAME ASC, PROJECT_SLUG ASC) <= 50'
    );
    expect(projectsBinds).toEqual([ACCOUNT_ID, LABS]);

    const [peopleSql, peopleBinds] = callFor('ORG_LENS_PROJECT_PEOPLE', 'ORG_MAINTAINER_ROLES');
    expect(String(peopleSql)).toContain("WHERE INVOLVEMENT_ROLE = 'contributor'");
    expect(String(peopleSql)).toContain(
      '(ACCOUNT_ID = ? AND PROJECT_SLUG IN (?) AND COALESCE(IS_INSIGHTS_SCOPE, FALSE)) OR (ACCOUNT_ID = ? AND PROJECT_SLUG IN (?))'
    );
    expect(peopleBinds).toEqual([ACCOUNT_ID, 'k8s', LABS, 'k8s']);

    const [, maintainerBinds] = callFor('ORG_MAINTAINER_ROLES');
    expect(maintainerBinds).toEqual([ACCOUNT_ID, 'k8s', LABS, 'k8s', 730]);
  });

  it('serves a hit equal to the miss that stored it, naming each company as the roll-up gate names it now', async () => {
    const miss = await service.getFamilyProjects(req, family(), 'All Acme Companies', 'all', 'exclude');
    const reads = execute.mock.calls.length;
    const hit = await service.getFamilyProjects(req, family({ [LABS]: 'Acme Research' }), 'All Acme Companies', 'all', 'exclude');

    expect(execute.mock.calls.length).toBe(reads);
    expect(familyKeys()).toHaveLength(1);
    expect(hit.projects.map((project) => ({ ...project, organization: undefined }))).toEqual(
      miss.projects.map((project) => ({ ...project, organization: undefined }))
    );
    expect(hit.projects.map((project) => project.organization?.name)).toEqual(['Acme', 'Acme Research']);
  });

  it('serves a hit in the current company order when a rename moves a company ahead of another', async () => {
    await service.getFamilyProjects(req, family(), '', 'all', 'exclude');
    const reads = execute.mock.calls.length;
    const renamed = family({ [LABS]: 'Aardvark Labs' });

    const hit = await service.getFamilyProjects(req, renamed, '', 'all', 'exclude');
    expect(execute.mock.calls.length).toBe(reads);
    cacheValues.clear();
    const miss = await service.getFamilyProjects(req, renamed, '', 'all', 'exclude');

    expect(hit.projects.map((project) => project.organization?.name)).toEqual(['Aardvark Labs', 'Acme']);
    expect(hit.projects).toEqual(miss.projects);
  });

  it('keys the entry on the served companies, so the Company filter never reads the whole family entry', async () => {
    await service.getFamilyProjects(req, family(), '', 'all', 'exclude');
    const narrowed = await service.getFamilyProjects(req, family({}, LABS), '', 'all', 'exclude');

    expect(familyKeys()).toHaveLength(2);
    expect(narrowed.projects.every((project) => project.organization?.accountId === LABS)).toBe(true);
    expect(narrowed.organizations).toHaveLength(2);
  });

  it('serves, and never stores, a read whose maintainer roles table is missing', async () => {
    const reads = execute.getMockImplementation()!;
    execute.mockImplementation(async (sql: string) => {
      if (sql.includes('ORG_MAINTAINER_ROLES')) {
        throw new Error("SQL compilation error:\nObject 'ANALYTICS.PLATINUM_LFX_ONE.ORG_MAINTAINER_ROLES' does not exist or not authorized.");
      }
      return reads(sql);
    });

    const response = await service.getFamilyProjects(req, family(), '', 'all', 'exclude');

    expect(response.maintainerRolesUnavailable).toBe(true);
    expect(response.projects).toHaveLength(2);
    expect(familyKeys()).toHaveLength(0);
  });

  it('misses on a stored entry naming a company outside the served set', async () => {
    await service.getFamilyProjects(req, family(), '', 'all', 'exclude');
    const [key] = familyKeys();
    const stored = JSON.parse(cacheValues.get(key)!);
    cacheValues.set(key, JSON.stringify({ ...stored, accountIds: ['0014100000OtherAAA', LABS] }));
    const reads = execute.mock.calls.length;

    const response = await service.getFamilyProjects(req, family(), '', 'all', 'exclude');

    expect(execute.mock.calls.length).toBeGreaterThan(reads);
    expect(response.projects.map((project) => project.organization?.accountId)).toEqual([ACCOUNT_ID, LABS]);
  });
});
