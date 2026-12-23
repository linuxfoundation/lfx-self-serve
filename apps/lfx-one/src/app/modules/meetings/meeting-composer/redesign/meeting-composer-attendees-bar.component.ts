// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, type Signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { COMPOSER_ATTENDEE_LOCK, SHOW_MEETING_ATTENDEES_FEATURE } from '@lfx-one/shared/constants';
import { getShowMeetingAttendeesLockedNote } from '@lfx-one/shared/utils';
import { UiToggleComponent } from '@shared/uikit/toggle/toggle.component';
import { controlValueSignal } from '@shared/utils/form-control-signals.util';

/** The "Show attendees to guests" switch, pinned under the Guests step so it stays in view. */
@Component({
  selector: 'lfx-meeting-composer-attendees-bar',
  imports: [ReactiveFormsModule, UiToggleComponent],
  templateUrl: './meeting-composer-attendees-bar.component.html',
})
export class MeetingComposerAttendeesBarComponent {
  public readonly form = input.required<FormGroup>();

  protected readonly feature = SHOW_MEETING_ATTENDEES_FEATURE;
  protected readonly control: Signal<FormControl<boolean>> = computed(() => this.form().get(this.feature.key) as FormControl<boolean>);

  private readonly meetingType: Signal<string | null> = controlValueSignal<string>(this.form, 'meeting_type');
  private readonly restricted: Signal<boolean | null> = controlValueSignal<boolean>(this.form, 'restricted');
  protected readonly lockNote: Signal<string | null> = computed(() =>
    getShowMeetingAttendeesLockedNote(this.meetingType(), this.restricted(), COMPOSER_ATTENDEE_LOCK)
  );
  protected readonly ariaLabel: Signal<string> = computed(() => {
    const note = this.lockNote();
    return note ? `${this.feature.title}. ${note}` : this.feature.title;
  });
}
