// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import {
  CreateGroupsIOServiceRequest,
  CreateMailingListMemberRequest,
  CreateMailingListRequest,
  GroupsIOArtifact,
  GroupsIOMailingList,
  GroupsIOMemberResponse,
  GroupsIOService,
  InheritedGroupsIOService,
  MailingListMember,
  MyDocumentItem,
  MyMailingList,
  PendingSelfMembership,
  QueryServiceCountResponse,
  SyncApplyJobStatus,
  SyncApplyRequest,
  SyncDiffJobStatus,
  SyncJobStart,
  UpdateMailingListArtifactRequest,
  UpdateMailingListMemberRequest,
} from '@lfx-one/shared/interfaces';
import {
  HTTP_HEADERS,
  MAILING_LIST_DETAIL_CACHE_TTL_MS,
  MY_MAILING_LISTS_CACHE_TTL_MS,
  MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER,
  MY_MAILING_LISTS_PENDING_WRITE_MAX_AGE_MS,
  MY_MAILING_LISTS_WRITE_SETTLE_MS,
} from '@lfx-one/shared/constants';
import { MailingListMemberDeliveryMode, MailingListMemberModStatus, MailingListSyncDirection } from '@lfx-one/shared/enums';
import { map, Observable, shareReplay, take, tap } from 'rxjs';

/**
 * Service for managing mailing list data
 * @description Fetches mailing list data from the API
 */
