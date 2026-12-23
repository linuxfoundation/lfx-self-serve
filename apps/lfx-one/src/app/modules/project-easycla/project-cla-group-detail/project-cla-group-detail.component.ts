// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  PROJECT_CLA_DETAIL_COPY,
  PROJECT_CLA_DETAIL_TAB_PARAM,
  PROJECT_CLA_DETAIL_TABS,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_GROUP_CARD_COPY,
  PROJECT_CLA_GROUP_DETAIL_LOADING_STATE as LOADING,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_EASYCLA_LIST_ROUTE,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectClaDetailTab, ProjectClaGroupDetailPageState, ProjectClaGroupDetailReadyState } from '@lfx-one/shared/interfaces';
import { BreadcrumbComponent } from '@components/breadcrumb/breadcrumb.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { TagComponent } from '@components/tag/tag.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import type { MenuItem } from 'primeng/api';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { ProjectClaActivityLogComponent } from '../components/project-cla-activity-log/project-cla-activity-log.component';
import { ProjectClaGroupSignaturesComponent } from '../components/project-cla-group-signatures/project-cla-group-signatures.component';
import { ProjectClaGroupTemplateComponent } from '../components/project-cla-group-template/project-cla-group-template.component';
import { ProjectRepositoriesComponent } from '../components/project-repositories/project-repositories.component';
import { projectClaGroupDetailFailureState, projectNotActiveDetail } from '../project-easycla.utils';

@Component({
  selector: 'lfx-project-cla-group-detail',
  imports: [
    BreadcrumbComponent,
    EmptyStateComponent,
    TagComponent,
    ProjectClaActivityLogComponent,
    ProjectClaGroupSignaturesComponent,
    ProjectClaGroupTemplateComponent,
    ProjectRepositoriesComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-detail.component.html',
})
export class ProjectClaGroupDetailComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly attempt = signal(0);

  protected readonly copy = PROJECT_CLA_DETAIL_COPY;
  protected readonly pageCopy = PROJECT_CLA_PAGE_COPY;
  protected readonly typeCopy = PROJECT_CLA_GROUP_CARD_COPY;
  protected readonly listRoute = PROJECT_EASYCLA_LIST_ROUTE;
  protected readonly unavailableSubtitle = PROJECT_CLA_ERROR_MESSAGES.unavailable;

  private readonly claGroupId = toSignal(this.route.paramMap.pipe(map((params) => params.get('claGroupId') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('claGroupId') ?? '',
  });

  private readonly queryParams = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly project = computed((): Project | null => this.initProject());

  private readonly projectLookupFailed = computed((): boolean => this.initProjectLookupFailed());

  protected readonly state: Signal<ProjectClaGroupDetailPageState> = this.initState();

  protected readonly ready = computed((): ProjectClaGroupDetailReadyState | null => this.initReady());

  /** The Activity Log tab needs ACS `foundation_events:view_all`, the check PCC shows its log for. */
  protected readonly tabs = computed((): readonly (typeof PROJECT_CLA_DETAIL_TABS)[number][] =>
    this.ready()?.canViewActivity ? PROJECT_CLA_DETAIL_TABS : PROJECT_CLA_DETAIL_TABS.filter((tab) => tab.id !== 'activity')
  );

  protected readonly activeTab = linkedSignal((): ProjectClaDetailTab => this.initActiveTab());

  protected readonly detail = computed((): string => this.initDetail());

  protected readonly breadcrumbItems = computed((): MenuItem[] => this.initBreadcrumbItems());

  protected selectTab(tab: ProjectClaDetailTab): void {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [PROJECT_CLA_DETAIL_TAB_PARAM]: tab, project: this.project()?.slug || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = this.tabs().map((tab) => tab.id);
    const current = ids.indexOf(this.activeTab());
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = (current + 1) % ids.length;
    else if (event.key === 'ArrowLeft') next = (current - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = ids.length - 1;
    if (next === null) return;

    event.preventDefault();
    this.selectTab(ids[next]);
    if (this.isBrowser) {
      document.getElementById(`project-cla-group-detail-tab-${ids[next]}`)?.focus();
    }
  }

  protected retry(): void {
    const projectUid = this.project()?.uid;
    if (projectUid) {
      this.projectEasycla.refreshAccess(projectUid);
    } else {
      this.projectContextService.refreshActiveProject(this.projectContextService.activeContextUid());
    }
    this.attempt.update((count) => count + 1);
  }

  private initProject(): Project | null {
    const project = this.projectContextService.activeProject();
    return project?.uid && project.uid === this.projectContextService.activeContextUid() ? project : null;
  }

  private initProjectLookupFailed(): boolean {
    return (
      !this.project() &&
      !!this.projectContextService.activeContextUid() &&
      this.projectContextService.activeProjectStageResolved() &&
      this.projectContextService.activeProjectStage() === null
    );
  }

  private initReady(): ProjectClaGroupDetailReadyState | null {
    const state = this.state();
    return state.kind === 'ready' ? state : null;
  }

  private initDetail(): string {
    const state = this.state();
    return 'detail' in state ? state.detail : '';
  }

  private initState(): Signal<ProjectClaGroupDetailPageState> {
    return toSignal(
      combineLatest([toObservable(this.project), toObservable(this.projectLookupFailed), toObservable(this.claGroupId), toObservable(this.attempt)]).pipe(
        switchMap(([project, lookupFailed, claGroupId]) => this.load(project, lookupFailed, claGroupId))
      ),
      { initialValue: LOADING }
    );
  }

  private initActiveTab(): ProjectClaDetailTab {
    const requested = this.queryParams().get(PROJECT_CLA_DETAIL_TAB_PARAM);
    return this.tabs().find((tab) => tab.id === requested)?.id ?? 'projects';
  }

  private initBreadcrumbItems(): MenuItem[] {
    const slug = this.project()?.slug;
    const root: MenuItem = { label: this.copy.breadcrumbRoot, routerLink: PROJECT_EASYCLA_LIST_ROUTE, ...(slug ? { queryParams: { project: slug } } : {}) };
    const ready = this.ready();
    return ready ? [root, { label: ready.group.claGroupName }] : [root];
  }

  private load(project: Project | null, lookupFailed: boolean, claGroupId: string): Observable<ProjectClaGroupDetailPageState> {
    if (!this.isBrowser) return of(LOADING);
    if (!project?.uid) return of(lookupFailed ? { kind: 'unavailable' } : LOADING);
    if (project.stage !== ProjectStage.Active) {
      return of({ kind: 'not-active', detail: projectNotActiveDetail(project) });
    }
    if (!claGroupId) return of({ kind: 'not-found' });
    return this.projectEasycla.getAccess(project.uid).pipe(
      switchMap(
        (access): Observable<ProjectClaGroupDetailPageState> =>
          access.permissions.claGroupView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla.getClaGroup(project.uid, claGroupId).pipe(
                map(
                  (group): ProjectClaGroupDetailPageState => ({
                    kind: 'ready',
                    group,
                    isLfStaff: access.isLfStaff,
                    canViewActivity: access.permissions.foundationEventsView === true,
                  })
                )
              )
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        console.error('Failed to load the CLA Group:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of(projectClaGroupDetailFailureState(error));
      }),
      startWith(LOADING)
    );
  }
}
