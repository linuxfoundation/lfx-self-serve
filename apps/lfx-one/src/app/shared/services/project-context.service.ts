// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, Signal, signal, WritableSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { MARKETING_OPS_FGA_ENABLED_FLAG, PROJECT_ACCESS_LOOKUP, SELECTED_FOUNDATION_COOKIE_KEY, SELECTED_PROJECT_COOKIE_KEY } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import { Lens, MeetingWriteAccess, Project, ProjectContext, ProjectSettingsAccess } from '@lfx-one/shared/interfaces';
import { getFormationSubStageLabel, isBoardScopedPersona, isFormationBlockStage, isFormationStage, isSameProjectContext } from '@lfx-one/shared/utils';
import { SsrCookieService } from 'ngx-cookie-service-ssr';
import { catchError, combineLatest, filter, map, Observable, of, shareReplay, startWith, switchMap, tap } from 'rxjs';

import { isTransientHttpError } from '../utils/http-error.utils';
import { hasMeetingWriteAccess } from '../utils/write-access.util';
import { CookieRegistryService } from './cookie-registry.service';
import { FeatureFlagService } from './feature-flag.service';
import { LensService } from './lens.service';
import { PermissionsService } from './permissions.service';
import { PersonaService } from './persona.service';
import { ProjectService } from './project.service';
import { UserService } from './user.service';

/**
 * The Linux Foundation's own project slug — same literal already used as the default foundation
 * fallback in marketing-overview.component.ts and email-ctr-drawer.component.ts. Marketing-only
 * grant holders (no ED/board persona) have no cookie-restored foundation to fall back on, so this
 * seeds one deterministically rather than leaving them on a context-less dashboard.
 */
const MARKETING_ONLY_DEFAULT_FOUNDATION_SLUG = 'tlf';

@Injectable({
  providedIn: 'root',
})
export class ProjectContextService {
  private readonly cookieService = inject(SsrCookieService);
  private readonly cookieRegistry = inject(CookieRegistryService);
  private readonly featureFlagService = inject(FeatureFlagService);
  private readonly lensService = inject(LensService);
  private readonly location = inject(Location);
  private readonly permissionsService = inject(PermissionsService);
  private readonly personaService = inject(PersonaService);
  private readonly projectService = inject(ProjectService);
  private readonly router = inject(Router);
  private readonly userService = inject(UserService);
  /** Bumped by {@link refreshActiveProject} to re-run the active project's fetches once a write has changed its stage. */
  private readonly activeProjectRefresh = signal(0);

  private readonly isMarketingOpsFgaEnabled = this.featureFlagService.getBooleanFlag(MARKETING_OPS_FGA_ENABLED_FLAG, false);

  /** Same gating expression as dashboard.component.ts's `foundationDashboardType` and lens.service.ts's `initLensGrantInputs()`. */
  private readonly hasMarketingOnlyGrant: Signal<boolean> = computed(
    () => this.isMarketingOpsFgaEnabled() && (this.personaService.isMarketingAuditor() || this.personaService.isCampaignManager())
  );

  private readonly foundationStorageKey = SELECTED_FOUNDATION_COOKIE_KEY;
  private readonly projectStorageKey = SELECTED_PROJECT_COOKIE_KEY;

  private readonly foundationSelection: WritableSignal<ProjectContext | null> = signal<ProjectContext | null>(null);
  private readonly projectSelection: WritableSignal<ProjectContext | null> = signal<ProjectContext | null>(null);
  private readonly announcementDateLoading: WritableSignal<boolean> = signal(true);
  private readonly announcementDateHasError: WritableSignal<boolean> = signal(false);
  /**
   * True only once this context is allowed to read project settings. Upstream gates
   * `GET /projects/:uid/settings` on the `auditor` relation (writer implies auditor). Callers
   * who are neither never see a date, and must not be shown "Not set" for a value they
   * were not allowed to read.
   */
  private readonly announcementDateReadable: WritableSignal<boolean> = signal(false);

