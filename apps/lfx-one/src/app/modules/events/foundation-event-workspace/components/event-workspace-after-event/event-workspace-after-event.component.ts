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

  protected readonly checkedInNote = computed(() => {
    const reason = this.block().data?.checkedInReason;
    return reason ? EVENT_WORKSPACE_REASON_COPY[reason] : '';
  });
}
