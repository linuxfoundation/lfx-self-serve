// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Request } from 'express';

const { gatewayFetch, getUserServiceBaseUrl, loggerWarning, isImpersonating } = vi.hoisted(() => ({
  gatewayFetch: vi.fn(),
  getUserServiceBaseUrl: vi.fn(() => 'https://gw.test/user-service/v1'),
  loggerWarning: vi.fn(),
  isImpersonating: vi.fn(() => false),
}));

vi.mock('../helpers/gateway-fetch.helper', () => ({ gatewayFetch }));
vi.mock('../helpers/api-gateway.helper', () => ({ getUserServiceBaseUrl }));
vi.mock('../utils/auth-helper', () => ({ isImpersonating }));
vi.mock('./logger.service', () => ({
  logger: { warning: loggerWarning, info: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn() },
}));

import { PROJECT_CLA_ERROR_CODES } from '@lfx-one/shared/constants';
import { buildProjectClaAcsPermissions } from '@lfx-one/shared/utils';

import { MicroserviceError } from '../errors';
import { ProjectClaAccessService } from './project-cla-access.service';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const PROJECT_SFID = 'a0900000000TestAAA';
const CHECKS_URL = 'https://gw.test/user-service/v1/me/permissions/checks';
const STAFF_ROLE_URL = 'https://gw.test/user-service/v1/me/permissions?role=lf-staff';
const VIEW = `cla_group:view:project:${PROJECT_SFID}`;
const CREATE = `cla_group_create:create:project:${PROJECT_SFID}`;

function answer(checks: unknown, lfStaff: unknown): void {
  gatewayFetch.mockImplementation(async (_req: Request, url: string) => {
    const value = url === CHECKS_URL ? checks : lfStaff;
    if (value instanceof Error) throw value;
    return value;
  });
}

