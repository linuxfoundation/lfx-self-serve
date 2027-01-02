// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { isPlatformBrowser, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, linkedSignal, PLATFORM_ID, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  WEBSITE_EDITOR_RECEIPTS,
  WEBSITE_EDITOR_SELECTION_LIMIT,
  WEBSITE_EDITOR_STATUS,
} from '@lfx-one/shared/constants/marketing-os-websites-editor.constants';
import type {
  WebsiteChange,
  WebsiteDifference,
  WebsitePart,
  WebsiteProposal,
  WebsiteValue,
} from '@lfx-one/shared/interfaces/marketing-os-websites-editor.interface';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiNoteComponent } from '@shared/uikit/note/note.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSliderComponent } from '@shared/uikit/slider/slider.component';
import { UiSpinnerComponent } from '@shared/uikit/spinner/spinner.component';
import { UiTextareaComponent } from '@shared/uikit/textarea/textarea.component';
import { firstValueFrom } from 'rxjs';

import { WebsiteAssistantComponent } from './assistant/website-assistant.component';
import { WebsiteVisualComponent } from './visual/website-visual.component';
import { WebsiteEditorService } from './website-editor.service';
import { WebsiteMediaComponent } from './website-media.component';
import { WebsiteWorkflowComponent } from './workflow/website-workflow.component';
import { fieldsOf, pageParts, replaceField, wording } from './website-parts';

