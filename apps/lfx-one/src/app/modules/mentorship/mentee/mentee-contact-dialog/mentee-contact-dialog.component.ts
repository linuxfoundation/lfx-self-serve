// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, signal, Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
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
  MENTORSHIP_MENTEE_CONTACT_MENTOR_ROLE,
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
  MENTORSHIP_MENTEE_CONTACT_TOO_SOON,
  MENTORSHIP_MENTEE_CONTACT_UNAVAILABLE,
  MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_DETAIL,
  MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_STATUSES,
  MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_SUMMARY,
} from '@lfx-one/shared/constants';
import { MentorshipMenteeContactDialogData, MentorshipMenteeContactOption, MentorshipMenteeContacts } from '@lfx-one/shared/interfaces';
import { codePointLength } from '@lfx-one/shared/utils';
import { MentorshipMenteeService } from '@services/mentorship-mentee.service';
import { MessageService } from 'primeng/api';
import { DynamicDialogConfig, DynamicDialogRef } from 'primeng/dynamicdialog';
import { catchError, finalize, of, switchMap, tap } from 'rxjs';

/**
 * Lets an accepted or graduated mentee email their program's approved mentors and/or its Program Admin
 * (lfx-mentorship#509). The recipients come from upstream each time the dialog opens: "Program Admin" first, with
 * no name, then each mentor as "name (Mentor)"; no email address is ever shown. Nothing is pre-selected, and Send needs a recipient
 * and a message. With nobody to contact it shows the Support line instead of the form.
 *
 * The dialog sends the message itself and toasts the outcome. Success closes it with `true`. A 404 or 409, on the
 * contacts read or the send, means the application changed: it toasts that, re-reads the applications and closes. A
 * 400 on the send means the recipients changed: it re-reads them and keeps the message. A lost connection or timeout
 * leaves delivery unknown: it warns that the message may have gone and closes, rather than inviting a duplicate. A 429
 * (one message per application every 2 minutes) and any other failure keep the dialog open. The message length counts
 * the trimmed message in code points, as the BFF and upstream do.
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
  /** Set once the dialog is gone (closed, or dismissed mid-send), so a send that lands afterwards does not close it again. */
  private closed = false;

  protected readonly contacts: Signal<MentorshipMenteeContacts | null> = this.initContacts();
  private readonly formSnapshot = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** The Program Admin by role only, then each mentor as "name (Mentor)". */
  protected readonly options: Signal<MentorshipMenteeContactOption[]> = this.initOptions();
  protected readonly nobodyToContact = computed(() => this.contacts() !== null && this.options().length === 0);
  protected readonly messageLength = computed(() => codePointLength((this.formSnapshot().message ?? '').trim()));
  protected readonly messageTooLong = computed(() => this.messageLength() > MENTORSHIP_MENTEE_CONTACT_MESSAGE_MAX);
  protected readonly canSend: Signal<boolean> = this.initCanSend();

  public constructor() {
    inject(DestroyRef).onDestroy(() => (this.closed = true));
  }

  /**
   * Sends the message. The send is never cancelled by the dialog going away (no `takeUntilDestroyed`): aborting it
   * would leave the mentee unsure whether the email went out, and a retry would email the recipients twice. A send that
   * lands after a dismissal still toasts its outcome.
   */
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
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: () => {
          this.toast('success', MENTORSHIP_MENTEE_CONTACT_SUCCESS_SUMMARY, MENTORSHIP_MENTEE_CONTACT_SUCCESS_DETAIL);
          this.close(true);
        },
        error: (err: HttpErrorResponse) => this.onSendError(err),
      });
  }

  protected onRetry(): void {
    this.loadRevision.update((revision) => revision + 1);
  }

  protected onCancel(): void {
    this.close();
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
            catchError((err: HttpErrorResponse) => {
              this.loading.set(false);
              if (!this.closeIfStale(err)) {
                this.loadFailed.set(true);
              }
              return of(null);
            })
          )
        )
      ),
      { initialValue: null }
    );
  }

  private initOptions(): Signal<MentorshipMenteeContactOption[]> {
    return computed(() => {
      const contacts = this.contacts();
      if (!contacts) return [];
      const mentors: MentorshipMenteeContactOption[] = contacts.mentors.map((mentor) => ({
        label: `${mentor.name} (${MENTORSHIP_MENTEE_CONTACT_MENTOR_ROLE})`,
        value: mentor.memberId,
      }));
      if (!contacts.hasProgramAdmin) return mentors;
      return [{ label: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_LABEL, value: MENTORSHIP_MENTEE_CONTACT_PROGRAM_ADMIN_VALUE }, ...mentors];
    });
  }

  private initCanSend(): Signal<boolean> {
    return computed(() => {
      const snapshot = this.formSnapshot();
      return (
        !this.sending() &&
        !this.loading() &&
        this.options().length > 0 &&
        (snapshot.recipients ?? []).length > 0 &&
        (snapshot.message ?? '').trim() !== '' &&
        !this.messageTooLong()
      );
    });
  }

  private onSendError(err: HttpErrorResponse): void {
    const code = (err.error as { code?: string } | null | undefined)?.code;

    if (err.status === 403 && code === MENTORSHIP_IMPERSONATION_READ_ONLY_ERROR_CODE) {
      this.toast('error', MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY, serverAuthoredMessage(err, MENTORSHIP_MENTEE_CONTACT_ERROR_FALLBACK));
      return;
    }
    if (this.closeIfStale(err)) {
      return;
    }
    if (this.deliveryUnconfirmed(err)) {
      this.toast('warn', MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_SUMMARY, MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_DETAIL);
      this.close();
      return;
    }
    if (err.status === 429) {
      this.toast('error', MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY, MENTORSHIP_MENTEE_CONTACT_TOO_SOON);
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

  /** A 404 or 409 means the application changed: say so, re-read the applications and close. Reports whether it did. */
  private closeIfStale(err: HttpErrorResponse): boolean {
    const staleMessage = MENTORSHIP_MENTEE_CONTACT_STALE_ERROR_MESSAGES[err.status];
    if (!staleMessage) return false;
    this.toast('error', MENTORSHIP_MENTEE_CONTACT_ERROR_SUMMARY, staleMessage);
    this.menteeService.clearMenteeCaches();
    this.close();
    return true;
  }

  /** No response, a gateway timeout, or a BFF transport failure: the email may or may not have gone. */
  private deliveryUnconfirmed(err: HttpErrorResponse): boolean {
    const transport = (err.error as { transport?: boolean } | null | undefined)?.transport === true;
    return transport || MENTORSHIP_MENTEE_CONTACT_UNCONFIRMED_STATUSES.includes(err.status);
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

  private close(result?: true): void {
    if (this.closed) return;
    this.closed = true;
    if (result) {
      this.dialogRef.close(result);
    } else {
      this.dialogRef.close();
    }
  }

  private toast(severity: 'success' | 'warn' | 'error', summary: string, detail: string): void {
    this.messageService.add({ severity, summary, detail, life: MENTORSHIP_MENTEE_CONTACT_TOAST_LIFE });
  }
}
