// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Unit tests for vote.utils.ts — `yarn test` (this file runs under the packages/shared Vitest project).

// vote.utils.ts imports @angular/forms, whose import graph reaches Angular's partially-compiled
// @angular/common. Under vitest that needs the JIT compiler as a fallback, so load it before
// importing the module under test (same shim as the apps/lfx-one spec files).
import '@angular/compiler';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LEGACY_VOTE_TIMEZONE } from '../constants/timezones.constants';
import { MY_VOTES_RESPONSE_TAB, VOTE_METHOD_OPTIONS, VOTE_SORT_DEFAULT_BY_TAB } from '../constants/vote.constants';
import { CommitteeMemberVotingStatus } from '../enums/committee-member.enum';
import { IndexedVoteResponseStatus, PollStatus, PollType, VoteResponseStatus, VoteRowParticipationState, VoteSort, VoteVoterStatus } from '../enums';
import type {
  IndexedPollAnswer,
  MyVoteBallot,
  MyVoteResponse,
  PollAnswer,
  PollCommentResponse,
  PollCommentResult,
  PollQuestion,
  PollQuestionResult,
  RankedChoiceVoteResult,
  RankedOutcome,
  RankedQuestionView,
  RankedStanding,
  UserChoice,
  Vote,
  VoteFormValue,
  VoteResultsOption,
  VoteResultsQuestion,
  VoteResultsResponse,
  VoterResultsState,
  VoteVoter,
} from '../interfaces/poll.interface';
import type { CommitteeMember } from '../interfaces/member.interface';
import { getUserTimezone } from './date-time.utils';
import {
  buildCreateVoteRequest,
  buildDraftUpdateVoteRequest,
  buildDraftVoteRequest,
  buildMeekStvSeatNote,
  buildRankedOverviewOutcome,
  buildRankedQuestionViews,
  buildUpdateVoteRequest,
  buildVoteBallotQuestions,
  buildVoteParticipationRowView,
  buildVoteResultsQuestions,
  buildVoteResultsSummary,
  buildVoteVoterChoiceFilterOptions,
  buildVoteVoterChoiceSummaries,
  buildVoteVoterRowView,
  canChangeSubmittedBallot,
  canVoterFetchVoteResults,
  buildVoteSummarySendNotice,
  compareVotesByRecency,
  compareVotesBySort,
  sortVotesBySort,
  computeParticipationSegments,
  computeVoteParticipationStats,
  computeVoteRowParticipation,
  countEligibleVoters,
  countVoteParticipationByStatus,
  countVotesByMyResponse,
  eligibleVoterMinimum,
  meekStvSeatsOptionsMessage,
  meekStvSeatsOptionsShortfall,
  parseMeekStvSeats,
  resolveMeekStvSeats,
  countVoteVotersByStatus,
  getRecentCommentResponses,
  getVoteVisibilityRules,
  getVoteVoterStatus,
  isMyVotesResponseTab,
  isRankedPollType,
  isVoteAwaitingMyBallot,
  isVoteBallotChangeable,
  isVoteBallotReviewable,
  isVoteChangeAllowed,
  isVoteClosingSoon,
  isVoteOpenForBallotChange,
  isVoteSort,
  mapFiltersToEligibility,
  mapMyBallotToCastForm,
  mapVoteToCloneFormValue,
  mapVoteToFormValue,
  matchesMyVotesQuickFilter,
  matchesMyVotesResponseTab,
  matchesVoteVoterChoice,
  mergeCommentResults,
  parseVoteMethodParam,
  voteMethodCreateLabel,
  partitionVoteSummaryRecipients,
  rankedAnswerChoices,
  resolveVoterResultsState,
  sortVoteVotersForDisplay,
  votePermalinkPath,
  truncateVoteTitle,
  votePresenterPath,
  buildVoteAnswerSummary,
  buildVoteBasicsDefaults,
  formatMajorityRule,
  formatSeatCount,
  getDefaultVoteCloseDate,
} from './vote.utils';

/** Minimal VoteFormValue fixture — the request builders only read the fields set here. */
function formValue(overrides: Partial<VoteFormValue> = {}): VoteFormValue {
  return {
    title: 'Board election',
    description: 'Pick the next board members',
    committee: { uid: 'committee-uid', name: 'Board' },
    eligible_participants: 'voting_rep',
    poll_type: PollType.GENERIC,
    close_date: new Date('2025-06-01T00:00:00Z'),
    close_time: '11:59 PM',
    timezone: 'UTC',
    allow_abstain: false,
    allow_vote_change: true,
    quorum_percentage: null,
    quorum_percentage_custom: null,
    winning_threshold_percentage: 50,
    winning_threshold_percentage_custom: null,
    num_winners: 2,
    questions: [{ question: 'Who should join?', response_type: 'single', options: ['Alice', 'Bob'] }],
    commentPrompts: [],
    ...overrides,
  };
}

describe('matchesMyVotesQuickFilter', () => {
  const nowMs = Date.parse('2026-10-09T12:00:00Z');
  const vote = (overrides: Partial<Vote> = {}): Vote => ({
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: '2026-10-10T12:00:00Z',
    response_status: VoteResponseStatus.AWAITING_RESPONSE,
    ...overrides,
  });

  it.each([
    ['2026-10-09T11:59:59.999Z', false],
    ['2026-10-09T12:00:00Z', false],
    ['2026-10-09T12:00:00.001Z', true],
    ['2026-10-16T12:00:00Z', true],
    ['2026-10-16T08:00:00-04:00', true],
    ['2026-10-16T12:00:00.001Z', false],
    ['', false],
    ['invalid', false],
  ])('matches deadline %s: %s', (end_time, expected) => {
    expect(matchesMyVotesQuickFilter(vote({ end_time }), 'closing-soon', nowMs)).toBe(expected);
    expect(isVoteClosingSoon(vote({ end_time }), nowMs)).toBe(expected);
  });

  it('includes responded votes only in the deadline summary', () => {
    const responded = vote({ response_status: VoteResponseStatus.RESPONDED });
    expect(matchesMyVotesQuickFilter(responded, 'closing-soon', nowMs)).toBe(true);
    expect(matchesMyVotesQuickFilter(responded, 'needs-vote', nowMs)).toBe(false);
  });

  it.each(['2026-11-01T12:00:00Z', '2026-10-01T12:00:00Z', '', 'invalid'])('keeps awaiting-response semantics independent of deadline %s', (end_time) => {
    expect(matchesMyVotesQuickFilter(vote({ end_time }), 'needs-vote', nowMs)).toBe(true);
  });

  it('does not infer an invitation from an absent response status', () => {
    expect(matchesMyVotesQuickFilter(vote({ response_status: undefined }), 'needs-vote', nowMs)).toBe(false);
  });

  it.each([PollStatus.DISABLED, PollStatus.ENDED, 'unknown'])('excludes inactive status %s from both summaries', (status) => {
    expect(matchesMyVotesQuickFilter(vote({ status: status as PollStatus }), 'closing-soon', nowMs)).toBe(false);
    expect(isVoteClosingSoon(vote({ status: status as PollStatus }), nowMs)).toBe(false);
    expect(matchesMyVotesQuickFilter(vote({ status: status as PollStatus }), 'needs-vote', nowMs)).toBe(false);
  });

  it('normalizes mixed-case ACTIVE status', () => {
    const active = vote({ status: 'AcTiVe' as PollStatus });
    expect(matchesMyVotesQuickFilter(active, 'closing-soon', nowMs)).toBe(true);
    expect(isVoteClosingSoon(active, nowMs)).toBe(true);
    expect(matchesMyVotesQuickFilter(active, 'needs-vote', nowMs)).toBe(true);
  });
});

describe('My Votes response tabs (#6940)', () => {
  const vote = (overrides: Partial<Vote> = {}): Vote => ({
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: '2026-10-10T12:00:00Z',
    ...overrides,
  });

  it.each([
    ['voted', true],
    ['not_voted', true],
    ['all', false],
    [PollStatus.ACTIVE, false],
    [PollStatus.ENDED, false],
    [PollStatus.DISABLED, false],
    ['', false],
    [null, false],
    [undefined, false],
  ])('treats tab %s as a response tab: %s', (tab, expected) => {
    expect(isMyVotesResponseTab(tab)).toBe(expected);
  });

  it.each([
    ['responded active', PollStatus.ACTIVE, VoteResponseStatus.RESPONDED, true, false],
    ['responded ended', PollStatus.ENDED, VoteResponseStatus.RESPONDED, true, false],
    ['awaiting active', PollStatus.ACTIVE, VoteResponseStatus.AWAITING_RESPONSE, false, true],
    ['awaiting ended', PollStatus.ENDED, VoteResponseStatus.AWAITING_RESPONSE, false, true],
    ['unknown active', PollStatus.ACTIVE, undefined, false, false],
    ['unknown ended', PollStatus.ENDED, undefined, false, false],
  ])('matches a %s row regardless of lifecycle status', (_label, status, response_status, voted, notVoted) => {
    const row = vote({ status, response_status });
    expect(matchesMyVotesResponseTab(row, MY_VOTES_RESPONSE_TAB.VOTED)).toBe(voted);
    expect(matchesMyVotesResponseTab(row, MY_VOTES_RESPONSE_TAB.NOT_VOTED)).toBe(notVoted);
  });

  it('counts each tab with the same rule and leaves unknown responses out of both', () => {
    const votes = [
      vote({ response_status: VoteResponseStatus.RESPONDED }),
      vote({ status: PollStatus.ENDED, response_status: VoteResponseStatus.RESPONDED }),
      vote({ response_status: VoteResponseStatus.AWAITING_RESPONSE }),
      vote({ status: PollStatus.ENDED, response_status: VoteResponseStatus.AWAITING_RESPONSE }),
      vote({ status: PollStatus.ENDED, response_status: VoteResponseStatus.AWAITING_RESPONSE }),
      vote({ response_status: undefined }),
    ];
    expect(countVotesByMyResponse(votes)).toEqual({ voted: 2, not_voted: 3 });
    expect(countVotesByMyResponse([])).toEqual({ voted: 0, not_voted: 0 });
  });

  it('defaults both response tabs to Closing soonest, like All', () => {
    expect(VOTE_SORT_DEFAULT_BY_TAB[MY_VOTES_RESPONSE_TAB.VOTED]).toBe(VoteSort.CLOSING_SOONEST);
    expect(VOTE_SORT_DEFAULT_BY_TAB[MY_VOTES_RESPONSE_TAB.NOT_VOTED]).toBe(VoteSort.CLOSING_SOONEST);
  });
});

describe('isVoteAwaitingMyBallot', () => {
  const vote = (overrides: Partial<Vote> = {}): Vote => ({
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: '2026-10-10T12:00:00Z',
    response_status: VoteResponseStatus.AWAITING_RESPONSE,
    ...overrides,
  });

  it.each([PollStatus.ACTIVE, 'ACTIVE'])('is true for an awaiting response on status %s', (status) => {
    expect(isVoteAwaitingMyBallot(vote({ status: status as PollStatus }))).toBe(true);
  });

  it('is false once the viewer has responded', () => {
    expect(isVoteAwaitingMyBallot(vote({ response_status: VoteResponseStatus.RESPONDED }))).toBe(false);
  });

  it.each([PollStatus.ENDED, PollStatus.DISABLED])('is false for status %s', (status) => {
    expect(isVoteAwaitingMyBallot(vote({ status }))).toBe(false);
  });
});

describe('isVoteBallotReviewable (#4331)', () => {
  const vote = (overrides: Partial<Vote> = {}): Vote => ({
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: '2026-10-10T12:00:00Z',
    response_status: VoteResponseStatus.RESPONDED,
    ...overrides,
  });

  it('is true for an active vote the viewer already responded to', () => {
    expect(isVoteBallotReviewable(vote())).toBe(true);
  });

  it('is false while the response is still awaited', () => {
    expect(isVoteBallotReviewable(vote({ response_status: VoteResponseStatus.AWAITING_RESPONSE }))).toBe(false);
  });

  it('is false once the vote has ended', () => {
    expect(isVoteBallotReviewable(vote({ status: PollStatus.ENDED }))).toBe(false);
  });
});

describe('isVoteChangeAllowed (#4723)', () => {
  it.each([
    ['allowed', { allow_vote_change: true }, true],
    ['locked', { allow_vote_change: false }, false],
    ['legacy (field absent)', {}, true],
    ['no vote loaded yet', null, true],
  ])('is %s → %s', (_label, vote, expected) => {
    expect(isVoteChangeAllowed(vote)).toBe(expected);
  });
});

describe('canChangeSubmittedBallot (#4723)', () => {
  const base = { allowVoteChange: true, status: 'active', submitted: true, voterRemoved: false };

  it.each([
    ['ITX true wins over a locked vote', { ...base, allowVoteChange: false, canChangeVote: true }, true],
    ['ITX false wins over an allowed active vote', { ...base, canChangeVote: false }, false],
  ])('%s', (_label, input, expected) => {
    expect(canChangeSubmittedBallot(input)).toBe(expected);
  });

  it.each([
    ['allowed, active and submitted', base, true],
    ['legacy vote without the setting', { ...base, allowVoteChange: undefined }, true],
    ['status in another case', { ...base, status: 'ACTIVE' }, true],
    ['locked vote', { ...base, allowVoteChange: false }, false],
    ['ended vote', { ...base, status: 'ended' }, false],
    ['missing status', { ...base, status: undefined }, false],
    ['no submitted ballot', { ...base, submitted: false }, false],
    ['removed voter', { ...base, voterRemoved: true }, false],
  ])('falls back when ITX omits can_change_vote: %s', (_label, input, expected) => {
    expect(canChangeSubmittedBallot(input)).toBe(expected);
  });
});

describe('ballot change eligibility on My Votes rows (#7280)', () => {
  const nowMs = Date.parse('2026-06-01T12:00:00Z');
  const open: Vote = {
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: '2026-06-02T12:00:00Z',
    allow_vote_change: true,
  };
  const confirmed: Vote = { ...open, response_status: VoteResponseStatus.RESPONDED, response_can_change: true };

  const voteCases: [string, Partial<Vote>, boolean][] = [
    ['open and allowed', {}, true],
    ['mixed-case active status', { status: 'Active' as PollStatus }, true],
    ['setting off', { allow_vote_change: false }, false],
    ['setting missing', { allow_vote_change: undefined }, false],
    ['ended', { status: PollStatus.ENDED }, false],
    ['draft', { status: PollStatus.DISABLED }, false],
    ['deadline past', { end_time: '2026-06-01T11:59:59Z' }, false],
    ['deadline equal to now', { end_time: '2026-06-01T12:00:00Z' }, false],
    ['deadline unparseable', { end_time: 'not-a-date' }, false],
  ];

  it.each(voteCases)('isVoteOpenForBallotChange: %s', (_label, overrides, expected) => {
    expect(isVoteOpenForBallotChange({ ...open, ...overrides }, nowMs)).toBe(expected);
  });

  it.each<[string, Partial<Vote>, boolean]>([
    ...voteCases,
    ['awaiting response', { response_status: VoteResponseStatus.AWAITING_RESPONSE }, false],
    ['response unknown', { response_status: undefined }, false],
    ['server confirmation missing', { response_can_change: undefined }, false],
    ['server confirmation false', { response_can_change: false }, false],
  ])('isVoteBallotChangeable: %s', (_label, overrides, expected) => {
    expect(isVoteBallotChangeable({ ...confirmed, ...overrides }, nowMs)).toBe(expected);
  });
});

// All four builders must always emit allow_abstain explicitly: ITX updatePoll rebuilds the
// DynamoDB item via PutItem full-replace, so omitting the field would silently reset an
// enabled flag to false on any edit.
const voteRequestBuilders = [
  ['buildCreateVoteRequest', buildCreateVoteRequest],
  ['buildDraftVoteRequest', buildDraftVoteRequest],
  ['buildUpdateVoteRequest', buildUpdateVoteRequest],
  ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
] as const;

for (const [name, build] of voteRequestBuilders) {
  describe(name, () => {
    it('emits allow_abstain: true when the form enables it', () => {
      expect(build(formValue({ allow_abstain: true }), 'project-uid').allow_abstain).toBe(true);
    });

    it('emits allow_abstain: false when the form disables it (never omits the field)', () => {
      const request = build(formValue({ allow_abstain: false }), 'project-uid');

      expect(request.allow_abstain).toBe(false);
      expect('allow_abstain' in request).toBe(true);
    });

    it.each([true, false])('always emits allow_vote_change: %s (full-replace safe)', (allowVoteChange) => {
      const request = build(formValue({ allow_vote_change: allowVoteChange }), 'project-uid');

      expect(request.allow_vote_change).toBe(allowVoteChange);
      expect('allow_vote_change' in request).toBe(true);
    });

    it.each([
      ['plain text with indentation and blank lines', '\n  First paragraph\n\n\n    - indented  bullet\n1.  numbered\n'],
      ['rich HTML', '<p>One</p>\n<ul><li>A<ul><li>B</li></ul></li></ul>'],
    ])('preserves the description exactly for %s', (_label, description) => {
      expect(build(formValue({ description }), 'project-uid').description).toBe(description);
    });

    it.each([[''], ['   \n  '], [undefined], [null]])('emits an empty description for %j', (description) => {
      expect(build(formValue({ description: description as string }), 'project-uid').description).toBe('');
    });

    it('still trims the title but not the description', () => {
      const request = build(formValue({ title: '  Title  ', description: '  keep  ' }), 'project-uid');

      expect(request.name).toBe('Title');
      expect(request.description).toBe('  keep  ');
    });

    // v2 requires end_time_timezone on every vote mutation — the builders must never omit it.
    it('always emits end_time_timezone (required by the v2 vote mutation contract)', () => {
      const request = build(formValue({ timezone: 'America/New_York' }), 'project-uid');

      expect(request.end_time_timezone).toBe('America/New_York');
      expect('end_time_timezone' in request).toBe(true);
    });

    // close_date is built with the local constructor because the calendar (and combineDateTime)
    // read local wall-clock fields — an ISO-string fixture would shift with the test machine's TZ.
    it('combines close_date and close_time into end_time in the picked timezone', () => {
      const request = build(formValue({ close_date: new Date(2025, 5, 1) }), 'project-uid');

      expect(request.end_time).toBe('2025-06-01T23:59:00.000Z');
      expect(request.end_time_timezone).toBe('UTC');
    });
  });
}

// resolveDraftEndTime: drafts bypass form validators, so the draft builders themselves must refuse
// to combine empty/malformed times, missing zones, or DST-gap wall times — a regression there would
// otherwise persist an empty or host-normalized required end_time without any test failing.
const draftVoteRequestBuilders = [
  ['buildDraftVoteRequest', buildDraftVoteRequest],
  ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
] as const;

for (const [name, build] of draftVoteRequestBuilders) {
  describe(`${name} — draft deadline fallback`, () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2025-06-01T12:00:00Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    // The fallback is addDays(now, DRAFT_VOTE_DEFAULT_DURATION_DAYS): pinning now and asserting the
    // literal catches a changed default duration as well as a broken fallback.
    it('falls back to the default-duration deadline for an out-of-range time', () => {
      const request = build(formValue({ close_time: '25:99 PM' }), 'project-uid');

      expect(request.end_time).toBe('2025-07-01T12:00:00.000Z');
    });

    it('falls back to the default-duration deadline when the timezone is missing', () => {
      const request = build(formValue({ timezone: '' }), 'project-uid');

      expect(request.end_time).toBe('2025-07-01T12:00:00.000Z');
      expect(request.end_time_timezone).toBe(LEGACY_VOTE_TIMEZONE);
    });

    it('falls back for a spring-forward-gap wall time instead of persisting a normalized instant', () => {
      // Mar 8 2026 2:30 AM does not exist in America/New_York (US spring-forward).
      const request = build(formValue({ close_date: new Date(2026, 2, 8), close_time: '2:30 AM', timezone: 'America/New_York' }), 'project-uid');

      expect(request.end_time).toBe('2025-07-01T12:00:00.000Z');
    });

    it('preserves the selected instant when date, time, and zone are all valid', () => {
      const request = build(formValue({ close_date: new Date(2025, 5, 1), close_time: '11:59 PM', timezone: 'UTC' }), 'project-uid');

      expect(request.end_time).toBe('2025-06-01T23:59:00.000Z');
    });
  });
}

// Voting method (#2921): ITX rejects any non-multiple_choice question on a ranked poll, on create and
// update alike, and keeps the stored method whenever poll_type is absent on update.
describe('voting method in the request builders (#2921)', () => {
  const rankedForm = (overrides: Partial<VoteFormValue> = {}): VoteFormValue =>
    formValue({
      poll_type: PollType.CONDORCET_IRV,
      questions: [
        { question: 'Who should chair?', response_type: 'single', options: ['Alice', 'Bob', 'Carol'] },
        { question: 'Which venue?', response_type: 'multiple', options: ['North', 'South'] },
      ],
      ...overrides,
    });

  it.each([
    ['buildCreateVoteRequest', buildCreateVoteRequest],
    ['buildDraftVoteRequest', buildDraftVoteRequest],
  ] as const)('%s sends poll_type', (_name, build) => {
    expect(build(rankedForm(), 'project-uid').poll_type).toBe(PollType.CONDORCET_IRV);
    expect(build(rankedForm({ poll_type: PollType.INSTANT_RUNOFF_VOTE }), 'project-uid').poll_type).toBe(PollType.INSTANT_RUNOFF_VOTE);
    expect(build(formValue(), 'project-uid').poll_type).toBe(PollType.GENERIC);
  });

  it.each([
    ['buildUpdateVoteRequest', buildUpdateVoteRequest],
    ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
  ] as const)('%s never sends poll_type, so the stored method is kept', (_name, build) => {
    expect('poll_type' in build(rankedForm(), 'project-uid')).toBe(false);
    expect('poll_type' in build(rankedForm({ poll_type: PollType.INSTANT_RUNOFF_VOTE }), 'project-uid')).toBe(false);
    expect('poll_type' in build(formValue(), 'project-uid')).toBe(false);
  });

  it.each(voteRequestBuilders)('%s sends every Condorcet IRV question as multiple_choice', (_name, build) => {
    const request = build(rankedForm(), 'project-uid');

    expect(request.poll_questions?.map((question) => question.type)).toEqual(['multiple_choice', 'multiple_choice']);
  });

  it.each(voteRequestBuilders)('%s sends every Instant Runoff question as multiple_choice (#2936)', (_name, build) => {
    const request = build(rankedForm({ poll_type: PollType.INSTANT_RUNOFF_VOTE }), 'project-uid');

    expect(request.poll_questions?.map((question) => question.type)).toEqual(['multiple_choice', 'multiple_choice']);
  });

  it.each(voteRequestBuilders)('%s keeps plurality response types unchanged', (_name, build) => {
    const request = build(
      formValue({
        questions: [
          { question: 'Single?', response_type: 'single', options: ['Yes', 'No'] },
          { question: 'Multiple?', response_type: 'multiple', options: ['A', 'B'] },
        ],
      }),
      'project-uid'
    );

    expect(request.poll_questions?.map((question) => question.type)).toEqual(['single_choice', 'multiple_choice']);
  });

  it.each([
    ['buildDraftVoteRequest', buildDraftVoteRequest],
    ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
  ] as const)('%s pads a partial ranked question as multiple_choice', (_name, build) => {
    const request = build(rankedForm({ questions: [{ question: '', response_type: 'single', options: ['Only one', ''] }] }), 'project-uid');

    expect(request.poll_questions).toEqual([
      { prompt: 'Untitled question', type: 'multiple_choice', choices: [{ choice_text: 'Only one' }, { choice_text: 'Option 1' }] },
    ]);
  });

  it.each([
    ['buildDraftVoteRequest', buildDraftVoteRequest],
    ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
  ] as const)('%s sends a multiple_choice placeholder for an empty ranked draft', (_name, build) => {
    expect(build(rankedForm({ questions: [] }), 'project-uid').poll_questions).toEqual([
      { prompt: 'Untitled question', type: 'multiple_choice', choices: [{ choice_text: 'Option 1' }, { choice_text: 'Option 2' }] },
    ]);
    expect(build(formValue({ questions: [] }), 'project-uid').poll_questions?.[0]?.type).toBe('single_choice');
  });
});

