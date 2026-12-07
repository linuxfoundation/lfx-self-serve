// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';

import type { VoteMajorityRules, VoteResultsResponse } from '../interfaces/poll.interface';
import {
  applyMajorityOutcomeToQuestions,
  buildMajorityLeaderLines,
  buildMajorityOverviewOutcome,
  buildMajorityQuestionOutcomes,
  computeMajorityQuorumStatus,
  describeMajorityMethod,
  describeMajorityNoWinner,
  describeMajorityOutcome,
  describeMajorityVerdictDetail,
  formatMajorityVotersNeeded,
  toMajorityRules,
} from './majority-results.utils';
import { buildVoteResultsQuestions, buildVoteResultsSummary } from './vote-results.utils';

/** Results for one question; `counts` maps option text to votes, and the voters who abstained are counted in `cast` only. */
function results(counts: Record<string, number>, cast: number, recipients: number, abstained = 0): VoteResultsResponse {
  const names = Object.keys(counts);
  return {
    poll_results: [
      {
        question: {
          question_id: 'q1',
          prompt: 'Approve the charter?',
          type: 'single_choice',
          choices: names.map((name) => ({ choice_id: `c-${name}`, choice_text: name })),
        },
        generic_choice_votes: names.map((name) => ({ choice_id: `c-${name}`, vote_count: counts[name], percentage: 0 })),
      },
    ],
    comment_results: [],
    num_recipients: recipients,
    num_votes_cast: cast,
    num_abstained: abstained,
    poll_end_time: '2026-11-01T00:00:00Z',
  };
}

const rules = (quorumPercentage: number | null, winningThresholdPercentage: number | null): VoteMajorityRules => ({
  quorumPercentage,
  winningThresholdPercentage,
});

describe('toMajorityRules (#6392)', () => {
  it('reads stored values and treats missing ones as not set', () => {
    expect(toMajorityRules({ quorum_percentage: 50, winning_threshold_percentage: 66 })).toEqual(rules(50, 66));
    expect(toMajorityRules({})).toEqual(rules(null, null));
    expect(toMajorityRules(null)).toEqual(rules(null, null));
  });
});

describe('computeMajorityQuorumStatus (#6392)', () => {
  it.each([
    ['met', 7, 10, 50, { required: 50, turnoutPercent: 70, met: true, reached: true, votersNeeded: 0 }],
    ['exactly met', 5, 10, 50, { required: 50, turnoutPercent: 50, met: true, reached: true, votersNeeded: 0 }],
    ['not met', 6, 10, 75, { required: 75, turnoutPercent: 60, met: false, reached: false, votersNeeded: 2 }],
    ['zero recipients', 0, 0, 25, { required: 25, turnoutPercent: 0, met: false, reached: false, votersNeeded: 0 }],
    ['no quorum', 1, 10, null, { required: null, turnoutPercent: 10, met: true, reached: false, votersNeeded: 0 }],
  ] as const)('%s', (_label, cast, recipients, quorum, expected) => {
    expect(computeMajorityQuorumStatus({ num_votes_cast: cast, num_recipients: recipients }, rules(quorum, 50))).toEqual(expected);
  });

  it('uses the raw ratio, not the 99%-capped display percentage', () => {
    // 199 of 200 displays as 99% (capped) and misses a 100% quorum; only 200 of 200 meets it.
    expect(computeMajorityQuorumStatus({ num_votes_cast: 199, num_recipients: 200 }, rules(100, null))).toMatchObject({ turnoutPercent: 99, met: false });
    expect(computeMajorityQuorumStatus({ num_votes_cast: 200, num_recipients: 200 }, rules(100, null))).toMatchObject({ turnoutPercent: 100, met: true });
  });

  it('counts exactly the voters the raw check still needs (#6486)', () => {
    for (let recipients = 1; recipients <= 12; recipients++) {
      for (const quorum of [1, 25, 33, 50, 66, 67, 75, 100]) {
        for (let cast = 0; cast <= recipients; cast++) {
          const { reached, votersNeeded } = computeMajorityQuorumStatus({ num_votes_cast: cast, num_recipients: recipients }, rules(quorum, null));
          expect(votersNeeded === 0).toBe(reached);
          expect((cast + votersNeeded) * 100).toBeGreaterThanOrEqual(quorum * recipients);
          if (votersNeeded > 0) expect((cast + votersNeeded - 1) * 100).toBeLessThan(quorum * recipients);
        }
      }
    }
  });
});

