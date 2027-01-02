// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MarketingOsConversationFiles, MarketingOsPrivateFile } from '@lfx-one/shared/interfaces';
import { isUuid } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';
import { catchError, EMPTY, exhaustMap, filter, merge, pairwise, startWith, Subject, switchMap } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { MarketingOsFileRowComponent } from '../marketing-os-files/marketing-os-file-row.component';

@Component({
  selector: 'lfx-marketing-os-saved-outputs',
  imports: [RouterLink, MarketingOsFileRowComponent, UiButtonComponent, UiNoteComponent],
  templateUrl: './marketing-os-saved-outputs.component.html',
  host: { class: 'block min-w-0' },
})
export class MarketingOsSavedOutputsComponent {
  private readonly workspace = inject(MarketingOsService);
  private readonly page = signal<MarketingOsConversationFiles | null>(null);
  private readonly nextPage = new Subject<void>();

  public readonly thread = input.required<string>();
  public readonly running = input(false);
  public readonly openSeparately = input(false);

  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly more = computed(() => !!this.page()?.nextCursor);
  protected readonly documents = computed(
    () =>
      this.page()?.items.flatMap((row) =>
        row.kind === 'artifact' && /^[a-zA-Z0-9_-]{22}$/.test(row.artifact.artifactId) ? [{ id: row.artifact.artifactId, title: row.title }] : []
      ) ?? []
  );
  protected readonly attachments = computed(() => {
    if (!this.workspace.session()?.features?.files) return [];
    return (
      this.page()?.items.flatMap<MarketingOsPrivateFile>((row) => {
        if (row.kind !== 'file' || !isUuid(row.file.attachmentId)) return [];
        return [
          {
            id: row.file.attachmentId,
            name: row.file.name,
            source: row.file.producer === 'bot' ? 'generated' : 'upload',
            contentType: row.file.mimeType,
            sizeBytes: row.file.sizeBytes,
            createdAt: row.createdAt,
          },
        ];
      }) ?? []
    );
  });

  public constructor() {
    const context = computed(() => ({
      generation: this.workspace.generation(),
      thread: this.thread(),
      enabled: this.workspace.session()?.features?.documents,
    }));
    const settled = toObservable(this.running).pipe(
      pairwise(),
      filter(([before, now]) => before && !now)
    );
    merge(toObservable(context), settled)
      .pipe(
        switchMap(() => {
          this.page.set(null);
          this.failed.set(false);
          this.loading.set(false);
          const { thread, enabled } = context();
          if (!enabled || !thread || thread === '.' || thread === '..') return EMPTY;
          const path = `/conversations/${encodeURIComponent(thread)}/files`;
          return this.nextPage.pipe(
            startWith(undefined),
            exhaustMap(() => {
              const cursor = this.page()?.nextCursor;
              this.failed.set(false);
              this.loading.set(true);
              return this.workspace.get<MarketingOsConversationFiles>(path, cursor ? { cursor } : {}).pipe(
                catchError((error: unknown) => {
                  const { status } = this.workspace.failure(error, '');
                  if ([401, 403, 404].includes(status)) this.page.set(null);
                  this.loading.set(false);
                  this.failed.set(true);
                  return EMPTY;
                })
              );
            })
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe(({ items, nextCursor }) => {
        this.page.update((previous) => ({ items: [...(previous?.items ?? []), ...items], nextCursor }));
        this.loading.set(false);
      });
  }

  protected load(): void {
    this.nextPage.next();
  }
}
