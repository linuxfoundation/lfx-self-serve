// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, Signal, signal } from '@angular/core';
import { getMeetingInviteResendToast, getMeetingMessageErrorDescription } from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { MeetingService } from '@services/meeting.service';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiDrawerComponent } from '@shared/uikit/drawer/drawer.component';
import { UiDrawerContext } from '@shared/uikit/drawer/drawer.context';
import { UiToastService } from '@shared/uikit/toast/toast.service';
import { extractFieldOrEnvelopeMessage } from '@shared/utils/http-error.utils';
import { finalize } from 'rxjs';

import { MeetingMessageAudienceComponent } from '../meeting-message-audience/meeting-message-audience.component';
import { MeetingMessageAudienceState, provideMeetingMessageAudienceState } from '../meeting-message-drawer/meeting-message-audience.state';
import { MeetingMessageOccurrenceComponent } from '../meeting-message-occurrence/meeting-message-occurrence.component';

/**
 * Resend Invites (#6840): resends the original meeting invitation to a chosen audience of an upcoming date, by default the guests who
 * have not answered. Opened by `MeetingMessageDrawersService`; no confirmation, since a resend repeats an email guests already got.
 */
@Component({
  selector: 'lfx-meeting-resend-invites-drawer',
  imports: [MeetingMessageAudienceComponent, MeetingMessageOccurrenceComponent, UiButtonComponent, UiDrawerComponent],
  templateUrl: './meeting-resend-invites-drawer.component.html',
  providers: [provideMeetingMessageAudienceState('resend')],
})
export class MeetingResendInvitesDrawerComponent {
  private readonly dialogRef = inject(DialogRef);
  private readonly drawer = inject(UiDrawerContext);
  private readonly meetingService = inject(MeetingService);
  private readonly toast = inject(UiToastService);
  protected readonly state = inject(MeetingMessageAudienceState);

  public readonly sending = signal(false);

  protected readonly resendLabel: Signal<string> = computed(() => `Resend Invite to ${this.state.count()} ${this.state.count() === 1 ? 'Person' : 'People'}`);
  protected readonly canResend: Signal<boolean> = computed(() => this.state.ready() && this.state.count() > 0 && !this.sending());

  protected cancel(): void {
    this.drawer.requestClose();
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
          this.state.data.onSent?.();
          this.dialogRef.close();
        },
        error: (error: unknown) => {
          const status = error instanceof HttpErrorResponse ? error.status : 0;
          const message = extractFieldOrEnvelopeMessage(error, 'The invitations could not be resent. Please try again.');
          this.toast.show({
            variant: 'error',
            position: 'bottom-center',
            message: status === 502 ? 'Invites not resent' : 'Error',
            description: getMeetingMessageErrorDescription(status, message, 'resend'),
          });
        },
      });
  }
}
