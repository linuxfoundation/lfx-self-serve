// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, input, model, output, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { MEETING_MESSAGE_EMPTY_AUDIENCE, MEETING_MESSAGE_TOAST_STYLE_CLASS } from '@lfx-one/shared/constants';
import { Meeting, MeetingMessageAudience, MeetingOccurrence, ResendMeetingInvitesResponse } from '@lfx-one/shared/interfaces';
import {
  getMeetingInviteResendToast,
  getMeetingMessageErrorText,
  getMeetingMessageOccurrenceOptions,
  isMeetingMessageOutcomeUnknown,
  resolveMeetingMessageOccurrence,
} from '@lfx-one/shared/utils';
import { MeetingService } from '@services/meeting.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { MessageService } from 'primeng/api';
import { DialogModule } from 'primeng/dialog';
import { filter } from 'rxjs';

import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';

/**
 * The organizer's bulk "Resend invites" confirmation dialog (#6840): resends the original meeting
 * invitation to the chosen guests of the shown date through `POST /api/meetings/:uid/registrants/resend`.
 */
@Component({
  selector: 'lfx-meeting-resend-invites-dialog',
  imports: [ButtonComponent, DialogModule, MeetingMessageAudienceComponent],
  templateUrl: './meeting-resend-invites-dialog.component.html',
})
export class MeetingResendInvitesDialogComponent {
  // === Services ===
  private readonly meetingService = inject(MeetingService);
  private readonly messageService = inject(MessageService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  // === Inputs ===
  public readonly meeting = input.required<Meeting>();
  /** The date the organizer came from; the resend is for it, else for the next date. */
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
  /** Bumped on each opening, so a reply to a resend from an earlier opening never closes the new one. */
  private generation = 0;
  private readonly audiencePicker = viewChild(MeetingMessageAudienceComponent);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  // === Computed Signals ===
  protected readonly recipientCount: Signal<number> = computed(() => this.audiencePicker()?.recipientCount() ?? 0);
  protected readonly rosterReady: Signal<boolean> = computed(() => {
    const picker = this.audiencePicker();
    return !!picker && !picker.loading() && !picker.loadFailed();
  });
  protected readonly canSend: Signal<boolean> = computed(() => this.rosterReady() && this.recipientCount() > 0 && !this.sending());
  protected readonly sendLabel: Signal<string> = computed(() => `Resend to ${this.recipientCount()} ${this.recipientCount() === 1 ? 'Person' : 'People'}`);

  public constructor() {
    // Each opening starts on the date the organizer came from, addressed to the picked guests or to all guests.
    toObservable(this.visible)
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.reset());
  }

  // === Public Methods ===
  public close(): void {
    if (this.sending()) return;
    this.visible.set(false);
  }

  public onResend(): void {
    if (!this.canSend()) return;
    const generation = this.generation;
    // The result toast always shows; only the current opening is unlocked or closed.
    const settle = (): boolean => {
      if (generation !== this.generation) return false;
      this.sending.set(false);
      return true;
    };
    this.sending.set(true);
    this.meetingService.resendMeetingInvites(this.meeting().id, { occurrence_id: this.occurrenceId(), audience: this.audience() }).subscribe({
      next: (response: ResendMeetingInvitesResponse) => {
        this.messageService.add({ ...getMeetingInviteResendToast(response), life: 8000, styleClass: MEETING_MESSAGE_TOAST_STYLE_CLASS });
        if (!settle()) return;
        // Like the message composer: stays open only when none can have gone out, and clears the guest selection only once an
        // invitation was confirmed resent.
        if (response.sent === 0 && response.uncertain === 0) return;
        if (response.sent > 0) this.resent.emit();
        this.visible.set(false);
      },
      error: (error: unknown) => {
        settle();
        const http = error instanceof HttpErrorResponse ? error : null;
        const status = http?.status ?? 0;
        this.messageService.add({
          severity: 'error',
          summary: isMeetingMessageOutcomeUnknown(status, http?.error?.code) ? 'Invites may not have been resent' : "Invites weren't resent",
          detail: getMeetingMessageErrorText('resend', status, http?.error?.code, extractFieldOrEnvelopeMessage(error, '')),
          life: 8000,
          styleClass: MEETING_MESSAGE_TOAST_STYLE_CLASS,
        });
      },
    });
  }

  // === Protected Methods ===
  /** Escape closes only this dialog, leaving the guest list underneath open. */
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
    // The host can close the dialog while a resend is in flight (moving to another meeting); its reply no longer owns this opening.
    this.generation += 1;
    this.sending.set(false);
    const options = getMeetingMessageOccurrenceOptions(this.meeting(), undefined, undefined, this.occurrence());
    const selected = this.selectedUids();
    this.occurrenceId.set(resolveMeetingMessageOccurrence(options, this.occurrence()?.occurrence_id)?.value ?? null);
    if (selected.length) {
      this.audience.set({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, registrant_uids: [...selected] });
    } else {
      this.audience.set({ ...MEETING_MESSAGE_EMPTY_AUDIENCE, all: true });
    }
  }
}
