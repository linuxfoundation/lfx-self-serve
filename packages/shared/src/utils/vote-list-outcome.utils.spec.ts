// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import { PollType } from '../enums/poll.enum';
import type { PollQuestionResult, Vote, VoteResultsResponse } from '../interfaces/poll.interface';
import { buildCondorcetOverviewOutcome, buildCondorcetQuestionViews } from './condorcet-results.utils';
import { buildMajorityOverviewOutcome, buildMajorityQuestionOutcomes, toMajorityRules } from './majority-results.utils';
import { buildVoteListOutcome, countVoteListOutcomeStates } from './vote-list-outcome.utils';
import { buildRankedOverviewOutcome, buildRankedQuestionViews, buildVoteResultsQuestions } from './vote-results.utils';

type OutcomeVote = Pick<Vote, 'poll_type' | 'num_winners' | 'quorum_percentage' | 'winning_threshold_percentage'>;

/** One count question; `counts` maps option text to votes in ballot order. */
function countQuestion(counts: Record<string, number>, questionId = 'q1'): PollQuestionResult {
  const names = Object.keys(counts);
  return {
    question: {
      question_id: questionId,
      prompt: 'Approve the charter?',
      type: 'single_choice',
      choices: names.map((name) => ({ choice_id: `c-${name}`, choice_text: name })),
    },
    generic_choice_votes: names.map((name) => ({ choice_id: `c-${name}`, vote_count: counts[name], percentage: 0 })),
  };
}

/** One ranked question over `ids` (texts "Option <ID>"), won by `winnerIds`. */
function rankedQuestion(ids: string[], winnerIds: string[], usedIrv = false): PollQuestionResult {
  return {
    question: {
      question_id: 'q1',
      prompt: 'Elect the chair',
      type: 'single_choice',
      choices: ids.map((id) => ({ choice_id: id, choice_text: `Option ${id.toUpperCase()}` })),
    },
    ranked_choice_votes: ids.map((id) => ({ choice_id: id, rank_counts: [{ rank: 1, count: 1 }] })),
    ranked_choice_winner_info: {
      poll_choices: winnerIds.map((id) => ({ choice_id: id, choice_text: `Option ${id.toUpperCase()}` })),
      condorcet_irv_used_for_eliminations: usedIrv,
    },
  };
}

function results(pollResults: PollQuestionResult[], cast = 10, recipients = 10, abstained = 0): VoteResultsResponse {
  return {
    poll_results: pollResults,
    comment_results: [],
    num_recipients: recipients,
    num_votes_cast: cast,
    num_abstained: abstained,
    poll_end_time: '2026-11-01T00:00:00Z',
  };
}

const majority = (quorum: number | null = null, threshold: number | null = 50): OutcomeVote => ({
  poll_type: PollType.MAJORITY,
  quorum_percentage: quorum ?? undefined,
  winning_threshold_percentage: threshold ?? undefined,
});

const methodVote = (pollType: PollType, numWinners?: number): OutcomeVote => ({ poll_type: pollType, num_winners: numWinners });

