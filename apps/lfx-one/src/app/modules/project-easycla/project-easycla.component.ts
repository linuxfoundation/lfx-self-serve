// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { Params } from '@angular/router';
import { PROJECT_CLA_ERROR_MESSAGES, PROJECT_CLA_PAGE_COPY, PROJECT_EASYCLA_LOADING_STATE as LOADING } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectClaGroup, ProjectEasyclaPageState } from '@lfx-one/shared/interfaces';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';

import { ProjectClaGroupCardComponent } from './components/project-cla-group-card/project-cla-group-card.component';
import { projectClaFailureState, projectNotActiveDetail } from './project-easycla.utils';

@Component({
  selector: 'lfx-project-easycla',
  imports: [PageHeaderComponent, EmptyStateComponent, ProjectClaGroupCardComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-easycla.component.html',
})
export class ProjectEasyclaComponent {
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly attempt = signal(0);

  protected readonly copy = PROJECT_CLA_PAGE_COPY;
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

  protected readonly projectQueryParams = computed((): Params => this.initProjectQueryParams());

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
      switchMap(
        (access): Observable<ProjectEasyclaPageState> =>
          access.permissions.claGroupView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla
                .listClaGroups(project.uid)
                .pipe(
                  map(
                    (list): ProjectEasyclaPageState =>
                      list.claGroups.length === 0
                        ? { kind: 'empty', detail: `${project.name} ${this.copy.emptySubtitleSuffix}` }
                        : { kind: 'ready', claGroups: list.claGroups }
                  )
                )
      ),
      catchError((error: unknown) => {
        const httpError = error instanceof HttpErrorResponse ? error : null;
        console.error('Failed to load the project CLA Groups:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
        return of(projectClaFailureState(error));
      }),
      startWith(LOADING)
    );
  }
}
