// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { FormationService } from '@services/formation.service';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectContextService } from '@services/project-context.service';
import type {
  FilterPillOption,
  FormationQueueTiles,
  FormationsQueueFilterState,
  FormationsQueuePageTab,
  FormationsQueueResponse,
  ProjectApplicationAccessState,
} from '@lfx-one/shared/interfaces';
import {
  createEmptyFormationsQueueResponse,
  FORMATION_PIPELINE_COPY,
  FORMATION_PIPELINE_TAB_ID,
  FORMATION_QUEUE_COPY,
  FORMATIONS_QUEUE_PAGE_TAB_OPTIONS,
  LF_FOUNDATION_ROOT_SLUG,
  PROJECT_APPLICATION_FROM_FOUNDATION_COPY,
  PROJECT_APPLICATION_PARENT_QUERY_PARAM,
  PROJECT_APPLICATION_TABS,
} from '@lfx-one/shared/constants';
import { clearedPipelineUrlParams, withProposalsPendingCount } from '@lfx-one/shared/utils';
import { BehaviorSubject, catchError, combineLatest, distinctUntilChanged, EMPTY, filter, finalize, map, of, switchMap } from 'rxjs';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { FormationsPipelineComponent } from '../components/formations-pipeline/formations-pipeline.component';

import { FormationPageTabsComponent } from '../components/formation-page-tabs/formation-page-tabs.component';
import { FormationsTableComponent } from '../components/formations-table/formations-table.component';
import { ProjectApplicationsPanelComponent } from '../components/project-applications-panel/project-applications-panel.component';

/**
 * Foundation-lens Formations queue. #3037 adds a "Project proposals" page tab (`?tab=proposals`) — the
 * formation team's review queue for project applications. Applications have no parent, so the queue is
 * never scoped to a project tree; it is offered only on The Linux Foundation (`tlf`) and only to
 * `team:formation` members. Query-service still filters every document by the caller's access.
 */
@Component({
  selector: 'lfx-formations-queue',
  imports: [
    ButtonComponent,
    FormationsPipelineComponent,
    FormationPageTabsComponent,
    FormationsTableComponent,
    ProjectApplicationsPanelComponent,
    PageHeaderComponent,
  ],
  templateUrl: './formations-queue.component.html',
  styleUrl: './formations-queue.component.scss',
})
export class FormationsQueueComponent {
  private readonly formationService = inject(FormationService);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectApplicationService = inject(ProjectApplicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly tabs = PROJECT_APPLICATION_TABS;
  protected readonly pipelineTab = FORMATION_PIPELINE_TAB_ID;
  protected readonly proposeLabel = PROJECT_APPLICATION_FROM_FOUNDATION_COPY.proposeButton;

  private readonly refresh$ = new BehaviorSubject<void>(undefined);
  private readonly filters = signal<FormationsQueueFilterState>({ subStage: undefined, search: '' });
  // Starts true — this page has nothing meaningful to show before the first fetch resolves; false
  // would flash "No formations yet" for one frame.
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);

