// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PROJECT_CLA_ERROR_CODES } from '@lfx-one/shared/constants';
import type { ProjectClaGroup } from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { ProjectClaService } from '../services/project-cla.service';
import { blockDuringImpersonation } from './impersonation-readonly.middleware';

export const PROJECT_CLA_SFID_LOCALS_KEY = 'projectClaSfid';
export const PROJECT_CLA_GROUP_LOCALS_KEY = 'projectClaGroup';

const READ_METHODS = new Set(['GET', 'HEAD']);

const projectClaService = new ProjectClaService();

/**
 * Refuses every change through the Project Lens EasyCLA routes while impersonating, ahead of the project lookup.
 *
 * EasyCLA records the acting user on what it changes, so an impersonated change would be attributed to the person
 * being impersonated. Applied to the whole router rather than per route, so a write added later is covered without
 * anyone remembering to add it. Ordered first so an impersonated caller is refused for impersonating, not for a
 * lookup failure.
 */
export function blockProjectClaWritesDuringImpersonation(req: Request, res: Response, next: NextFunction): void {
  if (READ_METHODS.has(req.method)) {
    next();
    return;
  }
  blockDuringImpersonation(req, res, next);
}

/**
 * Resolves `:projectUid` to the Salesforce project id EasyCLA keys on and keeps it on `res.locals`.
 *
 * Grants nothing: EasyCLA decides access from the caller's v1 roles on each call, and Self Serve's own project roles
 * give no EasyCLA rights in M4.
 */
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

/**
 * Admits a `:claGroupId` only when it is one of the project's CLA Groups, and keeps that group on `res.locals`.
 *
 * A route keyed by a project and a CLA Group must not reach a CLA Group of another project by its id. EasyCLA still
 * authorizes every call; this keeps the lens scoped by project on top of that. Runs after `requireProjectClaScope`.
 */
export async function requireProjectClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const claGroupId = req.params['claGroupId'];
    if (typeof claGroupId !== 'string' || !isUuid(claGroupId)) {
      throw ServiceValidationError.forField('claGroupId', 'Invalid CLA Group id format', { operation: 'require_project_cla_group' });
    }

    const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
    const groups = await projectClaService.listClaGroups(req, projectSfid);
    const group = groups.find((candidate) => candidate.claGroupId.toLowerCase() === claGroupId.toLowerCase());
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