describe('formatMajorityVotersNeeded (#6486)', () => {
  it.each([
    [1, '1 more voter needed to reach quorum'],
    [4, '4 more voters needed to reach quorum'],
  ] as const)('%s → %j', (count, expected) => {
    expect(formatMajorityVotersNeeded(count)).toBe(expected);
  });
});

describe('buildMajorityLeaderLines (#6486)', () => {
  /** Open-vote leader lines for one or more results payloads, each payload becoming one question. */
  const linesFor = (payloads: VoteResultsResponse[], threshold: number | null): string[] => {
    const merged: VoteResultsResponse = {
      ...payloads[0],
      poll_results: payloads.map((payload, index) => ({
        ...payload.poll_results[0],
        question: { ...payload.poll_results[0].question, question_id: `q${index + 1}` },
      })),
    };
    const outcomes = buildMajorityQuestionOutcomes(merged, rules(50, threshold), false);
    return buildMajorityLeaderLines(buildVoteResultsQuestions(merged, false), new Map(outcomes.map((outcome) => [outcome.questionId, outcome])));
  };

  it.each([
    [
      'a single leader with a threshold',
      [results({ Approve: 5, Reject: 3 }, 8, 10)],
      50,
      ['Approve leads with 63% of votes cast for an option (needs 50% or more)'],
    ],
    [
      'a share rounded up to an unmet custom threshold',
      [results({ A: 2, B: 1 }, 3, 10)],
      67,
      ['A leads with 67% of votes cast for an option (needs 67% or more, not met yet)'],
    ],
    [
      'a share rounded up to an unmet threshold with abstentions excluded',
      [results({ A: 149, B: 51 }, 210, 220, 10)],
      75,
      ['A leads with 75% of votes cast for an option (needs 75% or more, not met yet)'],
    ],
    [
      'an incomplete share rounded up to a 100% threshold',
      [results({ A: 199, B: 1 }, 200, 200)],
      100,
      ['A leads with 100% of votes cast for an option (needs 100% or more, not met yet)'],
    ],
    [
      'a share that meets the threshold exactly',
      [results({ A: 67, B: 33 }, 100, 100)],
      67,
      ['A leads with 67% of votes cast for an option (needs 67% or more)'],
    ],
    [
      'a single leader with no threshold',
      [results({ Approve: 5, Reject: 3 }, 8, 10)],
      null,
      ['Approve leads with 63% of votes cast for an option (most votes wins)'],
    ],
    ['a tie', [results({ A: 2, B: 2, C: 1 }, 5, 10)], 50, ['A and B are tied at 40% of votes cast for an option (needs 50% or more)']],
    [
      'a leader share that leaves out abstentions',
      [results({ Approve: 3, Reject: 1 }, 5, 10, 1)],
      50,
      ['Approve leads with 75% of votes cast for an option (needs 50% or more)'],
    ],
    [
      'several questions with prefixes',
      [results({ A: 3, B: 1 }, 4, 10), results({ C: 1, D: 3 }, 4, 10)],
      66,
      ['Q1: A leads with 75% of votes cast for an option (needs 66% or more)', 'Q2: D leads with 75% of votes cast for an option (needs 66% or more)'],
    ],
    [
      'skips a question with no option votes',
      [results({ A: 0, B: 0 }, 2, 10), results({ C: 1, D: 0 }, 1, 10)],
      50,
      ['Q2: C leads with 100% of votes cast for an option (needs 50% or more)'],
    ],
  ] as const)('%s', (_label, payloads, threshold, expected) => {
    expect(linesFor([...payloads], threshold)).toEqual(expected);
  });

  it('returns nothing without questions', () => {
    expect(buildMajorityLeaderLines([], new Map())).toEqual([]);
  });

  it('never declares a winner', () => {
    expect(linesFor([results({ A: 4, B: 0 }, 4, 4)], 50).join(' ')).not.toMatch(/won|winner/i);
  });
});

