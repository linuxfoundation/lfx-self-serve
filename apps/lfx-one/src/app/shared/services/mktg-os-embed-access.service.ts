// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Injectable, PLATFORM_ID, Signal, signal, TransferState, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, NavigationStart, Router } from '@angular/router';
import {
  MKTG_OS_AGENTS_ENABLED_FLAG,
  MKTG_OS_EMBED_ACCESS_REQUEST_TIMEOUT_MS,
  MKTG_OS_EMBED_NO_INSTANCE_ACCESS,
  MKTG_OS_EMBED_ROUTE_DATA_KEY,
} from '@lfx-one/shared/constants';
import type {
  MktgOsDashboardProof,
  MktgOsDashboardRequest,
  MktgOsEmbedAccessResponse,
  MktgOsEmbedTicketResponse,
  MktgOsMemberResult,
  MktgOsMemberSearch,
} from '@lfx-one/shared/interfaces';
import { mktgOsEmbedRematchPath } from '@lfx-one/shared/utils';
import { catchError, EMPTY, filter, finalize, map, merge, Observable, of, shareReplay, switchMap, tap, timeout } from 'rxjs';

import { getRuntimeConfig } from '../providers/runtime-config.provider';
import { FeatureFlagService } from './feature-flag.service';
import { ProjectContextService } from './project-context.service';

/**
 * Which embedded Marketing OS instance serves a project, and whether the signed-in person is one of
 * its members.
 *
 * The server resolves only explicitly configured slugs
 * (`GET /api/mktg-os-embed/access`), so every answer here is the server's, kept per project for
 * this page's life. Nothing is worked out from the slug in the browser. Until the server has
 * answered for a project, no instance is assumed for it and none is ruled out: the route guard
 * waits for the answer, and the sidebar and the frame draw nothing on a guess.
 *
 * A request that fails, or takes longer than `MKTG_OS_EMBED_ACCESS_REQUEST_TIMEOUT_MS`, is no
 * answer. The guard and the sidebar both treat the project as one no instance serves (the built-in
 * Marketing kit, as an unlisted project always had), and the next navigation or project change
 * asks again.
 *
 * An answer that says the instance could not be reached (`reachable: false`, always with
 * `member: false`) is acted on but not kept as final: the instance is named, so the route still
 * frames its page (which says Marketing OS is temporarily unavailable), the sidebar shows no
 * Marketing OS, and the next navigation, project change or `access()` asks again, as after a
 * failed request.
 *
 * A deployment that lists no instance at all never asks: every project keeps the built-in
 * Marketing kit.
 */