  /**
   * The context kind declared by the current route (`route.data.lens`), when it declares one.
   *
   * Takes precedence over {@link LensService.activeLens} when resolving which slot is active. The
   * route is a stronger statement of intent than the lens, and — unlike the lens — it does not
   * depend on data that arrives after hydration. `activeLens` is clamped to the allowed set, and
   * the writer-derived half of that set resolves post-hydration (LFXV2-2754), so on a deep link or
   * hard refresh onto `/foundation/...` the lens can still read `me` while `projectQueryParamGuard`
   * has already seeded the foundation slot. Resolving by lens there returns the *other* slot, and
   * because create flows build their payload from `activeContextUid()`, the artifact would be
   * created against a different project than the one `writerGuard` authorised. Honouring the route
   * closes that window, and stays correct even if the grants request fails outright.
   *
   * Set by `projectQueryParamGuard` on every navigation it runs for — to the declared kind, or
   * `null` where none is declared, so a stale override cannot outlive the route that set it.
   */
  private readonly routeLensKind: WritableSignal<'foundation' | 'project' | null> = signal<'foundation' | 'project' | null>(null);

  public readonly activeContext: Signal<ProjectContext | null> = this.initActiveContext();
  public readonly isFoundationContext: Signal<boolean> = this.initIsFoundationContext();
  public readonly activeContextUid: Signal<string> = computed(() => this.activeContext()?.uid || '');
  /**
   * The context the nav menu's selector shows: {@link activeContext}, except while the mobile drawer previews another
   * lens (`LensService.menuLens`, #4208) — then that lens's slot, so the page's own context stays untouched.
   */
  public readonly menuContext: Signal<ProjectContext | null> = this.initMenuContext();

  public readonly selectedFoundation: Signal<ProjectContext | null> = computed(() => this.foundationSelection());
  public readonly selectedProject: Signal<ProjectContext | null> = computed(() => this.projectSelection());

  /** The context kind the current route declares (see {@link routeLensKind}), exposed read-only. */
  public readonly activeRouteLensKind: Signal<'foundation' | 'project' | null> = computed(() => this.routeLensKind());

  /** Slug whose last re-read failed transiently, so {@link activeProject} still holds the record read before it (#7120). */
  private readonly refreshFailedSlug = signal<string | null>(null);
  /** The last record read for the active context, with the refresh count it was read at. */
  private confirmedProject: { slug: string; refresh: number; project: Project } | null = null;

  /** The strict re-read in flight or answered for one slug and refresh, so both readers get the same answer from one request. */
  private refreshRead: { slug: string; refresh: number; read$: Observable<Project | null> } | null = null;
  // Bumped whenever the (refresh, slug) pair changes; only the newest read may write.
  private readKey = '';
  private readGeneration = 0;

  /** True while the record on screen is older than the last refresh asked for; {@link retryActiveProjectRefresh} re-reads it. */
  public readonly activeProjectRefreshFailed: Signal<boolean> = computed(() => {
    const slug = this.refreshFailedSlug();
    return slug !== null && slug === this.activeContext()?.slug;
  });

  /**
   * Full `Project` for the current active context — shared by `canWrite` and the Formation
   * signals below so all three ride one fetch. Read this (not a fresh `getProject` call) for any
   * other field the currently active project needs — see `FormationCardComponent` (GH-1955).
   */
  public readonly activeProject: Signal<Project | null> = this.initActiveProjectDetails();

  /** Writer permission for the current active context — drives CTA visibility across dashboards. */
  public readonly canWrite: Signal<boolean> = computed(() => this.activeProject()?.writer === true);

  /**
   * Formation sub-stage label for the current active context (e.g. `'Engaged'`), or `null`
   * outside Formation. Single source of truth for the project dashboard's Formation badge and
   * sidebar card (GH-1955) — do not add another independent `getProject`/`getProjectSettings`
   * fetch for Formation-derived state; read this signal and its siblings below
   * (`isActiveProjectInFormation`, `isActiveProjectConfidential`, `activeProjectAnnouncementDate`)
   * instead. {@link projectSettingsAccess} decides whether settings may be read (GH-2794), from the
   * `auditor` answer this same shared `PROJECT_ACCESS_LOOKUP` fetch already carries (#6980).
   */
  public readonly activeProjectFormationSubStage: Signal<string | null> = computed(() => getFormationSubStageLabel(this.activeProject()?.stage));

  /** True when the current active context is in Draft or any Formation sub-stage. */
  public readonly isActiveProjectInFormation: Signal<boolean> = computed(() => isFormationStage(this.activeProject()?.stage));

