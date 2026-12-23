// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal, WritableSignal } from '@angular/core';
import {
  ActivityEvent,
  Committee,
  CommitteeCreateRequest,
  CommitteeDocument,
  CommitteeDocumentType,
  CommitteeEngagementResponse,
  CommitteeEngagementWindow,
  CommitteeInvite,
  CommitteeInviteAccountReconcileRequest,
  CommitteeInviteAccountReconcileResponse,
  CommitteeJoinApplication,
  CommitteeMember,
  CommitteeMemberAccountLookupResponse,
  CommitteeMemberNameLookupRequest,
  CommitteeMemberNameLookupResponse,
  CommitteeMemberBulkCreateResult,
  CommitteeOrganizationReference,
  CommitteeSettingsData,
  CommitteeUpdateData,
  CommitteeUser,
  CreateCommitteeDocumentRequest,
  CreateCommitteeInviteRequest,
  CreateCommitteeJoinApplicationRequest,
  ApproveCommitteeJoinApplicationRequest,
  RejectCommitteeJoinApplicationRequest,
  CreateCommitteeMemberOptions,
  CreateCommitteeMemberRequest,
  GroupsEngagementStats,
  MyCommittee,
  MyPendingApplication,
  PaginatedResponse,
  QueryServiceCountResponse,
  UpdateDocumentRequest,
  UserSearchResult,
} from '@lfx-one/shared/interfaces';
import {
  COMMITTEE_DETAIL_CACHE_TTL_MS,
  COMMITTEE_INVITE_ACCOUNT_RECONCILE_BUDGET_MS,
  COMMITTEE_MEMBER_ACCOUNT_LOOKUP_BUDGET_MS,
} from '@lfx-one/shared/constants';
import { catchError, map, Observable, of, shareReplay, take, tap, throwError, timeout } from 'rxjs';
import { PendingActionsService } from './pending-actions.service';
import { UploadQueueService } from './upload-queue.service';

@Injectable({
  providedIn: 'root',
})
export class CommitteeService {
  public committee: WritableSignal<Committee | null> = signal(null);

  private readonly http = inject(HttpClient);
  private readonly uploadQueue = inject(UploadQueueService);
  private readonly pendingActionsService = inject(PendingActionsService);
  private readonly committeeDetailCache = new Map<string, { observable: Observable<Committee>; cachedAt: number }>();

  public getCommittees(params?: HttpParams): Observable<Committee[]> {
    return this.http.get<Committee[]>('/api/committees', { params }).pipe(catchError(() => of([])));
  }

  /**
   * Groups dashboard engagement rollup (Active Members, Meetings This Month) for the caller's
   * visible set. `active_members` reads live from the LFXV2-1705 dbt model; `meetings_this_month`
   * stays `null` pending a calendar-month data source. Resolves to `null` on error — logged here
   * (the single error-handling site, matching `getMyCommittees` below) — so the caller can degrade
   * gracefully (see `buildEngagementStatCards`) rather than let a failure block the groups list.
   */
  public getGroupsEngagementStats(): Observable<GroupsEngagementStats | null> {
    return this.http.get<GroupsEngagementStats>('/api/committees/engagement-stats').pipe(
      catchError((error: HttpErrorResponse) => {
        // Narrow status/message only — the full HttpErrorResponse can carry response headers/body
        // content, and this reaches Datadog RUM error tracking (dealako review, LFXV2-1705).
        console.error('Failed to load groups engagement stats:', error.status, error.message);
        return of(null);
      })
    );
  }

  /**
   * Per-member meeting-attendance rollup for one committee + window (LFXV2-1705). Resolves to
   * `null` on any error — logged here, the single error-handling site (matching
   * `getGroupsEngagementStats`) — so callers degrade to an "attendance unavailable" state without
   * affecting the roster. A 403 is expected for non-auditor callers (the endpoint is
   * `committee#auditor`-gated, stricter than roster visibility) and degrades the same way.
   */
  public getCommitteeEngagement(committeeUid: string, window: CommitteeEngagementWindow): Observable<CommitteeEngagementResponse | null> {
    const params = new HttpParams().set('window', window);
    return this.http.get<CommitteeEngagementResponse>(`/api/committees/${encodeURIComponent(committeeUid)}/engagement`, { params }).pipe(
      catchError((error: HttpErrorResponse) => {
        // 403 is the expected outcome for every non-auditor caller — logging it as an error would
        // spam the console (and Datadog RUM error tracking) once per window switch for most users.
        // Narrow status/message only (not the full HttpErrorResponse) when it does log — the full
        // object can carry response headers/body content (dealako review, LFXV2-1705).
        if (error.status !== 403) {
          console.error('Failed to load committee engagement:', error.status, error.message);
        }
        return of(null);
      })
    );
  }

