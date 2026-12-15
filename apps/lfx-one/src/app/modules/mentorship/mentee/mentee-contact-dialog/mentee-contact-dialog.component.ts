// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { serverAuthoredMessage } from '@app/shared/utils/http-error.utils';
import { ButtonComponent } from '@components/button/button.component';
import { MultiSelectComponent } from '@components/multi-select/multi-select.component';
import { TextareaComponent } from '@components/textarea/textarea.component';
import {
  MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE,
  MENTORSHIP_MENTEE_CONTACT_CANCEL_LABEL,
  MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK,
  MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY,
  MENTORSHIP_MENTEE_CONTACT_INTRO,
  MENTORSHIP_MENTEE_CONTACT_LOAD_ERROR,
  MENTORSHIP_MENTEE_CONTACT_MESSAGE_LABEL,
  MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX,
  MENTORSHIP_MENTEE_CONTACT_MESSAGE_PLACEHOLDER,
  MENTORSHIP_MENTEE_CONTACT_NOBODY,
  MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_LABEL,
  MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE,
  MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_CHANGED,
  MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_LABEL,
  MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_PLACEHOLDER,
  MENTORSHIP_MENTEE_CONTACT_RETRY_LABEL,
  MENTORSHIP_MENTEE_CONTACT_SEND_LABEL,
  MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES,
  MENTORSHIP_MENTEE_CONTACT_SUCCESS_DETAIL,
  MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY,
  MENTORSHIP_MENTEE_CONTACT_TOAST_LIFE,
  MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeContactDialogData, MentorshipMenteeContactOption, MentorshipMenteeContacts } from '@lfx-one/shared/interfaces';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, finalize, of, switchMap, tap } from 'rxjs';

/**
 * Lets an accepted or graduated mentee email their program's approved mentors and/or its Program Admin
 * (lfx-mentorship#509). The recipients come from upstream each time the dialog opens: mentors by name, then
 * "Program Admin" with no name; no email address is ever shown. Nothing is pre-selected, and Send needs a recipient
 * and a message. With nobody to contact it shows the Support line instead of the form.
 *
 * The dialog sends the message itself and toasts the outcome. Success closes it with `true`. A 404 or 409 means the
 * application changed: it toasts that, re-reads the applications and closes. A 400 means the recipients changed: it
 * re-reads them and keeps the message. Any other failure keeps the dialog open so the mentee can try again.
 */
@Component({
  selector: 'lfx-mentorship-mentee-contact-dialog',
  imports: [ReactiveFormsModule, ButtonComponent, MultiSelectComponent, TextareaComponent],
  templateUrl: './mentee-contact-dialog.component.html',
})
export class MenteeContactDialogComponent {
  private readonly dialogRef = inject(DynamicDialogRef);
  private readonly dialogConfig = inject<DynamicDialogConfig<MentorshipMenteeContactDialogData>>(DynamicDialogConfig);
  private readonly menteeService = inject(MentorshipMenteeService);
  private readonly messageService = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly data: MentorshipMenteeContactDialogData = this.dialogConfig.data ?? { applicationId: '', programName: '' };
  protected readonly intro = MENTORSHIP_MENTEE_CONTACT_INTRO;
  protected readonly recipientsLabel = MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_LABEL;
  protected readonly recipientsPlaceholder = MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_PLACEHOLDER;
  protected readonly messageLabel = MENTORSHIP_MENTEE_CONTACT_MESSAGE_LABEL;
  protected readonly messagePlaceholder = MENTORSHIP_MENTEE_CONTACT_MESSAGE_PLACEHOLDER;
  protected readonly messageMax = MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX;
  protected readonly nobodyMessage = MENTORSHIP_MENTEE_CONTACT_NOBODY;
  protected readonly loadErrorMessage = MENTORSHIP_MENTEE_CONTACT_LOAD_ERROR;
  protected readonly retryLabel = MENTORSHIP_MENTEE_CONTACT_RETRY_LABEL;
  protected readonly sendLabel = MENTORSHIP_MENTEE_CONTACT_SEND_LABEL;
  protected readonly cancelLabel = MENTORSHIP_MENTEE_CONTACT_CANCEL_LABEL;

  protected readonly form = new FormGroup({
    recipients: new FormControl<string[]>([], { nonNullable: true }),
    message: new FormControl('', { nonNullable: true }),
  });

  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly sending = signal(false);
  private readonly loadRevision = signal(0);

