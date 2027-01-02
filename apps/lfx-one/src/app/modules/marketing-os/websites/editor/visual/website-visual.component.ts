// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  PLATFORM_ID,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import type { WebsiteInline, WebsiteOpen, WebsitePart, WebsiteProposal, WebsiteValue } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { MarketingOsService } from '@services/marketing-os.service';
import { Subscription } from 'rxjs';

import { fieldsOf, pageParts, replaceField, wording } from '../website-parts';

interface VisualFrame {
  requestKey: string;
  live: { jpeg: string; cropped: boolean } | null;
  draft: { jpeg: string; cropped: boolean } | null;
  missing: number;
  omitted: boolean;
  reordered: boolean;
  sections: number;
  images: number;
  boxes: { id: string; x: number; y: number; w: number; h: number }[];
}

function hasProtectedInline(nodes: readonly WebsiteInline[]): boolean {
  for (const node of nodes) {
    if (node.type === 'link' || (node.type === 'kept' && node.fixed)) return true;
    if ('children' in node && hasProtectedInline(node.children)) return true;
  }
  return false;
}

/** MOS-52 live/draft visual preview with auto-render, interactive slider, in-context text editing, and Bot element selection. */
@Component({
  selector: 'lfx-website-visual',
  imports: [UiButtonComponent, UiNoteComponent, UiSpinnerComponent],
  templateUrl: './website-visual.component.html',
  styleUrl: './website-visual.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:pointermove)': 'onPointerMove($event)',
    '(window:pointerup)': 'onPointerUp()',
    '(window:pointercancel)': 'onPointerUp()',
  },
})
export class WebsiteVisualComponent {
  public readonly page = input.required<WebsiteOpen>();
  public readonly proposals = input.required<ReadonlyMap<string, WebsiteProposal>>();
  public readonly phone = input.required<boolean>();
  public readonly view = input.required<string>();
  public readonly canEdit = input(false);
  public readonly mode = input('Side by side');
  public readonly split = input(50);
  public readonly selectedIds = input<string[]>([]);

  public readonly selectPart = output<WebsitePart>();
  public readonly inlineSave = output<{ part: WebsitePart; value: WebsiteValue; source: string; seen: number; onSaved: () => void }>();
  public readonly askBot = output<{ part: WebsitePart; draftText?: string; onAccepted: () => void }>();
  public readonly inlineDirtyChange = output<boolean>();
  public readonly splitChange = output<number>();

