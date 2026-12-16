// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MeekStvRoundsView, MeekStvRoundStep, MeekStvRoundSummary } from '@lfx-one/shared/interfaces';
import { buildMeekStvRoundsView } from '@lfx-one/shared/utils';
import { beforeEach, describe, expect, it } from 'vitest';

import { VoteMeekStvRoundsComponent } from './vote-meek-stv-rounds.component';

const TEXT: Record<string, string> = { a: 'Candidate A', b: 'Candidate B', c: 'Candidate C', d: 'Candidate D' };
const counts = (votes: Record<string, number>): { choice_id: string; vote_count: number }[] =>
  Object.entries(votes).map(([choiceId, voteCount]) => ({ choice_id: choiceId, vote_count: voteCount }));

/** Two seats: A elected in round 1, its surplus moves in round 2 as D is eliminated, D's votes move in round 3 and C is elected. Upstream sends an elected surplus of 0. */
const SUMMARY: MeekStvRoundSummary[] = [
  {
    round_number: 1,
    votes: counts({ a: 5, b: 3, c: 2, d: 1 }),
    total_votes: 11,
    exhausted_votes: 0,
    threshold: 3.67,
    message: '',
    elected_choices: [{ choice_id: 'a', vote_count: 5, surplus_votes: 0 }],
  },
  {
    round_number: 2,
    votes: counts({ a: 3.67, b: 3.33, c: 3, d: 1 }),
    total_votes: 11,
    exhausted_votes: 0,
    threshold: 3.67,
    message: '',
    eliminated_choices: counts({ d: 1 }),
    surplus_votes: counts({ b: 0.33, c: 1 }),
  },
  {
    round_number: 3,
    votes: counts({ a: 3.67, b: 3.34, c: 3.5, d: 0 }),
    total_votes: 10,
    exhausted_votes: 0.49,
    threshold: 3.5,
    message: '',
    elected_choices: [{ choice_id: 'c', vote_count: 3.5, surplus_votes: 0 }],
    transferred_votes: counts({ b: 0.01, c: 0.5 }),
  },
];

const VIEW = buildMeekStvRoundsView(SUMMARY, ['a', 'c', 'b', 'd'], ['a', 'c'], (id) => TEXT[id] ?? id) as MeekStvRoundsView;

function step(roundNumber: number, overrides: Partial<MeekStvRoundStep> = {}): MeekStvRoundStep {
  return {
    roundNumber,
    quota: 4,
    elected: [],
    eliminated: [],
    eliminatedInTieBreak: false,
    electedWithoutQuota: [],
    surplusFrom: [],
    surplusMoves: [],
    transferFrom: [],
    transferMoves: [],
    ...overrides,
  };
}

