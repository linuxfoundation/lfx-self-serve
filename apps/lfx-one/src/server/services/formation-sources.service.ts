// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  FORMATION_RECORD_CONFLICT_CODE,
  FORMATION_RECORD_ERROR_MESSAGES,
  FORMATION_SOURCES_ERROR_MESSAGES,
  FORMATION_TEAM_REQUIRED_CODE,
  INVALID_FORMATION_SOURCE_CODE,
  NOT_PROJECT_WRITER_CODE,
} from '@lfx-one/shared/constants';
import type {
  FormationLeadContact,
  FormationSourceMarkers,
  FormationSourceOption,
  FormationSourcesResponse,
  GroupsIOMailingList,
  ProjectSettings,
  QueryServiceResponse,
  UpdateFormationSourcesRequest,
} from '@lfx-one/shared/interfaces';
import { Request } from 'express';

import { AuthorizationError, ConflictError, InvalidRequestError, ResourceNotFoundError } from '../errors';
import { applyFormationSources, validateFormationSourcesBody } from '../helpers/formation-sources.helper';
import { checkFormationTeamMembership } from '../helpers/formation-team.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { ETagService } from './etag.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';

/**
 * The formation values kept in the project's settings: which committee and mailing list the formation team marked as a project's
 * formation ones (#7190, `formation_committee_uid`, `formation_mailing_list_uid`; the formation companies table reads them, #7044)
 * and the Formation Lead (#7827, `formation_lead`).
 *
 * Both calls are formation team only, and the write also needs `writer_guard` on the project, the same pair the formation record edit
 * (#5134) requires, checked before any upstream read. A picked committee or list must be one of the project's own.
 */
export class FormationSourcesService {
  private readonly accessCheckService = new AccessCheckService();
  private readonly committeeService = new CommitteeService();
  private readonly etagService = new ETagService();
  private readonly microserviceProxy = new MicroserviceProxyService();

  /** `GET /api/formations/:projectUid/sources`. */
  public async getSources(req: Request, projectUid: string): Promise<FormationSourcesResponse> {
    const operation = 'get_formation_sources';
    await this.assertFormationTeamWriter(req, projectUid, operation);

    const [settings, committees, mailingLists] = await Promise.all([
      this.microserviceProxy.proxyRequest<Partial<ProjectSettings>>(req, 'LFX_V2_SERVICE', `/projects/${projectUid}/settings`, 'GET'),
      this.listCommittees(req, projectUid),
      this.listMailingLists(req, projectUid),
    ]);

    logger.debug(req, operation, 'Read formation sources', { committee_count: committees.length, mailing_list_count: mailingLists.length });
    return { ...this.markersOf(settings), committees, mailing_lists: mailingLists };
  }

  /** `PUT /api/formations/:projectUid/sources`. Reads the stored settings, changes only the keys in the body, writes the whole document back. */
  public async updateSources(req: Request, projectUid: string, body: unknown): Promise<FormationSourceMarkers> {
    const operation = 'update_formation_sources';
    const edits = validateFormationSourcesBody(body);
    await this.assertFormationTeamWriter(req, projectUid, operation);
    await this.assertPicksBelongToProject(req, projectUid, edits, operation);

    const startTime = logger.startOperation(req, operation, { project_id: projectUid, changed_keys: Object.keys(edits) });
    const path = `/projects/${projectUid}/settings`;

    try {
      const { data: stored, etag } = await this.etagService.fetchWithETag<Record<string, unknown>>(req, 'LFX_V2_SERVICE', path, operation);
      const result = await this.etagService.updateWithETag<Partial<ProjectSettings>>(
        req,
        'LFX_V2_SERVICE',
        path,
        etag,
        applyFormationSources(stored, edits),
        operation
      );
      logger.success(req, operation, startTime, { project_id: projectUid, changed_keys: Object.keys(edits) });
      return this.markersOf(result);
    } catch (error) {
      throw this.mapError(error, req, projectUid, operation);
    }
  }

  private markersOf(settings: Partial<ProjectSettings> | null | undefined): FormationSourceMarkers {
    return {
      formation_committee_uid: settings?.formation_committee_uid?.trim() || null,
      formation_mailing_list_uid: settings?.formation_mailing_list_uid?.trim() || null,
      formation_lead: this.leadOf(settings?.formation_lead),
    };
  }

