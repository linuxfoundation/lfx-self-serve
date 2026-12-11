// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, DestroyRef, inject, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonComponent } from '@components/button/button.component';
import { CardComponent } from '@components/card/card.component';
import { CardTabsBarComponent } from '@components/card-tabs-bar/card-tabs-bar.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { TableComponent } from '@components/table/table.component';
import { TagComponent } from '@components/tag/tag.component';
import {
  FORMATION_PIPELINE_PATH,
  LENS_DEFAULT_ROUTES,
  MY_FORMATIONS_COPY,
  MY_FORMATIONS_PAGE_TAB_OPTIONS,
  MY_FORMATIONS_PIPELINE_LINK_QUERY_PARAMS,
  MY_FORMATIONS_STAGE_TAB_OPTIONS,
  PROJECT_APPLICATION_TABS,
} from '@lfx-one/shared/constants';
import type {
  DecoratedMyFormationRow,
  FilterPillOption,
  MyFormationsResponse,
  ProjectApplicationAccessState,
  ProjectApplicationTab,
} from '@lfx-one/shared/interfaces';
import { compareMyFormationRows, decorateMyFormationRow } from '@lfx-one/shared/utils';
import { FormationService } from '@services/formation.service';
import { ProjectApplicationService } from '@services/project-application.service';
import type { TablePageEvent } from 'primeng/table';
import { debounceTime, map, tap } from 'rxjs';

import { FormationPageTabsComponent } from '../components/formation-page-tabs/formation-page-tabs.component';
import { ProjectApplicationsPanelComponent } from '../components/project-applications-panel/project-applications-panel.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';

/**
 * Me-lens "My Formations" page (#2753, rebuilt in #7028) — one row per project in formation (Draft, Exploratory, Engaged, On hold) the
 * caller belongs to, with its Stage, Expected launch and Next meeting. Nothing here reads a formation checklist. Membership is the
 * caller's direct project grants and group seats (see `MyFormationsService`); a Formation Lead who holds neither is not listed.
 *
 * Layout matches every other "My …" page in the My Engagement group: header, an `lfx-card` with stage tabs and a search box, and an
 * `lfx-table`. Rows are ordered soonest launch first (`compareMyFormationRows`) with no column sorting — a short, self-scoped list.
 * A row's name opens the project's overview in its own project context. Reachable from the sidebar while `formation-enabled` is on; the
 * route's `formationMeEnabledGuard` owns the flag gate, so nothing here re-checks it.
 *
 * The formation team and LF staff see the Pipeline callout (#5922) and, when they have no formations of their own, only that note
 * rather than the empty state: the Pipeline is where they work. The "Propose a project" header CTA and the "Submitted proposals" page
 * tab (#3037, `?tab=proposals`) are unchanged.
 */
@Component({
  selector: 'lfx-my-formations',
  imports: [
    ButtonComponent,
    CardComponent,
    CardTabsBarComponent,
    EmptyStateComponent,
    FormationPageTabsComponent,
    InputTextComponent,
    ProjectApplicationsPanelComponent,
    ReactiveFormsModule,
    RouterLink,
    TableComponent,
    TagComponent,
    PageHeaderComponent,
  ],
  templateUrl: './my-formations.component.html',
  styleUrl: './my-formations.component.scss',
})
export class MyFormationsComponent {
  // === Services ===
  private readonly formationService = inject(FormationService);
  private readonly projectApplicationService = inject(ProjectApplicationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  // === Template constants ===
  protected readonly projectOverviewPath = LENS_DEFAULT_ROUTES.project;
  protected readonly pipelinePath = FORMATION_PIPELINE_PATH;
  protected readonly pipelineQueryParams = MY_FORMATIONS_PIPELINE_LINK_QUERY_PARAMS;
  protected readonly copy = MY_FORMATIONS_COPY;
  private readonly baseStageTabOptions: FilterPillOption[] = MY_FORMATIONS_STAGE_TAB_OPTIONS;
  protected readonly pageTabOptions: FilterPillOption[] = MY_FORMATIONS_PAGE_TAB_OPTIONS;
  protected readonly tabs = PROJECT_APPLICATION_TABS;

  // === Forms ===
  public readonly searchForm = new FormGroup({
    search: new FormControl<string>('', { nonNullable: true }),
  });

  // === Writable Signals ===
  // Starts true — nothing meaningful to show before the first fetch resolves; false would flash
  // "No formations yet" for one frame. Re-armed by onRetry so a retried fetch shows the table's
  // loading state again instead of the stale error box.
  protected readonly loading = signal(true);
  protected readonly searchTerm = signal('');
  protected readonly stageTab = signal<string>('all');
  /**
   * Paginator offset. Tracked so that narrowing the list sends the table back to the first page —
   * PrimeNG keeps its own offset when the value array shrinks underneath it, which would otherwise
   * leave a caller with more than a page of formations on a page that no longer exists (mirrors
   * `applicants-tab.component.ts`).
   */
  protected readonly first = signal(0);

  // `null` until the access check answers; it fails closed to false/false on error, so loading and error both hide the callout.
  private readonly access: Signal<ProjectApplicationAccessState | null> = toSignal(this.projectApplicationService.getAccessState(), { initialValue: null });

  // === Computed Signals ===
  protected readonly showPipelineCallout: Signal<boolean> = computed(() => {
    const access = this.access();
    return access !== null && (access.isFormationTeam || access.isLfStaff);
  });
  protected readonly pageTab: Signal<ProjectApplicationTab> = this.initPageTab();
  private readonly formationWork: Signal<MyFormationsResponse | null> = this.initFormationWork();
  /**
   * `'unavailable'` always; `'partial'` only when it left nothing to show. A partial read that still carries rows renders them (the
   * better failure mode than hiding all of them), but a partial read with none must not be mistaken for the genuine "No formations
   * yet": a membership source failed, so the caller may belong somewhere the BFF could not see. Retry is the honest offer.
   */
  protected readonly hasError: Signal<boolean> = computed(() => {
    if (this.loading()) return false;
    const work = this.formationWork();
    return work?.state === 'unavailable' || (work?.state === 'partial' && work.formations.length === 0);
  });
  private readonly rows: Signal<DecoratedMyFormationRow[]> = this.initRows();
  protected readonly filteredRows: Signal<DecoratedMyFormationRow[]> = this.initFilteredRows();
  protected readonly stageTabOptions: Signal<FilterPillOption[]> = this.initStageTabOptions();
  protected readonly hasActiveFilters: Signal<boolean> = computed(() => this.stageTab() !== 'all' || !!this.searchTerm().trim());
  protected readonly isEmpty: Signal<boolean> = computed(() => !this.loading() && !this.hasError() && this.rows().length === 0 && !this.hasActiveFilters());
  // Team and staff with nothing of their own get the Pipeline note alone: "No formations yet" would read as "there are none".
  protected readonly showEmptyState: Signal<boolean> = computed(() => this.isEmpty() && !this.showPipelineCallout());
  protected readonly showNoResults: Signal<boolean> = computed(() => !this.loading() && this.filteredRows().length === 0);

  // === Constructor ===
  public constructor() {
    // No `distinctUntilChanged`: the signal already ignores a repeated value, and the operator's
    // memory would outlive `resetFilters()` — a term typed again right after "Reset filters" (inside
    // the debounce window, so the reset's own empty value never reaches it) would be swallowed,
    // leaving the box showing a term the table isn't applying.
    this.searchForm.controls.search.valueChanges.pipe(debounceTime(200), takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.first.set(0);
      this.searchTerm.set(value ?? '');
    });
  }

