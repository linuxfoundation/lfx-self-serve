// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  Signal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { ButtonComponent } from '@components/button/button.component';
import { EmailBodyPreviewComponent } from '@components/email-body-preview/email-body-preview.component';
import { InputTextComponent } from '@components/input-text/input-text.component';
import { RichEditorComponent } from '@components/rich-editor/rich-editor.component';
import { ToggleComponent } from '@components/toggle/toggle.component';
import { environment } from '@environments/environment';
import {
  MEETING_MESSAGE_BODY_MAX_LENGTH,
  MEETING_MESSAGE_EDITOR_TOOLBAR_BUTTONS,
  MEETING_MESSAGE_EMPTY_AUDIENCE,
  MEETING_MESSAGE_SUBJECT_MAX_LENGTH,
} from '@lfx-one/shared/constants';
import {
  Meeting,
  MeetingMessageAudience,
  MeetingMessageConfirmSummary,
  MeetingOccurrence,
  SendMeetingMessageRequest,
  SendMeetingMessageResponse,
} from '@lfx-one/shared/interfaces';
import {
  buildMeetingMessagePreviewDetails,
  buildMeetingMessageSubject,
  getMeetingMessageErrorText,
  getMeetingMessageOccurrenceOptions,
  getMeetingMessageSendToast,
  isSameOccurrenceId,
  renderMeetingMessageEmail,
  resolveMeetingMessageOccurrence,
  sanitizeMeetingMessageHtml,
} from '@lfx-one/shared/utils';
import { trimmedRequired } from '@lfx-one/shared/validators';
import { MeetingService } from '@services/meeting.service';
import { UserService } from '@services/user.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { DrawerModule } from 'primeng/drawer';
import { map, startWith } from 'rxjs';

import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';

/**
 * The organizer's "Message guests" composer (#6840): a side drawer that emails a message to the
 * chosen guests of one meeting date through `POST /api/meetings/:uid/messages`.
 */
