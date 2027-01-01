// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormGroup } from '@angular/forms';
import { PROJECT_CLA_WIZARD_COPY } from '@lfx-one/shared/constants';
import type { ProjectClaWizardContext, ProjectClaWizardProjectRow, ProjectClaWizardRowLock } from '@lfx-one/shared/interfaces';
import { claWizardRowLock, claWizardSelectionError } from '@lfx-one/shared/utils';
import { TooltipModule } from 'primeng/tooltip';
import { combineLatest, map, startWith, switchMap, tap } from 'rxjs';

import { ButtonComponent } from '@components/button/button.component';
import { CheckboxComponent } from '@components/checkbox/checkbox.component';
import { TableComponent } from '@components/table/table.component';

@Component({
  selector: 'lfx-project-cla-wizard-projects-step',
  imports: [ButtonComponent, CheckboxComponent, TableComponent, TooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './project-cla-wizard-projects-step.component.html',
})
export class ProjectClaWizardProjectsStepComponent {
  public readonly form = input.required<FormGroup>();
  public readonly context = input.required<ProjectClaWizardContext>();
  public readonly submitting = input(false);
  /** A create answer the user has to read before trying again. */
  public readonly error = input<string | null>(null);
  public readonly back = output<void>();
  public readonly finish = output<void>();

  protected readonly copy = PROJECT_CLA_WIZARD_COPY;

  /** The record with one control per listed project. The page adds the controls before this step is shown. */
  protected readonly projects = computed((): FormGroup => this.form().controls['projects'] as FormGroup);

  private readonly ticked: Signal<string[]> = this.initTicked();

  /** A project with no projects under it: its one row is ticked and fixed. */
  protected readonly single = computed((): boolean => this.context().rows.length === 1);

  protected readonly rows = computed(() =>
    this.context().rows.map((row) => {
      const lock = claWizardRowLock(row, this.context(), this.ticked());
      return { ...row, group: row.level === 0 && (row.activeChildren ?? 0) > 0, lock, note: this.lockNote(row, lock) };
    })
  );

  protected readonly groupUnavailable = computed((): boolean => this.context().rows.some((row) => row.level === 0 && row.state === 'children-covered'));

  protected readonly canFinish = computed((): boolean => !this.submitting() && claWizardSelectionError(this.context(), this.ticked()) === null);

  /** Rows are rebuilt on every tick; tracking by project keeps each checkbox, and the focus on it, in place. */
  protected readonly trackRow = (_index: number, row: ProjectClaWizardProjectRow): string => row.projectUid;

  private initTicked(): Signal<string[]> {
    return toSignal(
      combineLatest([toObservable(this.form), toObservable(this.context), toObservable(this.submitting)]).pipe(
        switchMap(([form, context, submitting]) => {
          const projects = form.controls['projects'] as FormGroup;
          return projects.valueChanges.pipe(
            startWith(null),
            map(() => this.tickedIn(projects)),
            tap((ticked) => this.applyLocks(projects, context, ticked, submitting))
          );
        })
      ),
      { initialValue: [] as string[] }
    );
  }

  private tickedIn(projects: FormGroup): string[] {
    return Object.entries(projects.getRawValue() as Record<string, boolean>)
      .filter(([, ticked]) => ticked)
      .map(([projectUid]) => projectUid);
  }

  /**
   * The checkbox wrapper follows its form control, so a locked row is a disabled control. No event: nothing was ticked.
   * While the CLA Group is being created every row is held: the request already carries the selection.
   */
  private applyLocks(projects: FormGroup, context: ProjectClaWizardContext, ticked: readonly string[], submitting: boolean): void {
    for (const row of context.rows) {
      const control = projects.controls[row.projectUid];
      if (!control) continue;
      const locked = submitting || context.rows.length === 1 || claWizardRowLock(row, context, ticked) !== null;
      if (locked && control.enabled) control.disable({ emitEvent: false });
      else if (!locked && control.disabled) control.enable({ emitEvent: false });
    }
  }

  /** The text next to a locked row. The Project Group note is longer and stands under the table. */
  private lockNote(row: ProjectClaWizardProjectRow, lock: ProjectClaWizardRowLock | null): string | null {
    if (!lock || lock === 'children-covered') return null;
    if (lock !== 'taken') return this.copy.rowLocks[lock];
    return row.claGroupName ? `${this.copy.rowLocks.taken} ${row.claGroupName}` : this.copy.rowTakenNoName;
  }
}