  public getCommitteesByProject(uid: string): Observable<Committee[]> {
    const params = new HttpParams().set('tags', `project_uid:${uid}`);

    return this.getCommittees(params);
  }

  /**
   * Same request as `getCommitteesByProject`, but propagates HTTP errors instead of
   * swallowing them to `[]`. Use when the caller needs to distinguish a fetch failure
   * from a genuinely empty result.
   */
  public getCommitteesByProjectOrThrow(uid: string): Observable<Committee[]> {
    const params = new HttpParams().set('tags', `project_uid:${uid}`);

    return this.http.get<Committee[]>('/api/committees', { params });
  }

  public getCommitteesCountByProject(uid: string): Observable<number> {
    const params = new HttpParams().set('tags', `project_uid:${uid}`);
    return this.http
      .get<QueryServiceCountResponse>('/api/committees/count', { params })
      .pipe(catchError(() => of({ count: 0 })))
      .pipe(map((response) => response.count));
  }

  /**
   * Fetches a committee and mirrors it into the shared `committee` signal. Shares the short-TTL
   * detail cache via {@link getCommitteeDetail} — pass `skipCache: true` for reads that poll for a
   * just-written change (e.g. post-join membership propagation), where replaying a cached
   * pre-write payload would defeat the poll. `auditor: true` asks the BFF for the caller-scoped
   * `committee#auditor` field (GH-2407), cached under a distinct `:aud` key.
   */
  public getCommittee(id: string, options?: { skipCache?: boolean; auditor?: boolean }): Observable<Committee> {
    return this.getCommitteeDetail(id, options).pipe(tap((committee) => this.committee.set(committee ?? null)));
  }

  /**
   * Committee-detail fetch with a short-TTL shared cache: the writerGuard slug
   * resolution and CommitteeManageComponent's initializeCommittee both need the same payload
   * within one navigation — sharing the request avoids paying the detail endpoint's fan-out
   * (settings, membership, access, inherited-permission, mailing-list, project-metadata
   * enrichment) twice on every edit-page load. Probe-friendly: no `committee` signal
   * side-effect. Entries evict on error and on write (updateCommittee/updateCommitteePermissions/
   * deleteCommittee and the membership-changing writes: join/leave, member CRUD, application
   * approve). Vanity `/groups/<slug>` loads cache under the route slug; writes key by UID —
   * both keys (and a lowercased slug) alias the same entry so a UID eviction cannot leave a
   * stale slug payload for the next refresh (GH-2072). Pass `skipCache` to force a fresh fetch
   * when a caller needs enrichment that a cached payload may predate — including polls that wait
   * for a just-written membership change to propagate (a cached pre-write payload would otherwise
   * replay through the whole poll window). `skipCache` replaces the cache entry with the new
   * `request$` rather than invalidating — callers already subscribed to the prior `shareReplay(1)`
   * observable continue to completion with the old payload, so racing `skipCache` callers can
   * still observe a stale result. Mirrors MeetingService.getMeetingDetail. `auditor: true` adds the
   * caller-scoped `committee#auditor` boolean (GH-2407) and caches under an `:aud`-suffixed key so the
   * payload never replays to a caller that didn't ask for it; writes evict both variants.
   * `strictWriter: true` asks the BFF to fail rather than degrade `writer` to `false` when the access
   * check cannot complete (#5731). That read always goes to the network and never touches the cache, so a
   * transient failure cannot replay and an access probe never replaces an ordinary cached payload.
   */
  public getCommitteeDetail(id: string, options?: { skipCache?: boolean; auditor?: boolean; strictWriter?: boolean }): Observable<Committee> {
    if (options?.strictWriter) {
      const strictParams = new HttpParams().set('strict_writer', 'true');
      return this.http.get<Committee>(`/api/committees/${encodeURIComponent(id)}`, {
        params: options.auditor ? strictParams.set('auditor', 'true') : strictParams,
      });
    }
    const cacheKey = options?.auditor ? `${id}:aud` : id;
    const cached = this.lookupCommitteeDetailCache(cacheKey);
    if (!options?.skipCache && cached && Date.now() - cached.cachedAt < COMMITTEE_DETAIL_CACHE_TTL_MS) {
      return cached.observable;
    }
    if (cached) {
      this.evictCommitteeDetailCache(cacheKey);
    }
    const params = options?.auditor ? new HttpParams().set('auditor', 'true') : undefined;
    // Preserve the single-argument call shape when no params apply — existing callers (and their
    // cache-key/test expectations) pass no options object at all.
    const url = `/api/committees/${encodeURIComponent(id)}`;
    const get$ = params ? this.http.get<Committee>(url, { params }) : this.http.get<Committee>(url);
    const request$ = get$.pipe(
      tap({
        next: (committee) => this.aliasCommitteeDetailCache(cacheKey, committee),
        error: () => this.evictCommitteeDetailCache(cacheKey),
      }),
      shareReplay(1)
    );
    this.pruneExpiredCommitteeDetailCache();
    this.committeeDetailCache.set(cacheKey, { observable: request$, cachedAt: Date.now() });
    return request$;
  }