@Component({
  selector: 'lfx-meeting-message-drawer',
  imports: [
    ButtonComponent,
    ConfirmDialogModule,
    DrawerModule,
    EmailBodyPreviewComponent,
    InputTextComponent,
    MeetingMessageAudienceComponent,
    RichEditorComponent,
    ToggleComponent,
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
    includeDetails: new FormControl(true, { nonNullable: true }),
  });

  // === Model Signals ===
  public readonly visible = model<boolean>(false);

  // === Writable Signals ===
  public readonly occurrenceId = signal<string | null>(null);
  public readonly audience = signal<MeetingMessageAudience>(MEETING_MESSAGE_EMPTY_AUDIENCE);
  public readonly previewing = signal(false);
  public readonly sending = signal(false);
  public readonly testSending = signal(false);
  /** The address the last test went to, shown inline until the next send. */
  public readonly testSentTo = signal<string | null>(null);
  protected readonly confirmSummary = signal<MeetingMessageConfirmSummary | null>(null);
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
  protected readonly canSend: Signal<boolean> = computed(() => this.rosterReady() && this.recipientCount() > 0 && !this.sending() && !this.testSending());
  protected readonly sender: Signal<{ name: string; email: string }> = computed(() => {
    const user = this.userService.user();
    return { name: user?.name || user?.nickname || 'You', email: user?.email ?? '' };
  });
  protected readonly selectedOccurrence: Signal<MeetingOccurrence | null> = computed(() => {
    const id = this.occurrenceId();
    return id ? ((this.meeting().occurrences ?? []).find((occurrence) => isSameOccurrenceId(occurrence.occurrence_id, id)) ?? null) : null;
  });
  protected readonly occurrenceLabel: Signal<string> = computed(() => this.audiencePicker()?.selectedOccurrence()?.label ?? '');
  protected readonly includeDetails: Signal<boolean> = toSignal(
    this.form.controls.includeDetails.valueChanges.pipe(startWith(this.form.controls.includeDetails.value)),
    { initialValue: true }
  );
  /** True once the organizer wrote something worth confirming before it is thrown away. */
  private readonly hasDraft: Signal<boolean> = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => !!this.form.controls.body.value || this.form.controls.subject.dirty)
    ),
    { initialValue: false }
  );
  protected readonly previewHtml: Signal<string> = computed(() => (this.previewing() ? this.renderPreview() : ''));

  public constructor() {
    // Each opening starts a fresh draft on the date the organizer came from.
    effect(() => {
      if (!this.visible()) return;
      untracked(() => this.startDraft());
    });

    // The subject follows the date until the organizer edits it.
    effect(() => {
      const option = this.audiencePicker()?.selectedOccurrence();
      if (!option) return;
      untracked(() => {
        const subject = this.form.controls.subject;
        if (!subject.dirty) subject.setValue(buildMeetingMessageSubject(this.meeting().title, option.start_time));
      });
    });
  }

  // === Public Methods ===
  /** Closes the drawer, asking first when there is a draft to lose. */
  public requestClose(): void {
    if (this.sending()) return;
    if (!this.hasDraft()) {
      this.visible.set(false);
      return;
    }
    this.confirmSummary.set(null);
    this.confirmationService.confirm({
      header: 'Discard this message?',
      message: "Your draft won't be saved.",
      acceptLabel: 'Discard',
      rejectLabel: 'Keep Editing',
      acceptButtonStyleClass: 'p-button-danger p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.visible.set(false),
      reject: () => this.focusHeading(),
    });
  }

  public onSendClick(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.previewing.set(false);
      return;
    }
    if (!this.canSend()) return;

    const count = this.recipientCount();
    this.confirmSummary.set({
      audience: `${this.audiencePicker()?.audienceLabel() ?? ''} · ${count}`,
      date: this.occurrenceLabel(),
      subject: this.form.controls.subject.value.trim(),
    });
    this.confirmationService.confirm({
      header: `Send to ${count} ${count === 1 ? 'person' : 'people'}?`,
      message: "Each guest receives an individual email. This can't be undone.",
      acceptLabel: 'Send',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-sm',
      rejectButtonStyleClass: 'p-button-secondary p-button-sm p-button-outlined',
      accept: () => this.send(false),
      reject: () => this.focusHeading(),
    });
  }

  public onSendTest(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.testSending() || this.sending()) return;
    this.send(true);
  }

  // === Protected Methods ===
  protected togglePreview(): void {
    if (!this.previewing() && this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.previewing.update((previewing) => !previewing);
  }

  /** Escape asks before closing, and stays inside the composer so the guest list behind it remains open. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.requestClose();
  }

  protected onVisibleChange(visible: boolean): void {
    if (visible) {
      this.visible.set(true);
    } else {
      this.requestClose();
    }
  }

  /** Moves focus to the drawer title once it opens, so screen readers start inside it. */
  protected focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  // === Private Methods ===
  private startDraft(): void {
    const options = getMeetingMessageOccurrenceOptions(this.meeting());
    const selected = this.selectedUids();
    this.occurrenceId.set(resolveMeetingMessageOccurrence(options, this.occurrence()?.occurrence_id)?.value ?? null);
    this.audience.set(
      selected.length ? { ...MEETING_MESSAGE_EMPTY_AUDIENCE, registrant_uids: [...selected] } : { ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true }
    );
    this.form.reset({ subject: '', body: '', includeDetails: true });
    const start = resolveMeetingMessageOccurrence(options, this.occurrenceId())?.start_time ?? this.meeting().start_time;
    this.form.controls.subject.setValue(buildMeetingMessageSubject(this.meeting().title, start));
    this.previewing.set(false);
    this.testSentTo.set(null);
    this.confirmSummary.set(null);
  }

  private buildRequest(test: boolean): SendMeetingMessageRequest {
    const { subject, body, includeDetails } = this.form.getRawValue();
    return {
      occurrence_id: this.occurrenceId(),
      audience: this.audience(),
      subject: subject.trim(),
      body_html: body,
      include_meeting_details: includeDetails,
      ...(test ? { test: true } : {}),
    };
  }

  private send(test: boolean): void {
    const busy = test ? this.testSending : this.sending;
    busy.set(true);
    this.testSentTo.set(null);
    this.meetingService.sendMeetingMessage(this.meeting().id, this.buildRequest(test)).subscribe({
      next: (response) => {
        busy.set(false);
        if (test) {
          this.onTestSent(response);
        } else {
          this.onSent(response);
        }
      },
      error: (error: unknown) => {
        busy.set(false);
        const http = error instanceof HttpErrorResponse ? error : null;
        this.messageService.add({
          severity: 'error',
          summary: test ? "Test wasn't sent" : "Message wasn't sent",
          detail: getMeetingMessageErrorText('message', http?.status ?? 0, http?.error?.code, http?.error?.message),
          life: 8000,
        });
      },
    });
  }

  private onTestSent(response: SendMeetingMessageResponse): void {
    if (response.sent > 0) {
      this.testSentTo.set(this.sender().email || 'your email address');
      return;
    }
    this.messageService.add({
      severity: 'warn',
      summary: "Test wasn't confirmed",
      detail: "We couldn't confirm the test email was delivered. Check your inbox.",
    });
  }

  private onSent(response: SendMeetingMessageResponse): void {
    this.messageService.add({ ...getMeetingMessageSendToast(response), life: 8000 });
    this.sent.emit();
    this.form.reset({ subject: '', body: '', includeDetails: true });
    this.visible.set(false);
  }

  private renderPreview(): string {
    const { subject, body, includeDetails } = this.form.getRawValue();
    const sender = this.sender();
    return renderMeetingMessageEmail(
      {
        subject: subject.trim(),
        body_html: sanitizeMeetingMessageHtml(body),
        organizer_name: sender.name,
        organizer_email: sender.email || null,
        meeting: includeDetails ? buildMeetingMessagePreviewDetails(this.meeting(), this.selectedOccurrence(), environment.urls.home) : null,
      },
      undefined,
      { include_logo: false }
    ).html;
  }
}
