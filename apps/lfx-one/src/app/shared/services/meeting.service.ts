// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal, Signal, WritableSignal } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import {
  HTTP_HEADERS,
  LINKEDIN_PROFILE_PATTERN,
  MEETING_DETAIL_CACHE_TTL_MS,
  MEETING_PASSWORD_HEADER,
  MEETING_REGISTRANT_CLIENT_CHUNK_SIZE,
  MEETING_REMOVAL_SOURCE_HEADER,
  MEETINGS_HOME_PROJECT_MAX_UPCOMING_PAGES,
  MEETINGS_HOME_PROJECT_PAST_PAGE_SIZE,
  MEETINGS_INCLUDE_VIEWER_RSVP,
  PAST_MEETING_RECORDING_CACHE_TTL_MS,
  PAST_MEETING_SORT,
  QUERY_SERVICE_MAX_PAGE_SIZE,
  RECENTLY_CREATED_MEETING_WINDOW_MS,
  RESTORED_RECORDING_LINK_RETRIES,
  RESTORED_RECORDING_LINK_RETRY_MS,
  USER_MEETINGS_INCLUDE_ATTENDANCE,
  USER_PAST_MEETINGS_INCLUDE_ARTIFACTS,
} from '@lfx-one/shared/constants';
import {
  AttachmentDownloadUrlResponse,
  AttachmentScopeOverrides,
  BatchRegistrantOperationResponse,
  CancelMeetingOccurrenceRequest,
  CreateMeetingAttachmentRequest,
  CreateMeetingRegistrantRequest,
  CreateMeetingRequest,
  CreateMeetingRsvpRequest,
  GenerateAgendaRequest,
  GenerateAgendaResponse,
  ITXCreatePastMeetingParticipantRequest,
  ITXPastMeetingParticipantResult,
  ITXUpdatePastMeetingParticipantRequest,
  MailingListMeetingMaterials,
  Meeting,
  MeetingAttachment,
  MeetingAttachmentChangeInput,
  MeetingAttachmentChangesByMeeting,
  MeetingExportFile,
  MeetingExportKind,
  MeetingExportServerFormat,
  MeetingJoinURL,
  MeetingProjectQueryOptions,
  MeetingsHomePastPage,
  MeetingRollupFilterOptions,
  MeetingRollupProjectsPreference,
  MeetingRollupProjectsPreferenceRequest,
  MeetingRegistrant,
  MeetingRegistrationRemovalResult,
  MeetingRegistrantWithState,
  MeetingRemovalSource,
  MeetingRsvp,
  MeetingRsvpSummariesResponse,
  PaginatedResponse,
  PastMeeting,
  PastMeetingArtifactDeleteRequest,
  PastMeetingArtifactRestoreRequest,
  PastMeetingAttachment,
  PastMeetingParticipant,
  PastMeetingRecording,
  PastMeetingSort,
  PastMeetingTranscript,
  PastMeetingTranscriptContent,
  PastMeetingSummary,
  PresignAttachmentRequest,
  PresignAttachmentResponse,
  PublicMeetingOccurrencesResponse,
  PublicMeetingInclude,
  PublicPastMeetingInclude,
  PublicMeetingResponse,
  PublicMeetingRegistrationResponse,
  PublicPastMeetingResponse,
  PublicProjectMeetingsResponse,
  QueryServiceCountResponse,
  ReconcilePastMeetingParticipantsResponse,
  ResendMeetingInvitesRequest,
  ResendMeetingInvitesResponse,
  SendMeetingMessageRequest,
  SendMeetingMessageResponse,
  UpdateMeetingAttachmentRequest,
  UpdateMeetingOccurrenceRequest,
  UpdateMeetingRegistrantRequest,
  UpdateMeetingRequest,
  UpdatePastMeetingSummaryRequest,
} from '@lfx-one/shared/interfaces';
import {
  getLargestSessionShareUrl,
  isBatchRegistrantOperationResponse,
  mergeBatchRegistrantResponses,
  parseContentDispositionFilename,
} from '@lfx-one/shared/utils';
import {
  catchError,
  concatMap,
  defer,
  EMPTY,
  expand,
  from,
  identity,
  map,
  Observable,
  of,
  reduce,
  retry,
  shareReplay,
  take,
  tap,
  throwError,
  timer,
  toArray,
} from 'rxjs';

import { extractErrorMessage, retryPropagationLag } from '@shared/utils/http-error.utils';
import { PastMeetingTranscriptStateService } from './past-meeting-transcript-state.service';
import { UploadQueueService } from './upload-queue.service';

/** A restored recording's lookup that still has no link, because the search index serves the old deleted record. */
class RestoredRecordingLinkPending extends Error {
  public constructor(public readonly recording: PastMeetingRecording) {
    super('The restored recording has no link yet');
  }
}

@Injectable({
  providedIn: 'root',
})
export class MeetingService {
  public meeting: WritableSignal<Meeting | null> = signal(null);
  private readonly removedRegistrationIds: WritableSignal<ReadonlySet<string>> = signal(new Set<string>());
  /**
   * Meetings the viewer has removed themselves from in this session.
   * @description Lives here rather than on the card or page so it outlasts both: the list refetch that follows a
   * removal destroys the cards, and a page that stays mounted across meeting ids would otherwise carry one
   * meeting's removal over to the next. It bridges the query-service indexing lag, during which a refetch can
   * still report `invited: true`.
   */
  public readonly removedRegistrationMeetingIds: Signal<ReadonlySet<string>> = this.removedRegistrationIds.asReadonly();
  /** Registrant uids removed with each entry of {@link removedRegistrationMeetingIds}, to tell a re-invite from index lag. */
  private readonly removedSelfRegistrantUids = new Map<string, ReadonlySet<string>>();
  private readonly changedPastMeetingIdsState: WritableSignal<ReadonlySet<string>> = signal(new Set<string>());
  /**
   * Past meetings whose participants changed in this session, such as by a reconcile (#6979).
   * @description The past feed's attendance counts are cached on the server for a minute and the index lags, so a list row
   * reopened on one of these meetings may carry the counts from before the change; its drawer counts again instead.
   */
  public readonly changedPastMeetingIds: Signal<ReadonlySet<string>> = this.changedPastMeetingIdsState.asReadonly();

  private readonly attachmentScopeOverridesState: WritableSignal<AttachmentScopeOverrides> = signal(new Map<string, string>());
  /**
   * Attachment scope changes saved in this session that a read may not show yet, keyed by attachment uid.
   * @description Lives here so every card, page and drawer showing the meeting's materials sees a change the moment it
   * is saved, rather than after the next refetch: reads come from the query service, which indexes asynchronously and
   * can still return the old scope. An entry holds the last scope saved for that attachment and stays for the session: each
   * card keeps its own fetched list and only the one that saved refetches, so dropping an entry when one read agreed with it
   * would send the other cards back to their stale snapshot. A later change to the same attachment replaces the entry. The
   * cost is that a change made by someone else mid-session stays hidden on that attachment until the page reloads.
   */
  public readonly attachmentScopeOverrides: Signal<AttachmentScopeOverrides> = this.attachmentScopeOverridesState.asReadonly();

  private readonly attachmentChangesState: WritableSignal<MeetingAttachmentChangesByMeeting> = signal(new Map());
  /**
   * Attachments added to and removed from live meetings in this session that a read may not show yet, keyed by meeting id.
   * @description Lives here for the same reason as {@link attachmentScopeOverrides}: every card and page showing the
   * meeting's materials sees a save the moment it lands, rather than after a refetch the query service may not have caught
   * up with. Entries stay for the session, because each card keeps its own fetched list and dropping an entry once one read
   * agreed with it would send the other cards back to their stale snapshot. The cost is that an attachment someone else
   * removes mid-session stays listed here until the page reloads.
   */
  public readonly attachmentChanges: Signal<MeetingAttachmentChangesByMeeting> = this.attachmentChangesState.asReadonly();

  private readonly http = inject(HttpClient);
  private readonly transcriptState = inject(PastMeetingTranscriptStateService);
  private readonly uploadQueue = inject(UploadQueueService);
  /** Recordings restored in this session whose link the search index may not return yet; their lookup waits for it. */
  private readonly restoredRecordingUids = new Set<string>();
  // Restored recordings whose link is still missing. Unlike `restoredRecordingUids` it outlives the retries, so a page reopened while the index still lags keeps explaining the wait.
  private readonly recordingLinkMissingUids = new Set<string>();
  private readonly pastMeetingRecordingCache = new Map<string, { observable: Observable<PastMeetingRecording>; cachedAt: number }>();
  private readonly meetingDetailCache = new Map<string, { observable: Observable<Meeting>; cachedAt: number }>();
  /**
   * The ETag (the meeting's revision) of the last detail fetch per meeting id. The PUT answers with
   * no new ETag, so it is dropped after a successful update, delete or cancel: the next edit has to read
   * the meeting again first. A failed update keeps it, so a retry of the same stale draft is refused
   * with another 412 instead of going out unconditional; only a fresh fetch replaces it. An id with no entry sends no `If-Match`, and the server then
   * guards the write with a read of its own, so the write is never left worse off than before.
   */
  private readonly meetingEtags = new Map<string, string>();
  /**
   * Meeting ids this client created within `RECENTLY_CREATED_MEETING_WINDOW_MS`, keyed to the
   * create timestamp — see `getMeetingDetail` for why only these ids get `retryPropagationLag`.
   */
  private readonly recentlyCreatedMeetingIds = new Map<string, number>();

