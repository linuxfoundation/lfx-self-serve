// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import {
  COMPOSER_ATTENDEE_LOCK,
  HTTP_HEADERS,
  IMPORT_REGISTRANTS_MAX,
  MEETING_ROLLUP_QUERY_MAX_PROJECTS,
  NO_RESPONSE_RESETS,
  QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
  QUERY_SERVICE_MAX_PAGE_SIZE,
  QUERY_SERVICE_MAX_PAGES,
  RSVP_RESPONSES,
  VALKEY_CACHE,
} from '@lfx-one/shared/constants';
import { QueryServiceMeetingType } from '@lfx-one/shared/enums';
// Deep import, not the '@lfx-one/shared/validators' barrel: that barrel re-exports Angular
// ValidatorFns (e.g. meeting.validators.ts) that import '@angular/forms' at the top level. This
// server bundle's own build doesn't choke on that (unlike a standalone Node/tsx runtime — see
// development-rules.md's utils-barrel-avoidance rule), but there's no reason to pull Angular form
// machinery into the BFF for one pure function, so this file only takes the deep path.
import { recurrenceMatchesStartDate } from '@lfx-one/shared/validators/recurrence.validators';
import {
  ApiRequestOptions,
  ApiResponse,
  AttachmentDownloadUrlResponse,
  Committee,
  CreateMeetingAttachmentRequest,
  CreateMeetingRegistrantRequest,
  CreateMeetingRequest,
  CreateMeetingRsvpRequest,
  ITXCreateMeetingResponseRequest,
  ITXCreatePastMeetingParticipantRequest,
  ITXMeetingResponseResult,
  ITXPastMeetingParticipantResult,
  ITXUpdatePastMeetingParticipantRequest,
  Meeting,
  MeetingAttachment,
  MeetingHostCandidate,
  MeetingJoinURL,
  MeetingRecurrence,
  MeetingRegistrant,
  MeetingRegistrantsByVerifiedEmails,
  MeetingRegistrationRemovalResult,
  MeetingRollupFilterOptions,
  MeetingRollupFilters,
  MeetingRollupGroupOption,
  MeetingResponseResets,
  MeetingRsvp,
  PaginatedResponse,
  PastMeeting,
  PastMeetingAttachment,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastMeetingSummary,
  PastMeetingTranscript,
  PastMeetingTranscriptContent,
  PastOccurrenceSummary,
  PresignAttachmentRequest,
  PresignAttachmentResponse,
  QueryServiceCountResponse,
  QueryServiceResponse,
  UpdateMeetingAttachmentRequest,
  UpdateMeetingOccurrenceRequest,
  UpdateMeetingRegistrantRequest,
  UpdateMeetingRequest,
  UpdatePastMeetingSummaryRequest,
} from '@lfx-one/shared/interfaces';
import {
  buildEndSeriesBeforeOccurrenceRequest,
  buildRecurrenceNeverEndDate,
  getPastMeetingTranscriptUrl,
  isFirstMeetingOccurrence,
  isMeetingAttendeeListShared,
  isMeetingMessageGuestOfOccurrence,
  isSameOccurrenceId,
  isShowMeetingAttendeesLocked,
  isUnresolvableParticipantName,
  mapITXResponseToMeetingRsvp,
  normalizeIndexedMeetingAiSummary,
  normalizeIndexedMeetingInviteResponses,
  occurrenceIdToMs,
  occurrenceIdToSeconds,
  filterStaleRsvps,
  resolveRsvpFreshnessOccurrenceId,
  selectApplicableRsvp,
  selectPrimaryPastMeetingSummary,
  toPastMeetingHosts,
} from '@lfx-one/shared/utils';
import { Request } from 'express';

import { ResourceNotFoundError, AuthorizationError, ServiceValidationError } from '../errors';
import { fetchEntityProject, toEntityProjectFields } from '../helpers/entity-project-enrichment.helper';
import { attachRsvpsToRegistrants, filterRsvpsToActiveRegistrants } from '../helpers/meeting-rsvp.helper';
import {
  DATE_SCOPED_REGISTRANT_QUERY,
  NON_NULLABLE_UPSTREAM_REGISTRANT_KEYS,
  RENAMED_REGISTRANT_KEYS,
  UPDATE_ONLY_PASSTHROUGH_REGISTRANT_KEYS,
  UPSTREAM_PASSTHROUGH_REGISTRANT_KEYS,
} from '../constants';
import { pollEndpoint } from '../helpers/poll-endpoint.helper';
import {
  buildRollupScopedQuery,
  isRollupGroups,
  isRollupScope,
  narrowRollupScope,
  readRollupFilters,
  readRollupRootUid,
} from '../helpers/meeting-rollup.helper';
import { fetchAllQueryResources, isUnsatisfiableFilterError } from '../helpers/query-service.helper';
import { encodePathSegment } from '../helpers/url-validation';
import { getEffectiveEmail, getEffectiveUsername, getUsernameFromAuth, stripAuthPrefix } from '../utils/auth-helper';
import { generateM2MToken } from '../utils/m2m-token.util';
import { coalescePerUserOrgFetch } from '../utils/single-flight';
import { AccessCheckService } from './access-check.service';
import { CommitteeService } from './committee.service';
import { logger } from './logger.service';
import { MicroserviceProxyService } from './microservice-proxy.service';
import { ProjectService } from './project.service';
import { UserVerifiedEmailsService } from './user-verified-emails.service';
import { withPerUserCache } from './valkey.service';

/**
 * Service for handling meeting business logic with microservice proxy
 */
export class MeetingService {
  private accessCheckService: AccessCheckService;
  private committeeService: CommitteeService;
  private microserviceProxy: MicroserviceProxyService;
  private projectService: ProjectService;
  private userVerifiedEmailsService: UserVerifiedEmailsService;

  public constructor() {
    this.accessCheckService = new AccessCheckService();
    this.committeeService = new CommitteeService();
    this.microserviceProxy = new MicroserviceProxyService();
    this.projectService = new ProjectService();
    this.userVerifiedEmailsService = new UserVerifiedEmailsService();
  }

  /**
   * Fetches all meetings based on query parameters
   */
  public async getMeetings(
    req: Request,
    query: Record<string, any> = {},
    meetingType: QueryServiceMeetingType = 'v1_meeting',
    access: boolean = true
  ): Promise<PaginatedResponse<Meeting>> {
    logger.debug(req, 'get_meetings', 'Starting meeting fetch', {
      type: meetingType,
      query_params: Object.keys(query),
    });

    const scopedQuery = await this.applyRollupScope(req, query, 'get_meetings');
    if (!scopedQuery) {
      return { data: [], page_token: undefined };
    }
    const params = {
      ...scopedQuery,
      type: meetingType,
    };

    const { resources, page_token } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      params
    );

    logger.debug(req, 'get_meetings', 'Fetched resources from query service', {
      count: resources.length,
      type: meetingType,
      has_more_pages: !!page_token,
    });

    let meetings: Meeting[] = resources.map((resource) =>
      normalizeIndexedMeetingInviteResponses(
        normalizeIndexedMeetingAiSummary({
          ...resource.data,
          id: resource.data.id || resource.id?.split(':').pop() || resource.id,
        })
      )
    );

    // Enrich meetings with project names and committee data in parallel (independent enrichments)
    const hasCommittees = meetings.some((m) => m.committees && m.committees.length > 0);

    logger.debug(req, 'get_meetings', 'Enriching meetings with project names and committee data', {
      count: meetings.length,
      has_committees: hasCommittees,
    });

    const [meetingsWithProjects, committeeNameMap] = await Promise.all([
      this.getMeetingProjectName(req, meetings),
      hasCommittees ? this.getCommitteeNameMap(req, meetings) : Promise.resolve(new Map<string, string>()),
    ]);

    // Merge committee names into project-enriched meetings
    meetings = meetingsWithProjects;
    if (hasCommittees && committeeNameMap.size > 0) {
      meetings
        .filter((m) => m.committees && m.committees.length > 0)
        .forEach((m) => {
          m.committees = m.committees.map((c) => ({
            uid: c.uid,
            name: committeeNameMap.get(c.uid) || c.name,
            allowed_voting_statuses: c.allowed_voting_statuses,
          }));
        });
    }

    if (access) {
      logger.debug(req, 'get_meetings', 'Adding access control information', {
        count: meetings.length,
      });
      // Add writer access field to all meetings
      const accessMeetings = await this.accessCheckService.addAccessToResources(req, meetings, meetingType, 'organizer');
      return { data: accessMeetings, page_token };
    }

    logger.debug(req, 'get_meetings', 'Completed meeting fetch', {
      final_count: meetings.length,
    });

