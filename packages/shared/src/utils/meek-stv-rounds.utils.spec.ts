// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { MeekStvRoundSummary } from '../interfaces/poll.interface';
import { buildMeekStvRoundsView, formatMeekStvCount } from './meek-stv-rounds.utils';

const TEXT: Record<string, string> = { a: 'Candidate A', b: 'Candidate B', c: 'Candidate C', d: 'Candidate D' };
const textOf = (id: string): string => TEXT[id] ?? id;
const counts = (votes: Record<string, number>): { choice_id: string; vote_count: number }[] =>
  Object.entries(votes).map(([choice_id, vote_count]) => ({ choice_id, vote_count }));

/** One round as the voting service sends it: two-decimal counts, a snapshot that keeps eliminated options at 0, and an elected surplus of 0 (meek-stv logs it before computing it). */
function round(
  roundNumber: number,
  votes: Record<string, number>,
  opts: {
    total?: number;
    exhausted?: number;
    quota?: number;
    elected?: Record<string, [number, number]>;
    eliminated?: Record<string, number>;
    surplus?: Record<string, number>;
    transfers?: Record<string, number>;
  } = {}
): MeekStvRoundSummary {
  return {
    round_number: roundNumber,
    votes: counts(votes),
    total_votes: opts.total ?? 11,
    exhausted_votes: opts.exhausted ?? 0,
    threshold: opts.quota ?? 3.67,
    message: '',
    ...(opts.elected
      ? { elected_choices: Object.entries(opts.elected).map(([choice_id, [vote_count, surplus_votes]]) => ({ choice_id, vote_count, surplus_votes })) }
      : {}),
    ...(opts.eliminated ? { eliminated_choices: counts(opts.eliminated) } : {}),
    ...(opts.surplus ? { surplus_votes: counts(opts.surplus) } : {}),
    ...(opts.transfers ? { transferred_votes: counts(opts.transfers) } : {}),
  };
}

const WINNERS = ['a', 'c'];

/** Two seats: A elected in round 1, its surplus moves in round 2 as D is eliminated, D's votes move in round 3 and C is elected. */
const ROUNDS: MeekStvRoundSummary[] = [
  round(1, { a: 5, b: 3, c: 2, d: 1 }, { elected: { a: [5, 0] } }),
  round(2, { a: 3.67, b: 3.33, c: 3, d: 1 }, { surplus: { b: 0.33, c: 1 }, eliminated: { d: 1 } }),
  round(3, { a: 3.67, b: 3.34, c: 3.5, d: 0 }, { total: 10, exhausted: 0.49, quota: 3.5, transfers: { b: 0.01, c: 0.5 }, elected: { c: [3.5, 0] } }),
];

