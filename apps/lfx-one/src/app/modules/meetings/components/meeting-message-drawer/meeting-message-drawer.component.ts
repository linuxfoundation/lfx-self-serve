// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, input, model, output, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { RichEditorComponent } from '@components/rich-editor/rich-editor.component';
import {
  MEETING_MESSAGE_BODY_MAX_LENGTH,
  MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS,
  MEETING_MESSAGE_EMPTY_AUDIENCE,
  MEETING_MESSAGE_SUBJECT_MAX_LENGTH,
  MEETING_MESSAGE_TOAST_STYLE_CLASS,
} from '@lfx-one/shared/constants';
import { Meeting, MeetingMessageAudience, MeetingOccurrence, SendMeetingMessageRequest, SendMeetingMessageResponse } from '@lfx-one/shared/interfaces';
import {
  buildMeetingMessageSubject,
  getMeetingMessageErrorText,
  getMeetingMessageOccurrenceOptions,
  getMeetingMessageSendToast,
  htmlClipboardToText,
  isMeetingMessageOutcomeUnknown,
  resolveMeetingMessageOccurrence,
} from '@lfx-one/shared/utils';
import { trimmedRequired } from '@lfx-one/shared/validators';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { DrawerOverlayDirective } from '@shared/directives/drawer-overlay.directive';
import { filter, map, startWith } from 'rxjs';

import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';

/**
 * The organizer's "Message guests" composer (#6840): a side drawer that emails a message to the
 * chosen guests of one meeting date through `POST /api/meetings/:uid/messages`. Every email carries
 * the meeting details; Send goes straight out once a message is written, and the footer says who it is
 * sent as and that each guest gets their own email.
 */
