// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, Signal, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { filter, firstValueFrom, map } from 'rxjs';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { RichEditorComponent } from '@components/rich-editor/rich-editor.component';
import {
  CROWDFUNDING_ANNOUNCEMENT_DESCRIPTION_MAX_CHARS,
  CROWDFUNDING_ANNOUNCEMENT_MESSAGE_TOO_LONG_MESSAGE,
  CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES,
  CROWDFUNDING_ANNOUNCEMENT_TITLE_TOO_LONG_MESSAGE,
} from '@lfx-one/shared/constants';
import { Announcement, InitiativeDetail } from '@lfx-one/shared/interfaces';
import { htmlRequiredValidator, maxUtf8BytesValidator } from '@lfx-one/shared/validators';
import { CrowdfundingService } from '@services/crowdfunding.service';

@Component({
  selector: 'lfx-settings-announcements-tab',
  imports: [DatePipe, ReactiveFormsModule, ConfirmDialogModule, ButtonComponent, InputTextComponent, RichEditorComponent],
  providers: [ConfirmationService],
  templateUrl: './settings-announcements-tab.component.html',
})
export class SettingsAnnouncementsTabComponent {
  private readonly crowdfundingService = inject(CrowdfundingService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  public readonly visible = input.required<boolean>();
  public readonly initiative = input.required<InitiativeDetail>();

  protected readonly announcements = signal<Announcement[]>([]);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly showAddForm = signal(false);

  protected readonly titleTooLongMessage = CROWDFUNDING_ANNOUNCEMENT_TITLE_TOO_LONG_MESSAGE;
  protected readonly messageTooLongMessage = CROWDFUNDING_ANNOUNCEMENT_MESSAGE_TOO_LONG_MESSAGE;

  // Same limits the server checks: the trimmed title in UTF-8 bytes (the upstream service's cap) and
  // the message in characters of raw HTML. The server trims the message first; the editor adds no
  // surrounding whitespace, so counting it untrimmed here changes nothing in practice.
  protected readonly addForm = new FormGroup({
    title: new FormControl('', [Validators.required, maxUtf8BytesValidator(CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES, { trim: true })]),
    description: new FormControl('', [htmlRequiredValidator(), Validators.maxLength(CROWDFUNDING_ANNOUNCEMENT_DESCRIPTION_MAX_CHARS)]),
  });

  protected readonly editForm = new FormGroup({
    title: new FormControl('', [Validators.required, maxUtf8BytesValidator(CROWDFUNDING_ANNOUNCEMENT_TITLE_MAX_BYTES, { trim: true })]),
    description: new FormControl('', [htmlRequiredValidator(), Validators.maxLength(CROWDFUNDING_ANNOUNCEMENT_DESCRIPTION_MAX_CHARS)]),
  });

  private readonly addFormValue = toSignal(this.addForm.valueChanges, { initialValue: this.addForm.value });
  private readonly editFormValue = toSignal(this.editForm.valueChanges, { initialValue: this.editForm.value });
  protected readonly addTitleTooLong = this.initFieldError(this.addFormValue, this.addForm.controls.title, 'maxUtf8Bytes');
  protected readonly addMessageTooLong = this.initFieldError(this.addFormValue, this.addForm.controls.description, 'maxlength');
  protected readonly editTitleTooLong = this.initFieldError(this.editFormValue, this.editForm.controls.title, 'maxUtf8Bytes');
  protected readonly editMessageTooLong = this.initFieldError(this.editFormValue, this.editForm.controls.description, 'maxlength');

  public constructor() {
    toObservable(this.visible)
      .pipe(filter(Boolean), takeUntilDestroyed())
      .subscribe(() => this.loadAnnouncements());
  }

  protected startAdd(): void {
    this.showAddForm.set(true);
    this.editingId.set(null);
    this.addForm.reset();
  }

  protected cancelAdd(): void {
    this.showAddForm.set(false);
    this.addForm.reset();
  }

  protected startEdit(a: Announcement): void {
    this.editingId.set(a.id);
    this.showAddForm.set(false);
    this.editForm.reset({ title: a.title, description: a.description });
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.editForm.reset();
  }

  protected async onAdd(): Promise<void> {
    if (this.addForm.invalid) {
      this.addForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    try {
      const { title, description } = this.addForm.value as { title: string; description: string };
      const created = await firstValueFrom(this.crowdfundingService.createAnnouncement(this.initiative().id, { title, description }), { defaultValue: null });
      if (!created) return;
      this.announcements.update((list) => [created, ...list]);
      this.showAddForm.set(false);
      this.addForm.reset();
      this.messageService.add({ severity: 'success', summary: 'Added', detail: 'Announcement added.' });
    } catch {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to add announcement. Please try again.' });
    } finally {
      this.saving.set(false);
    }
  }

  protected async onEdit(a: Announcement): Promise<void> {
    if (this.editForm.invalid) {
      this.editForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    try {
      const { title, description } = this.editForm.value as { title: string; description: string };
      const updated = await firstValueFrom(this.crowdfundingService.updateAnnouncement(this.initiative().id, a.id, { title, description }), {
        defaultValue: null,
      });
      if (!updated) return;
      this.announcements.update((list) => list.map((item) => (item.id === a.id ? { ...item, ...updated } : item)));
      this.editingId.set(null);
      this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'Announcement updated.' });
    } catch {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to update announcement. Please try again.' });
    } finally {
      this.saving.set(false);
    }
  }

  protected onDelete(a: Announcement): void {
    this.confirmationService.confirm({
      key: 'settings-announcements',
      header: 'Delete announcement?',
      message: `"${a.title}" will be permanently deleted.`,
      acceptLabel: 'Delete',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => void this.runDelete(a),
    });
  }

  /** True while `control` has `errorKey`. The control's validator decides; the form value only tells the signal when to look again. */
  private initFieldError(formValue: Signal<unknown>, control: AbstractControl, errorKey: string): Signal<boolean> {
    return computed(() => {
      formValue();
      return control.hasError(errorKey);
    });
  }

  private async runDelete(a: Announcement): Promise<void> {
    this.saving.set(true);
    try {
      const deleted = await firstValueFrom(this.crowdfundingService.deleteAnnouncement(this.initiative().id, a.id).pipe(map(() => true)), {
        defaultValue: false,
      });
      if (!deleted) return;
      this.announcements.update((list) => list.filter((item) => item.id !== a.id));
      if (this.editingId() === a.id) this.editingId.set(null);
      this.messageService.add({ severity: 'success', summary: 'Deleted', detail: 'Announcement deleted.' });
    } catch {
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to delete announcement. Please try again.' });
    } finally {
      this.saving.set(false);
    }
  }

  private async loadAnnouncements(): Promise<void> {
    this.loading.set(true);
    this.showAddForm.set(false);
    this.editingId.set(null);
    try {
      const result = await firstValueFrom(this.crowdfundingService.getAnnouncements(this.initiative().id), { defaultValue: null });
      if (!result) return;
      this.announcements.set(result.data);
    } finally {
      this.loading.set(false);
    }
  }
}
