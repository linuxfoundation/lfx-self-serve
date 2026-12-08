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
import { ButtonComponent } from '@components/button/button.component';
import { MEETING_MESSAGE_EMPTY_AUDIENCE } from '@lfx-one/shared/constants';
import { Meeting, MeetingMessageAudience, MeetingOccurrence, ResendMeetingInvitesResponse } from '@lfx-one/shared/interfaces';
import {
  getMeetingInviteResendToast,
  getMeetingMessageErrorText,
  getMeetingMessageOccurrenceOptions,
  isMeetingInviteResponsesEnabled,
  resolveMeetingMessageOccurrence,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { MessageService } from 'primeng/api';
import { DrawerModule } from 'primeng/drawer';

import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';

/**
 * The organizer's bulk "Resend invite" drawer (#6840): resends the original meeting invitation to
 * the chosen guests of one date through `POST /api/meetings/:uid/registrants/resend`.
 */
@Component({
  selector: 'lfx-meeting-resend-invites-drawer',
  imports: [ButtonComponent, DrawerModule, MeetingMessageAudienceComponent],
  templateUrl: './meeting-resend-invites-drawer.component.html',
})
export class MeetingResendInvitesDrawerComponent {
  // === Services ===
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly injector = inject(Injector);

  // === Inputs ===
  public readonly meeting = input.required<Meeting>();
  /** The date the organizer came from; the drawer starts on it, else on the next date. */
  public readonly occurrence = input<MeetingOccurrence | null>(null);
  /** Guests picked on the guest list; when set the resend starts addressed to them. */
  public readonly selectedUids = input<string[]>([]);

  // === Outputs ===
  /** At least one invitation was resent. */
  public readonly resent = output<void>();

  // === Model Signals ===
  public readonly visible = model<boolean>(false);

  // === Writable Signals ===
  public readonly occurrenceId = signal<string | null>(null);
  public readonly audience = signal<MeetingMessageAudience>(MEETING_MESSAGE_EMPTY_AUDIENCE);
  public readonly sending = signal(false);
  private readonly audiencePicker = viewChild(MeetingMessageAudienceComponent);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  // === Computed Signals ===
  protected readonly recipientCount: Signal<number> = computed(() => this.audiencePicker()?.recipientCount() ?? 0);
  protected readonly rosterReady: Signal<boolean> = computed(() => {
    const picker = this.audiencePicker();
    return !!picker && !picker.loading() && !picker.loadFailed();
  });
  protected readonly canSend: Signal<boolean> = computed(() => this.rosterReady() && this.recipientCount() > 0 && !this.sending());
  protected readonly sendLabel: Signal<string> = computed(
    () => `Resend Invite to ${this.recipientCount()} ${this.recipientCount() === 1 ? 'Person' : 'People'}`
  );

  public constructor() {
    // Each opening starts on the date the organizer came from, addressed to the picked guests or to everyone still awaiting.
    effect(() => {
      if (!this.visible()) return;
      untracked(() => this.reset());
    });
  }

  // === Public Methods ===
  public close(): void {
    if (this.sending()) return;
    this.visible.set(false);
  }

  public onResend(): void {
    if (!this.canSend()) return;
    this.sending.set(true);
    this.meetingService.resendMeetingInvites(this.meeting().id, { occurrence_id: this.occurrenceId(), audience: this.audience() }).subscribe({
      next: (response: ResendMeetingInvitesResponse) => {
        this.sending.set(false);
        this.messageService.add({ ...getMeetingInviteResendToast(response), life: 8000 });
        this.resent.emit();
        this.visible.set(false);
      },
      error: (error: unknown) => {
        this.sending.set(false);
        const http = error instanceof HttpErrorResponse ? error : null;
        this.messageService.add({
          severity: 'error',
          summary: "Invites weren't resent",
          detail: getMeetingMessageErrorText('resend', http?.status ?? 0, http?.error?.code, http?.error?.message),
          life: 8000,
        });
      },
    });
  }

  // === Protected Methods ===
  /** Escape closes only this drawer, leaving the guest list underneath open. */
  protected onEscape(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  protected onVisibleChange(visible: boolean): void {
    if (visible) {
      this.visible.set(true);
    } else {
      this.close();
    }
  }

  protected focusHeading(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  // === Private Methods ===
  private reset(): void {
    const options = getMeetingMessageOccurrenceOptions(this.meeting());
    const selected = this.selectedUids();
    this.occurrenceId.set(resolveMeetingMessageOccurrence(options, this.occurrence()?.occurrence_id)?.value ?? null);
    if (selected.length) {
      this.audience.set({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, registrant_uids: [...selected] });
    } else if (isMeetingInviteResponsesEnabled(this.meeting())) {
      this.audience.set({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, responses: ['pending'] });
    } else {
      this.audience.set({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true });
    }
  }
}
