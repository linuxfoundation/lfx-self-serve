// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  HTTP_HEADERS,
  MAILING_LIST_ARTIFACT_WRITE_DENIED_MESSAGE,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  QUERY_SERVICE_MAX_PAGE_SIZE,
} from '@lfx-one/shared/constants';
import {
  MailingListAudienceAccess,
  MailingListMemberDeliveryMode,
  MailingListMemberModStatus,
  MailingListMemberType,
  MailingListSyncDirection,
} from '@lfx-one/shared/enums';
import {
  ApiRequestOptions,
  CreateGroupsIOServiceRequest,
  CreateMailingListMemberRequest,
  CreateMailingListRequest,
  GroupsIOArtifact,
  GroupsIOMailingList,
  GroupsIOMemberResponse,
  GroupsIOService,
  InheritedGroupsIOService,
  MailingListMember,
  MyMailingList,
  QueryServiceCountResponse,
  QueryServiceResponse,
  SyncApplyJobStatus,
  SyncApplyRequest,
  SyncApplyResult,
  SyncDiff,
  SyncDiffJobStatus,
  SyncJobStart,
  UpdateGroupsIOServiceRequest,
  UpdateMailingListArtifactRequest,
  UpdateMailingListMemberRequest,
} from '@lfx-one/shared/interfaces';
import { chunkArray } from '@lfx-one/shared/utils/formation-pipeline.utils';
import { Request } from 'express';

