// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, linkedSignal, model, output, signal, Signal } from '@angular/core';
import {
  MARKETING_OS_BRAND_FIELD_MAX_LENGTH,
  MARKETING_OS_BRAND_FIELDS,
  MARKETING_OS_BRAND_FRAMEWORK_FIELDS,
  MARKETING_OS_BRAND_KIT_FIELDS,
  MARKETING_OS_BRAND_KIT_LISTS,
  MARKETING_OS_BRAND_MAX_PROOF_POINTS,
  MARKETING_OS_BRAND_MAX_QUOTES,
  MARKETING_OS_BRAND_PILLAR_LIST,
} from '@lfx-one/shared/constants';
import {
  MARKETING_OS_EDITOR_SECTIONS,
  MARKETING_OS_EDITOR_LABELS,
  MARKETING_OS_EDITOR_HINTS,
} from '@lfx-one/shared/constants/marketing-os-brand-editor.constants';
import {
  MarketingOsBrandBookDraft,
  MarketingOsBrandFieldChange,
  MarketingOsBrandEditorField,
  MarketingOsBrandEditorList,
  MarketingOsBrandEditorRow,
  MarketingOsBrandEditorValue,
} from '@lfx-one/shared/interfaces';
import { marketingOsEditorDraft, marketingOsEditorRow, marketingOsEditorValue, marketingOsFieldChanges, marketingOsVisibleFields } from '@lfx-one/shared/utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

import { MarketingOsWordingComponent } from '../marketing-os-wording/marketing-os-wording.component';

