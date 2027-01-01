// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, inject, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MARKETING_OS_FILE_LIMIT, MARKETING_OS_FILE_MIMES } from '@lfx-one/shared/constants';
import { MarketingOsFileList, MarketingOsPrivateFile } from '@lfx-one/shared/interfaces';
import { isUuid, marketingOsHasBrandBook } from '@lfx-one/shared/utils';
import { MarketingOsArtifactsService } from '@services/marketing-os-artifacts.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { catchError, EMPTY, Subscription, switchMap } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '../../../../shared/uikit/empty-state/empty-state.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiSearchInputComponent } from '../../../../shared/uikit/search-input/search-input.component';
import { MarketingOsFileRowComponent } from './marketing-os-file-row.component';

@Component({
  selector: 'lfx-marketing-os-files',
  imports: [MarketingOsFileRowComponent, UiButtonComponent, UiEmptyStateComponent, UiNoteComponent, UiSearchInputComponent],
  templateUrl: './marketing-os-files.component.html',
})
export class MarketingOsFilesComponent {
  private readonly workspace = inject(MarketingOsService);
  private readonly artifacts = inject(MarketingOsArtifactsService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private requests = new Subscription();
  private readonly reload = signal(0);
  private readonly list = signal<MarketingOsFileList | null>(null);

  protected readonly collectionLabel = computed(() => {
    if (this.artifacts.documents()) return this.artifacts.listPresentations() ? 'Documents and presentations' : 'Open documents';
    return this.artifacts.listPresentations() ? 'Open presentations' : '';
  });
  protected readonly brandBook = computed(() => marketingOsHasBrandBook(this.workspace.session()));
  protected readonly enabled = computed(() => this.workspace.session()?.features?.files === true);
  protected readonly canUpload = computed(() => {
    const role = this.workspace.session()?.role;
    return this.enabled() && this.list()?.canUpload === true && (role === 'admin' || role === 'marketing_admin');
  });
  protected readonly accept = Object.keys(MARKETING_OS_FILE_MIMES)
    .map((ext) => '.' + ext)
    .join(',');
  protected readonly error = signal('');
  protected readonly query = signal('');
  protected readonly pending = signal<{ file: File; key: string } | null>(null);
  protected readonly uploading = signal(false);
  protected readonly message = signal('');
  protected readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.list()?.files.filter((row) => row.name.toLowerCase().includes(query));
  });

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.requests.unsubscribe());
    const context = computed(() => ({ generation: this.workspace.generation(), reload: this.reload(), enabled: this.enabled() }));
    toObservable(context)
      .pipe(
        switchMap(({ enabled }) => {
          this.requests.unsubscribe();
          this.requests = new Subscription();
          this.list.set(null);
          this.error.set('');
          this.query.set('');
          this.clearSelection();
          this.uploading.set(false);
          if (!enabled || !this.browser) return EMPTY;
          return this.workspace.get<MarketingOsFileList>('/files').pipe(
            catchError(() => {
              this.error.set('Couldn’t load your files. Try again.');
              return EMPTY;
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ files, canUpload }) => this.list.set({ files: files.filter((item) => isUuid(item.id)), canUpload }));
  }

  protected refresh(): void {
    if (!this.uploading()) this.reload.update((count) => count + 1);
  }

  protected select(input: HTMLInputElement): void {
    const chosen = input.files?.[0];
    input.value = '';
    if (!chosen || !this.canUpload() || this.uploading() || !this.browser) return;
    this.clearSelection();
    const extension = chosen.name.split('.').pop()?.toLowerCase() ?? '';
    if (!chosen.name.includes('.') || !Object.hasOwn(MARKETING_OS_FILE_MIMES, extension)) {
      this.message.set('Choose a text, Markdown, HTML, JSON, PDF, Word, PowerPoint, PNG or JPEG file.');
    } else if (!chosen.size || chosen.size > MARKETING_OS_FILE_LIMIT) {
      this.message.set('Choose a non-empty file of 20 MB or less.');
    } else {
      const file = new File([chosen], chosen.name, { type: MARKETING_OS_FILE_MIMES[extension] });
      this.pending.set({ file, key: crypto.randomUUID() });
    }
  }

  protected clearSelection(): void {
    this.pending.set(null);
    this.message.set('');
  }

  protected upload(): void {
    const request = this.pending();
    if (!request || this.uploading() || !this.canUpload()) return;
    this.uploading.set(true);
    this.message.set('');
    this.requests.add(
      this.workspace.uploadFile<{ file: MarketingOsPrivateFile }>(request.file, request.key).subscribe({
        next: ({ file }) => {
          this.uploading.set(false);
          this.clearSelection();
          this.query.set('');
          this.list.update((list) => list && { ...list, files: [file, ...list.files.filter((item) => item.id !== file.id)] });
          this.message.set(`Uploaded ${file.name}.`);
        },
        error: (error: unknown) => {
          this.uploading.set(false);
          const problem = this.workspace.failure(error, 'Couldn’t confirm the upload. Retry with the same selection or refresh the list.');
          if (problem.status === 401 || problem.status === 403) {
            this.clearSelection();
            this.list.set(null);
            this.error.set('Your access changed. Reload your files.');
            return;
          }
          this.message.set(problem.message);
        },
      })
    );
  }
}
