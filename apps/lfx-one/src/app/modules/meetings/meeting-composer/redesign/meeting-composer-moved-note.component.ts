// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import type { MeetingComposerMovedOccurrence } from '@lfx-one/shared/interfaces';
import { UiBadgeComponent } from '@shared/uikit/badge/badge.component';
import { UiNoteComponent } from '@shared/uikit/note/note.component';

/** Warns that a whole-series save may reset occurrences that were moved to another date. */
@Component({
  selector: 'lfx-meeting-composer-moved-note',
  imports: [UiBadgeComponent, UiNoteComponent],
  templateUrl: './meeting-composer-moved-note.component.html',
})
export class MeetingComposerMovedNoteComponent {
  public readonly moved = input.required<MeetingComposerMovedOccurrence[]>();
}
