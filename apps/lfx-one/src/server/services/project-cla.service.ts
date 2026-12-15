// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_ERROR_MESSAGES, SALESFORCE_ID_PATTERN } from '@lfx-one/shared/constants';
import type { ProjectClaGroup, ProjectClaGroupDetail, ProjectClaGroupProject } from '@lfx-one/shared/interfaces';
import type { Request } from 'express';

import type { EasyClaGroupProject, EasyClaGroupSummary, EasyClaGroupSummaryList, EasyClaTemplate } from '../types/cla.types';
import { PROJECT_CLA_RELAYED_REJECTION_STATUSES } from '../constants';
import { MicroserviceError, ResourceNotFoundError } from '../errors';
import { claServiceBaseUrl } from '../helpers/cla-service-url.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { isImpersonating } from '../utils/auth-helper';
import { producerMessageFrom } from './cla.service';
import { logger } from './logger.service';
import { ProjectClaAccessService } from './project-cla-access.service';
import { ProjectService } from './project.service';

const SERVICE = 'project_cla_service';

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
  if (PROJECT_CLA_RELAYED_REJECTION_STATUSES.has(error.statusCode)) {
    return mapped(error.statusCode, PROJECT_CLA_ERROR_CODES.rejected, producerMessageFrom(error.errorBody) ?? undefined);
  }
  if (error.statusCode >= 500) {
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
    customTemplate: !group.template_id,
    repositoriesCount: group.repositories_count ?? 0,
    totalSignatures: group.total_signatures ?? 0,
    setupCompletionPct: group.setup_completion_pct ?? 0,
    projects: (group.project_list ?? []).map(toProjectClaGroupProject),
  };
}

/** Only an https address leaves the server, so the lens never binds another scheme into a link. */
function templatePdfUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWellFormedClaGroupList(upstream: unknown): upstream is EasyClaGroupSummaryList | null {
  if (upstream === null) return true;
  if (!isRecord(upstream) || !Array.isArray(upstream['list'])) return false;

  return upstream['list'].every((group: unknown) => {
    if (!isRecord(group)) return false;
    if (typeof group['cla_group_id'] !== 'string' || group['cla_group_id'] === '') return false;
    const projects = group['project_list'];
    return projects === undefined || projects === null || (Array.isArray(projects) && projects.every(isRecord));
  });
}

export class ProjectClaService {
  private readonly projectService = new ProjectService();
  private readonly projectClaAccessService = new ProjectClaAccessService();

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

  public async listClaGroups(req: Request, projectSfid: string): Promise<ProjectClaGroup[]> {
    return (await this.listClaGroupSummaries(req, projectSfid)).map(toProjectClaGroup);
  }

  /** Template PDF addresses go to LF staff only: EasyCLA stores the files as public objects, so the address is the access. */
  public async getClaGroupDetail(req: Request, summary: EasyClaGroupSummary): Promise<ProjectClaGroupDetail> {
    const group = toProjectClaGroup(summary);
    const [templateName, isLfStaff] = await Promise.all([this.getTemplateName(req, group.templateId), this.projectClaAccessService.isLfStaff(req)]);
    return {
      ...group,
      templateName,
      iclaPdfUrl: isLfStaff ? templatePdfUrl(summary.icla_pdf_url) : null,
      cclaPdfUrl: isLfStaff ? templatePdfUrl(summary.ccla_pdf_url) : null,
    };
  }

  public async listClaGroupSummaries(req: Request, projectSfid: string): Promise<EasyClaGroupSummary[]> {
    const operation = 'list_project_cla_groups';
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/foundation/${encodeURIComponent(projectSfid)}/cla-groups`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch project CLA groups',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
    } catch (error) {
      throw toProjectClaError(error, operation);
    }

    if (!isWellFormedClaGroupList(upstream)) {
      throw new MicroserviceError('Failed to fetch project CLA groups: malformed response from upstream', 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
      });
    }

    return upstream?.list ?? [];
  }

  /** A failed lookup leaves the name empty: the page still shows the group, and the name is not worth an error. */
  private async getTemplateName(req: Request, templateId: string): Promise<string> {
    if (!templateId) return '';
    const operation = 'get_project_cla_template_name';
    try {
      const templates = await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/template`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch CLA templates',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
      const match = Array.isArray(templates)
        ? templates.find((template): template is EasyClaTemplate => isRecord(template) && template['ID'] === templateId)
        : undefined;
      return typeof match?.Name === 'string' ? match.Name : '';
    } catch (error: unknown) {
      logger.warning(req, operation, 'CLA template name lookup failed', { template_id: templateId, reason: (error as Error)?.message ?? 'unknown' });
      return '';
    }
  }
}
