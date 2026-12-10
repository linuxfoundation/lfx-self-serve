// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import type {
  Vote,
  VoteMajorityQuestionOutcome,
  VoteMajorityQuorumStatus,
  VoteMajorityRules,
  VoteOverviewOutcome,
  VoteResultsQuestion,
  VoteResultsResponse,
} from '../interfaces/poll.interface';
import { computeParticipationPercent } from './vote-participation.utils';
import { joinNames } from './vote-results.utils';

// Majority judgement (#6392), a port of PCC's majority-poll-result, has-no-winner, no-winner-message and winning-choices.
// Upstream computes no Majority winner, so the frontend judges it from the results payload and the vote's stored rules.

/**
 * Reads a Majority vote's stored rules (#6392)
 * @param vote - The vote (GET /api/votes/:uid); a missing rule, or a missing vote, reads as not set
 * @returns The quorum and winning threshold, `null` when not set
 */
export function toMajorityRules(vote: Pick<Vote, 'quorum_percentage' | 'winning_threshold_percentage'> | null | undefined): VoteMajorityRules {
  return {
    quorumPercentage: typeof vote?.quorum_percentage === 'number' ? vote.quorum_percentage : null,
    winningThresholdPercentage: typeof vote?.winning_threshold_percentage === 'number' ? vote.winning_threshold_percentage : null,
  };
}

/**
 * Turnout against a Majority vote's quorum (#6392)
 * @description Turnout counts every response, abstentions included, against the invited electorate. The check uses the raw
 * ratio (`cast × 100 ≥ quorum × recipients`), never the display percentage, which caps an incomplete count at 99%. Zero
 * recipients never meet a quorum; no quorum always passes. `votersNeeded` (#6486) is the smallest extra turnout that passes
 * that same raw check, `ceil(quorum × recipients / 100) − cast`, never below 0, and 0 with no quorum or no recipients.
 * @param counts - `num_votes_cast` and `num_recipients` from `/results`, or the vote's live counts mapped onto them
 * @param rules - The vote's rules from {@link toMajorityRules}
 */
export function computeMajorityQuorumStatus(
  counts: Pick<VoteResultsResponse, 'num_votes_cast' | 'num_recipients'> | null | undefined,
  rules: VoteMajorityRules
): VoteMajorityQuorumStatus {
  const cast = counts?.num_votes_cast || 0;
  const recipients = counts?.num_recipients || 0;
  const turnoutPercent = recipients > 0 ? computeParticipationPercent(cast, recipients) : 0;
  const required = rules.quorumPercentage;
  if (required === null) {
    return { required, turnoutPercent, met: true, reached: false, votersNeeded: 0 };
  }
  const reached = recipients > 0 && cast * 100 >= required * recipients;
  const votersNeeded = recipients > 0 ? Math.max(0, Math.ceil((required * recipients) / 100) - cast) : 0;
  return { required, turnoutPercent, met: reached, reached, votersNeeded };
}

/**
 * The voters-needed line under a live Majority quorum (#6486)
 * @param count - `votersNeeded` from {@link computeMajorityQuorumStatus}
 * @returns e.g. "4 more voters needed to reach quorum" / "1 more voter needed to reach quorum"
 */
export function formatMajorityVotersNeeded(count: number): string {
  return `${count} more ${count === 1 ? 'voter' : 'voters'} needed to reach quorum`;
}

/**
 * The live leader line per question of an open Majority vote (#6486)
 * @description States the leading option's share of the votes cast for an option (abstentions excluded) against the
 * threshold, without declaring a winner. Like {@link describeMajorityOutcome}, the Overview summary and the Majority
 * result bars, it uses an option-votes-only base and names that denominator explicitly. A question with no option votes,
 * or no outcome, gets no line. Lines carry a "Q1: " prefix only when the vote has several questions.
 * @param questions - Views from `buildVoteResultsQuestions`, in API order
 * @param outcomes - Outcomes by question id from {@link buildMajorityQuestionOutcomes}
 * @returns e.g. ["Approve leads with 62% of votes cast for an option (needs 50% or more)"] or
 * ["Q1: A and B are tied at 40% of votes cast for an option (most votes wins)", …]
 */
export function buildMajorityLeaderLines(questions: VoteResultsQuestion[], outcomes: ReadonlyMap<string, VoteMajorityQuestionOutcome>): string[] {
  const lines: string[] = [];
  questions.forEach((question, index) => {
    const outcome = outcomes.get(question.questionId);
    const names = question.options.filter((option) => option.isLeading).map((option) => option.text);
    if (!outcome || outcome.leaderVotes === 0 || names.length === 0) return;

    const optionVotes = question.options.reduce((sum, option) => sum + option.voteCount, 0);
    // A rounded share can equal the threshold while the exact ratio still falls short (e.g. 2/3 against 67%).
    const roundedAcrossThreshold =
      outcome.threshold !== null && outcome.leaderShare >= outcome.threshold && outcome.leaderVotes * 100 < outcome.threshold * optionVotes;
    const pending = roundedAcrossThreshold ? ', not met yet' : '';
    const clause = outcome.threshold === null ? 'most votes wins' : `needs ${outcome.threshold}% or more${pending}`;
    const standing = names.length > 1 ? `${joinNames(names)} are tied at` : `${names[0]} leads with`;
    const prefix = questions.length > 1 ? `Q${index + 1}: ` : '';
    lines.push(`${prefix}${standing} ${outcome.leaderShare}% of votes cast for an option (${clause})`);
  });
  return lines;
}