describe('ProjectClaAccessService', () => {
  const service = new ProjectClaAccessService();
  let req: Request;

  beforeEach(() => {
    vi.clearAllMocks();
    getUserServiceBaseUrl.mockReturnValue('https://gw.test/user-service/v1');
    isImpersonating.mockReturnValue(false);
    req = {} as Request;
  });

  it('asks PCC’s permission checks for the project in one POST and returns them by name', async () => {
    answer({ [VIEW]: true, [CREATE]: false }, { Permissions: [] });

    const access = await service.getAccess(req, PROJECT_UID, PROJECT_SFID);

    expect(gatewayFetch).toHaveBeenCalledWith(
      req,
      CHECKS_URL,
      expect.objectContaining({ method: 'POST', body: buildProjectClaAcsPermissions(PROJECT_SFID), bearerToken: undefined, redactResponseBody: true })
    );
    expect(access.projectUid).toBe(PROJECT_UID);
    expect(access.permissions.claGroupView).toBe(true);
    expect(access.permissions.claGroupCreate).toBe(false);
    expect(access.permissions.projectSignaturesView).toBe(false);
  });

  it('reads the lf-staff role and is LF staff when ACS returns a permission for it', async () => {
    answer({}, { Permissions: [{ Resource: 'lf' }] });

    const access = await service.getAccess(req, PROJECT_UID, PROJECT_SFID);

    expect(gatewayFetch).toHaveBeenCalledWith(req, STAFF_ROLE_URL, expect.objectContaining({ redactResponseBody: true }));
    expect(access.isLfStaff).toBe(true);
  });

  it.each([{ Permissions: [] }, {}, null])('is not LF staff when the role answer is %j', async (lfStaff) => {
    answer({}, lfStaff);

    expect((await service.getAccess(req, PROJECT_UID, PROJECT_SFID)).isLfStaff).toBe(false);
  });

  it('reads the lf-staff role once per request', async () => {
    answer({}, { Permissions: [{ Resource: 'lf' }] });

    expect(await service.isLfStaff(req)).toBe(true);
    expect(await service.isLfStaff(req)).toBe(true);

    expect(gatewayFetch.mock.calls.filter(([, url]) => url === STAFF_ROLE_URL)).toHaveLength(1);
  });

  it('treats a failed lf-staff read as not LF staff and still returns the permissions', async () => {
    answer({ [VIEW]: true }, new MicroserviceError('down', 503, 'X'));

    const access = await service.getAccess(req, PROJECT_UID, PROJECT_SFID);

    expect(access.isLfStaff).toBe(false);
    expect(access.permissions.claGroupView).toBe(true);
    expect(loggerWarning).toHaveBeenCalledWith(req, 'check_project_cla_lf_staff', expect.any(String), expect.any(Object));
  });

  it('answers 502 EASYCLA_UNAVAILABLE when the permission check fails, not a no-access answer', async () => {
    answer(new MicroserviceError('down', 503, 'X'), { Permissions: [] });

    await expect(service.getAccess(req, PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
  });

  it('asks both questions with the impersonated user’s token', async () => {
    isImpersonating.mockReturnValue(true);
    req = { bearerToken: 'target-token' } as Request;
    answer({ [VIEW]: true }, { Permissions: [] });

    await service.getAccess(req, PROJECT_UID, PROJECT_SFID);

    expect(gatewayFetch).toHaveBeenCalledWith(req, CHECKS_URL, expect.objectContaining({ bearerToken: 'target-token' }));
    expect(gatewayFetch).toHaveBeenCalledWith(req, STAFF_ROLE_URL, expect.objectContaining({ bearerToken: 'target-token' }));
  });

  describe('canCreateClaGroups (#6716)', () => {
    const CLA_GROUP_VIEW = `cla_group:view:project:${PROJECT_SFID}`;
    const CLA_GROUP_CREATE = `cla_group_create:create:project:${PROJECT_SFID}`;

    it.each([
      [true, true, true],
      [false, true, false],
      [true, false, false],
    ])('with view %s and create %s from ACS answers %s', async (view, create, expected) => {
      answer({ [CLA_GROUP_VIEW]: view, [CLA_GROUP_CREATE]: create }, { Permissions: [] });

      await expect(service.canCreateClaGroups(req, PROJECT_SFID)).resolves.toBe(expected);
    });

    it('rejects as unavailable, never as allowed, when ACS cannot answer', async () => {
      answer(new Error('down'), { Permissions: [] });

      await expect(service.canCreateClaGroups(req, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });
  });

  describe('canConnectGitlabGroups (#6712)', () => {
    const GITLAB_CREATE = `gitlab_organizations:create:project:${PROJECT_SFID}`;

    it('is true only when ACS allows creating GitLab groups on the project', async () => {
      answer({ [GITLAB_CREATE]: true }, { Permissions: [] });
      await expect(service.canConnectGitlabGroups(req, PROJECT_SFID)).resolves.toBe(true);

      answer({ [GITLAB_CREATE]: false }, { Permissions: [] });
      await expect(service.canConnectGitlabGroups(req, PROJECT_SFID)).resolves.toBe(false);
    });

    it('rejects as unavailable, never as allowed, when ACS cannot answer', async () => {
      answer(new Error('down'), { Permissions: [] });

      await expect(service.canConnectGitlabGroups(req, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });

    it('reads view and create from one ACS answer', async () => {
      answer({ [`gitlab_organizations:view_all:project:${PROJECT_SFID}`]: true, [GITLAB_CREATE]: false }, { Permissions: [] });

      await expect(service.gitlabGroupPermissions(req, PROJECT_SFID)).resolves.toEqual({ view: true, create: false });
      expect(gatewayFetch).toHaveBeenCalledTimes(1);
    });

    it('rejects as unavailable rather than reading an outage as a refusal', async () => {
      answer(new Error('down'), { Permissions: [] });

      await expect(service.gitlabGroupPermissions(req, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });
  });

  describe('gerritInstancePermissions (#7435)', () => {
    it('reads gerrits view_all and gerrit remove from one ACS answer', async () => {
      answer({ [`gerrits:view_all:project:${PROJECT_SFID}`]: true, [`gerrit:remove:project:${PROJECT_SFID}`]: false }, { Permissions: [] });

      await expect(service.gerritInstancePermissions(req, PROJECT_SFID)).resolves.toEqual({ view: true, remove: false });
      expect(gatewayFetch).toHaveBeenCalledTimes(1);
    });

    it('rejects as unavailable rather than reading an outage as a refusal', async () => {
      answer(new Error('down'), { Permissions: [] });

      await expect(service.gerritInstancePermissions(req, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });
  });

  describe('canViewEvents (#7769)', () => {
    it('reads foundation_events view_all, the check PCC gates its activity log on', async () => {
      answer({ [`foundation_events:view_all:project:${PROJECT_SFID}`]: true }, { Permissions: [] });
      await expect(service.canViewEvents(req, PROJECT_SFID)).resolves.toBe(true);

      answer(
        { [`foundation_events:view_all:project:${PROJECT_SFID}`]: false, [`project_signatures:view_all:project:${PROJECT_SFID}`]: true },
        { Permissions: [] }
      );
      await expect(service.canViewEvents(req, PROJECT_SFID)).resolves.toBe(false);
    });

    it('rejects as unavailable rather than reading an outage as a refusal', async () => {
      answer(new Error('down'), { Permissions: [] });

      await expect(service.canViewEvents(req, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    });
  });

  it('never answers for the impersonator when the target token is missing', async () => {
    isImpersonating.mockReturnValue(true);
    answer({ [VIEW]: true }, { Permissions: [{ Resource: 'lf' }] });

    await expect(service.getAccess(req, PROJECT_UID, PROJECT_SFID)).rejects.toMatchObject({ statusCode: 502, code: PROJECT_CLA_ERROR_CODES.unavailable });
    expect(gatewayFetch).not.toHaveBeenCalled();
  });
});