  /**
   * True only for the `FormationConfidential` stage — mutually exclusive with the other Formation
   * sub-stages, never layered on top of one. Read this instead of comparing
   * `activeProjectFormationSubStage()` against the label string `'Confidential'`, which is a
   * display label, not a stage identity, and can drift independently of the stage enum.
   */
  public readonly isActiveProjectConfidential: Signal<boolean> = computed(() => this.activeProject()?.stage === ProjectStage.FormationConfidential);

  /**
   * Whether the caller may read `GET /projects/:uid/settings` for the active project, tagged
   * with that project's uid. Upstream gates the read on `auditor`, and writer implies auditor.
   * `canRead` is false when the caller is neither, or when the auditor check fails — that is
   * not an empty settings document. Shared by the announcement-date pipeline and
   * `ProjectStaffCardComponent` so a project overview makes the check once (GH-2794). Derived from
   * {@link activeProject}, whose `PROJECT_ACCESS_LOOKUP` fetch already carries the auditor answer,
   * so it makes no request of its own (#6980).
   */
  public readonly projectSettingsAccess: Signal<ProjectSettingsAccess | null> = this.initProjectSettingsAccess();

  /**
   * Announcement-date tri-state for the current active context, shared by `FormationCardComponent`
   * and `ProjectDashboardComponent` (GH-1955) so both ride one `PermissionsService.getProjectSettings`
   * fetch instead of two independent ones. Read {@link activeProjectAnnouncementDateLoading} /
   * {@link activeProjectAnnouncementDateHasError} alongside this for the loading/error state, and
   * {@link activeProjectAnnouncementDateReadable} to tell "no date" apart from "this caller may
   * not read settings" (GH-2794).
   */
  public readonly activeProjectAnnouncementDate: Signal<string | null> = this.initActiveProjectAnnouncementDate();
  public readonly activeProjectAnnouncementDateLoading: Signal<boolean> = this.announcementDateLoading.asReadonly();
  public readonly activeProjectAnnouncementDateHasError: Signal<boolean> = this.announcementDateHasError.asReadonly();
  /** False when the date was not requested — non-formation projects, or a caller who is neither writer nor auditor. */
  public readonly activeProjectAnnouncementDateReadable: Signal<boolean> = this.announcementDateReadable.asReadonly();

  /**
   * The active context's project `stage` (e.g. `"Formation - Exploratory"`). `ProjectContext`
   * itself never carries `stage` — `projectQueryParamGuard` builds it from a `Project` response but
   * drops that field — so this reads it via a `ProjectService.getProject` call keyed off
   * `activeContext`, not a derivation of it. That call requests the shared `PROJECT_ACCESS_LOOKUP`
   * variant, so it rides the same cached entry as `projectQueryParamGuard`'s recovery lookup and
   * {@link activeProject} (#6980); the value reflects the project's stage as of its first fetch this
   * session, not a live re-check on every context change. `null`
   * while resolving, absent, or unauthenticated — `activeProjectStageResolved` tells those apart.
   */
  public readonly activeProjectStage: Signal<string | null> = computed(() => this.activeProjectStageFetch() ?? null);

  /**
   * False from a context change until that context's stage fetch answers (#2754). `SidebarNavService`
   * renders no project-lens items in that window rather than a nav shape the resolved stage may then
   * collapse. Unlike `activeProject`, this pipeline does clear the previous value when a fetch starts:
   * nothing reads a transient null here as an access loss (contrast `initActiveProjectDetails`).
   */
  public readonly activeProjectStageResolved: Signal<boolean> = computed(() => this.activeProjectStageFetch() !== undefined);

  /** `undefined` while a stage fetch is in flight for the current context; otherwise the resolved stage, or `null`. */
  private readonly activeProjectStageFetch: Signal<string | null | undefined> = this.initActiveProjectStageFetch();