describe('buildVoteListOutcome (#6221)', () => {
  describe('Majority', () => {
    it.each([
      ['Yes wins a Yes/No vote', majority(50), results([countQuestion({ Yes: 11, No: 1 })], 13, 15, 1), 'passed', '11 Yes · 1 No · 1 abstain'],
      ['No wins a Yes/No vote', majority(50), results([countQuestion({ Yes: 2, No: 8 })]), 'did_not_pass', '8 No · 2 Yes'],
      ['Yes and No tie', majority(50), results([countQuestion({ Yes: 5, No: 5 })]), 'did_not_pass', 'Tied: Yes and No · 5 Yes · 5 No'],
      ['the quorum is missed', majority(80), results([countQuestion({ Yes: 3, No: 0 })], 3, 10), 'did_not_pass', 'No winner · 3 Yes'],
      ['the threshold is missed', majority(null, 67), results([countQuestion({ Yes: 6, No: 4 })]), 'did_not_pass', 'No winner · 6 Yes · 4 No'],
      ['Yes wins with padded, mixed-case choices', majority(), results([countQuestion({ ' yes ': 4, NO: 1 })]), 'passed', '4  yes  · 1 NO'],
      ['no option gets a vote', majority(), results([countQuestion({ Yes: 0, No: 0 })], 2, 10, 2), 'did_not_pass', '2 abstain'],
    ])('reads %s', (_case, vote, payload, tag, tally) => {
      expect(buildVoteListOutcome(vote, payload)).toEqual({ state: 'final', tag, tally });
    });

    it.each([
      ['a choice wins as Decided, naming the winner', majority(50), results([countQuestion({ 'Option A': 6, 'Option B': 2 })]), 'decided', 'Winner: Option A'],
      [
        'a rejecting sentence choice wins as Decided, never Passed',
        majority(50),
        results([countQuestion({ 'Yes, adopt the six-month cadence': 2, 'No, keep the three-month cadence': 7 })]),
        'decided',
        'Winner: No, keep the three-month cadence',
      ],
      ['a tie as Did not pass', majority(50), results([countQuestion({ 'Option A': 4, 'Option B': 4 })]), 'did_not_pass', 'Tied: Option A and Option B'],
      ['a missed threshold as Did not pass', majority(null, 67), results([countQuestion({ 'Option A': 6, 'Option B': 4 })]), 'did_not_pass', 'No winner'],
      ['a missed quorum as Did not pass', majority(80), results([countQuestion({ 'Option A': 3, 'Option B': 0 })], 3, 10), 'did_not_pass', 'No winner'],
      ['no option votes as Did not pass', majority(), results([countQuestion({ 'Option A': 0, 'Option B': 0 })], 2, 10, 2), 'did_not_pass', '2 abstain'],
    ])('reads a non-Yes/No question with %s', (_case, vote, payload, tag, tally) => {
      expect(buildVoteListOutcome(vote, payload)).toEqual({ state: 'final', tag, tally });
    });

    it('agrees with the detail page Overview on a non-Yes/No question', () => {
      for (const counts of [
        { 'Option A': 6, 'Option B': 2 },
        { 'Option A': 4, 'Option B': 4 },
        { 'Option A': 0, 'Option B': 0 },
      ]) {
        const vote = majority(50);
        const payload = results([countQuestion(counts)]);
        const [question] = buildVoteResultsQuestions(payload, true);
        const [verdict] = buildMajorityQuestionOutcomes(payload, toMajorityRules(vote), true);
        const overview = buildMajorityOverviewOutcome(question, verdict);
        const outcome = buildVoteListOutcome(vote, payload);
        expect(outcome.tag === 'decided').toBe(overview.result === 'winner');
        if (overview.winnerTexts.length) expect(outcome.tally).toBe(`${overview.label}: ${overview.winnerTexts.join(' and ')}`);
      }
    });
  });

  describe('Plurality', () => {
    const plurality: OutcomeVote = { poll_type: PollType.GENERIC };

    it.each([
      ['the winner', { 'Option A': 3, 'Option B': 5, 'Option C': 3 }, 0, 'Winner: Option B'],
      ['a tie for the most votes', { 'Option A': 4, 'Option B': 4, 'Option C': 1 }, 2, 'Tied: Option A and Option B'],
      [
        'a winning sentence choice, never its count',
        { 'Adopt the revised 2027 budget with a 10% contingency': 12, 'Keep the 2026 budget': 3 },
        1,
        'Winner: Adopt the revised 2027 budget with a 10% contingency',
      ],
      ['Yes/No counts by count, ballot order breaking ties, then abstentions', { Yes: 3, No: 3 }, 1, '3 Yes · 3 No · 1 abstain'],
      ['no votes cast', { 'Option A': 0, 'Option B': 0 }, 0, 'No votes cast'],
      ['abstentions only', { 'Option A': 0, 'Option B': 0 }, 2, '2 abstain'],
    ])('names %s', (_case, counts, abstained, tally) => {
      expect(buildVoteListOutcome(plurality, results([countQuestion(counts)], 10, 10, abstained))).toEqual({ state: 'final', tag: 'decided', tally });
    });

    it('keeps a Yes/No Plurality vote Decided, as the detail page never declares it passed', () => {
      expect(buildVoteListOutcome(plurality, results([countQuestion({ Yes: 9, No: 1 })]))).toEqual({ state: 'final', tag: 'decided', tally: '9 Yes · 1 No' });
    });

    it('treats a missing abstention count as none', () => {
      const payload = { ...results([countQuestion({ Yes: 2, No: 0 })]), num_abstained: undefined };
      expect(buildVoteListOutcome(plurality, payload).tally).toBe('2 Yes');
    });
  });

  describe('ranked methods', () => {
    it.each([
      ['an IRV winner', methodVote(PollType.INSTANT_RUNOFF_VOTE), rankedQuestion(['a', 'b', 'c'], ['b']), 'Winner: Option B'],
      ['an IRV tie', methodVote(PollType.INSTANT_RUNOFF_VOTE), rankedQuestion(['a', 'b', 'c'], ['a', 'b']), 'Tied: Option A and Option B'],
      ['Meek STV seats', methodVote(PollType.MEEK_STV, 3), rankedQuestion(['a', 'b', 'c', 'd'], ['a', 'b', 'c']), 'Elected: Option A, Option B and Option C'],
      ['a Condorcet winner', methodVote(PollType.CONDORCET_IRV), rankedQuestion(['a', 'b', 'c'], ['c']), 'Winner: Option C'],
      ['a Condorcet tie', methodVote(PollType.CONDORCET_IRV), rankedQuestion(['a', 'b', 'c'], ['a', 'c']), 'Tied: Option A and Option C'],
      ['Condorcet returning every candidate', methodVote(PollType.CONDORCET_IRV), rankedQuestion(['a', 'b'], ['a', 'b']), 'No winner'],
      ['no Meek STV seats', methodVote(PollType.MEEK_STV), rankedQuestion(['a', 'b'], []), 'No winner'],
      ['no ranked votes', methodVote(PollType.INSTANT_RUNOFF_VOTE), { ...rankedQuestion(['a', 'b'], ['a']), ranked_choice_votes: [] }, 'No winner'],
    ])('reads %s', (_case, vote, question, tally) => {
      expect(buildVoteListOutcome(vote, results([question]))).toEqual({ state: 'final', tag: 'decided', tally });
    });

    it('names the same winners as the detail page Overview', () => {
      const irv = results([rankedQuestion(['a', 'b', 'c'], ['a', 'b'])]);
      const [irvView] = buildRankedQuestionViews(irv, PollType.INSTANT_RUNOFF_VOTE);
      expect(buildVoteListOutcome({ poll_type: PollType.INSTANT_RUNOFF_VOTE }, irv).tally).toBe(
        `Tied: ${buildRankedOverviewOutcome(irvView)?.winnerTexts.join(' and ')}`
      );

      const condorcet = results([rankedQuestion(['a', 'b', 'c'], ['c'], true)]);
      const [condorcetView] = buildCondorcetQuestionViews(condorcet, null);
      expect(buildVoteListOutcome({ poll_type: PollType.CONDORCET_IRV }, condorcet).tally).toBe(
        `Winner: ${buildCondorcetOverviewOutcome(condorcetView).winnerTexts[0]}`
      );
    });
  });

  it('reads Decided with the question count for a multi-question vote of any method', () => {
    const payload = results([countQuestion({ Yes: 9, No: 1 }), countQuestion({ Yes: 1, No: 9 }, 'q2')]);
    for (const pollType of Object.values(PollType)) {
      expect(buildVoteListOutcome({ poll_type: pollType }, payload)).toEqual({ state: 'final', tag: 'decided', tally: '2 questions' });
    }
  });

  it.each([
    ['a Majority vote as Did not pass', majority(50), 0, 'did_not_pass', 'No votes cast'],
    ['a Majority vote with abstentions as Did not pass', majority(50), 2, 'did_not_pass', '2 abstain'],
    ['a Plurality vote as Decided', methodVote(PollType.GENERIC), 0, 'decided', 'No votes cast'],
    ['an IRV vote as Decided with no winner', methodVote(PollType.INSTANT_RUNOFF_VOTE), 0, 'decided', 'No winner'],
    ['a Condorcet vote as Decided with no winner', methodVote(PollType.CONDORCET_IRV), 0, 'decided', 'No winner'],
  ])('reads no per-question results on %s, like a vote with no votes cast', (_case, vote, abstained, tag, tally) => {
    expect(buildVoteListOutcome(vote, results([], abstained, 10, abstained))).toEqual({ state: 'final', tag, tally });
  });

  it('reads held results as held, with no tag or tally', () => {
    const held: VoteResultsResponse = { ...results([]), results_held: true, num_abstained: undefined };
    expect(buildVoteListOutcome(majority(), held)).toEqual({ state: 'held', tag: null, tally: null });
  });
});

describe('countVoteListOutcomeStates (#6221)', () => {
  it('counts every state, zero included', () => {
    expect(countVoteListOutcomeStates([{ state: 'final' }, { state: 'unavailable' }, { state: 'final' }])).toEqual({ final: 2, held: 0, unavailable: 1 });
  });
});
