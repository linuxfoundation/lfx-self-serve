// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { MENTORSHIP_MENTEE_TASK_FILE_NAME_HEADER, MENTORSHIP_MENTEE_TASK_FILE_UPLOAD_CONTENT_TYPE } from '@lfx-one/shared/constants';
import {
  MentorshipMenteeApplicationsResponse,
  MentorshipMenteeApplyIds,
  MentorshipMenteeApplyTarget,
  MentorshipMenteeContactMessageRequest,
  MentorshipMenteeContacts,
  MentorshipMenteeHasProfileResponse,
  MentorshipMenteeProfileResponse,
  MentorshipMenteeRegisterRequest,
  MentorshipMenteeProfileUpdateRequest,
  MentorshipMenteeProfileUpdateResponse,
  MentorshipMenteeTaskFileUploadResponse,
  MentorshipMenteeTaskStatusUpdateRequest,
  MentorshipMenteeUpdatableTaskStatus,
} from '@lfx-one/shared/interfaces';
import { catchError, defer, finalize, Observable, of, shareReplay, take, tap, throwError } from 'rxjs';

/** Talks to the LFX One BFF's `/api/mentorship/mentee/*` endpoints. */
@Injectable({ providedIn: 'root' })
export class MentorshipMenteeService {
  private readonly http = inject(HttpClient);

  /**
   * Session cache for the mentee's applications (with their tasks). The Overview, the My Tasks
   * tab and the shell's open-task badge all derive from this one payload, so a tab switch does
   * not re-fetch it. `shareReplay({ bufferSize: 1, refCount: false })` keeps the first
   * successful response and replays it to later subscribers; a failure clears the slot so the
   * next read fetches fresh.
   *
   * The slot lasts for the browser session. An identity swap is a full document load here, so
   * this cache is not torn down on user change the way `UserService` is. Call
   * `clearMenteeCaches()` after any write that changes an application or a task (apply,
   * withdraw, task status or file updates), and on a user Retry.
   */
  private menteeApplications$: Observable<MentorshipMenteeApplicationsResponse> | null = null;
  private readonly menteeApplicationsRevisionSignal = signal(0);

  /**
   * Bumped by `clearMenteeCaches()`. The shell and its routed tabs each re-read the applications
   * off this signal, so a Retry in one tab also refreshes the shell's badge and the other tab.
   */
  public readonly menteeApplicationsRevision = this.menteeApplicationsRevisionSignal.asReadonly();

  private readonly contactSendingIdsSignal = signal<ReadonlySet<string>>(new Set());

  /**
   * The applications with a contact message in flight. A send outlives its dialog, so the Overview reads this to keep
   * a second dialog from sending the same message while the first is still on its way.
   */
  public readonly contactSendingIds = this.contactSendingIdsSignal.asReadonly();

  /** Checks whether the signed-in user already has a mentee profile. */
  public hasMenteeProfile(): Observable<MentorshipMenteeHasProfileResponse> {
    return this.http
      .get<MentorshipMenteeHasProfileResponse>('/api/mentorship/mentee/has-profile')
      .pipe(catchError(this.handleError({ hasProfile: false }, 'hasMenteeProfile')));
  }

  /**
   * Creates the signed-in user's mentee profile from the register form. Failures propagate as the
   * raw `HttpErrorResponse` so the register page can read the status and code. Nothing cached
   * changes (the profile is not cached and a new profile has no applications), so no cache is cleared.
   */
  public registerMenteeProfile(request: MentorshipMenteeRegisterRequest): Observable<void> {
    return this.http.post<void>('/api/mentorship/mentee/profile', request).pipe(take(1));
  }

  /** Drop the cached applications and tell every reader to fetch them again. */
  public clearMenteeCaches(): void {
    this.menteeApplications$ = null;
    this.menteeApplicationsRevisionSignal.update((revision) => revision + 1);
  }