describe('countEligibleVoters (#2921)', () => {
  /** Typed builder, no cast: a new required `CommitteeMember` field fails the spec type-check here. */
  const member = (status: CommitteeMemberVotingStatus | null): CommitteeMember => ({
    uid: `member-${status}`,
    committee_uid: 'committee-uid',
    committee_name: 'Synthetic Group',
    email: 'member@example.com',
    first_name: 'Synthetic',
    last_name: 'Member',
    voting: status ? { status } : null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  });
  const members = [
    member(CommitteeMemberVotingStatus.VOTING_REP),
    member(CommitteeMemberVotingStatus.VOTING_REP),
    member(CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP),
    member(CommitteeMemberVotingStatus.OBSERVER),
    member(CommitteeMemberVotingStatus.EMERITUS),
    member(CommitteeMemberVotingStatus.NONE),
    member(null),
  ];

  it.each([
    ['voting_rep', 2],
    ['voting_rep,alternate_voting_rep', 3],
    ['all', 5],
  ])('counts members matching %s', (eligibility, expected) => {
    expect(countEligibleVoters(members, eligibility, true)).toBe(expected);
  });

  it('counts every member when the group has voting disabled, matching ITX', () => {
    expect(countEligibleVoters(members, 'voting_rep', false)).toBe(members.length);
  });

  it('returns 0 for an empty group', () => {
    expect(countEligibleVoters([], 'all', true)).toBe(0);
  });
});

describe('parseVoteMethodParam (#2921)', () => {
  it.each([
    ['generic', PollType.GENERIC],
    ['condorcet_irv', PollType.CONDORCET_IRV],
    ['instant_runoff_vote', PollType.INSTANT_RUNOFF_VOTE],
    ['majority', PollType.MAJORITY],
    ['meek_stv', PollType.MEEK_STV],
    ['bogus', PollType.GENERIC],
    [null, PollType.GENERIC],
  ])('%s -> %s', (value, expected) => {
    expect(parseVoteMethodParam(value)).toBe(expected);
  });
});

describe('voteMethodCreateLabel', () => {
  it.each([
    [PollType.GENERIC, 'Plurality vote'],
    [PollType.MAJORITY, 'Majority vote'],
    [PollType.INSTANT_RUNOFF_VOTE, 'Instant Runoff'],
    [PollType.CONDORCET_IRV, 'Condorcet IRV'],
    [PollType.MEEK_STV, 'Meek STV'],
  ])('%s -> %s', (value, expected) => {
    expect(voteMethodCreateLabel(VOTE_METHOD_OPTIONS.find((option) => option.value === value)!)).toBe(expected);
  });
});

describe('mapVoteToFormValue', () => {
  /** Minimal Vote fixture — the mapper only reads the fields set here. */
  function vote(overrides: Partial<Vote> = {}): Vote {
    return {
      uid: 'vote-uid',
      name: 'Board election',
      end_time: '2025-06-01T00:00:00Z',
      status: PollStatus.DISABLED,
      project_uid: 'project-uid',
      ...overrides,
    };
  }

  it('round-trips allow_abstain: true into the form value', () => {
    expect(mapVoteToFormValue(vote({ allow_abstain: true })).allow_abstain).toBe(true);
  });

  describe('Majority rules (#6303)', () => {
    it.each([
      [
        'presets',
        { quorum_percentage: 50, winning_threshold_percentage: 75 },
        { quorum_percentage: 50, quorum_percentage_custom: null, winning_threshold_percentage: 75, winning_threshold_percentage_custom: null },
      ],
      [
        'custom values',
        { quorum_percentage: 60, winning_threshold_percentage: 66 },
        { quorum_percentage: 'custom', quorum_percentage_custom: 60, winning_threshold_percentage: 'custom', winning_threshold_percentage_custom: 66 },
      ],
      [
        'absent rules as None',
        {},
        { quorum_percentage: null, quorum_percentage_custom: null, winning_threshold_percentage: null, winning_threshold_percentage_custom: null },
      ],
    ] as const)('hydrates %s on a Majority vote', (_label, rules, expected) => {
      expect(mapVoteToFormValue(vote({ poll_type: PollType.MAJORITY, ...rules }))).toMatchObject(expected);
    });

    it('gives a non-Majority vote the create defaults (no quorum, 50% threshold)', () => {
      expect(mapVoteToFormValue(vote({ poll_type: PollType.GENERIC, quorum_percentage: 60 }))).toMatchObject({
        quorum_percentage: null,
        quorum_percentage_custom: null,
        winning_threshold_percentage: 50,
        winning_threshold_percentage_custom: null,
      });
    });
  });

  it('hydrates poll_type, defaulting to plurality when the vote has none (#2921)', () => {
    expect(mapVoteToFormValue(vote({ poll_type: PollType.CONDORCET_IRV })).poll_type).toBe(PollType.CONDORCET_IRV);
    expect(mapVoteToFormValue(vote({ poll_type: undefined })).poll_type).toBe(PollType.GENERIC);
  });

  it("drops a ranked draft's multiple_choice placeholder on re-open (#2921)", () => {
    const placeholder: PollQuestion = {
      question_id: 'q1',
      prompt: 'Untitled question',
      type: 'multiple_choice',
      choices: [
        { choice_id: 'c1', choice_text: 'Option 1' },
        { choice_id: 'c2', choice_text: 'Option 2' },
      ],
    };

    expect(mapVoteToFormValue(vote({ poll_type: PollType.CONDORCET_IRV, poll_questions: [placeholder] })).questions).toEqual([]);
    expect(mapVoteToFormValue(vote({ poll_type: PollType.GENERIC, poll_questions: [placeholder] })).questions).toHaveLength(1);
  });

  it('maps allow_abstain: false explicitly', () => {
    expect(mapVoteToFormValue(vote({ allow_abstain: false })).allow_abstain).toBe(false);
  });

  it('defaults allow_abstain to false when the vote predates the field', () => {
    expect(mapVoteToFormValue(vote()).allow_abstain).toBe(false);
  });

  it('maps allow_vote_change: false explicitly', () => {
    expect(mapVoteToFormValue(vote({ allow_vote_change: false })).allow_vote_change).toBe(false);
  });

  it('defaults allow_vote_change to true when the vote predates the field', () => {
    expect(mapVoteToFormValue(vote()).allow_vote_change).toBe(true);
  });

  it.each([
    ['form', mapVoteToFormValue],
    ['clone form', mapVoteToCloneFormValue],
  ])('keeps the stored description untouched in the %s value', (_label, map) => {
    const description = '  Indented\n\n\n<p>Rich</p>  ';

    expect(map(vote({ description })).description).toBe(description);
  });

  it('hydrates close time and zone from end_time in the stored timezone', () => {
    // 2025-06-01T06:59Z is 2:59 AM in New York (EDT, UTC-4).
    const form = mapVoteToFormValue(vote({ end_time: '2025-06-01T06:59:00.000Z', end_time_timezone: 'America/New_York' }));

    expect(form.timezone).toBe('America/New_York');
    expect(form.close_time).toBe('02:59 AM');
    // close_date's local fields read the vote zone's wall-clock (noon-pinned host-safe carrier), host-TZ independent.
    expect(form.close_date?.getFullYear()).toBe(2025);
    expect(form.close_date?.getMonth()).toBe(5);
    expect(form.close_date?.getDate()).toBe(1);
  });

  it('hydrates a deadline whose wall time falls in the browser zone DST gap without shifting it', () => {
    // Tokyo deadline 2027-03-14 02:30 JST = 2027-03-13T17:30Z. America/New_York springs forward at
    // 2:00 AM on 2027-03-14, so a New York browser has no local 2:30 that day — toZonedTime's
    // host-local carrier normalized it to 3:30, and resaving the edit form silently moved the
    // deadline by one hour. The Intl-parts hydration must read the exact wall time on any host.
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const form = mapVoteToFormValue(vote({ end_time: '2027-03-13T17:30:00.000Z', end_time_timezone: 'Asia/Tokyo' }));

      expect(form.close_time).toBe('02:30 AM');
      expect(form.close_date?.getFullYear()).toBe(2027);
      expect(form.close_date?.getMonth()).toBe(2);
      expect(form.close_date?.getDate()).toBe(14);
    } finally {
      // `process.env.TZ = previousTz` alone would coerce an originally-unset TZ into the string "undefined".
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });

  it('hydrates legacy votes (no stored zone) in the Pacific fallback zone', () => {
    // 2025-06-01T07:00Z is midnight in Los Angeles (PDT, UTC-7).
    const form = mapVoteToFormValue(vote({ end_time: '2025-06-01T07:00:00.000Z' }));

    expect(form.timezone).toBe('America/Los_Angeles');
    expect(form.close_time).toBe('12:00 AM');
    expect(form.close_date?.getDate()).toBe(1);
  });
});

