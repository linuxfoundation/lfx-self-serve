// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  GITHUB_REPOSITORY_ENFORCE_MAX,
  GITHUB_REPOSITORY_ID_PATTERN,
  GITLAB_GROUP_PATH_MAX_LENGTH,
  PROJECT_CCLA_SEARCH_TERM_MAX_LENGTH,
  PROJECT_CLA_ACTIVITY_SEARCH_TERM_MAX_LENGTH,
  PROJECT_ICLA_SEARCH_TERM_MAX_LENGTH,
} from '@lfx-one/shared/constants';
import type {
  ProjectCclaContributorList,
  ProjectCclaSignaturePage,
  ProjectCclaSignatureQuery,
  ProjectClaActivityPage,
  ProjectClaActivityQuery,
  ProjectClaDownloadLink,
  ProjectClaGroupCreate,
  ProjectClaGroupUpdate,
  ProjectClaGroupDetail,
  ProjectClaGroupList,
  ProjectClaPreviewRequest,
  ProjectClaTemplateType,
  ProjectGerritInstanceList,
  ProjectGithubOrganizationConfig,
  ProjectGithubOrganizationCreate,
  ProjectGithubOrganizationList,
  ProjectGithubRepositoriesEnforce,
  ProjectGitlabGroupCreate,
  ProjectGitlabGroupList,
  ProjectGitlabRepositoriesEnforce,
  ProjectIclaSignaturePage,
  ProjectIclaSignatureQuery,
} from '@lfx-one/shared/interfaces';
import {
  claGroupDescriptionError,
  claGroupNameError,
  gitlabGroupPathFromUrl,
  isCclaNextKey,
  isEasyClaEventsNextKey,
  isUuid,
  isValidEmail,
  isValidGithubOrgName,
} from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import type { EasyClaGroupSummary } from '../types/cla.types';
import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_SFID_LOCALS_KEY, PROJECT_ICLA_INVALIDATION_REASON_LOCALS_KEY } from '../constants';
import { ServiceValidationError } from '../errors';
import { contentDispositionAttachment } from '../helpers/content-disposition.helper';
import { logger } from '../services/logger.service';
import { ProjectClaAccessService } from '../services/project-cla-access.service';
import { ProjectClaGroupCreateService } from '../services/project-cla-group-create.service';
import { ProjectClaService } from '../services/project-cla.service';

function githubOrganizationNameFrom(raw: unknown, operation: string): string {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!isValidGithubOrgName(name)) {
    throw ServiceValidationError.forField('organizationName', 'Invalid GitHub organization name', { operation });
  }
  return name;
}

function isGithubIdList(ids: unknown[]): ids is string[] {
  return ids.length > 0 && ids.length <= GITHUB_REPOSITORY_ENFORCE_MAX && ids.every((id) => typeof id === 'string' && GITHUB_REPOSITORY_ID_PATTERN.test(id));
}

function githubIdsFrom(raw: unknown, operation: string): string[] {
  const ids: unknown[] = Array.isArray(raw) ? [...new Set<unknown>(raw)] : [];
  if (!isGithubIdList(ids)) {
    throw ServiceValidationError.forField('githubIds', `githubIds must hold 1 to ${GITHUB_REPOSITORY_ENFORCE_MAX} GitHub repository ids`, { operation });
  }
  return ids;
}

function gitlabIdsFrom(raw: unknown, operation: string): string[] {
  const ids: unknown[] = Array.isArray(raw) ? [...new Set<unknown>(raw)] : [];
  const valid =
    ids.length > 0 &&
    ids.length <= GITHUB_REPOSITORY_ENFORCE_MAX &&
    ids.every((id) => typeof id === 'string' && GITHUB_REPOSITORY_ID_PATTERN.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0);
  if (!valid) {
    throw ServiceValidationError.forField('gitlabIds', `gitlabIds must hold 1 to ${GITHUB_REPOSITORY_ENFORCE_MAX} GitLab repository ids`, { operation });
  }
  return ids as string[];
}

