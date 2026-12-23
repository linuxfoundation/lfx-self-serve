// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input, Signal, signal } from '@angular/core';
import { MeetingMessageAudienceGroup } from '@lfx-one/shared/interfaces/meeting-message-redesign.interface';
import { toggleMeetingMessageAudience } from '@lfx-one/shared/utils/meeting-message-redesign.utils';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiCheckboxComponent } from '@shared/uikit/checkbox/checkbox.component';
import { UiPopoverDirective } from '@shared/uikit/popover/popover.directive';

import { MeetingMessageAudienceState } from '../meeting-message-dialog/meeting-message-audience.state';

/**
 * The To row of the Message Guests and Resend Invites dialogs: a full-width field (or, for Message Guests, a compact dropdown beside its label) with the audience and its live count,
 * opening a popover with All guests and groups (By response, By committee, Selected guests) that combine as a union. Counts are distinct email addresses on the
 * chosen date's organizer roster, as the server counts them.
 */
@Component({
  selector: 'lfx-meeting-message-audience',
  imports: [NgTemplateOutlet, UiButtonComponent, UiCheckboxComponent, UiPopoverDirective],
  templateUrl: './meeting-message-audience.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Masked in both dialogs: the trigger names the chosen committees, so Session Replay must not record it, and clicks get a fixed
  // action name instead of that text. The detached panel carries its own mask and action names.
  host: { class: 'flex flex-col gap-[6px]', 'data-dd-privacy': 'mask', 'data-dd-action-name': 'Message audience' },
})
export class MeetingMessageAudienceComponent {
  protected readonly state = inject(MeetingMessageAudienceState);

  /** The field's name. */
  public readonly label = input('To');
  /** Message Guests: a compact dropdown beside the label, in place of the full-width field under it. */
  public readonly compact = input<boolean, unknown>(false, { transform: booleanAttribute });
  /** Shown under the chip when the audience is empty, e.g. "No guests match this selection". */
  public readonly emptyHint = input('No guests match this selection');

  /** "All guests · 653"; the label alone while the roster loads. */
  protected readonly chipText: Signal<string> = computed(() => (this.state.ready() ? `${this.state.label()} · ${this.state.count()}` : this.state.label()));
  /** The field's name for screen readers, with the field and the count spelled out. */
  protected readonly triggerLabel: Signal<string> = computed(() =>
    this.state.ready() ? `${this.label()}: ${this.state.label()}, ${this.state.count()} people. Change recipients` : `${this.label()}: loading guests`
  );

  /** The popover's response and committee rows with whether each is chosen, so the template reads state instead of calling methods. */
  protected readonly responseRows = computed(() => {
    const chosen = new Set<string>(this.state.audience().responses);
    return this.state.options().responses.map((option) => ({ ...option, checked: chosen.has(option.value) }));
  });
  protected readonly committeeRows = computed(() => {
    const chosen = new Set(this.state.audience().committee_uids);
    return this.state.options().committees.map((option) => ({ ...option, checked: chosen.has(option.value) }));
  });

  /** The field's popover is as wide as the field. */
  protected readonly panelWidth = signal(300);
  protected readonly panelOpen = signal(false);

  protected measure(trigger: HTMLElement): void {
    this.panelWidth.set(Math.max(trigger.offsetWidth, 300));
  }

  protected toggle(group: MeetingMessageAudienceGroup, checked: boolean, value = ''): void {
    this.state.audience.update((audience) => toggleMeetingMessageAudience(audience, group, checked, value, this.state.selectedUids));
  }
}