  private readonly mos = inject(MarketingOsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly generation = this.mos.generation();
  private readonly sliderStage = viewChild<ElementRef<HTMLElement>>('sliderStage');
  private readonly inlineTextarea = viewChild<ElementRef<HTMLTextAreaElement>>('inlineTextarea');

  private pending?: Subscription;
  private lastRequestKey = '';
  private lastAttemptedKey = '';
  private lastPageKey = '';
  private draggingSlider = false;
  private readonly frameCache = new Map<string, VisualFrame>();

  private readonly snapshot = signal<VisualFrame | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly userHidden = signal(false);
  protected readonly interactionMode = signal<'edit' | 'select'>('select');
  protected readonly editingBox = signal<{
    box: { id: string; x: number; y: number; w: number; h: number };
    part: WebsitePart;
    currentValue: WebsiteValue;
    text: string;
    originalText: string;
    source: string;
    seen: number;
  } | null>(null);

  protected readonly slider = computed(() => this.view() === 'Compare' && this.mode() === 'Slider');
  protected readonly available = computed(() => this.page().view.item.status === 'publish' && !!this.page().view.item.path);
  protected readonly shouldShow = computed(() => this.available() && !this.userHidden() && !(this.view() === 'Compare' && this.mode() === 'Per change'));

  private readonly body = computed(() => {
    const { item, source, changes } = this.page().draft;
    const parts = new Map<string, WebsiteValue>();
    if (this.view() !== 'Live') {
      for (const change of changes) if (change.state === 'ready') parts.set(change.partId, change.after);
      for (const [id, proposal] of this.proposals()) {
        const saved = changes.find((change) => change.partId === id);
        if (proposal.source === source && proposal.seen === (saved?.revision ?? 0) && (!saved || saved.state === 'ready')) parts.set(id, proposal.value);
      }
    }
    return {
      item: { type: item.type, id: item.id },
      source,
      phone: this.phone(),
      view: this.view(),
      changes: Array.from(parts, ([partId, value]) => ({ partId, value })),
    };
  });

  private readonly bodyKey = computed(() => JSON.stringify(this.body()));

  protected readonly result = computed(() => {
    const frame = this.snapshot();
    if (!frame || this.mos.generation() !== this.generation) return null;
    return frame;
  });

  protected readonly stalePreview = computed(() => {
    const frame = this.snapshot();
    return !!frame && frame.requestKey !== this.bodyKey();
  });

  protected readonly matches = computed(() => {
    const page = this.page();
    const frame = this.result();
    if (!frame || this.stalePreview() || !this.canEdit() || this.view() !== 'Draft') return [];
    const parts = new Map(pageParts(page.view).map((part) => [part.id, part]));
    return frame.boxes.flatMap((box) => {
      const part = parts.get(box.id);
      const saved = page.draft.changes.find((change) => change.partId === box.id);
      return part?.editable && (!saved || (saved.state === 'ready' && !saved.reviewId))
        ? [
            {
              box,
              part,
              selected: this.selectedIds().includes(part.id),
              changed: !!saved,
            },
          ]
        : [];
    });
  });

  public constructor() {
    this.destroy.onDestroy(() => this.pending?.unsubscribe());
    if (!this.browser) return;

    // Clear inline draft state on actual permission loss or page switch (preserve across transient busy states & Draft<->Compare)
    effect(() => {
      const p = this.page();
      const pageKey = `${p.draft.item.type}:${p.draft.item.id}`;
      const pageChanged = this.lastPageKey !== '' && this.lastPageKey !== pageKey;
      this.lastPageKey = pageKey;
      const readOnly = !p.canEdit || !!p.view.readOnly;
      const active = this.editingBox();
      if ((readOnly || pageChanged) && active) {
        this.editingBox.set(null);
      }
      if (pageChanged) {
        this.frameCache.clear();
        this.lastAttemptedKey = '';
      }
    });

    // Emit inline dirty state so parent route/unload guards protect unsaved in-context text
    effect(() => {
      const active = this.editingBox();
      this.inlineDirtyChange.emit(!!active && active.text !== active.originalText);
    });

    // Auto-render visual preview on page load and whenever view/phone/draft changes (toggling Side-by-side vs Slider reuses the same live+draft frames)
    effect(() => {
      const active = this.shouldShow();
      const key = this.bodyKey();
      const dirty = !!this.editingBox() && this.editingBox()!.text !== this.editingBox()!.originalText;
      if (!active) {
        if (!dirty) this.editingBox.set(null);
        return;
      }
      if (this.view() !== 'Draft' && !dirty) this.editingBox.set(null);
      // Do not restart auto-render for a key that has already been attempted (including exhausted retries) until the body changes or the user manually refreshes.
      if (key === this.lastAttemptedKey) return;
      queueMicrotask(() => this.render(false));
    });
  }

  protected hide(): void {
    const active = this.editingBox();
    if (active && active.text !== active.originalText) {
      this.inlineTextarea()?.nativeElement.focus();
      return;
    }
    this.pending?.unsubscribe();
    this.busy.set(false);
    this.error.set('');
    this.editingBox.set(null);
    this.userHidden.set(true);
  }

  protected showAndRender(): void {
    this.userHidden.set(false);
    this.render(true);
  }

  protected render(force = true, attempt = 0): void {
    const site = this.route.snapshot.paramMap.get('siteId');
    if (!site || !this.available() || this.generation !== this.mos.generation()) return;
    const request = this.body();
    const key = this.bodyKey();
    if (!force) {
      const cached = this.frameCache.get(key);
      if (cached) {
        this.pending?.unsubscribe();
        this.lastRequestKey = key;
        this.lastAttemptedKey = key;
        this.error.set('');
        this.busy.set(false);
        this.snapshot.set(cached);
        return;
      }
      if (key === this.lastAttemptedKey && (this.busy() || this.snapshot()?.requestKey === key)) return;
    } else {
      this.frameCache.delete(key);
    }
    this.pending?.unsubscribe();
    this.lastRequestKey = key;
    this.lastAttemptedKey = key;
    this.userHidden.set(false);
    this.error.set('');
    this.busy.set(true);
    this.pending = this.mos
      .post<Omit<VisualFrame, 'requestKey'>>('/site-drafts/sites/' + encodeURIComponent(site) + '/visual', request)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (frame) => {
          this.busy.set(false);
          if (key !== this.bodyKey() || this.generation !== this.mos.generation()) return;
          const full: VisualFrame = { ...frame, requestKey: key };
          if (this.frameCache.size >= 16) {
            const oldest = this.frameCache.keys().next().value;
            if (oldest) this.frameCache.delete(oldest);
          }
          this.frameCache.set(key, full);
          this.snapshot.set(full);
        },
        error: (err) => {
          if (key !== this.bodyKey()) {
            this.busy.set(false);
            return;
          }
          // Retry transient 503 (SITE_BUSY / SITE_UNREACHABLE) cleanly before falling back to text-only mode
          if (err?.status === 503 && (err?.error?.code === 'SITE_BUSY' || err?.error?.code === 'SITE_UNREACHABLE') && attempt < 2) {
            setTimeout(() => {
              if (key === this.bodyKey() && !this.userHidden()) this.render(true, attempt + 1);
            }, 1200);
            return;
          }
          this.busy.set(false);
          this.error.set(
            err?.status === 409
              ? 'The page has changed. Reload it to preview the current version.'
              : 'The site preview could not load. You can still compare the text and structure below.'
          );
        },
      });
  }

  protected onBoxClick(match: { box: { id: string; x: number; y: number; w: number; h: number }; part: WebsitePart }): void {
    if (!this.canEdit()) return;
    const active = this.editingBox();
    if (active && active.text !== active.originalText) {
      this.inlineTextarea()?.nativeElement.focus();
      return;
    }
    if (this.interactionMode() === 'select') {
      this.editingBox.set(null);
      this.selectPart.emit(match.part);
      return;
    }

    // In-context editing directly on the rendered page (v2 edit-overlay behavior)
    const page = this.page();
    const saved = page.draft.changes.find((c) => c.partId === match.part.id);
    const savedRevision = saved?.revision ?? 0;
    const proposed = this.proposals().get(match.part.id);
    const validProposed = proposed && proposed.source === page.draft.source && proposed.seen === savedRevision ? proposed : undefined;
    const currentValue = validProposed?.value ?? saved?.after ?? match.part.value;
    const editableFields = fieldsOf(match.part, currentValue).filter((f) => f.key !== 'href' && !f.key.endsWith('@'));

    // Non-text elements (e.g. pictures without text or layout) fall back to sidebar selection
    if (!editableFields.length) {
      this.editingBox.set(null);
      this.selectPart.emit(match.part);
      return;
    }

    const currentText = this.extractEditableText(match.part, currentValue, editableFields);
    this.editingBox.set({
      box: match.box,
      part: match.part,
      currentValue,
      text: currentText,
      originalText: currentText,
      source: page.draft.source,
      seen: saved?.revision ?? 0,
    });
    queueMicrotask(() => {
      const el = this.inlineTextarea()?.nativeElement;
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  }

  protected onInlineInput(value: string): void {
    this.editingBox.update((curr) => (curr ? { ...curr, text: value } : null));
  }

  protected onInlineKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelInlineEdit();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.commitInlineEdit();
    }
  }

  protected switchMode(mode: 'edit' | 'select'): void {
    this.interactionMode.set(mode);
    const active = this.editingBox();
    if (mode === 'select' && active && active.text === active.originalText) {
      this.editingBox.set(null);
    }
  }

  protected cancelInlineEdit(): void {
    const partId = this.editingBox()?.part.id;
    this.editingBox.set(null);
    this.restoreHotspotFocus(partId);
  }

  protected commitInlineEdit(): void {
    const active = this.editingBox();
    if (!active) return;
    const partId = active.part.id;
    const trimmed = active.text;
    if (trimmed === active.originalText) {
      this.editingBox.set(null);
      this.restoreHotspotFocus(partId);
      return;
    }
    const nextValue = this.applyEditableText(active.part, active.currentValue, trimmed);
    this.inlineSave.emit({
      part: active.part,
      value: nextValue,
      source: active.source,
      seen: active.seen,
      onSaved: () => {
        const latest = this.editingBox();
        if (latest?.part.id === partId && latest.text === trimmed) {
          this.editingBox.set(null);
          this.restoreHotspotFocus(partId);
        }
      },
    });
  }

  protected handoffToBot(): void {
    const active = this.editingBox();
    if (!active) return;
    const draftText = active.text !== active.originalText ? active.text.trim() : undefined;
    const part = active.part;
    this.askBot.emit({
      part,
      draftText,
      onAccepted: () => {
        this.editingBox.set(null);
      },
    });
  }

  protected popoverLeft(box: { x: number; w: number }): number {
    return this.phone() ? 3 : Math.max(2, Math.min(box.x, 42));
  }

  protected popoverTop(box: { y: number; h: number }): number {
    return Math.min(box.y + box.h + 1, 86);
  }

  protected startSliderDrag(event: PointerEvent): void {
    if (!this.slider()) return;
    event.preventDefault();
    this.draggingSlider = true;
    this.updateSplitFromClientX(event.clientX);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.draggingSlider) return;
    this.updateSplitFromClientX(event.clientX);
  }

  protected onPointerUp(): void {
    this.draggingSlider = false;
  }

  protected onSliderKeydown(event: KeyboardEvent): void {
    const step = event.shiftKey ? 1 : 5;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.splitChange.emit(Math.max(0, this.split() - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.splitChange.emit(Math.min(100, this.split() + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.splitChange.emit(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      this.splitChange.emit(100);
    }
  }

  private restoreHotspotFocus(partId?: string): void {
    if (!this.browser || !partId) return;
    queueMicrotask(() => {
      const btn = document.querySelector<HTMLElement>(`button[data-testid="visual-field"][data-part-id="${CSS.escape(partId)}"]`);
      btn?.focus();
    });
  }

  private updateSplitFromClientX(clientX: number): void {
    const stage = this.sliderStage()?.nativeElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.round(Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)));
    this.splitChange.emit(pct);
  }

  private extractEditableText(part: WebsitePart, value: WebsiteValue, editableFields: ReturnType<typeof fieldsOf>): string {
    if (editableFields.length === 1) return editableFields[0].value;
    if (value.type === 'rich' && !hasProtectedInline(value.text)) return wording(value);
    return editableFields[0]?.value ?? wording(value);
  }

  private applyEditableText(part: WebsitePart, currentValue: WebsiteValue, nextText: string): WebsiteValue {
    const editableFields = fieldsOf(part, currentValue).filter((f) => f.key !== 'href' && !f.key.endsWith('@'));
    if (editableFields.length === 1) return replaceField(currentValue, editableFields[0].key, nextText);
    if (currentValue.type === 'rich' && !hasProtectedInline(currentValue.text)) {
      return { type: 'rich', text: [{ type: 'text', text: nextText }] };
    }
    return editableFields[0] ? replaceField(currentValue, editableFields[0].key, nextText) : currentValue;
  }
}
