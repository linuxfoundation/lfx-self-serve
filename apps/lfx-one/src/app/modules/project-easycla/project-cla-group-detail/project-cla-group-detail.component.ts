// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, PLATFORM_ID, Signal, signal } from '@angular/core';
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
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectClaDetailTab, ProjectClaGroupDetailPageState } from '@lfx-one/shared/interfaces';
import { MenuItem } from 'primeng/api';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { BreadcrumbComponent } from '@components/breadcrumb/breadcrumb.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { TagComponent } from '@components/tag/tag.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';

import { ProjectClaGroupTemplateComponent } from '../components/project-cla-group-template/project-cla-group-template.component';
import { projectClaGroupDetailFailureState } from '../project-easycla.utils';

const LIST_ROUTE = ['/project/easycla'];

type ReadyState = Extract<ProjectClaGroupDetailPageState, { kind: 'ready' }>;

function isDetailTab(value: string | null): value is ProjectClaDetailTab {
  return PROJECT_CLA_DETAIL_TABS.some((tab) => tab.id === value);
}

@Component({
  selector: 'lfx-project-cla-group-detail',
  imports: [BreadcrumbComponent, EmptyStateComponent, TagComponent, ProjectClaGroupTemplateComponent],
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
  protected readonly tabs = PROJECT_CLA_DETAIL_TABS;
  protected readonly listRoute = LIST_ROUTE;
  protected readonly unavailableSubtitle = PROJECT_CLA_ERROR_MESSAGES.unavailable;

  private readonly claGroupId = toSignal(this.route.paramMap.pipe(map((params) => params.get('claGroupId') ?? '')), {
    initialValue: this.route.snapshot.paramMap.get('claGroupId') ?? '',
  });

  private readonly queryParams = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  /** `activeProject` keeps the previous project's record until a switch's lookup answers, so it only counts once its uid matches. */
  private readonly project = computed((): Project | null => this.initProject());

  /** The selected project's lookup has answered with no record, which `activeProject` alone cannot tell from loading. */
  private readonly projectLookupFailed = computed((): boolean => this.initProjectLookupFailed());

  protected readonly state: Signal<ProjectClaGroupDetailPageState> = this.initState();

  protected readonly activeTab = computed((): ProjectClaDetailTab => this.initActiveTab());

  protected readonly breadcrumbItems = computed((): MenuItem[] => this.initBreadcrumbItems());

  protected readonly detail = computed((): string => this.initDetail());

  protected readonly ready = computed((): ReadyState | null => this.initReady());

  protected selectTab(tab: ProjectClaDetailTab): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [PROJECT_CLA_DETAIL_TAB_PARAM]: tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected onTabKeydown(event: KeyboardEvent): void {
    const ids = this.tabs.map((tab) => tab.id);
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

  private initReady(): ReadyState | null {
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
    return isDetailTab(requested) ? requested : 'projects';
  }

  private initBreadcrumbItems(): MenuItem[] {
    const slug = this.queryParams().get('project');
    const root: MenuItem = { label: this.copy.breadcrumbRoot, routerLink: LIST_ROUTE, ...(slug ? { queryParams: { project: slug } } : {}) };
    const ready = this.ready();
    return ready ? [root, { label: ready.group.claGroupName }] : [root];
  }

  private load(project: Project | null, lookupFailed: boolean, claGroupId: string): Observable<ProjectClaGroupDetailPageState> {
    if (!project?.uid) return of(lookupFailed ? { kind: 'unavailable' } : LOADING);
    if (project.stage !== ProjectStage.Active) {
      return of({ kind: 'not-active', detail: `${project.name} is ${project.stage || 'not Active'}.` });
    }
    if (!claGroupId) return of({ kind: 'not-found' });
    return this.projectEasycla.getAccess(project.uid).pipe(
      switchMap(
        (access): Observable<ProjectClaGroupDetailPageState> =>
          access.permissions.claGroupView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla
                .getClaGroup(project.uid, claGroupId)
                .pipe(map((group): ProjectClaGroupDetailPageState => ({ kind: 'ready', group, isLfStaff: access.isLfStaff })))
      ),
      catchError((error: unknown) => of(projectClaGroupDetailFailureState(error, this.isBrowser))),
      startWith(LOADING)
    );
  }
}
