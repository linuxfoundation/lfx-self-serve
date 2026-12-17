// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input } from '@angular/core';
import { EVENT_WORKSPACE_REASON_COPY } from '@lfx-one/shared/constants';

import type { EventWorkspaceBlockReason } from '@lfx-one/shared/interfaces';

/**
 * One workspace panel: a titled card that shows its content, or the reason it has none. A panel with no data is an
 * empty state of its own, never an error for the page.
 */
@Component({
  selector: 'lfx-event-workspace-panel',
  templateUrl: './event-workspace-panel.component.html',
})
export class EventWorkspacePanelComponent {
  public readonly title = input.required<string>();
  /** Why the panel has no data; null when it does. */
  public readonly reason = input<EventWorkspaceBlockReason | null>(null);
  public readonly testId = input.required<string>();

  protected readonly reasonCopy = computed(() => {
    const reason = this.reason();
    return reason ? EVENT_WORKSPACE_REASON_COPY[reason] : '';
  });
}
