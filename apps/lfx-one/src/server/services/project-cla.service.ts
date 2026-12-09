// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Project Lens EasyCLA (#6709). Every EasyCLA call the Project Lens makes goes through this service: it converts
// the v2 project id to the Salesforce project id EasyCLA keys on, calls `/v4` as the signed-in user, and turns
// EasyCLA's and the gateway's refusals into the codes the M4 screens branch on.
//
// Access is EasyCLA's alone. It decides from the caller's v1 (ACS) roles on the project, exactly as it does for
// PCC; nothing here consults Self Serve's own project roles.

import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_ERROR_MESSAGES, SALESFORCE_ID_PATTERN } from '@lfx-one/shared/constants';
import type { ProjectClaGroup, ProjectClaGroupProject } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import type { EasyClaGroupProject, EasyClaGroupSummary, EasyClaGroupSummaryList } from '../types/cla.types';
import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { claServiceBaseUrl } from '../helpers/cla-service-url.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { isImpersonating } from '../utils/auth-helper';
import { producerMessageFrom } from './cla.service';
import { logger } from './logger.service';
import { ProjectService } from './project.service';

const SERVICE = 'project_cla_service';

/** Statuses whose upstream message is about the request itself, and so is worth showing as-is. */
const RELAYED_REJECTION_STATUSES = new Set([400, 409, 422]);

/**
 * Maps an EasyCLA or gateway failure onto the Project Lens error codes.
 *
 * Only a `MicroserviceError` is mapped; anything else is a fault of this server and passes through unchanged. The
 * upstream body is dropped from every mapped error except a rejection, because the gateway's 403 names the user and
 * the error handler logs whatever body an error still carries.
 */
export function toProjectClaError(error: unknown, operation: string): unknown {
  if (!(error instanceof MicroserviceError)) return error;

  const mapped = (statusCode: number, code: string, clientMessage: string | undefined): MicroserviceError =>
    new MicroserviceError(error.message, statusCode, code, { operation, service: SERVICE, clientMessage, transportFailure: error.transportFailure });

  if (error.statusCode === 401 || error.statusCode === 403) {
    return mapped(403, PROJECT_CLA_ERROR_CODES.forbidden, PROJECT_CLA_ERROR_MESSAGES.forbidden);
  }
  if (error.statusCode === 404) {
    return mapped(404, PROJECT_CLA_ERROR_CODES.notFound, PROJECT_CLA_ERROR_MESSAGES.notFound);
  }
  if (RELAYED_REJECTION_STATUSES.has(error.statusCode)) {
    return mapped(error.statusCode, PROJECT_CLA_ERROR_CODES.rejected, producerMessageFrom(error.errorBody) ?? undefined);
  }
  if (error.statusCode >= 500) {
    // Keeps a gateway timeout distinct from every other upstream failure, as `gatewayFetch` reports it.
    return mapped(error.statusCode === 504 ? 504 : 502, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_ERROR_MESSAGES.unavailable);
  }
  return mapped(error.statusCode, error.code, undefined);
}

function toProjectClaGroupProject(project: EasyClaGroupProject): ProjectClaGroupProject {
  return {
    projectSfid: project.project_sfid ?? '',
    projectName: project.project_name ?? '',
    repositoriesCount: project.repositories_count ?? 0,
  };
}

/** Drops the template PDF addresses: downloads are LF staff only in the lens, and the task that adds them owns that check. */
export function toProjectClaGroup(group: EasyClaGroupSummary): ProjectClaGroup {
  return {
    claGroupId: group.cla_group_id ?? '',
    claGroupName: group.cla_group_name ?? '',
    claGroupDescription: group.cla_group_description ?? '',
    foundationLevelCla: group.foundationLevelCLA ?? false,
    foundationSfid: group.foundation_sfid ?? '',
    foundationName: group.foundation_name ?? '',
    iclaEnabled: group.icla_enabled ?? false,
    cclaEnabled: group.ccla_enabled ?? false,
    cclaRequiresIcla: group.ccla_requires_icla ?? false,
    templateId: group.template_id ?? '',
    repositoriesCount: group.repositories_count ?? 0,
    totalSignatures: group.total_signatures ?? 0,
    setupCompletionPct: group.setup_completion_pct ?? 0,
    projects: (group.project_list ?? []).map(toProjectClaGroupProject),
  };
}

export class ProjectClaService {
  private readonly projectService = new ProjectService();

  /**
   * The Salesforce project id for a v2 project uid, or a 404 the lens shows as "EasyCLA is not available".
   *
   * `getProjectSfidByUid` answers `null` both for an unmapped project and for a failed lookup, so a lookup outage
   * also reads as "not available". An answer that is not a Salesforce id is treated the same way rather than sent
   * to EasyCLA as a path segment.
   */
  public async resolveProjectSfid(req: Request, projectUid: string): Promise<string> {
    const sfid = await this.projectService.getProjectSfidByUid(req, projectUid);
    if (!sfid || !SALESFORCE_ID_PATTERN.test(sfid)) {
      logger.warning(req, 'resolve_project_cla_sfid', 'Project has no usable Salesforce id for EasyCLA', {
        project_uid: projectUid,
        has_sfid: Boolean(sfid),
      });
      throw new ResourceNotFoundError('EasyCLA project', projectUid, {
        operation: 'resolve_project_cla_sfid',
        service: SERVICE,
        code: PROJECT_CLA_ERROR_CODES.projectUnavailable,
      });
    }
    return sfid;
  }

  /** The CLA Groups EasyCLA reports for this Salesforce project, as the signed-in user sees them. */
  public async listClaGroups(req: Request, projectSfid: string): Promise<ProjectClaGroup[]> {
    const operation = 'list_project_cla_groups';
    let upstream: EasyClaGroupSummaryList | null;
    try {
      upstream = await gatewayFetch<EasyClaGroupSummaryList>(req, `${claServiceBaseUrl(SERVICE)}/v4/foundation/${encodeURIComponent(projectSfid)}/cla-groups`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project CLA groups',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        // Reads run as the impersonated user, so a support engineer sees what that user sees (Company Lens rule).
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
    } catch (error) {
      throw toProjectClaError(error, operation);
    }

    if (upstream !== null && (typeof upstream !== 'object' || (upstream.list !== undefined && !Array.isArray(upstream.list)))) {
      throw new MicroserviceError('Failed to fetch project CLA groups: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    return (upstream?.list ?? []).filter((group) => typeof group?.cla_group_id === 'string' && group.cla_group_id !== '').map(toProjectClaGroup);
  }
}