describe('VoteMeekStvRoundsComponent', () => {
  let fixture: ComponentFixture<VoteMeekStvRoundsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [VoteMeekStvRoundsComponent] }).compileComponents();
    fixture = TestBed.createComponent(VoteMeekStvRoundsComponent);
  });

  function render(value: MeekStvRoundsView, testIds = true): HTMLElement {
    fixture.componentRef.setInput('rounds', value);
    fixture.componentRef.setInput('questionId', 'q1');
    fixture.componentRef.setInput('testIds', testIds);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Collapses whitespace so text split across elements compares as a sentence. */
  const textOf = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const cell = (el: HTMLElement, choiceId: string, round: number): HTMLElement | null =>
    el.querySelector(`[data-testid="vote-meek-stv-rounds-cell-${choiceId}-${round}"]`);
  /** Text of each innermost span: Angular drops whitespace between elements, so stacked spans are compared one by one. */
  const parts = (el: Element | null | undefined): string[] =>
    [...(el?.querySelectorAll('span') ?? [])].filter((span) => span.children.length === 0).map((span) => textOf(span));
  const stepParts = (el: HTMLElement, round: number): string[] => parts(el.querySelector(`[data-testid="vote-meek-stv-rounds-step-${round}"]`));

  it('renders the section with its linkable id, a column per round and the final round marker', () => {
    const el = render(VIEW);

    const section = el.querySelector('[data-testid="vote-meek-stv-rounds"]');
    expect(section?.id).toBe('vote-meek-stv-rounds-q1');
    expect(textOf(section?.querySelector('h5'))).toBe('Round-by-round count');
    const headers = [...el.querySelectorAll('thead th')].map((th) => textOf(th));
    expect(headers).toEqual(['Option', 'Round 1', 'Round 2', 'Round 3 Final round']);
  });

  it('keeps the scroll region keyboard focusable and labelled', () => {
    const region = render(VIEW).querySelector('[role="region"]');

    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(region?.getAttribute('aria-label')).toBe('Round-by-round count');
    expect(textOf(region?.querySelector('caption'))).toContain('quota per round');
  });

  it('shows decimal counts to two places with Elected and Eliminated labels', () => {
    const el = render(VIEW);

    expect(parts(cell(el, 'b', 2))).toEqual(['3.33']);
    expect(parts(cell(el, 'b', 3))).toEqual(['3.34']);
    expect(parts(cell(el, 'c', 3))).toEqual(['3.5', 'Elected']);
    expect(parts(cell(el, 'a', 1))).toEqual(['5', 'Elected']);
    expect(parts(cell(el, 'd', 2))).toEqual(['1', 'Eliminated']);
  });

  it('labels previously elected options and shows options out of the count as a dash', () => {
    const el = render(VIEW);

    expect(cell(el, 'a', 2)?.getAttribute('data-status')).toBe('seated');
    expect(parts(cell(el, 'a', 2))).toEqual(['3.67', 'Previously elected']);
    expect(parts(cell(el, 'a', 3))).toEqual(['3.67', 'Previously elected']);
    expect(cell(el, 'a', 2)?.classList).toContain('text-emerald-700');
    expect(cell(el, 'd', 3)?.getAttribute('data-status')).toBe('out');
    expect(cell(el, 'd', 3)?.querySelector('[aria-hidden="true"]')?.textContent).toBe('—');
    expect(textOf(cell(el, 'd', 3)?.querySelector('.sr-only'))).toBe('Not in this round');
  });

  it('shows known statuses with unknown counts instead of saying the option is not in the round', () => {
    const view = buildMeekStvRoundsView(
      [
        { ...SUMMARY[0], votes: [] },
        { ...SUMMARY[1], votes: [] },
      ],
      ['a', 'c', 'd'],
      ['a', 'c'],
      (id) => TEXT[id] ?? id
    ) as MeekStvRoundsView;
    const el = render(view);

    expect(parts(cell(el, 'a', 1))).toEqual(['5', 'Elected']);
    expect(parts(cell(el, 'a', 2))).toEqual(['—', 'Previously elected']);
    expect(parts(cell(el, 'c', 2))).toEqual(['—', 'Elected']);
    expect(parts(cell(el, 'd', 2))).toEqual(['1', 'Eliminated']);
    expect(textOf(cell(el, 'c', 2))).not.toContain('Not in this round');
  });

  it('lists total votes, exhausted votes and the quota per round', () => {
    const rows = [...render(VIEW).querySelectorAll('tfoot tr')].map((row) => [...row.children].map((child) => textOf(child)));

    expect(rows).toEqual([
      ['Total votes', '11', '11', '10'],
      ['Exhausted votes', '0', '0', '0.49'],
      ['Quota', '3.67', '3.67', '3.5'],
    ]);
  });

  it('defines total votes, exhausted votes and the quota', () => {
    const el = render(VIEW);
    const terms = [...el.querySelectorAll('dt')].map((dt) => textOf(dt));
    const definitions = [...el.querySelectorAll('dd')].map((dd) => textOf(dd));

    expect(terms).toEqual(['Total votes', 'Exhausted votes', 'Quota']);
    expect(definitions[0]).toBe('Votes held by the options in this round, rounded down to a whole number. Exhausted votes are not included.');
    expect(definitions[2]).toBe(
      'Votes an option needs to be elected in this round: the votes held by the options, before rounding down, divided by one more than the number of seats.'
    );
  });

  it('describes each round with elections, eliminations, surplus and transferred votes', () => {
    const el = render(VIEW);

    expect(textOf(el.querySelector('h6'))).toBe('How each round was decided');
    expect(stepParts(el, 1)).toEqual(['Round 1:', 'Candidate A reached the quota of 3.67 and was elected (Candidate A with 5, surplus 1.33).']);
    expect(stepParts(el, 2)).toEqual([
      'Round 2:',
      'Candidate D had the fewest votes and was eliminated (Candidate D with 1).',
      'Surplus from Candidate A moved: 1 to Candidate C, 0.33 to Candidate B.',
    ]);
    expect(stepParts(el, 3)).toEqual([
      'Round 3:',
      'Candidate C reached the quota of 3.5 and was elected (Candidate C with 3.5, surplus 0).',
      'Votes from Candidate D moved: 0.5 to Candidate C, 0.01 to Candidate B.',
    ]);
  });

  it('names several options in one sentence and omits an unknown source', () => {
    const el = render({
      ...VIEW,
      steps: [
        step(1, {
          quota: 3.33,
          elected: [
            { choiceText: 'Candidate A', votes: 4, surplus: 0.67 },
            { choiceText: 'Candidate B', votes: 3.5, surplus: 0.17 },
          ],
          transferMoves: [{ choiceId: 'c', choiceText: 'Candidate C', votes: 1.5 }],
        }),
      ],
    });

    expect(stepParts(el, 1)).toEqual([
      'Round 1:',
      'Candidate A and Candidate B reached the quota of 3.33 and were elected (Candidate A with 4, surplus 0.67; Candidate B with 3.5, surplus 0.17).',
      'Votes moved: 1.5 to Candidate C.',
    ]);
  });

  it('says which winners took the remaining seats when the count ended', () => {
    const el = render({
      ...VIEW,
      steps: [
        step(1, { electedWithoutQuota: ['Candidate C'], eliminated: [{ choiceText: 'Candidate D', votes: 1 }] }),
        step(2, { electedWithoutQuota: ['Candidate B', 'Candidate C'] }),
      ],
    });

    expect(stepParts(el, 1)).toEqual([
      'Round 1:',
      'Candidate C was elected to the remaining seat when the count ended, without reaching the quota.',
      'Candidate D had the fewest votes and was eliminated (Candidate D with 1).',
    ]);
    expect(stepParts(el, 2)).toEqual([
      'Round 2:',
      'Candidate B and Candidate C were elected to the remaining seats when the count ended, without reaching the quota.',
    ]);
  });

  it('says an option that reached the quota was eliminated in a tie-break for the remaining seat', () => {
    const el = render({
      ...VIEW,
      steps: [
        step(1, {
          elected: [{ choiceText: 'Candidate A', votes: 4, surplus: 0 }],
          eliminated: [{ choiceText: 'Candidate B', votes: 4 }],
          eliminatedInTieBreak: true,
        }),
      ],
    });

    expect(stepParts(el, 1)).toEqual([
      'Round 1:',
      'Candidate A reached the quota of 4 and was elected (Candidate A with 4, surplus 0).',
      'Candidate B reached the quota but was eliminated in a tie-break for the remaining seat (Candidate B with 4).',
    ]);
    expect(textOf(el.querySelector('[data-testid="vote-meek-stv-rounds-step-1"]'))).not.toContain('fewest votes');
  });

  it('counts the remaining seat by the options elected, not by the tie-break losers', () => {
    const el = render({
      ...VIEW,
      steps: [
        step(1, {
          quota: 2.5,
          elected: [{ choiceText: 'Candidate A', votes: 2.5, surplus: 0 }],
          eliminated: [
            { choiceText: 'Candidate C', votes: 2.5 },
            { choiceText: 'Candidate D', votes: 2.5 },
          ],
          eliminatedInTieBreak: true,
        }),
      ],
    });

    expect(stepParts(el, 1)[2]).toBe(
      'Candidate C and Candidate D reached the quota but were eliminated in a tie-break for the remaining seat (Candidate C with 2.5; Candidate D with 2.5).'
    );
  });

  it('counts the remaining seats by the options elected when one option loses the tie-break', () => {
    const el = render({
      ...VIEW,
      steps: [
        step(1, {
          quota: 2,
          elected: [
            { choiceText: 'Candidate A', votes: 2, surplus: 0 },
            { choiceText: 'Candidate B', votes: 2, surplus: 0 },
          ],
          eliminated: [{ choiceText: 'Candidate C', votes: 2 }],
          eliminatedInTieBreak: true,
        }),
      ],
    });

    expect(stepParts(el, 1)[2]).toBe('Candidate C reached the quota but was eliminated in a tie-break for the remaining seats (Candidate C with 2).');
  });

  it('keeps the fewest-votes sentence for an ordinary elimination, even at a count equal to the quota', () => {
    const el = render({ ...VIEW, steps: [step(1, { eliminated: [{ choiceText: 'Candidate D', votes: 4 }] })] });

    expect(stepParts(el, 1)).toEqual(['Round 1:', 'Candidate D had the fewest votes and was eliminated (Candidate D with 4).']);
  });

  it('qualifies the quota rule without claiming an elimination for a legacy round', () => {
    const view = buildMeekStvRoundsView(
      [
        {
          round_number: 1,
          votes: counts({ a: 4, b: 4 }),
          total_votes: 8,
          exhausted_votes: 0,
          threshold: 4,
          message: '',
          elected_choices: [
            { choice_id: 'a', vote_count: 4, surplus_votes: 0 },
            { choice_id: 'b', vote_count: 4, surplus_votes: 0 },
          ],
        },
      ],
      ['a', 'b'],
      ['a'],
      (id) => TEXT[id] ?? id
    ) as MeekStvRoundsView;
    const el = render(view);

    const intro = textOf(el.querySelector('section > p'));
    expect(intro).toContain('Options that reach the quota are elected if there are enough seats left.');
    expect(intro).toContain(
      'If a round shows a tie-break for the remaining seats, the options eliminated in that tie-break reached the quota but did not win a seat.'
    );
    expect(parts(cell(el, 'a', 1))).toEqual(['4', 'Elected']);
    expect(parts(cell(el, 'b', 1))).toEqual(['4', 'Elected']);
    expect(stepParts(el, 1).join(' ')).not.toContain('eliminated');
  });

  it('says when a round neither elected nor eliminated anyone', () => {
    const el = render({ ...VIEW, steps: [step(1)] });
    expect(stepParts(el, 1)).toEqual(['Round 1:', 'No option reached the quota or was eliminated in this round.']);
  });

  it('states that nobody was elected or eliminated even when votes moved', () => {
    const el = render({
      ...VIEW,
      steps: [
        step(1, { surplusMoves: [{ choiceId: 'b', choiceText: 'Candidate B', votes: 0.67 }] }),
        step(2, { transferMoves: [{ choiceId: 'c', choiceText: 'Candidate C', votes: 1.5 }] }),
      ],
    });

    expect(stepParts(el, 1)).toEqual(['Round 1:', 'No option reached the quota or was eliminated in this round.', 'Surplus moved: 0.67 to Candidate B.']);
    expect(stepParts(el, 2)).toEqual(['Round 2:', 'No option reached the quota or was eliminated in this round.', 'Votes moved: 1.5 to Candidate C.']);
  });

  it('renders the same content without test ids for voters', () => {
    const el = render(VIEW, false);

    expect(el.querySelector('[data-testid]')).toBeNull();
    expect(el.querySelector('section')?.id).toBe('vote-meek-stv-rounds-q1');
    expect(textOf(el)).toContain('How each round was decided');
    expect(textOf(el)).toContain('Votes from Candidate D moved: 0.5 to Candidate C, 0.01 to Candidate B.');
  });
});