  public getMeetings(params?: HttpParams): Observable<PaginatedResponse<Meeting>> {
    return this.http.get<PaginatedResponse<Meeting>>('/api/meetings', { params }).pipe(
      catchError((error) => {
        console.error('Failed to load meetings:', error);
        return of({ data: [] as Meeting[], page_token: undefined });
      })
    );
  }

  public getPastMeetings(params?: HttpParams): Observable<PaginatedResponse<PastMeeting>> {
    return this.http.get<PaginatedResponse<PastMeeting>>('/api/past-meetings', { params }).pipe(
      catchError((error) => {
        console.error('Failed to load past meetings:', error);
        return of({ data: [] as PastMeeting[], page_token: undefined });
      })
    );
  }

  public getMeetingsByProject(uid: string, orderBy?: string): Observable<Meeting[]> {
    let params = new HttpParams().set('tags', `project_uid:${uid}`);

    if (orderBy) {
      params = params.set('order', orderBy);
    }

    return this.getMeetings(params).pipe(map((response) => response.data));
  }

  /** Fetches upcoming meetings scoped to a committee via `tags=committee_uid:{id}` query parameter. */
  public getMeetingsByCommittee(committeeId: string, orderBy?: string): Observable<Meeting[]> {
    let params = new HttpParams().set('tags', `committee_uid:${committeeId}`);

    if (orderBy) {
      params = params.set('order', orderBy);
    }

    return this.getMeetings(params).pipe(map((response) => response.data));
  }

  /** Fetches count of meetings scoped to a committee that haven't started yet. */
  public getMeetingsCountByCommittee(committeeId: string): Observable<number> {
    return this.getCountByTag('/api/meetings/count', `committee_uid:${committeeId}`, this.upcomingDateFilterParams());
  }

  /** Fetches upcoming meetings scoped to a committee. */
  public getUpcomingMeetingsByCommittee(committeeId: string): Observable<Meeting[]> {
    const params = new HttpParams().set('tags', `committee_uid:${committeeId}`).set('skip_registrants', 'true');
    return this.getMeetings(params).pipe(map((response) => response.data));
  }

  /**
   * Fetches past meetings scoped to a committee via `tags=committee_uid:{id}` query parameter.
   * Uses `sort` with underscore-separated values (e.g. `updated_desc`) — the only sort param
   * query-service's `/query/resources` actually reads (see lfx-v2-query-service's `Sortable` design
   * type), regardless of `type` (`v1_meeting` or `v1_past_meeting`). `/api/meetings` and `/api/past-meetings`
   * both proxy to this same endpoint via the server's `MeetingService.getMeetings()`, just with a different
   * `type`. The dot-notation `order` param used elsewhere in this service (e.g. `getMeetingsByProject`) is
   * not a param query-service recognizes at all and is silently ignored upstream (linuxfoundation/lfx-self-serve#6770).
   */
  public getPastMeetingsByCommittee(committeeId: string, sort?: PastMeetingSort, options: { includeArtifacts?: boolean } = {}): Observable<PastMeeting[]> {
    let params = new HttpParams().set('tags', `committee_uid:${committeeId}`);

    if (sort) {
      params = params.set('sort', sort);
    }
    if (options.includeArtifacts) params = params.set('include', USER_PAST_MEETINGS_INCLUDE_ARTIFACTS);

    return this.getPastMeetings(params).pipe(map((response) => response.data));
  }

  /** Fetches count of meetings scoped to a project (and, with `includeSubProjects`, its sub-projects) that haven't started yet. */
  public getMeetingsCountByProject(uid: string, options: MeetingProjectQueryOptions = {}): Observable<number> {
    return this.getCount('/api/meetings/count', this.projectScopeParams(uid, options), this.upcomingDateFilterParams());
  }

  public getPastMeetingsCountByProject(uid: string, options: MeetingProjectQueryOptions = {}): Observable<number> {
    return this.getCount('/api/past-meetings/count', this.projectScopeParams(uid, options));
  }

  /**
   * Options for the roll-up filters of a foundation or parent project's meetings list: the projects in
   * its tree and their groups. An error yields no options, so the list still loads without the filters.
   */
  public getRollupFilterOptions(rootUid: string): Observable<MeetingRollupFilterOptions> {
    const params = new HttpParams().set('root_project_uid', rootUid);
    return this.http.get<MeetingRollupFilterOptions>('/api/meetings/rollup-filters', { params }).pipe(
      catchError((error) => {
        console.error('Failed to load meeting roll-up filter options:', error);
        return of({ projects: [], groups: [], complete: false });
      })
    );
  }

  /**
   * The signed-in user's saved project selection for a roll-up root: `null` when nothing is saved (or it
   * cannot be read), an empty list for a saved choice of all projects.
   */
  public getRollupProjectsPreference(rootUid: string): Observable<string[] | null> {
    const params = new HttpParams().set('root_project_uid', rootUid);
    return this.http.get<MeetingRollupProjectsPreference>('/api/meetings/rollup-projects', { params }).pipe(
      map((response) => response.project_uids),
      catchError((error) => {
        console.error('Failed to load the saved meeting project selection:', error);
        return of(null);
      })
    );
  }

  /**
   * Saves the signed-in user's project selection for a roll-up root (empty = all projects). Emits whether
   * it was saved; a failure is logged and reported as `false` rather than thrown, so a save queue keeps going.
   */
  public saveRollupProjectsPreference(rootUid: string, projectUids: string[]): Observable<boolean> {
    const body: MeetingRollupProjectsPreferenceRequest = { root_project_uid: rootUid, project_uids: projectUids };
    return this.http.put<MeetingRollupProjectsPreference>('/api/meetings/rollup-projects', body).pipe(
      map(() => true),
      catchError((error) => {
        console.error('Failed to save the meeting project selection:', error);
        return of(false);
      })
    );
  }

  public getRecentMeetingsByProject(uid: string): Observable<Meeting[]> {
    return this.getMeetingsByProject(uid, 'updated_at.desc');
  }

  public getUpcomingMeetingsByProject(uid: string): Observable<Meeting[]> {
    const params = new HttpParams().set('tags', `project_uid:${uid}`);

    // TODO: Add filter for upcoming meetings

    // Log and rethrow so MyMeetingsComponent can show its error + Retry state (#4964).
    return this.http.get<PaginatedResponse<Meeting>>('/api/meetings', { params }).pipe(
      map((response) => response.data),
      catchError((error) => {
        console.error('Failed to load project meetings:', error);
        return throwError(() => error);
      })
    );
  }

  public getPastMeetingsByProject(uid: string, options: { includeArtifacts?: boolean } = {}): Observable<PastMeeting[]> {
    let params = new HttpParams().set('tags', `project_uid:${uid}`).set('sort', PAST_MEETING_SORT.NAME_DESC);
    if (options.includeArtifacts) params = params.set('include', USER_PAST_MEETINGS_INCLUDE_ARTIFACTS);

    // Log and rethrow so MyMeetingsComponent can show its error + Retry state (#4964).
    return this.http.get<PaginatedResponse<PastMeeting>>('/api/past-meetings', { params }).pipe(
      map((response) => response.data),
      catchError((error) => {
        console.error('Failed to load past project meetings:', error);
        return throwError(() => error);
      })
    );
  }

  /**
   * Every meeting of a project for its meetings home, with the viewer's RSVP. It reads up to
   * {@link MEETINGS_HOME_PROJECT_MAX_UPCOMING_PAGES} max-size pages; errors propagate so the page shows its error state.
   * Organizer counts come from {@link getMeetingRsvpSummaries} for the rows on screen.
   */
  public getProjectMeetingsForHome(projectUid: string, options: MeetingProjectQueryOptions = {}): Observable<Meeting[]> {
    const fetchPage = (pageToken?: string): Observable<PaginatedResponse<Meeting>> => {
      let params = this.projectScopeParams(projectUid, { ...options, pageSize: QUERY_SERVICE_MAX_PAGE_SIZE }).set('include', MEETINGS_INCLUDE_VIEWER_RSVP);
      if (pageToken) params = params.set('page_token', pageToken);
      return this.http.get<PaginatedResponse<Meeting>>('/api/meetings', { params });
    };
    return fetchPage().pipe(
      expand((response) => (response.page_token ? fetchPage(response.page_token) : EMPTY)),
      take(MEETINGS_HOME_PROJECT_MAX_UPCOMING_PAGES),
      reduce((meetings: Meeting[], response) => [...meetings, ...response.data], []),
      catchError((error) => {
        console.error('Failed to load project meetings for the meetings home:', error);
        return throwError(() => error);
      })
    );
  }

  /** Guest response counts of the listed meetings the viewer organizes, keyed by meeting id; errors propagate. */
  public getMeetingRsvpSummaries(meetingIds: string[]): Observable<MeetingRsvpSummariesResponse['data']> {
    const params = new HttpParams().set('meeting_ids', meetingIds.join(','));
    return this.http.get<MeetingRsvpSummariesResponse>('/api/meetings/rsvp-summaries', { params }).pipe(map((response) => response.data));
  }

