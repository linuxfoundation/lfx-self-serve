// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal, WritableSignal } from '@angular/core';
import { WRITER_SUMMARY_TIMEOUT_MS } from '@lfx-one/shared/constants';
import {
  CreateProjectDocumentRequest,
  PendingActionItem,
  Project,
  ProjectDocument,
  ProjectDocumentType,
  UpdateDocumentRequest,
  UpdateFormationRecordRequest,
  WriterSummary,
} from '@lfx-one/shared/interfaces';
import { BehaviorSubject, catchError, map, Observable, of, shareReplay, take, tap, throwError, timeout } from 'rxjs';

import { retryTransientHttpError } from '@shared/utils/http-error.utils';
import { UploadQueueService } from './upload-queue.service';

@Injectable({
  providedIn: 'root',
})
export class ProjectService {
  public project: WritableSignal<Project | null> = signal(null);
  public project$: BehaviorSubject<Project | null> = new BehaviorSubject<Project | null>(null);

  private readonly http = inject(HttpClient);
  private readonly uploadQueue = inject(UploadQueueService);
  private readonly projectCache = new Map<string, Observable<Project | null>>();
  private readonly strictProjectCache = new Map<string, Observable<Project>>();
  private readonly projectsCache = new Map<string, Observable<Project[]>>();
  private slugsCache$: Observable<string[] | null> | null = null;

  /**
   * Uncached read of a project's current record for the formation edit drawer (#5134) — it must
   * show what is stored now, not a session-pinned copy, and errors surface to the caller.
   */
  public getProjectRecord(uid: string): Observable<Project> {
    return this.http.get<Project>(`/api/projects/${encodeURIComponent(uid)}`).pipe(
      catchError((error) => {
        console.error('Failed to fetch project record:', error);
        return throwError(() => error);
      })
    );
  }

  /**
   * Changes a project's stage / legal-entity fields (#5134). Only the keys in `request` change
   * upstream. Drops this service's cached copies of the project so the next read reflects the write.
   */
  public updateFormationRecord(uid: string, request: UpdateFormationRecordRequest): Observable<Project> {
    return this.http.put<Project>(`/api/projects/${encodeURIComponent(uid)}/formation-record`, request).pipe(
      tap(() => {
        this.evictProjectCaches();
      })
    );
  }

  public getProjects(params?: HttpParams): Observable<Project[]> {
    const cacheKey = params?.toString() || '';
    if (!this.projectsCache.has(cacheKey)) {
      // shareReplay(1) pins whatever lands here for the rest of the session — every caller shares
      // this cache key. One retry, transient errors only (isTransientHttpError), so a
      // session-expiry/permission 4xx fails fast instead of doubling the wait before the
      // fallback. On failure, evict the key rather than caching `[]`: the retry only lowers how
      // often a stuck cache happens, it can't rule it out.
      const projects$ = this.http.get<Project[]>('/api/projects', { params }).pipe(
        retryTransientHttpError(),
        catchError((error) => {
          console.error('Failed to fetch projects:', error);
          this.projectsCache.delete(cacheKey);
          return of([]);
        }),
        shareReplay(1)
      );
      this.projectsCache.set(cacheKey, projects$);
    }
    return this.projectsCache.get(cacheKey)!;
  }

  /**
   * Fetches project slugs without access-check overhead. Use when only slugs are needed
   * (e.g. membership checks) — skips the OpenFGA POST that getProjects() incurs.
   * Cached for the session lifetime; evicted on error so a failed fetch is retryable.
   */
  public getProjectSlugs(): Observable<string[] | null> {
    if (!this.slugsCache$) {
      this.slugsCache$ = this.http.get<string[]>('/api/projects/slugs').pipe(
        retryTransientHttpError(),
        // Evict the cache entry before catchError converts the error to of(null), so a
        // future caller gets a fresh HTTP attempt instead of the pinned null result.
        tap({ error: () => (this.slugsCache$ = null) }),
        catchError((error) => {
          console.error('Failed to fetch project slugs:', error);
          // Return null rather than [] so callers can distinguish "fetch failed, skip
          // LFX filter" from "fetch succeeded, no LFX projects" — an empty array would
          // make the component filter out all CDP affiliations as non-LFX contributions.
          return of(null);
        }),
        shareReplay(1)
      );
    }
    return this.slugsCache$;
  }

