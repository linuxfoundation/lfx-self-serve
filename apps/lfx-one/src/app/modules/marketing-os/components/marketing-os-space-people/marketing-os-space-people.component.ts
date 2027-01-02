// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MARKETING_OS_SPACE_ROUTINE_CADENCE_OPTIONS } from '@lfx-one/shared/constants';
import { MarketingOsSpace, MarketingOsSpaceMemberRole, MarketingOsSpaceRoutine, MarketingOsSpaceRoutineCadence } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

@Component({
  selector: 'lfx-marketing-os-space-people',
  imports: [DatePipe, FormsModule, UiBadgeComponent, UiButtonComponent],
  templateUrl: './marketing-os-space-people.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpacePeopleComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly spaceUpdated = output<MarketingOsSpace>();

  protected readonly cadenceOptions = MARKETING_OS_SPACE_ROUTINE_CADENCE_OPTIONS;
  protected readonly memberId = signal('');
  protected readonly memberName = signal('');
  protected readonly memberRole = signal<MarketingOsSpaceMemberRole>('editor');

  protected readonly agentName = signal('Space Agent');
  protected readonly agentInstructions = signal('');
  protected readonly newRoutineTitle = signal('');
  protected readonly newRoutineCadence = signal<MarketingOsSpaceRoutineCadence>('weekly');
  protected readonly newRoutineInstructions = signal('');

  protected readonly slackChannelName = signal('');
  protected readonly slackProactive = signal(true);
  protected readonly slackApprovals = signal(true);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);

  public constructor() {
    effect(() => {
      const s = this.space();
      this.agentName.set(s.agentName);
      this.agentInstructions.set(s.agentInstructions);
      this.slackChannelName.set(s.slack?.channelName ?? '');
      this.slackProactive.set(s.slack?.notifyProactive ?? true);
      this.slackApprovals.set(s.slack?.notifyApprovals ?? true);
    });
  }

  protected addMember(): void {
    const personId = this.memberId().trim();
    if (!personId) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .upsertMember(this.space().id, {
        personId,
        displayName: this.memberName().trim() || personId,
        role: this.memberRole(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.memberId.set('');
          this.memberName.set('');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not add member.');
        },
      });
  }

  protected removeMember(personId: string): void {
    this.busy.set(true);
    this.error.set(null);
    this.service
      .removeMember(this.space().id, personId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not remove member (a Space must keep at least one owner).');
        },
      });
  }

  protected saveAgentSettings(): void {
    this.busy.set(true);
    this.error.set(null);
    this.service
      .update(this.space().id, {
        agentName: this.agentName().trim() || 'Space Agent',
        agentInstructions: this.agentInstructions().trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.notice.set('Space Agent instructions updated.');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not save agent settings.');
        },
      });
  }

  protected toggleAgentPaused(): void {
    this.service
      .update(this.space().id, { agentPaused: !this.space().agentPaused })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update agent state.'),
      });
  }

  protected updateRoutineCadence(routine: MarketingOsSpaceRoutine, cadence: MarketingOsSpaceRoutineCadence): void {
    this.service
      .updateRoutine(this.space().id, routine.id, { cadence })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not update routine cadence.'),
      });
  }

  protected toggleRoutineStatus(routine: MarketingOsSpaceRoutine): void {
    this.service
      .updateRoutine(this.space().id, routine.id, { status: routine.status === 'active' ? 'paused' : 'active' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not toggle routine status.'),
      });
  }

  protected runRoutineNow(routine: MarketingOsSpaceRoutine): void {
    this.busy.set(true);
    this.error.set(null);
    this.service
      .runRoutine(this.space().id, routine.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.notice.set(`Proactive check-in posted to Space Chat by ${updated.agentName}.`);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not run check-in.');
        },
      });
  }

  protected addRoutine(): void {
    const title = this.newRoutineTitle().trim();
    if (!title) return;
    this.busy.set(true);
    this.service
      .createRoutine(this.space().id, {
        title,
        cadence: this.newRoutineCadence(),
        instructions: this.newRoutineInstructions().trim(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.newRoutineTitle.set('');
          this.newRoutineInstructions.set('');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not add routine.');
        },
      });
  }

  protected connectSlack(): void {
    const clean = this.slackChannelName().trim().replace(/^#/, '');
    if (!clean) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .linkSlack(this.space().id, {
        channelId: `C_${clean.toUpperCase()}`,
        channelName: clean,
        notifyProactive: this.slackProactive(),
        notifyApprovals: this.slackApprovals(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.notice.set(`Linked optional Slack channel #${clean}. All work stays in this Space.`);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not link Slack channel.');
        },
      });
  }

  protected disconnectSlack(): void {
    this.busy.set(true);
    this.error.set(null);
    this.service
      .disconnectSlack(this.space().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.notice.set('Slack channel disconnected. All Space conversations, tasks, and library outputs remain intact.');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not disconnect Slack channel.');
        },
      });
  }
}
