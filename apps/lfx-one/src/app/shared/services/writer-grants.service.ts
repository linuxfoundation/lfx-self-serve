// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { afterNextRender, DestroyRef, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { DEFER_WRITER_GRANTS_ROUTE_DATA_KEY } from '@lfx-one/shared/constants';
import { WriterSummary } from '@lfx-one/shared/interfaces';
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
 * `/meetings/:id` invite page) there's no session, so the call would just 401. `authenticated`
 * is seeded from `TransferState`/`REQUEST_CONTEXT` in `AppComponent`'s constructor, which runs
 * before `afterNextRender` callbacks fire, so the check below always sees the settled value.
 *
 * One lookup, kicked off post-hydration in `afterNextRender` (LFXV2-2857): `ProjectService.getWriterSummary()`
 * calls `GET /api/projects/writer-summary`, which returns the complete answer — direct, inherited
 * (one level below a direct grant) and global-team grants — in one ROOT check, one check per direct
 * grant (early exit) and a capped number of inherited checks, sharing concurrent lookups and caching the answer per user on the server for
 * `WRITER_SUMMARY_CACHE_TTL_MS` (#6419). There is no client-side sweep of every visible project.
 *
 * Both signals start `false` and only ever OR-merge to `true` — never back — so a retry after a
 * failed lookup can only widen them.
 *
 * **Route opt-out (#6418, epic #6417).** Routes whose `data` carries
 * `DEFER_WRITER_GRANTS_ROUTE_DATA_KEY: true` (the top-level meeting join and meeting not-found
 * pages) never read these grants, so signed-in joiners shouldn't pay for the lookup's permission
 * checks. On such a route the lookup doesn't start; it starts, exactly as above, on the first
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

  /** True once a writer-held project satisfying `computeIsFoundation` is known (directly or inherited). */
  public readonly hasWriterFoundation: Signal<boolean> = this.hasWriterFoundationInternal.asReadonly();

  /** True once a writer-held non-foundation project is known (directly or inherited). */
  public readonly hasWriterProject: Signal<boolean> = this.hasWriterProjectInternal.asReadonly();

  private readonly summaryResolvedInternal: WritableSignal<boolean> = signal(false);

  /**
   * True once the lookup has settled (granted, denied or failed closed), or there is no session to
   * ask about. A consumer that must decide "no access" waits for this.
   */
  public readonly summaryResolved: Signal<boolean> = this.summaryResolvedInternal.asReadonly();

  private readonly lookupFailedInternal: WritableSignal<boolean> = signal(false);
  /** The writer-summary retry in flight, shared by every caller until it settles. */
  private retrySummary$: Observable<void> | null = null;
  /** Set once the lookup has started, so the route opt-out never starts it twice. */
  private started = false;

  /**
   * True when the latest lookup failed (error or timeout) instead of answering, or answered only in
   * part (`WriterSummary.incomplete`: a server step failed, so a `false` is unconfirmed). The grants
   * stay as they were (an incomplete answer still widens them), but a consumer that would read "no
   * writer grant" as "no access" should offer a retry ({@link retrySummary}) instead. Cleared by the
   * next complete answer.
   */
  public readonly lookupFailed: Signal<boolean> = this.lookupFailedInternal.asReadonly();

  public constructor() {
    // Runs browser-only, once the first render is committed — see the class doc for why the
    // call lives here rather than at construction.
    afterNextRender(() => {
      // Anonymous/public routes have no session — both signals' default `false` is already the
      // correct answer, so skip the call rather than let it 401 (LFXV2-3266).
      if (!this.userService.authenticated()) {
        this.summaryResolvedInternal.set(true);
        return;
      }

      this.startWhenRouteAllows();
    });
  }

  /**
   * Re-runs the lookup after it failed, recording whether it answered. Emits once settled,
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

  /** The single writer-summary lookup (see the class doc). Runs at most once. */
  private startLookup(): void {
    if (this.started) return;
    this.started = true;

    this.projectService
      .getWriterSummary()
      .pipe(
        finalize(() => this.summaryResolvedInternal.set(true)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((summary) => this.applySummary(summary));
  }

  /**
   * Records a lookup outcome: `null` is a failed lookup, anything else an answer to widen with. An
   * `incomplete` answer widens with its confirmed grants but still counts as failed, so a retry is offered.
   */
  private applySummary(summary: WriterSummary | null): void {
    this.lookupFailedInternal.set(summary === null || summary.incomplete === true);
    if (summary) this.widen(summary);
  }

  /** OR-merge — only ever widens, never narrows. */
  private widen(summary: WriterSummary): void {
    if (summary.hasWriterFoundation) this.hasWriterFoundationInternal.set(true);
    if (summary.hasWriterProject) this.hasWriterProjectInternal.set(true);
  }
}
