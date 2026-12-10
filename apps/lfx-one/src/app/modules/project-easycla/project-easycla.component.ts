// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_CLA_ERROR_CODES, PROJECT_CLA_ERROR_MESSAGES, PROJECT_CLA_PAGE_COPY } from '@lfx-one/shared/constants';
import { ProjectStage } from '@lfx-one/shared/enums';
import type { Project } from '@lfx-one/shared/interfaces';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap } from 'rxjs';

import { EmptyStateComponent } from '@components/empty-state/empty-state.component';
import { PageHeaderComponent } from '@components/page-header/page-header.component';
import { ProjectContextService } from '@services/project-context.service';
import { ProjectEasyclaService } from '@services/project-easycla.service';

type ProjectEasyclaState =
  | { kind: 'loading' }
  | { kind: 'not-active'; detail: string }
  | { kind: 'not-available' }
  | { kind: 'no-access' }
  | { kind: 'unavailable' }
  | { kind: 'empty'; detail: string }
  | { kind: 'ready' };

const LOADING: ProjectEasyclaState = { kind: 'loading' };

/** A refusal or a missing project reads as a message; anything else is "not responding" with a retry. */
function failureState(error: unknown): ProjectEasyclaState {
  if (error instanceof HttpErrorResponse) {
    const code = (error.error as { code?: unknown } | null)?.code;
    if (code === PROJECT_CLA_ERROR_CODES.projectUnavailable) return { kind: 'not-available' };
    if (error.status === 403) return { kind: 'no-access' };
  }
  return { kind: 'unavailable' };
}

/**
 * EasyCLA in the Project Lens (M4, #6710): the page header and the states where there is nothing to work with yet.
 * Checked in order: not Active, not available, no access, not responding, no CLA Groups. The CLA Group list itself is
 * added by #6703, and the create button by #6716 / #6858.
 */
@Component({
  selector: 'lfx-project-easycla',
  imports: [PageHeaderComponent, EmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-easycla.component.html',
})
export class ProjectEasyclaComponent {
  private readonly projectContextService = inject(ProjectContextService);
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly attempt = signal(0);

  protected readonly copy = PROJECT_CLA_PAGE_COPY;
  protected readonly unavailableSubtitle = PROJECT_CLA_ERROR_MESSAGES.unavailable;
  protected readonly project = this.projectContextService.activeProject;

  protected readonly state: Signal<ProjectEasyclaState> = toSignal(
    combineLatest([toObservable(this.project), toObservable(this.attempt)]).pipe(switchMap(([project]) => this.load(project))),
    { initialValue: LOADING }
  );

  protected readonly detail = computed((): string => {
    const state = this.state();
    return 'detail' in state ? state.detail : '';
  });

  protected retry(): void {
    this.attempt.update((count) => count + 1);
  }

  private load(project: Project | null): Observable<ProjectEasyclaState> {
    if (!project?.uid) return of(LOADING);
    if (project.stage !== ProjectStage.Active) {
      return of({ kind: 'not-active', detail: `${project.name} is ${project.stage || 'not Active'}.` });
    }
    return this.projectEasycla.getAccess(project.uid).pipe(
      switchMap(
        (access): Observable<ProjectEasyclaState> =>
          access.permissions?.claGroupView !== true
            ? of({ kind: 'no-access' })
            : this.projectEasycla
                .listClaGroups(project.uid)
                .pipe(
                  map(
                    (list): ProjectEasyclaState =>
                      list.claGroups.length === 0 ? { kind: 'empty', detail: `${project.name} ${this.copy.emptySubtitleSuffix}` } : { kind: 'ready' }
                  )
                )
      ),
      catchError((error: unknown) => of(failureState(error))),
      startWith(LOADING)
    );
  }
}
