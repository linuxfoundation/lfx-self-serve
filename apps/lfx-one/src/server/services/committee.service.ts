// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  ACCESS_CHECK_BATCH_SIZE,
  CHAT_WEBHOOK_URL_MAX_LENGTH,
  DOCUMENT_DELETE_TYPES,
  DOCUMENT_UPDATE_TYPES,
  DOCUMENT_UPSTREAM_PATH_SEGMENTS,
  MEMBER_IMPORT_BULK_TIMEOUT_MS,
  PENDING_APPLICATION_DISCOVERY_TIMEOUT_MS,
  QUERY_SERVICE_MAX_PAGE_SIZE,
  SLACK_INCOMING_WEBHOOK_URL_PATTERN,
  UUID_REGEX,
  COMMITTEE_INVITE_ACCOUNT_RECONCILE_SERVER_BUDGET_MS,
  COMMITTEE_INVITE_CONCURRENCY,
} from '@lfx-one/shared/constants';
import { CommitteeMemberRole, CommitteeMemberStatus } from '@lfx-one/shared/enums';
import {
  AcceptCommitteeInviteRequest,
  ApiRequestOptions,
  Committee,
  CommitteeCreateData,
  CommitteeDocument,
  CommitteeInvite,
  CommitteeInviteAccountReconcileResponse,
  CommitteeJoinApplication,
  CommitteeMember,
  CommitteeMemberBulkCreateResult,
  CommitteeOrganizationReference,
  CommitteeSettingsData,
  CommitteeUpdateData,
  CommitteeUser,
  AuditUserProfile,
  CommitteeDocumentQueryResult,
  CommitteeMailingListRef,
  CreateCommitteeDocumentRequest,
  CreateCommitteeInviteRequest,
  CreateCommitteeJoinApplicationRequest,
  ApproveCommitteeJoinApplicationRequest,
  RejectCommitteeJoinApplicationRequest,
  CreateCommitteeMemberRequest,
  DirectoryLookupOptions,
  GroupsIOMailingList,
  ManagedPendingApplication,
  MyCommittee,
  MyPendingApplication,
  PendingCommitteeInviteForOrg,
  PendingInvitation,
  Project,
  ProjectDocumentType,
  ProjectSettings,
  QueryServiceCountResponse,
  QueryServiceResponse,
  UpdateDocumentRequest,
  UploadCommitteeDocumentRequest,
  UpstreamDocumentRecord,
  UserSearchResult,
} from '@lfx-one/shared/interfaces';
import { canGroupGrantSocialListening, invitationRequiresOrganization, maskEmailForLogs, splitDisplayName } from '@lfx-one/shared/utils';
import { Request } from 'express';
import FormData from 'form-data';

