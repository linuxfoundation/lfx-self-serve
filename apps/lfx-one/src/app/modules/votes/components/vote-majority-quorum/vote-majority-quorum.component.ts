// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { VoteMajorityQuorumStatus, VoteMajorityRules } from '@lfx-one/shared/interfaces';
import { formatMajorityRule } from '@lfx-one/shared/utils';

/**
 * A Majority vote's rules and turnout against its quorum (#6392). `live` (an open vote, or final totals still pending) says
 * whether turnout has reached the quorum so far; `final` says whether the vote met it. `held` (secret-ballot totals not yet
 * released) shows the rules only. Never declares a winner — the per-question verdict is `lfx-vote-majority-outcome` on the
 * Results tab and `lfx-vote-overview-outcome` on the Overview.
 */
@Component({
  selector: 'lfx-vote-majority-quorum',
  templateUrl: './vote-majority-quorum.component.html',
  host: { class: 'block' },
})
export class VoteMajorityQuorumComponent {
  // === Inputs ===
  public readonly status = input.required<VoteMajorityQuorumStatus>();
  public readonly rules = input.required<VoteMajorityRules>();
  public readonly variant = input<'live' | 'final'>('live');
  public readonly held = input<boolean>(false);

  // === Computed Signals ===
  protected readonly quorumLabel: Signal<string> = computed(() => formatMajorityRule(this.rules().quorumPercentage, 'quorum'));
  protected readonly thresholdLabel: Signal<string> = computed(() => formatMajorityRule(this.rules().winningThresholdPercentage, 'threshold'));
  /** Final verdict on the quorum: met (emerald) or missed (red); live and no-quorum states stay neutral. */
  protected readonly tone: Signal<'met' | 'missed' | 'neutral'> = this.initTone();
  protected readonly statusText: Signal<string> = this.initStatusText();
  protected readonly iconClass: Signal<string> = this.initIconClass();

  // === Private Initializers ===
  private initTone(): Signal<'met' | 'missed' | 'neutral'> {
    return computed(() => {
      if (this.held() || this.variant() !== 'final' || this.status().required === null) return 'neutral';
      return this.status().met ? 'met' : 'missed';
    });
  }

  private initStatusText(): Signal<string> {
    return computed(() => {
      const { required, turnoutPercent, met, reached } = this.status();
      if (required === null) return `No quorum required (${turnoutPercent}% turnout)`;
      const detail = `(${turnoutPercent}% turnout, ${required}% required)`;
      if (this.variant() === 'final') return `${met ? 'Quorum met' : 'Quorum not met'} ${detail}`;
      return `${reached ? 'Quorum reached so far' : 'Quorum not reached yet'} ${detail}`;
    });
  }

  private initIconClass(): Signal<string> {
    return computed(() => {
      const tone = this.tone();
      if (tone === 'met') return 'fa-light fa-circle-check text-emerald-700';
      if (tone === 'missed') return 'fa-light fa-circle-xmark text-red-700';
      return 'fa-light fa-users text-gray-500';
    });
  }
}
