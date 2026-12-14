// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectClaGroup, ProjectClaGroupList } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_SFID_LOCALS_KEY } from '../constants';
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

  public getClaGroup(req: Request, res: Response): void {
    const startTime = logger.startOperation(req, 'get_project_cla_group');
    const group = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as ProjectClaGroup;

    logger.success(req, 'get_project_cla_group', startTime, { project_uid: req.params['projectUid'], cla_group_id: group.claGroupId });
    res.setHeader('Cache-Control', 'no-store');
    res.json(group);
  }
}