  /**
   * Fail-closed on error: emits `null` (grants nothing), which `WriterGrantsService` surfaces as a
   * failed lookup the menu can offer to retry, rather than as "no writer grants". One retry, transient errors only — this is the
   * only writer-grant lookup on bootstrap (LFXV2-2857, #6419): the server returns the complete answer,
   * inherited grants included, so a bare blip shouldn't leave the caller's lens set narrowed.
   *
   * `timeout()` sits downstream of `retryTransientHttpError()` in the pipe, so the attempt, the
   * retry delay, and the retried attempt all share one `WRITER_SUMMARY_TIMEOUT_MS` budget rather
   * than each attempt getting its own — a transient failure followed by a stalled retry still
   * fails closed at that one bound, instead of running up to roughly twice it. That bound matters:
   * `WriterGrantsService.summaryResolved` waits for this call to settle, so an unbounded hang here
   * would leave consumers that decide "no access" pending for the whole session.
   */
  public getWriterSummary(): Observable<WriterSummary | null> {
    return this.http.get<WriterSummary>('/api/projects/writer-summary').pipe(
      retryTransientHttpError(),
      timeout(WRITER_SUMMARY_TIMEOUT_MS),
      catchError((error) => {
        console.error('Failed to fetch writer summary:', error);
        // null rather than two `false` grants, so the caller can tell "couldn't check" from "none".
        return of(null);
      })
    );
  }

  /**
   * Fetches a project by slug OR uid — the BFF `GET /api/projects/:slug` route sniffs UUIDs and
   * resolves them via getProjectById, so callers holding either identifier can use this method.
   * Note the two identifiers cache under separate keys for the same project.
   * `strictWriter` opts into a failure-preserving writer check, isolated from ordinary cached
   * lookups. A failed check emits null and evicts the entry, so the caller can offer a retry.
   */
  public getProject(
    slugOrUid: string,
    current: boolean = true,
    options?: { meetingCoordinator?: boolean; auditor?: boolean; strictWriter?: boolean }
  ): Observable<Project | null> {
    const cacheKey = `${slugOrUid}:${current}${this.roleCheckCacheSuffix(options)}`;
    if (!this.projectCache.has(cacheKey)) {
      const params = this.buildRoleCheckParams(options);
      const project$ = this.http.get<Project>(`/api/projects/${slugOrUid}`, { params }).pipe(
        // Evict on source error, before catchError/shareReplay: shareReplay keeps its source
        // subscription alive after downstream unsubscribes (refCount: false), so a canceled
        // navigation can let the request fail with zero subscribers — a downstream eviction
        // tap would never run and the entry would replay the catchError'd null to the next
        // lookup instead of retrying (matches the meeting and mailing-list detail caches).
        tap({ error: () => this.projectCache.delete(cacheKey) }),
        catchError((error) => {
          console.error('Failed to fetch project:', error);
          return of(null);
        }),
        // Same failed-role-check eviction as getProjectStrict, upstream of shareReplay so a canceled
        // navigation still evicts — a pinned blip would otherwise replay access-lost all session.
        tap((project) => {
          if (project !== null && this.roleCheckFailed(project, options)) {
            this.projectCache.delete(cacheKey);
          }
        }),
        shareReplay(1),
        tap((project) => {
          if (current) {
            this.project$.next(project);
            this.project.set(project);
          }
          // null only ever comes from the catchError above — evict failures so the next
          // caller retries instead of replaying a transient error for the rest of the
          // session (GH-1570: a poisoned entry would pin the newsletter guard and route
          // reconciliation to a stale context). Concurrent subscribers still share this
          // emission; only future lookups re-fetch.
          if (!project) {
            this.projectCache.delete(cacheKey);
          }
        })
      );
      this.projectCache.set(cacheKey, project$);
    }
    return this.projectCache.get(cacheKey)!;
  }

