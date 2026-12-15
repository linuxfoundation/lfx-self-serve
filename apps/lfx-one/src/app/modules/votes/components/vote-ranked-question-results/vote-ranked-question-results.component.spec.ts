// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { IrvRoundsView, MeekStvRoundsView, RankedOutcome, RankedQuestionView, RankedStanding } from '@lfx-one/shared/interfaces';
import { beforeEach, describe, expect, it } from 'vitest';

import { VoteRankedQuestionResultsComponent } from './vote-ranked-question-results.component';

function question(overrides: Partial<RankedQuestionView> = {}): RankedQuestionView {
  return {
    questionId: 'q1',
    prompt: 'Rank the candidates',
    ranks: [1, 2],
    choiceDistributions: [
      {
        choiceId: 'c1',
        choiceText: 'Candidate One',
        totalRanked: 4,
        rankCounts: [
          { rank: 1, count: 3, percentage: 75 },
          { rank: 2, count: 1, percentage: 25 },
        ],
      },
      {
        choiceId: 'c2',
        choiceText: 'Candidate Two',
        totalRanked: 0,
        rankCounts: [
          { rank: 1, count: 0, percentage: 0 },
          { rank: 2, count: 0, percentage: 0 },
        ],
      },
    ],
    outcome: null,
    standings: [],
    irvRounds: null,
    meekStvRounds: null,
    seatCount: null,
    ...overrides,
  };
}

function outcome(overrides: Partial<RankedOutcome> = {}): RankedOutcome {
  return { kind: 'condorcet', result: 'winner', winnerTexts: ['Candidate One'], roundCount: 0, condorcetFallback: false, ...overrides };
}

function standing(choiceId: string, choiceText: string, overrides: Partial<RankedStanding> = {}): RankedStanding {
  return { choiceId, choiceText, rank: 1, label: null, round: null, headToHeadWins: null, headToHeadTotal: null, ...overrides };
}

/** A one-round instant-runoff count: Candidate One wins outright (#6152). */
const irvRounds: IrvRoundsView = {
  rounds: [{ roundNumber: 1, continuingBallots: 4, exhaustedBallots: 0, threshold: 3, isFinal: true }],
  rows: [
    { choiceId: 'c1', choiceText: 'Candidate One', cells: [{ roundNumber: 1, votes: 3, percentage: 75, status: 'winner' }] },
    { choiceId: 'c2', choiceText: 'Candidate Two', cells: [{ roundNumber: 1, votes: 1, percentage: 25, status: 'continuing' }] },
  ],
  steps: [
    {
      roundNumber: 1,
      kind: 'winner',
      choiceTexts: ['Candidate One'],
      votes: 3,
      continuingBallots: 4,
      threshold: 3,
      transfers: [],
      exhaustedFromElimination: 0,
      tieBreak: null,
      tieBreakLevel: null,
    },
  ],
};

/** A one-round Meek STV count: Candidate One reaches the quota of 2.67 with 3.5 votes (#6050). */
const meekStvRounds: MeekStvRoundsView = {
  rounds: [{ roundNumber: 1, totalVotes: 8, exhaustedVotes: 0, quota: 2.67, isFinal: true }],
  rows: [
    { choiceId: 'c1', choiceText: 'Candidate One', cells: [{ roundNumber: 1, votes: 3.5, status: 'elected' }] },
    { choiceId: 'c2', choiceText: 'Candidate Two', cells: [{ roundNumber: 1, votes: 2.5, status: 'continuing' }] },
  ],
  steps: [
    {
      roundNumber: 1,
      quota: 2.67,
      elected: [{ choiceText: 'Candidate One', votes: 3.5, surplus: 0.83 }],
      eliminated: [],
      eliminatedInTieBreak: false,
      electedWithoutQuota: [],
      surplusFrom: [],
      surplusMoves: [],
      transferFrom: [],
      transferMoves: [],
    },
  ],
};

const condorcetStandings: RankedStanding[] = [
  standing('c1', 'Candidate One', { label: 'winner', headToHeadWins: 1, headToHeadTotal: 1 }),
  standing('c2', 'Candidate Two', { rank: 2, headToHeadWins: 0, headToHeadTotal: 1 }),
];

