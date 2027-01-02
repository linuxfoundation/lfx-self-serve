// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MARKETING_OS_SPACE_TASK_STATUS_OPTIONS } from '@lfx-one/shared/constants';
import { MarketingOsSpace, MarketingOsSpaceTask, MarketingOsSpaceTaskStatus } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';

@Component({
  selector: 'lfx-marketing-os-space-tasks',
  imports: [FormsModule, UiBadgeComponent, UiButtonComponent, UiInputComponent, UiSelectComponent, UiOptionComponent],
  templateUrl: './marketing-os-space-tasks.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceTasksComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly spaceUpdated = output<MarketingOsSpace>();
  public readonly jumpToMessage = output<string>();

  protected readonly statusOptions = MARKETING_OS_SPACE_TASK_STATUS_OPTIONS;
  protected readonly filterStatus = signal<'all' | 'open' | 'blocked' | 'done'>('all');
  protected readonly newTitle = signal('');
  protected readonly newAssigneeId = signal('');
  protected readonly newDueDate = signal('');
  protected readonly newPhase = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly assigneeOptions = computed(() => {
    const s = this.space();
    return [
      { value: '', label: 'Unassigned', kind: 'unassigned' as const },
      { value: 'space-agent', label: s.agentName || 'Space Agent', kind: 'agent' as const },
      ...s.members.map((m) => ({
        value: m.personId,
        label: m.displayName || m.personId,
        kind: 'person' as const,
      })),
    ];
  });

  protected readonly filteredTasks = computed(() => {
    const mode = this.filterStatus();
    return this.space().tasks.filter((t) => {
      if (mode === 'open') return t.status !== 'done';
      if (mode === 'blocked') return t.status === 'blocked';
      if (mode === 'done') return t.status === 'done';
      return true;
    });
  });

  protected addTask(): void {
    const title = this.newTitle().trim();
    if (!title) return;
    this.busy.set(true);
    this.error.set(null);
    const selected = this.assigneeOptions().find((opt) => opt.value === this.newAssigneeId()) ?? this.assigneeOptions()[0];
    this.service
      .createTask(this.space().id, {
        title,
        phase: this.newPhase().trim() || this.space().activePhase,
        assigneeType: selected.kind,
        assigneeId: selected.value || null,
        assigneeName: selected.kind === 'unassigned' ? '' : selected.label,
        dueDate: this.newDueDate().trim() || null,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.newTitle.set('');
          this.newAssigneeId.set('');
          this.newDueDate.set('');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not create task.');
        },
      });
  }

  protected updateStatus(task: MarketingOsSpaceTask, status: MarketingOsSpaceTaskStatus): void {
    this.service
      .updateTask(this.space().id, task.id, { status })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update task status.'),
      });
  }

  protected updateDueDate(task: MarketingOsSpaceTask, dueDate: string): void {
    this.service
      .updateTask(this.space().id, task.id, { dueDate: dueDate || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update due date.'),
      });
  }

  protected remove(task: MarketingOsSpaceTask): void {
    this.service
      .removeTask(this.space().id, task.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not delete task.'),
      });
  }
}
