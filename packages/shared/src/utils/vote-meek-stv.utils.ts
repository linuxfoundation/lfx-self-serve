// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Framework-free: validators, request builders and the review step share these rules.
import { VOTE_CONDORCET_MIN_ELIGIBLE_VOTERS, VOTE_MEEK_STV_DEFAULT_SEATS, VOTE_MEEK_STV_MAX_SEATS, VOTE_MEEK_STV_MIN_SEATS } from '../constants/vote.constants';
import { PollType } from '../enums/poll.enum';
import type { QuestionFormValue } from '../interfaces/poll.interface';
import { joinNames } from './vote-results.utils';

/**
 * Reads Meek STV Seats to fill (#6630) as a whole number the voting service accepts
 * @param value - Raw control value (a number from a number input, or a numeric string)
 * @returns The integer from {@link VOTE_MEEK_STV_MIN_SEATS} to {@link VOTE_MEEK_STV_MAX_SEATS}, otherwise `null`
 */
export function parseMeekStvSeats(value: unknown): number | null {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed)) return null;
  return parsed >= VOTE_MEEK_STV_MIN_SEATS && parsed <= VOTE_MEEK_STV_MAX_SEATS ? parsed : null;
}

/**
 * Fewest eligible voters a vote can be opened with (#5984, #6630)
 * @param pollType - The vote's voting method
 * @param numWinners - The form's Seats to fill value, read for Meek STV
 * @returns 3 for Condorcet IRV, seats + 1 for Meek STV (the default seat count when the value is invalid), otherwise `null` (no minimum)
 */
export function eligibleVoterMinimum(pollType: PollType | string | null | undefined, numWinners: unknown): number | null {
  if (pollType === PollType.CONDORCET_IRV) return VOTE_CONDORCET_MIN_ELIGIBLE_VOTERS;
  if (pollType === PollType.MEEK_STV) return (parseMeekStvSeats(numWinners) ?? VOTE_MEEK_STV_DEFAULT_SEATS) + 1;
  return null;
}

/**
 * Questions without more options than Meek STV seats (#6630)
 * @param questions - The form's question values
 * @param numWinners - The form's Seats to fill value; an invalid value checks nothing (the range error covers it)
 * @returns One-based numbers of the questions whose non-empty option count is at most the seat count
 */
export function meekStvSeatsOptionsShortfall(questions: QuestionFormValue[] | null | undefined, numWinners: unknown): number[] {
  const seats = parseMeekStvSeats(numWinners);
  if (seats === null) return [];
  return (questions ?? []).flatMap((question, index) => {
    const optionCount = (question?.options ?? []).filter((option) => (option?.trim().length ?? 0) > 0).length;
    return optionCount <= seats ? [index + 1] : [];
  });
}

/**
 * Step 2 warning and Open Vote toast when Meek STV questions lack options (#6630)
 * @param numWinners - The form's Seats to fill value
 * @param questionNumbers - One-based question numbers from {@link meekStvSeatsOptionsShortfall}
 * @returns e.g. "Seats to fill is 3, so every question needs at least 4 options. Add options to question 2 or lower Seats to fill.", or null
 */
export function meekStvSeatsOptionsMessage(numWinners: unknown, questionNumbers: number[] | null | undefined): string | null {
  const seats = parseMeekStvSeats(numWinners);
  if (seats === null || !questionNumbers?.length) return null;
  const which = questionNumbers.length === 1 ? `question ${questionNumbers[0]}` : `questions ${joinNames(questionNumbers.map(String))}`;
  const lowerSeats = seats > VOTE_MEEK_STV_MIN_SEATS ? ' or lower Seats to fill' : '';
  return `Seats to fill is ${seats}, so every question needs at least ${seats + 1} options. Add options to ${which}${lowerSeats}.`;
}