  /** `null` until the access check answers. One read answers both the formation-team and the LF-staff question. */
  private readonly access: Signal<ProjectApplicationAccessState | null> = toSignal(this.projectApplicationService.getAccessState(), { initialValue: null });
  private readonly isFormationTeam = computed(() => this.access()?.isFormationTeam ?? null);
  private readonly requestedTab: Signal<string | null> = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('tab'))), { initialValue: null });
  /** The proposals tab exists only on The Linux Foundation, and only for formation-team members. */
  private readonly isLfRoot = computed(() => this.projectContextService.selectedFoundation()?.slug === LF_FOUNDATION_ROOT_SLUG);
  protected readonly showProposalsTab = computed(() => this.isLfRoot() && this.isFormationTeam() === true);
  /**
   * The Pipeline tab is the formation team's, and LF staff's read-only view of it (#5544). Staff get no Project proposals tab:
   * `showProposalsTab` is unchanged.
   */
  protected readonly showPipelineTab = computed(() => this.isLfRoot() && (this.isFormationTeam() === true || this.access()?.isLfStaff === true));
  /**
   * A tab link that shows Pipeline instead: `?tab=proposals` opened by someone who sees Pipeline but not the proposals tab (LF
   * staff), or the retired `?tab=formations` (#7028).
   */
  private readonly ignoredTabLink = computed(
    () =>
      this.requestedTab() === 'formations' || (this.requestedTab() === PROJECT_APPLICATION_TABS.proposals && this.showPipelineTab() && !this.showProposalsTab())
  );
  /**
   * The page tabs, with the pending-proposals count (#5229) on the Project proposals tab once the shared staff read
   * has landed. No count while it is unread, failed or zero — never a guessed "(0)".
   */
  protected readonly pageTabOptions: Signal<FilterPillOption[]> = computed(() =>
    withProposalsPendingCount(FORMATIONS_QUEUE_PAGE_TAB_OPTIONS, this.projectApplicationService.pendingStaffCount()).filter(
      (option) => option.id !== PROJECT_APPLICATION_TABS.proposals || this.showProposalsTab()
    )
  );
  /**
   * The Pipeline tab (#5475) shows to whoever `showPipelineTab` admits and is the default there: no `?tab=` means
   * Pipeline, `?tab=proposals` picks the proposals tab for the formation team, and any other link (including the retired
   * `?tab=formations`) falls back to Pipeline. Everyone outside LF root and the formation team has no tabs and sees the
   * formations list, which is the only view of the queue they can read (the Pipeline is team- and staff-guarded).
   */
  protected readonly pageTab: Signal<FormationsQueuePageTab> = computed(() => {
    if (!this.showPipelineTab()) {
      return PROJECT_APPLICATION_TABS.formations;
    }
    return this.requestedTab() === PROJECT_APPLICATION_TABS.proposals && this.showProposalsTab()
      ? PROJECT_APPLICATION_TABS.proposals
      : FORMATION_PIPELINE_TAB_ID;
  });

  /**
   * Whether the formations read should run: only on the formations tab, and — for a `?tab=proposals` deep
   * link — only once the access check has answered, so a cold load doesn't fire a read it then discards.
   */
  private readonly formationsReadActive: Signal<boolean> = computed(() => {
    // A link that may land on the proposals or pipeline tab waits for the access answer rather than fire a read it discards.
    const requested = this.requestedTab();
    const mayLandElsewhere = requested === PROJECT_APPLICATION_TABS.proposals || this.isLfRoot();
    if (mayLandElsewhere && this.access() === null) {
      return false;
    }
    return this.pageTab() === PROJECT_APPLICATION_TABS.formations;
  });

  /**
   * `?parent=<selected foundation uid>` for the "Propose a project" button (#5187), or `null` before a foundation is
   * selected. The foundation is only a prefill hint for the formation team; it grants and places nothing, so any
   * viewer of this page may start a proposal from it — including on The Linux Foundation, where `showProposalsTab`
   * is deliberately unchanged.
   */
  protected readonly proposeQueryParams: Signal<Record<string, string> | null> = computed(() => {
    const uid = this.projectContextService.selectedFoundation()?.uid;
    return uid ? { [PROJECT_APPLICATION_PARENT_QUERY_PARAM]: uid } : null;
  });

  private readonly response: Signal<FormationsQueueResponse> = this.initResponse();
  protected readonly rows = computed(() => this.response().rows);
  /** The server's pre-filter counts, passed through to the table so its pill labels can carry them. */
  protected readonly queueTiles: Signal<FormationQueueTiles> = computed(() => this.response().tiles);
  // GH-2367: reflects the foundation the queue is actually scoped to, so the copy doesn't claim
  // "every foundation" once a `parent` filter has narrowed the rows to one.
  protected readonly subtitle = computed(() => {
    if (this.pageTab() === FORMATION_PIPELINE_TAB_ID) {
      return FORMATION_PIPELINE_COPY.description;
    }
    const foundation = this.projectContextService.selectedFoundation();
    return foundation ? FORMATION_QUEUE_COPY.foundationSubtitle(foundation.name) : FORMATION_QUEUE_COPY.allSubtitle;
  });

  /**
   * Someone who cannot see the Pipeline is sent to the foundation overview (#7028): not the formation team or LF staff, or a foundation
   * other than The Linux Foundation. Reactive, because the route guard runs only on entry and a foundation switch rewrites `?project=`
   * without re-running it. Waits for both answers, so a slow read never redirects a permitted viewer.
   */
  private readonly pipelineUnavailable = computed(() => {
    const foundation = this.projectContextService.selectedFoundation();
    const access = this.access();
    if (!foundation || !access) {
      return false;
    }
    return !this.isLfRoot() || !(access.isFormationTeam || access.isLfStaff);
  });

  public constructor() {
    toObservable(this.pipelineUnavailable)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => {
        // `?project=` is named explicitly: a foundation switch rewrites the address bar with `Location.replaceState`, so the Router's own
        // query params can still hold the previous foundation and a plain merge would send the user back to it.
        const project = this.projectContextService.selectedFoundation()?.slug;
        this.router.navigate(['/foundation/overview'], {
          queryParams: { tab: null, ...(project && { project }) },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });

    // The count needs the staff queue even while the Formations tab is showing. The read is shared with the
    // proposals panel (joined while in flight), and is made only for callers who can see the tab at all.
    toObservable(this.showProposalsTab)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => this.projectApplicationService.refreshStaff());

    // `?tab=proposals` is the formation team's. For staff it is ignored and Pipeline shows, so the address bar says so too (#5544);
    // the retired `?tab=formations` gets the same treatment. Pipeline is the default and carries no param.
    toObservable(this.ignoredTabLink)
      // Skipped while the overview redirect is required: that navigation clears `?tab=` too, and a second one here could cancel it.
      .pipe(
        filter((ignored) => ignored && !this.pipelineUnavailable()),
        takeUntilDestroyed()
      )
      .subscribe(() => this.router.navigate([], { relativeTo: this.route, queryParams: { tab: null }, queryParamsHandling: 'merge', replaceUrl: true }));
  }

  protected onPageTabChange(tab: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      // Pipeline is the default for those who see the tab, so it carries no param.
      // Leaving the Pipeline drops its filter and sort params; they belong to that tab only (#5619).
      queryParams: { tab: tab === FORMATION_PIPELINE_TAB_ID ? null : tab, ...(tab === FORMATION_PIPELINE_TAB_ID ? {} : clearedPipelineUrlParams()) },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onFiltersChange(filters: FormationsQueueFilterState): void {
    this.filters.set(filters);
  }

  protected onRetry(): void {
    // The error state's @else branch (formations-queue.component.html) destroys FormationsTableComponent,
    // which resets its own statusTab/searchForm to defaults — reset filters() to match, or the retried
    // fetch would run with stale filter values the freshly re-created table no longer displays.
    // filters.set() always allocates a fresh object, so it alone re-triggers initResponse()'s
    // combineLatest via the filters branch — an additional refresh$.next() here would double-fire.
    this.filters.set({ subStage: undefined, search: '' });
  }

  private initResponse(): Signal<FormationsQueueResponse> {
    // Unlike foundation-health.component.ts's selectedFoundationSlug$, this deliberately does NOT
    // filter(slug => !!slug): a null/no-foundation selection is a legitimate, must-still-fetch state
    // here (root scope = every formation, today's behavior), not an incomplete-context state to wait
    // out. That does mean a cold load fires one root-scoped fetch before
    // NavigationService.applyDefaultSelection seeds the default foundation, which switchMap then
    // discards — accepted, not fixed here, since skipping it would mean filtering out the same null
    // state this comment just said must still fetch. distinctUntilChanged only dedupes repeated
    // emissions of the *same* foundation (setFoundation's isSameProjectContext gate can still let a
    // re-enriched same-foundation object through) so an unrelated filters() change doesn't also
    // retrigger it as if the foundation had changed.
    const foundationUid$ = toObservable(this.projectContextService.selectedFoundation).pipe(
      map((foundation) => foundation?.uid),
      distinctUntilChanged()
    );
    return toSignal(
      // The formations read is skipped while the Project proposals tab is showing (#3037) — nothing renders it.
      combineLatest([this.refresh$, toObservable(this.filters), foundationUid$, toObservable(this.formationsReadActive).pipe(distinctUntilChanged())]).pipe(
        switchMap(([, filters, foundationUid, readActive]) => {
          if (!readActive) {
            return EMPTY;
          }
          this.loadFailed.set(false);
          this.loading.set(true);
          return this.formationService.getFormationsQueue(filters.subStage, filters.search, foundationUid).pipe(
            catchError((error: unknown) => {
              console.error('[FormationsQueue] Failed to load Formations queue', error);
              this.loadFailed.set(true);
              return of(createEmptyFormationsQueueResponse());
            }),
            finalize(() => this.loading.set(false))
          );
        })
      ),
      { initialValue: createEmptyFormationsQueueResponse() }
    );
  }
}
