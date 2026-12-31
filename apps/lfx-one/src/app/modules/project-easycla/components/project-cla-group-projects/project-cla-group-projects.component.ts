// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output, Signal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PROJECT_CLA_DETAIL_COPY, PROJECT_CLA_EDIT_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaGroupDetail, ProjectClaGroupProjectRow } from '@lfx-one/shared/interfaces';
import { ButtonComponent } from '@components/button/button.component';
import { ProjectEasyclaService } from '@services/project-easycla.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { catchError, combineLatest, map, Observable, of, startWith, switchMap, take } from 'rxjs';

import { projectClaEditErrorCopy } from '../../project-easycla.utils';

type ProjectsState = { kind: 'loading' } | { kind: 'read-only' } | { kind: 'editable'; rows: ProjectClaGroupProjectRow[] };

/**
 * The Projects tab of a CLA Group. Someone who may enroll projects gets every Active project of the page's project
 * with one action each (#6717); everyone else, and every page the projects cannot be changed from, gets the enrolled list.
 */
@Component({
  selector: 'lfx-project-cla-group-projects',
  imports: [ButtonComponent, ConfirmDialogModule],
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
  /** A project was enrolled or unenrolled, so the page reads the CLA Group again. */
  public readonly changed = output<void>();

  protected readonly copy = PROJECT_CLA_DETAIL_COPY;
  protected readonly editCopy = PROJECT_CLA_EDIT_COPY;
  /** The project whose change is on its way; every action waits for it. */
  protected readonly busy = signal<string | null>(null);
  protected readonly state: Signal<ProjectsState> = this.initState();
  protected readonly rows = computed((): ProjectClaGroupProjectRow[] => {
    const state = this.state();
    return state.kind === 'editable' ? state.rows : [];
  });

  protected enroll(row: ProjectClaGroupProjectRow): void {
    this.run(row, true);
  }

  protected unenroll(row: ProjectClaGroupProjectRow): void {
    if (this.group().projects.length <= 1) {
      this.messageService.add({ severity: 'warn', summary: this.editCopy.lastProjectTitle, detail: this.editCopy.lastProject });
      return;
    }
    this.confirmationService.confirm({
      header: this.editCopy.unenrollTitle,
      message: `${this.editCopy.unenrollPrompt} (${row.name})`,
      acceptLabel: this.editCopy.unenrollConfirm,
      rejectLabel: this.editCopy.cancel,
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.run(row, false),
    });
  }

  private run(row: ProjectClaGroupProjectRow, enroll: boolean): void {
    if (this.busy() !== null) return;
    this.busy.set(row.projectUid);
    this.projectEasycla
      .setClaGroupProjectEnrolled(this.projectUid(), this.group().claGroupId, row.projectUid, enroll)
      // No takeUntilDestroyed: a confirmed change reports its result even if the user leaves the tab.
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.busy.set(null);
          this.messageService.add({ severity: 'success', summary: row.name, detail: this.editCopy.updated });
          this.changed.emit();
        },
        error: (error: unknown) => {
          this.busy.set(null);
          const failed = enroll ? this.editCopy.enrollFailed : this.editCopy.unenrollFailed;
          this.messageService.add({ severity: 'error', summary: row.name, detail: projectClaEditErrorCopy(error, failed) });
        },
      });
  }

  private initState(): Signal<ProjectsState> {
    return toSignal(
      combineLatest([toObservable(this.projectUid), toObservable(this.group), toObservable(this.canEnroll)]).pipe(
        switchMap(([projectUid, group, canEnroll]): Observable<ProjectsState> => {
          if (!canEnroll) return of({ kind: 'read-only' });
          return this.projectEasycla.listClaGroupProjects(projectUid, group.claGroupId).pipe(
            map((projects): ProjectsState => (projects.editable ? { kind: 'editable', rows: projects.rows } : { kind: 'read-only' })),
            // The enrolled list is already on the page, so a failed read of the other projects leaves the tab readable.
            catchError(() => of<ProjectsState>({ kind: 'read-only' })),
            startWith<ProjectsState>({ kind: 'loading' })
          );
        })
      ),
      { initialValue: { kind: 'loading' } }
    );
  }
}
