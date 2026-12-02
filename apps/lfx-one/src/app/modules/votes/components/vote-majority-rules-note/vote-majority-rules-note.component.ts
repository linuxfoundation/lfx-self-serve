// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { VoteMajorityRules } from '@lfx-one/shared/interfaces';
import { describeMajorityBallotRules } from '@lfx-one/shared/utils';

/**
 * "How this vote is decided" note on a voter's Majority ballot (#6484): the quorum, the winning threshold and, when the
 * vote allows abstaining, how an abstention counts. `compact` is the smaller Pending Actions variant.
 */
@Component({
  selector: 'lfx-vote-majority-rules-note',
  templateUrl: './vote-majority-rules-note.component.html',
})
export class VoteMajorityRulesNoteComponent {
  // === Inputs ===
  public readonly rules = input.required<VoteMajorityRules>();
  public readonly allowAbstain = input<boolean>(false);
  public readonly variant = input<'default' | 'compact'>('default');
  public readonly testId = input<string>('vote-majority-rules-note');

  // === Computed Signals ===
  protected readonly lines: Signal<string[]> = computed(() => describeMajorityBallotRules(this.rules(), this.allowAbstain()));
  protected readonly boxClass: Signal<string> = computed(() => (this.variant() === 'compact' ? 'p-2 text-xs' : 'p-3 text-sm'));
}