@Injectable({
  providedIn: 'root',
})
export class MailingListService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api/mailing-lists';
  private readonly mailingListDetailCache = new Map<string, { observable: Observable<GroupsIOMailingList>; cachedAt: number }>();
  // Per list: the row for a confirmed Join, or the exact member UID removed by Leave, with the time it was recorded.
  private readonly pendingSelfMemberships = signal<ReadonlyMap<string, PendingSelfMembership>>(new Map());
  private myMailingListsCache: { observable: Observable<MyMailingList[]>; cachedAt: number } | null = null;
  private myMailingListsLastWriteAt = Number.NEGATIVE_INFINITY;

  public getMailingListsByProject(projectUid: string): Observable<GroupsIOMailingList[]> {
    const params = new HttpParams().set('tags', `project_uid:${projectUid}`);
    return this.http.get<GroupsIOMailingList[]>(this.baseUrl, { params });
  }

  public getMailingListsByCommittee(committeeUid: string): Observable<GroupsIOMailingList[]> {
    const params = new HttpParams().set('tags', `committee_uid:${committeeUid}`);
    return this.http.get<GroupsIOMailingList[]>(this.baseUrl, { params });
  }

  public getMailingLists(): Observable<GroupsIOMailingList[]> {
    return this.http.get<GroupsIOMailingList[]>(this.baseUrl);
  }

  /**
   * No `catchError` here — the dashboard's `myMailingListsError` signal is the error handler for
   * this stream (GH-2984 review); swallowing it here would make that signal permanently dead.
   *
   * Single-entry short-TTL cache shared by every lens (#6982). Writes evict it, as do failed reads
   * and responses with failed enrichment. `skipCache` forces a fresh fetch.
   * The write-settle window covers general edits and syncs. A successful self-service Join or Leave
   * additionally stays out of the cache until a fresh indexed response agrees with the write.
   */
  public getMyMailingLists(options?: { skipCache?: boolean }): Observable<MyMailingList[]> {
    const cached = this.myMailingListsCache;
    const fetchedAfterWriteSettled = !!cached && cached.cachedAt - this.myMailingListsLastWriteAt >= MY_MAILING_LISTS_WRITE_SETTLE_MS;
    if (!options?.skipCache && cached && fetchedAfterWriteSettled && Date.now() - cached.cachedAt < MY_MAILING_LISTS_CACHE_TTL_MS) {
      return cached.observable;
    }
    const request$: Observable<MyMailingList[]> = this.http
      .get<MyMailingList[]>(`${this.baseUrl}/my-mailing-lists`, {
        observe: 'response',
        transferCache: { includeHeaders: [MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER] },
      })
      .pipe(
        tap({
          next: (response) => {
            // Ignore responses from reads replaced or invalidated after they started.
            if (this.myMailingListsCache?.observable !== request$) return;
            const confirmed = response.body !== null && this.reconcileSelfMemberships(response.body);
            if (!confirmed || response.headers.get(MY_MAILING_LISTS_ENRICHMENT_FAILED_HEADER) === 'true') {
              evictIfCurrent();
            }
          },
          error: () => evictIfCurrent(),
        }),
        map((response) => response.body ?? []),
        shareReplay(1)
      );
    const evictIfCurrent = (): void => {
      // A stale request must not evict a newer result.
      if (this.myMailingListsCache?.observable === request$) {
        this.myMailingListsCache = null;
      }
    };
    this.myMailingListsCache = { observable: request$, cachedAt: Date.now() };
    return request$;
  }

  /** A removed record may still hide another subscription in the index. */
  public isSelfLeavePending(listUid: string): boolean {
    const pending = this.pendingSelfMemberships().get(listUid);
    return !!pending && !this.isPendingWriteExpired(pending) && typeof pending.change === 'string';
  }

  /** Apply confirmed local writes while the query-service index catches up. */
  public withPendingSelfMemberships(lists: MyMailingList[]): MyMailingList[] {
    const pending = this.pendingSelfMemberships();
    if (pending.size === 0) return lists;

    const rows = new Map(lists.map((list) => [list.uid, list]));
    for (const [uid, entry] of pending) {
      if (this.isPendingWriteExpired(entry)) continue;
      const { change } = entry;
      const indexed = rows.get(uid);
      if (typeof change === 'string') {
        if (indexed?.my_member_uid === change) rows.delete(uid);
      } else if (indexed?.my_member_uid !== change.my_member_uid) {
        // Do not expose Leave for the synthesized row: the server needs an indexed member UID.
        rows.set(uid, { ...change, my_member_uid: undefined });
      }
    }
    return [...rows.values()];
  }

  /**
   * Short-TTL detail cache so the writerGuard probe and the manage-page load share one request (GH-1567).
   * Evicts on errors, list edits, member writes and finished sync applies; `skipCache` forces a fresh fetch.
   */
  public getMailingList(uid: string, options?: { skipCache?: boolean }): Observable<GroupsIOMailingList> {
    const cached = this.mailingListDetailCache.get(uid);
    if (!options?.skipCache && cached && Date.now() - cached.cachedAt < MAILING_LIST_DETAIL_CACHE_TTL_MS) {
      return cached.observable;
    }
    if (cached) {
      this.mailingListDetailCache.delete(uid);
    }
    const request$ = this.http
      .get<GroupsIOMailingList>(`${this.baseUrl}/${uid}`)
      .pipe(tap({ error: () => this.mailingListDetailCache.delete(uid) }), shareReplay(1));
    this.pruneExpiredMailingListDetailCache();
    this.mailingListDetailCache.set(uid, { observable: request$, cachedAt: Date.now() });
    return request$;
  }

  public getMailingListsCount(query?: Record<string, string>): Observable<number> {
    let params = new HttpParams();
    if (query) {
      Object.entries(query).forEach(([key, value]) => {
        params = params.set(key, value);
      });
    }
    return this.http.get<QueryServiceCountResponse>(`${this.baseUrl}/count`, { params }).pipe(map((response) => response.count));
  }

  public createMailingList(data: CreateMailingListRequest): Observable<GroupsIOMailingList> {
    return this.http.post<GroupsIOMailingList>(this.baseUrl, data).pipe(take(1));
  }

  /**
   * Reads a mailing list for an edit: a plain uncached read that also returns the ETag the edit must send back as `If-Match`.
   * Cached reads never carry one (the ETag costs an extra upstream read), so an editor that wants the guard reads through here.
   */
  public getMailingListForEdit(uid: string): Observable<{ mailingList: GroupsIOMailingList; etag: string | null }> {
    return this.http
      .get<GroupsIOMailingList>(`${this.baseUrl}/${encodeURIComponent(uid)}`, { params: { include_etag: 'true' }, observe: 'response' })
      .pipe(map((response) => ({ mailingList: response.body as GroupsIOMailingList, etag: this.strongEtag(response.headers.get(HTTP_HEADERS.ETAG)) })));
  }

  /** `ifMatch` is the ETag the editor's record was read with; null/absent leaves the update unconditional (upstream sent no ETag). */
  public updateMailingList(uid: string, data: Partial<CreateMailingListRequest>, ifMatch: string | null = null): Observable<GroupsIOMailingList> {
    return this.http.put<GroupsIOMailingList>(`${this.baseUrl}/${uid}`, data, { headers: this.ifMatchHeaders(ifMatch) }).pipe(
      take(1),
      tap(() => this.evictMailingListCaches(uid))
    );
  }

  /**
   * Starts an async sync-diff job and returns its ID immediately. Poll with {@link getSyncDiffStatus}.
   * `direction` is required when the list's `sync_mode` is `manual`/unset, rejected for an auto_* list.
   */
  public startSyncDiff(mailingListId: string, direction?: MailingListSyncDirection): Observable<SyncJobStart> {
    const params = direction ? new HttpParams().set('direction', direction) : undefined;
    return this.http.post<SyncJobStart>(`${this.baseUrl}/${mailingListId}/sync-diff/start`, {}, { params }).pipe(take(1));
  }

  /** Fetches the current progress/result of a sync-diff job started via {@link startSyncDiff}. `direction` must match the value passed to `startSyncDiff` for this job. */
  public getSyncDiffStatus(mailingListId: string, jobId: string, direction?: MailingListSyncDirection): Observable<SyncDiffJobStatus> {
    const params = direction ? new HttpParams().set('direction', direction) : undefined;
    return this.http.get<SyncDiffJobStatus>(`${this.baseUrl}/${mailingListId}/sync-diff/${jobId}/status`, { params });
  }

  /** Starts an async sync-apply job for an admin-approved subset of a sync-diff's adds/removes. Poll with {@link getSyncApplyStatus}. */
  public startSyncApply(mailingListId: string, data: SyncApplyRequest): Observable<SyncJobStart> {
    return this.http.post<SyncJobStart>(`${this.baseUrl}/${mailingListId}/sync-apply/start`, data).pipe(take(1));
  }

  /** Fetches the sync-apply job status. Evicts list and membership caches on terminal results, which may include partial writes. */
  public getSyncApplyStatus(mailingListId: string, jobId: string): Observable<SyncApplyJobStatus> {
    return this.http.get<SyncApplyJobStatus>(`${this.baseUrl}/${mailingListId}/sync-apply/${jobId}/status`).pipe(
      tap((status) => {
        if (status.status === 'completed' || status.status === 'failed') {
          this.evictMailingListCaches(mailingListId);
        }
      })
    );
  }

  public getServicesByProject(projectUid: string): Observable<GroupsIOService[]> {
    const params = new HttpParams().set('tags', `project_uid:${projectUid}`);

    return this.http.get<GroupsIOService[]>(`${this.baseUrl}/services`, { params });
  }

  /** Services a project can attach lists to through its parent project, resolved server-side for project writers. */
  public getInheritedServices(projectUid: string): Observable<InheritedGroupsIOService[]> {
    const params = new HttpParams().set('project_uid', projectUid);

    return this.http.get<InheritedGroupsIOService[]>(`${this.baseUrl}/services/inherited`, { params });
  }

  public createService(data: CreateGroupsIOServiceRequest): Observable<GroupsIOService> {
    return this.http.post<GroupsIOService>(`${this.baseUrl}/services`, data).pipe(take(1));
  }

  public getMembers(mailingListId: string): Observable<MailingListMember[]> {
    return this.http.get<MailingListMember[]>(`${this.baseUrl}/${mailingListId}/members`);
  }

  public getMembersCount(mailingListId: string): Observable<number> {
    return this.http.get<QueryServiceCountResponse>(`${this.baseUrl}/${mailingListId}/members/count`).pipe(map((response) => response.count));
  }

  public getMember(mailingListId: string, memberId: string): Observable<MailingListMember> {
    return this.http.get<MailingListMember>(`${this.baseUrl}/${mailingListId}/members/${memberId}`);
  }

  public joinMailingList(list: GroupsIOMailingList, data: CreateMailingListMemberRequest): Observable<MailingListMember> {
    return this.createMember(list.uid, data).pipe(
      tap((member) =>
        this.recordSelfMembership(list.uid, {
          ...list,
          my_member_uid: member.uid,
          my_delivery_mode: member.delivery_mode || MailingListMemberDeliveryMode.NORMAL,
          my_mod_status: member.mod_status || MailingListMemberModStatus.NONE,
        })
      )
    );
  }

  public leaveMailingList(mailingListId: string, memberId: string): Observable<void> {
    return this.deleteMember(mailingListId, memberId).pipe(tap(() => this.recordSelfMembership(mailingListId, memberId)));
  }

  public createMember(mailingListId: string, data: CreateMailingListMemberRequest): Observable<MailingListMember> {
    return this.http.post<GroupsIOMemberResponse>(`${this.baseUrl}/${mailingListId}/members`, data).pipe(
      take(1),
      map(({ id, ...member }) => ({ ...member, uid: id, mailing_list_uid: mailingListId })),
      tap(() => this.evictMailingListCaches(mailingListId))
    );
  }

  /** Reads a member for an edit, with the ETag the update must send back as `If-Match` (null when upstream sent none). */
  public getMemberForEdit(mailingListId: string, memberId: string): Observable<{ member: MailingListMember; etag: string | null }> {
    return this.http
      .get<MailingListMember>(`${this.baseUrl}/${encodeURIComponent(mailingListId)}/members/${encodeURIComponent(memberId)}`, { observe: 'response' })
      .pipe(map((response) => ({ member: response.body as MailingListMember, etag: this.strongEtag(response.headers.get(HTTP_HEADERS.ETAG)) })));
  }

  public updateMember(
    mailingListId: string,
    memberId: string,
    data: UpdateMailingListMemberRequest,
    ifMatch: string | null = null
  ): Observable<MailingListMember> {
    return this.http.put<MailingListMember>(`${this.baseUrl}/${mailingListId}/members/${memberId}`, data, { headers: this.ifMatchHeaders(ifMatch) }).pipe(
      take(1),
      tap(() => this.evictMailingListCaches(mailingListId))
    );
  }

  /** Lists the documents (files and links) shared on the list, without the ones removed from LFX. */
  public getArtifacts(mailingListId: string): Observable<MyDocumentItem[]> {
    return this.http.get<MyDocumentItem[]>(`${this.baseUrl}/${encodeURIComponent(mailingListId)}/artifacts`).pipe(take(1));
  }

  /** Sets the display name of a document shared on the list. The Groups.io filename or link is never changed. */
  public updateArtifact(mailingListId: string, artifactId: string, data: UpdateMailingListArtifactRequest): Observable<GroupsIOArtifact> {
    return this.http
      .put<GroupsIOArtifact>(`${this.baseUrl}/${encodeURIComponent(mailingListId)}/artifacts/${encodeURIComponent(artifactId)}`, data)
      .pipe(take(1));
  }

  /** Removes a document shared on the list from LFX. The message in Groups.io is untouched. */
  public deleteArtifact(mailingListId: string, artifactId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(mailingListId)}/artifacts/${encodeURIComponent(artifactId)}`).pipe(take(1));
  }

  public deleteMember(mailingListId: string, memberId: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${mailingListId}/members/${memberId}`).pipe(
      take(1),
      tap(() => {
        this.evictMailingListCaches(mailingListId);
        const pending = this.pendingSelfMemberships().get(mailingListId)?.change;
        if (typeof pending === 'object' && pending.my_member_uid === memberId) {
          this.recordSelfMembership(mailingListId, memberId);
        }
      })
    );
  }

  private recordSelfMembership(uid: string, change: MyMailingList | string): void {
    this.pendingSelfMemberships.update((pending) => new Map(pending).set(uid, { change, at: Date.now() }));
  }

  /**
   * An unconfirmable Join would otherwise keep the cache evicted and a phantom row visible for the
   * lifetime of the service instance, so a pending write stops applying once it is this old.
   */
  private isPendingWriteExpired(pending: PendingSelfMembership): boolean {
    return Date.now() - pending.at >= MY_MAILING_LISTS_PENDING_WRITE_MAX_AGE_MS;
  }

  private reconcileSelfMemberships(lists: MyMailingList[]): boolean {
    const pending = this.pendingSelfMemberships();
    if (pending.size === 0) return true;

    const indexed = new Map(lists.map((list) => [list.uid, list]));
    const unsettled = new Map(pending);
    for (const [uid, entry] of pending) {
      const { change } = entry;
      const row = indexed.get(uid);
      // A different member record can still represent a subscription after we leave the selected one.
      const confirmed = typeof change === 'string' ? row?.my_member_uid !== change : row?.my_member_uid === change.my_member_uid;
      if (confirmed || this.isPendingWriteExpired(entry)) unsettled.delete(uid);
    }
    if (unsettled.size !== pending.size) this.pendingSelfMemberships.set(unsettled);
    return unsettled.size === 0;
  }

  /** Both reads include data that list edits or membership changes can invalidate (#6982). */
  private evictMailingListCaches(mailingListId: string): void {
    this.mailingListDetailCache.delete(mailingListId);
    this.myMailingListsCache = null;
    this.myMailingListsLastWriteAt = Date.now();
  }

  private pruneExpiredMailingListDetailCache(): void {
    const now = Date.now();
    for (const [key, entry] of this.mailingListDetailCache) {
      if (now - entry.cachedAt >= MAILING_LIST_DETAIL_CACHE_TTL_MS) {
        this.mailingListDetailCache.delete(key);
      }
    }
  }

  /** A weak `W/"…"` value is Express's body hash, not a revision, so it can never guard a write. */
  private strongEtag(etag: string | null): string | null {
    return etag && !etag.startsWith('W/') ? etag : null;
  }

  /** `0` is a real revision, so only a missing ETag omits the header. */
  private ifMatchHeaders(etag: string | null): HttpHeaders | undefined {
    const value = etag?.trim();
    return value && !value.startsWith('W/') ? new HttpHeaders({ [HTTP_HEADERS.IF_MATCH]: value }) : undefined;
  }
}