describe('mapVoteToCloneFormValue', () => {
  /** Minimal Vote fixture — the mapper only reads the fields set here. */
  function vote(overrides: Partial<Vote> = {}): Vote {
    return {
      uid: 'vote-uid',
      name: 'Board election',
      end_time: '2025-06-01T00:00:00Z',
      status: PollStatus.DISABLED,
      project_uid: 'project-uid',
      ...overrides,
    };
  }

  const NOW = Date.parse('2025-05-01T00:00:00Z');

  it('prefixes the title with "Copy of "', () => {
    const form = mapVoteToCloneFormValue(vote({ name: 'Board election' }), NOW);
    expect(form.title).toBe('Copy of Board election');
  });

  it.each(['2025-06-01T00:00:00Z', '2025-04-01T00:00:00Z'])('keeps a majority clone as Majority with its rules for deadline %s (#6303)', (endTime) => {
    const source = vote({ poll_type: PollType.MAJORITY, end_time: endTime, quorum_percentage: 60, winning_threshold_percentage: 75 });
    const form = mapVoteToCloneFormValue(source, NOW);

    expect(form.poll_type).toBe(PollType.MAJORITY);
    expect(form).toMatchObject({
      quorum_percentage: 'custom',
      quorum_percentage_custom: 60,
      winning_threshold_percentage: 75,
      winning_threshold_percentage_custom: null,
    });
    expect(buildCreateVoteRequest(form, 'project-uid')).toMatchObject({
      poll_type: PollType.MAJORITY,
      quorum_percentage: 60,
      winning_threshold_percentage: 75,
    });
  });

  it('carries the source vote allow_vote_change: false into the clone', () => {
    expect(mapVoteToCloneFormValue(vote({ allow_vote_change: false }), NOW).allow_vote_change).toBe(false);
  });

  it('does not double-prefix when cloning an already-cloned vote', () => {
    const form = mapVoteToCloneFormValue(vote({ name: 'Copy of Board election' }), NOW);
    expect(form.title).toBe('Copy of Board election');
  });

  it('clamps the prefixed title to the 200-character form limit', () => {
    const longName = 'B'.repeat(199);
    const form = mapVoteToCloneFormValue(vote({ name: longName }), NOW);
    expect(form.title.length).toBe(200);
    expect(form.title.startsWith('Copy of ')).toBe(true);
  });

  it('keeps the source deadline when it is still in the future', () => {
    const source = mapVoteToFormValue(vote({ end_time: '2025-06-01T00:00:00Z' }));
    const cloned = mapVoteToCloneFormValue(vote({ end_time: '2025-06-01T00:00:00Z' }), NOW);

    expect(cloned.close_date?.getTime()).toBe(source.close_date?.getTime());
    expect(cloned.close_time).toBe(source.close_time);
  });

  it('resets the deadline to 7 days out in the organizer timezone when the source deadline has already passed', () => {
    // NOW is 2025-05-01T00:00Z; +7 days in UTC is 2025-05-08 — host pinned to UTC so the carrier's
    // calendar fields land on that day regardless of the source's own stored zone (here, Tokyo).
    const previousTz = process.env.TZ;
    process.env.TZ = 'UTC';
    try {
      const cloned = mapVoteToCloneFormValue(vote({ end_time: '2025-04-01T00:00:00Z', end_time_timezone: 'Asia/Tokyo' }), NOW);

      expect(cloned.timezone).toBe(getUserTimezone());
      expect(cloned.close_date?.getFullYear()).toBe(2025);
      expect(cloned.close_date?.getMonth()).toBe(4);
      expect(cloned.close_date?.getDate()).toBe(8);
      expect(cloned.close_time).toBe('11:59 PM');
    } finally {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });

  it("resets into the organizer's own timezone, not the legacy-vote fallback, when the source stored no zone", () => {
    const cloned = mapVoteToCloneFormValue(vote({ end_time: '2025-04-01T00:00:00Z', end_time_timezone: undefined }), NOW);
    expect(cloned.timezone).toBe(getUserTimezone());
  });

  it('preserves committee, eligibility and questions from the source vote', () => {
    const source = vote({
      committee_uid: 'committee-uid',
      committee_filters: [CommitteeMemberVotingStatus.VOTING_REP, CommitteeMemberVotingStatus.ALTERNATE_VOTING_REP],
      poll_questions: [
        {
          question_id: 'q1',
          prompt: 'Who should join?',
          type: 'single_choice',
          choices: [
            { choice_id: 'c1', choice_text: 'Alice' },
            { choice_id: 'c2', choice_text: 'Bob' },
          ],
        },
      ],
    });
    const cloned = mapVoteToCloneFormValue(source, NOW);

    expect(cloned.committee?.uid).toBe('committee-uid');
    expect(cloned.eligible_participants).toBe('voting_rep,alternate_voting_rep');
    expect(cloned.questions).toEqual([{ question: 'Who should join?', response_type: 'single', options: ['Alice', 'Bob'] }]);
  });
});

describe('getDefaultVoteCloseDate (#6104)', () => {
  /** Reads the carrier's calendar day as YYYY-MM-DD (the carrier is a local-noon Date). */
  function calendarDay(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  it.each([
    // [now, timezone, expected close day, case]
    ['2025-05-01T12:00:00Z', 'UTC', '2025-05-08', 'a weekday 7 days out is kept'],
    ['2025-04-26T12:00:00Z', 'UTC', '2025-05-05', 'a Saturday moves to Monday'],
    ['2025-04-27T12:00:00Z', 'UTC', '2025-05-05', 'a Sunday moves to Monday'],
    ['2025-04-25T20:00:00Z', 'UTC', '2025-05-02', 'a Friday in UTC stays Friday'],
    ['2025-04-25T20:00:00Z', 'Asia/Tokyo', '2025-05-05', 'the same instant is Saturday in Tokyo, so it moves to Monday'],
  ])('from %s in %s closes on %s (%s)', (now, timezone, expected) => {
    const closeDate = getDefaultVoteCloseDate(Date.parse(now), timezone);

    expect(calendarDay(closeDate)).toBe(expected);
    expect(closeDate.getHours()).toBe(12);
  });

  it.each([
    ['2026-03-03T00:30:00Z', '2026-03-10', 'spring forward'],
    ['2026-10-27T23:30:00Z', '2026-11-03', 'fall back'],
  ])('keeps seven UTC calendar days from %s through %s across %s DST', (now, expected) => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      const closeDate = getDefaultVoteCloseDate(Date.parse(now), 'UTC');

      expect(calendarDay(closeDate)).toBe(expected);
      expect(closeDate.getHours()).toBe(12);
    } finally {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });
});

describe('buildVoteBasicsDefaults (#6104)', () => {
  it('names the group in the title and description', () => {
    expect(buildVoteBasicsDefaults('Technical Steering Committee')).toEqual({
      title: 'Technical Steering Committee Vote',
      description:
        'Members of the Technical Steering Committee are asked to vote on the question(s) below. Please review the options and cast your ballot before the vote closes.',
    });
  });

  it('clamps the title to the 200-character form limit', () => {
    const { title } = buildVoteBasicsDefaults('G'.repeat(250));

    expect(title.length).toBe(200);
    expect(title).toBe('G'.repeat(200));
  });
});

describe('mapFiltersToEligibility', () => {
  // Pins the real widening rule: it keys on presence of Observer/Emeritus, not on absence of
  // Alternate/Emeritus — a set missing Alternate/Emeritus but containing neither Observer nor
  // Emeritus is NOT widened to 'all'.
  it("widens to 'all' when the filter set contains Observer or Emeritus", () => {
    expect(mapFiltersToEligibility([CommitteeMemberVotingStatus.VOTING_REP, CommitteeMemberVotingStatus.EMERITUS])).toBe('all');
    expect(mapFiltersToEligibility([CommitteeMemberVotingStatus.VOTING_REP])).toBe('voting_rep');
  });
});

describe('computeVoteParticipationStats', () => {
  /** Minimal VoteResultsResponse fixture — the stats computation only reads the num_* fields. */
  function results(overrides: Partial<VoteResultsResponse> = {}): VoteResultsResponse {
    return {
      poll_results: [],
      comment_results: [],
      num_recipients: 4,
      num_votes_cast: 3,
      num_abstained: 1,
      poll_end_time: '2025-06-01T00:00:00Z',
      ...overrides,
    };
  }

  it('returns zeros when results have not loaded', () => {
    expect(computeVoteParticipationStats(null)).toEqual({ eligibleVoters: 0, totalResponses: 0, participationRate: 0, abstainedVoters: 0, abstainedRate: 0 });
  });

  it('maps num_abstained to abstainedVoters', () => {
    expect(computeVoteParticipationStats(results()).abstainedVoters).toBe(1);
  });

  it('computes abstainedRate as the rounded share of all responses cast', () => {
    expect(computeVoteParticipationStats(results()).abstainedRate).toBe(33);
  });

  it('guards abstainedRate against zero responses', () => {
    expect(computeVoteParticipationStats(results({ num_votes_cast: 0, num_abstained: 0 })).abstainedRate).toBe(0);
  });

  it('keeps participationRate as the share of eligible voters (abstentions count as responses)', () => {
    expect(computeVoteParticipationStats(results()).participationRate).toBe(75);
  });

  it.each([
    [0, 200, 0],
    [1, 200, 1],
    [8, 12, 67],
    [198, 200, 99],
    [199, 200, 99],
    [200, 200, 100],
    [240, 200, 100],
  ])('matches table participation for %i of %i responses at %i percent', (responses, invited, expectedPercent) => {
    const stats = computeVoteParticipationStats(results({ num_votes_cast: responses, num_recipients: invited }));

    expect(stats.participationRate).toBe(expectedPercent);
    expect(stats.totalResponses).toBe(responses);
    expect(stats.eligibleVoters).toBe(invited);

    for (const status of [PollStatus.ACTIVE, PollStatus.ENDED]) {
      const vote: Vote = {
        uid: 'vote-uid',
        name: 'Board election',
        end_time: '2025-06-01T00:00:00Z',
        status,
        project_uid: 'project-uid',
        num_response_received: responses,
        total_voting_request_invitations: invited,
      };

      expect(computeVoteRowParticipation(vote).percent).toBe(stats.participationRate);
    }
  });

  it('keeps a zero-person electorate at zero in the participation stats', () => {
    expect(computeVoteParticipationStats(results({ num_votes_cast: 0, num_recipients: 0 })).participationRate).toBe(0);
  });
});

/** Minimal results fixture for the results view-model builders. */
function resultsWith(pollResults: PollQuestionResult[], overrides: Partial<VoteResultsResponse> = {}): VoteResultsResponse {
  return {
    poll_results: pollResults,
    comment_results: [],
    num_recipients: 10,
    num_votes_cast: 5,
    num_abstained: 0,
    poll_end_time: '2025-06-01T00:00:00Z',
    ...overrides,
  };
}

/** Generic question from [choiceId, voteCount, apiPercentage] tuples; `choices` omits ids listed in `untitled`. */
function genericQuestion(counts: [string, number, number][], untitled: string[] = []): PollQuestionResult {
  return {
    question: {
      question_id: 'q1',
      prompt: 'Approve the charter?',
      type: 'single_choice',
      choices: counts.filter(([id]) => !untitled.includes(id)).map(([id]) => ({ choice_id: id, choice_text: `Option ${id}` })),
    },
    generic_choice_votes: counts.map(([choiceId, voteCount, percentage]) => ({ choice_id: choiceId, vote_count: voteCount, percentage })),
    ranked_choice_votes: [],
  };
}

describe('buildVoteResultsQuestions', () => {
  it('returns no questions when results are missing or empty', () => {
    expect(buildVoteResultsQuestions(null, false)).toEqual([]);
    expect(buildVoteResultsQuestions(resultsWith([]), true)).toEqual([]);
  });

  it('maps question metadata and sums choice votes into totalVotes', () => {
    const [question] = buildVoteResultsQuestions(
      resultsWith([
        genericQuestion([
          ['c1', 3, 60],
          ['c2', 1, 20],
        ]),
      ]),
      false
    );
    expect(question.questionId).toBe('q1');
    expect(question.question).toBe('Approve the charter?');
    expect(question.totalVotes).toBe(4);
    expect(question.options.map((o) => [o.choiceId, o.text, o.voteCount, o.percentage])).toEqual([
      ['c1', 'Option c1', 3, 60],
      ['c2', 'Option c2', 1, 20],
    ]);
  });

  it('falls back to num_votes_cast for a missing upstream percentage', () => {
    const [question] = buildVoteResultsQuestions(
      resultsWith(
        [
          genericQuestion([
            ['c1', 2, 0],
            ['c2', 1, 0],
          ]),
        ],
        { num_votes_cast: 8 }
      ),
      false
    );
    expect(question.options.map((o) => o.percentage)).toEqual([25, 13]);
  });

  it('keeps a zero percentage when no votes were cast', () => {
    const [question] = buildVoteResultsQuestions(resultsWith([genericQuestion([['c1', 0, 0]])], { num_votes_cast: 0 }), false);
    expect(question.options[0].percentage).toBe(0);
  });

  it('falls back to the choice id when the choice text is missing', () => {
    const [question] = buildVoteResultsQuestions(resultsWith([genericQuestion([['c9', 1, 100]], ['c9'])]), false);
    expect(question.options[0].text).toBe('c9');
  });

  it.each([undefined, null])('keeps absent or empty tallies empty when choices is %s', (choices) => {
    for (const tallies of [undefined, []]) {
      const pollResult = genericQuestion([]);
      // Simulate an upstream payload that omits required choice metadata.
      Object.assign(pollResult.question, { choices });
      pollResult.generic_choice_votes = tallies;

      const [question] = buildVoteResultsQuestions(resultsWith([pollResult]), false);

      expect(question.options).toEqual([]);
      expect(question.totalVotes).toBe(0);
    }
  });

  it.each([undefined, null])('preserves tally order and uses id labels when choices is %s', (choices) => {
    const pollResult = genericQuestion([
      ['c2', 1, 25],
      ['c1', 3, 75],
    ]);
    Object.assign(pollResult.question, { choices });

    const [question] = buildVoteResultsQuestions(resultsWith([pollResult]), false);

    expect(question.options.map((o) => [o.choiceId, o.text, o.voteCount, o.percentage, o.isLeading])).toEqual([
      ['c2', 'c2', 1, 25, false],
      ['c1', 'c1', 3, 75, true],
    ]);
    expect(question.totalVotes).toBe(4);
  });

  it('falls back to the choice id when the configured label is empty', () => {
    const pollResult = genericQuestion([['c1', 1, 100]]);
    pollResult.question.choices[0].choice_text = '';

    const [question] = buildVoteResultsQuestions(resultsWith([pollResult]), false);

    expect(question.options[0].text).toBe('c1');
  });

  it('marks the leading option while live, without winner or tie markers', () => {
    const [question] = buildVoteResultsQuestions(
      resultsWith([
        genericQuestion([
          ['c1', 3, 60],
          ['c2', 1, 20],
        ]),
      ]),
      false
    );
    expect(question.options.map((o) => [o.isLeading, o.isWinner, o.isTied])).toEqual([
      [true, false, false],
      [false, false, false],
    ]);
  });

  it('marks a single winner only when closed', () => {
    const [question] = buildVoteResultsQuestions(
      resultsWith([
        genericQuestion([
          ['c1', 3, 60],
          ['c2', 1, 20],
        ]),
      ]),
      true
    );
    expect(question.options.map((o) => [o.isWinner, o.isTied])).toEqual([
      [true, false],
      [false, false],
    ]);
  });

  it('marks ties only when closed', () => {
    const tied = resultsWith([
      genericQuestion([
        ['c1', 2, 40],
        ['c2', 2, 40],
        ['c3', 1, 20],
      ]),
    ]);
    expect(buildVoteResultsQuestions(tied, true)[0].options.map((o) => [o.isWinner, o.isTied])).toEqual([
      [false, true],
      [false, true],
      [false, false],
    ]);
    expect(buildVoteResultsQuestions(tied, false)[0].options.every((o) => !o.isTied && !o.isWinner)).toBe(true);
  });

  it('never marks a winner, tie or leader when every option has zero votes', () => {
    const [question] = buildVoteResultsQuestions(
      resultsWith([
        genericQuestion([
          ['c1', 0, 0],
          ['c2', 0, 0],
        ]),
      ]),
      true
    );
    expect(question.options.every((o) => !o.isWinner && !o.isTied && !o.isLeading)).toBe(true);
  });

  describe('configured choice order (#5021)', () => {
    /** Generic question whose configured `choices` ([id, text]) and tally rows ([id, voteCount, apiPercentage]) are ordered independently. */
    function orderedQuestion(questionId: string, choices: [string, string][], tallies: [string, number, number][] | undefined): PollQuestionResult {
      return {
        question: {
          question_id: questionId,
          prompt: `Prompt ${questionId}`,
          type: 'single_choice',
          choices: choices.map(([choiceId, text]) => ({ choice_id: choiceId, choice_text: text })),
        },
        generic_choice_votes: tallies?.map(([choiceId, voteCount, percentage]) => ({ choice_id: choiceId, vote_count: voteCount, percentage })),
        ranked_choice_votes: [],
      };
    }

    const yesNo: [string, string][] = [
      ['c-yes', 'Yes'],
      ['c-no', 'No'],
    ];
    // Configured order (Zeta, Alpha, Mid) differs from both label order (Alpha, Mid, Zeta) and count order (Alpha, Mid, Zeta).
    const threeChoices: [string, string][] = [
      ['c-zeta', 'Zeta'],
      ['c-alpha', 'Alpha'],
      ['c-mid', 'Mid'],
    ];
    const threeTallies: [string, number, number][] = [
      ['c-alpha', 5, 56],
      ['c-zeta', 1, 11],
      ['c-mid', 3, 33],
    ];
    const rows = (question: VoteResultsQuestion) => question.options.map((o) => [o.choiceId, o.text, o.voteCount, o.percentage, o.isLeading]);

    it('keeps the reported Yes / No order when the tally rows arrive reversed', () => {
      const ballotOrder = buildVoteResultsQuestions(
        resultsWith(
          [
            orderedQuestion('q1', yesNo, [
              ['c-yes', 88, 87],
              ['c-no', 7, 7],
            ]),
          ],
          { num_votes_cast: 101, num_abstained: 6 }
        ),
        false
      );
      const reversed = buildVoteResultsQuestions(
        resultsWith(
          [
            orderedQuestion('q1', yesNo, [
              ['c-no', 7, 7],
              ['c-yes', 88, 87],
            ]),
          ],
          { num_votes_cast: 101, num_abstained: 6 }
        ),
        false
      );

      expect(rows(reversed[0])).toEqual([
        ['c-yes', 'Yes', 88, 87, true],
        ['c-no', 'No', 7, 7, false],
      ]);
      expect(reversed).toEqual(ballotOrder);
    });

    it('orders options by ballot position, not by count or label, for every tally permutation', () => {
      const permutations: [string, number, number][][] = [
        [threeTallies[0], threeTallies[1], threeTallies[2]],
        [threeTallies[0], threeTallies[2], threeTallies[1]],
        [threeTallies[1], threeTallies[0], threeTallies[2]],
        [threeTallies[1], threeTallies[2], threeTallies[0]],
        [threeTallies[2], threeTallies[0], threeTallies[1]],
        [threeTallies[2], threeTallies[1], threeTallies[0]],
      ];

      for (const tallies of permutations) {
        const [question] = buildVoteResultsQuestions(resultsWith([orderedQuestion('q1', threeChoices, tallies)], { num_votes_cast: 9 }), false);
        expect(rows(question)).toEqual([
          ['c-zeta', 'Zeta', 1, 11, false],
          ['c-alpha', 'Alpha', 5, 56, true],
          ['c-mid', 'Mid', 3, 33, false],
        ]);
        expect(question.totalVotes).toBe(9);
      }
    });

    it('keeps a row in place when its count changes between refreshes', () => {
      const [before] = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q1', yesNo, [
            ['c-no', 7, 7],
            ['c-yes', 88, 87],
          ]),
        ]),
        false
      );
      const [after] = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q1', yesNo, [
            ['c-no', 60, 55],
            ['c-yes', 49, 45],
          ]),
        ]),
        false
      );

      expect(before.options.map((o) => o.choiceId)).toEqual(['c-yes', 'c-no']);
      expect(rows(after)).toEqual([
        ['c-yes', 'Yes', 49, 45, false],
        ['c-no', 'No', 60, 55, true],
      ]);
    });

    it('orders each question by its own configured choices and keeps API question order', () => {
      const questions = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q-b', threeChoices, [...threeTallies].reverse()),
          orderedQuestion('q-a', [...yesNo].reverse(), [
            ['c-yes', 2, 67],
            ['c-no', 1, 33],
          ]),
        ]),
        false
      );

      expect(questions.map((q) => q.questionId)).toEqual(['q-b', 'q-a']);
      expect(questions[0].options.map((o) => o.choiceId)).toEqual(['c-zeta', 'c-alpha', 'c-mid']);
      expect(questions[1].options.map((o) => o.choiceId)).toEqual(['c-no', 'c-yes']);
    });

    it('keeps winner, tie and zero-state flags attached to the right options after reordering', () => {
      const [winner] = buildVoteResultsQuestions(resultsWith([orderedQuestion('q1', threeChoices, threeTallies)]), true);
      expect(winner.options.map((o) => [o.choiceId, o.isWinner, o.isTied, o.isLeading])).toEqual([
        ['c-zeta', false, false, false],
        ['c-alpha', true, false, true],
        ['c-mid', false, false, false],
      ]);

      const [tied] = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q1', threeChoices, [
            ['c-mid', 4, 40],
            ['c-alpha', 2, 20],
            ['c-zeta', 4, 40],
          ]),
        ]),
        true
      );
      expect(tied.options.map((o) => [o.choiceId, o.isWinner, o.isTied])).toEqual([
        ['c-zeta', false, true],
        ['c-alpha', false, false],
        ['c-mid', false, true],
      ]);

      const [zero] = buildVoteResultsQuestions(
        resultsWith(
          [
            orderedQuestion('q1', yesNo, [
              ['c-no', 0, 0],
              ['c-yes', 0, 0],
            ]),
          ],
          { num_votes_cast: 0 }
        ),
        true
      );
      expect(zero.options.map((o) => o.choiceId)).toEqual(['c-yes', 'c-no']);
      expect(zero.options.every((o) => !o.isWinner && !o.isTied && !o.isLeading)).toBe(true);
    });

    it('lists unknown choice ids after configured ones, in their payload order, with the id as the label', () => {
      const [question] = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q1', yesNo, [
            ['c-other-2', 1, 10],
            ['c-no', 2, 20],
            ['c-other-1', 3, 30],
            ['c-yes', 4, 40],
          ]),
        ]),
        false
      );

      expect(question.options.map((o) => [o.choiceId, o.text, o.voteCount])).toEqual([
        ['c-yes', 'Yes', 4],
        ['c-no', 'No', 2],
        ['c-other-2', 'c-other-2', 1],
        ['c-other-1', 'c-other-1', 3],
      ]);
    });

    it('keeps payload order when the question has no configured choices', () => {
      const [question] = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion(
            'q1',
            [],
            [
              ['c-b', 1, 50],
              ['c-a', 1, 50],
            ]
          ),
        ]),
        false
      );
      expect(question.options.map((o) => [o.choiceId, o.text])).toEqual([
        ['c-b', 'c-b'],
        ['c-a', 'c-a'],
      ]);
    });

    it('projects only the supplied tally rows: omitted and empty stay empty, partial rows gain no zeros, explicit zeros stay', () => {
      expect(buildVoteResultsQuestions(resultsWith([orderedQuestion('q1', threeChoices, undefined)]), false)[0].options).toEqual([]);
      expect(buildVoteResultsQuestions(resultsWith([orderedQuestion('q1', threeChoices, [])]), false)[0].options).toEqual([]);

      const [partial] = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q1', threeChoices, [
            ['c-mid', 2, 100],
            ['c-zeta', 0, 0],
          ]),
        ]),
        false
      );
      expect(partial.options.map((o) => [o.choiceId, o.voteCount])).toEqual([
        ['c-zeta', 0],
        ['c-mid', 2],
      ]);
    });

    it('does not mutate the results payload', () => {
      const deepFreeze = <T>(value: T): T => {
        if (value && typeof value === 'object') {
          Object.values(value).forEach(deepFreeze);
          Object.freeze(value);
        }
        return value;
      };
      const payload = resultsWith([orderedQuestion('q1', threeChoices, threeTallies)]);
      const snapshot = structuredClone(payload);
      deepFreeze(payload);

      const first = buildVoteResultsQuestions(payload, false);
      const second = buildVoteResultsQuestions(payload, false);

      expect(payload).toEqual(snapshot);
      expect(payload.poll_results[0].generic_choice_votes?.map((cv) => cv.choice_id)).toEqual(['c-alpha', 'c-zeta', 'c-mid']);
      expect(second).toEqual(first);
    });

    it('names tied generic choices in configured order in the results summary', () => {
      const questions = buildVoteResultsQuestions(
        resultsWith([
          orderedQuestion('q1', yesNo, [
            ['c-no', 5, 50],
            ['c-yes', 5, 50],
          ]),
        ]),
        false
      );
      expect(buildVoteResultsSummary(questions, [], true, false)[0].text).toBe('Tied: Yes and No (50% each)');
    });
  });
});

