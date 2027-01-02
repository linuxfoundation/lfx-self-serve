// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  LF_FOUNDATION_ROOT_SLUG,
  PROJECT_CLA_EDIT_COPY,
  PROJECT_CLA_ERROR_CODES,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_LEGAL_ENTITY_TYPES,
  PROJECT_CLA_LEGAL_PARENT_MAX_HOPS,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_TEMPLATE_COPY,
  PROJECT_CLA_TEMPLATE_VARIABLES,
  PROJECT_CLA_WIZARD_ERRORS,
  ROOT_PROJECT_SLUG,
  SALESFORCE_ID_PATTERN,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type {
  Project,
  ProjectClaEditPermissionKey,
  ProjectClaGroupCreate,
  ProjectClaGroupCreated,
  ProjectClaGroupProjectRow,
  ProjectClaGroupProjects,
  ProjectClaGroupUpdate,
  ProjectClaNameCheck,
  ProjectClaPreviewRequest,
  ProjectClaTemplateType,
  ProjectClaWizardContext,
  ProjectClaWizardEntity,
  ProjectClaWizardProjectRow,
  ProjectClaWizardRowState,
  ProjectClaWizardTemplate,
  QueryServiceResponse,
} from '@lfx-one/shared/interfaces';
import { claLegalEntityOf, claWizardBlockReason, claWizardFilingParent, claWizardSelectionError, isHttpsUrl } from '@lfx-one/shared/utils';
import type { Request } from 'express';

import type {
  EasyClaGroupCreateInput,
  EasyClaGroupProjects,
  EasyClaGroupSummary,
  EasyClaGroupValidation,
  EasyClaTemplate,
  EasyClaTemplateMetaField,
  EasyClaTemplatePdfs,
} from '../types/cla.types';
import { MicroserviceError, ServiceValidationError } from '../errors';
import { claServiceBaseUrl } from '../helpers/cla-service-url.helper';
import { gatewayFetch } from '../helpers/gateway-fetch.helper';
import { gatewayFetchBinary } from '../helpers/gateway-fetch-binary.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { resolveRootProjectUid } from '../helpers/root-project.helper';
import { resolveV1MappingBatch } from '../helpers/v1-mapping-batch.helper';
import { isImpersonating } from '../utils/auth-helper';
import { producerMessageFrom } from './cla.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { NatsService } from './nats.service';
import { ProjectClaAccessService } from './project-cla-access.service';
import { ProjectClaService, toProjectClaError } from './project-cla.service';
import { ProjectService } from './project.service';

const SERVICE = 'project_cla_group_create_service';

const TEMPLATE_VARIABLES: ReadonlySet<string> = new Set(Object.values(PROJECT_CLA_TEMPLATE_VARIABLES));

function refusal(operation: string, statusCode: number, code: string, clientMessage: string, message: string): MicroserviceError {
  return new MicroserviceError(message, statusCode, code, { operation, service: SERVICE, clientMessage });
}

function unavailable(operation: string, message: string): MicroserviceError {
  return refusal(operation, 502, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_ERROR_MESSAGES.unavailable, message);
}

/** A template the wizard can offer: it has an id and a name, and asks only for the three values the wizard has. */
function isOfferedTemplate(template: unknown): template is EasyClaTemplate {
  if (typeof template !== 'object' || template === null) return false;
  const { ID, Name, metaFields } = template as EasyClaTemplate;
  if (typeof ID !== 'string' || ID === '' || typeof Name !== 'string' || Name === '') return false;
  return metaFields === undefined || (Array.isArray(metaFields) && metaFields.every((field) => TEMPLATE_VARIABLES.has(field?.templateVariable ?? '')));
}

function toWizardTemplate(template: EasyClaTemplate): ProjectClaWizardTemplate {
  return { id: template.ID ?? '', name: template.Name ?? '', description: template.description ?? '' };
}

/** EasyCLA matches a field on its name and its variable, so the template's own fields are sent back, filled. */
function filledTemplateFields(template: EasyClaTemplate, values: Readonly<Record<string, string>>): EasyClaTemplateMetaField[] {
  return (template.metaFields ?? []).map((field) => ({
    name: field.name ?? '',
    description: field.description ?? '',
    templateVariable: field.templateVariable ?? '',
    value: values[field.templateVariable ?? ''] ?? '',
  }));
}

