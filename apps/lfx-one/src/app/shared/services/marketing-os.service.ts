// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { computed, inject, Injectable, Signal, signal } from '@angular/core';
import {
  MARKETING_OS_ACCESS_ENDED_CODES,
  MARKETING_OS_ACCOUNT_CHANGED_HEADER,
  MARKETING_OS_ACCOUNT_HEADER,
  MARKETING_OS_ERROR_MESSAGES,
  MARKETING_OS_MAX_ERROR_BLOB_BYTES,
  MARKETING_OS_MAX_RECEIPTS,
  MARKETING_OS_REQUEST_HEADER,
  MARKETING_OS_REQUEST_VALUE,
} from '@lfx-one/shared/constants';
import {
  MarketingOsAdminPeopleQuery,
  MarketingOsAdminPeopleResponse,
  MarketingOsApproval,
  MarketingOsApprovalDecisionRequest,
  MarketingOsApprovalDecisionResponse,
  MarketingOsApprovalLive,
  MarketingOsAuditQuery,
  MarketingOsAuditResponse,
  MarketingOsComputeUsageResponse,
  MarketingOsBotAdminSummary,
  MarketingOsBrandAccessRequest,
  MarketingOsBrandBook,
  MarketingOsBrandBookApproveRequest,
  MarketingOsBrandBookDeclineRequest,
  MarketingOsBrandBookDiscardDraftRequest,
  MarketingOsBrandBookGenerateRequest,
  MarketingOsBrandBookGenerateResult,
  MarketingOsBrandBookGenerateWebsiteRequest,
  MarketingOsBrandBookGenerateWebsiteResult,
  MarketingOsBrandBookPrivateDraft,
  MarketingOsBrandBookRestoreRequest,
  MarketingOsBrandBookRevision,
  MarketingOsBrandBookSaveDraftRequest,
  MarketingOsBrandBookSubmitDraftRequest,
  MarketingOsBrandBookState,
  MarketingOsBrandBookWebsiteRequest,
  MarketingOsBrandBookWebsiteResult,
  MarketingOsBrandLogoRequest,
  MarketingOsErrorBody,
  MarketingOsFailure,
  MarketingOsModelUsageResponse,
  MarketingOsSession,
  MarketingOsSessionStatus,
} from '@lfx-one/shared/interfaces';
import {
  isMarketingOsRevisionReviewable,
  marketingOsCanAccessAdmin,
  marketingOsHasApprovals,
  marketingOsHasBrandBook,
  marketingOsHasModelSettings,
  marketingOsHasModelUsage,
  marketingOsHasPlaybooks,
} from '@lfx-one/shared/utils';
import { catchError, defer, EMPTY, from, map, Observable, of, Subject, Subscription, switchMap, takeUntil, tap, throwError } from 'rxjs';

/**
 * One project's Marketing OS: its session, approvals and Brand Book. The session names the person's current access in
 * the `MOS-Account` header, which is kept in memory only and sent back on every call.
 *
 * Every session has a generation. Switching the project, a replaced grant, lost access and closing the page each end
 * the one that is open: its requests are cancelled, what it read is forgotten, and an answer that still arrives for it
 * changes nothing. Two foundations share Bot IDs, so nothing but the generation tells their answers apart.
 */
@Injectable({ providedIn: 'root' })
export class MarketingOsService {
  private readonly http = inject(HttpClient);

  private readonly sessionState = signal<MarketingOsSession | null>(null);
  private readonly statusState = signal<MarketingOsSessionStatus>('idle');
  private readonly generationState = signal(0);
  private readonly approvalsState = signal<MarketingOsApproval[] | null>(null);
  private readonly receiptsState = signal<MarketingOsApproval[]>([]);
  private readonly approvalsFailureState = signal<MarketingOsFailure | null>(null);
  // The Inbox needs labels and decisions only. Never retain the book, draft or source text for a badge.
  private readonly brandReviews = signal<{ id: string; source: { title: string }; approvedAt: string | null; declinedAt: string | null }[]>([]);
  private readonly brandReviewsFailedState = signal(false);

