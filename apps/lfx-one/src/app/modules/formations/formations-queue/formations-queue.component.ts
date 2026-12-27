// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { ProjectApplicationService } from '@services/project-application.service';
import { ProjectContextService } from '@services/project-context.service';
import type { FilterPillOption, FormationsQueuePageTab, ProjectApplicationAccessState } from '@lfx-one/shared/interfaces';
import {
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
import { filter, map } from 'rxjs';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { FormationsPipelineComponent } from '../components/formations-pipeline/formations-pipeline.component';

import { FormationPageTabsComponent } from '../components/formation-page-tabs/formation-page-tabs.component';
import { ProjectApplicationsPanelComponent } from '../components/project-applications-panel/project-applications-panel.component';

/**
 * Foundation-lens Formations page: the Pipeline, and Project proposals. It is The Linux Foundation's; anyone else is sent to the
 * foundation overview (#7028, #7120). #3037 adds a "Project proposals" page tab (`?tab=proposals`) — the
 * formation team's review queue for project applications. Applications have no parent, so the queue is
 * never scoped to a project tree; it is offered only on The Linux Foundation (`tlf`) and only to
 * `team:formation` members. Query-service still filters every document by the caller's access.
 */
@Component({
  selector: 'lfx-formations-queue',
  imports: [ButtonComponent, FormationsPipelineComponent, FormationPageTabsComponent, ProjectApplicationsPanelComponent, PageHeaderComponent],
  templateUrl: './formations-queue.component.html',
  styleUrl: './formations-queue.component.scss',
})
export class FormationsQueueComponent {
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectApplicationService = inject(ProjectApplicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly tabs = PROJECT_APPLICATION_TABS;
  protected readonly pipelineTab = FORMATION_PIPELINE_TAB_ID;
  protected readonly proposeLabel = PROJECT_APPLICATION_FROM_FOUNDATION_COPY.proposeButton;

  /** `null` until the access check answers. One read answers both the formation-team and the LF-staff question. */
  private readonly access: Signal<ProjectApplicationAccessState | null> = toSignal(this.projectApplicationService.getAccessState(), { initialValue: null });
  private readonly isFormationTeam = computed(() => this.access()?.isFormationTeam ?? null);
  private readonly requestedTab: Signal<string | null> = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('tab'))), { initialValue: null });
  /** The proposals tab exists only on The Linux Foundation, and only for formation-team members. */
  private readonly isLfRoot = computed(() => this.projectContextService.selectedFoundation()?.slug === LF_FOUNDATION_ROOT_SLUG);
  protected readonly showProposalsTab = computed(() => this.isLfRoot() && this.isFormationTeam() === true);
  /**
   * The Pipeline tab is the formation team's, and LF staff's read-only view of it (#5544). Staff get no Project proposals tab:
   * `showProposalsTab` is unchanged. It also shows before a foundation is selected, since the guard has already turned away a
   * selected foundation other than The Linux Foundation (#7120).
   */
  protected readonly showPipelineTab = computed(
    () => (this.isLfRoot() || !this.projectContextService.selectedFoundation()) && (this.isFormationTeam() === true || this.access()?.isLfStaff === true)
  );
  /**
   * A tab link that shows Pipeline instead: `?tab=proposals` opened by someone who sees Pipeline but not the proposals tab (LF
   * staff), or the retired `?tab=formations` (#7028).
   */
  private readonly ignoredTabLink = computed(
    () =>
      this.requestedTab() === 'formations' ||
      // Waits for the foundation: the proposals tab is unknown until then, and stripping it early would lose a formation-team link.
      (this.requestedTab() === PROJECT_APPLICATION_TABS.proposals && this.isLfRoot() && this.showPipelineTab() && !this.showProposalsTab())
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
   * Pipeline (#5475) is the default: no `?tab=` means Pipeline, `?tab=proposals` picks the proposals tab for the formation team,
   * and any other link (including the retired `?tab=formations`) falls back to Pipeline.
   */
  protected readonly pageTab: Signal<FormationsQueuePageTab> = computed(() =>
    this.requestedTab() === PROJECT_APPLICATION_TABS.proposals && this.showProposalsTab() ? PROJECT_APPLICATION_TABS.proposals : FORMATION_PIPELINE_TAB_ID
  );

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
}
