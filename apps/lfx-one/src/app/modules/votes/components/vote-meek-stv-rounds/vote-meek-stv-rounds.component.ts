// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, Signal } from '@angular/core';
import {
  MeekStvRedistribution,
  MeekStvRoundCell,
  MeekStvRoundDisplayColumn,
  MeekStvRoundDisplayRow,
  MeekStvRoundsView,
  MeekStvRoundStep,
  MeekStvRoundStepLine,
} from '@lfx-one/shared/interfaces';
import { formatMeekStvCount, joinNames } from '@lfx-one/shared/utils';

/**
 * Round-by-round Meek STV count for one ranked question (#6050): a matrix of each option's votes per round with the
 * quota, then the sentences for each round on who was elected or eliminated and where surplus and transferred votes went.
 * Counts are fractional, shown to at most two decimals. Callers render it only for final results.
 */
@Component({
  selector: 'lfx-vote-meek-stv-rounds',
  templateUrl: './vote-meek-stv-rounds.component.html',
  host: { class: 'contents' },
})
export class VoteMeekStvRoundsComponent {
  // === Inputs ===
  public readonly rounds = input.required<MeekStvRoundsView>();
  /** The question's id; the section's `id` is `vote-meek-stv-rounds-<questionId>` so other copy can link to it. */
  public readonly questionId = input.required<string>();
  /** Emit `data-testid` hooks; the ranked results parent turns them off for its `voter` variant. */
  public readonly testIds = input<boolean>(true);

  // === Computed Signals ===
  /** Round columns with the footer's total votes, exhausted votes and quota as display text. */
  protected readonly columns: Signal<MeekStvRoundDisplayColumn[]> = computed(() =>
    this.rounds().rounds.map((column) => ({
      ...column,
      totalVotesText: formatMeekStvCount(column.totalVotes),
      exhaustedVotesText: formatMeekStvCount(column.exhaustedVotes),
      quotaText: formatMeekStvCount(column.quota),
    }))
  );
  /** Option rows with each cell's vote text and status label. */
  protected readonly rows: Signal<MeekStvRoundDisplayRow[]> = computed(() =>
    this.rounds().rows.map((row) => ({
      ...row,
      cells: row.cells.map((cell) => ({
        ...cell,
        votesText: cell.votes === null ? '—' : formatMeekStvCount(cell.votes),
        statusLabel: this.cellLabel(cell),
      })),
    }))
  );
  /** The sentences describing what happened in each round. */
  protected readonly stepLines: Signal<MeekStvRoundStepLine[]> = this.initStepLines();

  // === Private Initializers ===
  private initStepLines(): Signal<MeekStvRoundStepLine[]> {
    return computed(() => this.rounds().steps.map((step) => ({ roundNumber: step.roundNumber, lines: this.stepText(step) })));
  }

  // === Private Helpers ===
  private cellLabel(cell: MeekStvRoundCell): string | null {
    switch (cell.status) {
      case 'elected':
        return 'Elected';
      case 'seated':
        return 'Previously elected';
      case 'eliminated':
        return 'Eliminated';
      default:
        return null;
    }
  }

  private stepText(step: MeekStvRoundStep): string[] {
    const lines: string[] = [];
    if (step.elected.length > 0) {
      const details = step.elected.map(
        (choice) => `${choice.choiceText} with ${formatMeekStvCount(choice.votes)}, surplus ${formatMeekStvCount(choice.surplus)}`
      );
      lines.push(
        `${joinNames(step.elected.map((choice) => choice.choiceText))} reached the quota of ${formatMeekStvCount(step.quota)} and ${this.wasWere(step.elected.length)} elected (${details.join('; ')}).`
      );
    }
    if (step.electedWithoutQuota.length > 0) {
      const count = step.electedWithoutQuota.length;
      lines.push(
        `${joinNames(step.electedWithoutQuota)} ${this.wasWere(count)} elected to the remaining ${count === 1 ? 'seat' : 'seats'} when the count ended, without reaching the quota.`
      );
    }
    if (step.eliminated.length > 0) {
      const names = joinNames(step.eliminated.map((choice) => choice.choiceText));
      const wasWere = this.wasWere(step.eliminated.length);
      const details = step.eliminated.map((choice) => `${choice.choiceText} with ${formatMeekStvCount(choice.votes)}`).join('; ');
      if (step.eliminatedInTieBreak) {
        const seats = step.elected.length === 1 ? 'seat' : 'seats';
        lines.push(`${names} reached the quota but ${wasWere} eliminated in a tie-break for the remaining ${seats} (${details}).`);
      } else {
        lines.push(`${names} had the fewest votes and ${wasWere} eliminated (${details}).`);
      }
    }
    if (lines.length === 0) lines.push('No option reached the quota or was eliminated in this round.');
    if (step.surplusMoves.length > 0) lines.push(this.movesText('Surplus', step.surplusFrom, step.surplusMoves));
    if (step.transferMoves.length > 0) lines.push(this.movesText('Votes', step.transferFrom, step.transferMoves));
    return lines;
  }

  /** "Surplus from Candidate A moved: 1 to Candidate C, 0.33 to Candidate B." — without "from" when the source is unknown. */
  private movesText(noun: 'Surplus' | 'Votes', from: string[], moves: MeekStvRedistribution[]): string {
    const source = from.length > 0 ? `${noun} from ${joinNames(from)}` : noun;
    return `${source} moved: ${moves.map((move) => `${formatMeekStvCount(move.votes)} to ${move.choiceText}`).join(', ')}.`;
  }

  private wasWere(count: number): string {
    return count === 1 ? 'was' : 'were';
  }
}
