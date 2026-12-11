// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { Component, computed, input, output, Signal } from '@angular/core';
import { VOTE_RANKED_OUTCOME_EXPLANATIONS, VOTE_RANKED_STATUS_COPY } from '@lfx-one/shared/constants';
import { CondorcetRankSummaryRow, RankedOutcomeCopy, RankedQuestionView, RankedStanding, RankedStandingRow } from '@lfx-one/shared/interfaces';
import { formatSeatCount, joinNames } from '@lfx-one/shared/utils';

import { VoteIrvRoundsComponent } from '../vote-irv-rounds/vote-irv-rounds.component';
import { VoteMeekStvRoundsComponent } from '../vote-meek-stv-rounds/vote-meek-stv-rounds.component';
import { VoteRankCountsTableComponent } from '../vote-rank-counts-table/vote-rank-counts-table.component';

/**
 * Ranked-choice breakdown for one question: the final outcome banner, standings and, for an instant-runoff or Meek STV
 * outcome, the round-by-round count (when `showOutcome`; Meek STV since #6050), or else a not-open, in-progress or finalizing status (#6305); then the rank
 * distribution and its exact rank counts. `creator` adds test ids and empty states; `voter` renders the same content without them.
 */
@Component({
  selector: 'lfx-vote-ranked-question-results',
  imports: [VoteRankCountsTableComponent, VoteIrvRoundsComponent, VoteMeekStvRoundsComponent],
  templateUrl: './vote-ranked-question-results.component.html',
  host: { class: 'contents' },
})
export class VoteRankedQuestionResultsComponent {
  // === Inputs ===
  public readonly question = input.required<RankedQuestionView>();
  /** One-based position in a multi-question Results view; omit for an unnumbered heading. */
  public readonly questionNumber = input<number>();
  public readonly variant = input<'creator' | 'voter'>('creator');
  /** Turns each choice's Rank 1 count into a link to the voters who ranked it first — vote managers on named votes only (#3914). */
  public readonly showVoterLinks = input<boolean>(false);
  /** Render the final outcome banner and standings — callers pass true only for ended, final results. */
  public readonly showOutcome = input<boolean>(false);
  /** Voting has ended; without `showOutcome` the final totals are still being confirmed (#6305). */
  public readonly isEnded = input<boolean>(false);
  /** Drafts have not opened, so they must not be described as voting in progress (#6305). */
  public readonly isDraft = input<boolean>(false);

  // === Outputs ===
  /** `<question_id>:<choice_id>` of the choice whose first-choice voters were asked for. */
  public readonly viewVoters = output<string>();

  protected readonly statusCopy = VOTE_RANKED_STATUS_COPY;

  // === Computed Signals ===
  protected readonly isCreator: Signal<boolean> = computed(() => this.variant() === 'creator');
  /** "Filling 3 seats" for a Meek STV question with a known seat count (#6669), live and final; null otherwise. */
  protected readonly seatLine: Signal<string | null> = computed(() => {
    const seats = formatSeatCount(this.question().seatCount);
    return seats ? `Filling ${seats}` : null;
  });
  /** Outcome banner sentence split around the bolded winner names; null without an outcome. */
  protected readonly outcomeCopy: Signal<RankedOutcomeCopy | null> = this.initOutcomeCopy();
  protected readonly rankCountRows: Signal<CondorcetRankSummaryRow[]> = this.initRankCountRows();
  /** Standings rows with their rank and status text. */
  protected readonly standingRows: Signal<RankedStandingRow[]> = computed(() =>
    this.question().standings.map((row) => ({ ...row, rankText: this.ordinal(row.rank), statusText: this.standingLabel(row) }))
  );

  // === Protected Methods ===
  protected onViewVoters(choiceId: string): void {
    this.viewVoters.emit(`${this.question().questionId}:${choiceId}`);
  }

  // === Private Initializers ===
  private initRankCountRows(): Signal<CondorcetRankSummaryRow[]> {
    return computed(() =>
      this.question().choiceDistributions.map((row) => ({
        candidate: { choiceId: row.choiceId, choiceText: row.choiceText },
        counts: row.rankCounts.map((rc) => rc.count),
      }))
    );
  }

  private initOutcomeCopy(): Signal<RankedOutcomeCopy | null> {
    return computed(() => {
      const outcome = this.question().outcome;
      if (!outcome) return null;

      const names = joinNames(outcome.winnerTexts);
      const rounds = outcome.roundCount;
      const roundsText = rounds === 1 ? '1 round' : `${rounds} rounds`;
      if (outcome.result === 'none') return { lead: VOTE_RANKED_OUTCOME_EXPLANATIONS.noWinner, names: '', tail: '' };
      if (outcome.kind === 'meek_stv') {
        const verb = outcome.winnerTexts.length === 1 ? 'was' : 'were';
        // Name a known seat count (#6669): "were elected to fill 3 seats using Meek STV proportional counting."
        const seats = formatSeatCount(this.question().seatCount);
        const elected = seats ? `elected to fill ${seats}` : 'elected';
        return { lead: '', names, tail: ` ${verb} ${elected} ${VOTE_RANKED_OUTCOME_EXPLANATIONS.meekStv}` };
      }
      // Share the Condorcet IRV method explanations and tie wording across results surfaces (#6124).
      if (outcome.result === 'tie') return { lead: 'There is a tie between ', names, tail: `. ${VOTE_RANKED_OUTCOME_EXPLANATIONS.tie}` };
      if (outcome.kind === 'condorcet') return { lead: '', names, tail: ` is the winner. ${VOTE_RANKED_OUTCOME_EXPLANATIONS.condorcetWinner}` };
      if (outcome.condorcetFallback) {
        return {
          lead: `${VOTE_RANKED_OUTCOME_EXPLANATIONS.condorcetIrvFallback} `,
          names,
          tail: rounds > 0 ? ` is the winner after ${roundsText}.` : ' is the winner.',
        };
      }
      const majority =
        rounds > 0 ? VOTE_RANKED_OUTCOME_EXPLANATIONS.irvMajorityRound.replace('{round}', String(rounds)) : VOTE_RANKED_OUTCOME_EXPLANATIONS.irvMajority;
      return { lead: '', names, tail: ` is the winner, with ${majority}` };
    });
  }

  // === Private Helpers ===
  /** 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st. */
  private ordinal(rank: number): string {
    const lastTwo = rank % 100;
    if (lastTwo >= 11 && lastTwo <= 13) return `${rank}th`;
    switch (rank % 10) {
      case 1:
        return `${rank}st`;
      case 2:
        return `${rank}nd`;
      case 3:
        return `${rank}rd`;
      default:
        return `${rank}th`;
    }
  }

  /** Right-aligned status for a standings row; null for a row with nothing to add (a runoff survivor). */
  private standingLabel(row: RankedStanding): string | null {
    switch (row.label) {
      case 'winner':
        return 'Winner';
      case 'tied':
        return 'Tied';
      case 'eliminated':
        return row.round !== null ? `Eliminated in round ${row.round}` : 'Eliminated';
      case 'elected':
        return row.round !== null ? `Elected in round ${row.round}` : 'Elected';
      case 'not_elected':
        return 'Not elected';
      default:
        return null;
    }
  }
}