/**
 * Judges every question of a Majority vote (#6392), matching PCC
 * @description While the vote is open nothing is declared: every outcome is `'none'` with no reason. Once closed, the checks
 * run in PCC's order: quorum (with the threshold reported too when both fail), then no votes for any option, then a null
 * threshold (the leader wins, or ties), then the leader's share of the votes cast for an option (abstentions excluded) against
 * the threshold. A shared top that meets the threshold is a tie.
 * @param results - VoteResultsResponse from `/results`, or null when not yet loaded
 * @param rules - The vote's rules from {@link toMajorityRules}
 * @param isClosed - Whether the vote has ended
 * @returns One outcome per poll question, in API order
 */
export function buildMajorityQuestionOutcomes(results: VoteResultsResponse | null, rules: VoteMajorityRules, isClosed: boolean): VoteMajorityQuestionOutcome[] {
  if (!results?.poll_results?.length) return [];
  const quorum = computeMajorityQuorumStatus(results, rules);
  const threshold = rules.winningThresholdPercentage;

  return results.poll_results.map((pollResult) => {
    const choices = pollResult.question.choices ?? [];
    const position = new Map(choices.map((choice, index) => [choice.choice_id, index]));
    const textById = new Map(choices.map((choice) => [choice.choice_id, choice.choice_text]));
    const votes = pollResult.generic_choice_votes ?? [];
    const optionVotes = votes.reduce((sum, row) => sum + row.vote_count, 0);
    const leaderVotes = Math.max(0, ...votes.map((row) => row.vote_count));
    const leaders = votes
      .filter((row) => leaderVotes > 0 && row.vote_count === leaderVotes)
      .sort((a, b) => (position.get(a.choice_id) ?? choices.length) - (position.get(b.choice_id) ?? choices.length));
    const leaderTexts = leaders.map((row) => textById.get(row.choice_id) || row.choice_id);
    const outcome: VoteMajorityQuestionOutcome = {
      questionId: pollResult.question.question_id,
      result: 'none',
      reason: null,
      winnerTexts: [],
      leaderTexts,
      leaderVotes,
      leaderShare: optionVotes > 0 ? Math.round((leaderVotes / optionVotes) * 100) : 0,
      threshold,
    };
    if (!isClosed) return outcome;

    const thresholdMet = threshold === null || leaderVotes * 100 >= threshold * optionVotes;
    if (!quorum.met) {
      return { ...outcome, reason: optionVotes > 0 && !thresholdMet ? 'quorum_and_threshold_not_met' : 'quorum_not_met' };
    }
    if (optionVotes === 0) return { ...outcome, reason: 'no_votes' };
    if (!thresholdMet) return { ...outcome, reason: 'threshold_not_met' };
    return {
      ...outcome,
      result: leaders.length > 1 ? 'tie' : 'winner',
      winnerTexts: leaderTexts,
    };
  });
}

/**
 * Re-marks plurality question views with the Majority verdict (#6392), so a Winner or Tied tag only appears when the option
 * met the rules. `isLeading` is kept for the live highlight.
 * @description Also rebases every option's percentage onto the votes cast for an option (abstentions excluded), the same
 * base and label rounding as the outcome's `leaderShare`. `barPercentage` preserves the unrounded share so rounding cannot
 * move a bar onto the winning `thresholdPercent` marker (#6485). Applies to open and closed votes alike.
 * @param questions - Views from `buildVoteResultsQuestions`
 * @param outcomes - Outcomes from {@link buildMajorityQuestionOutcomes}
 */
export function applyMajorityOutcomeToQuestions(questions: VoteResultsQuestion[], outcomes: VoteMajorityQuestionOutcome[]): VoteResultsQuestion[] {
  const byId = new Map(outcomes.map((outcome) => [outcome.questionId, outcome]));
  return questions.map((question) => {
    const outcome = byId.get(question.questionId);
    const result = outcome?.result ?? 'none';
    return {
      ...question,
      thresholdPercent: outcome?.threshold ?? null,
      options: question.options.map((option) => ({
        ...option,
        percentage: question.totalVotes > 0 ? Math.round((option.voteCount / question.totalVotes) * 100) : 0,
        barPercentage: question.totalVotes > 0 ? (option.voteCount / question.totalVotes) * 100 : 0,
        isWinner: result === 'winner' && option.isLeading,
        isTied: result === 'tie' && option.isLeading,
      })),
    };
  });
}

/** "1 vote" / "3 votes". */
function votesLabel(count: number): string {
  return `${count} ${count === 1 ? 'vote' : 'votes'}`;
}

