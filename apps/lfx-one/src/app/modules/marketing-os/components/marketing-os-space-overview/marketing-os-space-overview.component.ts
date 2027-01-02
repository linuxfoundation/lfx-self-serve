// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MarketingOsPlaybook, MarketingOsSpace, MarketingOsSpaceTab } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

@Component({
  selector: 'lfx-marketing-os-space-overview',
  imports: [FormsModule, UiBadgeComponent, UiButtonComponent, UiInputComponent, UiSelectComponent, UiOptionComponent, UiTextareaComponent],
  templateUrl: './marketing-os-space-overview.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceOverviewComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly availablePlaybooks = input<readonly MarketingOsPlaybook[]>([]);
  public readonly spaceUpdated = output<MarketingOsSpace>();
  public readonly navigateTab = output<{ tab: MarketingOsSpaceTab; targetId?: string }>();

  protected readonly editingBrief = signal(false);
  protected readonly briefDraft = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  // Live Event Highlight capture
  protected readonly highlightTitle = signal('');
  protected readonly highlightBody = signal('');

  // Adopt Playbook on a Blank Space
  protected readonly adopting = signal(false);
  protected readonly adoptSlug = signal('event-launch-campaign');
  protected readonly adoptDate = signal(new Date(Date.now() + 45 * 86400_000).toISOString().slice(0, 10));
  protected readonly adoptDescription = signal('');

  protected readonly phases = computed(() => this.space().playbook?.phases ?? []);
  protected readonly activePhase = computed(() => this.space().activePhase ?? this.phases()[0]?.id ?? null);
  protected readonly activePhaseObj = computed(() => this.phases().find((p) => p.id === this.activePhase()) ?? null);

  protected readonly phaseTasks = computed(() => {
    const phase = this.activePhase();
    const tasks = this.space().tasks;
    return phase ? tasks.filter((t) => t.phase === phase || !t.phase) : tasks;
  });

  protected readonly phaseMilestones = computed(() => {
    const phase = this.activePhase();
    const list = this.space().milestones;
    return phase ? list.filter((m) => m.phase === phase || !m.phase) : list;
  });

  protected readonly highlights = computed(() => this.space().artifacts.filter((a) => a.kind === 'highlight'));
  protected readonly recapArtifact = computed(() => this.space().artifacts.find((a) => a.artifactKey === 'event_recap') ?? null);
  protected readonly openTaskCount = computed(() => this.space().tasks.filter((t) => t.status !== 'done').length);
  protected readonly approvedCount = computed(() => this.space().artifacts.filter((a) => a.kind === 'deliverable' && a.status === 'approved').length);
  protected readonly deliverableCount = computed(() => this.space().artifacts.filter((a) => a.kind === 'deliverable').length);

  protected startEditBrief(): void {
    this.briefDraft.set(this.space().purpose);
    this.editingBrief.set(true);
  }

  protected saveBrief(): void {
    this.saving.set(true);
    this.error.set(null);
    this.service
      .update(this.space().id, { purpose: this.briefDraft().trim() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.editingBrief.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.saving.set(false);
          this.error.set('Could not save brief.');
        },
      });
  }

  protected selectPhase(phaseId: string): void {
    this.service
      .update(this.space().id, { activePhase: phaseId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => this.spaceUpdated.emit(updated),
        error: () => this.error.set('Could not switch phase.'),
      });
  }

  protected captureHighlight(): void {
    const title = this.highlightTitle().trim();
    const bodyMd = this.highlightBody().trim();
    if (!title || !bodyMd) return;
    this.saving.set(true);
    this.error.set(null);
    this.service
      .createArtifact(this.space().id, {
        kind: 'highlight',
        phase: this.activePhase() ?? 'during_event',
        title,
        bodyMd,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.highlightTitle.set('');
          this.highlightBody.set('');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.saving.set(false);
          this.error.set('Could not save highlight.');
        },
      });
  }

  protected submitAdoptPlaybook(): void {
    const pb = this.availablePlaybooks().find((p) => p.slug === this.adoptSlug());
    if (!pb) return;
    this.saving.set(true);
    this.error.set(null);
    const inputs: Record<string, string> = {
      [pb.anchorDateField]: this.adoptDate(),
      description: this.adoptDescription().trim() || this.space().purpose || pb.summary,
      event_name: this.space().name,
      campaign_name: this.space().name,
      offer_title: this.space().name,
    };
    if (pb.slug === 'early-bird-recovery') inputs['early_bird_cutoff'] = this.adoptDate();
    this.service
      .adoptPlaybook(this.space().id, { playbookSlug: pb.slug, inputs })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.saving.set(false);
          this.adopting.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.saving.set(false);
          this.error.set('Could not apply Playbook. Verify the anchor date and try again.');
        },
      });
  }
}