  /**
   * The previewed lens's project (#4208) — `undefined` while its fetch is in flight, `null` without a preview, a context
   * or a session. Rides the same per-slug `getProject` cache as `activeProject`, so a context already seen answers
   * synchronously.
   */
  private readonly menuProjectFetch: Signal<Project | null | undefined> = this.initMenuProjectFetch();
  /**
   * {@link activeProjectStage}, {@link activeProjectStageResolved} and {@link canWrite} for the nav menu: the active
   * context's, except while the mobile drawer previews another lens — then {@link menuContext}'s, so the previewed menu
   * is shaped by the project it will land on rather than by the page underneath.
   */
  public readonly menuProjectStage: Signal<string | null> = computed(() =>
    this.lensService.previewingMenuLens() ? (this.menuProjectFetch()?.stage ?? null) : this.activeProjectStage()
  );
  public readonly menuProjectStageResolved: Signal<boolean> = computed(() =>
    this.lensService.previewingMenuLens() ? this.menuProjectFetch() !== undefined : this.activeProjectStageResolved()
  );
  public readonly menuCanWrite: Signal<boolean> = computed(() =>
    this.lensService.previewingMenuLens() ? this.menuProjectFetch()?.writer === true : this.canWrite()
  );
  /**
   * The full `Project` the nav menu is shaped by: the active context's record, except while the mobile drawer previews
   * another lens — then {@link menuContext}'s. Callers should confirm its `uid` matches the context they read it for, as
   * either record can briefly describe the previous project while a switch is in flight.
   */
  public readonly menuProject: Signal<Project | null> = computed(() =>
    this.lensService.previewingMenuLens() ? (this.menuProjectFetch() ?? null) : this.activeProject()
  );

  /**
   * Meeting-authoring permission for the current active context, paired with the context uid it was
   * resolved against: writer *or* meeting coordinator.
   * @description Distinct from {@link canWrite}, which is writer-only. A meeting coordinator can create
   * and edit meetings without being a project writer, so gating a meeting action on `canWrite` locks out
   * a legitimate coordinator — including from the meeting they just created. Lives here rather than in
   * one dashboard so every meeting surface asks the same question.
   *
   * Most callers want {@link canWriteMeetings}. Read this pair only to distinguish a *revoked* grant
   * from the active context moving to another project — see {@link MeetingWriteAccess}.
   */
  public readonly meetingWriteAccess: Signal<MeetingWriteAccess> = this.initMeetingWriteAccess();

  /** {@link meetingWriteAccess} without the context it was resolved against. */
  public readonly canWriteMeetings: Signal<boolean> = computed(() => this.meetingWriteAccess().canWrite);

  /** Salesforce 18-char ID for the active foundation — resolves PCC deep-link targets. `null` while resolving or unavailable. */
  public readonly selectedFoundationSfid: Signal<string | null> = this.initSelectedFoundationSfid();

  public constructor() {
    // Restore the prior selection so the active context survives a refresh regardless of lens.
    this.foundationSelection.set(this.loadFromCookie(this.foundationStorageKey));
    this.projectSelection.set(this.loadFromCookie(this.projectStorageKey));

    // Marketing-only grant holders (no ED/board persona) have no cookie-restored foundation to
    // fall back on — seed one so they land on a real foundation dashboard instead of a
    // context-less one. Re-checked on every `hasMarketingOnlyGrant` emission (persona/flag data
    // arrives post-hydration) but only acts while no foundation has been set by cookie restore
    // or an explicit selection made since.
    //
    // `personaService.marketingGrantSlug()` — not `projectSelection()`, which serves unrelated
    // general navigation and can be stale or unrelated to the grant — holds the exact project a
    // *project-scoped* probe (sidebar-nav.service.ts's `marketingPersonaSlug`, or a route guard)
    // most recently verified the grant against, or `null` for a ROOT-scoped grant with no single
    // project to seed. Fall back to TLF only in the `null` case (LFXV2-2235 review findings on
    // project-context.service.ts: a stale `projectSelection` can seed an unrelated/unauthorized
    // foundation, and unconditionally seeding TLF can trigger a re-probe that legitimately
    // overwrites an already-confirmed project-scoped grant with TLF's unrelated `false` result).
    // PROJECT_ACCESS_LOOKUP (#6980): the seeded foundation becomes the active context, so
    // activeProject's lookup for the same slug replays this entry instead of a second read.
    toObservable(this.hasMarketingOnlyGrant)
      .pipe(
        filter((hasGrant) => hasGrant && !this.foundationSelection()),
        switchMap(() =>
          this.projectService.getProject(this.personaService.marketingGrantSlug() || MARKETING_ONLY_DEFAULT_FOUNDATION_SLUG, false, PROJECT_ACCESS_LOOKUP)
        ),
        filter((project): project is NonNullable<typeof project> => !!project && !this.foundationSelection())
      )
      .subscribe((project) => {
        this.setFoundation({ uid: project.uid, name: project.name, slug: project.slug, logoUrl: project.logo_url }, false);
      });
  }