/**
 * The short detail line of a closed Majority question's winner or tie (#6487). It names its base, the votes cast for an
 * option, which is also the base of the option's bar, so the share matches the bar (#6485).
 * @param outcome - An outcome from {@link buildMajorityQuestionOutcomes}
 * @returns e.g. "4 votes · 67% of votes cast for an option (needs 50% or more)"; `null` when there is no winner
 */
export function describeMajorityVerdictDetail(outcome: VoteMajorityQuestionOutcome): string | null {
  if (outcome.result === 'none') return null;
  const each = outcome.result === 'tie' ? ' each' : '';
  const rule = outcome.threshold === null ? 'most votes wins' : `needs ${outcome.threshold}% or more`;
  return `${votesLabel(outcome.leaderVotes)}${each} · ${outcome.leaderShare}% of votes cast for an option (${rule})`;
}

/**
 * How close the leader came to a missed threshold (#6487). A rounded share that reaches the threshold reads "just under",
 * so the sentence never says "led with 50%, below the 50% threshold".
 */
function describeMajorityShortfall(outcome: VoteMajorityQuestionOutcome): string {
  const threshold = outcome.threshold;
  const share = threshold !== null && outcome.leaderShare >= threshold ? `just under ${threshold}%` : `${outcome.leaderShare}%`;
  const each = outcome.leaderTexts.length > 1 ? ' each' : '';
  return `${joinNames(outcome.leaderTexts)} led with ${share}${each}, below the ${threshold}% threshold`;
}

/**
 * The short reason a closed Majority question has no winner (#6487). A missed quorum is explained once for the whole vote
 * by the quorum card, so each question only says "Quorum not met".
 * @param outcome - An outcome from {@link buildMajorityQuestionOutcomes}
 * @returns e.g. "Approve led with 48%, below the 50% threshold"; empty when there is no reason (a winner, a tie or an open vote)
 */
export function describeMajorityNoWinner(outcome: VoteMajorityQuestionOutcome): string {
  switch (outcome.reason) {
    case 'threshold_not_met':
      return describeMajorityShortfall(outcome);
    case 'quorum_and_threshold_not_met':
      return `Quorum not met · ${describeMajorityShortfall(outcome)}`;
    case 'quorum_not_met':
      return 'Quorum not met';
    case 'no_votes':
      return 'No votes were cast for an option';
    default:
      return '';
  }
}

/**
 * The verdict line for a closed Majority question (#6392, reworded in #6487)
 * @param outcome - An outcome from {@link buildMajorityQuestionOutcomes}
 * @returns e.g. "A won with 4 votes · 67% of votes cast for an option (needs 50% or more)" or
 * "No winner — A led with 48%, below the 50% threshold"
 */
export function describeMajorityOutcome(outcome: VoteMajorityQuestionOutcome): string {
  if (outcome.result === 'winner') return `${outcome.winnerTexts[0]} won with ${describeMajorityVerdictDetail(outcome)}`;
  if (outcome.result === 'tie') return `${joinNames(outcome.winnerTexts)} tied with ${describeMajorityVerdictDetail(outcome)}`;
  const reason = describeMajorityNoWinner(outcome);
  return reason ? `No winner — ${reason}` : 'No winner';
}

/**
 * The plain-language rules note at the top of a Majority vote's Results tab (#6487)
 * @param rules - The vote's rules from {@link toMajorityRules}
 * @returns e.g. "A Majority vote counts if at least 50% of eligible voters take part, and the leading option wins if it has
 * 50% or more of the votes cast for an option; equal leaders meeting the threshold tie."
 */
export function describeMajorityMethod(rules: VoteMajorityRules): string {
  const turnout =
    rules.quorumPercentage === null
      ? 'There is no minimum turnout'
      : `A Majority vote counts if at least ${rules.quorumPercentage}% of eligible voters take part`;
  const winning =
    rules.winningThresholdPercentage === null
      ? 'the option with the most votes wins'
      : `the leading option wins if it has ${rules.winningThresholdPercentage}% or more of the votes cast for an option; equal leaders meeting the threshold tie`;
  return `${turnout}, and ${winning}.`;
}

/**
 * Builds the vote detail Overview outcome for a closed Majority question (#6392, #6487)
 * @description Feeds both the full one-question banner and the compact multi-question lines. The explanation is the short
 * winner or tie detail; a no-winner outcome carries its short reason in `noWinnerText` instead. Standings stay empty.
 * @param question - The question's view from `buildVoteResultsQuestions`
 * @param outcome - The question's outcome from {@link buildMajorityQuestionOutcomes}
 */
export function buildMajorityOverviewOutcome(question: VoteResultsQuestion, outcome: VoteMajorityQuestionOutcome): VoteOverviewOutcome {
  let label: VoteOverviewOutcome['label'] = 'No winner';
  if (outcome.result === 'winner') label = 'Winner';
  else if (outcome.result === 'tie') label = 'Tied';

  return {
    questionId: question.questionId,
    prompt: question.question,
    result: outcome.result,
    label,
    winnerTexts: outcome.result === 'none' ? [] : outcome.winnerTexts,
    explanation: describeMajorityVerdictDetail(outcome),
    noWinnerText: outcome.result === 'none' ? describeMajorityNoWinner(outcome) : null,
    standings: [],
    hiddenCount: 0,
  };
}