  /**
   * One page of a project's past meetings for its meetings home, most recent first, with artifacts, organizer
   * attendance and the viewer's own attendance. Rows take `meeting_and_occurrence_id` as their id, as the user feed's do.
   * `filters` are query-service clauses such as `meeting_type:Board`.
   */
  public getProjectPastMeetingsForHome(
    projectUid: string,
    search: string,
    pageToken?: string,
    pageSize: number = MEETINGS_HOME_PROJECT_PAST_PAGE_SIZE,
    options: MeetingProjectQueryOptions = {},
    filters: string[] = []
  ): Observable<MeetingsHomePastPage> {
    let params = this.projectScopeParams(projectUid, { ...options, pageSize })
      .set('sort', PAST_MEETING_SORT.NAME_DESC)
      .set('include', `${USER_PAST_MEETINGS_INCLUDE_ARTIFACTS},${USER_MEETINGS_INCLUDE_ATTENDANCE}`)
      .set('include_viewer_attendance', 'true');
    if (search) params = params.set('name', search);
    if (pageToken) params = params.set('page_token', pageToken);
    for (const filter of filters) params = params.append('filters', filter);
    return this.http.get<PaginatedResponse<PastMeeting>>('/api/past-meetings', { params }).pipe(
      map((response) => ({
        meetings: response.data.flatMap((meeting) => (meeting.meeting_and_occurrence_id ? [{ ...meeting, id: meeting.meeting_and_occurrence_id }] : [])),
        pageToken: response.page_token,
      })),
      catchError((error) => {
        console.error('Failed to load past project meetings for the meetings home:', error);
        return throwError(() => error);
      })
    );
  }

  public getMeetingsByProjectPaginated(
    uid: string,
    orderBy?: string,
    pageToken?: string,
    searchName?: string,
    filters?: string[],
    options: MeetingProjectQueryOptions = {}
  ): Observable<PaginatedResponse<Meeting>> {
    let params = this.projectScopeParams(uid, options);
    if (orderBy) {
      params = params.set('sort', orderBy);
    }
    if (pageToken) {
      params = params.set('page_token', pageToken);
    }
    if (searchName) {
      params = params.set('name', searchName);
    }
    if (filters?.length) {
      for (const filter of filters) {
        params = params.append('filters', filter);
      }
    }
    return this.getMeetings(params);
  }

  public getPastMeetingsByProjectPaginated(
    uid: string,
    pageToken?: string,
    searchName?: string,
    filters?: string[],
    includeViewerAttendance = false,
    options: MeetingProjectQueryOptions = {}
  ): Observable<PaginatedResponse<PastMeeting>> {
    let params = this.projectScopeParams(uid, options).set('sort', PAST_MEETING_SORT.NAME_DESC);
    // Opt-in: the server scans the viewer's attendance history per request, so only the visible list asks for it.
    if (includeViewerAttendance) {
      params = params.set('include_viewer_attendance', 'true');
    }
    if (pageToken) {
      params = params.set('page_token', pageToken);
    }
    if (searchName) {
      params = params.set('name', searchName);
    }
    if (filters?.length) {
      for (const filter of filters) {
        params = params.append('filters', filter);
      }
    }
    return this.getPastMeetings(params);
  }

  public getMeeting(id: string): Observable<Meeting> {
    return this.getMeetingDetail(id).pipe(tap((meeting) => this.meeting.set(meeting)));
  }

  /**
   * Meeting-detail fetch with a short-TTL shared cache: the writerGuard slug
   * resolution and the composer's edit-mode hydration (MeetingComposerFormService.loadMeeting,
   * through getMeeting) both need the same payload
   * within one navigation — sharing the request avoids a duplicate fetch on every edit-page
   * load. Probe-friendly: no `meeting` signal side-effect. Entries evict on error and on
   * write (updateMeeting/deleteMeeting). Pass `skipCache` to force a fresh fetch when a caller
   * needs enrichment that a cached payload may predate. `skipCache` replaces the cache entry with
   * the new `request$` rather than invalidating — callers already subscribed to the prior
   * `shareReplay(1)` observable continue to completion with the old payload, so racing
   * `skipCache` callers can still observe a stale result.
   *
   * `retryPropagationLag` sits closest to the source, ahead of the cache-eviction `tap` and the
   * logging `catchError`, so a transient 403/404 right after a create (#501) is retried silently
   * and only a terminal failure reaches those. Both the writerGuard's `meetings` probe and this
   * page's edit-mode load go through this one method, so retrying here fixes the race for both.
   *
   * The retry only applies when `id` is in `recentlyCreatedMeetingIds` within
   * `RECENTLY_CREATED_MEETING_WINDOW_MS` of `createMeeting` succeeding for it — every other read
   * (an unrelated meeting, or this same id once the window has passed) fails on the first 403/404
   * exactly as before, so a genuine permission loss or deleted meeting still surfaces immediately.
   */
  public getMeetingDetail(id: string, options?: { skipCache?: boolean }): Observable<Meeting> {
    const cached = this.meetingDetailCache.get(id);
    if (!options?.skipCache && cached && Date.now() - cached.cachedAt < MEETING_DETAIL_CACHE_TTL_MS) {
      return cached.observable;
    }
    if (cached) {
      this.meetingDetailCache.delete(id);
    }
    const createdAt = this.recentlyCreatedMeetingIds.get(id);
    const isRecentlyCreated = createdAt !== undefined && Date.now() - createdAt < RECENTLY_CREATED_MEETING_WINDOW_MS;
    const request$ = this.http.get<Meeting>(`/api/meetings/${encodeURIComponent(id)}`, { observe: 'response' }).pipe(
      tap((response) => {
        const etag = this.strongEtag(response.headers.get(HTTP_HEADERS.ETAG));
        if (etag === null) {
          this.meetingEtags.delete(id);
        } else {
          this.meetingEtags.set(id, etag);
        }
      }),
      map((response) => response.body as Meeting),
      isRecentlyCreated ? retryPropagationLag() : identity,
      tap({ error: () => this.evictMeetingDetail(id) }),
      catchError((error) => {
        console.error(`Failed to load meeting ${id}:`, error);
        return throwError(() => error);
      }),
      shareReplay(1)
    );
    this.pruneExpiredMeetingDetailCache();
    this.meetingDetailCache.set(id, { observable: request$, cachedAt: Date.now() });
    return request$;
  }

  /**
   * The password gates private/restricted meetings server-side; it travels in a request header so
   * it never appears in the request URL (which Datadog RUM records with trackResources).
   * An `include` opts into the join page's or the drawer's extra fields (#6978).
   * An `occurrenceId` makes the invited total that date's; without one it covers the whole series (#7450).
   */
  public getPublicMeeting(
    id: string,
    password: string | null,
    include: PublicMeetingInclude | null = null,
    occurrenceId: string | null = null
  ): Observable<PublicMeetingResponse> {
    const headers = password ? new HttpHeaders({ [MEETING_PASSWORD_HEADER]: password }) : undefined;
    const query = { ...(include && { include }), ...(occurrenceId && { occurrence_id: occurrenceId }) };
    const params = Object.keys(query).length ? query : undefined;

    return this.http.get<PublicMeetingResponse>(`/public/api/meetings/${id}`, { headers, params }).pipe(
      catchError((error) => {
        console.error(`Failed to load public meeting ${id}:`, error);
        return throwError(() => error);
      })
    );
  }

  /**
   * Fetches the series timeline (past + future occurrences) for occurrence navigation.
   * The password gates private/restricted series server-side; it travels in a request
   * header so it never appears in the GET URL. Degrades to empty on failure.
   */
  public getPublicMeetingOccurrences(id: string, password?: string | null): Observable<PublicMeetingOccurrencesResponse> {
    const headers = password ? new HttpHeaders({ [MEETING_PASSWORD_HEADER]: password }) : undefined;

    return this.http
      .get<PublicMeetingOccurrencesResponse>(`/public/api/meetings/${id}/occurrences`, { headers })
      .pipe(catchError(() => of({ past: [], future: [] } as PublicMeetingOccurrencesResponse)));
  }

  /** Public project calendar page — meetings for a project (by UID or slug), optionally scoped to a single committee. */
  public getPublicProjectMeetings(identifier: string, committeeUid?: string): Observable<PublicProjectMeetingsResponse> {
    let params = new HttpParams();
    if (committeeUid) {
      params = params.set('committee', committeeUid);
    }

    return this.http.get<PublicProjectMeetingsResponse>(`/public/api/projects/${encodeURIComponent(identifier)}/meetings`, { params }).pipe(
      catchError((error) => {
        console.error(`Failed to load public meetings for project ${identifier}:`, error);
        return throwError(() => error);
      })
    );
  }

  public getPublicMeetingJoinUrl(
    id: string,
    password: string | null,
    body?: { email?: string; name?: string; organization?: string }
  ): Observable<MeetingJoinURL> {
    // Header, not query string — see getPublicMeeting.
    const headers = password ? new HttpHeaders({ [MEETING_PASSWORD_HEADER]: password }) : undefined;

    return this.http.post<MeetingJoinURL>(`/public/api/meetings/${id}/join-url`, body, { headers }).pipe(
      catchError((error) => {
        console.error(`Failed to load public meeting join url ${id}:`, error);
        return throwError(() => error);
      })
    );
  }

  public createMeeting(meeting: CreateMeetingRequest): Observable<Meeting> {
    return this.http.post<Meeting>('/api/meetings', meeting).pipe(
      take(1),
      tap((created) => {
        this.pruneExpiredRecentlyCreatedMeetingIds();
        this.recentlyCreatedMeetingIds.set(created.id, Date.now());
      }),
      catchError((error) => {
        console.error('Failed to create meeting:', error);
        return throwError(() => error);
      })
    );
  }

