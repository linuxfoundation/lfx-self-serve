// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MarketingOsDocumentInfo, MarketingOsPresentationList } from '@lfx-one/shared/interfaces';
import { MarketingOsArtifactsService } from '@services/marketing-os-artifacts.service';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';

@Component({
  selector: 'lfx-marketing-os-artifact-list',
  imports: [UiButtonComponent, UiNoteComponent],
  templateUrl: './marketing-os-artifact-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingOsArtifactListComponent {
  private readonly destroyRef = inject(DestroyRef);
  protected readonly service = inject(MarketingOsArtifactsService);
  protected readonly documents = signal<MarketingOsDocumentInfo[]>([]);
  protected readonly cursor = signal<string | null>(null);
  protected readonly decks = signal<MarketingOsPresentationList | null>(null);
  protected readonly documentState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly deckFailed = signal(false);

  public constructor() {
    if (this.service.documents()) this.loadDocuments();
    if (this.service.listPresentations()) this.loadPresentations();
  }

  protected loadDocuments(): void {
    this.documentState.set('loading');
    this.service
      .documentsPage(this.cursor() ?? undefined)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ artifacts, nextCursor }) => {
          this.documents.update((rows) => [...rows, ...artifacts]);
          this.cursor.set(nextCursor);
          this.documentState.set('ready');
        },
        error: () => this.documentState.set('error'),
      });
  }

  protected loadPresentations(): void {
    this.deckFailed.set(false);
    this.service
      .decks()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => this.decks.set(data),
        error: () => this.deckFailed.set(true),
      });
  }
}
