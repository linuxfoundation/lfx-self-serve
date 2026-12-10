// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACS_LF_STAFF_ROLE, PROJECT_CLA_ERROR_CODES, PROJECT_CLA_ERROR_MESSAGES } from '@lfx-one/shared/constants';
import type { ProjectClaAccess, ProjectClaPermissions } from '@lfx-one/shared/interfaces';
import { buildProjectClaAcsPermissions, toProjectClaPermissions } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import type { UserServiceMePermissions } from '../types/cla.types';
import { MicroserviceError } from '../errors';
import { getUserServiceBaseUrl } from '../helpers/api-gateway.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { isImpersonating } from '../utils/auth-helper';
import { logger } from './logger.service';

const SERVICE = 'project_cla_access_service';

/**
 * What the caller may do in EasyCLA for a project, asked of ACS the way PCC asks: its EasyCLA permission checks on the
 * project's Salesforce id, and the `lf-staff` role. The answers only show or hide actions; EasyCLA still authorizes every
 * call. While impersonating, both answers must be the target's, so they are read with the target's token.
 */
export class ProjectClaAccessService {
  public async getAccess(req: Request, projectUid: string, projectSfid: string): Promise<ProjectClaAccess> {
    const [permissions, isLfStaff] = await Promise.all([this.checkPermissions(req, projectSfid), this.isLfStaff(req)]);
    return { projectUid, permissions, isLfStaff };
  }

  private async checkPermissions(req: Request, projectSfid: string): Promise<ProjectClaPermissions> {
    const operation = 'check_project_cla_permissions';
    try {
      if (isImpersonating(req) && !req.bearerToken) {
        throw new Error('No target token while impersonating');
      }
      const payload = await gatewayFetch<unknown>(req, `${getUserServiceBaseUrl(operation, SERVICE)}/me/permissions/checks`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to check project EasyCLA permissions',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        method: 'POST',
        body: buildProjectClaAcsPermissions(projectSfid),
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
      return toProjectClaPermissions(payload, projectSfid);
    } catch (error) {
      // "Could not check" must not read as "no access", so the page can offer a retry.
      throw new MicroserviceError('Failed to check project EasyCLA permissions', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        transportFailure: error instanceof MicroserviceError ? error.transportFailure : undefined,
      });
    }
  }

  private async isLfStaff(req: Request): Promise<boolean> {
    const operation = 'check_project_cla_lf_staff';
    try {
      if (isImpersonating(req) && !req.bearerToken) {
        throw new Error('No target token while impersonating');
      }
      const payload = await gatewayFetch<UserServiceMePermissions>(
        req,
        `${getUserServiceBaseUrl(operation, SERVICE)}/me/permissions?role=${encodeURIComponent(ACS_LF_STAFF_ROLE)}`,
        {
          operation,
          service: SERVICE,
          errorMessage: 'Failed to read the lf-staff role',
          errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
          redactResponseBody: true,
          bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
        }
      );
      return Array.isArray(payload?.Permissions) && payload.Permissions.length > 0;
    } catch (error) {
      logger.warning(req, operation, 'lf-staff role read failed closed', { reason: error instanceof Error ? error.message : 'unknown' });
      return false;
    }
  }
}