  public updateMeeting(id: string, meeting: UpdateMeetingRequest): Observable<void> {
    return this.http.put<void>(`/api/meetings/${encodeURIComponent(id)}`, meeting, { headers: this.ifMatchHeaders(id) }).pipe(
      take(1),
      // Evict on error too, not just on success: a rejected write (e.g. the 409 LFXV2-3393's
      // conflict banner reacts to) means the cached payload may already be stale regardless of why
      // the write failed. Without this, reopening the composer within the cache's TTL right after a
      // failed save -- exactly what Reload does -- served the pre-conflict payload straight back.
      tap({ next: () => this.evictMeetingDetail(id), error: () => this.meetingDetailCache.delete(id) }),
      catchError((error) => {
        console.error(`Failed to update meeting ${id}:`, error);
        return throwError(() => error);
      })
    );
  }

  public deleteMeeting(id: string, deleteType?: 'single' | 'series' | 'future', note?: string): Observable<void> {
    let params = new HttpParams();
    if (deleteType) {
      params = params.set('deleteType', deleteType);
    }
    const body: CancelMeetingOccurrenceRequest | undefined = note ? { note } : undefined;
    return this.http.delete<void>(`/api/meetings/${encodeURIComponent(id)}`, { params, body }).pipe(
      take(1),
      tap(() => this.evictMeetingDetail(id)),
      catchError((error) => {
        console.error(`Failed to delete meeting ${id}:`, error);
        return throwError(() => error);
      })
    );
  }

  public cancelOccurrence(meetingId: string, occurrenceId: string, note?: string): Observable<void> {
    const body: CancelMeetingOccurrenceRequest | undefined = note ? { note } : undefined;
    return this.http.delete<void>(`/api/meetings/${meetingId}/occurrences/${occurrenceId}`, { body }).pipe(
      take(1),
      tap(() => this.evictMeetingDetail(meetingId))
    );
  }

  /** Cancels an occurrence and every later one; earlier dates stay on guests' calendars. Carries no reason. */
  public cancelFollowingOccurrences(meetingId: string, occurrenceId: string): Observable<void> {
    return this.http.delete<void>(`/api/meetings/${encodeURIComponent(meetingId)}/occurrences/${encodeURIComponent(occurrenceId)}/following`).pipe(
      take(1),
      tap(() => this.evictMeetingDetail(meetingId))
    );
  }

  public updateOccurrence(meetingId: string, occurrenceId: string, payload: UpdateMeetingOccurrenceRequest): Observable<void> {
    // An occurrence has no revision of its own: the meeting's ETag guards it.
    return this.http
      .put<void>(`/api/meetings/${encodeURIComponent(meetingId)}/occurrences/${encodeURIComponent(occurrenceId)}`, payload, {
        headers: this.ifMatchHeaders(meetingId),
      })
      .pipe(
        take(1),
        // See updateMeeting's identical comment: evicts on error too, not just success.
        tap({ next: () => this.evictMeetingDetail(meetingId), error: () => this.meetingDetailCache.delete(meetingId) })
      );
  }

  // ─── Meeting Attachment Methods ───────────────────────────────────────────

  /** Records scope changes that saved, so they show everywhere at once. `occurrence_id` absent means all occurrences. */
  public recordAttachmentScopeChanges(changes: { uid: string; occurrence_id?: string }[]): void {
    if (changes.length === 0) return;
    this.attachmentScopeOverridesState.update((current) => {
      const next = new Map(current);
      changes.forEach((change) => next.set(change.uid, change.occurrence_id ?? ''));
      return next;
    });
  }

  public recordAttachmentChanges(meetingId: string, changes: MeetingAttachmentChangeInput): void {
    const added = changes.added ?? [];
    const deletedUids = changes.deletedUids ?? [];
    if (added.length === 0 && deletedUids.length === 0) return;
    this.attachmentChangesState.update((current) => {
      const existing = current.get(meetingId);
      const deleted = new Set([...(existing?.deletedUids ?? []), ...deletedUids]);
      const next = new Map(current);
      next.set(meetingId, {
        // A deleted attachment must not come back from an earlier addition in the same session.
        added: [...(existing?.added ?? []), ...added].filter((attachment) => !deleted.has(attachment.uid)),
        deletedUids: deleted,
      });
      return next;
    });
  }

  public getMeetingAttachments(meetingId: string): Observable<MeetingAttachment[]> {
    return this.http.get<MeetingAttachment[]>(`/api/meetings/${meetingId}/attachments`).pipe(
      take(1),
      catchError(() => of([]))
    );
  }

  public createMeetingAttachment(meetingId: string, attachmentData: CreateMeetingAttachmentRequest): Observable<MeetingAttachment> {
    return this.http.post<MeetingAttachment>(`/api/meetings/${meetingId}/attachments`, attachmentData).pipe(take(1));
  }

  /** Reads one attachment fresh for an edit, with the ETag (its revision) to send back as `If-Match`; null when upstream sent none. */
  public getMeetingAttachmentForEdit(meetingId: string, attachmentId: string): Observable<{ attachment: MeetingAttachment; etag: string | null }> {
    return this.http
      .get<MeetingAttachment>(`/api/meetings/${encodeURIComponent(meetingId)}/attachments/${encodeURIComponent(attachmentId)}`, { observe: 'response' })
      .pipe(
        take(1),
        map((response) => ({ attachment: response.body as MeetingAttachment, etag: this.strongEtag(response.headers.get(HTTP_HEADERS.ETAG)) }))
      );
  }

  public updateMeetingAttachment(
    meetingId: string,
    attachmentId: string,
    updateData: UpdateMeetingAttachmentRequest,
    ifMatch: string | null = null
  ): Observable<void> {
    const etag = this.strongEtag(ifMatch);
    return this.http
      .put<void>(`/api/meetings/${encodeURIComponent(meetingId)}/attachments/${encodeURIComponent(attachmentId)}`, updateData, {
        headers: etag === null ? undefined : new HttpHeaders({ [HTTP_HEADERS.IF_MATCH]: etag }),
      })
      .pipe(take(1));
  }

  public deleteMeetingAttachment(meetingId: string, attachmentId: string): Observable<void> {
    // Recorded here, not by each caller, so a delete from the drawer or the meeting editor never leaves an earlier addition listed.
    return this.http.delete<void>(`/api/meetings/${meetingId}/attachments/${attachmentId}`).pipe(
      take(1),
      tap(() => this.recordAttachmentChanges(meetingId, { deletedUids: [attachmentId] }))
    );
  }

  public presignMeetingAttachment(meetingId: string, presignData: PresignAttachmentRequest): Observable<PresignAttachmentResponse> {
    return this.http.post<PresignAttachmentResponse>(`/api/meetings/${meetingId}/attachments/presign`, presignData).pipe(take(1));
  }

  public getMeetingAttachmentDownloadUrl(meetingId: string, attachmentId: string): Observable<AttachmentDownloadUrlResponse> {
    return this.http.get<AttachmentDownloadUrlResponse>(`/api/meetings/${meetingId}/attachments/${attachmentId}/download`).pipe(take(1));
  }

  /**
   * Uploads a file to a meeting via the server, which handles presigning and
   * the S3 PUT internally. Avoids browser-side CORS requirements on S3.
   * File metadata is passed as query params; the raw binary is the request body.
   */
  public uploadMeetingFile(meetingId: string, file: File, presignData: PresignAttachmentRequest): Observable<PresignAttachmentResponse> {
    let params = new HttpParams().set('name', presignData.name).set('file_size', presignData.file_size.toString()).set('file_type', presignData.file_type);

    if (presignData.category) {
      params = params.set('category', presignData.category);
    }

    if (presignData.description) {
      params = params.set('description', presignData.description);
    }

    if (presignData.occurrence_id) {
      params = params.set('occurrence_id', presignData.occurrence_id);
    }

    return this.uploadQueue.schedule(file.size, () =>
      this.http
        .post<PresignAttachmentResponse>(`/api/meetings/${meetingId}/attachments/upload`, file, {
          headers: new HttpHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
          params,
        })
        .pipe(take(1))
    );
  }

  // ─── Past Meeting Attachment Methods ─────────────────────────────────────

  public getPastMeetingAttachmentDownloadUrl(pastMeetingId: string, attachmentId: string): Observable<AttachmentDownloadUrlResponse> {
    return this.http
      .get<AttachmentDownloadUrlResponse>(`/api/past-meetings/${encodeURIComponent(pastMeetingId)}/attachments/${encodeURIComponent(attachmentId)}/download`)
      .pipe(take(1));
  }

  public generateAgenda(request: GenerateAgendaRequest): Observable<GenerateAgendaResponse> {
    return this.http.post<GenerateAgendaResponse>('/api/meetings/generate-agenda', request).pipe(
      take(1),
      catchError((error) => {
        console.error('Failed to generate meeting agenda:', error);
        return throwError(() => error);
      })
    );
  }

