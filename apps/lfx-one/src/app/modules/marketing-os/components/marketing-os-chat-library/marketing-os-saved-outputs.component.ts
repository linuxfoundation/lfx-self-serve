// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MarketingOsConversationFiles, MarketingOsPrivateFile } from '@lfx-one/shared/interfaces/marketing-os-files.interface';
import { isUuid } from '@lfx-one/shared/utils';
import { MarketingOsService } from '@services/marketing-os.service';
import { Subscription } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { MarketingOsFileRowComponent } from '../marketing-os-files/marketing-os-file-row.component';

@Component({
  selector: 'lfx-marketing-os-saved-outputs',
  imports: [RouterLink, MarketingOsFileRowComponent, UiButtonComponent],
  templateUrl: './marketing-os-saved-outputs.component.html',
  host: { class: 'block min-w-0' },
})
export class MarketingOsSavedOutputsComponent {
  private readonly workspace = inject(MarketingOsService);
  private readonly page = signal<MarketingOsConversationFiles | null>(null);
  private request?: Subscription;

  public readonly thread = input.required<string>();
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
    effect((onCleanup) => {
      this.workspace.generation();
      const id = this.thread();
      this.page.set(null);
      this.failed.set(false);
      this.loading.set(false);
      onCleanup(() => this.request?.unsubscribe());
      if (this.workspace.session()?.features?.['documents'] && id && id !== '.' && id !== '..') untracked(() => this.load());
    });
  }

  protected load(): void {
    if (this.loading() || !this.workspace.session()?.features?.['documents']) return;
    const cursor = this.page()?.nextCursor;
    const path = `/conversations/${encodeURIComponent(this.thread())}/files`;
    this.failed.set(false);
    this.loading.set(true);
    this.request = this.workspace.get<MarketingOsConversationFiles>(path, cursor ? { cursor } : {}).subscribe({
      next: ({ items, nextCursor }) => {
        this.page.set({ items: [...(this.page()?.items ?? []), ...items], nextCursor });
        this.loading.set(false);
      },
      error: (error: unknown) => {
        const { status } = this.workspace.failure(error, '');
        if ([401, 403, 404].includes(status)) this.page.set(null);
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }
}