describe('buildMeekStvRoundsView', () => {
  it('returns null when there are no rounds', () => {
    expect(buildMeekStvRoundsView([], ['a'], [], textOf)).toBeNull();
  });

  it('sorts rounds by round number and marks only the last as final', () => {
    const view = buildMeekStvRoundsView([...ROUNDS].reverse(), ['a', 'c'], WINNERS, textOf);

    expect(view?.rounds).toEqual([
      { roundNumber: 1, totalVotes: 11, exhaustedVotes: 0, quota: 3.67, isFinal: false },
      { roundNumber: 2, totalVotes: 11, exhaustedVotes: 0, quota: 3.67, isFinal: false },
      { roundNumber: 3, totalVotes: 10, exhaustedVotes: 0.49, quota: 3.5, isFinal: true },
    ]);
  });

  it('orders rows by the given choice ids, then other counted choices in first-seen order', () => {
    const extra = [...ROUNDS.slice(0, 2), { ...ROUNDS[2], votes: [...ROUNDS[2].votes, { choice_id: 'e', vote_count: 0 }] }];
    const view = buildMeekStvRoundsView(extra, ['a', 'c'], WINNERS, textOf);

    expect(view?.rows.map((row) => [row.choiceId, row.choiceText])).toEqual([
      ['a', 'Candidate A'],
      ['c', 'Candidate C'],
      ['b', 'Candidate B'],
      ['d', 'Candidate D'],
      ['e', 'e'],
    ]);
    expect(view?.rows[4].cells.map((cell) => cell.status)).toEqual(['out', 'out', 'continuing']);
  });

  it('marks elected options seated in later rounds and eliminated options out afterwards', () => {
    const view = buildMeekStvRoundsView(ROUNDS, ['a', 'c'], WINNERS, textOf);
    const statuses = Object.fromEntries(view?.rows.map((row) => [row.choiceId, row.cells.map((cell) => cell.status)]) ?? []);

    expect(statuses).toEqual({
      a: ['elected', 'seated', 'seated'],
      c: ['continuing', 'continuing', 'elected'],
      b: ['continuing', 'continuing', 'continuing'],
      d: ['continuing', 'eliminated', 'out'],
    });
    expect(view?.rows.find((row) => row.choiceId === 'd')?.cells[2].votes).toBeNull();
  });

  it('keeps event-only options and their supplied election or elimination counts without a vote snapshot', () => {
    const rounds = [round(1, {}, { elected: { a: [5, 0] }, eliminated: { d: 1.5 } }), round(2, {})];
    const view = buildMeekStvRoundsView(rounds, [], ['a'], textOf);

    expect(view?.rows.map((row) => row.choiceId)).toEqual(['a', 'd']);
    expect(view?.rows[0].cells).toEqual([
      { roundNumber: 1, votes: 5, status: 'elected' },
      { roundNumber: 2, votes: null, status: 'seated' },
    ]);
    expect(view?.rows[1].cells).toEqual([
      { roundNumber: 1, votes: 1.5, status: 'eliminated' },
      { roundNumber: 2, votes: null, status: 'out' },
    ]);
  });

  it('marks a declared remaining-seat winner elected even with no snapshot or event count', () => {
    const view = buildMeekStvRoundsView([round(1, { b: 2 }), round(2, {})], ['b'], ['c'], textOf);

    expect(view?.rows.map((row) => row.choiceId)).toEqual(['b', 'c']);
    expect(view?.rows[1].cells).toEqual([
      { roundNumber: 1, votes: null, status: 'out' },
      { roundNumber: 2, votes: null, status: 'elected' },
    ]);
    expect(view?.steps[1].electedWithoutQuota).toEqual(['Candidate C']);
    expect(view?.rows[0].cells[1]).toEqual({ roundNumber: 2, votes: null, status: 'out' });
  });

  it('prefers the round snapshot count over an event count, including zero', () => {
    const view = buildMeekStvRoundsView([round(1, { a: 0 }, { elected: { a: [5, 0] } })], ['a'], ['a'], textOf);

    expect(view?.rows[0].cells[0]).toEqual({ roundNumber: 1, votes: 0, status: 'elected' });
  });

  it('keeps two-decimal counts exactly as sent', () => {
    const view = buildMeekStvRoundsView(ROUNDS, ['a', 'c'], WINNERS, textOf);
    const votes = Object.fromEntries(view?.rows.map((row) => [row.choiceId, row.cells.map((cell) => cell.votes)]) ?? []);

    expect(votes['a']).toEqual([5, 3.67, 3.67]);
    expect(votes['b']).toEqual([3, 3.33, 3.34]);
    expect(votes['c']).toEqual([2, 3, 3.5]);
  });

  it("derives an elected option's surplus from its votes over the round's quota, since upstream always sends 0", () => {
    const rounds = [round(1, { a: 6, b: 2, c: 2 }, { total: 10, quota: 3.33, elected: { a: [6, 0] } })];
    const step = buildMeekStvRoundsView(rounds, ['a', 'b', 'c'], ['a'], textOf)?.steps[0];

    expect(step?.elected).toEqual([{ choiceText: 'Candidate A', votes: 6, surplus: 2.67 }]);
  });

  it('marks a winner seated when the count ended, without reaching the quota, as elected in the final round', () => {
    const rounds = [
      round(1, { a: 6, b: 2, c: 2 }, { total: 10, quota: 3.33, elected: { a: [6, 0] } }),
      round(2, { a: 3.33, b: 3.2, c: 3.3 }, { total: 9, exhausted: 0.17, quota: 3.33, surplus: { b: 1.2, c: 1.3 }, eliminated: { b: 3.2 } }),
    ];
    const view = buildMeekStvRoundsView(rounds, ['a', 'c', 'b'], ['a', 'c'], textOf);
    const statuses = Object.fromEntries(view?.rows.map((row) => [row.choiceId, row.cells.map((cell) => cell.status)]) ?? []);

    expect(statuses).toEqual({ a: ['elected', 'seated'], c: ['continuing', 'elected'], b: ['continuing', 'eliminated'] });
    expect(view?.steps.map((step) => step.electedWithoutQuota)).toEqual([[], ['Candidate C']]);
    expect(view?.steps[1].elected).toEqual([]);
  });

  it('names several remaining-seat winners in row order and ignores winners already elected or eliminated in a round', () => {
    const rounds = [
      round(1, { a: 4, b: 3, c: 2, d: 1 }, { total: 10, quota: 2.5, elected: { a: [4, 0], b: [3, 0] }, eliminated: { d: 1 } }),
      round(2, { a: 2.5, b: 2.5, c: 2.2, d: 0 }),
    ];
    const view = buildMeekStvRoundsView(rounds, ['a', 'b', 'c', 'd'], ['c', 'a', 'd', 'b', 'e'], textOf);

    expect(view?.steps.map((step) => step.electedWithoutQuota)).toEqual([[], ['Candidate C', 'e']]);
    expect(view?.rows.find((row) => row.choiceId === 'd')?.cells.map((cell) => cell.status)).toEqual(['eliminated', 'out']);
  });

  it('describes each round with the previous round as the source of surplus and transferred votes', () => {
    const view = buildMeekStvRoundsView(ROUNDS, ['a', 'c'], WINNERS, textOf);

    expect(view?.steps).toEqual([
      {
        roundNumber: 1,
        quota: 3.67,
        elected: [{ choiceText: 'Candidate A', votes: 5, surplus: 1.33 }],
        eliminated: [],
        eliminatedInTieBreak: false,
        electedWithoutQuota: [],
        surplusFrom: [],
        surplusMoves: [],
        transferFrom: [],
        transferMoves: [],
      },
      {
        roundNumber: 2,
        quota: 3.67,
        elected: [],
        eliminated: [{ choiceText: 'Candidate D', votes: 1 }],
        eliminatedInTieBreak: false,
        electedWithoutQuota: [],
        surplusFrom: ['Candidate A'],
        surplusMoves: [
          { choiceId: 'c', choiceText: 'Candidate C', votes: 1 },
          { choiceId: 'b', choiceText: 'Candidate B', votes: 0.33 },
        ],
        transferFrom: [],
        transferMoves: [],
      },
      {
        roundNumber: 3,
        quota: 3.5,
        elected: [{ choiceText: 'Candidate C', votes: 3.5, surplus: 0 }],
        eliminated: [],
        eliminatedInTieBreak: false,
        electedWithoutQuota: [],
        surplusFrom: [],
        surplusMoves: [],
        transferFrom: ['Candidate D'],
        transferMoves: [
          { choiceId: 'c', choiceText: 'Candidate C', votes: 0.5 },
          { choiceId: 'b', choiceText: 'Candidate B', votes: 0.01 },
        ],
      },
    ]);
  });

  it.each<[string, MeekStvRoundSummary[], string[], boolean[]]>([
    [
      'a round that elected options and eliminated others, even at counts equal to the quota',
      [round(1, { a: 3.67, b: 3.67, c: 3.67 }, { quota: 3.67, elected: { a: [3.67, 0], b: [3.67, 0] }, eliminated: { c: 3.67 } })],
      ['a', 'b'],
      [true],
    ],
    ['a round that only eliminated', [round(1, { a: 3, d: 1 }, { eliminated: { d: 1 } })], [], [false]],
    ['a round that only elected', [round(1, { a: 5, b: 3 }, { elected: { a: [5, 0] } })], ['a'], [false]],
    [
      'a final round with remaining-seat winners and an ordinary elimination',
      [
        round(1, { a: 6, b: 2, c: 2 }, { total: 10, quota: 3.33, elected: { a: [6, 0] } }),
        round(2, { a: 3.33, b: 3.2, c: 3.3 }, { total: 9, quota: 3.33, eliminated: { b: 3.2 } }),
      ],
      ['a', 'c'],
      [false, false],
    ],
  ])('marks eliminations as a quota tie-break only in %s', (_name, rounds, winners, expected) => {
    const view = buildMeekStvRoundsView(rounds, ['a', 'b', 'c', 'd'], winners, textOf);

    expect(view?.steps.map((step) => step.eliminatedInTieBreak)).toEqual(expected);
  });

  it('leaves moves unattributed when the previous round elected and eliminated nobody, and drops zero amounts', () => {
    const rounds = [round(1, { a: 2, b: 2 }), round(2, { a: 2.67, b: 2 }, { surplus: { a: 0.67, b: 0 } })];
    const step = buildMeekStvRoundsView(rounds, ['a', 'b'], [], textOf)?.steps[1];

    expect(step?.surplusFrom).toEqual([]);
    expect(step?.surplusMoves).toEqual([{ choiceId: 'a', choiceText: 'Candidate A', votes: 0.67 }]);
  });

  it('orders equal moves by row position', () => {
    const rounds = [round(1, { a: 5, b: 1, c: 1 }, { elected: { a: [5, 1] } }), round(2, { a: 4, b: 1.5, c: 1.5 }, { surplus: { c: 0.5, b: 0.5 } })];
    const step = buildMeekStvRoundsView(rounds, ['a', 'b', 'c'], [], textOf)?.steps[1];

    expect(step?.surplusMoves.map((move) => move.choiceId)).toEqual(['b', 'c']);
  });
});

describe('formatMeekStvCount', () => {
  it.each([
    [12, '12'],
    [1.5, '1.5'],
    [3.333, '3.33'],
    [3.34, '3.34'],
    [0.67, '0.67'],
    [0.01, '0.01'],
    [1234.5, '1,234.5'],
  ])('formats %s as %s', (value, expected) => {
    expect(formatMeekStvCount(value)).toBe(expected);
  });

  it('shows a dash for a value that is not a finite number', () => {
    expect(formatMeekStvCount(Number.NaN)).toBe('—');
    expect(formatMeekStvCount(Number.POSITIVE_INFINITY)).toBe('—');
  });
});
