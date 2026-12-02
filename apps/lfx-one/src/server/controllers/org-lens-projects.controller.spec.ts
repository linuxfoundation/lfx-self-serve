// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { Request, Response } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getProjects,
  getFamilyProjects,
  searchProjects,
  getWorkspaces,
  getEmployeeViewWorkspaces,
  getOrgLensViewMode,
  resolveOrgLensRollUp,
  redactWorkspacesForEmployeeView,
  logger,
} = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getFamilyProjects: vi.fn(),
  searchProjects: vi.fn(),
  getWorkspaces: vi.fn(),
  getEmployeeViewWorkspaces: vi.fn(),
  resolveOrgLensRollUp: vi.fn(),
  getOrgLensViewMode: vi.fn(() => 'full'),
  redactWorkspacesForEmployeeView: vi.fn((_req: unknown, _org: string, response: unknown) => response),
  logger: { startOperation: vi.fn(() => 0), success: vi.fn(), error: vi.fn(), warning: vi.fn(), debug: vi.fn(), info: vi.fn() },
}));

// validation.helper imports `@lfx-one/shared/utils`, whose barrel pulls Angular; see validation.helper.spec.ts.
// The real parsers stand in for the barrel (vi.mock factories are hoisted, so the modules load dynamically).
vi.mock('@lfx-one/shared/utils', async () => ({
  ...(await import('../../../../../packages/shared/src/utils/org-commit-filters.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-lens-time-range.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-team-members.utils')),
  ...(await import('../../../../../packages/shared/src/utils/org-scope.utils')),
}));
vi.mock('../services/org-lens-projects.service', () => ({
  OrgLensProjectsService: class {
    public getProjects = getProjects;
    public getFamilyProjects = getFamilyProjects;
    public searchProjects = searchProjects;
    public getWorkspaces = getWorkspaces;
    public getEmployeeViewWorkspaces = getEmployeeViewWorkspaces;
    public familyScope = (rollUp: { rollUpKey: string; members: { accountId: string }[] }, company?: string) => ({
      rollUpKey: rollUp.rollUpKey,
      members: company ? rollUp.members.filter((member) => member.accountId === company) : rollUp.members,
      organizations: rollUp.members,
      coverage: { complete: true, excludedCount: 0 },
    });
  },
}));
vi.mock('../services/org-role-grants.service', () => ({ OrgRoleGrantsService: class {} }));
vi.mock('../helpers/org-lens-roll-up.helper', () => ({ resolveOrgLensRollUp }));
vi.mock('../helpers/org-lens-read-access.helper', () => ({ getOrgLensViewMode }));
vi.mock('../helpers/org-lens-projects-employee-view.helper', () => ({
  redactProjectsForEmployeeView: (_req: unknown, _org: string, response: unknown) => response,
  redactWorkspacesForEmployeeView,
}));
vi.mock('../services/logger.service', () => ({ logger }));

import { ServiceValidationError } from '../errors';
import { OrgLensProjectsController } from './org-lens-projects.controller';

const ORG_UID = '001410000000000AAA';

function buildReq(query: Record<string, unknown>): Request {
  return { params: { orgUid: ORG_UID }, query, path: '/test' } as unknown as Request;
}

function buildRes(): Response {
  return { setHeader: vi.fn(), json: vi.fn() } as unknown as Response;
}

describe('OrgLensProjectsController organization scope (lfx-self-serve-ops#1219)', () => {
  const controller = new OrgLensProjectsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getProjects.mockResolvedValue({ orgSlug: 'acme', orgName: 'Acme', dataUpdatedAt: '2026-10-30T00:00:00Z', projects: [] });
  });

  it.each([
    [{}, 'insights'],
    [{ orgScope: 'all' }, 'all'],
    [{ orgScope: 'insights' }, 'insights'],
  ])('passes the scope of %o to the service as %s', async (query, expected) => {
    const next = vi.fn();

    await controller.getProjects(buildReq({ orgName: 'Acme', slugs: 'k8s', ...query }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(getProjects).toHaveBeenCalledWith(ORG_UID, 'Acme', ['k8s'], expected, 'exclude');
  });

  it('rejects an unknown scope with a 400 before the service', async () => {
    const next = vi.fn();

    await controller.getProjects(buildReq({ orgScope: 'every' }), buildRes(), next);

    expect(getProjects).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400 });
  });
});