  /**
   * @param failOnPartial - If true, the request fails instead of returning a truncated roster
   *   when a later page fails server-side. Callers that rely on the complete list for
   *   correctness (e.g. importing every registrant) should set this. A complete roster is a
   *   privileged read, so the server authorizes it on either path — see `committeeUid` below.
   * @param committeeUid - Scopes the request to the committee "import registrants" flow, which
   *   reads a privileged roster: the server verifies the committee belongs to the same project as
   *   the meeting, and that the caller either has writer access on the committee or is a member of
   *   it when the committee is invite_only (mirroring canSendMemberInvites() client-side) — see
   *   meeting.controller.ts. Omitting it is not an error, but it does not skip authorization
   *   either: an unscoped `failOnPartial` is authorized as an organizer read of that meeting's
   *   full roster (`MeetingService.getAuthorizedCompleteRegistrants`), and answers 403 otherwise.
   * @param includeCommittee - Opts into committee enrichment (`committee_name`, `committee_role`,
   *   `committee_category`, `committee_voting_status`, `committee_appointed_by`), and normalizes
   *   `committee_uid` from the upstream v1 SFID to the v2 UID. It costs the BFF a per-committee
   *   fan-out to the committee service, so it stays opt-in for the callers that actually need group
   *   attribution: the composer's Guests list, and the registrants display's group filter.
   * @param allDatesOnly - Without a resolved occurrence, attach only series-wide (`all`) RSVPs
   */
  public getMeetingRegistrants(
    meetingUid: string,
    includeRsvp: boolean = false,
    occurrenceId?: string,
    failOnPartial: boolean = false,
    committeeUid?: string,
    includeCommittee: boolean = false,
    allDatesOnly: boolean = false
  ): Observable<MeetingRegistrant[]> {
    let params = new HttpParams().set('include_rsvp', includeRsvp.toString());
    if (occurrenceId) {
      params = params.set('occurrence_id', occurrenceId);
    }
    if (failOnPartial) {
      params = params.set('fail_on_partial', 'true');
    }
    if (committeeUid) {
      params = params.set('committee_uid', committeeUid);
    }
    if (includeCommittee) {
      params = params.set('include_committee', 'true');
    }
    if (allDatesOnly) {
      params = params.set('rsvp_scope', 'all');
    }
    return this.http.get<MeetingRegistrant[]>(`/api/meetings/${meetingUid}/registrants`, { params });
  }

  // Callers decide how to handle failures — the join page must distinguish a failed refetch from a
  // genuinely empty roster (see reconcileOptimisticPad), so this does not swallow errors to `[]`.
  public getMyMeetingRegistrants(
    meetingUid: string,
    includeRsvp: boolean = false,
    occurrenceId?: string,
    preview: boolean = false,
    allDatesOnly: boolean = false
  ): Observable<MeetingRegistrant[]> {
    let params = new HttpParams().set('include_rsvp', includeRsvp.toString());
    if (occurrenceId) {
      params = params.set('occurrence_id', occurrenceId);
    }
    if (preview) {
      params = params.set('preview', 'true');
    }
    if (allDatesOnly) {
      params = params.set('rsvp_scope', 'all');
    }
    return this.http.get<MeetingRegistrant[]>(`/api/meetings/${meetingUid}/my-meeting-registrants`, { params });
  }

  /** An `include` of `hosts` returns only the host participants, without the counts (#6979). */
  public getPublicPastMeeting(id: string, include: PublicPastMeetingInclude | null = null): Observable<PublicPastMeetingResponse> {
    const params = include ? { include } : undefined;
    return this.http.get<PublicPastMeetingResponse>(`/public/api/meetings/past/${id}`, { params });
  }

  public getPastMeetingById(pastMeetingUid: string): Observable<PastMeeting> {
    return this.http.get<PastMeeting>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}`).pipe(
      catchError((error) => {
        console.error(`Failed to load past meeting ${pastMeetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  /** The past meeting's participants; `pageSize` reads only that many, one page, for an avatar row (#6978). */
  public getPastMeetingParticipants(pastMeetingUid: string, pageSize?: number): Observable<PastMeetingParticipant[]> {
    const params = pageSize === undefined ? undefined : { page_size: pageSize };
    return this.http.get<PastMeetingParticipant[]>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/participants`, { params });
  }

  // Not yet called from any component — scaffolded alongside the reconciliation drawer (GH-1672 item 5) for a future manual-add/remove-participant action.
  public createPastMeetingParticipant(pastMeetingUid: string, payload: ITXCreatePastMeetingParticipantRequest): Observable<ITXPastMeetingParticipantResult> {
    return this.http.post<ITXPastMeetingParticipantResult>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/participants`, payload).pipe(take(1));
  }

  public updatePastMeetingParticipant(
    pastMeetingUid: string,
    participantId: string,
    payload: ITXUpdatePastMeetingParticipantRequest
  ): Observable<ITXPastMeetingParticipantResult> {
    return this.http
      .put<ITXPastMeetingParticipantResult>(
        `/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/participants/${encodeURIComponent(participantId)}`,
        payload
      )
      .pipe(take(1));
  }

