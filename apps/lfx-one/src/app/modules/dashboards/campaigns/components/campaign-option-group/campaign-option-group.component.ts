// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, signal } from '@angular/core';
import type { CampaignOptionGroupView } from '@lfx-one/shared/interfaces';
import { campaignOptionGroupStatus } from '@lfx-one/shared/utils';

/**
 * One collapsed group of optional settings on Implement (#8120). Closed, it says whether everything in it is at its default
 * or what was changed. It opens by itself when a setting in it holds Create. Its content is always rendered, so closing it
 * loses nothing.
 */
@Component({
  selector: 'lfx-campaign-option-group',
  templateUrl: './campaign-option-group.component.html',
})
export class CampaignOptionGroupComponent {
  public readonly title = input.required<string>();
  public readonly hint = input<string>('');
  public readonly view = input.required<CampaignOptionGroupView>();

  /** As the browser last reported it, whether the user or a problem opened it, so a fix does not shut it mid-edit. */
  private readonly expanded = signal(false);
  protected readonly open = computed(() => this.expanded() || this.view().problem);
  protected readonly status = computed(() => campaignOptionGroupStatus(this.view()));

  protected onToggle(event: Event): void {
    this.expanded.set((event.target as HTMLDetailsElement).open);
  }
}
