// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, linkedSignal, Signal, signal, TemplateRef, untracked, viewChild, WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup } from '@angular/forms';
import { environment } from '@environments/environment';
import { MEETING_MESSAGE_BODY_MAX_LENGTH, MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS, MEETING_MESSAGE_SUBJECT_MAX_LENGTH } from '@lfx-one/shared/constants';
import { RenderedEmail, SendMeetingMessageRequest } from '@lfx-one/shared/interfaces';
import { MeetingMessageOccurrenceOption } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { renderMeetingMessageEmail, sanitizeMeetingMessageHtml } from '@lfx-one/shared/utils';
import {
  formatMeetingMessageGuests,
  getMeetingMessageDefaultSubject,
  getMeetingMessageErrorDescription,
  getMeetingMessagePreviewDetails,
  getMeetingMessageSendToast,
  hasMeetingMessageBodyText,
} from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { EmailBodyPreviewComponent } from '@shared/components/email-body-preview/email-body-preview.component';
import { RichEditorComponent } from '@shared/components/rich-editor/rich-editor.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiInputComponent } from '@shared/uikit/input/input.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiModalService } from '@shared/uikit/modal/modal.service';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { filter, finalize, firstValueFrom, map, take } from 'rxjs';

import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';
import { MeetingMessageOccurrenceComponent } from '../meeting-message-occurrence/meeting-message-occurrence.component';
import { MeetingMessageAudienceState, provideMeetingMessageAudienceState } from './meeting-message-audience.state';

/**
 * Message Guests (#6840): the organizer writes one email to a chosen audience of an upcoming date, previews it as the server renders
 * it, sends a test to themselves, and sends after a confirmation. Opened by `MeetingMessageDrawersService`.
 * @description The drawer stays open while sending and after an error, so the draft is never lost; a draft is only dismissed after
 * the organizer agrees to discard it.
 */
