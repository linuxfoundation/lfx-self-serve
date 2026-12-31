// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import '@angular/compiler';

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  resolveProjectSfid,
  listClaGroups,
  findClaGroupSummary,
  getClaGroupDetail,
  listGithubOrganizations,
  addGithubOrganization,
  enforceGithubRepositories,
  unenforceGithubRepository,
  updateGithubOrganizationConfig,
  disassociateGithubOrganization,
  listGitlabGroups,
  addGitlabGroup,
  listGerritInstances,
  unlinkGerritInstance,
  setGitlabRepositoriesEnforced,
  updateGitlabGroupConfig,
  disassociateGitlabGroup,
  listIclaSignatures,
  invalidateIcla,
  getIclaSignedDocument,
  getIclaSignedPdfsZip,
  getIclaSignaturesCsv,
  listCclaSignatures,
  listCclaContributors,
  getCclaSignedDocument,
  getCclaSignedPdfsZip,
  getCclaSignaturesCsv,
  getCclaContributorsCsv,
  listProjectActivity,
  listClaGroupActivity,
  getProjectActivityCsv,
  getClaGroupActivityCsv,
  requireLfStaff,
  getWizardContext,
  checkName,
  getTemplatePreview,
  createClaGroup,
  updateClaGroup,
  getClaGroupProjects,
  setClaGroupProjectEnrolled,
  updateClaGroupTemplate,
  isImpersonating,
  getEffectiveUsername,
  getEffectiveEmail,
  isFlagEnabled,
  getAccess,
} = vi.hoisted(() => ({
  resolveProjectSfid: vi.fn(),
  listClaGroups: vi.fn(),
  findClaGroupSummary: vi.fn(),
  getClaGroupDetail: vi.fn(),
  listGithubOrganizations: vi.fn(),
  addGithubOrganization: vi.fn(),
  enforceGithubRepositories: vi.fn(),
  unenforceGithubRepository: vi.fn(),
  updateGithubOrganizationConfig: vi.fn(),
  disassociateGithubOrganization: vi.fn(),
  listGitlabGroups: vi.fn(),
  addGitlabGroup: vi.fn(),
  listGerritInstances: vi.fn(),
  unlinkGerritInstance: vi.fn(),
  setGitlabRepositoriesEnforced: vi.fn(),
  updateGitlabGroupConfig: vi.fn(),
  disassociateGitlabGroup: vi.fn(),
  listIclaSignatures: vi.fn(),
  invalidateIcla: vi.fn(),
  getIclaSignedDocument: vi.fn(),
  getIclaSignedPdfsZip: vi.fn(),
  getIclaSignaturesCsv: vi.fn(),
  listCclaSignatures: vi.fn(),
  listCclaContributors: vi.fn(),
  getCclaSignedDocument: vi.fn(),
  getCclaSignedPdfsZip: vi.fn(),
  getCclaSignaturesCsv: vi.fn(),
  getCclaContributorsCsv: vi.fn(),
  listProjectActivity: vi.fn(),
  listClaGroupActivity: vi.fn(),
  getProjectActivityCsv: vi.fn(),
  getClaGroupActivityCsv: vi.fn(),
  requireLfStaff: vi.fn(),
  getWizardContext: vi.fn(),
  checkName: vi.fn(),
  getTemplatePreview: vi.fn(),
  createClaGroup: vi.fn(),
  updateClaGroup: vi.fn(),
  getClaGroupProjects: vi.fn(),
  setClaGroupProjectEnrolled: vi.fn(),
  updateClaGroupTemplate: vi.fn(),
  isImpersonating: vi.fn(),
  getEffectiveUsername: vi.fn(),
  getEffectiveEmail: vi.fn(),
  isFlagEnabled: vi.fn(),
  getAccess: vi.fn(),
}));

vi.mock('../services/project-cla.service', () => ({
  ProjectClaService: class {
    public resolveProjectSfid = resolveProjectSfid;
    public listClaGroups = listClaGroups;
    public findClaGroupSummary = findClaGroupSummary;
    public getClaGroupDetail = getClaGroupDetail;
    public listGithubOrganizations = listGithubOrganizations;
    public addGithubOrganization = addGithubOrganization;
    public enforceGithubRepositories = enforceGithubRepositories;
    public unenforceGithubRepository = unenforceGithubRepository;
    public updateGithubOrganizationConfig = updateGithubOrganizationConfig;
    public disassociateGithubOrganization = disassociateGithubOrganization;
    public listGitlabGroups = listGitlabGroups;
    public addGitlabGroup = addGitlabGroup;
    public listGerritInstances = listGerritInstances;
    public unlinkGerritInstance = unlinkGerritInstance;
    public setGitlabRepositoriesEnforced = setGitlabRepositoriesEnforced;
    public updateGitlabGroupConfig = updateGitlabGroupConfig;
    public disassociateGitlabGroup = disassociateGitlabGroup;
    public listIclaSignatures = listIclaSignatures;
    public invalidateIcla = invalidateIcla;
    public getIclaSignedDocument = getIclaSignedDocument;
    public getIclaSignedPdfsZip = getIclaSignedPdfsZip;
    public getIclaSignaturesCsv = getIclaSignaturesCsv;
    public listCclaSignatures = listCclaSignatures;
    public listCclaContributors = listCclaContributors;
    public getCclaSignedDocument = getCclaSignedDocument;
    public getCclaSignedPdfsZip = getCclaSignedPdfsZip;
    public getCclaSignaturesCsv = getCclaSignaturesCsv;
    public getCclaContributorsCsv = getCclaContributorsCsv;
    public listProjectActivity = listProjectActivity;
    public listClaGroupActivity = listClaGroupActivity;
    public getProjectActivityCsv = getProjectActivityCsv;
    public getClaGroupActivityCsv = getClaGroupActivityCsv;
    public requireLfStaff = requireLfStaff;
  },
}));
vi.mock('../services/project-cla-group-create.service', () => ({
  ProjectClaGroupCreateService: class {
    public getWizardContext = getWizardContext;
    public checkName = checkName;
    public getTemplatePreview = getTemplatePreview;
    public createClaGroup = createClaGroup;
    public updateClaGroup = updateClaGroup;
    public getClaGroupProjects = getClaGroupProjects;
    public setClaGroupProjectEnrolled = setClaGroupProjectEnrolled;
    public updateClaGroupTemplate = updateClaGroupTemplate;
  },
}));
vi.mock('../services/project-cla-access.service', () => ({
  ProjectClaAccessService: class {
    public getAccess = getAccess;
  },
}));
vi.mock('../services/launchdarkly-server.service', () => ({
  LaunchDarklyServerService: { getInstance: () => ({ isFlagEnabled }) },
}));
vi.mock('../utils/auth-helper', () => ({ isImpersonating, getEffectiveUsername, getEffectiveEmail }));
vi.mock('../services/logger.service', () => ({
  logger: { info: vi.fn(), warning: vi.fn(), error: vi.fn(), debug: vi.fn(), startOperation: vi.fn(() => 0), success: vi.fn() },
}));

import {
  PROJECT_CLA_ACTIVITY_ERRORS,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_PERMISSION_CHECKS,
  PROJECT_CLA_WIZARD_ERRORS,
  PROJECT_LENS_CLA_M4_ENABLED_FLAG,
} from '@lfx-one/shared/constants';
import type {
  ProjectCclaContributor,
  ProjectCclaSignature,
  ProjectClaAccess,
  ProjectClaActivityEntry,
  ProjectClaGroup,
  ProjectClaGroupDetail,
  ProjectClaPermissions,
  ProjectClaWizardContext,
  ProjectGithubOrganization,
  ProjectGitlabGroup,
  ProjectIclaSignature,
} from '@lfx-one/shared/interfaces';
import { isSameClaGroup } from '@lfx-one/shared/utils';

import { MicroserviceError, ResourceNotFoundError } from '../errors';
import type { EasyClaGroupSummary } from '../types/cla.types';
import { logger } from '../services/logger.service';
import router from './project-clas.route';

const PROJECT_UID = '00000000-0000-4000-8000-000000000001';
const PROJECT_SFID = 'a0900000000TestAAA';
const GROUP_ID = '00000000-0000-4000-8000-0000000000c1';
const OTHER_GROUP_ID = '00000000-0000-4000-8000-0000000000c2';

const GROUP: ProjectClaGroup = {
  claGroupId: GROUP_ID,
  claGroupName: 'Synthetic CLA Group',
  claGroupDescription: '',
  foundationLevelCla: false,
  foundationSfid: PROJECT_SFID,
  foundationName: 'Synthetic Foundation',
  iclaEnabled: true,
  cclaEnabled: true,
  cclaRequiresIcla: false,
  templateId: '',
  customTemplate: true,
  repositoriesCount: 0,
  totalSignatures: 0,
  setupCompletionPct: 0,
  projects: [],
};

