// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ACS_LF_STAFF_ROLE, PROJECT_CLA_ERROR_CODES, PROJECT_CLA_ERROR_MESSAGES } from '@lfx-one/shared/constants';
import type { ProjectClaAccess, ProjectClaEditPermissionKey, ProjectClaPermissions } from '@lfx-one/shared/interfaces';
import { buildProjectClaAcsPermissions, toProjectClaPermissions } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import type { UserServiceMePermissions } from '../types/cla.types';
import { MicroserviceError } from '../errors';
import { getUserServiceBaseUrl } from '../helpers/api-gateway.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { isImpersonating } from '../utils/auth-helper';
import { logger } from './logger.service';

const SERVICE = 'project_cla_access_service';

// The download routes check the role in middleware and again in the service; one ACS read serves both.
const lfStaffByRequest = new WeakMap<Request, Promise<boolean>>();

export class ProjectClaAccessService {
  public async getAccess(req: Request, projectUid: string, projectSfid: string): Promise<ProjectClaAccess> {
    const [permissions, isLfStaff] = await Promise.all([this.checkPermissions(req, projectSfid), this.isLfStaff(req)]);
    return { projectUid, permissions, isLfStaff };
  }

  public isLfStaff(req: Request): Promise<boolean> {
    let pending = lfStaffByRequest.get(req);
    if (!pending) {
      pending = this.readLfStaff(req);
      lfStaffByRequest.set(req, pending);
    }
    return pending;
  }

  /** View and create together, the pair `projectClaCreateState` reads for the page. */
  public async canCreateClaGroups(req: Request, projectSfid: string): Promise<boolean> {
    const permissions = await this.checkPermissions(req, projectSfid);
    return permissions.claGroupView === true && permissions.claGroupCreate === true;
  }

  public async canConnectGitlabGroups(req: Request, projectSfid: string): Promise<boolean> {
    return (await this.gitlabGroupPermissions(req, projectSfid)).create;
  }

  // An unreadable ACS answer rejects as unavailable rather than reading as a refusal, so the GitLab tab stays retryable.
  public async gitlabGroupPermissions(req: Request, projectSfid: string): Promise<{ view: boolean; create: boolean }> {
    const permissions = await this.checkPermissions(req, projectSfid);
    return { view: permissions.gitlabOrganizationsView === true, create: permissions.gitlabOrganizationsCreate === true };
  }

  public async gerritInstancePermissions(req: Request, projectSfid: string): Promise<{ view: boolean; remove: boolean }> {
    const permissions = await this.checkPermissions(req, projectSfid);
    return { view: permissions.gerritsView === true, remove: permissions.gerritRemove === true };
  }

  public async canViewSignatures(req: Request, projectSfid: string): Promise<boolean> {
    return (await this.checkPermissions(req, projectSfid)).projectSignaturesView === true;
  }

  public async canViewEvents(req: Request, projectSfid: string): Promise<boolean> {
    return (await this.checkPermissions(req, projectSfid)).foundationEventsView === true;
  }

  public async hasGitlabPermission(
    req: Request,
    projectSfid: string,
    key: 'gitlabRepositoriesUpdate' | 'gitlabOrganizationsConfigure' | 'gitlabOrganizationDelete'
  ): Promise<boolean> {
    return (await this.checkPermissions(req, projectSfid))[key] === true;
  }

  public async hasEditPermission(req: Request, projectSfid: string, key: ProjectClaEditPermissionKey): Promise<boolean> {
    return (await this.checkPermissions(req, projectSfid))[key] === true;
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
        redactResponseBody: true,
        method: 'POST',
        body: buildProjectClaAcsPermissions(projectSfid),
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
      return toProjectClaPermissions(payload, projectSfid);
    } catch (error: unknown) {
      throw new MicroserviceError('Failed to check project EasyCLA permissions', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        transportFailure: error instanceof MicroserviceError ? error.transportFailure : undefined,
      });
    }
  }

  private async readLfStaff(req: Request): Promise<boolean> {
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
    } catch (error: unknown) {
      logger.warning(req, operation, 'lf-staff role read failed closed', { reason: (error as Error)?.message ?? 'unknown' });
      return false;
    }
  }
}
