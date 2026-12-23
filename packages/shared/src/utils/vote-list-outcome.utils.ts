// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { VOTE_LIST_OUTCOME_STATE, VOTE_LIST_OUTCOME_TAG } from '../constants/vote.constants';
import { PollType } from '../enums/poll.enum';
import type {
  PollQuestionResult,
  Vote,
  VoteListOutcomeEntry,
  VoteListOutcomeResultTag,
  VoteListOutcomeState,
  VoteMajorityQuestionOutcome,
  VoteOverviewOutcome,
  VoteResultsQuestion,
  VoteResultsResponse,
} from '../interfaces/poll.interface';
import { buildCondorcetOverviewOutcome, buildCondorcetQuestionViews } from './condorcet-results.utils';
import { buildMajorityOverviewOutcome, buildMajorityQuestionOutcomes, toMajorityRules } from './majority-results.utils';
import { buildRankedOverviewOutcome, buildRankedQuestionViews, buildVoteResultsQuestions, isRankedPollType, joinNames } from './vote-results.utils';

// Node-safe (#6221): the BFF builds list outcomes with this module, so it must never import @angular/* or date-fns.

/**
 * Builds the compact outcome of an ended vote for the redesigned votes list (#6221)
 * @description Reads only the vote detail page's own builders, so the list never disagrees with the vote's Overview:
 * the Majority verdict (`buildMajorityQuestionOutcomes`), the ranked overview (`buildRankedOverviewOutcome`) and the
 * Condorcet overview (`buildCondorcetOverviewOutcome`, without ballots, which only shape the ballot-pattern table).
 * - Held results: `held`, with no tag or tally.
 * - Several questions: Decided, "N questions".
 * - No per-question results: read like a vote with no votes cast, as the detail page shows it — Majority Did not pass,
 *   other methods Decided, with "No votes cast", "N abstain" or "No winner".
 * - One Majority Yes/No question (choices exactly Yes and No): Passed only when Yes wins the verdict, otherwise Did not pass.
 *   Without a winner the counts lead with "No winner" or "Tied: Yes and No" (#7338), since the list shows no tag.
 * - One Majority question with other choices: Decided when the verdict has a winner, otherwise Did not pass. "Passed"
 *   would be wrong when the winning choice rejects the proposal (e.g. "No, keep the current cadence").
 * - One Plurality question: Decided; the detail page never declares a Plurality vote passed.
 * - Yes/No tallies list the options with votes by count (ballot order breaks ties), then "N abstain". Other choices can be whole sentences, so
 *   their tallies name only the result, as the detail page does: "Winner: X", "Tied: A and B" or "No winner"
 *   ("No votes cast" or "N abstain" when no option got a vote).
 * - One ranked question: Decided, with "Winner: X", "Elected: A and B", "Tied: A and B" or "No winner".
 * The caller decides that the vote has ended and that the viewer may read its results.
 * @param vote - The vote, for its method, seats and Majority rules
 * @param results - The vote's results, as `GET /api/votes/:uid/results` returns them to this viewer
 */
export function buildVoteListOutcome(
  vote: Pick<Vote, 'poll_type' | 'num_winners' | 'quorum_percentage' | 'winning_threshold_percentage'>,
  results: VoteResultsResponse
): Omit<VoteListOutcomeEntry, 'uid'> {
  if (results.results_held === true) return { state: VOTE_LIST_OUTCOME_STATE.HELD, tag: null, tally: null };

  const questions = results.poll_results ?? [];
  if (questions.length > 1) return final(VOTE_LIST_OUTCOME_TAG.DECIDED, `${questions.length} questions`);

  if (isRankedPollType(vote.poll_type)) return final(VOTE_LIST_OUTCOME_TAG.DECIDED, rankedTally(vote, results));

  const isMajority = vote.poll_type === PollType.MAJORITY;
  if (!questions.length) return final(isMajority ? VOTE_LIST_OUTCOME_TAG.DID_NOT_PASS : VOTE_LIST_OUTCOME_TAG.DECIDED, countTally(results));

  const yesNo = isYesNoQuestion(questions[0]);
  const [question] = buildVoteResultsQuestions(results, true);
  if (!isMajority) return final(VOTE_LIST_OUTCOME_TAG.DECIDED, yesNo ? countTally(results) : pluralityTally(question, results));

  const [verdict] = buildMajorityQuestionOutcomes(results, toMajorityRules(vote), true);
  const won = verdict?.result === 'winner';
  if (yesNo) {
    const passed = won && verdict.winnerTexts[0]?.trim().toLowerCase() === 'yes';
    const counts = countTally(results);
    const tally = won || !hasOptionVotes(question) ? counts : `${noWinnerLead(verdict)} · ${counts}`;
    return final(passed ? VOTE_LIST_OUTCOME_TAG.PASSED : VOTE_LIST_OUTCOME_TAG.DID_NOT_PASS, tally);
  }
  const tally = hasOptionVotes(question) && verdict ? overviewTally(buildMajorityOverviewOutcome(question, verdict)) : countTally(results);
  return final(won ? VOTE_LIST_OUTCOME_TAG.DECIDED : VOTE_LIST_OUTCOME_TAG.DID_NOT_PASS, tally);
}

