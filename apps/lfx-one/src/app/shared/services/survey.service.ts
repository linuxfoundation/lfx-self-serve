// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { SURVEY_DETAIL_CACHE_TTL_MS, SURVEY_RESPONSES_MAX_PAGES, SURVEY_RESPONSES_PAGE_SIZE } from '@lfx-one/shared/constants';
import {
  CreateSurveyRequest,
  MySurveyResponse,
  SendSurveyRemindersResult,
  Survey,
  SurveyResponseItem,
  SurveyResponsesPage,
  SurveyResyncPreview,
  SurveyTemplate,
} from '@lfx-one/shared/interfaces';
import { catchError, combineLatest, EMPTY, expand, map, Observable, of, reduce, shareReplay, startWith, take, tap, throwError } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class SurveyService {
  private readonly http = inject(HttpClient);
  private readonly surveyDetailCache = new Map<string, { observable: Observable<Survey>; cachedAt: number }>();

  public getSurveys(params?: HttpParams): Observable<Survey[]> {
    return this.http.get<Survey[]>('/api/surveys', { params });
  }

  /** Fetches surveys scoped to a committee via `tags=committee_uid:{uid}` query parameter. */
  public getSurveysByCommittee(committeeUid: string, orderBy?: string): Observable<Survey[]> {
    let params = new HttpParams().set('tags', `committee_uid:${committeeUid}`);

    if (orderBy) {
      params = params.set('order', orderBy);
    }

    return this.getSurveys(params);
  }

  /** Committee surveys first, then again with the caller's own invitation (link and response state) from my-surveys. */
  public getSurveysByCommitteeForMember(committeeUid: string, orderBy?: string): Observable<Survey[]> {
    return combineLatest([this.getSurveysByCommittee(committeeUid, orderBy), this.getMySurveys().pipe(startWith(null))]).pipe(
      map(([surveys, mine]) => {
        if (!mine) return surveys;
        const invitations = new Map(mine.filter((s) => s.committees?.[0]?.committee_uid === committeeUid).map((s) => [s.uid, s]));
        return surveys.map((survey) => {
          const invitation = invitations.get(survey.uid);
          if (!invitation) return survey;
          // The list stamps `responded` per survey, so a response through another group must not count here.
          const { response_status: listStatus, ...rest } = survey;
          const listValue = listStatus?.toLowerCase();
          let status = invitation.response_status ?? (listValue === 'responded' ? undefined : listStatus);
          if (listValue === 'closed') status = listStatus;
          return {
            ...rest,
            ...(invitation.survey_link && { survey_link: invitation.survey_link }),
            ...(status && { response_status: status }),
          };
        });
      })
    );
  }

  public getSurveysByProject(projectUid: string, orderBy?: string): Observable<Survey[]> {
    let params = new HttpParams().set('parent', `project:${projectUid}`);

    if (orderBy) {
      params = params.set('order', orderBy);
    }

    return this.getSurveys(params);
  }

  /** Returns surveys for the current user; foundation/project filtering is applied client-side. */
  public getMySurveys(): Observable<Survey[]> {
    return this.http.get<Survey[]>('/api/surveys/my-surveys').pipe(catchError(() => of([])));
  }

  /** Returns the current user's submitted response for a survey, or null if none. Used by the Me lens "View My Response" drawer. */
  public getMyResponse(surveyUid: string, responseUid?: string): Observable<MySurveyResponse | null> {
    const params = responseUid ? new HttpParams().set('response_uid', responseUid) : undefined;
    return this.http.get<MySurveyResponse>(`/api/surveys/${surveyUid}/my-response`, { params }).pipe(
      catchError((error) => {
        // 404 here means "no response on file" — that's a normal empty state, not an error.
        // Log non-404s so transient backend issues surface in DevTools without breaking the drawer.
        if (error?.status !== 404) {
          console.error(`Failed to load my-response for survey ${surveyUid}:`, error);
        }
        return of(null);
      })
    );
  }

  /**
   * Survey-detail fetch with a short-TTL shared cache: the writerGuard slug probe and
   * SurveyManageComponent's edit-mode fetch need the same payload within one navigation —
   * sharing the request avoids a duplicate fetch on every edit-page load (GH-1569).
   * Probe-friendly: no signal side-effects. Entries evict on error and on delete.
   * Mirrors MailingListService.getMailingList, including the skipCache escape hatch the
   * entity-project-context fallback uses for its fresh-fetch retry.
   */
  public getSurvey(surveyUid: string, projectId?: string, options?: { skipCache?: boolean }): Observable<Survey> {
    const cacheKey = `${surveyUid}:${projectId ?? ''}`;
    const cached = this.surveyDetailCache.get(cacheKey);
    if (!options?.skipCache && cached && Date.now() - cached.cachedAt < SURVEY_DETAIL_CACHE_TTL_MS) {
      return cached.observable;
    }
    if (cached) {
      this.surveyDetailCache.delete(cacheKey);
    }

    let params = new HttpParams();
    if (projectId) {
      params = params.set('project_id', projectId);
    }

    const request$ = this.http.get<Survey>(`/api/surveys/${surveyUid}`, { params }).pipe(
      tap({ error: () => this.surveyDetailCache.delete(cacheKey) }),
      catchError((error) => {
        console.error(`Failed to load survey ${surveyUid}:`, error);
        return throwError(() => error);
      }),
      shareReplay(1)
    );
    this.pruneExpiredSurveyDetailCache();
    this.surveyDetailCache.set(cacheKey, { observable: request$, cachedAt: Date.now() });
    return request$;
  }

  /**
   * Returns every per-recipient response for a survey, following page tokens to the end.
   * Used by the PMO results drawer: filters, engagement rates, comments and the CSV must
   * cover all recipients, not just a first page. A 404 (upstream release not deployed)
   * degrades to no rows; any other failure errors so the caller can say the list is incomplete.
   */
  public getAllSurveyResponses(surveyUid: string, projectUid?: string): Observable<SurveyResponseItem[]> {
    const fetchPage = (pageToken?: string): Observable<SurveyResponsesPage> => {
      let params = new HttpParams().set('per_page', SURVEY_RESPONSES_PAGE_SIZE.toString());
      if (pageToken) {
        params = params.set('page_token', pageToken);
      }
      if (projectUid) {
        params = params.set('project_uid', projectUid);
      }
      return this.http.get<SurveyResponsesPage>(`/api/surveys/${encodeURIComponent(surveyUid)}/responses`, { params });
    };

    // Only the first request may 404 (upstream release not deployed yet); a 404 on a later page
    // is a real failure and must not discard the rows already loaded.
    const firstPage$ = fetchPage().pipe(
      catchError((error) => (error?.status === 404 ? of({ data: [], meta: {} } as SurveyResponsesPage) : throwError(() => error)))
    );

    return firstPage$.pipe(
      expand((page) => (page.meta?.page_token ? fetchPage(page.meta.page_token) : EMPTY)),
      take(SURVEY_RESPONSES_MAX_PAGES),
      reduce((acc, page) => ({ rows: [...acc.rows, ...(page.data ?? [])], nextToken: page.meta?.page_token }), {
        rows: [] as SurveyResponseItem[],
        nextToken: undefined as string | undefined,
      }),
      // Still holding a token after the page cap means the list is cut short — fail rather than return a partial list.
      map(({ rows, nextToken }) => {
        if (nextToken) {
          throw new Error(`Survey ${surveyUid} has more than ${SURVEY_RESPONSES_MAX_PAGES} pages of responses`);
        }
        return rows;
      })
    );
  }

  /** Resends the survey email to the given response rows (#4340). */
  public sendSurveyReminders(surveyUid: string, recipientIds: string[]): Observable<SendSurveyRemindersResult> {
    return this.http.post<SendSurveyRemindersResult>(`/api/surveys/${encodeURIComponent(surveyUid)}/reminders`, { recipient_ids: recipientIds }).pipe(take(1));
  }

  /** Committee members a resync would add (#4340). */
  public getResyncPreview(surveyUid: string, committeeUid?: string): Observable<SurveyResyncPreview> {
    const params = committeeUid ? new HttpParams().set('committee_uid', committeeUid) : undefined;
    return this.http.get<SurveyResyncPreview>(`/api/surveys/${encodeURIComponent(surveyUid)}/resync-preview`, { params }).pipe(take(1));
  }

  /** SurveyMonkey templates for the survey wizard; upstream admits a project or committee writer (#5124). */
  public getSurveyTemplates(projectUid: string, committeeUid?: string | null): Observable<SurveyTemplate[]> {
    let params = new HttpParams().set('project_uid', projectUid);
    if (committeeUid) {
      params = params.set('committee_uid', committeeUid);
    }
    return this.http.get<SurveyTemplate[]>('/api/surveys/templates', { params }).pipe(
      take(1),
      catchError((error) => {
        console.error('Failed to load survey templates:', error);
        return throwError(() => error);
      })
    );
  }

  /** Sends the survey to committee members added since launch (#4340). */
  public resyncRecipients(surveyUid: string, committeeUid?: string): Observable<void> {
    const params = committeeUid ? new HttpParams().set('committee_uid', committeeUid) : undefined;
    return this.http.post<void>(`/api/surveys/${encodeURIComponent(surveyUid)}/resync`, null, { params }).pipe(
      take(1),
      tap(() => this.evictSurveyDetailCache(surveyUid))
    );
  }

  public createSurvey(surveyData: CreateSurveyRequest): Observable<Survey> {
    return this.http.post<Survey>('/api/surveys', surveyData).pipe(take(1));
  }

  public deleteSurvey(surveyUid: string): Observable<void> {
    return this.http.delete<void>(`/api/surveys/${surveyUid}`).pipe(
      take(1),
      tap(() => this.evictSurveyDetailCache(surveyUid)),
      catchError((error) => {
        console.error(`Failed to delete survey ${surveyUid}:`, error);
        return throwError(() => error);
      })
    );
  }

  /** Drops every cached detail entry for a survey (cache keys carry the project_id variant suffix). */
  private evictSurveyDetailCache(surveyUid: string): void {
    for (const key of this.surveyDetailCache.keys()) {
      if (key.startsWith(`${surveyUid}:`)) {
        this.surveyDetailCache.delete(key);
      }
    }
  }

  private pruneExpiredSurveyDetailCache(): void {
    const now = Date.now();
    for (const [key, entry] of this.surveyDetailCache) {
      if (now - entry.cachedAt >= SURVEY_DETAIL_CACHE_TTL_MS) {
        this.surveyDetailCache.delete(key);
      }
    }
  }
}