describe('buildRankedQuestionViews', () => {
  function rankedQuestion(overrides: Partial<PollQuestionResult> = {}): PollQuestionResult {
    return {
      question: {
        question_id: 'q1',
        prompt: 'Rank the candidates',
        type: 'single_choice',
        choices: [
          { choice_id: 'c1', choice_text: 'Candidate One' },
          { choice_id: 'c2', choice_text: 'Candidate Two' },
        ],
      },
      generic_choice_votes: [],
      ranked_choice_votes: [
        {
          choice_id: 'c1',
          rank_counts: [
            { rank: 1, count: 3 },
            { rank: 2, count: 1 },
          ],
          condorcet_matrix: [],
        },
        { choice_id: 'c2', rank_counts: [], condorcet_matrix: [] },
      ],
      ...overrides,
    };
  }

  it('returns no questions when results are missing or empty', () => {
    expect(buildRankedQuestionViews(null, PollType.CONDORCET_IRV)).toEqual([]);
    expect(buildRankedQuestionViews(resultsWith([]), PollType.CONDORCET_IRV)).toEqual([]);
  });

  it('derives rank-count percentages against each choice total', () => {
    const [view] = buildRankedQuestionViews(resultsWith([rankedQuestion()]), PollType.CONDORCET_IRV);
    expect(view.questionId).toBe('q1');
    expect(view.prompt).toBe('Rank the candidates');
    expect(view.ranks).toEqual([1, 2]);
    expect(view.choiceDistributions).toEqual([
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
    ]);
  });

  it('lists every option in ballot order with a count for each rank (#6305)', () => {
    const [view] = buildRankedQuestionViews(
      resultsWith([
        rankedQuestion({
          question: {
            question_id: 'q1',
            prompt: 'Rank the candidates',
            type: 'single_choice',
            choices: ['c1', 'c2', 'c3'].map((id) => ({ choice_id: id, choice_text: `Candidate ${id}` })),
          },
          // Payload order is unstable, ranks can be missing, and an option nobody ranked can be absent.
          ranked_choice_votes: [
            { choice_id: 'c3', rank_counts: [{ rank: 3, count: 2 }] },
            { choice_id: 'c1', rank_counts: [{ rank: 1, count: 2 }] },
          ],
        }),
      ]),
      PollType.INSTANT_RUNOFF_VOTE
    );
    expect(view.choiceDistributions.map((row) => row.choiceId)).toEqual(['c1', 'c2', 'c3']);
    expect(view.choiceDistributions.map((row) => row.rankCounts.map((rc) => rc.count))).toEqual([
      [2, 0, 0],
      [0, 0, 0],
      [0, 0, 2],
    ]);
    expect(view.choiceDistributions[2].rankCounts[2]).toEqual({ rank: 3, count: 2, percentage: 100 });
    expect(view.choiceDistributions[1].totalRanked).toBe(0);
  });

  it('keeps ranks reported beyond the number of options', () => {
    const [view] = buildRankedQuestionViews(
      resultsWith([rankedQuestion({ ranked_choice_votes: [{ choice_id: 'c1', rank_counts: [{ rank: 3, count: 1 }] }] })]),
      PollType.INSTANT_RUNOFF_VOTE
    );
    expect(view.ranks).toEqual([1, 2, 3]);
    expect(view.choiceDistributions[0].rankCounts.map((rc) => rc.rank)).toEqual([1, 2, 3]);
    expect(view.choiceDistributions[0].rankCounts[2]).toEqual({ rank: 3, count: 1, percentage: 100 });
  });

  it('adds only the reported out-of-range rank, never the gap up to it, so the view stays bounded (#6305)', () => {
    const [view] = buildRankedQuestionViews(
      resultsWith([
        rankedQuestion({
          ranked_choice_votes: [
            { choice_id: 'c1', rank_counts: [{ rank: 1, count: 1 }] },
            { choice_id: 'c2', rank_counts: [{ rank: 1_000_000_000, count: 1 }] },
          ],
        }),
      ]),
      PollType.INSTANT_RUNOFF_VOTE
    );
    expect(view.ranks).toEqual([1, 2, 1_000_000_000]);
    expect(view.choiceDistributions.map((row) => row.rankCounts.map((rc) => [rc.rank, rc.count]))).toEqual([
      [
        [1, 1],
        [2, 0],
        [1_000_000_000, 0],
      ],
      [
        [1, 0],
        [2, 0],
        [1_000_000_000, 1],
      ],
    ]);
  });

  it('keeps the question choice text when winner info lists only the winner (lfx-self-serve-ops#2005)', () => {
    const [view] = buildRankedQuestionViews(
      resultsWith([
        rankedQuestion({
          ranked_choice_winner_info: { poll_choices: [{ choice_id: 'c1', choice_text: 'Winner-info One' }], condorcet_irv_used_for_eliminations: false },
        }),
      ]),
      PollType.CONDORCET_IRV
    );
    expect(view.choiceDistributions.map((d) => d.choiceText)).toEqual(['Candidate One', 'Candidate Two']);
    expect(view.standings.map((row) => row.choiceText)).toEqual(['Candidate One', 'Candidate Two']);
  });

  it('falls back to winner-info text, then the choice id, for ids the question does not list', () => {
    const [view] = buildRankedQuestionViews(
      resultsWith([
        rankedQuestion({
          ranked_choice_votes: ['c1', 'c3', 'c4'].map((choiceId) => ({ choice_id: choiceId, rank_counts: [] })),
          ranked_choice_winner_info: { poll_choices: [{ choice_id: 'c3', choice_text: 'Late Candidate' }] },
        }),
      ]),
      PollType.INSTANT_RUNOFF_VOTE
    );
    expect(view.choiceDistributions.map((d) => d.choiceText)).toEqual(['Candidate One', 'Candidate Two', 'Late Candidate', 'c4']);
    expect(view.outcome?.winnerTexts).toEqual(['Late Candidate']);
  });

  describe.each([PollType.INSTANT_RUNOFF_VOTE, PollType.MEEK_STV, PollType.CONDORCET_IRV])('%s without rankings', (pollType) => {
    it.each(['empty', 'absent'])('keeps configured choices and zero counts when ranked rows are %s (#6305)', (rows) => {
      const question = rankedQuestion({ ranked_choice_votes: [] });
      if (rows === 'absent') delete question.ranked_choice_votes;
      const [view] = buildRankedQuestionViews(resultsWith([question]), pollType);

      expect(view.ranks).toEqual([1, 2]);
      expect(view.choiceDistributions).toEqual(
        question.question.choices!.map((choice) => ({
          choiceId: choice.choice_id,
          choiceText: choice.choice_text,
          totalRanked: 0,
          rankCounts: [
            { rank: 1, count: 0, percentage: 0 },
            { rank: 2, count: 0, percentage: 0 },
          ],
        }))
      );
      expect(view.outcome).toBeNull();
      expect(view.standings).toEqual([]);
      expect(view.irvRounds).toBeNull();
    });

    it('keeps the empty question state when there are no configured choices or ranked rows', () => {
      const question = rankedQuestion({ ranked_choice_votes: [] });
      question.question.choices = [];
      const [view] = buildRankedQuestionViews(resultsWith([question]), pollType);

      expect(view.ranks).toEqual([]);
      expect(view.choiceDistributions).toEqual([]);
      expect(view.outcome).toBeNull();
      expect(view.standings).toEqual([]);
      expect(view.irvRounds).toBeNull();
    });
  });

  it('builds no outcome for a poll type that is not ranked', () => {
    const [view] = buildRankedQuestionViews(resultsWith([rankedQuestion()]), PollType.GENERIC);
    expect(view.outcome).toBeNull();
    expect(view.standings).toEqual([]);
    expect(view.irvRounds).toBeNull();
  });

  describe('outcome and standings (lfx-self-serve-ops#2005)', () => {
    const choices = (ids: string[]) => ids.map((id) => ({ choice_id: id, choice_text: `Candidate ${id.toUpperCase()}` }));
    const winners = (ids: string[]) => ids.map((id) => ({ choice_id: id, choice_text: `Candidate ${id.toUpperCase()}` }));

    /** Full two-sided matrix: each `[winner, loser]` pair wins 5-2, every other pair ties 3-3. */
    function matrixVotes(ids: string[], beats: [string, string][]): RankedChoiceVoteResult[] {
      const score = (a: string, b: string): number => {
        if (beats.some(([w, l]) => w === a && l === b)) return 5;
        if (beats.some(([w, l]) => w === b && l === a)) return 2;
        return 3;
      };
      return ids.map((id) => ({
        choice_id: id,
        rank_counts: [{ rank: 1, count: 1 }],
        condorcet_matrix: ids
          .filter((other) => other !== id)
          .map((other) => ({
            choice_id: id,
            other_choice_id: other,
            choice_id_wins: score(id, other),
            other_choice_id_wins: score(other, id),
            result: `${score(id, other)}(${score(other, id)})`,
          })),
      }));
    }

    /** Every choice beats every choice after it. */
    const strictOrder = (order: string[]): [string, string][] =>
      order.flatMap((winner, i) => order.slice(i + 1).map((loser): [string, string] => [winner, loser]));

    function question(ids: string[], overrides: Partial<PollQuestionResult>): PollQuestionResult {
      return {
        question: { question_id: 'q1', prompt: 'Elect the committee', type: 'single_choice', choices: choices(ids) },
        ranked_choice_votes: ids.map((id) => ({ choice_id: id, rank_counts: [] })),
        ...overrides,
      };
    }

    const irvRounds = [
      { round_number: 1, votes: [], total_votes: 10, exhausted_votes: 0, threshold: 6, eliminated_choice_id: 'd', message: '' },
      { round_number: 2, votes: [], total_votes: 10, exhausted_votes: 0, threshold: 6, eliminated_choice_id: 'b', message: '' },
      {
        round_number: 3,
        votes: [
          { choice_id: 'a', vote_count: 6 },
          { choice_id: 'c', vote_count: 4 },
        ],
        total_votes: 10,
        exhausted_votes: 0,
        threshold: 6,
        message: '',
      },
    ];

    it('names the Condorcet winner and ranks every choice by head-to-head wins', () => {
      const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
      const [view] = buildRankedQuestionViews(
        resultsWith([
          question(ids, {
            ranked_choice_votes: matrixVotes(ids, strictOrder(['d', 'a', 'b', 'c', 'e', 'f', 'g'])),
            ranked_choice_winner_info: { poll_choices: winners(['d']), condorcet_irv_used_for_eliminations: false },
          }),
        ]),
        PollType.CONDORCET_IRV
      );

      expect(view.outcome).toEqual({ kind: 'condorcet', result: 'winner', winnerTexts: ['Candidate D'], roundCount: 0, condorcetFallback: false });
      expect(view.standings.map((row) => [row.choiceText, row.rank, row.label, row.headToHeadWins, row.headToHeadTotal])).toEqual([
        ['Candidate D', 1, 'winner', 6, 6],
        ['Candidate A', 2, null, 5, 6],
        ['Candidate B', 3, null, 4, 6],
        ['Candidate C', 4, null, 3, 6],
        ['Candidate E', 5, null, 2, 6],
        ['Candidate F', 6, null, 1, 6],
        ['Candidate G', 7, null, 0, 6],
      ]);
      expect(view.irvRounds).toBeNull();
    });

    it('shares a rank for equal head-to-head wins, in ballot order, and marks tied winners', () => {
      const ids = ['a', 'b', 'c'];
      const [view] = buildRankedQuestionViews(
        resultsWith([
          question(ids, {
            ranked_choice_votes: matrixVotes(ids, [
              ['a', 'c'],
              ['b', 'c'],
            ]).reverse(),
            ranked_choice_winner_info: { poll_choices: winners(['b', 'a']) },
          }),
        ]),
        PollType.CONDORCET_IRV
      );

      expect(view.outcome).toMatchObject({ kind: 'condorcet', result: 'tie', winnerTexts: ['Candidate B', 'Candidate A'] });
      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label])).toEqual([
        ['a', 1, 'tied'],
        ['b', 1, 'tied'],
        ['c', 3, null],
      ]);
    });

    it('credits only the row side of a single-direction matrix', () => {
      const ids = ['a', 'b', 'c'];
      const [view] = buildRankedQuestionViews(
        resultsWith([
          question(ids, {
            ranked_choice_votes: [
              {
                choice_id: 'a',
                rank_counts: [],
                condorcet_matrix: [
                  { choice_id: 'a', other_choice_id: 'b', choice_id_wins: 4, other_choice_id_wins: 1, result: '4(1)' },
                  { choice_id: 'a', other_choice_id: 'c', choice_id_wins: 1, other_choice_id_wins: 4, result: '1(4)' },
                ],
              },
              { choice_id: 'b', rank_counts: [] },
              { choice_id: 'c', rank_counts: [] },
            ],
            ranked_choice_winner_info: { poll_choices: winners(['c']) },
          }),
        ]),
        PollType.CONDORCET_IRV
      );

      expect(view.outcome?.winnerTexts).toEqual(['Candidate C']);
      expect(view.standings.map((row) => [row.choiceId, row.headToHeadWins, row.headToHeadTotal])).toEqual([
        ['a', 1, 2],
        ['b', 0, 2],
        ['c', 0, 2],
      ]);
    });

    it('orders a Condorcet-IRV fallback by instant-runoff rounds with head-to-head counts', () => {
      const ids = ['a', 'b', 'c', 'd'];
      const [view] = buildRankedQuestionViews(
        resultsWith([
          question(ids, {
            ranked_choice_votes: matrixVotes(ids, [
              ['a', 'b'],
              ['b', 'c'],
              ['c', 'a'],
              ['a', 'd'],
              ['b', 'd'],
              ['c', 'd'],
            ]),
            ranked_choice_winner_info: { poll_choices: winners(['a']), condorcet_irv_used_for_eliminations: true },
            irv_round_summary: irvRounds,
          }),
        ]),
        PollType.CONDORCET_IRV
      );

      expect(view.outcome).toEqual({ kind: 'irv', result: 'winner', winnerTexts: ['Candidate A'], roundCount: 3, condorcetFallback: true });
      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label, row.round, row.headToHeadWins, row.headToHeadTotal])).toEqual([
        ['a', 1, 'winner', null, 2, 3],
        ['c', 2, 'survivor', null, 2, 3],
        ['b', 3, 'eliminated', 2, 2, 3],
        ['d', 4, 'eliminated', 1, 0, 3],
      ]);
      // #6152: the fallback's round-by-round count, rows in standings order
      expect(view.irvRounds?.rows.map((row) => row.choiceId)).toEqual(['a', 'c', 'b', 'd']);
      expect(view.irvRounds?.steps.map((step) => [step.kind, step.choiceTexts])).toEqual([
        ['eliminated', ['Candidate D']],
        ['eliminated', ['Candidate B']],
        ['winner', ['Candidate A']],
      ]);
    });

    it('orders an Instant Runoff winner, survivors and eliminations without head-to-head counts', () => {
      const ids = ['a', 'b', 'c', 'd'];
      const [view] = buildRankedQuestionViews(
        resultsWith([question(ids, { ranked_choice_winner_info: { poll_choices: winners(['a']) }, irv_round_summary: irvRounds })]),
        PollType.INSTANT_RUNOFF_VOTE
      );

      expect(view.outcome).toEqual({ kind: 'irv', result: 'winner', winnerTexts: ['Candidate A'], roundCount: 3, condorcetFallback: false });
      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label, row.round, row.headToHeadWins])).toEqual([
        ['a', 1, 'winner', null, null],
        ['c', 2, 'survivor', null, null],
        ['b', 3, 'eliminated', 2, null],
        ['d', 4, 'eliminated', 1, null],
      ]);
      // #6152: the round-by-round count, rows in standings order, with the final round's winner marked
      expect(view.irvRounds?.rounds.map((column) => [column.roundNumber, column.isFinal])).toEqual([
        [1, false],
        [2, false],
        [3, true],
      ]);
      expect(view.irvRounds?.rows.map((row) => [row.choiceId, row.cells[2].status])).toEqual([
        ['a', 'winner'],
        ['c', 'continuing'],
        ['b', 'out'],
        ['d', 'out'],
      ]);
    });

    it('ranks tied Instant Runoff winners first and continues ranks after them', () => {
      const ids = ['a', 'b', 'c', 'd'];
      const [view] = buildRankedQuestionViews(
        resultsWith([question(ids, { ranked_choice_winner_info: { poll_choices: winners(['c', 'a']) }, irv_round_summary: irvRounds })]),
        PollType.INSTANT_RUNOFF_VOTE
      );

      expect(view.outcome).toMatchObject({ result: 'tie', winnerTexts: ['Candidate C', 'Candidate A'] });
      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label])).toEqual([
        ['a', 1, 'tied'],
        ['c', 1, 'tied'],
        ['b', 3, 'eliminated'],
        ['d', 4, 'eliminated'],
      ]);
    });

    it('reports no winner without blank names', () => {
      const ids = ['a', 'b'];
      const [view] = buildRankedQuestionViews(resultsWith([question(ids, { ranked_choice_winner_info: { poll_choices: [] } })]), PollType.INSTANT_RUNOFF_VOTE);

      expect(view.outcome).toEqual({ kind: 'irv', result: 'none', winnerTexts: [], roundCount: 0, condorcetFallback: false });
      expect(view.standings.map((row) => [row.choiceText, row.rank, row.label])).toEqual([
        ['Candidate A', 1, null],
        ['Candidate B', 1, null],
      ]);
    });

    it('puts winners at rank 1 and shares the next rank when there are no rounds', () => {
      const ids = ['a', 'b', 'c'];
      const [view] = buildRankedQuestionViews(
        resultsWith([question(ids, { ranked_choice_winner_info: { poll_choices: winners(['b']) } })]),
        PollType.INSTANT_RUNOFF_VOTE
      );

      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label])).toEqual([
        ['b', 1, 'winner'],
        ['a', 2, null],
        ['c', 2, null],
      ]);
    });

    it('ranks Meek STV seats by the round each was elected, then the rest in ballot order', () => {
      const ids = ['a', 'b', 'c', 'd'];
      const round = (roundNumber: number, elected: string[]) => ({
        round_number: roundNumber,
        votes: [],
        total_votes: 12,
        exhausted_votes: 0,
        threshold: 4,
        message: '',
        elected_choices: elected.map((id) => ({ choice_id: id, vote_count: 5, surplus_votes: 1 })),
      });
      const [view] = buildRankedQuestionViews(
        resultsWith([
          question(ids, {
            ranked_choice_winner_info: { poll_choices: winners(['a', 'c']) },
            meek_stv_round_summary: [round(3, ['a']), round(2, []), round(1, ['c'])],
          }),
        ]),
        PollType.MEEK_STV
      );

      expect(view.outcome).toEqual({
        kind: 'meek_stv',
        result: 'winner',
        winnerTexts: ['Candidate A', 'Candidate C'],
        roundCount: 3,
        condorcetFallback: false,
      });
      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label, row.round])).toEqual([
        ['c', 1, 'elected', 1],
        ['a', 2, 'elected', 3],
        ['b', 3, 'not_elected', null],
        ['d', 3, 'not_elected', null],
      ]);
      expect(view.irvRounds).toBeNull();
      expect(view.meekStvRounds?.rows.map((row) => row.choiceId)).toEqual(['c', 'a', 'b', 'd']);
      expect(view.meekStvRounds?.rounds.map((column) => column.roundNumber)).toEqual([1, 2, 3]);
      expect(view.meekStvRounds?.steps.map((step) => step.elected.map((choice) => choice.choiceText))).toEqual([['Candidate C'], [], ['Candidate A']]);
    });

    it('lists a Meek STV seat missing from the rounds last among the elected, without a round', () => {
      const ids = ['a', 'b', 'c'];
      const [view] = buildRankedQuestionViews(
        resultsWith([
          question(ids, {
            ranked_choice_winner_info: { poll_choices: winners(['b', 'c']) },
            meek_stv_round_summary: [
              {
                round_number: 1,
                votes: [
                  { choice_id: 'a', vote_count: 2 },
                  { choice_id: 'b', vote_count: 3 },
                  { choice_id: 'c', vote_count: 4 },
                ],
                total_votes: 9,
                exhausted_votes: 0,
                threshold: 3,
                message: '',
                elected_choices: [{ choice_id: 'c', vote_count: 4, surplus_votes: 0 }],
              },
            ],
          }),
        ]),
        PollType.MEEK_STV
      );

      expect(view.standings.map((row) => [row.choiceId, row.rank, row.label, row.round])).toEqual([
        ['c', 1, 'elected', 1],
        ['b', 2, 'elected', null],
        ['a', 3, 'not_elected', null],
      ]);
      expect(view.meekStvRounds?.rows.map((row) => [row.choiceId, row.cells[0].status])).toEqual([
        ['c', 'elected'],
        ['b', 'elected'],
        ['a', 'continuing'],
      ]);
      expect(view.meekStvRounds?.steps[0]).toMatchObject({
        elected: [{ choiceText: 'Candidate C', votes: 4, surplus: 1 }],
        electedWithoutQuota: ['Candidate B'],
      });
    });

    it('reports no Meek STV seats as no winner', () => {
      const [view] = buildRankedQuestionViews(resultsWith([question(['a', 'b'], { ranked_choice_winner_info: { poll_choices: [] } })]), PollType.MEEK_STV);
      expect(view.outcome).toMatchObject({ kind: 'meek_stv', result: 'none', winnerTexts: [] });
      expect(view.meekStvRounds).toBeNull();
    });

    it('gives no Meek STV round count to other methods or to a Meek STV question without ranked votes', () => {
      const rounds = [{ round_number: 1, votes: [], total_votes: 4, exhausted_votes: 0, threshold: 2, message: '' }];
      const withRounds = question(['a', 'b'], { ranked_choice_winner_info: { poll_choices: winners(['a']) }, meek_stv_round_summary: rounds });

      expect(buildRankedQuestionViews(resultsWith([withRounds]), PollType.INSTANT_RUNOFF_VOTE)[0].meekStvRounds).toBeNull();
      expect(buildRankedQuestionViews(resultsWith([withRounds]), PollType.CONDORCET_IRV)[0].meekStvRounds).toBeNull();
      expect(buildRankedQuestionViews(resultsWith([{ ...withRounds, ranked_choice_votes: [] }]), PollType.MEEK_STV)[0]).toMatchObject({
        outcome: null,
        meekStvRounds: null,
      });
    });

    it.each([
      [PollType.MEEK_STV, 3, 3],
      [PollType.MEEK_STV, undefined, null],
      [PollType.MEEK_STV, 0, null],
      [PollType.INSTANT_RUNOFF_VOTE, 3, null],
      [PollType.CONDORCET_IRV, 3, null],
    ])('sets seatCount for %s with num_winners %j (#6669)', (pollType, numWinners, expected) => {
      const [view] = buildRankedQuestionViews(resultsWith([question(['a', 'b'], {})]), pollType, numWinners);
      expect(view.seatCount).toBe(expected);
    });
  });
});

describe('Meek STV seat display (#6669)', () => {
  it.each([
    [1, '1 seat'],
    [3, '3 seats'],
    [0, null],
    [-1, null],
    [null, null],
    [undefined, null],
  ])('formatSeatCount(%j) -> %j', (value, expected) => {
    expect(formatSeatCount(value)).toBe(expected);
  });

  it.each([
    [PollType.MEEK_STV, 3, '3 seats are being filled. Rank the options you want elected.'],
    [PollType.MEEK_STV, 1, '1 seat is being filled. Rank the options you want elected.'],
    [PollType.MEEK_STV, undefined, null],
    [PollType.MEEK_STV, 0, null],
    [PollType.INSTANT_RUNOFF_VOTE, 3, null],
    [undefined, 3, null],
  ])('buildMeekStvSeatNote(%j, %j) -> %j', (pollType, seats, expected) => {
    expect(buildMeekStvSeatNote(pollType, seats)).toBe(expected);
  });
});

describe('buildRankedOverviewOutcome (#6124)', () => {
  const standing = (choiceId: string, rank: number, label: RankedStanding['label'], overrides: Partial<RankedStanding> = {}): RankedStanding => ({
    choiceId,
    choiceText: `Option ${choiceId.toUpperCase()}`,
    rank,
    label,
    round: null,
    headToHeadWins: null,
    headToHeadTotal: null,
    ...overrides,
  });

  function view(outcome: RankedOutcome | null, standings: RankedStanding[] = []): RankedQuestionView {
    return {
      questionId: 'q1',
      prompt: 'Pick a chair',
      ranks: [],
      choiceDistributions: [],
      outcome,
      standings,
      irvRounds: null,
      meekStvRounds: null,
      seatCount: null,
    };
  }

  const irv = (overrides: Partial<RankedOutcome> = {}): RankedOutcome => ({
    kind: 'irv',
    result: 'winner',
    winnerTexts: ['Option A'],
    roundCount: 3,
    condorcetFallback: false,
    ...overrides,
  });

  it('returns null without an outcome', () => {
    expect(buildRankedOverviewOutcome(view(null))).toBeNull();
  });

  it('names an IRV winner and the round its majority came in', () => {
    const outcome = buildRankedOverviewOutcome(view(irv(), [standing('a', 1, 'winner'), standing('b', 2, 'survivor')]));
    expect(outcome).toEqual({
      questionId: 'q1',
      prompt: 'Pick a chair',
      result: 'winner',
      label: 'Winner',
      winnerTexts: ['Option A'],
      explanation: 'Won a majority of continuing ballots in round 3.',
      standings: [{ choiceId: 'b', choiceText: 'Option B', rank: 2, detail: null }],
      hiddenCount: 0,
    });
  });

  it('omits the round when the payload has no round summary', () => {
    expect(buildRankedOverviewOutcome(view(irv({ roundCount: 0 })))?.explanation).toBe('Won a majority of continuing ballots.');
  });

  it('explains a Condorcet winner and a Condorcet IRV fallback', () => {
    expect(buildRankedOverviewOutcome(view(irv({ kind: 'condorcet', roundCount: 0 })))?.explanation).toBe(
      'Preferred over every other option in head-to-head comparisons.'
    );
    expect(buildRankedOverviewOutcome(view(irv({ condorcetFallback: true })))?.explanation).toBe(
      'No option beat every other option head-to-head, so instant-runoff elimination decided the result.'
    );
  });

  it('labels Meek STV seats as elected and every other option as not elected', () => {
    const outcome = buildRankedOverviewOutcome(
      view(irv({ kind: 'meek_stv', winnerTexts: ['Option A', 'Option B'] }), [
        standing('a', 1, 'elected', { round: 1 }),
        standing('b', 2, 'elected', { round: 2 }),
        standing('c', 3, 'not_elected'),
      ])
    );
    expect(outcome).toMatchObject({
      result: 'winner',
      label: 'Elected',
      winnerTexts: ['Option A', 'Option B'],
      explanation: 'Elected using Meek STV proportional counting.',
      standings: [{ choiceId: 'c', rank: 3, detail: 'Not elected' }],
    });
  });

  it.each([
    [2, 'Elected to fill 2 seats using Meek STV proportional counting.'],
    [1, 'Elected to fill 1 seat using Meek STV proportional counting.'],
  ])('names %s Meek STV seats in the explanation (#6669)', (seatCount, explanation) => {
    const meek = { ...view(irv({ kind: 'meek_stv', winnerTexts: ['Option A'] })), seatCount };
    expect(buildRankedOverviewOutcome(meek)?.explanation).toBe(explanation);
  });

  it('keeps IRV explanations unchanged when a seat count is present (#6669)', () => {
    expect(buildRankedOverviewOutcome({ ...view(irv()), seatCount: 3 })?.explanation).toBe('Won a majority of continuing ballots in round 3.');
  });

  it('keeps a tie neutral and lists only the rows after the tied options', () => {
    const outcome = buildRankedOverviewOutcome(
      view(irv({ result: 'tie', winnerTexts: ['Option A', 'Option B'] }), [
        standing('a', 1, 'tied'),
        standing('b', 1, 'tied'),
        standing('c', 3, 'eliminated', { round: 1 }),
      ])
    );
    expect(outcome).toMatchObject({ result: 'tie', label: 'Tied', explanation: 'No single winner could be determined.' });
    expect(outcome?.standings.map((row) => row.choiceId)).toEqual(['c']);
  });

  it('reports no winner without names or an explanation', () => {
    const outcome = buildRankedOverviewOutcome(view(irv({ result: 'none', winnerTexts: [] }), [standing('a', 2, 'survivor'), standing('b', 2, 'survivor')]));
    expect(outcome).toMatchObject({ result: 'none', label: 'No winner', winnerTexts: [], explanation: null });
    expect(outcome?.standings).toHaveLength(2);
  });

  it('caps the standings at VOTE_OVERVIEW_STANDINGS_LIMIT and counts the rest', () => {
    const rows = [standing('a', 1, 'winner'), ...['b', 'c', 'd', 'e', 'f'].map((id, index) => standing(id, index + 2, 'eliminated', { round: 5 - index }))];
    const outcome = buildRankedOverviewOutcome(view(irv(), rows));
    expect(outcome?.standings.map((row) => row.choiceId)).toEqual(['b', 'c', 'd']);
    expect(outcome?.hiddenCount).toBe(2);
  });

  it('describes eliminations, head-to-head records and rows with nothing to add', () => {
    const outcome = buildRankedOverviewOutcome(
      view(irv({ condorcetFallback: true }), [
        standing('a', 1, 'winner', { headToHeadWins: 2, headToHeadTotal: 3 }),
        standing('b', 2, 'survivor', { headToHeadWins: 1, headToHeadTotal: 3 }),
        standing('c', 3, 'eliminated', { round: 2, headToHeadWins: 1, headToHeadTotal: 3 }),
        standing('d', 4, 'eliminated'),
      ])
    );
    expect(outcome?.standings.map((row) => row.detail)).toEqual(['Won 1 out of 3 possible head-to-head matchups', 'Eliminated in round 2', 'Eliminated']);
    expect(buildRankedOverviewOutcome(view(irv(), [standing('a', 1, 'winner'), standing('b', 2, 'survivor')]))?.standings[0].detail).toBeNull();
  });
});