  /**
   * Re-fetches the active project's record and stage after a write moved it (#5134: the formation card's
   * stage edit), so the nav and badges stop showing the previous stage until the context reloads. Only the
   * ACTIVE context is touched — it is never replaced. On the foundation drill-down the card edits a child
   * while the context stays the foundation, so a uid that is not the active context's is a no-op.
   */
  public refreshActiveProject(projectUid: string): void {
    if (projectUid && this.activeContextUid() === projectUid) {
      this.activeProjectRefresh.update((count) => count + 1);
    }
  }

  /** Re-runs a refresh that failed transiently, keeping the last confirmed record on screen until it answers. */
  public retryActiveProjectRefresh(): void {
    this.activeProjectRefresh.update((count) => count + 1);
  }

  // The URL sync runs outside the same-context early return: a stale `?project=` left by a prior
  // selection must still be corrected when the incoming selection already matches the current one.
  public setFoundation(foundation: ProjectContext, syncUrl = true): void {
    if (!isSameProjectContext(this.foundationSelection(), foundation)) {
      this.foundationSelection.set(foundation);
      this.persistToCookie(this.foundationStorageKey, foundation);
    }
    if (syncUrl) {
      this.syncProjectQueryParam(foundation.slug);
    }
  }

  public setProject(project: ProjectContext, syncUrl = true): void {
    if (!isSameProjectContext(this.projectSelection(), project)) {
      this.projectSelection.set(project);
      this.persistToCookie(this.projectStorageKey, project);
    }
    if (syncUrl) {
      this.syncProjectQueryParam(project.slug);
    }
  }

  /** Records the kind the current route declares, so context resolution can prefer it over the lens. */
  public setRouteLensKind(kind: 'foundation' | 'project' | null): void {
    this.routeLensKind.set(kind);
  }

  public clearFoundation(syncUrl = true): void {
    this.foundationSelection.set(null);
    this.persistToCookie(this.foundationStorageKey, null);
    if (syncUrl) {
      this.syncProjectQueryParam(null);
    }
  }

  public clearProject(syncUrl = true): void {
    this.projectSelection.set(null);
    this.persistToCookie(this.projectStorageKey, null);
    if (syncUrl) {
      this.syncProjectQueryParam(null);
    }
  }

  /**
   * Whether the signed-in user may author meetings in one named project.
   * @description The ambient `canWriteMeetings` answers this for the active context only, which is
   * the wrong question whenever a surface acts on a project it isn't currently sitting in — a
   * group-scoped meeting create, or a toast offering to reopen a meeting saved somewhere else.
   * One `PROJECT_ACCESS_LOOKUP` lookup answers it (#6980): writer or meeting coordinator, per
   * `hasMeetingWriteAccess`. Upstream skips the coordinator check for writers, and runs it for
   * everyone else on the same request, so the active project's lookup answers it from cache.
   * @param slugOrUid Project slug or uid; `ProjectService.getProject` accepts either.
   */
  public meetingWriteAccessFor(slugOrUid: string): Observable<boolean> {
    return this.projectService.getProject(slugOrUid, false, PROJECT_ACCESS_LOOKUP).pipe(
      map((project) => hasMeetingWriteAccess(project)),
      catchError(() => of(false))
    );
  }

