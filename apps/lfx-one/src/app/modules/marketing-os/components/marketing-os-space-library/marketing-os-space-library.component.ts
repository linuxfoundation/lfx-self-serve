// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MARKETING_OS_SPACE_ARTIFACT_STATUS_LABELS } from '@lfx-one/shared/constants';
import { MarketingOsSpace, MarketingOsSpaceArtifact, MarketingOsSpaceArtifactVersion } from '@lfx-one/shared/interfaces';
import { MarketingOsSpacesService } from '@services/marketing-os-spaces.service';
import { Subscription } from 'rxjs';

import { UiBadgeComponent } from '../../../../shared/uikit/badge/badge.component';
import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiSpinnerComponent } from '../../../../shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

@Component({
  selector: 'lfx-marketing-os-space-library',
  imports: [DatePipe, FormsModule, UiBadgeComponent, UiButtonComponent, UiInputComponent, UiSpinnerComponent, UiTextareaComponent],
  templateUrl: './marketing-os-space-library.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsSpaceLibraryComponent {
  private readonly service = inject(MarketingOsSpacesService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly space = input.required<MarketingOsSpace>();
  public readonly focusArtifactId = input<string | null>(null);
  public readonly focusConsumed = output<void>();
  public readonly spaceUpdated = output<MarketingOsSpace>();
  public readonly jumpToMessage = output<string>();

  private lastSyncedId: string | null = null;
  private lastSyncedVersion: number | null = null;
  private lastSyncedBase = '';
  private versionsSub?: Subscription;
  private bodySub?: Subscription;

  protected readonly statusLabels = MARKETING_OS_SPACE_ARTIFACT_STATUS_LABELS;
  protected readonly selectedId = signal<string | null>(null);
  protected readonly editorBody = signal('');
  protected readonly loadedBodies = signal<Readonly<Record<string, { version: number; bodyMd: string }>>>({});
  protected readonly bodyLoading = signal(false);
  protected readonly bodyLoadError = signal<string | null>(null);

  protected readonly versions = signal<readonly MarketingOsSpaceArtifactVersion[]>([]);
  protected readonly showVersions = signal(false);
  protected readonly versionsLoading = signal(false);
  protected readonly versionsError = signal<string | null>(null);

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

  protected readonly resolvedBaseBody = computed(() => {
    const doc = this.selectedArtifact();
    if (!doc) return '';
    if (!doc.bodyTruncated) return doc.bodyMd;
    const cached = this.loadedBodies()[doc.id];
    return cached && cached.version === doc.version ? cached.bodyMd : '';
  });

  protected readonly isTruncatedUnloaded = computed(() => {
    const doc = this.selectedArtifact();
    if (!doc?.bodyTruncated) return false;
    const cached = this.loadedBodies()[doc.id];
    return !cached || cached.version !== doc.version;
  });

  protected readonly isDirty = computed(() => {
    const doc = this.selectedArtifact();
    if (!doc || this.bodyLoading() || !!this.bodyLoadError() || this.isTruncatedUnloaded()) return false;
    return this.editorBody() !== this.resolvedBaseBody();
  });

  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.versionsSub?.unsubscribe();
      this.bodySub?.unsubscribe();
    });

    // Consume each focusArtifactId request once without re-triggering on unrelated Space updates.
    effect(() => {
      const target = this.focusArtifactId();
      if (!target) return;
      untracked(() => {
        const found = this.space().artifacts.find((a) => a.id === target);
        if (found) this.selectArtifact(found);
        this.focusConsumed.emit();
      });
    });

    // Keep editor synced when switching artifacts or when a clean artifact updates on the server,
    // while preserving unsaved local edits and fetching full bodies for truncated artifacts.
    effect(() => {
      const current = this.selectedArtifact();
      const spaceId = this.space().id;
      const loaded = this.loadedBodies();
      if (!current) {
        this.lastSyncedId = null;
        this.lastSyncedVersion = null;
        this.lastSyncedBase = '';
        return;
      }

      const switched = current.id !== this.lastSyncedId;
      const cached = loaded[current.id];
      const needsFetch = current.bodyTruncated === true && (!cached || cached.version !== current.version);

      if (needsFetch) {
        if (switched || this.lastSyncedVersion !== current.version) {
          this.lastSyncedId = current.id;
          this.lastSyncedVersion = current.version;
          this.lastSyncedBase = '';
          this.editorBody.set('');
          untracked(() => this.loadFullArtifactBody(spaceId, current.id, current.version));
        }
        return;
      }

      const nextBase = current.bodyTruncated && cached ? cached.bodyMd : current.bodyMd;
      const localWasDirty = !switched && this.editorBody() !== this.lastSyncedBase;
      if (switched || (!localWasDirty && (current.version !== this.lastSyncedVersion || nextBase !== this.lastSyncedBase))) {
        this.lastSyncedId = current.id;
        this.lastSyncedVersion = current.version;
        this.lastSyncedBase = nextBase;
        this.editorBody.set(nextBase);
        this.bodyLoading.set(false);
        this.bodyLoadError.set(null);
      }
    });
  }

  protected selectArtifact(artifact: MarketingOsSpaceArtifact): void {
    if (this.selectedArtifact()?.id === artifact.id) return;
    this.versionsSub?.unsubscribe();
    this.bodySub?.unsubscribe();
    this.selectedId.set(artifact.id);
    this.showVersions.set(false);
    this.versions.set([]);
    this.versionsLoading.set(false);
    this.versionsError.set(null);
    this.bodyLoading.set(false);
    this.bodyLoadError.set(null);
    this.error.set(null);
  }

  protected retryLoadBody(): void {
    const doc = this.selectedArtifact();
    if (!doc) return;
    this.loadFullArtifactBody(this.space().id, doc.id, doc.version);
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
          if (added) {
            this.selectedId.set(added.id);
            this.lastSyncedId = null;
          }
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
    if (!artifact || this.bodyLoading() || !!this.bodyLoadError() || this.isTruncatedUnloaded()) return;
    const bodyToSave = this.editorBody();
    this.busy.set(true);
    this.error.set(null);
    this.service
      .updateArtifact(this.space().id, artifact.id, { bodyMd: bodyToSave })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          const refreshed = updated.artifacts.find((a) => a.id === artifact.id);
          if (refreshed) {
            this.loadedBodies.update((map) => ({ ...map, [artifact.id]: { version: refreshed.version, bodyMd: bodyToSave } }));
            this.lastSyncedVersion = refreshed.version;
            this.lastSyncedBase = bodyToSave;
          }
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
    if (!artifact || this.bodyLoading() || !!this.bodyLoadError() || this.isTruncatedUnloaded()) return;
    this.busy.set(true);
    this.error.set(null);
    this.service
      .draftArtifact(this.space().id, artifact.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.busy.set(false);
          const refreshed = updated.artifacts.find((a) => a.id === artifact.id);
          if (refreshed && !refreshed.bodyTruncated) {
            this.lastSyncedVersion = refreshed.version;
            this.lastSyncedBase = refreshed.bodyMd;
            this.editorBody.set(refreshed.bodyMd);
          } else if (refreshed) {
            this.lastSyncedVersion = null;
          }
          this.spaceUpdated.emit(updated);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Could not draft with Space Agent. Refresh if the document changed.');
        },
      });
  }

  protected approve(): void {
    const artifact = this.selectedArtifact();
    if (!artifact || this.isDirty() || this.bodyLoading() || !!this.bodyLoadError() || this.isTruncatedUnloaded()) return;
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
      this.versionsSub?.unsubscribe();
      this.showVersions.set(false);
      this.versionsLoading.set(false);
      this.versionsError.set(null);
      return;
    }
    this.showVersions.set(true);
    this.fetchVersions(artifact.id);
  }

  protected retryVersions(): void {
    const artifact = this.selectedArtifact();
    if (!artifact) return;
    this.fetchVersions(artifact.id);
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

  private loadFullArtifactBody(spaceId: string, artifactId: string, expectedVersion: number): void {
    this.bodySub?.unsubscribe();
    this.bodyLoading.set(true);
    this.bodyLoadError.set(null);
    this.bodySub = this.service
      .getArtifact(spaceId, artifactId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (full) => {
          if (this.selectedArtifact()?.id !== artifactId) return;
          this.loadedBodies.update((map) => ({ ...map, [artifactId]: { version: full.version || expectedVersion, bodyMd: full.bodyMd } }));
          this.lastSyncedId = artifactId;
          this.lastSyncedVersion = full.version || expectedVersion;
          this.lastSyncedBase = full.bodyMd;
          this.editorBody.set(full.bodyMd);
          this.bodyLoading.set(false);
          this.bodyLoadError.set(null);
        },
        error: () => {
          if (this.selectedArtifact()?.id !== artifactId) return;
          this.bodyLoading.set(false);
          this.bodyLoadError.set('Could not load the full document body. Retry before editing or approving.');
        },
      });
  }

  private fetchVersions(artifactId: string): void {
    this.versionsSub?.unsubscribe();
    this.versionsLoading.set(true);
    this.versionsError.set(null);
    this.versionsSub = this.service
      .listArtifactVersions(this.space().id, artifactId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ versions }) => {
          if (this.selectedArtifact()?.id !== artifactId) return;
          this.versions.set(versions);
          this.versionsLoading.set(false);
        },
        error: () => {
          if (this.selectedArtifact()?.id !== artifactId) return;
          this.versionsLoading.set(false);
          this.versionsError.set('Could not load version history.');
        },
      });
  }
}
