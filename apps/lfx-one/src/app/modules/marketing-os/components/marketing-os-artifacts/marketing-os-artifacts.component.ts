// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, PLATFORM_ID, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MarkdownRendererComponent } from '@components/markdown-renderer/markdown-renderer.component';
import { MarketingOsArtifact, MarketingOsSlide } from '@lfx-one/shared/interfaces';
import { MarketingOsArtifactsService } from '@services/marketing-os-artifacts.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { firstValueFrom, Subscription } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiModalComponent } from '../../../../shared/uikit/modal/modal.component';
import { UiModalService } from '../../../../shared/uikit/modal/modal.service';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';
import { MarketingOsArtifactListComponent } from './marketing-os-artifact-list.component';

@Component({
  selector: 'lfx-marketing-os-artifacts',
  imports: [
    MarketingOsArtifactListComponent,
    MarkdownRendererComponent,
    UiButtonComponent,
    UiInputComponent,
    UiModalComponent,
    UiNoteComponent,
    UiTextareaComponent,
  ],
  templateUrl: './marketing-os-artifacts.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class MarketingOsArtifactsComponent {
  private readonly service = inject(MarketingOsArtifactsService);
  private readonly workspace = inject(MarketingOsService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly modal = inject(UiModalService);
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private readonly original = signal<MarketingOsArtifact | null>(null);
  private readonly target = signal<{ kind: MarketingOsArtifact['kind']; id: string } | null>(null);
  private pending?: Subscription;
  private attempt?: { draft: MarketingOsArtifact; key: string };

  protected dialog?: DialogRef<boolean>;
  protected readonly active = signal(true);
  protected readonly listing = computed(() => !this.target());
  protected readonly canList = computed(() => this.service.documents() || this.service.listPresentations());
  protected readonly draft = signal<MarketingOsArtifact | null>(null);
  protected readonly index = signal(0);
  protected readonly editing = signal(false);
  protected readonly preview = signal(false);
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly stale = signal(false);
  protected readonly problem = signal('');
  protected readonly slide = computed(() => {
    const draft = this.draft();
    return draft?.kind === 'deck' ? draft.outline.slides[this.index()] : undefined;
  });
  protected readonly dirty = computed(() => {
    const draft = this.draft();
    const base = this.original();
    if (!draft || !base || draft === base) return false;
    if (draft.kind === 'document' && base.kind === 'document') return draft.markdown !== base.markdown;
    return JSON.stringify(draft) !== JSON.stringify(base);
  });

  public constructor() {
    // The detail routes run canDeactivate on parameter changes, even when Angular reuses this instance.
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        const deck = params.get('deckId');
        const id = deck ?? params.get('artifactId');
        this.target.set(id === null ? null : { kind: deck === null ? 'document' : 'deck', id });
        this.load();
      });
    this.workspace.ended$.pipe(takeUntilDestroyed()).subscribe(() => {
      this.active.set(false);
      this.clear();
    });
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  public canLeave(): boolean | Promise<boolean> {
    if (!this.active() || this.workspace.status() !== 'ready') return true;
    if (this.saving() || this.dialog) return false;
    if (!this.dirty()) return true;
    return this.confirmDiscard();
  }

  protected beforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) event.preventDefault();
  }

  protected load(): void {
    this.clear();
    const target = this.target();
    if (!target || !this.active()) return;
    this.pending = this.service.open(target.kind, target.id).subscribe({
      next: (item) => this.show(item),
      error: () => this.problem.set('Couldn’t open this item. Check your access or try again.'),
    });
  }

  protected edit(): void {
    this.saved.set(false);
    this.editing.set(true);
  }

  protected changeText(markdown: string): void {
    const item = this.draft();
    if (item?.kind === 'document' && !this.saving()) this.draft.set({ ...item, markdown });
  }

  protected changeSlide(change: Partial<MarketingOsSlide>): void {
    const item = this.draft();
    if (item?.kind !== 'deck' || this.saving()) return;
    const slides = item.outline.slides.map((slide, i) => (i === this.index() ? { ...slide, ...change } : slide));
    this.draft.set({ ...item, outline: { ...item.outline, slides } });
  }

  protected changePoint(index: number, value: string): void {
    const points = this.slide()?.points.slice();
    if (!points) return;
    points[index] = value;
    this.changeSlide({ points });
  }

  protected changeCell(column: number, value: string, row?: number): void {
    const table = this.slide()?.table;
    if (!table) return;
    const columns = table.columns.slice();
    const rows = table.rows.map((cells) => cells.slice());
    if (row === undefined) columns[column] = value;
    else rows[row][column] = value;
    this.changeSlide({ table: { columns, rows } });
  }

  protected async cancel(): Promise<void> {
    const base = this.original();
    if (!base || !(await this.canLeave()) || this.original() !== base) return;
    if (this.stale()) this.load();
    else this.show(base);
  }

  protected save(): void {
    const item = this.draft();
    if (!this.browser || !item?.canEdit || !this.editing() || !this.dirty() || this.stale() || this.saving()) return;
    if (item.kind === 'deck') {
      const invalid = item.outline.slides.findIndex(({ heading, points, takeaway, quote, table }) => {
        const fields = [heading, ...points, ...(table?.columns ?? [])];
        if (takeaway !== undefined) fields.push(takeaway);
        if (quote) fields.push(quote.text, quote.by);
        return fields.some((field) => !field.trim()) || table?.rows.some((row) => !row.some((cell) => cell.trim()));
      });
      if (invalid >= 0) {
        this.index.set(invalid);
        this.preview.set(false);
        this.problem.set('Complete the required fields and any empty table rows on slide ' + (invalid + 1) + '.');
        return;
      }
    }
    // Keep the key for an unchanged retry when the server may have committed the first request.
    if (this.attempt?.draft !== item) this.attempt = { draft: item, key: crypto.randomUUID() };
    this.problem.set('');
    this.saving.set(true);
    this.pending = this.service.save(item, this.attempt.key).subscribe({
      next: (result) => {
        this.show(result);
        this.saved.set(true);
      },
      error: (error: unknown) => this.saveFailed(error),
    });
  }

  private saveFailed(error: unknown): void {
    this.saving.set(false);
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    const code = error instanceof HttpErrorResponse ? error.error?.code : undefined;
    if (status === 401 || status === 403 || status === 404) {
      this.clear();
      this.problem.set('This item is no longer available. Check your access and try again.');
    } else if (code === 'TOO_MANY_REVISIONS' || code === 'ARTIFACT_VERSION_LIMIT') {
      this.stale.set(true);
      this.preview.set(false);
      this.problem.set('This item has reached its version limit. Copy your edits before leaving.');
    } else if (status === 412 || status === 409) {
      this.stale.set(true);
      this.preview.set(false);
      this.problem.set('The saved version may have changed. Copy your edits before opening the latest version.');
    } else if (status === 400 || status === 413) {
      this.problem.set('Check for empty fields or text that’s too long, then save again.');
    } else {
      this.problem.set('Couldn’t confirm the save. Your edits are still here. Try saving again.');
    }
  }

  private async confirmDiscard(): Promise<boolean> {
    this.dialog = this.modal.open<boolean>(this.leaveDialog());
    const answer = await firstValueFrom(this.dialog.closed, { defaultValue: false });
    this.dialog = undefined;
    return answer === true;
  }

  private show(item: MarketingOsArtifact | null): void {
    this.original.set(item);
    this.draft.set(item);
    this.attempt = undefined;
    this.editing.set(false);
    this.preview.set(false);
    this.saved.set(false);
    this.saving.set(false);
    this.problem.set('');
    this.stale.set(false);
  }

  private clear(): void {
    this.pending?.unsubscribe();
    this.dialog?.close(false);
    this.index.set(0);
    this.show(null);
  }
}
