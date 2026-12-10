// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CLA_GROUP_ID_PATTERN, PROJECT_CLA_ERROR_CODES } from '@lfx-one/shared/constants';
import type { ProjectClaGroup } from '@lfx-one/shared/interfaces';
import { isSameClaGroup, isUuid } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_READ_METHODS, PROJECT_CLA_SFID_LOCALS_KEY } from '../constants';
import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { ProjectClaService } from '../services/project-cla.service';
import { blockDuringImpersonation } from './impersonation-readonly.middleware';

const projectClaService = new ProjectClaService();

export function blockProjectClaWritesDuringImpersonation(req: Request, res: Response, next: NextFunction): void {
  if (PROJECT_CLA_READ_METHODS.has(req.method)) {
    next();
    return;
  }
  blockDuringImpersonation(req, res, next);
}

export async function requireProjectClaScope(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const projectUid = req.params['projectUid'];
    if (typeof projectUid !== 'string' || !isUuid(projectUid)) {
      throw ServiceValidationError.forField('projectUid', 'Invalid project id format', { operation: 'require_project_cla_scope' });
    }
    res.locals[PROJECT_CLA_SFID_LOCALS_KEY] = await projectClaService.resolveProjectSfid(req, projectUid);
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireProjectClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const claGroupId = req.params['claGroupId'];
    if (typeof claGroupId !== 'string' || !CLA_GROUP_ID_PATTERN.test(claGroupId)) {
      throw ServiceValidationError.forField('claGroupId', 'Invalid CLA Group id format', { operation: 'require_project_cla_group' });
    }

    const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
    const groups = await projectClaService.listClaGroups(req, projectSfid);
    const group = groups.find((candidate) => isSameClaGroup(candidate.claGroupId, claGroupId));
    if (!group) {
      throw new ResourceNotFoundError('CLA Group in this project', claGroupId, {
        operation: 'require_project_cla_group',
        code: PROJECT_CLA_ERROR_CODES.claGroupNotInProject,
      });
    }

    res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] = group satisfies ProjectClaGroup;
    next();
  } catch (error) {
    next(error);
  }
}
