// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MeetingMessageOccurrenceOption } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiMenuItemComponent } from '@shared/uikit/menu/menu-item.component';
import { UiMenuComponent } from '@shared/uikit/menu/menu.component';

import { MeetingMessageAudienceState } from '../meeting-message-drawer/meeting-message-audience.state';

/**
 * The date chip of the Message Guests and Resend Invites drawers, in the viewer's time zone. On a series with more than one upcoming
 * date it opens a menu of them; otherwise it only shows the date.
 */
@Component({
  selector: 'lfx-meeting-message-occurrence',
  imports: [UiButtonComponent, UiMenuComponent, UiMenuItemComponent],
  templateUrl: './meeting-message-occurrence.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingMessageOccurrenceComponent {
  protected readonly state = inject(MeetingMessageAudienceState);

  protected pick(option: MeetingMessageOccurrenceOption): void {
    this.state.occurrence.set(option);
  }
}
