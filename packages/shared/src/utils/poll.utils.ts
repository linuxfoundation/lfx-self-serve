// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { PollStatus, PollType, VoteResponseStatus } from '../enums/poll.enum';
import type { PollCommentResponse, UserVote, Vote, VoteStatusCounts } from '../interfaces/poll.interface';

/**
 * Combined vote status type
 * @description Represents the combined state of poll status and vote response status
 */
export type CombinedVoteStatus = 'open' | 'submitted' | 'closed';

/**
 * Get the combined status for a vote/poll
 * @description Derives a single status from poll_status and vote_status
 * - 'open' = poll is ACTIVE and user has not RESPONDED
 * - 'submitted' = poll is ACTIVE and user has RESPONDED
 * - 'closed' = poll has ENDED (or any other status)
 * @param vote - The user vote to get status for
 * @returns The combined vote status
 */
export function getCombinedVoteStatus(vote: UserVote): CombinedVoteStatus {
  if (vote.poll_status === PollStatus.ENDED) {
    return 'closed';
  }

  if (vote.poll_status === PollStatus.ACTIVE) {
    return vote.vote_status === VoteResponseStatus.RESPONDED ? 'submitted' : 'open';
  }

  return 'closed';
}

/** Tooltip copy for an early closure; the timestamp does not establish why voting ended. */
export function getVoteEndedEarlyDetailTooltip(earlyEndTimeFormatted: string): string {
  return `Vote closed early on ${earlyEndTimeFormatted}.`;
}

/** True when an early-close timestamp is recorded, without inferring the closure reason. */
export function isVoteEndedEarly(vote: Pick<Vote, 'early_end_time'>): boolean {
  return Boolean(vote.early_end_time);
}

/**
 * Lowercase and validate a poll status before comparing or looking it up.
 * @description `Vote.status` has shipped with inconsistent casing before (fixed in
 * PollStatusLabelPipe / PollStatusSeverityPipe, now both routed through this shared helper).
 * Takes `string | null | undefined` rather than `PollStatus` — the `PollStatus` type marks
 * `status` required and canonically-cased, but that guarantee is asserted rather than
 * runtime-validated (some server-side vote mappers construct partial objects with `as Vote`),
 * so the input type reflects what's actually received, not what the type system claims.
 * Returns `undefined` (not a cast-over `PollStatus`) when the value isn't a real member after
 * lowercasing, so callers' `POLL_STATUS_LABELS[key]` fallbacks stay type-visible instead of
 * silently unreachable dead code.
 */
export function normalizePollStatus(status: string | null | undefined): PollStatus | undefined {
  const normalized = (status ?? '').toLowerCase();
  return (Object.values(PollStatus) as string[]).includes(normalized) ? (normalized as PollStatus) : undefined;
}

/**
 * Normalize a stored voting method for filtering (#6361).
 * @description Missing, null or blank `poll_type` reads as {@link PollType.GENERIC} (Plurality), the
 * same default the Vote details card displays. Recognized values compare after trim and lowercase.
 * Unknown non-empty values return `undefined`, so they match no specific Voting Type and stay
 * visible only under All Voting Types. The stored value is never rewritten.
 */
export function normalizeVotePollType(pollType: string | null | undefined): PollType | undefined {
  const normalized = (pollType ?? '').trim().toLowerCase();
  if (!normalized) return PollType.GENERIC;
  return (Object.values(PollType) as string[]).includes(normalized) ? (normalized as PollType) : undefined;
}

/** True when the vote passes the Voting Type filter; a null or absent filter keeps every vote. */
export function matchesVotePollTypeFilter(vote: { poll_type?: string | null }, pollType: PollType | null | undefined): boolean {
  return !pollType || normalizeVotePollType(vote.poll_type) === pollType;
}

/**
 * Normalize the votes Group filter's committee names (#6971).
 * @description Accepts one name, a list, or nothing (no filter). Names are trimmed, blanks are
 * dropped and duplicates removed, keeping first-seen order. Callers that must reject blanks or
 * enforce `VOTE_GROUP_FILTER_MAX` validate the raw input before normalizing.
 */
export function normalizeVoteGroupNames(value: string | readonly string[] | null | undefined): string[] {
  const values = typeof value === 'string' ? [value] : (value ?? []);
  return [...new Set(values.map((name) => name.trim()).filter(Boolean))];
}

/**
 * Upstream query-service clauses for the votes Group filter (#6971).
 * @description No group returns no clause. One group returns the single `filters` clause the BFF
 * has always sent, so a one-group request stays byte-identical upstream. Two or more return
 * `filtersOr` clauses, which the query service ORs together and ANDs with every other filter.
 * Names are passed through unescaped, exactly as the single-group clause always was.
 */
export function buildVoteGroupFilterClauses(groups: readonly string[]): { filters?: string[]; filtersOr?: string[] } {
  const clauses = normalizeVoteGroupNames(groups).map((group) => `committee_name:${group}`);
  if (clauses.length === 0) return {};
  return clauses.length === 1 ? { filters: clauses } : { filtersOr: clauses };
}

/** True when the vote belongs to one of the selected groups; no selection keeps every vote (#6971). */
export function matchesVoteGroupFilter(vote: { committee_name?: string | null }, groups: string | readonly string[] | null | undefined): boolean {
  const names = normalizeVoteGroupNames(groups);
  return names.length === 0 || (!!vote.committee_name && names.includes(vote.committee_name));
}

/**
 * Bucket votes by normalized poll status for the votes table's status tabs (#3687).
 * @description `all` counts every row; each recognized status (after `normalizePollStatus`)
 * also counts toward its own bucket, so mixed-case legacy rows land where the status filters put
 * them. A row with an unrecognized status counts toward `all` only. The BFF and the Me-lens
 * dashboard share this helper so both lenses bucket identically.
 */
export function countVotesByStatus(votes: Pick<Vote, 'status'>[]): VoteStatusCounts {
  const counts: VoteStatusCounts = { all: 0, active: 0, disabled: 0, ended: 0 };
  for (const vote of votes) {
    counts.all++;
    const status = normalizePollStatus(vote.status);
    if (status) counts[status]++;
  }
  return counts;
}

/**
 * Sort comment-prompt responses newest-first by `vote_creation_time`.
 * @description Returns a new array — never mutates the API payload. An unparseable timestamp
 * parses to NaN, which `|| 0` collapses to epoch 0 so a malformed row sinks to the end instead
 * of scrambling the comparator with NaN. Ties keep the API's original order (stable sort).
 */
export function sortCommentResponsesByRecency(responses: PollCommentResponse[]): PollCommentResponse[] {
  return [...responses].sort((a, b) => (Date.parse(b.vote_creation_time ?? '') || 0) - (Date.parse(a.vote_creation_time ?? '') || 0));
}

/**
 * Sort comment-prompt responses by `comment_text` (#3916).
 * @description Used for pseudo-anonymous votes, whose responses carry no submission time, so
 * the order exposes nothing about when each ballot was cast. Returns a new array — never mutates
 * the API payload.
 */
export function sortCommentResponsesByText(responses: PollCommentResponse[]): PollCommentResponse[] {
  return [...responses].sort((a, b) => (a.comment_text ?? '').localeCompare(b.comment_text ?? ''));
}
