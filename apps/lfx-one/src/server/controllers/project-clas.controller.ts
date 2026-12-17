// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectClaGroupDetail, ProjectClaGroupList, ProjectGithubOrganizationCreate, ProjectGithubOrganizationList } from '@lfx-one/shared/interfaces';
import { isValidGithubOrgName } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import type { EasyClaGroupSummary } from '../types/cla.types';
import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_SFID_LOCALS_KEY } from '../constants';
import { ServiceValidationError } from '../errors';
import { logger } from '../services/logger.service';
import { ProjectClaAccessService } from '../services/project-cla-access.service';
import { ProjectClaService } from '../services/project-cla.service';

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