@Component({
  selector: 'lfx-meeting-message-drawer',
  imports: [
    ButtonComponent,
    ConfirmDialogModule,
    DrawerModule,
    DrawerOverlayDirective,
    InputTextComponent,
    MeetingMessageAudienceComponent,
    RichEditorComponent,
  ],
  providers: [ConfirmationService],
  templateUrl: './meeting-message-drawer.component.html',
})
export class MeetingMessageDrawerComponent {
  // === Services ===
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly confirmationService = inject(ConfirmationService);
  private readonly userService = inject(UserService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  // === Inputs ===
  public readonly meeting = input.required<Meeting>();
  /** The date the organizer came from; the composer starts on it, else on the next date. */
  public readonly occurrence = input<MeetingOccurrence | null>(null);
  /** Guests picked on the guest list; when set the message starts addressed to them. */
  public readonly selectedUids = input<string[]>([]);

  // === Outputs ===
  /** A message went out to at least one guest. */
  public readonly sent = output<void>();

  // === Forms ===
  public readonly form = new FormGroup({
    subject: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, trimmedRequired(), Validators.maxLength(MEETING_MESSAGE_SUBJECT_MAX_LENGTH)],
    }),
    body: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(MEETING_MESSAGE_BODY_MAX_LENGTH)] }),
  });

  // === Model Signals ===
  public readonly visible = model<boolean>(false);

  // === Writable Signals ===
  public readonly occurrenceId = signal<string | null>(null);
  public readonly audience = signal<MeetingMessageAudience>(MEETING_MESSAGE_EMPTY_AUDIENCE);
  public readonly sending = signal(false);
  /** Bumped on each opening, so a reply to a send from an earlier opening never touches the new draft. */
  private draftGeneration = 0;
  protected readonly subjectMaxLength = MEETING_MESSAGE_SUBJECT_MAX_LENGTH;
  protected readonly toolbarButtons = MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS;
  private readonly audiencePicker = viewChild(MeetingMessageAudienceComponent);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  // === Computed Signals ===
  protected readonly recipientCount: Signal<number> = computed(() => this.audiencePicker()?.recipientCount() ?? 0);
  protected readonly rosterReady: Signal<boolean> = computed(() => {
    const picker = this.audiencePicker();
    return !!picker && !picker.loading() && !picker.loadFailed();
  });
  protected readonly sendLabel: Signal<string> = computed(() => `Send to ${this.recipientCount()} ${this.recipientCount() === 1 ? 'Person' : 'People'}`);
  /** Whether the message has visible text; spaces and empty paragraphs don't count. */
  protected readonly hasMessage: Signal<boolean> = toSignal(
    this.form.controls.body.valueChanges.pipe(
      startWith(this.form.controls.body.value),
      map((body) => htmlClipboardToText(body).trim().length > 0)
    ),
    { initialValue: false }
  );
  protected readonly canSend: Signal<boolean> = computed(() => this.hasMessage() && this.rosterReady() && this.recipientCount() > 0 && !this.sending());
  protected readonly sender: Signal<{ name: string; email: string }> = computed(() => {
    const user = this.userService.user();
    return { name: user?.name || user?.nickname || 'You', email: user?.email ?? '' };
  });
  /** True once the organizer wrote something worth confirming before it is thrown away. */
  private readonly hasDraft: Signal<boolean> = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => !!this.form.controls.body.value || this.form.controls.subject.dirty)
    ),
    { initialValue: false }
  );

  public constructor() {
    // Each opening starts a fresh draft on the date the organizer came from. A subscription, not an effect, so only an
    // opening resets the form.
    toObservable(this.visible)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.startDraft());
  }

  // === Public Methods ===
  /** Closes the drawer, asking first when there is a draft to lose. */
  public requestClose(): void {
    if (this.sending()) return;
    if (!this.hasDraft()) {
      this.visible.set(false);
      return;
    }
    this.confirmationService.confirm({
      header: 'Discard this message?',
      message: "Your draft won't be saved.",
      acceptLabel: 'Discard',
      rejectLabel: 'Keep Editing',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.discard(),
      reject: () => this.focusHeading(),
    });
  }

  /** Sends straight away: the footer note already says each guest gets their own email. */
  public onSendClick(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (!this.canSend()) return;
    this.send();
  }

  // === Protected Methods ===
  /** Escape asks before closing, and stays inside the composer so the guest list behind it remains open. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.requestClose();
  }

  protected onVisibleChange(visible: boolean): void {
    if (visible) {
      this.visible.set(true);
    } else if (this.visible()) {
      // The drawer also reports a close it was told to make; only a close it started asks about the draft.
      this.requestClose();
    }
  }

  /** Moves focus to the drawer title once it opens, so screen readers start inside it. */
  protected focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  // === Private Methods ===
  /** Drops the draft before closing, so nothing is left to ask about. */
  private discard(): void {
    this.form.reset({ subject: '', body: '' });
    this.visible.set(false);
  }

  private startDraft(): void {
    // The host can close the drawer while a send is in flight (moving to another meeting); its reply no longer owns the form.
    this.draftGeneration += 1;
    this.sending.set(false);
    this.form.enable({ emitEvent: false });
    const options = getMeetingMessageOccurrenceOptions(this.meeting(), undefined, undefined, this.occurrence());
    const selected = this.selectedUids();
    this.occurrenceId.set(resolveMeetingMessageOccurrence(options, this.occurrence()?.occurrence_id)?.value ?? null);
    this.audience.set(
      selected.length ? { ...MEETING_MESSAGE_EMPTY_AUDIENCE, registrant_uids: [...selected] } : { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true }
    );
    this.form.reset({ subject: '', body: '' });
    const start = resolveMeetingMessageOccurrence(options, this.occurrenceId())?.start_time ?? this.meeting().start_time;
    this.form.controls.subject.setValue(buildMeetingMessageSubject(this.meeting().title, start));
  }

  /** Every guest message carries the meeting details. */
  private buildRequest(): SendMeetingMessageRequest {
    const { subject, body } = this.form.getRawValue();
    return {
      occurrence_id: this.occurrenceId(),
      audience: this.audience(),
      subject: subject.trim(),
      body_html: body,
      include_meeting_details: true,
    };
  }

  /** The fields lock while sending: the request already holds their values, so later edits would be lost. */
  private send(): void {
    const request = this.buildRequest();
    const generation = this.draftGeneration;
    // The result toast always shows, so the organizer learns the outcome; only the current opening's form is unlocked or closed.
    const settle = (): boolean => {
      if (generation !== this.draftGeneration) return false;
      this.sending.set(false);
      this.form.enable({ emitEvent: false });
      return true;
    };
    this.sending.set(true);
    this.form.disable({ emitEvent: false });
    this.meetingService.sendMeetingMessage(this.meeting().id, request).subscribe({
      next: (response) => {
        if (settle()) {
          this.onSent(response);
        } else {
          this.messageService.add({ ...getMeetingMessageSendToast(response), life: 8000, styleClass: MEETING_MESSAGE_TOAST_STYLE_CLASS });
        }
      },
      error: (error: unknown) => {
        settle();
        const http = error instanceof HttpErrorResponse ? error : null;
        const status = http?.status ?? 0;
        this.messageService.add({
          severity: 'error',
          summary: isMeetingMessageOutcomeUnknown(status, http?.error?.code) ? 'Message may not have been sent' : "Message wasn't sent",
          detail: getMeetingMessageErrorText('message', status, http?.error?.code, extractFieldOrEnvelopeMessage(error, '')),
          life: 8000,
          styleClass: MEETING_MESSAGE_TOAST_STYLE_CLASS,
        });
      },
    });
  }

  /** Closes and clears the draft only when an email went out or may have; when every one was held back, the draft stays for another try. */
  private onSent(response: SendMeetingMessageResponse): void {
    this.messageService.add({ ...getMeetingMessageSendToast(response), life: 8000, styleClass: MEETING_MESSAGE_TOAST_STYLE_CLASS });
    if (response.sent === 0 && response.uncertain === 0) return;
    if (response.sent > 0) this.sent.emit();
    this.form.reset({ subject: '', body: '' });
    this.visible.set(false);
  }
}