import { AuthorizationError, ConflictError, MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { buildDocumentUpdateBody } from '../helpers/document-update.helper';
import { isServerFeatureEnabled, ServerFeatureFlag } from '../helpers/server-feature-flag.helper';
import { pollEndpoint } from '../helpers/poll-endpoint.helper';
import { fetchAllQueryResources, FetchAllQueryResourcesOptions } from '../helpers/query-service.helper';
import { BatchDeadlineExceededError, settleInBatches } from '../helpers/settle-in-batches.helper';
import { logger } from '../services/logger.service';
import { generateM2MToken } from '../utils/m2m-token.util';
import { resolveAuditUserDisplayName, getUsernameFromAuth, isImpersonating, getEffectiveEmail, getEffectiveUsername } from '../utils/auth-helper';
import { AccessCheckService } from './access-check.service';
import { ETagService } from './etag.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';

/** Upstream response shape for committee folders */
interface CommitteeFolder {
  uid: string;
  committee_uid?: string;
  name: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional records. */
  created_by_username?: string;
  created_at?: string;
  updated_at?: string;
}

/** Upstream response shape for committee links */
interface CommitteeLink {
  uid: string;
  committee_uid?: string;
  name: string;
  url?: string;
  description?: string;
  folder_uid?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional records. */
  created_by_username?: string;
  created_at?: string;
  updated_at?: string;
}

/** Upstream response shape for committee document file uploads */
interface CommitteeDocumentUpstreamResponse {
  uid: string;
  name: string;
  file_name: string;
  file_size: number;
  content_type: string;
  description?: string;
  /** The folder the file sits in; absent at the root. */
  folder_uid?: string;
  committee_uid?: string;
  created_at?: string;
  updated_at?: string;
  created_by?: AuditUserProfile;
  /** Legacy flat username field; retained for transitional records. */
  uploaded_by_username?: string;
}

/**
 * Service for handling committee business logic
 */
export class CommitteeService {
  /**
   * Budget for the post-acceptance membership confirmation. `pollEndpoint` probes immediately and
   * sleeps only between attempts, so an already-propagated tuple costs one round trip and the
   * worst case adds (attempts - 1) * delay ≈ 2 s. Deliberately shorter than a guarantee would
   * need: anything slower is absorbed by the committee view rather than by holding this open.
   */
  private static readonly membershipConfirmMaxAttempts = 5;
  private static readonly membershipConfirmDelayMs = 500;

  private accessCheckService: AccessCheckService;
  private etagService: ETagService;
  private microserviceProxy: MicroserviceProxyService;
  private projectService: ProjectService;

  public constructor() {
    this.accessCheckService = new AccessCheckService();
    this.microserviceProxy = new MicroserviceProxyService();
    this.etagService = new ETagService();
    this.projectService = new ProjectService();
  }

  /**
   * Fetches all committees based on query parameters. `skipMailingListEnrichment` bypasses the
   * batched `groupsio_mailing_list` lookup below for callers that only need identity/project/writer
   * fields and never render
   * `has_mailing_list` — every such call otherwise paid for a query-service round trip whose
   * result was immediately discarded. `requireComplete` enables failOnPartial: a later-page failure
   * throws instead of returning a truncated list when absence/uniqueness must be authoritative.
   */
  public async getCommittees(
    req: Request,
    query: Record<string, any> = {},
    options: { skipMailingListEnrichment?: boolean; requireComplete?: boolean } = {}
  ): Promise<Committee[]> {
    const queryFilters = { ...query };
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'committee',
    };

    // For scoped requests (tags=project_uid:<uid> or parent=committee:<uid>), the
    // upstream query service has already enforced listing visibility — applying a
    // secondary access check here would silently drop listable committees from the
    // project dashboard or child-committee views. Click-time access is still enforced
    // by GET /committees/:id. Unscoped (cross-project) calls keep the access filter
    // so personal "my-relevant" listings remain scoped to public/writer/member
    // committees.
    const tags = query['tags'];
    const parent = query['parent'];
    const hasProjectUidTag =
      (typeof tags === 'string' && tags.split(',').some((t) => t.trim().startsWith('project_uid:'))) ||
      (Array.isArray(tags) && tags.some((t) => typeof t === 'string' && t.startsWith('project_uid:')));
    const hasScopedParent = typeof parent === 'string' && parent.startsWith('committee:');
    const isScopedListing = hasProjectUidTag || hasScopedParent;

    logger.debug(req, 'get_committees', 'Fetching committees', {
      is_scoped_listing: isScopedListing,
    });

    let committees = await fetchAllQueryResources<Committee>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      options.requireComplete ? { failOnPartial: true } : undefined
    );

    // Enrich with mailing-list presence via batched queries (OR-tag semantics, chunked at 100 UIDs).
    // total_members is already indexed by the committee-service as part of
    // CommitteeBaseWithReadonlyAttributes — no separate per-committee count call needed.
    const committeeUids = committees.map((c) => c.uid).filter(Boolean);
    const committeesWithMailingList =
      options.skipMailingListEnrichment || committeeUids.length === 0
        ? new Map<string, CommitteeMailingListRef[]>()
        : await this.getCommitteesWithMailingList(req, committeeUids);

    committees = committees.map((committee) => ({
      ...committee,
      total_members: committee.total_members ?? 0,
      // Omit rather than default to false when the lookup was skipped — false means a confirmed
      // absence, and no lookup ran to confirm one.
      // Flag only — never the list refs. This response also feeds the project/foundation All Groups
      // tables that non-members can view, and a ref would expose a private list's uid/name/title.
      // `getMyCommittees` attaches the refs because its rows are the caller's own memberships.
      ...(options.skipMailingListEnrichment ? {} : { has_mailing_list: committeesWithMailingList.has(committee.uid) }),
    }));

    // Add writer access field (used by the access filter below and consumed by the UI)
    committees = await this.accessCheckService.addAccessToResources(req, committees, 'committee');

    if (!isScopedListing) {
      // Unscoped (cross-project) listings: scope to committees the caller can act on
      // (public, writer, or explicit member). This is an access filter, not a visibility
      // filter — the query service already controls listing visibility upstream. We keep
      // it here so personal "my-relevant" cross-project results stay focused.
      const myUids = await this.getMyCommitteeUids(req);
      const totalBefore = committees.length;

      committees = committees.filter((c) => c.public || c.writer === true || myUids.has(c.uid));

      if (committees.length < totalBefore) {
        logger.debug(req, 'get_committees', 'Filtered committees outside caller access scope', {
          filtered_out: totalBefore - committees.length,
          total: totalBefore,
        });
      }
    }

    return committees.map((c) => this.stripChatWebhookUrl(c));
  }

  /**
   * Fetches the count of committees based on query parameters
   */
  public async getCommitteesCount(req: Request, query: Record<string, any> = {}): Promise<number> {
    const params = {
      ...query,
      type: 'committee',
    };

    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', params);

    return count;
  }

  /**
   * Direct-FGA-grant committees for the create picker's default tree — NOT a full enumeration.
   * Mirrors `ProjectService.getDirectGrantProjects`: `filter_grants=direct` narrows the
   * query-service result set to the caller's own direct tuples before any access-check runs.
   * Filtered to `writer === true` — this method exists for the create picker only, so the
   * broader "public || writer || member" semantics `getCommittees` applies for its other
   * (unscoped-listing) callers don't apply here. Strict, as {@link getCreatableCommittees} explains.
   */
  public async getDirectGrantCommittees(req: Request): Promise<Committee[]> {
    return this.getCreatableCommittees(req, { filter_grants: 'direct' });
  }

  /**
   * The committees matching `filters` that the caller can write to, for the create picker: its
   * default tree (`filter_grants=direct`) and a row's sub-items (`tags=project_uid:<uid>` or
   * `parent=committee:<uid>`). Unlike `getCommittees`, it reads every page and checks writer access
   * strictly: a listing page or an access check that fails rejects instead of reading as "not a
   * writer". The picker shows an empty answer as nothing to create under, so an unverified answer
   * must not look like one.
   */
  public async getCreatableCommittees(req: Request, filters: Record<string, string>): Promise<Committee[]> {
    const resources = await fetchAllQueryResources<Committee>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...filters,
          type: 'committee',
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
    const access = await this.accessCheckService.checkAccessStrict(
      req,
      resources.map((committee) => ({ resource: 'committee', id: committee.uid, access: 'writer' }))
    );
    return resources
      .filter((committee) => access.get(`${committee.uid}#writer`) === true)
      .map((committee) => this.stripChatWebhookUrl({ ...committee, writer: true }));
  }

  /**
   * Type-ahead committee search for the create picker, filtered to `writer === true` after a
   * per-page batch access-check — inherited access is evaluated here (unlike
   * `filter_grants=direct`), so a committee writer via inheritance is found through search even
   * when the direct-grant tree under-shows them.
   *
   * Keeps paging through raw name matches until either `pageSize` permitted results have been
   * collected or upstream pages run out, bounded by a small page cap. A single unchecked page
   * would silently miss an inherited-writer match on page 2+ behind a run of visible-but-non-writable
   * matches on page 1 — exactly the scenario this method exists to reach.
   */
  public async searchCreatableCommittees(req: Request, searchQuery: string, pageSize: number = 20): Promise<Committee[]> {
    // Bounds the raw-match scan (5 pages × page_size) so a generic search term can't turn this
    // into an unbounded crawl — still vastly better than the single-page cutoff this replaces.
    const SEARCH_PAGE_LIMIT = 5;
    const permitted: Committee[] = [];
    let pageToken: string | undefined;
    let pagesFetched = 0;

    logger.debug(req, 'search_creatable_committees', 'Scanning name matches for creatable committees', { page_size: pageSize, page_limit: SEARCH_PAGE_LIMIT });

    do {
      const { resources, page_token } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        {
          type: 'committee',
          name: searchQuery,
          page_size: pageSize,
          ...(pageToken && { page_token: pageToken }),
        }
      );
      pagesFetched++;

      const committees = await this.accessCheckService.addAccessToResources(
        req,
        resources.map((resource) => resource.data),
        'committee'
      );
      permitted.push(...committees.filter((c) => c.writer === true));
      pageToken = page_token;
    } while (pageToken && permitted.length < pageSize && pagesFetched < SEARCH_PAGE_LIMIT);

    if (pageToken && pagesFetched >= SEARCH_PAGE_LIMIT) {
      logger.warning(req, 'search_creatable_committees', 'Hit the search page cap with more pages remaining', {
        pages_fetched: pagesFetched,
        permitted_count: permitted.length,
      });
    }

    return permitted.slice(0, pageSize).map((c) => this.stripChatWebhookUrl(c));
  }

  /**
   * Resolves a committee route param to a UID. UUIDs pass through; anything else is treated as an
   * `sso_group_name` vanity slug and looked up via query-service (same tag the public group page
   * uses — GH-2072 / LFXV2-2012).
   *
   * Authorization depends on the caller's `req.bearerToken`:
   * - Authenticated `GET /api/committees/:id` keeps the user token, so query-service FGA filtering
   *   applies. A project admin who is not a group member still sees committees they can view; a
   *   private group they cannot view resolves as not found rather than leaking existence.
   * - Public `GET /public/api/groups/:id` swaps in an M2M token before calling this; privacy is
   *   enforced afterwards by rejecting `!committee.public`.
   *
   * Must run before proxying `GET /committees/{uid}` — Heimdall authorizes `committee:{id}#viewer`
   * using the path capture, and every FGA tuple is keyed by UID, not slug.
   *
   * @param options.operation Logger / error operation name (defaults to `resolve_committee_uid`)
   * @param options.service Error `service` field (defaults to `committee_service`)
   * @param options.path Error `path` field (defaults to `/committees/${id}`)
   * @param options.resourceType Not-found resource label (defaults to `Committee`; public groups pass `Group`)
   */
  public async resolveCommitteeUid(
    req: Request,
    id: string,
    options: { operation?: string; service?: string; path?: string; resourceType?: string } = {}
  ): Promise<string> {
    const operation = options.operation ?? 'resolve_committee_uid';
    const service = options.service ?? 'committee_service';
    const resourceType = options.resourceType ?? 'Committee';
    const path = options.path ?? `/committees/${id}`;

    if (UUID_REGEX.test(id)) {
      return id;
    }

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      type: 'committee',
      tags: `sso_group_name:${id.toLowerCase()}`,
      page_size: 1,
    });

    const committeeUid = resources[0]?.data?.uid;
    if (!committeeUid) {
      throw new ResourceNotFoundError(resourceType, id, { operation, service, path });
    }

    logger.debug(req, operation, 'Resolved slug to UID', { slug: id, committee_uid: committeeUid });
    return committeeUid;
  }

  /**
   * Fetches a single committee by ID.
   *
   * @param options.includeMembership When true, enriches the response with the caller's
   *   `my_role` / `my_member_uid` resolved via a username-tagged membership query. Costs
   *   one or more extra `/query/resources` calls (typically one — paginates only if upstream
   *   returns >50 matching rows for the caller, which should be rare for a single committee),
   *   so default is `false`. Enable only on user-facing reads (e.g. the GET /committees/:id
   *   controller), not on internal validation reads (member CRUD, meeting fan-out) where
   *   the caller-membership fields are unused.
   * @param options.includeProjectMetadata When true, enriches the response with `project_name`,
   *   `project_slug`, `is_foundation`, `parent_project_uid`, and `project_logo_url` via
   *   `ProjectService.enrichWithProjectData`. Costs one extra upstream project fetch
   *   (de-duplicated/batched), so default is `false`. Enable only on user-facing reads
   *   that need slug-based navigation (e.g. the GET /committees/:id controller for the
   *   detail page's Parent Project link). Internal callers (existence checks, meeting
   *   fan-out, member CRUD) should leave this off — they don't use these fields.
   * @param options.includeInheritedPermissions When true, enriches the response with
   *   `inherited_writers` / `inherited_auditors` — the manage/review grants the committee
   *   inherits from its project/foundation ancestry, so the members roster can label
   *   inherited managers correctly (see LFXV2-2059). Walks the project ancestry (up to
   *   `MAX_DEPTH` levels) making two parallel upstream reads per level — 2-4 calls for the
   *   typical 1-2-level hierarchy. Best-effort (a level the caller can't read contributes
   *   nothing and never blocks the fetch), so default is `false`. Enable only on the
   *   user-facing detail read (GET /committees/:id).
   * @param options.includeAuditor When true, adds a caller-scoped `auditor` boolean via a strict
   *   `committee#auditor` access check (GH-2407) — `writer === true` short-circuits to `true`, and a failed check omits the field.
   * @param options.strictWriter When true, resolves `writer` with a strict access check that propagates an
   *   upstream failure instead of degrading to `writer: false`, so a caller can tell "couldn't verify" from
   *   "no access" (#5731; mirrors the project detail read's `strict_writer`).
   * @param options.requestOptions Per-request `ApiRequestOptions` (e.g. an M2M `bearerToken`)
   *   forwarded to the base committee fetch and settings lookup only. Every other sub-fetch always
   *   runs under the caller's own `req.bearerToken` regardless of this option: `addAccessToResource`
   *   and `getCallerMembership` because access/membership must never be evaluated under an M2M
   *   identity, and `getInheritedPermissions` / `getMailingListCountByCommittee` /
   *   `enrichWithProjectData` simply haven't needed it yet. A caller combining `requestOptions`
   *   with `includeInheritedPermissions`, `includeMailingListStatus`, or `includeProjectMetadata`
   *   gets a mixed-identity result — those fields reflect the caller's own access, not the M2M
   *   identity's (#1903). Nested inside `options` (unlike {@link getCommitteeMembers}'s trailing
   *   positional `requestOptions`) because this method already has an options bag for the
   *   `include*` flags; `getCommitteeMembers` has no equivalent bag to nest into without
   *   conflating identity with `fetchOptions`'s pagination-only `FetchAllQueryResourcesOptions`
   *   (see that method's own doc comment). Callers should not read anything into the difference
   *   beyond "match whichever shape the target method already exposes."
   */
  public async getCommitteeById(
    req: Request,
    committeeId: string,
    options: {
      includeMembership?: boolean;
      includeProjectMetadata?: boolean;
      includeInheritedPermissions?: boolean;
      /** When true, a settings-service failure throws instead of silently returning {}. Use on
       *  write paths (e.g. accept invite) where an unknown business_email_required must not
       *  be treated as false (fail-closed). */
      throwOnSettingsError?: boolean;
      includeMailingListStatus?: boolean;
      includeAuditor?: boolean;
      strictWriter?: boolean;
      requestOptions?: ApiRequestOptions;
    } = {}
  ): Promise<Committee> {
    // `/committees/{uid}` (get-committee-base) does NOT reliably populate
    // `has_mailing_list` in practice, despite an illustrative example in the
    // upstream OpenAPI spec suggesting otherwise (verified false against 5/5
    // prod committees, including ones with real, populated mailing lists —
    // LFXV2-2914). Compute it the same way the query-service-backed list
    // endpoints (getCommittees/getMyCommittees) do: a direct count against
    // the mailing-list index.
    const rawCommittee = await this.microserviceProxy.proxyRequest<Committee>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}`,
      'GET',
      undefined,
      undefined,
      undefined,
      options.requestOptions
    );

    if (!rawCommittee) {
      throw new ResourceNotFoundError('Committee', committeeId, {
        operation: 'get_committee_by_id',
        service: 'committee_service',
        path: `/committees/${committeeId}`,
      });
    }

    // chat_webhook_url does not live on the base committee resource (see LFXV2-3094 below), but
    // strip it defensively anyway before it can flow into the access-check merge, project-metadata
    // enrichment, or the HTTP response — a no-op today, cheap insurance if that ever changes.
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- intentional strip, not a read */
    const { chat_webhook_url: _baseChatWebhookUrl, ...committee } = rawCommittee as Committee & { chat_webhook_url?: string | null };

    // Fetch settings, optional caller membership, access, optional inherited
    // (parent-project) permissions, and optional mailing-list status in parallel.
    const [settings, membership, withAccess, inheritedPermissions, mlCount] = await Promise.all([
      this.getCommitteeSettings(req, committeeId, { throwOnError: options.throwOnSettingsError, requestOptions: options.requestOptions }),
      options.includeMembership ? this.getCallerMembership(req, committeeId) : Promise.resolve(null),
      options.strictWriter
        ? this.accessCheckService
            .checkSingleAccessStrict(req, { resource: 'committee', id: committee.uid, access: 'writer' })
            .then((writer) => ({ ...committee, writer }))
        : this.accessCheckService.addAccessToResource(req, committee, 'committee'),
      options.includeInheritedPermissions ? this.getInheritedPermissions(req, committee.project_uid) : Promise.resolve(null),
      options.includeMailingListStatus ? this.getMailingListCountByCommittee(req, committeeId) : Promise.resolve(null),
    ]);

    // has_chat_webhook is upstream's raw wire field (settings.has_chat_webhook) — read into
    // has_slack_webhook below, then excluded from the spread so it doesn't ride out on the
    // response undeclared (Committee has no has_chat_webhook field of its own).
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- intentional strip, not a read */
    const { has_chat_webhook: _hasChatWebhook, ...settingsForResponse } = settings;

    const merged = {
      ...withAccess,
      ...settingsForResponse,
      // Upstream omits `total_members` when it is 0; default it as the list endpoints do, so a
      // caller who cannot read the roster sees 0 rather than an unknown count.
      total_members: committee.total_members ?? 0,
      ...(membership && { my_role: membership.role, my_member_uid: membership.member_uid }),
      ...(inheritedPermissions && { inherited_writers: inheritedPermissions.writers, inherited_auditors: inheritedPermissions.auditors }),
      ...(mlCount !== null && { has_mailing_list: mlCount > 0 }),
      // Upstream (lfx-v2-committee-service PR #179 / LFXV2-3094) computes this server-side from
      // chat_webhook_url and never returns the raw URL on any read — settings.chat_webhook_url is
      // always undefined here, so has_chat_webhook is the only real signal a read ever gets.
      has_slack_webhook: settings.has_chat_webhook === true,
    };

    // Opt-in caller-scoped `auditor` (GH-2407). Strip any same-named upstream field first —
    // `withAccess` spreads the raw committee, so without this a raw value would leak through when
    // the option is absent or the strict check below fails (undefined = "unknown", never raw).
    // Assigned after the merge so no upstream field can override it; `writer` implies auditor per
    // the FGA model, so writers skip the second check.
    delete merged.auditor;
    if (options.includeAuditor) {
      const auditor =
        withAccess.writer === true
          ? true
          : await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'committee', id: committeeId, access: 'auditor' }).catch((error) => {
              logger.warning(req, 'get_committee_by_id', 'auditor check failed, skipping field', { committee_uid: committeeId, err: error });
              // undefined, not false — a failed check is "unknown", never a false denial.
              return undefined;
            });
      if (auditor !== undefined) {
        merged.auditor = auditor;
      }
    }

    // `settingsForResponse` above is stripped only of `has_chat_webhook` (the raw upstream signal
    // has_slack_webhook is derived from) — chat_webhook_url itself is stopped from leaking by
    // stripChatWebhookUrl below, applied to the fully-merged response either way.
    if (!options.includeProjectMetadata) {
      return this.stripChatWebhookUrl(merged);
    }

    // Enrich with project metadata so the UI can resolve project_uid -> project_slug for navigation.
    const [enriched] = await this.projectService.enrichWithProjectData(req, [merged]);
    return this.stripChatWebhookUrl(enriched);
  }

  /**
   * A single plain GET, not a `getCommitteeById` call with the rest discarded: a caller reaching
   * only for the base record (e.g. weekly-brief.service.ts's `buildCurrentActivity`, which reads
   * `category` for its governance gate and then passes this same resolved committee into
   * `CommitteeActivityService.getCommitteeActivity` so that method doesn't pay an identical second
   * fetch for a committee the caller already has) shouldn't pay `getCommitteeById`'s default-options
   * cost of three upstream calls — base GET, settings, and an access-check — for data it throws
   * away. `undefined` here means upstream resolved with no body at all — an empty body (which
   * `ApiClientService.executeRequest` parses to `null` via `text ? JSON.parse(text) : null`) — NOT
   * "committee not found": a genuine 404 or other upstream error status throws a `MicroserviceError`
   * out of `proxyRequest` before this method ever gets a value to return, same as `getCommitteeById`'s
   * own upstream call. Deliberately doesn't catch that throw and normalize it to `undefined` —
   * existing callers of `getCommitteeById` already have their own not-found handling for the
   * write/detail paths that need it; a caller reaching only for the base record has nothing to write
   * to and no detail page to 404, so leaving the throw uncaught keeps that decision (log and degrade,
   * or propagate) with the caller instead of forcing one.
   *
   * Still runs the result through `stripChatWebhookUrl` — this is a public read path returning a raw
   * upstream fetch, exactly the shape that helper's own doc comment says must be enrolled so
   * `Committee.has_slack_webhook`'s "never returned by any read" invariant holds everywhere, not just
   * the two hand-audited call sites its docblock predates this method by.
   *
   * @param requestOptions Per-request `ApiRequestOptions` (e.g. an M2M `bearerToken`) forwarded to
   *   this single GET. Omit to use the caller's own `req.bearerToken`. Trailing positional parameter
   *   (matching {@link getCommitteeMembers}, not `getCommitteeById`'s nested `options.requestOptions`)
   *   because this method has no other options bag to nest into — see `getCommitteeById`'s own doc
   *   comment for why that method's shape differs (#1903).
   */
  public async getCommitteeBase(req: Request, committeeId: string, requestOptions?: ApiRequestOptions): Promise<Committee | undefined> {
    const committee = await this.microserviceProxy.proxyRequest<Committee | null>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${encodeURIComponent(committeeId)}`,
      'GET',
      undefined,
      undefined,
      undefined,
      requestOptions
    );
    return committee ? this.stripChatWebhookUrl(committee) : undefined;
  }

  /**
   * Creates a new committee with optional settings
   */
  public async createCommittee(req: Request, data: CommitteeCreateData): Promise<Committee> {
    // chat_webhook_url is deliberately absent from CommitteeCreateData — it's update-only (see
    // CommitteeSettingsData.chat_webhook_url), with its own SLACK_INCOMING_WEBHOOK_URL_PATTERN
    // check and impersonation guard in updateCommittee, neither of which this method runs. The
    // type omission alone doesn't stop a raw req.body cast (committee.controller.ts) from
    // carrying the key at runtime, so strip it explicitly rather than relying on the type system.
    /* eslint-disable @typescript-eslint/no-unused-vars -- intentional strip, not a read */
    const {
      chat_webhook_url: _chatWebhookUrl,
      business_email_required,
      is_audit_enabled,
      show_meeting_attendees,
      member_visibility,
      members_can_view_social_listening: membersCanViewSocialListening,
      ...committeeData
    } = data as CommitteeCreateData & { chat_webhook_url?: unknown };
    /* eslint-enable @typescript-eslint/no-unused-vars */

    // Step 1: Create committee
    // <Committee | null>, not <Committee> — matches the established convention at
    // committee-activity.service.ts's guarded proxyRequest call sites: proxyRequest can return
    // null for an empty upstream body, and typing the call site itself as nullable is what makes
    // that reachable through the type system (a bare <Committee> would make the compiler believe
    // newCommittee is always non-null even though the runtime value can be null).
    const newCommittee = await this.microserviceProxy.proxyRequest<Committee | null>(req, 'LFX_V2_SERVICE', '/committees', 'POST', {}, committeeData);

    // Fail loud, not silently: an empty body on a create response means the committee-service
    // didn't confirm anything was actually created. Returning a uid-less object here instead would
    // let the controller respond 201 with committee.uid undefined, and the client's post-create
    // flow (committee-manage.component.ts) reads that uid immediately to add members — a silent
    // "success" would be strictly worse than a loud failure, not a safer fallback. This also
    // narrows newCommittee to non-null for the rest of the method, so nothing below it needs `?.`.
    if (!newCommittee?.uid) {
      throw new MicroserviceError('Committee service returned an empty response for the create request', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation: 'create_committee',
        service: 'committee_service',
        path: '/committees',
      });
    }

    // Step 2: Update settings if provided
    if (
      business_email_required !== undefined ||
      is_audit_enabled !== undefined ||
      show_meeting_attendees !== undefined ||
      member_visibility !== undefined ||
      membersCanViewSocialListening !== undefined
    ) {
      try {
        await this.updateCommitteeSettings(req, newCommittee.uid, {
          business_email_required,
          is_audit_enabled,
          show_meeting_attendees,
          member_visibility,
          members_can_view_social_listening: membersCanViewSocialListening,
        });
      } catch {
        logger.warning(req, 'create_committee_settings', 'Failed to update committee settings, but committee was created successfully', {
          committee_uid: newCommittee.uid,
        });
      }
    }

    return {
      ...this.stripChatWebhookUrl(newCommittee),
      ...(business_email_required !== undefined && { business_email_required }),
      ...(is_audit_enabled !== undefined && { is_audit_enabled }),
      ...(show_meeting_attendees !== undefined && { show_meeting_attendees }),
      ...(member_visibility !== undefined && { member_visibility }),
      ...(membersCanViewSocialListening !== undefined && { members_can_view_social_listening: membersCanViewSocialListening }),
    };
  }

  /**
   * Updates an existing committee using ETag for concurrency control
   */
  public async updateCommittee(
    req: Request,
    committeeId: string,
    data: CommitteeUpdateData & Pick<CommitteeSettingsData, 'chat_webhook_url'>
  ): Promise<Committee> {
    // Extract settings fields — writers/auditors/chat_webhook_url all belong to
    // UpdateCommitteeSettingsRequestBody, NOT UpdateCommitteeBaseRequestBody, so they must go
    // through the settings endpoint (updateCommitteeSettings), never the core PUT below.
    // chat_webhook_url comes from CommitteeSettingsData, not CommitteeUpdateData (see
    // LFXV2-3094) — this method's parameter type is deliberately CommitteeUpdateData intersected
    // with just that one settings field, since this single endpoint accepts one merged payload
    // and internally routes pieces of it to two different upstream resources. Naming it
    // explicitly here, rather than letting it fall into `...committeeData`, is what keeps it out
    // of the core PUT body.
    const {
      business_email_required,
      is_audit_enabled,
      show_meeting_attendees,
      member_visibility,
      members_can_view_social_listening: membersCanViewSocialListening,
      writers,
      auditors,
      chat_webhook_url: rawChatWebhookUrlTyped,
      ...committeeData
    } = data;

    // Read as `unknown`, not trusting the declared `string | null | undefined` type: this body
    // arrives as raw JSON (the controller casts req.body to this method's parameter type via a
    // bare variable annotation, which performs no runtime validation — see
    // committee.controller.ts), so a direct API caller can send any JSON value — false, 0, {},
    // [].
    const rawChatWebhookUrl: unknown = rawChatWebhookUrlTyped;

    // Server-side kill switch, independent of WG_WEEKLY_BRIEF_SLACK_FLAG (the Angular UI's
    // OpenFeature/GrowthBook flag) — that flag only gates rendering of the settings card, since
    // the OpenFeature Web SDK it's evaluated through never runs on this server. Without this, any
    // caller with ordinary project-writer access could configure chat_webhook_url directly against
    // the API while the UI still hides the card. Checked first, before the impersonation guard
    // below, so a disabled environment reports the same "not available" outcome regardless of who's
    // asking.
    if (rawChatWebhookUrl !== undefined && !isServerFeatureEnabled(ServerFeatureFlag.WeeklyBriefSlack)) {
      throw new ConflictError('Slack webhook sharing is not enabled in this environment', 'FEATURE_DISABLED', {
        operation: 'update_committee',
        service: 'committee_service',
        path: `/committees/${committeeId}`,
      });
    }

    // Scoped to this one field, not the whole route: an impersonator repointing chat_webhook_url
    // to a channel they control, then leaving, would let a later legitimate share-slack (itself
    // correctly blocked during impersonation — weekly-brief.route.ts) deliver brief content
    // somewhere the real committee owner never chose. Requests that don't carry chat_webhook_url
    // are unaffected — this is not a blanket write-lock on the route. A request that does carry
    // it is rejected whole, before any write (ETag fetch, core PUT, settings update), so name /
    // chat_channel / business_email_required / etc. sent *alongside* chat_webhook_url in the same
    // request are rejected too — resubmit them without the webhook field to save just those.
    if (rawChatWebhookUrl !== undefined && isImpersonating(req)) {
      logger.warning(req, 'impersonation_readonly', 'Blocked chat_webhook_url write during impersonation', {
        committee_id: committeeId,
        impersonator_sub: req.appSession?.['impersonator']?.sub,
        target_sub: req.appSession?.['impersonationUser']?.sub,
      });
      throw new AuthorizationError('Configuring the Slack webhook is not available while impersonating a user', {
        operation: 'update_committee',
        service: 'committee_service',
        path: `/committees/${committeeId}`,
        code: 'IMPERSONATION_READ_ONLY',
      });
    }

    // A truthiness-only check below would let falsy non-strings through: they'd skip the pattern
    // test entirely and ride straight into the settings PUT payload. The check below therefore
    // rejects every value that isn't absent, null, or a string — before any write happens. The
    // length bound mirrors upstream's own MaxLength(500) — without it here, an over-length value
    // that still happens to match the pattern would pass this check and fail upstream's instead,
    // with a less actionable error.
    if (
      rawChatWebhookUrl !== undefined &&
      rawChatWebhookUrl !== null &&
      (typeof rawChatWebhookUrl !== 'string' ||
        (rawChatWebhookUrl !== '' && (rawChatWebhookUrl.length > CHAT_WEBHOOK_URL_MAX_LENGTH || !SLACK_INCOMING_WEBHOOK_URL_PATTERN.test(rawChatWebhookUrl))))
    ) {
      throw ServiceValidationError.forField('chat_webhook_url', 'Must be a valid Slack Incoming Webhook URL (https://hooks.slack.com/services/...)', {
        operation: 'update_committee',
        service: 'committee_service',
        path: `/committees/${committeeId}`,
      });
    }

    // Normalized to upstream's OWN clear signal, not this API's usual null-means-clear
    // convention (see mailing_list/chat_channel elsewhere on this same type): upstream treats
    // omitted/null as "preserve the existing value" and only an explicit '' as "clear" — see
    // lfx-v2-committee-service's committee_writer.go UpdateSettings, which documents this
    // specifically because chat_webhook_url is write-only, so a GET→PUT round-trip here always
    // sends nil for it and must not be read as "wipe the credential". A caller sending either ''
    // or null to THIS API means "clear" (both are an explicit action, unlike omission — see the
    // impersonation guard above, which blocks both the same as setting a real URL); both are
    // normalized to upstream's '' here so the settings PUT actually clears rather than silently
    // preserving the old value.
    const chatWebhookUrlToSave: string | undefined = rawChatWebhookUrl === '' || rawChatWebhookUrl === null ? '' : (rawChatWebhookUrl as string | undefined);

    const hasSettingsUpdate =
      business_email_required !== undefined ||
      is_audit_enabled !== undefined ||
      show_meeting_attendees !== undefined ||
      member_visibility !== undefined ||
      membersCanViewSocialListening !== undefined ||
      writers !== undefined ||
      auditors !== undefined ||
      chatWebhookUrlToSave !== undefined;
    const hasCoreUpdate = Object.keys(committeeData).length > 0;

    let updatedCommittee: Committee | null;

    if (hasCoreUpdate) {
      // Step 1: Fetch committee with ETag
      const { data: currentCommittee, etag } = await this.etagService.fetchWithETag<Committee>(
        req,
        'LFX_V2_SERVICE',
        `/committees/${committeeId}`,
        'update_committee'
      );

      // Choosing the Slack destination must require the same authorization as sending to it —
      // shareToSlack (weekly-brief.service.ts) gates the send on strict project-writer, not
      // committee-writer. Upstream's own PUT /committees/:uid/settings only enforces
      // committee-writer (direct grants exist independently of project writer — see
      // getDirectGrantCommittees), so without this, a committee writer who is not a project
      // writer could point the webhook at a Slack workspace they control, and a later legitimate
      // project-writer send would deliver brief content there. Checked here (post-fetch, since
      // currentCommittee.project_uid is needed) rather than before, to avoid a second upstream
      // round trip only for this field — and, like the settings-only branch below, before any
      // write.
      if (chatWebhookUrlToSave !== undefined) {
        // Authorize against the effective post-update project, not the committee's current one:
        // if this same PUT also moves the committee (committeeData.project_uid lands in
        // mergedData below), a writer of only the old project could otherwise pair the move with
        // a webhook they control — and a later legitimate writer of the new project would send
        // briefs there.
        await this.assertWebhookChangeAuthorized(req, committeeId, committeeData.project_uid ?? currentCommittee.project_uid);
      }

      // Step 2: Strip read-only and computed fields, then merge with update data (PUT replaces the entire resource)
      /* eslint-disable @typescript-eslint/no-unused-vars -- intentional destructuring to strip server-computed fields */
      const {
        uid: _uid,
        created_at: _createdAt,
        updated_at: _updatedAt,
        total_members: _totalMembers,
        total_voting_repos: _totalVotingRepos,
        writer: _writer,
        auditor: _auditor,
        project_name: _projectName,
        foundation_name: _foundationName,
        writers: _writers,
        auditors: _auditors,
        ...mutableFields
      } = currentCommittee;
      /* eslint-enable @typescript-eslint/no-unused-vars */

      const mergedData = {
        ...mutableFields,
        ...committeeData,
      };

      // Step 3: Update committee with ETag (PUT)
      // <Committee | null>, not <Committee> — see the matching comment on createCommittee's
      // proxyRequest call above; updateWithETag forwards to the same proxyRequest under the hood.
      updatedCommittee = await this.etagService.updateWithETag<Committee | null>(
        req,
        'LFX_V2_SERVICE',
        `/committees/${committeeId}`,
        etag,
        mergedData,
        'update_committee'
      );
    } else if (chatWebhookUrlToSave !== undefined) {
      // No core fields to update, but the webhook itself is changing (the common case: saving
      // just the Slack card). Still needs the committee's project_uid to run the same
      // project-writer authorization as the core-update branch above — a plain (non-ETag) GET is
      // enough since nothing here writes the base resource, and its result doubles as the
      // response-shaping fetch the final `else` branch below would otherwise need.
      const currentCommittee = await this.microserviceProxy.proxyRequest<Committee | null>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}`, 'GET');
      // Thrown here, immediately, rather than deferred to the generic UPSTREAM_INVALID_RESPONSE
      // guard further down: that guard runs AFTER the hasSettingsUpdate block below has already
      // called updateCommitteeSettings — a real PUT /committees/:id/settings with its own
      // fetchWithETag/updateWithETag round trip, unaffected by this GET coming back empty.
      // Deferring the check here would let that settings write (including the webhook itself)
      // commit with no project-writer authorization at all for a committee this GET couldn't
      // find, since assertWebhookChangeAuthorized never even runs in that case. A 404 here is
      // also the more honest response than a 502 for "the committee doesn't exist" anyway.
      if (!currentCommittee) {
        throw new ResourceNotFoundError('Committee', committeeId, {
          operation: 'update_committee',
          service: 'committee_service',
          path: `/committees/${committeeId}`,
        });
      }
      await this.assertWebhookChangeAuthorized(req, committeeId, currentCommittee.project_uid);
      updatedCommittee = currentCommittee;
    } else {
      // No core fields to update — fetch current committee for the response
      updatedCommittee = await this.microserviceProxy.proxyRequest<Committee | null>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}`, 'GET');
    }

    // Step 3: Update settings if provided — propagate errors so callers aren't misled
    // (unlike the create path, there's no partial-success story here: if settings fail,
    // the response should not echo writers/auditors as if they were persisted)
    if (hasSettingsUpdate) {
      await this.updateCommitteeSettings(req, committeeId, {
        business_email_required,
        is_audit_enabled,
        show_meeting_attendees,
        member_visibility,
        members_can_view_social_listening: membersCanViewSocialListening,
        writers,
        auditors,
        chat_webhook_url: chatWebhookUrlToSave,
      });
    }

    // Fail loud, not silently: an empty body here means the committee-service didn't confirm the
    // core update (or, on the no-core-update branch, the committee no longer exists), and the
    // mailing_list fallback below dereferences updatedCommittee unconditionally — same rationale
    // as createCommittee's identical guard. Deliberately checked *after* the settings update, not
    // before — but "after" only means the settings write itself isn't skipped; it doesn't mean
    // this stays quiet about it. On the no-core-update branch, an empty response-shaping GET here
    // still throws a 502, even though the settings write immediately above already committed
    // upstream — the caller has no way to learn the settings save succeeded from this response.
    // That's an accepted, rare-edge-case trade-off (this GET reading empty right after a working
    // PUT/fetch on the same committee is unlikely — a concurrent delete or a transient upstream
    // blip), not a designed "don't block the write" guarantee; the write already isn't blocked
    // either way, only the response is degraded. On the core-update branch, the PUT has already
    // committed the same way. Narrows updatedCommittee to non-null for the rest of the method.
    if (!updatedCommittee) {
      throw new MicroserviceError('Committee service returned an empty response for the update request', 502, 'UPSTREAM_INVALID_RESPONSE', {
        operation: 'update_committee',
        service: 'committee_service',
        path: `/committees/${committeeId}`,
      });
    }

    return {
      ...this.stripChatWebhookUrl(updatedCommittee),
      ...(business_email_required !== undefined && { business_email_required }),
      ...(is_audit_enabled !== undefined && { is_audit_enabled }),
      ...(show_meeting_attendees !== undefined && { show_meeting_attendees }),
      ...(member_visibility !== undefined && { member_visibility }),
      ...(membersCanViewSocialListening !== undefined && { members_can_view_social_listening: membersCanViewSocialListening }),
      ...(writers !== undefined && { writers }),
      ...(auditors !== undefined && { auditors }),
      // Workaround: upstream committee-service PUT does not include mailing_list in the response body
      // (verified 2026-03-29). Prefer the upstream value if present; fall back to the request payload.
      // TODO: Remove this workaround once upstream echoes mailing_list in PUT responses.
      ...(committeeData.mailing_list !== undefined && { mailing_list: updatedCommittee.mailing_list ?? committeeData.mailing_list }),
    };
  }

  /**
   * Deletes a committee using ETag for concurrency control
   */
  public async deleteCommittee(req: Request, committeeId: string): Promise<void> {
    // Step 1: Fetch committee with ETag
    const { etag } = await this.etagService.fetchWithETag<Committee>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}`, 'delete_committee');

    // Step 2: Delete committee with ETag
    await this.etagService.deleteWithETag(req, 'LFX_V2_SERVICE', `/committees/${committeeId}`, etag, 'delete_committee');
  }

  /**
   * Fetches all members for a specific committee
   *
   * @param requestOptions Per-request `ApiRequestOptions` (e.g. an M2M `bearerToken`) forwarded to
   *   the underlying query-service calls. Omit to use the caller's own `req.bearerToken`. Kept as
   *   its own trailing parameter (not folded into `fetchOptions`) because it controls request
   *   identity, not pagination behavior — `FetchAllQueryResourcesOptions` is shared with other
   *   query-service callers that have no notion of bearer-token overrides.
   */
  public async getCommitteeMembers(
    req: Request,
    committeeId: string,
    query: Record<string, any> = {},
    fetchOptions: FetchAllQueryResourcesOptions = {},
    requestOptions?: ApiRequestOptions
  ): Promise<CommitteeMember[]> {
    // CSV previews need every page; consume this BFF-only flag rather than forwarding it upstream.
    const { require_complete, ...queryFilters } = query;
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'committee_member',
      tags: `committee_uid:${committeeId}`,
      page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
    };

    return fetchAllQueryResources<CommitteeMember>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeMember>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            ...params,
            ...(pageToken && { page_token: pageToken }),
          },
          undefined,
          undefined,
          requestOptions
        ),
      { ...fetchOptions, ...(require_complete === 'true' && { failOnPartial: true }) }
    );
  }

  /**
   * Fetches a single committee member by ID
   */
  public async getCommitteeMemberById(req: Request, committeeId: string, memberId: string): Promise<CommitteeMember> {
    const member = await this.microserviceProxy.proxyRequest<CommitteeMember>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/members/${memberId}`, 'GET');

    if (!member) {
      throw new ResourceNotFoundError('Committee member', memberId, {
        operation: 'get_committee_member_by_id',
        service: 'committee_service',
        path: `/committees/${committeeId}/members/${memberId}`,
      });
    }

    return member;
  }

  /**
   * Looks up the LF account that owns an exact email for the Add Member dialog (#7229), shaped as a
   * typeahead row. The caller must already have passed the committee write gate.
   *
   * Auth-service `email_to_username` matches verified primary or linked email addresses,
   * never an unverified or partial address. The row carries
   * the typed (normalized) email, never the account's other addresses, so a manager learns nothing
   * beyond "this exact address belongs to the LF account with this name and LFID username" (the
   * username drives the dialog's LF Account label and its Already member check).
   *
   * @returns the row, or `null` on an explicit directory miss
   * @throws MicroserviceError 503 when the directory answer is lost, 502 on an unusable reply
   */
  public async lookupMemberAccountByEmail(req: Request, email: string, options: DirectoryLookupOptions = {}): Promise<UserSearchResult | null> {
    const normalizedEmail = email.trim().toLowerCase();

    if (!options.quiet) {
      logger.debug(req, 'lookup_member_account_by_email', 'Looking up LF account by exact email', { email: maskEmailForLogs(normalizedEmail) });
    }

    let userInfo: Awaited<ReturnType<ProjectService['getUserInfoWithNameParts']>>;
    try {
      userInfo = await this.projectService.getUserInfoWithNameParts(req, normalizedEmail, options);
    } catch (error) {
      if (error instanceof ResourceNotFoundError) {
        if (!options.quiet) {
          logger.debug(req, 'lookup_member_account_by_email', 'No LF account matches the email', { email: maskEmailForLogs(normalizedEmail) });
        }
        return null;
      }
      throw error;
    }

    // Never use the username as a name. If only one structured part exists, leave the other editable
    // rather than splitting a display name that might repeat the known part.
    const displayName = userInfo.name === userInfo.username ? null : userInfo.name;
    const [firstName, lastName] = userInfo.given_name || userInfo.family_name ? [userInfo.given_name, userInfo.family_name] : splitDisplayName(displayName);

    if (!options.quiet) {
      logger.debug(req, 'lookup_member_account_by_email', 'Found LF account for the email', { email: maskEmailForLogs(normalizedEmail) });
    }

    return {
      uid: userInfo.username,
      email: normalizedEmail,
      first_name: firstName ?? '',
      last_name: lastName ?? '',
      job_title: null,
      organization: null,
      committee: null,
      type: 'committee_member',
      username: userInfo.username,
    };
  }

  /**
   * Creates a new committee member
   */
  public async createCommitteeMember(
    req: Request,
    committeeId: string,
    data: CreateCommitteeMemberRequest,
    skipNotification: boolean = false,
    requestOptions?: ApiRequestOptions
  ): Promise<CommitteeMember> {
    // The upstream committee-service takes the suppression intent as the
    // X-Skip-Notification header (not a body attribute), defaulting to false.
    const customHeaders = skipNotification ? { 'X-Skip-Notification': 'true' } : undefined;
    const newMember = await this.microserviceProxy.proxyRequest<CommitteeMember>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/members`,
      'POST',
      {},
      data,
      customHeaders,
      requestOptions
    );

    logger.debug(req, 'create_committee_member', 'Committee member created successfully', {
      committee_uid: committeeId,
      member_uid: newMember.uid,
      skip_notification: skipNotification,
    });

    return newMember;
  }

  /**
   * Adds up to 100 members in one upstream request and returns one result per row (GH-5111).
   * Uses the caller's own token, so the gateway applies the same writer check as a single add.
   */
  public async bulkCreateCommitteeMembers(
    req: Request,
    committeeId: string,
    members: CreateCommitteeMemberRequest[],
    skipNotification: boolean = false
  ): Promise<CommitteeMemberBulkCreateResult> {
    // X-Skip-Notification applies to every row, matching the single-member create.
    const customHeaders = skipNotification ? { 'X-Skip-Notification': 'true' } : undefined;
    const result = await this.microserviceProxy.proxyRequest<CommitteeMemberBulkCreateResult>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/members/bulk`,
      'POST',
      {},
      { members },
      customHeaders,
      { timeoutMs: MEMBER_IMPORT_BULK_TIMEOUT_MS }
    );

    // Counts only: the rows carry imported personal data.
    logger.debug(req, 'bulk_create_committee_members', 'Committee members bulk create completed', {
      committee_uid: committeeId,
      row_count: members.length,
      added: result.added,
      skipped: result.skipped,
      failed: result.failed,
      skip_notification: skipNotification,
    });

    return result;
  }

  /**
   * Updates an existing committee member using ETag for concurrency control
   */
  public async updateCommitteeMember(
    req: Request,
    committeeId: string,
    memberId: string,
    data: Partial<CreateCommitteeMemberRequest>
  ): Promise<CommitteeMember> {
    // Validate committee exists first
    await this.getCommitteeById(req, committeeId);

    // Step 1: Fetch current member with ETag
    const { data: currentMember, etag } = await this.etagService.fetchWithETag<CommitteeMember>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/members/${memberId}`,
      'update_committee_member'
    );

    // Step 2: Strip read-only fields, then merge with update data (PUT requires full resource)
    /* eslint-disable @typescript-eslint/no-unused-vars -- intentional destructuring to strip server-computed fields */
    const {
      uid: _uid,
      created_at: _createdAt,
      updated_at: _updatedAt,
      committee_uid: _committeeUid,
      committee_name: _committeeName,
      committee_category: _committeeCategory,
      ...mutableMemberFields
    } = currentMember;
    /* eslint-enable @typescript-eslint/no-unused-vars */

    const mergedData = { ...mutableMemberFields, ...data };

    // Step 3: Update member with ETag
    const updatedMember = await this.etagService.updateWithETag<CommitteeMember>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/members/${memberId}`,
      etag,
      mergedData,
      'update_committee_member'
    );

    logger.debug(req, 'update_committee_member', 'Committee member updated successfully', {
      committee_uid: committeeId,
      member_uid: memberId,
    });

    return updatedMember;
  }

  /**
   * Deletes a committee member using ETag for concurrency control
   */
  public async deleteCommitteeMember(req: Request, committeeId: string, memberId: string): Promise<void> {
    // Validate committee exists first
    await this.getCommitteeById(req, committeeId);

    // Step 1: Fetch member with ETag
    const { etag } = await this.etagService.fetchWithETag<CommitteeMember>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/members/${memberId}`,
      'delete_committee_member'
    );

    // Step 2: Delete member with ETag
    await this.etagService.deleteWithETag(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/members/${memberId}`, etag, 'delete_committee_member');

    logger.debug(req, 'delete_committee_member', 'Committee member deleted successfully', {
      committee_uid: committeeId,
      member_uid: memberId,
    });
  }

  // ── Committee Invites ───────────────────────────────────────────────────
  // Invite-by-email is the add-member primitive for people who may not yet have
  // an LF account. Pending/resolved invites are read from the query index
  // (committee_invite resource); create/revoke go through the committee-service.

  /**
   * Fetches all invites for a committee from the query index. Callers filter by
   * status (e.g. pending) client-side; the roster only surfaces pending ones.
   */
  public async getCommitteeInvites(req: Request, committeeId: string, query: Record<string, any> = {}): Promise<CommitteeInvite[]> {
    const { require_complete, ...queryFilters } = query;
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'committee_invite',
      tags: `committee_uid:${committeeId}`,
    };

    return fetchAllQueryResources<CommitteeInvite>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeInvite>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: require_complete === 'true' }
    );
  }

  /**
   * Creates a single committee invite. The committee-service has no bulk endpoint,
   * so bulk invite is the frontend fanning out one call per email.
   */
  public async createCommitteeInvite(req: Request, committeeId: string, data: CreateCommitteeInviteRequest): Promise<CommitteeInvite> {
    const invite = await this.microserviceProxy.proxyRequest<CommitteeInvite>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/invites`, 'POST', {}, data);

    logger.debug(req, 'create_committee_invite', 'Committee invite created successfully', {
      committee_uid: committeeId,
      invite_uid: invite.uid,
    });

    return invite;
  }

  /**
   * Revokes a pending committee invite. The upstream revoke-invite endpoint is a
   * plain DELETE (no ETag concurrency control).
   */
  public async revokeCommitteeInvite(req: Request, committeeId: string, inviteId: string, options?: ApiRequestOptions): Promise<void> {
    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/invites/${inviteId}`,
      'DELETE',
      undefined,
      undefined,
      undefined,
      options
    );

    logger.debug(req, 'revoke_committee_invite', 'Committee invite revoked successfully', {
      committee_uid: committeeId,
      invite_uid: inviteId,
    });
  }

  /**
   * Revokes this group's pending invites that belong to the same LF account as a member the Add Member
   * dialog just added under a different email (#7277). The caller must already have passed the committee
   * write gate.
   *
   * Only invites in `inviteUids` that the query index still lists as `pending` for this committee are
   * considered. Each member email and each candidate invite email resolves to an LFID through auth-service
   * `email_to_username`, which matches only verified primary or linked addresses, and an invite is revoked
   * only when its username exactly equals a member's. A directory miss is skipped; any other lookup error
   * counts as `unresolved` and never revokes; a failed revoke counts as `failed`. Returns counts only.
   *
   * The invite list must be complete (`require_complete`), so a dropped page fails the call and the dialog warns
   * instead of silently checking fewer invites. Once `COMMITTEE_INVITE_ACCOUNT_RECONCILE_SERVER_BUDGET_MS` has
   * passed, no new lookup or revoke batch starts, and every lookup or revoke it skips counts as `unresolved`, so
   * nothing is revoked after the dialog has stopped waiting.
   */
  public async reconcileAccountInvites(
    req: Request,
    committeeId: string,
    memberEmails: string[],
    inviteUids: string[]
  ): Promise<CommitteeInviteAccountReconcileResponse> {
    const deadlineAt = Date.now() + COMMITTEE_INVITE_ACCOUNT_RECONCILE_SERVER_BUDGET_MS;
    const result: CommitteeInviteAccountReconcileResponse = { revoked: 0, unresolved: 0, failed: 0 };
    const skipAfterDeadline = (skipped: number, phase: string): CommitteeInviteAccountReconcileResponse => {
      result.unresolved += skipped;
      logger.debug(req, 'reconcile_account_invites', 'Server budget ran out; skipped the remaining checks', { committee_uid: committeeId, phase, skipped });
      return result;
    };
    const requestedUids = new Set(inviteUids.map((uid) => uid.trim().toLowerCase()));
    const invites = await this.getCommitteeInvites(req, committeeId, { require_complete: 'true' });
    const candidates = invites.filter(
      (invite) =>
        !!invite.uid &&
        requestedUids.has(invite.uid.toLowerCase()) &&
        invite.committee_uid === committeeId &&
        (invite.status ?? '').toLowerCase() === 'pending' &&
        !!invite.invitee_email?.trim()
    );

    logger.debug(req, 'reconcile_account_invites', 'Selected pending invites to check', {
      committee_uid: committeeId,
      requested: requestedUids.size,
      candidates: candidates.length,
    });

    if (candidates.length === 0) {
      return result;
    }

    const normalizedMemberEmails = [...new Set(memberEmails.map((email) => email.trim().toLowerCase()))];
    const memberLookups = await settleInBatches(
      normalizedMemberEmails,
      COMMITTEE_INVITE_CONCURRENCY,
      (email) => this.projectService.resolveEmailToUsername(req, email),
      { deadlineAt }
    );
    const memberUsernames = new Set<string>();
    memberLookups.forEach((lookup, index) => {
      if (lookup.status === 'fulfilled') {
        memberUsernames.add(lookup.value);
      } else if (!(lookup.reason instanceof ResourceNotFoundError)) {
        result.unresolved += 1;
        logger.debug(req, 'reconcile_account_invites', 'Could not resolve an added member email', {
          committee_uid: committeeId,
          email: maskEmailForLogs(normalizedMemberEmails[index]),
        });
      }
    });

    if (memberUsernames.size === 0) {
      return result;
    }

    // settleInBatches always runs its first batch, so check the deadline before each later phase starts.
    if (Date.now() > deadlineAt) {
      return skipAfterDeadline(candidates.length, 'invite_lookups');
    }

    const inviteLookups = await settleInBatches(
      candidates,
      COMMITTEE_INVITE_CONCURRENCY,
      (invite) => this.projectService.resolveEmailToUsername(req, invite.invitee_email),
      { deadlineAt }
    );
    const toRevoke: CommitteeInvite[] = [];
    inviteLookups.forEach((lookup, index) => {
      if (lookup.status === 'fulfilled') {
        if (memberUsernames.has(lookup.value)) {
          toRevoke.push(candidates[index]);
        }
      } else if (!(lookup.reason instanceof ResourceNotFoundError)) {
        result.unresolved += 1;
        logger.debug(req, 'reconcile_account_invites', 'Could not resolve a pending invite email', {
          committee_uid: committeeId,
          invite_uid: candidates[index].uid,
          email: maskEmailForLogs(candidates[index].invitee_email),
        });
      }
    });

    if (toRevoke.length > 0 && Date.now() > deadlineAt) {
      return skipAfterDeadline(toRevoke.length, 'revokes');
    }

    // Each DELETE gets only what is left of the budget, so no revoke outlives the server budget (#7277).
    const revokes = await settleInBatches(
      toRevoke,
      COMMITTEE_INVITE_CONCURRENCY,
      (invite) => this.revokeCommitteeInvite(req, committeeId, invite.uid, { deadlineAt }),
      { deadlineAt }
    );
    revokes.forEach((revoke, index) => {
      if (revoke.status === 'fulfilled') {
        result.revoked += 1;
      } else if (revoke.reason instanceof BatchDeadlineExceededError) {
        result.unresolved += 1;
      } else {
        result.failed += 1;
        logger.warning(req, 'reconcile_account_invites', 'Failed to revoke a pending invite for an added member', {
          committee_uid: committeeId,
          invite_uid: toRevoke[index].uid,
          err: revoke.reason,
        });
      }
    });

    logger.info(req, 'reconcile_account_invites', 'Reconciled pending invites for added members', { committee_uid: committeeId, ...result });

    return result;
  }

  // ── My Pending Invitations (invitee-facing) ───────────────────────────────
  // The invitee side of invite-by-email: surface the committee_invite resources
  // addressed to the current user's email, enriched with committee/project display
  // context for the dashboard and My Groups. Accept/decline are invitee-authenticated
  // committee-service calls (upstream enforces principal == invitee_email).

  /**
   * Returns the current user's pending committee invitations, enriched for display.
   *
   * Reads `committee_invite` resources tagged with the user's email from the query
   * index, filters to `status === 'pending'` client-side, then batch-enriches the
   * distinct committees (name, category) and their projects (project_name) so each
   * row can render without further round-trips. Enrichment is best-effort: if a
   * committee/project lookup fails, the row is still returned with `committee_name`
   * falling back to the committee UID — the list is never dropped wholesale.
   *
   * `inviter_name` and `expires_at` are sourced from the invite itself — committee-service now
   * persists the inviter (name/username/email/avatar) and a `created_at + 30 days` expiry on the
   * `committee_invite` resource. They degrade to null on older invite records that predate those
   * fields.
   */
  public async getMyPendingInvitations(req: Request, email: string): Promise<PendingInvitation[]> {
    const fetchedInvites = await this.fetchPendingCommitteeInvitesByEmail(req, email);

    // Drop expired invites so neither surface shows an Accept button whose request is guaranteed to
    // fail — committee-service rejects acceptance past `expires_at`. Legacy records with no expiry,
    // and any with an unparseable timestamp, stay visible (never hide a genuinely-pending invite).
    const now = Date.now();
    const pendingInvites = fetchedInvites.filter((invite) => {
      if (!invite.expires_at) {
        return true;
      }
      const expiresAt = Date.parse(invite.expires_at);
      return Number.isNaN(expiresAt) || expiresAt > now;
    });
    if (pendingInvites.length === 0) {
      return [];
    }

    logger.info(req, 'get_my_pending_invitations', 'Found pending invitations, enriching with committee data', {
      pending_count: pendingInvites.length,
    });

    // Enrich committee context (category, project_name) for the distinct committees once.
    // committee_name and organization_required are sourced directly from the invite itself
    // (committee-service ≥ v1.1) so no committee/settings fetch is required to decide org
    // requirement — those endpoints fail the access check for invitees who are not yet viewers.
    // Best-effort: a failed lookup degrades gracefully; category/project_name become null.
    const committeeUids = Array.from(new Set(pendingInvites.map((invite) => invite.committee_uid).filter(Boolean)));
    const committeeContext = new Map<
      string,
      {
        committee_name: string;
        category?: string | null;
        project_name?: string | null;
        project_logo_url?: string | null;
        project_slug?: string | null;
        is_foundation?: boolean | null;
        sso_group_name?: string | null;
      }
    >();

    try {
      const committees = await this.getCommitteesByIds(req, committeeUids);
      const enriched = await this.projectService.enrichWithProjectData(req, Array.from(committees.values()));
      const enrichedByCommittee = new Map(enriched.map((committee) => [committee.uid, committee]));

      for (const uid of committeeUids) {
        const committee = committees.get(uid);
        if (committee) {
          const enrichedCommittee = enrichedByCommittee.get(uid);
          committeeContext.set(uid, {
            committee_name: committee.name || uid,
            category: committee.category ?? null,
            project_name: enrichedCommittee?.project_name || null,
            project_logo_url: enrichedCommittee?.project_logo_url || null,
            // Enrichment writes '' (not null) when the project lookup fails — normalize to null so
            // consumers treat it as "no slug", never as an empty-string slug.
            project_slug: enrichedCommittee?.project_slug || null,
            is_foundation: enrichedCommittee?.is_foundation ?? null,
            sso_group_name: committee.sso_group_name || null,
          });
        }
      }
    } catch (error) {
      logger.warning(req, 'get_my_pending_invitations', 'Committee enrichment failed, returning invitations with UID fallback', {
        committee_count: committeeUids.length,
        err: error,
      });
    }

    return pendingInvites.map((invite) => {
      const context = committeeContext.get(invite.committee_uid);
      // Prefer the invite's own committee_name (access-safe, set at invite-creation time),
      // fall back to the enriched committee resource name, then the UID.
      const committeeName = invite.committee_name?.trim() || context?.committee_name || invite.committee_uid;
      return {
        uid: invite.uid,
        committee_uid: invite.committee_uid,
        committee_name: committeeName,
        project_name: context?.project_name ?? null,
        project_logo_url: context?.project_logo_url ?? null,
        project_slug: context?.project_slug ?? null,
        is_foundation: context?.is_foundation ?? null,
        sso_group_name: context?.sso_group_name ?? null,
        category: context?.category ?? null,
        role: invite.role ?? null,
        invitee_email: invite.invitee_email,
        status: invite.status,
        created_at: invite.created_at,
        organization: invite.organization ?? null,
        organization_required: invite.organization_required ?? null,
        // Surface who invited the user and when the invite expires (committee-service now persists
        // both on the invite). Prefer the inviter's display name, falling back to the username
        // (always present upstream when a principal exists — a username-only inviter still attributes
        // the row rather than degrading to "You've been invited"); null only when neither is present.
        // expires_at is null on legacy records created before upstream stored it.
        inviter_name: invite.inviter?.name?.trim() || invite.inviter?.username?.trim() || null,
        expires_at: invite.expires_at ?? null,
      } satisfies PendingInvitation;
    });
  }

  /**
   * Legacy path for LFID invite JWTs that pre-date the {@link committee_invite_uid} claim.
   * Searches pending committee_invites by email, selects the one(s) matching
   * {@link params.resourceUid} (the committee UID from the JWT), and auto-accepts them.
   *
   * Returns `undefined` when no matching invite is visible yet — the FGA invitee tuple may
   * still be propagating; the caller should wait and retry. Returns `null` when acceptance
   * completed successfully. Returns {@link PendingCommitteeInviteForOrg} when the invite
   * requires an organization that was not pre-filled — the client must collect it.
   */
  public async acceptPendingCommitteeInvitesAfterLfidAccept(
    req: Request,
    params: { invitedEmail: string; resourceUid: string }
  ): Promise<PendingCommitteeInviteForOrg | null | undefined> {
    const pendingInvites = await this.fetchPendingCommitteeInvitesByEmail(req, params.invitedEmail);
    if (pendingInvites.length === 0) {
      logger.debug(req, 'accept_invite', 'No pending committee invitations to auto-accept after LFID invite');
      return undefined;
    }

    const toAccept = this.selectCommitteeInvitesForLfidAccept(pendingInvites, params.resourceUid);
    if (toAccept.length === 0) {
      logger.warning(req, 'accept_invite', 'Pending committee invitations found but none matched the committee UID — will retry', {
        pending_count: pendingInvites.length,
        resource_uid: params.resourceUid,
      });
      return undefined;
    }

    logger.info(req, 'accept_invite', 'Auto-accepting committee invitations after LFID invite (legacy path)', {
      accept_count: toAccept.length,
      resource_uid: params.resourceUid,
    });

    let pendingForOrg: PendingCommitteeInviteForOrg | null = null;

    for (const invite of toAccept) {
      try {
        // organization_required is carried on the invite itself (committee-service ≥ v1.1) so no
        // committee/settings fetch is needed — those fail the access check for non-viewer invitees.
        // Fail-closed when the field is absent: treat as org-required so we skip rather than
        // auto-accept without the required organization.
        const requiresOrganization = invitationRequiresOrganization({ organization_required: invite.organization_required });

        if (requiresOrganization) {
          const orgName = invite.organization?.name?.trim() || null;
          if (!orgName) {
            if (!pendingForOrg) {
              logger.info(req, 'accept_invite', 'Committee invite requires organization — returning to client for manual org collection', {
                committee_uid: invite.committee_uid,
                invite_uid: invite.uid,
              });
              pendingForOrg = {
                committee_uid: invite.committee_uid,
                invite_uid: invite.uid,
                committee_name: invite.committee_name?.trim() || invite.committee_uid,
                organization: invite.organization ?? null,
              };
            }
            continue;
          }
          const orgPayload = {
            name: orgName,
            id: invite.organization?.id?.trim() || null,
            website: invite.organization?.website?.trim() || null,
          };
          // No confirmMembership here, deliberately. This legacy path already sleeps 3 s before
          // every attempt waiting on FGA (InviteController.fgaPropagationDelayMs) and can accept
          // several invites per call, so a per-invite wait would compound to ~11-15 s for the
          // least benefit — the existing sleeps have usually already covered propagation. Its
          // tail is covered by the committee view's initial-load retry like any other arrival.
          await this.acceptCommitteeInvite(req, invite.committee_uid, invite.uid, { organization: orgPayload });
        } else {
          await this.acceptCommitteeInvite(req, invite.committee_uid, invite.uid);
        }
      } catch (error) {
        logger.warning(req, 'accept_invite', 'Failed to auto-accept committee invitation after LFID invite', {
          committee_uid: invite.committee_uid,
          invite_uid: invite.uid,
          err: error,
        });
        throw error;
      }
    }

    if (pendingForOrg) {
      return pendingForOrg;
    }
    return null;
  }

  /**
   * Accepts a committee invitation on behalf of the invitee. The upstream endpoint is
   * invitee-authenticated (committee-service enforces principal == invitee_email).
   */
  public async acceptCommitteeInvite(
    req: Request,
    committeeId: string,
    inviteId: string,
    body?: AcceptCommitteeInviteRequest,
    options: {
      /** When true, wait briefly for the new membership to become readable before returning.
       *  Enable only where the caller navigates the user to the committee page on success —
       *  anywhere else it just delays a success toast. Fails open: the committee view's own
       *  initial-load retry, not this wait, is what guarantees the user never lands on an error. */
      confirmMembership?: boolean;
    } = {}
  ): Promise<void> {
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/invites/${inviteId}/accept`, 'POST', {}, body ?? {});

    if (options.confirmMembership) {
      await this.waitForCommitteeMembership(req, committeeId);
    }

    logger.debug(req, 'accept_committee_invite', 'Committee invite accepted successfully', {
      committee_uid: committeeId,
      invite_uid: inviteId,
    });
  }

  /**
   * Declines a committee invitation on behalf of the invitee. The upstream endpoint is
   * invitee-authenticated (committee-service enforces principal == invitee_email).
   */
  public async declineCommitteeInvite(req: Request, committeeId: string, inviteId: string): Promise<void> {
    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/invites/${inviteId}/decline`, 'POST');

    logger.debug(req, 'decline_committee_invite', 'Committee invite declined successfully', {
      committee_uid: committeeId,
      invite_uid: inviteId,
    });
  }

  /**
   * Returns the specific pending committee invite for {@link email} that matches
   * {@link committeeUid} + {@link inviteUid}, or `null` when not found.
   *
   * Uses the email-scoped query index — accessible to the invitee regardless of whether they
   * are a committee viewer — so this is safe to call before the invite is accepted.
   */
  public async getPendingInviteForUser(req: Request, email: string, committeeUid: string, inviteUid: string): Promise<CommitteeInvite | null> {
    const pending = await this.fetchPendingCommitteeInvitesByEmail(req, email);
    return pending.find((invite) => invite.committee_uid === committeeUid && invite.uid === inviteUid) ?? null;
  }

  // ── Persona Helper ──────────────────────────────────────────────────────

  public async getCommitteeMembersByCategory(req: Request, username: string, userEmail: string, category: string): Promise<CommitteeMember[]> {
    const params = {
      type: 'committee_member',
      tags_all: [`username:${username}`, `committee_category:${category}`],
    };

    const userMemberships = await fetchAllQueryResources<CommitteeMember>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        ...params,
        ...(pageToken && { page_token: pageToken }),
      })
    );

    logger.debug(req, 'get_committee_members_by_category', 'Committee memberships retrieved', {
      username,
      category,
      memberships_count: userMemberships.length,
    });

    return userMemberships;
  }

  /**
   * Whether the current user is a member of a group of `foundationUid` that has the
   * `members_can_view_social_listening` group setting on (lfx-self-serve-ops#387).
   *
   * Membership is read with the user's own token; groups of child projects carry a different
   * `project_uid` and never match. Settings are read with M2M because upstream gates
   * `/committees/{uid}/settings` on committee#writer, which members usually are not — only the
   * one boolean is used. Any failure denies.
   */
  public async canGroupMemberViewSocialListening(req: Request, foundationUid: string): Promise<boolean> {
    const username = await getUsernameFromAuth(req);
    if (!username) {
      return false;
    }

    const memberships = await fetchAllQueryResources<CommitteeMember>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'committee_member',
          tags_all: [`username:${username}`, `project_uid:${foundationUid}`],
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    // Only active seats count; upstream defaults status to Active, so a missing or Inactive status denies.
    const groupUids = [
      ...new Set(
        memberships
          // The membership's denormalized category only skips groups that are clearly not Boards; the group record decides below.
          .filter((m) => m.status === CommitteeMemberStatus.ACTIVE && (!m.committee_category || canGroupGrantSocialListening(m.committee_category)))
          .map((m) => m.committee_uid)
          .filter((uid): uid is string => Boolean(uid))
      ),
    ];
    if (groupUids.length === 0) {
      return false;
    }

    const m2mToken = await generateM2MToken(req);
    // allSettled: one failed read must not hide another group that has the setting on.
    const requestOptions = { bearerToken: m2mToken };
    const results = await settleInBatches(groupUids, 10, async (uid) => {
      const settings = await this.getCommitteeSettings(req, uid, { throwOnError: true, requestOptions });
      if (settings?.members_can_view_social_listening !== true) {
        return false;
      }
      // Board only for now, and only the foundation's own groups: confirm both on the group record, not the
      // membership's indexed copy, which can be stale or tagged with an ancestor (a child project's Board).
      const group = await this.microserviceProxy.proxyRequest<Committee>(
        req,
        'LFX_V2_SERVICE',
        `/committees/${uid}`,
        'GET',
        undefined,
        undefined,
        undefined,
        requestOptions
      );
      return group?.project_uid === foundationUid && canGroupGrantSocialListening(group.category);
    });
    if (results.some((r) => r.status === 'fulfilled' && r.value === true)) {
      return true;
    }
    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failure) {
      throw failure.reason;
    }
    return false;
  }

  // ── My Committees ─────────────────────────────────────────────────────────

  /**
   * Returns the set of committee UIDs the current user is a member of.
   *
   * Lightweight alternative to {@link getMyCommittees} for callers that only need
   * membership UIDs (e.g. cross-project access filtering). Skips the per-committee
   * count and project enrichment fan-out performed by the full method.
   */
  public async getMyCommitteeUids(req: Request, projectUid?: string, fetchOptions: FetchAllQueryResourcesOptions = {}): Promise<Set<string>> {
    const username = await getUsernameFromAuth(req);
    if (!username) {
      return new Set();
    }

    const tagsAll = [`username:${username}`];
    if (projectUid) {
      tagsAll.push(`project_uid:${projectUid}`);
    }

    const memberships = await fetchAllQueryResources<CommitteeMember>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'committee_member',
          tags_all: tagsAll,
          ...(pageToken && { page_token: pageToken }),
        }),
      fetchOptions
    );

    return new Set(memberships.map((m) => m.committee_uid).filter((uid): uid is string => Boolean(uid)));
  }

  public async getMyCommittees(req: Request, projectUid?: string, foundationUid?: string): Promise<MyCommittee[]> {
    const username = await getUsernameFromAuth(req);
    if (!username) {
      return [];
    }

    // Fetch all committee_member records for the current user (paginated)
    // When projectUid is provided (e.g. document service), scope the query for efficiency
    const tagsAll = [`username:${username}`];
    if (projectUid) {
      tagsAll.push(`project_uid:${projectUid}`);
    }

    const memberships = await fetchAllQueryResources<CommitteeMember>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeMember>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'committee_member',
        tags_all: tagsAll,
        ...(pageToken && { page_token: pageToken }),
      })
    );

    if (memberships.length === 0) {
      return [];
    }

    logger.debug(req, 'get_my_committees', 'Found user memberships', {
      username,
      membership_count: memberships.length,
    });

    const membershipsByCommittee = new Map<string, CommitteeMember[]>();
    for (const m of memberships) {
      if (!m.committee_uid) continue;
      const bucket = membershipsByCommittee.get(m.committee_uid);
      if (bucket) {
        bucket.push(m);
      } else {
        membershipsByCommittee.set(m.committee_uid, [m]);
      }
    }

    const membershipMap = new Map<string, { role: CommitteeMemberRole | 'Member'; member_uid: string; committee_category?: string }>();
    for (const [committeeUid, rows] of membershipsByCommittee) {
      if (rows.length > 1) {
        logger.warning(req, 'get_my_committees', 'Multiple membership rows for (username, committee_uid); picking highest-privilege role', {
          committee_uid: committeeUid,
          row_count: rows.length,
        });
      }
      const best = this.pickBestMembership(rows);
      if (!best) continue;
      const roleName = best.role?.name;
      membershipMap.set(committeeUid, {
        role: !roleName || roleName === CommitteeMemberRole.NONE ? 'Member' : roleName,
        member_uid: best.uid,
        committee_category: best.committee_category,
      });
    }

    // Batch-fetch committee resources from the query service in one or more batched requests
    // (chunked at 100 UIDs per request by getCommitteesByIds). Avoids the N-way upstream
    // fan-out to GET /committees/:uid, which has been observed to 404 on memberships
    // indexed by the query service.
    const committeeUids = Array.from(membershipMap.keys());
    const committees = await this.getCommitteesByIds(req, committeeUids);

    // Batch check mailing-list presence for all committee UIDs in one query instead of N
    // per-committee count calls. total_members is already indexed by the committee-service.
    const committeesWithMailingList =
      committeeUids.length > 0 ? await this.getCommitteesWithMailingList(req, committeeUids) : new Map<string, CommitteeMailingListRef[]>();

    // Enrich each committee with membership metadata; counts come from the indexed resource
    const enriched = committeeUids.map((uid) => {
      const committee = committees.get(uid);
      if (!committee) {
        logger.warning(req, 'get_my_committees', 'Committee not found in query service, skipping', {
          committee_uid: uid,
        });
        return null;
      }
      const membership = membershipMap.get(uid)!;
      return {
        ...committee,
        category: committee.category || membership.committee_category || '',
        total_members: committee.total_members ?? 0,
        has_mailing_list: committeesWithMailingList.has(uid),
        mailing_lists: committeesWithMailingList.get(uid) ?? [],
        my_role: membership.role,
        my_member_uid: membership.member_uid,
      } as MyCommittee;
    });

    let result = enriched.filter((c): c is MyCommittee => c !== null);

    // Filter by project or foundation if specified (used by document service)
    if (projectUid) {
      result = result.filter((c) => c.project_uid === projectUid);
    } else if (foundationUid) {
      const uids = await this.projectService.getFoundationProjectUids(req, foundationUid);
      const uidSet = new Set(uids);
      result = result.filter((c) => uidSet.has(c.project_uid));
    }

    // Enrich with project data (name, slug, is_foundation, parent_project_uid)
    return this.projectService.enrichWithProjectData(req, result);
  }

  // ── Join / Leave Methods ────────────────────────────────────────────────────

  public async joinCommittee(req: Request, committeeId: string, organization?: CommitteeOrganizationReference): Promise<CommitteeMember> {
    const body = organization ? { organization } : undefined;
    return this.microserviceProxy.proxyRequest<CommitteeMember>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/join`, 'POST', {}, body);
  }

  public async leaveCommittee(req: Request, committeeId: string): Promise<void> {
    await this.microserviceProxy.proxyRequest(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/leave`, 'DELETE');
  }

  /**
   * Submits a join application for a committee with join_mode 'application'.
   */
  public async submitApplication(req: Request, committeeId: string, body: CreateCommitteeJoinApplicationRequest): Promise<CommitteeJoinApplication> {
    logger.debug(req, 'submit_committee_application', 'Submitting join application', { committee_uid: committeeId });
    return this.microserviceProxy.proxyRequest<CommitteeJoinApplication>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/applications`, 'POST', {}, body);
  }

  /**
   * Returns the caller's own pending join application for a committee, or null if none exists.
   *
   * No writer guard — callers can only see their own application. Uses a `tags_all` query so
   * the result is scoped to the (committee_uid, applicant_email) pair; the full writer-gated list
   * endpoint ({@link getCommitteeApplications}) is separate and intentionally unrelated.
   */
  public async getMyApplication(req: Request, committeeId: string): Promise<CommitteeJoinApplication | null> {
    // committee_application records are indexed by applicant_email (lowercased), not by username.
    // See CommitteeApplication.Tags() in lfx-v2-committee-service — no username tag is emitted.
    const email = getEffectiveEmail(req);
    if (!email) {
      return null;
    }

    const applications = await fetchAllQueryResources<CommitteeJoinApplication>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeJoinApplication>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'committee_application',
          tags_all: [`committee_uid:${committeeId}`, `applicant_email:${email}`],
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    // Return the most recent pending application, if any.
    const pending = applications.filter((a) => a.status === 'pending').sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

    return pending[0] ?? null;
  }

  /**
   * Returns all of the caller's own pending join applications across all committees, enriched with
   * committee display fields (name, is_foundation, project slug/name/logo) for the My Groups page.
   *
   * No writer guard — callers can only see their own applications. Committee names are resolved via
   * parallel `getCommitteeById` calls (one per unique committee_uid) — `getCommitteeBase` lacks the
   * enriched project metadata fields needed here. Failures to resolve a name are logged at warning
   * level and fall back to the committee_uid string so the row is still renderable.
   */
  public async getMyApplications(req: Request): Promise<MyPendingApplication[]> {
    // committee_application records are indexed by applicant_email (lowercased), not by username.
    // See CommitteeApplication.Tags() in lfx-v2-committee-service — no username tag is emitted.
    const email = getEffectiveEmail(req);
    if (!email) {
      return [];
    }

    const applications = await fetchAllQueryResources<CommitteeJoinApplication>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeJoinApplication>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'committee_application',
          tags_all: [`applicant_email:${email}`],
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );

    const pending = applications.filter((a) => a.status === 'pending');
    if (pending.length === 0) {
      return [];
    }

    // Fetch committee names in parallel for each unique committee_uid.
    // Use getCommitteeById with includeProjectMetadata so project_slug, is_foundation, project_name
    // and project_logo_url are populated — getCommitteeBase returns the raw upstream object which
    // lacks these enriched fields.
    const uniqueUids = [...new Set(pending.map((a) => a.committee_uid))];
    const committeeMap = new Map<string, { name: string; is_foundation?: boolean; project_slug?: string; project_name?: string; project_logo_url?: string }>();

    await Promise.allSettled(
      uniqueUids.map(async (uid) => {
        try {
          const committee = await this.getCommitteeById(req, uid, { includeProjectMetadata: true });
          committeeMap.set(uid, {
            name: committee?.name ?? uid,
            is_foundation: committee?.is_foundation ?? undefined,
            project_slug: committee?.project_slug ?? undefined,
            // Enrichment writes '' when the project lookup fails — normalize to absent.
            project_name: committee?.project_name || undefined,
            project_logo_url: committee?.project_logo_url || undefined,
          });
        } catch (error) {
          // Committee not accessible or not found — fall back to the UID as display name,
          // mirroring the getMyPendingInvitations fallback pattern.
          logger.warning(req, 'get_my_applications', 'Committee enrichment failed, using UID as fallback display name', {
            committee_uid: uid,
            err: error,
          });
          committeeMap.set(uid, { name: uid });
        }
      })
    );

    return pending.map((app) => ({
      ...app,
      committee_name: committeeMap.get(app.committee_uid)?.name ?? app.committee_uid,
      is_foundation: committeeMap.get(app.committee_uid)?.is_foundation,
      project_slug: committeeMap.get(app.committee_uid)?.project_slug,
      project_name: committeeMap.get(app.committee_uid)?.project_name,
      project_logo_url: committeeMap.get(app.committee_uid)?.project_logo_url,
    }));
  }

  /** Returns pending applications the caller can review, reconciling index lag with live status. */
  public async getManagedPendingApplications(req: Request): Promise<ManagedPendingApplication[]> {
    const deadlineAt = Date.now() + PENDING_APPLICATION_DISCOVERY_TIMEOUT_MS;
    const requestOptions: ApiRequestOptions = { deadlineAt };
    const indexed = await fetchAllQueryResources<CommitteeJoinApplication>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeJoinApplication>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            type: 'committee_application',
            tags_all: ['status:pending'],
            page_size: 100,
            ...(pageToken && { page_token: pageToken }),
          },
          undefined,
          undefined,
          requestOptions
        ),
      { failOnPartial: true }
    );
    const candidates = [...new Map(indexed.map((application) => [`${application.committee_uid}/${application.uid}`, application])).values()];
    if (candidates.length === 0) return [];

    // Effective writer checks include inherited grants, unlike direct-grant or membership filters.
    const committeeUids = [...new Set(candidates.map((application) => application.committee_uid))];
    // The upstream query already filters viewer access, but cannot enumerate effective writers.
    // Contain that source's cost without replacing inherited grants with an incomplete direct-grant filter.
    const managedCommitteeUids = new Set<string>();
    for (let start = 0; start < committeeUids.length; start += ACCESS_CHECK_BATCH_SIZE) {
      const batch = committeeUids.slice(start, start + ACCESS_CHECK_BATCH_SIZE);
      const access = await this.accessCheckService.checkAccessStrict(
        req,
        batch.map((id) => ({ resource: 'committee', id, access: 'writer' })),
        requestOptions
      );
      for (const id of batch) {
        if (access.get(`${id}#writer`) === true) managedCommitteeUids.add(id);
      }
    }
    // Effective writer access also covers project/foundation admins who inherit it. Reviewing a join request is the
    // group managers' job, so only callers on the group's own writer roster get it in their pending actions.
    const directWriterCommitteeUids = await this.getDirectWriterCommitteeUids(req, [...managedCommitteeUids], deadlineAt, requestOptions);
    const authorized = candidates.filter((application) => directWriterCommitteeUids.has(application.committee_uid));
    if (authorized.length === 0) return [];

    const liveResults = await settleInBatches(
      authorized,
      10,
      (application) =>
        this.microserviceProxy.proxyRequest<CommitteeJoinApplication>(
          req,
          'LFX_V2_SERVICE',
          `/committees/${application.committee_uid}/applications/${application.uid}`,
          'GET',
          {},
          undefined,
          undefined,
          requestOptions
        ),
      { deadlineAt }
    );
    const pending: CommitteeJoinApplication[] = [];
    for (const [index, result] of liveResults.entries()) {
      if (result.status === 'rejected') {
        // Revoked access or removed applications are no longer actionable; other outages fail the source.
        const error = result.reason;
        if (error?.statusCode === 403 || error?.status === 403 || error?.statusCode === 404 || error?.status === 404) continue;
        throw error;
      }
      const candidate = authorized[index];
      const live = result.value;
      if (live?.uid === candidate.uid && live.committee_uid === candidate.committee_uid && live.status === 'pending') {
        pending.push(live);
      }
    }
    if (pending.length === 0) return [];

    const pendingCommitteeUids = [...new Set(pending.map((application) => application.committee_uid))];
    const committees = new Map<string, Committee>();
    for (let start = 0; start < pendingCommitteeUids.length; start += ACCESS_CHECK_BATCH_SIZE) {
      const batch = await this.getCommitteesByIds(req, pendingCommitteeUids.slice(start, start + ACCESS_CHECK_BATCH_SIZE), requestOptions);
      for (const [uid, committee] of batch) committees.set(uid, committee);
    }

    // Project context is best-effort: a failed or slow lookup must not hide a request the caller can still review, nor push
    // the dashboard past the discovery budget the live reads above already honour.
    let projects = new Map<string, { name: string; slug?: string; isFoundation?: boolean }>();
    const remainingMs = deadlineAt - Date.now();
    if (remainingMs > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const enriched = await Promise.race([
          this.projectService.enrichWithProjectData(req, Array.from(committees.values()), requestOptions),
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), remainingMs);
          }),
        ]);
        if (enriched) {
          projects = new Map(
            enriched
              .filter((committee) => committee.project_name)
              .map((committee) => [
                committee.uid,
                { name: committee.project_name, slug: committee.project_slug || undefined, isFoundation: committee.is_foundation },
              ])
          );
        } else {
          logger.warning(
            req,
            'get_managed_pending_applications',
            'Project enrichment exceeded the discovery budget, returning applications without project names',
            {
              committee_count: committees.size,
            }
          );
        }
      } catch (error) {
        logger.warning(req, 'get_managed_pending_applications', 'Project enrichment failed, returning applications without project names', {
          committee_count: committees.size,
          err: error,
        });
      } finally {
        clearTimeout(timer);
      }
    }

    return pending.map((application) => {
      const committee = committees.get(application.committee_uid);
      return {
        ...application,
        committee_name: committee?.name ?? application.committee_uid,
        project_name: projects.get(application.committee_uid)?.name,
        project_slug: projects.get(application.committee_uid)?.slug,
        is_foundation: projects.get(application.committee_uid)?.isFoundation,
        committee_category: committee?.category || undefined,
      };
    });
  }

  /**
   * Fetches join applications for a committee from the query index.
   */
  public async getCommitteeApplications(req: Request, committeeId: string, query: Record<string, unknown> = {}): Promise<CommitteeJoinApplication[]> {
    await this.assertCommitteeApplicationWriter(req, committeeId, 'get_committee_applications');

    const queryFilters = { ...query };
    delete queryFilters['page_token'];
    delete queryFilters['page_size'];

    const params = {
      ...queryFilters,
      type: 'committee_application',
      tags: `committee_uid:${committeeId}`,
    };

    return fetchAllQueryResources<CommitteeJoinApplication>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeJoinApplication>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
  }

  public async approveApplication(
    req: Request,
    committeeId: string,
    applicationId: string,
    body: ApproveCommitteeJoinApplicationRequest = {}
  ): Promise<CommitteeMember> {
    await this.assertCommitteeApplicationWriter(req, committeeId, 'approve_committee_application');

    const payload = { notify: body.notify ?? true, reviewer_notes: body.reviewer_notes };
    return this.microserviceProxy.proxyRequest<CommitteeMember>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/applications/${applicationId}/approve`,
      'POST',
      {},
      payload
    );
  }

  public async rejectApplication(
    req: Request,
    committeeId: string,
    applicationId: string,
    body: RejectCommitteeJoinApplicationRequest = {}
  ): Promise<CommitteeJoinApplication> {
    await this.assertCommitteeApplicationWriter(req, committeeId, 'reject_committee_application');

    const payload = { notify: body.notify ?? true, reviewer_notes: body.reviewer_notes };
    return this.microserviceProxy.proxyRequest<CommitteeJoinApplication>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/applications/${applicationId}/reject`,
      'POST',
      {},
      payload
    );
  }

  /** Withdraws the caller's own pending application with their token; resubmitting reopens the same record. */
  public async withdrawApplication(req: Request, committeeId: string, applicationId: string): Promise<CommitteeJoinApplication> {
    return this.microserviceProxy.proxyRequest<CommitteeJoinApplication>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/applications/${applicationId}/withdraw`,
      'POST'
    );
  }

  // ── Committee Documents ────────────────────────────────────────────────────

  public async getCommitteeDocuments(req: Request, committeeId: string): Promise<CommitteeDocument[]> {
    logger.debug(req, 'get_committee_documents', 'Fetching committee folders, links, and files', {
      committee_uid: committeeId,
    });

    // No upstream LIST endpoint for files — query the indexer by `committee_uid` tag.
    const [folders, links, files] = await Promise.all([
      this.microserviceProxy.proxyRequest<CommitteeFolder[]>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/folders`, 'GET').catch((err) => {
        logger.warning(req, 'get_committee_documents', 'Failed to fetch committee folders, returning empty list', {
          committee_uid: committeeId,
          err,
        });
        return [] as CommitteeFolder[];
      }),
      this.microserviceProxy.proxyRequest<CommitteeLink[]>(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/links`, 'GET').catch((err) => {
        logger.warning(req, 'get_committee_documents', 'Failed to fetch committee links, returning empty list', {
          committee_uid: committeeId,
          err,
        });
        return [] as CommitteeLink[];
      }),
      // Follows page_token across all pages so large committees aren't truncated.
      fetchAllQueryResources<CommitteeDocumentQueryResult>(req, (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeDocumentQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'committee_document',
          tags: `committee_uid:${committeeId}`,
          ...(pageToken && { page_token: pageToken }),
        })
      ).catch((err) => {
        logger.warning(req, 'get_committee_documents', 'Failed to fetch committee files via query service, returning empty list', {
          committee_uid: committeeId,
          err,
        });
        return [] as CommitteeDocumentQueryResult[];
      }),
    ]);

    // Normalize folders → CommitteeDocument
    const folderDocs: CommitteeDocument[] = (folders || []).map((f) => this.toFolderDocument(f));

    // Normalize links → CommitteeDocument
    const linkDocs: CommitteeDocument[] = (links || []).map((l) => this.toLinkDocument(l));

    // Normalize uploaded files → CommitteeDocument
    const fileDocs: CommitteeDocument[] = (files || []).map((f) => this.toFileDocument(f));

    return [...folderDocs, ...linkDocs, ...fileDocs];
  }

  /**
   * Creates a new folder or link for a committee.
   * Routes to the correct upstream endpoint based on type.
   */
  public async createCommitteeDocument(req: Request, committeeId: string, data: CreateCommitteeDocumentRequest): Promise<CommitteeDocument> {
    if (data.type !== 'folder' && data.type !== 'link') {
      throw new Error(`Unsupported document type: ${data.type}. Only 'link' and 'folder' are supported.`);
    }

    if (data.type === 'folder') {
      const folder = await this.microserviceProxy.proxyRequest<CommitteeFolder>(
        req,
        'LFX_V2_SERVICE',
        `/committees/${committeeId}/folders`,
        'POST',
        {},
        {
          name: data.name,
        }
      );

      logger.debug(req, 'create_committee_folder', 'Committee folder created successfully', {
        committee_uid: committeeId,
        folder_uid: folder.uid,
      });

      return this.toFolderDocument(folder);
    }

    // Link
    const link = await this.microserviceProxy.proxyRequest<CommitteeLink>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/links`,
      'POST',
      {},
      {
        name: data.name,
        url: data.url,
        description: data.description,
        folder_uid: data.parent_uid,
      }
    );

    logger.debug(req, 'create_committee_link', 'Committee link created successfully', {
      committee_uid: committeeId,
      link_uid: link.uid,
    });

    return this.toLinkDocument(link);
  }

  /**
   * Uploads a file document to a committee via multipart/form-data.
   */
  public async uploadCommitteeDocument(
    req: Request,
    committeeId: string,
    fileBuffer: Buffer,
    uploadData: UploadCommitteeDocumentRequest
  ): Promise<CommitteeDocument> {
    logger.debug(req, 'upload_committee_document', 'Uploading file to committee service', {
      committee_uid: committeeId,
      file_name: uploadData.file_name,
      file_size: uploadData.file_size,
    });

    // file_size is intentionally omitted — upstream UploadCommitteeDocumentRequestBody declares
    // name, file_name, content_type, file, description, folder_uid. Goa drops unknown fields.
    const formData = new FormData();
    formData.append('file', fileBuffer, {
      filename: uploadData.file_name,
      contentType: uploadData.content_type,
    });
    formData.append('name', uploadData.name);
    formData.append('file_name', uploadData.file_name);
    formData.append('content_type', uploadData.content_type);
    if (uploadData.description) {
      formData.append('description', uploadData.description);
    }
    if (uploadData.folder_uid) {
      formData.append('folder_uid', uploadData.folder_uid);
    }

    // X-Sync is sent, but the committee service publishes the index update without waiting for the indexer, so a list
    // read straight after can still miss the new file.
    const result = await this.microserviceProxy.proxyRequest<CommitteeDocumentUpstreamResponse>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/documents`,
      'POST',
      undefined,
      formData,
      { 'X-Sync': 'true' }
    );

    logger.info(req, 'upload_committee_document', 'Committee document uploaded successfully', {
      committee_uid: committeeId,
      document_uid: result.uid,
      file_name: result.file_name,
      file_size: result.file_size,
    });

    // Poll until the query service sees the new doc — indexer is async to the upstream write.
    await pollEndpoint({
      req,
      operation: 'upload_committee_document_index_poll',
      pollFn: async () => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<{ uid: string }>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            type: 'committee_document',
            tags: `committee_document_uid:${result.uid}`,
          }
        );
        return (resources?.length ?? 0) > 0;
      },
      maxRetries: 5,
      retryDelayMs: 400,
      metadata: { committee_uid: committeeId, document_uid: result.uid },
    });

    return {
      uid: result.uid,
      type: 'file',
      name: result.name,
      description: result.description,
      file_size: result.file_size,
      mime_type: result.content_type,
      created_at: result.created_at,
      updated_at: result.updated_at,
      uploaded_by: resolveAuditUserDisplayName(result.created_by, result.uploaded_by_username),
      committee_uid: result.committee_uid,
    };
  }

  /**
   * Fetches the indexed metadata for a single committee document file so the
   * controller can set `Content-Type` and `Content-Disposition` headers before
   * streaming the binary back.
   *
   * Queries by `committee_document_uid:{documentId}` AND `committee_uid:{committeeId}`
   * — every committee document is indexed with both tags (per CommitteeDocument.Tags()
   * in the upstream service). Using `tags_all` ensures a document UID from one committee
   * can't return metadata for a document owned by another. The query returns at most
   * one resource, keeping the lookup O(1) regardless of file count.
   *
   * Falls back to safe defaults if the metadata fetch fails or returns nothing so a
   * download attempt is never blocked by a stale or unavailable index.
   */
  public async getCommitteeDocumentMetadata(req: Request, committeeId: string, documentId: string): Promise<{ contentType: string; fileName: string }> {
    logger.debug(req, 'get_committee_document_metadata', 'Fetching document metadata from indexer', {
      committee_uid: committeeId,
      document_uid: documentId,
    });

    // Scope by committee_uid in addition to committee_document_uid so a leaked or guessed
    // documentId can't surface metadata for a document belonging to a different committee.
    const metadata = await this.microserviceProxy
      .proxyRequest<QueryServiceResponse<CommitteeDocumentQueryResult>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'committee_document',
        tags_all: [`committee_document_uid:${documentId}`, `committee_uid:${committeeId}`],
      })
      .then((resp) => resp.resources?.[0]?.data ?? null)
      .catch((err) => {
        logger.warning(req, 'get_committee_document_metadata', 'Failed to fetch document metadata, using fallback values', {
          document_uid: documentId,
          err,
        });
        return null;
      });

    return {
      contentType: metadata?.content_type || 'application/octet-stream',
      fileName: metadata?.file_name || `${documentId}.bin`,
    };
  }

  /**
   * Opens a streaming HTTP request against the upstream document download
   * endpoint and returns the raw fetch Response. The caller is expected to
   * pipe `response.body` directly to its own Express response — buffering the
   * whole file would create memory pressure under concurrent downloads given
   * the 100MB upload limit.
   */
  public async getCommitteeDocumentStream(req: Request, committeeId: string, documentId: string): Promise<Response> {
    logger.debug(req, 'get_committee_document_stream', 'Opening upstream stream for committee document', {
      committee_uid: committeeId,
      document_uid: documentId,
    });

    return this.microserviceProxy.proxyStreamRequest(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/documents/${documentId}/download`, 'GET');
  }

  /**
   * Deletes a committee folder, link or uploaded file using ETag for concurrency control.
   * A folder is only deleted when it is empty.
   * @param documentType 'folder', 'link' or 'file' — determines which upstream endpoint to call
   */
  public async deleteCommitteeDocument(req: Request, committeeId: string, documentId: string, documentType: ProjectDocumentType): Promise<void> {
    // Defense-in-depth: the controller validates this too, but an unknown type must never fall through to another resource's path on a destructive route.
    if (!DOCUMENT_DELETE_TYPES.includes(documentType)) {
      throw ServiceValidationError.forField('type', `Unsupported document type: ${documentType}. Must be one of: ${DOCUMENT_DELETE_TYPES.join(', ')}.`, {
        operation: 'delete_committee_document',
        service: 'committee_service',
      });
    }

    const resourcePath = `/committees/${committeeId}/${DOCUMENT_UPSTREAM_PATH_SEGMENTS[documentType]}/${documentId}`;

    // Step 1: Fetch resource with ETag
    const { etag } = await this.etagService.fetchWithETag<CommitteeDocument>(req, 'LFX_V2_SERVICE', resourcePath, 'delete_committee_document');

    // Step 2: Delete resource with ETag
    await this.etagService.deleteWithETag(req, 'LFX_V2_SERVICE', resourcePath, etag, 'delete_committee_document');

    logger.debug(req, 'delete_committee_document', `Committee ${documentType} deleted successfully`, {
      committee_uid: committeeId,
      document_uid: documentId,
      document_type: documentType,
    });
  }

  /**
   * Renames and/or moves a committee folder, link or uploaded file. The upstream update replaces every editable field, so
   * the record is read first, with its ETag, and what is not changing is carried over; the ETag makes the write fail with a
   * conflict if the record changed in between. `X-Sync` is sent, but the committee service publishes the index update
   * without waiting for the indexer that uploaded files are listed from, so a list read straight after can still show the
   * old name or folder. A name another record holds, or a folder that is not the committee's, is refused upstream and
   * passed on as it is.
   * @param documentType 'folder', 'link' or 'file' — determines which upstream endpoint to call
   */
  public async updateCommitteeDocument(
    req: Request,
    committeeId: string,
    documentId: string,
    documentType: ProjectDocumentType,
    changes: UpdateDocumentRequest
  ): Promise<CommitteeDocument> {
    // Defense-in-depth: the controller validates this too, but an unknown type must never fall through to another resource's path.
    if (!DOCUMENT_UPDATE_TYPES.includes(documentType)) {
      throw ServiceValidationError.forField('type', `Unsupported document type: ${documentType}. Must be one of: ${DOCUMENT_UPDATE_TYPES.join(', ')}.`, {
        operation: 'update_committee_document',
        service: 'committee_service',
      });
    }

    const resourcePath = `/committees/${committeeId}/${DOCUMENT_UPSTREAM_PATH_SEGMENTS[documentType]}/${documentId}`;

    // Step 1: Fetch the record with its ETag
    const { data: current, etag } = await this.etagService.fetchWithETag<UpstreamDocumentRecord>(
      req,
      'LFX_V2_SERVICE',
      resourcePath,
      'update_committee_document'
    );

    // Step 2: Replace it with the change applied, guarded by the ETag
    const updated = await this.etagService.updateWithETag<CommitteeFolder | CommitteeLink | CommitteeDocumentUpstreamResponse>(
      req,
      'LFX_V2_SERVICE',
      resourcePath,
      etag,
      buildDocumentUpdateBody(documentType, current, changes),
      'update_committee_document',
      { 'X-Sync': 'true' }
    );

    logger.debug(req, 'update_committee_document', `Committee ${documentType} updated successfully`, {
      committee_uid: committeeId,
      document_uid: documentId,
      document_type: documentType,
    });

    if (documentType === 'folder') {
      return this.toFolderDocument(updated as CommitteeFolder);
    }
    if (documentType === 'link') {
      return this.toLinkDocument(updated as CommitteeLink);
    }
    return this.toFileDocument(updated as CommitteeDocumentUpstreamResponse);
  }

  /**
   * Strict single-committee mailing-list check — unlike {@link getMailingListCountByCommittee}
   * (fail-open-to-false via the batch/Promise.allSettled path, acceptable for a cosmetic list
   * badge), this propagates a query-service failure instead of silently reporting "no mailing
   * list". Used by `shareBrief`, where a false negative would misattribute a transient outage
   * as a real precondition failure (409 NO_MAILING_LIST) instead of a retryable error.
   */
  public async hasMailingListStrict(req: Request, committeeId: string): Promise<boolean> {
    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', {
      type: 'groupsio_mailing_list',
      tags: `committee_uid:${committeeId}`,
    });
    return count > 0;
  }

  /**
   * Batch-fetches committee resources by UID from the query service.
   * Chunks UIDs at 100 per request (URL-length guard) using `filters_or=uid:X`
   * for OR semantics on data.uid. Returns a map keyed by `uid` for O(1) lookup.
   *
   * Deliberately does NOT route through `getCommittees()` — that method applies a
   * `public || writer || member` access filter to unscoped listings, which would drop private
   * committees a caller here has no need to filter (e.g. `OrgLensGroupsService` has already
   * established the org holds seats in these committees via committee-service seat records, and
   * only reads `project_name`).
   *
   * Rethrows on batch failure rather than failing soft (see the comment inline below) — callers
   * that can tolerate a partial/degraded result (e.g. `OrgLensGroupsService`) must catch this
   * themselves and decide their own fallback.
   */
  public async getCommitteesByIds(req: Request, uids: string[], options?: ApiRequestOptions): Promise<Map<string, Committee>> {
    const unique = Array.from(new Set(uids)).filter(Boolean);
    if (unique.length === 0) return new Map();

    const BATCH_SIZE = 100;
    const batches: string[][] = [];
    for (let i = 0; i < unique.length; i += BATCH_SIZE) {
      batches.push(unique.slice(i, i + BATCH_SIZE));
    }

    // Rethrow batch failures — returning [] would make callers treat real memberships as
    // "committee not found" and silently drop them (defeats failOnPartial: true).
    const batchResults = await Promise.all(
      batches.map(async (batch) => {
        try {
          return await fetchAllQueryResources<Committee>(
            req,
            (pageToken) =>
              this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(
                req,
                'LFX_V2_SERVICE',
                '/query/resources',
                'GET',
                {
                  type: 'committee',
                  filters_or: batch.map((uid) => `uid:${uid}`),
                  ...(pageToken && { page_token: pageToken }),
                },
                undefined,
                undefined,
                options
              ),
            { failOnPartial: true }
          );
        } catch (error) {
          logger.warning(req, 'get_committees_by_ids', 'Batched committee fetch failed', {
            batch_size: batch.length,
            err: error,
          });
          throw error;
        }
      })
    );

    const byUid = new Map<string, Committee>();
    for (const committee of batchResults.flat()) {
      if (committee?.uid) {
        byUid.set(committee.uid, this.stripChatWebhookUrl(committee));
      }
    }

    return byUid;
  }

  /**
   * Enforces that only a project writer may configure the committee's Slack webhook — mirrors
   * `shareToSlack`'s own strict project-writer gate (weekly-brief.service.ts), so choosing the
   * Slack destination requires the same authorization as sending to it. Stricter than upstream's
   * committee-writer check on the settings PUT: direct committee grants exist independently of
   * project writer (see `getDirectGrantCommittees`), so without this a committee writer who is
   * not a project writer could point the webhook at a Slack workspace they control.
   *
   * Shared by both `updateCommittee` branches that can change `chat_webhook_url` (the core-update
   * branch, which already has `currentCommittee.project_uid` from its own ETag fetch, and the
   * settings-only branch, which fetches it separately) — each calls this at the point where a
   * `project_uid` is available but no write has happened yet, so a caller who fails this check
   * is rejected before any write in either branch, not just the core-PUT one.
   */
  private async assertWebhookChangeAuthorized(req: Request, committeeId: string, projectUid: string | undefined): Promise<void> {
    // Fail closed when there's no project to check against (e.g. the committee-only fetch that
    // resolves projectUid came back empty) — same posture as every other branch here: absence of
    // proof is not proof of authorization.
    const isProjectWriter = projectUid
      ? await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'project', id: projectUid, access: 'writer_guard' })
      : false;
    if (!isProjectWriter) {
      throw new AuthorizationError('Only project writers can configure the Slack webhook', {
        operation: 'update_committee',
        service: 'committee_service',
        path: `/committees/${committeeId}`,
        code: 'NOT_PROJECT_WRITER',
      });
    }
  }

  /**
   * Strips the write-only `chat_webhook_url` credential from a committee before it leaves this
   * service via any HTTP response. Applied at every method that returns a `Committee`/`Committee[]`
   * built from a raw upstream fetch — `getCommittees`, `getDirectGrantCommittees`,
   * `searchCreatableCommittees`, `createCommittee`, `updateCommittee`, `getCommitteesByIds`
   * (covers `getMyCommittees`), `getCommitteeBase` (GH-1922) — so the "never returned by any read" invariant on
   * {@link Committee.has_slack_webhook}'s doc comment holds everywhere, not just the two
   * hand-audited call sites. {@link getCommitteeById} calls this too, on top of (not instead of)
   * its own inline destructure of the base resource — the inline strip keeps the credential out
   * of the access-check and project-metadata enrichment inputs, while this call is what
   * guarantees the response itself is clean regardless of which resource (base or settings) the
   * field is present on. The field now lives on the settings sub-resource per LFXV2-3094, but
   * this strip is intentionally resource-agnostic — cheap insurance against it ever showing up on
   * the base object too (e.g. a future upstream change, or a raw pass-through response).
   *
   * Deliberately not null-tolerant: `proxyRequest` can return `null` for an empty upstream body
   * (documented at committee-activity.service.ts's four guarded call sites), and both
   * `createCommittee` and `updateCommittee` feed a raw `proxyRequest`/`updateWithETag` result
   * through this helper — but each throws its own typed `MicroserviceError` if the result is
   * null/undefined before this helper ever runs (immediately after the fetch in createCommittee;
   * in updateCommittee, deliberately after its settings-update step — see that guard's own
   * comment for why), rather than letting a body-less response silently
   * become a 201/200 with a uid-less `Committee`. By the time either caller reaches this helper,
   * the value is guaranteed non-null.
   */
  private stripChatWebhookUrl<T extends Committee>(committee: T): T {
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- intentional destructuring to strip the secret before it reaches the response */
    const { chat_webhook_url: _chatWebhookUrl, ...rest } = committee as T & { chat_webhook_url?: string | null };
    return rest as T;
  }

  /** Writer gate for listing and reviewing join applications (matches UI canManageCommitteeMembers). */
  private async assertCommitteeApplicationWriter(req: Request, committeeId: string, operation: string): Promise<void> {
    const committee = await this.getCommitteeById(req, committeeId);
    if (committee.writer !== true) {
      throw new AuthorizationError('You do not have permission to manage join applications for this group.', {
        operation,
        service: 'committee_service',
        path: `/committees/${committeeId}/applications`,
      });
    }
  }

  /**
   * Waits, briefly and best-effort, for the caller's new committee membership to be readable.
   *
   * Probes the same read the committee detail page depends on rather than a separate
   * authorization service: a different service evaluating a correlated decision behind its own
   * cache can report ready while the page's own read still fails. Membership role populated is a
   * stronger signal than a bare 200, and it is the right condition *here* because this runs
   * immediately after a known user accepted a known invite, so the role is guaranteed to arrive.
   * (The committee view's retry deliberately does not require it — it serves any reader, including
   * non-members who never get a role.)
   *
   * Never throws: `pollEndpoint` swallows a `pollFn` throw and returns false, so acceptance is
   * reported successful whether the membership showed up, the budget ran out, or the probe failed.
   */
  private async waitForCommitteeMembership(req: Request, committeeId: string): Promise<void> {
    await pollEndpoint({
      req,
      operation: 'accept_committee_invite_membership_poll',
      maxRetries: CommitteeService.membershipConfirmMaxAttempts,
      retryDelayMs: CommitteeService.membershipConfirmDelayMs,
      pollFn: async () => {
        try {
          const committee = await this.getCommitteeById(req, committeeId, { includeMembership: true });
          return !!committee?.my_role;
        } catch (error: any) {
          // Still propagating — not an error, just not ready yet.
          const is403 = error?.statusCode === 403 || error?.status === 403;
          if (is403) return false;
          throw error;
        }
      },
      metadata: { committee_uid: committeeId },
    });
  }

  /**
   * Fetches the caller's membership row for a single committee, or null if none.
   * Uses the username-tagged query so visibility is independent of which email
   * the caller authenticated with — matching the pattern used by
   * {@link getMyCommittees} / {@link getMyCommitteeUids} for the same `committee_member`
   * resource type.
   *
   * Reuses {@link getCommitteeMembers} (which paginates via `fetchAllQueryResources`)
   * to keep the read pattern consistent with the rest of the service and with
   * {@link meeting.helper.ts} which uses the same `(username, committee_uid)` lookup.
   */
  private async getCallerMembership(req: Request, committeeId: string): Promise<{ role: CommitteeMemberRole | 'Member'; member_uid: string } | null> {
    const username = await getUsernameFromAuth(req);
    if (!username) {
      return null;
    }

    try {
      const memberships = await this.getCommitteeMembers(req, committeeId, { tags_all: [`username:${username}`] });
      if (memberships.length === 0) {
        return null;
      }

      // Defensive: if upstream ever returns multiples (duplicate index entry, multi-account
      // edge case), prefer the highest-privilege role so the UI doesn't randomly downgrade.
      if (memberships.length > 1) {
        logger.warning(req, 'get_caller_membership', 'Multiple membership rows for (username, committee_uid); picking highest-privilege role', {
          committee_uid: committeeId,
          row_count: memberships.length,
        });
      }

      const best = this.pickBestMembership(memberships);
      if (!best) {
        return null;
      }

      const roleName = best.role?.name;
      return {
        role: !roleName || roleName === CommitteeMemberRole.NONE ? 'Member' : roleName,
        member_uid: best.uid,
      };
    } catch (error) {
      logger.warning(req, 'get_caller_membership', 'Failed to resolve caller membership, treating as non-member', {
        committee_uid: committeeId,
        err: error,
      });
      return null;
    }
  }

  /**
   * Numeric priority for committee roles, used to deterministically pick the "best"
   * row when multiple membership rows exist for the same caller. Higher = more privileged.
   *
   * Any named role outranks `None`/missing so a real membership row is never tied with
   * a placeholder row. Chair / Vice Chair are explicitly elevated above the rest.
   */
  private rolePriority(role: CommitteeMemberRole | undefined): number {
    if (role === CommitteeMemberRole.CHAIR) return 3;
    if (role === CommitteeMemberRole.VICE_CHAIR) return 2;
    if (!role || role === CommitteeMemberRole.NONE) return 0;
    return 1;
  }

  /**
   * Selects the highest-privilege membership row from a set of duplicates for the
   * same `(username, committee_uid)` pair. Shared between {@link getCallerMembership}
   * and {@link getMyCommittees} so the detail and dashboard endpoints surface the
   * same `my_role` / `my_member_uid` for a given group when upstream returns
   * multiple rows (duplicate index entry, multi-account edge case).
   *
   * Ties on role priority are broken deterministically by lexicographically smallest
   * `uid`, so repeated requests pick the same row regardless of upstream ordering.
   */
  private pickBestMembership(memberships: CommitteeMember[]): CommitteeMember | null {
    if (memberships.length === 0) {
      return null;
    }
    return memberships.reduce((best, current) => {
      const currentPriority = this.rolePriority(current.role?.name);
      const bestPriority = this.rolePriority(best.role?.name);
      if (currentPriority !== bestPriority) {
        return currentPriority > bestPriority ? current : best;
      }
      // Tie-breaker: prefer lexicographically smallest uid for stable ordering across requests.
      return (current.uid ?? '') < (best.uid ?? '') ? current : best;
    });
  }

  /**
   * Narrows effective-writer committees to those whose own `settings.writers` roster lists the caller. The roster holds
   * only direct grants, so a writer who inherits access from a project or foundation is excluded. Matching mirrors the
   * roster and inherited lists: LF username first, then email, case-insensitive. A 403/404 settings read means the caller
   * is not on the roster; any other failure propagates so a group is never shown on a guess.
   */
  private async getDirectWriterCommitteeUids(
    req: Request,
    committeeUids: string[],
    deadlineAt: number,
    requestOptions: ApiRequestOptions
  ): Promise<Set<string>> {
    const username = getEffectiveUsername(req)?.toLowerCase();
    const email = getEffectiveEmail(req)?.toLowerCase();
    const direct = new Set<string>();
    if ((!username && !email) || committeeUids.length === 0) return direct;

    const results = await settleInBatches(committeeUids, 10, (uid) => this.getCommitteeSettings(req, uid, { throwOnError: true, requestOptions }), {
      deadlineAt,
    });
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        const error = result.reason;
        if (error?.statusCode === 403 || error?.status === 403 || error?.statusCode === 404 || error?.status === 404) continue;
        throw error;
      }
      const onRoster = (result.value.writers ?? []).some(
        (writer) => (!!username && writer.username?.toLowerCase() === username) || (!!email && writer.email?.toLowerCase() === email)
      );
      if (onRoster) direct.add(committeeUids[index]);
    }
    return direct;
  }

  /**
   * Fetches committee settings by ID.
   * By default returns {} on error so callers that display settings can degrade gracefully.
   * Pass { throwOnError: true } on write paths where an unknown setting must not silently
   * default to false (e.g. accept-invite org enforcement).
   */
  private async getCommitteeSettings(
    req: Request,
    committeeId: string,
    options: { throwOnError?: boolean; requestOptions?: ApiRequestOptions } = {}
  ): Promise<CommitteeSettingsData> {
    try {
      const settings = await this.microserviceProxy.proxyRequest<CommitteeSettingsData>(
        req,
        'LFX_V2_SERVICE',
        `/committees/${committeeId}/settings`,
        'GET',
        undefined,
        undefined,
        undefined,
        options.requestOptions
      );

      return settings || {};
    } catch (error) {
      if (options.throwOnError) {
        throw error;
      }

      // The upstream settings endpoint requires committee#writer; viewers get 403.
      // member_visibility is a public-facing property of the committee (controls whether
      // the Members tab is visible to non-members) that must be readable by viewers.
      // Use M2M as a privileged upstream fallback — the committee#viewer FGA check on the
      // base resource has already been passed, so this read does not widen authorization.
      // Only member_visibility is surfaced from the M2M result; write-sensitive settings
      // (writers, auditors) are never forwarded to non-writer callers.
      if ((error as MicroserviceError).statusCode === 403) {
        try {
          const m2mToken = await generateM2MToken(req);
          const m2mSettings = await this.microserviceProxy.proxyRequest<CommitteeSettingsData>(
            req,
            'LFX_V2_SERVICE',
            `/committees/${committeeId}/settings`,
            'GET',
            undefined,
            undefined,
            undefined,
            { bearerToken: m2mToken }
          );
          // Return only the display-relevant field — write-sensitive settings must not be
          // forwarded to viewers even if the M2M response includes them.
          return m2mSettings?.member_visibility !== undefined ? { member_visibility: m2mSettings.member_visibility } : {};
        } catch {
          logger.warning(req, 'get_committee_settings', 'M2M fallback for member_visibility also failed', {
            committee_uid: committeeId,
          });
        }
      }

      logger.warning(req, 'get_committee_settings', 'Failed to fetch committee settings, returning empty', {
        committee_uid: committeeId,
      });
      return {};
    }
  }

  /**
   * Collects the manage/review grants the committee inherits from its project ancestry so the
   * members roster can label users who hold a "Manager" / "Reviewer" grant at the project or
   * foundation level rather than directly on the committee (LFXV2-2059).
   *
   * Walks the chain `committee's project_uid -> parent -> ... -> foundation root`, reading each
   * level's project settings and unioning the writers/auditors. This mirrors the authorization
   * model, which inherits at every hop (`committee#writer` derives from `writer from project`,
   * and `project#writer` from `writer from parent`), so a grant anywhere up the chain — most
   * importantly a foundation-level "Manager" — is an effective committee grant. Reading only the
   * immediate project (the round-1 behaviour) missed grants stored higher up, which is why a
   * foundation manager still showed as a plain member.
   *
   * Best-effort and never throws — inherited labels are display-only and must not break the
   * committee fetch. A level the caller cannot read (or a missing project) simply contributes no
   * grants. The walk is depth-capped and visited-guarded so a malformed parent link cannot loop.
   *
   * @returns Deduped writers/auditors mapped to `CommitteeUser`, matching the shape of the
   *   committee-scoped `writers` / `auditors` lists.
   */
  private async getInheritedPermissions(req: Request, projectUid?: string): Promise<{ writers: CommitteeUser[]; auditors: CommitteeUser[] }> {
    if (!projectUid) {
      return { writers: [], auditors: [] };
    }

    // Project UserInfo -> CommitteeUser (username is optional upstream; default to '' so roster
    // matching falls back to email, mirroring how committee writers/auditors match).
    const toCommitteeUser = (u: { name: string; email: string; username?: string; avatar?: string }): CommitteeUser => ({
      username: u.username ?? '',
      email: u.email,
      name: u.name,
      avatar: u.avatar,
    });
    // Dedup key: prefer the Auth0 username, fall back to email — the same identity keys the
    // roster matches on, so a user granted at two levels collapses to one entry.
    const keyOf = (u: CommitteeUser): string => (u.username || u.email || '').toLowerCase();

    const writersByKey = new Map<string, CommitteeUser>();
    const auditorsByKey = new Map<string, CommitteeUser>();
    const visited = new Set<string>();
    // The documented use case is a foundation-level grant 1-2 levels above the committee, so cap
    // the walk at 3 levels (<=6 upstream calls) — enough to cover the known hierarchy with a small
    // margin while bounding the per-request cost. Truncation is logged below (never silent), and
    // the constant can be raised if deeper trees need support.
    const MAX_DEPTH = 3;

    let currentUid: string | undefined = projectUid;
    while (currentUid && !visited.has(currentUid) && visited.size < MAX_DEPTH) {
      const levelUid: string = currentUid;
      visited.add(levelUid);

      // This level's grants and the project record (to find the parent) in parallel; both are
      // best-effort so an unreadable level contributes nothing and the walk still continues.
      // Capture the error at debug — a caller lacking read access to an ancestor is an expected
      // outcome (not a system fault), but the failure must remain diagnosable since it silently
      // shrinks the inherited lists this feature surfaces.
      const [settings, project]: [ProjectSettings | null, Project | null] = await Promise.all([
        this.projectService.getProjectSettings(req, levelUid).catch((error) => {
          logger.debug(req, 'get_inherited_permissions', 'Failed to read project settings; skipping level', {
            project_uid: levelUid,
            error: error instanceof Error ? error.message : String(error),
          });
          return null;
        }),
        this.projectService.getProjectById(req, levelUid, false).catch((error) => {
          logger.debug(req, 'get_inherited_permissions', 'Failed to read project record; stopping ancestry walk', {
            project_uid: levelUid,
            error: error instanceof Error ? error.message : String(error),
          });
          return null;
        }),
      ]);

      for (const u of settings?.writers ?? []) {
        const cu = toCommitteeUser(u);
        writersByKey.set(keyOf(cu), cu);
      }
      for (const u of settings?.auditors ?? []) {
        const cu = toCommitteeUser(u);
        auditorsByKey.set(keyOf(cu), cu);
      }

      currentUid = project?.parent_uid || undefined;
    }

    // Surface a truncated walk (more ancestry remained when the depth cap was hit) so a missed
    // deep-hierarchy grant is diagnosable rather than a silent cap.
    if (currentUid && !visited.has(currentUid)) {
      logger.debug(req, 'get_inherited_permissions', 'Ancestry walk truncated at MAX_DEPTH; deeper grants not collected', {
        project_uid: projectUid,
        max_depth: MAX_DEPTH,
        next_unvisited_project_uid: currentUid,
      });
    }

    logger.debug(req, 'get_inherited_permissions', 'Collected inherited committee permissions from project ancestry', {
      project_uid: projectUid,
      levels_visited: visited.size,
      inherited_writers: writersByKey.size,
      inherited_auditors: auditorsByKey.size,
    });

    return { writers: [...writersByKey.values()], auditors: [...auditorsByKey.values()] };
  }

  /**
   * Updates committee settings using ETag for concurrency control.
   * Fetches current settings first to preserve existing values (PUT replaces the full resource).
   */
  private async updateCommitteeSettings(req: Request, committeeId: string, settings: CommitteeSettingsData): Promise<void> {
    // Fetch current settings + ETag — need current data so the PUT doesn't wipe existing values
    const { data: currentSettings, etag } = await this.etagService.fetchWithETag<CommitteeSettingsData>(
      req,
      'LFX_V2_SERVICE',
      `/committees/${committeeId}/settings`,
      'update_committee_settings'
    );

    // has_chat_webhook is upstream's read-only computed field (GET/PUT .../settings response
    // only) — excluded here so it doesn't ride back out in the PUT body alongside the rest of
    // the unchanged current settings, which is otherwise a field the write contract never
    // declares.
    /* eslint-disable-next-line @typescript-eslint/no-unused-vars -- intentional strip, not a read */
    const { has_chat_webhook: _hasChatWebhook, ...currentSettingsForWrite } = currentSettings;

    // Merge provided fields over current settings
    const settingsData = {
      ...currentSettingsForWrite,
      ...(settings.business_email_required !== undefined && { business_email_required: settings.business_email_required }),
      ...(settings.is_audit_enabled !== undefined && { is_audit_enabled: settings.is_audit_enabled }),
      ...(settings.show_meeting_attendees !== undefined && { show_meeting_attendees: settings.show_meeting_attendees }),
      ...(settings.member_visibility !== undefined && { member_visibility: settings.member_visibility }),
      ...(settings.members_can_view_social_listening !== undefined && { members_can_view_social_listening: settings.members_can_view_social_listening }),
      ...(settings.chat_webhook_url !== undefined && { chat_webhook_url: settings.chat_webhook_url }),
      ...(settings.writers !== undefined && { writers: settings.writers }),
      ...(settings.auditors !== undefined && { auditors: settings.auditors }),
    };

    // Update settings with ETag
    await this.etagService.updateWithETag(req, 'LFX_V2_SERVICE', `/committees/${committeeId}/settings`, etag, settingsData, 'update_committee_settings');

    logger.debug(req, 'update_committee_settings', 'Committee settings updated successfully', {
      committee_uid: committeeId,
      updated_fields: Object.keys(settings).filter((k) => settings[k as keyof CommitteeSettingsData] !== undefined),
      writers_count: settingsData.writers?.length,
      auditors_count: settingsData.auditors?.length,
    });
  }

  /**
   * Returns a map from committee UID to its associated `groupsio_mailing_list` refs (uid, name,
   * title) — only committees with at least one list appear. Uses OR-tag semantics (the query service `tags`
   * parameter is ArrayOf(String) with OR logic) instead of one count call per committee.
   * UIDs are chunked at 100 per request for URL-length safety; batches run concurrently
   * via Promise.allSettled so a single chunk failure does not suppress the others.
   */
  private async getCommitteesWithMailingList(req: Request, committeeUids: string[]): Promise<Map<string, CommitteeMailingListRef[]>> {
    const unique = [...new Set(committeeUids)].filter(Boolean);
    if (unique.length === 0) return new Map();

    const BATCH_SIZE = 100;
    const batches: string[][] = [];
    for (let i = 0; i < unique.length; i += BATCH_SIZE) {
      batches.push(unique.slice(i, i + BATCH_SIZE));
    }

    // Run batches concurrently; isolate each batch's failure so one transient error
    // does not suppress mailing-list flags for committees in unrelated batches.
    // Committee UIDs are in ml.committees[].uid — not a top-level committee_uid field.
    const results = await Promise.allSettled(
      batches.map((batch) =>
        fetchAllQueryResources<GroupsIOMailingList>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<GroupsIOMailingList>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'groupsio_mailing_list',
              tags: batch.map((uid) => `committee_uid:${uid}`),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    );

    const found = new Map<string, CommitteeMailingListRef[]>();
    for (const [i, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        for (const ml of result.value) {
          for (const ref of ml.committees ?? []) {
            if (!ref.uid) continue;
            const lists = found.get(ref.uid) ?? [];
            if (!lists.some((l) => l.uid === ml.uid)) {
              lists.push({ uid: ml.uid, group_name: ml.group_name, title: ml.title });
            }
            found.set(ref.uid, lists);
          }
        }
      } else {
        logger.warning(req, 'get_committees_with_mailing_list', 'Batch mailing-list fetch failed, affected committees default to false', {
          batch_index: i,
          batch_size: batches[i].length,
          sample_uids: batches[i].slice(0, 3),
          err: result.reason,
        });
      }
    }

    return found;
  }

  /**
   * Single-committee count wrapper around {@link getCommitteesWithMailingList} — used by
   * `getCommitteeById`'s `includeMailingListStatus` option, which needs a boolean-ish
   * result rather than the batch method's `Map`. `/committees/{uid}` does not reliably
   * populate `has_mailing_list` itself (verified false against real, populated
   * committees — LFXV2-2914), so this recomputes it the same way the list endpoints do.
   *
   * Inherits `getCommitteesWithMailingList`'s fail-open-to-false behavior on a transient
   * query-service failure — acceptable here since this only feeds a cosmetic list/detail
   * badge. Callers with a real precondition riding on the answer (e.g. `shareBrief`, which
   * would otherwise misreport an outage as "no mailing list configured") should use
   * {@link hasMailingListStrict} instead.
   */
  private async getMailingListCountByCommittee(req: Request, committeeId: string): Promise<number> {
    const found = await this.getCommitteesWithMailingList(req, [committeeId]);
    return found.has(committeeId) ? 1 : 0;
  }

  /**
   * Returns pending committee_invite resources for {@link email}, without display enrichment.
   */
  private async fetchPendingCommitteeInvitesByEmail(req: Request, email: string): Promise<CommitteeInvite[]> {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      return [];
    }

    // Don't log the invitee email — it's PII and the request is already correlated by req.id and
    // the authenticated session. The upstream query is still scoped to normalizedEmail.
    logger.debug(req, 'fetch_pending_committee_invites', 'Fetching pending committee invitations for user');

    const invites = await fetchAllQueryResources<CommitteeInvite>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<CommitteeInvite>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
        type: 'committee_invite',
        tags: `invitee_email:${normalizedEmail}`,
        ...(pageToken && { page_token: pageToken }),
      })
    );

    return invites.filter((invite) => invite.status === 'pending');
  }

  /**
   * Filters {@link pending} invites to those whose committee UID matches {@link resourceUid}.
   * Used by the legacy LFID invite flow where the JWT carries the committee UID (resource_uid)
   * but not the exact invite UID.
   *
   * Returns an empty array when no match is found — the caller should treat this as
   * "not yet visible" and retry (FGA invitee tuple may still be propagating).
   */
  private selectCommitteeInvitesForLfidAccept(pending: CommitteeInvite[], resourceUid: string): CommitteeInvite[] {
    const trimmedResourceUid = resourceUid.trim();
    if (!trimmedResourceUid) {
      return [];
    }
    return pending.filter((invite) => invite.committee_uid === trimmedResourceUid);
  }

  /** Maps an upstream folder to the shape the Documents tab lists. */
  private toFolderDocument(folder: CommitteeFolder): CommitteeDocument {
    return {
      uid: folder.uid,
      type: 'folder',
      name: folder.name,
      created_at: folder.created_at,
      updated_at: folder.updated_at,
      uploaded_by: resolveAuditUserDisplayName(folder.created_by, folder.created_by_username),
      committee_uid: folder.committee_uid,
    };
  }

  /** Maps an upstream link to the shape the Documents tab lists. */
  private toLinkDocument(link: CommitteeLink): CommitteeDocument {
    return {
      uid: link.uid,
      type: 'link',
      name: link.name,
      url: link.url,
      description: link.description,
      created_at: link.created_at,
      updated_at: link.updated_at,
      uploaded_by: resolveAuditUserDisplayName(link.created_by, link.created_by_username),
      parent_uid: link.folder_uid,
      committee_uid: link.committee_uid,
    };
  }

  /** Maps an upstream uploaded file, from the upstream or the indexer, to the shape the Documents tab lists. */
  private toFileDocument(file: CommitteeDocumentQueryResult): CommitteeDocument {
    return {
      uid: file.uid,
      type: 'file',
      name: file.name,
      description: file.description,
      file_size: file.file_size,
      mime_type: file.content_type,
      created_at: file.created_at,
      updated_at: file.updated_at,
      uploaded_by: resolveAuditUserDisplayName(file.created_by, file.uploaded_by_username),
      parent_uid: file.folder_uid,
      committee_uid: file.committee_uid,
    };
  }
}