const SUMMARY: EasyClaGroupSummary = { cla_group_id: GROUP_ID, cla_group_name: 'Synthetic CLA Group' };
const OTHER_SUMMARY: EasyClaGroupSummary = { cla_group_id: OTHER_GROUP_ID, cla_group_name: 'Another group' };

/** The membership read of a project that holds these CLA Groups: the one with the asked id, or `null`, as the service answers. */
const holds =
  (...summaries: EasyClaGroupSummary[]) =>
  async (_req: Request, _projectSfid: string, claGroupId: string): Promise<EasyClaGroupSummary | null> =>
    summaries.find((summary) => isSameClaGroup(summary.cla_group_id, claGroupId)) ?? null;

const DETAIL: ProjectClaGroupDetail = { ...GROUP, templateName: '', iclaPdfUrl: null, cclaPdfUrl: null };

const TEMPLATE_ID = '00000000-0000-4000-8000-0000000000a1';
const WIZARD_CONTEXT: ProjectClaWizardContext = {
  projectUid: PROJECT_UID,
  projectName: 'Synthetic Project',
  topLevel: true,
  entity: { status: 'ok', name: 'Synthetic Project a Series of LF Projects, LLC' },
  templates: [{ id: TEMPLATE_ID, name: 'Apache Style', description: '' }],
  rows: [{ projectUid: PROJECT_UID, name: 'Synthetic Project', level: 0, activeChildren: 0, state: 'free', claGroupName: null }],
  blocked: null,
};
const CREATE_BODY = {
  name: 'Synthetic CLA',
  description: 'For Synthetic projects',
  iclaEnabled: true,
  cclaEnabled: false,
  templateId: TEMPLATE_ID,
  contactEmail: 'cla@example.org',
  projectUids: [PROJECT_UID],
};

const EDIT_BODY = { name: 'Renamed CLA', description: 'For renamed projects' };

const TARGET_PROJECT_UID = '0b9f4f5e-5a55-4f3e-9d0e-6f1c2b3a4d5e';

const ORGANIZATION: ProjectGithubOrganization = {
  organizationName: 'synthetic-org',
  installed: false,
  connectionStatus: 'no_connection',
  autoEnabled: false,
  autoEnabledClaGroupId: '',
  autoEnabledClaGroupName: '',
  branchProtectionEnabled: false,
  repositoryCount: 0,
  configureUrl: null,
  repositories: [],
};

const REPOSITORY_ID = '00000000-0000-4000-8000-0000000000f1';

const GITLAB_GROUP: ProjectGitlabGroup = {
  groupId: 101,
  fullPath: 'synthetic-group/sub',
  url: 'https://gitlab.com/synthetic-group/sub',
  installed: false,
  connectionStatus: 'no_connection',
  autoEnabled: false,
  branchProtectionEnabled: false,
  repositoryCount: 0,
  ownedByProject: true,
  installUrl: null,
  repositories: [],
  autoEnabledClaGroupId: '',
  autoEnabledClaGroupName: '',
};

const ACCESS: ProjectClaAccess = {
  projectUid: PROJECT_UID,
  permissions: { ...(Object.fromEntries(Object.keys(PROJECT_CLA_PERMISSION_CHECKS).map((key) => [key, false])) as ProjectClaPermissions), claGroupView: true },
  isLfStaff: false,
};

let server: Server;
let origin: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/projects/:projectUid/easycla', router);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((error: { statusCode?: number; code?: string }, _req: Request, res: Response, _next: NextFunction) => {
    res.status(error.statusCode ?? 500).json({ code: error.code });
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected TCP listener');
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(() => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));

async function call(path: string, method = 'GET', projectUid = PROJECT_UID, payload: unknown = {}): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${origin}/api/projects/${projectUid}/easycla${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(payload),
  });
  return { status: response.status, body: (await response.json().catch(() => ({}))) as Record<string, unknown> };
}

const GERRIT_ID = '00000000-0000-4000-8000-0000000000e1';
const GERRIT_INSTANCE = {
  gerritId: GERRIT_ID,
  name: 'Synthetic Gerrit',
  url: 'https://gerrit.example.org',
  ownedByProject: true,
  repositoriesReadable: true,
  repositories: [{ name: 'synthetic/core', claEnabled: true }],
};

const SIGNATURE_ID = '00000000-0000-4000-8000-0000000000d1';
const USER_ID = '00000000-0000-4000-8000-0000000000b1';
const ICLA_SIGNATURE: ProjectIclaSignature = {
  signatureId: SIGNATURE_ID,
  userId: USER_ID,
  lfUsername: 'contributor',
  githubUsername: 'contributor-gh',
  gitlabUsername: '',
  name: 'Sample Contributor',
  docusignName: 'S. Contributor',
  email: 'contributor@example.org',
  signedOn: '2026-03-01T10:00:00Z',
  status: 'active',
  invalidatedAt: null,
  invalidatedBy: null,
  invalidationReason: null,
};

const CCLA_SIGNATURE_ID = '00000000-0000-4000-8000-0000000000e2';
const COMPANY_ID = '00000000-0000-4000-8000-0000000000f1';
const CCLA_NEXT_KEY = 'eyJzaWduYXR1cmVfaWQiOnsiUyI6ImFiYyJ9fQ==';
const CCLA_SIGNATURE: ProjectCclaSignature = {
  signatureId: CCLA_SIGNATURE_ID,
  companyId: COMPANY_ID,
  companyName: 'Example Corp',
  signedOn: '2026-05-02T09:10:00Z',
  managers: [{ name: 'Sample Manager', lfUsername: 'manager', email: 'manager@example.org' }],
  approvalCriteria: [{ kind: 'domain', value: 'example.org' }],
};
const CCLA_CONTRIBUTOR: ProjectCclaContributor = {
  signatureId: '00000000-0000-4000-8000-0000000000e3',
  name: 'Sample Contributor',
  lfUsername: 'contributor',
  githubUsername: 'contributor-gh',
  gitlabUsername: '',
  email: 'contributor@example.org',
  signedOn: '2026-05-04T11:00:00Z',
};

const ACTIVITY_NEXT_KEY = 'eyJldmVudF9pZCI6eyJTIjoiYWJjIn19';
const ACTIVITY_ENTRY: ProjectClaActivityEntry = {
  id: 'e-1',
  when: '2026-12-01T10:00:00Z',
  actor: 'Sample Admin',
  summary: 'Sample Admin added a GitHub organization.',
  companyName: 'Example Corp',
  projectName: 'Sample Project',
  claGroupName: 'Synthetic CLA Group',
};

