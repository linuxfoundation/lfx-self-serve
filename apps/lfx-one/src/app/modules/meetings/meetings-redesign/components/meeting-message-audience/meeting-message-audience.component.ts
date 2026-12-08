// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, Signal } from '@angular/core';
import { MeetingMessageAudienceGroup } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { toggleMeetingMessageAudience } from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';

import { MeetingMessageAudienceState } from '../meeting-message-drawer/meeting-message-audience.state';

/**
 * The To row of the Message Guests and Resend Invites drawers: a chip with the audience and its live count, opening a popover of
 * groups (All guests, By response, By committee, Selected guests) that combine as a union. Counts are distinct email addresses on the
 * chosen date's organizer roster, as the server counts them.
 */
@Component({
  selector: 'lfx-meeting-message-audience',
  imports: [UiButtonComponent, UiCheckboxComponent],
  templateUrl: './meeting-message-audience.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[6px]' },
})
export class MeetingMessageAudienceComponent {
  protected readonly state = inject(MeetingMessageAudienceState);

  /** Shown under the chip when the audience is empty, e.g. "Choose at least one group of guests". */
  public readonly emptyHint = input('Choose at least one group of guests');

  /** "All guests · 653"; the label alone while the roster loads. */
  protected readonly chipText: Signal<string> = computed(() => (this.state.ready() ? `${this.state.label()} · ${this.state.count()}` : this.state.label()));
  /** The chip's name for screen readers, with the field and the count spelled out. */
  protected readonly triggerLabel: Signal<string> = computed(() =>
    this.state.ready() ? `To: ${this.state.label()}, ${this.state.count()} people. Change recipients` : 'To: loading guests'
  );

  protected isResponseChosen(value: string): boolean {
    return (this.state.audience().responses as string[]).includes(value);
  }

  protected toggle(group: MeetingMessageAudienceGroup, checked: boolean, value = ''): void {
    this.state.audience.update((audience) => toggleMeetingMessageAudience(audience, group, checked, value, this.state.selectedUids));
  }
}