describe('OrgLensProjectsController team members (lfx-self-serve-ops#1246)', () => {
  const controller = new OrgLensProjectsController();

  beforeEach(() => {
    vi.clearAllMocks();
    getProjects.mockResolvedValue({ orgSlug: 'acme', orgName: 'Acme', dataUpdatedAt: '2026-10-30T00:00:00Z', projects: [] });
  });

  it.each([
    [{}, 'exclude'],
    [{ teamMembers: 'exclude' }, 'exclude'],
    [{ teamMembers: 'include' }, 'include'],
  ])('passes the team members pick of %o to the service as %s', async (query, expected) => {
    const next = vi.fn();

    await controller.getProjects(buildReq({ orgName: 'Acme', slugs: 'k8s', ...query }), buildRes(), next);

    expect(next).not.toHaveBeenCalled();
    expect(getProjects).toHaveBeenCalledWith(ORG_UID, 'Acme', ['k8s'], 'insights', expected);
  });

  it('rejects an unknown team members pick with a 400 naming the field before the service', async () => {
    const next = vi.fn();

    await controller.getProjects(buildReq({ teamMembers: 'only' }), buildRes(), next);

    expect(getProjects).not.toHaveBeenCalled();
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(next.mock.calls[0][0]).toMatchObject({ statusCode: 400 });
    expect((next.mock.calls[0][0] as Error).message).toContain('teamMembers');
  });
});

