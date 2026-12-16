// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CLA_GROUP_ID_PATTERN,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_LENS_CLA_M4_ENABLED_DEFAULT,
  PROJECT_LENS_CLA_M4_ENABLED_FLAG,
} from '@lfx-one/shared/constants';
import type { ServerFlagUserContext } from '@lfx-one/shared/interfaces';
import { isSameClaGroup, isUuid } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import type { EasyClaGroupSummary } from '../types/cla.types';
import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_READ_METHODS, PROJECT_CLA_SFID_LOCALS_KEY } from '../constants';
import { ResourceNotFoundError, ServiceValidationError } from '../errors';
import { LaunchDarklyServerService } from '../services/launchdarkly-server.service';
import { ProjectClaService } from '../services/project-cla.service';
import { getEffectiveEmail, getEffectiveUsername } from '../utils/auth-helper';
import { blockDuringImpersonation } from './impersonation-readonly.middleware';

const projectClaService = new ProjectClaService();

/** Keyed by LFID username, with the verified email so a LaunchDarkly rule on `email` matches here as it does in the browser. */
function projectClaFlagContext(req: Request): ServerFlagUserContext | undefined {
  const key = getEffectiveUsername(req);
  if (!key) return undefined;
  const email = getEffectiveEmail(req);
  return email ? { key, email } : { key };
}

export async function requireProjectClaFlag(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const enabled = await LaunchDarklyServerService.getInstance().isFlagEnabled(
    req,
    PROJECT_LENS_CLA_M4_ENABLED_FLAG,
    PROJECT_LENS_CLA_M4_ENABLED_DEFAULT,
    projectClaFlagContext(req)
  );
  if (!enabled) {
    next(
      new ResourceNotFoundError('EasyCLA in the Project Lens', undefined, {
        operation: 'require_project_cla_flag',
        code: PROJECT_CLA_ERROR_CODES.lensDisabled,
      })
    );
    return;
  }
  next();
}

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
    const summaries = await projectClaService.listClaGroupSummaries(req, projectSfid);
    const summary = summaries.find((candidate) => isSameClaGroup(candidate.cla_group_id ?? '', claGroupId));
    if (!summary) {
      throw new ResourceNotFoundError('CLA Group in this project', claGroupId, {
        operation: 'require_project_cla_group',
        code: PROJECT_CLA_ERROR_CODES.claGroupNotInProject,
      });
    }

    res.locals[PROJECT_CLA_GROUP_LOCALS_KEY] = summary satisfies EasyClaGroupSummary;
    next();
  } catch (error) {
    next(error);
  }
}
