// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_CLA_DETAIL_COPY, PROJECT_CLA_EDIT_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupDetail, ProjectClaGroupProjectRow, ProjectClaGroupProjectsState } from '@lfx-one/shared/interfaces';
import { escapeHtml } from '@lfx-one/shared/utils';
import { ButtonComponent } from '@components/button/button.component';
import { TableComponent } from '@components/table/table.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap, take } from 'rxjs';

import { projectClaEditErrorCopy } from '../../project-easycla.utils';

/**
 * The Projects tab of a CLA Group. Someone who may enroll or unenroll projects gets every Active project of the page's
 * project with the action they may use (#6717); everyone else, and every page the projects cannot be changed from, gets
 * the enrolled list.
 */
@Component({
  selector: 'lfx-project-cla-group-projects',
  imports: [ButtonComponent, ConfirmDialogModule, TableComponent],
  providers: [ConfirmationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-group-projects.component.html',
})
export class ProjectClaGroupProjectsComponent {
  private readonly projectEasycla = inject(ProjectEasyclaService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  public readonly projectUid = input.required<string>();
  public readonly group = input.required<ProjectClaGroupDetail>();
  public readonly canEnroll = input.required<boolean>();
  public readonly canUnenroll = input.required<boolean>();
  /** Manage, next to a project's repository count: the page opens its Repositories tab. */
  public readonly manageRepositories = output<void>();

  protected readonly copy = PROJECT_CLA_DETAIL_COPY;
  protected readonly editCopy = PROJECT_CLA_EDIT_COPY;
  /** An edit of the CLA Group is on its way, also one started before this tab was opened again; every action waits for it. */
  protected readonly writing = this.projectEasycla.claGroupWriteInFlight;
  /** The project whose change this tab started. */
  protected readonly busy = signal<string | null>(null);
  protected readonly state: Signal<ProjectClaGroupProjectsState> = this.initState();
  protected readonly rows = computed((): ProjectClaGroupProjectRow[] => {
    const state = this.state();
    return state.kind === 'editable' ? state.rows : [];
  });
  protected readonly trackRow = (_index: number, row: ProjectClaGroupProjectRow): string => row.projectUid;

  protected enroll(row: ProjectClaGroupProjectRow): void {
    this.run(row, true);
  }

  protected unenroll(row: ProjectClaGroupProjectRow): void {
    // Counted on the rows, which were read fresh, not on the page's copy of the CLA Group.
    if (this.rows().filter((candidate) => candidate.state === 'enrolled' || candidate.state === 'locked').length <= 1) {
      this.messageService.add({ severity: 'warn', summary: this.editCopy.lastProjectTitle, detail: this.editCopy.lastProject });
      return;
    }
    this.confirmationService.confirm({
      header: this.editCopy.unenrollTitle,
      // The dialog renders its message as HTML.
      message: `${this.editCopy.unenrollPrompt} (${escapeHtml(row.name)})`,
      acceptLabel: this.editCopy.unenrollConfirm,
      rejectLabel: this.editCopy.cancel,
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.run(row, false),
    });
  }

  private run(row: ProjectClaGroupProjectRow, enroll: boolean): void {
    if (this.writing()) return;
    this.busy.set(row.projectUid);
    this.projectEasycla
      .setClaGroupProjectEnrolled(this.projectUid(), this.group().claGroupId, row.projectUid, enroll)
      // No takeUntilDestroyed: a confirmed change reports its result even if the user leaves the tab. The page reads the CLA Group again when it ends.
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.messageService.add({ severity: 'success', summary: row.name, detail: this.editCopy.updated });
        },
        error: (error: unknown) => {
          this.busy.set(null);
          const failed = enroll ? this.editCopy.enrollFailed : this.editCopy.unenrollFailed;
          this.messageService.add({ severity: 'error', summary: row.name, detail: projectClaEditErrorCopy(error, failed) });
        },
      });
  }

  private initState(): Signal<ProjectClaGroupProjectsState> {
    return toSignal(
      combineLatest([toObservable(this.projectUid), toObservable(this.group), toObservable(this.canEnroll), toObservable(this.canUnenroll)]).pipe(
        switchMap(([projectUid, group, canEnroll, canUnenroll]): Observable<ProjectClaGroupProjectsState> => {
          if (!canEnroll && !canUnenroll) return of({ kind: 'read-only' });
          return this.projectEasycla.listClaGroupProjects(projectUid, group.claGroupId).pipe(
            map((projects): ProjectClaGroupProjectsState => (projects.editable ? { kind: 'editable', rows: projects.rows } : { kind: 'read-only' })),
            // The enrolled list is already on the page, so a failed read of the other projects leaves the tab readable.
            catchError((error: unknown) => {
              const httpError = error instanceof HttpErrorResponse ? error : null;
              console.error('Failed to load the projects of the CLA Group:', httpError?.status ?? 'unknown', httpError?.message ?? String(error));
              return of<ProjectClaGroupProjectsState>({ kind: 'read-only' });
            }),
            startWith<ProjectClaGroupProjectsState>({ kind: 'loading' })
          );
        })
      ),
      { initialValue: { kind: 'loading' } }
    );
  }
}