/** EasyCLA can answer "created" although a document was not generated; its address is then missing. */
export function missingClaDocuments(created: EasyClaGroupSummary, input: Pick<ProjectClaGroupCreate, 'iclaEnabled' | 'cclaEnabled'>): ProjectClaTemplateType[] {
  const missing: ProjectClaTemplateType[] = [];
  if (input.cclaEnabled && !isHttpsUrl(created.ccla_pdf_url)) missing.push('ccla');
  if (input.iclaEnabled && !isHttpsUrl(created.icla_pdf_url)) missing.push('icla');
  return missing;
}

/**
 * EasyCLA's refusal text can print project ids and the project tree, so it is never relayed: the two
 * refusals a user can act on get their own code, and every other one the generic create message.
 */
export function toClaGroupCreateError(error: unknown, operation: string): unknown {
  const mapped = toProjectClaError(error, operation);
  if (!(mapped instanceof MicroserviceError) || !(error instanceof MicroserviceError)) return mapped;

  if (mapped.code === PROJECT_CLA_ERROR_CODES.rejected) {
    const message = (producerMessageFrom(error.errorBody) ?? '').toLowerCase();
    if (/cla_group with name [\s\S]* already exists/.test(message)) {
      return refusal(operation, 409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken, PROJECT_CLA_WIZARD_ERRORS.nameTaken, mapped.message);
    }
    if (message.includes('already enrolled') || message.includes('association already exist')) {
      return refusal(operation, 409, PROJECT_CLA_ERROR_CODES.claGroupProjectTaken, PROJECT_CLA_WIZARD_ERRORS.projectTaken, mapped.message);
    }
    if (message.includes('newly created cla group')) {
      // EasyCLA created the CLA Group and then could not read it back.
      return refusal(operation, 502, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed, mapped.message);
    }
    return refusal(operation, mapped.statusCode, mapped.code, PROJECT_CLA_WIZARD_ERRORS.createFailed, mapped.message);
  }
  if (mapped.code === PROJECT_CLA_ERROR_CODES.unavailable) {
    // EasyCLA may have created the CLA Group before the answer was lost.
    return new MicroserviceError(mapped.message, mapped.statusCode, mapped.code, {
      operation,
      service: SERVICE,
      clientMessage: PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed,
      transportFailure: mapped.transportFailure,
    });
  }
  return mapped;
}

/** EasyCLA's refusal of an edit: a name another CLA Group has, the last project, or the action's own message. Its text is never relayed. */
export function toClaGroupEditError(error: unknown, operation: string, clientMessage: string): unknown {
  const mapped = toProjectClaError(error, operation);
  if (!(mapped instanceof MicroserviceError) || !(error instanceof MicroserviceError) || mapped.code !== PROJECT_CLA_ERROR_CODES.rejected) return mapped;

  const message = (producerMessageFrom(error.errorBody) ?? '').toLowerCase();
  if (operation === 'update_project_cla_group' && (mapped.statusCode === 409 || message.includes('already exist') || message.includes('conflict'))) {
    return refusal(operation, 409, PROJECT_CLA_ERROR_CODES.claGroupNameTaken, PROJECT_CLA_EDIT_COPY.nameTaken, mapped.message);
  }
  if (message.includes('at least one project')) {
    return refusal(operation, 409, PROJECT_CLA_ERROR_CODES.rejected, PROJECT_CLA_EDIT_COPY.lastProject, mapped.message);
  }
  return refusal(operation, mapped.statusCode, mapped.code, clientMessage, mapped.message);
}

/** The server side of the Create CLA Group wizard (#6716) and of the edit actions of a CLA Group (#6717) in the Project Lens. */
export class ProjectClaGroupCreateService {
  private readonly projectService = new ProjectService();
  private readonly projectClaService = new ProjectClaService();
  private readonly projectClaAccessService = new ProjectClaAccessService();
  private readonly microserviceProxy = new MicroserviceProxyService();
  private readonly natsService = new NatsService();

  public async getWizardContext(req: Request, projectUid: string, projectSfid: string): Promise<ProjectClaWizardContext> {
    const operation = 'get_project_cla_group_wizard';
    const project = await this.loadProject(req, projectUid, projectSfid, operation);
    const [{ entity, templates }, { topLevel, rows }] = await Promise.all([
      this.loadDocumentInputs(req, project, operation),
      this.loadRows(req, project, projectSfid, operation),
    ]);

    return {
      projectUid,
      projectName: project.name,
      topLevel,
      entity,
      templates: templates.map(toWizardTemplate),
      rows,
      blocked: claWizardBlockReason(rows),
    };
  }