describe('buildMajorityQuestionOutcomes (#6392)', () => {
  const judge = (counts: Record<string, number>, cast: number, recipients: number, quorum: number | null, threshold: number | null, isClosed = true) =>
    buildMajorityQuestionOutcomes(results(counts, cast, recipients), rules(quorum, threshold), isClosed)[0];

  it('declares a winner that meets quorum and threshold, excluding abstentions from the share', () => {
    // 10 invited, 7 voted (1 abstained): A=4, B=2 → 4/6 = 67% of option votes.
    expect(judge({ A: 4, B: 2 }, 7, 10, 50, 50)).toEqual({
      questionId: 'q1',
      result: 'winner',
      reason: null,
      winnerTexts: ['A'],
      leaderTexts: ['A'],
      leaderVotes: 4,
      leaderShare: 67,
      threshold: 50,
    });
  });

  it('meets a threshold exactly', () => {
    expect(judge({ A: 3, B: 3, C: 0 }, 6, 6, null, 50)).toMatchObject({ result: 'tie', winnerTexts: ['A', 'B'] });
    expect(judge({ A: 2, B: 2 }, 4, 4, null, 50)).toMatchObject({ result: 'tie' });
    expect(judge({ A: 1, B: 1 }, 2, 2, null, 51)).toMatchObject({ result: 'none', reason: 'threshold_not_met' });
  });

  it('reports a missed threshold', () => {
    expect(judge({ A: 3, B: 3 }, 6, 6, null, 66)).toMatchObject({ result: 'none', reason: 'threshold_not_met', winnerTexts: [] });
  });

  it('keeps the leading options of a no-winner outcome (#6487)', () => {
    expect(judge({ A: 3, B: 3 }, 6, 6, null, 66)).toMatchObject({ result: 'none', winnerTexts: [], leaderTexts: ['A', 'B'] });
  });

  it('lets the leader win with a null threshold whenever quorum is met (PCC parity)', () => {
    expect(judge({ A: 2, B: 1, C: 1 }, 4, 4, 50, null)).toMatchObject({ result: 'winner', winnerTexts: ['A'], leaderShare: 50 });
    expect(judge({ A: 2, B: 2 }, 4, 4, null, null)).toMatchObject({ result: 'tie', winnerTexts: ['A', 'B'] });
  });

  it('reports a missed quorum before anything else', () => {
    expect(judge({ A: 6, B: 0 }, 6, 10, 75, 50)).toMatchObject({ result: 'none', reason: 'quorum_not_met' });
  });

  it('reports both a missed quorum and a missed threshold', () => {
    expect(judge({ A: 3, B: 3 }, 6, 10, 75, 66)).toMatchObject({ result: 'none', reason: 'quorum_and_threshold_not_met' });
  });

  it('reports no votes for an option, even when every voter abstained', () => {
    expect(judge({ A: 0, B: 0 }, 5, 5, 50, 50)).toMatchObject({ result: 'none', reason: 'no_votes', leaderShare: 0 });
  });

  it('declares nothing while the vote is open', () => {
    expect(judge({ A: 4, B: 2 }, 7, 10, 50, 50, false)).toMatchObject({ result: 'none', reason: null, winnerTexts: [], leaderShare: 67 });
  });

  it('returns nothing without results', () => {
    expect(buildMajorityQuestionOutcomes(null, rules(50, 50), true)).toEqual([]);
  });
});

/** Judges one closed question; `counts` maps option text to votes. */
const outcomeFor = (counts: Record<string, number>, cast: number, recipients: number, quorum: number | null, threshold: number | null) =>
  buildMajorityQuestionOutcomes(results(counts, cast, recipients), rules(quorum, threshold), true)[0];