function gitlabGroupIdFrom(raw: unknown, operation: string): number {
  const id = typeof raw === 'string' && GITHUB_REPOSITORY_ID_PATTERN.test(raw) ? Number(raw) : 0;
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw ServiceValidationError.forField('groupId', 'Invalid GitLab group id', { operation });
  }
  return id;
}

function gitlabGroupFullPathFrom(raw: unknown, operation: string): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > GITLAB_GROUP_PATH_MAX_LENGTH || raw.trim() !== raw) {
    throw ServiceValidationError.forField('fullPath', 'Invalid GitLab group full path', { operation });
  }
  return raw;
}

function githubConfigFrom(raw: unknown, operation: string): ProjectGithubOrganizationConfig {
  const body = raw as Partial<ProjectGithubOrganizationConfig> | undefined;
  if (typeof body?.autoEnabled !== 'boolean' || typeof body.branchProtectionEnabled !== 'boolean') {
    throw ServiceValidationError.forField('autoEnabled', 'autoEnabled and branchProtectionEnabled must be booleans', { operation });
  }
  return { autoEnabled: body.autoEnabled, branchProtectionEnabled: body.branchProtectionEnabled };
}

function toSnakeConfig(config: ProjectGithubOrganizationConfig): { auto_enabled: boolean; branch_protection_enabled: boolean } {
  return { auto_enabled: config.autoEnabled, branch_protection_enabled: config.branchProtectionEnabled };
}

function uuidParamFrom(raw: unknown, field: string, operation: string): string {
  if (typeof raw !== 'string' || !isUuid(raw)) {
    throw ServiceValidationError.forField(field, `Invalid ${field} format`, { operation });
  }
  return raw;
}

function iclaSignatureQueryFrom(query: Request['query'], operation: string): ProjectIclaSignatureQuery {
  const rawSearch = query['searchTerm'] ?? '';
  const rawNextKey = query['nextKey'] ?? '';
  if (typeof rawSearch !== 'string') {
    throw ServiceValidationError.forField('searchTerm', 'searchTerm must be given once', { operation });
  }
  if (typeof rawNextKey !== 'string') {
    throw ServiceValidationError.forField('nextKey', 'nextKey must be given once', { operation });
  }

  const searchTerm = rawSearch.trim();
  if ([...searchTerm].length > PROJECT_ICLA_SEARCH_TERM_MAX_LENGTH) {
    throw ServiceValidationError.forField('searchTerm', `searchTerm must be at most ${PROJECT_ICLA_SEARCH_TERM_MAX_LENGTH} characters`, { operation });
  }
  const nextKey = rawNextKey ? uuidParamFrom(rawNextKey, 'nextKey', operation) : '';

  return { ...(searchTerm ? { searchTerm } : {}), ...(nextKey ? { nextKey } : {}) };
}

function iclaCsvFileName(claGroupName: string | undefined): string {
  const name = (claGroupName ?? '').trim();
  return name ? `${name} ICLA signatures.csv` : 'ICLA signatures.csv';
}

function cclaSignatureQueryFrom(query: Request['query'], operation: string): ProjectCclaSignatureQuery {
  const rawSearch = query['searchTerm'] ?? '';
  const rawNextKey = query['nextKey'] ?? '';
  if (typeof rawSearch !== 'string') {
    throw ServiceValidationError.forField('searchTerm', 'searchTerm must be given once', { operation });
  }
  if (typeof rawNextKey !== 'string') {
    throw ServiceValidationError.forField('nextKey', 'nextKey must be given once', { operation });
  }

  const searchTerm = rawSearch.trim();
  if ([...searchTerm].length > PROJECT_CCLA_SEARCH_TERM_MAX_LENGTH) {
    throw ServiceValidationError.forField('searchTerm', `searchTerm must be at most ${PROJECT_CCLA_SEARCH_TERM_MAX_LENGTH} characters`, { operation });
  }
  if (rawNextKey && !isCclaNextKey(rawNextKey)) {
    throw ServiceValidationError.forField('nextKey', 'Invalid nextKey format', { operation });
  }

  return { ...(searchTerm ? { searchTerm } : {}), ...(rawNextKey ? { nextKey: rawNextKey } : {}) };
}

