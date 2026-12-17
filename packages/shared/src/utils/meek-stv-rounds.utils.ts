// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  MeekStvRedistribution,
  MeekStvRoundCell,
  MeekStvRoundColumn,
  MeekStvRoundRow,
  MeekStvRoundStep,
  MeekStvRoundSummary,
  MeekStvRoundsView,
  MeekStvVoteCount,
} from '../interfaces/poll.interface';

/**
 * Formats a Meek STV count for display (#6050)
 * @description Meek STV counts are fractional, rounded to two places upstream (#6629). Whole numbers stay whole and
 * decimals keep up to two places (`1.5`, `3.33`). The locale is pinned to en-US so server and browser renders match.
 * @param value - A vote count, quota, surplus or transfer
 * @returns The formatted count, or "—" when the value is not a finite number
 */
export function formatMeekStvCount(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—';
}

/**
 * Builds the round-by-round Meek STV view from a question's `meek_stv_round_summary` (#6050)
 * @description Rounds are sorted by `round_number`. Rows follow `orderedChoiceIds` (the caller's standings order), then
 * any other counted choice in first-seen order, then event-only choices and declared winners. An option is `elected` in
 * its election round and `seated` after; it is `eliminated` in its elimination round and `out` after. Known statuses survive
 * missing vote snapshots; event counts are used when available, otherwise counts stay unknown. When the count ends, meek-stv
 * fills any open seats with the remaining options without logging them in any round's
 * `elected_choices`, so a winner that never reached the quota is `elected` in the final round and named in the final
 * step's `electedWithoutQuota`. A round's `surplus_votes` and `transferred_votes` are what each option gained from the
 * previous round's elected and eliminated options, so the step names those as the sources. An elected option's surplus
 * is its votes over that round's quota, because the upstream `surplus_votes` on an elected choice is always 0. A round's
 * eliminations are quota tie-break losses (`eliminatedInTieBreak`) when the same round's `elected_choices` is non-empty,
 * and ordinary fewest-votes eliminations otherwise (#7244). This relies on the voting service's counter
 * (itx-service-voting `pkg/results/meek_stv/internal/meekstv/meekstv.go`): it defeats the options that reached the quota
 * beyond the open seats only in a round that elects, and defeats the option with the fewest votes only in a round that
 * elected nobody, so the two never share a round. Seats filled when the count ends are not in `elected_choices`, so
 * they never mark an ordinary elimination as a tie-break. Counts
 * are otherwise passed through unchanged, never summed, so the two-decimal upstream values display exactly. Node-safe:
 * imports types only.
 * @param rounds - The question's `meek_stv_round_summary`
 * @param orderedChoiceIds - Choice ids in the order rows should read
 * @param winnerIds - The declared winners; any not elected in a round took a remaining seat in the final round
 * @param textOf - Resolves a choice id to its display text
 * @returns The round view, or null when there are no rounds
 */
export function buildMeekStvRoundsView(
  rounds: MeekStvRoundSummary[],
  orderedChoiceIds: string[],
  winnerIds: string[],
  textOf: (choiceId: string) => string
): MeekStvRoundsView | null {
  if (!rounds.length) return null;

  const sortedRounds = [...rounds].sort((a, b) => a.round_number - b.round_number);
  const finalRoundNumber = sortedRounds[sortedRounds.length - 1].round_number;

  const rowIds = [
    ...new Set([
      ...orderedChoiceIds,
      ...sortedRounds.flatMap((round) => (round.votes ?? []).map((vote) => vote.choice_id)),
      ...sortedRounds.flatMap((round) => [...(round.elected_choices ?? []), ...(round.eliminated_choices ?? [])].map((choice) => choice.choice_id)),
      ...winnerIds,
    ]),
  ];
  const rowPosition = new Map(rowIds.map((id, index) => [id, index]));
  const electedRound = firstRoundOf(sortedRounds, (round) => round.elected_choices);
  const eliminatedRound = firstRoundOf(sortedRounds, (round) => round.eliminated_choices);
  const electedWithoutQuota = [...new Set(winnerIds)].filter((choiceId) => !electedRound.has(choiceId) && !eliminatedRound.has(choiceId));
  for (const choiceId of electedWithoutQuota) electedRound.set(choiceId, finalRoundNumber);

  const columns: MeekStvRoundColumn[] = sortedRounds.map((round) => ({
    roundNumber: round.round_number,
    totalVotes: round.total_votes,
    exhaustedVotes: round.exhausted_votes,
    quota: round.threshold,
    isFinal: round.round_number === finalRoundNumber,
  }));

  const rows: MeekStvRoundRow[] = rowIds.map((choiceId) => ({
    choiceId,
    choiceText: textOf(choiceId),
    cells: sortedRounds.map((round) => buildCell(round, choiceId, electedRound, eliminatedRound)),
  }));

  const byRow = (a: { choiceId: string }, b: { choiceId: string }): number =>
    (rowPosition.get(a.choiceId) ?? rowIds.length) - (rowPosition.get(b.choiceId) ?? rowIds.length);
  const steps = sortedRounds.map((round, index) =>
    buildStep(round, index > 0 ? sortedRounds[index - 1] : null, round.round_number === finalRoundNumber ? electedWithoutQuota : [], byRow, textOf)
  );

  return { rounds: columns, rows, steps };
}