  protected readonly contacts: Signal<MentorshipMenteeContacts | null> = this.initContacts();
  private readonly formSnapshot = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Mentors by name, then the Program Admin by role only. */
  protected readonly options: Signal<MentorshipMenteeContactOption[]> = this.initOptions();
  protected readonly nobodyToContact = computed(() => this.contacts() !== null && this.options().length === 0);
  protected readonly messageLength = computed(() => (this.formSnapshot().message ?? '').length);
  protected readonly canSend: Signal<boolean> = this.initCanSend();

  protected onSend(): void {
    if (!this.canSend()) return;

    const recipients = this.form.controls.recipients.value;
    this.sending.set(true);
    this.menteeService
      .sendMenteeContactMessage(this.data.applicationId, {
        mentorMemberIds: recipients.filter((value) => value !== MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE),
        programAdmin: recipients.includes(MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE),
        message: this.form.controls.message.value.trim(),
      })
      .pipe(
        finalize(() => this.sending.set(false)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe({
        next: () => {
          this.toast('success', MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY, MENTORSHIP_MENTEE_CONTACT_SUCCESS_DETAIL);
          this.dialogRef.close(true);
        },
        error: (err: HttpErrorResponse) => this.onSendError(err),
      });
  }

  protected onRetry(): void {
    this.loadRevision.update((revision) => revision + 1);
  }

  protected onCancel(): void {
    this.dialogRef.close();
  }

  private onSendError(err: HttpErrorResponse): void {
    const code = (err.error as { code?: string } | null | undefined)?.code;
    const staleMessage = MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES[err.status];

    if (err.status === 403 && code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE) {
      this.toast('error', MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY, serverAuthoredMessage(err, MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK));
      return;
    }
    if (staleMessage) {
      this.toast('error', MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY, staleMessage);
      this.menteeService.clearMenteeCaches();
      this.dialogRef.close();
      return;
    }
    if (err.status === 400) {
      this.toast('error', MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY, MENTORSHIP_MENTEE_CONTACT_RECIPIENTS_CHANGED);
      this.onRetry();
      return;
    }
    this.toast(
      'error',
      MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY,
      err.status === 503 ? MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE : MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK
    );
  }

  private toast(severity: 'success' | 'error', summary: string, detail: string): void {
    this.messageService.add({ severity, summary, detail, life: MENTORSHIP_MENTEE_CONTACT_TOAST_LIFE });
  }

  private initContacts(): Signal<MentorshipMenteeContacts | null> {
    return toSignal(
      toObservable(this.loadRevision).pipe(
        tap(() => {
          this.loading.set(true);
          this.loadFailed.set(false);
        }),
        switchMap(() =>
          this.menteeService.getMenteeApplicationContacts(this.data.applicationId).pipe(
            tap((contacts) => {
              this.loading.set(false);
              this.keepListedRecipients(contacts);
            }),
            catchError(() => {
              this.loading.set(false);
              this.loadFailed.set(true);
              return of(null);
            })
          )
        )
      ),
      { initialValue: null }
    );
  }

  /** After a re-read, drops any chosen recipient that is no longer listed, so a send never names one upstream refuses. */
  private keepListedRecipients(contacts: MentorshipMenteeContacts): void {
    const listed = new Set(contacts.mentors.map((mentor) => mentor.memberId));
    if (contacts.hasProgramAdmin) {
      listed.add(MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE);
    }
    const recipients = this.form.controls.recipients.value;
    const kept = recipients.filter((value) => listed.has(value));
    if (kept.length !== recipients.length) {
      this.form.controls.recipients.setValue(kept);
    }
  }

  private initOptions(): Signal<MentorshipMenteeContactOption[]> {
    return computed(() => {
      const contacts = this.contacts();
      if (!contacts) return [];
      const options: MentorshipMenteeContactOption[] = contacts.mentors.map((mentor) => ({ label: mentor.name, value: mentor.memberId }));
      if (contacts.hasProgramAdmin) {
        options.push({ label: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_LABEL, value: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE });
      }
      return options;
    });
  }

  private initCanSend(): Signal<boolean> {
    return computed(() => {
      const snapshot = this.formSnapshot();
      const message = snapshot.message ?? '';
      return (
        !this.sending() &&
        !this.loading() &&
        this.options().length > 0 &&
        (snapshot.recipients ?? []).length > 0 &&
        message.trim() !== '' &&
        message.length <= MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX
      );
    });
  }
}