  /**
   * Slug-or-uid lookup that propagates HTTP failures instead of mapping them to null,
   * for callers that must distinguish a missing project (400/404) from an upstream
   * outage (5xx) — e.g. the newsletter reader's SSR 404 signaling, the newsletter
   * access guard's confirmed-missing degradation (GH-1570), and writerGuard's
   * transient-vs-denial classification (GH-2176). shareReplay-cached like
   * getProject so a deep link's stacked callers (the guard's mount- and child-route
   * invocations, then route reconciliation) share one request per identifier; the
   * entry evicts on error so a transient failure retries on the next lookup instead
   * of replaying for the session. Cached separately from getProject's null-mapping
   * entries and side-effect free (does not touch the active-project state). Note the
   * slug and uid forms cache under separate keys for the same project.
   * `options` mirrors getProject's role-check query params, with matching `:mc`/`:aud`
   * cache-key suffixes so a role-scoped entry never collides with the plain one.
   */
  public getProjectStrict(slugOrUid: string, options?: { meetingCoordinator?: boolean; auditor?: boolean; strictWriter?: boolean }): Observable<Project> {
    const cacheKey = `${slugOrUid}${this.roleCheckCacheSuffix(options)}`;
    if (!this.strictProjectCache.has(cacheKey)) {
      const params = this.buildRoleCheckParams(options);
      const project$ = this.http.get<Project>(`/api/projects/${encodeURIComponent(slugOrUid)}`, { params }).pipe(
        // Evict on source error, before shareReplay pins it — shareReplay keeps its source
        // subscription alive after downstream unsubscribes (refCount: false), so a canceled
        // navigation could otherwise pin the error for the session (same race as getProject).
        tap({ error: () => this.strictProjectCache.delete(cacheKey) }),
        // Evict the failed-role-check shape (a requested field absent on HTTP 200), or the cache
        // replays the blip all session and the guard's "try again" can't succeed.
        tap((project) => {
          if (this.roleCheckFailed(project, options)) {
            this.strictProjectCache.delete(cacheKey);
          }
        }),
        shareReplay(1)
      );
      this.strictProjectCache.set(cacheKey, project$);
    }
    return this.strictProjectCache.get(cacheKey)!;
  }

  public getProjectSfid(uid: string): Observable<string | null> {
    return this.http.get<{ sfid: string | null }>(`/api/projects/${encodeURIComponent(uid)}/sfid`).pipe(
      map((res) => res.sfid ?? null),
      catchError((error) => {
        console.error('Failed to fetch project sfid:', error);
        return of(null);
      })
    );
  }

  public searchProjects(query: string): Observable<Project[]> {
    const params = new HttpParams().set('q', query);

    return this.http.get<Project[]>('/api/projects/search', { params }).pipe(
      catchError((error) => {
        console.error('Failed to search projects:', error);
        return of([]);
      })
    );
  }

  /**
   * Get pending action surveys for the current user
   * @param projectSlug - Project slug to filter surveys
   * @returns Observable of pending action items with survey links
   */
  public getPendingActionSurveys(projectSlug: string): Observable<PendingActionItem[]> {
    const params = new HttpParams().set('projectSlug', projectSlug);

    return this.http.get<PendingActionItem[]>('/api/projects/pending-action-surveys', { params }).pipe(
      catchError((error) => {
        console.error('Failed to fetch pending action surveys:', error);
        return of([]);
      })
    );
  }

  /**
   * Get all pending actions (surveys + meetings + votes + RSVPs) for the current user.
   * Omit all arguments to run unscoped across all of the user's FGA grants (Me-lens — one
   * request instead of N project-scoped fan-outs). Provide `projectSlug` and `projectUid` to
   * scope to a single project (project/foundation-lens dashboards).
   * @param projectSlug - Optional project slug for survey filtering
   * @param projectUid - Optional project UID for meeting/vote filtering
   * @param persona - Optional persona for telemetry (no longer drives behavior)
   * @returns Observable of pending action items
   */
  public getPendingActions(projectSlug?: string, projectUid?: string, persona?: string): Observable<PendingActionItem[]> {
    let params = new HttpParams();
    if (projectSlug) params = params.set('projectSlug', projectSlug);
    if (projectUid) params = params.set('projectUid', projectUid);
    if (persona) params = params.set('persona', persona);

    return this.http.get<PendingActionItem[]>('/api/user/pending-actions', { params }).pipe(
      catchError((error) => {
        console.error('Failed to fetch pending actions:', error);
        return of([]);
      })
    );
  }

  // ── Project Documents ─────────────────────────────────────────────────────

