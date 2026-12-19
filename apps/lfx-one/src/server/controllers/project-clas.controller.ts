// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { GITHUB_REPOSITORY_ENFORCE_MAX, GITHUB_REPOSITORY_ID_PATTERN } from '@lfx-one/shared/constants';
import type {
  ProjectClaGroupDetail,
  ProjectClaGroupList,
  ProjectGerritInstanceList,
  ProjectGithubOrganizationConfig,
  ProjectGithubOrganizationCreate,
  ProjectGithubOrganizationList,
  ProjectGithubRepositoriesEnforce,
  ProjectGitlabGroupCreate,
  ProjectGitlabGroupList,
} from '@lfx-one/shared/interfaces';
import { gitlabGroupPathFromUrl, isUuid, isValidGithubOrgName } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import type { EasyClaGroupSummary } from '../types/cla.types';
import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_SFID_LOCALS_KEY } from '../constants';
import { ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import { ProjectClaAccessService } from '../services/project-cla-access.service';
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

function toSnakeConfig(config: ProjectGithubOrganizationConfig): { auto_enabled: boolean; branch_protection_enabled: boolean } {
  return { auto_enabled: config.autoEnabled, branch_protection_enabled: config.branchProtectionEnabled };
}

export class ProjectClasController {
  private readonly projectClaService = new ProjectClaService();
  private readonly projectClaAccessService = new ProjectClaAccessService();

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
}