  /** A lead with neither name nor email is not set. */
  private leadOf(lead: Partial<FormationLeadContact> | null | undefined): FormationLeadContact | null {
    const name = lead?.name?.trim() ?? '';
    const email = lead?.email?.trim() ?? '';
    if (!name && !email) return null;
    const avatar = lead?.avatar?.trim();
    return { name, email, ...(avatar && { avatar }) };
  }

  private async assertFormationTeamWriter(req: Request, projectUid: string, operation: string): Promise<void> {
    const [canWrite, isFormationTeamMember] = await Promise.all([
      this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: projectUid, access: 'writer_guard' }),
      checkFormationTeamMembership(this.accessCheckService, req),
    ]);

    if (!canWrite) {
      throw new AuthorizationError(FORMATION_RECORD_ERROR_MESSAGES.notWriter, { operation, service: 'project_service', code: NOT_PROJECT_WRITER_CODE });
    }
    if (!isFormationTeamMember) {
      throw new AuthorizationError(FORMATION_RECORD_ERROR_MESSAGES.notFormationTeam, {
        operation,
        service: 'project_service',
        code: FORMATION_TEAM_REQUIRED_CODE,
      });
    }
  }

  /** A non-empty pick must be one of the project's own committees or lists; clearing needs no lookup. */
  private async assertPicksBelongToProject(req: Request, projectUid: string, edits: UpdateFormationSourcesRequest, operation: string): Promise<void> {
    const [committees, mailingLists] = await Promise.all([
      edits.formation_committee_uid ? this.listCommittees(req, projectUid) : Promise.resolve(null),
      edits.formation_mailing_list_uid ? this.listMailingLists(req, projectUid) : Promise.resolve(null),
    ]);

    const outside =
      (committees && !committees.some((option) => option.uid === edits.formation_committee_uid)) ||
      (mailingLists && !mailingLists.some((option) => option.uid === edits.formation_mailing_list_uid));
    if (outside) {
      throw new InvalidRequestError(FORMATION_SOURCES_ERROR_MESSAGES.invalidSource, INVALID_FORMATION_SOURCE_CODE, {
        operation,
        service: 'project_service',
      });
    }
  }

  private async listCommittees(req: Request, projectUid: string): Promise<FormationSourceOption[]> {
    const committees = await this.committeeService.getCommittees(
      req,
      { tags: `project_uid:${projectUid}` },
      { skipMailingListEnrichment: true, requireComplete: true }
    );
    return this.sorted(committees.map((committee) => ({ uid: committee.uid, name: (committee.display_name || committee.name || committee.uid).trim() })));
  }

  private async listMailingLists(req: Request, projectUid: string): Promise<FormationSourceOption[]> {
    const lists = await fetchAllQueryResources<GroupsIOMailingList>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'groupsio_mailing_list',
          tags: `project_uid:${projectUid}`,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    return this.sorted(lists.map((list) => ({ uid: list.uid, name: (list.title || list.group_name || list.uid).trim() })));
  }

  private sorted(options: FormationSourceOption[]): FormationSourceOption[] {
    return options.sort((a, b) => a.name.localeCompare(b.name));
  }

  /** Maps upstream failures on the settings read/write: 404 to not-found, a stale ETag to the conflict the drawer already handles, 400 to invalid. */
  private mapError(error: unknown, req: Request, projectUid: string, operation: string): unknown {
    const statusCode = (error as { statusCode?: number } | null)?.statusCode;
    const options = { operation, service: 'project_service', path: req.path };

    if (statusCode === 404) {
      return new ResourceNotFoundError('Project', projectUid, options);
    }
    if (statusCode === 409 || statusCode === 412) {
      return new ConflictError('Project settings changed since they were read', FORMATION_RECORD_CONFLICT_CODE, {
        ...options,
        clientMessage: FORMATION_RECORD_ERROR_MESSAGES.conflict,
      });
    }
    if (statusCode === 400) {
      return new InvalidRequestError(FORMATION_RECORD_ERROR_MESSAGES.invalidValue, 'INVALID_FORMATION_SOURCES', options);
    }
    return error;
  }
}

export const formationSourcesService = new FormationSourcesService();