/** The first round number each choice appears in a round list (elected or eliminated choices). */
function firstRoundOf(sortedRounds: MeekStvRoundSummary[], listOf: (round: MeekStvRoundSummary) => { choice_id: string }[] | undefined): Map<string, number> {
  const firstRound = new Map<string, number>();
  for (const round of sortedRounds) {
    for (const entry of listOf(round) ?? []) {
      if (!firstRound.has(entry.choice_id)) firstRound.set(entry.choice_id, round.round_number);
    }
  }
  return firstRound;
}

/** One option's cell in one round: out of the count, elected, seated, eliminated or continuing. */
function buildCell(round: MeekStvRoundSummary, choiceId: string, electedRound: Map<string, number>, eliminatedRound: Map<string, number>): MeekStvRoundCell {
  const roundNumber = round.round_number;
  const out: MeekStvRoundCell = { roundNumber, votes: null, status: 'out' };
  const eliminatedIn = eliminatedRound.get(choiceId);
  if (eliminatedIn !== undefined && eliminatedIn < roundNumber) return out;

  const vote = (round.votes ?? []).find((entry) => entry.choice_id === choiceId);

  const electedIn = electedRound.get(choiceId);
  let status: MeekStvRoundCell['status'] = 'continuing';
  if (electedIn === roundNumber) {
    status = 'elected';
  } else if (electedIn !== undefined && electedIn < roundNumber) {
    status = 'seated';
  } else if (eliminatedIn === roundNumber) {
    status = 'eliminated';
  } else if (!vote) {
    return out;
  }
  const event = [...(round.elected_choices ?? []), ...(round.eliminated_choices ?? [])].find((entry) => entry.choice_id === choiceId);
  return { roundNumber, votes: vote?.vote_count ?? event?.vote_count ?? null, status };
}

/**
 * What happened in one round: who was elected or eliminated, and the surplus and transfers received from the previous round.
 * The surplus is derived from the round's quota (see `buildMeekStvRoundsView`) and rounded to two places like upstream counts.
 */
function buildStep(
  round: MeekStvRoundSummary,
  previous: MeekStvRoundSummary | null,
  electedWithoutQuota: string[],
  byRow: (a: { choiceId: string }, b: { choiceId: string }) => number,
  textOf: (choiceId: string) => string
): MeekStvRoundStep {
  const elected = (round.elected_choices ?? [])
    .map((choice) => ({
      choiceId: choice.choice_id,
      choiceText: textOf(choice.choice_id),
      votes: choice.vote_count,
      surplus: Math.round(Math.max(choice.vote_count - round.threshold, 0) * 100) / 100,
    }))
    .sort(byRow)
    .map(({ choiceText, votes, surplus }) => ({ choiceText, votes, surplus }));
  const eliminated = (round.eliminated_choices ?? [])
    .map((choice) => ({ choiceId: choice.choice_id, choiceText: textOf(choice.choice_id), votes: choice.vote_count }))
    .sort(byRow)
    .map(({ choiceText, votes }) => ({ choiceText, votes }));
  const eliminatedInTieBreak = elected.length > 0 && eliminated.length > 0;
  const namesOf = (choices: { choice_id: string }[] | undefined): string[] =>
    (choices ?? [])
      .map((choice) => ({ choiceId: choice.choice_id }))
      .sort(byRow)
      .map((choice) => textOf(choice.choiceId));

  return {
    roundNumber: round.round_number,
    quota: round.threshold,
    elected,
    eliminated,
    eliminatedInTieBreak,
    electedWithoutQuota: namesOf(electedWithoutQuota.map((choiceId) => ({ choice_id: choiceId }))),
    surplusFrom: namesOf(previous?.elected_choices),
    surplusMoves: buildMoves(round.surplus_votes, byRow, textOf),
    transferFrom: namesOf(previous?.eliminated_choices),
    transferMoves: buildMoves(round.transferred_votes, byRow, textOf),
  };
}

/** Votes each option received, largest first, then in row order; amounts that round to zero are left out. */
function buildMoves(
  moves: MeekStvVoteCount[] | undefined,
  byRow: (a: { choiceId: string }, b: { choiceId: string }) => number,
  textOf: (choiceId: string) => string
): MeekStvRedistribution[] {
  return (moves ?? [])
    .filter((move) => move.vote_count > 0)
    .map((move) => ({ choiceId: move.choice_id, choiceText: textOf(move.choice_id), votes: move.vote_count }))
    .sort((a, b) => b.votes - a.votes || byRow(a, b));
}
