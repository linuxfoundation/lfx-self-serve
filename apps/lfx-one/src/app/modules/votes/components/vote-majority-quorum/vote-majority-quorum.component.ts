// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, input, output, PLATFORM_ID, Signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { ButtonComponent } from '@components/button/button.component';
import { VoteMajorityQuorumStatus, VoteMajorityRules } from '@lfx-one/shared/interfaces';
import { formatMajorityRule, formatMajorityVotersNeeded } from '@lfx-one/shared/utils';
import { distinctUntilChanged, filter, skip } from 'rxjs';

/**
 * A Majority vote's rules and turnout against its quorum (#6392). `live` (an open vote, or final totals still pending) says
 * whether turnout has reached the quorum so far; `final` says whether the vote met it. Never declares a winner — the
 * per-question verdict is `lfx-vote-majority-outcome` on the Results tab and `lfx-vote-overview-outcome` on the Overview.
 *
 * While an open vote is below quorum (#6486) the live card also says how many more voters are needed, offers Send reminder to
 * managers, turns amber when the vote closes today or tomorrow, lists each question's leader against the threshold, and
 * announces quorum changes to screen readers. `held` (secret-ballot totals not yet released) hides only the leader lines,
 * because the held payload still carries turnout.
 */
@Component({
  selector: 'lfx-vote-majority-quorum',
  imports: [ButtonComponent],
  templateUrl: './vote-majority-quorum.component.html',
  host: { class: 'block' },
})
export class VoteMajorityQuorumComponent {
  // === Services ===
  private readonly platformId = inject(PLATFORM_ID);
  private readonly liveAnnouncer = inject(LiveAnnouncer);

  // === Inputs ===
  public readonly status = input.required<VoteMajorityQuorumStatus>();
  public readonly rules = input.required<VoteMajorityRules>();
  public readonly variant = input<'live' | 'final'>('live');
  public readonly held = input<boolean>(false);
  /** The vote is still open — voters-needed, the warning and Send reminder only apply then. */
  public readonly open = input<boolean>(false);
  /** "Closes today" / "Closes tomorrow" when the deadline is near, else empty. */
  public readonly closingLabel = input<string>('');
  /** Live leader sentences, one per question (from `buildMajorityLeaderLines`). */
  public readonly leaderLines = input<string[]>([]);
  /** Same gating as the header's Send reminder: a manager on an active vote with verified details. */
  public readonly canSendReminder = input<boolean>(false);

  // === Outputs ===
  public readonly sendReminder = output<void>();

  // === Computed Signals ===
  protected readonly quorumLabel: Signal<string> = computed(() => formatMajorityRule(this.rules().quorumPercentage, 'quorum'));
  protected readonly thresholdLabel: Signal<string> = computed(() => formatMajorityRule(this.rules().winningThresholdPercentage, 'threshold'));
  /** Final verdict on the quorum: met (emerald) or missed (red); a live quorum not reached near the deadline is amber; else neutral. */
  protected readonly tone: Signal<'met' | 'missed' | 'warning' | 'neutral'> = this.initTone();
  protected readonly statusText: Signal<string> = this.initStatusText();
  protected readonly iconClass: Signal<string> = this.initIconClass();
  protected readonly votersNeededText: Signal<string> = this.initVotersNeededText();
  protected readonly visibleLeaderLines: Signal<string[]> = computed(() => (this.variant() === 'live' && !this.held() ? this.leaderLines() : []));
  protected readonly showReminder: Signal<boolean> = computed(() => this.canSendReminder() && this.isLiveBelowQuorum());
  /** Screen-reader text for the quorum state; empty when no quorum is set. */
  protected readonly announcement: Signal<string> = this.initAnnouncement();

  public constructor() {
    // toObservable() rather than effect() for the announcer side effect (frontend checklist §5). The first render and an
    // unchanged poll stay silent; an empty text (no quorum set) is never announced.
    if (isPlatformBrowser(this.platformId)) {
      toObservable(this.announcement)
        .pipe(distinctUntilChanged(), skip(1), filter(Boolean), takeUntilDestroyed())
        .subscribe((text) => void this.liveAnnouncer.announce(text, 'polite'));
    }
  }

  // === Private Initializers ===
  private initTone(): Signal<'met' | 'missed' | 'warning' | 'neutral'> {
    return computed(() => {
      if (this.status().required === null) return 'neutral';
      if (this.variant() === 'final') return this.status().met ? 'met' : 'missed';
      return this.open() && !this.status().reached && this.closingLabel() ? 'warning' : 'neutral';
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
      if (tone === 'warning') return 'fa-light fa-triangle-exclamation text-amber-700';
      return 'fa-light fa-users text-gray-500';
    });
  }

  private initVotersNeededText(): Signal<string> {
    return computed(() => {
      const { votersNeeded } = this.status();
      if (!this.isLiveBelowQuorum() || votersNeeded <= 0) return '';
      const text = formatMajorityVotersNeeded(votersNeeded);
      return this.tone() === 'warning' ? `${text} · ${this.closingLabel()}` : text;
    });
  }

  private initAnnouncement(): Signal<string> {
    return computed(() => {
      const { required, met, reached, votersNeeded } = this.status();
      if (required === null) return '';
      if (this.variant() === 'final') return met ? 'Quorum met' : 'Quorum not met';
      if (reached) return 'Quorum reached so far';
      return this.open() && votersNeeded > 0 ? `Quorum not reached yet. ${formatMajorityVotersNeeded(votersNeeded)}` : 'Quorum not reached yet';
    });
  }

  /** A live card on an open vote with a quorum set that turnout has not reached yet. */
  private isLiveBelowQuorum(): boolean {
    return this.variant() === 'live' && this.open() && this.status().required !== null && !this.status().reached;
  }
}