  /**
   * Updates the ?project= query param in the current URL via Location.replaceState —
   * no Angular navigation is triggered, so guards and resolvers are not re-evaluated.
   * Skipped when a navigation is already in flight: the URL already carries the correct
   * param (deep-link) or the caller's own navigation will set the destination URL.
   *
   * Built from `location.path(true)` — the live address WITH its `#fragment`, as
   * `AppComponent.initProjectQueryParamSync` reads it — not `router.url`. The router never sees a
   * `replaceState`, so `router.url` is the URL of the last NAVIGATION: rebuilding from it dropped
   * any parameter another `replaceState` had written since (the campaigns page's `?event=`, #4756)
   * or brought back that parameter's stale value — even when re-selecting the same foundation.
   */
  private syncProjectQueryParam(slug: string | null): void {
    if (this.router.getCurrentNavigation()) {
      return;
    }
    const urlTree = this.router.parseUrl(this.location.path(true));
    if (slug === null) {
      delete urlTree.queryParams['project'];
    } else {
      urlTree.queryParams['project'] = slug;
    }
    this.location.replaceState(this.router.serializeUrl(urlTree));
  }

  private persistToCookie(key: string, context: ProjectContext | null): void {
    if (context === null) {
      this.cookieService.delete(key, '/');
      this.cookieRegistry.unregisterCookie(key);
      return;
    }
    this.cookieService.set(key, JSON.stringify(context), {
      expires: 30,
      path: '/',
      sameSite: 'Lax',
      secure: process.env['NODE_ENV'] === 'production',
    });
    this.cookieRegistry.registerCookie(key);
  }

  private loadFromCookie(key: string): ProjectContext | null {
    try {
      const stored = this.cookieService.get(key);
      if (!stored) {
        return null;
      }
      const parsed = JSON.parse(stored) as Partial<ProjectContext>;
      if (typeof parsed?.uid === 'string' && typeof parsed?.slug === 'string' && typeof parsed?.name === 'string') {
        return parsed as ProjectContext;
      }
    } catch {
      /* invalid cookie data */
    }
    return null;
  }

  private initActiveContext(): Signal<ProjectContext | null> {
    return computed(() => {
      // The route wins when it declares a kind — see `routeLensKind`.
      const routeKind = this.routeLensKind();
      if (routeKind) {
        return routeKind === 'foundation' ? this.foundationSelection() : this.projectSelection();
      }

      return this.contextForLens(this.lensService.activeLens());
    });
  }

  private initMenuContext(): Signal<ProjectContext | null> {
    return computed(() => {
      // A previewed lens has no route behind it yet, so its slot is resolved by the lens alone.
      if (!this.lensService.previewingMenuLens()) {
        return this.activeContext();
      }
      return this.contextForLens(this.lensService.menuLens());
    });
  }

  /** The selection slot a lens reads when no route declares a kind. */
  private contextForLens(lens: Lens): ProjectContext | null {
    switch (lens) {
      case 'foundation':
        return this.foundationSelection();
      case 'project':
        return this.projectSelection();
      case 'me':
      case 'org':
        return isBoardScopedPersona(this.personaService.currentPersona()) ? this.foundationSelection() : this.projectSelection();
      default:
        return null;
    }
  }

  private initIsFoundationContext(): Signal<boolean> {
    return computed(() => {
      // Kept in lockstep with `initActiveContext` — the two must never disagree about which slot is active.
      const routeKind = this.routeLensKind();
      if (routeKind) {
        return routeKind === 'foundation';
      }

      const lens = this.lensService.activeLens();

      switch (lens) {
        case 'foundation':
          return true;
        case 'project':
          return false;
        case 'me':
        case 'org':
          return isBoardScopedPersona(this.personaService.currentPersona());
        default:
          return false;
      }
    });
  }

  private initActiveProjectDetails(): Signal<Project | null> {
    return toSignal(
      combineLatest([toObservable(this.activeContext), toObservable(this.userService.authenticated), toObservable(this.activeProjectRefresh)]).pipe(
        switchMap(([ctx, authenticated]) => {
          // Anonymous/public routes have no session — /api/projects/:slug would just 401 (LFXV2-3266).
          if (!ctx?.slug || !authenticated) {
            return of(null);
          }
          // getProject already catches its own errors and logs, resolving to null — no outer catchError needed.
          //
          // Deliberately no startWith(null) here, unlike initSelectedFoundationSfid below: canWrite
          // reads this signal, and evictOnWriteAccessLoss() (vote/survey/mailing-list manage pages)
          // takes the *first* true→false transition as a genuine access loss and navigates away. A
          // transient null on every project switch — not just a real loss of access — would evict an
          // organizer mid-edit. Formation's badge/card briefly showing the previous project's stage
          // during a switch is an accepted, pre-existing trade-off (this is the same staleness
          // canWrite itself already had before this ticket).
          // PROJECT_ACCESS_LOOKUP (#6980): one fetch also answers projectSettingsAccess and
          // canWriteMeetings, and replays the entry projectQueryParamGuard's recovery lookup created.
          return this.readActiveProject(ctx.slug);
        })
      ),
      { initialValue: null }
    );
  }

