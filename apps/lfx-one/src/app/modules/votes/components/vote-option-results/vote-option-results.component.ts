// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { VoteResultsOption } from '@lfx-one/shared/interfaces';

/** Option result rows for one generic question — `live` (leading highlight), `final` (creator, white track), `voter-final` (voter, slate-100 track) or `compact` (slim Overview rows with winner/tie/leader colors). On a Majority vote `thresholdPercent` adds a tick at the winning threshold on every bar and one legend under the rows (#6485). */
@Component({
  selector: 'lfx-vote-option-results',
  imports: [NgTemplateOutlet],
  templateUrl: './vote-option-results.component.html',
  host: { class: 'contents' },
})
export class VoteOptionResultsComponent {
  // === Inputs ===
  public readonly options = input.required<VoteResultsOption[]>();
  public readonly variant = input<'live' | 'final' | 'voter-final' | 'compact'>('final');
  /** Each row's test id is this prefix plus the option's choice id. */
  public readonly testIdPrefix = input<string>('vote-results-option-');
  /** Turns each option's vote count into a link to its voters — vote managers on named votes only (#3914). */
  public readonly showVoterLinks = input<boolean>(false);
  /** Majority winning threshold: draws a tick on every bar and one legend; null draws neither (#6485). */
  public readonly thresholdPercent = input<number | null>(null);

  // === Outputs ===
  /** The `choiceId` of the option whose voters were asked for. */
  public readonly viewVoters = output<string>();
}