function activityQueryFrom(query: Request['query'], operation: string): ProjectClaActivityQuery {
  const rawSearch = query['searchTerm'] ?? '';
  const rawNextKey = query['nextKey'] ?? '';
  if (typeof rawSearch !== 'string') {
    throw ServiceValidationError.forField('searchTerm', 'searchTerm must be given once', { operation });
  }
  if (typeof rawNextKey !== 'string') {
    throw ServiceValidationError.forField('nextKey', 'nextKey must be given once', { operation });
  }

  const searchTerm = rawSearch.trim();
  if ([...searchTerm].length > PROJECT_CLA_ACTIVITY_SEARCH_TERM_MAX_LENGTH) {
    throw ServiceValidationError.forField('searchTerm', `searchTerm must be at most ${PROJECT_CLA_ACTIVITY_SEARCH_TERM_MAX_LENGTH} characters`, { operation });
  }
  if (rawNextKey && !isEasyClaEventsNextKey(rawNextKey)) {
    throw ServiceValidationError.forField('nextKey', 'Invalid nextKey format', { operation });
  }

  return { ...(searchTerm ? { searchTerm } : {}), ...(rawNextKey ? { nextKey: rawNextKey } : {}) };
}

function activityCsvFileName(name: string | undefined): string {
  const trimmed = (name ?? '').trim();
  return trimmed ? `${trimmed} EasyCLA activity.csv` : 'EasyCLA activity.csv';
}

function cclaCsvFileName(claGroupName: string | undefined, suffix: string): string {
  const name = (claGroupName ?? '').trim();
  return name ? `${name} ${suffix}.csv` : `${suffix}.csv`;
}

function claGroupNameFrom(raw: unknown, operation: string): string {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (claGroupNameError(name) !== null) {
    throw ServiceValidationError.forField('name', 'Invalid CLA Group name', { operation });
  }
  return name;
}

function claPreviewRequestFrom(raw: unknown, operation: string): ProjectClaPreviewRequest {
  const body = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof ProjectClaPreviewRequest, unknown>>;
  const contactEmail = typeof body.contactEmail === 'string' ? body.contactEmail.trim() : '';
  if (!isValidEmail(contactEmail)) {
    throw ServiceValidationError.forField('contactEmail', 'Invalid contact email', { operation });
  }
  const templateId = typeof body.templateId === 'string' ? body.templateId.trim() : '';
  if (!isUuid(templateId)) {
    throw ServiceValidationError.forField('templateId', 'Invalid template id', { operation });
  }
  return { templateId, contactEmail };
}

function claGroupUpdateFrom(raw: unknown, operation: string): ProjectClaGroupUpdate {
  const body = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof ProjectClaGroupUpdate, unknown>>;
  const name = claGroupNameFrom(body.name, operation);
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (claGroupDescriptionError(description) !== null) {
    throw ServiceValidationError.forField('description', 'Invalid CLA Group description', { operation });
  }
  return { name, description };
}

function claGroupCreateFrom(raw: unknown, operation: string): ProjectClaGroupCreate {
  const body = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof ProjectClaGroupCreate, unknown>>;
  const name = claGroupNameFrom(body.name, operation);
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (claGroupDescriptionError(description) !== null) {
    throw ServiceValidationError.forField('description', 'Invalid CLA Group description', { operation });
  }
  const { iclaEnabled, cclaEnabled } = body;
  if (typeof iclaEnabled !== 'boolean' || typeof cclaEnabled !== 'boolean' || (!iclaEnabled && !cclaEnabled)) {
    throw ServiceValidationError.forField('iclaEnabled', 'iclaEnabled and cclaEnabled must be booleans, at least one of them true', { operation });
  }
  const { templateId, contactEmail } = claPreviewRequestFrom(body, operation);
  const projectUids: unknown[] = Array.isArray(body.projectUids) ? [...new Set<unknown>(body.projectUids)] : [];
  if (projectUids.length < 1 || projectUids.length > 2 || !projectUids.every((uid): uid is string => typeof uid === 'string' && isUuid(uid))) {
    throw ServiceValidationError.forField('projectUids', 'projectUids must hold one or two project ids', { operation });
  }
  return { name, description, iclaEnabled, cclaEnabled, templateId, contactEmail, projectUids };
}