  /**
   * The active context's record, for {@link activeProject} and the stage fetch. A re-read after {@link refreshActiveProject}
   * reads strictly so a failure keeps its status: a transient one (network, 408, 429, 5xx) answers with the last confirmed
   * record and flags it, while anything else (403 and 404 included) is a real answer and resolves to `null` (#7120).
   */
  private readActiveProject(slug: string): Observable<Project | null> {
    const refresh = this.activeProjectRefresh();
    if (this.refreshRead?.slug === slug && this.refreshRead.refresh === refresh) {
      return this.refreshRead.read$;
    }
    const held = this.confirmedProject?.slug === slug ? this.confirmedProject : null;
    // `shareReplay` keeps a superseded read alive, so one overtaken by a newer refresh or a context switch must write nothing.
    const key = `${refresh}:${slug}`;
    if (key !== this.readKey) {
      this.readKey = key;
      this.readGeneration++;
    }
    const generation = this.readGeneration;
    const isCurrent = (): boolean => generation === this.readGeneration && this.activeContext()?.slug === slug;
    const remember = (project: Project | null): void => {
      if (!isCurrent()) return;
      this.confirmedProject = project ? { slug, refresh, project } : null;
      this.refreshFailedSlug.set(null);
    };

    if (!held || refresh === held.refresh) {
      this.refreshRead = null;
      return this.projectService.getProject(slug, false, PROJECT_ACCESS_LOOKUP).pipe(tap(remember));
    }

    const read$ = this.projectService.getProjectStrict(slug, PROJECT_ACCESS_LOOKUP).pipe(
      tap(remember),
      catchError((error: unknown) => {
        console.error('ProjectContextService: failed to refresh the active project', error);
        if (isTransientHttpError(error)) {
          if (isCurrent()) this.refreshFailedSlug.set(slug);
          return of(held.project);
        }
        remember(null);
        return of(null);
      }),
      shareReplay(1)
    );
    this.refreshRead = { slug, refresh, read$ };
    return read$;
  }

  /**
   * Read straight off {@link activeProject} (#6980): its `PROJECT_ACCESS_LOOKUP` fetch carries the
   * auditor answer, so there is no separate probe. `writer === true` is load-bearing: the server
   * skips the auditor check for writers and leaves `auditor` undefined. A failed auditor check also
   * leaves it undefined, which reads as no access, as the separate probe's did.
   */
  private initProjectSettingsAccess(): Signal<ProjectSettingsAccess | null> {
    return computed(() => {
      const project = this.activeProject();
      if (!project?.uid) {
        return null;
      }
      return { uid: project.uid, canRead: project.writer === true || project.auditor === true };
    });
  }

  /**
   * The date is only rendered for a formation-stage project, and only when
   * {@link projectSettingsAccess} says this caller may read settings. Anyone else never
   * hits `/permissions` (GH-2794).
   */
  private initActiveProjectAnnouncementDate(): Signal<string | null> {
    return toSignal(
      combineLatest([toObservable(this.activeProject), toObservable(this.projectSettingsAccess)]).pipe(
        switchMap(([project, access]) => {
          if (!project?.uid || !(isFormationStage(project.stage) || isFormationBlockStage(project.stage)) || access?.uid !== project.uid || !access.canRead) {
            this.clearAnnouncementDate();
            return of(null);
          }
          return this.fetchAnnouncementDate(project.uid);
        })
      ),
      { initialValue: null }
    );
  }

  private clearAnnouncementDate(): void {
    this.announcementDateLoading.set(false);
    this.announcementDateHasError.set(false);
    this.announcementDateReadable.set(false);
  }