@Component({
  selector: 'lfx-meeting-message-drawer',
  imports: [
    EmailBodyPreviewComponent,
    MeetingMessageAudienceComponent,
    MeetingMessageOccurrenceComponent,
    RichEditorComponent,
    UiButtonComponent,
    UiDrawerComponent,
    UiInputComponent,
    UiModalComponent,
    UiToggleComponent,
  ],
  templateUrl: './meeting-message-drawer.component.html',
  providers: [provideMeetingMessageAudienceState('message')],
})
export class MeetingMessageDrawerComponent {
  private readonly dialogRef = inject(DialogRef);
  private readonly meetingService = inject(MeetingService);
  private readonly userService = inject(UserService);
  private readonly modal = inject(UiModalService);
  private readonly toast = inject(UiToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = viewChild.required<TemplateRef<unknown>>('confirmDialog');
  private readonly discardDialog = viewChild.required<TemplateRef<unknown>>('discardDialog');
  protected readonly state = inject(MeetingMessageAudienceState);

  protected readonly form = new FormGroup({ body: new FormControl('', { nonNullable: true }) });

  protected readonly includeDetails = signal(true);
  protected readonly view = signal<'edit' | 'preview'>('edit');
  protected readonly sending = signal(false);
  protected readonly testing = signal(false);
  /** Set once a send or test was attempted, so required fields show their errors from then on. */
  protected readonly attempted = signal(false);
  protected readonly testSentTo = signal<string | null>(null);
  private readonly subjectEdited = signal(false);

  protected readonly subjectMax = MEETING_MESSAGE_SUBJECT_MAX_LENGTH;
  protected readonly toolbarButtons = MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS;
  /** Prefilled from the chosen date, and again when the date changes until the organizer edits it. */
  protected readonly subject: WritableSignal<string> = this.initSubject();
  private readonly body: Signal<string> = toSignal(this.form.controls.body.valueChanges, { initialValue: '' });
  protected readonly organizerName: Signal<string> = computed(() => this.userService.user()?.name || this.userService.viewerUsername() || 'You');
  protected readonly organizerEmail: Signal<string | null> = computed(() => this.userService.user()?.email || null);
  protected readonly subjectError: Signal<string> = this.initSubjectError();
  protected readonly bodyError: Signal<string> = this.initBodyError();
  protected readonly peopleLabel: Signal<string> = computed(() => `Send to ${this.state.count()} ${this.state.count() === 1 ? 'Person' : 'People'}`);
  protected readonly confirmHeading: Signal<string> = computed(() => `Send to ${this.state.count()} ${this.state.count() === 1 ? 'person' : 'people'}?`);
  protected readonly canSend: Signal<boolean> = computed(() => this.state.ready() && this.state.count() > 0 && !this.sending());
  protected readonly preview: Signal<RenderedEmail> = this.initPreview();

  /** Called by `MeetingMessageDrawersService` before Escape, the backdrop or Close dismiss the drawer. */
  public canClose(): boolean | Promise<boolean> {
    if (this.sending() || this.testing()) return false;
    if (!this.subjectEdited() && !hasMeetingMessageBodyText(this.body())) return true;
    const ref = this.modal.open<boolean>(this.discardDialog(), { role: 'alertdialog', describedBy: true });
    return firstValueFrom(ref.closed.pipe(map((discard) => discard === true)));
  }

  protected editSubject(value: string): void {
    this.subjectEdited.set(true);
    this.subject.set(value);
  }

  protected showPreview(): void {
    this.view.set('preview');
  }

  protected backToEdit(): void {
    this.view.set('edit');
  }

  protected guests(count: number): string {
    return formatMeetingMessageGuests(count);
  }

  protected sendTest(): void {
    this.attempted.set(true);
    if (this.testing() || this.sending() || this.subjectError() || this.bodyError()) return;
    this.testing.set(true);
    this.testSentTo.set(null);
    this.meetingService
      .sendMeetingMessage(this.state.data.meeting.id, this.request(true))
      .pipe(finalize(() => this.testing.set(false)))
      .subscribe({
        next: (response) => {
          if (response.sent > 0) {
            this.testSentTo.set(this.organizerEmail() ?? 'your email address');
          } else {
            this.showError('Test not confirmed', 'We could not confirm the test was delivered. Check your inbox before trying again.');
          }
        },
        error: (error: unknown) => this.showFailure(error),
      });
  }

  protected confirmSend(): void {
    this.attempted.set(true);
    if (!this.canSend() || this.subjectError() || this.bodyError()) return;
    this.modal
      .open<boolean>(this.confirmDialog(), { role: 'alertdialog', describedBy: true })
      .closed.pipe(take(1), filter(Boolean))
      .subscribe(() => this.send());
  }

  private initSubject(): WritableSignal<string> {
    return linkedSignal<MeetingMessageOccurrenceOption | null, string>({
      source: () => this.state.occurrence(),
      computation: (occurrence, previous) => {
        if (previous && untracked(this.subjectEdited)) return previous.value;
        return occurrence ? getMeetingMessageDefaultSubject(occurrence.title, occurrence.startTime) : this.state.data.meeting.title;
      },
    });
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
      return this.attempted() && !hasMeetingMessageBodyText(this.body()) ? 'Write a message' : '';
    });
  }

  private initPreview(): Signal<RenderedEmail> {
    return computed(() => {
      const occurrence = this.state.occurrence();
      return renderMeetingMessageEmail(
        {
          subject: this.subject().trim(),
          body_html: sanitizeMeetingMessageHtml(this.body()),
          organizer_name: this.organizerName(),
          organizer_email: this.organizerEmail(),
          meeting: this.includeDetails() && occurrence ? getMeetingMessagePreviewDetails(this.state.data.meeting, occurrence, environment.urls.home) : null,
        },
        undefined,
        { include_logo: false }
      );
    });
  }

  private send(): void {
    if (this.sending()) return;
    this.sending.set(true);
    this.meetingService
      .sendMeetingMessage(this.state.data.meeting.id, this.request(false))
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (response) => {
          this.toast.show(getMeetingMessageSendToast(response));
          this.state.data.onSent?.();
          this.dialogRef.close();
        },
        error: (error: unknown) => this.showFailure(error),
      });
  }

  private request(test: boolean): SendMeetingMessageRequest {
    return {
      occurrence_id: this.state.occurrenceId(),
      audience: this.state.audience(),
      subject: this.subject().trim(),
      body_html: this.body(),
      include_meeting_details: this.includeDetails(),
      ...(test ? { test: true } : {}),
    };
  }

  private showFailure(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    const message = extractFieldOrEnvelopeMessage(error, 'The message could not be sent. Please try again.');
    this.showError(status === 502 ? 'Message not sent' : 'Error', getMeetingMessageErrorDescription(status, message, 'message'));
  }

  private showError(message: string, description: string): void {
    if (this.destroyRef.destroyed) return;
    this.toast.show({ variant: 'error', position: 'bottom-center', message, description });
  }
}
