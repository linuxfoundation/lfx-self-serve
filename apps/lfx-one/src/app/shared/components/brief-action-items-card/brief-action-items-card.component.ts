// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import type { WeeklyBriefActionItem } from '@lfx-one/shared/interfaces';

/**
 * The AI-identified action items of a brief (#7927), in two columns by the side the suggested owner is on. Items are
 * suggestions: no completion state, due date or named owner.
 */
@Component({
  selector: 'lfx-brief-action-items-card',
  imports: [CardComponent, TagComponent],
  templateUrl: './brief-action-items-card.component.html',
})
export class BriefActionItemsCardComponent {
  public readonly items = input.required<WeeklyBriefActionItem[]>();

  protected readonly columns: Signal<{ key: string; title: string; items: WeeklyBriefActionItem[] }[]> = computed(() => [
    { key: 'linux-foundation', title: 'Linux Foundation', items: this.items().filter((item) => item.owner_group === 'linux_foundation') },
    { key: 'community', title: 'Community members', items: this.items().filter((item) => item.owner_group !== 'linux_foundation') },
  ]);
}
