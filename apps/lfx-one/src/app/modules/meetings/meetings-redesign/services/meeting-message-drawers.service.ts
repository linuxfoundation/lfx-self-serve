// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DialogRef } from '@angular/cdk/dialog';
import { inject, Injectable } from '@angular/core';
import { MEETING_MESSAGE_DRAWER_WIDTH } from '@lfx-one/shared/constants/meeting-message-redesign.constants';
import { MeetingMessageDrawerData } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { UiDrawerService } from '@shared/uikit/drawer/drawer.service';
import { Observable, take } from 'rxjs';

import { MeetingMessageDrawerComponent } from '../components/meeting-message-drawer/meeting-message-drawer.component';
import { MeetingResendInvitesDrawerComponent } from '../components/meeting-resend-invites-drawer/meeting-resend-invites-drawer.component';

/**
 * Opens the organizer's Message Guests and Resend Invites drawers (#6840), one at a time, over the page or the meeting details drawer.
 * @description The message drawer asks before an unsaved draft is dismissed; both refuse to close while sending.
 */
@Injectable({ providedIn: 'root' })
export class MeetingMessageDrawersService {
  private readonly drawer = inject(UiDrawerService);
  /** One drawer at a time: a second open while one shows is ignored. */
  private opened = false;

  public openMessage(data: MeetingMessageDrawerData): void {
    if (this.opened) return;
    const ref: DialogRef<unknown, MeetingMessageDrawerComponent> = this.drawer.open<unknown, MeetingMessageDrawerData, MeetingMessageDrawerComponent>(
      MeetingMessageDrawerComponent,
      {
        data,
        width: MEETING_MESSAGE_DRAWER_WIDTH,
        canClose: (): boolean | Promise<boolean> => ref.componentInstance?.canClose() ?? true,
      }
    );
    this.track(ref.closed);
  }

  public openResend(data: MeetingMessageDrawerData): void {
    if (this.opened) return;
    const ref: DialogRef<unknown, MeetingResendInvitesDrawerComponent> = this.drawer.open<
      unknown,
      MeetingMessageDrawerData,
      MeetingResendInvitesDrawerComponent
    >(MeetingResendInvitesDrawerComponent, {
      data,
      width: MEETING_MESSAGE_DRAWER_WIDTH,
      canClose: (): boolean => !ref.componentInstance?.sending(),
    });
    this.track(ref.closed);
  }

  private track(closed: Observable<unknown>): void {
    this.opened = true;
    closed.pipe(take(1)).subscribe(() => (this.opened = false));
  }
}