  // === Protected Methods ===
  protected onPageTabChange(tab: string): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === PROJECT_APPLICATION_TABS.proposals ? tab : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onStageTabChange(tab: string): void {
    this.first.set(0);
    this.stageTab.set(tab);
  }

  protected onPage(event: TablePageEvent): void {
    this.first.set(event.first);
  }

  // The signal is set directly so the table clears now rather than after the debounce; the form reset
  // still emits so the debounced pipeline and the control agree on the empty value.
  protected resetFilters(): void {
    this.searchForm.reset({ search: '' });
    this.first.set(0);
    this.searchTerm.set('');
    this.stageTab.set('all');
  }

  /** Re-runs the shared `getMyFormations()` fetch; the new response lands through the same signal. */
  protected onRetry(): void {
    this.loading.set(true);
    this.formationService.invalidateMyFormations();
  }

  // === Private Initializers ===
  private initPageTab(): Signal<ProjectApplicationTab> {
    return toSignal(
      this.route.queryParamMap.pipe(
        map((params) => (params.get('tab') === PROJECT_APPLICATION_TABS.proposals ? PROJECT_APPLICATION_TABS.proposals : PROJECT_APPLICATION_TABS.formations))
      ),
      { initialValue: PROJECT_APPLICATION_TABS.formations }
    );
  }

  // `getMyFormations()` re-emits on every `invalidateMyFormations()` rather than completing,
  // so `finalize` would never fire — `tap` clears `loading` on each emission instead. No
  // component-level `catchError`: the service's own `catchError` already absorbs every HTTP/network
  // failure inside its shared stream and re-emits `state: 'unavailable'` rather than erroring the
  // observable (`formation.service.ts`'s `myFormations$`), so a second one here would be
  // unreachable dead code layered on top of it.
  private initFormationWork(): Signal<MyFormationsResponse | null> {
    return toSignal(this.formationService.getMyFormations().pipe(tap(() => this.loading.set(false))), { initialValue: null });
  }

  private initRows(): Signal<DecoratedMyFormationRow[]> {
    return computed(() => {
      const now = new Date();
      return [...(this.formationWork()?.formations ?? [])].sort(compareMyFormationRows).map((row) => decorateMyFormationRow(row, now));
    });
  }

  // Counts follow the search but not the selected stage pill, so each pill shows what it would list. The pill ids are the pipeline
  // stage keys. A 'partial' response can be missing whole formations, so its rows still render but their totals would read as exact,
  // including a false "(0)". Counts wait for 'complete'.
  private initStageTabOptions(): Signal<FilterPillOption[]> {
    return computed(() => {
      if (this.loading() || this.formationWork()?.state !== 'complete') return this.baseStageTabOptions;
      const term = this.searchTerm().trim().toLowerCase();
      const rows = term ? this.rows().filter((row) => row.name.toLowerCase().includes(term)) : this.rows();
      return this.baseStageTabOptions.map((option) => {
        const count = option.id === 'all' ? rows.length : rows.filter((row) => row.stage === option.id).length;
        return { ...option, label: `${option.label} (${count})`, fullLabel: `${option.label} — ${count} ${count === 1 ? 'formation' : 'formations'}` };
      });
    });
  }

  // Both filters are client-side — the response is the caller's whole list, so there is nothing to re-fetch.
  private initFilteredRows(): Signal<DecoratedMyFormationRow[]> {
    return computed(() => {
      const term = this.searchTerm().trim().toLowerCase();
      const tab = this.stageTab();
      let rows = this.rows();
      if (tab !== 'all') {
        rows = rows.filter((row) => row.stage === tab);
      }
      if (term) {
        rows = rows.filter((row) => row.name.toLowerCase().includes(term));
      }
      return rows;
    });
  }
}
