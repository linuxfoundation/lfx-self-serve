// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  CLA_GROUP_ID_PATTERN,
  PROJECT_CLA_ACTIVITY_ERRORS,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_WIZARD_ERRORS,
  PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH,
  PROJECT_ICLA_INVALIDATION_REASON_MIN_LENGTH,
  PROJECT_LENS_CLA_M4_ENABLED_DEFAULT,
  PROJECT_LENS_CLA_M4_ENABLED_FLAG,
} from '@lfx-one/shared/constants';
import type { ProjectIclaInvalidate, ServerFlagUserContext } from '@lfx-one/shared/interfaces';
import { iclaInvalidationReasonFrom, isUuid } from '@lfx-one/shared/utils';
import type { NextFunction, Request, Response } from 'express';

import type { EasyClaGroupSummary } from '../types/cla.types';
import { PROJECT_CLA_GROUP_LOCALS_KEY, PROJECT_CLA_READ_METHODS, PROJECT_CLA_SFID_LOCALS_KEY, PROJECT_ICLA_INVALIDATION_REASON_LOCALS_KEY } from '../constants';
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

async function guardProjectClaGroup(req: Request, res: Response, next: NextFunction, freshOnly: boolean): Promise<void> {
  try {
    const claGroupId = req.params['claGroupId'];
    if (typeof claGroupId !== 'string' || !CLA_GROUP_ID_PATTERN.test(claGroupId)) {
      throw ServiceValidationError.forField('claGroupId', 'Invalid CLA Group id format', { operation: 'require_project_cla_group' });
    }

    const projectSfid = res.locals[PROJECT_CLA_SFID_LOCALS_KEY] as string;
    // The cached reads first. A CLA Group created a moment ago is only in fresh ones, so a miss is read again.
    const summary = freshOnly
      ? await projectClaService.findClaGroupSummary(req, projectSfid, claGroupId, true)
      : ((await projectClaService.findClaGroupSummary(req, projectSfid, claGroupId)) ??
        (await projectClaService.findClaGroupSummary(req, projectSfid, claGroupId, true)));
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

export function requireProjectClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
  return guardProjectClaGroup(req, res, next, false);
}

/** For the CLA Group page and the edit actions that read its projects or template (#6717): one fresh read, so a change made a moment ago is there. */
export function requireFreshProjectClaGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
  return guardProjectClaGroup(req, res, next, true);
}

/** Runs ahead of `requireProjectClaGroup`, so a caller without the `lf-staff` role never reaches EasyCLA. */
export async function requireProjectClaLfStaff(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    await projectClaService.requireLfStaff(req, 'require_project_cla_lf_staff');
    next();
  } catch (error) {
    next(error);
  }
}

export async function requireProjectClaActivityLfStaff(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    await projectClaService.requireLfStaff(req, 'require_project_cla_activity_lf_staff', PROJECT_CLA_ACTIVITY_ERRORS.staffOnly);
    next();
  } catch (error) {
    next(error);
  }
}

/** Creating a CLA Group is for LF staff only; the routes also need ACS's create permission, checked in the service. */
export async function requireProjectClaGroupCreateLfStaff(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    await projectClaService.requireLfStaff(req, 'require_project_cla_group_create_lf_staff', PROJECT_CLA_WIZARD_ERRORS.staffOnly);
    next();
  } catch (error) {
    next(error);
  }
}

/** Runs ahead of `requireProjectClaGroup`, so an invalid reason is refused before EasyCLA is called. */
export function requireIclaInvalidationReason(req: Request, res: Response, next: NextFunction): void {
  const reason = iclaInvalidationReasonFrom((req.body as Partial<ProjectIclaInvalidate> | undefined)?.reason);
  if (reason === null) {
    next(
      ServiceValidationError.forField(
        'reason',
        `reason must be ${PROJECT_ICLA_INVALIDATION_REASON_MIN_LENGTH} to ${PROJECT_ICLA_INVALIDATION_REASON_MAX_LENGTH} characters`,
        { operation: 'require_icla_invalidation_reason' }
      )
    );
    return;
  }
  res.locals[PROJECT_ICLA_INVALIDATION_REASON_LOCALS_KEY] = reason;
  next();
}