describe('buildVoteResultsSummary (#4450)', () => {
  const option = (choiceId: string, text: string, voteCount: number, percentage: number, flags: Partial<VoteResultsOption> = {}): VoteResultsOption => ({
    choiceId,
    text,
    voteCount,
    percentage,
    isWinner: false,
    isTied: false,
    isLeading: false,
    ...flags,
  });
  const question = (questionId: string, options: VoteResultsOption[], prompt = `Prompt ${questionId}`): VoteResultsQuestion => ({
    questionId,
    question: prompt,
    options,
    totalVotes: options.reduce((sum, o) => sum + o.voteCount, 0),
  });
  const ranked = (questionId: string, counts: Record<string, number>, outcome: RankedOutcome | null = null): RankedQuestionView => ({
    questionId,
    prompt: `Prompt ${questionId}`,
    outcome,
    standings: [],
    irvRounds: null,
    meekStvRounds: null,
    seatCount: null,
    ranks: [1],
    choiceDistributions: Object.entries(counts).map(([choiceId, count]) => ({
      choiceId,
      choiceText: choiceId,
      totalRanked: count,
      rankCounts: [{ rank: 1, count, percentage: 100 }],
    })),
  });

  it('names the open leader and its share', () => {
    const q = question('q-1', [option('a', 'Yes', 87, 86.6, { isLeading: true }), option('b', 'No', 13, 13.4)]);
    expect(buildVoteResultsSummary([q], [], true, false)).toEqual([{ questionId: 'q-1', question: 'Prompt q-1', text: 'Yes leads with 87%' }]);
  });

  it('reports an open tie of two', () => {
    const q = question('q-1', [option('a', 'Yes', 5, 50, { isLeading: true }), option('b', 'No', 5, 50, { isLeading: true })]);
    expect(buildVoteResultsSummary([q], [], true, false)[0].text).toBe('Tied: Yes and No (50% each)');
  });

  it('joins an open tie of three with commas and "and"', () => {
    const q = question('q-1', [
      option('a', 'A', 3, 33, { isLeading: true }),
      option('b', 'B', 3, 33, { isLeading: true }),
      option('c', 'C', 3, 33, { isLeading: true }),
    ]);
    expect(buildVoteResultsSummary([q], [], true, false)[0].text).toBe('Tied: A, B and C (33% each)');
  });

  it('describes zero choices without asserting no ballots were recorded on an open vote', () => {
    const q = question('q-1', [option('a', 'Yes', 0, 0), option('b', 'No', 0, 0)]);
    expect(buildVoteResultsSummary([q], [], true, false)[0].text).toBe('No choices selected');
  });

  it('names the closed leader without declaring an elected winner', () => {
    const q = question('q-1', [option('a', 'Yes', 8, 80, { isWinner: true, isLeading: true }), option('b', 'No', 2, 20)]);
    expect(buildVoteResultsSummary([q], [], true, true)[0].text).toBe('Yes received the most votes with 80%');
  });

  it('uses neutral wording for a closed plurality-only leader', () => {
    const q = question('q-1', [option('a', 'Yes', 4, 40, { isWinner: true, isLeading: true }), option('b', 'No', 3, 30), option('c', 'Later', 3, 30)]);
    expect(buildVoteResultsSummary([q], [], true, true)[0].text).toBe('Yes received the most votes with 40%');
  });

  it('reports a closed tie', () => {
    const q = question('q-1', [option('a', 'Yes', 4, 50, { isTied: true, isLeading: true }), option('b', 'No', 4, 50, { isTied: true, isLeading: true })]);
    expect(buildVoteResultsSummary([q], [], true, true)[0].text).toBe('Tied: Yes and No (50% each)');
  });

  it('describes zero choices without asserting no ballots were submitted on a closed vote', () => {
    const q = question('q-1', [option('a', 'Yes', 0, 0), option('b', 'No', 0, 0)]);
    expect(buildVoteResultsSummary([q], [], true, true)[0].text).toBe('No choices selected');
  });

  it('names the ranked leader with a singular voter', () => {
    expect(buildVoteResultsSummary([], [ranked('q-1', { a: 1, b: 0 })], false, false)[0].text).toBe('Most first choices: a (1 voter)');
    expect(buildVoteResultsSummary([], [ranked('q-1', { a: 5, b: 2 })], false, true)[0].text).toBe('Most first choices: a (5 voters)');
  });

  it.each([
    [false, 1, 'voter'],
    [false, 3, 'voters'],
    [true, 1, 'voter'],
    [true, 3, 'voters'],
  ] as const)('reports a ranked tie with voter units (closed=%s, count=%i)', (isClosed, count, unit) => {
    expect(buildVoteResultsSummary([], [ranked('q-1', { a: count, b: count, c: 0 })], false, isClosed)[0].text).toBe(
      `Most first choices: a and b (${count} ${unit} each)`
    );
  });

  it('says no rankings are recorded when nobody ranked a first choice', () => {
    expect(buildVoteResultsSummary([], [ranked('q-1', { a: 0, b: 0 })], false, false)[0].text).toBe('No rankings recorded yet');
    expect(buildVoteResultsSummary([], [ranked('q-1', {})], false, false)[0].text).toBe('No rankings recorded yet');
  });

  it('does not imply more rankings can arrive after a vote closes', () => {
    expect(buildVoteResultsSummary([], [ranked('q-1', { a: 0, b: 0 })], false, true)[0].text).toBe('No rankings recorded');
    expect(buildVoteResultsSummary([], [ranked('q-1', {})], false, true)[0].text).toBe('No rankings recorded');
  });

  describe('ended ranked outcome (lfx-self-serve-ops#2005)', () => {
    const outcome = (overrides: Partial<RankedOutcome>): RankedOutcome => ({
      kind: 'condorcet',
      result: 'winner',
      winnerTexts: ['Candidate D'],
      roundCount: 0,
      condorcetFallback: false,
      ...overrides,
    });

    it('keeps the first-choice leader, leaving the final outcome to the Overview outcome card (#6124)', () => {
      expect(buildVoteResultsSummary([], [ranked('q-1', { a: 5, b: 2 }, outcome({}))], false, true)[0].text).toBe('Most first choices: a (5 voters)');
      expect(buildVoteResultsSummary([], [ranked('q-1', { a: 5, b: 2 })], false, true)[0].text).toBe('Most first choices: a (5 voters)');
    });
  });

  it('keeps question order across multiple questions', () => {
    const qs = [question('q-2', [option('a', 'Yes', 1, 100, { isLeading: true })]), question('q-1', [option('a', 'No', 1, 100, { isLeading: true })])];
    expect(buildVoteResultsSummary(qs, [], true, false).map((line) => line.questionId)).toEqual(['q-2', 'q-1']);
  });
});

describe('mergeCommentResults', () => {
  function response(voteId: string, createdAt: string): PollCommentResponse {
    return { vote_id: voteId, comment_text: `Comment ${voteId}`, vote_creation_time: createdAt, abstained: false };
  }

  const older = response('r-old', '2025-06-01T00:00:00Z');
  const newer = response('r-new', '2025-06-02T00:00:00Z');
  const commentResults: PollCommentResult[] = [
    { prompt: { prompt_id: 'p1', prompt: 'Results prompt one' }, responses: [older, newer], total_responses: 3 },
    { prompt: { prompt_id: 'p2', prompt: 'Results prompt two' }, responses: [] },
  ];

  it('uses the detail prompts, left-joining responses newest-first', () => {
    const merged = mergeCommentResults(commentResults, [
      { prompt_id: 'p1', prompt: 'Detail prompt one' },
      { prompt_id: 'p3', prompt: 'Detail prompt three' },
    ]);
    expect(merged).toEqual([
      { prompt: { prompt_id: 'p1', prompt: 'Detail prompt one' }, responses: [newer, older], total_responses: 3 },
      { prompt: { prompt_id: 'p3', prompt: 'Detail prompt three' }, responses: [], total_responses: undefined },
    ]);
  });

  it('falls back to results prompts that have responses when the detail has no prompts', () => {
    for (const detailPrompts of [undefined, []]) {
      expect(mergeCommentResults(commentResults, detailPrompts)).toEqual([
        { prompt: { prompt_id: 'p1', prompt: 'Results prompt one' }, responses: [newer, older], total_responses: 3 },
      ]);
    }
  });

  it('does not mutate the API payload', () => {
    mergeCommentResults(commentResults, undefined);
    expect(commentResults[0].responses).toEqual([older, newer]);
  });
});

describe('getRecentCommentResponses', () => {
  function response(voteId: string, createdAt: string): PollCommentResponse {
    return { vote_id: voteId, comment_text: `Comment ${voteId}\n\nSecond paragraph`, vote_creation_time: createdAt, abstained: false };
  }

  function result(promptId: string, responses: PollCommentResponse[]): PollCommentResult {
    return { prompt: { prompt_id: promptId, prompt: `Prompt ${promptId}` }, responses };
  }

  it('orders timestamped responses newest-first across prompts and decorates them for display', () => {
    const recent = getRecentCommentResponses(
      [
        result('p1', [response('a', '2025-06-04T00:00:00Z'), response('b', '2025-06-01T00:00:00Z')]),
        result('p2', [response('c', '2025-06-05T00:00:00Z'), response('d', '2025-06-02T00:00:00Z')]),
      ],
      3
    );
    expect(recent.map((r) => r.vote_id)).toEqual(['c', 'a', 'd']);
    expect(recent.map((r) => r.promptText)).toEqual(['Prompt p2', 'Prompt p1', 'Prompt p2']);
    expect(recent.map((r) => r.position)).toEqual([0, 1, 2]);
    expect(recent[0].paragraphs).toEqual(['Comment c', 'Second paragraph']);
  });

  it('keeps the input order for text-only responses', () => {
    const recent = getRecentCommentResponses(
      [result('p1', [{ comment_text: 'Apple' }, { comment_text: 'Cherry' }]), result('p2', [{ comment_text: 'Banana' }])],
      3
    );
    expect(recent.map((r) => r.comment_text)).toEqual(['Apple', 'Cherry', 'Banana']);
    expect(recent.map((r) => r.promptText)).toEqual(['Prompt p1', 'Prompt p1', 'Prompt p2']);
  });

  it('keeps prompt-aware ballot keys stable across fresh objects, prompt ordering and newer insertions', () => {
    const before = getRecentCommentResponses(
      [result('p1', [response('same-ballot', '2025-06-02T00:00:00Z')]), result('p2', [response('same-ballot', '2025-06-02T00:00:00Z')])],
      3
    );
    const after = getRecentCommentResponses(
      [
        result('p2', [response('same-ballot', '2025-06-02T00:00:00Z')]),
        result('p1', [response('new-ballot', '2025-06-03T00:00:00Z'), response('same-ballot', '2025-06-02T00:00:00Z')]),
      ],
      3
    );

    const beforeKeys = before.map((item) => item.previewKey).sort();
    const afterKeys = after
      .filter((item) => item.vote_id === 'same-ballot')
      .map((item) => item.previewKey)
      .sort();
    expect(new Set(beforeKeys).size).toBe(2);
    expect(afterKeys).toEqual(beforeKeys);
  });

  it('uses distinct prompt-local positions for text-only keys without inventing ballot metadata', () => {
    const recent = getRecentCommentResponses(
      [result('p1', [{ comment_text: 'Same text' }, { comment_text: 'Same text' }]), result('p2', [{ comment_text: 'Same text' }])],
      3
    );

    expect(recent.map((item) => item.previewKey)).toEqual(['["p1",0]', '["p1",1]', '["p2",0]']);
    expect(recent.every((item) => item.vote_id === undefined && item.vote_creation_time === undefined && item.user_name === undefined)).toBe(true);
  });

  it('respects the limit', () => {
    const responses = ['a', 'b', 'c', 'd'].map((id, i) => response(id, `2025-06-0${i + 1}T00:00:00Z`));
    expect(getRecentCommentResponses([result('p1', responses)], 2).map((r) => r.vote_id)).toEqual(['d', 'c']);
  });

  it('returns an empty list when there are no responses', () => {
    expect(getRecentCommentResponses([], 3)).toEqual([]);
    expect(getRecentCommentResponses([result('p1', [])], 3)).toEqual([]);
  });
});

describe('computeVoteRowParticipation', () => {
  /** Minimal Vote fixture — the participation summary only reads status and the two indexed counts. */
  function rowVote(overrides: Partial<Vote> = {}): Vote {
    return {
      uid: 'vote-uid',
      name: 'Board election',
      end_time: '2025-06-01T00:00:00Z',
      status: PollStatus.ACTIVE,
      project_uid: 'project-uid',
      num_response_received: 8,
      total_voting_request_invitations: 12,
      ...overrides,
    };
  }

  it('summarises an active vote as responses of invited with a rounded percent', () => {
    expect(computeVoteRowParticipation(rowVote())).toEqual({
      state: VoteRowParticipationState.PROGRESS,
      responses: 8,
      invited: 12,
      percent: 67,
      label: '8 of 12 responded · 67%',
      secondaryLabel: null,
      ariaLabel: 'Participation: 8 of 12 responded, 67%',
    });
  });

  it('applies the same math to an ended vote, whatever the raw status casing', () => {
    const participation = computeVoteRowParticipation(rowVote({ status: 'ENDED' as PollStatus }));

    expect(participation.state).toBe(VoteRowParticipationState.PROGRESS);
    expect(participation.label).toBe('8 of 12 responded · 67%');
    expect(participation.ariaLabel).toBeNull();
  });

  it('shows a draft as not open, even when the payload carries counts', () => {
    expect(computeVoteRowParticipation(rowVote({ status: PollStatus.DISABLED }))).toMatchObject({
      state: VoteRowParticipationState.NOT_OPEN,
      responses: null,
      invited: null,
      percent: null,
      label: 'Not open yet',
      ariaLabel: null,
    });
  });

  it('reports missing responses as unavailable rather than zero', () => {
    expect(computeVoteRowParticipation(rowVote({ num_response_received: undefined }))).toMatchObject({
      state: VoteRowParticipationState.UNAVAILABLE,
      responses: null,
      percent: null,
      label: 'Unavailable',
      ariaLabel: null,
    });
  });

  it('never coerces a string count from upstream', () => {
    // @ts-expect-error: malformed upstream data intentionally violates the numeric count contract.
    const participation = computeVoteRowParticipation(rowVote({ num_response_received: '8' }));

    expect(participation.state).toBe(VoteRowParticipationState.UNAVAILABLE);
    expect(participation.ariaLabel).toBeNull();
  });

  it('shows the response count alone when the invited total is missing', () => {
    expect(computeVoteRowParticipation(rowVote({ total_voting_request_invitations: undefined }))).toMatchObject({
      state: VoteRowParticipationState.COUNT_ONLY,
      responses: 8,
      invited: null,
      percent: null,
      label: '8 responded',
      secondaryLabel: 'Total unavailable',
      ariaLabel: null,
    });
  });

  it('never produces a percent for a zero-person electorate', () => {
    const participation = computeVoteRowParticipation(rowVote({ num_response_received: 0, total_voting_request_invitations: 0 }));

    expect(participation).toMatchObject({ state: VoteRowParticipationState.NO_ELECTORATE, percent: null, label: 'No one invited', ariaLabel: null });
    expect(participation.label).not.toMatch(/%/);
  });

  // GH-4078: a just-opened vote's index row can still report a zero/missing electorate.
  it.each([0, undefined])('shows a just-opened vote with a %s electorate as counting, never "No one invited"', (invited) => {
    const participation = computeVoteRowParticipation(rowVote({ num_response_received: undefined, total_voting_request_invitations: invited }), true);

    expect(participation).toMatchObject({
      state: VoteRowParticipationState.COUNTING,
      responses: null,
      invited: null,
      percent: null,
      label: 'Counting invitations…',
      ariaLabel: null,
    });
  });

  it('shows the real participation of a just-opened vote once its electorate is reported', () => {
    expect(computeVoteRowParticipation(rowVote({ num_response_received: 0, total_voting_request_invitations: 4 }), true)).toMatchObject({
      state: VoteRowParticipationState.PROGRESS,
      label: '0 of 4 responded · 0%',
    });
  });

  it('keeps a just-created draft as not open while it awaits its count', () => {
    expect(computeVoteRowParticipation(rowVote({ status: PollStatus.DISABLED, total_voting_request_invitations: 0 }), true).state).toBe(
      VoteRowParticipationState.NOT_OPEN
    );
  });

  it('treats zero responses with a known electorate as a confirmed 0%', () => {
    expect(computeVoteRowParticipation(rowVote({ num_response_received: 0 }))).toMatchObject({
      state: VoteRowParticipationState.PROGRESS,
      percent: 0,
      label: '0 of 12 responded · 0%',
    });
  });

  it('provides a progress-bar summary for an active vote with raw uppercase status', () => {
    expect(computeVoteRowParticipation(rowVote({ status: 'ACTIVE' as PollStatus })).ariaLabel).toBe('Participation: 8 of 12 responded, 67%');
  });

  it.each([PollStatus.ACTIVE, PollStatus.ENDED])('caps incomplete participation at 99%% for a %s vote', (status) => {
    expect(computeVoteRowParticipation(rowVote({ status, num_response_received: 199, total_voting_request_invitations: 200 }))).toMatchObject({
      percent: 99,
      label: '199 of 200 responded · 99%',
      ariaLabel: status === PollStatus.ACTIVE ? 'Participation: 199 of 200 responded, 99%' : null,
    });
  });

  it('shows 100% when every invited voter has responded', () => {
    expect(computeVoteRowParticipation(rowVote({ num_response_received: 200, total_voting_request_invitations: 200 }))).toMatchObject({
      percent: 100,
      label: '200 of 200 responded · 100%',
      ariaLabel: 'Participation: 200 of 200 responded, 100%',
    });
  });

  it('clamps the percent to 100 under index lag but keeps the raw counts in the label', () => {
    expect(computeVoteRowParticipation(rowVote({ num_response_received: 13 }))).toMatchObject({ percent: 100, label: '13 of 12 responded · 100%' });
  });

  it('never words participation as quorum, approval, or an outcome', () => {
    const rows = [
      rowVote(),
      rowVote({ status: PollStatus.DISABLED }),
      rowVote({ num_response_received: undefined }),
      rowVote({ total_voting_request_invitations: undefined }),
      rowVote({ total_voting_request_invitations: 0 }),
    ];

    for (const participation of rows.map((vote) => computeVoteRowParticipation(vote))) {
      const text = [participation.label, participation.secondaryLabel, participation.ariaLabel].join(' ');
      expect(text).not.toMatch(/quorum|approv|pass|win/i);
    }
  });
});

describe('compareVotesByRecency', () => {
  /** Minimal Vote fixture — the comparator only reads uid, status, and creation_time. */
  function recencyVote(overrides: Partial<Vote> = {}): Vote {
    return {
      uid: 'vote-uid',
      name: 'Board election',
      end_time: '2025-06-01T00:00:00Z',
      status: PollStatus.ENDED,
      project_uid: 'project-uid',
      creation_time: '2025-05-01T00:00:00Z',
      ...overrides,
    };
  }

  const uids = (votes: Vote[]): string[] => votes.map((v) => v.uid);

  it('sorts active votes before ended and disabled votes', () => {
    const sorted = [
      recencyVote({ uid: 'ended', status: PollStatus.ENDED, creation_time: '2025-05-10T00:00:00Z' }),
      recencyVote({ uid: 'active', status: PollStatus.ACTIVE, creation_time: '2025-05-01T00:00:00Z' }),
      recencyVote({ uid: 'disabled', status: PollStatus.DISABLED, creation_time: '2025-05-20T00:00:00Z' }),
    ].sort(compareVotesByRecency);

    // 'active' leads despite being the oldest; 'disabled' precedes 'ended' on creation_time desc.
    expect(uids(sorted)).toEqual(['active', 'disabled', 'ended']);
  });

  it('orders newest-created first within a tier', () => {
    const sorted = [
      recencyVote({ uid: 'older', creation_time: '2025-05-01T00:00:00Z' }),
      recencyVote({ uid: 'newest', creation_time: '2025-06-10T00:00:00Z' }),
      recencyVote({ uid: 'middle', creation_time: '2025-05-15T00:00:00Z' }),
    ].sort(compareVotesByRecency);

    expect(uids(sorted)).toEqual(['newest', 'middle', 'older']);
  });

  it('keeps ended and disabled votes in one tier, interleaved by creation_time desc', () => {
    const sorted = [
      recencyVote({ uid: 'disabled-new', status: PollStatus.DISABLED, creation_time: '2025-05-20T00:00:00Z' }),
      recencyVote({ uid: 'ended-old', status: PollStatus.ENDED, creation_time: '2025-05-01T00:00:00Z' }),
      recencyVote({ uid: 'ended-new', status: PollStatus.ENDED, creation_time: '2025-05-25T00:00:00Z' }),
    ].sort(compareVotesByRecency);

    expect(uids(sorted)).toEqual(['ended-new', 'disabled-new', 'ended-old']);
  });

  it('sorts a vote with a missing creation_time last within its tier', () => {
    const sorted = [recencyVote({ uid: 'no-timestamp', creation_time: undefined }), recencyVote({ uid: 'old', creation_time: '2020-01-01T00:00:00Z' })].sort(
      compareVotesByRecency
    );

    expect(uids(sorted)).toEqual(['old', 'no-timestamp']);
  });

  it('treats an unparseable creation_time like a missing one instead of producing NaN', () => {
    const sorted = [recencyVote({ uid: 'garbage', creation_time: 'not-a-date' }), recencyVote({ uid: 'old', creation_time: '2020-01-01T00:00:00Z' })].sort(
      compareVotesByRecency
    );

    expect(uids(sorted)).toEqual(['old', 'garbage']);
  });

  it('tiers a non-canonical-case ACTIVE vote into the active group — Vote.status casing is not runtime-guaranteed (poll.utils.ts)', () => {
    const sorted = [
      recencyVote({ uid: 'ended-new', status: PollStatus.ENDED, creation_time: '2025-06-01T00:00:00Z' }),
      recencyVote({ uid: 'loud-active', status: 'ACTIVE' as PollStatus, creation_time: '2025-05-01T00:00:00Z' }),
    ].sort(compareVotesByRecency);

    // 'loud-active' leads despite being older and non-canonically cased.
    expect(uids(sorted)).toEqual(['loud-active', 'ended-new']);
  });

  it('breaks creation_time ties on uid ascending so pagination is deterministic', () => {
    const sorted = [
      recencyVote({ uid: 'bbb', creation_time: '2025-05-01T00:00:00Z' }),
      recencyVote({ uid: 'aaa', creation_time: '2025-05-01T00:00:00Z' }),
      recencyVote({ uid: 'ccc' }), // default creation_time matches the other two
    ].sort(compareVotesByRecency);

    expect(uids(sorted)).toEqual(['aaa', 'bbb', 'ccc']);
  });
});

describe('isVoteSort', () => {
  it.each(Object.values(VoteSort))('accepts %s', (value) => {
    expect(isVoteSort(value)).toBe(true);
  });

  it.each([undefined, null, '', 'bogus', 'CLOSING_SOONEST', ['closing_soonest'], 1])('rejects %j', (value) => {
    expect(isVoteSort(value)).toBe(false);
  });
});

