// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  FormationPeopleResponse,
  FormationSubStage,
  FormationCompaniesResponse,
  FormationPipelineResponse,
  FormationPipelineSummary,
  FormationSourceMarkers,
  FormationSourcesResponse,
  FormationsQueueResponse,
  MyFormationsResponse,
  UpdateFormationSourcesRequest,
} from '@lfx-one/shared/interfaces';
import { createUnavailableFormationPeopleResponse, FORMATION_PIPELINE_API_PATH } from '@lfx-one/shared/constants';
import { BehaviorSubject, catchError, Observable, of, shareReplay, switchMap, tap } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class FormationService {
  private readonly http = inject(HttpClient);

  // Bumping this re-runs the `switchMap` below and pushes the fresh response to every live
  // `getMyFormations()` subscriber — not just new ones. A `BehaviorSubject` (vs. nulling the
  // cached observable) is required for that: it never completes, so `shareReplay`'s `refCount`
  // reset is gated on `!hasCompleted` per RxJS's `share` operator and a live subscription simply
  // keeps receiving the next emission instead of being stuck on an already-completed HTTP source.
  private readonly refreshMyFormations$ = new BehaviorSubject<void>(undefined);
  private readonly myFormations$: Observable<MyFormationsResponse> = this.refreshMyFormations$.pipe(
    switchMap(() =>
      this.http.get<MyFormationsResponse>('/api/user/formations').pipe(
        // Fallback lives here, inside the switchMap, not in a consumer-level `catchError` — a
        // fallback out there would convert to a completing observable and permanently detach that
        // subscriber from later `invalidateMyFormations()` emissions. Emitting the fallback from
        // the shared stream itself keeps it alive indefinitely.
        catchError((error: unknown) => {
          console.error('[FormationService] Failed to load my-formations', error);
          return of<MyFormationsResponse>({ formations: [], state: 'unavailable' });
        })
      )
    ),
    shareReplay({ bufferSize: 1, refCount: true })
  );

  /** Per-slug memo behind {@link getFormationPeople}. */
  private readonly formationPeople = new Map<string, Observable<FormationPeopleResponse>>();

  /**
   * `GET /api/projects/:slug/formation/people` — the formation page's people card (#2724). Memoised
   * per slug: the BFF read behind it re-runs the access check, the settings read and a per-person
   * metadata fan-out, so repeat readers share one answer. The memo lives as long as this root-provided service — the whole
   * SPA session, across navigations and projects; nothing clears it on route change. It is dropped
   * only by {@link invalidateFormationPeople}, which `PermissionsService.invalidateProjectSettings`
   * calls for every permission, staff and invite write (the list is a projection of the project
   * settings that cache holds), and by an `unavailable` answer, which is never kept so a transient
   * failure is retried by the next reader. Degrades to that `unavailable` shape on any HTTP failure
   * (repo GET convention), which the card renders as its unavailable state — the same shape the BFF
   * itself returns when the caller cleared the access check but upstream refused the settings read.
   */
  public getFormationPeople(projectSlug: string): Observable<FormationPeopleResponse> {
    const memoised = this.formationPeople.get(projectSlug);
    if (memoised) {
      return memoised;
    }

    const read$: Observable<FormationPeopleResponse> = this.http
      .get<FormationPeopleResponse>(`/api/projects/${encodeURIComponent(projectSlug)}/formation/people`)
      .pipe(
        catchError((error: unknown) => {
          console.error('[FormationService] Failed to load formation people', error);
          return of(createUnavailableFormationPeopleResponse());
        }),
        tap((response) => {
          // Only this read's own entry — an invalidate-then-re-read may already have replaced it.
          if (response.state === 'unavailable' && this.formationPeople.get(projectSlug) === read$) {
            this.formationPeople.delete(projectSlug);
          }
        }),
        // Completed HTTP source: the buffer outlives the subscribers (the drawer closes between reads).
        shareReplay({ bufferSize: 1, refCount: false })
      );
    this.formationPeople.set(projectSlug, read$);
    return read$;
  }

  /**
   * Drops the people memo so the next {@link getFormationPeople} reads afresh — one slug, or every
   * slug when none is given. The settings cache that feeds this list is keyed by project uid while
   * the memo is keyed by slug, so its invalidation clears everything rather than mapping between
   * the two; the memo is cheap to rebuild and a stale list is the failure this exists to prevent.
   */
  public invalidateFormationPeople(projectSlug?: string): void {
    if (projectSlug === undefined) {
      this.formationPeople.clear();
      return;
    }
    this.formationPeople.delete(projectSlug);
  }

  /**
   * #5475 — the project pipeline: the formation team's full view, or LF staff's read-only view without Draft and Confidential. `stage` is deliberately not sent: the response carries every
   * non-Active stage so the page filters by stage client-side and the stat strip and pills keep their counts.
   */
  /** #5477 — companies found in the project's committees, last past meetings and mailing lists. Formation team only: a 403 means the section is not for this viewer. */
  public getFormationCompanies(projectUid: string): Observable<FormationCompaniesResponse> {
    return this.http.get<FormationCompaniesResponse>(`/api/formations/${encodeURIComponent(projectUid)}/companies`);
  }

  /** #7190 — the project's formation committee and mailing list markers plus its own committees and mailing lists to pick from. Formation team only. */
  public getFormationSources(projectUid: string): Observable<FormationSourcesResponse> {
    return this.http.get<FormationSourcesResponse>(`/api/formations/${encodeURIComponent(projectUid)}/sources`);
  }

  /** #7190 — sets or clears the markers. Only the keys in `request` change; an empty string clears. */
  public updateFormationSources(projectUid: string, request: UpdateFormationSourcesRequest): Observable<FormationSourceMarkers> {
    return this.http.put<FormationSourceMarkers>(`/api/formations/${encodeURIComponent(projectUid)}/sources`, request);
  }

  public getFormationPipeline(foundationUid?: string | null, search?: string): Observable<FormationPipelineResponse> {
    let params = new HttpParams();
    if (foundationUid) params = params.set('foundation_uid', foundationUid);
    if (search) params = params.set('q', search);
    return this.http.get<FormationPipelineResponse>(FORMATION_PIPELINE_API_PATH, { params });
  }

  /** One project's expected launch and Formation Lead, by uid; refused (403) for callers outside the formation team and LF staff, 404 for a project the caller may not see. */
  public getFormationPipelineSummary(projectUid: string): Observable<FormationPipelineSummary> {
    return this.http.get<FormationPipelineSummary>(`${FORMATION_PIPELINE_API_PATH}/${encodeURIComponent(projectUid)}/summary`);
  }

  public getFormationsQueue(subStage?: FormationSubStage, search?: string, foundationUid?: string): Observable<FormationsQueueResponse> {
    let params = new HttpParams();
    if (subStage) params = params.set('sub_stage', subStage);
    if (search) params = params.set('search', search);
    if (foundationUid) params = params.set('foundation_uid', foundationUid);
    return this.http.get<FormationsQueueResponse>('/api/formations', { params });
  }

  /**
   * #7028 Me lens — the projects in formation the caller belongs to. Consumed
   * by the My Formations page (`my-formations.component.ts`, #2753) and by the multi-persona
   * dashboard's "In formation" tile; `shareReplay({ refCount: true })` collapses concurrent
   * subscribers into one HTTP request per navigation, and tears the subscription down (re-fetching
   * on the next subscribe) once the last consumer unsubscribes. The source is
   * `refreshMyFormations$`, not the bare `HttpClient` call, so `invalidateMyFormations()`
   * (called by the My Formations page's Retry) re-runs the fetch and pushes the new response straight to whichever page/tile is already
   * on screen — no re-navigation needed.
   */
  public getMyFormations(): Observable<MyFormationsResponse> {
    return this.myFormations$;
  }

  /** Re-fetches `getMyFormations()` and republishes it to every live subscriber. Called by the My Formations page's Retry. */
  public invalidateMyFormations(): void {
    this.refreshMyFormations$.next();
  }
}