describe('project lens EasyCLA routes (#6709)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isImpersonating.mockReturnValue(false);
    getEffectiveUsername.mockReturnValue('synthetic-user');
    getEffectiveEmail.mockReturnValue('contributor@example.org');
    isFlagEnabled.mockResolvedValue(true);
    resolveProjectSfid.mockResolvedValue(PROJECT_SFID);
    listClaGroups.mockResolvedValue([GROUP]);
    findClaGroupSummary.mockImplementation(holds(SUMMARY));
    getClaGroupDetail.mockResolvedValue(DETAIL);
    getAccess.mockResolvedValue(ACCESS);
    listGithubOrganizations.mockResolvedValue([ORGANIZATION]);
    addGithubOrganization.mockResolvedValue(ORGANIZATION);
    enforceGithubRepositories.mockResolvedValue(undefined);
    unenforceGithubRepository.mockResolvedValue(undefined);
    updateGithubOrganizationConfig.mockResolvedValue(undefined);
    disassociateGithubOrganization.mockResolvedValue(undefined);
    listGitlabGroups.mockResolvedValue([GITLAB_GROUP]);
    addGitlabGroup.mockResolvedValue(GITLAB_GROUP);
    listGerritInstances.mockResolvedValue([GERRIT_INSTANCE]);
    unlinkGerritInstance.mockResolvedValue(undefined);
    setGitlabRepositoriesEnforced.mockResolvedValue(undefined);
    updateGitlabGroupConfig.mockResolvedValue(undefined);
    disassociateGitlabGroup.mockResolvedValue(undefined);
    listIclaSignatures.mockResolvedValue({ signatures: [ICLA_SIGNATURE], nextKey: null });
    invalidateIcla.mockResolvedValue(undefined);
    getIclaSignedDocument.mockResolvedValue({ url: 'https://files.example.org/icla-signed.pdf' });
    getIclaSignedPdfsZip.mockResolvedValue({ url: 'https://files.example.org/icla.zip' });
    getIclaSignaturesCsv.mockResolvedValue(Buffer.from('name,email\n'));
    listCclaSignatures.mockResolvedValue({ signatures: [CCLA_SIGNATURE], nextKey: null });
    listCclaContributors.mockResolvedValue({ contributors: [CCLA_CONTRIBUTOR], truncated: false });
    getCclaSignedDocument.mockResolvedValue({ url: 'https://files.example.org/ccla-signed.pdf' });
    getCclaSignedPdfsZip.mockResolvedValue({ url: 'https://files.example.org/ccla.zip' });
    getCclaSignaturesCsv.mockResolvedValue(Buffer.from('company\n'));
    getCclaContributorsCsv.mockResolvedValue(Buffer.from('name,email\n'));
    requireLfStaff.mockResolvedValue(undefined);
    listProjectActivity.mockResolvedValue({ scope: 'foundation', entries: [ACTIVITY_ENTRY], nextKey: null });
    listClaGroupActivity.mockResolvedValue({ scope: 'cla-group', entries: [ACTIVITY_ENTRY], nextKey: null });
    getProjectActivityCsv.mockResolvedValue({ csv: Buffer.from('Date-Time\n'), name: 'Synthetic Foundation' });
    getClaGroupActivityCsv.mockResolvedValue(Buffer.from('Date-Time\n'));
    getWizardContext.mockResolvedValue(WIZARD_CONTEXT);
    checkName.mockResolvedValue({ status: 'available', message: null });
    getTemplatePreview.mockResolvedValue(Buffer.from('%PDF-1.7 synthetic'));
    createClaGroup.mockResolvedValue({ claGroupId: GROUP_ID, missingDocuments: [] });
  });

  describe('feature flag (#6710)', () => {
    it.each(
      ['GET', 'POST'].flatMap((method) => [
        [method, '/access'],
        [method, '/cla-groups'],
        [method, `/cla-groups/${GROUP_ID}`],
        [method, '/github/organizations'],
        [method, '/gitlab/groups'],
        [method, '/cla-group-wizard'],
        [method, '/cla-group-wizard/name-check?name=Synthetic'],
        [method, '/cla-group-wizard/previews/icla'],
      ])
    )('answers EASYCLA_PROJECT_LENS_DISABLED to %s %s while the flag is off, before any lookup', async (method, path) => {
      isFlagEnabled.mockResolvedValue(false);
      isImpersonating.mockReturnValue(true);

      const { status, body } = await call(path, method);

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.lensDisabled);
      expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), PROJECT_LENS_CLA_M4_ENABLED_FLAG, false, expect.anything());
      expect(resolveProjectSfid).not.toHaveBeenCalled();
      expect(getAccess).not.toHaveBeenCalled();
      expect(listClaGroups).not.toHaveBeenCalled();
      expect(findClaGroupSummary).not.toHaveBeenCalled();
    });

    it('evaluates the flag for the LFID username with the verified email, so an email targeting rule matches', async () => {
      await call('/access');

      expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), PROJECT_LENS_CLA_M4_ENABLED_FLAG, false, {
        key: 'synthetic-user',
        email: 'contributor@example.org',
      });
    });

    it('leaves the email out when the session has no verified email', async () => {
      getEffectiveEmail.mockReturnValue(null);

      await call('/access');

      expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), PROJECT_LENS_CLA_M4_ENABLED_FLAG, false, { key: 'synthetic-user' });
    });

    it('answers EASYCLA_PROJECT_LENS_DISABLED when the session has no username', async () => {
      getEffectiveUsername.mockReturnValue(null);
      isFlagEnabled.mockResolvedValue(false);

      const { status, body } = await call('/access');

      expect(isFlagEnabled).toHaveBeenCalledWith(expect.anything(), PROJECT_LENS_CLA_M4_ENABLED_FLAG, false, undefined);
      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.lensDisabled);
    });
  });

  describe('access (#6710)', () => {
    it('returns the caller’s EasyCLA access for the project’s Salesforce id', async () => {
      const { status, body } = await call('/access');

      expect(status).toBe(200);
      expect(body).toEqual(ACCESS);
      expect(getAccess).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID);
    });

    it('answers EASYCLA_PROJECT_UNAVAILABLE when the project id lookup fails, without asking ACS', async () => {
      resolveProjectSfid.mockRejectedValue(new ResourceNotFoundError('EasyCLA project', PROJECT_UID, { code: PROJECT_CLA_ERROR_CODES.projectUnavailable }));

      const { status, body } = await call('/access');

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.projectUnavailable);
      expect(getAccess).not.toHaveBeenCalled();
    });

    it('answers EASYCLA_UNAVAILABLE when the permission check fails', async () => {
      getAccess.mockRejectedValue(new MicroserviceError('down', 502, PROJECT_CLA_ERROR_CODES.unavailable));

      const { status, body } = await call('/access');

      expect(status).toBe(502);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.unavailable);
    });

    it('serves the read while impersonating', async () => {
      isImpersonating.mockReturnValue(true);

      expect((await call('/access')).status).toBe(200);
    });
  });

  it('lists the project’s CLA Groups for its Salesforce id', async () => {
    const { status, body } = await call('/cla-groups');

    expect(status).toBe(200);
    expect(body).toEqual({ projectUid: PROJECT_UID, claGroups: [GROUP] });
    expect(resolveProjectSfid).toHaveBeenCalledWith(expect.anything(), PROJECT_UID);
    expect(listClaGroups).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
  });

  it('answers EASYCLA_PROJECT_UNAVAILABLE when the project id lookup fails, without asking EasyCLA', async () => {
    resolveProjectSfid.mockRejectedValue(new ResourceNotFoundError('EasyCLA project', PROJECT_UID, { code: PROJECT_CLA_ERROR_CODES.projectUnavailable }));

    const { status, body } = await call('/cla-groups');

    expect(status).toBe(404);
    expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.projectUnavailable);
    expect(listClaGroups).not.toHaveBeenCalled();
  });

  it('answers EASYCLA_FORBIDDEN when EasyCLA refuses the user', async () => {
    listClaGroups.mockRejectedValue(new MicroserviceError('refused', 403, PROJECT_CLA_ERROR_CODES.forbidden));

    const { status, body } = await call('/cla-groups');

    expect(status).toBe(403);
    expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.forbidden);
  });

  it.each(['/cla-groups', `/cla-groups/${GROUP_ID}`])('rejects a project id that is not a UUID on %s before any lookup', async (path) => {
    const { status } = await call(path, 'GET', 'not-a-uuid');

    expect(status).toBe(400);
    expect(resolveProjectSfid).not.toHaveBeenCalled();
  });

  it('answers EASYCLA_PROJECT_UNAVAILABLE on /cla-groups/:claGroupId when the project id lookup fails, without asking EasyCLA', async () => {
    resolveProjectSfid.mockRejectedValue(new ResourceNotFoundError('EasyCLA project', PROJECT_UID, { code: PROJECT_CLA_ERROR_CODES.projectUnavailable }));

    const { status, body } = await call(`/cla-groups/${GROUP_ID}`);

    expect(status).toBe(404);
    expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.projectUnavailable);
    expect(findClaGroupSummary).not.toHaveBeenCalled();
  });

  describe('impersonation', () => {
    beforeEach(() => isImpersonating.mockReturnValue(true));

    it.each(
      ['POST', 'PUT', 'PATCH', 'DELETE'].flatMap((method) => [
        [method, '/cla-groups'],
        [method, `/cla-groups/${GROUP_ID}`],
        [method, '/github/organizations'],
        [method, '/github/organizations/synthetic-org'],
        [method, `/github/repositories/${REPOSITORY_ID}`],
        [method, `/cla-groups/${GROUP_ID}/github/repositories`],
        [method, `/cla-groups/${GROUP_ID}/github/organizations/synthetic-org/config`],
        [method, '/gitlab/groups'],
        [method, '/gitlab/groups?fullPath=synthetic-group'],
        [method, `/cla-groups/${GROUP_ID}/gitlab/repositories`],
        [method, `/cla-groups/${GROUP_ID}/gitlab/groups/101/config`],
        [method, `/cla-groups/${GROUP_ID}/icla/users/${USER_ID}/invalidate`],
        [method, '/cla-group-wizard/previews/icla'],
      ])
    )('refuses %s %s before the project lookup', async (method, path) => {
      const { status, body } = await call(path, method, PROJECT_UID, { organizationName: 'synthetic-org', groupUrl: 'https://gitlab.com/synthetic-group' });

      expect(status).toBe(403);
      expect(body['code']).toBe('IMPERSONATION_READ_ONLY');
      expect(resolveProjectSfid).not.toHaveBeenCalled();
      expect(addGithubOrganization).not.toHaveBeenCalled();
      expect(addGitlabGroup).not.toHaveBeenCalled();
      expect(setGitlabRepositoriesEnforced).not.toHaveBeenCalled();
      expect(updateGitlabGroupConfig).not.toHaveBeenCalled();
      expect(disassociateGitlabGroup).not.toHaveBeenCalled();
      expect(invalidateIcla).not.toHaveBeenCalled();
      expect(createClaGroup).not.toHaveBeenCalled();
      expect(getTemplatePreview).not.toHaveBeenCalled();
    });

    it.each(['/cla-groups', `/cla-groups/${GROUP_ID}`, '/github/organizations', '/gitlab/groups', '/cla-group-wizard'])(
      'still serves reads on %s',
      async (path) => {
        const { status } = await call(path);
        expect(status).toBe(200);
      }
    );
  });

  describe('a CLA Group of the project', () => {
    it.each([
      ['upper-case', GROUP_ID.toUpperCase()],
      ['unhyphenated', GROUP_ID.replaceAll('-', '')],
    ])('returns the group for its %s id when it belongs to the project, wherever it sits in the list', async (_spelling, pathId) => {
      findClaGroupSummary.mockImplementation(holds(OTHER_SUMMARY, SUMMARY));

      const { status, body } = await call(`/cla-groups/${pathId}`);

      expect(status).toBe(200);
      expect(body).toEqual(DETAIL);
      expect(getClaGroupDetail).toHaveBeenCalledWith(expect.anything(), SUMMARY);
    });

    it('answers with the detail the service builds, PDF addresses included when it sets them (#7242)', async () => {
      const staffDetail: ProjectClaGroupDetail = { ...DETAIL, iclaPdfUrl: 'https://files.example.org/icla.pdf', cclaPdfUrl: null };
      getClaGroupDetail.mockResolvedValue(staffDetail);

      const { status, body } = await call(`/cla-groups/${GROUP_ID}`);

      expect(status).toBe(200);
      expect(body).toEqual(staffDetail);
    });

    it('passes a failure building the detail to the error handler', async () => {
      getClaGroupDetail.mockRejectedValue(new MicroserviceError('down', 502, PROJECT_CLA_ERROR_CODES.unavailable));

      const { status, body } = await call(`/cla-groups/${GROUP_ID}`);

      expect(status).toBe(502);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.unavailable);
    });

    it('answers EASYCLA_CLA_GROUP_NOT_IN_PROJECT for a group of another project', async () => {
      const { status, body } = await call(`/cla-groups/${OTHER_GROUP_ID}`);

      expect(findClaGroupSummary).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, OTHER_GROUP_ID, true);
      expect(getClaGroupDetail).not.toHaveBeenCalled();

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.claGroupNotInProject);
    });

    it('reads the CLA Group page once, fresh, so an edit made a moment ago shows (#6717)', async () => {
      await call(`/cla-groups/${GROUP_ID}`);

      expect(findClaGroupSummary).toHaveBeenCalledTimes(1);
      expect(findClaGroupSummary).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, true);
    });

    it('reads once, through the cache, for another route of a CLA Group the project holds', async () => {
      await call(`/cla-groups/${GROUP_ID}`, 'PUT', PROJECT_UID, EDIT_BODY);

      expect(findClaGroupSummary).toHaveBeenCalledTimes(1);
      expect(findClaGroupSummary).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID);
    });

    it('reads again, fresh, before refusing, so a CLA Group created a moment ago is found', async () => {
      findClaGroupSummary.mockImplementationOnce(holds(SUMMARY)).mockImplementationOnce(holds(SUMMARY, OTHER_SUMMARY));

      const { status } = await call(`/cla-groups/${OTHER_GROUP_ID}`, 'PUT', PROJECT_UID, EDIT_BODY);

      expect(status).toBe(204);
      expect(findClaGroupSummary).toHaveBeenNthCalledWith(1, expect.anything(), PROJECT_SFID, OTHER_GROUP_ID);
      expect(findClaGroupSummary).toHaveBeenNthCalledWith(2, expect.anything(), PROJECT_SFID, OTHER_GROUP_ID, true);
    });

    it('rejects a CLA Group id that is not a UUID without asking EasyCLA', async () => {
      const { status } = await call('/cla-groups/not-a-uuid');

      expect(status).toBe(400);
      expect(findClaGroupSummary).not.toHaveBeenCalled();
    });

    it('answers EASYCLA_FORBIDDEN when EasyCLA refuses the membership read', async () => {
      findClaGroupSummary.mockRejectedValue(new MicroserviceError('refused', 403, PROJECT_CLA_ERROR_CODES.forbidden));

      const { status, body } = await call(`/cla-groups/${GROUP_ID}`);

      expect(status).toBe(403);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.forbidden);
    });
  });

  describe('edit a CLA Group (#6717)', () => {
    it('updates the name and the description, trimmed, and takes nothing else from the body', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}`, 'PUT', PROJECT_UID, {
        name: ' Renamed CLA ',
        description: ' For renamed projects ',
        iclaEnabled: false,
      });

      expect(status).toBe(204);
      expect(updateClaGroup).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, EDIT_BODY);
    });

    it.each([
      ['no name', { ...EDIT_BODY, name: ' ' }],
      ['a description of one character', { ...EDIT_BODY, description: 'x' }],
    ])('refuses %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call(`/cla-groups/${GROUP_ID}`, 'PUT', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(updateClaGroup).not.toHaveBeenCalled();
    });

    it('passes a refused name to the error handler', async () => {
      updateClaGroup.mockRejectedValue(new MicroserviceError('taken', 409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken));

      const { status, body } = await call(`/cla-groups/${GROUP_ID}`, 'PUT', PROJECT_UID, EDIT_BODY);

      expect(status).toBe(409);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.claGroupNameTaken);
    });

    it('lists the projects of the CLA Group from a fresh read', async () => {
      getClaGroupProjects.mockResolvedValue({ claGroupId: GROUP_ID, editable: true, rows: [] });

      const { status, body } = await call(`/cla-groups/${GROUP_ID}/projects`);

      expect(status).toBe(200);
      expect(body).toEqual({ claGroupId: GROUP_ID, editable: true, rows: [] });
      expect(findClaGroupSummary).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, true);
      expect(getClaGroupProjects).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID, SUMMARY);
    });

    it.each([
      ['PUT', true],
      ['DELETE', false],
    ] as const)('%s on a project of the CLA Group sets it enrolled or not', async (method, enroll) => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/projects/${TARGET_PROJECT_UID}`, method);

      expect(status).toBe(204);
      expect(setClaGroupProjectEnrolled).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID, SUMMARY, TARGET_PROJECT_UID, enroll);
    });

    it('refuses a project id that is not a UUID', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/projects/not-a-uuid`, 'PUT');

      expect(status).toBe(400);
      expect(setClaGroupProjectEnrolled).not.toHaveBeenCalled();
    });

    it('updates the template with the contact e-mail, trimmed', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/template`, 'PUT', PROJECT_UID, { contactEmail: ' cla@example.org ', templateId: 'forged' });

      expect(status).toBe(204);
      expect(updateClaGroupTemplate).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID, SUMMARY, 'cla@example.org');
    });

    it('refuses a contact e-mail that is not valid without asking EasyCLA', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/template`, 'PUT', PROJECT_UID, { contactEmail: 'not an address' });

      expect(status).toBe(400);
      expect(updateClaGroupTemplate).not.toHaveBeenCalled();
    });
  });

  describe('GitHub organizations (#6711)', () => {
    it('lists the project’s GitHub organizations for its Salesforce id', async () => {
      const { status, body } = await call('/github/organizations');

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, organizations: [ORGANIZATION] });
      expect(listGithubOrganizations).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
    });

    it('answers EASYCLA_PROJECT_UNAVAILABLE when the project id lookup fails, without asking EasyCLA', async () => {
      resolveProjectSfid.mockRejectedValue(new ResourceNotFoundError('EasyCLA project', PROJECT_UID, { code: PROJECT_CLA_ERROR_CODES.projectUnavailable }));

      const { status, body } = await call('/github/organizations');

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.projectUnavailable);
      expect(listGithubOrganizations).not.toHaveBeenCalled();
    });

    it('adds the trimmed organization name to the project and answers 201 with it', async () => {
      const { status, body } = await call('/github/organizations', 'POST', PROJECT_UID, { organizationName: '  synthetic-org ' });

      expect(status).toBe(201);
      expect(body).toEqual(ORGANIZATION);
      expect(addGithubOrganization).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, 'synthetic-org');
    });

    it.each([
      ['no name', {}],
      ['a name that is not a string', { organizationName: 42 }],
      ['a name GitHub would refuse', { organizationName: '-bad--name-' }],
      ['an empty name', { organizationName: '   ' }],
    ])('rejects %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call('/github/organizations', 'POST', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(resolveProjectSfid).toHaveBeenCalledWith(expect.anything(), PROJECT_UID);
      expect(addGithubOrganization).not.toHaveBeenCalled();
    });

    it('relays EasyCLA’s rejection of the name', async () => {
      addGithubOrganization.mockRejectedValue(new MicroserviceError('rejected', 409, PROJECT_CLA_ERROR_CODES.rejected));

      const { status, body } = await call('/github/organizations', 'POST', PROJECT_UID, { organizationName: 'synthetic-org' });

      expect(status).toBe(409);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.rejected);
    });
  });

  describe('GitLab groups (#6712)', () => {
    it('lists the project’s GitLab groups for its Salesforce id', async () => {
      const { status, body } = await call('/gitlab/groups');

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, groups: [GITLAB_GROUP] });
      expect(listGitlabGroups).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID);
    });

    it('answers EASYCLA_PROJECT_UNAVAILABLE when the project id lookup fails, without asking EasyCLA', async () => {
      resolveProjectSfid.mockRejectedValue(new ResourceNotFoundError('EasyCLA project', PROJECT_UID, { code: PROJECT_CLA_ERROR_CODES.projectUnavailable }));

      const { status, body } = await call('/gitlab/groups');

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.projectUnavailable);
      expect(listGitlabGroups).not.toHaveBeenCalled();
    });

    it('connects the group by its full path and answers 201 with it', async () => {
      const { status, body } = await call('/gitlab/groups', 'POST', PROJECT_UID, { groupUrl: ' https://gitlab.com/synthetic-group/sub/ ' });

      expect(status).toBe(201);
      expect(body).toEqual(GITLAB_GROUP);
      expect(addGitlabGroup).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, 'synthetic-group/sub');
    });

    it.each([
      ['no URL', {}],
      ['a URL that is not a string', { groupUrl: 42 }],
      ['a URL on another host', { groupUrl: 'https://example.org/synthetic-group' }],
      ['a URL with no group', { groupUrl: 'https://gitlab.com/' }],
      ['a bare path', { groupUrl: 'synthetic-group' }],
    ])('rejects %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call('/gitlab/groups', 'POST', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(addGitlabGroup).not.toHaveBeenCalled();
    });

    it('relays EasyCLA’s rejection of the group', async () => {
      addGitlabGroup.mockRejectedValue(new MicroserviceError('rejected', 409, PROJECT_CLA_ERROR_CODES.rejected));

      const { status, body } = await call('/gitlab/groups', 'POST', PROJECT_UID, { groupUrl: 'https://gitlab.com/synthetic-group' });

      expect(status).toBe(409);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.rejected);
    });
  });

  describe('Gerrit instances (#7435)', () => {
    it("lists the CLA Group's Gerrit instances", async () => {
      const { status, body } = await call(`/cla-groups/${GROUP_ID}/gerrit/instances`);

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, instances: [GERRIT_INSTANCE] });
      expect(listGerritInstances).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID);
    });

    it('unlinks an instance by its EasyCLA id', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/gerrit/instances/${GERRIT_ID}`, 'DELETE');

      expect(status).toBe(204);
      expect(unlinkGerritInstance).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, GERRIT_ID);
    });

    it('rejects a Gerrit id that is not a UUID without asking EasyCLA', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/gerrit/instances/not-a-uuid`, 'DELETE');

      expect(status).toBe(400);
      expect(unlinkGerritInstance).not.toHaveBeenCalled();
    });

    it('refuses to unlink while impersonating', async () => {
      isImpersonating.mockReturnValue(true);

      const { status } = await call(`/cla-groups/${GROUP_ID}/gerrit/instances/${GERRIT_ID}`, 'DELETE');

      expect(status).toBe(403);
      expect(unlinkGerritInstance).not.toHaveBeenCalled();
    });
  });

  describe('ICLA signatures (#6713)', () => {
    const SIGNATURES = `/cla-groups/${GROUP_ID}/icla/signatures`;

    it('lists a page of ICLA signatures with the next key', async () => {
      listIclaSignatures.mockResolvedValue({ signatures: [ICLA_SIGNATURE], nextKey: SIGNATURE_ID });

      const { status, body } = await call(SIGNATURES);

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, signatures: [ICLA_SIGNATURE], nextKey: SIGNATURE_ID });
      expect(listIclaSignatures).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, {});
    });

    it('passes a trimmed search term and the next key through', async () => {
      await call(`${SIGNATURES}?searchTerm=${encodeURIComponent('  contributor@example.org ')}&nextKey=${SIGNATURE_ID}`);

      expect(listIclaSignatures).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, {
        searchTerm: 'contributor@example.org',
        nextKey: SIGNATURE_ID,
      });
    });

    it('drops a blank search term', async () => {
      await call(`${SIGNATURES}?searchTerm=%20%20`);

      expect(listIclaSignatures).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, {});
    });

    it.each([
      ['a next key that is not a UUID', '?nextKey=not-a-uuid'],
      ['a repeated search term', '?searchTerm=a&searchTerm=b'],
      ['a search term over 100 characters', `?searchTerm=${'a'.repeat(101)}`],
    ])('rejects %s without asking EasyCLA', async (_label, query) => {
      const { status } = await call(`${SIGNATURES}${query}`);

      expect(status).toBe(400);
      expect(listIclaSignatures).not.toHaveBeenCalled();
    });

    it('relays a 403 from the service rather than an empty list', async () => {
      listIclaSignatures.mockRejectedValue(new MicroserviceError('forbidden', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      const { status } = await call(SIGNATURES);

      expect(status).toBe(403);
    });

    it('invalidates an ICLA with the trimmed reason', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/icla/users/${USER_ID}/invalidate`, 'PUT', PROJECT_UID, {
        reason: '  Covered by the company CCLA  ',
        note: 'ignored',
      });

      expect(status).toBe(204);
      expect(invalidateIcla).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, USER_ID, 'Covered by the company CCLA');
    });

    it.each([
      ['a missing reason', {}],
      ['a reason under 5 characters', { reason: 'Typo' }],
      ['a reason over 500 characters', { reason: 'a'.repeat(501) }],
      ['a reason that is not a string', { reason: ['Covered by the company CCLA'] }],
    ])('rejects %s without asking EasyCLA', async (_label, payload) => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/icla/users/${USER_ID}/invalidate`, 'PUT', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(findClaGroupSummary).not.toHaveBeenCalled();
      expect(invalidateIcla).not.toHaveBeenCalled();
    });

    it('rejects a user id that is not a UUID without asking EasyCLA', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/icla/users/not-a-uuid/invalidate`, 'PUT', PROJECT_UID, { reason: 'Covered by the company CCLA' });

      expect(status).toBe(400);
      expect(invalidateIcla).not.toHaveBeenCalled();
    });

    it('refuses an ICLA route on a CLA Group outside the project', async () => {
      const { status } = await call(`/cla-groups/${OTHER_GROUP_ID}/icla/signatures`);

      expect(status).toBe(404);
      expect(listIclaSignatures).not.toHaveBeenCalled();
    });

    it("returns a signed ICLA's download link", async () => {
      const { status, body } = await call(`${SIGNATURES}/${SIGNATURE_ID}/document`);

      expect(status).toBe(200);
      expect(body).toEqual({ url: 'https://files.example.org/icla-signed.pdf' });
      expect(getIclaSignedDocument).toHaveBeenCalledWith(expect.anything(), GROUP_ID, SIGNATURE_ID);
    });

    it('rejects a signature id that is not a UUID without asking EasyCLA', async () => {
      const { status } = await call(`${SIGNATURES}/not-a-uuid/document`);

      expect(status).toBe(400);
      expect(getIclaSignedDocument).not.toHaveBeenCalled();
    });

    it("returns the signed PDFs zip link for the route's CLA Group", async () => {
      const { status, body } = await call(`/cla-groups/${GROUP_ID}/icla/pdfs`);

      expect(status).toBe(200);
      expect(body).toEqual({ url: 'https://files.example.org/icla.zip' });
      expect(getIclaSignedPdfsZip).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
    });

    it('serves the CSV export as an attachment named after the CLA Group', async () => {
      const response = await fetch(`${origin}/api/projects/${PROJECT_UID}/easycla/cla-groups/${GROUP_ID}/icla/csv`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      expect(response.headers.get('content-disposition')).toContain('filename="Synthetic CLA Group ICLA signatures.csv"');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe('name,email\n');
      expect(getIclaSignaturesCsv).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
    });

    it.each([
      ['the signed document', `/cla-groups/${GROUP_ID}/icla/signatures/${SIGNATURE_ID}/document`],
      ['the signed PDFs zip', `/cla-groups/${GROUP_ID}/icla/pdfs`],
      ['the CSV export', `/cla-groups/${GROUP_ID}/icla/csv`],
    ])('answers 403 for %s to a caller who is not LF staff, before the CLA Group lookup', async (_label, path) => {
      requireLfStaff.mockRejectedValue(new MicroserviceError('staff only', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      const { status } = await call(path);

      expect(status).toBe(403);
      expect(findClaGroupSummary).not.toHaveBeenCalled();
      expect(getIclaSignedDocument).not.toHaveBeenCalled();
      expect(getIclaSignedPdfsZip).not.toHaveBeenCalled();
      expect(getIclaSignaturesCsv).not.toHaveBeenCalled();
    });
  });

  describe('CCLA signatures (#7760)', () => {
    const SIGNATURES = `/cla-groups/${GROUP_ID}/ccla/signatures`;
    const CONTRIBUTORS = `/cla-groups/${GROUP_ID}/ccla/companies/${COMPANY_ID}/contributors`;

    it('lists a page of CCLA signatures with the next key', async () => {
      listCclaSignatures.mockResolvedValue({ signatures: [CCLA_SIGNATURE], nextKey: CCLA_NEXT_KEY });

      const { status, body } = await call(SIGNATURES);

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, signatures: [CCLA_SIGNATURE], nextKey: CCLA_NEXT_KEY });
      expect(listCclaSignatures).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, {});
    });

    it('passes a trimmed search term and a base64 next key through, + and / intact', async () => {
      await call(`${SIGNATURES}?searchTerm=${encodeURIComponent('  Example Corp ')}&nextKey=${encodeURIComponent('ab+cd/ef==')}`);

      expect(listCclaSignatures).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, { searchTerm: 'Example Corp', nextKey: 'ab+cd/ef==' });
    });

    it.each([
      ['a next key that is not base64', '?nextKey=not%20base64'],
      ['a next key over 2048 characters', `?nextKey=${'a'.repeat(2049)}`],
      ['a repeated next key', '?nextKey=abc&nextKey=def'],
      ['a repeated search term', '?searchTerm=a&searchTerm=b'],
      ['a search term over 100 characters', `?searchTerm=${'a'.repeat(101)}`],
    ])('rejects %s without asking EasyCLA', async (_label, query) => {
      const { status } = await call(`${SIGNATURES}${query}`);

      expect(status).toBe(400);
      expect(listCclaSignatures).not.toHaveBeenCalled();
    });

    it('refuses a CCLA route on a CLA Group outside the project', async () => {
      const { status } = await call(`/cla-groups/${OTHER_GROUP_ID}/ccla/signatures`);

      expect(status).toBe(404);
      expect(listCclaSignatures).not.toHaveBeenCalled();
    });

    it("lists a company's approved contributors", async () => {
      const { status, body } = await call(CONTRIBUTORS);

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, companyId: COMPANY_ID, contributors: [CCLA_CONTRIBUTOR], truncated: false });
      expect(listCclaContributors).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, COMPANY_ID);
    });

    it('rejects a company id that is not a UUID without asking EasyCLA', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/ccla/companies/not-a-uuid/contributors`);

      expect(status).toBe(400);
      expect(listCclaContributors).not.toHaveBeenCalled();
    });

    it('relays a 403 from the service rather than an empty list', async () => {
      listCclaContributors.mockRejectedValue(new MicroserviceError('forbidden', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      const { status } = await call(CONTRIBUTORS);

      expect(status).toBe(403);
    });

    it("returns a signed CCLA's download link", async () => {
      const { status, body } = await call(`${SIGNATURES}/${CCLA_SIGNATURE_ID}/document`);

      expect(status).toBe(200);
      expect(body).toEqual({ url: 'https://files.example.org/ccla-signed.pdf' });
      expect(getCclaSignedDocument).toHaveBeenCalledWith(expect.anything(), GROUP_ID, CCLA_SIGNATURE_ID);
    });

    it("returns the signed CCLA PDFs zip link for the route's CLA Group", async () => {
      const { status, body } = await call(`/cla-groups/${GROUP_ID}/ccla/pdfs`);

      expect(status).toBe(200);
      expect(body).toEqual({ url: 'https://files.example.org/ccla.zip' });
      expect(getCclaSignedPdfsZip).toHaveBeenCalledWith(expect.anything(), GROUP_ID);
    });

    it.each([
      [`/cla-groups/${GROUP_ID}/ccla/csv`, 'Synthetic CLA Group CCLA signatures.csv', 'company\n'],
      [`${CONTRIBUTORS}/csv`, 'Synthetic CLA Group CCLA contributors.csv', 'name,email\n'],
    ])('serves %s as an attachment named after the CLA Group', async (path, fileName, text) => {
      const response = await fetch(`${origin}/api/projects/${PROJECT_UID}/easycla${path}`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      expect(response.headers.get('content-disposition')).toContain(`filename="${fileName}"`);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe(text);
    });

    it.each([
      ['the signed document', `${SIGNATURES}/${CCLA_SIGNATURE_ID}/document`],
      ['the signed PDFs zip', `/cla-groups/${GROUP_ID}/ccla/pdfs`],
      ['the CSV export', `/cla-groups/${GROUP_ID}/ccla/csv`],
      ['the contributors CSV', `${CONTRIBUTORS}/csv`],
    ])('answers 403 for %s to a caller who is not LF staff, before the CLA Group lookup', async (_label, path) => {
      requireLfStaff.mockRejectedValue(new MicroserviceError('staff only', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      const { status } = await call(path);

      expect(status).toBe(403);
      expect(findClaGroupSummary).not.toHaveBeenCalled();
      expect(getCclaSignedDocument).not.toHaveBeenCalled();
      expect(getCclaSignedPdfsZip).not.toHaveBeenCalled();
      expect(getCclaSignaturesCsv).not.toHaveBeenCalled();
      expect(getCclaContributorsCsv).not.toHaveBeenCalled();
    });

    it('does not ask for the LF staff role on the list or the contributors', async () => {
      requireLfStaff.mockRejectedValue(new MicroserviceError('staff only', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      expect((await call(SIGNATURES)).status).toBe(200);
      expect((await call(CONTRIBUTORS)).status).toBe(200);
    });
  });

  describe('activity log (#7769)', () => {
    const GROUP_ACTIVITY = `/cla-groups/${GROUP_ID}/activity`;

    it("lists a page of the project's activity with its scope and next key", async () => {
      listProjectActivity.mockResolvedValue({ scope: 'foundation', entries: [ACTIVITY_ENTRY], nextKey: ACTIVITY_NEXT_KEY });

      const { status, body } = await call('/activity');

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, claGroupId: null, scope: 'foundation', entries: [ACTIVITY_ENTRY], nextKey: ACTIVITY_NEXT_KEY });
      expect(listProjectActivity).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, {});
      expect(findClaGroupSummary).not.toHaveBeenCalled();
    });

    it("lists a page of one CLA Group's activity", async () => {
      const { status, body } = await call(GROUP_ACTIVITY);

      expect(status).toBe(200);
      expect(body).toEqual({ projectUid: PROJECT_UID, claGroupId: GROUP_ID, scope: 'cla-group', entries: [ACTIVITY_ENTRY], nextKey: null });
      expect(listClaGroupActivity).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, SUMMARY, {});
    });

    it.each([['/activity'], [GROUP_ACTIVITY]])('passes a trimmed search term and a base64 next key through on %s', async (path) => {
      await call(`${path}?searchTerm=${encodeURIComponent('  Example Corp ')}&nextKey=${encodeURIComponent('ab+cd/ef==')}`);

      const service = path === '/activity' ? listProjectActivity : listClaGroupActivity;
      expect(service.mock.calls[0].at(-1)).toEqual({ searchTerm: 'Example Corp', nextKey: 'ab+cd/ef==' });
    });

    it.each([
      ['a next key that is not base64', '?nextKey=not%20base64'],
      ['a next key over 2048 characters', `?nextKey=${'a'.repeat(2049)}`],
      ['a repeated next key', '?nextKey=abc&nextKey=def'],
      ['a repeated search term', '?searchTerm=a&searchTerm=b'],
      ['a search term over 100 characters', `?searchTerm=${'a'.repeat(101)}`],
    ])('rejects %s without asking EasyCLA', async (_label, query) => {
      expect((await call(`/activity${query}`)).status).toBe(400);
      expect((await call(`${GROUP_ACTIVITY}${query}`)).status).toBe(400);
      expect(listProjectActivity).not.toHaveBeenCalled();
      expect(listClaGroupActivity).not.toHaveBeenCalled();
    });

    it('refuses the activity of a CLA Group outside the project', async () => {
      const { status } = await call(`/cla-groups/${OTHER_GROUP_ID}/activity`);

      expect(status).toBe(404);
      expect(listClaGroupActivity).not.toHaveBeenCalled();
    });

    it('relays a 403 from the service rather than an empty list', async () => {
      listProjectActivity.mockRejectedValue(new MicroserviceError('forbidden', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      expect((await call('/activity')).status).toBe(403);
    });

    it.each([
      ['/activity/csv', 'Synthetic Foundation EasyCLA activity.csv'],
      [`${GROUP_ACTIVITY}/csv`, 'Synthetic CLA Group EasyCLA activity.csv'],
    ])('serves %s as an attachment', async (path, fileName) => {
      const response = await fetch(`${origin}/api/projects/${PROJECT_UID}/easycla${path}`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/csv');
      expect(response.headers.get('content-disposition')).toContain(`filename="${fileName}"`);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe('Date-Time\n');
    });

    it('names the project export generically when there is nothing to name it after', async () => {
      getProjectActivityCsv.mockResolvedValue({ csv: Buffer.from('Date-Time\n'), name: '' });

      const response = await fetch(`${origin}/api/projects/${PROJECT_UID}/easycla/activity/csv`);

      expect(response.headers.get('content-disposition')).toContain('filename="EasyCLA activity.csv"');
    });

    it.each([['/activity/csv'], [`${GROUP_ACTIVITY}/csv`]])(
      'answers 403 for %s to a caller who is not LF staff, before the CLA Group lookup, with the activity copy',
      async (path) => {
        requireLfStaff.mockRejectedValue(new MicroserviceError('staff only', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

        const { status } = await call(path);

        expect(status).toBe(403);
        expect(requireLfStaff).toHaveBeenCalledWith(expect.anything(), 'require_project_cla_activity_lf_staff', PROJECT_CLA_ACTIVITY_ERRORS.staffOnly);
        expect(findClaGroupSummary).not.toHaveBeenCalled();
        expect(getProjectActivityCsv).not.toHaveBeenCalled();
        expect(getClaGroupActivityCsv).not.toHaveBeenCalled();
      }
    );

    it('does not ask for the LF staff role on the lists', async () => {
      requireLfStaff.mockRejectedValue(new MicroserviceError('staff only', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      expect((await call('/activity')).status).toBe(200);
      expect((await call(GROUP_ACTIVITY)).status).toBe(200);
    });
  });

  describe('GitHub repositories and organization writes (#6711)', () => {
    it('enforces repositories for the canonical CLA Group id, deduplicating the ids', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID.toUpperCase()}/github/repositories`, 'POST', PROJECT_UID, {
        organizationName: ' synthetic-org ',
        githubIds: ['101', '102', '101'],
      });

      expect(status).toBe(204);
      expect(enforceGithubRepositories).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, 'synthetic-org', ['101', '102']);
    });

    it.each([
      ['no ids', { organizationName: 'synthetic-org', githubIds: [] }],
      ['ids that are not a list', { organizationName: 'synthetic-org', githubIds: '101' }],
      ['an id that is not digits', { organizationName: 'synthetic-org', githubIds: ['101', 'abc'] }],
      ['a numeric id', { organizationName: 'synthetic-org', githubIds: [101] }],
      ['too many ids', { organizationName: 'synthetic-org', githubIds: Array.from({ length: 501 }, (_, index) => String(index + 1)) }],
      ['a name GitHub would refuse', { organizationName: '-bad-', githubIds: ['101'] }],
    ])('rejects an enforce with %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/github/repositories`, 'POST', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(enforceGithubRepositories).not.toHaveBeenCalled();
    });

    it('refuses to enforce for a CLA Group of another project', async () => {
      findClaGroupSummary.mockImplementation(holds(OTHER_SUMMARY));

      const { status, body } = await call(`/cla-groups/${GROUP_ID}/github/repositories`, 'POST', PROJECT_UID, {
        organizationName: 'synthetic-org',
        githubIds: ['101'],
      });

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.claGroupNotInProject);
      expect(enforceGithubRepositories).not.toHaveBeenCalled();
    });

    it('unenforces a repository by its EasyCLA id', async () => {
      const { status } = await call(`/github/repositories/${REPOSITORY_ID}`, 'DELETE');

      expect(status).toBe(204);
      expect(unenforceGithubRepository).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, REPOSITORY_ID);
    });

    it('rejects a repository id that is not a UUID without asking EasyCLA', async () => {
      const { status } = await call('/github/repositories/not-a-uuid', 'DELETE');

      expect(status).toBe(400);
      expect(unenforceGithubRepository).not.toHaveBeenCalled();
    });

    it('saves organization settings for the CLA Group', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/github/organizations/synthetic-org/config`, 'PUT', PROJECT_UID, {
        autoEnabled: true,
        branchProtectionEnabled: false,
      });

      expect(status).toBe(204);
      expect(updateGithubOrganizationConfig).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, 'synthetic-org', {
        autoEnabled: true,
        branchProtectionEnabled: false,
      });
    });

    it.each([
      ['a missing flag', { autoEnabled: true }],
      ['a string flag', { autoEnabled: 'true', branchProtectionEnabled: false }],
    ])('rejects settings with %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/github/organizations/synthetic-org/config`, 'PUT', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(updateGithubOrganizationConfig).not.toHaveBeenCalled();
    });

    it('disassociates an organization', async () => {
      const { status } = await call('/github/organizations/synthetic-org', 'DELETE');

      expect(status).toBe(204);
      expect(disassociateGithubOrganization).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, 'synthetic-org');
    });

    it('rejects an organization name GitHub would refuse without asking EasyCLA', async () => {
      const { status } = await call('/github/organizations/bad--name', 'DELETE');

      expect(status).toBe(400);
      expect(disassociateGithubOrganization).not.toHaveBeenCalled();
    });

    it('relays the refusal while repositories are still enforced', async () => {
      disassociateGithubOrganization.mockRejectedValue(new MicroserviceError('enforced', 409, PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories));

      const { status, body } = await call('/github/organizations/synthetic-org', 'DELETE');

      expect(status).toBe(409);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories);
    });
  });

  describe('GitLab repository and group writes (#7436)', () => {
    const REPOSITORIES = `/cla-groups/${GROUP_ID}/gitlab/repositories`;

    it.each([true, false])('sets enforcement to %s for the canonical CLA Group id, deduplicating the ids', async (enforced) => {
      const { status } = await call(`/cla-groups/${GROUP_ID.toUpperCase()}/gitlab/repositories`, 'PUT', PROJECT_UID, {
        gitlabIds: ['7', '8', '7'],
        enforced,
      });

      expect(status).toBe(204);
      expect(setGitlabRepositoriesEnforced).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, ['7', '8'], enforced);
    });

    it.each([
      ['a missing enforced flag', { gitlabIds: ['7'] }],
      ['a string enforced flag', { gitlabIds: ['7'], enforced: 'true' }],
      ['no ids', { gitlabIds: [], enforced: true }],
      ['ids that are not a list', { gitlabIds: '7', enforced: true }],
      ['an id that is not digits', { gitlabIds: ['7', 'abc'], enforced: true }],
      ['a numeric id', { gitlabIds: [7], enforced: true }],
      ['a zero id', { gitlabIds: ['0'], enforced: true }],
      ['too many ids', { gitlabIds: Array.from({ length: 501 }, (_, index) => String(index + 1)), enforced: true }],
    ])('rejects an enforcement change with %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call(REPOSITORIES, 'PUT', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(setGitlabRepositoriesEnforced).not.toHaveBeenCalled();
    });

    it('refuses an enforcement change for a CLA Group of another project', async () => {
      findClaGroupSummary.mockImplementation(holds(OTHER_SUMMARY));

      const { status, body } = await call(REPOSITORIES, 'PUT', PROJECT_UID, { gitlabIds: ['7'], enforced: true });

      expect(status).toBe(404);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.claGroupNotInProject);
      expect(setGitlabRepositoriesEnforced).not.toHaveBeenCalled();
    });

    it('relays a refusal for a locked repository', async () => {
      setGitlabRepositoriesEnforced.mockRejectedValue(new MicroserviceError('locked', 409, PROJECT_CLA_ERROR_CODES.rejected));

      const { status, body } = await call(REPOSITORIES, 'PUT', PROJECT_UID, { gitlabIds: ['7'], enforced: true });

      expect(status).toBe(409);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.rejected);
    });

    it('saves group settings for the CLA Group by GitLab group id', async () => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/gitlab/groups/101/config`, 'PUT', PROJECT_UID, {
        autoEnabled: true,
        branchProtectionEnabled: false,
      });

      expect(status).toBe(204);
      expect(updateGitlabGroupConfig).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, GROUP_ID, 101, {
        autoEnabled: true,
        branchProtectionEnabled: false,
      });
    });

    it.each([
      ['a missing flag', '101', { autoEnabled: true }],
      ['a string flag', '101', { autoEnabled: 'true', branchProtectionEnabled: false }],
      ['a group id that is not digits', 'abc', { autoEnabled: true, branchProtectionEnabled: false }],
      ['a zero group id', '0', { autoEnabled: true, branchProtectionEnabled: false }],
    ])('rejects group settings with %s without asking EasyCLA', async (_case, groupId, payload) => {
      const { status } = await call(`/cla-groups/${GROUP_ID}/gitlab/groups/${groupId}/config`, 'PUT', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(updateGitlabGroupConfig).not.toHaveBeenCalled();
    });

    it('refuses group settings for a CLA Group of another project', async () => {
      findClaGroupSummary.mockImplementation(holds(OTHER_SUMMARY));

      const { status } = await call(`/cla-groups/${GROUP_ID}/gitlab/groups/101/config`, 'PUT', PROJECT_UID, {
        autoEnabled: true,
        branchProtectionEnabled: false,
      });

      expect(status).toBe(404);
      expect(updateGitlabGroupConfig).not.toHaveBeenCalled();
    });

    it('disassociates a group by its full path', async () => {
      const { status } = await call(`/gitlab/groups?fullPath=${encodeURIComponent('synthetic-group/sub')}`, 'DELETE');

      expect(status).toBe(204);
      expect(disassociateGitlabGroup).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, 'synthetic-group/sub');
    });

    it.each([
      ['no full path', '/gitlab/groups'],
      ['an empty full path', '/gitlab/groups?fullPath='],
      ['a padded full path', `/gitlab/groups?fullPath=${encodeURIComponent(' synthetic-group ')}`],
      ['a repeated full path', '/gitlab/groups?fullPath=synthetic-group&fullPath=other-group'],
      ['an overlong full path', `/gitlab/groups?fullPath=${'a'.repeat(256)}`],
    ])('rejects %s without asking EasyCLA', async (_, path) => {
      const { status } = await call(path, 'DELETE');

      expect(status).toBe(400);
      expect(disassociateGitlabGroup).not.toHaveBeenCalled();
    });

    it('relays the refusal while repositories are still enforced', async () => {
      disassociateGitlabGroup.mockRejectedValue(new MicroserviceError('enforced', 409, PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories));

      const { status, body } = await call('/gitlab/groups?fullPath=synthetic-group', 'DELETE');

      expect(status).toBe(409);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.orgHasEnforcedRepositories);
    });
  });

  describe('create CLA Group wizard (#6716)', () => {
    const PREVIEW = '/cla-group-wizard/previews/icla';
    const PREVIEW_BODY = { templateId: TEMPLATE_ID, contactEmail: 'cla@example.org' };

    it.each([
      ['GET', '/cla-group-wizard'],
      ['GET', '/cla-group-wizard/name-check?name=Synthetic%20CLA'],
      ['POST', PREVIEW],
      ['POST', '/cla-groups'],
    ])('answers 403 with the wizard copy for %s %s to a caller who is not LF staff, before EasyCLA is asked', async (method, path) => {
      requireLfStaff.mockRejectedValue(new MicroserviceError('staff only', 403, PROJECT_CLA_ERROR_CODES.forbidden, {}));

      const { status, body } = await call(path, method, PROJECT_UID, method === 'POST' && path === PREVIEW ? PREVIEW_BODY : CREATE_BODY);

      expect(status).toBe(403);
      expect(body['code']).toBe(PROJECT_CLA_ERROR_CODES.forbidden);
      expect(requireLfStaff).toHaveBeenCalledWith(expect.anything(), 'require_project_cla_group_create_lf_staff', PROJECT_CLA_WIZARD_ERRORS.staffOnly);
      expect(getWizardContext).not.toHaveBeenCalled();
      expect(checkName).not.toHaveBeenCalled();
      expect(getTemplatePreview).not.toHaveBeenCalled();
      expect(createClaGroup).not.toHaveBeenCalled();
    });

    it('answers the wizard context for the project', async () => {
      const response = await fetch(`${origin}/api/projects/${PROJECT_UID}/easycla/cla-group-wizard`);

      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual(WIZARD_CONTEXT);
      expect(getWizardContext).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID);
    });

    it('checks a trimmed name with EasyCLA', async () => {
      const { status, body } = await call(`/cla-group-wizard/name-check?name=${encodeURIComponent('  Synthetic CLA ')}`);

      expect(status).toBe(200);
      expect(body).toEqual({ status: 'available', message: null });
      expect(checkName).toHaveBeenCalledWith(expect.anything(), PROJECT_SFID, 'Synthetic CLA');
    });

    it.each([
      ['no name', '/cla-group-wizard/name-check'],
      ['a name that is too short', '/cla-group-wizard/name-check?name=a'],
      ['a name that starts with a dash', '/cla-group-wizard/name-check?name=-name'],
      ['a repeated name', '/cla-group-wizard/name-check?name=first&name=second'],
    ])('rejects %s without asking EasyCLA', async (_case, path) => {
      const { status } = await call(path);

      expect(status).toBe(400);
      expect(checkName).not.toHaveBeenCalled();
    });

    it('answers the preview as a PDF that is never cached', async () => {
      const response = await fetch(`${origin}/api/projects/${PROJECT_UID}/easycla/cla-group-wizard/previews/ccla`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: TEMPLATE_ID, contactEmail: ' cla@example.org ', projectName: 'Forged' }),
      });

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('application/pdf');
      expect(response.headers.get('content-disposition')).toContain('filename="ccla.pdf"');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe('%PDF-1.7 synthetic');
      expect(getTemplatePreview).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID, 'ccla', PREVIEW_BODY);
    });

    it.each([
      ['a CLA type that does not exist', '/cla-group-wizard/previews/both', PREVIEW_BODY],
      ['no template', PREVIEW, { contactEmail: 'cla@example.org' }],
      ['a template id that is not an id', PREVIEW, { ...PREVIEW_BODY, templateId: 'apache' }],
      ['no contact email', PREVIEW, { templateId: TEMPLATE_ID }],
      ['a contact email that is not an address', PREVIEW, { ...PREVIEW_BODY, contactEmail: 'cla-at-example' }],
    ])('rejects a preview with %s without asking EasyCLA', async (_case, path, payload) => {
      const { status } = await call(path, 'POST', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(getTemplatePreview).not.toHaveBeenCalled();
    });

    it('creates the CLA Group from trimmed entries and answers 201', async () => {
      const { status, body } = await call('/cla-groups', 'POST', PROJECT_UID, {
        ...CREATE_BODY,
        name: '  Synthetic CLA ',
        description: ' For Synthetic projects ',
        contactEmail: ' cla@example.org ',
        projectUids: [PROJECT_UID, PROJECT_UID],
        foundationSfid: 'forged',
      });

      expect(status).toBe(201);
      expect(body).toEqual({ claGroupId: GROUP_ID, missingDocuments: [] });
      expect(createClaGroup).toHaveBeenCalledWith(expect.anything(), PROJECT_UID, PROJECT_SFID, CREATE_BODY);
    });

    it.each([
      ['no name', { ...CREATE_BODY, name: ' ' }],
      ['a name with a character PCC refuses', { ...CREATE_BODY, name: 'Synthetic CLA!' }],
      ['a description that is too short', { ...CREATE_BODY, description: 'a' }],
      ['no CLA type', { ...CREATE_BODY, iclaEnabled: false, cclaEnabled: false }],
      ['a CLA type that is not a boolean', { ...CREATE_BODY, iclaEnabled: 'yes' }],
      ['a contact email that is not an address', { ...CREATE_BODY, contactEmail: 'nobody' }],
      ['a template id that is not an id', { ...CREATE_BODY, templateId: '' }],
      ['no project', { ...CREATE_BODY, projectUids: [] }],
      ['three projects', { ...CREATE_BODY, projectUids: [PROJECT_UID, GROUP_ID, OTHER_GROUP_ID] }],
      ['a project id that is not an id', { ...CREATE_BODY, projectUids: ['a0900000000TestAAA'] }],
      ['projects that are not a list', { ...CREATE_BODY, projectUids: PROJECT_UID }],
    ])('rejects a create with %s without asking EasyCLA', async (_case, payload) => {
      const { status } = await call('/cla-groups', 'POST', PROJECT_UID, payload);

      expect(status).toBe(400);
      expect(createClaGroup).not.toHaveBeenCalled();
    });

    it('never logs the name, the description or the contact email of a preview or a create', async () => {
      await call(PREVIEW, 'POST', PROJECT_UID, PREVIEW_BODY);
      await call('/cla-groups', 'POST', PROJECT_UID, CREATE_BODY);

      const logged = JSON.stringify(
        (Object.values(logger) as ReturnType<typeof vi.fn>[]).flatMap((log) => log.mock.calls.map((entry: unknown[]) => entry.slice(1)))
      );
      expect(logged).toContain('create_project_cla_group');
      expect(logged).not.toContain('cla@example.org');
      expect(logged).not.toContain('Synthetic CLA');
      expect(logged).not.toContain('For Synthetic projects');
    });

    it.each([
      [409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken],
      [409, PROJECT_CLA_ERROR_CODES.claGroupProjectTaken],
      [502, PROJECT_CLA_ERROR_CODES.unavailable],
    ])('relays %s %s from create', async (statusCode, code) => {
      createClaGroup.mockRejectedValue(new MicroserviceError('refused', statusCode, code));

      const { status, body } = await call('/cla-groups', 'POST', PROJECT_UID, CREATE_BODY);

      expect(status).toBe(statusCode);
      expect(body['code']).toBe(code);
    });
  });
});
