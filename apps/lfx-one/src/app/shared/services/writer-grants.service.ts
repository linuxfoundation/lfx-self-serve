// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, DestroyRef, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { DEFER_WRITER_GRANTS_ROUTE_DATA_KEY, IDLE_SWEEP_FALLBACK_DELAY_MS, IDLE_SWEEP_MIN_DELAY_MS, IDLE_SWEEP_TIMEOUT_MS } from '@lfx-one/shared/constants';
import { WriterSummary } from '@lfx-one/shared/interfaces';
import { summarizeWriterGrants } from '@lfx-one/shared/utils';
import { ProjectService } from '@services/project.service';
import { UserService } from '@services/user.service';
import { filter, finalize, map, Observable, shareReplay, take } from 'rxjs';

/**
 * Whether the user holds a `writer` grant on a foundation-level and/or non-foundation project —
 * the same authorization `writerGuard` enforces. {@link LensService} OR's these into its allowed-lens
 * set (LFXV2-2754): a `writer` grant is authority over that project, so the lens that reaches it must
 * be available regardless of which persona was detected. `SidebarNavService` also reads them, plus
 * `summaryResolved`, `lookupFailed` and `retrySummary`, for the foundation menu.
 *
 * Gated on `UserService.authenticated()` (LFXV2-3266) — on public/anonymous routes (e.g. a
 * `/meetings/:id` invite page) there's no session, so both calls would just 401. `authenticated`
 * is seeded from `TransferState`/`REQUEST_CONTEXT` in `AppComponent`'s constructor, which runs
 * before `afterNextRender` callbacks fire, so the check below always sees the settled value.
 *
 * Two-phase, kicked off post-hydration in `afterNextRender` (LFXV2-2857):
 *  - **Fast path** — `ProjectService.getWriterSummary()` hits a `filter_grants=direct`-scoped
 *    endpoint (typically sub-second for a normal direct-grant count, though it still paginates
 *    and access-checks server-side, so it isn't a hard bound). Direct grants only, so it
 *    under-reports *inherited* access (e.g. a foundation-level writer's implicit access to a
 *    non-foundation child they hold no direct tuple on).
 *  - **Deferred sweep** — the existing unscoped `ProjectService.getProjects()` (the same call
 *    that used to run here directly and block bootstrap for 11-19s), scheduled *after the fast
 *    path settles* (not in the same tick as it — the skip check below needs the fast path's
 *    actual result to have a chance of firing), then floored by `IDLE_SWEEP_MIN_DELAY_MS` before
 *    `requestIdleCallback` is even attempted — that API has no minimum-delay guarantee of its own
 *    and can fire on the very next idle frame, which can land inside Datadog RUM's post-request
 *    activity-settle window and pull the sweep's XHR back into `@view.loading_time` (see that
 *    constant's docstring). Resolves inherited access. Server-side cost is unchanged — this only
 *    moves it off the
 *    bootstrap-blocking path, it doesn't make the call itself cheaper. Runs every bootstrap
 *    (deliberately uncached: identity-scoped state here would need to invalidate on
 *    impersonation start/stop, both of which reload in-tab — see
 *    `docs/architecture/backend/impersonation.md` — and re-running an idle-deferred call beats
 *    that invalidation risk). Skipped entirely if the fast path already resolved both signals
 *    `true`, since an OR-merge can no longer change the outcome.
 *
 * Both signals start `false` and only ever OR-merge to `true` as either call resolves — never
 * back — so the fast path, deferred sweep, and their arrival order don't matter to the consumer.
 *
 * **Route opt-out (#6418, epic #6417).** Routes whose `data` carries
 * `DEFER_WRITER_GRANTS_ROUTE_DATA_KEY: true` (the top-level meeting join and meeting not-found
 * pages) never read these grants, yet every signed-in joiner used to pay for the full permission
 * scan. On such a route neither call starts; both start, exactly as above, on the first
 * `NavigationEnd` that lands on an unflagged route (e.g. the meeting top bar's "My meetings"), and
 * at most once per app instance. `summaryResolved` stays `false` while deferred. Organizer-only
 * meeting details (host key) are resolved server-side and don't depend on this service.
 */