/** Edits every field of a Brand Book draft. Saving is the parent's job, so a failed save leaves the text here. */
@Component({
  selector: 'lfx-marketing-os-brand-book-editor',
  host: { class: 'flex min-w-0 flex-1 flex-col' },
  imports: [
    NgTemplateOutlet,
    MarketingOsWordingComponent,
    UiButtonComponent,
    UiInputComponent,
    UiNoteComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiTextareaComponent,
  ],
  templateUrl: './marketing-os-brand-book-editor.component.html',
})
export class MarketingOsBrandBookEditorComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  public readonly section = input('all');
  public readonly base = input<MarketingOsBrandBookDraft | null>(null);
  public readonly beforeLabel = input('Before');
  public readonly reviewingChange = output<boolean>();
  public readonly draft = input.required<MarketingOsBrandBookDraft>();
  public readonly saving = input(false);
  /** Whether leaving would lose text. */
  public readonly dirty = model(false);

  public readonly saved = output<MarketingOsBrandBookDraft>();
  public readonly cancelled = output<void>();

  protected readonly sections = MARKETING_OS_EDITOR_SECTIONS;
  protected readonly hints = MARKETING_OS_EDITOR_HINTS;
  protected readonly labels = MARKETING_OS_EDITOR_LABELS;
  protected readonly fields = this.initFields();
  protected readonly lists: Readonly<Record<string, MarketingOsBrandEditorList>> = Object.fromEntries(
    [MARKETING_OS_BRAND_PILLAR_LIST, ...MARKETING_OS_BRAND_KIT_LISTS].map((list) => [list.key, list])
  );
  protected readonly changes = signal<MarketingOsBrandFieldChange[]>([]);
  protected readonly reviewing = computed(() => this.changes().length > 0);
  protected readonly full = computed(() => this.section() === 'all');
  protected readonly firstSection = this.initFirstSection();
  private readonly start = computed(() => marketingOsEditorValue(this.draft()));
  private readonly lines = signal<Record<string, string>>({});
  private initiallyDirty = false;
  protected readonly pillarGroups = [
    { key: 'proofPoints', label: 'Proof points', limit: MARKETING_OS_BRAND_MAX_PROOF_POINTS, oldKey: 'proof' },
    { key: 'quotes', label: 'Sound bites', limit: MARKETING_OS_BRAND_MAX_QUOTES, oldKey: 'soundBites' },
  ];

  protected readonly value = linkedSignal<MarketingOsBrandEditorValue>(() => {
    const value = marketingOsEditorValue(this.draft());
    // A cell edit copies its row. Keep the same UI key until that row is removed.
    for (const rows of Object.values(value.lists)) rows.forEach((row, index) => (row['editorKey'] = String(index)));
    return value;
  });
  protected readonly errors = signal<Record<string, string | undefined>>({});
  protected readonly errorCount: Signal<number> = computed(() => Object.values(this.errors()).filter(Boolean).length);

  public constructor() {
    afterNextRender(() => {
      this.initiallyDirty = this.dirty();
      this.focusFirst();
    });
  }

  protected lineText(list: MarketingOsBrandEditorList): string {
    return (
      this.lines()[list.key] ??
      this.value()
        .lists[list.key].map((row) => row['text'])
        .join('\n')
    );
  }

  protected setLines(list: MarketingOsBrandEditorList, text: string): void {
    this.lines.update((current) => ({ ...current, [list.key]: text }));
    const rows = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => ({ text: line }));
    this.value.update((current) => this.withRows(current, list.key, () => rows));
    this.errors.update((current) => ({ ...current, [list.key]: undefined }));
    this.updateDirty();
  }

  protected visibleFields(list: MarketingOsBrandEditorList, row: MarketingOsBrandEditorRow): readonly MarketingOsBrandEditorField[] {
    if (list.key !== 'pillars') return list.fields;
    return marketingOsVisibleFields(list, row).filter((field) => !field.key.includes('.'));
  }

  /** Keep the raw textarea against a stable row while the shared validator sees numbered entries. */
  protected pillarText(row: MarketingOsBrandEditorRow, group: string, limit: number): string {
    return (
      this.lines()[row['editorKey'] + '.' + group] ??
      Array.from({ length: limit }, (_, i) => row[group + '.' + i])
        .filter(Boolean)
        .join('\n')
    );
  }

  protected setPillarText(index: number, group: string, limit: number, text: string): void {
    const row = this.value().lists['pillars'][index];
    const lines = text
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    this.lines.update((current) => ({ ...current, [row['editorKey'] + '.' + group]: text }));
    const entries = Object.fromEntries(Array.from({ length: limit }, (_, i) => [group + '.' + i, lines[i] ?? '']));
    const tooMany = lines.length > limit;
    const overflow = group + 'Overflow';
    this.value.update((value) =>
      this.withRows(value, 'pillars', (rows) =>
        rows.map((item) => {
          if (item !== row) return item;
          const changed = { ...item, ...entries };
          if (tooMany) changed[overflow] = 'true';
          else delete changed[overflow];
          return changed;
        })
      )
    );
    this.clearRowErrors('pillars.' + index + '.' + group);
    this.updateDirty();
  }

  protected movePillar(index: number, by: -1 | 1): void {
    this.value.update((value) =>
      this.withRows(value, 'pillars', (rows) => {
        const next = [...rows];
        const [moved] = next.splice(index, 1);
        next.splice(index + by, 0, moved);
        return next;
      })
    );
    this.clearRowErrors('pillars');
    this.updateDirty();
  }

  /** Addresses are the ones `errors` uses: `chapter.summary` for a field, `colors.0.value` for a cell of a list. */
  protected set(address: string, text: string): void {
    const [head, at, ...rest] = address.split('.');
    this.value.update((value) => {
      if (Object.hasOwn(value.fields, address)) return { ...value, fields: { ...value.fields, [address]: text } };
      return this.withRows(value, head, (rows) => rows.map((row, index) => (index === Number(at) ? { ...row, [rest.join('.')]: text } : row)));
    });
    this.errors.update((errors) => ({ ...errors, [address]: undefined }));
    this.updateDirty();
  }

  protected addRow(list: MarketingOsBrandEditorList): void {
    // Named here and not when saving, so a save that is sent again is the same save.
    const editorKey = crypto.randomUUID();
    const row = { ...marketingOsEditorRow(list, editorKey), editorKey };
    this.value.update((value) => this.withRows(value, list.key, (rows) => [...rows, row]));
    this.updateDirty();
  }

  protected removeRow(list: MarketingOsBrandEditorList, index: number): void {
    this.value.update((value) => this.withRows(value, list.key, (rows) => rows.filter((_, at) => at !== index)));
    // Messages name rows by position, which just moved.
    this.clearRowErrors(list.key);
    this.updateDirty();
  }

  protected back(): void {
    if (this.saving()) return;
    if (!this.reviewing()) {
      this.cancelled.emit();
      return;
    }
    this.changes.set([]);
    this.reviewingChange.emit(false);
    afterNextRender(() => this.focusFirst(), { injector: this.injector });
  }

  protected save(): void {
    if (this.saving() || !this.dirty()) return;
    const { draft, errors } = marketingOsEditorDraft(this.value(), this.draft());
    for (const list of Object.values(this.lists)) {
      if (!list.plain) continue;
      const lineError = Object.keys(errors).find((key) => key.startsWith(list.key + '.'));
      if (lineError) errors[list.key] = errors[lineError];
      if (this.value().lists[list.key].length > list.maxRows) errors[list.key] = 'Use no more than ' + list.maxRows + ' lines.';
    }
    this.value().lists['pillars'].forEach((row, index) => {
      for (const group of this.pillarGroups) {
        const key = 'pillars.' + index + '.' + group.key;
        const error = Object.keys(errors).find((address) => address.startsWith(key + '.'));
        if (error) errors[key] = errors[error];
        if (row[group.key + 'Overflow']) errors[key] = 'Use no more than ' + group.limit + ' lines.';
      }
    });
    this.errors.set(errors);
    if (!draft || this.errorCount()) {
      afterNextRender(() => this.focusFirst(true), { injector: this.injector });
      return;
    }
    const candidate = this.withUnchangedFields(draft);
    if (!this.full() && !this.reviewing()) {
      const changes = marketingOsFieldChanges(this.base() ?? this.draft(), candidate);
      if (!changes.length) {
        this.dirty.set(false);
        return;
      }
      this.changes.set(changes);
      this.reviewingChange.emit(true);
      afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('[data-testid="marketing-os-editor-comparison"]')?.focus(), {
        injector: this.injector,
      });
      return;
    }
    this.saved.emit(candidate);
  }

  private initFields(): Readonly<Record<string, MarketingOsBrandEditorField>> {
    const fields: Record<string, MarketingOsBrandEditorField> = {};
    for (const field of MARKETING_OS_BRAND_FIELDS)
      fields['chapter.' + field.key] = { ...field, maxLength: MARKETING_OS_BRAND_FIELD_MAX_LENGTH, multiline: true, required: true };
    for (const field of MARKETING_OS_BRAND_FRAMEWORK_FIELDS) fields['framework.' + field.key] = field;
    for (const field of MARKETING_OS_BRAND_KIT_FIELDS) fields['kit.' + field.key] = field;
    return fields;
  }

  private initFirstSection(): Signal<string> {
    return computed(() => {
      const base = this.base();
      if (!base) return 'identity';
      const old = marketingOsEditorValue(base);
      return this.sections.find((group) => group.items.some((item) => this.changed(item, old, this.start())))?.key ?? 'identity';
    });
  }

  private changed(item: string, before: MarketingOsBrandEditorValue, after: MarketingOsBrandEditorValue): boolean {
    if (Object.hasOwn(before.fields, item)) return before.fields[item] !== after.fields[item];
    const rows = (value: MarketingOsBrandEditorValue) => JSON.stringify(value.lists[item], (key, entry: unknown) => (key === 'editorKey' ? undefined : entry));
    return rows(before) !== rows(after);
  }

  private updateDirty(): void {
    const changed = this.sections.some((group) => group.items.some((item) => this.changed(item, this.start(), this.value())));
    this.dirty.set(changed || this.initiallyDirty);
  }

  /** The shared validator trims strings and normalizes colors. Never rewrite untouched source quotations or other sections. */
  private withUnchangedFields(draft: MarketingOsBrandBookDraft): MarketingOsBrandBookDraft {
    const original = this.draft();
    for (const { key } of MARKETING_OS_BRAND_FIELDS) {
      if (!this.changed('chapter.' + key, this.start(), this.value())) draft[key] = original[key];
    }
    for (const scope of ['kit', 'framework'] as const) {
      for (const [key, old] of Object.entries(original[scope] ?? {})) {
        const address = Object.hasOwn(this.lists, key) ? key : scope + '.' + key;
        if (this.changed(address, this.start(), this.value()) || (Array.isArray(old) && !old.length && !draft[scope])) continue;
        if (scope === 'kit') draft.kit ??= {};
        else draft.framework ??= { pillars: [] };
        Object.assign(draft[scope]!, { [key]: old });
      }
    }
    return draft;
  }

  private clearRowErrors(key: string): void {
    this.errors.update((errors) => Object.fromEntries(Object.entries(errors).filter(([address]) => address !== key && !address.startsWith(key + '.'))));
  }

  private focusFirst(invalid = false): void {
    const host = this.host.nativeElement;
    const initial = this.full() ? host.querySelector('details[open]') : host;
    const target = invalid
      ? host.querySelector<HTMLElement>('[aria-invalid="true"]')
      : initial?.querySelector<HTMLElement>('input:not([type=color]), textarea, button');
    const group = target?.closest('details');
    if (group) group.open = true;
    target?.focus();
  }

  private withRows(
    value: MarketingOsBrandEditorValue,
    key: string,
    change: (rows: MarketingOsBrandEditorRow[]) => MarketingOsBrandEditorRow[]
  ): MarketingOsBrandEditorValue {
    return { ...value, lists: { ...value.lists, [key]: change(value.lists[key] ?? []) } };
  }
}
