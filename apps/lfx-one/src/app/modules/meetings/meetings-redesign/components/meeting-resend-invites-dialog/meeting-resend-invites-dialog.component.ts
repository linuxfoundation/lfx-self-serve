// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, Signal, signal } from '@angular/core';
import { getMeetingInviteResendToast, getMeetingMessageErrorDescription } from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiModalComponent } from '@shared/uikit/modal/modal.component';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { finalize } from 'rxjs';

import { MeetingDialogContextComponent } from '../meeting-dialog-context/meeting-dialog-context.component';
import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';
import { MeetingMessageAudienceState, provideMeetingMessageAudienceState } from '../meeting-message-dialog/meeting-message-audience.state';

/**
 * Resend Invites (#6840): resends the original meeting invitation to a chosen audience of the date the dialog was opened for, by
 * default everyone. Opened by `MeetingMessageDialogsService`; the dialog is itself the confirmation, since a
 * resend repeats an email guests already got.
 */
@Component({
  selector: 'lfx-meeting-resend-invites-dialog',
  imports: [MeetingDialogContextComponent, MeetingMessageAudienceComponent, UiButtonComponent, UiModalComponent],
  templateUrl: './meeting-resend-invites-dialog.component.html',
  providers: [provideMeetingMessageAudienceState()],
})
export class MeetingResendInvitesDialogComponent {
  private readonly dialogRef = inject(DialogRef);
  private readonly meetingService = inject(MeetingService);
  private readonly toast = inject(UiToastService);
  protected readonly state = inject(MeetingMessageAudienceState);

  public readonly sending = signal(false);

  protected readonly resendLabel: Signal<string> = computed(() => `Resend to ${this.state.count()} ${this.state.count() === 1 ? 'Person' : 'People'}`);
  protected readonly canResend: Signal<boolean> = computed(() => this.state.ready() && this.state.count() > 0 && !this.sending());

  /** Escape, the backdrop and Cancel: nothing closes the dialog while the resend runs, since closing would not stop it. */
  public requestClose(): void {
    if (!this.sending()) this.dialogRef.close();
  }

  protected cancel(): void {
    this.requestClose();
  }

  protected resend(): void {
    if (!this.canResend()) return;
    this.sending.set(true);
    this.meetingService
      .resendMeetingInvites(this.state.data.meeting.id, { occurrence_id: this.state.occurrenceId(), audience: this.state.audience() })
      .pipe(finalize(() => this.sending.set(false)))
      .subscribe({
        next: (response) => {
          this.toast.show(getMeetingInviteResendToast(response));
          // Stays open only when none can have gone out, so the organizer can try again. An uncertain resend closes, as the
          // message dialog does: the toast says to check with those guests, and one more click could invite them twice.
          if (response.sent === 0 && response.uncertain === 0) return;
          if (response.sent > 0) this.state.data.onSent?.();
          this.dialogRef.close();
        },
        error: (error: unknown) => {
          const http = error instanceof HttpErrorResponse ? error : null;
          this.toast.show({
            variant: 'error',
            position: 'bottom-center',
            message: 'Error',
            description: getMeetingMessageErrorDescription(http?.status ?? 0, extractFieldOrEnvelopeMessage(error, ''), 'resend', http?.error?.code),
          });
        },
      });
  }
}
