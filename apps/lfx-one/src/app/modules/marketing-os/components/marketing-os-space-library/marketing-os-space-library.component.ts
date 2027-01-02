// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MARKETING_OS_SPACE_ARTIFACT_STATUS_LABELS } from '@lfx-one/shared/constants';
import { MarketingOsSpace, MarketingOsSpaceArtifact, MarketingOsSpaceArtifactVersion } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';

@Component({
  selector: 'lfx-marketing-os-space-library',
  imports: [DatePipe, FormsModule, UiBadgeComponent, UiButtonComponent],
  templateUrl: './marketing-os-space-library.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceLibraryComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly focusArtifactId = input<string | null>(null);
  public readonly spaceUpdated = output<MarketingOsSpace>();
  public readonly jumpToMessage = output<string>();

  protected readonly statusLabels = MARKETING_OS_SPACE_ARTIFACT_STATUS_LABELS;
  protected readonly selectedId = signal<string | null>(null);
  protected readonly editorBody = signal('');
  protected readonly versions = signal<readonly MarketingOsSpaceArtifactVersion[]>([]);
  protected readonly showVersions = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly newDocTitle = signal('');
  protected readonly newDecisionTitle = signal('');
  protected readonly newDecisionSummary = signal('');

  protected readonly selectedArtifact = computed<MarketingOsSpaceArtifact | null>(() => {
    const id = this.selectedId();
    const list = this.space().artifacts;
    return (id ? list.find((a) => a.id === id) : list[0]) ?? null;
  });

  public constructor() {
    effect(() => {
      const target = this.focusArtifactId();
      if (target) this.selectArtifactById(target);
    });
    effect(() => {
      const current = this.selectedArtifact();
      if (current) this.editorBody.set(current.bodyMd);
    });
  }

  protected selectArtifact(artifact: MarketingOsSpaceArtifact): void {
    this.selectedId.set(artifact.id);
    this.editorBody.set(artifact.bodyMd);
    this.showVersions.set(false);
    this.versions.set([]);
  }

  protected addDocument(): void {
    const title = this.newDocTitle().trim();
    if (!title) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .createArtifact(this.space().id, {
        kind: 'note',
        phase: this.space().activePhase,
        title,
        bodyMd: `# ${title}\n\n`,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.newDocTitle.set('');
          const added = updated.artifacts[updated.artifacts.length - 1];
          if (added) this.selectedId.set(added.id);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not add document.');
        },
      });
  }

  protected saveDraft(): void {
    const artifact = this.selectedArtifact();
    if (!artifact) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .updateArtifact(this.space().id, artifact.id, { bodyMd: this.editorBody() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not save draft.');
        },
      });
  }

  protected draftWithAgent(): void {
    const artifact = this.selectedArtifact();
    if (!artifact) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .draftArtifact(this.space().id, artifact.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not draft with Space Agent.');
        },
      });
  }

  protected approve(): void {
    const artifact = this.selectedArtifact();
    if (!artifact) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .approveArtifact(this.space().id, artifact.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not approve artifact.');
        },
      });
  }

  protected toggleVersions(): void {
    const artifact = this.selectedArtifact();
    if (!artifact) return;
    if (this.showVersions()) {
      this.showVersions.set(false);
      return;
    }
    this.showVersions.set(true);
    this.service
      .listArtifactVersions(this.space().id, artifact.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ versions }) => this.versions.set(versions),
        error: () => this.versions.set([]),
      });
  }

  protected addDecision(): void {
    const title = this.newDecisionTitle().trim();
    const summary = this.newDecisionSummary().trim();
    if (!title || !summary) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .createDecision(this.space().id, { title, summary })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          this.newDecisionTitle.set('');
          this.newDecisionSummary.set('');
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not record decision.');
        },
      });
  }

  private selectArtifactById(id: string): void {
    const found = this.space().artifacts.find((a) => a.id === id);
    if (found) this.selectArtifact(found);
  }
}