describe('compareVotesBySort', () => {
  /** Minimal Vote fixture — the comparator reads uid, status, end_time and creation_time. */
  function sortVote(uid: string, overrides: Partial<Vote> = {}): Vote {
    return {
      uid,
      name: 'Board election',
      end_time: '2025-06-01T00:00:00Z',
      status: PollStatus.ACTIVE,
      project_uid: 'project-uid',
      creation_time: '2025-05-01T00:00:00Z',
      ...overrides,
    };
  }

  const order = (votes: Vote[], sort: VoteSort): string[] =>
    [...votes].sort((a, b) => compareVotesBySort(a, b, sort, Date.parse('2025-06-15T00:00:00Z'))).map((vote) => vote.uid);

  // Deliberately shuffled; every closing-sort bucket appears.
  const mixed = [
    sortVote('ended-old', { status: PollStatus.ENDED, end_time: '2025-03-01T00:00:00Z', creation_time: '2025-02-01T00:00:00Z' }),
    sortVote('draft-new', { status: PollStatus.DISABLED, end_time: '2025-01-01T00:00:00Z', creation_time: '2025-05-20T00:00:00Z' }),
    sortVote('active-late', { end_time: '2025-07-01T00:00:00Z', creation_time: '2025-04-01T00:00:00Z' }),
    sortVote('ended-recent', { status: PollStatus.ENDED, end_time: '2025-05-01T00:00:00Z', creation_time: '2025-03-01T00:00:00Z' }),
    sortVote('active-overdue', { status: 'ACTIVE' as PollStatus, end_time: '2025-04-15T00:00:00Z', creation_time: '2025-03-15T00:00:00Z' }),
    sortVote('active-undated', { end_time: '', creation_time: '2025-05-10T00:00:00Z' }),
    sortVote('active-soon', { end_time: '2025-06-01T00:00:00Z', creation_time: '2025-01-01T00:00:00Z' }),
    sortVote('unknown-status', { status: 'archived' as PollStatus, end_time: '2025-08-01T00:00:00Z', creation_time: '2025-05-15T00:00:00Z' }),
    sortVote('ended-invalid-date', { status: PollStatus.ENDED, end_time: 'not-a-date', creation_time: '2025-05-05T00:00:00Z' }),
  ];

  it('Closing soonest: active ascending (overdue first), then ended most recent first, then drafts/undated newest created', () => {
    expect(order(mixed, VoteSort.CLOSING_SOONEST)).toEqual([
      'active-overdue',
      'active-soon',
      'active-late',
      'ended-recent',
      'ended-old',
      'draft-new',
      'unknown-status',
      'active-undated',
      'ended-invalid-date',
    ]);
  });

  it('Closing latest: active and ended together, latest deadline first, then drafts/undated newest created', () => {
    expect(order(mixed, VoteSort.CLOSING_LATEST)).toEqual([
      'active-late',
      'active-soon',
      'ended-recent',
      'active-overdue',
      'ended-old',
      'draft-new',
      'unknown-status',
      'active-undated',
      'ended-invalid-date',
    ]);
  });

  it('never orders a draft by its hidden deadline', () => {
    const votes = [
      sortVote('draft-soon-deadline', { status: PollStatus.DISABLED, end_time: '2020-01-01T00:00:00Z', creation_time: '2025-01-01T00:00:00Z' }),
      sortVote('active', { end_time: '2030-01-01T00:00:00Z' }),
    ];

    expect(order(votes, VoteSort.CLOSING_SOONEST)).toEqual(['active', 'draft-soon-deadline']);
    expect(order(votes, VoteSort.CLOSING_LATEST)).toEqual(['active', 'draft-soon-deadline']);
  });

  it('ignores early_end_time and orders closed votes by the end_time the Due column shows', () => {
    const votes = [
      sortVote('closed-early', { status: PollStatus.ENDED, end_time: '2025-05-01T00:00:00Z', early_end_time: '2025-06-01T00:00:00Z' }),
      sortVote('closed-later', { status: PollStatus.ENDED, end_time: '2025-05-10T00:00:00Z' }),
    ];

    expect(order(votes, VoteSort.CLOSING_SOONEST)).toEqual(['closed-later', 'closed-early']);
  });

  describe('Recently closed (#6939)', () => {
    const now = Date.parse('2025-06-15T00:00:00Z');
    const recent = (votes: Vote[], nowMs = now): string[] =>
      [...votes].sort((a, b) => compareVotesBySort(a, b, VoteSort.RECENTLY_CLOSED, nowMs)).map((vote) => vote.uid);

    // Deliberately shuffled; every recently-closed bucket appears.
    const closures = [
      sortVote('draft', { status: PollStatus.DISABLED, end_time: '2025-01-01T00:00:00Z', creation_time: '2025-05-20T00:00:00Z' }),
      sortVote('active-late', { end_time: '2025-08-01T00:00:00Z' }),
      sortVote('on-schedule-old', { status: PollStatus.ENDED, end_time: '2025-03-01T00:00:00Z' }),
      sortVote('admin-closed', { status: PollStatus.ENDED, end_time: '2025-09-01T00:00:00Z', creation_time: '2025-04-01T00:00:00Z' }),
      sortVote('closed-early', { status: 'ENDED' as PollStatus, end_time: '2025-07-01T00:00:00Z', early_end_time: '2025-06-10T00:00:00Z' }),
      sortVote('active-stale-stamp', { end_time: '2025-06-20T00:00:00Z', early_end_time: '2025-06-14T00:00:00Z' }),
      sortVote('on-schedule-recent', { status: PollStatus.ENDED, end_time: '2025-06-01T00:00:00Z' }),
      sortVote('invalid-stamp', {
        status: PollStatus.ENDED,
        end_time: '2025-06-12T00:00:00Z',
        early_end_time: 'garbage',
        creation_time: '2025-02-01T00:00:00Z',
      }),
      sortVote('active-undated', { end_time: '', creation_time: '2025-05-10T00:00:00Z' }),
      sortVote('unknown-status', { status: 'archived' as PollStatus, creation_time: '2025-05-15T00:00:00Z' }),
      sortVote('ended-undated', { status: PollStatus.ENDED, end_time: 'not-a-date', creation_time: '2025-01-01T00:00:00Z' }),
    ];

    it.each(Object.values(VoteSort))('batch %s matches the comparator without mutating input', (sort) => {
      const input = [
        ...closures,
        sortVote('missing-created', { status: PollStatus.ENDED, creation_time: undefined }),
        sortVote('same-time-a'),
        sortVote('same-time-B'),
      ];
      const original = [...input];
      expect(sortVotesBySort(input, sort, now)).toEqual([...input].sort((a, b) => compareVotesBySort(a, b, sort, now)));
      expect(input).toEqual(original);
    });

    it('prepares closure timestamps once per row per pass and does not read active/draft closure stamps', () => {
      const stamp = '2025-06-10T01:02:03Z';
      const ended = sortVote('ended', { status: PollStatus.ENDED, early_end_time: stamp });
      const staleStamp = vi.fn(() => stamp);
      const active = sortVote('active');
      const draft = sortVote('draft', { status: PollStatus.DISABLED });
      Object.defineProperty(active, 'early_end_time', { get: staleStamp });
      Object.defineProperty(draft, 'early_end_time', { get: staleStamp });
      const parse = vi.spyOn(Date, 'parse');
      try {
        sortVotesBySort([active, ended, draft, ...closures], VoteSort.RECENTLY_CLOSED, now);
        expect(parse.mock.calls.filter(([value]) => value === stamp)).toHaveLength(1);
        expect(staleStamp).not.toHaveBeenCalled();
        // A later pass must prepare fresh keys, not retain row identities in a global cache.
        ended.early_end_time = '2025-01-01T00:00:00Z';
        expect(sortVotesBySort([ended, closures[4]], VoteSort.RECENTLY_CLOSED, now).map((vote) => vote.uid)).toEqual(['closed-early', 'ended']);
      } finally {
        parse.mockRestore();
      }
    });

    it('orders trusted closures newest first, then untrusted ended, then active soonest, then drafts/undated newest created', () => {
      expect(recent(closures)).toEqual([
        // Trusted: early_end_time beats a later deadline that closed after it; on-schedule closures by end_time.
        'closed-early',
        'on-schedule-recent',
        'on-schedule-old',
        // Untrusted ended (future end_time, unparseable early_end_time, no dates): newest created first.
        'admin-closed',
        'invalid-stamp',
        'ended-undated',
        // Active with a deadline, soonest first; a stale early_end_time is ignored.
        'active-stale-stamp',
        'active-late',
        // Drafts, unrecognized statuses and undated active votes: newest created first.
        'draft',
        'unknown-status',
        'active-undated',
      ]);
    });

    it.each(['2025-06-14', '2025-06-14T12:00:00'])('does not infer a closure instant from %s', (ambiguous) => {
      const known = sortVote('known', { status: PollStatus.ENDED, end_time: '2025-06-01T00:00:00Z' });
      const ambiguousEnd = sortVote('ambiguous-end', { status: PollStatus.ENDED, end_time: ambiguous });
      const ambiguousEarly = sortVote('ambiguous-early', { status: PollStatus.ENDED, early_end_time: ambiguous, end_time: '2025-06-12T00:00:00Z' });
      expect(recent([ambiguousEnd, known])).toEqual(['known', 'ambiguous-end']);
      expect(recent([ambiguousEarly, known])).toEqual(['known', 'ambiguous-early']);
      // Existing deadline sorts intentionally keep their previous permissive parsing.
      expect(order([known, ambiguousEnd], VoteSort.CLOSING_LATEST)).toEqual(['ambiguous-end', 'known']);
    });

    it.each([
      '2025-02-30T12:00:00Z',
      '2025-02-29T12:00:00Z',
      '2025-04-31T12:00:00+01:00',
      '2025-06-01T24:00:00Z',
      '2025-06-01T12:60:00Z',
      '2025-06-01T12:00:60Z',
      '2025-06-01T12:00:00+24:00',
    ])('treats impossible closure timestamp %s as unknown in either field', (invalid) => {
      const known = sortVote('known', { status: PollStatus.ENDED, end_time: '2025-01-01T00:00:00Z' });
      const invalidEnd = sortVote('invalid-end', { status: PollStatus.ENDED, end_time: invalid });
      const invalidEarly = sortVote('invalid-early', { status: PollStatus.ENDED, early_end_time: invalid, end_time: '2025-06-12T00:00:00Z' });
      expect(recent([invalidEnd, known])).toEqual(['known', 'invalid-end']);
      // A present, invalid early close must not fall back to the valid deadline.
      expect(recent([invalidEarly, known])).toEqual(['known', 'invalid-early']);
    });

    it.each(['2024-02-29T12:00:00.123Z', '2024-02-29t12:00:00z', '2024-03-01T00:30:00+01:00', '2024-02-29T23:30:00-01:00'])(
      'accepts valid leap-day and offset-boundary closure %s in either field',
      (valid) => {
        const older = sortVote('older', { status: PollStatus.ENDED, end_time: '2024-02-28T00:00:00Z' });
        const end = sortVote('end', { status: PollStatus.ENDED, end_time: valid });
        const early = sortVote('early', { status: PollStatus.ENDED, early_end_time: valid });
        expect(recent([older, end])).toEqual(['end', 'older']);
        expect(recent([older, early])).toEqual(['early', 'older']);
      }
    );

    it('accepts explicit timezone offsets as closure instants', () => {
      expect(
        recent([
          sortVote('utc', { status: PollStatus.ENDED, end_time: '2025-06-14T11:00:00Z' }),
          sortVote('offset', { status: PollStatus.ENDED, end_time: '2025-06-14T13:00:00+01:00' }),
        ])
      ).toEqual(['offset', 'utc']);
    });

    it('trusts an end_time exactly at nowMs and not one a millisecond later', () => {
      const votes = [
        sortVote('closed-at-now', { status: PollStatus.ENDED, end_time: '2025-06-15T00:00:00Z', creation_time: '2025-01-01T00:00:00Z' }),
        sortVote('older-trusted', { status: PollStatus.ENDED, end_time: '2025-06-01T00:00:00Z', creation_time: '2025-05-01T00:00:00Z' }),
      ];

      expect(recent(votes, now)).toEqual(['closed-at-now', 'older-trusted']);
      expect(recent(votes, now - 1)).toEqual(['older-trusted', 'closed-at-now']);
    });
  });

  const created = [
    sortVote('middle', { creation_time: '2025-05-15T00:00:00Z' }),
    sortVote('missing', { creation_time: undefined }),
    sortVote('newest', { creation_time: '2025-06-10T00:00:00Z' }),
    sortVote('invalid', { creation_time: 'garbage' }),
    sortVote('oldest', { creation_time: '2025-05-01T00:00:00Z' }),
  ];

  it.each([
    [VoteSort.CREATED_NEWEST, ['newest', 'middle', 'oldest', 'invalid', 'missing']],
    [VoteSort.CREATED_OLDEST, ['oldest', 'middle', 'newest', 'invalid', 'missing']],
  ])('%s orders by creation_time with missing or invalid values last', (sort, expected) => {
    expect(order(created, sort)).toEqual(expected);
  });

  describe('Lowest turnout (#6781)', () => {
    const counted = (uid: string, responses: number, invited: number, overrides: Partial<Vote> = {}): Vote =>
      sortVote(uid, { num_response_received: responses, total_voting_request_invitations: invited, ...overrides });

    it('orders open votes with known counts by exact response rate, lowest first', () => {
      const votes = [
        counted('half', 5, 10),
        counted('third', 1, 3),
        // 33 of 100 is below 1 of 3 even though both display as 33%.
        counted('thirty-three-percent', 33, 100),
        counted('all', 4, 4),
        counted('none', 0, 7),
      ];

      expect(order(votes, VoteSort.LOWEST_TURNOUT)).toEqual(['none', 'thirty-three-percent', 'third', 'half', 'all']);
    });

    it('breaks equal rates by closing soonest', () => {
      const votes = [counted('later', 1, 2, { end_time: '2025-07-01T00:00:00Z' }), counted('sooner', 2, 4, { end_time: '2025-06-20T00:00:00Z' })];

      expect(order(votes, VoteSort.LOWEST_TURNOUT)).toEqual(['sooner', 'later']);
    });

    it('puts unknown counts, empty electorates, closed votes and drafts after, in Closing soonest order', () => {
      const votes = [
        counted('draft', 0, 9, { status: PollStatus.DISABLED, creation_time: '2025-05-20T00:00:00Z' }),
        counted('ended-low', 0, 9, { status: PollStatus.ENDED, end_time: '2025-05-01T00:00:00Z' }),
        sortVote('unknown-late', { end_time: '2025-08-01T00:00:00Z' }),
        counted('no-electorate', 0, 0, { end_time: '2025-06-10T00:00:00Z' }),
        counted('known-high', 9, 10, { end_time: '2025-09-01T00:00:00Z' }),
        sortVote('unknown-invited', { num_response_received: 1, end_time: '2025-06-05T00:00:00Z' }),
        counted('known-low', 1, 10, { end_time: '2025-09-02T00:00:00Z' }),
      ];

      expect(order(votes, VoteSort.LOWEST_TURNOUT)).toEqual([
        'known-low',
        'known-high',
        'unknown-invited',
        'no-electorate',
        'unknown-late',
        'ended-low',
        'draft',
      ]);
    });

    it('matches the batch sort', () => {
      const votes = [counted('c', 0, 3, { status: PollStatus.ENDED }), sortVote('a'), counted('b', 1, 2)];
      const now = Date.parse('2025-06-15T00:00:00Z');

      expect(sortVotesBySort(votes, VoteSort.LOWEST_TURNOUT, now).map((vote) => vote.uid)).toEqual(['b', 'a', 'c']);
    });
  });

  it.each(Object.values(VoteSort))('%s breaks remaining ties on uid by codepoint', (sort) => {
    const votes = [sortVote('bbb'), sortVote('aaa'), sortVote('Bzz')];

    expect(order(votes, sort)).toEqual(['Bzz', 'aaa', 'bbb']);
  });

  it('returns zero for the same vote', () => {
    const vote = sortVote('same');

    expect(compareVotesBySort(vote, { ...vote }, VoteSort.CLOSING_SOONEST, Date.parse('2025-06-15T00:00:00Z'))).toBe(0);
  });
});

describe('votePermalinkPath', () => {
  it('builds the flat, lens-independent permalink path', () => {
    expect(votePermalinkPath('abc')).toBe('/votes/abc');
  });

  it('encodes reserved characters so the uid stays one path segment', () => {
    expect(votePermalinkPath('a/b?c#d')).toBe('/votes/a%2Fb%3Fc%23d');
  });
});

describe('voter results helpers', () => {
  const vote = (overrides: Partial<Vote> = {}): Vote => ({
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: '2026-10-10T12:00:00Z',
    ...overrides,
  });
  const response = (overrides: Partial<MyVoteResponse> = {}): MyVoteResponse => ({
    uid: 'synthetic-response',
    vote_uid: 'synthetic-vote',
    vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE,
    ...overrides,
  });
  const responded = response({ vote_status: IndexedVoteResponseStatus.RESPONDED });

  describe('resolveVoterResultsState', () => {
    it.each<[string, Vote | null, MyVoteResponse | null, boolean, boolean, VoteResponseStatus | undefined, VoterResultsState]>([
      ['no vote loaded yet', null, null, false, false, undefined, 'not_voted'],
      ['removed voter, even on a closed vote', vote({ status: PollStatus.ENDED }), response({ voter_removed: true }), false, false, undefined, 'access_denied'],
      ['settled empty response (never invited)', vote({ status: PollStatus.ENDED }), null, false, false, undefined, 'not_participant'],
      ['empty response still loading', vote(), null, true, false, undefined, 'not_voted'],
      ['empty response after a failed lookup', vote(), null, false, true, undefined, 'not_voted'],
      ['closed vote for a participant', vote({ status: PollStatus.ENDED }), responded, false, false, undefined, 'closed'],
      ['closed vote for an invitee who never voted', vote({ status: PollStatus.ENDED }), response(), false, false, undefined, 'closed'],
      ['mixed-case Ended status for a participant', vote({ status: 'Ended' as PollStatus }), responded, false, false, undefined, 'closed'],
      ['upper-case ENDED status for a participant', vote({ status: 'ENDED' as PollStatus }), responded, false, false, undefined, 'closed'],
      ['active vote with a recorded ballot', vote(), responded, false, false, undefined, 'submitted'],
      ['active vote, list row says responded', vote(), response(), false, false, VoteResponseStatus.RESPONDED, 'submitted'],
      ['active vote, vote row says responded', vote({ response_status: VoteResponseStatus.RESPONDED }), response(), false, false, undefined, 'submitted'],
      [
        'active vote, list row status wins over the vote row',
        vote({ response_status: VoteResponseStatus.RESPONDED }),
        response(),
        false,
        false,
        VoteResponseStatus.AWAITING_RESPONSE,
        'not_voted',
      ],
      ['active vote awaiting a ballot', vote(), response(), false, false, undefined, 'not_voted'],
    ])('%s', (_label, v, my, loading, error, listStatus, expected) => {
      expect(resolveVoterResultsState(v, my, loading, error, listStatus)).toBe(expected);
    });
  });

  describe('canVoterFetchVoteResults', () => {
    const ended = vote({ status: PollStatus.ENDED });

    it.each<[string, Vote | null, MyVoteResponse | null, boolean, boolean, boolean]>([
      ['ended vote with a settled matching response', ended, responded, false, false, true],
      ['ended vote for an invitee who never voted', ended, response(), false, false, true],
      ['mixed-case Ended status', vote({ status: 'Ended' as PollStatus }), responded, false, false, true],
      ['upper-case ENDED status', vote({ status: 'ENDED' as PollStatus }), responded, false, false, true],
      ['active vote', vote(), responded, false, false, false],
      ['vote not loaded', null, responded, false, false, false],
      ['removed voter', ended, response({ voter_removed: true }), false, false, false],
      ['no response row', ended, null, false, false, false],
      ['response still loading', ended, responded, true, false, false],
      ['response lookup failed', ended, responded, false, true, false],
      ['stale vote from another uid', vote({ uid: 'other-vote', status: PollStatus.ENDED }), responded, false, false, false],
      ['stale response from another uid', ended, response({ vote_uid: 'other-vote', vote_status: IndexedVoteResponseStatus.RESPONDED }), false, false, false],
    ])('%s', (_label, v, my, loading, error, expected) => {
      expect(canVoterFetchVoteResults('synthetic-vote', v, my, loading, error)).toBe(expected);
    });
  });

  describe('getVoteVisibilityRules', () => {
    it.each<['voter' | 'creator', boolean]>([
      ['creator', true],
      ['creator', false],
      ['voter', true],
      ['voter', false],
    ])('describes the %s view (closed: %s) of a pseudo-anonymous vote without exposing ballots', (audience, isClosed) => {
      const rules = getVoteVisibilityRules(audience, true, isClosed);
      expect(rules.length).toBeGreaterThan(0);
      expect(rules).toContain('No one sees how another voter voted on this page.');
    });

    it.each<['voter' | 'creator', boolean]>([
      ['creator', true],
      ['creator', false],
      ['voter', true],
      ['voter', false],
    ])('never promises individual ballots with missing privacy metadata for %s (closed: %s)', (audience, isClosed) => {
      const rules = getVoteVisibilityRules(audience, undefined, isClosed);
      expect(rules).toContain('No one sees how another voter voted on this page.');
      expect(rules.at(-1)).toBe('No one sees how another voter voted on this page.');
      expect(rules.join(' ')).not.toContain('Voters tab');
      expect(rules.join(' ')).not.toContain('can see each voter');
    });

    it.each<['voter' | 'creator', boolean]>([
      ['creator', true],
      ['creator', false],
      ['voter', true],
      ['voter', false],
    ])('treats null privacy as unavailable for %s (closed: %s)', (audience, isClosed) => {
      const rules = getVoteVisibilityRules(audience, null, isClosed);
      expect(rules).toContain('No one sees how another voter voted on this page.');
      expect(rules.at(-1)).toBe('No one sees how another voter voted on this page.');
      expect(rules.join(' ')).not.toContain('Named ballot');
      expect(rules.join(' ')).not.toContain('Voters tab');
    });

    it('says who can read ballots on a named vote (#3914)', () => {
      expect(getVoteVisibilityRules('creator', false, false)).toContain(
        "You can see each voter's ballot on the Voters tab. Voters can't see each other's ballots."
      );
      expect(getVoteVisibilityRules('voter', false, true)).toContain("Vote managers can see each voter's ballot. Other voters can't see yours.");
      expect(getVoteVisibilityRules('voter', false, true)).not.toContain('No one sees how another voter voted on this page.');
    });

    it('describes draft ballots as available only once voting opens', () => {
      const rules = getVoteVisibilityRules('creator', false, false, false);
      expect(rules).toContain("Once voting opens, you can see each voter's ballot on the Voters tab. Voters can't see each other's ballots.");
      expect(rules).not.toContain("You can see each voter's ballot on the Voters tab. Voters can't see each other's ballots.");
      expect(getVoteVisibilityRules('creator', true, false, false)).toContain('No one sees how another voter voted on this page.');
    });

    it.each([true, undefined, null])('tells managers of an open vote with privacy %s that totals and comments wait for close (#3916)', (pseudoAnonymous) => {
      const rules = getVoteVisibilityRules('creator', pseudoAnonymous, false);
      expect(rules[0]).toBe('As a manager, you can follow who has responded. Totals and comments appear when the vote closes.');
      expect(rules.join(' ')).not.toContain('live totals');
    });

    it('keeps the closed pseudo-anonymous manager copy on final totals (#3916)', () => {
      expect(getVoteVisibilityRules('creator', true, true)[0]).toBe('As a manager, you can see the final totals and comments.');
    });

    it.each(['creator', 'voter'] as const)('holds the visibility promise for %s until closed results are released', (audience) => {
      const rules = getVoteVisibilityRules(audience, true, true, true, true);

      expect(rules).toEqual([
        'Voting has closed. Totals and comments will appear once they are finalized.',
        'No one sees how another voter voted on this page.',
      ]);
      expect(getVoteVisibilityRules(audience, true, true, true, false)[0]).toContain('see the final totals and comments.');
    });

    it('tells managers they see live totals while voters wait for close', () => {
      expect(getVoteVisibilityRules('creator', false, false)).toEqual([
        'As a manager, you can follow live totals and comments until the vote closes.',
        'Voters see only their own response until the vote closes.',
        "You can see each voter's ballot on the Voters tab. Voters can't see each other's ballots.",
      ]);
    });

    it('tells voters totals are hidden until close and shared with invited voters after', () => {
      expect(getVoteVisibilityRules('voter', false, false)[0]).toBe('You see only your own response. Totals and comments stay hidden until the vote closes.');
      expect(getVoteVisibilityRules('voter', false, true)[0]).toBe(
        'Invited voters see the final totals and comments. Only vote managers see who wrote each comment.'
      );
      expect(getVoteVisibilityRules('creator', false, true)[1]).toBe('Invited voters now see the final totals and comments, without commenter names.');
    });

    it.each([true, undefined, null])('never promises comment attribution to managers for closed privacy %s', (pseudoAnonymous) => {
      const rules = getVoteVisibilityRules('voter', pseudoAnonymous, true, true, false);

      expect(rules[0]).toBe('Invited voters see the final totals and comments. Comments are shown without names, including for vote managers.');
      expect(rules.join(' ')).not.toContain('Only vote managers see who wrote each comment.');
    });

    it('leaves ballot privacy to the page header', () => {
      for (const audience of ['voter', 'creator'] as const) {
        for (const isClosed of [true, false]) {
          for (const pseudoAnonymous of [true, false, undefined, null]) {
            const text = getVoteVisibilityRules(audience, pseudoAnonymous, isClosed).join(' ');
            expect(text).not.toContain('Named ballot');
            expect(text).not.toContain('Pseudo-anonymous ballot');
            expect(text).not.toContain('unavailable');
          }
        }
      }
    });
  });
});