  public readonly session = this.sessionState.asReadonly();
  public readonly status = this.statusState.asReadonly();
  /** Counts up when a session ends. Work started in one generation must not touch another. */
  public readonly generation = this.generationState.asReadonly();
  /** Requests that wait for an answer; the service lists no others. `null` until the first answer. */
  public readonly approvals = this.approvalsState.asReadonly();
  /** Requests this person answered since the session opened, newest first, so the outcome can be read. */
  public readonly receipts = this.receiptsState.asReadonly();
  public readonly approvalsFailure = this.approvalsFailureState.asReadonly();
  public readonly brandReviewsFailed = this.brandReviewsFailedState.asReadonly();
  public readonly brandWaiting = computed(() => this.brandReviews().filter((row) => !row.approvedAt && !row.declinedAt));
  public readonly brandReviewed = computed(() => this.brandReviews().filter((row) => row.approvedAt || row.declinedAt));
  public readonly pendingCount: Signal<number> = computed(
    () => (this.approvalsState() ?? []).filter((item) => item.status === 'pending').length + this.brandWaiting().length
  );

  private readonly endedSubject = new Subject<void>();
  /** Emits the moment a session ends, for state that is kept elsewhere. */
  public readonly ended$ = this.endedSubject.asObservable();

  private projectUid = '';
  private account = '';
  private sessionRequest?: Subscription;
  private approvalsRequest?: Subscription;
  private brandReviewsRequest?: Subscription;
  private accessCheck?: Subscription;
  /** The open session replaced one whose access changed, and none of its calls has succeeded yet. Stops a loop of reloads. */
  private reopened = false;

  /** Reads the session of a project and forgets everything about the one before it. */
  public open(projectUid: string): void {
    this.reopened = false;
    this.start(projectUid);
  }

  public close(): void {
    this.forget();
    this.projectUid = '';
    this.statusState.set('idle');
  }

  /** Before the workspace opens, the sidebar needs only the permission, never a retained account or another project's headers. */
  public menuAccess(projectUid: string): Observable<{ admin: boolean; plans: boolean; playbooks: boolean }> {
    const url = `/api/marketing-os/projects/${encodeURIComponent(projectUid)}/session`;
    return this.http.get<MarketingOsSession>(url, { headers: { [MARKETING_OS_REQUEST_HEADER]: MARKETING_OS_REQUEST_VALUE }, observe: 'response' }).pipe(
      map(({ body, headers }) => {
        const session = headers.get(MARKETING_OS_ACCOUNT_HEADER) && body?.project?.uid === projectUid ? body : null;
        return { admin: marketingOsCanAccessAdmin(session), plans: session?.features?.plans === true, playbooks: marketingOsHasPlaybooks(session) };
      }),
      catchError(() => of({ admin: false, plans: false, playbooks: false }))
    );
  }

  // ── Admin ───────────────────────────────────────────────────────────────────

  public getModelUsage(fromDate?: string, toDate?: string): Observable<MarketingOsModelUsageResponse> {
    const params: Record<string, string> = {};
    if (fromDate) params['from'] = fromDate;
    if (toDate) params['to'] = toDate;
    return this.get<MarketingOsModelUsageResponse>('/admin/usage', params);
  }

  public getAuditEvents(query: MarketingOsAuditQuery = {}): Observable<MarketingOsAuditResponse> {
    const params: Record<string, string> = {};
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;
    if (query.limit !== undefined) params['limit'] = String(query.limit);
    if (query.cursor) params['cursor'] = query.cursor;
    if (query.search) params['search'] = query.search;
    if (query.eventType) params['eventType'] = query.eventType;
    return this.get<MarketingOsAuditResponse>('/admin/audit-events', params);
  }

