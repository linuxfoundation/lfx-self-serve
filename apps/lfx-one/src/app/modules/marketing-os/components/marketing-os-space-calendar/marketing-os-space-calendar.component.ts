// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MARKETING_OS_SPACE_MILESTONE_STATUS_OPTIONS } from '@lfx-one/shared/constants';
import { MarketingOsSpace, MarketingOsSpaceMilestone, MarketingOsSpaceMilestoneStatus } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';

@Component({
  selector: 'lfx-marketing-os-space-calendar',
  imports: [FormsModule, UiBadgeComponent, UiButtonComponent, UiInputComponent, UiSelectComponent, UiOptionComponent],
  templateUrl: './marketing-os-space-calendar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceCalendarComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly spaceUpdated = output<MarketingOsSpace>();

  protected readonly milestoneStatuses = MARKETING_OS_SPACE_MILESTONE_STATUS_OPTIONS;
  protected readonly newTitle = signal('');
  protected readonly newDate = signal(new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10));
  protected readonly newOwner = signal('');
  protected readonly error = signal<string | null>(null);

  protected readonly timeline = computed(() => {
    const milestones = this.space().milestones.map((m) => ({
      kind: 'milestone' as const,
      id: m.id,
      date: m.targetDate,
      title: m.title,
      owner: m.owner,
      phase: m.phase,
      status: m.status,
      rawMilestone: m,
    }));
    const tasks = this.space()
      .tasks.filter((t) => !!t.dueDate)
      .map((t) => ({
        kind: 'task' as const,
        id: t.id,
        date: t.dueDate!,
        title: t.title,
        owner: t.assigneeName || (t.assigneeType === 'agent' ? 'Space Agent' : 'Unassigned'),
        phase: t.phase,
        status: t.status,
        rawMilestone: null,
      }));
    return [...milestones, ...tasks].sort((a, b) => a.date.localeCompare(b.date));
  });

  protected readonly undatedTasks = computed(() => this.space().tasks.filter((t) => !t.dueDate && t.status !== 'done'));

  protected addMilestone(): void {
    const title = this.newTitle().trim();
    const targetDate = this.newDate().trim();
    if (!title || !targetDate) return;
    this.error.set(null);
    this.service
      .createMilestone(this.space().id, {
        title,
        targetDate,
        phase: this.space().activePhase,
        owner: this.newOwner().trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.newTitle.set('');
          this.newOwner.set('');
          this.spaceUpdated.emit(updated);
        },
        error: () => this.error.set('Could not add milestone.'),
      });
  }

  protected rescheduleTask(taskId: string, dueDate: string): void {
    if (!dueDate) return;
    this.service
      .updateTask(this.space().id, taskId, { dueDate })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update task date.'),
      });
  }

  protected rescheduleMilestone(milestone: MarketingOsSpaceMilestone, targetDate: string): void {
    if (!targetDate) return;
    this.service
      .updateMilestone(this.space().id, milestone.id, { targetDate })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update milestone date.'),
      });
  }

  protected updateMilestoneStatus(milestone: MarketingOsSpaceMilestone, status: MarketingOsSpaceMilestoneStatus): void {
    this.service
      .updateMilestone(this.space().id, milestone.id, { status })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update milestone status.'),
      });
  }
}