describe('isRankedPollType', () => {
  it.each([
    ['generic', PollType.GENERIC, false],
    ['majority', PollType.MAJORITY, false],
    ['undefined', undefined, false],
    ['null', null, false],
    ['meek_stv', PollType.MEEK_STV, true],
    ['instant_runoff_vote', PollType.INSTANT_RUNOFF_VOTE, true],
    ['condorcet_irv', PollType.CONDORCET_IRV, true],
    ['an unrecognized string', 'something_new', false],
  ] as const)('%s -> %s', (_label, input, expected) => {
    expect(isRankedPollType(input)).toBe(expected);
  });
});

describe('voter list helpers (#3914)', () => {
  const yes = { choice_id: 'c-yes', choice_text: 'Yes' };
  const no = { choice_id: 'c-no', choice_text: 'No' };
  const maybe = { choice_id: 'c-maybe', choice_text: 'Maybe' };
  const alice = { choice_id: 'c-alice', choice_text: 'Alice' };
  const bob = { choice_id: 'c-bob', choice_text: 'Bob' };
  const cara = { choice_id: 'c-cara', choice_text: 'Cara' };
  const dev = { choice_id: 'c-dev', choice_text: 'Dev' };

  const singleVote: Vote = {
    uid: 'vote-1',
    name: 'Approve the budget',
    end_time: '2026-11-01T00:00:00Z',
    status: PollStatus.ENDED,
    project_uid: 'project-1',
    poll_type: PollType.GENERIC,
    poll_questions: [{ question_id: 'q-1', prompt: 'Approve?', type: 'single_choice', choices: [yes, no, maybe] }],
  };
  const multipleVote: Vote = {
    ...singleVote,
    poll_questions: [{ question_id: 'q-1', prompt: 'Pick topics', type: 'multiple_choice', choices: [yes, no, maybe, alice] }],
  };
  const rankedVote: Vote = {
    ...singleVote,
    poll_type: PollType.MEEK_STV,
    poll_questions: [{ question_id: 'q-1', prompt: 'Rank the candidates', type: 'single_choice', choices: [alice, bob, cara, dev] }],
  };
  const multiQuestionVote: Vote = {
    ...singleVote,
    poll_questions: [
      { question_id: 'q-1', prompt: 'Approve?', type: 'single_choice', choices: [yes, no] },
      { question_id: 'q-2', prompt: 'Who chairs?', type: 'single_choice', choices: [alice, bob] },
    ],
  };

  function voter(overrides: Partial<VoteVoter> = {}): VoteVoter {
    return { uid: 'b-1', user_name: 'Avery Example', status: VoteVoterStatus.VOTED, poll_answers: [], ...overrides };
  }

  function answer(questionId: string, userChoice: UserChoice[], rankedChoice: UserChoice[] = []): PollAnswer {
    return { question_id: questionId, prompt: '', type: 'single_choice', user_choice: userChoice, ranked_user_choice: rankedChoice };
  }

  describe('getVoteVoterStatus', () => {
    it('keeps a recognized status', () => {
      expect(getVoteVoterStatus({ status: VoteVoterStatus.ABSTAINED })).toBe(VoteVoterStatus.ABSTAINED);
    });

    it('reads an unrecognized status as not voted', () => {
      expect(getVoteVoterStatus({ status: 'pending' as VoteVoterStatus })).toBe(VoteVoterStatus.NOT_VOTED);
    });
  });

  describe('buildVoteVoterChoiceSummaries', () => {
    it('shows a single-choice ballot as one chip without a question prefix', () => {
      const summaries = buildVoteVoterChoiceSummaries(singleVote, voter({ poll_answers: [answer('q-1', [yes])] }));
      expect(summaries).toEqual([{ questionId: 'q-1', ranked: false, chips: ['Yes'], overflow: 0 }]);
    });

    it('keeps two chips of a multiple-choice ballot and counts the rest', () => {
      const summaries = buildVoteVoterChoiceSummaries(multipleVote, voter({ poll_answers: [answer('q-1', [yes, no, maybe, alice])] }));
      expect(summaries[0]).toMatchObject({ chips: ['Yes', 'No'], overflow: 2 });
    });

    it('formats a ranked ballot by preference order', () => {
      const ranked = [
        { ...cara, choice_rank: 2 },
        { ...bob, choice_rank: 1 },
        { ...alice, choice_rank: 3 },
      ];
      const summaries = buildVoteVoterChoiceSummaries(rankedVote, voter({ poll_answers: [answer('q-1', [], ranked)] }));
      expect(summaries[0]).toEqual({ questionId: 'q-1', ranked: true, chips: ['1 Bob', '2 Cara'], overflow: 1 });
    });

    it('prefixes each question of a multi-question ballot', () => {
      const summaries = buildVoteVoterChoiceSummaries(multiQuestionVote, voter({ poll_answers: [answer('q-1', [no]), answer('q-2', [bob])] }));
      expect(summaries.map((summary) => [summary.questionLabel, summary.chips])).toEqual([
        ['Q1', ['No']],
        ['Q2', ['Bob']],
      ]);
    });

    it('uses the current choice text from the vote and falls back to the ballot', () => {
      const summaries = buildVoteVoterChoiceSummaries(
        singleVote,
        voter({
          poll_answers: [
            answer('q-1', [
              { choice_id: 'c-yes', choice_text: 'Old yes' },
              { choice_id: 'c-gone', choice_text: 'Removed' },
            ]),
          ],
        })
      );
      expect(summaries[0].chips).toEqual(['Yes', 'Removed']);
    });

    it('returns nothing for abstained and not-voted voters', () => {
      expect(buildVoteVoterChoiceSummaries(singleVote, voter({ status: VoteVoterStatus.ABSTAINED }))).toEqual([]);
      expect(buildVoteVoterChoiceSummaries(singleVote, voter({ status: VoteVoterStatus.NOT_VOTED }))).toEqual([]);
    });
  });

  describe('buildVoteVoterChoiceFilterOptions', () => {
    it('lists one option per choice, keyed by question and choice', () => {
      expect(buildVoteVoterChoiceFilterOptions(singleVote)).toEqual([
        { label: 'Yes', value: 'q-1:c-yes' },
        { label: 'No', value: 'q-1:c-no' },
        { label: 'Maybe', value: 'q-1:c-maybe' },
      ]);
    });

    it('prefixes labels with the question number when there are several questions', () => {
      expect(buildVoteVoterChoiceFilterOptions(multiQuestionVote).map((option) => option.label)).toEqual(['Q1: Yes', 'Q1: No', 'Q2: Alice', 'Q2: Bob']);
    });

    it('labels ranked options as first choices', () => {
      expect(buildVoteVoterChoiceFilterOptions(rankedVote)[0]).toEqual({ label: 'First choice: Alice', value: 'q-1:c-alice' });
    });
  });

  describe('matchesVoteVoterChoice', () => {
    it('matches any selected choice of a generic question', () => {
      const multi = voter({ poll_answers: [answer('q-1', [yes, maybe])] });
      expect(matchesVoteVoterChoice(multi, 'q-1:c-maybe', multipleVote)).toBe(true);
      expect(matchesVoteVoterChoice(multi, 'q-1:c-no', multipleVote)).toBe(false);
    });

    it('matches only the rank-1 choice of a ranked question', () => {
      const ranked = voter({
        poll_answers: [
          answer(
            'q-1',
            [],
            [
              { ...bob, choice_rank: 1 },
              { ...alice, choice_rank: 2 },
            ]
          ),
        ],
      });
      expect(matchesVoteVoterChoice(ranked, 'q-1:c-bob', rankedVote)).toBe(true);
      expect(matchesVoteVoterChoice(ranked, 'q-1:c-alice', rankedVote)).toBe(false);
    });

    it('matches no one for a choice that no longer exists or a malformed key', () => {
      const yesVoter = voter({ poll_answers: [answer('q-1', [yes])] });
      expect(matchesVoteVoterChoice(yesVoter, 'q-1:c-gone', singleVote)).toBe(false);
      expect(matchesVoteVoterChoice(yesVoter, 'q-9:c-yes', singleVote)).toBe(false);
      expect(matchesVoteVoterChoice(yesVoter, 'no-separator', singleVote)).toBe(false);
    });

    it('never matches an abstained or not-voted voter', () => {
      expect(matchesVoteVoterChoice(voter({ status: VoteVoterStatus.ABSTAINED, poll_answers: [answer('q-1', [yes])] }), 'q-1:c-yes', singleVote)).toBe(false);
    });
  });

  describe('buildVoteVoterRowView', () => {
    it('maps identity, role and the current ballot time', () => {
      const row = buildVoteVoterRowView(
        singleVote,
        voter({
          user_org_name: 'Acme Motors',
          user_voting_status: 'Voting Rep',
          user_role: 'Chair',
          submitted_at: '2026-10-20T10:00:00Z',
          poll_answers: [answer('q-1', [yes])],
        })
      );
      expect(row).toMatchObject({
        uid: 'b-1',
        displayName: 'Avery Example',
        organization: 'Acme Motors',
        role: 'Voting Rep',
        committeeRole: 'Chair',
        status: VoteVoterStatus.VOTED,
        statusLabel: 'Voted',
        submittedAt: '2026-10-20T10:00:00Z',
        hasBallot: true,
      });
    });

    it('labels a non-voter by vote state and gives them no ballot', () => {
      const notVoted = voter({ status: VoteVoterStatus.NOT_VOTED });
      expect(buildVoteVoterRowView(singleVote, notVoted)).toMatchObject({ statusLabel: 'Did not vote', hasBallot: false });
      expect(buildVoteVoterRowView({ ...singleVote, status: PollStatus.ACTIVE }, notVoted).statusLabel).toBe('Not voted yet');
    });

    it('falls back to the username, then the email, for the name', () => {
      expect(buildVoteVoterRowView(singleVote, voter({ user_name: '', username: 'avery' })).displayName).toBe('avery');
      expect(buildVoteVoterRowView(singleVote, voter({ user_name: '', user_email: 'avery@acme-motors.example' })).displayName).toBe(
        'avery@acme-motors.example'
      );
    });
  });

  describe('sortVoteVotersForDisplay', () => {
    const rows = (vote: Vote) =>
      [
        voter({ uid: 'v-dana', user_name: 'Dana', status: VoteVoterStatus.NOT_VOTED }),
        voter({ uid: 'v-cole', user_name: 'Cole', poll_answers: [answer('q-1', [no])] }),
        voter({ uid: 'v-bea', user_name: 'Bea', status: VoteVoterStatus.ABSTAINED }),
        voter({ uid: 'v-abe', user_name: 'Abe', poll_answers: [answer('q-1', [yes])] }),
        voter({ uid: 'v-ari', user_name: 'Ari', status: VoteVoterStatus.NOT_VOTED }),
        voter({ uid: 'v-al', user_name: 'Al', poll_answers: [answer('q-1', [no])] }),
      ].map((row) => buildVoteVoterRowView(vote, row));

    it('lists non-voters first while the vote is open, then by name', () => {
      const vote = { ...singleVote, status: PollStatus.ACTIVE };
      expect(sortVoteVotersForDisplay(rows(vote), vote).map((row) => row.uid)).toEqual(['v-ari', 'v-dana', 'v-abe', 'v-al', 'v-bea', 'v-cole']);
    });

    it('orders by choice, then abstained, then non-voters after close', () => {
      expect(sortVoteVotersForDisplay(rows(singleVote), singleVote).map((row) => row.uid)).toEqual(['v-abe', 'v-al', 'v-cole', 'v-bea', 'v-ari', 'v-dana']);
    });

    it('orders a closed ranked vote by first choice', () => {
      const ranked = [
        voter({ uid: 'v-b', user_name: 'B', poll_answers: [answer('q-1', [], [{ ...bob, choice_rank: 1 }])] }),
        voter({
          uid: 'v-a',
          user_name: 'A',
          poll_answers: [
            answer(
              'q-1',
              [],
              [
                { ...alice, choice_rank: 1 },
                { ...bob, choice_rank: 2 },
              ]
            ),
          ],
        }),
      ].map((row) => buildVoteVoterRowView(rankedVote, row));
      expect(sortVoteVotersForDisplay(ranked, rankedVote).map((row) => row.uid)).toEqual(['v-a', 'v-b']);
    });

    it('does not mutate its input', () => {
      const input = rows(singleVote);
      const before = input.map((row) => row.uid);
      sortVoteVotersForDisplay(input, singleVote);
      expect(input.map((row) => row.uid)).toEqual(before);
    });
  });

  describe('countVoteVotersByStatus', () => {
    it('counts each status and the total', () => {
      const counts = countVoteVotersByStatus([
        { status: VoteVoterStatus.VOTED },
        { status: VoteVoterStatus.VOTED },
        { status: VoteVoterStatus.ABSTAINED },
        { status: VoteVoterStatus.NOT_VOTED },
      ]);
      expect(counts).toEqual({ all: 4, voted: 2, abstained: 1, not_voted: 1 });
    });

    it('returns zeros for no rows', () => {
      expect(countVoteVotersByStatus([])).toEqual({ all: 0, voted: 0, abstained: 0, not_voted: 0 });
    });
  });

  describe('buildVoteParticipationRowView (#3916)', () => {
    it('maps identity and a Responded / Not responded status', () => {
      expect(
        buildVoteParticipationRowView({
          user_name: ' Avery Example ',
          user_org_name: 'Acme Motors',
          user_role: 'Chair',
          user_voting_status: 'Voting Rep',
          status: 'responded',
        })
      ).toEqual({
        displayName: 'Avery Example',
        organization: 'Acme Motors',
        role: 'Voting Rep',
        committeeRole: 'Chair',
        status: 'responded',
        statusLabel: 'Responded',
      });
    });

    it('falls back to "Unknown voter" and drops empty identity fields', () => {
      expect(buildVoteParticipationRowView({ user_name: ' ', user_org_name: '', status: 'pending' })).toEqual({
        displayName: 'Unknown voter',
        organization: undefined,
        role: undefined,
        committeeRole: undefined,
        status: 'pending',
        statusLabel: 'Not responded',
      });
    });
  });

  describe('countVoteParticipationByStatus (#3916)', () => {
    it('counts each status and the total', () => {
      expect(countVoteParticipationByStatus([{ status: 'responded' }, { status: 'pending' }, { status: 'responded' }])).toEqual({
        all: 3,
        responded: 2,
        pending: 1,
      });
    });

    it('returns zeros for no rows', () => {
      expect(countVoteParticipationByStatus([])).toEqual({ all: 0, responded: 0, pending: 0 });
    });
  });

  describe('buildVoteBallotQuestions', () => {
    it('marks the selected choice of a single-choice question', () => {
      const [question] = buildVoteBallotQuestions(singleVote, voter({ poll_answers: [answer('q-1', [no])] }));
      expect(question).toMatchObject({ number: 1, prompt: 'Approve?', ranked: false, multiple: false });
      expect(question.choices.map((choice) => [choice.text, choice.selected])).toEqual([
        ['Yes', false],
        ['No', true],
        ['Maybe', false],
      ]);
    });

    it('flags multiple-choice questions for checkbox markers', () => {
      const [question] = buildVoteBallotQuestions(multipleVote, voter({ poll_answers: [{ ...answer('q-1', [yes, maybe]), type: 'multiple_choice' }] }));
      expect(question.multiple).toBe(true);
      expect(question.choices.filter((choice) => choice.selected).map((choice) => choice.text)).toEqual(['Yes', 'Maybe']);
    });

    it('splits a ranked question into ranked and unranked choices', () => {
      const [question] = buildVoteBallotQuestions(
        rankedVote,
        voter({
          poll_answers: [
            answer(
              'q-1',
              [],
              [
                { ...cara, choice_rank: 2 },
                { ...alice, choice_rank: 1 },
              ]
            ),
          ],
        })
      );
      expect(question.ranked).toBe(true);
      expect(question.rankedChoices.map((choice) => [choice.rank, choice.text])).toEqual([
        [1, 'Alice'],
        [2, 'Cara'],
      ]);
      expect(question.unrankedChoices.map((choice) => choice.text)).toEqual(['Bob', 'Dev']);
    });

    it('numbers every question and leaves unanswered ones unselected', () => {
      const questions = buildVoteBallotQuestions(multiQuestionVote, voter({ status: VoteVoterStatus.ABSTAINED }));
      expect(questions.map((question) => question.number)).toEqual([1, 2]);
      expect(questions.every((question) => question.choices.every((choice) => !choice.selected))).toBe(true);
    });

    it('keeps a selected choice that is no longer on the question', () => {
      const [question] = buildVoteBallotQuestions(singleVote, voter({ poll_answers: [answer('q-1', [{ choice_id: 'c-gone', choice_text: 'Removed' }])] }));
      expect(question.choices.at(-1)).toEqual({ choiceId: 'c-gone', text: 'Removed', selected: true });
    });
  });

  describe('buildVoteBallotQuestions with an own ballot (#4331)', () => {
    it('accepts a MyVoteBallot as the voter', () => {
      const ballot: MyVoteBallot = {
        vote_response_uid: 'b-1',
        vote_uid: 'vote-1',
        abstained: false,
        poll_answers: [answer('q-1', [yes])],
        comment_responses: [],
      };
      const [question] = buildVoteBallotQuestions(singleVote, ballot);
      expect(question.choices.find((choice) => choice.selected)?.text).toBe('Yes');
    });
  });

  describe('mapMyBallotToCastForm', () => {
    function ballot(overrides: Partial<MyVoteBallot> = {}): MyVoteBallot {
      return { vote_response_uid: 'b-1', vote_uid: 'vote-1', abstained: false, poll_answers: [], comment_responses: [], ...overrides };
    }

    it('maps a single-choice answer to its choice id', () => {
      expect(mapMyBallotToCastForm(singleVote, ballot({ poll_answers: [answer('q-1', [no])] })).answers).toEqual({ 'q-1': 'c-no' });
    });

    it('maps a multiple-choice answer to every selected choice id', () => {
      const prefill = mapMyBallotToCastForm(multipleVote, ballot({ poll_answers: [{ ...answer('q-1', [yes, alice]), type: 'multiple_choice' }] }));
      expect(prefill.answers).toEqual({ 'q-1': ['c-yes', 'c-alice'] });
    });

    it('keeps only the recorded partial ranked order without assigning unranked choices', () => {
      const prefill = mapMyBallotToCastForm(
        rankedVote,
        ballot({
          poll_answers: [
            answer(
              'q-1',
              [],
              [
                { ...cara, choice_rank: 2 },
                { ...dev, choice_rank: 1 },
              ]
            ),
          ],
        })
      );
      expect(prefill.answers).toEqual({ 'q-1': ['c-dev', 'c-cara'] });
    });

    it('preserves a recorded single choice the vote no longer declares', () => {
      const prefill = mapMyBallotToCastForm(singleVote, ballot({ poll_answers: [answer('q-1', [{ choice_id: 'c-gone', choice_text: 'Removed' }])] }));
      expect(prefill.answers).toEqual({ 'q-1': 'c-gone' });
    });

    it('preserves recorded-only multiple choices', () => {
      const prefill = mapMyBallotToCastForm(
        multipleVote,
        ballot({ poll_answers: [{ ...answer('q-1', [{ choice_id: 'c-gone', choice_text: 'Removed' }, yes]), type: 'multiple_choice' }] })
      );
      expect(prefill.answers).toEqual({ 'q-1': ['c-gone', 'c-yes'] });
    });

    it('preserves recorded-only ranks in saved order', () => {
      const prefill = mapMyBallotToCastForm(
        rankedVote,
        ballot({
          poll_answers: [
            answer(
              'q-1',
              [],
              [
                { ...cara, choice_rank: 2 },
                { choice_id: 'c-gone', choice_text: 'Removed', choice_rank: 1 },
              ]
            ),
          ],
        })
      );
      expect(prefill.answers).toEqual({ 'q-1': ['c-gone', 'c-cara'] });
    });

    it('omits unanswered questions and carries the abstention', () => {
      const prefill = mapMyBallotToCastForm(multiQuestionVote, ballot({ abstained: true }));
      expect(prefill).toEqual({ answers: {}, abstain: true, comments: {} });
    });

    it('maps comments by prompt id', () => {
      const prefill = mapMyBallotToCastForm(
        singleVote,
        ballot({
          comment_responses: [
            { prompt_id: 'p-1', comment_text: 'Looks good' },
            { prompt_id: 'p-2', comment_text: 'More detail please' },
          ],
        })
      );
      expect(prefill.comments).toEqual({ 'p-1': 'Looks good', 'p-2': 'More detail please' });
    });
  });
});

describe('truncateVoteTitle', () => {
  it('returns titles within the cap untouched', () => {
    expect(truncateVoteTitle('Approve the 2027 budget')).toBe('Approve the 2027 budget');
  });

  it('cuts at a word boundary and adds an ellipsis', () => {
    const title = `${'alpha '.repeat(20)}omega`;
    const out = truncateVoteTitle(title);
    expect(out.length).toBeLessThanOrEqual(80);
    expect(out.endsWith('…')).toBe(true);
    expect(out.slice(0, -1).trimEnd().endsWith('alpha')).toBe(true);
  });

  it('hard-cuts a single word longer than the cap', () => {
    const out = truncateVoteTitle('x'.repeat(200));
    expect(out).toBe(`${'x'.repeat(79)}…`);
  });
});

describe('votePresenterPath', () => {
  it('appends /present to the encoded permalink path', () => {
    expect(votePresenterPath('abc/123')).toBe('/votes/abc%2F123/present');
  });
});

