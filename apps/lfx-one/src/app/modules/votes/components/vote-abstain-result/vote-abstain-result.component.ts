// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { VoteParticipationStats } from '@lfx-one/shared/interfaces';

/**
 * Vote-level abstention row — muted and never winner-styled; `live` matches the live option bars, `final` the final option cards,
 * and `inline` is one secondary text line under a ranked outcome on the vote detail Overview (#6124). On a Majority vote `countOnly` drops
 * the percentage and the bar from every variant (#6485).
 */
@Component({
  selector: 'lfx-vote-abstain-result',
  imports: [NgTemplateOutlet],
  templateUrl: './vote-abstain-result.component.html',
  host: { class: 'contents' },
})
export class VoteAbstainResultComponent {
  // === Inputs ===
  public readonly stats = input.required<VoteParticipationStats>();
  public readonly variant = input<'live' | 'final' | 'inline'>('final');
  public readonly testId = input<string>('vote-results-option-abstain');
  /** Turns the abstention count into a link to the abstainers when someone abstained — vote managers on named votes only (#3914). */
  public readonly showVoterLinks = input<boolean>(false);
  /** Majority votes (#6485): show the count with no percentage or bar, so abstentions never read as part of the options' 100%. */
  public readonly countOnly = input<boolean>(false);

  // === Outputs ===
  public readonly viewVoters = output<void>();
}
