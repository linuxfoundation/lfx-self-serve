// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, computed, input } from '@angular/core';

import { EventWorkspacePanelComponent } from '../event-workspace-panel/event-workspace-panel.component';

import type { EventWorkspaceBlock, EventWorkspaceSponsorship } from '@lfx-one/shared/interfaces';

/** Sponsorship booked for this edition, as Health Metrics > Events reports it; last edition is shown only when linked. */
@Component({
  selector: 'lfx-event-workspace-sponsorship',
  imports: [CurrencyPipe, DecimalPipe, EventWorkspacePanelComponent],
  templateUrl: './event-workspace-sponsorship.component.html',
})
export class EventWorkspaceSponsorshipComponent {
  public readonly block = input.required<EventWorkspaceBlock<EventWorkspaceSponsorship>>();

  /** Share of the goal booked, uncapped so a goal beaten reads as such; null when no goal is set. */
  protected readonly goalPercent = computed(() => {
    const sponsorship = this.block().data;
    if (!sponsorship?.goalUsd) return null;
    return Math.round((sponsorship.bookedUsd / sponsorship.goalUsd) * 100);
  });

  /** The bar stops at full. */
  protected readonly barPercent = computed(() => Math.min(100, this.goalPercent() ?? 0));
}