    return { data: meetings, page_token };
  }

  /**
   * The listed `v1_meeting` records the viewer can read, with the `organizer` access field and no other enrichment.
   * @description Ids missing from the index, or hidden from the viewer, are left out.
   */
  public async getMeetingsByIds(req: Request, ids: string[]): Promise<Meeting[]> {
    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
      type: 'v1_meeting',
      tags: ids.map((id) => `meeting_id:${id}`),
      page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
    });
    const meetings = resources.map((resource) =>
      normalizeIndexedMeetingInviteResponses(
        normalizeIndexedMeetingAiSummary({ ...resource.data, id: resource.data.id || resource.id?.split(':').pop() || resource.id })
      )
    );
    return this.accessCheckService.addAccessToResources(req, meetings, 'v1_meeting', 'organizer');
  }

  /**
   * Fetches the count of meetings based on query parameters
   */
  public async getMeetingsCount(req: Request, query: Record<string, any> = {}, meetingType: string = 'v1_meeting'): Promise<number> {
    logger.debug(req, 'get_meetings_count', 'Fetching meeting count', {
      type: meetingType,
      query_params: Object.keys(query),
    });

    const scopedQuery = await this.applyRollupScope(req, query, 'get_meetings_count');
    if (!scopedQuery) {
      return 0;
    }
    const params = {
      ...scopedQuery,
      type: meetingType,
    };

    const { count } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(req, 'LFX_V2_SERVICE', '/query/resources/count', 'GET', params);

    return count;
  }

  /**
   * Options for a roll-up's filters (GH-5566): the projects in the tree under `rootUid` and their
   * groups, both as the caller can see them, sorted by name. The group categories feed the Group type
   * filter.
   */
  public async getRollupFilterOptions(req: Request, rootUid: string): Promise<MeetingRollupFilterOptions> {
    // One walk feeds the projects, the groups and the completeness flag, so they always describe the same tree.
    const scope = await this.resolveRollupScope(req, rootUid);
    const { uids: scopeUids, complete: treeComplete } = scope;
    const [projectMap, groups] = await Promise.all([this.projectService.getProjectsByIds(req, scopeUids), this.resolveRollupGroups(req, rootUid, scope)]);

    const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name);
    const projects = [...projectMap.values()].map((project) => ({ uid: project.uid, name: project.name, slug: project.slug })).sort(byName);
    // The list covers the tree only if the walk was complete and every resolved project's details loaded.
    const complete = treeComplete && scopeUids.every((uid) => projectMap.has(uid));
    return { projects, groups: groups.filter((group) => group.name).sort(byName), complete };
  }

  /**
   * Fetches a single meeting by UID
   *
   * @param options.access - When true (default), add the caller's organizer access fields.
   * @param options.includeProject - When true, enrich the payload with the meeting's project fields
   * (`project_slug`, `project_name`, `is_foundation`) so clients can reconcile project context
   * from the meeting itself. Opt-in because the public
   * meeting controller side-cars the project separately and other callers (e.g.
   * getMyMeetingRegistrants) only need the organizer flag — neither should pay for the extra
   * project fetch. An options object (not boolean positionals) keeps call sites self-describing
   * and makes swapping the two flags a type error — see CommitteeService.getCommitteeById.
   */
  public async getMeetingById(
    req: Request,
    meetingUid: string,
    meetingType: QueryServiceMeetingType = 'v1_meeting',
    options: { access?: boolean; includeProject?: boolean; onEtag?: (etag: string) => void } = {}
  ): Promise<Meeting> {
    const { access = true, includeProject = false, onEtag } = options;
    logger.debug(req, 'get_meeting_by_id', 'Fetching meeting by ID', {
      meeting_id: meetingUid,
      type: meetingType,
    });

    // All meetings are now ITX-managed, use the ITX endpoint. The response headers are only read
    // when the caller asked for the ETag (`onEtag`), so every other read keeps the data-only call.
    const meetingPath = `/itx/meetings/${encodePathSegment(meetingUid)}`;
    let upstreamMeeting: Meeting;
    if (onEtag) {
      const upstream = await this.microserviceProxy.proxyRequestWithResponse<Meeting>(req, 'LFX_V2_SERVICE', meetingPath, 'GET');
      upstreamMeeting = upstream.data;
      const etag = this.readEtag(upstream.headers);
      if (etag !== undefined) {
        onEtag(etag);
      }
    } else {
      upstreamMeeting = await this.microserviceProxy.proxyRequest<Meeting>(req, 'LFX_V2_SERVICE', meetingPath, 'GET');
    }
    const meeting = normalizeIndexedMeetingInviteResponses(upstreamMeeting);

    // Set the meeting ID from the URL param
    meeting.id = meetingUid;

    if (!meeting || !meeting.id) {
      throw new ResourceNotFoundError('Meeting', meetingUid, {
        operation: 'get_meeting_by_id',
        service: 'meeting_service',
        path: `/itx/meetings/${encodePathSegment(meetingUid)}`,
      });
    }

    const committees = meeting.committees && meeting.committees.length > 0 ? meeting.committees : null;

    if (committees) {
      logger.debug(req, 'get_meeting_by_id', 'Enriching meeting with committee data', {
        meeting_id: meetingUid,
        committee_count: committees.length,
      });
    }

    // Project enrichment runs in parallel with the committee-name lookup (both depend only on
    // the meeting payload), so it adds no sequential latency.
    const [project, committeeNameMap] = await Promise.all([
      includeProject
        ? fetchEntityProject(req, this.projectService, meeting.project_uid, { operation: 'get_meeting_by_id', meeting_id: meeting.id })
        : Promise.resolve(null),
      committees ? this.getCommitteeNameMap(req, [meeting]) : Promise.resolve(null),
    ]);
    if (project) {
      Object.assign(meeting, toEntityProjectFields(project));
    }

    if (committees && committeeNameMap) {
      meeting.committees = committees.map((c) => ({
        uid: c.uid,
        name: committeeNameMap.get(c.uid) || c.name,
        allowed_voting_statuses: c.allowed_voting_statuses,
      }));
    }

    if (access) {
      logger.debug(req, 'get_meeting_by_id', 'Adding access control information', {
        meeting_id: meetingUid,
      });
      // Add writer access field to the meeting
      return await this.accessCheckService.addAccessToResource(req, meeting, meetingType, 'organizer');
    }

    logger.debug(req, 'get_meeting_by_id', 'Completed meeting fetch', {
      meeting_id: meetingUid,
    });

    return meeting;
  }

  /**
   * Fetches the host key for a meeting from the v1_meeting_host_credentials indexed object.
   *
   * The query service enforces FGA on this object type (access_check_relation: "host" on
   * v1_meeting), so it only returns data when the caller holds the derived host relation —
   * covering direct Zoom co-hosts (registrants with Host=true) as well as anyone with an
   * organizer/writer/coordinator role (project writers, committee writers, meeting coordinators).
   * Must be called with the user's bearer token — NOT an M2M token. Pass `options.bearerToken`
   * when running this in parallel with other calls that use a different identity (e.g. an M2M
   * project fetch), so the call doesn't race on `req.bearerToken`.
   *
   * Returns the 6-digit host key string, or null when the user has no access or no credentials
   * document has been indexed yet.
   */
  public async getMeetingHostKey(req: Request, meetingId: string, options?: ApiRequestOptions): Promise<string | null> {
    logger.debug(req, 'get_meeting_host_key', 'Fetching host key credentials', { meeting_id: meetingId });

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<{ host_key: string }>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      { type: 'v1_meeting_host_credentials', tags: `meeting_id:${meetingId}` },
      undefined,
      undefined,
      options
    );

    const hostKey = resources?.[0]?.data?.host_key;
    return hostKey || null;
  }

  /**
   * Fetches a single past meeting by UID via ITX endpoint
   *
   * @param options.includeProject - When true, enrich the payload with the meeting's project
   * fields (`project_slug`, `project_name`, `is_foundation`) so clients can reconcile project
   * context from the past meeting itself — mirrors `getMeetingById`'s `includeProject` option.
   * Opt-in because most callers (e.g. the past-meetings list) only need the raw ITX payload.
   */
  public async getPastMeetingById(req: Request, pastMeetingUid: string, options: { includeProject?: boolean } = {}): Promise<PastMeeting> {
    const { includeProject = false } = options;
    logger.debug(req, 'get_past_meeting_by_id', 'Fetching past meeting by ID', {
      past_meeting_id: pastMeetingUid,
    });

    const meeting = await this.microserviceProxy.proxyRequest<PastMeeting>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}`,
      'GET'
    );

    if (!meeting) {
      throw new ResourceNotFoundError('Past Meeting', pastMeetingUid, {
        operation: 'get_past_meeting_by_id',
        service: 'meeting_service',
        path: `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}`,
      });
    }

    meeting.id = pastMeetingUid;

    if (meeting.committees && meeting.committees.length > 0) {
      logger.debug(req, 'get_past_meeting_by_id', 'Enriching past meeting with committee data', {
        past_meeting_id: pastMeetingUid,
        committee_count: meeting.committees.length,
      });
      const committeeNameMap = await this.getCommitteeNameMap(req, [meeting]);
      meeting.committees = meeting.committees.map((c) => ({
        uid: c.uid,
        name: committeeNameMap.get(c.uid) || c.name,
        allowed_voting_statuses: c.allowed_voting_statuses,
      }));
    }

    if (includeProject) {
      const project = await fetchEntityProject(req, this.projectService, meeting.project_uid, {
        operation: 'get_past_meeting_by_id',
        past_meeting_id: pastMeetingUid,
      });
      if (project) {
        Object.assign(meeting, toEntityProjectFields(project));
      }
    }

    logger.debug(req, 'get_past_meeting_by_id', 'Completed past meeting fetch', {
      past_meeting_id: pastMeetingUid,
    });

    return meeting;
  }

  /**
   * Fetches all past occurrences of a meeting series as a minimal timestamp projection.
   *
   * Each past occurrence is its own v1_past_meeting record keyed by the series UID
   * (`meeting_id`). No `filter_grants` — callers run this in a public/M2M context and
   * the projection carries timestamps only. Completeness is not guaranteed: a later-page
   * fetch failure returns the pages already accumulated (acceptable for navigation).
   *
   * By default a fetch failure is swallowed and treated as "no occurrences" — fine for
   * navigation callers. Callers that need to distinguish "genuinely no history" from
   * "history is unknown because the fetch failed" (e.g. reconciliation, which must not
   * treat a failed fetch as a complete candidate pool) should pass `throwOnFailure: true`.
   */
  public async getPastOccurrencesForMeeting(req: Request, meetingUid: string, options: { throwOnFailure?: boolean } = {}): Promise<PastOccurrenceSummary[]> {
    logger.debug(req, 'get_past_occurrences_for_meeting', 'Fetching past occurrences', {
      meeting_id: meetingUid,
    });

    const records = await fetchAllQueryResources<PastMeeting>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_past_meeting',
          filters: [`meeting_id:${meetingUid}`],
          page_size: 500,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: options.throwOnFailure }
    ).catch((error) => {
      if (options.throwOnFailure) {
        throw error;
      }
      logger.warning(req, 'get_past_occurrences_for_meeting', 'Failed to fetch past occurrences, returning empty list', {
        meeting_id: meetingUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return [] as PastMeeting[];
    });

    // The indexed v1_past_meeting projection never carries scheduled_start_time — its source
    // struct (upstream PastMeetingEventData) has no such field, only start_time (verified against
    // `lfx-v2-meeting-service`'s internal/domain/models/event_models.go and
    // cmd/meeting-api/eventing/past_meeting_event_handler.go; see the "Meetings" paragraph in
    // committee-activity.service.ts's fetchSize comment) — but this code still accepts either,
    // matching sortPastMeetingsDescending's defensive shape rather than assuming the verified
    // absence holds forever.
    const dropped = records.filter((r) => !r.meeting_and_occurrence_id || !(r.scheduled_start_time || r.start_time));
    if (dropped.length > 0) {
      logger.warning(req, 'get_past_occurrences_for_meeting', 'Dropping past occurrences missing composite id or start time', {
        meeting_id: meetingUid,
        dropped_count: dropped.length,
      });
    }

    const summaries = records
      .filter((r): r is PastMeeting & { meeting_and_occurrence_id: string } => !!r.meeting_and_occurrence_id && !!(r.scheduled_start_time || r.start_time))
      .map(
        (r): PastOccurrenceSummary => ({
          meeting_and_occurrence_id: r.meeting_and_occurrence_id,
          scheduled_start_time: r.scheduled_start_time || r.start_time,
          scheduled_end_time: r.scheduled_end_time || undefined,
        })
      )
      .sort((a, b) => new Date(a.scheduled_start_time).getTime() - new Date(b.scheduled_start_time).getTime());

    logger.debug(req, 'get_past_occurrences_for_meeting', 'Completed past occurrences fetch', {
      meeting_id: meetingUid,
      count: summaries.length,
    });

    return summaries;
  }

  /**
   * Resolves the organizer identity fields (`created_by` and `owner`) for a set of live
   * `v1_meeting` UIDs by querying the indexed projection — the only source that carries
   * them (the ITX detail payload and webhook-created past meetings do not, and
   * `v1_past_meeting` never carries `owner`).
   *
   * Batches the lookup with the query service's OR-semantics `tags` param so a page of
   * meetings costs one call per chunk rather than N. UIDs that no longer resolve (deleted
   * series) are simply absent from the returned map, so callers omit the organizer display.
   *
   * Values are returned as indexed — zero-valued owners (meetings predating the field) are
   * NOT filtered here; callers vet them via `resolveMeetingOwner` before writing.
   *
   * @returns Map of meeting UID → `{ created_by?, owner? }`, only for meetings carrying at least one.
   */
  public async resolveCreatedByForMeetings(req: Request, meetingUids: string[]): Promise<Map<string, Pick<Meeting, 'created_by' | 'owner'>>> {
    const result = new Map<string, Pick<Meeting, 'created_by' | 'owner'>>();
    const uniqueUids = [...new Set(meetingUids.filter(Boolean))];
    if (uniqueUids.length === 0) {
      return result;
    }

    logger.debug(req, 'resolve_created_by_for_meetings', 'Resolving created_by/owner from v1_meeting index', {
      requested: meetingUids.length,
      unique: uniqueUids.length,
    });

    // CHUNK_SIZE caps how many UIDs ride one tags-param query; CONCURRENCY caps how many of those
    // chunk queries run at once. The Me-lens path can supply hundreds of past meetings, so running
    // chunks in bounded-concurrency waves avoids serial latency proportional to meeting count while
    // keeping per-chunk failure isolation (a failed chunk is skipped, not fatal).
    const CHUNK_SIZE = 50;
    const CONCURRENCY = 5;

    const chunks: string[][] = [];
    for (let i = 0; i < uniqueUids.length; i += CHUNK_SIZE) {
      chunks.push(uniqueUids.slice(i, i + CHUNK_SIZE));
    }

    // Paginate manually (rather than via fetchAllQueryResources) so we keep each resource's wrapper
    // id: the canonical UID is `data.id` when present, else the `type:uid` wrapper id split — the
    // same normalization getMeetings uses. Keying on `data.id` alone would miss rows where it's
    // absent, so meeting_id lookups would silently never hit the map.
    const fetchChunk = async (chunk: string[]): Promise<void> => {
      try {
        let pageToken: string | undefined;
        let page = 0;
        const requestedTokens = new Set<string>();
        do {
          page++;
          const response = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
            type: 'v1_meeting',
            tags: chunk,
            ...(pageToken && { page_token: pageToken }),
          });
          for (const resource of response.resources) {
            const uid = resource.data?.id || resource.id?.split(':').pop() || resource.id;
            const createdBy = resource.data?.created_by;
            const owner = resource.data?.owner;
            if (uid && (createdBy || owner)) {
              result.set(uid, {
                ...(createdBy ? { created_by: createdBy } : {}),
                ...(owner ? { owner } : {}),
              });
            }
          }
          pageToken = response.page_token;
          // Same bound as fetchAllQueryResources (#4964): stop this chunk on a repeated token or at the
          // page cap, keeping the entries already mapped — consistent with the per-chunk failure skip below.
          if (pageToken) {
            let stopReason: 'repeated_page_token' | 'max_pages' | undefined;
            if (requestedTokens.has(pageToken)) {
              stopReason = 'repeated_page_token';
            } else if (page >= QUERY_SERVICE_MAX_PAGES) {
              stopReason = 'max_pages';
            }
            if (stopReason) {
              logger.warning(req, 'resolve_created_by_for_meetings', 'Pagination stopped early for a chunk', {
                chunk_size: chunk.length,
                page,
                reason: stopReason,
              });
              break;
            }
            requestedTokens.add(pageToken);
          }
        } while (pageToken);
      } catch (error) {
        logger.warning(req, 'resolve_created_by_for_meetings', 'Failed to resolve created_by for a chunk, skipping', {
          chunk_size: chunk.length,
          err: error,
        });
      }
    };

    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      const wave = chunks.slice(i, i + CONCURRENCY);
      await Promise.all(wave.map((chunk) => fetchChunk(chunk)));
    }

    // Surface partial-failure completeness: a resolved count below requested means some chunks
    // failed and were skipped (those meetings render without an organizer rather than erroring).
    logger.debug(req, 'resolve_created_by_for_meetings', 'Resolved created_by/owner lookups', {
      requested: uniqueUids.length,
      resolved: result.size,
    });

    return result;
  }

  /**
   * Creates a new meeting with automatic organizer assignment
   */
  public async createMeeting(req: Request, meetingData: CreateMeetingRequest): Promise<Meeting> {
    if (meetingData.recurrence?.type) {
      this.validateRecurrenceMatchesStartDate(req, 'create_meeting', meetingData.start_time, meetingData.timezone, meetingData.recurrence);
    }

    // Get the logged-in user's username to set as organizer
    const username = await getUsernameFromAuth(req);

    // Include organizers in the create payload
    const createPayload = {
      ...meetingData,
      ...(username && { organizers: [username] }),
      ...(meetingData.recurrence?.type && { recurrence: this.normalizeRecurrence(req, meetingData.recurrence) }),
    };

    // Defense in depth: the form disables this control, but a direct API caller must not be able
    // to opt a board meeting into sharing its guest list. A restricted meeting
    // keeps any explicit `true` from a caller allowed to edit it — in practice only the meeting
    // composer sends one — and is forced off otherwise.
    if (
      isShowMeetingAttendeesLocked(createPayload.meeting_type, createPayload.restricted, {
        allowRestricted: createPayload.show_meeting_attendees === true,
      })
    ) {
      createPayload.show_meeting_attendees = false;
    }

    const sanitizedPayload = logger.sanitize({ createPayload });
    logger.debug(req, 'create_meeting', 'Creating meeting payload', sanitizedPayload);

    const newMeeting = await this.microserviceProxy.proxyRequest<Meeting>(req, 'LFX_V2_SERVICE', '/itx/meetings', 'POST', undefined, createPayload, {
      ['X-Sync']: 'true',
    });

    // After creating, fetch the meeting with retry to handle permission propagation delay.
    // The GET may return 403 initially due to a race condition — permissions are eventually consistent.
    const meetingId = newMeeting.id;
    let fetchedMeeting: Meeting | undefined;

    const resolved = await pollEndpoint({
      req,
      operation: 'create_meeting',
      pollFn: async () => {
        try {
          const meeting = await this.microserviceProxy.proxyRequest<Meeting>(req, 'LFX_V2_SERVICE', `/itx/meetings/${encodePathSegment(meetingId)}`, 'GET');
          meeting.id = meetingId;
          fetchedMeeting = meeting;
          return true;
        } catch (error: any) {
          const is403 = error?.statusCode === 403 || error?.status === 403;
          if (is403) return false;
          throw error;
        }
      },
      metadata: { meeting_id: meetingId },
    });

    if (resolved && fetchedMeeting) {
      return fetchedMeeting;
    }

    logger.warning(req, 'create_meeting', 'Failed to fetch created meeting, returning POST response', { meeting_id: meetingId });
    return newMeeting;
  }

  /**
   * Updates a meeting directly via microservice proxy
   */
  public async updateMeeting(req: Request, meetingUid: string, meetingData: UpdateMeetingRequest, ifMatch?: string): Promise<ApiResponse<void>> {
    // Fetch existing meeting to merge organizers. Its ETag guards the write below unless the caller
    // supplied the one its form was built from, which is the stronger of the two.
    const existingResponse = await this.microserviceProxy.proxyRequestWithResponse<Meeting>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}`,
      'GET'
    );
    const existingMeeting = existingResponse.data;
    const writeEtag = this.callerEtag(ifMatch) || this.readEtag(existingResponse.headers);

    // Get the logged-in user's username to maintain organizer if not provided
    const username = await getUsernameFromAuth(req);

    // Create organizers array ensuring no duplicates or null values
    const existingOrganizers = existingMeeting.organizers || [];
    const organizersSet = new Set(existingOrganizers.filter((organizer) => organizer != null));

    // Add current user as organizer if username exists and not already included
    if (username) {
      organizersSet.add(username);
    }

    // `recurrence` omitted from the body (as opposed to explicitly nulled, which means "clear it")
    // leaves the stored recurrence in place upstream — the request body is unvalidated, so a direct
    // API caller changing only start_time this way must still be checked against what will actually
    // end up stored, not just whatever this one request happened to resend.
    const effectiveRecurrence = meetingData.recurrence === undefined ? existingMeeting.recurrence : meetingData.recurrence;
    const effectiveStartTime = meetingData.start_time ?? existingMeeting.start_time;
    const effectiveTimezone = meetingData.timezone ?? existingMeeting.timezone;
    // The composer resends the series' own stored start_time whenever the organizer hasn't touched
    // the date (see meeting-composer-form.service.ts), including on a meeting whose stored start_time
    // already predates this check (e.g. linuxfoundation/lfx-self-serve-ops#2143's own incident
    // meetings) — this save isn't making that inconsistency any worse, so only a save that actually
    // changes the date, the timezone, or the pattern needs to pass the check, not one that merely
    // resends what's already live.
    if (effectiveRecurrence?.type && !this.isRecurrencePatternUnchanged(existingMeeting, effectiveStartTime, effectiveTimezone, effectiveRecurrence)) {
      this.validateRecurrenceMatchesStartDate(req, 'update_meeting', effectiveStartTime, effectiveTimezone, effectiveRecurrence);
    }

    // Include organizers in the update payload
    const updatePayload = {
      ...meetingData,
      organizers: Array.from(organizersSet),
      ...(meetingData.recurrence?.type && { recurrence: this.normalizeRecurrence(req, meetingData.recurrence) }),
    };

    // A blank type is not a type change: the body is unvalidated, so `meeting_type: ""` would
    // otherwise read as "not Board" and lift the lock off a board meeting that is still one.
    const submittedType = typeof meetingData.meeting_type === 'string' ? meetingData.meeting_type.trim() : meetingData.meeting_type;
    const meetingType = submittedType || existingMeeting.meeting_type;
    const restricted = meetingData.restricted ?? existingMeeting.restricted;
    // Defense in depth: the form disables this control, but a direct API caller must not be able
    // to opt a board meeting into sharing its guest list. A restricted (invite-only) meeting is
    // read and written under the same composer rule (#5438): an explicit choice is forwarded, and a
    // body that omits the flag leaves the organizer's stored choice alone.
    if (isShowMeetingAttendeesLocked(meetingType, restricted, COMPOSER_ATTENDEE_LOCK)) {
      updatePayload.show_meeting_attendees = false;
    } else if (
      meetingData.show_meeting_attendees == null &&
      isShowMeetingAttendeesLocked(existingMeeting.meeting_type, existingMeeting.restricted, COMPOSER_ATTENDEE_LOCK)
    ) {
      // Unlocking a board meeting with no choice of its own. Upstream keeps whatever the body
      // omits, and a row written before the lock existed can still hold `true`, so the stale value
      // would survive the unlock and start sharing the guest list. A locked meeting never carried
      // an organizer decision to inherit — the same reading `getSavedAttendeeVisibility` gives the form.
      updatePayload.show_meeting_attendees = false;
    }

    const sanitizedPayload = logger.sanitize({ updatePayload });
    logger.debug(req, 'update_meeting', 'Updating meeting payload', sanitizedPayload);

    return await this.microserviceProxy.proxyRequestWithResponse<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}`,
      'PUT',
      undefined,
      updatePayload,
      writeEtag === undefined ? undefined : { [HTTP_HEADERS.IF_MATCH]: writeEtag }
    );
  }

  /**
   * Deletes a meeting directly via microservice proxy
   * @description An optional note is sent as the DELETE body and forwarded upstream with the cancellation.
   * Without one no body is sent, so the request is unchanged from before.
   */
  public async deleteMeeting(req: Request, meetingUid: string, note?: string): Promise<void> {
    logger.debug(req, 'delete_meeting', 'Deleting meeting', {
      meeting_id: meetingUid,
      has_note: !!note,
    });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}`,
      'DELETE',
      undefined,
      note ? { note } : undefined
    );

    // After deleting, poll the query service until the meeting no longer appears.
    // The upstream service uses eventual consistency, so the resource may still be indexed briefly.
    await pollEndpoint({
      req,
      operation: 'delete_meeting',
      pollFn: async () => {
        const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<Meeting>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          type: 'v1_meeting',
          tags: `${meetingUid}`,
        });
        return resources.length === 0;
      },
      metadata: { meeting_id: meetingUid },
    });
  }

  /**
   * Cancels a meeting occurrence directly via microservice proxy
   * @description An optional note is sent as the DELETE body; upstream includes it in the cancellation
   * emails to guests. Without one no body is sent, so the request is unchanged from before.
   */
  public async cancelOccurrence(req: Request, meetingUid: string, occurrenceId: string, note?: string): Promise<void> {
    logger.debug(req, 'cancel_occurrence', 'Canceling meeting occurrence', {
      meeting_id: meetingUid,
      occurrence_id: occurrenceId,
      has_note: !!note,
    });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/occurrences/${encodePathSegment(occurrenceId)}`,
      'DELETE',
      undefined,
      note ? { note } : undefined
    );
  }

  /**
   * Cancels an occurrence and every later one, keeping the earlier dates, by ending the series just before it.
   * @description Upstream has no cancel-following action; it ends a series through the meeting write, so this
   * resends the stored meeting with only its recurrence end changed (see `buildEndSeriesBeforeOccurrenceRequest`)
   * and guests get the updated invitation for the shorter series. The meeting is read first and its ETag guards the
   * write, so a change made in between is refused rather than overwritten. No reason can go along: that write
   * carries none. From the first date this is a whole-series cancel, which is refused here; use `deleteMeeting`.
   * @throws ServiceValidationError when the meeting does not recur or the date is the first of the series
   * @throws ResourceNotFoundError when the meeting has no such occurrence
   */
  public async cancelFollowingOccurrences(req: Request, meetingUid: string, occurrenceId: string): Promise<void> {
    const operation = 'cancel_following_occurrences';
    logger.debug(req, operation, 'Cancelling an occurrence and every later one', { meeting_id: meetingUid, occurrence_id: occurrenceId });

    const response = await this.microserviceProxy.proxyRequestWithResponse<Meeting>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}`,
      'GET'
    );
    const meeting = response.data;

    if (!meeting.recurrence?.type) {
      throw ServiceValidationError.forField('occurrenceId', 'Only a recurring meeting has following occurrences to cancel.', {
        operation,
        service: 'meeting_service',
      });
    }

    const occurrence = (meeting.occurrences ?? []).find((candidate) => isSameOccurrenceId(candidate.occurrence_id, occurrenceId));
    if (!occurrence) {
      throw new ResourceNotFoundError('Meeting occurrence', occurrenceId, {
        operation,
        service: 'meeting_service',
        path: `/itx/meetings/${encodePathSegment(meetingUid)}`,
      });
    }

    if (isFirstMeetingOccurrence(meeting, occurrence)) {
      throw ServiceValidationError.forField(
        'occurrenceId',
        'This is the first date of the series, so cancelling it and the following dates cancels the whole series.',
        {
          operation,
          service: 'meeting_service',
        }
      );
    }

    await this.updateMeeting(req, meetingUid, buildEndSeriesBeforeOccurrenceRequest(meeting, occurrence.start_time), this.readEtag(response.headers));
  }

  /**
   * Edits a single occurrence of a recurring meeting directly via microservice proxy
   * @description Upstream applies the change to this occurrence only; the rest of the series keeps its
   * schedule, title and agenda. The occurrence id is its start time, so a new `start_time` also gives it
   * a new id. LFX `title`/`description` map to upstream `topic`/`agenda`.
   */
  public async updateOccurrence(
    req: Request,
    meetingUid: string,
    occurrenceId: string,
    payload: UpdateMeetingOccurrenceRequest,
    ifMatch?: string
  ): Promise<void> {
    logger.debug(req, 'update_occurrence', 'Rescheduling meeting occurrence', {
      meeting_id: meetingUid,
      occurrence_id: occurrenceId,
      start_time: payload.start_time,
      duration: payload.duration,
      title_changed: payload.title !== undefined,
      agenda_changed: payload.description !== undefined,
    });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/occurrences/${encodePathSegment(occurrenceId)}`,
      'PUT',
      undefined,
      {
        start_time: payload.start_time,
        duration: payload.duration,
        ...(payload.title !== undefined && { topic: payload.title }),
        ...(payload.description !== undefined && { agenda: payload.description }),
      },
      // An occurrence has no revision of its own: it is guarded by the meeting's.
      await this.ifMatchFor(req, `/itx/meetings/${encodePathSegment(meetingUid)}`, ifMatch)
    );
  }

  /**
   * Fetches all registrants for a meeting.
   * @param includeRsvp - If true, includes RSVP status for each registrant.
   * @param occurrenceId - Optional occurrence id (seconds or ms) of the date the caller is
   *   rendering. Only that date's guests are returned: those invited to every date, plus those
   *   invited to that date alone (#7449), each with the RSVP that applies to it. When omitted,
   *   every registrant of the series is returned with their most recent RSVP regardless of
   *   scope — correct only for non-recurring meetings or aggregate views. See LFXV2-2864 for
   *   the seconds↔ms unit mismatch.
   * @param failOnPartial - If true, throw instead of returning a truncated roster when a
   *   later page fails. Callers that rely on the complete list for correctness (e.g.
   *   importing every registrant) should set this; default preserves the existing
   *   partial-tolerant behavior for callers that just render whatever loaded.
   * @param maxResults - If set, stop paging once the accumulated count exceeds this many
   *   registrants — bounds upstream calls for callers that only need to know "is this over N"
   *   (e.g. enforcing a size cap) rather than the true total. The returned array's length is a
   *   lower bound, not an exact count, once it exceeds `maxResults`.
   * @param allDatesOnly - Without a resolved occurrence, select only series-wide (`all`) RSVPs before choosing the newest
   * @param strictResets - If true, throw when the meeting's response resets cannot be read, instead of treating every
   *   answer as current. For callers that act on the answers (recipient selection), not ones that display them.
   */
  public async getMeetingRegistrants(
    req: Request,
    meetingUid: string,
    includeRsvp: boolean = false,
    occurrenceId?: string,
    failOnPartial: boolean = false,
    maxResults?: number,
    options?: ApiRequestOptions,
    allDatesOnly: boolean = false,
    strictResets: boolean = false
  ): Promise<MeetingRegistrant[]> {
    // Registrant records carry `parent_refs: ['meeting:<uid>']` but no indexed tags — use `parent`
    // to query parent_refs, matching the working pattern in getMeetingRsvps.
    // When maxResults bounds the walk (e.g. rejecting an over-limit roster), only that many
    // rows are ever needed — cap the page request instead of always pulling the full 1000.
    const params: Record<string, any> = {
      type: 'v1_meeting_registrant',
      parent: `meeting:${meetingUid}`,
      page_size: maxResults ? Math.min(QUERY_SERVICE_MAX_PAGE_SIZE, maxResults + 1) : QUERY_SERVICE_MAX_PAGE_SIZE,
    };

    logger.debug(req, 'get_meeting_registrants', 'Fetching meeting registrants', { meeting_id: meetingUid, params });

    const registrantsPromise = fetchAllQueryResources<MeetingRegistrant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          { ...params, ...(pageToken && { page_token: pageToken }) },
          undefined,
          undefined,
          options
        ),
      { failOnPartial, maxResults }
    ).then((rows) => (occurrenceId ? rows.filter((row) => isMeetingMessageGuestOfOccurrence(row, occurrenceId)) : rows));

    // If include_rsvp is false, the RSVP walk isn't needed at all — skip it rather than fetching
    // and discarding it.
    if (!includeRsvp) {
      return registrantsPromise;
    }

    // Fetch RSVPs via the raw page walk (`getRawMeetingRsvps`) in parallel with the roster fetch,
    // rather than going through `getMeetingRsvps` — that method does its own registrant-roster
    // walk to build the active-id filter set, which would re-walk the roster fetched above.
    // Filtering against the roster we already have is also more consistent than
    // `getMeetingRsvps`'s independent fetch: the two walks could otherwise diverge on
    // partial-page failures, attaching RSVPs for registrants that aren't even in the roster being
    // returned (LFXV2-2078).
    const [registrants, rsvps, responseResets] = await Promise.all([
      registrantsPromise,
      this.getRawMeetingRsvps(req, meetingUid, options, failOnPartial).catch((error) => {
        // A strict caller asked for a complete result and cannot tell "registrants have no RSVPs"
        // from "RSVP data failed to load" if we swallow this — rethrow instead of returning a
        // 200 with silently-missing RSVP data.
        if (failOnPartial) {
          throw error;
        }
        logger.warning(req, 'get_meeting_registrants', 'Failed to fetch RSVPs for registrants, returning registrants without RSVP data', {
          meeting_id: meetingUid,
          err: error,
        });
        return null;
      }),
      // A series view with no date is never judged; every other lookup is, including a one-off meeting's single date.
      occurrenceId || !allDatesOnly ? this.getMeetingResponseResets(req, meetingUid, strictResets) : Promise.resolve(NO_RESPONSE_RESETS),
    ]);

    if (rsvps === null) {
      return registrants;
    }

    const activeRsvps = filterRsvpsToActiveRegistrants(rsvps, registrants);
    return attachRsvpsToRegistrants(registrants, activeRsvps, occurrenceId, allDatesOnly, responseResets.resets, responseResets.oneOffOccurrenceId);
  }

  /**
   * Fetches a meeting's complete registrant roster for the committee "import registrants" flow
   * (LFXV2-2607), enforcing the authorization and size-cap rules that gate it. Business logic
   * lives here rather than in the controller per the three-file pattern
   * (docs/reviews/backend-checklist.md) — this orchestrates two domain resources plus an access
   * check and a security-critical decision, not just HTTP request/response handling.
   *
   * The query-service applies FGA filtering so that any meeting viewer can read registrant records
   * on the tolerant listing — which is by design for community-facing meetings. The committee import
   * flow imposes stricter business-logic constraints beyond viewer access: the caller must be an
   * organizer of the meeting (#2827 — otherwise any eligible committee member could export the
   * guest list of a meeting they merely can view), and must have
   * writer access on `committeeUid`, or be a member of it when it's invite_only
   * (mirroring `canSendMemberInvites()` client-side — those callers are already independently
   * authorized to send invites for that committee upstream, via their own bearer token, so
   * letting them populate the invite textarea via import grants no new privilege). Also requires
   * the committee and meeting to share a project, and refuses rosters over `IMPORT_REGISTRANTS_MAX`
   * — a sync fetch-then-invite-fan-out for a large roster risks timeouts and confusing
   * partial-failure states (this exact failure mode broke in PCC).
   *
   * @throws AuthorizationError if the caller isn't authorized, per the rules above.
   * @throws MicroserviceError if the organizer check itself could not be resolved.
   * @throws ServiceValidationError if the roster exceeds IMPORT_REGISTRANTS_MAX.
   */
  public async getAuthorizedRegistrantsForImport(req: Request, meetingUid: string, committeeUid: string): Promise<MeetingRegistrant[]> {
    // Strict organizer probe on `v1_meeting`, for the reasons in `getAuthorizedCompleteRegistrants`.
    const [committee, meeting, isCommitteeWriter, isMeetingOrganizer] = await Promise.all([
      this.committeeService.getCommitteeById(req, committeeUid, { includeMembership: true }),
      this.getMeetingById(req, meetingUid, 'v1_meeting', { access: false }),
      this.accessCheckService.checkSingleAccess(req, { resource: 'committee', id: committeeUid, access: 'writer' }),
      this.accessCheckService.checkSingleAccessStrict(req, { resource: 'v1_meeting', id: meetingUid, access: 'organizer' }),
    ]);

    const isCommitteeMember = !!committee.my_role;
    const canImport = isCommitteeWriter || (committee.join_mode === 'invite_only' && isCommitteeMember);
    if (!isMeetingOrganizer || !canImport || committee.project_uid !== meeting.project_uid) {
      throw new AuthorizationError('Not authorized to import registrants for this meeting', {
        operation: 'get_authorized_registrants_for_import',
        service: 'meeting_service',
      });
    }

    const registrants = await this.getMeetingRegistrants(req, meetingUid, false, undefined, true, IMPORT_REGISTRANTS_MAX);

    if (registrants.length > IMPORT_REGISTRANTS_MAX) {
      throw ServiceValidationError.forField(
        'registrants',
        `This meeting has more than ${IMPORT_REGISTRANTS_MAX} registrants — imports are limited to ${IMPORT_REGISTRANTS_MAX} per meeting.`,
        { operation: 'get_authorized_registrants_for_import', service: 'meeting_service' }
      );
    }

    return registrants;
  }

  /**
   * Fetches a meeting's complete registrant roster for a caller who is authorized to edit that
   * meeting — the composer's Guests section, which needs the saved list to be whole before it
   * reconciles the organizer's edits against it.
   *
   * Completeness is the thing that needs authorizing, not the listing. The query-service applies
   * FGA filtering so that any meeting viewer can read registrant records on the tolerant listing
   * — by design. A strict, unpaginated roster for the composer's reconciliation needs a higher
   * bar: the organizer relation, which is the same access the composer's edit mode is gated on
   * client-side. This refuses exactly the callers who could not have opened the section in the
   * first place, and ensures completeness guarantees aren't silently degraded by partial failure.
   *
   * The committee "import registrants" flow has its own, wider rules — see
   * `getAuthorizedRegistrantsForImport`.
   *
   * @throws AuthorizationError if the caller is not an organizer of the meeting.
   * @throws MicroserviceError if the organizer check itself could not be resolved.
   */
  public async getAuthorizedCompleteRegistrants(
    req: Request,
    meetingUid: string,
    includeRsvp: boolean = false,
    occurrenceId?: string,
    allDatesOnly: boolean = false
  ): Promise<MeetingRegistrant[]> {
    // `v1_meeting`, not `meeting`: the organizer tuples the platform writes hang off the v1 type,
    // which is what every other organizer probe in this codebase asks about (see
    // `resolveOrganizerAndHostKey` in meeting.helper.ts, and `getMeetingById`'s default
    // `meetingType`). Asking about `meeting` finds no tuple and fails closed on real organizers.
    //
    // `checkSingleAccessStrict`, not `checkSingleAccess`: the lenient variant absorbs an upstream
    // authorizer failure into an all-false map, so an unresolvable check would arrive here
    // indistinguishable from a resolved denial and answer a real organizer 403 — a permanent verdict
    // on a transient fault, which the composer's Guests section can only read as access it never had.
    // Strict propagates the upstream status instead, so "couldn't verify" stays a 5xx.
    const isOrganizer = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'v1_meeting', id: meetingUid, access: 'organizer' });
    if (!isOrganizer) {
      throw new AuthorizationError('Not authorized to read the complete registrant roster for this meeting', {
        operation: 'get_authorized_complete_registrants',
        service: 'meeting_service',
      });
    }

    return this.getMeetingRegistrants(req, meetingUid, includeRsvp, occurrenceId, true, undefined, undefined, allDatesOnly);
  }

  /**
   * Whether the caller may read a meeting's guest rows (names, emails, RSVP status).
   * @description Organizers always may. Anyone else must be a registrant of the meeting, matched by
   * email or username like `isUserInvitedToMeeting`, and the meeting must share its guest list
   * (`isMeetingAttendeeListShared`), the same rule
   * `GET /meetings/:uid/my-meeting-registrants` applies. Query-service FGA alone is not enough: it
   * lets anyone who can view the meeting list its registrants. The organizer probe is strict, so an
   * unresolvable access check throws rather than reading as a denial; callers decide how to fail.
   */
  public async canViewMeetingRoster(req: Request, meetingUid: string): Promise<boolean> {
    const isOrganizer = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'v1_meeting', id: meetingUid, access: 'organizer' });
    if (isOrganizer) {
      return true;
    }

    const meeting = await this.getMeetingById(req, meetingUid, 'v1_meeting', { access: false });
    const email = getEffectiveEmail(req) || undefined;
    const username = (await getUsernameFromAuth(req)) ?? undefined;
    if (!isMeetingAttendeeListShared(meeting) || (!email && !username)) {
      return false;
    }

    const m2mToken = await generateM2MToken(req);
    const ownRows = await this.getMeetingRegistrantsForUser(req, meetingUid, email, username, m2mToken);
    return ownRows.length > 0;
  }

  /**
   * Counts a meeting's registrants without reading any rows, under the M2M token so the total does
   * not depend on what the caller may list. A count is not personal data, so callers may show it to
   * invitees who cannot see the guest list itself.
   *
   * With `occurrenceId` (seconds or ms), counts that date's guests, matching the length of
   * `getMeetingRegistrants` for the same date (#7449). The query service cannot select "no occurrence",
   * so the total is every guest, minus those invited to one date only, plus those invited to this date.
   * Any failed or incomplete (`has_more`) count rejects rather than returning a wrong total.
   */
  public async getMeetingRegistrantCount(req: Request, meetingUid: string, m2mToken: string, occurrenceId?: string): Promise<number> {
    const countRegistrants = async (scope: Record<string, string | string[]> = {}): Promise<number> => {
      const { count, has_more } = await this.microserviceProxy.proxyRequest<QueryServiceCountResponse>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources/count',
        'GET',
        { type: 'v1_meeting_registrant', parent: `meeting:${meetingUid}`, ...scope },
        undefined,
        undefined,
        { bearerToken: m2mToken }
      );
      if (has_more) {
        throw new Error('Registrant count is incomplete (has_more)');
      }
      return count;
    };

    if (!occurrenceId) {
      return countRegistrants();
    }

    // Until some indexed registrant has an occurrence, the query service answers 400: nobody is scoped to a date.
    const countDateScoped = (scope: Record<string, string | string[]>): Promise<number> =>
      countRegistrants(scope).catch((error) => {
        if (isUnsatisfiableFilterError(error)) {
          return 0;
        }
        throw error;
      });

    // Rows may store the occurrence in either unit. An id that cannot be parsed matches no date-scoped guest.
    const seconds = occurrenceIdToSeconds(occurrenceId);
    const occurrenceFilters = seconds === null ? null : [`occurrence:${seconds}`, `occurrence:${occurrenceIdToMs(occurrenceId)}`];

    const [total, dateScoped, thisDate] = await Promise.all([
      countRegistrants(),
      countDateScoped(DATE_SCOPED_REGISTRANT_QUERY),
      occurrenceFilters ? countDateScoped({ filters_or: occurrenceFilters }) : Promise.resolve(0),
    ]);
    return total - dateScoped + thisDate;
  }

  /**
   * Fetches only a meeting's host-flagged registrants, projected to the fields the organizer chip reads, so the
   * join page can attribute the meeting without loading the whole guest list (#6978). Runs under the M2M token:
   * callers must first apply the `/my-meeting-registrants` guest-list gate: organizer, or email/username
   * invitee (including primary-email fallback) when the list is shared; not verified-alias-only admission.
   */
  public async getMeetingHostCandidates(req: Request, meetingUid: string, m2mToken: string): Promise<MeetingHostCandidate[]> {
    const rows = await fetchAllQueryResources<MeetingRegistrant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          { type: 'v1_meeting_registrant', parent: '', filters: [`meeting_id:${meetingUid}`, 'host:true'], ...(pageToken && { page_token: pageToken }) },
          undefined,
          undefined,
          { bearerToken: m2mToken }
        ),
      { failOnPartial: true }
    );
    return rows
      .filter((row) => row.host)
      .map((row) => ({
        first_name: row.first_name,
        last_name: row.last_name,
        username: row.username,
        email: row.email,
        avatar_url: row.avatar_url,
        host: true,
      }));
  }

  /**
   * Authorizes a caller to see which group each of a meeting's registrants came in through.
   *
   * The roster itself is readable on the tolerant listing, which goes through on the caller's own
   * bearer token. Group attribution is not part of that: it says which committee a person sits on,
   * which is the committee's membership showing through a meeting the caller may merely be able to
   * list. The listing's own callers never need it — only the organizer surfaces that filter guests
   * by group do — so it is gated on the same organizer relation as
   * {@link getAuthorizedCompleteRegistrants}: group attribution reveals committee membership, which
   * is a superset of what query-service's viewer check covers. Requiring organizer ensures this
   * richer data reaches only callers already authorized to manage the meeting's guest list.
   *
   * The probe is `v1_meeting` + `checkSingleAccessStrict` on the reasoning spelled out in
   * {@link getAuthorizedCompleteRegistrants} — the organizer tuples hang off the v1 type, and the
   * lenient variant would turn an unresolvable check into a denial.
   *
   * @throws AuthorizationError if the caller is not an organizer of the meeting.
   * @throws MicroserviceError if the organizer check itself could not be resolved.
   */
  public async assertCommitteeAttributionAllowed(req: Request, meetingUid: string): Promise<void> {
    const isOrganizer = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'v1_meeting', id: meetingUid, access: 'organizer' });
    if (!isOrganizer) {
      throw new AuthorizationError('Not authorized to read committee attribution for this meeting', {
        operation: 'assert_committee_attribution_allowed',
        service: 'meeting_service',
      });
    }
  }

  /**
   * Fetches all registrants for a meeting by email
   */
  public async getMeetingRegistrantsByEmail(req: Request, meetingUid: string, email: string, m2mToken?: string): Promise<MeetingRegistrant[]> {
    // Registrant records carry email/meeting_id as data fields, not indexed tags — `filters` AND, `filters_or` OR.
    const normalizedEmail = email.toLowerCase();
    const params: Record<string, any> = {
      type: 'v1_meeting_registrant',
      parent: '',
      filters: [`meeting_id:${meetingUid}`],
      filters_or: this.emailClauses(normalizedEmail),
      page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
    };

    logger.debug(req, 'get_meeting_registrants_by_email', 'Fetching meeting registrants by email params', {
      meeting_id: meetingUid,
      email: normalizedEmail,
      params,
    });

    const headers = m2mToken ? { Authorization: `Bearer ${m2mToken}` } : undefined;

    return fetchAllQueryResources<MeetingRegistrant>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        { ...params, ...(pageToken && { page_token: pageToken }) },
        undefined,
        headers
      )
    );
  }

  /**
   * Fetches registrants for a meeting that match the caller's email or username in a single query.
   * Uses `filters=meeting_id:X` (AND) combined with `filters_or=[email clauses, username:Z]` so the
   * query service resolves the intersection in one call instead of two sequential lookups.
   */
  public async getMeetingRegistrantsForUser(
    req: Request,
    meetingUid: string,
    email: string | undefined,
    username: string | undefined,
    m2mToken?: string,
    failOnPartial = false
  ): Promise<MeetingRegistrant[]> {
    const orClauses: string[] = [];
    if (email) orClauses.push(...this.emailClauses(email.toLowerCase()));
    if (username) orClauses.push(`username:${stripAuthPrefix(username)}`);

    if (orClauses.length === 0) return [];

    logger.debug(req, 'get_meeting_registrants_for_user', 'Fetching registrants for current user', {
      meeting_id: meetingUid,
      has_email: !!email,
      has_username: !!username,
    });

    return this.queryMeetingRegistrants(req, meetingUid, orClauses, m2mToken, failOnPartial);
  }

  /**
   * Fetches the signed-in user's registrants for a meeting by their verified emails other than
   * `triedEmail` in one query. Rows are ordered by email priority (meeting-invite preference first).
   * `lookupFailed` is set when nothing matched and an email source was unavailable.
   */
  public async getMeetingRegistrantsByVerifiedEmails(
    req: Request,
    meetingUid: string,
    triedEmail: string | undefined
  ): Promise<MeetingRegistrantsByVerifiedEmails> {
    const { emails, preferenceEmail, incomplete } = await this.userVerifiedEmailsService.getUserVerifiedEmails(req);
    const tried = triedEmail?.trim().toLowerCase();
    const candidates = emails.filter((candidate) => candidate !== tried);

    const orClauses = candidates.flatMap((candidate) => this.emailClauses(candidate));
    const registrants = orClauses.length > 0 ? await this.queryMeetingRegistrants(req, meetingUid, orClauses) : [];
    const rank = (registrant: MeetingRegistrant): number => {
      const index = candidates.indexOf((registrant.email || '').trim().toLowerCase());
      return index === -1 ? candidates.length : index;
    };
    registrants.sort((a, b) => rank(a) - rank(b));

    const matchedEmail = registrants.length > 0 ? (registrants[0].email || '').trim().toLowerCase() : null;
    let matchedSource: 'meeting_invite_preference' | 'auth_service' | null = null;
    if (registrants.length > 0) {
      matchedSource = matchedEmail === preferenceEmail ? 'meeting_invite_preference' : 'auth_service';
    }
    const logMeta = {
      meeting_id: meetingUid,
      candidate_count: candidates.length,
      has_preference: !!preferenceEmail,
      matched_source: matchedSource,
      incomplete,
    };
    if (matchedSource) {
      logger.info(req, 'get_meeting_registrants_by_verified_emails', "Matched a registrant by the user's other verified emails", logMeta);
    } else {
      logger.debug(req, 'get_meeting_registrants_by_verified_emails', "No registrant under the user's other verified emails", logMeta);
    }

    return { registrants, lookupFailed: registrants.length === 0 && incomplete };
  }

  /**
   * Fetches all registrants for a meeting by username.
   * Strips any auth provider prefix (e.g. "auth0|") since the query service stores plain usernames.
   */
  public async getMeetingRegistrantsByUsername(req: Request, meetingUid: string, username: string, m2mToken?: string): Promise<MeetingRegistrant[]> {
    const plainUsername = stripAuthPrefix(username);
    // Registrant records carry username/meeting_id as data fields, not indexed tags — use `filters` (field-level AND).
    const params: Record<string, any> = {
      type: 'v1_meeting_registrant',
      parent: '',
      filters: [`username:${plainUsername}`, `meeting_id:${meetingUid}`],
    };

    logger.debug(req, 'get_meeting_registrants_by_username', 'Fetching meeting registrants by username', { meeting_id: meetingUid, username: plainUsername });

    const headers = m2mToken ? { Authorization: `Bearer ${m2mToken}` } : undefined;

    return fetchAllQueryResources<MeetingRegistrant>(req, (pageToken) =>
      this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        { ...params, ...(pageToken && { page_token: pageToken }) },
        undefined,
        headers
      )
    );
  }

  /**
   * Creates a new meeting registrant
   */
  public async addMeetingRegistrant(req: Request, registrantData: CreateMeetingRegistrantRequest): Promise<MeetingRegistrant> {
    const sanitizedPayload = logger.sanitize({ registrantData });
    logger.debug(req, 'add_meeting_registrant', 'Creating meeting registrant', sanitizedPayload);

    // `| null` in the type parameter because the contract permits it: `ITXZoomMeetingRegistrant`,
    // the only response this POST declares, has no `required:` block, so a literal `{}` — or no body
    // at all, which `ApiClientService` maps to `null` — is schema-valid. Declaring it non-nullable
    // would make the guard read as always-true to TypeScript.
    const newRegistrant = await this.microserviceProxy.proxyRequest<Record<string, unknown> | null>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(registrantData.meeting_id)}/registrants`,
      'POST',
      undefined,
      this.toUpstreamRegistrantBody(registrantData, 'create')
    );

    // Keys, not truthiness: a 201 carrying a literal `{}` is truthy, and mapping it would report a
    // registrant with every field missing as a successful create.
    if (newRegistrant && Object.keys(newRegistrant).length > 0) {
      return this.fromUpstreamRegistrant(newRegistrant);
    }

    return MeetingService.registrantFromSubmittedPayload(registrantData);
  }

  /**
   * Updates an existing meeting registrant directly via microservice proxy
   */
  public async updateMeetingRegistrant(
    req: Request,
    meetingUid: string,
    registrantUid: string,
    updateData: UpdateMeetingRegistrantRequest
  ): Promise<MeetingRegistrant> {
    const sanitizedPayload = logger.sanitize({ updateData });
    logger.debug(req, 'update_meeting_registrant', 'Updating meeting registrant payload', sanitizedPayload);

    // `| null` in the type parameter because that is what always comes back: this PUT declares only
    // `204 No Content`, so an empty body is the documented response, not a degenerate case, and
    // `ApiClientService` maps one to `null`. Declaring it non-nullable made the guard below read as
    // always-true to TypeScript, so a future cleanup could have deleted the fallback without a
    // compile error.
    const updatedRegistrant = await this.microserviceProxy.proxyRequest<Record<string, unknown> | null>(
      req,
      'LFX_V2_SERVICE',
      // `registrantUid` is client-supplied through the batch endpoint's *body*, where nothing splits
      // the request into path segments for us — see `encodePathSegment`.
      `/itx/meetings/${encodePathSegment(meetingUid)}/registrants/${encodePathSegment(registrantUid)}`,
      'PUT',
      undefined,
      this.toUpstreamRegistrantBody(updateData, 'update'),
      await this.ifMatchFor(req, `/itx/meetings/${encodePathSegment(meetingUid)}/registrants/${encodePathSegment(registrantUid)}`)
    );

    // Where upstream answered, its body is the whole answer — merging the submitted payload underneath
    // it would report fields as persisted that upstream never stored: `toUpstreamRegistrantBody`
    // deliberately omits nullish `org_name`/`avatar_url`/`occurrence_id` so upstream keeps the old
    // value, and Goa discards `linkedin_profile` outright.
    // Keys, not truthiness: a 2xx carrying a literal `{}` is truthy, and mapping it would hand the
    // client back a registrant that lost every field — the exact failure the fallback exists to avoid.
    if (updatedRegistrant && Object.keys(updatedRegistrant).length > 0) {
      return this.fromUpstreamRegistrant(updatedRegistrant);
    }

    // A 2xx with no usable body is the one case with nothing else to report: `ApiClientService` turns
    // an empty body into `null`, so mapping it would return `{}` — and `processRegistrantOperations`
    // hands the result back to the client as the updated row. The submitted payload is the closest available
    // description of what upstream now stores. It inherits the two caveats above: a cleared
    // organization and a `linkedin_profile` both echo back as if they had been written.
    // `uid` is required on `MeetingRegistrant` and is not part of the update body, so the cast would
    // otherwise promise a field the object doesn't have. It is already known here — it addressed the
    // request — so it is stated rather than asserted. `meeting_id` is in the body, but the meeting the
    // request routed on is the authoritative one, so both are written after the spread.
    return { ...updateData, uid: registrantUid, meeting_id: meetingUid } as MeetingRegistrant;
  }

  /**
   * Deletes a meeting registrant directly via microservice proxy
   */
  public async deleteMeetingRegistrant(req: Request, meetingUid: string, registrantUid: string): Promise<void> {
    logger.debug(req, 'delete_meeting_registrant', 'Deleting registrant', {
      meeting_id: meetingUid,
      registrant_uid: registrantUid,
    });

    // Same body-supplied identifier as the update path above — see `encodePathSegment`.
    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/registrants/${encodePathSegment(registrantUid)}`,
      'DELETE'
    );
  }

  /**
   * Removes the authenticated user as a registrant of a meeting using their own bearer token.
   * The caller's indexed records are resolved server-side (by email or username). An optional saved
   * UID covers a just-created registration that is not indexed yet; the user-token self endpoint
   * re-verifies ownership and meeting binding for every UID. Committee and mailing list registrations
   * are removed as self removals too, so ITX records an exclusion that keeps later syncs from adding the user back.
   * The lookup must be complete, since a partial page walk would delete only a prefix of the caller's rows.
   * Every matching row is attempted; the call fails only when none could be removed, and a partial result is
   * returned to the client and logged rather than reported as a failure, since the rows already deleted stay deleted.
   * @returns the exact registrant IDs removed and those whose deletes failed
   */
  public async removeMeetingRegistrantSelf(
    req: Request,
    meetingUid: string,
    email: string | undefined,
    username: string | undefined,
    m2mToken: string,
    registrantUid?: string
  ): Promise<MeetingRegistrationRemovalResult> {
    const registrants = await this.getMeetingRegistrantsForUser(req, meetingUid, email, username, m2mToken, true);
    const registrantIds = [...new Set([...registrants.map((registrant) => registrant.uid), ...(registrantUid ? [registrantUid] : [])])];

    if (registrantIds.length === 0) {
      throw new ResourceNotFoundError('Meeting registration', meetingUid, {
        operation: 'remove_meeting_registrant_self',
        service: 'meeting_service',
      });
    }

    logger.debug(req, 'remove_meeting_registrant_self', 'Removing authenticated user as meeting registrant', {
      meeting_id: meetingUid,
      registrant_count: registrantIds.length,
    });

    const outcomes = await Promise.allSettled(
      registrantIds.map((uid) =>
        this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/itx/meetings/${encodePathSegment(meetingUid)}/registrants/self`, 'DELETE', {
          registrant_id: uid,
        })
      )
    );

    const failures = outcomes.filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
    const result: MeetingRegistrationRemovalResult = { removed_registrant_ids: [], remaining_registrant_ids: [] };
    outcomes.forEach((outcome, index) => {
      const ids = outcome.status === 'fulfilled' ? result.removed_registrant_ids : result.remaining_registrant_ids;
      ids.push(registrantIds[index]);
    });

    if (result.removed_registrant_ids.length === 0) {
      throw failures[0].reason;
    }

    if (failures.length > 0) {
      logger.warning(req, 'remove_meeting_registrant_self', 'Removed some but not all of the caller registrations', {
        meeting_id: meetingUid,
        removed_count: result.removed_registrant_ids.length,
        failed_count: failures.length,
        err: failures[0].reason,
      });
      try {
        const rsvps = await this.getRawMeetingRsvps(req, meetingUid, undefined, true);
        const remainingIds = new Set(result.remaining_registrant_ids);
        // Filter raw history before any response selection: deleted rows may still be indexed.
        result.remaining_rsvps = rsvps.filter((rsvp) => rsvp.meeting_id === meetingUid && remainingIds.has(rsvp.registrant_id));
      } catch (error) {
        logger.warning(req, 'remove_meeting_registrant_self', 'Failed to fetch remaining registration RSVP history after partial removal', {
          meeting_id: meetingUid,
          err: error,
        });
      }
    }

    return result;
  }

  /**
   * Resend a meeting invitation to a specific registrant
   */
  public async resendMeetingInvitation(req: Request, meetingUid: string, registrantId: string): Promise<void> {
    logger.debug(req, 'resend_meeting_invitation', 'Resending meeting invitation to registrant', {
      meeting_id: meetingUid,
      registrant_id: registrantId,
    });

    // Call the LFX API endpoint for resending invitation
    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/registrants/${encodePathSegment(registrantId)}/resend`,
      'POST'
    );
  }

  /**
   * Resends the meeting invitation to the authenticated user's own registrant record using their own bearer token.
   * The caller's registrant is resolved server-side (by email or username) so the client never needs a registrant UID;
   * upstream re-verifies ownership and returns 403 for anyone else's record, so the M2M token is used only for the lookup.
   * A person can hold several rows for one meeting (a direct row plus rows from committees), and each would send its own
   * email to the same address, so the invite is resent once, to the row `pickRegistrantToResend` chooses for the
   * occurrence the caller is viewing.
   * @param occurrenceId the occurrence the caller is viewing, when the surface has one; rows are scoped to an occurrence
   * @returns the ID of the registrant the invitation was resent to
   */
  public async resendMeetingInvitationSelf(
    req: Request,
    meetingUid: string,
    email: string | undefined,
    username: string | undefined,
    m2mToken: string,
    occurrenceId?: string
  ): Promise<string> {
    const registrants = await this.getMeetingRegistrantsForUser(req, meetingUid, email, username, m2mToken);

    if (registrants.length === 0) {
      throw new ResourceNotFoundError('Meeting registration', meetingUid, {
        operation: 'resend_meeting_invitation_self',
        service: 'meeting_service',
      });
    }

    const registrant = MeetingService.pickRegistrantToResend(registrants, occurrenceId);

    logger.debug(req, 'resend_meeting_invitation_self', 'Resending meeting invitation to the authenticated user', {
      meeting_id: meetingUid,
      registrant_id: registrant.uid,
      registrant_count: registrants.length,
      occurrence_id: occurrenceId,
    });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/registrants/${encodePathSegment(registrant.uid)}/self_resend`,
      'POST'
    );

    return registrant.uid;
  }

  /**
   * Fetches meeting join URL by meeting UID
   */
  public async getMeetingJoinUrl(req: Request, meetingUid: string, email?: string): Promise<MeetingJoinURL> {
    logger.debug(req, 'get_meeting_link', 'Fetching meeting join URL', {
      meeting_id: meetingUid,
    });

    const params = {
      email: email,
    };

    const response = await this.microserviceProxy.proxyRequest<{ join_url: string; link: string }>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/join_link`,
      'GET',
      params
    );

    return { link: response.join_url || response.link };
  }

  /**
   * Fetches past meeting participants by past meeting UID.
   * Deduplicates by pairwise identity match, grouped via connected components — the query service
   * can emit multiple records per person, and a single derived key (e.g. prefer email, else uid)
   * can't correctly merge two records whose strongest available signal differs (one has a username,
   * the other only an email). Connected components (rather than a single left-to-right pass) are
   * required because merging is not a simple equivalence check: record A may only match record C
   * through a "bridge" record B (e.g. A and B share an email, B and C share a username), and a
   * one-pass merge would miss that A and C belong to the same person depending on encounter order.
   */
  public async getPastMeetingParticipants(req: Request, pastMeetingUid: string, failOnPartial: boolean = false): Promise<PastMeetingParticipant[]> {
    logger.debug(req, 'get_past_meeting_participants', 'Fetching past meeting participants', {
      past_meeting_id: pastMeetingUid,
    });

    // 1000 per page, so a meeting of up to 1,000 records takes one request instead of one per 50 (#6979).
    const params = {
      type: 'v1_past_meeting_participant',
      tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
      page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
    };

    const raw = await fetchAllQueryResources<PastMeetingParticipant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial }
    );

    return this.dedupePastMeetingParticipants(raw);
  }

  /**
   * The first `pageSize` participant records of a past meeting, merged per person within that page, for an avatar row (#6978).
   * @description One upstream page, never the whole list. A person whose records span pages can appear once per page.
   */
  public async getPastMeetingParticipantsPage(req: Request, pastMeetingUid: string, pageSize: number): Promise<PastMeetingParticipant[]> {
    logger.debug(req, 'get_past_meeting_participants', 'Fetching one page of past meeting participants', {
      past_meeting_id: pastMeetingUid,
      page_size: pageSize,
    });

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      {
        type: 'v1_past_meeting_participant',
        tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
        page_size: pageSize,
      }
    );

    return this.dedupePastMeetingParticipants(resources.map((resource) => resource.data));
  }

  /**
   * The host participants of one past meeting, merged per person, without reading the rest of the list (#6979).
   * @description Strict like the count walk, so a partial read throws rather than dropping hosts. Runs under the M2M token:
   * callers must first apply the past participants gate (organizer, or on the participant rows).
   */
  public async getPastMeetingHosts(req: Request, pastMeetingUid: string, m2mToken: string): Promise<MeetingHostCandidate[]> {
    logger.debug(req, 'get_past_meeting_hosts', 'Fetching past meeting host participants', {
      past_meeting_id: pastMeetingUid,
    });

    const raw = await fetchAllQueryResources<PastMeetingParticipant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          {
            type: 'v1_past_meeting_participant',
            tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
            filters: ['host:true'],
            page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
            ...(pageToken && { page_token: pageToken }),
          },
          undefined,
          undefined,
          { bearerToken: m2mToken }
        ),
      { failOnPartial: true }
    );

    return toPastMeetingHosts(this.dedupePastMeetingParticipants(raw));
  }

  /** Merges one past meeting's participant records into one row per person (see {@link getPastMeetingParticipants}). */
  public dedupePastMeetingParticipants(raw: PastMeetingParticipant[]): PastMeetingParticipant[] {
    // Plain union-find over connected identity-match edges (pure transitive closure, no
    // conflict veto during union). isSamePerson is not transitive — a no-username row can
    // share an email with two records that carry different, conflicting usernames — so a
    // component can chain together records that never agree pairwise. Conflicts are detected
    // and split out afterward, per component, in splitConflictingComponent.
    const parent = raw.map((_, index) => index);
    const find = (index: number): number => {
      // Path halving: reparent every other node to its grandparent so later find() calls stay
      // near O(1) amortized. This mutates `parent` even on a plain lookup.
      while (parent[index] !== index) {
        parent[index] = parent[parent[index]];
        index = parent[index];
      }
      return index;
    };

    for (let i = 0; i < raw.length; i++) {
      for (let j = i + 1; j < raw.length; j++) {
        if (!this.isSamePerson(raw[i], raw[j])) {
          continue;
        }
        const rootI = find(i);
        const rootJ = find(j);
        if (rootI !== rootJ) {
          parent[rootI] = rootJ;
        }
      }
    }

    const components = new Map<number, PastMeetingParticipant[]>();
    raw.forEach((participant, index) => {
      const root = find(index);
      const component = components.get(root);
      if (component) {
        component.push(participant);
      } else {
        components.set(root, [participant]);
      }
    });

    const groups = Array.from(components.values()).flatMap((component) => this.splitConflictingComponent(component));
    return groups.map((group) => this.mergePastMeetingParticipantGroup(group));
  }

  /**
   * Whether the caller may read a past meeting's participant rows (names, emails, attendance).
   * @description Organizers always may. Anyone else must appear in `participants`, invited or
   * attended, matched by email or username like `isUserPastMeetingParticipant`. Deliberately
   * independent of `show_meeting_attendees`: it defaults off, so keying on it would blank the
   * attendance of every meeting already held. The organizer probe is strict, so an unresolvable
   * access check throws rather than reading as a denial; callers decide how to fail.
   */
  public async canViewPastMeetingParticipants(req: Request, pastMeetingUid: string, participants?: PastMeetingParticipant[]): Promise<boolean> {
    const isOrganizer = await this.accessCheckService.checkSingleAccessStrict(req, { resource: 'v1_past_meeting', id: pastMeetingUid, access: 'organizer' });
    if (isOrganizer) {
      return true;
    }
    // One page may not hold the caller, so a page read asks for them directly (#6978).
    if (!participants) {
      return this.isCallerPastMeetingParticipant(req, pastMeetingUid);
    }
    return this.isPastMeetingParticipantViewer(req, participants);
  }

  /**
   * Whether the caller is on a past meeting's participant rows, by one email-or-username lookup rather than reading the list (#6978, #6979).
   * @description Looks up with `m2mToken` when given, otherwise with the request's own token.
   */
  public async isCallerPastMeetingParticipant(req: Request, pastMeetingUid: string, m2mToken?: string): Promise<boolean> {
    const email = getEffectiveEmail(req);
    const username = (await getUsernameFromAuth(req)) ?? undefined;
    return email || username ? this.isUserPastMeetingParticipant(req, pastMeetingUid, email ?? '', username, m2mToken) : false;
  }

  /** Whether the caller is on these participant rows, by email or username: the non-organizer half of {@link canViewPastMeetingParticipants}. */
  public async isPastMeetingParticipantViewer(req: Request, participants: PastMeetingParticipant[]): Promise<boolean> {
    const email = getEffectiveEmail(req)?.toLowerCase();
    const rawUsername = await getUsernameFromAuth(req);
    const username = rawUsername ? stripAuthPrefix(rawUsername).toLowerCase() : null;
    if (!email && !username) {
      return false;
    }

    return participants.some(
      (participant) => (!!email && participant.email?.toLowerCase() === email) || (!!username && participant.username?.toLowerCase() === username)
    );
  }

  /**
   * Checks if a user was a participant in a past meeting by email or username.
   * Uses `filters` (AND on meeting id) + `filters_or` (OR across email/username) to resolve the
   * match in a single query. `tags_all` can't be used here because `username` is not synthesized
   * into the participant record's indexed tags — username-only matches silently failed before.
   */
  public async isUserPastMeetingParticipant(req: Request, pastMeetingUid: string, email: string, username?: string, m2mToken?: string): Promise<boolean> {
    logger.debug(req, 'is_user_past_meeting_participant', 'Checking if user was a past meeting participant', {
      past_meeting_id: pastMeetingUid,
      email,
      username,
    });

    const filtersOr: string[] = [];
    if (email) filtersOr.push(`email:${email.toLowerCase()}`);
    if (username) filtersOr.push(`username:${stripAuthPrefix(username)}`);

    if (filtersOr.length === 0) {
      return false;
    }

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingParticipant>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      {
        type: 'v1_past_meeting_participant',
        filters: [`meeting_and_occurrence_id:${pastMeetingUid}`],
        filters_or: filtersOr,
      },
      undefined,
      undefined,
      m2mToken ? { bearerToken: m2mToken } : undefined
    );

    const matched = resources.length > 0;

    logger.debug(req, 'is_user_past_meeting_participant', 'Participant check complete', {
      past_meeting_id: pastMeetingUid,
      matched,
    });

    return matched;
  }

  /**
   * Fetches past meeting recording by past meeting UID
   */
  public async getPastMeetingRecording(req: Request, pastMeetingUid: string): Promise<PastMeetingRecording | null> {
    logger.debug(req, 'get_past_meeting_recording', 'Fetching past meeting recording', {
      past_meeting_id: pastMeetingUid,
    });

    try {
      const params = {
        type: 'v1_past_meeting_recording',
        tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
      };

      const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingRecording>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        params
      );

      if (!resources || resources.length === 0) {
        logger.warning(req, 'get_past_meeting_recording', 'No recording found for past meeting', {
          past_meeting_id: pastMeetingUid,
          type: params.type,
        });
        return null;
      }

      return resources[0].data;
    } catch (error) {
      logger.warning(req, 'get_past_meeting_recording', 'Failed to fetch past meeting recording, returning null', {
        past_meeting_id: pastMeetingUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Fetches a past meeting transcript by past meeting UID.
   *
   * Transcripts are a separate query-service resource (v1_past_meeting_transcript)
   * from recordings — they are NOT included in the recording's recording_files,
   * so they must be fetched independently.
   */
  public async getPastMeetingTranscript(req: Request, pastMeetingUid: string): Promise<PastMeetingTranscript | null> {
    logger.debug(req, 'get_past_meeting_transcript', 'Fetching past meeting transcript', {
      past_meeting_id: pastMeetingUid,
    });

    try {
      const params = {
        type: 'v1_past_meeting_transcript',
        tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
      };

      const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingTranscript>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        params
      );

      if (!resources || resources.length === 0) {
        logger.warning(req, 'get_past_meeting_transcript', 'No transcript found for past meeting', {
          past_meeting_id: pastMeetingUid,
          type: params.type,
        });
        return null;
      }

      return resources[0].data;
    } catch (error) {
      logger.warning(req, 'get_past_meeting_transcript', 'Failed to fetch past meeting transcript, returning null', {
        past_meeting_id: pastMeetingUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Fetches the viewable content (WebVTT) of a past meeting transcript so the UI
   * can render it inline instead of triggering a download.
   *
   * The transcript file lives at a signed platform (Zoom) URL that serves the file
   * as an attachment, so the browser cannot render it directly — the BFF fetches
   * the bytes and returns the text.
   */
  public async getPastMeetingTranscriptContent(req: Request, pastMeetingUid: string): Promise<PastMeetingTranscriptContent | null> {
    const transcript = await this.getPastMeetingTranscript(req, pastMeetingUid);
    const url = getPastMeetingTranscriptUrl(transcript);

    if (!url) {
      logger.warning(req, 'get_past_meeting_transcript_content', 'No transcript file URL for past meeting', {
        past_meeting_id: pastMeetingUid,
      });
      return null;
    }

    // Bound the upstream fetch: cap how long we wait and how many bytes we buffer
    // so a slow or oversized transcript file can't tie up the event loop or exhaust memory.
    const MAX_TRANSCRIPT_BYTES = 5 * 1024 * 1024; // 5 MB
    const TRANSCRIPT_FETCH_TIMEOUT_MS = 15000;

    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TRANSCRIPT_FETCH_TIMEOUT_MS) });
      if (!response.ok) {
        logger.warning(req, 'get_past_meeting_transcript_content', 'Transcript file fetch returned non-OK', {
          past_meeting_id: pastMeetingUid,
          http_status: response.status,
        });
        return null;
      }

      // Content-Length is only an early fast-path reject — it's absent on chunked
      // responses (Zoom often serves transcripts chunked), so the streaming reader
      // below is the real byte cap.
      const declaredLength = Number(response.headers.get('content-length'));
      if (declaredLength > MAX_TRANSCRIPT_BYTES) {
        logger.warning(req, 'get_past_meeting_transcript_content', 'Transcript file exceeds size limit, returning null', {
          past_meeting_id: pastMeetingUid,
          content_length: declaredLength,
          max_bytes: MAX_TRANSCRIPT_BYTES,
        });
        return null;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        return { content: '' };
      }

      // Read the body in chunks and abort once accumulated bytes exceed the cap.
      // This holds even when Content-Length is missing and counts real bytes
      // (not UTF-16 code units).
      const chunks: Uint8Array[] = [];
      let receivedBytes = 0;
      let result = await reader.read();
      while (!result.done) {
        receivedBytes += result.value.byteLength;
        if (receivedBytes > MAX_TRANSCRIPT_BYTES) {
          await reader.cancel();
          logger.warning(req, 'get_past_meeting_transcript_content', 'Transcript content exceeds size limit, returning null', {
            past_meeting_id: pastMeetingUid,
            received_bytes: receivedBytes,
            max_bytes: MAX_TRANSCRIPT_BYTES,
          });
          return null;
        }
        chunks.push(result.value);
        result = await reader.read();
      }

      const content = Buffer.concat(chunks).toString('utf-8');
      // An unauthenticated platform URL answers with an HTML page instead of the file.
      if (!content.trimStart().startsWith('WEBVTT')) {
        logger.warning(req, 'get_past_meeting_transcript_content', 'Transcript file is not WebVTT, returning null', {
          past_meeting_id: pastMeetingUid,
          content_type: response.headers.get('content-type'),
        });
        return null;
      }
      return { content };
    } catch (error) {
      logger.warning(req, 'get_past_meeting_transcript_content', 'Failed to fetch transcript content, returning null', {
        past_meeting_id: pastMeetingUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Fetches past meeting summary by past meeting UID
   */
  public async getPastMeetingSummary(req: Request, pastMeetingUid: string): Promise<PastMeetingSummary | null> {
    logger.debug(req, 'get_past_meeting_summary', 'Fetching past meeting summary', {
      past_meeting_id: pastMeetingUid,
    });

    try {
      const params = {
        type: 'v1_past_meeting_summary',
        tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
      };

      const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingSummary>>(
        req,
        'LFX_V2_SERVICE',
        '/query/resources',
        'GET',
        params
      );

      if (!resources || resources.length === 0) {
        logger.warning(req, 'get_past_meeting_summary', 'No summary found for past meeting', {
          past_meeting_id: pastMeetingUid,
          type: params.type,
        });
        return null;
      }

      const summary = selectPrimaryPastMeetingSummary(resources);

      if (summary && resources.length > 1) {
        logger.info(req, 'get_past_meeting_summary', 'Selected summary among multiple', {
          past_meeting_id: pastMeetingUid,
          total: resources.length,
          selected_uid: summary.uid,
        });
      }

      return summary;
    } catch (error) {
      logger.warning(req, 'get_past_meeting_summary', 'Failed to fetch past meeting summary, returning null', {
        past_meeting_id: pastMeetingUid,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Reads one past meeting summary from ITX together with its ETag (the summary's revision).
   * @description Only called when someone starts editing a summary, so the edit can be sent with the
   * ETag of the text it was started from. The ETag is `undefined` until upstream's ITX revision change
   * is deployed, and the edit is then unconditional.
   */
  public async getPastMeetingSummaryWithEtag(
    req: Request,
    pastMeetingUid: string,
    summaryUid: string
  ): Promise<{ summary: PastMeetingSummary; etag?: string }> {
    const response = await this.microserviceProxy.proxyRequestWithResponse<PastMeetingSummary>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/summaries/${encodePathSegment(summaryUid)}`,
      'GET'
    );

    return { summary: response.data, etag: this.readEtag(response.headers) };
  }

  /**
   * Updates past meeting summary edited content directly via microservice proxy
   */
  public async updatePastMeetingSummary(
    req: Request,
    pastMeetingUid: string,
    summaryUid: string,
    updateData: UpdatePastMeetingSummaryRequest,
    ifMatch?: string
  ): Promise<PastMeetingSummary> {
    logger.debug(req, 'update_past_meeting_summary', 'Updating past meeting summary', {
      past_meeting_id: pastMeetingUid,
      summary_uid: summaryUid,
    });

    const sanitizedPayload = logger.sanitize({ updateData });
    logger.debug(req, 'update_past_meeting_summary', 'Updating past meeting summary payload', sanitizedPayload);

    const updatedSummary = await this.microserviceProxy.proxyRequest<PastMeetingSummary>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/summaries/${encodePathSegment(summaryUid)}`,
      'PUT',
      undefined,
      updateData,
      await this.ifMatchFor(req, `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/summaries/${encodePathSegment(summaryUid)}`, ifMatch)
    );

    return updatedSummary;
  }

  /**
   * Create or update a meeting RSVP via the ITX responses endpoint
   */
  public async createMeetingRsvp(req: Request, meetingUid: string, rsvpData: CreateMeetingRsvpRequest): Promise<MeetingRsvp> {
    logger.debug(req, 'create_meeting_rsvp', 'Creating meeting RSVP', {
      meeting_id: meetingUid,
      response: rsvpData.response,
      scope: rsvpData.scope,
    });

    // Resolve registrant_id — single query matches email OR username against this meeting.
    const email = getEffectiveEmail(req) ?? undefined;
    const username = (await getUsernameFromAuth(req)) ?? undefined;
    const registrants = await this.getMeetingRegistrantsForUser(req, meetingUid, email, username);

    if (registrants.length === 0) {
      throw new ResourceNotFoundError('Registrant', email || username || 'unknown', {
        operation: 'create_meeting_rsvp',
      });
    }

    const registrantId = registrants[0].uid;

    // occurrence_id goes in the request body — the upstream meeting-service concatenates it with
    // meeting_id internally when calling the Zoom ITX API (see the OpenAPI description for
    // SubmitItxMeetingResponseRequestBody.occurrence_id in lfx-v2-meeting-service).
    const requestData: ITXCreateMeetingResponseRequest = {
      response: rsvpData.response,
      scope: rsvpData.scope,
      registrant_id: registrantId,
      ...(rsvpData.occurrence_id ? { occurrence_id: rsvpData.occurrence_id } : {}),
    };

    const result = await this.microserviceProxy.proxyRequest<ITXMeetingResponseResult>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/responses`,
      'POST',
      {},
      requestData
    );

    const rsvp = mapITXResponseToMeetingRsvp(result);
    // A successful ITX acknowledgement can omit or mangle the answer. Preserve the accepted request
    // value at this boundary so polling, response filters, and confirmation use the same RSVP.
    if (!RSVP_RESPONSES.includes(rsvp.response_type)) {
      rsvp.response_type = rsvpData.response;
    }

    // Poll query service until the RSVP is propagated so the UI can fetch it immediately
    await pollEndpoint({
      req,
      operation: 'create_meeting_rsvp_poll',
      pollFn: async () => {
        // Only this registrant's RSVPs, not the whole RSVP list and guest list (#6978). A failed read
        // counts as "not yet propagated", as the old swallowing `getMeetingRsvps` call did.
        const ownRsvps = await this.getMeetingRsvpsForRegistrants(req, meetingUid, [registrantId]).catch((error) => {
          logger.warning(req, 'create_meeting_rsvp_poll', 'Failed to read viewer RSVPs, continuing polling', { meeting_id: meetingUid, err: error });
          return [] as MeetingRsvp[];
        });
        return ownRsvps.some((r) => r.id === rsvp.id && r.response_type === rsvp.response_type);
      },
      maxRetries: 5,
      retryDelayMs: 1000,
      metadata: { meeting_id: meetingUid, rsvp_id: rsvp.id },
    });

    return rsvp;
  }

  /**
   * Get current user's RSVP via the query service
   * @param req Express request object
   * @param meetingUid Meeting UID to get RSVP for
   * @param occurrenceId Optional occurrence ID to filter RSVP for specific occurrence
   * @param allDatesOnly Without an occurrence, select only series-wide responses before resolving the newest answer
   * @returns Promise resolving to user's RSVP or null
   */
  public async getMeetingRsvpForCurrentUser(req: Request, meetingUid: string, occurrenceId?: string, allDatesOnly = false): Promise<MeetingRsvp | null> {
    logger.debug(req, 'get_meeting_rsvp_for_current_user', 'Fetching user RSVP', {
      meeting_id: meetingUid,
      occurrence_id: occurrenceId,
    });

    try {
      // Resolve the user's registrant(s) first — handles accounts with multiple emails where the
      // RSVP record's email differs from the auth email. RSVPs reliably carry registrant_id,
      // unlike username which is often null on RSVP records.
      // registrant.username stores the plain LFID, which getEffectiveUsername resolves (the LF
      // username claim, or the impersonation target's username).
      const email = getEffectiveEmail(req) ?? undefined;
      const username = getEffectiveUsername(req) ?? undefined;

      if (!email && !username) {
        logger.warning(req, 'get_meeting_rsvp_for_current_user', 'No email or username in auth context, returning null', {
          meeting_id: meetingUid,
        });
        return null;
      }

      const registrants = await this.getMeetingRegistrantsForUser(req, meetingUid, email, username);
      if (registrants.length === 0) {
        return null;
      }
      // A user can have multiple registrant rows for the same meeting (occurrence-specific
      // invites or re-registrations). Match RSVPs against any of them so all the user's
      // responses are visible.
      // Reads only the RSVPs of these registrant rows (#6978) — they are the caller's active
      // registrations, so no full-roster filter is needed to drop stale answers.
      const [ownRsvps, responseResets] = await Promise.all([
        this.getMeetingRsvpsForRegistrants(
          req,
          meetingUid,
          registrants.map((r) => r.uid)
        ),
        occurrenceId || !allDatesOnly ? this.getMeetingResponseResets(req, meetingUid) : Promise.resolve(NO_RESPONSE_RESETS),
      ]);
      const requireAllDates = allDatesOnly && !occurrenceId;
      const userRsvps = ownRsvps.filter((rsvp) => !requireAllDates || rsvp.scope === 'all');

      // Delegate to the shared scope resolver so this endpoint and
      // `calculateRsvpCounts` stay in lockstep. It normalises seconds ↔ ms on
      // occurrence_id (LFXV2-2864) and walks the user's RSVPs newest-first,
      // returning the first one applicable to the target occurrence (see
      // resolver docs) — replacing the previous strict-equality match which
      // never fired for occurrence-scoped rows and the arbitrary
      // `userRsvps[0]` fallback which surfaced order-dependent wrong answers.
      return selectApplicableRsvp(occurrenceId, filterStaleRsvps(userRsvps, occurrenceId ?? responseResets.oneOffOccurrenceId, responseResets.resets));
    } catch (error) {
      logger.warning(req, 'get_meeting_rsvp_for_current_user', 'Failed to fetch user RSVP, returning null', {
        meeting_id: meetingUid,
        occurrence_id: occurrenceId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Fetches the raw RSVP page walk for a meeting, with no registrant filtering. Split out of
   * `getMeetingRsvps` so callers that have already fetched (or are about to fetch) the registrant
   * roster for another reason — e.g. `getMeetingRegistrants` with `includeRsvp` — can fetch RSVPs
   * in parallel with that roster fetch instead of going through `getMeetingRsvps`, which would
   * walk the roster a second time (LFXV2-2078).
   * @param failOnPartial - If true, throw instead of returning a truncated result when a later
   *   page fails. Callers that treat this roster's length as authoritative (e.g. `getMyMeetingRegistrants`
   *   via `getMeetingRegistrants`) should set this; default preserves the existing partial-tolerant
   *   behavior for callers that just render whatever loaded.
   */
  public async getRawMeetingRsvps(req: Request, meetingUid: string, options?: ApiRequestOptions, failOnPartial: boolean = false): Promise<MeetingRsvp[]> {
    logger.debug(req, 'get_raw_meeting_rsvps', 'Fetching meeting RSVPs', { meeting_id: meetingUid });

    const rsvpParams = {
      tags: `meeting_id:${meetingUid}`,
      type: 'v1_meeting_rsvp',
      page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
    };

    return fetchAllQueryResources<MeetingRsvp>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRsvp>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          { ...rsvpParams, ...(pageToken && { page_token: pageToken }) },
          undefined,
          undefined,
          options
        ),
      { failOnPartial }
    );
  }

  /**
   * Fetches the RSVPs given by specific registrant rows of a meeting, without reading the RSVP list
   * or the guest list (#6978). Pass the caller's own active registrant UIDs: an RSVP for an active
   * registrant is itself active, so no roster filter is needed. No UIDs means no query.
   * @param failOnPartial - If true, throw instead of returning a truncated result when a later page fails.
   */
  public async getMeetingRsvpsForRegistrants(
    req: Request,
    meetingUid: string,
    registrantUids: string[],
    options?: ApiRequestOptions,
    failOnPartial = false
  ): Promise<MeetingRsvp[]> {
    const uids = [...new Set(registrantUids.filter(Boolean))];
    if (uids.length === 0) {
      return [];
    }

    logger.debug(req, 'get_meeting_rsvps_for_registrants', 'Fetching RSVPs for registrants', {
      meeting_id: meetingUid,
      registrant_count: uids.length,
    });

    const batches: string[][] = [];
    for (let i = 0; i < uids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      batches.push(uids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }

    const results = await Promise.all(
      batches.map((batch) =>
        fetchAllQueryResources<MeetingRsvp>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRsvp>>(
              req,
              'LFX_V2_SERVICE',
              '/query/resources',
              'GET',
              {
                type: 'v1_meeting_rsvp',
                tags: `meeting_id:${meetingUid}`,
                filters_or: batch.map((uid) => `registrant_id:${uid}`),
                ...(pageToken && { page_token: pageToken }),
              },
              undefined,
              undefined,
              options
            ),
          { failOnPartial }
        )
      )
    );
    return results.flat();
  }

  /**
   * Get all RSVPs for a meeting, filtered to current registrants only.
   * The v1_meeting_rsvp records persist historical RSVPs including for registrants
   * who have since been removed or re-registered with a new registrant_id. We filter
   * to only those RSVPs whose registrant_id matches a currently-active registrant.
   */
  public async getMeetingRsvps(req: Request, meetingUid: string): Promise<MeetingRsvp[]> {
    logger.debug(req, 'get_meeting_rsvps', 'Fetching meeting RSVPs', { meeting_id: meetingUid });

    try {
      const registrantParams = {
        type: 'v1_meeting_registrant',
        parent: `meeting:${meetingUid}`,
        page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
      };

      let registrantsFetchFailed = false;
      const [rsvps, registrants] = await Promise.all([
        this.getRawMeetingRsvps(req, meetingUid),
        fetchAllQueryResources<MeetingRegistrant>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              ...registrantParams,
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        ).catch((error) => {
          registrantsFetchFailed = true;
          logger.warning(req, 'get_meeting_rsvps', 'Failed to fetch complete registrants for RSVP filtering, returning unfiltered RSVPs', {
            meeting_id: meetingUid,
            err: error,
          });
          return [] as MeetingRegistrant[];
        }),
      ]);

      // If the registrant fetch failed, return unfiltered RSVPs rather than hiding data.
      if (registrantsFetchFailed) {
        return rsvps;
      }

      const filtered = filterRsvpsToActiveRegistrants(rsvps, registrants);

      logger.debug(req, 'get_meeting_rsvps', 'Filtered RSVPs to active registrants', {
        meeting_id: meetingUid,
        raw_rsvp_count: rsvps.length,
        registrant_count: registrants.length,
        filtered_rsvp_count: filtered.length,
      });

      return filtered;
    } catch (error) {
      logger.warning(req, 'get_meeting_rsvps', 'Failed to fetch meeting RSVPs, returning empty array', {
        meeting_id: meetingUid,
        err: error,
      });
      return [];
    }
  }

  /**
   * Gets all meeting attachments via Query Service
   */
  public async getMeetingAttachments(req: Request, meetingUid: string): Promise<MeetingAttachment[]> {
    const params = {
      type: 'v1_meeting_attachment',
      parent: `meeting:${meetingUid}`,
    };

    logger.debug(req, 'get_meeting_attachments', 'Fetching meeting attachments', { meeting_id: meetingUid, query_params: params });

    // Every page is read: attachments are filtered per occurrence in the browser, so a list cut off after the first
    // page could hide an occurrence's materials behind other dates' ones. A partial list would do the same.
    return fetchAllQueryResources<MeetingAttachment>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingAttachment>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
          ...params,
          ...(pageToken && { page_token: pageToken }),
        }),
      { failOnPartial: true }
    );
  }

  /**
   * Creates a new meeting attachment (link or file record) via ITX proxy
   */
  public async createMeetingAttachment(req: Request, meetingUid: string, attachmentData: CreateMeetingAttachmentRequest): Promise<MeetingAttachment> {
    logger.debug(req, 'create_meeting_attachment', 'Creating meeting attachment', { meeting_id: meetingUid, type: attachmentData.type });

    return this.microserviceProxy.proxyRequest<MeetingAttachment>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/attachments`,
      'POST',
      undefined,
      attachmentData
    );
  }

  /**
   * Updates an existing meeting attachment via ITX proxy
   * Returns 204 No Content on success
   */
  public async updateMeetingAttachment(
    req: Request,
    meetingUid: string,
    attachmentUid: string,
    updateData: UpdateMeetingAttachmentRequest,
    ifMatch?: string
  ): Promise<void> {
    logger.debug(req, 'update_meeting_attachment', 'Updating meeting attachment', { meeting_id: meetingUid, attachment_uid: attachmentUid });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/attachments/${encodePathSegment(attachmentUid)}`,
      'PUT',
      undefined,
      updateData,
      await this.ifMatchFor(req, `/itx/meetings/${encodePathSegment(meetingUid)}/attachments/${encodePathSegment(attachmentUid)}`, ifMatch)
    );
  }

  /**
   * Deletes a meeting attachment via ITX proxy
   */
  public async deleteMeetingAttachment(req: Request, meetingUid: string, attachmentUid: string): Promise<void> {
    logger.debug(req, 'delete_meeting_attachment', 'Deleting meeting attachment', { meeting_id: meetingUid, attachment_uid: attachmentUid });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/attachments/${encodePathSegment(attachmentUid)}`,
      'DELETE'
    );
  }

  /**
   * Gets metadata for a single meeting attachment via ITX proxy
   */
  public async getMeetingAttachmentInfo(
    req: Request,
    meetingUid: string,
    attachmentUid: string,
    options: { onEtag?: (etag: string) => void } = {}
  ): Promise<MeetingAttachment> {
    logger.debug(req, 'get_meeting_attachment_info', 'Fetching meeting attachment info', { meeting_id: meetingUid, attachment_uid: attachmentUid });

    const attachmentPath = `/itx/meetings/${encodePathSegment(meetingUid)}/attachments/${encodePathSegment(attachmentUid)}`;
    // The response headers are read only when the caller asked for the ETag, so any other read keeps the data-only call.
    if (!options.onEtag) {
      return this.microserviceProxy.proxyRequest<MeetingAttachment>(req, 'LFX_V2_SERVICE', attachmentPath, 'GET');
    }
    const upstream = await this.microserviceProxy.proxyRequestWithResponse<MeetingAttachment>(req, 'LFX_V2_SERVICE', attachmentPath, 'GET');
    const etag = this.readEtag(upstream.headers);
    if (etag !== undefined) {
      options.onEtag(etag);
    }
    return upstream.data;
  }

  /**
   * Generates a presigned upload URL for a meeting file attachment
   */
  public async presignMeetingAttachment(req: Request, meetingUid: string, presignData: PresignAttachmentRequest): Promise<PresignAttachmentResponse> {
    logger.debug(req, 'presign_meeting_attachment', 'Generating presigned upload URL', { meeting_id: meetingUid, file_name: presignData.name });

    return this.microserviceProxy.proxyRequest<PresignAttachmentResponse>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/attachments/presign`,
      'POST',
      undefined,
      presignData
    );
  }

  /**
   * Presigns a meeting file attachment then uploads the binary directly to S3.
   * Consolidates the two-step presign+upload flow into a single server-side call,
   * avoiding browser CORS restrictions on S3.
   */
  public async uploadMeetingAttachment(
    req: Request,
    meetingUid: string,
    fileBuffer: Buffer,
    presignData: PresignAttachmentRequest
  ): Promise<PresignAttachmentResponse> {
    logger.debug(req, 'upload_meeting_attachment', 'Presigning attachment', { meeting_id: meetingUid, file_name: presignData.name });

    const presignResponse = await this.presignMeetingAttachment(req, meetingUid, presignData);

    logger.debug(req, 'upload_meeting_attachment', 'Uploading file to S3', {
      meeting_id: meetingUid,
      attachment_uid: presignResponse.uid,
      file_size: presignData.file_size,
    });

    const s3Response = await fetch(presignResponse.file_url, {
      method: 'PUT',
      // Wraps the received bytes instead of copying them first; fetch still copies the body it sends.
      body: new Uint8Array(fileBuffer.buffer as ArrayBuffer, fileBuffer.byteOffset, fileBuffer.byteLength),
      headers: {
        'Content-Type': presignData.file_type,
        'Content-Length': String(presignData.file_size),
      },
      signal: AbortSignal.timeout(5 * 60 * 1000),
    });

    if (!s3Response.ok) {
      const errorText = await s3Response.text().catch(() => '');
      throw new Error(`S3 upload failed with status ${s3Response.status}: ${errorText}`);
    }

    logger.info(req, 'upload_meeting_attachment', 'File uploaded to S3 successfully', {
      meeting_id: meetingUid,
      attachment_uid: presignResponse.uid,
      file_name: presignData.name,
    });

    return presignResponse;
  }

  /**
   * Gets a presigned download URL for a meeting attachment
   */
  public async getMeetingAttachmentDownloadUrl(req: Request, meetingUid: string, attachmentUid: string): Promise<AttachmentDownloadUrlResponse> {
    logger.debug(req, 'get_meeting_attachment_download_url', 'Getting download URL', { meeting_id: meetingUid, attachment_uid: attachmentUid });

    return this.microserviceProxy.proxyRequest<AttachmentDownloadUrlResponse>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingUid)}/attachments/${encodePathSegment(attachmentUid)}/download`,
      'GET'
    );
  }

  /**
   * Gets all past meeting attachments via Query Service
   */
  public async getPastMeetingAttachments(req: Request, pastMeetingUid: string): Promise<PastMeetingAttachment[]> {
    const params = {
      type: 'v1_past_meeting_attachment',
      tags: `meeting_and_occurrence_id:${pastMeetingUid}`,
    };

    logger.debug(req, 'get_past_meeting_attachments', 'Fetching past meeting attachments', { past_meeting_id: pastMeetingUid });

    const { resources } = await this.microserviceProxy.proxyRequest<QueryServiceResponse<PastMeetingAttachment>>(
      req,
      'LFX_V2_SERVICE',
      '/query/resources',
      'GET',
      params
    );

    return resources.map((resource) => resource.data);
  }

  /**
   * Gets a single past meeting attachment by UID via ITX proxy
   */
  public async getPastMeetingAttachmentInfo(req: Request, pastMeetingUid: string, attachmentUid: string): Promise<PastMeetingAttachment> {
    logger.debug(req, 'get_past_meeting_attachment_info', 'Fetching past meeting attachment info', {
      past_meeting_id: pastMeetingUid,
      attachment_uid: attachmentUid,
    });

    return this.microserviceProxy.proxyRequest<PastMeetingAttachment>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/attachments/${encodePathSegment(attachmentUid)}`,
      'GET'
    );
  }

  /**
   * Gets a presigned download URL for a past meeting attachment
   */
  public async getPastMeetingAttachmentDownloadUrl(req: Request, pastMeetingUid: string, attachmentUid: string): Promise<AttachmentDownloadUrlResponse> {
    logger.debug(req, 'get_past_meeting_attachment_download_url', 'Getting download URL', { past_meeting_id: pastMeetingUid, attachment_uid: attachmentUid });

    return this.microserviceProxy.proxyRequest<AttachmentDownloadUrlResponse>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/attachments/${encodePathSegment(attachmentUid)}/download`,
      'GET'
    );
  }

  /**
   * Creates a new past meeting attachment (link or file record) via ITX proxy
   */
  public async createPastMeetingAttachment(
    req: Request,
    pastMeetingUid: string,
    attachmentData: CreateMeetingAttachmentRequest
  ): Promise<PastMeetingAttachment> {
    logger.debug(req, 'create_past_meeting_attachment', 'Creating past meeting attachment', { past_meeting_id: pastMeetingUid, type: attachmentData.type });

    return this.microserviceProxy.proxyRequest<PastMeetingAttachment>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/attachments`,
      'POST',
      undefined,
      attachmentData
    );
  }

  /**
   * Generates a presigned upload URL for a past meeting file attachment
   */
  public async presignPastMeetingAttachment(req: Request, pastMeetingUid: string, presignData: PresignAttachmentRequest): Promise<PresignAttachmentResponse> {
    logger.debug(req, 'presign_past_meeting_attachment', 'Generating presigned upload URL', { past_meeting_id: pastMeetingUid, file_name: presignData.name });

    return this.microserviceProxy.proxyRequest<PresignAttachmentResponse>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/attachments/presign`,
      'POST',
      undefined,
      presignData
    );
  }

  /**
   * Presigns a past meeting file attachment then uploads the binary directly to S3.
   */
  public async uploadPastMeetingAttachment(
    req: Request,
    pastMeetingUid: string,
    fileBuffer: Buffer,
    presignData: PresignAttachmentRequest
  ): Promise<PresignAttachmentResponse> {
    logger.debug(req, 'upload_past_meeting_attachment', 'Presigning attachment', { past_meeting_id: pastMeetingUid, file_name: presignData.name });

    const presignResponse = await this.presignPastMeetingAttachment(req, pastMeetingUid, presignData);

    logger.debug(req, 'upload_past_meeting_attachment', 'Uploading file to S3', {
      past_meeting_id: pastMeetingUid,
      attachment_uid: presignResponse.uid,
      file_size: presignData.file_size,
    });

    const s3Response = await fetch(presignResponse.file_url, {
      method: 'PUT',
      // Wraps the received bytes instead of copying them first; fetch still copies the body it sends.
      body: new Uint8Array(fileBuffer.buffer as ArrayBuffer, fileBuffer.byteOffset, fileBuffer.byteLength),
      headers: {
        'Content-Type': presignData.file_type,
        'Content-Length': String(presignData.file_size),
      },
      signal: AbortSignal.timeout(5 * 60 * 1000),
    });

    if (!s3Response.ok) {
      const errorText = await s3Response.text().catch(() => '');
      throw new Error(`S3 upload failed with status ${s3Response.status}: ${errorText}`);
    }

    logger.info(req, 'upload_past_meeting_attachment', 'File uploaded to S3 successfully', {
      past_meeting_id: pastMeetingUid,
      attachment_uid: presignResponse.uid,
      file_name: presignData.name,
    });

    return presignResponse;
  }

  /**
   * Deletes a past meeting's recording via ITX proxy. Upstream removes the asset and keeps a
   * tombstone (`deleted_at` / `deleted_by`) on the indexed record.
   */
  public async deletePastMeetingRecording(req: Request, pastMeetingUid: string): Promise<void> {
    logger.debug(req, 'delete_past_meeting_recording', 'Deleting past meeting recording', { past_meeting_id: pastMeetingUid });

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/recording`, 'DELETE');
  }

  /**
   * Deletes a past meeting's transcript via ITX proxy
   */
  public async deletePastMeetingTranscript(req: Request, pastMeetingUid: string): Promise<void> {
    logger.debug(req, 'delete_past_meeting_transcript', 'Deleting past meeting transcript', { past_meeting_id: pastMeetingUid });

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/transcript`, 'DELETE');
  }

  /**
   * Restores a past meeting's deleted recording via ITX proxy. Upstream recovers the files from Zoom's
   * trash and clears the recording's tombstone; it never touches the transcript.
   */
  public async restorePastMeetingRecording(req: Request, pastMeetingUid: string): Promise<void> {
    logger.debug(req, 'restore_past_meeting_recording', 'Restoring past meeting recording', { past_meeting_id: pastMeetingUid });

    await this.microserviceProxy.proxyRequest<void>(req, 'LFX_V2_SERVICE', `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/recording/restore`, 'POST');
  }

  /**
   * Restores a past meeting's deleted transcript via ITX proxy; never touches the recording
   */
  public async restorePastMeetingTranscript(req: Request, pastMeetingUid: string): Promise<void> {
    logger.debug(req, 'restore_past_meeting_transcript', 'Restoring past meeting transcript', { past_meeting_id: pastMeetingUid });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/transcript/restore`,
      'POST'
    );
  }

  /**
   * Deletes a past meeting's AI summary via ITX proxy
   */
  public async deletePastMeetingSummary(req: Request, pastMeetingUid: string, summaryUid: string): Promise<void> {
    logger.debug(req, 'delete_past_meeting_summary', 'Deleting past meeting summary', { past_meeting_id: pastMeetingUid, summary_uid: summaryUid });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/summaries/${encodePathSegment(summaryUid)}`,
      'DELETE'
    );
  }

  /**
   * Deletes a past meeting attachment via ITX proxy
   */
  public async deletePastMeetingAttachment(req: Request, pastMeetingUid: string, attachmentUid: string): Promise<void> {
    logger.debug(req, 'delete_past_meeting_attachment', 'Deleting past meeting attachment', { past_meeting_id: pastMeetingUid, attachment_uid: attachmentUid });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/attachments/${encodePathSegment(attachmentUid)}`,
      'DELETE'
    );
  }

  /**
   * Creates a new past meeting participant (invitee and/or attendee record) via ITX proxy
   */
  public async createPastMeetingParticipant(
    req: Request,
    pastMeetingUid: string,
    participantData: ITXCreatePastMeetingParticipantRequest
  ): Promise<ITXPastMeetingParticipantResult> {
    logger.debug(req, 'create_past_meeting_participant', 'Creating past meeting participant', { past_meeting_id: pastMeetingUid });

    return this.microserviceProxy.proxyRequest<ITXPastMeetingParticipantResult>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/participants`,
      'POST',
      undefined,
      participantData
    );
  }

  /**
   * Updates a past meeting participant's invitee and/or attendee record via ITX proxy
   */
  public async updatePastMeetingParticipant(
    req: Request,
    pastMeetingUid: string,
    participantId: string,
    participantData: ITXUpdatePastMeetingParticipantRequest
  ): Promise<ITXPastMeetingParticipantResult> {
    logger.debug(req, 'update_past_meeting_participant', 'Updating past meeting participant', {
      past_meeting_id: pastMeetingUid,
      participant_id: participantId,
    });

    return this.microserviceProxy.proxyRequest<ITXPastMeetingParticipantResult>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/participants/${encodePathSegment(participantId)}`,
      'PUT',
      undefined,
      participantData,
      await this.ifMatchFor(req, `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/participants/${encodePathSegment(participantId)}`)
    );
  }

  /**
   * Deletes a past meeting participant via ITX proxy
   */
  public async deletePastMeetingParticipant(req: Request, pastMeetingUid: string, participantId: string): Promise<void> {
    logger.debug(req, 'delete_past_meeting_participant', 'Deleting past meeting participant', {
      past_meeting_id: pastMeetingUid,
      participant_id: participantId,
    });

    await this.microserviceProxy.proxyRequest<void>(
      req,
      'LFX_V2_SERVICE',
      `/itx/past_meetings/${encodePathSegment(pastMeetingUid)}/participants/${encodePathSegment(participantId)}`,
      'DELETE'
    );
  }

  /**
   * Registers the authenticated user as a meeting registrant using their bearer token.
   * Email and username are sourced from the user's JWT by the meeting service — they must
   * not be included in the payload. Only public meetings are supported; private meetings
   * return 403.
   */
  public async addMeetingRegistrantSelf(req: Request, meetingId: string, registrantData: CreateMeetingRegistrantRequest): Promise<Partial<MeetingRegistrant>> {
    const startTime = logger.startOperation(req, 'add_meeting_registrant_self', { meeting_id: meetingId });

    logger.debug(req, 'add_meeting_registrant_self', 'Self-registering authenticated user for meeting', { meeting_id: meetingId });

    const payload = {
      first_name: registrantData.first_name,
      last_name: registrantData.last_name,
      ...(registrantData.org_name && { org: registrantData.org_name }),
      ...(registrantData.job_title && { job_title: registrantData.job_title }),
      ...(registrantData.occurrence_id && { occurrence: registrantData.occurrence_id }),
    };

    // `| null` in the type parameter because the contract permits it — see `addMeetingRegistrant`:
    // `ITXZoomMeetingRegistrant` declares no required properties, so an empty body is schema-valid,
    // and `ApiClientService` maps one to `null`.
    const upstreamRegistrant = await this.microserviceProxy.proxyRequest<Record<string, unknown> | null>(
      req,
      'LFX_V2_SERVICE',
      `/itx/meetings/${encodePathSegment(meetingId)}/registrants/self`,
      'POST',
      undefined,
      payload,
      { 'X-Sync': 'true' }
    );
    // Keys, not truthiness — see `addMeetingRegistrant`. This is the path a registrant drives from the
    // public meeting page, so an unusable body used to surface to them as a `{}` "created" record.
    const hasUpstreamBody = !!upstreamRegistrant && Object.keys(upstreamRegistrant).length > 0;
    const newRegistrant: Partial<MeetingRegistrant> = hasUpstreamBody
      ? this.fromUpstreamRegistrant(upstreamRegistrant)
      : MeetingService.selfRegistrationFromSubmittedPayload(meetingId, registrantData);

    logger.success(req, 'add_meeting_registrant_self', startTime, {
      meeting_id: meetingId,
      // `|| null` rather than leaving it as it comes: Pino drops undefined values, so a create whose
      // upstream body carried no UID logged as a success line with no `registrant_uid` field at all,
      // indistinguishable from a log-shape change. It catches both shapes the two branches can produce
      // — an upstream row whose UID came back empty, and the fallback, which omits `uid` entirely.
      // `has_upstream_body` says which branch produced it.
      registrant_uid: newRegistrant.uid || null,
      has_upstream_body: hasUpstreamBody,
    });

    return newRegistrant;
  }

  public async getMeetingProjectName<T extends Meeting>(req: Request, meetings: T[]): Promise<T[]> {
    return this.projectService.enrichWithProjectData(req, meetings) as Promise<T[]>;
  }

  /**
   * Fetches committee names for all unique committees referenced in meetings.
   * Returns a Map of committee UID -> committee name for merging into meeting data.
   * Never throws: a failed batch only leaves its committees out of the map.
   */
  public async getCommitteeNameMap(req: Request, meetings: Meeting[]): Promise<Map<string, string>> {
    const uniqueCommitteeUids = [
      ...new Set(
        meetings
          .filter((m) => m.committees && m.committees.length > 0)
          .flatMap((m) => m.committees)
          .map((c: { uid: string }) => c.uid)
      ),
    ];

    if (uniqueCommitteeUids.length === 0) return new Map();

    const meetingsWithCommittees = meetings.filter((m) => m.committees && m.committees.length > 0).length;
    logger.info(req, 'enrich_committees', 'Enriching meetings with committee data', {
      total_meetings: meetings.length,
      meetings_with_committees: meetingsWithCommittees,
      unique_committees: uniqueCommitteeUids.length,
    });

    const unique = uniqueCommitteeUids.filter(Boolean);
    const BATCH_SIZE = 100;
    const batches: string[][] = [];
    for (let i = 0; i < unique.length; i += BATCH_SIZE) {
      batches.push(unique.slice(i, i + BATCH_SIZE));
    }

    // Use Promise.allSettled so one transient batch failure doesn't wipe names resolved by other
    // batches — mirrors the pattern in getCommitteesWithMailingList.
    // In practice a project's displayed meetings touch ≤1 unique committee, so this is almost always
    // a single concurrent request; batching guards only against pathological cardinality.
    const results = await Promise.allSettled(
      batches.map((batch) =>
        fetchAllQueryResources<Committee>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'committee',
              filters_or: batch.map((uid) => `uid:${uid}`),
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    );

    const nameMap = new Map<string, string>();
    for (const [i, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        for (const committee of result.value) {
          if (committee?.uid && committee.name) {
            nameMap.set(committee.uid, committee.name);
          }
        }
      } else {
        logger.warning(req, 'get_meeting_committees', 'Batch committee fetch failed; affected meetings will have no committee name', {
          batch_index: i,
          batch_size: batches[i].length,
          sample_uids: batches[i].slice(0, 3),
          err: result.reason,
        });
      }
    }

    return nameMap;
  }

  /**
   * Resolves the optional `root_project_uid` roll-up (GH-5566): a foundation or parent project's
   * meetings list also shows the meetings of every project beneath it, narrowed by the roll-up filters
   * (`project_uids`, `committee_uid`, `group_type`). The descendant tree is walked with the caller's
   * own token, and the meetings query runs with it too, so query-service FGA still drops any meeting
   * the caller cannot see. A query without the param is returned as is; `null` means the filters
   * match nothing (no selected project in the tree, or no group of that type), so the caller
   * answers empty instead of sending an unscoped query.
   */
  private async applyRollupScope(req: Request, query: Record<string, any>, operation: string): Promise<Record<string, any> | null> {
    const rootUid = readRollupRootUid(query, operation);
    if (!rootUid) {
      return query;
    }
    const filters = readRollupFilters(query, operation);

    const scope = await this.resolveRollupScope(req, rootUid);
    let scopeUids = narrowRollupScope(scope.uids, filters.projectUids);
    if (scopeUids.length === 0) {
      return null;
    }
    // One query takes at most MEETING_ROLLUP_QUERY_MAX_PROJECTS projects; past it query-service fails the request.
    // A larger scope (a foundation such as TLF or CNCF with hundreds of projects) falls back to the root's
    // own meetings, as before the roll-up, until the scope is paged across batches.
    if (scopeUids.length > MEETING_ROLLUP_QUERY_MAX_PROJECTS) {
      logger.warning(req, operation, 'Roll-up scope exceeds the roll-up project limit; showing the root project only', {
        root_project_uid: rootUid,
        project_count: scopeUids.length,
        max_projects: MEETING_ROLLUP_QUERY_MAX_PROJECTS,
      });
      scopeUids = [rootUid];
    }

    const committeeUids = await this.resolveRollupCommitteeUids(req, rootUid, scope, scopeUids, filters);
    if (committeeUids?.length === 0) {
      return null;
    }

    logger.debug(req, operation, 'Scoped meetings query to project roll-up', {
      root_project_uid: rootUid,
      project_count: scopeUids.length,
      committee_count: committeeUids?.length,
    });

    return buildRollupScopedQuery(query, scopeUids, committeeUids);
  }

  /**
   * The project UIDs under a roll-up root that the caller can see, cached per user and root, so the
   * paged calendar feeds and Load More neither re-walk the tree on every page nor replay a page cursor
   * against a different scope. Both helpers fail closed (fetch directly, share nothing) for a blank or
   * unsafe username, so one user's FGA-filtered tree is never served to another. `complete` is false
   * when a child lookup failed; only a complete scope is ever cached, so a cache hit is complete.
   */
  private async resolveRollupScope(req: Request, rootUid: string): Promise<{ uids: string[]; complete: boolean }> {
    const { MEETING_ROLLUP_SCOPE_NAMESPACE: namespace, MEETING_ROLLUP_SCOPE_TTL_SECONDS: ttlSeconds } = VALKEY_CACHE;
    const username = getEffectiveUsername(req) ?? '';
    // A failed child lookup leaves that branch out; such a scope is still served, but never cached, so
    // the next request retries instead of hiding those meetings for the whole TTL. A flight that was
    // superseded while it ran (`isCurrent` false) does not write either, like the other per-user caches.
    // `complete` travels inside the flight's result, so a caller that joins someone else's walk learns
    // it was incomplete too (and does not cache groups built from it); the cache itself keeps the UIDs.
    return coalescePerUserOrgFetch(namespace, username, rootUid, async (isCurrent) => {
      let complete = true;
      const uids = await withPerUserCache(
        namespace,
        username,
        rootUid,
        ttlSeconds,
        () => this.projectService.getFoundationProjectUids(req, rootUid, { onIncomplete: () => (complete = false) }),
        isRollupScope,
        () => complete && isCurrent()
      );
      return { uids, complete };
    });
  }

  /**
   * The groups in a roll-up root's tree that the caller can see, cached per user and root like the
   * scope, so a group-type filter does not rescan every group on each list, count and calendar page.
   * Groups of an incomplete tree are served but not cached, for the same reason as the scope.
   */
  private resolveRollupGroups(req: Request, rootUid: string, tree: { uids: string[]; complete: boolean }): Promise<MeetingRollupGroupOption[]> {
    const { MEETING_ROLLUP_GROUPS_NAMESPACE: namespace, MEETING_ROLLUP_SCOPE_TTL_SECONDS: ttlSeconds } = VALKEY_CACHE;
    const username = getEffectiveUsername(req) ?? '';
    // Built from the caller's already-resolved tree (no second walk). Only a complete tree is shared: every
    // complete walk yields the same tree, so joining another request's flight or reading the cache gives the
    // groups of this tree too. An incomplete walk's groups are fetched for this caller alone, never shared
    // or cached, so they can't reach a request whose own walk differs.
    if (!tree.complete) {
      return this.fetchRollupGroups(req, tree.uids);
    }
    return coalescePerUserOrgFetch(namespace, username, rootUid, (isCurrent) =>
      withPerUserCache(
        namespace,
        username,
        rootUid,
        ttlSeconds,
        () => this.fetchRollupGroups(req, tree.uids),
        isRollupGroups,
        () => isCurrent()
      )
    );
  }

  /**
   * The group UIDs a roll-up query is limited to, or `undefined` when no group filter is set.
   * `group_type` is resolved to the groups of that category within the scope; with `committee_uid`
   * as well, the group must be one of them.
   */
  private async resolveRollupCommitteeUids(
    req: Request,
    rootUid: string,
    tree: { uids: string[]; complete: boolean },
    scopeUids: string[],
    filters: MeetingRollupFilters
  ): Promise<string[] | undefined> {
    if (!filters.groupType) {
      return filters.committeeUid ? [filters.committeeUid] : undefined;
    }
    const inScope = new Set(scopeUids);
    const typed = (await this.resolveRollupGroups(req, rootUid, tree))
      .filter((group) => inScope.has(group.project_uid) && group.category === filters.groupType)
      .map((group) => group.uid);
    if (filters.committeeUid) {
      return typed.includes(filters.committeeUid) ? [filters.committeeUid] : [];
    }
    if (typed.length > QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      logger.warning(req, 'resolve_rollup_committee_uids', 'Group type matches more groups than the OR batch size; the tag list is unbatched', {
        count: typed.length,
        batch_size: QUERY_SERVICE_FILTERS_OR_BATCH_SIZE,
      });
    }
    return typed;
  }

  /** Groups (committees) in the given projects that the caller can see, batched on `filters_or`. */
  private async fetchRollupGroups(req: Request, projectUids: string[]): Promise<MeetingRollupGroupOption[]> {
    const batches: string[][] = [];
    for (let i = 0; i < projectUids.length; i += QUERY_SERVICE_FILTERS_OR_BATCH_SIZE) {
      batches.push(projectUids.slice(i, i + QUERY_SERVICE_FILTERS_OR_BATCH_SIZE));
    }
    const results = await Promise.all(
      batches.map((batch) =>
        fetchAllQueryResources<Committee>(
          req,
          (pageToken) =>
            this.microserviceProxy.proxyRequest<QueryServiceResponse<Committee>>(req, 'LFX_V2_SERVICE', '/query/resources', 'GET', {
              type: 'committee',
              filters_or: batch.map((uid) => `project_uid:${uid}`),
              page_size: QUERY_SERVICE_MAX_PAGE_SIZE,
              ...(pageToken && { page_token: pageToken }),
            }),
          { failOnPartial: true }
        )
      )
    );
    return results.flat().map((committee) => ({
      uid: committee.uid,
      name: committee.name?.trim() ?? '',
      category: committee.category?.trim() || null,
      project_uid: committee.project_uid,
    }));
  }

  // `email` keeps the stored casing and term matching is case-sensitive, so also match the lowercased copy.
  private emailClauses(email: string): string[] {
    return [`email:${email}`, `case_insensitive_email:${email}`];
  }

  private queryMeetingRegistrants(
    req: Request,
    meetingUid: string,
    orClauses: string[],
    m2mToken?: string,
    failOnPartial = false
  ): Promise<MeetingRegistrant[]> {
    const params: Record<string, any> = {
      type: 'v1_meeting_registrant',
      parent: '',
      filters: [`meeting_id:${meetingUid}`],
      filters_or: orClauses,
    };

    const headers = m2mToken ? { Authorization: `Bearer ${m2mToken}` } : undefined;

    return fetchAllQueryResources<MeetingRegistrant>(
      req,
      (pageToken) =>
        this.microserviceProxy.proxyRequest<QueryServiceResponse<MeetingRegistrant>>(
          req,
          'LFX_V2_SERVICE',
          '/query/resources',
          'GET',
          { ...params, ...(pageToken && { page_token: pageToken }) },
          undefined,
          headers
        ),
      { failOnPartial }
    );
  }

  /**
   * Chooses which of the caller's own registrant rows to resend an invitation to.
   * A row can be scoped to one occurrence (`occurrence_id`) or cover the whole series (none), and the invitation the
   * meeting service sends is for that row's scope, so the row has to fit what the caller is looking at:
   *  1. a row scoped to the occurrence being viewed (compared with `isSameOccurrenceId`, since the id the client holds
   *     is in Unix seconds from Zoom/ITX while an indexed row may carry milliseconds, and `===` would miss it), then
   *  2. a series-wide row, which covers every occurrence including the one being viewed, then
   *  3. any row, when none fits (or no occurrence was given): the caller still gets an invitation rather than an error.
   * Within the chosen group a direct row beats a committee-derived one. Past that the order is whatever the lookup
   * returned, and that is arbitrary on purpose: every row for one caller is addressed to the caller's own email, so
   * either sends the same person the same kind of message.
   */
  private static pickRegistrantToResend(registrants: MeetingRegistrant[], occurrenceId: string | undefined): MeetingRegistrant {
    const scopedToViewed = occurrenceId ? registrants.filter((row) => isSameOccurrenceId(row.occurrence_id, occurrenceId)) : [];
    const seriesWide = registrants.filter((row) => !row.occurrence_id);
    const candidates = [scopedToViewed, seriesWide, registrants].find((group) => group.length > 0) ?? registrants;

    return candidates.find((row) => row.type === 'direct') ?? candidates[0];
  }

  /**
   * Whether `startTime`/`timezone`/`recurrence`'s pattern-relevant fields are identical to what's
   * already stored on `existingMeeting` — i.e. this save isn't changing the date/pattern
   * relationship at all, just resending it (see the `updateMeeting` call site for why that
   * matters). `timezone` is included because {@link recurrenceMatchesStartDate} zones `startTime`
   * into it to decide the effective local date -- an unchanged UTC instant under a changed
   * timezone can still be a different wall-clock day, so skipping the check on `startTime` and
   * pattern fields alone would let a timezone-only change bypass it. Compares only the fields
   * {@link recurrenceMatchesStartDate} itself reads, not the whole recurrence object (an
   * end-condition change, say, doesn't affect whether the date is consistent).
   */
  private isRecurrencePatternUnchanged(existingMeeting: Meeting, startTime: string, timezone: string, recurrence: MeetingRecurrence): boolean {
    const existing = existingMeeting.recurrence;
    if (!existing || startTime !== existingMeeting.start_time || timezone !== existingMeeting.timezone) {
      return false;
    }
    return (
      recurrence.type === existing.type &&
      recurrence.weekly_days === existing.weekly_days &&
      recurrence.monthly_day === existing.monthly_day &&
      recurrence.monthly_week === existing.monthly_week &&
      recurrence.monthly_week_day === existing.monthly_week_day
    );
  }

  /**
   * Rejects a `start_time` inconsistent with the recurrence pattern (e.g. a `monthly_week`/
   * `monthly_week_day` pattern that doesn't land on this date) — the BFF-side half of the shared
   * validator also enforced client-side in the meeting composer (linuxfoundation/lfx-self-serve-ops#2143).
   * A direct API caller (not just the composer form) must not be able to save this inconsistent state,
   * which previously caused a meeting to resolve to two different dates across surfaces.
   * @throws ServiceValidationError when `start_time` doesn't match `recurrence`.
   */
  private validateRecurrenceMatchesStartDate(req: Request, operation: string, startTime: string, timezone: string, recurrence: MeetingRecurrence): void {
    if (recurrenceMatchesStartDate(new Date(startTime), timezone, recurrence)) {
      return;
    }

    // No logger.warning() here: apiErrorHandler already logs every ServiceValidationError at WARN
    // via getSeverity() (see .claude/rules/logging-patterns.md), so an explicit call here would log
    // the same rejection twice.
    throw ServiceValidationError.forField(
      'recurrence',
      "This meeting's start date doesn't match its recurrence pattern (e.g. a different week of the month).",
      { operation, service: 'meeting_service' }
    );
  }

  /**
   * Ensures a recurrence object always has an end condition.
   * Zoom's recurrence API (via the itx adapter) requires either end_date_time or
   * end_times; the Goa schema marks both optional but Zoom rejects payloads where
   * neither is set. When neither is present, we stamp a date ~100 years from now
   * so the upstream call succeeds. The client recognises this as a "never ends"
   * placeholder via `isRecurrenceNeverEndSentinel` and renders it accordingly.
   */
  private normalizeRecurrence(req: Request, recurrence: MeetingRecurrence): MeetingRecurrence {
    const hasValidEndDateTime = typeof recurrence.end_date_time === 'string' && recurrence.end_date_time.trim().length > 0;
    const hasValidEndTimes = typeof recurrence.end_times === 'number' && recurrence.end_times > 0;

    if (hasValidEndDateTime || hasValidEndTimes) {
      return recurrence;
    }
    const neverEndDate = buildRecurrenceNeverEndDate();
    logger.debug(req, 'normalize_recurrence', 'Stamping never-end placeholder — recurrence has no end condition', {
      end_date_time: neverEndDate,
      recurrence_type: recurrence.type,
    });
    return { ...recurrence, end_date_time: neverEndDate };
  }

  /**
   * Compares two participant records for identity equality: prefer LFID username when both have
   * one, else overlapping email when both have one, else normalized display name. A single derived
   * key can't do this since which signal is "strongest" differs per record (e.g. a guest who later
   * links an LFX account on a subsequent occurrence). Email is only decisive when BOTH records have
   * one — an asymmetric email (one record has it, the other doesn't) falls through to the
   * username-asymmetry guard and then the name fallback, so the common case of a partially-enriched
   * duplicate (same person, one record still missing an email) can still merge on matching names.
   * The name-only fallback is an accepted PCC-parity tradeoff: two distinct guests who share a
   * display name and have no email/username on any record will be merged. Callers needing a
   * stronger guarantee should require a corroborating signal before relying on this path.
   */
  /**
   * Splits a connected component of identity-matched records into safe merge groups. Pure
   * transitive closure can chain records that never agree pairwise — e.g. a no-username row
   * shares an email with two records that carry different, conflicting usernames — and blindly
   * attaching that bridge row to whichever side it happens to reach first would misattribute its
   * own attendance/host data depending on scan order. Instead, once a component has 2+ distinct
   * hard identifiers (usernames, or emails among the username-less members), it's split by that
   * identifier and any row lacking it is isolated as its own group rather than guessed into one
   * side — matching the reviewer-suggested resolution of leaving an ambiguous row separate.
   */
  private splitConflictingComponent(members: PastMeetingParticipant[]): PastMeetingParticipant[][] {
    const usernames = new Set(members.map((m) => m.username).filter((u): u is string => !!u));
    const usernameConflict = usernames.size > 1;

    const usernameless = members.filter((m) => !m.username);
    const usernamelessEmails = new Set(usernameless.map((m) => m.email?.trim().toLowerCase()).filter((e): e is string => !!e));
    const emailConflict = !usernameConflict && usernamelessEmails.size > 1;

    if (!usernameConflict && !emailConflict) {
      return [members];
    }

    const groupKey = (member: PastMeetingParticipant): string | undefined =>
      usernameConflict ? member.username || undefined : member.email?.trim().toLowerCase() || undefined;

    const byKey = new Map<string, PastMeetingParticipant[]>();
    const floaters: PastMeetingParticipant[] = [];
    for (const member of members) {
      const key = groupKey(member);
      if (!key) {
        floaters.push(member);
        continue;
      }
      const existing = byKey.get(key);
      if (existing) {
        existing.push(member);
      } else {
        byKey.set(key, [member]);
      }
    }

    return [...Array.from(byKey.values()), ...floaters.map((floater) => [floater])];
  }

  private isSamePerson(a: PastMeetingParticipant, b: PastMeetingParticipant): boolean {
    if (a.username && b.username) {
      return a.username === b.username;
    }

    const aEmail = a.email?.trim().toLowerCase();
    const bEmail = b.email?.trim().toLowerCase();
    if (aEmail && bEmail) {
      return aEmail === bEmail;
    }

    if (a.username || b.username) {
      return false;
    }

    const aName = this.normalizeParticipantName(a);
    const bName = this.normalizeParticipantName(b);
    return !!aName && aName === bName;
  }

  /**
   * Normalized display name for identity comparison. Empty when both name parts are missing, or
   * when the name is an unresolvable placeholder (e.g. "unknown" / "[unknown]") that upstream emits
   * for unidentified Zoom/dial-in rows, so two such rows never falsely merge into one person.
   */
  private normalizeParticipantName(participant: PastMeetingParticipant): string {
    if (isUnresolvableParticipantName(participant.first_name, participant.last_name)) {
      return '';
    }
    const first = participant.first_name?.trim();
    const last = participant.last_name?.trim();
    return `${first ?? ''} ${last ?? ''}`.trim().toLowerCase();
  }

  /**
   * Prefers a non-blank string value, treating whitespace-only strings the same as missing.
   * Matches `isSamePerson`'s own email normalization — some upstream records carry `''` as an
   * "empty" sentinel rather than omitting the field, and `??` alone would treat that as present.
   */
  private pickNonBlank<T extends string | undefined>(preferred: T, fallback: T): T {
    return preferred?.trim() ? preferred : fallback;
  }

  /** Folds a connected group of identity-matched participant records into one merged record. */
  private mergePastMeetingParticipantGroup(group: PastMeetingParticipant[]): PastMeetingParticipant {
    const merged = group.reduce((merged, participant) => {
      const preferred = participant.is_attended && !merged.is_attended ? participant : merged;
      const other = preferred === participant ? merged : participant;
      return {
        ...preferred,
        is_attended: merged.is_attended || participant.is_attended,
        is_invited: merged.is_invited || participant.is_invited,
        host: merged.host || participant.host,
        org_is_member: merged.org_is_member || participant.org_is_member,
        org_is_project_member: merged.org_is_project_member || participant.org_is_project_member,
        avatar_url: this.pickNonBlank(preferred.avatar_url, other.avatar_url),
        job_title: this.pickNonBlank(preferred.job_title, other.job_title),
        org_name: this.pickNonBlank(preferred.org_name, other.org_name),
        username: this.pickNonBlank(preferred.username, other.username),
        email: this.pickNonBlank(preferred.email, other.email),
      };
    });

    return { ...merged, email: this.pickMergedEmail(group) ?? merged.email };
  }

  /**
   * Prefers the invited/account email over an ad-hoc attended-session email when a merged group
   * carries two different, both non-blank, emails (e.g. records that match on a shared LFID
   * username but disagree on email). `mergePastMeetingParticipantGroup`'s attended-first
   * preference would otherwise silently discard the invited email even though downstream
   * committee-enrichment lookups join on `participant.email` against the invited/account address,
   * not whatever ad-hoc address Zoom captured for that session.
   */
  private pickMergedEmail(group: PastMeetingParticipant[]): string | undefined {
    const invitedEmail = group.find((participant) => participant.is_invited && participant.email?.trim())?.email;
    if (invitedEmail) {
      return invitedEmail;
    }
    return group.find((participant) => participant.email?.trim())?.email;
  }

  /**
   * Builds the ITX registrant body from a submitted create or update payload.
   *
   * An allowlist — {@link UPSTREAM_PASSTHROUGH_REGISTRANT_KEYS} plus the renamed three below —
   * rather than a copy of the body with the app-only keys deleted. The parameter type says what a
   * well-behaved caller sends, not what arrives: `req.body` is untyped JSON and both batch
   * controllers spread it, so under a denylist any key the app had no opinion about — `uid` above
   * all — reached upstream unexamined. Goa ignores keys it doesn't declare, which bounds the blast
   * radius but does not make forwarding them correct.
   *
   * `CreateItxRegistrantRequestBody` (reused verbatim for the PUT) declares `org`, `profile_picture`
   * and `occurrence`; the app's read model — which comes from the v1 query-service index, not from
   * ITX — spells them `org_name`, `avatar_url` and `occurrence_id`. Goa silently ignores body keys it
   * doesn't declare, so without this rename the organization an organizer types, the avatar, and a
   * single-occurrence invite were all dropped on the way upstream, behind a 201.
   *
   * `meeting_id` is absent from the allowlist for the same reason it isn't declared upstream: it's
   * the path parameter, and the caller has already used it to build the URL.
   *
   * A `null` on one of the three renamed fields is omitted rather than renamed.
   * `UpdateMeetingRegistrantRequest` uses `null` to erase a stored value, but all three targets are
   * declared as non-nullable `type: string`, and `getChangedFields` sends `null` for every one of them
   * whenever the value is blank — which is always, for the two that have no form control. Renaming
   * those nulls would newly plant an off-contract value on a declared field on ordinary registrant
   * edits, where before this rename Goa discarded the whole key as undeclared. Omitting keeps that
   * outcome exactly.
   *
   * {@link NON_NULLABLE_UPSTREAM_REGISTRANT_KEYS} gets the same treatment for the same reason,
   * without the rename: `job_title` and `username` are declared upstream under the app's own name and
   * are equally non-nullable. `getChangedFields` nulls `job_title` when it is blank, and sends
   * `username` back as stored or leaves it out — so a `null` on either is skipped even though the
   * key itself is allowed through. `linkedin_profile` is left alone: it
   * isn't declared upstream at all, so Goa discards the key rather than the value.
   *
   * Cost: clearing an organization on an edit leaves the stored value in place. It did before this
   * rename too, so nothing regresses — but it stays unfixed until upstream states how these fields are
   * erased. Don't guess between `null` and `''` here; `occurrence` already gives blank its own meaning
   * ("blank = all occurrences"), so a wrong guess silently rescopes an invite.
   */
  private toUpstreamRegistrantBody(body: CreateMeetingRegistrantRequest | UpdateMeetingRegistrantRequest, verb: 'create' | 'update'): Record<string, unknown> {
    // Spread rather than cast: the declared parameter types are interfaces with no index
    // signature, and the runtime object is exactly what a client posted, extra keys included.
    const submitted: Record<string, unknown> = { ...body };
    const upstream: Record<string, unknown> = {};

    // Built up key by key rather than spread-and-deleted. The declared parameter type is a
    // compile-time guarantee only — the registrant routes carry no express-validator and both batch
    // controllers spread `req.body` — so a client can name any key it likes, and a denylist forwarded
    // every one it didn't recognise. Shared with `MeetingController.hasRegistrantChanges`, which has
    // to know exactly which keys survive here to tell an empty update apart from a real one.
    for (const passthroughKey of UPSTREAM_PASSTHROUGH_REGISTRANT_KEYS) {
      // {@link UPDATE_ONLY_PASSTHROUGH_REGISTRANT_KEYS} have no stored value to be checked against on a create.
      if (verb === 'create' && (UPDATE_ONLY_PASSTHROUGH_REGISTRANT_KEYS as readonly string[]).includes(passthroughKey)) {
        continue;
      }

      const value = submitted[passthroughKey];

      // Absent stays absent: a key the caller never sent must not appear upstream as `undefined`,
      // which `getChangedFields` would otherwise turn into a declared-but-empty field.
      if (value === undefined) {
        continue;
      }

      // These keep their own name, so there is no rename to skip — the `null` has to be left out
      // outright. The field is declared non-nullable upstream, and `getChangedFields` nulls it on
      // an ordinary edit.
      if (value === null && (NON_NULLABLE_UPSTREAM_REGISTRANT_KEYS as readonly string[]).includes(passthroughKey)) {
        continue;
      }

      upstream[passthroughKey] = value;
    }

    // Driven off the same map {@link APP_ONLY_REGISTRANT_KEYS}' second half is derived from, so a key
    // can't be excluded from the allowlist above and then forgotten on the way back in — which would
    // be silent data loss with no type error to catch it.
    for (const [appKey, upstreamKey] of Object.entries(RENAMED_REGISTRANT_KEYS)) {
      const value = submitted[appKey];

      if (value != null) {
        upstream[upstreamKey] = value;
      }
    }

    return upstream;
  }

  /**
   * Inverse of {@link toUpstreamRegistrantBody}, for the body ITX returns from a registrant write.
   *
   * The POST and PUT both respond with `ITXZoomMeetingRegistrant`, which spells the three request
   * fields the same way the request body does — `org`, `profile_picture`, `occurrence` — and spells the
   * modification timestamp `modified_at` rather than `updated_at`. Both write methods used to declare
   * the response as `MeetingRegistrant` and hand it straight back, so the object the registrant modal
   * renders after a successful save had `org_name` and `avatar_url` undefined no matter what was
   * stored. Renaming on the way out is what makes those four fields true.
   *
   * The declared type is still wider than the response: `ITXZoomMeetingRegistrant` carries no
   * `meeting_id`, `org_is_member`, `org_is_project_member`, `invite_accepted` or `linkedin_profile`,
   * all of which `MeetingRegistrant` declares as required. They're absent under any spelling, so
   * there's nothing to rename — the `as` cast is what covers the gap, and a consumer that needs them
   * has to read the registrant back rather than trust a write response. The read paths need no mapper
   * at all, because they come from the v1 query-service index, which already uses the app's spelling.
   *
   * Absent stays absent rather than becoming `null` — the app's spelling is only introduced for a
   * value upstream actually returned, so a missing field reads as "the write response didn't say"
   * instead of "upstream stored nothing".
   *
   * A body-less 2xx maps to no fields rather than throwing. `ApiClientService` turns an empty
   * response body into `null` (`data = text ? JSON.parse(text) : null`), and destructuring that
   * would throw *after* the write had already succeeded — turning a successful registrant edit into
   * a failed batch item under `processRegistrantOperations`' `Promise.allSettled`. The response
   * documented above is a populated body, so this is defence rather than an expectation; callers
   * that need a value here already have to treat every field as "the write response didn't say".
   */
  private fromUpstreamRegistrant(upstream: Record<string, unknown> | null | undefined): MeetingRegistrant {
    const { org, profile_picture, occurrence, modified_at, ...rest } = upstream ?? {};

    return {
      ...rest,
      ...(org === undefined ? {} : { org_name: org }),
      ...(profile_picture === undefined ? {} : { avatar_url: profile_picture }),
      ...(occurrence === undefined ? {} : { occurrence_id: occurrence }),
      ...(modified_at === undefined ? {} : { updated_at: modified_at }),
    } as MeetingRegistrant;
  }

  /**
   * Fallback self-registration result for a create that upstream acknowledged with no usable body.
   *
   * A `Partial`, and deliberately not `registrantFromSubmittedPayload`. That one fills in every
   * required field of `MeetingRegistrant` so the M2M caller gets the whole type it is promised, and
   * on that path the placeholders never leave the server unfiltered. Here they would: the reply this
   * feeds is `PUBLIC_SELF_REGISTRATION_RESPONSE_KEYS`, which carries `host`, `created_at` and
   * `updated_at` straight back to the registrant, so `host: false` and two empty timestamps would be
   * presented as the row upstream stored. `PublicMeetingRegistrationResponse` reserves omission for
   * exactly this — "the write response didn't say" has to stay distinct from "upstream stored
   * nothing" — and only leaving the keys off preserves it.
   *
   * The fields are the ones this route actually put on the wire, under their app spelling, plus the
   * routed `meeting_id`. `email` and `username` are absent for the same reason the payload omits
   * them: the meeting service reads identity from the caller's JWT, so echoing the body's copy back
   * would describe the request rather than the row. `uid` is upstream's to mint, so it is simply
   * missing — `toSelfRegistrationResponse` drops it rather than sending `''` as an identity.
   */
  private static selfRegistrationFromSubmittedPayload(meetingId: string, registrantData: CreateMeetingRegistrantRequest): Partial<MeetingRegistrant> {
    return {
      meeting_id: meetingId,
      first_name: registrantData.first_name,
      last_name: registrantData.last_name,
      ...(registrantData.org_name ? { org_name: registrantData.org_name } : {}),
      ...(registrantData.job_title ? { job_title: registrantData.job_title } : {}),
      ...(registrantData.occurrence_id ? { occurrence_id: registrantData.occurrence_id } : {}),
    };
  }

  /**
   * Fallback registrant for an M2M create that upstream acknowledged with no usable body.
   *
   * Self-registration has its own (`selfRegistrationFromSubmittedPayload`) because it sends a different
   * body and answers a different caller: this one returns a whole `MeetingRegistrant` because
   * `addMeetingRegistrant`'s contract is one, and its result is not narrowed on the way out.
   *
   * The submitted payload is the closest available description of what upstream now stores, on the
   * same reasoning `updateMeetingRegistrant` uses for its fallback. The one thing it cannot supply is
   * `uid` — that's upstream's to mint — so the caller sees a registrant with no UID rather than a
   * `{}` with no fields at all, and the M2M path's success log says which branch it came from.
   * Deliberately not thrown: the write already succeeded, and throwing here would report a created
   * registrant as a failure. Callers that need the UID have to read the registrant back.
   *
   * `uid` is stated as `''` rather than left off: an empty string is falsy, so a caller's
   * `if (registrant.uid)` still routes to the read-back, whereas an absent one would reach a template
   * or a URL segment as the literal `"undefined"`.
   *
   * Every field is named rather than spread from the payload, and nothing is cast. Spreading a
   * `CreateMeetingRegistrantRequest` into a `MeetingRegistrant` needs an `as` to compile, and that cast
   * asserted a dozen required fields — `host`, `type`, the two org-membership flags, both timestamps —
   * that the request shape does not carry and the object therefore did not have. Consumers typing them
   * as present read `undefined`. Writing them out puts honest placeholders on the wire instead, and
   * makes the compiler, not a reviewer, the thing that notices when `MeetingRegistrant` grows a field.
   *
   * The placeholders are what the submission can honestly say and no more. `host` and the renamed
   * optional fields come from the payload because upstream was asked to store exactly those; `type`
   * follows `committee_uid`, which is how upstream derives it too; the read-only membership flags and
   * the timestamps are upstream's alone to compute, so they take the type's own empty value.
   * `invite_accepted` and `attended` are `null` for the same reason and because `null` is what they
   * genuinely mean here — nobody has answered the invitation this request is creating, and the
   * meeting it is for has not happened. None of them is a reading of what upstream stored — `uid: ''` is the signal that this whole object is a
   * description of the request, not of the row.
   *
   * `uid` is not taken from the payload at all. `registrantData` comes from `req.body`, so a client
   * that names a `uid` of its own would otherwise have it echoed back as the created registrant's
   * identity — a UID upstream never minted, presented as though it had. Same rule as
   * `updateMeetingRegistrant`'s fallback, where the routed `uid` and `meeting_id` win over the body.
   */
  private static registrantFromSubmittedPayload(registrantData: CreateMeetingRegistrantRequest): MeetingRegistrant {
    return {
      uid: '',
      meeting_id: registrantData.meeting_id,
      email: registrantData.email,
      first_name: registrantData.first_name,
      last_name: registrantData.last_name,
      host: registrantData.host ?? false,
      job_title: registrantData.job_title ?? null,
      org_name: registrantData.org_name ?? null,
      occurrence_id: registrantData.occurrence_id ?? null,
      avatar_url: registrantData.avatar_url ?? null,
      username: registrantData.username ?? null,
      linkedin_profile: null,
      org_is_member: false,
      org_is_project_member: false,
      invite_accepted: null,
      attended: null,
      created_at: '',
      updated_at: '',
      type: registrantData.committee_uid ? 'committee' : 'direct',
      ...(registrantData.committee_uid === undefined ? {} : { committee_uid: registrantData.committee_uid }),
      ...(registrantData.attendance === undefined ? {} : { attendance: registrantData.attendance }),
    };
  }

  /** A caller-supplied `If-Match`, trimmed; a weak `W/"…"` value is Express's body hash, not a revision, so it is dropped. */
  private callerEtag(value: string | undefined): string | undefined {
    const etag = value?.trim();
    return etag && !etag.startsWith('W/') ? etag : undefined;
  }

  /**
   * Reads the ETag off an upstream response's headers.
   * @description The value is the record's revision, passed on exactly as upstream sent it: `0` is a
   * real revision (a record nobody has written since revisions began), and a participant's is
   * opaque (`i7.a3`), so it is only ever compared against `undefined` and never parsed. Upstream
   * sends none until its ITX revision change is deployed, which is how callers know to leave the
   * write unconditional.
   */
  private readEtag(headers: Record<string, string> | undefined): string | undefined {
    const etag = headers?.[HTTP_HEADERS.ETAG.toLowerCase()] ?? headers?.[HTTP_HEADERS.ETAG];
    return etag === undefined || etag === '' ? undefined : etag;
  }

  /**
   * Builds the `If-Match` header for an update of an ITX-proxied record.
   * @description A caller-held ETag (what the user's edit form was built from) is forwarded as-is,
   * which is the only value that detects a change made after the user opened the form. Without one,
   * the record is read just before the write and that ETag is used, so the write still cannot
   * clobber a change made between this read and the PUT. If upstream returns no ETag the write goes
   * out unconditional, exactly as before. A stale value comes back as `412`, which is never retried
   * here: the next read has to see what changed.
   */
  private async ifMatchFor(req: Request, recordPath: string, callerEtag?: string): Promise<Record<string, string> | undefined> {
    const etag =
      this.callerEtag(callerEtag) ||
      this.readEtag((await this.microserviceProxy.proxyRequestWithResponse<unknown>(req, 'LFX_V2_SERVICE', recordPath, 'GET')).headers);
    return etag === undefined ? undefined : { [HTTP_HEADERS.IF_MATCH]: etag };
  }

  /**
   * Reads the meeting's `response_resets` (schedule changes that invalidate earlier RSVPs). A failed
   * lookup yields none, so answers stay visible rather than disappearing on a transient error. A `strict` caller
   * (one that must not act on a stale roster, such as recipient selection) gets the error instead.
   */
  private async getMeetingResponseResets(req: Request, meetingUid: string, strict: boolean = false): Promise<MeetingResponseResets> {
    try {
      const meeting = await this.getMeetingById(req, meetingUid, 'v1_meeting', { access: false });
      return { resets: meeting.response_resets ?? [], oneOffOccurrenceId: meeting.recurrence ? undefined : resolveRsvpFreshnessOccurrenceId(meeting) };
    } catch (error) {
      if (strict) throw error;
      logger.warning(req, 'get_meeting_response_resets', 'Failed to read response resets, treating RSVPs as current', {
        meeting_id: meetingUid,
        err: error,
      });
      return NO_RESPONSE_RESETS;
    }
  }
}