export class ProjectClasController {
  private readonly projectClaService = new ProjectClaService();
  private readonly projectClaAccessService = new ProjectClaAccessService();
  private readonly projectClaGroupCreateService = new ProjectClaGroupCreateService();

  public async getAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_project_cla_access');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;

      const access = await this.projectClaAccessService.getAccess(req, projectUid, projectSfid);

      logger.success(req, 'get_project_cla_access', startTime, {
        project_uid: projectUid,
        can_view: access.permissions.claGroupView,
        is_lf_staff: access.isLfStaff,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(access);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listClaGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'list_project_cla_groups');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;

      const claGroups = await this.projectClaService.listClaGroups(req, projectSfid);
      const body: ProjectClaGroupList = { projectUid, claGroups };

      logger.success(req, 'list_project_cla_groups', startTime, { project_uid: projectUid, cla_group_count: claGroups.length });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error) {
      next(error);
    }
  }

  public async getClaGroupWizard(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_project_cla_group_wizard');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;

      const context = await this.projectClaGroupCreateService.getWizardContext(req, projectUid, projectSfid);

      logger.success(req, 'get_project_cla_group_wizard', startTime, {
        project_uid: projectUid,
        template_count: context.templates.length,
        row_count: context.rows.length,
        entity: context.entity.status,
        blocked: context.blocked,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(context);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async checkClaGroupName(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'check_project_cla_group_name');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const name = claGroupNameFrom(req.query['name'], 'check_project_cla_group_name');

      const check = await this.projectClaGroupCreateService.checkName(req, projectSfid, name);

      logger.success(req, 'check_project_cla_group_name', startTime, { project_uid: projectUid, status: check.status });
      res.setHeader('Cache-Control', 'no-store');
      res.json(check);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getClaGroupTemplatePreview(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_cla_group_template_preview';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const claType = req.params['claType'];
      if (claType !== 'icla' && claType !== 'ccla') {
        throw ServiceValidationError.forField('claType', 'claType must be icla or ccla', { operation });
      }
      const request = claPreviewRequestFrom(req.body, operation);

      const pdf = await this.projectClaGroupCreateService.getTemplatePreview(req, projectUid, projectSfid, claType satisfies ProjectClaTemplateType, request);

      // The contact email is never logged.
      logger.success(req, operation, startTime, { project_uid: projectUid, cla_type: claType, bytes: pdf.length });
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', contentDispositionAttachment(`${claType}.pdf`));
      res.setHeader('Content-Length', pdf.length);
      res.send(pdf);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async createClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'create_project_cla_group';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const input = claGroupCreateFrom(req.body, operation);

      const created = await this.projectClaGroupCreateService.createClaGroup(req, projectUid, projectSfid, input);

      // The name, the description and the contact email are never logged.
      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        cla_group_id: created.claGroupId,
        icla_enabled: input.iclaEnabled,
        ccla_enabled: input.cclaEnabled,
        project_count: input.projectUids.length,
        missing_documents: created.missingDocuments.length,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(created);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listGithubOrganizations(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'list_project_github_organizations');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;

      const organizations = await this.projectClaService.listGithubOrganizations(req, projectSfid);
      const body: ProjectGithubOrganizationList = { projectUid, organizations };

      logger.success(req, 'list_project_github_organizations', startTime, { project_uid: projectUid, organization_count: organizations.length });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async addGithubOrganization(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'add_project_github_organization');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const raw = (req.body as Partial<ProjectGithubOrganizationCreate> | undefined)?.organizationName;
      const organizationName = typeof raw === 'string' ? raw.trim() : '';
      if (!isValidGithubOrgName(organizationName)) {
        throw ServiceValidationError.forField('organizationName', 'Invalid GitHub organization name', { operation: 'add_project_github_organization' });
      }

      const organization = await this.projectClaService.addGithubOrganization(req, projectSfid, organizationName);

      logger.success(req, 'add_project_github_organization', startTime, { project_uid: projectUid, installed: organization.installed });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(organization);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listGitlabGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'list_project_gitlab_groups');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;

      const groups = await this.projectClaService.listGitlabGroups(req, projectSfid);
      const body: ProjectGitlabGroupList = { projectUid, groups };

      logger.success(req, 'list_project_gitlab_groups', startTime, { project_uid: projectUid, group_count: groups.length });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async addGitlabGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'add_project_gitlab_group');

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const raw = (req.body as Partial<ProjectGitlabGroupCreate> | undefined)?.groupUrl;
      const fullPath = typeof raw === 'string' ? gitlabGroupPathFromUrl(raw) : null;
      if (!fullPath) {
        throw ServiceValidationError.forField('groupUrl', 'Invalid GitLab group URL', { operation: 'add_project_gitlab_group' });
      }

      const group = await this.projectClaService.addGitlabGroup(req, projectSfid, fullPath);

      logger.success(req, 'add_project_gitlab_group', startTime, { project_uid: projectUid, installed: group.installed });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(group);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async setGitlabRepositoriesEnforced(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'set_project_gitlab_repositories_enforced';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const body = req.body as Partial<ProjectGitlabRepositoriesEnforce> | undefined;
      if (typeof body?.enforced !== 'boolean') {
        throw ServiceValidationError.forField('enforced', 'enforced must be a boolean', { operation });
      }
      const gitlabIds = gitlabIdsFrom(body.gitlabIds, operation);

      await this.projectClaService.setGitlabRepositoriesEnforced(req, projectSfid, summary.cla_group_id ?? '', gitlabIds, body.enforced);

      logger.success(req, operation, startTime, {
        project_uid: req.params['projectUid'],
        cla_group_id: summary.cla_group_id,
        enforced: body.enforced,
        repository_count: gitlabIds.length,
      });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async updateGitlabGroupConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'update_project_gitlab_group_config';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const groupId = gitlabGroupIdFrom(req.params['groupId'], operation);
      const config = githubConfigFrom(req.body, operation);

      await this.projectClaService.updateGitlabGroupConfig(req, projectSfid, summary.cla_group_id ?? '', groupId, config);

      logger.success(req, operation, startTime, {
        project_uid: req.params['projectUid'],
        cla_group_id: summary.cla_group_id,
        group_id: groupId,
        ...toSnakeConfig(config),
      });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async disassociateGitlabGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'disassociate_project_gitlab_group';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const fullPath = gitlabGroupFullPathFrom(req.query['fullPath'], operation);

      await this.projectClaService.disassociateGitlabGroup(req, projectSfid, fullPath);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], group_full_path: fullPath });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async enforceGithubRepositories(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'enforce_project_github_repositories';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const body = req.body as Partial<ProjectGithubRepositoriesEnforce> | undefined;
      const organizationName = githubOrganizationNameFrom(body?.organizationName, operation);
      const githubIds = githubIdsFrom(body?.githubIds, operation);

      await this.projectClaService.enforceGithubRepositories(req, projectSfid, summary.cla_group_id ?? '', organizationName, githubIds);

      logger.success(req, operation, startTime, {
        project_uid: req.params['projectUid'],
        cla_group_id: summary.cla_group_id,
        repository_count: githubIds.length,
      });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async unenforceGithubRepository(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'unenforce_project_github_repository';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const repositoryId = req.params['repositoryId'];
      if (typeof repositoryId !== 'string' || !isUuid(repositoryId)) {
        throw ServiceValidationError.forField('repositoryId', 'Invalid repository id format', { operation });
      }

      await this.projectClaService.unenforceGithubRepository(req, projectSfid, repositoryId);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], repository_id: repositoryId });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async updateGithubOrganizationConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'update_project_github_organization_config';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const organizationName = githubOrganizationNameFrom(req.params['organizationName'], operation);
      const body = req.body as Partial<ProjectGithubOrganizationConfig> | undefined;
      if (typeof body?.autoEnabled !== 'boolean' || typeof body.branchProtectionEnabled !== 'boolean') {
        throw ServiceValidationError.forField('autoEnabled', 'autoEnabled and branchProtectionEnabled must be booleans', { operation });
      }
      const config: ProjectGithubOrganizationConfig = { autoEnabled: body.autoEnabled, branchProtectionEnabled: body.branchProtectionEnabled };

      await this.projectClaService.updateGithubOrganizationConfig(req, projectSfid, summary.cla_group_id ?? '', organizationName, config);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: summary.cla_group_id, ...toSnakeConfig(config) });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async disassociateGithubOrganization(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'disassociate_project_github_organization';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const organizationName = githubOrganizationNameFrom(req.params['organizationName'], operation);

      await this.projectClaService.disassociateGithubOrganization(req, projectSfid, organizationName);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'] });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listGerritInstances(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_project_gerrit_instances';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const claGroupId = summary.cla_group_id ?? '';

      const instances = await this.projectClaService.listGerritInstances(req, projectSfid, claGroupId);
      const body: ProjectGerritInstanceList = { projectUid, claGroupId, instances };

      logger.success(req, operation, startTime, { project_uid: projectUid, cla_group_id: claGroupId, instance_count: instances.length });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async unlinkGerritInstance(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'unlink_project_gerrit_instance';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const gerritId = req.params['gerritId'];
      if (typeof gerritId !== 'string' || !isUuid(gerritId)) {
        throw ServiceValidationError.forField('gerritId', 'Invalid Gerrit instance id format', { operation });
      }

      await this.projectClaService.unlinkGerritInstance(req, projectSfid, summary.cla_group_id ?? '', gerritId);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: summary.cla_group_id, gerrit_id: gerritId });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listIclaSignatures(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_project_icla_signatures';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const query = iclaSignatureQueryFrom(req.query, operation);

      const page = await this.projectClaService.listIclaSignatures(req, projectSfid, claGroupId, query);
      const body: ProjectIclaSignaturePage = { projectUid, claGroupId, ...page };

      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        cla_group_id: claGroupId,
        searched: query.searchTerm !== undefined,
        signature_count: page.signatures.length,
        has_more: page.nextKey !== null,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async invalidateIcla(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'invalidate_project_icla';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const userId = uuidParamFrom(req.params['userId'], 'userId', operation);
      const reason = res.locals[PROJECT_ICLA_INVALIDATION_REASON_LOCALS_KEY] as string;

      await this.projectClaService.invalidateIcla(req, projectSfid, claGroupId, userId, reason);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId, user_id: userId });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getIclaSignedDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_icla_signed_document';
    const startTime = logger.startOperation(req, operation);

    try {
      const signatureId = uuidParamFrom(req.params['signatureId'], 'signatureId', operation);
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const link: ProjectClaDownloadLink = await this.projectClaService.getIclaSignedDocument(req, claGroupId, signatureId);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId, signature_id: signatureId });
      res.setHeader('Cache-Control', 'no-store');
      res.json(link);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getIclaSignedPdfs(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_icla_signed_pdfs';
    const startTime = logger.startOperation(req, operation);

    try {
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const link: ProjectClaDownloadLink = await this.projectClaService.getIclaSignedPdfsZip(req, claGroupId);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId });
      res.setHeader('Cache-Control', 'no-store');
      res.json(link);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getIclaSignaturesCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_icla_signatures_csv';
    const startTime = logger.startOperation(req, operation);

    try {
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const claGroupId = summary.cla_group_id ?? '';
      const csv = await this.projectClaService.getIclaSignaturesCsv(req, claGroupId);

      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', contentDispositionAttachment(iclaCsvFileName(summary.cla_group_name)));
      res.setHeader('Content-Length', csv.length);
      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId, bytes: csv.length });
      res.send(csv);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listCclaSignatures(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_project_ccla_signatures';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const query = cclaSignatureQueryFrom(req.query, operation);

      const page = await this.projectClaService.listCclaSignatures(req, projectSfid, claGroupId, query);
      const body: ProjectCclaSignaturePage = { projectUid, claGroupId, ...page };

      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        cla_group_id: claGroupId,
        searched: query.searchTerm !== undefined,
        signature_count: page.signatures.length,
        has_more: page.nextKey !== null,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listCclaContributors(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_project_ccla_contributors';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const companyId = uuidParamFrom(req.params['companyId'], 'companyId', operation);

      const result = await this.projectClaService.listCclaContributors(req, projectSfid, claGroupId, companyId);
      const body: ProjectCclaContributorList = { projectUid, claGroupId, companyId, ...result };

      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        cla_group_id: claGroupId,
        company_id: companyId,
        contributor_count: result.contributors.length,
        truncated: result.truncated,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getCclaSignedDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_ccla_signed_document';
    const startTime = logger.startOperation(req, operation);

    try {
      const signatureId = uuidParamFrom(req.params['signatureId'], 'signatureId', operation);
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const link: ProjectClaDownloadLink = await this.projectClaService.getCclaSignedDocument(req, claGroupId, signatureId);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId, signature_id: signatureId });
      res.setHeader('Cache-Control', 'no-store');
      res.json(link);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getCclaSignedPdfs(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_ccla_signed_pdfs';
    const startTime = logger.startOperation(req, operation);

    try {
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const link: ProjectClaDownloadLink = await this.projectClaService.getCclaSignedPdfsZip(req, claGroupId);

      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId });
      res.setHeader('Cache-Control', 'no-store');
      res.json(link);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getCclaSignaturesCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_ccla_signatures_csv';
    const startTime = logger.startOperation(req, operation);

    try {
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const claGroupId = summary.cla_group_id ?? '';
      const csv = await this.projectClaService.getCclaSignaturesCsv(req, claGroupId);

      this.sendCsv(res, csv, cclaCsvFileName(summary.cla_group_name, 'CCLA signatures'));
      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId, bytes: csv.length });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getCclaContributorsCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_ccla_contributors_csv';
    const startTime = logger.startOperation(req, operation);

    try {
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const claGroupId = summary.cla_group_id ?? '';
      const companyId = uuidParamFrom(req.params['companyId'], 'companyId', operation);
      const csv = await this.projectClaService.getCclaContributorsCsv(req, claGroupId, companyId);

      this.sendCsv(res, csv, cclaCsvFileName(summary.cla_group_name, 'CCLA contributors'));
      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId, company_id: companyId, bytes: csv.length });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listProjectActivity(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_project_cla_activity';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const query = activityQueryFrom(req.query, operation);

      const page = await this.projectClaService.listProjectActivity(req, projectSfid, query);
      const body: ProjectClaActivityPage = { projectUid, claGroupId: null, ...page };

      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        scope: page.scope,
        searched: query.searchTerm !== undefined,
        event_count: page.entries.length,
        has_more: page.nextKey !== null,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listClaGroupActivity(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'list_project_cla_group_activity';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const claGroupId = summary.cla_group_id ?? '';
      const query = activityQueryFrom(req.query, operation);

      const page = await this.projectClaService.listClaGroupActivity(req, projectSfid, summary, query);
      const body: ProjectClaActivityPage = { projectUid, claGroupId, ...page };

      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        cla_group_id: claGroupId,
        searched: query.searchTerm !== undefined,
        event_count: page.entries.length,
        has_more: page.nextKey !== null,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getProjectActivityCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_cla_activity_csv';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const { csv, name } = await this.projectClaService.getProjectActivityCsv(req, projectSfid);

      this.sendCsv(res, csv, activityCsvFileName(name));
      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], bytes: csv.length });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getClaGroupActivityCsv(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_cla_group_activity_csv';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const csv = await this.projectClaService.getClaGroupActivityCsv(req, projectSfid, summary);

      this.sendCsv(res, csv, activityCsvFileName(summary.cla_group_name));
      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: summary.cla_group_id, bytes: csv.length });
    } catch (error: unknown) {
      next(error);
    }
  }

  public async getClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    const startTime = logger.startOperation(req, 'get_project_cla_group');

    try {
      const summary = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;
      const detail: ProjectClaGroupDetail = await this.projectClaService.getClaGroupDetail(req, summary);

      logger.success(req, 'get_project_cla_group', startTime, {
        project_uid: req.params['projectUid'],
        cla_group_id: detail.claGroupId,
        has_template_pdfs: detail.iclaPdfUrl !== null || detail.cclaPdfUrl !== null,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(detail);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async updateClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'update_project_cla_group';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const claGroupId = (res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary).cla_group_id ?? '';
      const input = claGroupUpdateFrom(req.body, operation);

      await this.projectClaGroupCreateService.updateClaGroup(req, projectSfid, claGroupId, input);

      // The name and the description are never logged.
      logger.success(req, operation, startTime, { project_uid: req.params['projectUid'], cla_group_id: claGroupId });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  public async listClaGroupProjects(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'get_project_cla_group_projects';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const group = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;

      const projects = await this.projectClaGroupCreateService.getClaGroupProjects(req, projectUid, projectSfid, group);

      logger.success(req, operation, startTime, {
        project_uid: projectUid,
        cla_group_id: projects.claGroupId,
        editable: projects.editable,
        row_count: projects.rows.length,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.json(projects);
    } catch (error: unknown) {
      next(error);
    }
  }

  public async enrollClaGroupProject(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.setClaGroupProjectEnrolled(req, res, next, true);
  }

  public async unenrollClaGroupProject(req: Request, res: Response, next: NextFunction): Promise<void> {
    await this.setClaGroupProjectEnrolled(req, res, next, false);
  }

  public async updateClaGroupTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
    const operation = 'update_project_cla_group_template';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const contactEmail = typeof req.body?.contactEmail === 'string' ? req.body.contactEmail.trim() : '';
      if (!isValidEmail(contactEmail)) {
        throw ServiceValidationError.forField('contactEmail', 'Invalid contact email', { operation });
      }
      const group = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;

      await this.projectClaGroupCreateService.updateClaGroupTemplate(req, projectUid, projectSfid, group, contactEmail);

      // The contact email is never logged.
      logger.success(req, operation, startTime, { project_uid: projectUid, cla_group_id: group.cla_group_id });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  private async setClaGroupProjectEnrolled(req: Request, res: Response, next: NextFunction, enroll: boolean): Promise<void> {
    const operation = enroll ? 'enroll_project_in_cla_group' : 'unenroll_project_from_cla_group';
    const startTime = logger.startOperation(req, operation);

    try {
      const projectUid = req.params['projectUid'] as string;
      const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
      const targetProjectUid = uuidParamFrom(req.params['targetProjectUid'], 'targetProjectUid', operation);
      const group = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as EasyClaGroupSummary;

      await this.projectClaGroupCreateService.setClaGroupProjectEnrolled(req, projectUid, projectSfid, group, targetProjectUid, enroll);

      logger.success(req, operation, startTime, { project_uid: projectUid, cla_group_id: group.cla_group_id, target_project_uid: targetProjectUid });
      res.status(204).end();
    } catch (error: unknown) {
      next(error);
    }
  }

  private sendCsv(res: Response, csv: Buffer, fileName: string): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', contentDispositionAttachment(fileName));
    res.setHeader('Content-Length', csv.length);
    res.send(csv);
  }
}
