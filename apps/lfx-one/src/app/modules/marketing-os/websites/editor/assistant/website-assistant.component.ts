// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, DestroyRef, ElementRef, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { WEBSITE_EDITOR_ERRORS } from '@lfx-one/shared/constants/marketing-os-websites-editor.constants';
import type { SiteBatchPageRecommendation } from '@lfx-one/shared/interfaces/marketing-os-websites-audit.interface';
import type { WebsiteCommand, WebsiteInline, WebsitePart, WebsiteValue } from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { MarketingOsService } from '@services/marketing-os.service';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { finalize } from 'rxjs';

import { WebsiteEditorService } from '../website-editor.service';
import { fieldsOf, pageParts, replaceField, wording } from '../website-parts';
import { auditFix } from './audit-fix';

interface BotChatProposal {
  partId: string;
  field: string;
  label: string;
  currentValue: string;
  suggestedValue: string;
  selected: boolean;
}

interface DraftSnapshotRef {
  itemId: number;
  source: string;
  revision: number;
}

interface BotChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  targetLabels?: string[];
  proposals?: BotChatProposal[];
  applied?: boolean;
  snapshot?: DraftSnapshotRef;
}

function hasProtectedInline(nodes: readonly WebsiteInline[]): boolean {
  for (const node of nodes) {
    if (node.type === 'link' || (node.type === 'kept' && node.fixed)) return true;
    if ('children' in node && hasProtectedInline(node.children)) return true;
  }
  return false;
}

