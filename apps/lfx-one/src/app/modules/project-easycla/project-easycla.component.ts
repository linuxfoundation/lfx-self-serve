// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Params } from '@angular/router';
import {
  PROJECT_CLA_CREATE_COPY,
  PROJECT_CLA_DETAIL_TAB_PARAM,
  PROJECT_CLA_ERROR_MESSAGES,
  PROJECT_CLA_PAGE_COPY,
  PROJECT_CLA_PAGE_TABS,
  PROJECT_CLA_WIZARD_ROUTE,
  PROJECT_EASYCLA_LOADING_STATE as LOADING,
} from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectClaCreateState, ProjectClaGroup, ProjectEasyclaPageState, ProjectEasyclaPageTab } from '@lfx-one/shared/interfaces';
import { projectClaCreateState } from '@lfx-one/shared/utils';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { ButtonComponent } from '@components/button/button.component';
import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { UserService } from '@services/user.service';

import { ProjectClaActivityLogComponent } from './components/project-cla-activity-log/project-cla-activity-log.component';
import { ProjectClaGroupCardComponent } from './components/project-cla-group-card/project-cla-group-card.component';
import { projectClaFailureState, projectNotActiveDetail } from './project-easycla.utils';

@Component({
  selector: 'lfx-project-easycla',
  imports: [
    PageHeaderComponent,
    EmptyStateComponent,
    ButtonComponent,
    NgTemplateOutlet,
    ProjectClaActivityLogComponent,
    ProjectClaGroupCardComponent,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-easycla.component.html',
})
export class ProjectEasyclaComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly userService = inject(UserService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly attempt = signal(0);

  protected readonly copy = PROJECT_CLA_PAGE_COPY;
  protected readonly createCopy = PROJECT_CLA_CREATE_COPY;
  protected readonly wizardRoute = PROJECT_CLA_WIZARD_ROUTE;
  protected readonly tabs = PROJECT_CLA_PAGE_TABS;
  protected readonly unavailableSubtitle = PROJECT_CLA_ERROR_MESSAGES.unavailable;
  /** `activeProject` keeps the previous project's record until a switch's lookup answers, so it only counts once its uid matches. */
  protected readonly project = computed((): Project | null => {
    const project = this.projectContextService.activeProject();
    return project?.uid && project.uid === this.projectContextService.activeContextUid() ? project : null;
  });

  /** The selected project's lookup has answered with no record, which `activeProject` alone cannot tell from loading. */
  private readonly projectLookupFailed = computed(
    (): boolean =>
      !this.project() &&
      !!this.projectContextService.activeContextUid() &&
      this.projectContextService.activeProjectStageResolved() &&
      this.projectContextService.activeProjectStage() === null
  );

  protected readonly state: Signal<ProjectEasyclaPageState> = this.initState();

  protected readonly detail = computed((): string => {
    const state = this.state();
    return 'detail' in state ? state.detail : '';
  });

  protected readonly claGroups = computed((): ProjectClaGroup[] => this.initClaGroups());

  protected readonly canViewActivity = computed((): boolean => {
    const state = this.state();
    return state.kind === 'ready' && state.canViewActivity;
  });

  protected readonly isLfStaff = computed((): boolean => {
    const state = this.state();
    return state.kind === 'ready' && state.isLfStaff;
  });

  /** How Create CLA Group shows on the empty state and the list; `hidden` in every other state. */
  protected readonly create = computed((): ProjectClaCreateState => {
    const state = this.state();
    return state.kind === 'empty' || state.kind === 'ready' ? state.create : 'hidden';
  });

  private readonly queryParams = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  protected readonly activeTab = linkedSignal((): ProjectEasyclaPageTab => this.initActiveTab());

  protected readonly projectQueryParams = computed((): Params => this.initProjectQueryParams());

  protected selectTab(tab: ProjectEasyclaPageTab): void {
    this.activeTab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [PROJECT_CLA_DETAIL_TAB_PARAM]: tab, project: this.project()?.slug || null },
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
      document.getElementById(`project-easycla-tab-${ids[next]}`)?.focus();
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

  private initState(): Signal<ProjectEasyclaPageState> {
    return toSignal(
      combineLatest([toObservable(this.project), toObservable(this.projectLookupFailed), toObservable(this.attempt)]).pipe(
        switchMap(([project, lookupFailed]) => this.load(project, lookupFailed))
      ),
      { initialValue: LOADING }
    );
  }

  private initActiveTab(): ProjectEasyclaPageTab {
    const requested = this.queryParams().get(PROJECT_CLA_DETAIL_TAB_PARAM);
    return this.canViewActivity() && requested === 'activity' ? 'activity' : 'cla-groups';
  }

  private initProjectQueryParams(): Params {
    const slug = this.project()?.slug;
    return slug ? { project: slug } : {};
  }

  private initClaGroups(): ProjectClaGroup[] {
    const state = this.state();
    return state.kind === 'ready' ? state.claGroups : [];
  }

  private load(project: Project | null, lookupFailed: boolean): Observable<ProjectEasyclaPageState> {
    if (!this.isBrowser) return of(LOADING);
    if (!project?.uid) return of(lookupFailed ? { kind: 'unavailable' } : LOADING);
    if (project.stage !== ProjectStage.Active) {
      return of({ kind: 'not-active', detail: projectNotActiveDetail(project) });
    }
    return this.projectEasycla.getAccess(project.uid).pipe(
      switchMap((access): Observable<ProjectEasyclaPageState> => {
        if (access.permissions.claGroupView !== true) return of({ kind: 'no-access' });
        const create = projectClaCreateState(access, this.userService.impersonating());
        return this.projectEasycla.listClaGroups(project.uid).pipe(
          map(
            (list): ProjectEasyclaPageState =>
              list.claGroups.length === 0
                ? { kind: 'empty', detail: `${project.name} ${this.copy.emptySubtitleSuffix}`, create }
                : {
                    kind: 'ready',
                    claGroups: list.claGroups,
                    canViewActivity: access.permissions.foundationEventsView === true,
                    isLfStaff: access.isLfStaff,
                    create,
                  }
          )
        );
      }),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        console.error('Failed to load the project CLA Groups:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of(projectClaFailureState(error));
      }),
      startWith(LOADING)
    );
  }
}
