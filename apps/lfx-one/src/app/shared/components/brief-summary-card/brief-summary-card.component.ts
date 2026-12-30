// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import { CardComponent } from '@components/card/card.component';
import { TagComponent } from '@components/tag/tag.component';
import { WEEKLY_BRIEF_STATUS_DISPLAY } from '@lfx-one/shared/constants';
import type { WeeklyBriefStatusLine } from '@lfx-one/shared/interfaces';

/**
 * A brief as a card (#7927): title and chip, a status line, the brief text and its footer. It reads nothing and acts on
 * nothing; the host passes the content and projects its own parts:
 *
 * - `[briefActions]` sits in the header, right of the title.
 * - `[briefNotes]` sits between the status line and the text.
 * - Everything else follows the footer.
 *
 * The host owns the Session Replay mask: the text can hold private source data.
 */
@Component({
  selector: 'lfx-brief-summary-card',
  imports: [CardComponent, TagComponent],
  templateUrl: './brief-summary-card.component.html',
})
export class BriefSummaryCardComponent {
  public readonly heading = input.required<string>();
  public readonly headingId = input.required<string>();
  public readonly chip = input<string>('');
  public readonly statusLine = input<WeeklyBriefStatusLine | null>(null);
  /** Shown as it was written, never as markup. */
  public readonly text = input<string | null>(null);
  public readonly footer = input<string>('');

  protected readonly status: Signal<{ label: string; severity: 'success' | 'warn' | 'danger'; risks: string; headline: string } | null> = computed(() => {
    const line = this.statusLine();
    if (!line) return null;
    const noun = line.risk_count === 1 ? 'risk' : 'risks';
    const risks = line.risk_count ? `${line.risk_count} ${noun}` : '';
    return { ...WEEKLY_BRIEF_STATUS_DISPLAY[line.status], risks, headline: line.headline };
  });
}