describe('OrgLensProjectsController workspaces in the all employee view (epic #5845)', () => {
  const controller = new OrgLensProjectsController();
  const defaultWorkspace = { workspaces: [{ id: 'all-activities', name: 'All Activities', projectSlugs: ['k8s', 'envoy'] }] };

  beforeEach(() => {
    vi.clearAllMocks();
    getOrgLensViewMode.mockReturnValue('full');
  });

  it('serves a grantless employee the company-derived default workspace and never reads or seeds the workspace store', async () => {
    getOrgLensViewMode.mockReturnValue('employee');
    getEmployeeViewWorkspaces.mockResolvedValue(defaultWorkspace);
    const res = buildRes();
    const next = vi.fn();

    await controller.getWorkspaces(buildReq({}), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(getEmployeeViewWorkspaces).toHaveBeenCalledWith(ORG_UID);
    expect(getWorkspaces).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(defaultWorkspace);
  });

  it('leaves the full view on the workspace store', async () => {
    getWorkspaces.mockResolvedValue({ workspaces: [] });

    await controller.getWorkspaces(buildReq({}), buildRes(), vi.fn());

    expect(getWorkspaces).toHaveBeenCalled();
    expect(getEmployeeViewWorkspaces).not.toHaveBeenCalled();
  });
});

describe('OrgLensProjectsController — a family roll-up key (lfx-self-serve#5396)', () => {
  const controller = new OrgLensProjectsController();
  const ROLL_UP_KEY = 'family-001410000000000TOP';
  const SIBLING = '001410000000000SIB';
  const OUTSIDER = '001410000000000OUT';
  const members = [
    { uid: ORG_UID, accountId: ORG_UID, name: 'Acme', logoUrl: null },
    { uid: SIBLING, accountId: SIBLING, name: 'Acme Labs', logoUrl: null },
  ];
  const rollUpReq = (query: Record<string, unknown>): Request => ({ params: { orgUid: ROLL_UP_KEY }, query, path: '/test' }) as unknown as Request;

  beforeEach(() => {
    vi.clearAllMocks();
    resolveOrgLensRollUp.mockResolvedValue({ rollUpKey: ROLL_UP_KEY, rootUid: '001410000000000TOP', members, complete: true, excludedCount: 0 });
    getFamilyProjects.mockResolvedValue({ orgSlug: 'acme', orgName: 'Acme', dataUpdatedAt: '2026-12-01T00:00:00Z', projects: [] });
  });

  it('serves the family read through the roll-up gate with the scope picks, never the single-company read', async () => {
    const res = buildRes();
    const next = vi.fn();

    await controller.getProjects(rollUpReq({ orgName: 'All Acme Companies', orgScope: 'all', teamMembers: 'include' }), res, next);

    expect(next).not.toHaveBeenCalled();
    expect(resolveOrgLensRollUp.mock.calls[0][1]).toBe(ROLL_UP_KEY);
    expect(getFamilyProjects.mock.calls[0][1].members).toEqual(members);
    expect(getFamilyProjects.mock.calls[0].slice(2)).toEqual(['All Acme Companies', 'all', 'include']);
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(getProjects).not.toHaveBeenCalled();
  });

  it('narrows the read to the company the Company filter names, and refuses one outside the roll-up', async () => {
    const next = vi.fn();

    await controller.getProjects(rollUpReq({ company: SIBLING }), buildRes(), next);
    expect(next).not.toHaveBeenCalled();
    expect(getFamilyProjects.mock.calls[0][1].members.map((member: { accountId: string }) => member.accountId)).toEqual([SIBLING]);
    expect(getFamilyProjects.mock.calls[0][1].organizations).toEqual(members);

    await controller.getProjects(rollUpReq({ company: OUTSIDER }), buildRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect((next.mock.calls[0][0] as Error).message).toContain('company');
    expect(getFamilyProjects).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['repeated', { company: [ORG_UID, SIBLING] }],
    ['empty', { company: '' }],
  ])('refuses a %s company instead of widening to the whole family', async (_name, query) => {
    const next = vi.fn();

    await controller.getProjects(rollUpReq(query), buildRes(), next);

    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect(getFamilyProjects).not.toHaveBeenCalled();
  });

  it.each([['k8s'], ['']])('refuses slugs=%j with a roll-up key before the gate runs, since a roll-up reads no workspace', async (slugs) => {
    const next = vi.fn();

    await controller.getProjects(rollUpReq({ slugs }), buildRes(), next);

    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect((next.mock.calls[0][0] as Error).message).toContain('slugs');
    expect(resolveOrgLensRollUp).not.toHaveBeenCalled();
    expect(getFamilyProjects).not.toHaveBeenCalled();
  });

  it('rejects an unknown scope pick with a 400 before the family read', async () => {
    const next = vi.fn();

    await controller.getProjects(rollUpReq({ orgScope: 'every' }), buildRes(), next);

    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect((next.mock.calls[0][0] as Error).message).toContain('orgScope');
    expect(getFamilyProjects).not.toHaveBeenCalled();
  });

  it('rejects an unknown team members pick with a 400 before the family read', async () => {
    const next = vi.fn();

    await controller.getProjects(rollUpReq({ teamMembers: 'every' }), buildRes(), next);

    expect(next.mock.calls[0][0]).toBeInstanceOf(ServiceValidationError);
    expect((next.mock.calls[0][0] as Error).message).toContain('teamMembers');
    expect(getFamilyProjects).not.toHaveBeenCalled();
  });

  it('keeps refusing a roll-up key on project search and on the workspaces read', async () => {
    const next = vi.fn();

    await controller.searchProjects(rollUpReq({ q: 'kube' }), buildRes(), next);
    await controller.getWorkspaces(rollUpReq({}), buildRes(), next);

    expect(next).toHaveBeenCalledTimes(2);
    expect(next.mock.calls.every(([error]) => error instanceof ServiceValidationError)).toBe(true);
    expect([searchProjects, getWorkspaces, getEmployeeViewWorkspaces, getFamilyProjects].every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });

  it('stops before the service when the roll-up gate refuses the caller, and passes a failed read on as an error', async () => {
    resolveOrgLensRollUp.mockRejectedValueOnce(new Error('forbidden'));
    const next = vi.fn();

    await controller.getProjects(rollUpReq({}), buildRes(), next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(getFamilyProjects).not.toHaveBeenCalled();

    getFamilyProjects.mockRejectedValueOnce(new Error('Warehouse timeout'));
    await controller.getProjects(rollUpReq({}), buildRes(), next);
    expect(next).toHaveBeenCalledTimes(2);
    expect((next.mock.calls[1][0] as Error).message).toBe('Warehouse timeout');
  });
});