  // Not yet called from any component — scaffolded alongside the reconciliation drawer (GH-1672 item 5) for a future manual-add/remove-participant action.
  public deletePastMeetingParticipant(pastMeetingUid: string, participantId: string): Observable<void> {
    return this.http.delete<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/participants/${encodeURIComponent(participantId)}`).pipe(take(1));
  }

  /**
   * Triggers AI-assisted attendance reconciliation (GH-1672 item 4) for a past meeting occurrence.
   * High-confidence deterministic matches are auto-applied server-side; the rest are returned for
   * admin review in the reconciliation drawer.
   */
  public reconcilePastMeetingParticipants(pastMeetingUid: string): Observable<ReconcilePastMeetingParticipantsResponse> {
    return this.http.post<ReconcilePastMeetingParticipantsResponse>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/reconcile`, {}).pipe(take(1));
  }

  public clearPastMeetingRecordingCache(): void {
    this.pastMeetingRecordingCache.clear();
  }

  /**
   * A past meeting's recording.
   * @description A recording restored this session may lack its link while the search index lags. `waitForRestoredLink` asks again until the link
   * returns (about a minute); it is for callers that show the restore, so a caller that loads several artifacts at once leaves it off and is not held up.
   */
  public getPastMeetingRecording(pastMeetingUid: string, options?: { waitForRestoredLink?: boolean }): Observable<PastMeetingRecording> {
    const path = `/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/recording`;
    const lagging = this.restoredRecordingUids.has(pastMeetingUid);
    // Never cache a lookup that does not wait: a waiting caller must not be handed it, nor a plain caller a waiting one.
    if (lagging && !options?.waitForRestoredLink) return this.http.get<PastMeetingRecording>(path);
    this.pruneExpiredPastMeetingRecordingCache();
    const cached = this.pastMeetingRecordingCache.get(pastMeetingUid);
    if (cached && Date.now() - cached.cachedAt < PAST_MEETING_RECORDING_CACHE_TTL_MS) {
      return cached.observable;
    }
    if (cached) {
      this.pastMeetingRecordingCache.delete(pastMeetingUid);
    }
    const request$ = this.http.get<PastMeetingRecording>(path);
    const recording$ = (lagging ? this.waitForRestoredRecordingLink(pastMeetingUid, request$) : request$).pipe(
      tap({ error: () => this.pastMeetingRecordingCache.delete(pastMeetingUid) }),
      shareReplay(1)
    );
    this.pastMeetingRecordingCache.set(pastMeetingUid, { observable: recording$, cachedAt: Date.now() });
    return recording$;
  }

  public getPastMeetingTranscript(pastMeetingUid: string): Observable<PastMeetingTranscript> {
    return this.http.get<PastMeetingTranscript>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/transcript`);
  }

  public getPastMeetingTranscriptContent(pastMeetingUid: string): Observable<PastMeetingTranscriptContent> {
    return this.http.get<PastMeetingTranscriptContent>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/transcript/content`);
  }

  public getPastMeetingSummary(pastMeetingUid: string): Observable<PastMeetingSummary> {
    return this.http.get<PastMeetingSummary>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/summary`);
  }

  /** Downloads the transcript or summary as a server-generated file; `meta` is the dialog subtitle printed under the title. */
  public downloadPastMeetingExport(
    pastMeetingUid: string,
    kind: MeetingExportKind,
    format: MeetingExportServerFormat,
    meta: string
  ): Observable<MeetingExportFile> {
    const params = new HttpParams().set('meta', meta);
    return this.http
      .get(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/${kind}/export/${format}`, { params, responseType: 'blob', observe: 'response' })
      .pipe(
        map((response) => {
          if (!response.body) throw new Error(`Empty ${kind} export`);
          return {
            blob: response.body,
            fileName: parseContentDispositionFilename(response.headers.get('Content-Disposition')) ?? `${kind}.${format}`,
          };
        }),
        catchError((error) => {
          console.error(`Failed to export past meeting ${kind}:`, error);
          return throwError(() => error);
        })
      );
  }

  /**
   * Files emailed to a governing board's mailing lists that belong to one occurrence of a meeting. Read-only. Any failure
   * is an empty list: the section is supplementary, so a broken lookup must not disturb the meeting's own materials.
   */
  public getMeetingMailingListMaterials(meetingId: string, occurrenceId?: string): Observable<MailingListMeetingMaterials> {
    return this.http
      .get<MailingListMeetingMaterials>(`/api/meetings/${encodeURIComponent(meetingId)}/mailing-list-materials`, {
        params: occurrenceId ? { occurrence_id: occurrenceId } : {},
      })
      .pipe(
        take(1),
        catchError(() => of({ materials: [], omitted_count: 0 } as MailingListMeetingMaterials))
      );
  }

  /** Files emailed to a governing board's mailing lists that belong to a past meeting. Read-only; any failure is an empty list. */
  public getPastMeetingMailingListMaterials(pastMeetingUid: string): Observable<MailingListMeetingMaterials> {
    return this.http.get<MailingListMeetingMaterials>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/mailing-list-materials`).pipe(
      take(1),
      catchError(() => of({ materials: [], omitted_count: 0 } as MailingListMeetingMaterials))
    );
  }

  public getPastMeetingAttachments(pastMeetingUid: string): Observable<PastMeetingAttachment[]> {
    return this.http.get<PastMeetingAttachment[]>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/attachments`);
  }

  public createPastMeetingAttachment(pastMeetingId: string, attachmentData: CreateMeetingAttachmentRequest): Observable<PastMeetingAttachment> {
    return this.http.post<PastMeetingAttachment>(`/api/past-meetings/${encodeURIComponent(pastMeetingId)}/attachments`, attachmentData).pipe(take(1));
  }

  public deletePastMeetingAttachment(pastMeetingId: string, attachmentId: string): Observable<void> {
    return this.http.delete<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingId)}/attachments/${encodeURIComponent(attachmentId)}`).pipe(take(1));
  }

  public presignPastMeetingAttachment(pastMeetingId: string, presignData: PresignAttachmentRequest): Observable<PresignAttachmentResponse> {
    return this.http.post<PresignAttachmentResponse>(`/api/past-meetings/${encodeURIComponent(pastMeetingId)}/attachments/presign`, presignData).pipe(take(1));
  }

  public uploadPastMeetingFile(pastMeetingId: string, file: File, presignData: PresignAttachmentRequest): Observable<PresignAttachmentResponse> {
    let params = new HttpParams().set('name', presignData.name).set('file_size', presignData.file_size.toString()).set('file_type', presignData.file_type);

    if (presignData.category) {
      params = params.set('category', presignData.category);
    }

    if (presignData.description) {
      params = params.set('description', presignData.description);
    }

    return this.uploadQueue.schedule(file.size, () =>
      this.http
        .post<PresignAttachmentResponse>(`/api/past-meetings/${encodeURIComponent(pastMeetingId)}/attachments/upload`, file, {
          headers: new HttpHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
          params,
        })
        .pipe(take(1))
    );
  }

  /**
   * Reads a summary and its ETag (its revision) together, for an edit that is about to start, so the
   * text edited and the revision guarding it come from the same read. `etag` is `null` when the
   * server sent none, which leaves the save unconditional. Called only when an edit starts, not when
   * a summary is listed, because the list comes from the query service and carries no ETag.
   */
  public getPastMeetingSummaryForEdit(pastMeetingUid: string, summaryUid: string): Observable<{ summary: PastMeetingSummary; etag: string | null }> {
    return this.http
      .get<PastMeetingSummary>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/summary/${encodeURIComponent(summaryUid)}`, { observe: 'response' })
      .pipe(map((response) => ({ summary: response.body as PastMeetingSummary, etag: this.strongEtag(response.headers.get(HTTP_HEADERS.ETAG)) })));
  }

  /** `etag` is the one {@link getPastMeetingSummaryForEdit} returned with the text being edited; without it the server guards the save with a read of its own. */
  public updatePastMeetingSummary(
    pastMeetingUid: string,
    summaryUid: string,
    updateData: UpdatePastMeetingSummaryRequest,
    etag?: string | null
  ): Observable<PastMeetingSummary> {
    const headers = etag ? new HttpHeaders({ [HTTP_HEADERS.IF_MATCH]: etag }) : undefined;
    return this.http.put<PastMeetingSummary>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/summary/${encodeURIComponent(summaryUid)}`, updateData, {
      headers,
    });
  }

  public approvePastMeetingSummary(pastMeetingUid: string, summaryUid: string): Observable<PastMeetingSummary> {
    return this.updatePastMeetingSummary(pastMeetingUid, summaryUid, { approved: true });
  }

  /** Deletes a past meeting's recording; organizer only. Drops the cached recording so the next read shows the deletion. */
  public deletePastMeetingRecording(pastMeetingUid: string): Observable<void> {
    return this.http.delete<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/recording`).pipe(
      take(1),
      tap(() => {
        this.pastMeetingRecordingCache.delete(pastMeetingUid);
        // A deleted recording has no link to wait for.
        this.restoredRecordingUids.delete(pastMeetingUid);
        this.recordingLinkMissingUids.delete(pastMeetingUid);
      })
    );
  }

  /** Deletes a past meeting's transcript; organizer only. */
  public deletePastMeetingTranscript(pastMeetingUid: string): Observable<void> {
    return this.http.delete<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/transcript`).pipe(
      take(1),
      tap(() => this.transcriptState.record(pastMeetingUid, 'deleted'))
    );
  }

  /** Deletes a past meeting's AI summary; organizer only. */
  public deletePastMeetingSummary(pastMeetingUid: string, summaryUid: string): Observable<void> {
    return this.http.delete<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/summary/${encodeURIComponent(summaryUid)}`).pipe(take(1));
  }

  /** Restores a past meeting's deleted recording from Zoom's trash; organizer only. Drops the cached recording so the next read is fresh. */
  public restorePastMeetingRecording(pastMeetingUid: string): Observable<void> {
    return this.http.post<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/recording/restore`, null).pipe(
      take(1),
      tap(() => {
        this.pastMeetingRecordingCache.delete(pastMeetingUid);
        this.restoredRecordingUids.add(pastMeetingUid);
        this.recordingLinkMissingUids.add(pastMeetingUid);
      })
    );
  }

  /** True while a recording restored this session has no link yet: the search index has not dropped the old deleted record. It stays true after the automatic retries give up. */
  public isRestoredRecordingLinkPending(pastMeetingUid: string): boolean {
    return this.recordingLinkMissingUids.has(pastMeetingUid);
  }

  /** Restores a past meeting's deleted transcript from Zoom's trash; organizer only. */
  public restorePastMeetingTranscript(pastMeetingUid: string): Observable<void> {
    return this.http.post<void>(`/api/past-meetings/${encodeURIComponent(pastMeetingUid)}/transcript/restore`, null).pipe(
      take(1),
      tap(() => this.transcriptState.record(pastMeetingUid, 'restored'))
    );
  }

  /** Restores a past meeting's deleted recording or transcript; organizer only. An AI summary has no restore. */
  public restorePastMeetingArtifact(request: PastMeetingArtifactRestoreRequest): Observable<void> {
    return request.kind === 'recording' ? this.restorePastMeetingRecording(request.pastMeetingUid) : this.restorePastMeetingTranscript(request.pastMeetingUid);
  }

  /**
   * Deletes a past meeting's recording, transcript or AI summary; organizer only.
   * @description Fails without a request when an AI summary has no uid, rather than calling `…/summary/` with an empty segment.
   */
  public deletePastMeetingArtifact(request: PastMeetingArtifactDeleteRequest): Observable<void> {
    switch (request.kind) {
      case 'recording':
        return this.deletePastMeetingRecording(request.pastMeetingUid);
      case 'transcript':
        return this.deletePastMeetingTranscript(request.pastMeetingUid);
      case 'summary':
        return request.summaryUid
          ? this.deletePastMeetingSummary(request.pastMeetingUid, request.summaryUid)
          : throwError(() => new Error('Missing summary uid'));
    }
  }

  public addMeetingRegistrants(
    meetingUid: string,
    registrantData: CreateMeetingRegistrantRequest[]
  ): Observable<BatchRegistrantOperationResponse<MeetingRegistrant>> {
    return this.sendRegistrantBatchInChunks(registrantData, (chunk) =>
      this.http.post<BatchRegistrantOperationResponse<MeetingRegistrant>>(`/api/meetings/${meetingUid}/registrants`, chunk)
    ).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to add registrants to meeting ${meetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  public updateMeetingRegistrants(
    meetingUid: string,
    updateData: { uid: string; changes: UpdateMeetingRegistrantRequest }[]
  ): Observable<BatchRegistrantOperationResponse<MeetingRegistrant>> {
    return this.sendRegistrantBatchInChunks(updateData, (chunk) =>
      this.http.put<BatchRegistrantOperationResponse<MeetingRegistrant>>(`/api/meetings/${meetingUid}/registrants`, chunk)
    ).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to update registrants in meeting ${meetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  public deleteMeetingRegistrants(meetingUid: string, registrantUids: string[]): Observable<BatchRegistrantOperationResponse<string>> {
    return this.sendRegistrantBatchInChunks(registrantUids, (chunk) =>
      this.http.delete<BatchRegistrantOperationResponse<string>>(`/api/meetings/${meetingUid}/registrants`, { body: chunk })
    ).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to delete registrants from meeting ${meetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  /** Records a participant change on a past meeting for {@link changedPastMeetingIds}. */
  public markPastMeetingParticipantsChanged(pastMeetingId: string): void {
    if (this.changedPastMeetingIdsState().has(pastMeetingId)) return;
    this.changedPastMeetingIdsState.update((ids) => new Set(ids).add(pastMeetingId));
  }

  public markRegistrationRemoved(meetingUid: string, registrantUids: readonly string[] = []): void {
    this.rememberRemovedRegistrants(meetingUid, registrantUids);
    this.removedRegistrationIds.update((ids) => new Set(ids).add(meetingUid));
  }

  /** Adds to the viewer's removed registrant uids, so a retry that finishes a partial removal still knows the earlier ones. */
  public rememberRemovedRegistrants(meetingUid: string, registrantUids: readonly string[]): void {
    const known = this.removedSelfRegistrantUids.get(meetingUid) ?? [];
    this.removedSelfRegistrantUids.set(meetingUid, new Set([...known, ...registrantUids]));
  }

  /** Clears a removal once the viewer is listed under a registrant uid other than the removed ones, as after a re-invite. */
  public clearRemovalIfReinvited(meetingUid: string, selfRegistrantUids: readonly string[]): void {
    const removed = this.removedSelfRegistrantUids.get(meetingUid);
    if (!removed?.size || !this.removedRegistrationIds().has(meetingUid)) return;
    if (selfRegistrantUids.some((uid) => !removed.has(uid))) this.clearRemovedRegistration(meetingUid);
  }

  /** Lifts the active removal; the removed registrant uids stay, so a later removal still knows them. */
  public clearRemovedRegistration(meetingUid: string): void {
    this.removedRegistrationIds.update((ids) => {
      const next = new Set(ids);
      next.delete(meetingUid);
      return next;
    });
  }

  public removeMyMeetingRegistration(meetingUid: string, source: MeetingRemovalSource, registrantUid?: string): Observable<MeetingRegistrationRemovalResult> {
    const headers = new HttpHeaders({ [MEETING_REMOVAL_SOURCE_HEADER]: source });
    const params = registrantUid ? new HttpParams().set('registrant_id', registrantUid) : undefined;

    return this.http.delete<MeetingRegistrationRemovalResult>(`/api/meetings/${encodeURIComponent(meetingUid)}/registrants/self`, { headers, params }).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to remove current user from meeting ${meetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  /**
   * Strips metadata from MeetingRegistrantWithState to create CreateMeetingRegistrantRequest.
   *
   * `committee_uid` is forwarded (as the v2 UID the picker works in) so a guest added from a group
   * is persisted as `type: 'committee'` upstream instead of collapsing to `direct`. The BFF resolves
   * it to the v1 SFID upstream expects; the other `committee_*` fields are response-only enrichment
   * and are deliberately dropped.
   *
   * Every optional string is omitted when empty rather than sent as `null`: upstream declares
   * `committee_uid`, `job_title` and `org` alike as non-nullable optional `string`s
   * (`CreateItxRegistrantRequestBody`). Nothing downstream launders a stray `null` — the BFF's only
   * such drop is `committee_uid`-specific, on the v2 → v1 resolution path — so a `null` here reaches
   * upstream verbatim. The create body has nothing to clear, so omission loses no meaning — unlike
   * {@link getChangedFields}, where `null` is how an update erases a stored value.
   */
  public stripMetadata(meetingUid: string, registrant: MeetingRegistrantWithState): CreateMeetingRegistrantRequest {
    return {
      meeting_id: meetingUid,
      email: registrant.email,
      first_name: registrant.first_name,
      last_name: registrant.last_name,
      host: registrant.host || false,
      ...(registrant.attendance === 'optional' ? { attendance: 'optional' as const } : {}),
      ...(registrant.job_title ? { job_title: registrant.job_title } : {}),
      ...(registrant.org_name ? { org_name: registrant.org_name } : {}),
      ...(registrant.committee_uid ? { committee_uid: registrant.committee_uid } : {}),
      // Only the guest added through "Add myself" carries its LFID and avatar: they come from the
      // signed-in user's own profile, so they are known to belong to that address. Every other guest
      // keeps the body it always had — group members carry a `username` too, and forwarding it
      // would change what ITX links them to.
      ...(registrant.selfAdded && registrant.username ? { username: registrant.username } : {}),
      ...(registrant.selfAdded && registrant.avatar_url ? { avatar_url: registrant.avatar_url } : {}),
    };
  }

  /**
   * Gets changed fields from MeetingRegistrantWithState to create UpdateMeetingRegistrantRequest
   */
  public getChangedFields(registrant: MeetingRegistrantWithState): UpdateMeetingRegistrantRequest {
    return {
      meeting_id: registrant.meeting_id,
      email: registrant.email,
      first_name: registrant.first_name,
      last_name: registrant.last_name,
      host: registrant.host || false,
      // Sent only once set, so a host-only edit of an older guest leaves the stored attendance alone.
      ...(registrant.attendance ? { attendance: registrant.attendance } : {}),
      job_title: registrant.job_title || null,
      org_name: registrant.org_name || null,
      // A listed guest comes from the query-service index, which spells the scope `occurrence` and never
      // `occurrence_id`. Falling back to it sends the stored scope back as it is, so an update that only
      // means to change something else (the host flag) can't leave an occurrence-scoped guest unscoped.
      occurrence_id: registrant.occurrence_id || (registrant as MeetingRegistrantWithState & { occurrence?: string }).occurrence || null,
      // `user_id` and `username` have to go back exactly as stored: ITX compares an update's values with the
      // stored ones and rejects any difference, and a blank counts as one for a guest linked to an LF user. It
      // checks `user_id` first, so a missing `username` only surfaces once `user_id` is right. The index record
      // carries both; a guest with no link has neither, and sends neither. The meeting service maps ITX's
      // `NONE` placeholder for a blank `user_id` to empty.
      ...(registrant.user_id ? { user_id: registrant.user_id } : {}),
      ...(registrant.username ? { username: registrant.username } : {}),
      // `avatar_url` is not sent: it is derived from the linked user and ITX does not compare it.
      linkedin_profile: registrant.linkedin_profile || null,
    };
  }

  /**
   * Creates a form group for registrant data entry
   */
  public createRegistrantFormGroup(includeAddMore: boolean = false): FormGroup {
    const controls: any = {
      first_name: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
      last_name: new FormControl('', [Validators.required, Validators.pattern(/\S/)]),
      email: new FormControl('', [Validators.required, Validators.email]),
      job_title: new FormControl(''),
      org_name: new FormControl(''),
      host: new FormControl(false),
      linkedin_profile: new FormControl('', [Validators.pattern(LINKEDIN_PROFILE_PATTERN)]),
    };

    // Add the add_more_registrants control only if requested (for modal)
    if (includeAddMore) {
      controls.add_more_registrants = new FormControl(false);
    }

    return new FormGroup(controls);
  }

  /**
   * Emails the meeting's guests selected by `request.audience`, or with `request.test` one copy to the
   * signed-in organizer (#6840). Organizer-only; resolves with per-recipient counts. A 502
   * `MEETING_MESSAGE_SEND_FAILED` means nothing was sent (counts in `details`).
   */
  public sendMeetingMessage(meetingUid: string, request: SendMeetingMessageRequest): Observable<SendMeetingMessageResponse> {
    return this.http.post<SendMeetingMessageResponse>(`/api/meetings/${encodeURIComponent(meetingUid)}/messages`, request).pipe(take(1));
  }

  /**
   * Resends the meeting invitation to the guests selected by `request.audience` (#6840).
   * Organizer-only; resolves with sent/failed counts.
   */
  public resendMeetingInvites(meetingUid: string, request: ResendMeetingInvitesRequest): Observable<ResendMeetingInvitesResponse> {
    return this.http.post<ResendMeetingInvitesResponse>(`/api/meetings/${encodeURIComponent(meetingUid)}/registrants/resend`, request).pipe(take(1));
  }

  public resendMeetingInvitation(meetingUid: string, registrantId: string): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`/api/meetings/${meetingUid}/registrants/${registrantId}/resend`, {}).pipe(
      take(1),
      catchError((error) => {
        console.error('Failed to resend meeting invitation:', error);
        return throwError(() => error);
      })
    );
  }

  /**
   * Resends the invitation to the signed-in user's own registration; the server resolves which registrant that is.
   * Pass the occurrence being viewed so the server picks the registration that fits it: a person's registrations can
   * be scoped to one occurrence or cover the whole series.
   */
  public resendMyMeetingInvitation(meetingUid: string, occurrenceId?: string | null): Observable<{ message: string }> {
    const body = occurrenceId ? { occurrence_id: occurrenceId } : {};

    return this.http.post<{ message: string }>(`/api/meetings/${encodeURIComponent(meetingUid)}/registrants/self/resend`, body).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to resend meeting invitation to current user for meeting ${meetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  public createMeetingRsvp(meetingUid: string, request: CreateMeetingRsvpRequest): Observable<MeetingRsvp> {
    return this.http.post<MeetingRsvp>(`/api/meetings/${meetingUid}/rsvp`, request).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to create RSVP for meeting ${meetingUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  public getMeetingRsvps(meetingUid: string): Observable<MeetingRsvp[]> {
    return this.http.get<MeetingRsvp[]>(`/api/meetings/${meetingUid}/rsvp`);
  }

  public getMeetingRsvpForCurrentUser(meetingUid: string, occurrenceId?: string, allDatesOnly = false): Observable<MeetingRsvp | null> {
    const options: { params?: Record<string, string> } = {};
    if (occurrenceId) {
      options.params = { occurrenceId };
    } else if (allDatesOnly) {
      options.params = { rsvp_scope: 'all' };
    }
    return this.http.get<MeetingRsvp | null>(`/api/meetings/${meetingUid}/rsvp/me`, options).pipe(
      catchError((error) => {
        console.error(`Failed to get RSVP for meeting ${meetingUid}:`, error);
        return of(null);
      })
    );
  }

  /**
   * Registers the authenticated caller for a public meeting as themselves.
   *
   * Typed off what the endpoint actually returns, not off the row it was built from: the public
   * response is an allowlisted subset (`toSelfRegistrationResponse`), and typing it as a full
   * `MeetingRegistrant` invited a caller to read a field the wire never carried.
   */
  public registerForPublicMeeting(registrantData: CreateMeetingRegistrantRequest): Observable<PublicMeetingRegistrationResponse> {
    return this.http.post<PublicMeetingRegistrationResponse>('/public/api/meetings/register', registrantData).pipe(
      take(1),
      catchError((error) => {
        console.error(`Failed to register for public meeting ${registrantData.meeting_id}:`, error);
        return throwError(() => error);
      })
    );
  }

  /** `If-Match` from the meeting's last fetch, or no headers at all when that fetch carried no ETag. */
  private ifMatchHeaders(meetingId: string): HttpHeaders | undefined {
    const etag = this.meetingEtags.get(meetingId);
    return etag === undefined ? undefined : new HttpHeaders({ [HTTP_HEADERS.IF_MATCH]: etag });
  }

  /** Express adds a weak `W/"…"` body-hash ETag when upstream sent none; that is not a revision and must never go back as `If-Match`. */
  private strongEtag(etag: string | null): string | null {
    return etag === null || etag.trim() === '' || etag.startsWith('W/') ? null : etag;
  }

  private evictMeetingDetail(meetingId: string): void {
    this.meetingDetailCache.delete(meetingId);
    this.meetingEtags.delete(meetingId);
  }

  // Opportunistic sweep on insert: entries otherwise linger for the whole session once their TTL lapses.
  private pruneExpiredMeetingDetailCache(): void {
    const now = Date.now();
    for (const [key, entry] of this.meetingDetailCache) {
      if (now - entry.cachedAt >= MEETING_DETAIL_CACHE_TTL_MS) {
        this.meetingDetailCache.delete(key);
      }
    }
  }

  // Opportunistic sweep on insert, mirroring pruneExpiredMeetingDetailCache above.
  private pruneExpiredRecentlyCreatedMeetingIds(): void {
    const now = Date.now();
    for (const [key, createdAt] of this.recentlyCreatedMeetingIds) {
      if (now - createdAt >= RECENTLY_CREATED_MEETING_WINDOW_MS) {
        this.recentlyCreatedMeetingIds.delete(key);
      }
    }
  }

  private pruneExpiredPastMeetingRecordingCache(): void {
    const now = Date.now();
    for (const [key, entry] of this.pastMeetingRecordingCache) {
      if (now - entry.cachedAt >= PAST_MEETING_RECORDING_CACHE_TTL_MS) {
        this.pastMeetingRecordingCache.delete(key);
      }
    }
  }

  /**
   * date_field/date_from are query-service's own `/query/resources` and `/query/resources/count` params
   * (passed through verbatim by the server), used here to exclude meetings that have already started from
   * an "upcoming" count or list — otherwise the response includes every meeting ever tagged to the
   * project/committee, regardless of how far in the past it started (see linuxfoundation/lfx-self-serve-ops#1313
   * and linuxfoundation/lfx-self-serve#6770).
   *
   * date_field must be the bare field name — query-service's applyCommonFields (cmd/service/converters.go)
   * always prepends "data." itself, so sending an already-prefixed name double-prefixes and matches nothing.
   *
   * Known gap: this filters on the series' root `start_time`, which for a recurring meeting is the
   * original series start date, not the next/current occurrence `hasMeetingEnded()` (the list's own
   * filter) checks. A recurring meeting whose series began in the past but still has future occurrences
   * is wrongly excluded here. There's no indexed field today that cleanly supports occurrence-aware
   * filtering on the count endpoint — tracked as linuxfoundation/lfx-self-serve-ops#1471.
   */
  private upcomingDateFilterParams(): Record<string, string> {
    return { date_field: 'start_time', date_from: new Date().toISOString() };
  }

  private getCountByTag(endpoint: string, tag: string, extraParams?: Record<string, string>): Observable<number> {
    return this.getCount(endpoint, new HttpParams().set('tags', tag), extraParams);
  }

  private getCount(endpoint: string, scopeParams: HttpParams, extraParams?: Record<string, string>): Observable<number> {
    let params = scopeParams;
    for (const [key, value] of Object.entries(extraParams ?? {})) {
      params = params.set(key, value);
    }
    return this.http.get<QueryServiceCountResponse>(endpoint, { params }).pipe(
      catchError((error) => {
        console.error(`Failed to load count from ${endpoint}:`, error);
        return of({ count: 0 });
      }),
      map((response) => response.count)
    );
  }

  /**
   * Scopes a project meetings query: the project alone (`tags=project_uid:`), or, with
   * `includeSubProjects`, the project and every project beneath it (`root_project_uid`, resolved
   * server-side under the caller's own access) narrowed by any roll-up filters. `pageSize` is passed
   * through as `page_size`.
   */
  private projectScopeParams(uid: string, options: MeetingProjectQueryOptions): HttpParams {
    let params = options.includeSubProjects ? this.rollupFilterParams(uid, options) : new HttpParams().set('tags', `project_uid:${uid}`);
    if (options.pageSize) {
      params = params.set('page_size', String(options.pageSize));
    }
    return params;
  }

  /** `root_project_uid` plus the roll-up filters that are set (project subset, group, group type). */
  private rollupFilterParams(uid: string, options: MeetingProjectQueryOptions): HttpParams {
    let params = new HttpParams().set('root_project_uid', uid);
    if (options.projectUids?.length) {
      params = params.set('project_uids', options.projectUids.join(','));
    } else if (options.rootOnly) {
      params = params.set('project_uids', uid);
    }
    if (options.committeeUid) {
      params = params.set('committee_uid', options.committeeUid);
    }
    if (options.groupType) {
      params = params.set('group_type', options.groupType);
    }
    return params;
  }

  /**
   * Sends a registrant batch in requests of at most MEETING_REGISTRANT_CLIENT_CHUNK_SIZE items, one after
   * another, and merges the responses. A batch that fits in one request is sent as-is, so its errors reach
   * the caller exactly as before.
   * @description Sequential so the client never multiplies the BFF's per-request concurrency bound.
   * Smaller chunks reduce serial upstream rounds and timeout risk; they do not enforce an ingress
   * deadline. When every item of a chunk fails the BFF answers 400 with the per-item results in the
   * body, so that body is merged like any other response and the remaining chunks are still sent — as a
   * single request would have attempted them. Any other error on the first request (a 403, a validation
   * 400) rethrows, which callers already handle; on a later request it reports that chunk's items as
   * failures and keeps the chunks that already landed, so a partial save is counted as one.
   */
  private sendRegistrantBatchInChunks<I, T>(
    items: I[],
    send: (chunk: I[]) => Observable<BatchRegistrantOperationResponse<T>>
  ): Observable<BatchRegistrantOperationResponse<T>> {
    if (items.length <= MEETING_REGISTRANT_CLIENT_CHUNK_SIZE) {
      return send(items);
    }

    const chunks: I[][] = [];
    for (let i = 0; i < items.length; i += MEETING_REGISTRANT_CLIENT_CHUNK_SIZE) {
      chunks.push(items.slice(i, i + MEETING_REGISTRANT_CLIENT_CHUNK_SIZE));
    }

    return from(chunks).pipe(
      concatMap((chunk, index) =>
        send(chunk).pipe(
          catchError((error: unknown) => {
            if (error instanceof HttpErrorResponse && isBatchRegistrantOperationResponse<T>(error.error)) {
              return of(error.error);
            }

            if (index === 0) {
              return throwError(() => error);
            }

            const failed: BatchRegistrantOperationResponse<T> = {
              successes: [],
              failures: chunk.map((input) => ({ input, error: { message: extractErrorMessage(error, 'Request failed') } })),
              summary: { total: chunk.length, successful: 0, failed: chunk.length },
            };
            return of(failed);
          })
        )
      ),
      toArray(),
      map((responses) => mergeBatchRegistrantResponses(responses))
    );
  }

  /**
   * Asks again until a restored recording has its link back, since the search index serves the old deleted record for a while.
   * @description Gives the last answer after `RESTORED_RECORDING_LINK_RETRIES` tries, so a slow index never fails the lookup.
   */
  private waitForRestoredRecordingLink(pastMeetingUid: string, request$: Observable<PastMeetingRecording>): Observable<PastMeetingRecording> {
    return defer(() => request$).pipe(
      map((recording) => {
        if (getLargestSessionShareUrl(recording)) {
          this.restoredRecordingUids.delete(pastMeetingUid);
          this.recordingLinkMissingUids.delete(pastMeetingUid);
          return recording;
        }
        throw new RestoredRecordingLinkPending(recording);
      }),
      // Only a missing link is retried; a real failure (401, 403, 404, 5xx) reaches the caller at once.
      retry({
        count: RESTORED_RECORDING_LINK_RETRIES,
        delay: (error: unknown) => (error instanceof RestoredRecordingLinkPending ? timer(RESTORED_RECORDING_LINK_RETRY_MS) : throwError(() => error)),
      }),
      catchError((error) => {
        if (!(error instanceof RestoredRecordingLinkPending)) return throwError(() => error);
        this.restoredRecordingUids.delete(pastMeetingUid);
        return of(error.recording);
      })
    );
  }
}
