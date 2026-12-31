// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { CurrencyPipe } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MARKETING_OS_PLAN_SECTIONS } from '@lfx-one/shared/constants';
import type {
  MarketingOsPlanCatalog,
  MarketingOsPlanCommand,
  MarketingOsPlanDocument,
  MarketingOsPlanField,
  MarketingOsPlanSource,
  MarketingOsPlanSuggestion,
} from '@lfx-one/shared/interfaces';
import { MarketingOsPlansService } from '@services/marketing-os-plans.service';
import { MarketingOsService } from '@services/marketing-os.service';
import { firstValueFrom, Observable } from 'rxjs';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiCheckboxComponent } from '../../../../shared/uikit/checkbox/checkbox.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiModalComponent } from '../../../../shared/uikit/modal/modal.component';
import { UiModalService } from '../../../../shared/uikit/modal/modal.service';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

@Component({
  selector: 'lfx-marketing-os-plans',
  imports: [CurrencyPipe, UiButtonComponent, UiCheckboxComponent, UiInputComponent, UiModalComponent, UiNoteComponent, UiTextareaComponent],
  templateUrl: './marketing-os-plans.component.html',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
})
export class MarketingOsPlansComponent {
  private readonly workspace = inject(MarketingOsService);
  private readonly plans = inject(MarketingOsPlansService);
  private readonly modal = inject(UiModalService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly errorNote = viewChild<UiNoteComponent, ElementRef<HTMLElement>>('errorNote', { read: ElementRef });
  private readonly generation = this.workspace.generation();
  private readonly leaveDialog = viewChild.required<TemplateRef<unknown>>('leaveDialog');
  private readonly shareDialog = viewChild.required<TemplateRef<unknown>>('shareDialog');

  protected readonly sections = computed(() => MARKETING_OS_PLAN_SECTIONS.map((part) => ({ ...part, words: this.text(part.key) })));
  protected readonly proposals = computed(() =>
    (this.suggestions()?.[0]?.proposals ?? []).map((item) => ({
      ...item,
      label: MARKETING_OS_PLAN_SECTIONS.find((part) => part.key === item.topic)?.label ?? '',
      checked: this.selected().includes(item.topic),
      current: this.text(item.topic),
    }))
  );
  protected readonly trimmedDraft = computed(() => this.draft().trim());
  protected readonly catalog = signal<MarketingOsPlanCatalog | null>(null);
  protected readonly book = signal<MarketingOsPlanDocument | null>(null);
  protected readonly busy = signal('');
  protected readonly problem = signal('');
  protected readonly status = signal('');
  protected readonly stale = signal(false);
  protected readonly creating = signal(false);
  protected readonly name = signal('');
  protected readonly brief = signal('');
  protected readonly section = signal<MarketingOsPlanField | null>(null);
  protected readonly draft = signal('');
  protected readonly source = signal<MarketingOsPlanSource | null>(null);
  protected readonly suggestions = signal<MarketingOsPlanSuggestion[] | null>(null);
  protected readonly selected = signal<MarketingOsPlanField[]>([]);
  protected readonly withdrawing = signal(false);
  protected readonly foundation = computed(() => this.workspace.session()?.foundation.name || 'your foundation');
  protected readonly manager = computed(() => {
    const role = this.workspace.session()?.role;
    return role === 'admin' || role === 'marketing_admin';
  });
  protected readonly editable = computed(() => {
    const doc = this.book();
    return this.manager() && !!doc?.owner && doc.canEdit && doc.plan.status !== 'Archived';
  });
  protected readonly dirty = computed(() => {
    const field = this.section();
    return !!(this.creating() && (this.name() || this.brief())) || !!(field && this.draft() !== this.text(field)) || this.selected().length > 0;
  });

  private writing = false;
  private dialog: DialogRef<boolean> | null = null;
  private attempt?: { key: string; id: string };

  public constructor() {
    this.workspace.ended$.pipe(takeUntilDestroyed()).subscribe(() => this.clear());
    this.destroyRef.onDestroy(() => this.clear());
    if (this.workspace.session()?.features?.['plans']) void this.list();
  }

  public canLeave(): boolean | Promise<boolean> {
    if (!this.current()) return true;
    if (this.writing || this.dialog) return false;
    return this.dirty() ? this.ask(this.leaveDialog()) : true;
  }

  protected beforeUnload(event: Event): void {
    if (this.dirty() || this.writing) event.preventDefault();
  }

  protected async list(): Promise<void> {
    if (!(await this.canLeave()) || !this.current() || this.busy()) return;
    this.clear();
    await this.run('Loading plans…', this.plans.list(), (catalog) => this.catalog.set(catalog));
  }

  protected async open(id: string): Promise<void> {
    if (!(await this.canLeave()) || !this.current() || this.busy()) return;
    this.clear();
    await this.run('Opening plan…', this.plans.open(id), (doc) => this.show(doc));
  }

  protected create(): void {
    const name = this.name().trim();
    const brief = this.brief().trim();
    if (!this.manager() || !this.catalog()?.canCreate || !name || this.busy()) return;
    const requestId = this.requestId([name, brief]);
    void this.run('Creating draft…', this.plans.create(requestId, name, brief), (doc) => this.show(doc, 'Private draft created.'), 'write');
  }

  protected text(field: MarketingOsPlanField): string {
    const plan = this.book()?.plan;
    if (!plan) return '';
    return field === 'summary' ? plan.summary : plan.answers[field].text;
  }

  protected edit(field: MarketingOsPlanField): void {
    this.problem.set('');
    this.status.set('');
    this.section.set(field);
    this.draft.set(this.text(field));
  }

  protected async cancel(): Promise<void> {
    if (!(await this.canLeave()) || !this.current() || this.busy()) return;
    this.resetEditor();
    if (!this.stale()) this.problem.set('');
  }

  protected save(): void {
    const doc = this.book();
    const field = this.section();
    const text = this.draft().trim();
    if (!doc || !field || text === this.text(field)) return;
    if (field === 'summary') {
      const { costs, decisions, milestones } = doc.plan;
      this.change({ type: 'details', details: { summary: text, costs, decisions, milestones } });
    } else {
      this.change({ type: 'answer', topic: field, answer: { state: text ? 'written' : 'unanswered', text } });
    }
  }

  protected async share(withdraw: boolean): Promise<void> {
    const doc = this.book();
    if (!doc?.owner || !doc.canEdit || !this.manager() || (!withdraw && !this.editable()) || this.busy() || this.section() || this.stale() || this.dialog)
      return;
    this.withdrawing.set(withdraw);
    if (!(await this.ask(this.shareDialog())) || !this.current() || doc !== this.book()) return;
    await this.run(
      'Updating access…',
      this.plans.share(doc, withdraw ? 'private' : 'foundation'),
      (updated) => this.show(updated, withdraw ? 'Sharing stopped.' : 'Revision ' + doc.plan.revision + ' shared.'),
      'write'
    );
  }

  protected viewSource(id: string): void {
    const doc = this.book();
    if (!doc?.owner || !doc.canEdit || !this.manager() || this.stale() || this.section()) return;
    this.source.set(null);
    void this.run('Opening private source…', this.plans.source(doc, id), (source) => this.source.set(source), 'source');
  }

  protected review(): void {
    const doc = this.book();
    if (!doc || !this.editable() || this.section() || this.busy()) return;
    this.source.set(null);
    void this.run('Looking for suggestions…', this.plans.suggestions(doc), (turns) => this.suggestions.set(turns));
  }

  protected select(field: MarketingOsPlanField, checked: boolean): void {
    this.selected.update((fields) => (checked ? [...fields, field] : fields.filter((f) => f !== field)));
  }

  protected apply(turn: MarketingOsPlanSuggestion): void {
    const sections = turn.proposals.filter((p) => this.selected().includes(p.topic)).map(({ topic, text }) => ({ topic, text }));
    if (sections.length) this.change({ type: 'apply', turn: turn.id, sections });
  }

  protected decline(turn: MarketingOsPlanSuggestion): void {
    const doc = this.book();
    if (!doc || !this.editable() || this.busy() || this.stale()) return;
    void this.run(
      'Declining suggestions…',
      this.plans.decline(doc, turn.id),
      () => {
        this.selected.set([]);
        this.suggestions.update((turns) => turns?.filter((t) => t.id !== turn.id) ?? null);
        this.status.set('Suggestions declined. The plan is unchanged.');
      },
      'write'
    );
  }

  protected closeDialog(answer: boolean): void {
    this.dialog?.close(answer);
  }

  private async ask(template: TemplateRef<unknown>): Promise<boolean> {
    this.dialog = this.modal.open<boolean>(template);
    const confirmed = await firstValueFrom(this.dialog.closed, { defaultValue: undefined });
    this.dialog = null;
    return confirmed === true && this.current();
  }

  private change(command: MarketingOsPlanCommand): void {
    const doc = this.book();
    if (!doc || !this.editable() || this.busy() || this.stale()) return;
    const id = this.requestId([doc.plan.id, doc.plan.revision, command]);
    void this.run(
      'Saving changes…',
      this.plans.save(doc, id, command),
      (updated) => this.show(updated, 'Saved revision ' + updated.plan.revision + '.'),
      'write'
    );
  }

  // Retry the same create or save after a lost response without producing a second plan or revision.
  private requestId(payload: unknown[]): string {
    const key = JSON.stringify(payload);
    if (this.attempt?.key !== key) this.attempt = { key, id: crypto.randomUUID() };
    return this.attempt.id;
  }

  private current(): boolean {
    return (
      !this.destroyRef.destroyed &&
      this.workspace.generation() === this.generation &&
      this.workspace.status() === 'ready' &&
      !!this.workspace.session()?.features?.['plans']
    );
  }

  private async run<T>(activity: string, request: Observable<T>, done: (value: T) => void, operation: 'read' | 'source' | 'write' = 'read'): Promise<void> {
    if (this.busy() || !this.current()) return;
    this.problem.set('');
    this.status.set('');
    this.writing = operation === 'write';
    this.busy.set(activity);
    try {
      const result = await firstValueFrom(request.pipe(takeUntilDestroyed(this.destroyRef)));
      if (this.current()) done(result);
    } catch (error) {
      if (!this.current()) return;
      const failure = this.workspace.failure(error, 'Couldn’t finish this action. Check your connection and try again.');
      // Only this response identifies a missing attachment after the gateway has checked plan access.
      if (operation === 'source' && failure.status === 404 && failure.code === 'PLAN_SLIDES_NOT_FOUND') {
        this.problem.set('This source is no longer available. You can keep working on the plan.');
      } else if ([401, 403, 404].includes(failure.status)) {
        this.clear();
        this.problem.set('This plan or action is unavailable. Return to Plans to check your access.');
      } else if (failure.status === 409 && this.book()) {
        this.stale.set(true);
        this.problem.set('This plan changed or the suggestion is no longer current. Copy any unsaved changes before reopening the latest revision.');
      } else {
        this.problem.set(failure.message);
      }
      afterNextRender(() => this.errorNote()?.nativeElement.focus(), { injector: this.injector });
    } finally {
      this.writing = false;
      this.busy.set('');
    }
  }

  private show(doc: MarketingOsPlanDocument, message = ''): void {
    this.clear();
    this.book.set(doc);
    this.status.set(message);
  }

  private resetEditor(): void {
    this.attempt = undefined;
    this.section.set(null);
    this.draft.set('');
    this.name.set('');
    this.brief.set('');
    this.creating.set(false);
    this.selected.set([]);
    this.suggestions.set(null);
  }

  private clear(): void {
    this.dialog?.close(false);
    this.resetEditor();
    this.catalog.set(null);
    this.book.set(null);
    this.source.set(null);
    this.stale.set(false);
    this.status.set('');
    this.problem.set('');
  }
}