  private fetchAnnouncementDate(uid: string): Observable<string | null> {
    this.announcementDateLoading.set(true);
    this.announcementDateHasError.set(false);
    this.announcementDateReadable.set(true);
    return this.permissionsService.getProjectSettings(uid).pipe(
      map((settings) => settings.announcement_date || null),
      tap(() => this.announcementDateLoading.set(false)),
      catchError((error) => {
        // A 403 here is upstream refusing a caller the auditor check said was allowed.
        // It is an authorization outcome, not a failed load — logging it as a console
        // error is what put GH-2794 into RUM.
        if (!(error instanceof HttpErrorResponse && error.status === 403)) {
          console.error('ProjectContextService: failed to load announcement date', error);
        }
        this.announcementDateLoading.set(false);
        this.announcementDateHasError.set(true);
        return of(null);
      })
    );
  }

  private initActiveProjectStageFetch(): Signal<string | null | undefined> {
    return toSignal(
      combineLatest([toObservable(this.activeContext), toObservable(this.userService.authenticated), toObservable(this.activeProjectRefresh)]).pipe(
        switchMap(([ctx, authenticated]) => {
          if (!ctx?.slug || !authenticated) {
            return of(null);
          }
          return this.readActiveProject(ctx.slug).pipe(
            map((project): string | null => project?.stage ?? null),
            // Marks the fetch as in flight the moment the context changes; a cached slug answers
            // synchronously, so consumers never observe the marker for a project already seen.
            startWith(undefined)
          );
        })
      ),
      { initialValue: undefined }
    );
  }

  private initMenuProjectFetch(): Signal<Project | null | undefined> {
    // Keyed on the previewed context only: without a preview the menu reads the active context's signals instead.
    const previewedContext = computed(() => (this.lensService.previewingMenuLens() ? this.menuContext() : null));
    return toSignal(
      combineLatest([toObservable(previewedContext), toObservable(this.userService.authenticated)]).pipe(
        switchMap(([ctx, authenticated]) => {
          if (!ctx?.slug || !authenticated) {
            return of(null);
          }
          return this.projectService.getProject(ctx.slug, false, PROJECT_ACCESS_LOOKUP).pipe(startWith(undefined));
        })
      ),
      { initialValue: undefined }
    );
  }

  private initMeetingWriteAccess(): Signal<MeetingWriteAccess> {
    return toSignal(
      combineLatest([toObservable(this.activeContext), toObservable(this.userService.authenticated)]).pipe(
        switchMap(([ctx, authenticated]) => {
          // The uid is carried through the pipeline rather than read back out of `activeContextUid()`
          // so the answer and the context it answers for change in one step. Composed outside, they
          // do not: the uid moves as soon as the context does, while the answer trails a round trip
          // behind, and for that gap the previous project's verdict reads as the new project's.
          const contextUid = ctx?.uid ?? '';

          // Anonymous/public routes have no session — /api/projects/:slug would just 401 (LFXV2-3266),
          // same as the two siblings above. It also puts the recompute back: gated on the context
          // alone this ran once per navigation and never again, so a session that settled after the
          // context — or was lost mid-visit — left the answer computed against the wrong one. The
          // unauthenticated result is `false` either way, via the `catchError` below; what changes is
          // that it is no longer a wasted round trip, and that it re-evaluates when the session does.
          if (!ctx?.slug || !authenticated) {
            return of({ contextUid, canWrite: false });
          }
          // meetingWriteAccessFor requests the shared PROJECT_ACCESS_LOOKUP entry, so on a page load
          // it replays the one fetch projectQueryParamGuard and activeProject already share (#6980).
          return this.meetingWriteAccessFor(ctx.slug).pipe(map((canWrite) => ({ contextUid, canWrite })));
        })
      ),
      { initialValue: { contextUid: '', canWrite: false } }
    );
  }

  private initSelectedFoundationSfid(): Signal<string | null> {
    return toSignal(
      combineLatest([toObservable(this.selectedFoundation), toObservable(this.userService.authenticated)]).pipe(
        switchMap(([foundation, authenticated]) => {
          // Anonymous/public routes have no session — /api/projects/:uid/sfid would just 401 (LFXV2-3266).
          if (!foundation?.uid || !authenticated) {
            return of(null);
          }
          return this.projectService.getProjectSfid(foundation.uid).pipe(startWith(null));
        })
      ),
      { initialValue: null }
    );
  }
}
