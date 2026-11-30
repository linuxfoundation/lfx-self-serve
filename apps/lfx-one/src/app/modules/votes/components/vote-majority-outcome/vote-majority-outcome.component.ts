// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { VoteMajorityQuestionOutcome } from '@lfx-one/shared/interfaces';
import { describeMajorityOutcome } from '@lfx-one/shared/utils';

/**
 * The Majority verdict for one closed question (#6303): the winner with its share of the votes cast for an option and the
 * threshold it met, a tie, or no winner with the reason. Only a winner is emerald-styled.
 */
@Component({
  selector: 'lfx-vote-majority-outcome',
  templateUrl: './vote-majority-outcome.component.html',
  host: { class: 'block' },
})
export class VoteMajorityOutcomeComponent {
  // === Inputs ===
  public readonly outcome = input.required<VoteMajorityQuestionOutcome>();

  // === Computed Signals ===
  protected readonly isWinner: Signal<boolean> = computed(() => this.outcome().result === 'winner');
  protected readonly text: Signal<string> = computed(() => describeMajorityOutcome(this.outcome()));
  protected readonly iconClass: Signal<string> = this.initIconClass();

  // === Private Initializers ===
  private initIconClass(): Signal<string> {
    return computed(() => {
      const result = this.outcome().result;
      if (result === 'winner') return 'fa-light fa-trophy text-emerald-700';
      if (result === 'tie') return 'fa-light fa-scale-balanced text-gray-500';
      return 'fa-light fa-circle-question text-gray-500';
    });
  }
}