  public exportAuditCsv(
    query: Omit<MarketingOsAuditQuery, 'limit' | 'cursor'> = {}
  ): Observable<{ csv: string; filename: string; truncatedCount: number | null }> {
    const params: Record<string, string> = {};
    if (query.from) params['from'] = query.from;
    if (query.to) params['to'] = query.to;
    if (query.search) params['search'] = query.search;
    if (query.eventType) params['eventType'] = query.eventType;
    const { url, headers } = this.address('/admin/audit-events/export');
    return this.http.get(url, { headers, params, responseType: 'text', observe: 'response' }).pipe(
      map((response) => {
        const disposition = response.headers.get('content-disposition') ?? '';
        const match = /filename="([^"]+)"/.exec(disposition);
        const filename = match?.[1] ?? `audit-events-${new Date().toISOString().slice(0, 10)}.csv`;
        const truncatedRaw = response.headers.get('openbot-export-truncated');
        const truncatedCount = truncatedRaw && /^\d+$/.test(truncatedRaw) ? Number(truncatedRaw) : null;
        return { csv: response.body ?? '', filename, truncatedCount };
      }),
      this.watch()
    );
  }

  public getComputeUsage(from: string, to: string): Observable<MarketingOsComputeUsageResponse> {
    return this.get<MarketingOsComputeUsageResponse>('/admin/computer-usage', { from, to });
  }

  public exportComputeCsv(from: string, to: string): Observable<{ csv: string; filename: string }> {
    const { url, headers } = this.address('/admin/computer-usage/export');
    return this.http.get(url, { headers, params: { from, to }, responseType: 'text', observe: 'response' }).pipe(
      map((response) => {
        const match = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '');
        return { csv: response.body ?? '', filename: match?.[1] ?? `computer-usage-${from}-to-${to}.csv` };
      }),
      this.watch()
    );
  }

  public getAdminPeople(query: MarketingOsAdminPeopleQuery = {}): Observable<MarketingOsAdminPeopleResponse> {
    const params: Record<string, string> = {};
    if (query.search) params['search'] = query.search;
    if (query.cursor) params['cursor'] = query.cursor;
    return this.get<MarketingOsAdminPeopleResponse>('/admin/people', params);
  }

  public getBotAdminSummary(days: 7 | 30 | 90 = 30): Observable<MarketingOsBotAdminSummary> {
    return this.get<MarketingOsBotAdminSummary>('/admin/bot-summary', { days: String(days) });
  }

  // ── Approvals ───────────────────────────────────────────────────────────────

  /** Reads what waits for an answer. A failed refresh keeps the list on screen. */
  public loadApprovals(): void {
    if (this.statusState() !== 'ready') return;
    this.loadBrandReviews();
    this.approvalsRequest?.unsubscribe();
    this.approvalsRequest = this.get<{ approvals: MarketingOsApproval[] }>('/approvals').subscribe({
      next: ({ approvals }) => {
        const answered = new Set(this.receiptsState().map((item) => item.id));
        this.approvalsState.set(approvals.filter((item) => !answered.has(item.id)));
        this.approvalsFailureState.set(null);
      },
      error: (error: unknown) => this.approvalsFailureState.set(this.failure(error, 'Approvals couldn’t be loaded.')),
    });
    // An action still running when it was approved has its outcome only in the request itself.
    for (const { id, status } of this.receiptsState()) {
      if (status === 'running') this.getApproval(id).subscribe({ error: () => undefined });
    }
  }

  public getThreadApprovals(threadId: string): Observable<MarketingOsApproval[]> {
    return this.get<{ approvals: MarketingOsApproval[] }>('/approvals', { threadId }).pipe(map(({ approvals }) => approvals));
  }

  public getApproval(id: string): Observable<MarketingOsApproval> {
    return this.get<{ approval: MarketingOsApproval }>(`/approvals/${id}`).pipe(map(({ approval }) => this.keepApproval(approval)));
  }

  public getApprovalLive(id: string): Observable<MarketingOsApprovalLive> {
    return this.get<{ live: MarketingOsApprovalLive }>(`/approvals/${id}/live`).pipe(map(({ live }) => live));
  }

  /** Never sent twice: after a lost answer, read the approval again to learn what happened. */
  public decide(id: string, request: MarketingOsApprovalDecisionRequest): Observable<MarketingOsApproval> {
    return this.post<MarketingOsApprovalDecisionResponse>(`/approvals/${id}/decision`, request).pipe(map(({ approval }) => this.keepApproval(approval)));
  }

  // ── Brand Book ──────────────────────────────────────────────────────────────

  public getBrandBook(): Observable<MarketingOsBrandBookState> {
    return this.get('/brand-book');
  }

  public readWebsite(request: MarketingOsBrandBookWebsiteRequest): Observable<MarketingOsBrandBookWebsiteResult> {
    return this.post('/brand-book/website', request);
  }

  public generateFromWebsite(request: MarketingOsBrandBookGenerateWebsiteRequest): Observable<MarketingOsBrandBookGenerateWebsiteResult> {
    return this.post('/brand-book/website', request);
  }

  public generateDraft(request: MarketingOsBrandBookGenerateRequest): Observable<MarketingOsBrandBookGenerateResult> {
    return this.post('/brand-book/generate', request);
  }

  public saveDraft(request: MarketingOsBrandBookSaveDraftRequest): Observable<{ privateDraft: MarketingOsBrandBookPrivateDraft }> {
    return this.post('/brand-book/draft', request);
  }

  public submitDraft(request: MarketingOsBrandBookSubmitDraftRequest): Observable<{ revision: MarketingOsBrandBookRevision }> {
    return this.post('/brand-book/draft/submit', request);
  }

  public discardDraft(request: MarketingOsBrandBookDiscardDraftRequest): Observable<{ privateDraft: null }> {
    return this.post('/brand-book/draft/discard', request);
  }

  public approveRevision(request: MarketingOsBrandBookApproveRequest): Observable<{ current: MarketingOsBrandBook }> {
    return this.post('/brand-book/approve', request);
  }

  public declineRevision(request: MarketingOsBrandBookDeclineRequest): Observable<{ revision: MarketingOsBrandBookRevision }> {
    return this.post('/brand-book/decline', request);
  }

  public readBrandDocument(file: File): Observable<{ text: string; shortened: boolean }> {
    return this.post('/brand-book/document', file.slice(0, file.size, 'application/octet-stream'));
  }

  public requestBrandAccess(chapter: MarketingOsBrandAccessRequest['chapter'], reason: string): Observable<{ request: MarketingOsBrandAccessRequest }> {
    return this.post('/brand-book/access-requests', { chapter, reason });
  }

  public respondToBrandAccess(id: string, status: 'acknowledged' | 'declined', responseNote: string): Observable<{ request: MarketingOsBrandAccessRequest }> {
    return this.post(`/brand-book/access-requests/${encodeURIComponent(id)}/respond`, { status, responseNote });
  }

  public restorePrivateDraft(request: MarketingOsBrandBookRestoreRequest): Observable<{ privateDraft: MarketingOsBrandBookPrivateDraft }> {
    return this.post('/brand-book/draft/restore', request);
  }

  public restoreRevision(request: MarketingOsBrandBookRestoreRequest): Observable<{ revision: MarketingOsBrandBookRevision }> {
    return this.post('/brand-book/restore', request);
  }

  /** One logo of the approved book. Its own website is never asked from the browser. */
  public getLogo(request: MarketingOsBrandLogoRequest): Observable<Blob> {
    const { url, headers } = this.address('/brand-book/logo');
    return this.http.post(url, request, { headers, responseType: 'blob' }).pipe(
      catchError((error: unknown) => this.readBlobError(error)),
      this.watch<Blob>()
    );
  }

  public downloadBrandBook(approvedId: string, format: 'html' | 'pdf'): Observable<Blob> {
    const { url, headers } = this.address('/brand-book/export');
    return this.http.get(url, { headers, params: { approvedId, format }, responseType: 'blob' }).pipe(
      catchError((error: unknown) => this.readBlobError(error)),
      this.watch<Blob>()
    );
  }

  // ── Requests ────────────────────────────────────────────────────────────────

  public get<T>(path: string, params: Record<string, string> = {}): Observable<T> {
    const { url, headers } = this.address(path);
    return this.http.get<T>(url, { headers, params }).pipe(this.watch<T>());
  }

  public post<T>(path: string, body: unknown): Observable<T> {
    const { url, headers } = this.address(path);
    return this.http.post<T>(url, body, { headers }).pipe(this.watch<T>());
  }

  public put<T>(path: string, body: unknown, conditions?: Record<string, string>): Observable<T> {
    const { url, headers } = this.address(path);
    return this.http
      .put<T>(url, body, {
        headers: conditions ? headers.set('Idempotency-Key', conditions['Idempotency-Key']).set('If-Match', conditions['If-Match']) : headers,
      })
      .pipe(this.watch<T>());
  }

  public downloadFile(id: string): Observable<Blob> {
    const { url, headers } = this.address(`/files/${encodeURIComponent(id)}`);
    return this.http.get(url, { headers, responseType: 'blob' }).pipe(
      catchError((error: unknown) => this.readBlobError(error)),
      this.watch<Blob>()
    );
  }

  public uploadFile<T>(file: File, key: string): Observable<T> {
    const { url, headers } = this.address('/files');
    // Keep JSON files out of the app-wide JSON parser. The gateway receives their original type and bytes.
    return this.http
      .post<T>(url, file, {
        params: { name: file.name },
        headers: headers.set('Content-Type', 'application/octet-stream').set('X-MOS-File-Type', file.type).set('Idempotency-Key', key),
      })
      .pipe(this.watch<T>());
  }

  public patch<T>(path: string, body: unknown): Observable<T> {
    const { url, headers } = this.address(path);
    return this.http.patch<T>(url, body, { headers }).pipe(this.watch<T>());
  }

  /** The address and headers of a call, for the chat stream, which `HttpClient` cannot read piece by piece. */
  public streamTarget(path: string): { url: string; headers: Record<string, string> } {
    return {
      url: `${this.base()}${path}`,
      headers: { [MARKETING_OS_REQUEST_HEADER]: MARKETING_OS_REQUEST_VALUE, ...(this.account && { [MARKETING_OS_ACCOUNT_HEADER]: this.account }) },
    };
  }

  /** What went wrong, in words for the page. The service's own words are shown only for a refusal, never for a fault. */
  public failure(error: unknown, fallback: string): MarketingOsFailure {
    if (!(error instanceof HttpErrorResponse)) return { code: 'UNKNOWN', message: fallback, status: 0 };
    return this.failureFrom(error.status, this.errorBody(error), fallback);
  }

  public failureFrom(status: number, body: MarketingOsErrorBody | null, fallback: string): MarketingOsFailure {
    const code = body?.code ?? 'UNKNOWN';
    const words = status >= 400 && status < 500 ? body?.error : undefined;
    return { code, message: MARKETING_OS_ERROR_MESSAGES[code] ?? words ?? fallback, status };
  }

  /**
   * What a refusal says about the person's access, from any call or stream. A replaced grant opens a new session, and
   * lost access closes the page. Every other refusal is about one action, so the page stays; the session is read again
   * in case the refusal came from something in front of the service.
   */
  public accessRefused(generation: number, status: number, code: string | undefined): void {
    if (generation !== this.generationState()) return;
    if (code === 'ACCOUNT_CHANGED') this.reopen();
    else if (code && MARKETING_OS_ACCESS_ENDED_CODES.includes(code)) this.end('denied');
    else if (status === 401 || status === 403) this.checkAccess();
  }

  /**
   * Asks whether the person still has the access this page was opened with: when the page is looked at again, and when a
   * stream ends or breaks. No answer, or a fault, proves nothing and changes nothing.
   */
  public checkAccess(): void {
    if (this.statusState() !== 'ready' || (this.accessCheck && !this.accessCheck.closed)) return;
    const { url, headers } = this.address('/session');
    this.accessCheck = this.http.get<MarketingOsSession>(url, { headers, observe: 'response' }).subscribe({
      next: (response) => {
        const current = this.session();
        if (
          response.headers.get(MARKETING_OS_ACCOUNT_HEADER) !== this.account ||
          (response.body?.features?.files === true) !== (current?.features?.files === true) ||
          (response.body?.features?.['journeys'] === true) !== (current?.features?.['journeys'] === true) ||
          (response.body?.features?.['askPane'] === true) !== (current?.features?.['askPane'] === true) ||
          (response.body?.features?.documents === true) !== (current?.features?.documents === true) ||
          (response.body?.features?.brandDecks === true) !== (current?.features?.brandDecks === true) ||
          (response.body?.features?.creativeWork === true) !== (current?.features?.creativeWork === true) ||
          marketingOsHasPlaybooks(response.body) !== marketingOsHasPlaybooks(current) ||
          (response.body?.features?.plans === true) !== (current?.features?.plans === true) ||
          marketingOsHasApprovals(response.body) !== marketingOsHasApprovals(current) ||
          marketingOsHasBrandBook(response.body) !== marketingOsHasBrandBook(current) ||
          response.body?.role !== current?.role ||
          marketingOsHasModelSettings(response.body) !== marketingOsHasModelSettings(current) ||
          marketingOsHasModelUsage(response.body) !== marketingOsHasModelUsage(current) ||
          marketingOsCanAccessAdmin(response.body) !== marketingOsCanAccessAdmin(current)
        ) {
          this.reopen();
        }
      },
      error: (error: unknown) => {
        const status = this.refusedStatus(error);
        if (this.refusalCode(error) === 'ACCOUNT_CHANGED') this.reopen();
        else if (status !== 'error') this.end(status);
      },
    });
  }

  /** The grant was replaced. Reads the session again, once: a new grant that is refused too is not tried a third time. */
  private reopen(): void {
    if (this.reopened) {
      this.end('error');
      return;
    }
    this.reopened = true;
    this.start(this.projectUid);
  }

  private end(status: MarketingOsSessionStatus): void {
    this.forget();
    this.statusState.set(status);
  }

  private start(projectUid: string): void {
    this.forget();
    this.projectUid = projectUid;
    this.statusState.set('loading');
    const { url, headers } = this.address('/session');
    this.sessionRequest = this.http.get<MarketingOsSession>(url, { headers, observe: 'response' }).subscribe({
      next: (response) => this.opened(response),
      error: (error: unknown) => this.statusState.set(this.refusedStatus(error)),
    });
  }

  private opened(response: HttpResponse<MarketingOsSession>): void {
    const account = response.headers.get(MARKETING_OS_ACCOUNT_HEADER);
    if (!account || !response.body) {
      this.statusState.set('error');
      return;
    }
    this.account = account;
    this.sessionState.set(response.body);
    this.statusState.set('ready');
  }

  private refusedStatus(error: unknown): MarketingOsSessionStatus {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    if (status === 401 || status === 403) return 'denied';
    // The project has no Marketing OS, or the page is off for this person.
    if (status === 404) return 'unavailable';
    return 'error';
  }

  /** Ends the open session. The generation moves first, so nothing that runs because of this can still act for it. */
  private forget(): void {
    this.generationState.update((generation) => generation + 1);
    this.sessionRequest?.unsubscribe();
    this.approvalsRequest?.unsubscribe();
    this.brandReviewsRequest?.unsubscribe();
    this.brandReviews.set([]);
    this.brandReviewsFailedState.set(false);
    this.accessCheck?.unsubscribe();
    this.account = '';
    this.sessionState.set(null);
    this.approvalsState.set(null);
    this.receiptsState.set([]);
    this.approvalsFailureState.set(null);
    this.endedSubject.next();
  }

  /** The shell refreshes both sources even when the Inbox is closed. The gateway decides who can review revisions. */
  private loadBrandReviews(): void {
    this.brandReviewsRequest?.unsubscribe();
    const session = this.session();
    if (!marketingOsHasApprovals(session) || !marketingOsHasBrandBook(session)) return;
    this.brandReviewsRequest = this.getBrandBook().subscribe({
      next: (book) => {
        const revisions = book.canManage ? book.revisions : [];
        this.brandReviews.set(
          revisions
            .filter((row) => row.approvedAt || row.declinedAt || isMarketingOsRevisionReviewable(row, book.current))
            .map(({ id, source, approvedAt, declinedAt }) => ({ id, source: { title: source.title }, approvedAt, declinedAt }))
        );
        this.brandReviewsFailedState.set(false);
      },
      error: () => {
        this.brandReviews.set([]);
        this.brandReviewsFailedState.set(true);
      },
    });
  }

  /** A request that was answered moves from the list to the receipts, because the service stops listing it. */
  private keepApproval(approval: MarketingOsApproval): MarketingOsApproval {
    const waiting = approval.status === 'pending';
    this.approvalsState.update((items) => {
      if (!waiting) return items?.filter((item) => item.id !== approval.id) ?? null;
      return items?.map((item) => (item.id === approval.id ? approval : item)) ?? null;
    });
    if (!waiting) {
      this.receiptsState.update((items) => {
        const known = items.some((item) => item.id === approval.id);
        if (known) return items.map((item) => (item.id === approval.id ? approval : item));
        return [approval, ...items].slice(0, MARKETING_OS_MAX_RECEIPTS);
      });
    }
    return approval;
  }

  private base(): string {
    return `/api/marketing-os/projects/${encodeURIComponent(this.projectUid)}`;
  }

  private address(path: string): { url: string; headers: HttpHeaders } {
    const { url, headers } = this.streamTarget(path);
    return { url, headers: new HttpHeaders(headers) };
  }

  /** Ties a call to the session it was made in: it ends with that session, silently. */
  private watch<T>(): (source: Observable<T>) => Observable<T> {
    const generation = this.generationState();
    return (source) =>
      defer(() => (generation === this.generationState() ? source : EMPTY)).pipe(
        tap(() => (this.reopened = false)),
        catchError((error: unknown) => {
          if (error instanceof HttpErrorResponse) this.accessRefused(generation, error.status, this.refusalCode(error));
          return throwError(() => error);
        }),
        takeUntil(this.endedSubject)
      );
  }

  /**
   * A call that asked for a file gets its error body as a file too. Fails with the same error and its body as text, so
   * the refusal is understood like any other. A replaced grant is named in a header and does not wait for the body.
   */
  private readBlobError(error: unknown): Observable<never> {
    if (!(error instanceof HttpErrorResponse) || !(error.error instanceof Blob)) return throwError(() => error);
    const body = error.error;
    if (body.size > MARKETING_OS_MAX_ERROR_BLOB_BYTES || this.refusalCode(error) === 'ACCOUNT_CHANGED') return throwError(() => error);
    return from(body.text()).pipe(
      map(
        (text) =>
          new HttpErrorResponse({ error: text, headers: error.headers, status: error.status, statusText: error.statusText, url: error.url ?? undefined })
      ),
      catchError(() => of(error)),
      switchMap((readable) => throwError(() => readable))
    );
  }

  /** The header says it even where the body cannot be read. */
  private refusalCode(error: unknown): string | undefined {
    if (!(error instanceof HttpErrorResponse)) return undefined;
    return error.headers.get(MARKETING_OS_ACCOUNT_CHANGED_HEADER) === '1' ? 'ACCOUNT_CHANGED' : this.errorBody(error)?.code;
  }

  /** A call that asked for text gets its error body as text too. */
  private errorBody(error: HttpErrorResponse): MarketingOsErrorBody | null {
    if (error.error && typeof error.error === 'object' && !(error.error instanceof Event) && !(error.error instanceof Blob))
      return error.error as MarketingOsErrorBody;
    if (typeof error.error !== 'string') return null;
    try {
      return JSON.parse(error.error) as MarketingOsErrorBody;
    } catch {
      return null;
    }
  }
}