describe('describeMajorityOutcome (#6392, #6487)', () => {
  it.each([
    [{ A: 4, B: 2 }, 7, 10, 50, 50, 'A won with 4 votes · 67% of votes cast for an option (needs 50% or more)'],
    [{ A: 1, B: 0 }, 1, 1, null, null, 'A won with 1 vote · 100% of votes cast for an option (most votes wins)'],
    [{ A: 3, B: 3 }, 6, 6, null, 50, 'A and B tied with 3 votes each · 50% of votes cast for an option (needs 50% or more)'],
    [{ A: 6, B: 0 }, 6, 10, 75, 50, 'No winner — Quorum not met'],
    [{ A: 3, B: 3 }, 6, 6, null, 66, 'No winner — A and B led with 50% each, below the 66% threshold'],
    [{ A: 3, B: 3 }, 6, 10, 75, 66, 'No winner — Quorum not met · A and B led with 50% each, below the 66% threshold'],
    [{ A: 0, B: 0 }, 2, 2, null, 50, 'No winner — No votes were cast for an option'],
    [{ A: 12, B: 7, C: 6 }, 25, 25, null, 50, 'No winner — A led with 48%, below the 50% threshold'],
    [{ A: 199, B: 150, C: 52 }, 401, 401, null, 50, 'No winner — A led with just under 50%, below the 50% threshold'],
  ] as const)('%j cast %s of %s, quorum %s, threshold %s → %s', (counts, cast, recipients, quorum, threshold, expected) => {
    expect(describeMajorityOutcome(outcomeFor(counts, cast, recipients, quorum, threshold))).toBe(expected);
  });

  it('says only "No winner" while the vote is open', () => {
    expect(describeMajorityOutcome(buildMajorityQuestionOutcomes(results({ A: 4, B: 2 }, 7, 10), rules(50, 50), false)[0])).toBe('No winner');
  });
});

describe('describeMajorityVerdictDetail (#6487)', () => {
  it.each([
    ['winner', { A: 4, B: 2 }, 7, 10, 50, 50, '4 votes · 67% of votes cast for an option (needs 50% or more)'],
    ['tie', { A: 3, B: 3 }, 6, 6, null, 50, '3 votes each · 50% of votes cast for an option (needs 50% or more)'],
    ['no threshold', { A: 1, B: 0 }, 1, 1, null, null, '1 vote · 100% of votes cast for an option (most votes wins)'],
    ['no winner', { A: 6, B: 0 }, 6, 10, 75, 50, null],
  ] as const)('%s', (_label, counts, cast, recipients, quorum, threshold, expected) => {
    expect(describeMajorityVerdictDetail(outcomeFor(counts, cast, recipients, quorum, threshold))).toBe(expected);
  });
});

describe('describeMajorityNoWinner (#6487)', () => {
  it.each([
    ['quorum not met', { A: 6, B: 0 }, 6, 10, 75, 50, 'Quorum not met'],
    ['threshold not met', { A: 12, B: 7, C: 6 }, 25, 25, null, 50, 'A led with 48%, below the 50% threshold'],
    ['tied leaders below the threshold', { A: 2, B: 2, C: 1 }, 5, 5, null, 50, 'A and B led with 40% each, below the 50% threshold'],
    ['share rounding up to the threshold', { A: 199, B: 150, C: 52 }, 401, 401, null, 50, 'A led with just under 50%, below the 50% threshold'],
    ['both', { A: 12, B: 7, C: 6 }, 25, 50, 75, 50, 'Quorum not met · A led with 48%, below the 50% threshold'],
    ['no votes for an option', { A: 0, B: 0 }, 2, 2, null, 50, 'No votes were cast for an option'],
    ['a winner', { A: 4, B: 2 }, 7, 10, 50, 50, ''],
  ] as const)('%s', (_label, counts, cast, recipients, quorum, threshold, expected) => {
    expect(describeMajorityNoWinner(outcomeFor(counts, cast, recipients, quorum, threshold))).toBe(expected);
  });
});