/** How many list outcomes are in each state (#6221), for the outcomes route's logs. */
export function countVoteListOutcomeStates(outcomes: readonly Pick<VoteListOutcomeEntry, 'state'>[]): Record<VoteListOutcomeState, number> {
  const counts: Record<VoteListOutcomeState, number> = { final: 0, held: 0, unavailable: 0 };
  for (const outcome of outcomes) counts[outcome.state] += 1;
  return counts;
}

function final(tag: VoteListOutcomeResultTag, tally: string | null): Omit<VoteListOutcomeEntry, 'uid'> {
  return { state: VOTE_LIST_OUTCOME_STATE.FINAL, tag, tally };
}

/** A question whose choices are exactly Yes and No, ignoring case and surrounding spaces. */
function isYesNoQuestion(result: PollQuestionResult): boolean {
  const texts = (result.question.choices ?? []).map((choice) => choice.choice_text.trim().toLowerCase()).sort();
  return texts.length === 2 && texts[0] === 'no' && texts[1] === 'yes';
}

/**
 * Lead of a Yes/No Majority tally without a winner (#7338): the rows show no verdict pill, so a missed quorum or threshold must
 * not read as a bare Yes majority. "Tied: Yes and No" for a tie, otherwise "No winner", as the detail Overview labels it.
 */
function noWinnerLead(verdict: VoteMajorityQuestionOutcome | undefined): string {
  return verdict?.result === 'tie' ? `Tied: ${joinNames(verdict.winnerTexts)}` : 'No winner';
}

/** Whether any option of the question got a vote. */
function hasOptionVotes(question: VoteResultsQuestion | undefined): question is VoteResultsQuestion {
  return (question?.options ?? []).some((option) => option.voteCount > 0);
}

/** A Plurality question's result as the detail page bars mark it: "Winner: X" or "Tied: A and B". */
function pluralityTally(question: VoteResultsQuestion | undefined, results: VoteResultsResponse): string | null {
  if (!hasOptionVotes(question)) return countTally(results);
  const tied = question.options.filter((option) => option.isTied).map((option) => option.text);
  if (tied.length) return `Tied: ${joinNames(tied)}`;
  const winners = question.options.filter((option) => option.isWinner).map((option) => option.text);
  return winners.length ? `Winner: ${joinNames(winners)}` : 'No winner';
}

/** "11 Yes · 1 No · 1 abstain": options with votes by count, ballot order breaking ties (a stable sort keeps it). */
function countTally(results: VoteResultsResponse): string | null {
  const [question] = buildVoteResultsQuestions(results, true);
  const withVotes = (question?.options ?? []).filter((option) => option.voteCount > 0).sort((a, b) => b.voteCount - a.voteCount);
  const abstained = results.num_abstained ?? 0;

  const parts = withVotes.map((option) => `${option.voteCount} ${option.text}`);
  if (abstained > 0) parts.push(`${abstained} abstain`);
  return parts.length ? parts.join(' · ') : 'No votes cast';
}

/** A ranked question's result, from the detail page's ranked or Condorcet overview outcome. */
function rankedTally(vote: Pick<Vote, 'poll_type' | 'num_winners'>, results: VoteResultsResponse): string {
  let outcome: VoteOverviewOutcome | null;
  if (vote.poll_type === PollType.CONDORCET_IRV) {
    const [view] = buildCondorcetQuestionViews(results, null);
    outcome = view ? buildCondorcetOverviewOutcome(view) : null;
  } else {
    const [view] = buildRankedQuestionViews(results, vote.poll_type, vote.num_winners);
    outcome = view ? buildRankedOverviewOutcome(view) : null;
  }
  return overviewTally(outcome);
}

/** "Winner: X", "Elected: A and B", "Tied: A and B" or "No winner", from a detail page overview outcome. */
function overviewTally(outcome: VoteOverviewOutcome | null): string {
  if (!outcome || outcome.result === 'none' || outcome.winnerTexts.length === 0) return 'No winner';
  return `${outcome.label}: ${joinNames(outcome.winnerTexts)}`;
}