  public deleteCommittee(id: string): Observable<void> {
    return this.http.delete<void>(`/api/committees/${id}`).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(id))
    );
  }

  public createCommittee(committee: Partial<Committee> | CommitteeCreateRequest): Observable<Committee> {
    return this.http.post<Committee>('/api/committees', committee).pipe(take(1));
  }

  // chat_webhook_url lives on CommitteeSettingsData, not CommitteeUpdateData (LFXV2-3094) — this
  // one PUT still accepts it alongside base fields in a single merged payload; the BFF routes it
  // to the settings sub-resource internally (committee.service.ts's updateCommittee).
  public updateCommittee(id: string, committee: CommitteeUpdateData & Pick<CommitteeSettingsData, 'chat_webhook_url'>): Observable<Committee> {
    return this.http.put<Committee>(`/api/committees/${id}`, committee).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(id))
    );
  }

  /** Updates the writers and auditors permission lists for a committee. */
  public updateCommitteePermissions(committeeId: string, writers: CommitteeUser[], auditors: CommitteeUser[]): Observable<Committee> {
    return this.http.put<Committee>(`/api/committees/${committeeId}`, { writers, auditors }).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  /**
   * Fetches a committee by ID without updating shared service state. Shares the short-TTL
   * detail cache via {@link getCommitteeDetail} so tap-free probes (writerGuard, committee
   * sub-pages) don't duplicate an in-flight detail fetch.
   */
  public fetchCommittee(id: string): Observable<Committee> {
    return this.getCommitteeDetail(id);
  }

  // ── Sub-groups (children) ─────────────────────────────────────────────────

  /** Fetches child committees (sub-groups) of a parent committee */
  public getChildCommittees(parentUid: string): Observable<Committee[]> {
    return this.http.get<Committee[]>(`/api/committees/${parentUid}/children`).pipe(catchError(() => of([])));
  }

  // Committee Members methods
  public getCommitteeMembers(committeeId: string, params?: HttpParams): Observable<CommitteeMember[]> {
    return this.http.get<CommitteeMember[]>(`/api/committees/${committeeId}/members`, { params });
  }

  public getCommitteeMember(committeeId: string, memberId: string): Observable<CommitteeMember | null> {
    return this.http.get<CommitteeMember>(`/api/committees/${committeeId}/members/${memberId}`);
  }

  /**
   * Creates a committee member. By default the new member receives a
   * notification email; pass `options.skipNotification` to suppress it
   * (the BFF forwards it upstream as the X-Skip-Notification header).
   */
  public createCommitteeMember(
    committeeId: string,
    memberData: CreateCommitteeMemberRequest,
    options?: CreateCommitteeMemberOptions
  ): Observable<CommitteeMember> {
    const params = options?.skipNotification ? new HttpParams().set('skip_notification', 'true') : undefined;

    return this.http.post<CommitteeMember>(`/api/committees/${committeeId}/members`, memberData, { params }).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  /**
   * Adds up to 100 members in one request and returns one result per row, in submission order
   * (GH-5111). `options.skipNotification` applies to every row, as for createCommitteeMember.
   */
  public bulkCreateCommitteeMembers(
    committeeId: string,
    members: CreateCommitteeMemberRequest[],
    options?: CreateCommitteeMemberOptions
  ): Observable<CommitteeMemberBulkCreateResult> {
    const params = options?.skipNotification ? new HttpParams().set('skip_notification', 'true') : undefined;

    return this.http.post<CommitteeMemberBulkCreateResult>(`/api/committees/${encodeURIComponent(committeeId)}/members/bulk`, { members }, { params }).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  /**
   * Names for a pasted email list (#7154), at most `MEMBER_NAME_LOOKUP_MAX_EMAILS` addresses per call. Only the group's
   * writers get an answer. The addresses go in the POST body so they stay out of URLs and access logs.
   */
  public lookupMemberNames(committeeId: string, emails: string[]): Observable<CommitteeMemberNameLookupResponse> {
    return this.http
      .post<CommitteeMemberNameLookupResponse>(`/api/committees/${encodeURIComponent(committeeId)}/members/name-lookup`, {
        emails,
      } satisfies CommitteeMemberNameLookupRequest)
      .pipe(take(1));
  }

  /**
   * Finds the LF account that owns an exact primary or verified email, for the Add Member dialog's
   * typeahead (#7229). Only the group's writers get an answer. The email goes in the POST body so
   * it stays out of URLs and access logs. Any failure (403, 429, directory outage), or an answer slower
   * than `COMMITTEE_MEMBER_ACCOUNT_LOOKUP_BUDGET_MS`, degrades to `null`, so the group search results
   * still show without waiting on a slow directory.
   */
  public lookupMemberAccount(committeeId: string, email: string): Observable<UserSearchResult | null> {
    return this.http.post<CommitteeMemberAccountLookupResponse>(`/api/committees/${encodeURIComponent(committeeId)}/members/account-lookup`, { email }).pipe(
      take(1),
      timeout(COMMITTEE_MEMBER_ACCOUNT_LOOKUP_BUDGET_MS),
      map((response) => response?.result ?? null),
      catchError((error: unknown) => {
        // Status and code only — never the typed address, which the console override ships to CloudWatch.
        const status = error instanceof HttpErrorResponse ? error.status : undefined;
        const code = error instanceof HttpErrorResponse ? error.error?.code : undefined;
        console.error('Error looking up member account:', { status, code });
        return of(null);
      })
    );
  }

  public updateCommitteeMember(committeeId: string, memberId: string, memberData: Partial<CreateCommitteeMemberRequest>): Observable<CommitteeMember> {
    return this.http.put<CommitteeMember>(`/api/committees/${committeeId}/members/${memberId}`, memberData).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  public deleteCommitteeMember(committeeId: string, memberId: string): Observable<void> {
    return this.http.delete<void>(`/api/committees/${committeeId}/members/${memberId}`).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  // ── Committee Invites ───────────────────────────────────────────────────────
  // Invite-by-email add-member: lightweight invites for people who may not yet
  // have an LF account. Pending invites surface in the roster; on accept they
  // become committee members with their LFID reconciled.

  /** Fetches all invites for a committee (caller filters to pending and handles errors). */
  public getCommitteeInvites(committeeId: string, params?: HttpParams): Observable<CommitteeInvite[]> {
    return this.http.get<CommitteeInvite[]>(`/api/committees/${committeeId}/invites`, { params }).pipe(take(1));
  }

  /** Creates a single committee invite. Bulk invite fans this out one call per email. */
  public createCommitteeInvite(committeeId: string, data: CreateCommitteeInviteRequest): Observable<CommitteeInvite> {
    return this.http.post<CommitteeInvite>(`/api/committees/${committeeId}/invites`, data).pipe(take(1));
  }

  /**
   * After a direct add, asks the server to revoke this group's pending invites that belong to the same LF
   * account as an added member under another verified email (#7277). The emails go in the POST body. Any
   * failure (403, 429, directory or query outage), or an answer slower than
   * `COMMITTEE_INVITE_ACCOUNT_RECONCILE_BUDGET_MS`, resolves `null` so the dialog can warn and still close.
   */
  public reconcileAccountInvites(
    committeeId: string,
    body: CommitteeInviteAccountReconcileRequest
  ): Observable<CommitteeInviteAccountReconcileResponse | null> {
    return this.http.post<CommitteeInviteAccountReconcileResponse>(`/api/committees/${encodeURIComponent(committeeId)}/invites/account-reconcile`, body).pipe(
      take(1),
      timeout(COMMITTEE_INVITE_ACCOUNT_RECONCILE_BUDGET_MS),
      catchError((error: unknown) => {
        // Status and code only — never the addresses, which the console override ships to CloudWatch.
        const status = error instanceof HttpErrorResponse ? error.status : undefined;
        const code = error instanceof HttpErrorResponse ? error.error?.code : undefined;
        console.error('Error reconciling pending invites:', { status, code });
        return of(null);
      })
    );
  }

  /** Revokes a pending committee invite. */
  public revokeCommitteeInvite(committeeId: string, inviteId: string): Observable<void> {
    return this.http.delete<void>(`/api/committees/${committeeId}/invites/${inviteId}`).pipe(take(1));
  }

  // ── Join / Leave Methods ──────────────────────────────────────────────────

  /** Self-join an open group */
  public joinCommittee(committeeId: string, organization?: CommitteeOrganizationReference): Observable<CommitteeMember> {
    const body = organization ? { organization } : {};
    return this.http.post<CommitteeMember>(`/api/committees/${committeeId}/join`, body).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  /** Leave a group */
  public leaveCommittee(committeeId: string): Observable<void> {
    return this.http.delete<void>(`/api/committees/${committeeId}/leave`).pipe(
      take(1),
      tap(() => this.evictCommitteeDetailCache(committeeId))
    );
  }

  /** Submit a join application for a group with join_mode 'application' */
  public submitApplication(committeeId: string, message?: string, organization?: CommitteeOrganizationReference): Observable<CommitteeJoinApplication> {
    const body: CreateCommitteeJoinApplicationRequest = { message: message || '', ...(organization ? { organization } : {}) };
    return this.http.post<CommitteeJoinApplication>(`/api/committees/${committeeId}/applications`, body).pipe(take(1));
  }

  /**
   * Returns the caller's own pending join application for a committee.
   * Emits `null` when no pending application exists (404 → null).
   * Used to pre-seed application state on page load without relying on sessionStorage.
   */
  public getMyApplication(committeeId: string): Observable<CommitteeJoinApplication | null> {
    return this.http.get<CommitteeJoinApplication>(`/api/committees/${committeeId}/my-applications`).pipe(
      take(1),
      catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err)))
    );
  }

  /**
   * Returns all of the caller's own pending join applications across all committees,
   * enriched with committee display fields (name, is_foundation, project_slug).
   * Used on the My Groups page to surface the "Pending Applications" section.
   * Errors degrade to an empty array so a transient failure never breaks the My Groups load.
   */
  public getMyApplications(): Observable<MyPendingApplication[]> {
    return this.http.get<MyPendingApplication[]>('/api/committees/my-applications').pipe(
      take(1),
      catchError(() => of([] as MyPendingApplication[]))
    );
  }

  /** Withdraws the caller's own pending application; {@link submitApplication} reopens the same record. */
  public withdrawApplication(committeeId: string, applicationId: string): Observable<CommitteeJoinApplication> {
    return this.http
      .post<CommitteeJoinApplication>(`/api/committees/${encodeURIComponent(committeeId)}/applications/${encodeURIComponent(applicationId)}/withdraw`, null)
      .pipe(take(1));
  }

  /** Lists join applications for a committee (from query index). */
  public getCommitteeApplications(committeeId: string): Observable<CommitteeJoinApplication[]> {
    return this.http.get<CommitteeJoinApplication[]>(`/api/committees/${committeeId}/applications`).pipe(take(1));
  }

  /** Approves a pending join application and adds the applicant as a member. */
  public approveApplication(committeeId: string, applicationId: string, body?: ApproveCommitteeJoinApplicationRequest): Observable<CommitteeMember> {
    return this.http.post<CommitteeMember>(`/api/committees/${committeeId}/applications/${applicationId}/approve`, { notify: true, ...body }).pipe(
      take(1),
      tap(() => {
        this.evictCommitteeDetailCache(committeeId);
        // The reviewed application leaves the manager's pending actions (#6983).
        this.pendingActionsService.invalidate();
      })
    );
  }

  /** Rejects a pending join application. */
  public rejectApplication(
    committeeId: string,
    applicationId: string,
    reviewerNotes?: string,
    body?: RejectCommitteeJoinApplicationRequest
  ): Observable<CommitteeJoinApplication> {
    return this.http
      .post<CommitteeJoinApplication>(`/api/committees/${committeeId}/applications/${applicationId}/reject`, {
        notify: true,
        reviewer_notes: reviewerNotes,
        ...body,
      })
      .pipe(
        take(1),
        tap(() => this.pendingActionsService.invalidate())
      );
  }

  // ── Activity Feed (LFXV2-1707) ──────────────────────────────────────────

  /**
   * Server-merged "Recent Activity" feed for the committee Overview widget (past meetings, votes,
   * surveys, documents). Resolves to `[]` on error, matching every other Overview data source on
   * this service — a feed failure must not break the rest of the page.
   */
  public getCommitteeActivity(committeeId: string): Observable<ActivityEvent[]> {
    return this.http.get<PaginatedResponse<ActivityEvent>>(`/api/committees/${encodeURIComponent(committeeId)}/activity`).pipe(
      map((response) => response.data),
      catchError((error: HttpErrorResponse) => {
        console.error('Failed to load committee activity feed:', { status: error.status, message: error.message });
        return of([]);
      })
    );
  }

  /** One page of the activity feed; errors reach the caller so a drawer can offer a retry. */
  public getCommitteeActivityPage(committeeId: string, pageSize: number, pageToken?: string): Observable<PaginatedResponse<ActivityEvent>> {
    let params = new HttpParams().set('page_size', pageSize);
    if (pageToken) {
      params = params.set('page_token', pageToken);
    }
    return this.http.get<PaginatedResponse<ActivityEvent>>(`/api/committees/${encodeURIComponent(committeeId)}/activity`, { params }).pipe(
      catchError((error: HttpErrorResponse) => {
        console.error('Failed to load committee activity page:', { status: error.status, message: error.message });
        return throwError(() => error);
      })
    );
  }

  // ── Committee Documents ─────────────────────────────────────────────────

  public getCommitteeDocuments(committeeId: string): Observable<CommitteeDocument[]> {
    return this.http.get<CommitteeDocument[]>(`/api/committees/${committeeId}/documents`).pipe(catchError(() => of([])));
  }

  public createCommitteeDocument(committeeId: string, data: CreateCommitteeDocumentRequest): Observable<CommitteeDocument> {
    return this.http.post<CommitteeDocument>(`/api/committees/${committeeId}/documents`, data).pipe(take(1));
  }

  /**
   * Uploads a file document to a committee. Sends the raw file as the request body
   * with metadata as query params. The BFF forwards as multipart/form-data to the
   * upstream committee service.
   */
  public uploadCommitteeDocument(
    committeeId: string,
    file: File,
    metadata: { name: string; description?: string; folder_uid?: string }
  ): Observable<CommitteeDocument> {
    let params = new HttpParams()
      .set('name', metadata.name)
      .set('file_name', file.name)
      .set('content_type', file.type || 'application/octet-stream')
      .set('file_size', file.size.toString());

    if (metadata.description) {
      params = params.set('description', metadata.description);
    }
    if (metadata.folder_uid) {
      params = params.set('folder_uid', metadata.folder_uid);
    }

    return this.uploadQueue.schedule(file.size, () =>
      this.http
        .post<CommitteeDocument>(`/api/committees/${committeeId}/documents/upload`, file, {
          headers: new HttpHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
          params,
        })
        .pipe(take(1))
    );
  }

  public deleteCommitteeDocument(committeeId: string, documentId: string, documentType: CommitteeDocumentType): Observable<void> {
    const params = new HttpParams().set('type', documentType);
    return this.http.delete<void>(`/api/committees/${committeeId}/documents/${documentId}`, { params }).pipe(take(1));
  }

  /**
   * Renames and/or moves a group folder, link or uploaded file. `parent_uid: null` moves it to the root; a field left out is
   * left as it is. The BFF answers 409 when another document in the group already has the name.
   */
  public updateCommitteeDocument(
    committeeId: string,
    documentId: string,
    documentType: CommitteeDocumentType,
    changes: UpdateDocumentRequest
  ): Observable<CommitteeDocument> {
    const params = new HttpParams().set('type', documentType);
    return this.http
      .patch<CommitteeDocument>(`/api/committees/${encodeURIComponent(committeeId)}/documents/${encodeURIComponent(documentId)}`, changes, { params })
      .pipe(take(1));
  }

  // ── My Committees ─────────────────────────────────────────────────────────

  /**
   * Get committees for the current user, optionally scoped to a project or foundation.
   *
   * - `projectUid` scopes to memberships under a single project.
   * - `foundationUid` scopes to memberships under a foundation (and its sub-projects).
   *
   * Pass neither to fetch the full cross-project set (used by cross-project pages).
   * If both are provided, `projectUid` takes precedence and `foundationUid` is ignored.
   */
  public getMyCommittees(projectUid?: string, foundationUid?: string): Observable<MyCommittee[]> {
    let params = new HttpParams();
    if (projectUid) {
      params = params.set('project_uid', projectUid);
    } else if (foundationUid) {
      params = params.set('foundation_uid', foundationUid);
    }
    return this.http.get<MyCommittee[]>('/api/committees/my-committees', { params }).pipe(
      catchError((error: HttpErrorResponse) => {
        // Narrow status/message only — see getCommitteeEngagement above (dealako review, LFXV2-1705).
        console.error('Failed to load my committees:', error.status, error.message);
        return of([]);
      })
    );
  }

  /** The caller's groups across every project, like {@link getMyCommittees}, but a failed request errors so the caller can show a failure state. */
  public getMyCommitteesOrError(): Observable<MyCommittee[]> {
    return this.http.get<MyCommittee[]>('/api/committees/my-committees');
  }

  /** Lightweight alternative to {@link getMyCommittees} — returns only UIDs. Use when only set-membership checks (e.g. member badges) are needed. */
  public getMyCommitteeUids(projectUid?: string): Observable<string[]> {
    let params = new HttpParams();
    if (projectUid) {
      params = params.set('project_uid', projectUid);
    }
    return this.http.get<string[]>('/api/committees/my-committee-uids', { params }).pipe(catchError(() => of([])));
  }

  private lookupCommitteeDetailCache(id: string): { observable: Observable<Committee>; cachedAt: number } | undefined {
    const exact = this.committeeDetailCache.get(id);
    if (exact) {
      return exact;
    }
    const lower = id.toLowerCase();
    return lower === id ? undefined : this.committeeDetailCache.get(lower);
  }

  /**
   * Points the UID and vanity slug at the same cache entry as `requestId` so a later write
   * that only knows the UID still evicts the slug-keyed load (GH-2072).
   */
  private aliasCommitteeDetailCache(requestId: string, committee: Committee): void {
    const entry = this.committeeDetailCache.get(requestId);
    if (!entry) {
      return;
    }
    // `:aud`-suffixed requests alias under suffixed keys only — the two caller-scoped variants
    // stay distinct cache entries (GH-2407).
    const suffix = requestId.endsWith(':aud') ? ':aud' : '';
    this.committeeDetailCache.set(`${committee.uid}${suffix}`, entry);
    const slug = committee.sso_group_name?.trim();
    if (!slug) {
      return;
    }
    this.committeeDetailCache.set(`${slug}${suffix}`, entry);
    const lower = slug.toLowerCase();
    if (lower !== slug) {
      this.committeeDetailCache.set(`${lower}${suffix}`, entry);
    }
  }

  /**
   * Drops every cache key that aliases the same in-flight/cached detail observable —
   * the route slug and the UID must evict together so a write keyed by UID cannot leave a
   * stale slug entry for the next refresh (GH-2072). A bare-id eviction also drops the `:aud`
   * variant's alias group (GH-2407).
   */
  private evictCommitteeDetailCache(id: string): void {
    // Writes only know the bare id — also drop the `:aud` variant's alias group (GH-2407), or a
    // post-write read could replay the stale auditor-scoped payload until the TTL expires.
    const observables = new Set(
      [this.lookupCommitteeDetailCache(id), this.lookupCommitteeDetailCache(`${id}:aud`)]
        .filter((entry) => entry !== undefined)
        .map((entry) => entry.observable)
    );
    if (observables.size === 0) {
      this.committeeDetailCache.delete(id);
      this.committeeDetailCache.delete(`${id}:aud`);
      return;
    }
    for (const [key, value] of this.committeeDetailCache) {
      if (observables.has(value.observable)) {
        this.committeeDetailCache.delete(key);
      }
    }
  }

  private pruneExpiredCommitteeDetailCache(): void {
    const now = Date.now();
    for (const [key, entry] of this.committeeDetailCache) {
      if (now - entry.cachedAt >= COMMITTEE_DETAIL_CACHE_TTL_MS) {
        this.committeeDetailCache.delete(key);
      }
    }
  }
}