describe('VoteRankedQuestionResultsComponent', () => {
  let fixture: ComponentFixture<VoteRankedQuestionResultsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [VoteRankedQuestionResultsComponent] }).compileComponents();
    fixture = TestBed.createComponent(VoteRankedQuestionResultsComponent);
  });

  function render(value: RankedQuestionView, variant?: 'creator' | 'voter', showOutcome?: boolean): HTMLElement {
    fixture.componentRef.setInput('question', value);
    if (variant) fixture.componentRef.setInput('variant', variant);
    if (showOutcome !== undefined) fixture.componentRef.setInput('showOutcome', showOutcome);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  /** Strips all whitespace: Angular drops inter-element whitespace, so adjacent elements' text runs together. */
  const squash = (text: string): string => text.replace(/\s+/g, '');
  const text = (el: Element | null | undefined): string => squash(el?.textContent ?? '');

  describe('creator', () => {
    it('renders rank rows with count and percent under test ids', () => {
      const el = render(question());

      expect(text(el.querySelector('[data-testid="vote-results-ranked-question-q1"] h4'))).toBe(squash('Rank the candidates'));
      const c1 = text(el.querySelector('[data-testid="vote-results-ranked-choice-c1"]'));
      expect(c1).toContain(squash('Candidate One 4 voters'));
      expect(c1).toContain(squash('Rank 1 3 75%'));
      expect(c1).toContain(squash('Rank 2 1 25%'));
      expect(el.querySelector<HTMLElement>('[data-testid="vote-results-ranked-choice-c1"] .bg-blue-500')?.style.width).toBe('75%');
      expect(text(el.querySelector('[data-testid="vote-results-ranked-choice-c2"]'))).toContain(squash('Candidate Two 0 voters'));
    });

    it('shows the empty states without a round-summary placeholder', () => {
      const el = render(question());

      expect(text(el.querySelector('[data-testid="vote-results-ranked-choice-c2"]'))).toContain(squash('No rankings recorded yet.'));
      expect(text(el)).not.toContain(squash('coming soon'));

      render(question({ choiceDistributions: [] }));
      expect(text(el.querySelector('[data-testid="vote-results-ranked-question-empty-q1"]'))).toBe(squash('No ranked results recorded yet for this question.'));
    });
  });

  describe('outcome and standings (lfx-self-serve-ops#2005)', () => {
    const banner = (el: HTMLElement): HTMLElement | null => el.querySelector('[data-testid="vote-results-ranked-outcome-q1"]');
    /** Banner text with single spaces, so word boundaries around the bolded names are checked too. */
    const bannerText = (el: HTMLElement): string => (banner(el)?.textContent ?? '').replace(/\s+/g, ' ').trim();

    it('hides the banner and standings unless showOutcome is set, keeping the rank distribution', () => {
      const el = render(question({ outcome: outcome(), standings: condorcetStandings }));

      expect(banner(el)).toBeNull();
      expect(el.querySelector('[data-testid^="vote-results-ranked-standing-"]')).toBeNull();
      expect(text(el)).not.toContain('Standings');
      expect(text(el)).toContain(squash('Rank distribution'));
    });

    it('renders the Condorcet winner banner and head-to-head standings above the distribution', () => {
      const el = render(question({ outcome: outcome(), standings: condorcetStandings }), 'creator', true);

      expect(banner(el)?.getAttribute('role')).toBe('status');
      expect(banner(el)?.querySelector('strong')?.textContent).toBe('Candidate One');
      expect(bannerText(el)).toBe('Candidate One is the winner. Preferred over every other option in head-to-head comparisons.');
      expect(banner(el)?.querySelector('.fa-trophy')).toBeTruthy();
      expect(text(el.querySelector('[data-testid="vote-results-ranked-standing-c1"]'))).toBe(
        squash('1st Candidate One Won 1 out of 1 possible head-to-head matchup Winner')
      );
      expect(text(el.querySelector('[data-testid="vote-results-ranked-standing-c2"]'))).toBe(
        squash('2nd Candidate Two Won 0 out of 1 possible head-to-head matchup')
      );
      expect(text(el)).toContain(squash('Rank distribution'));
      expect(text(el).indexOf('Standings')).toBeLessThan(text(el).indexOf(squash('Rank distribution')));
    });

    it.each([
      [
        outcome({ result: 'tie', winnerTexts: ['Candidate One', 'Candidate Two'] }),
        'There is a tie between Candidate One and Candidate Two. No single winner could be determined.',
      ],
      [outcome({ kind: 'irv', result: 'none', winnerTexts: [] }), 'No winner could be determined.'],
      [outcome({ kind: 'irv', roundCount: 3 }), 'Candidate One is the winner, with a majority of continuing ballots in round 3.'],
      [outcome({ kind: 'irv' }), 'Candidate One is the winner, with a majority of continuing ballots.'],
      [
        outcome({ kind: 'irv', roundCount: 2, condorcetFallback: true }),
        'No option beat every other option head-to-head, so instant-runoff elimination decided the result. Candidate One is the winner after 2 rounds.',
      ],
      [outcome({ kind: 'meek_stv', winnerTexts: ['Candidate One'] }), 'Candidate One was elected using Meek STV proportional counting.'],
      [
        outcome({ kind: 'meek_stv', winnerTexts: ['Candidate One', 'Candidate Two'] }),
        'Candidate One and Candidate Two were elected using Meek STV proportional counting.',
      ],
    ])('words the banner for each outcome (%#)', (value, expected) => {
      const el = render(question({ outcome: value }), 'creator', true);

      expect(bannerText(el)).toBe(expected);
    });

    it('uses the neutral icon for a tie or no winner', () => {
      const el = render(question({ outcome: outcome({ result: 'none', winnerTexts: [] }) }), 'creator', true);

      expect(banner(el)?.querySelector('.fa-scale-balanced')).toBeTruthy();
      expect(banner(el)?.querySelector('strong')).toBeNull();
    });

    it('labels tied, eliminated, elected and not-elected rows', () => {
      const el = render(
        question({
          outcome: outcome({ kind: 'irv', result: 'tie', winnerTexts: ['Candidate One', 'Candidate Two'] }),
          standings: [
            standing('c1', 'Candidate One', { label: 'tied' }),
            standing('c2', 'Candidate Two', { label: 'tied' }),
            standing('c3', 'Candidate Three', { rank: 3, label: 'eliminated', round: 2 }),
            standing('c4', 'Candidate Four', { rank: 4, label: 'survivor' }),
            standing('c5', 'Candidate Five', { rank: 11, label: 'elected', round: 4 }),
            standing('c6', 'Candidate Six', { rank: 22, label: 'not_elected' }),
          ],
        }),
        'creator',
        true
      );
      const row = (choiceId: string): string => text(el.querySelector(`[data-testid="vote-results-ranked-standing-${choiceId}"]`));

      expect(row('c1')).toBe(squash('1st Candidate One Tied'));
      expect(row('c2')).toBe(squash('1st Candidate Two Tied'));
      expect(row('c3')).toBe(squash('3rd Candidate Three Eliminated in round 2'));
      expect(row('c4')).toBe(squash('4th Candidate Four'));
      expect(row('c5')).toBe(squash('11th Candidate Five Elected in round 4'));
      expect(row('c6')).toBe(squash('22nd Candidate Six Not elected'));
    });

    it('renders the banner and standings for voters without test ids', () => {
      const el = render(question({ outcome: outcome(), standings: condorcetStandings }), 'voter', true);

      expect(text(el)).toContain(squash('Candidate One is the winner'));
      expect(text(el)).toContain(squash('1st Candidate One Won 1 out of 1 possible head-to-head matchup Winner'));
      expect(el.querySelector('[data-testid]')).toBeNull();
    });

    describe('round-by-round count (#6152)', () => {
      const irvQuestion = (): RankedQuestionView =>
        question({
          outcome: outcome({ kind: 'irv', roundCount: 1 }),
          standings: condorcetStandings.map((row) => ({ ...row, headToHeadWins: null, headToHeadTotal: null })),
          irvRounds,
        });

      it('renders the round view after the standings for a final instant-runoff outcome', () => {
        const el = render(irvQuestion(), 'creator', true);

        const rounds = el.querySelector('[data-testid="vote-irv-rounds"]');
        expect(rounds).toBeTruthy();
        expect(el.querySelector('[data-testid="vote-irv-rounds-cell-c1-1"]')?.textContent).toContain('Winner');
        const headings = [...el.querySelectorAll('h5')].map((heading) => heading.textContent?.trim());
        expect(headings).toEqual(['Standings', 'Round-by-round count', 'Rank distribution']);
      });

      it('hides the round view until the outcome is shown', () => {
        const el = render(irvQuestion(), 'creator', false);
        expect(el.querySelector('[data-testid="vote-irv-rounds"]')).toBeNull();
      });

      it('renders no round view for an outcome without rounds, such as Meek STV', () => {
        const el = render(question({ outcome: outcome({ kind: 'meek_stv' }), standings: condorcetStandings, irvRounds: null }), 'creator', true);
        expect(el.querySelector('[data-testid="vote-irv-rounds"]')).toBeNull();
      });
    });

    describe('Meek STV round-by-round count (#6050)', () => {
      const meekQuestion = (): RankedQuestionView =>
        question({
          outcome: outcome({ kind: 'meek_stv', roundCount: 1 }),
          standings: [standing('c1', 'Candidate One', { label: 'elected', round: 1 }), standing('c2', 'Candidate Two', { rank: 2, label: 'not_elected' })],
          meekStvRounds,
        });

      it('renders the Meek STV round view after the standings for a final Meek STV outcome', () => {
        const el = render(meekQuestion(), 'creator', true);

        expect(el.querySelector('[data-testid="vote-meek-stv-rounds"]')?.id).toBe('vote-meek-stv-rounds-q1');
        expect(el.querySelector('[data-testid="vote-meek-stv-rounds-cell-c1-1"]')?.textContent).toContain('3.5');
        expect(el.querySelector('[data-testid="vote-irv-rounds"]')).toBeNull();
        const headings = [...el.querySelectorAll('h5')].map((heading) => heading.textContent?.trim());
        expect(headings).toEqual(['Standings', 'Round-by-round count', 'Rank distribution']);
      });

      it('hides the Meek STV round view until the outcome is shown', () => {
        const el = render(meekQuestion(), 'creator', false);
        expect(el.querySelector('[data-testid="vote-meek-stv-rounds"]')).toBeNull();
        expect(el.querySelector('#vote-meek-stv-rounds-q1')).toBeNull();
      });

      it('keeps instant-runoff questions on the instant-runoff round view', () => {
        const el = render(question({ outcome: outcome({ kind: 'irv', roundCount: 1 }), irvRounds }), 'creator', true);
        expect(el.querySelector('[data-testid="vote-irv-rounds"]')).toBeTruthy();
        expect(el.querySelector('[data-testid="vote-meek-stv-rounds"]')).toBeNull();
      });
    });
  });

  describe('Meek STV seats (#6669)', () => {
    const seatLine = (el: HTMLElement): HTMLElement | null => el.querySelector('[data-testid="vote-results-ranked-seats-q1"]');
    const bannerText = (el: HTMLElement): string =>
      (el.querySelector('[data-testid="vote-results-ranked-outcome-q1"]')?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const meek = (seatCount: number | null): RankedQuestionView =>
      question({ seatCount, outcome: outcome({ kind: 'meek_stv', winnerTexts: ['Candidate One', 'Candidate Two'] }), standings: condorcetStandings });

    it.each([
      ['live', false],
      ['final', true],
    ])('shows the seat count under the prompt while %s', (_label, showOutcome) => {
      const el = render(question({ seatCount: 3 }), 'creator', showOutcome);

      expect(text(seatLine(el))).toBe(squash('Filling 3 seats'));
    });

    it('shows no seat line without a seat count', () => {
      const el = render(question(), 'creator', true);

      expect(seatLine(el)).toBeNull();
    });

    it('names the seat count in the Meek STV banner', () => {
      const el = render(meek(2), 'creator', true);

      expect(bannerText(el)).toBe('Candidate One and Candidate Two were elected to fill 2 seats using Meek STV proportional counting.');
    });

    it('keeps the plain Meek STV banner without a seat count', () => {
      const el = render(meek(null), 'creator', true);

      expect(bannerText(el)).toBe('Candidate One and Candidate Two were elected using Meek STV proportional counting.');
    });

    it('shows voters the seat line without a test id', () => {
      const el = render(question({ seatCount: 3 }), 'voter', true);

      expect(text(el)).toContain(squash('Filling 3 seats'));
      expect(seatLine(el)).toBeNull();
    });
  });

  describe('status and exact rank counts (#6305)', () => {
    const status = (el: HTMLElement): HTMLElement | null => el.querySelector('[data-testid="vote-results-ranked-status-q1"]');
    const rankCounts = (el: HTMLElement): HTMLDetailsElement | null => el.querySelector('[data-testid="vote-results-ranked-rank-counts-q1"]');

    it('says voting is in progress before the outcome is shown', () => {
      const el = render(question());

      expect(status(el)?.getAttribute('role')).toBe('status');
      expect(text(status(el))).toBe(squash('Voting in progress The vote is currently in progress. Final results will be available once voting has ended.'));
    });

    it('says the results are being finalized once voting has ended', () => {
      fixture.componentRef.setInput('isEnded', true);
      const el = render(question());

      expect(text(status(el))).toBe(squash('Finalizing results Voting has ended. The final outcome will appear once the final totals are confirmed.'));
    });

    it('says a draft has not opened yet', () => {
      fixture.componentRef.setInput('isDraft', true);
      const el = render(question());

      expect(text(status(el))).toBe(squash('Not open yet Voting has not opened yet. Results will be available once voting begins.'));
    });

    it('replaces the status with the outcome once it is shown', () => {
      fixture.componentRef.setInput('isEnded', true);
      const el = render(question({ outcome: outcome(), standings: condorcetStandings }), 'creator', true);

      expect(status(el)).toBeNull();
      expect(el.querySelector('[data-testid="vote-results-ranked-outcome-q1"]')).not.toBeNull();
    });

    for (const variant of ['creator', 'voter'] as const) {
      it(`labels released results without rankings as final for ${variant}`, () => {
        fixture.componentRef.setInput('isEnded', true);
        const empty = question({
          choiceDistributions: question().choiceDistributions.map((row) => ({
            ...row,
            totalRanked: 0,
            rankCounts: row.rankCounts.map((rank) => ({ ...rank, count: 0, percentage: 0 })),
          })),
        });
        const el = render(empty, variant, true);

        expect(text(el.querySelector('[role="status"]'))).toBe(squash('Final results Voting has ended. No rankings were recorded for this question.'));
        expect(text(el)).not.toContain(squash('Finalizing results'));
        expect(text(el)).not.toContain('Standings');
        expect(el.querySelector('.fa-trophy')).toBeNull();
        expect([...el.querySelectorAll('tbody tr')].map((row) => text(row))).toEqual([squash('Candidate One 0 0'), squash('Candidate Two 0 0')]);
        if (variant === 'voter') expect(el.querySelector('[data-testid]')).toBeNull();
      });
    }

    it('explains that the rank distribution is not the final result', () => {
      const el = render(question());

      expect(text(el)).toContain(squash('Rank distribution Preference distribution, not the final result.'));
    });

    it('lists exact counts for every option at each of the question ranks in a collapsed table', () => {
      const el = render(question());
      const details = rankCounts(el);

      expect(details?.open).toBe(false);
      expect(text(details?.querySelector('summary'))).toBe(squash('View exact rank counts'));
      expect([...(details?.querySelectorAll('thead th') ?? [])].map((th) => text(th))).toEqual(['Options', '1st', '2nd']);
      expect([...(details?.querySelectorAll('tbody tr') ?? [])].map((tr) => text(tr))).toEqual([squash('Candidate One 3 1'), squash('Candidate Two 0 0')]);
    });

    it('shows no exact rank counts without any ranks', () => {
      const el = render(question({ ranks: [], choiceDistributions: [] }));

      expect(rankCounts(el)).toBeNull();
    });

    it('shows the empty state, not zero bars, for an option nobody ranked', () => {
      const el = render(
        question({
          choiceDistributions: [
            {
              choiceId: 'c2',
              choiceText: 'Candidate Two',
              totalRanked: 0,
              rankCounts: [
                { rank: 1, count: 0, percentage: 0 },
                { rank: 2, count: 0, percentage: 0 },
              ],
            },
          ],
        })
      );

      const row = el.querySelector('[data-testid="vote-results-ranked-choice-c2"]');
      expect(text(row)).toContain(squash('No rankings recorded yet.'));
      expect(row?.querySelector('.bg-blue-500')).toBeNull();
    });
  });

  describe('voter', () => {
    it('renders the rank rows without test ids or empty states', () => {
      const el = render(question(), 'voter');

      expect(text(el)).toContain(squash('Rank the candidates'));
      expect(text(el)).toContain(squash('Candidate One 4 voters'));
      expect(text(el)).toContain(squash('Rank 1 3 75%'));
      expect(el.querySelector('[data-testid]')).toBeNull();
      expect(text(el)).not.toContain(squash('No rankings recorded yet.'));
    });

    it('renders no empty-question message or rank distribution heading', () => {
      const el = render(question({ choiceDistributions: [] }), 'voter');

      expect(text(el)).not.toContain(squash('No ranked results recorded yet'));
      expect(text(el)).not.toContain(squash('Rank distribution'));
      expect(el.querySelector('details')).toBeNull();
    });

    it('renders the status banner without a test id (#6305)', () => {
      const el = render(question(), 'voter');

      expect(text(el.querySelector('[role="status"]'))).toContain(squash('Voting in progress'));
      expect(el.querySelector('[data-testid]')).toBeNull();
    });

    it('renders the round-by-round count without test ids (#6152)', () => {
      const el = render(question({ outcome: outcome({ kind: 'irv', roundCount: 1 }), irvRounds }), 'voter', true);

      expect(text(el)).toContain(squash('Round-by-round count'));
      expect(text(el)).toContain(squash('Round 1: Candidate One won with 3 of 4 continuing ballots (majority needed: 3).'));
      expect(el.querySelector('[data-testid]')).toBeNull();
    });

    it('renders the Meek STV round-by-round count without test ids (#6050)', () => {
      const el = render(question({ outcome: outcome({ kind: 'meek_stv', roundCount: 1 }), meekStvRounds }), 'voter', true);

      expect(text(el)).toContain(squash('Round 1: Candidate One reached the quota of 2.67 and was elected (Candidate One with 3.5, surplus 0.83).'));
      expect(el.querySelector('#vote-meek-stv-rounds-q1')).toBeTruthy();
      expect(el.querySelector('[data-testid]')).toBeNull();
    });
  });

  describe('voter links (#3914, #4450)', () => {
    const viewLink = (choiceId: string): HTMLButtonElement | null =>
      fixture.nativeElement.querySelector(`button[data-testid="vote-results-ranked-choice-${choiceId}-view-voters"]`);

    it('renders no links by default', () => {
      render(question());

      expect(viewLink('c1')).toBeNull();
    });

    it('updates the Rank 1 link when the question changes', () => {
      fixture.componentRef.setInput('showVoterLinks', true);
      render(question());
      expect(viewLink('c1')?.textContent?.trim()).toBe('3');

      render(
        question({
          choiceDistributions: [
            {
              choiceId: 'c3',
              choiceText: 'Candidate Three',
              totalRanked: 3,
              rankCounts: [
                { rank: 2, count: 2, percentage: 67 },
                { rank: 1, count: 1, percentage: 33 },
              ],
            },
          ],
        })
      );

      expect(viewLink('c1')).toBeNull();
      expect(viewLink('c3')?.textContent?.trim()).toBe('1');
      expect(viewLink('c3')?.getAttribute('aria-label')).toBe('View the 1 voter who ranked Candidate Three first');
    });

    it('makes the Rank 1 count the link and emits the question and choice key', () => {
      fixture.componentRef.setInput('showVoterLinks', true);
      render(question());
      const emitted: string[] = [];
      fixture.componentInstance.viewVoters.subscribe((key) => emitted.push(key));

      expect(viewLink('c1')?.getAttribute('aria-label')).toBe('View the 3 voters who ranked Candidate One first');
      expect(viewLink('c2')).toBeNull();
      expect(fixture.nativeElement.querySelectorAll('[data-testid$="-view-voters"]').length).toBe(1);
      viewLink('c1')!.click();
      expect(emitted).toEqual(['q1:c1']);
    });

    it('keeps the Rank 2 count as plain text', () => {
      fixture.componentRef.setInput('showVoterLinks', true);
      render(question());

      expect(fixture.nativeElement.querySelectorAll('button').length).toBe(1);
    });
  });
});