/** MOS-52 comparison and MOS-44 review. No raw site content, scripts or credentials enter a frame. */
@Component({
  selector: 'lfx-marketing-os-websites-editor',
  imports: [
    WebsiteAssistantComponent,
    WebsiteVisualComponent,
    WebsiteMediaComponent,
    WebsiteWorkflowComponent,
    RouterLink,
    NgTemplateOutlet,
    UiButtonComponent,
    UiCheckboxComponent,
    UiInputComponent,
    UiModalComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSliderComponent,
    UiSpinnerComponent,
    UiTextareaComponent,
  ],
  providers: [WebsiteEditorService],
  templateUrl: './marketing-os-websites-editor.component.html',
  styleUrl: './marketing-os-websites-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'beforeLeave($event)' },
})
export class MarketingOsWebsitesEditorComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly modal = inject(UiModalService);
  private readonly destroy = inject(DestroyRef);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly confirmation = viewChild.required<TemplateRef<unknown>>('confirmation');
  private readonly assistantPanel = viewChild<WebsiteAssistantComponent>('assistantPanel');
  private readonly workflowRef = viewChild(WebsiteWorkflowComponent);
  private dialog: DialogRef<boolean> | null = null;
  protected readonly confirming = signal(false);
  protected readonly workflowBusy = computed(() => !!this.workflowRef()?.busyState());
  protected readonly anyBusy = computed(() => !!this.editor.busy() || this.workflowBusy());
  protected readonly editor = inject(WebsiteEditorService);
  protected readonly words = wording;
  protected readonly status = WEBSITE_EDITOR_STATUS;
  protected readonly receipts = WEBSITE_EDITOR_RECEIPTS;
  protected readonly limit = WEBSITE_EDITOR_SELECTION_LIMIT;
  protected readonly views = ['Draft', 'Live', 'Compare'];
  protected readonly modes = ['Side by side', 'Slider', 'Per change'];
  protected readonly view = signal('Draft');
  protected readonly mode = signal('Side by side');
  protected readonly phone = signal(false);
  protected readonly split = signal(50);
  protected readonly botOpen = signal(true);
  protected readonly activeTool = signal<'none' | 'serp' | 'fields'>('none');
  protected readonly visualInlineDirty = signal(false);
  protected readonly reviewOpen = signal(false);
  protected readonly search = signal('');
  protected readonly selected = signal<string[]>([]);
  protected readonly proposals = signal(new Map<string, WebsiteProposal>());
  protected readonly reviewer = signal<string | null>(null);
  protected readonly note = linkedSignal({ source: this.editor.reviewId, computation: () => '' });
  protected readonly acknowledge = signal(false);
  protected readonly confirmAction = signal('');
  protected readonly confirmDetail = signal('');
  protected readonly confirmDiff = signal<WebsiteDifference[]>([]);
  protected readonly external = signal(false);
  private readonly selection = signal<Map<string, number> | null>(null);
  protected readonly root = '../'.repeat(this.route.snapshot.url.length) + 'sites';
  protected readonly finding = computed(() => {
    const q = this.query();
    const position = q.get('finding');
    return this.editor.publicId() && this.editor.publicId() === q.get('fromSite') && position && /^\d+$/.test(position) && q.get('check') && q.get('item')
      ? position
      : null;
  });
  protected readonly back = computed(() => {
    if (this.finding()) return [this.root, this.editor.publicId(), 'pages', this.finding()];
    return this.editor.publicId() ? [this.root, this.editor.publicId()] : [this.root];
  });
  protected readonly backQuery = computed(() => ({
    type: null,
    review: null,
    finding: null,
    fromSite: null,
    panel: this.finding() ? 'health' : 'pages',
    check: this.finding() ? this.query().get('check') : null,
    item: this.finding() ? this.query().get('item') : null,
  }));
  protected readonly changes = computed(() => this.editor.page()?.draft.changes ?? []);
  // A removed part can share its former ID with an entirely different part on the new page.
  protected readonly saved = computed(
    () =>
      new Map(
        this.changes()
          .filter((row) => row.state !== 'gone')
          .map((row) => [row.partId, row])
      )
  );
  protected readonly eligible = computed(() => this.changes().filter((row) => row.state === 'ready' && !row.reviewId));
  protected readonly chosen = computed(() => {
    const selected = this.selection();
    return selected ? this.eligible().filter((row) => selected.get(row.id) === row.revision) : this.eligible();
  });
  protected readonly layoutActive = computed(() => this.saved().has('layout') || this.proposals().has('layout'));
  protected readonly parts = computed(() => {
    const page = this.editor.page();
    return page ? pageParts(page.view) : [];
  });
  protected readonly liveValues = computed(() => new Map(this.parts().map((part) => [part.id, wording(part.value)])));
  protected readonly canChange = computed(() => this.editor.writable() && !this.editor.waiting() && !this.editor.unresolved() && !this.anyBusy());
  protected readonly canSubmit = computed(
    () =>
      this.editor.canSend() && !this.anyBusy() && !this.proposals().size && !this.visualInlineDirty() && this.chosen().length > 0 && this.chosen().length <= 200
  );
  protected readonly reviewerName = computed(() => this.editor.reviews()?.reviewers.find((row) => row.id === this.reviewer())?.name);
  protected readonly rows = computed(() => {
    const filter = this.search().trim().toLowerCase();
    return this.parts()
      .map((part) => {
        const change = this.saved().get(part.id);
        const proposed = this.proposals().get(part.id);
        const live = wording(part.value);
        const draft = wording(proposed?.value ?? change?.after ?? part.value);
        const selected = this.selected().includes(part.id);
        return {
          part,
          live,
          draft,
          selected,
          changed: !!change,
          proposed: !!proposed,
          editable: part.editable && this.compatible(part.id) && !change?.reviewId && (!change || change.state === 'ready'),
        };
      })
      .filter((row) => !filter || [row.part.label, row.live, row.draft].some((text) => text.toLowerCase().includes(filter)));
  });
  protected readonly edits = computed(() =>
    this.selected().flatMap((id) => {
      const part = this.parts().find((row) => row.id === id);
      const proposal = this.proposals().get(id);
      const change = this.saved().get(id);
      const current = change?.after ?? part?.value;
      if (!part && !proposal) return [];
      const stale =
        !!proposal &&
        (!part?.editable ||
          !!change?.reviewId ||
          (!!change && change.state !== 'ready') ||
          proposal.source !== this.editor.page()?.draft.source ||
          proposal.seen !== (change?.revision ?? 0));
      const value = proposal?.value ?? current;
      if (!value) return [];
      return [
        {
          id,
          label: part?.label ?? proposal?.label,
          part,
          stale,
          fields: part ? fieldsOf(part, value) : [],
          sections: id === 'layout' && value.type === 'plain' ? value.text.split('\n') : [],
          before: wording(proposal?.original ?? value),
          after: wording(value),
          dirty: !!proposal,
        },
      ];
    })
  );
  protected readonly dirty = computed(() => this.proposals().size > 0 || this.visualInlineDirty() || (this.editor.canReview() && !!this.note().trim()));
  protected readonly compareRows = computed(() => this.rows().filter((row) => row.changed || row.proposed));
  protected readonly serpPreview = computed(() => {
    const page = this.editor.page();
    if (!page) return null;
    const byId = new Map(this.rows().map((r) => [r.part.id, r.draft]));
    const title = (byId.get('search:title') || page.view.title || 'Untitled page').trim();
    const description = (byId.get('search:description') || byId.get('summary') || '').trim();
    const socialTitle = (byId.get('search:socialTitle') || title).trim();
    const socialDescription = (byId.get('search:socialDescription') || description).trim();
    return {
      url: `${page.site.address}${page.view.item.path ?? '/'}`,
      title,
      titleLen: title.length,
      description,
      descriptionLen: description.length,
      socialTitle,
      socialDescription,
    };
  });

  public constructor() {
    this.destroy.onDestroy(() => this.dialog?.close(false));
    if (!this.browser) return;
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.dialog?.close(false);
      this.selected.set([]);
      this.proposals.set(new Map());
      this.selection.set(null);
      this.search.set('');
      this.note.set('');
      this.reviewer.set(null);
      this.view.set('Draft');
      const review = this.route.snapshot.queryParamMap.get('review');
      this.reviewOpen.set(!!review);
      this.editor.open(params.get('siteId') ?? '', params.get('pageId') ?? '', review);
    });
  }

  public canLeave(): boolean | Promise<boolean> {
    if (!this.editor.page()) return true;
    if (this.anyBusy()) return false;
    return !this.dirty() || this.ask('Discard changes', 'Your unsaved wording and comments will be lost.');
  }

  protected onBatchApplied(partIds: string[]): void {
    // Open the first up to `limit` applied fields in editable mode so the user can fine-tune any field before publishing
    const editable = partIds.filter((id) => this.parts().some((p) => p.id === id && p.editable)).slice(0, this.limit);
    if (editable.length) this.selected.set(editable);
  }

  protected toggleTool(tool: 'serp' | 'fields'): void {
    this.activeTool.update((curr) => (curr === tool ? 'none' : tool));
  }

  protected triggerSeoAeo(): void {
    this.botOpen.set(true);
    queueMicrotask(() => this.assistantPanel()?.triggerSuggestAll());
  }

  protected toggleBotPanel(): void {
    const next = !this.botOpen();
    this.botOpen.set(next);
    if (next) {
      queueMicrotask(() => this.assistantPanel()?.focusComposer());
    } else if (this.browser) {
      queueMicrotask(() => {
        const btn = document.querySelector<HTMLElement>('[data-testid="editor-toggle-bot"] button');
        btn?.focus();
      });
    }
  }

  protected collapseBotPanel(): void {
    this.botOpen.set(false);
    if (this.browser) {
      queueMicrotask(() => {
        const btn = document.querySelector<HTMLElement>('[data-testid="editor-toggle-bot"] button');
        btn?.focus();
      });
    }
  }

  protected onInlineSave(event: { part: WebsitePart; value: WebsiteValue; source: string; seen: number; onSaved: () => void }): void {
    const page = this.editor.page();
    if (!page || !this.canChange() || !event.part.editable || !this.compatible(event.part.id)) return;
    const saved = this.saved().get(event.part.id);
    if (saved && (saved.reviewId || saved.state !== 'ready')) return;
    if (page.draft.source !== event.source || (saved?.revision ?? 0) !== event.seen) {
      this.editor.error.set('This part changed since you started editing it. Copy your wording, cancel this inline edit, and re-open the updated part.');
      return;
    }
    this.editor.save(
      {
        type: 'edit',
        partId: event.part.id,
        item: page.draft.item,
        seen: event.seen,
        source: event.source,
        value: event.value,
      },
      () => {
        this.discard(event.part.id);
        event.onSaved();
      }
    );
  }

  protected onAskBotFromCanvas(ev: { part: WebsitePart; draftText?: string; onAccepted: () => void }): void {
    const part = ev.part;
    if (!this.canChange() || !part.editable || !this.compatible(part.id)) return;
    const alreadySelected = this.selected().includes(part.id);
    if (!alreadySelected && this.selected().length >= this.limit) return;
    if (!alreadySelected) {
      this.selected.update((ids) => [...ids, part.id]);
    }
    this.botOpen.set(true);
    queueMicrotask(() => {
      const panel = this.assistantPanel();
      if (!panel) return;
      const accepted = panel.focusComposer(ev.draftText);
      if (accepted || !ev.draftText) ev.onAccepted();
    });
  }

  protected removeSelectedPart(partId: string): void {
    this.discard(partId);
  }

  protected beforeLeave(event: BeforeUnloadEvent): void {
    if (this.dirty() || this.anyBusy()) event.preventDefault();
  }

  protected compatible(id: string): boolean {
    if (id !== 'layout') return !this.layoutActive() && !this.selected().includes('layout');
    return (
      this.changes().every((row) => row.partId === 'layout') &&
      this.selected().every((key) => key === 'layout') &&
      [...this.proposals().keys()].every((key) => key === 'layout')
    );
  }

  protected togglePart(part: WebsitePart): void {
    if (!this.canChange() || !part.editable || !this.compatible(part.id)) return;
    if (this.selected().includes(part.id)) {
      if (!this.proposals().has(part.id)) this.selected.update((ids) => ids.filter((id) => id !== part.id));
    } else if (this.selected().length < this.limit) this.selected.update((ids) => [...ids, part.id]);
  }

  protected changeField(part: WebsitePart, key: string, text: string): void {
    const page = this.editor.page();
    if (!page || !this.canChange() || !this.selected().includes(part.id)) return;
    const change = this.saved().get(part.id);
    const current = change?.after ?? part.value;
    const previous = this.proposals().get(part.id);
    const value = replaceField(previous?.value ?? current, key, text);
    this.propose(part, value);
  }

  protected moveSection(part: WebsitePart, sections: string[], from: number, to: number): void {
    if (to < 0 || to >= sections.length) return;
    const order = [...sections];
    [order[from], order[to]] = [order[to], order[from]];
    this.propose(part, { type: 'plain', text: order.join('\n') });
  }

  protected chooseImage(part: WebsitePart, mediaId: number): void {
    this.propose(part, { type: 'picture', mediaId, name: 'WordPress image ' + mediaId, alt: '' });
  }

  protected discard(id: string): void {
    const updates = new Map(this.proposals());
    updates.delete(id);
    this.proposals.set(updates);
    this.selected.update((ids) => ids.filter((current) => current !== id));
  }

  protected accept(id: string): void {
    const page = this.editor.page(),
      proposal = this.proposals().get(id);
    if (!page || !proposal || !this.canChange() || !this.edits().some((edit) => edit.id === id && !edit.stale)) return;
    this.editor.save({ type: 'edit', partId: id, item: page.draft.item, seen: proposal.seen, source: proposal.source, value: proposal.value }, () =>
      this.discard(id)
    );
  }

  protected undo(row: WebsiteChange): void {
    if (this.proposals().has(row.partId) || row.reviewId || !this.canChange()) return;
    this.editor.save({ type: 'undo', changeId: row.id, seen: row.revision }, () => this.discard(row.partId));
  }

  protected settle(row: WebsiteChange, use: 'mine' | 'site'): void {
    if (!this.canChange() || row.reviewId || (row.state !== 'gone' && this.proposals().has(row.partId))) return;
    this.editor.save({ type: 'settle', changeId: row.id, seen: row.revision, use }, () => {
      if (row.state !== 'gone') this.discard(row.partId);
    });
  }

  protected choose(row: WebsiteChange, include: boolean): void {
    const selected = new Map(this.chosen().map((change) => [change.id, change.revision]));
    if (include) selected.set(row.id, row.revision);
    else selected.delete(row.id);
    this.selection.set(selected);
  }

  protected review(show: boolean): void {
    if (!show && this.workflowBusy()) return;
    if (show) this.selection.set(new Map(this.chosen().map((row) => [row.id, row.revision])));
    this.reviewOpen.set(show);
  }

  protected async submit(direct: boolean): Promise<void> {
    const chosen = this.chosen(),
      reviewer = this.reviewer(),
      page = this.editor.page();
    if (!page || !this.canSubmit()) return;
    const label = direct ? 'Publish to WordPress' : 'Send for review';
    const detail =
      'Draft revision ' +
      page.draft.revision +
      ' · ' +
      (direct ? 'This updates the development page in WordPress.' : 'Send this version to ' + this.reviewerName() + ' for review. WordPress won’t change.');
    if (!(await this.ask(label, detail, chosen, direct)) || page !== this.editor.page() || !this.canSubmit()) return;
    if (direct) this.editor.publishDirect(chosen);
    else if (reviewer) this.editor.send(chosen, reviewer);
  }

  protected async decide(action: 'approve' | 'ask-for-change' | 'withdraw'): Promise<void> {
    const review = this.editor.review();
    if (!review || this.anyBusy()) return;
    const labels = { approve: 'Approve version', 'ask-for-change': 'Request changes', withdraw: 'Withdraw review' };
    if (
      (await this.ask(labels[action], 'Version ' + review.number + ' · This decision won’t publish the page.', review.version.changes)) &&
      !this.anyBusy() &&
      review === this.editor.review()
    ) {
      this.editor.decide(action, this.note());
    }
  }

  protected async publish(restore: boolean, direct = false): Promise<void> {
    const page = this.editor.page(),
      review = this.editor.review();
    if (this.anyBusy()) return;
    const label = restore ? 'Restore previous version' : 'Publish to WordPress';
    const receipt = direct ? this.editor.history()?.[0] : this.editor.publication();
    const detail = restore
      ? 'Replace version ' + receipt?.version?.slice(0, 12) + ' with the version saved immediately before it.'
      : 'This publishes approved version ' + review?.number + ' to the development site.';
    const diff = direct ? [] : (review?.version.changes ?? []);
    const changes = restore ? diff.map((row) => ({ ...row, before: row.after, after: row.before })) : diff;
    if (!(await this.ask(label, detail, changes, true)) || this.anyBusy() || page !== this.editor.page() || review !== this.editor.review()) return;
    if (direct) this.editor.restoreDirect();
    else this.editor.publishReviewed(restore);
  }

  protected close(value: boolean): void {
    this.dialog?.close(value);
  }

  private propose(part: WebsitePart, value: WebsiteValue): void {
    const page = this.editor.page();
    if (!page || !this.canChange() || !this.compatible(part.id) || !this.selected().includes(part.id)) return;
    const change = this.saved().get(part.id);
    const current = change?.after ?? part.value;
    const updates = new Map(this.proposals());
    if (JSON.stringify(value) === JSON.stringify(current)) updates.delete(part.id);
    else updates.set(part.id, { original: current, value, source: page.draft.source, seen: change?.revision ?? 0, label: part.label });
    this.proposals.set(updates);
    this.editor.notice.set('');
  }

  private async ask(action: string, detail: string, diff: WebsiteDifference[] = [], external = false): Promise<boolean> {
    if (this.dialog || this.destroy.destroyed || this.workflowBusy()) return false;
    this.confirming.set(true);
    this.confirmAction.set(action);
    this.confirmDetail.set(detail);
    this.confirmDiff.set(diff);
    this.external.set(external);
    this.acknowledge.set(false);
    try {
      this.dialog = this.modal.open<boolean>(this.confirmation(), { autoFocus: '[data-testid="editor-cancel"] button' });
      const result = await firstValueFrom(this.dialog.closed, { defaultValue: undefined });
      this.dialog = null;
      return !this.destroy.destroyed && result === true && (!external || this.acknowledge());
    } finally {
      this.confirming.set(false);
    }
  }
}