import { AuthorizationError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { fetchEntityProject, toEntityProjectFields } from '../helpers/entity-project-enrichment.helper';
import { pollEndpoint, pollUntilIndexed } from '../helpers/poll-endpoint.helper';
import { fetchAllQueryResources } from '../helpers/query-service.helper';
import { getEffectiveEmail, getUsernameFromAuth, isImpersonating, stripAuthPrefix } from '../utils/auth-helper';
import { generateM2MToken } from '../utils/m2m-token.util';
import { AccessCheckService } from './access-check.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';

/** Reduces a service to the identity fields safe to return for a service the caller has no direct access to. */
function toInheritedService(service: GroupsIOService): InheritedGroupsIOService {
  return {
    uid: service.uid,
    type: service.type,
    domain: service.domain,
    prefix: service.prefix,
    project_slug: service.project_slug,
    project_uid: service.project_uid,
    project_name: service.project_name,
    group_name: service.group_name,
    status: service.status,
    public: service.public,
    url: service.url,
    parent_service_uid: service.parent_service_uid,
  };
}

/**
 * Service for handling mailing list business logic
 * Supports Groups.io provider with extensible design for future providers
 */
export class MailingListService {
  // Matches (with headroom) the 5-minute server-side poll timeout the upstream sync-diff/
  // sync-apply endpoints use against ITX's job engine — see lfx-v2-mailing-list-service's
  // internal/service/sync_job_poll.go.
  private static readonly syncJobTimeoutMs = 330_000;

  private accessCheckService: AccessCheckService;
  private microserviceProxy: MicroserviceProxyService;
  private projectService: ProjectService;

  public constructor() {
    this.accessCheckService = new AccessCheckService();
    this.microserviceProxy = new MicroserviceProxyService();
    this.projectService = new ProjectService();
  }

  // ============================================
  // Groups.io Service Methods
  // ============================================

  /**
   * Fetches all Groups.io services based on query parameters
   */
  public async getServices(req: Request, query: Record<string, unknown> = {}): Promise<GroupsIOService[]> {
    const queryFilters = { ...query };
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'groupsio_service',
    };

    const services = await fetchAllQueryResources<GroupsIOService>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOService>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        ...params,
        ...(pageToken && { page_token: pageToken }),
      })
    );

    // Add writer access field to all services
    return await this.accessCheckService.addAccessToResources(req, services, 'groupsio_service');
  }

  /**
   * Resolves the Groups.io services a project can attach mailing lists to through its parent project.
   *
   * A parent's service is indexed against the parent project, so a user who only holds a role on the
   * child project (e.g. a Maintainer) cannot see it through the query service. The user's own token is
   * tried first; only when that finds nothing and the user holds `writer_guard` on the child project
   * — the same check the upstream applies to creating that project's shared service — is the lookup
   * repeated with an M2M token scoped to that one call. Only identity fields are returned.
   */
  public async getInheritedServices(req: Request, projectUid: string): Promise<InheritedGroupsIOService[]> {
    logger.debug(req, 'get_inherited_groupsio_services', 'Resolving parent project services', { project_uid: projectUid });

    const project = await this.projectService.getProjectById(req, projectUid, false);
    if (!project.parent_uid) {
      logger.debug(req, 'get_inherited_groupsio_services', 'Project has no parent project', { project_uid: projectUid });
      return [];
    }

    const userVisible = await this.queryServicesByProject(req, project.parent_uid);
    if (userVisible.length > 0) {
      return userVisible.map(toInheritedService);
    }

    const isWriter = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: projectUid, access: 'writer_guard' });
    if (!isWriter) {
      logger.debug(req, 'get_inherited_groupsio_services', 'User cannot write to project, not resolving parent services privately', {
        project_uid: projectUid,
      });
      return [];
    }

    const m2mToken = await generateM2MToken(req);
    const inherited = await this.queryServicesByProject(req, project.parent_uid, { bearerToken: m2mToken });

    logger.info(req, 'get_inherited_groupsio_services', 'Resolved parent project services with M2M token', {
      project_uid: projectUid,
      parent_project_uid: project.parent_uid,
      service_count: inherited.length,
    });

    return inherited.map(toInheritedService);
  }

  /**
   * Fetches the count of Groups.io services based on query parameters
   */
  public async getServicesCount(req: Request, query: Record<string, unknown> = {}): Promise<number> {
    const params = {
      ...query,
      type: 'groupsio_service',
    };

    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', params);

    return count;
  }

  /**
   * Fetches a single Groups.io service by ID
   */
  public async getServiceById(req: Request, serviceId: string): Promise<GroupsIOService> {
    const params = {
      type: 'groupsio_service',
      tags: `service_uid:${serviceId}`,
    };

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOService>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      params
    );

    if (!resources || resources.length === 0) {
      throw new ResourceNotFoundError('Groups.io Service', serviceId, {
        operation: 'get_service_by_id',
        service: 'mailing_list_service',
        path: `/groupsio/services/${serviceId}`,
      });
    }

    const service = resources[0].data;

    // Add writer access field to the service
    return await this.accessCheckService.addAccessToResource(req, service, 'groupsio_service');
  }

  /**
   * Creates a new Groups.io service
   */
  public async createService(req: Request, data: CreateGroupsIOServiceRequest): Promise<GroupsIOService> {
    const newService = await this.microserviceProxy.proxyRequest<GroupsIOService>(req, 'LFX_V2_SERVICE', '/groupsio/services', 'POST', undefined, data);

    logger.debug(req, 'create_groupsio_service', 'Groups.io service created successfully', {
      service_uid: newService.uid,
      project_uid: newService.project_uid,
    });

    // Return the POST response immediately rather than blocking on query-service indexing
    // (up to 8s of poll wait) — the frontend doesn't consume the enriched fields on the
    // create success path, it just navigates away. See LFXV2-2712.
    return await this.accessCheckService.addAccessToResource(req, newService, 'groupsio_service');
  }

  /**
   * Updates an existing Groups.io service
   */
  public async updateService(req: Request, serviceId: string, data: UpdateGroupsIOServiceRequest): Promise<GroupsIOService> {
    const updatedService = await this.microserviceProxy.proxyRequest<GroupsIOService>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/services/${serviceId}`,
      'PUT',
      undefined,
      data
    );

    logger.debug(req, 'update_groupsio_service', 'Groups.io service updated successfully', {
      service_uid: serviceId,
    });

    // Poll the query service until the updated service is indexed
    const indexed = await this.pollUntilResourceIndexed<GroupsIOService>(req, 'update_groupsio_service', 'groupsio_service', 'service_uid', serviceId, {
      service_uid: serviceId,
    });

    return indexed ?? updatedService;
  }

  /**
   * Deletes a Groups.io service
   */
  public async deleteService(req: Request, serviceId: string): Promise<void> {
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/groupsio/services/${serviceId}`, 'DELETE');

    logger.debug(req, 'delete_groupsio_service', 'Groups.io service deleted successfully', {
      service_uid: serviceId,
    });

    // Poll the query service until the service is removed from the index
    await this.pollUntilResourceRemoved(req, 'delete_groupsio_service', 'groupsio_service', 'service_uid', serviceId, {
      service_uid: serviceId,
    });
  }

  // ============================================
  // Mailing List Methods
  // ============================================

  /**
   * Fetches all mailing lists based on query parameters
   */
  public async getMailingLists(req: Request, query: Record<string, unknown> = {}): Promise<GroupsIOMailingList[]> {
    const queryFilters = { ...query };
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'groupsio_mailing_list',
    };

    let mailingLists = await fetchAllQueryResources<GroupsIOMailingList>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        ...params,
        ...(pageToken && { page_token: pageToken }),
      })
    );

    // Enrich the committees array with committee names. The groupsio_mailing_list index
    // emits committees as { uid } only, so without this pass the Linked Groups column on
    // the foundation/project-lens table would render empty tags (same fix as Me lens).
    await this.enrichCommitteeNames(req, mailingLists);

    // The table still uses the parent service URL; addresses use the list's indexed domain.
    mailingLists = await this.enrichWithServices(req, mailingLists);

    // Enrich with project metadata — the index never emits is_foundation, and the table's
    // canonical tier-prefixed row links (GH-1567) need it (same batched pass as the Me lens).
    mailingLists = await this.projectService.enrichWithProjectData(req, mailingLists);

    // Add writer access field to all mailing lists
    return await this.accessCheckService.addAccessToResources(req, mailingLists, 'groupsio_mailing_list');
  }

  /**
   * Fetches the count of mailing lists based on query parameters
   */
  public async getMailingListsCount(req: Request, query: Record<string, unknown> = {}): Promise<number> {
    const params = {
      ...query,
      type: 'groupsio_mailing_list',
    };

    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', params);

    return count;
  }

  /**
   * Fetches a single mailing list by ID. The detail comes from the query index, which carries no ETag, so a caller that is about to
   * edit passes `onEtag` and the revision is read from the source record in parallel; every other read makes no extra call.
   *
   * Limitation: the body is the index document and the ETag is the source record's revision, so while the index lags a write the
   * body can be older than its ETag. An edit built from that body is then not refused. The index catches up within moments of a
   * write (updates wait for it), so the window is short, but the ETag does not guarantee the body is the latest revision.
   */
  public async getMailingListById(req: Request, mailingListId: string, options?: { onEtag?: (etag: string) => void }): Promise<GroupsIOMailingList> {
    const etagRead = options?.onEtag
      ? this.readEtag(req, `/groupsio/mailing-lists/${mailingListId}`, 'get_mailing_list_by_id', { mailing_list_uid: mailingListId })
      : undefined;
    const params = {
      type: 'groupsio_mailing_list',
      tags: `groupsio_mailing_list_uid:${mailingListId}`,
    };

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      params
    );

    if (!resources || resources.length === 0) {
      throw new ResourceNotFoundError('Mailing List', mailingListId, {
        operation: 'get_mailing_list_by_id',
        service: 'mailing_list_service',
        path: `/groupsio/mailing-lists/${mailingListId}`,
      });
    }

    const data = resources[0].data;

    // Enrich committee names before parallel enrichment so the linked-groups section
    // on the view page renders names instead of raw UIDs (index emits uid-only entries).
    await this.enrichCommitteeNames(req, [data]);

    // The detail page still uses the parent service URL; its address uses the list domain.
    // Service-data and project enrichment both depend only on the query-service payload —
    // run them in parallel so the project lookup adds no sequential latency.
    const [enriched, project] = await Promise.all([
      this.enrichWithServices(req, [data]),
      fetchEntityProject(req, this.projectService, data.project_uid, { operation: 'get_mailing_list_by_id', mailing_list_id: mailingListId }),
    ]);
    const mailingList = enriched[0];

    // The index never emits is_foundation and v1-sync rows carry empty-string project fields —
    // the edit page's context sync and writerGuard's probe need the enriched fields (GH-1567).
    if (project) {
      Object.assign(mailingList, toEntityProjectFields(project));
    }

    const etag = await etagRead;
    if (etag !== undefined) {
      options?.onEtag?.(etag);
    }

    // Add writer access field to the mailing list
    return await this.accessCheckService.addAccessToResource(req, mailingList, 'groupsio_mailing_list');
  }

  /**
   * Creates a new mailing list
   */
  public async createMailingList(req: Request, data: CreateMailingListRequest): Promise<GroupsIOMailingList> {
    const newMailingList = await this.microserviceProxy.proxyRequest<GroupsIOMailingList>(
      req,
      'LFX_V2_SERVICE',
      '/groupsio/mailing-lists',
      'POST',
      undefined,
      data
    );

    logger.debug(req, 'create_mailing_list', 'Mailing list created successfully', {
      mailing_list_uid: newMailingList.uid,
      service_uid: newMailingList.service_uid,
    });

    // Return the POST response immediately rather than blocking on query-service indexing
    // (up to 8s of poll wait) — the frontend doesn't consume the enriched fields on the
    // create success path, it just navigates away. See LFXV2-2712.
    return await this.accessCheckService.addAccessToResource(req, newMailingList, 'groupsio_mailing_list');
  }

  /**
   * Updates an existing mailing list
   */
  public async updateMailingList(req: Request, mailingListId: string, data: Partial<CreateMailingListRequest>, ifMatch?: string): Promise<GroupsIOMailingList> {
    // Upstream keeps the committee of an update that omits committee_uid, and JSON null reads as omitted there.
    // A caller that sends committee_uid: null means no committee, so unlink it with the empty string upstream
    // accepts for that.
    const body = data.committee_uid === null ? { ...data, committee_uid: '' } : data;

    const updatedMailingList = await this.microserviceProxy.proxyRequest<GroupsIOMailingList>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}`,
      'PUT',
      undefined,
      body,
      this.ifMatchHeaders(ifMatch)
    );

    logger.debug(req, 'update_mailing_list', 'Mailing list updated successfully', {
      mailing_list_uid: mailingListId,
    });

    // Poll the query service until the updated mailing list is indexed
    const indexed = await this.pollUntilResourceIndexed<GroupsIOMailingList>(
      req,
      'update_mailing_list',
      'groupsio_mailing_list',
      'groupsio_mailing_list_uid',
      mailingListId,
      { mailing_list_uid: mailingListId },
      // The list already exists in the index, so existence alone would return the pre-update doc.
      // When linking a group, wait until that association is visible, otherwise a follow-up read by
      // committee_uid misses the change. Unlinking has no marker to wait on (the previous group is
      // not part of the request), so it keeps the existence check.
      data.committee_uid ? (indexedList) => !!indexedList.committees?.some((c) => c.uid === data.committee_uid) : undefined
    );

    return indexed ?? updatedMailingList;
  }

  /**
   * Deletes a mailing list
   */
  public async deleteMailingList(req: Request, mailingListId: string): Promise<void> {
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/groupsio/mailing-lists/${mailingListId}`, 'DELETE');

    logger.debug(req, 'delete_mailing_list', 'Mailing list deleted successfully', {
      mailing_list_uid: mailingListId,
    });

    // Poll the query service until the mailing list is removed from the index
    await this.pollUntilResourceRemoved(req, 'delete_mailing_list', 'groupsio_mailing_list', 'groupsio_mailing_list_uid', mailingListId, {
      mailing_list_uid: mailingListId,
    });
  }

  // ============================================
  // Committee ↔ Mailing List Sync (sync-diff / sync-apply)
  // ============================================

  /**
   * Previews the pending changes between a committee's roster and its linked mailing list.
   * The upstream call blocks until ITX's internal sync job completes (polled server-side,
   * up to 5 minutes) — there is no separate job-status endpoint to poll from here.
   */
  public async getSyncDiff(req: Request, mailingListId: string, direction?: MailingListSyncDirection): Promise<SyncDiff> {
    const diff = await this.microserviceProxy.proxyRequest<SyncDiff>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/sync-diff`,
      'GET',
      direction ? { direction } : undefined,
      undefined,
      undefined,
      { timeoutMs: MailingListService.syncJobTimeoutMs }
    );

    logger.debug(req, 'get_sync_diff', 'Fetched sync diff', {
      mailing_list_uid: mailingListId,
      adds: diff.adds.length,
      removes: diff.removes.length,
      conflicts: diff.conflicts.length,
    });

    return diff;
  }

  /**
   * Applies an admin-approved subset of a sync-diff's adds/removes. Like `getSyncDiff`, this
   * blocks on the upstream job completing server-side (up to 5 minutes).
   */
  public async applySyncDiff(req: Request, mailingListId: string, data: SyncApplyRequest): Promise<SyncApplyResult> {
    const result = await this.microserviceProxy.proxyRequest<SyncApplyResult>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/sync-apply`,
      'POST',
      undefined,
      data,
      undefined,
      { timeoutMs: MailingListService.syncJobTimeoutMs }
    );

    logger.info(req, 'apply_sync_diff', 'Applied sync diff', {
      mailing_list_uid: mailingListId,
      added: result.added.length,
      removed: result.removed.length,
    });

    return result;
  }

  /** Starts an async sync-diff job and returns its ID immediately — no long-poll timeout needed. */
  public async startSyncDiff(req: Request, mailingListId: string, direction?: MailingListSyncDirection): Promise<SyncJobStart> {
    const start = await this.microserviceProxy.proxyRequest<SyncJobStart>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/sync-diff/start`,
      'POST',
      direction ? { direction } : undefined
    );

    logger.debug(req, 'start_sync_diff', 'Started sync-diff job', {
      mailing_list_uid: mailingListId,
      job_id: start.job_id,
    });

    return start;
  }

  /**
   * Fetches the current progress/result of a sync-diff job started via {@link startSyncDiff}.
   * `direction` must match whatever was passed to `startSyncDiff` for this job.
   */
  public async getSyncDiffStatus(req: Request, mailingListId: string, jobId: string, direction?: MailingListSyncDirection): Promise<SyncDiffJobStatus> {
    const status = await this.microserviceProxy.proxyRequest<SyncDiffJobStatus>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/sync-diff/${jobId}/status`,
      'GET',
      direction ? { direction } : undefined
    );

    logger.debug(req, 'get_sync_diff_status', 'Fetched sync-diff job status', {
      mailing_list_uid: mailingListId,
      job_id: jobId,
      status: status.status,
    });

    return status;
  }

  /** Starts an async sync-apply job for an admin-approved subset of a sync-diff and returns its ID immediately. */
  public async startSyncApply(req: Request, mailingListId: string, data: SyncApplyRequest): Promise<SyncJobStart> {
    const start = await this.microserviceProxy.proxyRequest<SyncJobStart>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/sync-apply/start`,
      'POST',
      undefined,
      data
    );

    logger.debug(req, 'start_sync_apply', 'Started sync-apply job', {
      mailing_list_uid: mailingListId,
      job_id: start.job_id,
    });

    return start;
  }

  /** Fetches the current progress/result of a sync-apply job started via {@link startSyncApply}. */
  public async getSyncApplyStatus(req: Request, mailingListId: string, jobId: string): Promise<SyncApplyJobStatus> {
    const status = await this.microserviceProxy.proxyRequest<SyncApplyJobStatus>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/sync-apply/${jobId}/status`,
      'GET'
    );

    logger.debug(req, 'get_sync_apply_status', 'Fetched sync-apply job status', {
      mailing_list_uid: mailingListId,
      job_id: jobId,
      status: status.status,
    });

    return status;
  }

  // ============================================
  // My Mailing Lists (Me Lens)
  // ============================================

  /**
   * Fetches mailing lists the current user is a member of.
   * Matches memberships by email or username in one search, then loads the lists and their
   * services in 100-UID batches, so a user on 100 lists costs about five searches (#6982).
   */
  public async getMyMailingLists(req: Request): Promise<{ mailingLists: MyMailingList[]; enrichmentFailed: boolean }> {
    // Get user identity from auth context
    const rawUsername = await getUsernameFromAuth(req);
    const username = rawUsername ? stripAuthPrefix(rawUsername) : null;
    const email = getEffectiveEmail(req);

    logger.debug(req, 'get_my_mailing_lists', 'Fetching mailing lists for current user', {
      username,
      has_email: !!email,
    });

    if (!username && !email) {
      return { mailingLists: [], enrichmentFailed: false };
    }

    // Query-service `tags` matches any exact tag. Max page size returns up to 1000
    // memberships per search; records may carry either or both identity tags (#6982).
    const identityTags = [email && `email:${email}`, username && `username:${username}`].filter((tag): tag is string => !!tag);
    // failOnPartial: a partial membership set would offer Join on lists the user already belongs
    // to, so a failed later page fails the request, like the list batches below.
    const members = await fetchAllQueryResources<MailingListMember>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MailingListMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'groupsio_member',
          tags: identityTags,
          page_size: String(QUERY_SERVICE_MAX_PAGE_SIZE),
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    // Deduplicate members by uid. The single OR-tag search returns each membership document once, so
    // this only guards against a document repeated in the results.
    const memberMap = new Map<string, MailingListMember>();
    for (const member of members) {
      memberMap.set(member.uid, member);
    }

    const allMembers = Array.from(memberMap.values());

    if (allMembers.length === 0) {
      return { mailingLists: [], enrichmentFailed: false };
    }

    logger.debug(req, 'get_my_mailing_lists', 'Found user memberships', {
      username,
      has_email: !!email,
      membership_count: allMembers.length,
    });

    // Preserve the old preference for a username match over an email-only match on the
    // same list, independently of the merged search order. Leave uses the selected UID.
    const membershipMap = new Map<string, MailingListMember>();
    for (const member of allMembers) {
      const existing = membershipMap.get(member.mailing_list_uid);
      if (username && existing?.username === username && member.username !== username) {
        continue;
      }
      membershipMap.set(member.mailing_list_uid, member);
    }

    // Fetch mailing list details in 100-UID batches. A batch that still fails after retries
    // rejects the whole request, so the dashboard shows its membership-error state instead of
    // silently dropping lists the user belongs to (#6982).
    const mailingListUids = Array.from(membershipMap.keys());
    const mailingListsByUid = await this.fetchMailingListsByUids(req, mailingListUids);

    const result: MyMailingList[] = [];
    for (const [uid, membership] of membershipMap) {
      const mailingList = mailingListsByUid.get(uid);
      // Deleted lists, or lists the caller cannot see, are skipped as before
      if (!mailingList) {
        continue;
      }
      result.push({
        ...mailingList,
        my_delivery_mode: membership.delivery_mode || MailingListMemberDeliveryMode.NORMAL,
        my_mod_status: membership.mod_status || MailingListMemberModStatus.NONE,
        my_member_uid: membership.uid,
      });
    }

    if (result.length < mailingListUids.length) {
      logger.debug(req, 'get_my_mailing_lists', 'Skipped memberships whose mailing list was not returned', {
        membership_count: mailingListUids.length,
        skipped_count: mailingListUids.length - result.length,
      });
    }

    // Enrich the committees array with committee names. The groupsio_mailing_list index
    // emits committees as { uid } only, so the Linked Groups column on the Me-lens table
    // was rendering empty tags. One batched committee-service query fills in the names.
    let enrichmentFailed = await this.enrichCommitteeNames(req, result);
    const markEnrichmentFailed = (): void => {
      enrichmentFailed = true;
    };

    // The Me Lens table still uses the parent service URL when available.
    // Addresses use the list's indexed domain, even when this lookup fails.
    const enrichedWithServices = await this.enrichWithServices(req, result, markEnrichmentFailed);

    // Enrich with project data (name, slug, logo, etc.)
    const mailingLists = await this.projectService.enrichWithProjectData(req, enrichedWithServices, undefined, markEnrichmentFailed);
    return { mailingLists, enrichmentFailed };
  }

  // ============================================
  // Mailing List Member Methods
  // ============================================

  /**
   * Fetches all members for a mailing list using query service
   */
  public async getMembers(req: Request, mailingListId: string, query: Record<string, unknown> = {}): Promise<MailingListMember[]> {
    const queryFilters = { ...query };
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'groupsio_member',
      tags: `mailing_list_uid:${mailingListId}`,
      page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
    };

    // The members UI treats this array as the complete, locally searchable roster. No per-member
    // access check: member edit rights are the list's writer relation, enforced once per mutation
    // by assertMemberWriteAccess, so reads stay free of permission calls at any roster size (#6420).
    return await fetchAllQueryResources<MailingListMember>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MailingListMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
  }

  /**
   * Fetches the count of members for a mailing list
   */
  public async getMembersCount(req: Request, mailingListId: string, query: Record<string, unknown> = {}): Promise<number> {
    const params = {
      ...query,
      type: 'groupsio_member',
      tags: `mailing_list_uid:${mailingListId}`,
    };

    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', params);

    return count;
  }

  /**
   * Fetches a single member by ID
   */
  public async getMemberById(req: Request, mailingListId: string, memberId: string, options?: { onEtag?: (etag: string) => void }): Promise<MailingListMember> {
    const path = `/groupsio/mailing-lists/${mailingListId}/members/${memberId}`;
    if (!options?.onEtag) {
      return await this.microserviceProxy.proxyRequest<MailingListMember>(req, 'LFX_V2_SERVICE', path, 'GET');
    }

    const upstream = await this.microserviceProxy.proxyRequestWithResponse<MailingListMember>(req, 'LFX_V2_SERVICE', path, 'GET');
    const etag = this.extractEtag(upstream.headers);
    if (etag !== undefined) {
      options.onEtag(etag);
    }
    return upstream.data;
  }

  /**
   * Creates a new member in a mailing list
   */
  public async createMember(req: Request, mailingListId: string, data: CreateMailingListMemberRequest): Promise<GroupsIOMemberResponse> {
    if (typeof data.email !== 'string' || !data.email.trim()) {
      throw ServiceValidationError.forField('email', 'A valid email is required', {
        operation: 'create_mailing_list_member',
        service: 'mailing_list_service',
      });
    }

    const grant = await this.assertMemberWriteAccess(req, mailingListId, data.email);

    if (grant === 'self') {
      if (this.isPrivilegedMemberPayload(data)) {
        // A self-service caller may only ever add themselves as a plain direct subscriber —
        // escalated fields require writer access, not merely matching your own email.
        await this.assertWriterAccess(req, mailingListId);
      } else {
        const mailingList = await this.getMailingListById(req, mailingListId);
        if (mailingList.audience_access !== MailingListAudienceAccess.PUBLIC) {
          await this.assertWriterAccess(req, mailingListId);
        }
      }
    }

    const newMember = await this.microserviceProxy.proxyRequest<GroupsIOMemberResponse>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/members`,
      'POST',
      undefined,
      data
    );

    logger.debug(req, 'create_mailing_list_member', 'Mailing list member created successfully', {
      mailing_list_uid: mailingListId,
      member_uid: newMember.id,
    });

    // Return the POST response immediately rather than blocking on query-service indexing
    // (up to 8s of poll wait) — the frontend just navigates away on success. See LFXV2-2712.
    return newMember;
  }

  /**
   * Updates an existing member
   */
  public async updateMember(
    req: Request,
    mailingListId: string,
    memberId: string,
    data: UpdateMailingListMemberRequest,
    ifMatch?: string
  ): Promise<MailingListMember> {
    const existingMember = await this.fetchMemberForMutation(req, mailingListId, memberId, 'update_mailing_list_member');
    const grant = await this.assertMemberWriteAccess(req, mailingListId, existingMember.email, existingMember.username);

    if (grant === 'self') {
      const escalatesModStatus = data.mod_status !== undefined && data.mod_status !== existingMember.mod_status;
      const isAlreadyPrivileged = existingMember.mod_status !== MailingListMemberModStatus.NONE || existingMember.member_type !== MailingListMemberType.DIRECT;
      if (escalatesModStatus || isAlreadyPrivileged) {
        // Self-service may only touch an already-plain record, and may not grant itself
        // moderator/owner status — both paths require writer access instead.
        await this.assertWriterAccess(req, mailingListId);
      }
    }

    // `data` is typed as UpdateMailingListMemberRequest but originates from req.body with no
    // runtime stripping — email is deliberately not part of that interface (immutable once
    // created), so forward only the fields the interface actually declares (#3211 review).
    const sanitizedData: UpdateMailingListMemberRequest = {
      name: data.name,
      organization: data.organization,
      job_title: data.job_title,
      delivery_mode: data.delivery_mode,
      mod_status: data.mod_status,
    };

    const updatedMember = await this.microserviceProxy.proxyRequest<MailingListMember>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/members/${memberId}`,
      'PUT',
      undefined,
      sanitizedData,
      this.ifMatchHeaders(ifMatch)
    );

    logger.debug(req, 'update_mailing_list_member', 'Mailing list member updated successfully', {
      mailing_list_uid: mailingListId,
      member_uid: memberId,
    });

    return updatedMember;
  }

  /**
   * Deletes a member
   */
  public async deleteMember(req: Request, mailingListId: string, memberId: string): Promise<void> {
    const existingMember = await this.fetchMemberForMutation(req, mailingListId, memberId, 'delete_mailing_list_member');
    await this.assertMemberWriteAccess(req, mailingListId, existingMember.email, existingMember.username);

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/groupsio/mailing-lists/${mailingListId}/members/${memberId}`, 'DELETE');

    logger.debug(req, 'delete_mailing_list_member', 'Mailing list member deleted successfully', {
      mailing_list_uid: mailingListId,
      member_uid: memberId,
    });

    // Poll the query service until the member is removed from the index
    await this.pollUntilResourceRemoved(req, 'delete_mailing_list_member', 'groupsio_member', 'member_uid', memberId, {
      mailing_list_uid: mailingListId,
      member_uid: memberId,
    });
  }

  /**
   * Renames a mailing list artifact: sets the display name shown in LFX. The Groups.io filename or link is never changed.
   * Requires writer access on the mailing list.
   */
  public async updateArtifactName(req: Request, mailingListId: string, artifactId: string, data: UpdateMailingListArtifactRequest): Promise<GroupsIOArtifact> {
    await this.assertWriterAccess(req, mailingListId, MAILING_LIST_ARTIFACT_WRITE_DENIED_MESSAGE);

    const artifact = await this.microserviceProxy.proxyRequest<GroupsIOArtifact>(
      req,
      'LFX_V2_SERVICE',
      `/groupsio/mailing-lists/${mailingListId}/artifacts/${artifactId}`,
      'PUT',
      undefined,
      { name: data.name }
    );

    logger.debug(req, 'update_mailing_list_artifact', 'Mailing list artifact renamed', { mailing_list_uid: mailingListId, artifact_id: artifactId });

    return artifact;
  }

  /**
   * Deletes a mailing list artifact from LFX. The record is soft deleted upstream and the message in Groups.io is untouched.
   * Requires writer access on the mailing list.
   */
  public async deleteArtifact(req: Request, mailingListId: string, artifactId: string): Promise<void> {
    await this.assertWriterAccess(req, mailingListId, MAILING_LIST_ARTIFACT_WRITE_DENIED_MESSAGE);

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/groupsio/mailing-lists/${mailingListId}/artifacts/${artifactId}`, 'DELETE');

    logger.debug(req, 'delete_mailing_list_artifact', 'Mailing list artifact deleted', { mailing_list_uid: mailingListId, artifact_id: artifactId });
  }

  /**
   * Allows the action when the caller has writer access on the mailing list, or when
   * targetEmail or targetUsername matches the caller's own authenticated identity
   * (self-service). Throws AuthorizationError (403) otherwise. Returns which grant applied
   * so callers can apply additional per-operation scoping to the self-service path.
   */
  private async assertMemberWriteAccess(
    req: Request,
    mailingListId: string,
    targetEmail: string | undefined,
    targetUsername?: string | undefined
  ): Promise<'self' | 'writer'> {
    // No self-service path while impersonating: the row would be the viewed person's own, and staff may only do admin work.
    if (isImpersonating(req)) {
      await this.assertWriterAccess(req, mailingListId);
      return 'writer';
    }

    const callerEmail = getEffectiveEmail(req);
    if (callerEmail && targetEmail && callerEmail === targetEmail.toLowerCase()) {
      return 'self';
    }

    // Same normalization as getMyMailingLists — strips the auth0|/authelia| prefix before comparing.
    const rawUsername = await getUsernameFromAuth(req);
    const callerUsername = rawUsername ? stripAuthPrefix(rawUsername) : null;
    if (callerUsername && targetUsername && callerUsername === targetUsername) {
      return 'self';
    }

    await this.assertWriterAccess(req, mailingListId);
    return 'writer';
  }

  /**
   * Requires writer access on the mailing list, regardless of caller identity. Throws
   * AuthorizationError (403) when the caller lacks it.
   */
  private async assertWriterAccess(
    req: Request,
    mailingListId: string,
    message = 'You do not have permission to manage this mailing list member'
  ): Promise<void> {
    const canWrite = await this.accessCheckService.checkSingleAccessStrict(req, {
      resource: 'groupsio_mailing_list',
      id: mailingListId,
      access: 'writer',
    });

    if (!canWrite) {
      throw new AuthorizationError(message, {
        operation: 'assert_member_write_access',
        service: 'mailing_list_service',
      });
    }
  }

  /**
   * True when a member payload requests anything beyond a plain direct subscription — fields
   * a self-service caller must never be able to set on their own record.
   */
  private isPrivilegedMemberPayload(data: { mod_status?: MailingListMemberModStatus; member_type?: MailingListMemberType }): boolean {
    return (
      (!!data.mod_status && data.mod_status !== MailingListMemberModStatus.NONE) || (!!data.member_type && data.member_type !== MailingListMemberType.DIRECT)
    );
  }

  /**
   * Reads the revision (ETag) of a source record. The caller already has the record from the index, so a failed read only means
   * the edit goes out without `If-Match` (unconditional, as before) rather than failing a read that otherwise worked.
   */
  private async readEtag(req: Request, path: string, operation: string, metadata: Record<string, unknown>): Promise<string | undefined> {
    try {
      const upstream = await this.microserviceProxy.proxyRequestWithResponse<unknown>(req, 'LFX_V2_SERVICE', path, 'GET');
      return this.extractEtag(upstream.headers);
    } catch (error) {
      logger.warning(req, operation, 'ETag read failed; the edit will not be conditional', { ...metadata, err: error });
      return undefined;
    }
  }

  private extractEtag(headers: Record<string, string> | undefined): string | undefined {
    const etag = headers?.[HTTP_HEADERS.ETAG.toLowerCase()] ?? headers?.[HTTP_HEADERS.ETAG];
    return etag === undefined || etag === '' ? undefined : etag;
  }

  /** The `If-Match` header for an update. A weak `W/"…"` value is Express's body hash, not a revision, so it is dropped. */
  private ifMatchHeaders(ifMatch: string | undefined): Record<string, string> | undefined {
    const etag = ifMatch?.trim();
    return etag && !etag.startsWith('W/') ? { [HTTP_HEADERS.IF_MATCH]: etag } : undefined;
  }

  /**
   * Fetches a member for an update/delete and verifies it actually belongs to mailingListId —
   * guards against a confused-deputy call where the URL's mailingListId and the member's own
   * mailing list diverge. The upstream single-GET response carries no mailing_list_uid, so
   * membership is verified against the query-service index instead, whose documents are tagged
   * with both member_uid and mailing_list_uid (linuxfoundation/lfx-self-serve-ops#955).
   */
  private async fetchMemberForMutation(req: Request, mailingListId: string, memberId: string, operation: string): Promise<GroupsIOMemberResponse> {
    const [member, membership] = await Promise.all([
      this.microserviceProxy.proxyRequest<GroupsIOMemberResponse>(req, 'LFX_V2_SERVICE', `/groupsio/mailing-lists/${mailingListId}/members/${memberId}`, 'GET'),
      this.microserviceProxy.proxyRequest<QueryServiceResponse<MailingListMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'groupsio_member',
        tags_all: [`member_uid:${memberId}`, `mailing_list_uid:${mailingListId}`],
      }),
    ]);

    if (!membership.resources?.length) {
      logger.debug(req, operation, 'Member not found on mailing list index', {
        mailing_list_uid: mailingListId,
        member_uid: memberId,
      });
      throw new ResourceNotFoundError('Mailing List Member', memberId, { operation, service: 'mailing_list_service' });
    }

    return member;
  }

  // ============================================
  // Private Polling Helpers
  // ============================================

  private async pollUntilResourceIndexed<T>(
    req: Request,
    operation: string,
    type: string,
    tagKey: string,
    tagValue: string,
    metadata: Record<string, unknown>,
    isCurrent?: (resource: T) => boolean
  ): Promise<T | null> {
    return pollUntilIndexed<T>({
      req,
      operation,
      pollFn: async () => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<T>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type,
          tags: `${tagKey}:${tagValue}`,
        });
        const resource = resources.length > 0 ? resources[0].data : null;
        return resource && (!isCurrent || isCurrent(resource)) ? resource : null;
      },
      metadata,
    });
  }

  private async pollUntilResourceRemoved(
    req: Request,
    operation: string,
    type: string,
    tagKey: string,
    tagValue: string,
    metadata: Record<string, unknown>
  ): Promise<void> {
    const removed = await pollEndpoint({
      req,
      operation,
      pollFn: async () => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<unknown>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type,
          tags: `${tagKey}:${tagValue}`,
        });
        return resources.length === 0;
      },
      metadata,
    });

    if (!removed) {
      logger.warning(req, operation, 'Resource not yet removed from query index', metadata);
    }
  }

  // ============================================
  // Private Enrichment Methods
  // ============================================

  /**
   * Enriches mailing lists with service details
   * @description Fetches service data for mailing lists based on service_uid
   */
  private async enrichWithServices<T extends GroupsIOMailingList>(req: Request, mailingLists: T[], onBatchFailure?: () => void): Promise<T[]> {
    // Get unique service UIDs from all mailing lists
    const uniqueServiceUids = [...new Set(mailingLists.filter((ml) => ml.service_uid).map((ml) => ml.service_uid))];

    if (uniqueServiceUids.length === 0) {
      return mailingLists;
    }

    logger.debug(req, 'enrich_mailing_list_services', 'Enriching mailing lists with service data', {
      unique_service_count: uniqueServiceUids.length,
      mailing_list_count: mailingLists.length,
    });

    // Fetch services in 100-UID batches. The `type` filter keeps out the service-settings and
    // mailing-list documents that also carry a `service_uid:` tag. A failed batch only leaves
    // those lists without service details (#6982).
    const batches = chunkArray(uniqueServiceUids, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE);

    const batchResults = await Promise.all(
      batches.map((batch) =>
        fetchAllQueryResources<GroupsIOService>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOService>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'groupsio_service',
              tags: batch.map((uid) => `service_uid:${uid}`),
              // page_size must exceed the batch: query-service emits a page_token whenever hits == page_size
              page_size: String(batch.length + 1),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        ).catch((error) => {
          logger.warning(req, 'enrich_mailing_list_services', 'Batched service fetch failed; continuing without service data', {
            batch_size: batch.length,
            err: error,
          });
          onBatchFailure?.();
          return [];
        })
      )
    );

    const serviceMap = new Map<string, GroupsIOService>();
    for (const service of batchResults.flat()) {
      if (service?.uid) {
        serviceMap.set(service.uid, service);
      }
    }

    // Add service to each mailing list
    return mailingLists.map((ml) => {
      if (!ml.service_uid) {
        return ml;
      }

      const service = serviceMap.get(ml.service_uid);
      if (!service) {
        return ml;
      }

      return {
        ...ml,
        service,
      };
    });
  }

  /**
   * Fetches mailing lists by UID in batches of {@link QUERY_SERVICE_FILTERS_OR_BATCH_SIZE}, one
   * query-service search per batch, keyed by list UID. Fails closed: a batch that still fails after
   * `fetchAllQueryResources`' retries rejects, because a partial answer would hide lists the user
   * belongs to. UIDs with no visible document are simply absent from the map.
   */
  private async fetchMailingListsByUids(req: Request, uids: string[]): Promise<Map<string, GroupsIOMailingList>> {
    const batches = chunkArray(uids, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE);

    logger.debug(req, 'get_my_mailing_lists', 'Fetching mailing lists in batches', {
      list_count: uids.length,
      batch_count: batches.length,
    });

    const batchResults = await Promise.all(
      batches.map((batch) =>
        fetchAllQueryResources<GroupsIOMailingList>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'groupsio_mailing_list',
              tags: batch.map((uid) => `groupsio_mailing_list_uid:${uid}`),
              // page_size must exceed the batch: query-service emits a page_token whenever hits == page_size
              page_size: String(batch.length + 1),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    );

    const mailingListsByUid = new Map<string, GroupsIOMailingList>();
    for (const mailingList of batchResults.flat()) {
      if (mailingList?.uid) {
        mailingListsByUid.set(mailingList.uid, mailingList);
      }
    }
    return mailingListsByUid;
  }

  /**
   * Enriches mailing-list committee references with committee names. Collects all unique
   * committee UIDs across the given lists and fetches them in one batched query-service call
   * (chunked at QUERY_SERVICE_FILTERS_OR_BATCH_SIZE UIDs), then mutates each list's `committees`
   * entries in place with the resolved name. Returns true if any batch failed, so callers
   * can distinguish degraded results from groups that are genuinely unavailable.
   */
  private async enrichCommitteeNames(req: Request, lists: GroupsIOMailingList[]): Promise<boolean> {
    const uniqueCommitteeUids = Array.from(
      new Set(
        lists
          .flatMap((ml) => ml.committees ?? [])
          .map((c) => c?.uid)
          .filter((uid): uid is string => !!uid)
      )
    );
    if (uniqueCommitteeUids.length === 0) return false;

    const batches = chunkArray(uniqueCommitteeUids, QUERY_SERVICE_FILTERS_OR_BATCH_SIZE);

    const batchResults = await Promise.all(
      batches.map((batch) =>
        fetchAllQueryResources<{ uid: string; name: string }>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string; name: string }>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'committee',
              filters_or: batch.map((uid) => `uid:${uid}`),
              page_size: 500,
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        ).catch((error) => {
          logger.warning(req, 'enrich_committee_names', 'Batched committee fetch failed, names left unset', {
            batch_size: batch.length,
            err: error,
          });
          return null;
        })
      )
    );

    const lookupFailed = batchResults.includes(null);
    const nameByUid = new Map<string, string>();
    for (const committee of batchResults.flat()) {
      if (committee?.uid && committee?.name) {
        nameByUid.set(committee.uid, committee.name);
      }
    }

    if (nameByUid.size === 0) return lookupFailed;

    for (const ml of lists) {
      if (!ml.committees || ml.committees.length === 0) continue;
      ml.committees = ml.committees.map((c) => {
        const name = c?.uid ? nameByUid.get(c.uid) : undefined;
        return name ? { ...c, name } : c;
      });
    }

    logger.debug(req, 'enrich_committee_names', 'Committee names attached to mailing lists', {
      unique_committees: uniqueCommitteeUids.length,
      resolved: nameByUid.size,
    });
    return lookupFailed;
  }

  private async queryServicesByProject(req: Request, projectUid: string, options?: ApiRequestOptions): Promise<GroupsIOService[]> {
    return fetchAllQueryResources<GroupsIOService>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOService>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        { type: 'groupsio_service', tags: `project_uid:${projectUid}`, ...(pageToken && { page_token: pageToken }) },
        undefined,
        undefined,
        options
      )
    );
  }
}