  /** The signed-in mentee's applications with their tasks, cached for the session. Rethrows so pages can show a retry. */
  public getMenteeApplications(): Observable<MentorshipMenteeApplicationsResponse> {
    if (!this.menteeApplications$) {
      const params = new HttpParams().set('withTasks', 'true');
      this.menteeApplications$ = this.http.get<MentorshipMenteeApplicationsResponse>('/api/mentorship/mentee/applications', { params }).pipe(
        catchError((err: HttpErrorResponse) => {
          this.menteeApplications$ = null; // don't cache failures — the next read retries
          return this.rethrowError('getMenteeApplications')(err);
        }),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    }
    return this.menteeApplications$;
  }

  /**
   * Withdraws one of the signed-in mentee's pending applications. On success the cached
   * applications are dropped, so the Overview, My Tasks and the profile's history re-read.
   * A failure is left to the caller, which decides whether the list is stale.
   */
  public withdrawMenteeApplication(applicationId: string): Observable<void> {
    return this.http.post<void>(`/api/mentorship/mentee/applications/${encodeURIComponent(applicationId)}/withdraw`, null).pipe(
      take(1),
      tap(() => this.clearMenteeCaches())
    );
  }

  /**
   * Emails the signed-in mentee a new issue of the completion letter for one of their graduated
   * applications. Nothing cached changes, so no cache is cleared. A failure is left to the caller,
   * which decides whether the list is stale.
   */
  public sendMenteeCompletionLetter(applicationId: string): Observable<void> {
    return this.http.post<void>(`/api/mentorship/mentee/applications/${encodeURIComponent(applicationId)}/completion-letter`, null).pipe(take(1));
  }

  /**
   * Who the signed-in mentee may message about one of their accepted or graduated applications: the program's
   * approved mentors by name, and whether it has a Program Admin. Not cached: the contact dialog reads it each time it
   * opens. A failure is left to the caller.
   */
  public getMenteeApplicationContacts(applicationId: string): Observable<MentorshipMenteeContacts> {
    return this.http.get<MentorshipMenteeContacts>(`/api/mentorship/mentee/applications/${encodeURIComponent(applicationId)}/contacts`).pipe(take(1));
  }

  /**
   * Emails the signed-in mentee's message to the chosen mentors and Program Admin of one of their accepted or graduated
   * applications. Nothing cached changes, so no cache is cleared. While the request is in flight the application is in
   * `contactSendingIds`. A failure is left to the caller, which decides whether the list is stale.
   */
  public sendMenteeContactMessage(applicationId: string, request: MentorshipMenteeContactMessageRequest): Observable<void> {
    return defer(() => {
      this.contactSendingIdsSignal.update((ids) => new Set(ids).add(applicationId));
      return this.http.post<void>(`/api/mentorship/mentee/applications/${encodeURIComponent(applicationId)}/contacts/message`, request);
    }).pipe(
      take(1),
      finalize(() =>
        this.contactSendingIdsSignal.update((ids) => {
          const next = new Set(ids);
          next.delete(applicationId);
          return next;
        })
      )
    );
  }

  /**
   * Moves one of the signed-in mentee's tasks to `in_progress` or `submitted`. The body is only the
   * status: the file goes through `uploadMenteeTaskFile`. On success the cached applications are
   * dropped, so the Overview, My Tasks and the open-task badge re-read. A failure is left to the caller,
   * which decides whether the tasks are stale.
   */
  public updateMenteeTaskStatus(taskId: string, status: MentorshipMenteeUpdatableTaskStatus): Observable<void> {
    const body: MentorshipMenteeTaskStatusUpdateRequest = { status };
    return this.http.patch<void>(`/api/mentorship/mentee/tasks/${encodeURIComponent(taskId)}`, body).pipe(
      take(1),
      tap(() => this.clearMenteeCaches())
    );
  }

  /**
   * Uploads, or replaces, the submission file of one of the signed-in mentee's tasks. The raw bytes go as the body, with
   * the file name URI-encoded in a header, kept out of the logged URL; the BFF re-sends them upstream as multipart. On success the cached applications are
   * dropped, so the task row re-reads whether a file is stored. A failure is left to the caller.
   */
  public uploadMenteeTaskFile(taskId: string, file: File): Observable<MentorshipMenteeTaskFileUploadResponse> {
    return this.http
      .post<MentorshipMenteeTaskFileUploadResponse>(`/api/mentorship/mentee/tasks/${encodeURIComponent(taskId)}/file`, file, {
        headers: new HttpHeaders({
          'Content-Type': MENTORSHIP_MENTEE_TASK_FILE_UPLOAD_CONTENT_TYPE,
          [MENTORSHIP_MENTEE_TASK_FILE_NAME_HEADER]: encodeURIComponent(file.name),
        }),
      })
      .pipe(
        take(1),
        tap(() => this.clearMenteeCaches())
      );
  }

  /** Removes the submission file of one of the signed-in mentee's tasks, then drops the cached applications. A failure is left to the caller. */
  public deleteMenteeTaskFile(taskId: string): Observable<void> {
    return this.http.delete<void>(`/api/mentorship/mentee/tasks/${encodeURIComponent(taskId)}/file`).pipe(
      take(1),
      tap(() => this.clearMenteeCaches())
    );
  }

  public getMenteeProfile(): Observable<MentorshipMenteeProfileResponse> {
    return this.http.get<MentorshipMenteeProfileResponse>('/api/mentorship/mentee/profile').pipe(catchError(this.rethrowError('getMenteeProfile')));
  }

  /**
   * Saves the changed groups of the signed-in mentee's profile and returns the saved profile. Unlike
   * a withdraw or an apply it leaves the cached applications alone: a profile edit changes no
   * application or task, so nothing else needs to re-read. Rethrows so the drawer can show the failure.
   */
  public updateMenteeProfile(request: MentorshipMenteeProfileUpdateRequest): Observable<MentorshipMenteeProfileUpdateResponse> {
    return this.http
      .patch<MentorshipMenteeProfileUpdateResponse>('/api/mentorship/mentee/profile', request)
      .pipe(take(1), catchError(this.rethrowError('updateMenteeProfile')));
  }

  /**
   * Program name, project, term name, and whether the term is taking applications, for the mentee
   * apply page. Rethrows so the page can tell a missing term (404) from a failure it can retry.
   */
  public getMenteeApplyTarget(programId: string, programTermId: string): Observable<MentorshipMenteeApplyTarget> {
    const params = new HttpParams().set('programId', programId).set('programTermId', programTermId);
    return this.http
      .get<MentorshipMenteeApplyTarget>('/api/mentorship/mentee/apply-target', { params })
      .pipe(catchError(this.rethrowError('getMenteeApplyTarget')));
  }

  /**
   * Applies the signed-in user as a mentee to a program term. On success the cached applications
   * are dropped, so the Overview and My Tasks show the new application. A failure is left to the
   * caller, which maps upstream's 422 (ineligible) and 409 (already applied) to their own states.
   */
  public applyToMenteeTerm(ids: MentorshipMenteeApplyIds): Observable<void> {
    return this.http.post<void>('/api/mentorship/mentee/apply', ids).pipe(
      take(1),
      tap(() => this.clearMenteeCaches())
    );
  }

  /** A 404 falls back silently; other failures log to the console and fall back too. */
  private handleError<T>(fallback: T, label: string) {
    return (err: HttpErrorResponse): Observable<T> => {
      if (err.status !== 404) {
        console.error(`[MentorshipMenteeService] ${label} failed`, err);
      }
      return of(fallback);
    };
  }

  private rethrowError(label: string) {
    return (err: HttpErrorResponse): Observable<never> => {
      if (err.status !== 404) {
        console.error(`[MentorshipMenteeService] ${label} failed`, err);
      }
      return throwError(() => err);
    };
  }
}
