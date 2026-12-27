// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { EVENT_WORKSPACE_REASON_COPY } from '@lfx-one/shared/constants';

import { EventWorkspacePanelComponent } from '../event-workspace-panel/event-workspace-panel.component';

import type { EventWorkspaceAfterEvent, EventWorkspaceBlock } from '@lfx-one/shared/interfaces';

/** What a past event drew: registered, checked in (when the data layer has it) and sponsorship. */
@Component({
  selector: 'lfx-event-workspace-after-event',
  imports: [CurrencyPipe, DecimalPipe, EventWorkspacePanelComponent],
  templateUrl: './event-workspace-after-event.component.html',
})
export class EventWorkspaceAfterEventComponent {
  public readonly block = input.required<EventWorkspaceBlock<EventWorkspaceAfterEvent>>();

  /** "of 5,000 goal, 87%"; the percent is not capped, so a beaten goal reads over 100. Null when no goal is set. */
  protected readonly goalLine = computed(() => {
    const after = this.block().data;
    if (!after?.goal) return null;
    return `of ${after.goal.toLocaleString('en-US')} goal, ${Math.round((after.registered / after.goal) * 100)}%`;
  });

  /** Against the previous edition's final; null when editions are not linked, which hides the line. */
  protected readonly registeredComparison = computed(() => {
    const after = this.block().data;
    if (!after || after.lastEditionRegistered === null) return null;
    const difference = after.registered - after.lastEditionRegistered;
    if (difference === 0) return 'Level with the last edition';
    const amount = Math.abs(difference).toLocaleString('en-US');
    return difference > 0
      ? `${amount} more than the last edition (${after.lastEditionRegistered.toLocaleString('en-US')})`
      : `${amount} fewer than the last edition (${after.lastEditionRegistered.toLocaleString('en-US')})`;
  });

  protected readonly sponsorshipNote = computed(() =>
    this.block().data?.sponsorshipReason === 'source-unavailable' ? EVENT_WORKSPACE_REASON_COPY['source-unavailable'] : 'Not measured.'
  );

  protected readonly checkedInNote = computed(() => {
    const reason = this.block().data?.checkedInReason;
    return reason ? EVENT_WORKSPACE_REASON_COPY[reason] : '';
  });
}
