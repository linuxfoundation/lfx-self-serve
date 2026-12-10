// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, PLATFORM_ID, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_ERROR_MESSAGES, PROJECT_CLA_PAGE_COPY } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project, ProjectEasyclaPageState } from '@lfx-one/shared/interfaces';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';

const LOADING: ProjectEasyclaPageState = { kind: 'loading' };

function failureState(error: unknown, isBrowser: boolean): ProjectEasyclaPageState {
  if (error instanceof HttpErrorResponse) {
    const code = (error.error as { code?: unknown } | null)?.code;
    // The browser guard has already let this user in, so a server refusal here must stay retryable.
    if (code === PROJECT_CLA_ERROR_CODES.lensDisabled) return isBrowser ? { kind: 'unavailable' } : LOADING;
    if (code === PROJECT_CLA_ERROR_CODES.projectUnavailable) return { kind: 'not-available' };
    if (error.status === 403) return { kind: 'no-access' };
  }
  return { kind: 'unavailable' };
}

@Component({
  selector: 'lfx-project-easycla',
  imports: [PageHeaderComponent, EmptyStateComponent],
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
  protected readonly project = this.projectContextService.activeProject;

  protected readonly state: Signal<ProjectEasyclaPageState> = this.initState();

  protected readonly detail = computed((): string => {
    const state = this.state();
    return 'detail' in state ? state.detail : '';
  });

  protected retry(): void {
    const projectUid = this.project()?.uid;
    if (projectUid) this.projectEasycla.refreshAccess(projectUid);
    this.attempt.update((count) => count + 1);
  }

  private initState(): Signal<ProjectEasyclaPageState> {
    return toSignal(combineLatest([toObservable(this.project), toObservable(this.attempt)]).pipe(switchMap(([project]) => this.load(project))), {
      initialValue: LOADING,
    });
  }

  private load(project: Project | null): Observable<ProjectEasyclaPageState> {
    if (!project?.uid) return of(LOADING);
    if (project.stage !== ProjectStage.Active) {
      return of({ kind: 'not-active', detail: `${project.name} is ${project.stage || 'not Active'}.` });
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
                      list.claGroups.length === 0 ? { kind: 'empty', detail: `${project.name} ${this.copy.emptySubtitleSuffix}` } : { kind: 'ready' }
                  )
                )
      ),
      catchError((error: unknown) => of(failureState(error, this.isBrowser))),
      startWith(LOADING)
    );
  }
}
