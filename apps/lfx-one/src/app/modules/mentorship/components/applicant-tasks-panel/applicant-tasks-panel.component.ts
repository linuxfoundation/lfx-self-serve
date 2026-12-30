// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { SelectComponent } from '@components/select/select.component';
import {
  MENTORSHIP_APPLICANT_TASK_STATUS_OPTIONS,
  MENTORSHIP_APPLICANT_TASKS_HIDE_PREREQUISITE_LABEL,
  MENTORSHIP_TASK_EDIT_ACTION_ICON,
  MENTORSHIP_TASK_EDIT_ACTION_LABEL,
  MENTORSHIP_TASK_FILE_VIEW_LABEL,
} from '@lfx-one/shared/constants';
import { MentorshipTaskUpdate, MentorshipApplicantTask, MentorshipApplicantTaskRow, MentorshipApplicantTaskStatus } from '@lfx-one/shared/interfaces';
import { buildMentorshipTaskUpdate, filterMentorshipApplicantTasks } from '@lfx-one/shared/utils';
import { startWith, take } from 'rxjs';

import { MentorshipTaskDialogService } from '../../services/mentorship-task-dialog.service';
import { MentorshipTaskFileService } from '../../services/mentorship-task-file.service';
import { MentorshipTaskUpdateService } from '../../services/mentorship-task-update.service';

type TaskStatusForm = FormGroup<{ status: FormControl<MentorshipApplicantTaskStatus> }>;

/**
 * Expanded tasks sub-table for admin Current Mentees and the mentor program-detail Applicants and Mentees rows.
 * The Edit dialog and the status select save through the BFF route both pages share: the saved task goes to
 * `taskSaved`, which patches the caller's list, and a failed save puts the select back and toasts why. The caller is a
 * callback rather than an output because collapsing the row destroys this panel while a save is still in flight, and
 * Angular drops an output emitted after destroy. Download saves the mentee's submission file; View opens it in a new tab.
 */