@Injectable({
  providedIn: 'root',
})
export class WriterGrantsService {
  private readonly projectService = inject(ProjectService);
  private readonly userService = inject(UserService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  private readonly hasWriterFoundationInternal: WritableSignal<boolean> = signal(false);
  private readonly hasWriterProjectInternal: WritableSignal<boolean> = signal(false);

  /** True once a writer-held project satisfying `computeIsFoundation` is known — fast path first, deferred sweep may widen later. */
  public readonly hasWriterFoundation: Signal<boolean> = this.hasWriterFoundationInternal.asReadonly();

  /** True once a writer-held non-foundation project is known — fast path first, deferred sweep may widen later. */
  public readonly hasWriterProject: Signal<boolean> = this.hasWriterProjectInternal.asReadonly();

  private readonly summaryResolvedInternal: WritableSignal<boolean> = signal(false);

  /**
   * True once the fast path has settled (granted, denied or failed closed), or there is no session to
   * ask about. The deferred sweep can still widen afterwards (inherited access), but it is idle-deferred
   * and slow, so a consumer that must decide "no access" waits for this rather than for the sweep.
   */
  public readonly summaryResolved: Signal<boolean> = this.summaryResolvedInternal.asReadonly();

  private readonly lookupFailedInternal: WritableSignal<boolean> = signal(false);
  /** The writer-summary retry in flight, shared by every caller until it settles. */
  private retrySummary$: Observable<void> | null = null;
  /** Set once the lookup has started, so the route opt-out never starts it twice. */
  private started = false;

  /**
   * True when the latest fast-path lookup failed (error or timeout) instead of answering. The grants
   * stay as they were, but a consumer that would read "no writer grant" as "no access" should offer a
   * retry ({@link retrySummary}) instead. Cleared by the next answer.
   */
  public readonly lookupFailed: Signal<boolean> = this.lookupFailedInternal.asReadonly();

  public constructor() {
    // Runs browser-only, once the first render is committed — see the class doc for why both
    // calls live here rather than at construction.
    afterNextRender(() => {
      // Anonymous/public routes have no session — both signals' default `false` is already the
      // correct answer, so skip the calls rather than let them 401 (LFXV2-3266).
      if (!this.userService.authenticated()) {
        this.summaryResolvedInternal.set(true);
        return;
      }

      this.startWhenRouteAllows();
    });
  }

  /**
   * Re-runs the fast-path lookup after it failed, recording whether it answered. Emits once settled,
   * so a caller can hold its pending state until then.
   */
  public retrySummary(): Observable<void> {
    // Concurrent callers (retries for different menu scopes) share one in-flight request.
    this.retrySummary$ ??= this.projectService.getWriterSummary().pipe(
      map((summary) => this.applySummary(summary)),
      finalize(() => (this.retrySummary$ = null)),
      takeUntilDestroyed(this.destroyRef),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.retrySummary$;
  }

  /**
   * Starts the lookup now unless the settled route opts out (#6418); otherwise waits for the first
   * `NavigationEnd` on an unflagged route. Initial navigation is non-blocking, so it may still be in
   * flight here — `router.navigated` is false until it ends, and the wait covers that case too.
   */
  private startWhenRouteAllows(): void {
    if (this.router.navigated && !this.isDeferredRoute()) {
      this.startLookup();
      return;
    }

    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        filter(() => !this.isDeferredRoute()),
        take(1),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.startLookup());
  }

  /** True when any level of the active route tree carries `DEFER_WRITER_GRANTS_ROUTE_DATA_KEY`. */
  private isDeferredRoute(): boolean {
    let snapshot: ActivatedRouteSnapshot | null = this.router.routerState.snapshot.root;
    while (snapshot) {
      if (snapshot.data[DEFER_WRITER_GRANTS_ROUTE_DATA_KEY] === true) return true;
      snapshot = snapshot.firstChild;
    }
    return false;
  }

  /** Fast path, then the idle-deferred sweep once it settles (see the class doc). Runs at most once. */
  private startLookup(): void {
    if (this.started) return;
    this.started = true;

    this.projectService
      .getWriterSummary()
      .pipe(
        // Schedule the deferred sweep once the fast path settles — resolved, failed closed, or
        // torn down early by destroy. Scheduling it eagerly in this same tick would instead race
        // the HTTP round trip, so runDeferredSweep's "skip if both already true" check would
        // almost never see a `true`. runWhenIdle itself no-ops the destroy case (see below).
        finalize(() => {
          this.summaryResolvedInternal.set(true);
          this.runWhenIdle(() => this.runDeferredSweep());
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((summary) => this.applySummary(summary));
  }

  /** Records a fast-path outcome: `null` is a failed lookup, anything else an answer to widen with. */
  private applySummary(summary: WriterSummary | null): void {
    this.lookupFailedInternal.set(summary === null);
    if (summary) this.widen(summary);
  }

  /** OR-merge — only ever widens, never narrows, so the fast path and deferred sweep can land in any order. */
  private widen(summary: WriterSummary): void {
    if (summary.hasWriterFoundation) this.hasWriterFoundationInternal.set(true);
    if (summary.hasWriterProject) this.hasWriterProjectInternal.set(true);
  }

  private runDeferredSweep(): void {
    // Signals only ever widen — with both already true, the sweep's result can't change anything.
    if (this.hasWriterFoundationInternal() && this.hasWriterProjectInternal()) {
      return;
    }

    this.projectService
      .getProjects()
      .pipe(map(summarizeWriterGrants), takeUntilDestroyed(this.destroyRef))
      .subscribe((summary) => this.widen(summary));
  }

  private runWhenIdle(cb: () => void): void {
    // Reachable from `finalize`, which also fires when destroy triggers takeUntilDestroyed's
    // early unsubscribe — by then this.destroyRef is already destroyed (R3Injector.destroy() sets
    // its destroyed flag before running teardown hooks), so onDestroy(...) below would throw.
    if (this.destroyRef.destroyed) {
      return;
    }

    if (typeof requestIdleCallback === 'function') {
      // requestIdleCallback has no minimum-delay guarantee of its own — floor it first so RUM's
      // post-request activity-settle window has a chance to close before we even try scheduling
      // (see IDLE_SWEEP_MIN_DELAY_MS's docstring). The idle-callback ceiling still applies on top.
      const floorId = setTimeout(() => {
        const idleId = requestIdleCallback(cb, { timeout: IDLE_SWEEP_TIMEOUT_MS });
        this.destroyRef.onDestroy(() => cancelIdleCallback(idleId));
      }, IDLE_SWEEP_MIN_DELAY_MS);
      this.destroyRef.onDestroy(() => clearTimeout(floorId));
    } else {
      const id = setTimeout(cb, IDLE_SWEEP_FALLBACK_DELAY_MS);
      this.destroyRef.onDestroy(() => clearTimeout(id));
    }
  }
}