  /** `name` is already trimmed and passes the lens's own rules. EasyCLA answers whether another CLA Group uses it. */
  public async checkName(req: Request, projectSfid: string, name: string): Promise<ProjectClaNameCheck> {
    const operation = 'check_project_cla_group_name';
    await this.requireCreate(req, projectSfid, operation);

    let upstream: EasyClaGroupValidation | null;
    try {
      upstream = await gatewayFetch<EasyClaGroupValidation>(req, `${claServiceBaseUrl(SERVICE)}/v4/cla-group/validate`, {
        operation,
        service: SERVICE,
        method: 'POST',
        body: { cla_group_name: name },
        errorMessage: 'Failed to check the CLA Group name',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
    } catch (error: unknown) {
      const mapped = toProjectClaError(error, operation);
      // EasyCLA refuses a name its own pattern does not accept. Its text is not relayed.
      if (mapped instanceof MicroserviceError && mapped.code === PROJECT_CLA_ERROR_CODES.rejected) {
        throw ServiceValidationError.forField('name', 'Invalid CLA Group name', { operation });
      }
      throw mapped;
    }

    if (typeof upstream?.valid !== 'boolean') {
      throw unavailable(operation, 'Failed to check the CLA Group name: malformed response from upstream');
    }
    if (upstream.valid) return { status: 'available', message: null };
    const message = upstream.validation_errors?.[0];
    if (typeof message === 'string' && /already exist/i.test(message)) return { status: 'taken', message: message.trim() };
    // EasyCLA also answers "not valid" when its own lookup failed. That is an outage, and its text is not for the user.
    throw unavailable(operation, 'Failed to check the CLA Group name: EasyCLA could not look the name up');
  }

  /** The project name and the entity name are resolved here; a request never supplies them. */
  public async getTemplatePreview(
    req: Request,
    projectUid: string,
    projectSfid: string,
    claType: ProjectClaTemplateType,
    request: ProjectClaPreviewRequest
  ): Promise<Buffer> {
    const operation = 'get_project_cla_group_template_preview';
    const project = await this.loadProject(req, projectUid, projectSfid, operation);
    const { entity, templates } = await this.loadDocumentInputs(req, project, operation);
    const fields = this.templateFields(operation, project, entity, templates, request.templateId, request.contactEmail);

    let pdf: Buffer;
    try {
      pdf = await gatewayFetchBinary(req, `${claServiceBaseUrl(SERVICE)}/v4/template/preview?template_for=${claType}`, {
        operation,
        service: SERVICE,
        method: 'POST',
        body: { TemplateID: request.templateId, MetaFields: fields },
        errorMessage: 'Failed to preview the CLA template',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
      });
    } catch (error: unknown) {
      const mapped = toProjectClaError(error, operation);
      // The template and its values were checked above, so EasyCLA's 400 here is a document that could not be generated.
      if (mapped instanceof MicroserviceError && mapped.code === PROJECT_CLA_ERROR_CODES.rejected) {
        throw refusal(operation, 502, PROJECT_CLA_ERROR_CODES.unavailable, PROJECT_CLA_WIZARD_ERRORS.previewFailed, mapped.message);
      }
      throw mapped;
    }

    if (pdf.subarray(0, 4).toString('latin1') !== '%PDF') {
      throw unavailable(operation, 'Failed to preview the CLA template: the upstream answer is not a PDF');
    }
    return pdf;
  }

  public async createClaGroup(req: Request, projectUid: string, projectSfid: string, input: ProjectClaGroupCreate): Promise<ProjectClaGroupCreated> {
    const operation = 'create_project_cla_group';
    const project = await this.loadProject(req, projectUid, projectSfid, operation);
    const [{ entity, templates }, rowData] = await Promise.all([
      this.loadDocumentInputs(req, project, operation),
      this.loadRows(req, project, projectSfid, operation),
    ]);
    const fields = this.templateFields(operation, project, entity, templates, input.templateId, input.contactEmail);

    const selectionError = claWizardSelectionError(rowData, input.projectUids);
    if (selectionError === 'not-free' && input.projectUids.some((uid) => rowData.rows.find((row) => row.projectUid === uid)?.state === 'taken')) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.claGroupProjectTaken,
        PROJECT_CLA_WIZARD_ERRORS.projectTaken,
        'Failed to create the CLA Group: a picked project is already in a CLA Group'
      );
    }
    const foundationSfid = claWizardFilingParent(rowData, input.projectUids) === 'parent' ? rowData.parentSfid : projectSfid;
    const projectSfids = input.projectUids.map((uid) => rowData.sfidByUid.get(uid));
    if (selectionError || !foundationSfid || projectSfids.some((sfid) => !sfid)) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_WIZARD_ERRORS.selectionInvalid,
        `Failed to create the CLA Group: the picked projects cannot be in one CLA Group (${selectionError ?? 'no Salesforce id'})`
      );
    }

    const body: EasyClaGroupCreateInput = {
      cla_group_name: input.name,
      ...(input.description ? { cla_group_description: input.description } : {}),
      icla_enabled: input.iclaEnabled,
      ccla_enabled: input.cclaEnabled,
      ccla_requires_icla: false,
      foundation_sfid: foundationSfid,
      project_sfid_list: projectSfids as string[],
      template_fields: { TemplateID: input.templateId, MetaFields: fields },
    };

    let created: EasyClaGroupSummary | null;
    try {
      created = await gatewayFetch<EasyClaGroupSummary>(req, `${claServiceBaseUrl(SERVICE)}/v4/cla-group`, {
        operation,
        service: SERVICE,
        method: 'POST',
        body,
        errorMessage: 'Failed to create the CLA Group',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
      });
    } catch (error: unknown) {
      throw toClaGroupCreateError(error, operation);
    }

    const claGroupId = created?.cla_group_id;
    if (!created || typeof claGroupId !== 'string' || claGroupId === '') {
      throw refusal(
        operation,
        502,
        PROJECT_CLA_ERROR_CODES.unavailable,
        PROJECT_CLA_WIZARD_ERRORS.createUnconfirmed,
        'Failed to create the CLA Group: the upstream answer carries no CLA Group id'
      );
    }

    const missingDocuments = missingClaDocuments(created, input);
    if (missingDocuments.length > 0) {
      logger.warning(req, operation, 'EasyCLA created the CLA Group without a document', { cla_group_id: claGroupId, missing: missingDocuments });
    }
    return { claGroupId, missingDocuments };
  }

  /** Name and description only. An empty description is left out, because EasyCLA cannot clear one. */
  public async updateClaGroup(req: Request, projectSfid: string, claGroupId: string, input: ProjectClaGroupUpdate): Promise<void> {
    const operation = 'update_project_cla_group';
    await this.requireEdit(req, projectSfid, 'claGroupUpdate', operation);
    try {
      await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/cla-group/${encodeURIComponent(claGroupId)}`, {
        operation,
        service: SERVICE,
        method: 'PUT',
        body: { cla_group_name: input.name, ...(input.description ? { cla_group_description: input.description } : {}) },
        errorMessage: 'Failed to update the CLA Group',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
      });
    } catch (error: unknown) {
      throw toClaGroupEditError(error, operation, PROJECT_CLA_EDIT_COPY.updateFailed);
    }
  }

  /** The Projects tab of a CLA Group, for someone who may enroll or unenroll projects. */
  public async getClaGroupProjects(req: Request, projectUid: string, projectSfid: string, group: EasyClaGroupSummary): Promise<ProjectClaGroupProjects> {
    const operation = 'get_project_cla_group_projects';
    await this.requireEdit(req, projectSfid, 'enrollProjectsUpdate', operation, 'unenrollProjectsUpdate');
    const { editable, rows } = await this.loadClaGroupProjects(req, projectUid, projectSfid, group, operation);
    return { claGroupId: group.cla_group_id ?? '', editable, rows };
  }

  /** One project at a time, as the tab ticks them. The project is checked against a fresh read first, and EasyCLA checks it again. */
  public async setClaGroupProjectEnrolled(
    req: Request,
    projectUid: string,
    projectSfid: string,
    group: EasyClaGroupSummary,
    targetProjectUid: string,
    enroll: boolean
  ): Promise<void> {
    const operation = enroll ? 'enroll_project_in_cla_group' : 'unenroll_project_from_cla_group';
    const failed = enroll ? PROJECT_CLA_EDIT_COPY.enrollFailed : PROJECT_CLA_EDIT_COPY.unenrollFailed;
    await this.requireEdit(req, projectSfid, enroll ? 'enrollProjectsUpdate' : 'unenrollProjectsUpdate', operation);

    const { editable, rows, sfidByUid } = await this.loadClaGroupProjects(req, projectUid, projectSfid, group, operation);
    const row = rows.find((candidate) => candidate.projectUid === targetProjectUid);
    const targetSfid = sfidByUid.get(targetProjectUid);
    if (!editable || !row || !targetSfid || row.state !== (enroll ? 'free' : 'enrolled')) {
      const taken = enroll && row?.state === 'taken';
      throw refusal(
        operation,
        409,
        taken ? PROJECT_CLA_ERROR_CODES.claGroupProjectTaken : PROJECT_CLA_ERROR_CODES.rejected,
        taken ? PROJECT_CLA_WIZARD_ERRORS.projectTaken : failed,
        `${operation}: the project cannot be changed from this page (${row?.state ?? 'not a project of this page'})`
      );
    }
    if (!enroll && (group.project_list ?? []).length <= 1) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_EDIT_COPY.lastProject,
        `${operation}: a CLA Group keeps at least one project`
      );
    }

    try {
      await gatewayFetch<unknown>(
        req,
        `${claServiceBaseUrl(SERVICE)}/v4/cla-group/${encodeURIComponent(group.cla_group_id ?? '')}/${enroll ? 'enroll-projects' : 'unenroll-projects'}`,
        {
          operation,
          service: SERVICE,
          method: 'PUT',
          body: [targetSfid],
          acceptEmptyBody: true,
          errorMessage: enroll ? 'Failed to enroll the project in the CLA Group' : 'Failed to unenroll the project from the CLA Group',
          errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
          redactResponseBodyFromLogs: true,
        }
      );
    } catch (error: unknown) {
      throw toClaGroupEditError(error, operation, failed);
    }
  }

  /** PCC's Edit Template: the template stays, only the contact e-mail changes, and EasyCLA generates the documents again. */
  public async updateClaGroupTemplate(req: Request, projectUid: string, projectSfid: string, group: EasyClaGroupSummary, contactEmail: string): Promise<void> {
    const operation = 'update_project_cla_group_template';
    await this.requireEdit(req, projectSfid, 'claGroupTemplateCreate', operation);
    const templateId = group.template_id ?? '';
    if (!templateId) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_TEMPLATE_COPY.customLocked,
        `${operation}: a custom template cannot be changed`
      );
    }

    const project = await this.readV2(operation, () => this.projectService.getProjectById(req, projectUid, false));
    const { entity, templates } = await this.loadDocumentInputs(req, project, operation);
    if (!templates.some((template) => template.ID === templateId)) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_EDIT_COPY.templateFailed,
        `${operation}: the template is not one the lens can fill`
      );
    }
    const fields = this.templateFields(operation, project, entity, templates, templateId, contactEmail);

    let pdfs: EasyClaTemplatePdfs | null;
    try {
      pdfs = await gatewayFetch<EasyClaTemplatePdfs | null>(
        req,
        `${claServiceBaseUrl(SERVICE)}/v4/clagroup/${encodeURIComponent(group.cla_group_id ?? '')}/template`,
        {
          operation,
          service: SERVICE,
          method: 'POST',
          body: { TemplateID: templateId, MetaFields: fields },
          errorMessage: 'Failed to update the CLA Group template',
          errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
          redactResponseBodyFromLogs: true,
        }
      );
    } catch (error: unknown) {
      throw toClaGroupEditError(error, operation, PROJECT_CLA_EDIT_COPY.templateFailed);
    }

    const missing = missingClaDocuments(
      { ccla_pdf_url: pdfs?.corporatePDFURL, icla_pdf_url: pdfs?.individualPDFURL },
      { cclaEnabled: group.ccla_enabled === true, iclaEnabled: group.icla_enabled === true }
    );
    if (missing.length > 0) {
      throw refusal(
        operation,
        502,
        PROJECT_CLA_ERROR_CODES.unavailable,
        PROJECT_CLA_EDIT_COPY.templateDocumentMissing,
        `${operation}: EasyCLA answered without a document (${missing.join(', ')})`
      );
    }
  }

  /** ACS's create permission first, as every write in this module; then the project, which must be Active and not The Linux Foundation. */
  private async loadProject(req: Request, projectUid: string, projectSfid: string, operation: string): Promise<Project> {
    await this.requireCreate(req, projectSfid, operation);

    const project = await this.readV2(operation, () => this.projectService.getProjectById(req, projectUid, false));
    if (project.slug === LF_FOUNDATION_ROOT_SLUG || project.slug === ROOT_PROJECT_SLUG) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_WIZARD_ERRORS.linuxFoundation,
        `${operation}: The Linux Foundation is never a CLA Group project`
      );
    }
    if (project.stage !== ProjectStage.Active) {
      throw refusal(operation, 409, PROJECT_CLA_ERROR_CODES.rejected, PROJECT_CLA_PAGE_COPY.notActiveTitle, `${operation}: the project is not Active`);
    }
    return project;
  }

  private async requireCreate(req: Request, projectSfid: string, operation: string): Promise<void> {
    if (!(await this.projectClaAccessService.canCreateClaGroups(req, projectSfid))) {
      throw refusal(
        operation,
        403,
        PROJECT_CLA_ERROR_CODES.forbidden,
        PROJECT_CLA_ERROR_MESSAGES.forbidden,
        `${operation}: ACS does not allow creating CLA Groups for this project`
      );
    }
  }

  /** `otherKey`: a second permission that also opens the read both actions share. */
  private async requireEdit(
    req: Request,
    projectSfid: string,
    key: ProjectClaEditPermissionKey,
    operation: string,
    otherKey?: ProjectClaEditPermissionKey
  ): Promise<void> {
    const access = this.projectClaAccessService;
    const allowed = (await access.hasEditPermission(req, projectSfid, key)) || (!!otherKey && (await access.hasEditPermission(req, projectSfid, otherKey)));
    if (!allowed) {
      throw refusal(
        operation,
        403,
        PROJECT_CLA_ERROR_CODES.forbidden,
        PROJECT_CLA_ERROR_MESSAGES.forbidden,
        `${operation}: ACS does not allow this change for this project`
      );
    }
  }

  /**
   * The Active projects under the page's project, each enrolled here, free, or taken by another CLA Group.
   * Projects change only from the page of the project the CLA Group is filed under, and never for a CLA Group
   * that holds that project itself, which already covers everything under it.
   */
  private async loadClaGroupProjects(
    req: Request,
    projectUid: string,
    projectSfid: string,
    group: EasyClaGroupSummary,
    operation: string
  ): Promise<{ editable: boolean; rows: ProjectClaGroupProjectRow[]; sfidByUid: Map<string, string> }> {
    const enrolled = new Map((group.project_list ?? []).map((project) => [project.project_sfid ?? '', project.repositories_count ?? 0]));
    if (group.foundation_sfid !== projectSfid || enrolled.has(projectSfid)) {
      return { editable: false, rows: [], sfidByUid: new Map() };
    }

    const project = await this.readV2(operation, () => this.projectService.getProjectById(req, projectUid, false));
    const { rows, sfidByUid } = await this.loadRows(req, project, projectSfid, operation);
    const matched = new Set<string>();
    const projectRows = rows
      .filter((row) => row.level === 1)
      .map((row): ProjectClaGroupProjectRow => {
        const sfid = sfidByUid.get(row.projectUid);
        const repositoriesCount = sfid ? enrolled.get(sfid) : undefined;
        if (sfid && repositoriesCount !== undefined) {
          matched.add(sfid);
          return { projectUid: row.projectUid, name: row.name, state: 'enrolled', claGroupName: null, repositoriesCount };
        }
        const state = row.state === 'free' || row.state === 'taken' ? row.state : 'unavailable';
        return { projectUid: row.projectUid, name: row.name, state, claGroupName: row.claGroupName, repositoriesCount: null };
      });
    // An enrolled project that is not an Active project right under this one stays on the list, with no action.
    const lockedRows = (group.project_list ?? [])
      .filter((enrolledProject) => !matched.has(enrolledProject.project_sfid ?? ''))
      .map(
        (enrolledProject): ProjectClaGroupProjectRow => ({
          projectUid: enrolledProject.project_sfid ?? '',
          name: enrolledProject.project_name ?? '',
          state: 'locked',
          claGroupName: null,
          repositoriesCount: enrolledProject.repositories_count ?? 0,
        })
      );
    return { editable: true, sfidByUid, rows: [...projectRows, ...lockedRows] };
  }

  /** What the documents are generated from: the legal entity and the templates the wizard can fill. */
  private async loadDocumentInputs(
    req: Request,
    project: Project,
    operation: string
  ): Promise<{ entity: ProjectClaWizardEntity; templates: EasyClaTemplate[] }> {
    const [entity, templates] = await Promise.all([this.resolveLegalEntity(req, project, operation), this.listOfferedTemplates(req, operation)]);
    return { entity, templates };
  }

  /**
   * PCC's walk: up the legal parents until one is an Incorporated Entity or a Series LLC. A parent the caller
   * cannot see ends it; a parent that could not be read is an outage, never a missing legal entity.
   */
  private async resolveLegalEntity(req: Request, project: Project, operation: string): Promise<ProjectClaWizardEntity> {
    const chain: Project[] = [project];
    while (chain.length <= PROJECT_CLA_LEGAL_PARENT_MAX_HOPS) {
      const last = chain[chain.length - 1];
      if (PROJECT_CLA_LEGAL_ENTITY_TYPES.includes(last.legal_entity_type) || !last.legal_parent_uid) break;
      try {
        chain.push(await this.projectService.getProjectById(req, last.legal_parent_uid, false));
      } catch (error: unknown) {
        const statusCode = (error as { statusCode?: unknown } | null)?.statusCode;
        if (statusCode !== 403 && statusCode !== 404) {
          throw unavailable(operation, `${operation}: a legal parent could not be read`);
        }
        logger.warning(req, 'resolve_project_cla_legal_entity', 'A legal parent is not visible to the caller', { project_uid: project.uid, err: error });
        break;
      }
    }
    return claLegalEntityOf(chain);
  }

  private async listOfferedTemplates(req: Request, operation: string): Promise<EasyClaTemplate[]> {
    let upstream: unknown;
    try {
      upstream = await gatewayFetch<unknown>(req, `${claServiceBaseUrl(SERVICE)}/v4/template`, {
        operation,
        service: SERVICE,
        errorMessage: 'Failed to fetch CLA templates',
        errorCode: PROJECT_CLA_ERROR_CODES.unavailable,
        redactResponseBodyFromLogs: true,
        bearerToken: isImpersonating(req) ? req.bearerToken : undefined,
      });
    } catch (error: unknown) {
      const mapped = toProjectClaError(error, operation);
      // EasyCLA answers 400 with its own error text when it cannot read the templates.
      if (mapped instanceof MicroserviceError && mapped.code === PROJECT_CLA_ERROR_CODES.rejected) {
        throw unavailable(operation, mapped.message);
      }
      throw mapped;
    }
    if (!Array.isArray(upstream)) {
      throw unavailable(operation, 'Failed to fetch CLA templates: malformed response from upstream');
    }
    return upstream.filter(isOfferedTemplate);
  }

  private templateFields(
    operation: string,
    project: Project,
    entity: ProjectClaWizardEntity,
    templates: readonly EasyClaTemplate[],
    templateId: string,
    contactEmail: string
  ): EasyClaTemplateMetaField[] {
    if (entity.status !== 'ok') {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_WIZARD_ERRORS.entityMissing,
        `${operation}: no legal entity name (${entity.status})`
      );
    }
    const template = templates.find((candidate) => candidate.ID === templateId);
    if (!template) {
      throw refusal(
        operation,
        409,
        PROJECT_CLA_ERROR_CODES.rejected,
        PROJECT_CLA_WIZARD_ERRORS.templateUnavailable,
        `${operation}: the template is not offered`
      );
    }
    return filledTemplateFields(template, {
      [PROJECT_CLA_TEMPLATE_VARIABLES.projectName]: project.name,
      [PROJECT_CLA_TEMPLATE_VARIABLES.entityName]: entity.name,
      [PROJECT_CLA_TEMPLATE_VARIABLES.contactEmail]: contactEmail,
    });
  }

  /** The project and its Active direct projects, each free, taken, or unknown to EasyCLA. The Salesforce ids stay on the server. */
  private async loadRows(
    req: Request,
    project: Project,
    projectSfid: string,
    operation: string
  ): Promise<{ topLevel: boolean; parentSfid: string | null; rows: ProjectClaWizardProjectRow[]; sfidByUid: Map<string, string> }> {
    const [parent, children, groups, filed] = await Promise.all([
      this.readV2(operation, () => this.readParent(req, project)),
      this.readV2(operation, () => this.listActiveChildren(req, project.uid)),
      this.listFreshClaGroups(req, projectSfid, operation),
      this.listClaGroupsFiledUnder(req, projectSfid, operation),
    ]);

    const lookedUp = [...children.map((child) => child.uid), ...(parent ? [parent.uid] : [])];
    const { resolved, confirmedUnresolved } = await resolveV1MappingBatch(req, this.natsService, lookedUp, {
      buildLookupKey: (uid) => `project.uid.${uid}`,
      parseResponse: (text) => text,
      logOperation: operation,
      entityLabel: 'project',
    });
    // No answer is not "no Salesforce id": a slow lookup must never lock a valid project.
    if (lookedUp.some((uid) => !resolved.has(uid) && !confirmedUnresolved.has(uid))) {
      throw unavailable(operation, `${operation}: a project id lookup got no answer`);
    }
    const sfidByUid = new Map([...resolved].filter(([, sfid]) => SALESFORCE_ID_PATTERN.test(sfid))).set(project.uid, projectSfid);

    // EasyCLA's list leaves out the CLA Group of a project its own project summary does not show; its table of enrolled projects has it, without a name.
    const claGroupNameBySfid = new Map<string, string>();
    for (const group of filed) {
      for (const sfid of group.project_sfid_list ?? []) claGroupNameBySfid.set(sfid, '');
    }
    for (const group of groups) {
      for (const enrolled of group.project_list ?? []) {
        if (enrolled.project_sfid) claGroupNameBySfid.set(enrolled.project_sfid, group.cla_group_name ?? '');
      }
    }
    // Project Group level is one setting for everything filed under a top-level project, so it is not offered once another CLA Group is there.
    // Below the top the project is filed under its parent, which changes nothing for the projects under it.
    const othersCovered =
      parent === null &&
      (groups.some((group) => !(group.project_list ?? []).some((enrolled) => enrolled.project_sfid === projectSfid)) ||
        filed.some((group) => !(group.project_sfid_list ?? []).includes(projectSfid)));
    const parentSfid = parent ? (sfidByUid.get(parent.uid) ?? null) : null;
    let ownState: ProjectClaWizardRowState = 'free';
    if (claGroupNameBySfid.has(projectSfid)) ownState = 'taken';
    else if (othersCovered) ownState = 'children-covered';
    // Below the top the project is filed under its parent, which EasyCLA has to know.
    else if (parent && !parentSfid) ownState = 'unavailable';

    const rows: ProjectClaWizardProjectRow[] = [
      {
        projectUid: project.uid,
        name: project.name,
        level: 0,
        activeChildren: children.length,
        state: ownState,
        claGroupName: claGroupNameBySfid.get(projectSfid) || null,
      },
      ...children.map((child): ProjectClaWizardProjectRow => {
        const sfid = sfidByUid.get(child.uid);
        const claGroupName = sfid ? claGroupNameBySfid.get(sfid) : undefined;
        let state: ProjectClaWizardRowState = 'free';
        if (!sfid) state = 'unavailable';
        else if (claGroupName !== undefined) state = 'taken';
        return { projectUid: child.uid, name: child.name, level: 1, activeChildren: null, state, claGroupName: claGroupName || null };
      }),
    ];

    return { topLevel: parent === null, parentSfid, rows, sfidByUid };
  }

  /** A fresh list, so a project taken a moment ago shows as taken. EasyCLA answers 400 when its own project lookup fails; that is an outage here. */
  private async listFreshClaGroups(req: Request, projectSfid: string, operation: string): Promise<EasyClaGroupSummary[]> {
    try {
      return await this.projectClaService.listClaGroupSummaries(req, projectSfid, true);
    } catch (error: unknown) {
      if (error instanceof MicroserviceError && error.code === PROJECT_CLA_ERROR_CODES.rejected) {
        throw unavailable(operation, error.message);
      }
      throw error;
    }
  }

  /**
   * The CLA Groups filed under this project, from the table EasyCLA's own enrollment check reads, so a project
   * the CLA Group list leaves out is never offered as free. A read that fails is an outage, never "nothing is taken".
   */
  private async listClaGroupsFiledUnder(req: Request, projectSfid: string, operation: string): Promise<EasyClaGroupProjects[]> {
    try {
      return await this.projectClaService.listClaGroupsFiledUnder(req, projectSfid, true);
    } catch (error: unknown) {
      if (error instanceof MicroserviceError && error.code === PROJECT_CLA_ERROR_CODES.rejected) {
        throw unavailable(operation, error.message);
      }
      throw error;
    }
  }

  /** The parent a CLA Group of this project is filed under, or `null` at the top: no parent, the hidden root, or The Linux Foundation. */
  private async readParent(req: Request, project: Project): Promise<Project | null> {
    if (!project.parent_uid || project.parent_uid === (await resolveRootProjectUid(req, this.natsService))) return null;
    const parent = await this.projectService.getProjectById(req, project.parent_uid, false);
    return parent.slug === LF_FOUNDATION_ROOT_SLUG || parent.slug === ROOT_PROJECT_SLUG ? null : parent;
  }

  /**
   * Read here, not through `ProjectService.getChildProjects`: that one keeps only the projects the caller
   * can write in Self Serve, and EasyCLA rights are ACS roles.
   */
  private async listActiveChildren(req: Request, projectUid: string): Promise<Project[]> {
    const children = await fetchAllQueryResources<Project>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Project>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'project',
          parent: `project:${projectUid}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    return children
      .filter((child) => child.stage === ProjectStage.Active && child.slug !== ROOT_PROJECT_SLUG)
      .sort((left, right) => left.name.localeCompare(right.name));
  }

  /** A failed project read is an outage for the wizard, never an empty answer. */
  private async readV2<T>(operation: string, read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch (error: unknown) {
      throw new MicroserviceError(`${operation}: project data could not be read`, 502, PROJECT_CLA_ERROR_CODES.unavailable, {
        operation,
        service: SERVICE,
        clientMessage: PROJECT_CLA_ERROR_MESSAGES.unavailable,
        originalError: error instanceof Error ? error : undefined,
      });
    }
  }
}
