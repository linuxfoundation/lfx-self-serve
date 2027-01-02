// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DecimalPipe, isPlatformBrowser } from '@angular/common';
import { Component, computed, DestroyRef, DOCUMENT, inject, input, PLATFORM_ID, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MARKETING_OS_FILE_MIMES } from '@lfx-one/shared/constants';
import { MarketingOsFileText, MarketingOsPrivateFile } from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';
import { finalize, timer } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';

@Component({
  selector: 'lfx-marketing-os-file-row',
  templateUrl: './marketing-os-file-row.component.html',
  imports: [DecimalPipe, UiButtonComponent, UiNoteComponent],
  host: { class: 'flex min-w-0 flex-col gap-[8px] py-[12px]' },
})
export class MarketingOsFileRowComponent {
  private readonly workspace = inject(MarketingOsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  public readonly file = input.required<MarketingOsPrivateFile>();

  protected readonly action = signal<'read' | 'download' | null>(null);
  protected readonly preview = signal<MarketingOsFileText | null>(null);
  protected readonly problem = signal('');
  protected readonly previewable = computed(() => ['txt', 'md', 'docx', 'pptx'].some((suffix) => MARKETING_OS_FILE_MIMES[suffix] === this.file().contentType));

  protected read(): void {
    if (this.preview()) {
      this.preview.set(null);
      return;
    }
    const { id } = this.file();
    if (!this.previewable() || !this.begin(id, 'read')) return;
    this.workspace
      .get<MarketingOsFileText>(`/files/${id}/text`)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.action.set(null))
      )
      .subscribe({
        next: (text) => this.preview.set(text),
        error: () => this.problem.set('Couldn’t open the preview. Try downloading the file.'),
      });
  }

  protected download(): void {
    const { id, name } = this.file();
    if (!this.begin(id, 'download')) return;
    this.workspace
      .downloadFile(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.action.set(null))
      )
      .subscribe({
        next: (bytes) => {
          try {
            const anchor = this.document.createElement('a');
            const url = URL.createObjectURL(bytes.slice(0, bytes.size, 'application/octet-stream'));
            timer(30000)
              .pipe(
                takeUntilDestroyed(this.destroyRef),
                finalize(() => URL.revokeObjectURL(url))
              )
              .subscribe();
            anchor.download = name;
            anchor.href = url;
            anchor.click();
          } catch {
            this.problem.set('Couldn’t save the download. Try again.');
          }
        },
        error: () => {
          this.preview.set(null);
          this.problem.set('Couldn’t download the file. Check your access and try again.');
        },
      });
  }

  private begin(id: string, operation: 'read' | 'download'): boolean {
    if (!this.browser || this.action() || !this.workspace.session()?.features?.files || !isUuid(id)) return false;
    this.problem.set('');
    this.action.set(operation);
    return true;
  }
}
