// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, Signal, signal, TemplateRef, viewChild, WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { MEETING_MESSAGE_BODY_MAX_LENGTH, MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS, MEETING_MESSAGE_SUBJECT_MAX_LENGTH } from '@lfx-one/shared/constants';
import { SendMeetingMessageRequest } from '@lfx-one/shared/interfaces';
import { MEETING_MESSAGE_DIALOG_WIDTH } from '@lfx-one/shared/constants/meeting-message-redesign.constants';
import {
  getMeetingMessageDefaultSubject,
  getMeetingMessageErrorDescription,
  getMeetingMessageSendToast,
  hasMeetingMessageBodyText,
} from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { RichEditorComponent } from '@shared/components/rich-editor/rich-editor.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { finalize, firstValueFrom, map } from 'rxjs';

import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';
import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';
import { MeetingMessageAudienceState, provideMeetingMessageAudienceState } from './meeting-message-audience.state';

/**
 * Message Guests (#6840): the organizer writes one email to a chosen audience of the date the dialog was opened for and sends it.
 * Every email carries the meeting details. Opened by `MeetingMessageDialogsService`.
 * @description The dialog stays open while sending and after an error, so the draft is never lost; a draft is only dismissed after
 * the organizer agrees to discard it. Send stays disabled until a message is written; the footer says each guest gets their own email.
 */
@Component({
  selector: 'lfx-meeting-message-dialog',
  imports: [MeetingDialogContextComponent, MeetingMessageAudienceComponent, RichEditorComponent, UiButtonComponent, UiInputComponent, UiModalComponent],
  templateUrl: './meeting-message-dialog.component.html',
  providers: [provideMeetingMessageAudienceState()],
})
export class MeetingMessageDialogComponent {
  private readonly dialogRef = inject(DialogRef);
  private readonly meetingService = inject(MeetingService);
  private readonly userService = inject(UserService);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly discardDialog = viewChild.required<TemplateRef<unknown>>('discardDialog');
  protected readonly state = inject(MeetingMessageAudienceState);

  protected readonly form = new FormGroup({ body: new FormControl('', { nonNullable: true }) });

  protected readonly sending = signal(false);
  /** Set once a send was attempted, so required fields show their errors from then on. */
  protected readonly attempted = signal(false);
  private readonly subjectEdited = signal(false);
  /** The open discard prompt's answer, so a second close request waits on the same prompt instead of stacking another. */
  private discardAnswer: Promise<boolean> | null = null;

  protected readonly dialogWidth = MEETING_MESSAGE_DIALOG_WIDTH;
  protected readonly subjectMax = MEETING_MESSAGE_SUBJECT_MAX_LENGTH;
  protected readonly toolbarButtons = MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS;
  /** Prefilled with the meeting title and date. */
  protected readonly subject: WritableSignal<string> = signal(this.defaultSubject());
  private readonly body: Signal<string> = toSignal(this.form.controls.body.valueChanges, { initialValue: '' });
  protected readonly organizerName: Signal<string> = computed(() => this.userService.user()?.name || this.userService.viewerUsername() || 'You');
  protected readonly organizerEmail: Signal<string | null> = computed(() => this.userService.user()?.email || null);
  protected readonly subjectError: Signal<string> = this.initSubjectError();
  protected readonly bodyError: Signal<string> = this.initBodyError();
  protected readonly peopleLabel: Signal<string> = computed(() => `Send to ${this.state.count()} ${this.state.count() === 1 ? 'Person' : 'People'}`);
  protected readonly hasMessage: Signal<boolean> = computed(() => hasMeetingMessageBodyText(this.body()));
  protected readonly canSend: Signal<boolean> = computed(
    () =>
      this.hasMessage() && this.subject().trim().length <= MEETING_MESSAGE_SUBJECT_MAX_LENGTH && this.state.ready() && this.state.count() > 0 && !this.sending()
  );

  /** Escape, the backdrop and Close: refused while sending, and a draft is only dismissed after the organizer agrees to discard it. */
  public async requestClose(): Promise<void> {
    // The dialog may have gone while the discard prompt was up; a late answer then has nothing to close.
    if ((await this.canClose()) && !this.destroyRef.destroyed) this.dialogRef.close();
  }

  public canClose(): boolean | Promise<boolean> {
    if (this.sending()) return false;
    if (!this.subjectEdited() && !this.hasMessage()) return true;
    if (this.discardAnswer) return this.discardAnswer;
    const ref = this.modal.open<boolean>(this.discardDialog(), { role: 'alertdialog', describedBy: true });
    // The prompt belongs to this dialog: it goes when the dialog does, and the draft is then kept, not discarded.
    const closePrompt = this.destroyRef.onDestroy(() => ref.close(false));
    this.discardAnswer = firstValueFrom(ref.closed.pipe(map((discard) => discard === true))).finally(() => {
      closePrompt();
      this.discardAnswer = null;
    });
    return this.discardAnswer;
  }

  protected editSubject(value: string): void {
    this.subjectEdited.set(true);
    this.subject.set(value);
  }

  /** Cancel in the footer: the same as Close, so a draft still asks before it is discarded. */
  protected cancel(): void {
    void this.requestClose();
  }

  protected send(): void {
    this.attempted.set(true);
    if (!this.canSend() || this.subjectError() || this.bodyError()) return;
    this.sending.set(true);
    this.meetingService
      .sendMeetingMessage(this.state.data.meeting.id, this.request())
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (response) => {
          this.toast.show(getMeetingMessageSendToast(response));
          // Nobody got it: keep the draft and the guest list's selection so the organizer can try again.
          if (response.sent === 0 && response.uncertain === 0) return;
          if (response.sent > 0) this.state.data.onSent?.();
          this.dialogRef.close();
        },
        error: (error: unknown) => this.showFailure(error),
      });
  }

  private defaultSubject(): string {
    const occurrence = this.state.occurrence();
    return getMeetingMessageDefaultSubject(occurrence?.title ?? this.state.data.meeting.title, occurrence?.startTime ?? '');
  }

  private initSubjectError(): Signal<string> {
    return computed(() => {
      const subject = this.subject().trim();
      if (subject.length > MEETING_MESSAGE_SUBJECT_MAX_LENGTH) return `Keep the subject under ${MEETING_MESSAGE_SUBJECT_MAX_LENGTH} characters`;
      return this.attempted() && !subject ? 'Enter a subject' : '';
    });
  }

  private initBodyError(): Signal<string> {
    return computed(() => {
      if (this.body().length > MEETING_MESSAGE_BODY_MAX_LENGTH) return 'This message is too long. Shorten it and try again.';
      return this.attempted() && !this.hasMessage() ? 'Write a message' : '';
    });
  }

  /** Every guest message carries the meeting details, so the request always asks for them. */
  private request(): SendMeetingMessageRequest {
    return {
      occurrence_id: this.state.occurrenceId(),
      audience: this.state.audience(),
      subject: this.subject().trim(),
      body_html: this.body(),
      include_meeting_details: true,
    };
  }

  private showFailure(error: unknown): void {
    const http = error instanceof HttpErrorResponse ? error : null;
    const status = http?.status ?? 0;
    this.showError('Error', getMeetingMessageErrorDescription(status, extractFieldOrEnvelopeMessage(error, ''), 'message', http?.error?.code));
  }

  private showError(message: string, description: string): void {
    if (this.destroyRef.destroyed) return;
    this.toast.show({ variant: 'error', position: 'bottom-center', message, description });
  }
}
