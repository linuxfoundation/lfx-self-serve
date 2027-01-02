// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { WebsiteDraftItem, WebsiteReceipt } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { firstValueFrom, Observable } from 'rxjs';

import { WebsiteEditorService } from '../website-editor.service';
import { wording } from '../website-parts';

/** MOS-44. Each page sent together is decided separately. Checking a receipt never repeats a write. */
@Component({
  selector: 'lfx-website-workflow',
  imports: [UiButtonComponent, UiCheckboxComponent, UiNoteComponent, UiSelectComponent, UiOptionComponent],
  templateUrl: './website-workflow.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-3' },
})
export class WebsiteWorkflowComponent {
  public readonly siteId = input.required<string>();
  public readonly blocked = input(false);
  public readonly refreshed = output<void>();
  protected readonly editor = inject(WebsiteEditorService);
  private readonly mos = inject(MarketingOsService);
  private readonly destroy = inject(DestroyRef);
  private readonly generation = this.mos.generation();
  protected readonly pages = signal<(WebsiteDraftItem & { title: string })[] | null>(null);
  protected readonly selected = signal<number[]>([]);
  protected readonly reviewer = signal<string | null>(null);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal('');
  /** Exposed to parent editor so route leave, unload, and panel teardown cannot cancel in-flight batch/reconcile writes. */
  public readonly busyState = computed(() => !!this.busy());
  protected readonly words = wording;
  protected readonly reviewers = computed(() => this.editor.reviews()?.reviewers.filter((person) => person.id !== this.editor.page()?.you) ?? []);
  protected readonly chosen = computed(() => this.pages()?.filter((page) => this.selected().includes(page.item.id)) ?? []);
  protected readonly disabled = computed(() => !!this.busy() || !!this.editor.busy() || this.blocked());
  protected readonly pending = computed(() => {
    const receipt = this.editor.publication();
    if (receipt && !['published', 'restored'].includes(receipt.state)) return receipt.reviewId;
    return this.editor.history()?.find((entry) => !['published', 'restored'].includes(entry.state))?.publicationId;
  });

  protected choose(id: number, checked: boolean): void {
    const ids = this.selected().filter((entry) => entry !== id);
    if (checked && ids.length < 10) ids.push(id);
    this.selected.set(ids);
  }

  protected close(): void {
    this.selected.set([]);
    this.reviewer.set(null);
    this.pages.set(null);
  }

  protected async load(): Promise<void> {
    if (this.disabled() || !this.editor.canSend()) return;
    this.close();
    const draft = await this.run(
      this.mos.get<{ siteId: string; you: string; blockedPageIds?: number[]; items: (WebsiteDraftItem & { title: string })[] }>(this.base()),
      'Loading saved changes…',
      'Couldn’t load your draft. Try again.'
    );
    if (!draft || draft.siteId !== this.siteId() || draft.you !== this.editor.page()?.you) return;
    this.pages.set(
      draft.items.filter(
        (page) =>
          page.item.type === 'page' &&
          !draft.blockedPageIds?.includes(page.item.id) &&
          !!page.changes.length &&
          page.changes.length <= 200 &&
          page.changes.every((change) => change.state === 'ready' && !change.reviewId)
      )
    );
  }

  protected async send(): Promise<void> {
    const reviewerId = this.reviewer();
    if (
      this.disabled() ||
      !this.editor.canSend() ||
      !this.reviewers().some((person) => person.id === reviewerId) ||
      this.chosen().length < 2 ||
      this.chosen().length > 10
    )
      return;
    const pages = this.chosen().map(({ item, revision, changes }) => ({
      item,
      seen: revision,
      chosen: changes.map((change) => ({ id: change.id, revision: change.revision })),
    }));
    const response = await this.run(
      this.mos.post<{ reviews: { item: { id: number } }[] }>(this.base() + '/reviews/batch', { reviewerId, confirm: true, pages }),
      'Sending for review…',
      'Couldn’t confirm the review requests. Reload and check submitted versions before sending again.'
    );
    this.close();
    if (!response || response.reviews.length !== pages.length) return;
    this.message.set('Sent ' + pages.length + ' pages for review. Each page needs a separate decision.');
    this.refreshed.emit();
  }

  protected async check(): Promise<void> {
    const id = this.pending();
    if (!id || this.disabled()) return;
    const result = await this.run(
      this.mos.post<{ publication: WebsiteReceipt; match: string }>(this.base() + '/publications/' + encodeURIComponent(id) + '/reconcile', { confirm: true }),
      'Checking the saved WordPress page…',
      'Couldn’t verify this save. Check again later. No change was sent.'
    );
    if (!result || result.publication.item.id !== this.editor.page()?.draft.item.id) return;
    if (['published', 'restored'].includes(result.publication.state)) {
      this.message.set(result.publication.state === 'published' ? 'WordPress confirmed the published changes.' : 'WordPress confirmed the previous version.');
      this.refreshed.emit();
      return;
    }
    let status = 'The WordPress page differs from both versions.';
    if (result.match === 'original') status = 'WordPress shows the original text.';
    if (result.match === 'submitted') status = 'WordPress shows the submitted text.';
    this.error.set(status + ' The receipt is still unconfirmed. Contact a site administrator before making another change.');
  }

  private base(): string {
    return '/site-drafts/sites/' + encodeURIComponent(this.siteId());
  }

  private async run<T>(request: Observable<T>, label: string, fallback: string): Promise<T | undefined> {
    const site = this.siteId();
    const item = this.editor.page()?.draft.item.id;
    const current = () =>
      !this.destroy.destroyed && this.mos.generation() === this.generation && site === this.siteId() && item === this.editor.page()?.draft.item.id;
    if (!current() || this.mos.status() !== 'ready') return;
    this.busy.set(label);
    this.message.set('');
    this.error.set('');
    try {
      const response = await firstValueFrom(request.pipe(takeUntilDestroyed(this.destroy)));
      return current() ? response : undefined;
    } catch {
      if (current()) this.error.set(fallback);
      return undefined;
    } finally {
      this.busy.set('');
    }
  }
}
