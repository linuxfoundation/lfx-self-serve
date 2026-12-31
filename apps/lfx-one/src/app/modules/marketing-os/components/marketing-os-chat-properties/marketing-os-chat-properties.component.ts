// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MARKETING_OS_PROMPT_STARTERS, MARKETING_OS_WORDING_PROMPT } from '@lfx-one/shared/constants';

/** What the Bot can use and be asked for, on a card over the conversation. A prompt is handed to the message box, never sent. */
@Component({
  selector: 'lfx-marketing-os-chat-properties',
  imports: [RouterLink],
  templateUrl: './marketing-os-chat-properties.component.html',
  host: { class: 'block' },
})
export class MarketingOsChatPropertiesComponent {
  /** The project has a Brand Book turned on. */
  public readonly brandBook = input.required<boolean>();
  /** The message box holds the person's own words, so no prompt can go in. */
  public readonly drafting = input.required<boolean>();

  public readonly promptChosen = output<string>();
  public readonly closed = output<void>();

  protected readonly wordingPrompt = MARKETING_OS_WORDING_PROMPT;
  protected readonly starters = MARKETING_OS_PROMPT_STARTERS;
  protected readonly strategyOpen = signal(true);
  protected readonly startersOpen = signal(true);
}