/** Minimalistic Website Bot panel with selected-element chips above the input, Tab-complete ghost prompt, and clean proposal cards. */
@Component({
  selector: 'lfx-website-assistant',
  imports: [UiBadgeComponent, UiButtonComponent, UiCheckboxComponent, UiInputComponent, UiSpinnerComponent, UiTextareaComponent],
  templateUrl: './website-assistant.component.html',
  styleUrl: './website-assistant.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WebsiteAssistantComponent {
  private readonly editor = inject(WebsiteEditorService);
  private readonly mos = inject(MarketingOsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly composerInput = viewChild<ElementRef<HTMLTextAreaElement>>('composerInput');
  private readonly transcriptBox = viewChild<ElementRef<HTMLElement>>('transcriptBox');
  private readonly draftItemId = computed(() => this.editor.page()?.draft.item.id ?? 0);

  public readonly selected = input.required<string[]>();
  public readonly blocked = input.required<boolean>();
  public readonly appliedBatch = output<string[]>();
  public readonly removeSelected = output<string>();
  public readonly collapseRequested = output<void>();

  protected readonly fix = computed(() => {
    const q = this.query();
    if (!this.editor.publicId() || q.get('fromSite') !== this.editor.publicId() || !q.get('check') || !q.has('finding')) return null;
    return auditFix(q.get('item'));
  });

  protected readonly selectedChips = computed(() => {
    const page = this.editor.page();
    if (!page) return [];
    const partsById = new Map(pageParts(page.view).map((p) => [p.id, p]));
    return this.selected().flatMap((id) => {
      const part = partsById.get(id);
      if (!part) return [];
      const saved = page.draft.changes.find((c) => c.partId === id);
      const snippet = wording(saved?.after ?? part.value)
        .replace(/\s+/g, ' ')
        .trim();
      return [{ id, label: part.label, snippet: snippet.slice(0, 32) + (snippet.length > 32 ? '…' : '') }];
    });
  });

  /** Context-aware ghost suggestion accepted via Tab directly inside the chat input box. */
  protected readonly tabSuggestion = computed(() => {
    const fix = this.fix();
    if (fix?.instruction) return fix.instruction;
    const siteName = this.editor.page()?.site.name || 'this site';
    const chips = this.selectedChips();
    if (chips.length === 1) return `Make ${chips[0].label} more concise and compelling for ${siteName}`;
    if (chips.length > 1)
      return `Tighten ${chips
        .map((c) => c.label)
        .slice(0, 2)
        .join(' & ')} for clarity and stronger CTA`;
    return 'Optimize this page’s title, headings, and meta description for SEO & AEO';
  });

  protected readonly prompt = linkedSignal({
    source: this.fix,
    computation: (fix) => fix?.instruction ?? '',
  });
  protected readonly tabHintDismissed = linkedSignal({
    source: this.tabSuggestion,
    computation: () => false,
  });
  protected readonly showTabHint = computed(() => !this.prompt().trim() && !this.tabHintDismissed());
  protected readonly turns = linkedSignal({
    source: this.draftItemId,
    computation: (): BotChatTurn[] => [],
  });
  protected readonly chatBusy = signal(false);
  protected readonly chatError = signal('');

  protected readonly batchBusy = signal(false);
  protected readonly batchError = signal('');
  protected readonly batchItems = signal<(SiteBatchPageRecommendation & { selected: boolean })[]>([]);
  protected readonly selectedBatchCount = computed(() => this.batchItems().filter((i) => i.selected && i.suggestedValue.trim()).length);
  private batchSnapshot: DraftSnapshotRef | null = null;

  public focusComposer(prefill?: string): boolean {
    let acceptedPrefill = true;
    if (prefill) {
      if (!this.prompt().trim()) {
        this.prompt.set(`Refine this draft wording: "${prefill}"`);
      } else {
        acceptedPrefill = false;
      }
    }
    queueMicrotask(() => {
      const el = this.composerInput()?.nativeElement;
      if (el) {
        el.focus();
        const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
      }
    });
    return acceptedPrefill;
  }

  /** Exposed so the Page Tools menu can trigger SEO/AEO batch suggestions cleanly inside the Bot panel. */
  public triggerSuggestAll(): void {
    this.suggestAll();
  }

  protected onComposerKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape' && this.showTabHint()) {
      event.preventDefault();
      this.tabHintDismissed.set(true);
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && this.showTabHint()) {
      event.preventDefault();
      this.prompt.set(this.tabSuggestion());
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendChat();
    }
  }

  protected acceptTabSuggestion(): void {
    if (!this.prompt().trim()) {
      this.prompt.set(this.tabSuggestion());
      this.focusComposer();
    }
  }

  protected sendChat(): void {
    const page = this.editor.page();
    const site = this.route.snapshot.paramMap.get('siteId');
    const message = this.prompt().trim();
    if (!page || !site || !message || this.chatBusy() || this.batchBusy() || this.blocked() || !this.editor.writable()) return;

    const targetLabels = this.selectedChips().map((c) => c.label);
    const historyPayload = this.turns()
      .slice(-6)
      .map((t) => ({ role: t.role, content: t.text }));

    const userTurn: BotChatTurn = {
      id: 'u-' + Date.now(),
      role: 'user',
      text: message,
      targetLabels,
    };

    this.turns.update((list) => [...list, userTurn]);
    this.prompt.set('');
    this.chatError.set('');
    this.chatBusy.set(true);
    this.scrollTranscript();

    const sentItemId = page.draft.item.id;
    const sentSource = page.draft.source;
    const sentRevision = page.draft.revision;

    this.mos
      .post<{ reply: string; proposals: Omit<BotChatProposal, 'selected'>[] }>('/site-drafts/sites/' + encodeURIComponent(site) + '/assist-chat', {
        item: page.draft.item,
        source: sentSource,
        revision: sentRevision,
        partIds: this.selected(),
        message,
        history: historyPayload,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.chatBusy.set(false))
      )
      .subscribe({
        next: (reply) => {
          const current = this.editor.page();
          if (!current || current.draft.item.id !== sentItemId || current.draft.source !== sentSource || current.draft.revision !== sentRevision) return;
          const proposals: BotChatProposal[] = (reply.proposals ?? []).map((p) => ({ ...p, selected: true }));
          this.turns.update((list) => [
            ...list,
            {
              id: 'a-' + Date.now(),
              role: 'assistant',
              text: reply.reply || (proposals.length ? 'Here are my suggested edits.' : 'Select an element on the page and tell me what to adjust.'),
              proposals,
              applied: false,
              snapshot: { itemId: sentItemId, source: sentSource, revision: sentRevision },
            },
          ]);
          this.scrollTranscript();
        },
        error: (err: unknown) => {
          const failure = this.mos.failure(err, 'Website Bot is unavailable right now. Try again shortly.');
          this.chatError.set(WEBSITE_EDITOR_ERRORS[failure.code] ?? failure.message);
        },
      });
  }

  protected toggleTurnProposal(turnId: string, partId: string): void {
    this.turns.update((list) =>
      list.map((t) =>
        t.id === turnId && t.proposals ? { ...t, proposals: t.proposals.map((p) => (p.partId === partId ? { ...p, selected: !p.selected } : p)) } : t
      )
    );
  }

  protected updateTurnProposal(turnId: string, partId: string, suggestedValue: string): void {
    this.turns.update((list) =>
      list.map((t) => (t.id === turnId && t.proposals ? { ...t, proposals: t.proposals.map((p) => (p.partId === partId ? { ...p, suggestedValue } : p)) } : t))
    );
  }

  protected selectedCountForTurn(turn: BotChatTurn): number {
    return (turn.proposals ?? []).filter((p) => p.selected && p.suggestedValue.trim()).length;
  }

  protected applyTurnProposals(turn: BotChatTurn): void {
    const page = this.editor.page();
    if (!page || !turn.proposals?.length || this.blocked() || this.chatBusy() || this.batchBusy() || !this.editor.writable()) return;
    if (
      !turn.snapshot ||
      page.draft.item.id !== turn.snapshot.itemId ||
      page.draft.source !== turn.snapshot.source ||
      page.draft.revision !== turn.snapshot.revision
    ) {
      this.chatError.set('The draft changed since these suggestions were created. Ask Website Bot again for updated wording.');
      return;
    }
    const chosen = turn.proposals.filter((p) => p.selected && p.suggestedValue.trim());
    if (!chosen.length) return;

    const parts = pageParts(page.view);
    const commands: WebsiteCommand[] = [];
    const appliedIds: string[] = [];
    for (const rec of chosen) {
      const part = parts.find((p) => p.id === rec.partId);
      if (!part?.editable) continue;
      const saved = page.draft.changes.find((c) => c.partId === part.id);
      if (saved && (saved.reviewId || saved.state !== 'ready')) continue;
      const currentValue = saved?.after ?? part.value;
      commands.push({
        type: 'edit',
        item: page.draft.item,
        source: turn.snapshot.source,
        partId: part.id,
        seen: saved?.revision ?? 0,
        value: this.replacePrimaryText(part, currentValue, rec.suggestedValue.trim()),
      });
      appliedIds.push(part.id);
    }
    if (!commands.length) return;

    this.editor.saveMany(commands, () => {
      this.turns.update((list) => list.map((t) => (t.id === turn.id ? { ...t, applied: true } : t)));
      this.appliedBatch.emit(appliedIds);
    });
  }

  protected suggestAll(): void {
    const page = this.editor.page();
    const site = this.route.snapshot.paramMap.get('siteId');
    if (!page || !site || this.batchBusy() || this.chatBusy() || this.blocked() || !this.editor.writable()) return;
    const sentItemId = page.draft.item.id;
    const sentSource = page.draft.source;
    const sentRevision = page.draft.revision;
    this.batchBusy.set(true);
    this.batchError.set('');
    this.mos
      .post<{ recommendations: SiteBatchPageRecommendation[] }>('/site-drafts/sites/' + encodeURIComponent(site) + '/assist-batch', {
        item: page.draft.item,
        source: sentSource,
        revision: sentRevision,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.batchBusy.set(false))
      )
      .subscribe({
        next: (reply) => {
          const current = this.editor.page();
          if (!current || current.draft.item.id !== sentItemId || current.draft.source !== sentSource || current.draft.revision !== sentRevision) return;
          const items = (reply.recommendations ?? []).map((rec) => ({ ...rec, selected: true }));
          this.batchSnapshot = { itemId: sentItemId, source: sentSource, revision: sentRevision };
          this.batchItems.set(items);
          if (!items.length) {
            this.batchError.set('All editable SEO & AEO fields already look strong on this page.');
          }
          this.scrollTranscript();
        },
        error: (err: unknown) => {
          const failure = this.mos.failure(err, 'Couldn’t generate page recommendations right now.');
          this.batchError.set(WEBSITE_EDITOR_ERRORS[failure.code] ?? failure.message);
        },
      });
  }

  protected toggleBatchItem(partId: string): void {
    this.batchItems.update((rows) => rows.map((row) => (row.partId === partId ? { ...row, selected: !row.selected } : row)));
  }

  protected updateBatchValue(partId: string, nextValue: string): void {
    this.batchItems.update((rows) => rows.map((row) => (row.partId === partId ? { ...row, suggestedValue: nextValue } : row)));
  }

  protected applyAllBatch(): void {
    const page = this.editor.page();
    if (!page || this.blocked() || this.chatBusy() || this.batchBusy() || !this.editor.writable()) return;
    if (
      !this.batchSnapshot ||
      page.draft.item.id !== this.batchSnapshot.itemId ||
      page.draft.source !== this.batchSnapshot.source ||
      page.draft.revision !== this.batchSnapshot.revision
    ) {
      this.batchError.set('The draft changed since these recommendations were generated. Run SEO/AEO recommendations again.');
      return;
    }
    const chosen = this.batchItems().filter((i) => i.selected && i.suggestedValue.trim());
    if (!chosen.length) return;
    const parts = pageParts(page.view);
    const commands: WebsiteCommand[] = [];
    const appliedIds: string[] = [];
    for (const rec of chosen) {
      const part = parts.find((p) => p.id === rec.partId);
      if (!part?.editable) continue;
      const saved = page.draft.changes.find((c) => c.partId === part.id);
      if (saved && (saved.reviewId || saved.state !== 'ready')) continue;
      const currentValue = saved?.after ?? part.value;
      commands.push({
        type: 'edit',
        item: page.draft.item,
        source: this.batchSnapshot.source,
        partId: part.id,
        seen: saved?.revision ?? 0,
        value: this.replacePrimaryText(part, currentValue, rec.suggestedValue.trim()),
      });
      appliedIds.push(part.id);
    }
    if (!commands.length) return;
    this.editor.saveMany(commands, () => {
      this.batchItems.set([]);
      this.batchSnapshot = null;
      this.appliedBatch.emit(appliedIds);
    });
  }

  private replacePrimaryText(part: WebsitePart, currentValue: WebsiteValue, nextText: string): WebsiteValue {
    const editable = fieldsOf(part, currentValue).filter((f) => f.key !== 'href' && !f.key.endsWith('@'));
    if (editable.length === 1) return replaceField(currentValue, editable[0].key, nextText);
    if (currentValue.type === 'rich' && !hasProtectedInline(currentValue.text)) {
      return { type: 'rich', text: [{ type: 'text', text: nextText }] };
    }
    return editable[0] ? replaceField(currentValue, editable[0].key, nextText) : currentValue;
  }

  private scrollTranscript(): void {
    queueMicrotask(() => {
      const el = this.transcriptBox()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}