@Injectable({
  providedIn: 'root',
})
export class MktgOsEmbedAccessService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly isEnabled = inject(FeatureFlagService).getBooleanFlag(MKTG_OS_AGENTS_ENABLED_FLAG, false);
  private readonly hasInstances = getRuntimeConfig(inject(TransferState)).mktgOsEmbedConfigured === true;
  private readonly baseUrl = '/api/mktg-os-embed';

  /** The server's answer per project slug (lower-cased). Only answers are kept, never a failure. */
  private readonly answers = signal<Readonly<Record<string, MktgOsEmbedAccessResponse>>>({});
  /** Projects (lower-cased) whose last request failed or timed out. The next answer clears one. */
  private readonly failures = signal<ReadonlySet<string>>(new Set());
  /** Requests still in flight, so the guard, the sidebar and the page share one per project (and one live one). */
  private readonly inFlight = new Map<string, Observable<MktgOsEmbedAccessResponse | null>>();

  /**
   * What the sidebar draws for the project in its menu (`decisionFor`): which instance serves it
   * and whether the signed-in person is a member there. `null` until the server has first answered, so
   * Marketing OS is never drawn on a guess.
   */
  public readonly menuAccess: Signal<MktgOsEmbedAccessResponse | null> = computed(() => this.decisionFor(this.projectContextService.menuContext()?.slug));

  public constructor() {
    this.keepAnswerFresh(computed(() => this.projectContextService.menuContext()?.slug));
    this.keepAnswerFresh(computed(() => this.projectContextService.activeContext()?.slug));
    this.keepPageMatchingProject();
  }

  /** The server's answer for a project; `null` until it has answered. */
  public answerFor(projectSlug: string | undefined): MktgOsEmbedAccessResponse | null {
    if (!projectSlug || !this.hasInstances) {
      return MKTG_OS_EMBED_NO_INSTANCE_ACCESS;
    }

    return this.answers()[projectSlug.toLowerCase()] ?? null;
  }

  /**
   * What to act on for a project: the server's answer, or, when the last request for it failed or
   * timed out, no instance (the built-in Marketing kit), which is what the route guard chose for it
   * too. `null` while the first request is still out.
   */
  public decisionFor(projectSlug: string | undefined): MktgOsEmbedAccessResponse | null {
    const answer = this.answerFor(projectSlug);
    if (answer || !projectSlug) {
      return answer;
    }

    return this.failures().has(projectSlug.toLowerCase()) ? MKTG_OS_EMBED_NO_INSTANCE_ACCESS : null;
  }

  /** The origin of the instance that serves a project, `''` when none does or the server has not said. */
  public originFor(projectSlug: string | undefined): string {
    return this.answerFor(projectSlug)?.origin ?? '';
  }

  /**
   * The server's answer for a project, asking only when it has not answered yet (a failed request,
   * and an answer that the instance could not be reached, are asked again). `null` when the
   * question could not be answered: the caller treats that as no instance and not a member.
   */
  public access(projectSlug: string | undefined): Observable<MktgOsEmbedAccessResponse | null> {
    const known = this.answerFor(projectSlug);
    return !projectSlug || known?.reachable ? of(known) : this.load(projectSlug);
  }

  /**
   * Ask the server again for a project even when it has answered, keeping that answer until the new
   * one lands. After a refused session, `live` starts a fresh check even if an ordinary request
   * is still in flight. The server checks membership on every request.
   */
  public refresh(projectSlug: string, live = false): Observable<MktgOsEmbedAccessResponse | null> {
    return this.load(projectSlug, live);
  }

  /**
   * Drop any cached browser `/access` answer (and failure / in-flight entry) belonging to
   * `orgSlug`, so the next route guard or sidebar check asks the server fresh (e.g. right after
   * accepting a Marketing OS invite).
   */
  public forgetOrg(orgSlug: string): void {
    const target = orgSlug.trim().toLowerCase();
    if (!target) {
      return;
    }

    const removedKeys = new Set<string>([target]);
    this.answers.update((current) => {
      let changed = false;
      const next: Record<string, MktgOsEmbedAccessResponse> = {};
      for (const [key, value] of Object.entries(current)) {
        if (key === target || value.org?.toLowerCase() === target) {
          removedKeys.add(key);
          changed = true;
        } else {
          next[key] = value;
        }
      }
      return changed ? next : current;
    });

    this.failures.update((current) => {
      let changed = false;
      const next = new Set(current);
      for (const key of removedKeys) {
        if (next.delete(key)) {
          changed = true;
        }
      }
      return changed ? next : current;
    });

    for (const key of removedKeys) {
      this.inFlight.delete(key);
      this.inFlight.delete(`${key}|live`);
    }
  }

  public memberSummary(message: MktgOsDashboardRequest, origin: string): Observable<MktgOsDashboardProof> {
    return this.http.post<MktgOsDashboardProof>(`${this.baseUrl}/members`, { ...message, origin }).pipe(
      timeout(30_000),
      map((result): MktgOsDashboardProof => {
        if (
          result?.ok !== true ||
          typeof result.ticket !== 'string' ||
          result.ticket.length > 4096 ||
          !/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]+$/.test(result.ticket)
        ) {
          return { ok: false };
        }
        return { ok: true, ticket: result.ticket };
      }),
      catchError(() => of({ ok: false as const }))
    );
  }

  public searchMembers(message: MktgOsMemberSearch, origin: string): Observable<MktgOsMemberResult> {
    return this.http.post<MktgOsMemberResult>(`${this.baseUrl}/members`, { ...message, origin }).pipe(
      timeout(25_000),
      catchError(() => of({ ok: false as const }))
    );
  }

  /** A signed ticket for the instance that serves the project. Errors when the person is not a member there. */
  public ticket(projectSlug: string): Observable<MktgOsEmbedTicketResponse> {
    return this.http.get<MktgOsEmbedTicketResponse>(`${this.baseUrl}/ticket`, { params: { project: projectSlug } });
  }

  /** Ask the server, once at a time per project (and once at a time live), and keep what it answers. */
  private load(projectSlug: string, live = false): Observable<MktgOsEmbedAccessResponse | null> {
    const key = projectSlug.toLowerCase();
    const flightKey = live ? `${key}|live` : key;
    const pending = this.inFlight.get(flightKey);
    if (pending) {
      return pending;
    }

    const params = { project: projectSlug };
    const request = this.http.get<MktgOsEmbedAccessResponse>(`${this.baseUrl}/access`, { params }).pipe(
      // The guard holds a navigation on this, so a server that does not answer in time is a failure.
      timeout(MKTG_OS_EMBED_ACCESS_REQUEST_TIMEOUT_MS),
      map((response): MktgOsEmbedAccessResponse => {
        // Only an explicit `false` is unreachable, and only an explicit `true` from a reachable
        // instance is a member; anything else the server sends is not.
        const reachable = response.reachable !== false;
        return { member: reachable && response.member === true, reachable, org: response.org ?? null, origin: response.origin || null };
      }),
      tap((answer) => {
        this.answers.update((answers) => ({ ...answers, [key]: answer }));
        this.clearFailure(key);
      }),
      // A failed or timed-out check is no answer: the project gets the built-in kit (`decisionFor`),
      // nothing is framed for it, and it is asked again next time.
      catchError(() => {
        this.failures.update((failures) => new Set(failures).add(key));
        return of(null);
      }),
      finalize(() => this.inFlight.delete(flightKey)),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.inFlight.set(flightKey, request);
    return request;
  }

  /**
   * Ask again whenever the project changes, so a membership gained or lost shows on the next switch, and
   * at the start of the next navigation when the last request for the project failed or said the
   * instance could not be reached, so an outage does not stick for the page's life. The guard of that navigation shares the
   * request. In the browser only, and only with the flag on and an instance configured, so a
   * deployment without the embedded app never makes this call. The answer already held is kept on
   * screen while the new one is fetched.
   */
  private keepAnswerFresh(slug: Signal<string | undefined>): void {
    const askFor = computed(() => (this.isBrowser && this.isEnabled() && this.hasInstances ? (slug() ?? null) : null));
    const retries = this.router.events.pipe(
      filter((event) => event instanceof NavigationStart),
      map(() => untracked(askFor)),
      filter((projectSlug) => !!projectSlug && untracked(() => this.needsAsking(projectSlug)))
    );
    merge(toObservable(askFor), retries)
      .pipe(switchMap((projectSlug) => (projectSlug ? this.load(projectSlug) : EMPTY)))
      .subscribe();
  }

  /**
   * Re-open Marketing OS when the page on screen belongs to the project that was just left.
   *
   * The framed app or the built-in kit is chosen when the address is matched
   * (`mktgOsEmbedEnabledGuard`). The project switcher changes project in place, rewriting the
   * address without a navigation, so nothing matched it again: the framed app's page said "Select a
   * project" for a project no instance serves, and the built-in kit stayed up for one an instance
   * serves. The address and which page is on screen are read together, at the end of a navigation,
   * so leaving Marketing OS is never mistaken for being on the wrong page of it. Nothing is decided
   * until the server has answered for the new project; a failed request decides the built-in kit,
   * as the guard does, and the navigation to it asks again.
   */
  private keepPageMatchingProject(): void {
    if (!this.isBrowser) {
      return;
    }

    const page = toSignal(
      this.router.events.pipe(
        filter((event) => event instanceof NavigationEnd),
        map(() => ({ url: this.router.url, framed: this.framedPageOnScreen(this.router.routerState.snapshot.root) }))
      ),
      { initialValue: null }
    );

    effect(() => {
      const slug = this.projectContextService.activeContext()?.slug;
      const current = page();
      const answer = this.decisionFor(slug);
      if (!slug || !current || !answer || !this.isEnabled()) {
        return;
      }

      const base = mktgOsEmbedRematchPath(current.url, current.framed, answer.origin !== null);
      if (base) {
        untracked(() => void this.router.navigate([base], { queryParams: { project: slug }, onSameUrlNavigation: 'reload' }));
      }
    });
  }

  /** Whether the last word on a project is not final: its request failed, or the instance could not be reached. */
  private needsAsking(projectSlug: string): boolean {
    const key = projectSlug.toLowerCase();
    return this.failures().has(key) || this.answers()[key]?.reachable === false;
  }

  /** Forget that the last request for a project failed, leaving the set as it is when it had not. */
  private clearFailure(key: string): void {
    if (!this.failures().has(key)) {
      return;
    }

    this.failures.update((failures) => {
      const next = new Set(failures);
      next.delete(key);
      return next;
    });
  }

  private framedPageOnScreen(root: ActivatedRouteSnapshot): boolean {
    for (let route: ActivatedRouteSnapshot | null = root; route; route = route.firstChild) {
      if (route.data[MKTG_OS_EMBED_ROUTE_DATA_KEY] === true) {
        return true;
      }
    }
    return false;
  }
}
