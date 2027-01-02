// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { WebsiteMedia } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';

@Component({
  selector: 'lfx-website-media',
  imports: [UiButtonComponent, UiInputComponent, UiNoteComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './website-media.component.html',
})
export class WebsiteMediaComponent {
  public readonly siteId = input.required<string>();
  public readonly disabled = input.required<boolean>();
  public readonly pick = output<number>();
  private readonly mos = inject(MarketingOsService);
  private readonly destroy = inject(DestroyRef);
  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly shown = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly results = signal<{ rows: WebsiteMedia[]; more: boolean } | null>(null);
  private term = '';

  protected load(index = 1, search = this.search().trim()): void {
    if (this.disabled() || this.busy() || !this.siteId() || index < 1) return;
    this.term = search;
    this.shown.set(true);
    this.error.set('');
    this.busy.set(true);
    this.results.set(null);
    const generation = this.mos.generation();
    const id = this.siteId();
    this.mos
      .get<{ rows: WebsiteMedia[]; more: boolean }>('/site-drafts/sites/' + encodeURIComponent(id) + '/media', { search, page: String(index) })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (result) => {
          this.busy.set(false);
          if (generation !== this.mos.generation() || id !== this.siteId()) return;
          this.page.set(index);
          this.results.set(result);
        },
        error: () => {
          this.busy.set(false);
          this.error.set('Couldn’t load the development media library. Check the WordPress connection and try again.');
        },
      });
  }

  protected move(by: number): void {
    this.load(this.page() + by, this.term);
  }
}