describe('describeMajorityMethod (#6487)', () => {
  it.each([
    [
      50,
      50,
      'A Majority vote counts if at least 50% of eligible voters take part, and the leading option wins if it has 50% or more of the votes cast for an option; equal leaders meeting the threshold tie.',
    ],
    [
      null,
      50,
      'There is no minimum turnout, and the leading option wins if it has 50% or more of the votes cast for an option; equal leaders meeting the threshold tie.',
    ],
    [
      null,
      25,
      'There is no minimum turnout, and the leading option wins if it has 25% or more of the votes cast for an option; equal leaders meeting the threshold tie.',
    ],
    [75, null, 'A Majority vote counts if at least 75% of eligible voters take part, and the option with the most votes wins.'],
    [null, null, 'There is no minimum turnout, and the option with the most votes wins.'],
  ] as const)('quorum %s, threshold %s → %s', (quorum, threshold, expected) => {
    expect(describeMajorityMethod(rules(quorum, threshold))).toBe(expected);
  });
});

describe('applyMajorityOutcomeToQuestions (#6392)', () => {
  it('drops the plurality Winner tag when the threshold is missed and keeps the leading highlight', () => {
    const payload = results({ A: 3, B: 2 }, 5, 5);
    const questions = buildVoteResultsQuestions(payload, true);
    expect(questions[0].options[0].isWinner).toBe(true);

    const judged = applyMajorityOutcomeToQuestions(questions, buildMajorityQuestionOutcomes(payload, rules(null, 75), true));
    expect(judged[0].options.map((o) => [o.isWinner, o.isTied, o.isLeading])).toEqual([
      [false, false, true],
      [false, false, false],
    ]);
  });

  it('marks the winner and the tied options to match the verdict', () => {
    const winner = results({ A: 4, B: 2 }, 6, 6);
    expect(
      applyMajorityOutcomeToQuestions(buildVoteResultsQuestions(winner, true), buildMajorityQuestionOutcomes(winner, rules(null, 50), true))[0].options[0]
        .isWinner
    ).toBe(true);

    const tie = results({ A: 3, B: 3 }, 6, 6);
    const tied = applyMajorityOutcomeToQuestions(buildVoteResultsQuestions(tie, true), buildMajorityQuestionOutcomes(tie, rules(null, 50), true));
    expect(tied[0].options.map((o) => o.isTied)).toEqual([true, true]);
  });

  // #6485: bars use the threshold's base (votes cast for an option), so a bar always matches its verdict share.
  const apply = (payload: VoteResultsResponse, majorityRules: VoteMajorityRules, isClosed: boolean) =>
    applyMajorityOutcomeToQuestions(buildVoteResultsQuestions(payload, isClosed), buildMajorityQuestionOutcomes(payload, majorityRules, isClosed));

  it('rebases option percentages onto the votes cast for an option, leaving abstentions out (#6485)', () => {
    const payload = results({ A: 2, B: 1 }, 4, 4, 1);
    expect(buildVoteResultsQuestions(payload, true)[0].options.map((o) => o.percentage)).toEqual([50, 25]);
    expect(apply(payload, rules(null, 50), true)[0].options.map((o) => o.percentage)).toEqual([67, 33]);
  });

  it.each([
    ['open', false],
    ['closed', true],
  ] as const)('keeps the leader bar equal to the verdict share on an %s vote (#6485)', (_label, isClosed) => {
    const payload = results({ A: 4, B: 2, C: 1 }, 9, 10, 2);
    const outcome = buildMajorityQuestionOutcomes(payload, rules(50, 50), isClosed)[0];
    const leader = apply(payload, rules(50, 50), isClosed)[0].options.find((o) => o.isLeading);
    expect(leader?.percentage).toBe(outcome.leaderShare);
    expect(leader?.percentage).toBe(57);
  });

  it.each([
    [2, 1, 67, 67, 'none'],
    [149, 51, 75, 75, 'none'],
    [199, 1, 100, 100, 'none'],
    [3, 3, 50, 50, 'tie'],
    [150, 50, 75, 75, 'winner'],
    [200, 0, 100, 100, 'winner'],
  ] as const)('keeps exact geometry for %i–%i at a %i%% threshold while the label reads %i%%', (a, b, threshold, label, result) => {
    const payload = results({ A: a, B: b }, a + b + 1, a + b + 1, 1);
    const majorityRules = rules(null, threshold);
    const outcome = buildMajorityQuestionOutcomes(payload, majorityRules, true)[0];
    for (const isClosed of [false, true]) {
      const leader = apply(payload, majorityRules, isClosed)[0].options[0];
      expect(leader.percentage).toBe(label);
      expect(leader.barPercentage).toBeCloseTo((a / (a + b)) * 100, 10);
      expect((leader.barPercentage ?? 0) >= threshold).toBe(result !== 'none');
      expect(leader.isWinner).toBe(isClosed && result === 'winner');
      expect(leader.isTied).toBe(isClosed && result === 'tie');
    }
    expect(outcome.result).toBe(result);
    expect(outcome.leaderShare).toBe(label);
  });

  it.each([
    ['a set threshold', rules(null, 50), 50],
    ['no threshold', rules(null, null), null],
  ] as const)('attaches the threshold for the bar marker with %s (#6485)', (_label, majorityRules, expected) => {
    expect(apply(results({ A: 2, B: 1 }, 3, 3), majorityRules, true)[0].thresholdPercent).toBe(expected);
  });

  it('gives every option 0% when no votes were cast for an option (#6485)', () => {
    const judged = apply(results({ A: 0, B: 0 }, 3, 3, 3), rules(null, 50), true);
    expect(judged[0].options.map((o) => o.percentage)).toEqual([0, 0]);
    expect(judged[0].options.map((o) => o.barPercentage)).toEqual([0, 0]);
    expect(judged[0].thresholdPercent).toBe(50);
  });

  it('feeds the rebased share into the Overview summary line (#6485)', () => {
    const judged = apply(results({ A: 2, B: 1 }, 4, 5, 1), rules(null, 50), false);
    expect(buildVoteResultsSummary(judged, [], true, false)[0].text).toBe('A leads with 67%');
  });
});

