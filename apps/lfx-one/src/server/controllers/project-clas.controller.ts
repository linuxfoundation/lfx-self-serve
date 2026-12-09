// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type { ProjectClaGroup, ProjectClaGroupList } from '@lfx-one/shared/interfaces';
import type { NextFunction, Request, Response } from 'express';

import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_SFID_LOCALS_KEY } from '../middleware/require-project-cla-scope.middleware';
import { logger } from '../services/logger.service';
import { ProjectClaService } from '../services/project-cla.service';

/** Project Lens EasyCLA (#6709). Routes run behind `requireProjectClaScope`, which has resolved the Salesforce id. */
export class ProjectClasController {
  private readonly projectClaService = new ProjectClaService();

  // GET /api/projects/:projectUid/easycla/cla-groups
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

  // GET /api/projects/:projectUid/easycla/cla-groups/:claGroupId — the group was loaded by `requireProjectClaGroup`.
  public getClaGroup(req: Request, res: Response): void {
    const group = res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] as ProjectClaGroup;
    res.setHeader('Cache-Control', 'no-store');
    res.json(group);
  }
}
