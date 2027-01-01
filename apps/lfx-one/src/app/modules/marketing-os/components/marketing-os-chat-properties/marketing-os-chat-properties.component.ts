// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_BRAND_STARTERS, MARKETING_OS_PROMPT_STARTERS, MARKETING_OS_WORDING_PROMPT } from '@lfx-one/shared/constants';

import { UiCollapseItemComponent } from '../../../../shared/uikit/collapse/collapse-item.component';
import { UiCollapseComponent } from '../../../../shared/uikit/collapse/collapse.component';

/** Show resources and prompts relevant to the current task. Choosing a prompt leaves it in the message box for editing. */
@Component({
  selector: 'lfx-marketing-os-chat-properties',
  imports: [RouterLink, UiCollapseComponent, UiCollapseItemComponent],
  templateUrl: './marketing-os-chat-properties.component.html',
  host: { class: 'block' },
})
export class MarketingOsChatPropertiesComponent {
  /** The project has a Brand Book turned on. */
  public readonly brandBook = input.required<boolean>();
  /** Only the Brand Manager identity gets editorial prompts. */
  public readonly brandManager = input(false);
  /** The message box holds the person's own words, so no prompt can go in. */
  public readonly drafting = input.required<boolean>();
  /** A prepared Brand Book request can only generate a draft, even if the message is cleared. */
  public readonly preparingBuild = input(false);

  public readonly promptChosen = output<string>();
  public readonly closed = output<void>();

  protected readonly wordingPrompt = MARKETING_OS_WORDING_PROMPT;
  protected readonly openSeparately = computed(() => this.drafting() || this.preparingBuild());
  protected readonly starters = computed(() => {
    if (this.brandManager() && this.brandBook()) return MARKETING_OS_BRAND_STARTERS;
    return MARKETING_OS_PROMPT_STARTERS.filter((item) => this.brandBook() || !item.text.includes('Brand Book'));
  });
}
