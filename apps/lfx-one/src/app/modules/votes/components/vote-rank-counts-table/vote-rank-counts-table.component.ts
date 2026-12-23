// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, input } from '@angular/core';
import { CondorcetRankSummaryRow } from '@lfx-one/shared/interfaces';
import { OrdinalPipe } from '@pipes/ordinal.pipe';

/** Shared, collapsed exact-rank table for ranked and Condorcet result surfaces (#6305). */
@Component({
  selector: 'lfx-vote-rank-counts-table',
  imports: [OrdinalPipe],
  templateUrl: './vote-rank-counts-table.component.html',
  host: { class: 'contents' },
})
export class VoteRankCountsTableComponent {
  // === Inputs ===
  public readonly ranks = input.required<number[]>();
  public readonly rows = input.required<CondorcetRankSummaryRow[]>();
  public readonly detailsTestId = input<string | null>(null);
  public readonly toggleTestId = input<string | null>(null);
}