  public getProjectDocuments(projectUid: string): Observable<ProjectDocument[]> {
    return this.http.get<ProjectDocument[]>(`/api/projects/${projectUid}/documents`).pipe(
      catchError((error) => {
        console.error('Failed to fetch project documents:', error);
        return of([]);
      })
    );
  }

  public createProjectDocument(projectUid: string, data: CreateProjectDocumentRequest): Observable<ProjectDocument> {
    return this.http.post<ProjectDocument>(`/api/projects/${projectUid}/documents`, data).pipe(take(1));
  }

  /**
   * Uploads a file document to a project. Sends the raw file as the request body
   * with metadata as query params. The BFF forwards as multipart/form-data to the
   * upstream project service.
   */
  public uploadProjectDocument(
    projectUid: string,
    file: File,
    metadata: { name: string; description?: string; folder_uid?: string }
  ): Observable<ProjectDocument> {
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
        .post<ProjectDocument>(`/api/projects/${projectUid}/documents/upload`, file, {
          headers: new HttpHeaders({ 'Content-Type': file.type || 'application/octet-stream' }),
          params,
        })
        .pipe(take(1))
    );
  }

  /**
   * Deletes a project folder, link or uploaded file. A folder must be empty: the BFF answers 409
   * (`FOLDER_NOT_EMPTY`) when it still holds documents.
   */
  public deleteProjectDocument(projectUid: string, documentId: string, documentType: ProjectDocumentType): Observable<void> {
    const params = new HttpParams().set('type', documentType);
    return this.http.delete<void>(`/api/projects/${projectUid}/documents/${documentId}`, { params }).pipe(take(1));
  }

  /**
   * Renames and/or moves a project folder, link or uploaded file. `parent_uid: null` moves it to the root; a field left out is
   * left as it is. The BFF answers 409 when another document in the project already has the name.
   */
  public updateProjectDocument(
    projectUid: string,
    documentId: string,
    documentType: ProjectDocumentType,
    changes: UpdateDocumentRequest
  ): Observable<ProjectDocument> {
    const params = new HttpParams().set('type', documentType);
    return this.http
      .patch<ProjectDocument>(`/api/projects/${encodeURIComponent(projectUid)}/documents/${encodeURIComponent(documentId)}`, changes, { params })
      .pipe(take(1));
  }

  /**
   * True when a requested role-check field came back absent — the BFF omits the field when its FGA
   * check fails (HTTP 200, not an error), so absence on a requested check means "unknown", not "no
   * role". Writers skip the checks server-side and unrequested checks legitimately omit the field.
   */
  private roleCheckFailed(project: Project, options?: { meetingCoordinator?: boolean; auditor?: boolean; strictWriter?: boolean }): boolean {
    if (project.writer === true) {
      return false;
    }
    return (options?.meetingCoordinator === true && project.meetingCoordinator === undefined) || (options?.auditor === true && project.auditor === undefined);
  }

  /**
   * Role-check query params shared by getProject/getProjectStrict — one builder so a future
   * role flag can't be added to one lookup but not the other.
   */
  private buildRoleCheckParams(options?: { meetingCoordinator?: boolean; auditor?: boolean; strictWriter?: boolean }): HttpParams | undefined {
    let params: HttpParams | undefined;
    if (options?.meetingCoordinator) {
      params = new HttpParams().set('meeting_coordinator', 'true');
    }
    if (options?.auditor) {
      params = (params ?? new HttpParams()).set('auditor', 'true');
    }
    if (options?.strictWriter) {
      params = (params ?? new HttpParams()).set('strict_writer', 'true');
    }
    return params;
  }

  /** Cache-key suffix for the role-check variants — a role-scoped entry never collides with the plain one. */
  private roleCheckCacheSuffix(options?: { meetingCoordinator?: boolean; auditor?: boolean; strictWriter?: boolean }): string {
    return `${options?.meetingCoordinator ? ':mc' : ''}${options?.auditor ? ':aud' : ''}${options?.strictWriter ? ':writer-strict' : ''}`;
  }

  // A formation-record write changes the project's stage, which role-check and slug lookups pin per session — drop them all.
  private evictProjectCaches(): void {
    this.projectCache.clear();
    this.strictProjectCache.clear();
    this.projectsCache.clear();
  }
}