describe('buildMajorityOverviewOutcome (#6392)', () => {
  const overview = (counts: Record<string, number>, cast: number, recipients: number, quorum: number | null, threshold: number | null) => {
    const payload = results(counts, cast, recipients);
    const question = buildVoteResultsQuestions(payload, true)[0];
    return buildMajorityOverviewOutcome(question, buildMajorityQuestionOutcomes(payload, rules(quorum, threshold), true)[0]);
  };

  it('labels a winner with its short detail line and no standings', () => {
    expect(overview({ A: 4, B: 2, C: 1 }, 7, 7, null, 50)).toEqual({
      questionId: 'q1',
      prompt: 'Approve the charter?',
      result: 'winner',
      label: 'Winner',
      winnerTexts: ['A'],
      explanation: '4 votes · 57% of votes cast for an option (needs 50% or more)',
      noWinnerText: null,
      standings: [],
      hiddenCount: 0,
    });
  });

  it('labels a tie with its detail line and a no-winner with its short reason', () => {
    expect(overview({ A: 3, B: 3 }, 6, 6, null, 50)).toMatchObject({
      result: 'tie',
      label: 'Tied',
      winnerTexts: ['A', 'B'],
      explanation: '3 votes each · 50% of votes cast for an option (needs 50% or more)',
      noWinnerText: null,
      standings: [],
      hiddenCount: 0,
    });
    expect(overview({ A: 6, B: 0 }, 6, 10, 75, 50)).toMatchObject({
      result: 'none',
      label: 'No winner',
      winnerTexts: [],
      explanation: null,
      noWinnerText: 'Quorum not met',
      standings: [],
      hiddenCount: 0,
    });
  });
});
