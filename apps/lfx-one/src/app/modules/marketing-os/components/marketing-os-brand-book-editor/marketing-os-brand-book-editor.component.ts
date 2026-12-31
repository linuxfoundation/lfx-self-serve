// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, linkedSignal, model, output, signal, Signal } from '@angular/core';
import {
  MARKETING_OS_BRAND_FIELD_MAX_LENGTH,
  MARKETING_OS_BRAND_FIELDS,
  MARKETING_OS_BRAND_FRAMEWORK_FIELDS,
  MARKETING_OS_BRAND_KIT_FIELDS,
  MARKETING_OS_BRAND_KIT_LISTS,
  MARKETING_OS_BRAND_PILLAR_LIST,
} from '@lfx-one/shared/constants';
import {
  MarketingOsBrandBookDraft,
  MarketingOsBrandEditorField,
  MarketingOsBrandEditorList,
  MarketingOsBrandEditorRow,
  MarketingOsBrandEditorValue,
} from '@lfx-one/shared/interfaces';
import { marketingOsEditorDraft, marketingOsEditorRow, marketingOsEditorValue, marketingOsVisibleFields } from '@lfx-one/shared/utils';

import { UiButtonComponent } from '../../../../shared/uikit/button/button.component';
import { UiInputComponent } from '../../../../shared/uikit/input/input.component';
import { UiNoteComponent } from '../../../../shared/uikit/note/note.component';
import { UiOptionComponent } from '../../../../shared/uikit/select/option.component';
import { UiSelectComponent } from '../../../../shared/uikit/select/select.component';
import { UiTextareaComponent } from '../../../../shared/uikit/textarea/textarea.component';

/** Edits every field of a Brand Book draft. Saving is the parent's job, so a failed save leaves the text here. */
@Component({
  selector: 'lfx-marketing-os-brand-book-editor',
  imports: [NgTemplateOutlet, UiButtonComponent, UiInputComponent, UiNoteComponent, UiOptionComponent, UiSelectComponent, UiTextareaComponent],
  templateUrl: './marketing-os-brand-book-editor.component.html',
})
export class MarketingOsBrandBookEditorComponent {
  public readonly draft = input.required<MarketingOsBrandBookDraft>();
  public readonly saving = input(false);
  /** Whether leaving would lose text. */
  public readonly dirty = model(false);

  public readonly saved = output<MarketingOsBrandBookDraft>();
  public readonly cancelled = output<void>();

  protected readonly scopes: readonly { key: string; label: string; fields: readonly MarketingOsBrandEditorField[] }[] = [
    {
      key: 'chapter',
      label: 'Overview',
      fields: MARKETING_OS_BRAND_FIELDS.map((field) => ({ ...field, maxLength: MARKETING_OS_BRAND_FIELD_MAX_LENGTH, multiline: true, required: true })),
    },
    { key: 'framework', label: 'Messaging framework', fields: MARKETING_OS_BRAND_FRAMEWORK_FIELDS },
    { key: 'kit', label: 'Brand details', fields: MARKETING_OS_BRAND_KIT_FIELDS },
  ];
  protected readonly lists: readonly MarketingOsBrandEditorList[] = [MARKETING_OS_BRAND_PILLAR_LIST, ...MARKETING_OS_BRAND_KIT_LISTS];
  protected readonly visibleFields = marketingOsVisibleFields;

  protected readonly value = linkedSignal<MarketingOsBrandEditorValue>(() => {
    const value = marketingOsEditorValue(this.draft());
    // A cell edit copies its row. Keep the same UI key until that row is removed.
    for (const rows of Object.values(value.lists)) rows.forEach((row, index) => (row['editorKey'] = String(index)));
    return value;
  });
  protected readonly errors = signal<Record<string, string | undefined>>({});
  protected readonly errorCount: Signal<number> = computed(() => Object.values(this.errors()).filter(Boolean).length);

  /** Addresses are the ones `errors` uses: `chapter.summary` for a field, `colors.0.value` for a cell of a list. */
  protected set(address: string, text: string): void {
    const [head, at, ...rest] = address.split('.');
    this.value.update((value) => {
      if (this.scopes.some((scope) => scope.key === head)) return { ...value, fields: { ...value.fields, [address]: text } };
      return this.withRows(value, head, (rows) => rows.map((row, index) => (index === Number(at) ? { ...row, [rest.join('.')]: text } : row)));
    });
    this.errors.update((errors) => ({ ...errors, [address]: undefined }));
    this.dirty.set(true);
  }

  protected addRow(list: MarketingOsBrandEditorList): void {
    // Named here and not when saving, so a save that is sent again is the same save.
    const editorKey = crypto.randomUUID();
    const row = { ...marketingOsEditorRow(list, editorKey), editorKey };
    this.value.update((value) => this.withRows(value, list.key, (rows) => [...rows, row]));
    this.dirty.set(true);
  }

  protected removeRow(list: MarketingOsBrandEditorList, index: number): void {
    this.value.update((value) => this.withRows(value, list.key, (rows) => rows.filter((_, at) => at !== index)));
    // Messages name rows by position, which just moved.
    this.errors.update((errors) => Object.fromEntries(Object.entries(errors).filter(([address]) => !address.startsWith(`${list.key}.`))));
    this.dirty.set(true);
  }

  protected save(): void {
    if (this.saving()) return;
    const { draft, errors } = marketingOsEditorDraft(this.value(), this.draft());
    this.errors.set(errors);
    if (draft) this.saved.emit(draft);
  }

  private withRows(
    value: MarketingOsBrandEditorValue,
    key: string,
    change: (rows: MarketingOsBrandEditorRow[]) => MarketingOsBrandEditorRow[]
  ): MarketingOsBrandEditorValue {
    return { ...value, lists: { ...value.lists, [key]: change(value.lists[key] ?? []) } };
  }
}