@Component({
  selector: 'lfx-mentorship-applicant-tasks-panel',
  imports: [ReactiveFormsModule, ButtonComponent, CheckboxComponent, SelectComponent],
  templateUrl: './applicant-tasks-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplicantTasksPanelComponent {
  private readonly taskDialog = inject(MentorshipTaskDialogService);
  private readonly taskFile = inject(MentorshipTaskFileService);
  private readonly taskUpdate = inject(MentorshipTaskUpdateService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly applicantId = input.required<string>();
  public readonly applicantName = input.required<string>();
  public readonly tasks = input.required<MentorshipApplicantTaskRow[]>();
  /** Called with the applicant's id and the task as saved, so the owner of the list can patch it in place. */
  public readonly taskSaved = input<(applicantId: string, task: MentorshipApplicantTask) => void>(() => undefined);

  protected readonly filterForm = new FormGroup({
    hidePrerequisite: new FormControl(false, { nonNullable: true }),
  });

  protected readonly hidePrerequisiteLabel = MENTORSHIP_APPLICANT_TASKS_HIDE_PREREQUISITE_LABEL;
  protected readonly editActionLabel = MENTORSHIP_TASK_EDIT_ACTION_LABEL;
  protected readonly editActionIcon = MENTORSHIP_TASK_EDIT_ACTION_ICON;
  protected readonly viewActionLabel = MENTORSHIP_TASK_FILE_VIEW_LABEL;
  protected readonly statusOptions = MENTORSHIP_APPLICANT_TASK_STATUS_OPTIONS;

  /** Ids of the tasks with a save in flight; their select and Edit are disabled until it settles. */
  protected readonly savingTaskIds = signal<ReadonlySet<string>>(new Set());

  /** Lazily-created FormGroup per task row, keyed by task id. */
  private readonly statusFormCache = new Map<string, TaskStatusForm>();

  private readonly hidePrerequisite = toSignal(
    this.filterForm.controls.hidePrerequisite.valueChanges.pipe(startWith(this.filterForm.controls.hidePrerequisite.value)),
    { initialValue: this.filterForm.controls.hidePrerequisite.value }
  );

  private readonly visibleTasks = computed(() => filterMentorshipApplicantTasks(this.tasks(), this.hidePrerequisite()));

  protected readonly visibleTaskRows = this.initVisibleTaskRows();

  /** Per visible task, whether a change to it is being saved, here or by a panel collapsed mid-save; Edit and the select are disabled meanwhile. */
  protected readonly busyTaskIds = this.initBusyTaskIds();

  protected readonly panelTitle = computed(() => `Tasks Assigned to ${this.applicantName()}`);

  public constructor() {
    this.initStatusSelects();
  }

  protected onDownloadTask(task: MentorshipApplicantTaskRow): void {
    this.taskFile.download(task.id);
  }

  protected onViewTask(task: MentorshipApplicantTaskRow): void {
    this.taskFile.view(task.id);
  }

  /** Opens the shared task-form dialog in edit mode and saves what it changed. */
  protected onEditTask(task: MentorshipApplicantTaskRow): void {
    if (this.isBusy(task.id)) return;
    this.taskDialog
      .openEdit(task)
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        if (!value) return;
        const update = buildMentorshipTaskUpdate(task, value);
        if (Object.keys(update).length === 0) return;
        this.saveTask(task, update, true);
      });
  }

  protected onStatusChange(task: MentorshipApplicantTaskRow, event: { value: MentorshipApplicantTaskStatus }): void {
    if (event.value === task.status) return;
    this.saveTask(task, { status: event.value }, false);
  }

  /** Whether a change to the task is being saved, here or by a panel that was collapsed mid-save. */
  private isBusy(taskId: string): boolean {
    return this.savingTaskIds().has(taskId) || this.taskUpdate.isUpdating(taskId);
  }

  /**
   * Sends one change. The save is never cancelled by the panel going away (no `takeUntilDestroyed`), so a collapse
   * mid-save still lands in the caller's list; only the select and the saving flag, which are local, are touched
   * meanwhile. A failure puts the select back on the task's status.
   */
  private saveTask(task: MentorshipApplicantTaskRow, update: MentorshipTaskUpdate, toastOnSuccess: boolean): void {
    if (this.isBusy(task.id)) {
      this.resetStatus(task);
      return;
    }
    const applicantId = this.applicantId();
    this.setSaving(task.id, true);
    this.taskUpdate
      .update(task.id, update, toastOnSuccess)
      .pipe(take(1))
      .subscribe((saved) => {
        this.setSaving(task.id, false);
        if (saved) {
          this.taskSaved()(applicantId, saved);
          return;
        }
        this.resetStatus(task);
      });
  }

  private setSaving(taskId: string, saving: boolean): void {
    this.savingTaskIds.update((current) => {
      const next = new Set(current);
      if (saving) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  }

  private resetStatus(task: MentorshipApplicantTaskRow): void {
    this.statusFormCache.get(task.id)?.controls.status.setValue(task.status, { emitEvent: false });
  }

  private initVisibleTaskRows() {
    return computed(() =>
      this.visibleTasks().map((task) => ({
        ...task,
        // The form is made here, but never written: a select's value is a signal, which a computed may not set.
        statusForm: this.statusFormFor(task.id, task.status),
      }))
    );
  }

  /** Kept apart from the rows, so a save starting or settling does not rebuild them. */
  private initBusyTaskIds() {
    return computed<Readonly<Record<string, boolean>>>(() => Object.fromEntries(this.visibleTasks().map((task) => [task.id, this.isBusy(task.id)])));
  }

  /**
   * Disables each visible select while its task is saving, here or by a panel collapsed mid-save, so a rebuilt panel
   * offers no pick that `saveTask` would only drop. Otherwise the select follows the list, which moves on when a row is
   * patched, as by the Edit dialog. An effect rather than the rows computed, since both write the select's state.
   */
  private initStatusSelects(): void {
    effect(() => {
      const busy = this.busyTaskIds();
      const rows = this.visibleTaskRows();
      untracked(() => {
        for (const row of rows) {
          if (busy[row.id]) {
            row.statusForm.disable({ emitEvent: false });
            continue;
          }
          row.statusForm.enable({ emitEvent: false });
          const { status } = row.statusForm.controls;
          if (status.value !== row.status) status.setValue(row.status, { emitEvent: false });
        }
      });
    });
  }

  private statusFormFor(taskId: string, status: MentorshipApplicantTaskStatus): TaskStatusForm {
    let form = this.statusFormCache.get(taskId);
    if (!form) {
      form = new FormGroup({ status: new FormControl(status, { nonNullable: true }) });
      this.statusFormCache.set(taskId, form);
    }
    return form;
  }
}
