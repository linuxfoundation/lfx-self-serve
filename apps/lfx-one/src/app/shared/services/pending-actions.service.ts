// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpParams } from '@angular/common/http';
import { DestroyRef, inject, Injectable, Injector, PLATFORM_ID, untracked } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { PENDING_ACTIONS_CACHE_TTL_MS } from '@lfx-one/shared/constants';
import { PendingActionItem } from '@lfx-one/shared/interfaces';
import { catchError, EMPTY, Observable, of, shareReplay } from 'rxjs';

import { UserService } from './user.service';

/**
 * The signed-in user's "My Pending Actions", reused across dashboards for {@link PENDING_ACTIONS_CACHE_TTL_MS} (#6983).
 *
 * Fetches run only in the browser: the request is credentialed, so the HTTP transfer cache cannot hand an SSR response
 * to the client, and the list renders under `@defer` anyway. Every client write that can change the list calls
 * {@link invalidate}, and a change of user clears the cache.
 *
 * Its only dependencies are `HttpClient`, `UserService` and `PLATFORM_ID`, so the write services that invalidate it
 * create no injection cycle. `HttpClient` and `UserService` are resolved on the first fetch: the vote, RSVP, invitation,
 * committee and meeting self-removal services inject this one only to call {@link invalidate}, and must not pull either
 * into every consumer.
 */
@Injectable({
  providedIn: 'root',
})
export class PendingActionsService {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly platformId = inject(PLATFORM_ID);
  // Keyed by scope: '' for the Me lens, `${projectSlug}|${projectUid}` for a project. `persona` is telemetry the server ignores.
  private readonly cache = new Map<string, { observable: Observable<PendingActionItem[]>; cachedAt: number }>();
  private http: HttpClient | null = null;

  /**
   * All pending actions (surveys, meetings, votes, RSVPs) for the current user. With no arguments the request is unscoped
   * across all of the user's FGA grants (Me lens); `projectSlug` and `projectUid` scope it to one project. `persona` is
   * telemetry only.
   *
   * Within the reuse window every caller for the same scope shares one request. A failure emits `[]` and is not kept,
   * so the next visit asks again. On the server this completes without emitting or sending a request.
   */
  public getPendingActions(projectSlug?: string, projectUid?: string, persona?: string): Observable<PendingActionItem[]> {
    if (!isPlatformBrowser(this.platformId)) {
      return EMPTY;
    }

    const http = this.connect();
    const key = projectSlug || projectUid ? `${projectSlug ?? ''}|${projectUid ?? ''}` : '';
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.cachedAt < PENDING_ACTIONS_CACHE_TTL_MS) {
      return cached.observable;
    }

    let params = new HttpParams();
    if (projectSlug) params = params.set('projectSlug', projectSlug);
    if (projectUid) params = params.set('projectUid', projectUid);
    if (persona) params = params.set('persona', persona);

    const dropIfCurrent = (): void => {
      // Guarded so a stale failure can't drop a newer request for the same scope.
      if (this.cache.get(key)?.observable === request$) {
        this.cache.delete(key);
      }
    };
    const request$: Observable<PendingActionItem[]> = http.get<PendingActionItem[]>('/api/user/pending-actions', { params }).pipe(
      catchError((error: unknown) => {
        console.error('Failed to fetch pending actions:', error);
        dropIfCurrent();
        return of([] as PendingActionItem[]);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.cache.set(key, { observable: request$, cachedAt: Date.now() });
    return request$;
  }

  /** Drops every cached scope, so the next read refetches. One write (a vote, say) can change the Me and a project scope. */
  public invalidate(): void {
    this.cache.clear();
  }

  /**
   * Resolves `HttpClient` on the first fetch and starts watching for a change of user, so another user's actions are never
   * replayed after a login change or an impersonation swap. Nothing is cached before this runs, so nothing can go stale.
   */
  private connect(): HttpClient {
    if (!this.http) {
      this.http = this.injector.get(HttpClient);
      const identity = this.injector.get(UserService).meetingFeedIdentity;
      let current = untracked(identity);
      toObservable(identity, { injector: this.injector })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((next) => {
          if (next === current) return;
          current = next;
          this.invalidate();
        });
    }
    return this.http;
  }
}