describe('buildVoteAnswerSummary', () => {
  const questions = [
    {
      question_id: 'q1',
      prompt: 'Who?',
      type: 'single_choice',
      choices: [
        { choice_id: 'a', choice_text: 'Alice' },
        { choice_id: 'b', choice_text: 'Bob' },
      ],
    },
    {
      question_id: 'q2',
      prompt: 'Which topics?',
      type: 'multiple_choice',
      choices: [
        { choice_id: 'x', choice_text: 'Budget' },
        { choice_id: 'y', choice_text: 'Roadmap' },
      ],
    },
  ];

  it('returns one line per question with the chosen text', () => {
    const lines = buildVoteAnswerSummary(questions, {
      abstain: false,
      userVoteContent: [
        { question_id: 'q1', choice_ids: ['b'] },
        { question_id: 'q2', choice_ids: ['x', 'y'] },
      ],
    });

    expect(lines).toEqual([
      { question_id: 'q1', prompt: 'Who?', answer: 'Bob' },
      { question_id: 'q2', prompt: 'Which topics?', answer: 'Budget, Roadmap' },
    ]);
  });

  it('lists ranked choices in rank order', () => {
    const lines = buildVoteAnswerSummary([questions[0]], {
      abstain: false,
      userVoteContent: [
        {
          question_id: 'q1',
          ranked_choices: [
            { choice_id: 'b', choice_rank: 2 },
            { choice_id: 'a', choice_rank: 1 },
          ],
        },
      ],
    });

    expect(lines[0].answer).toBe('1. Alice, 2. Bob');
  });

  it('returns no lines for an abstention', () => {
    expect(buildVoteAnswerSummary(questions, { abstain: true })).toEqual([]);
  });
});

describe('buildVoteSummarySendNotice', () => {
  const counts = { recipient_count: 0, failed_count: 0, skipped_count: 0, uncertain_count: 0, recipients: [] };

  it('reports a plain success only when every invited voter was sent', () => {
    expect(buildVoteSummarySendNotice({ ...counts, recipient_count: 3 })).toEqual({
      severity: 'success',
      summary: 'Summary sent',
      detail: 'Summary sent to 3 voter(s).',
    });
  });

  it('warns about a partial send and names the skipped voters', () => {
    const notice = buildVoteSummarySendNotice({ ...counts, recipient_count: 2, skipped_count: 1 });
    expect(notice.severity).toBe('warn');
    expect(notice.summary).toBe('Summary partially sent');
    expect(notice.detail).toContain('Sent to 2 voter(s)');
    expect(notice.detail).toContain('1 skipped (no email address)');
    expect(notice.life).toBe(8000);
  });

  it('warns about a partial send and names the failed voters', () => {
    const notice = buildVoteSummarySendNotice({ ...counts, recipient_count: 2, failed_count: 1 });
    expect(notice.severity).toBe('warn');
    expect(notice.summary).toBe('Summary partially sent');
    expect(notice.detail).toContain('1 failed');
    expect(notice.detail).not.toContain('skipped');
  });

  it('lists sent, skipped and failed together', () => {
    const notice = buildVoteSummarySendNotice({ ...counts, recipient_count: 4, skipped_count: 2, failed_count: 1 });
    expect(notice.detail).toContain('Sent to 4 voter(s)');
    expect(notice.detail).toContain('2 skipped');
    expect(notice.detail).toContain('1 failed');
  });

  it('warns that retrying may duplicate when any outcome is uncertain, alone or mixed with others', () => {
    const alone = buildVoteSummarySendNotice({ ...counts, uncertain_count: 3 });
    expect(alone.severity).toBe('warn');
    expect(alone.summary).toBe('Summary delivery unconfirmed');
    expect(alone.detail).toContain('3 unconfirmed');
    expect(alone.detail).toContain('retrying may send duplicate summaries');
    expect(alone.life).toBe(8000);

    const mixed = buildVoteSummarySendNotice({ ...counts, recipient_count: 2, failed_count: 1, skipped_count: 1, uncertain_count: 2 });
    expect(mixed.summary).toBe('Summary delivery unconfirmed');
    expect(mixed.detail).toContain('Sent to 2 voter(s)');
    expect(mixed.detail).toContain('1 skipped');
    expect(mixed.detail).toContain('1 failed');
    expect(mixed.detail).toContain('2 unconfirmed');
    expect(mixed.detail).toContain('retrying may send duplicate summaries');
  });

  it('reports that nothing was sent when nobody has an email address', () => {
    const notice = buildVoteSummarySendNotice({ ...counts, skipped_count: 4 });
    expect(notice.severity).toBe('info');
    expect(notice.summary).toBe('No summaries sent');
    expect(notice.detail).toContain('4 invited voter(s) have no email address');
  });

  it('reports that nothing was sent when there are no invited voters', () => {
    const notice = buildVoteSummarySendNotice(counts);
    expect(notice.severity).toBe('info');
    expect(notice.summary).toBe('No summaries sent');
    expect(notice.detail).toContain('no invited voters have an email address');
  });

  it('describes total failures in voters rather than email send attempts', () => {
    const notice = buildVoteSummarySendNotice({ ...counts, failed_count: 2, skipped_count: 1 });
    expect(notice.summary).toBe('No summaries sent');
    expect(notice.detail).toContain('2 voter(s) not sent');
    expect(notice.detail).toContain('1 invited voter(s) have no email address');
    expect(notice.detail).not.toContain('send(s) failed');
  });
});

describe('partitionVoteSummaryRecipients (#4830)', () => {
  it('splits voters with and without an email address, preserving input order', () => {
    const result = partitionVoteSummaryRecipients([
      { uid: 'r-1', user_name: 'Ada', user_email: 'ada@example.test' },
      { uid: 'r-2', user_name: 'Ben' },
      { uid: 'r-3', user_name: 'Cy', user_email: 'cy@example.test' },
      { uid: 'r-4', user_name: 'Dee', user_email: '' },
    ]);

    expect(result.ready.map(({ uid }) => uid)).toEqual(['r-1', 'r-3']);
    expect(result.missingEmail.map(({ uid }) => uid)).toEqual(['r-2', 'r-4']);
    expect(result.uniqueEmailRecipients.map(({ uid }) => uid)).toEqual(['r-1', 'r-3']);
    expect(result.sharedEmailVoterCount).toBe(0);
  });

  it('keeps the first voter per case-insensitive address and counts every voter sharing one', () => {
    const result = partitionVoteSummaryRecipients([
      { uid: 'r-1', user_email: 'Shared@Example.test' },
      { uid: 'r-2', user_email: 'solo@example.test' },
      { uid: 'r-3', user_email: 'shared@example.test' },
      { uid: 'r-4' },
    ]);

    expect(result.ready).toHaveLength(3);
    expect(result.uniqueEmailRecipients.map(({ uid }) => uid)).toEqual(['r-1', 'r-2']);
    expect(result.sharedEmailVoterCount).toBe(2);
    expect(result.missingEmail.map(({ uid }) => uid)).toEqual(['r-4']);
  });

  it('returns empty groups for no recipients', () => {
    expect(partitionVoteSummaryRecipients([])).toEqual({ ready: [], missingEmail: [], uniqueEmailRecipients: [], sharedEmailVoterCount: 0 });
  });
});

describe('computeParticipationSegments', () => {
  const stats = (eligibleVoters: number, totalResponses: number) => ({
    eligibleVoters,
    totalResponses,
    participationRate: 0,
    abstainedVoters: 0,
    abstainedRate: 0,
  });

  it('puts every response in the voted segment when nobody abstained', () => {
    expect(computeParticipationSegments(stats(10, 4), 0)).toEqual({ voted: 40, abstained: 0 });
  });

  it('separates abstentions from substantive ballots', () => {
    expect(computeParticipationSegments(stats(10, 5), 2)).toEqual({ voted: 30, abstained: 20 });
  });

  it('returns zeros when there are no eligible voters', () => {
    expect(computeParticipationSegments(stats(0, 0), 0)).toEqual({ voted: 0, abstained: 0 });
  });

  it('caps combined participation when overcounted responses include abstentions', () => {
    expect(computeParticipationSegments(stats(5, 9), 2)).toEqual({ voted: 60, abstained: 40 });
  });

  it('clamps inconsistent counts into 0-100', () => {
    expect(computeParticipationSegments(stats(5, 9), 0)).toEqual({ voted: 100, abstained: 0 });
    expect(computeParticipationSegments(stats(5, 2), 7)).toEqual({ voted: 0, abstained: 40 });
    expect(computeParticipationSegments(stats(5, 2), -3)).toEqual({ voted: 40, abstained: 0 });
  });
});

describe('formatMajorityRule (#6303, #6488)', () => {
  it.each([
    [50, 'quorum', '50%'],
    [60, 'threshold', '60% or more'],
    [null, 'quorum', 'No quorum'],
    [undefined, 'quorum', 'No quorum'],
    [null, 'threshold', 'No threshold (most votes wins)'],
    [undefined, 'threshold', 'No threshold (most votes wins)'],
  ] as const)('%s (%s) -> %s', (value, kind, expected) => {
    expect(formatMajorityRule(value, kind)).toBe(expected);
  });
});

describe('rankedAnswerChoices', () => {
  it('prefers nonempty ranked choices and sorts without mutating their recorded array', () => {
    const ranked: UserChoice[] = [
      { choice_id: 'c-b', choice_text: 'Second', choice_rank: 2 },
      { choice_id: 'c-a', choice_text: 'First', choice_rank: 1 },
    ];
    const answer: PollAnswer = {
      question_id: 'q1',
      prompt: 'Rank candidates',
      type: 'multiple_choice',
      ranked_user_choice: ranked,
      user_choice: [{ choice_id: 'c-other', choice_text: 'Unused fallback' }],
    };

    expect(rankedAnswerChoices(answer).map((choice) => choice.choice_id)).toEqual(['c-a', 'c-b']);
    expect(ranked.map((choice) => choice.choice_id)).toEqual(['c-b', 'c-a']);
  });

  it.each([[], undefined])('falls back to user_choice when ranked_user_choice is %s', (rankedUserChoice) => {
    const answer: IndexedPollAnswer = {
      question_id: 'q1',
      prompt: 'Rank candidates',
      type: 'multiple_choice',
      ranked_user_choice: rankedUserChoice,
      user_choice: [
        { choice_id: 'c-b', choice_text: 'Second', choice_rank: 2 },
        { choice_id: 'c-a', choice_text: 'First', choice_rank: 1 },
      ],
    };

    expect(rankedAnswerChoices(answer).map((choice) => choice.choice_id)).toEqual(['c-a', 'c-b']);
    expect(answer.user_choice?.map((choice) => choice.choice_id)).toEqual(['c-b', 'c-a']);
  });

  it('preserves array order when saved preferences omit ranks', () => {
    const choices: UserChoice[] = [
      { choice_id: 'c-b', choice_text: 'First' },
      { choice_id: 'c-a', choice_text: 'Second' },
    ];
    const answer: IndexedPollAnswer = { question_id: 'q1', prompt: 'Rank candidates', type: 'multiple_choice', user_choice: choices };

    expect(rankedAnswerChoices(answer)).toEqual(choices);
    expect(rankedAnswerChoices(answer)).not.toBe(choices);
  });

  it('returns no preferences when neither answer array is populated', () => {
    expect(rankedAnswerChoices({ question_id: 'q1', prompt: 'Rank candidates', type: 'multiple_choice' })).toEqual([]);
  });
});

describe('Majority request rules (#6303)', () => {
  const majority = (overrides: Partial<VoteFormValue> = {}): VoteFormValue => formValue({ poll_type: PollType.MAJORITY, ...overrides });
  const builders = [
    ['buildCreateVoteRequest', buildCreateVoteRequest],
    ['buildDraftVoteRequest', buildDraftVoteRequest],
    ['buildUpdateVoteRequest', buildUpdateVoteRequest],
    ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
  ] as const;

  it.each(builders)('%s sends preset rules for a Majority vote', (_name, build) => {
    const request = build(majority({ quorum_percentage: 25, winning_threshold_percentage: 75 }), 'project-uid');
    expect(request.quorum_percentage).toBe(25);
    expect(request.winning_threshold_percentage).toBe(75);
  });

  it.each(builders)('%s resolves Custom to the typed number', (_name, build) => {
    const request = build(
      majority({ quorum_percentage: 'custom', quorum_percentage_custom: 60, winning_threshold_percentage: 'custom', winning_threshold_percentage_custom: 66 }),
      'project-uid'
    );
    expect(request).toMatchObject({ quorum_percentage: 60, winning_threshold_percentage: 66 });
  });

  it.each(builders)('%s omits a rule set to None', (_name, build) => {
    const request = build(majority({ quorum_percentage: null, winning_threshold_percentage: null }), 'project-uid');
    expect(request).not.toHaveProperty('quorum_percentage');
    expect(request).not.toHaveProperty('winning_threshold_percentage');
  });

  it.each(builders)('%s omits an invalid custom number', (_name, build) => {
    const request = build(majority({ quorum_percentage: 'custom', quorum_percentage_custom: 0 }), 'project-uid');
    expect(request).not.toHaveProperty('quorum_percentage');
    expect(request.winning_threshold_percentage).toBe(50);
  });

  it.each(builders)('%s never sends rules for a non-Majority vote', (_name, build) => {
    const request = build(formValue({ poll_type: PollType.GENERIC, quorum_percentage: 50, winning_threshold_percentage: 75 }), 'project-uid');
    expect(request).not.toHaveProperty('quorum_percentage');
    expect(request).not.toHaveProperty('winning_threshold_percentage');
  });

  it('update builders resend the rules and still never send poll_type', () => {
    const value = majority({ quorum_percentage: 50, winning_threshold_percentage: 50 });
    for (const request of [buildUpdateVoteRequest(value, 'project-uid'), buildDraftUpdateVoteRequest(value, 'project-uid')]) {
      expect(request).toMatchObject({ quorum_percentage: 50, winning_threshold_percentage: 50 });
      expect(request).not.toHaveProperty('poll_type');
    }
  });

  it('sends every Majority question as single_choice, even one marked multiple', () => {
    const request = buildCreateVoteRequest(majority({ questions: [{ question: 'Pick', response_type: 'multiple', options: ['A', 'B'] }] }), 'project-uid');
    expect(request.poll_questions?.[0]?.type).toBe('single_choice');
    expect(
      buildCreateVoteRequest(formValue({ questions: [{ question: 'Pick', response_type: 'multiple', options: ['A', 'B'] }] }), 'project-uid')
        .poll_questions?.[0]?.type
    ).toBe('multiple_choice');
  });
});

describe('Meek STV seats (#6630)', () => {
  const meek = (overrides: Partial<VoteFormValue> = {}): VoteFormValue =>
    formValue({
      poll_type: PollType.MEEK_STV,
      num_winners: 3,
      questions: [{ question: 'Who joins the board?', response_type: 'single', options: ['A', 'B', 'C', 'D'] }],
      ...overrides,
    });

  it.each([
    [1, null],
    [2, 2],
    [10, 10],
    [50, 50],
    [51, null],
    [2.5, null],
    ['4', 4],
    ['', null],
    [null, null],
    [undefined, null],
  ])('parseMeekStvSeats(%j) -> %j', (value, expected) => {
    expect(parseMeekStvSeats(value)).toBe(expected);
  });

  it.each([
    [PollType.MEEK_STV, 3, { num_winners: 3 }],
    [PollType.MEEK_STV, 50, { num_winners: 50 }],
    [PollType.MEEK_STV, 51, {}],
    [PollType.MEEK_STV, null, {}],
    [PollType.GENERIC, 3, {}],
    [PollType.MAJORITY, 3, {}],
    [PollType.INSTANT_RUNOFF_VOTE, 3, {}],
    [PollType.CONDORCET_IRV, 3, {}],
  ])('resolveMeekStvSeats for %s with %j', (pollType, numWinners, expected) => {
    expect(resolveMeekStvSeats(formValue({ poll_type: pollType, num_winners: numWinners }))).toEqual(expected);
  });

  it.each(voteRequestBuilders)('%s sends num_winners for Meek STV only', (_name, build) => {
    expect(build(meek(), 'project-uid').num_winners).toBe(3);
    for (const pollType of [PollType.GENERIC, PollType.MAJORITY, PollType.INSTANT_RUNOFF_VOTE, PollType.CONDORCET_IRV]) {
      expect(build(meek({ poll_type: pollType }), 'project-uid')).not.toHaveProperty('num_winners');
    }
  });

  it.each(voteRequestBuilders)('%s omits an out-of-range seat count', (_name, build) => {
    expect(build(meek({ num_winners: 51 }), 'project-uid')).not.toHaveProperty('num_winners');
  });

  it.each([
    [PollType.CONDORCET_IRV, 5, 3],
    [PollType.MEEK_STV, 4, 5],
    [PollType.MEEK_STV, 99, 3],
    [PollType.MEEK_STV, null, 3],
    [PollType.GENERIC, 4, null],
    [PollType.MAJORITY, 4, null],
    [PollType.INSTANT_RUNOFF_VOTE, 4, null],
  ])('eligibleVoterMinimum(%s, %j) -> %j', (pollType, numWinners, expected) => {
    expect(eligibleVoterMinimum(pollType, numWinners)).toBe(expected);
  });

  it.each([
    [
      'every question has more options',
      2,
      [
        ['A', 'B', 'C'],
        ['X', 'Y', 'Z'],
      ],
      [],
    ],
    [
      'options equal to seats fall short',
      3,
      [
        ['A', 'B', 'C', 'D'],
        ['X', 'Y', 'Z'],
      ],
      [2],
    ],
    ['blank options do not count', 2, [['A', 'B', ' ', '']], [1]],
    ['an invalid seat count checks nothing', 1, [['A']], []],
  ])('meekStvSeatsOptionsShortfall: %s', (_label, seats, optionSets, expected) => {
    const questions = optionSets.map((options) => ({ question: 'Q', response_type: 'single' as const, options }));
    expect(meekStvSeatsOptionsShortfall(questions, seats)).toEqual(expected);
  });

  it.each([
    [3, [2], 'Seats to fill is 3, so every question needs at least 4 options. Add options to question 2 or lower Seats to fill.'],
    [2, [1, 3], 'Seats to fill is 2, so every question needs at least 3 options. Add options to questions 1 and 3.'],
    [2, [], null],
    [51, [1], null],
    [2, undefined, null],
  ])('meekStvSeatsOptionsMessage(%j, %j)', (seats, questionNumbers, expected) => {
    expect(meekStvSeatsOptionsMessage(seats, questionNumbers)).toBe(expected);
  });

  describe('drafts', () => {
    const draftBuilders = [
      ['buildDraftVoteRequest', buildDraftVoteRequest],
      ['buildDraftUpdateVoteRequest', buildDraftUpdateVoteRequest],
    ] as const;
    const options = (n: number) => Array.from({ length: n }, (_, index) => ({ choice_text: `Option ${index + 1}` }));

    it.each(draftBuilders)('%s pads the placeholder to the seat count', (_name, build) => {
      expect(build(meek({ num_winners: 4, questions: [] }), 'project-uid').poll_questions).toEqual([
        { prompt: 'Untitled question', type: 'multiple_choice', choices: options(4) },
      ]);
    });

    it.each(draftBuilders)('%s pads a partial question to the seat count, skipping labels already used', (_name, build) => {
      const request = build(meek({ questions: [{ question: 'Board', response_type: 'single', options: ['Option 2', ''] }] }), 'project-uid');
      expect(request.poll_questions?.[0]?.choices).toEqual([{ choice_text: 'Option 2' }, { choice_text: 'Option 1' }, { choice_text: 'Option 3' }]);
    });

    it.each(draftBuilders)('%s pads to two options for an invalid seat count', (_name, build) => {
      expect(build(meek({ num_winners: 51, questions: [] }), 'project-uid').poll_questions?.[0]?.choices).toEqual(options(2));
    });

    // ITX keeps the stored count when an invalid one is omitted, then rejects more seats than options.
    it('pads an edited draft to its stored seat count when the form count is invalid', () => {
      const question = { question: 'Board', response_type: 'single' as const, options: ['Alice', 'Bob', 'Carol'] };
      const request = buildDraftUpdateVoteRequest(meek({ num_winners: null, questions: [question] }), 'project-uid', 5);

      expect(request).not.toHaveProperty('num_winners');
      expect(request.poll_questions?.[0]?.choices?.map((choice) => choice.choice_text)).toEqual(['Alice', 'Bob', 'Carol', 'Option 1', 'Option 2']);
      expect(buildDraftUpdateVoteRequest(meek({ num_winners: 51, questions: [] }), 'project-uid', 5).poll_questions?.[0]?.choices).toEqual(options(5));
    });

    it('pads an edited draft to a valid form count rather than its stored one', () => {
      const request = buildDraftUpdateVoteRequest(meek({ num_winners: 3, questions: [] }), 'project-uid', 5);

      expect(request.num_winners).toBe(3);
      expect(request.poll_questions?.[0]?.choices).toEqual(options(3));
    });

    it.each([undefined, null, 0])('pads an edited draft with a stored count of %j to the default', (stored) => {
      expect(buildDraftUpdateVoteRequest(meek({ num_winners: 51, questions: [] }), 'project-uid', stored).poll_questions?.[0]?.choices).toEqual(options(2));
    });

    it('drops a padded placeholder on reopen, for Meek STV only', () => {
      const placeholder: PollQuestion = {
        question_id: 'q1',
        prompt: 'Untitled question',
        type: 'multiple_choice',
        choices: options(4).map((choice, index) => ({ choice_id: `c${index}`, ...choice })),
      };
      const base: Vote = { uid: 'vote-uid', name: 'Board', end_time: '2025-06-01T00:00:00Z', status: PollStatus.DISABLED, project_uid: 'project-uid' };
      expect(mapVoteToFormValue({ ...base, poll_type: PollType.MEEK_STV, num_winners: 4, poll_questions: [placeholder] }).questions).toEqual([]);
      expect(mapVoteToFormValue({ ...base, poll_type: PollType.CONDORCET_IRV, poll_questions: [placeholder] }).questions).toHaveLength(1);
    });
  });

  describe('hydration', () => {
    const base: Vote = { uid: 'vote-uid', name: 'Board', end_time: '2025-06-01T00:00:00Z', status: PollStatus.DISABLED, project_uid: 'project-uid' };

    it.each([
      ['a stored count', 5, 5],
      ['no stored count', undefined, 2],
      ['a zero count', 0, 2],
    ])('hydrates %s', (_label, numWinners, expected) => {
      expect(mapVoteToFormValue({ ...base, poll_type: PollType.MEEK_STV, num_winners: numWinners }).num_winners).toBe(expected);
    });
  });
});
