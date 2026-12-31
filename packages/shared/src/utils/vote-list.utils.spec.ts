// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// vote-list.utils.ts imports vote.utils.ts, which imports @angular/forms; load the JIT compiler first (same shim as vote.utils.spec.ts).
import '@angular/compiler';

import { describe, expect, it } from 'vitest';

import {
  VOTE_DEADLINE_GROUP,
  VOTE_DEADLINE_TONE,
  VOTE_LIST_OPEN_VOTED_LABEL,
  VOTE_LIST_QUORUM_TONE,
  VOTE_LIST_ROW_ACTION,
  VOTE_LIST_ROW_MIDDLE_KIND,
  VOTE_STATUS_GROUP,
} from '../constants/vote.constants';
import { PollStatus, PollType, VoteResponseStatus, VoteSort } from '../enums/poll.enum';
import type {
  Vote,
  VoteListGroupingContext,
  VoteListOutcomeEntry,
  VoteListRowActionContext,
  VoteListRowActionKind,
  VoteListRowMiddle,
  VotesListTab,
} from '../interfaces/poll.interface';
import {
  collectVoteSummaryFollowUps,
  formatVoteListBallotDate,
  formatVoteListDeadlineDate,
  getVoteDeadlineGroup,
  getVoteDeadlineLabel,
  getVoteListDeadlineMs,
  getVoteListRowAction,
  getVoteListRowMiddle,
  getVoteListRowOutcome,
  getVoteListRowRemindCount,
  getVoteSavedLabel,
  groupVotesForList,
  isVoteNew,
  toVoteDraftSummary,
  toVoteRecentlyClosedSummary,
} from './vote-list.utils';
import { computeVoteRowParticipation } from './vote-participation.utils';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2026-06-01T12:00:00Z');

function vote(overrides: Partial<Vote> = {}): Vote {
  return {
    uid: 'synthetic-vote',
    name: 'Synthetic election',
    project_uid: 'synthetic-project',
    status: PollStatus.ACTIVE,
    end_time: new Date(NOW + 2 * DAY).toISOString(),
    ...overrides,
  };
}

const iso = (ms: number): string => new Date(ms).toISOString();

function context(overrides: Partial<VoteListGroupingContext> = {}): VoteListGroupingContext {
  return { tab: 'active', sort: VoteSort.CLOSING_SOONEST, search: '', meLens: true, nowMs: NOW, timeZone: 'UTC', ...overrides };
}

describe('getVoteDeadlineGroup (#6220)', () => {
  // At NOW the viewer's next local midnight is: Los Angeles 2026-06-02T07:00Z, Tokyo 2026-06-01T15:00Z, Kiritimati 2026-06-02T10:00Z.
  it.each([
    ['America/Los_Angeles', '2026-06-02T07:00:00Z'],
    ['Asia/Tokyo', '2026-06-01T15:00:00Z'],
    ['Pacific/Kiritimati', '2026-06-02T10:00:00Z'],
  ])('splits Closes today from This week at local midnight in %s', (zone, midnight) => {
    const midnightMs = Date.parse(midnight);
    expect(getVoteDeadlineGroup(vote({ end_time: iso(midnightMs - 1) }), NOW, zone)).toBe(VOTE_DEADLINE_GROUP.CLOSES_TODAY);
    expect(getVoteDeadlineGroup(vote({ end_time: iso(midnightMs) }), NOW, zone)).toBe(VOTE_DEADLINE_GROUP.THIS_WEEK);
  });

  it('puts the same deadline in different groups in different time zones', () => {
    const closing = vote({ end_time: '2026-06-01T20:00:00Z' });
    expect(getVoteDeadlineGroup(closing, NOW, 'America/Los_Angeles')).toBe(VOTE_DEADLINE_GROUP.CLOSES_TODAY);
    expect(getVoteDeadlineGroup(closing, NOW, 'Asia/Tokyo')).toBe(VOTE_DEADLINE_GROUP.THIS_WEEK);
    expect(getVoteDeadlineGroup(closing, NOW, 'Pacific/Kiritimati')).toBe(VOTE_DEADLINE_GROUP.CLOSES_TODAY);
  });

  it.each([
    [NOW + 7 * DAY - 1, VOTE_DEADLINE_GROUP.THIS_WEEK],
    [NOW + 7 * DAY, VOTE_DEADLINE_GROUP.THIS_WEEK],
    [NOW + 7 * DAY + 1, VOTE_DEADLINE_GROUP.LATER],
  ])('bounds This week at now + 7 days (deadline %s)', (endMs, expected) => {
    expect(getVoteDeadlineGroup(vote({ end_time: iso(endMs) }), NOW, 'UTC')).toBe(expected);
  });

  it('moves a vote from Later to This week to Closes today as time passes', () => {
    const closing = vote({ end_time: '2026-06-10T12:00:00Z' });
    expect(getVoteDeadlineGroup(closing, NOW, 'UTC')).toBe(VOTE_DEADLINE_GROUP.LATER);
    expect(getVoteDeadlineGroup(closing, Date.parse('2026-06-05T12:00:00Z'), 'UTC')).toBe(VOTE_DEADLINE_GROUP.THIS_WEEK);
    expect(getVoteDeadlineGroup(closing, Date.parse('2026-06-10T08:00:00Z'), 'UTC')).toBe(VOTE_DEADLINE_GROUP.CLOSES_TODAY);
  });

  it.each([
    ['an overdue open vote', iso(NOW - HOUR), VOTE_DEADLINE_GROUP.CLOSES_TODAY],
    ['a missing deadline', '', VOTE_DEADLINE_GROUP.LATER],
    ['an unparseable deadline', 'not-a-date', VOTE_DEADLINE_GROUP.LATER],
  ])('groups %s', (_case, end_time, expected) => {
    expect(getVoteDeadlineGroup(vote({ end_time }), NOW, 'UTC')).toBe(expected);
  });
});

describe('getVoteDeadlineLabel (#6220)', () => {
  it.each([
    ['24h - 1ms', NOW + DAY - 1, 'Closes in 24h', VOTE_DEADLINE_TONE.URGENT],
    ['24h', NOW + DAY, 'Closes in 1 day', VOTE_DEADLINE_TONE.SOON],
    ['24h + 1ms', NOW + DAY + 1, 'Closes in 1 day', VOTE_DEADLINE_TONE.SOON],
    ['3 days - 1ms', NOW + 3 * DAY - 1, 'Closes in 3 days', VOTE_DEADLINE_TONE.SOON],
    ['3 days', NOW + 3 * DAY, 'Closes in 3 days', VOTE_DEADLINE_TONE.DEFAULT],
    ['3 days + 1ms', NOW + 3 * DAY + 1, 'Closes in 3 days', VOTE_DEADLINE_TONE.DEFAULT],
    ['30 minutes', NOW + HOUR / 2, 'Closes in 1h', VOTE_DEADLINE_TONE.URGENT],
    ['1 minute', NOW + 60 * 1000, 'Closes in 1h', VOTE_DEADLINE_TONE.URGENT],
    ['7 hours', NOW + 7 * HOUR, 'Closes in 7h', VOTE_DEADLINE_TONE.URGENT],
    ['1.4 days', NOW + 1.4 * DAY, 'Closes in 1 day', VOTE_DEADLINE_TONE.SOON],
    ['1.5 days', NOW + 1.5 * DAY, 'Closes in 2 days', VOTE_DEADLINE_TONE.SOON],
    ['10 days', NOW + 10 * DAY, 'Closes in 10 days', VOTE_DEADLINE_TONE.DEFAULT],
    ['a deadline that just passed', NOW, 'Closing now', VOTE_DEADLINE_TONE.URGENT],
    ['a deadline an hour ago', NOW - HOUR, 'Closing now', VOTE_DEADLINE_TONE.URGENT],
  ])('labels an open vote closing in %s', (_case, endMs, text, tone) => {
    expect(getVoteDeadlineLabel(vote({ end_time: iso(endMs) }), NOW, 'UTC')).toEqual({ text, tone });
  });

  it.each([
    ['2 hours ago', NOW - 2 * HOUR, 'Closed today'],
    ['at the start of the local day', Date.parse('2026-06-01T00:00:00Z'), 'Closed today'],
    ['1ms before local midnight', Date.parse('2026-06-01T00:00:00Z') - 1, 'Closed 1 day ago'],
    ['1 day ago', NOW - DAY, 'Closed 1 day ago'],
    ['3 days ago', NOW - 3 * DAY, 'Closed 3 days ago'],
  ])('labels a vote that closed %s', (_case, endMs, text) => {
    expect(getVoteDeadlineLabel(vote({ status: PollStatus.ENDED, end_time: iso(endMs) }), NOW, 'UTC')).toEqual({ text, tone: VOTE_DEADLINE_TONE.PAST });
  });

  // America/New_York is UTC-4 in June: 2026-06-01T23:00 local is 2026-06-02T03:00Z.
  it.each([
    ['late yesterday, viewed this morning', '2026-06-02T03:00:00Z', '2026-06-02T12:00:00Z', 'Closed 1 day ago'],
    ['this morning, viewed tonight', '2026-06-02T12:00:00Z', '2026-06-03T01:00:00Z', 'Closed today'],
  ])('reads "today" on the viewer\'s local calendar for a vote that closed %s in New York', (_case, closed, now, text) => {
    const ended = vote({ status: PollStatus.ENDED, end_time: closed });
    expect(getVoteDeadlineLabel(ended, Date.parse(now), 'America/New_York')?.text).toBe(text);
  });

  it('gives the same closure a different day in different time zones', () => {
    const ended = vote({ status: PollStatus.ENDED, end_time: '2026-06-01T09:00:00Z' });
    expect(getVoteDeadlineLabel(ended, NOW, 'Asia/Tokyo')?.text).toBe('Closed today');
    expect(getVoteDeadlineLabel(ended, NOW, 'Pacific/Kiritimati')?.text).toBe('Closed 1 day ago');
  });

  it('reads an early close before the scheduled deadline', () => {
    const ended = vote({ status: PollStatus.ENDED, end_time: iso(NOW + 2 * DAY), early_end_time: iso(NOW - 3 * DAY) });
    expect(getVoteDeadlineLabel(ended, NOW, 'UTC')).toEqual({ text: 'Closed 3 days ago', tone: VOTE_DEADLINE_TONE.PAST });
  });

  // #6939: only a trusted closure instant is labelled, the same rule as the Recently closed sort.
  it.each([
    ['an administrative close with a future deadline and no early end', vote({ status: PollStatus.ENDED, end_time: iso(NOW + 2 * DAY) })],
    ['an unparseable early end, even with a past deadline', vote({ status: PollStatus.ENDED, end_time: iso(NOW - DAY), early_end_time: 'not-a-date' })],
    ['a date-only early end', vote({ status: PollStatus.ENDED, end_time: iso(NOW - DAY), early_end_time: '2026-05-29' })],
  ])('gives %s no closed label', (_case, row) => {
    expect(getVoteDeadlineLabel(row, NOW, 'UTC')).toBeNull();
  });

  it.each([
    ['a draft', vote({ status: PollStatus.DISABLED })],
    ['an unknown status', vote({ status: 'archived' as PollStatus })],
    ['an open vote with no deadline', vote({ end_time: '' })],
    ['a closed vote with no closure time', vote({ status: PollStatus.ENDED, end_time: 'not-a-date' })],
  ])('gives %s no label', (_case, row) => {
    expect(getVoteDeadlineLabel(row, NOW, 'UTC')).toBeNull();
  });

  it('reads statuses case-insensitively', () => {
    expect(getVoteDeadlineLabel(vote({ status: 'ACTIVE' as PollStatus, end_time: iso(NOW + 7 * HOUR) }), NOW, 'UTC')?.text).toBe('Closes in 7h');
  });
});

describe('groupVotesForList (#6220)', () => {
  const today = vote({ uid: 'today', end_time: iso(NOW + HOUR) });
  const week = vote({ uid: 'week', end_time: iso(NOW + 3 * DAY) });
  const later = vote({ uid: 'later', end_time: iso(NOW + 10 * DAY) });
  const today2 = vote({ uid: 'today-2', end_time: iso(NOW + 2 * HOUR) });

  it.each([
    ['a search', context({ search: 'board' })],
    ['the Closed tab', context({ tab: 'ended' })],
    ['the Drafts tab', context({ tab: 'disabled' })],
    ...Object.values(VoteSort)
      .filter((sort) => sort !== VoteSort.CLOSING_SOONEST)
      .map((sort): [string, VoteListGroupingContext] => [`the ${sort} sort`, context({ sort })]),
  ])('returns a flat list for %s', (_case, ctx) => {
    expect(groupVotesForList([today, week], ctx)).toBeNull();
  });

  it('ignores a blank search', () => {
    expect(groupVotesForList([today], context({ search: '   ' }))).not.toBeNull();
  });

  it.each(['needs-vote', 'active'] as VotesListTab[])('groups the %s tab by deadline, soonest first, keeping incoming order', (tab) => {
    const groups = groupVotesForList([later, today2, week, today], context({ tab }));
    expect(groups?.map((group) => [group.key, group.label, group.urgent, group.votes.map((v) => v.uid)])).toEqual([
      [VOTE_DEADLINE_GROUP.CLOSES_TODAY, 'Closes today', true, ['today-2', 'today']],
      [VOTE_DEADLINE_GROUP.THIS_WEEK, 'This week', false, ['week']],
      [VOTE_DEADLINE_GROUP.LATER, 'Later', false, ['later']],
    ]);
  });

  it('omits empty groups', () => {
    expect(groupVotesForList([later], context())?.map((group) => group.key)).toEqual([VOTE_DEADLINE_GROUP.LATER]);
    expect(groupVotesForList([], context())).toEqual([]);
  });

  it('uses the viewer time zone for Closes today', () => {
    const evening = vote({ uid: 'evening', end_time: '2026-06-01T20:00:00Z' });
    expect(groupVotesForList([evening], context({ timeZone: 'Asia/Tokyo' }))?.[0].key).toBe(VOTE_DEADLINE_GROUP.THIS_WEEK);
    expect(groupVotesForList([evening], context({ timeZone: 'America/Los_Angeles' }))?.[0].key).toBe(VOTE_DEADLINE_GROUP.CLOSES_TODAY);
  });

  const awaiting = vote({ uid: 'awaiting', response_status: VoteResponseStatus.AWAITING_RESPONSE });
  const responded = vote({ uid: 'responded', response_status: VoteResponseStatus.RESPONDED });
  const unknownResponse = vote({ uid: 'unknown-response' });
  const ended = vote({ uid: 'ended', status: PollStatus.ENDED });
  const draft = vote({ uid: 'draft', status: PollStatus.DISABLED });
  const unknownStatus = vote({ uid: 'unknown-status', status: 'archived' as PollStatus });

  it('groups the Me-lens All tab as Needs your vote, Open, Closed', () => {
    const groups = groupVotesForList([ended, responded, awaiting, unknownStatus, unknownResponse], context({ tab: 'all' }));
    expect(groups?.map((group) => [group.key, group.label, group.urgent, group.votes.map((v) => v.uid)])).toEqual([
      [VOTE_STATUS_GROUP.NEEDS_VOTE, 'Needs your vote', false, ['awaiting']],
      [VOTE_STATUS_GROUP.OPEN, 'Open', false, ['responded', 'unknown-response']],
      [VOTE_STATUS_GROUP.CLOSED, 'Closed', false, ['ended', 'unknown-status']],
    ]);
  });

  it('labels the Me-lens Open group "Open · voted" only when every vote in it has the viewer ballot', () => {
    expect(groupVotesForList([responded], context({ tab: 'all' }))?.[0].label).toBe(VOTE_LIST_OPEN_VOTED_LABEL);
    expect(groupVotesForList([responded, unknownResponse], context({ tab: 'all' }))?.[0].label).toBe('Open');
  });

  it('groups the management All tab as Open, Drafts, Closed', () => {
    const groups = groupVotesForList([unknownStatus, draft, responded, ended, unknownResponse], context({ tab: 'all', meLens: false }));
    expect(groups?.map((group) => [group.key, group.label, group.votes.map((v) => v.uid)])).toEqual([
      [VOTE_STATUS_GROUP.OPEN, 'Open', ['responded', 'unknown-response']],
      [VOTE_STATUS_GROUP.DRAFTS, 'Drafts', ['draft']],
      [VOTE_STATUS_GROUP.CLOSED, 'Closed', ['unknown-status', 'ended']],
    ]);
  });

  it('never gives voters a Drafts group', () => {
    expect(groupVotesForList([draft], context({ tab: 'all' }))?.map((group) => group.key)).toEqual([VOTE_STATUS_GROUP.CLOSED]);
  });

  const everything = [today, week, later, awaiting, responded, unknownResponse, ended, draft, unknownStatus, vote({ uid: 'no-deadline', end_time: '' })];
  it.each(
    (['needs-vote', 'active', 'all'] as VotesListTab[]).flatMap((tab) => [
      [tab, true],
      [tab, false],
    ])
  )('places every vote in exactly one group (tab %s, Me lens %s)', (tab, meLens) => {
    const groups = groupVotesForList(everything, context({ tab: tab as VotesListTab, meLens: meLens as boolean })) ?? [];
    const placed = groups.flatMap((group) => group.votes);
    expect(placed).toHaveLength(everything.length);
    expect(new Set(placed)).toEqual(new Set(everything));
  });
});

describe('isVoteNew (#6220)', () => {
  const fresh = (overrides: Partial<Vote> = {}): Vote =>
    vote({ response_status: VoteResponseStatus.AWAITING_RESPONSE, creation_time: iso(NOW - HOUR), ...overrides });

  it.each([
    ['created an hour ago', fresh(), true],
    ['created 24h - 1ms ago', fresh({ creation_time: iso(NOW - DAY + 1) }), true],
    ['created exactly now', fresh({ creation_time: iso(NOW) }), true],
    ['created 24h ago', fresh({ creation_time: iso(NOW - DAY) }), false],
    ['created in the future', fresh({ creation_time: iso(NOW + 1) }), false],
    ['already voted', fresh({ response_status: VoteResponseStatus.RESPONDED }), false],
    ['closed', fresh({ status: PollStatus.ENDED }), false],
    ['a draft', fresh({ status: PollStatus.DISABLED }), false],
    ['missing creation_time', fresh({ creation_time: undefined }), false],
    ['unparseable creation_time', fresh({ creation_time: 'not-a-date' }), false],
    ['a management row without response_status', fresh({ response_status: undefined }), false],
  ])('%s: %s', (_case, row, expected) => {
    expect(isVoteNew(row, NOW)).toBe(expected);
  });
});

describe('groupVotesForList typed rows (#7101)', () => {
  it('keeps each row object and its own fields', () => {
    const today = { ...vote({ uid: 'today', end_time: iso(NOW + HOUR) }), badge: 'today-row' };
    const later = { ...vote({ uid: 'later', end_time: iso(NOW + 30 * DAY) }), badge: 'later-row' };
    const groups = groupVotesForList([later, today], context()) ?? [];

    expect(groups.map((group) => group.key)).toEqual([VOTE_DEADLINE_GROUP.CLOSES_TODAY, VOTE_DEADLINE_GROUP.LATER]);
    expect(groups[0].votes[0]).toBe(today);
    // Compile-time check too: the row keeps its extra field without a cast.
    expect(groups.map((group) => group.votes[0].badge)).toEqual(['today-row', 'later-row']);
  });
});

describe('getVoteListRowMiddle (#7101)', () => {
  const counted = { num_response_received: 3, total_voting_request_invitations: 9 };
  const middle = (row: Vote, meLens: boolean, timeZone = 'UTC'): VoteListRowMiddle =>
    getVoteListRowMiddle(row, computeVoteRowParticipation(row), meLens, timeZone);
  const plain = { percent: null, ariaLabel: null, quorum: null };

  it.each([
    ['Me lens', true],
    ['managers', false],
  ])('shows a draft as not sent yet (%s)', (_lens, meLens) => {
    expect(middle(vote({ status: PollStatus.DISABLED, ...counted }), meLens)).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.DRAFT,
      primary: 'Not sent yet',
      secondary: null,
    });
  });

  it('shows a waiting voter how many members have voted when counts are known', () => {
    expect(middle(vote({ response_status: VoteResponseStatus.AWAITING_RESPONSE, ...counted }), true)).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.WAITING,
      primary: 'Waiting for your vote',
      secondary: '3 of 9 members have voted',
    });
  });

  it('omits the members line for a waiting voter when counts are unknown', () => {
    expect(middle(vote({ response_status: VoteResponseStatus.AWAITING_RESPONSE }), true)).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.WAITING,
      primary: 'Waiting for your vote',
      secondary: null,
    });
  });

  const changeable = { allow_vote_change: true, response_can_change: true };

  it.each([
    ['date and confirmed eligibility', { ...changeable, response_submitted_at: '2026-05-30T15:00:00Z' }, 'May 30 · you can change it'],
    ['confirmed eligibility, no date', { ...changeable }, 'You can change it'],
    ['date, only the vote-wide setting', { allow_vote_change: true, response_submitted_at: '2026-05-30T15:00:00Z' }, 'May 30'],
    ['date, deadline passed', { ...changeable, end_time: iso(NOW), response_submitted_at: '2026-05-30T15:00:00Z' }, 'May 30'],
    ['date, changes not allowed', { response_submitted_at: '2026-05-30T15:00:00Z', allow_vote_change: false }, 'May 30'],
    ['neither', { allow_vote_change: false }, null],
    ['unparseable date, changes not allowed', { response_submitted_at: 'not-a-date', allow_vote_change: false }, null],
  ])('shows "You voted" with %s', (_case, overrides: Partial<Vote>, secondary) => {
    const row = vote({ response_status: VoteResponseStatus.RESPONDED, ...counted, ...overrides });
    expect(getVoteListRowMiddle(row, computeVoteRowParticipation(row), true, 'UTC', false, NOW)).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.VOTED,
      primary: 'You voted',
      secondary,
    });
  });

  it.each([
    ['a saved date', '2026-05-30T15:00:00Z', 'May 30'],
    ['no date', undefined, null],
  ])('omits "you can change it" for a read-only voter with %s', (_case, response_submitted_at, secondary) => {
    const row = vote({ response_status: VoteResponseStatus.RESPONDED, ...changeable, response_submitted_at });
    expect(getVoteListRowMiddle(row, computeVoteRowParticipation(row), true, 'UTC', true, NOW).secondary).toBe(secondary);
  });

  it("dates the viewer's ballot in the viewer's time zone", () => {
    const voted = vote({ response_status: VoteResponseStatus.RESPONDED, response_submitted_at: '2026-05-31T02:00:00Z', allow_vote_change: false });
    expect(middle(voted, true, 'America/New_York').secondary).toBe('May 30');
    expect(middle(voted, true, 'UTC').secondary).toBe('May 31');
  });

  it('shows managers turnout with a bar for an open vote', () => {
    expect(middle(vote({ ...counted }), false)).toEqual({
      kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT,
      primary: '3 of 9 voted',
      secondary: null,
      percent: 33,
      ariaLabel: 'Turnout: 3 of 9 voted, 33%',
      quorum: null,
    });
  });

  it.each([
    ['a manager closed vote', vote({ status: PollStatus.ENDED, ...counted }), false],
    ['a Me lens closed vote', vote({ status: PollStatus.ENDED, response_status: VoteResponseStatus.RESPONDED, ...counted }), true],
    ['a Me lens open vote with an unknown response', vote({ ...counted }), true],
  ])('shows turnout without a bar for %s', (_case, row, meLens) => {
    expect(middle(row, meLens)).toEqual({ ...plain, kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT, primary: '3 of 9 voted', secondary: null });
  });

  it('falls back to the participation label when counts are unavailable', () => {
    expect(middle(vote({ status: PollStatus.ENDED }), false)).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.UNAVAILABLE,
      primary: 'Unavailable',
      secondary: null,
    });
    expect(middle(vote({ num_response_received: 4 }), false)).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.UNAVAILABLE,
      primary: '4 responded',
      secondary: 'Total unavailable',
    });
  });

  it('shows the counting label while a just-opened vote awaits its electorate', () => {
    const row = vote({ num_response_received: 0 });
    expect(getVoteListRowMiddle(row, computeVoteRowParticipation(row, true), false, 'UTC')).toEqual({
      ...plain,
      kind: VOTE_LIST_ROW_MIDDLE_KIND.UNAVAILABLE,
      primary: 'Counting invitations…',
      secondary: null,
    });
  });
});

describe('getVoteListRowMiddle quorum progress (#6781)', () => {
  // The design's rows: 9 of 14 at a 67% quorum, closing within three days.
  const managed = (overrides: Partial<Vote> = {}): Vote =>
    vote({
      poll_type: PollType.MAJORITY,
      quorum_percentage: 67,
      num_response_received: 9,
      total_voting_request_invitations: 14,
      writer: true,
      ...overrides,
    });
  // null stands for "no nowMs": a default parameter would replace an explicit undefined with NOW.
  const middle = (row: Vote, meLens = false, nowMs: number | null = NOW): VoteListRowMiddle =>
    getVoteListRowMiddle(row, computeVoteRowParticipation(row), meLens, 'UTC', false, nowMs ?? undefined);

  it('shows an amber "more for quorum" label for a managed vote below quorum that closes within three days', () => {
    expect(middle(managed())).toEqual({
      kind: VOTE_LIST_ROW_MIDDLE_KIND.TURNOUT,
      primary: '9 of 14 voted',
      secondary: null,
      percent: (9 / 14) * 100,
      ariaLabel: '9 of 14 voted. Quorum 67%: 1 more for quorum',
      quorum: { label: '1 more for quorum', tone: VOTE_LIST_QUORUM_TONE.LOW, markerPercent: 67, markerTitle: 'Quorum 67%' },
    });
  });

  it('keeps the fill below a quorum that rounded turnout would reach', () => {
    const view = middle(managed({ num_response_received: 2, total_voting_request_invitations: 3 }));
    expect(view.percent).toBeCloseTo(66.67);
    expect(view.quorum).toMatchObject({ label: '1 more for quorum', markerPercent: 67 });
    expect(view.ariaLabel).toBe('2 of 3 voted. Quorum 67%: 1 more for quorum');
  });

  it('keeps the default tone below quorum when the vote closes in three days or more', () => {
    const row = managed({ end_time: iso(NOW + 3 * DAY) });
    expect(middle(row).quorum).toEqual({ label: '1 more for quorum', tone: VOTE_LIST_QUORUM_TONE.DEFAULT, markerPercent: 67, markerTitle: 'Quorum 67%' });
  });

  it('turns green with "Quorum met" once turnout reaches the quorum', () => {
    const row = managed({ num_response_received: 17, total_voting_request_invitations: 22, quorum_percentage: 50 });
    expect(middle(row)).toMatchObject({
      ariaLabel: '17 of 22 voted. Quorum 50%: Quorum met',
      quorum: { label: 'Quorum met', tone: VOTE_LIST_QUORUM_TONE.MET, markerPercent: 50, markerTitle: 'Quorum 50%' },
    });
  });

  it.each([
    ['the Me lens', managed({ response_status: VoteResponseStatus.AWAITING_RESPONSE }), true, NOW],
    ['a Me lens row with an unknown response', managed(), true, NOW],
    ['a vote the viewer cannot manage', managed({ writer: false }), false, NOW],
    ['a vote with no writer decoration', managed({ writer: undefined }), false, NOW],
    ['a call without nowMs', managed(), false, null],
    ['a Majority vote without a quorum', managed({ quorum_percentage: undefined }), false, NOW],
    ['a Majority vote with an unusable quorum', managed({ quorum_percentage: 0 }), false, NOW],
    ['a Plurality vote', managed({ poll_type: PollType.GENERIC }), false, NOW],
    ['a closed vote', managed({ status: PollStatus.ENDED }), false, NOW],
  ])('never shows quorum for %s', (_case, row, meLens, nowMs) => {
    expect(middle(row, meLens, nowMs).quorum).toBeNull();
  });

  it('keeps the plain turnout label when the vote has no quorum', () => {
    expect(middle(managed({ quorum_percentage: undefined })).ariaLabel).toBe('Turnout: 9 of 14 voted, 64%');
  });
});

describe('getVoteListDeadlineMs (#7101)', () => {
  it.each([
    ['an open vote', vote({ end_time: '2026-06-03T12:00:00Z' }), Date.parse('2026-06-03T12:00:00Z')],
    ['a draft', vote({ status: PollStatus.DISABLED, end_time: '2026-06-03T12:00:00Z' }), Date.parse('2026-06-03T12:00:00Z')],
    [
      'a vote closed early',
      vote({ status: PollStatus.ENDED, end_time: '2026-06-03T12:00:00Z', early_end_time: '2026-05-30T09:00:00Z' }),
      Date.parse('2026-05-30T09:00:00Z'),
    ],
    ['a vote closed on time', vote({ status: PollStatus.ENDED, end_time: '2026-05-30T12:00:00Z' }), Date.parse('2026-05-30T12:00:00Z')],
    ['an ended vote with a future scheduled deadline', vote({ status: PollStatus.ENDED, end_time: '2026-06-03T12:00:00Z' }), null],
    ['an ended vote with an invalid early closure', vote({ status: PollStatus.ENDED, end_time: '2026-05-30T12:00:00Z', early_end_time: 'not-a-date' }), null],
    ['an unparseable deadline', vote({ end_time: 'soon' }), null],
  ])('%s', (_case, row, expected) => {
    expect(getVoteListDeadlineMs(row, NOW)).toBe(expected);
  });
});

describe('getVoteListRowAction (#7201)', () => {
  const voter: VoteListRowActionContext = { manager: false, meLens: true, ballotReadOnly: false, nowMs: NOW };
  const manager: VoteListRowActionContext = { manager: true, meLens: false, ballotReadOnly: false, nowMs: NOW };
  const responded = { response_status: VoteResponseStatus.RESPONDED };
  const confirmed = { ...responded, allow_vote_change: true, response_can_change: true };

  it.each<[string, Partial<Vote>, VoteListRowActionContext, VoteListRowActionKind]>([
    ['an open vote awaiting the ballot', { response_status: VoteResponseStatus.AWAITING_RESPONSE }, voter, VOTE_LIST_ROW_ACTION.VOTE],
    ['a submitted ballot confirmed as changeable', confirmed, voter, VOTE_LIST_ROW_ACTION.CHANGE_VOTE],
    ['a confirmed ballot just before the deadline', { ...confirmed, end_time: iso(NOW + 1) }, voter, VOTE_LIST_ROW_ACTION.CHANGE_VOTE],
    ['a confirmed ballot once the deadline passes', { ...confirmed, end_time: iso(NOW) }, voter, VOTE_LIST_ROW_ACTION.REVIEW],
    ['a confirmed ballot outside the Me lens', confirmed, { ...voter, meLens: false }, VOTE_LIST_ROW_ACTION.VIEW],
    ['a confirmed ballot on a closed vote', { ...confirmed, status: PollStatus.ENDED }, voter, VOTE_LIST_ROW_ACTION.RESULTS],
    ['a submitted ballot with the vote-wide change setting on', { ...responded, allow_vote_change: true }, voter, VOTE_LIST_ROW_ACTION.REVIEW],
    ['a submitted ballot without the vote-wide setting', { ...responded }, voter, VOTE_LIST_ROW_ACTION.REVIEW],
    ['a voted ballot that is final', { ...responded, allow_vote_change: false }, voter, VOTE_LIST_ROW_ACTION.REVIEW],
    ['a voted ballot seen read-only (impersonation)', confirmed, { ...voter, ballotReadOnly: true }, VOTE_LIST_ROW_ACTION.REVIEW],
    [
      'an awaiting ballot seen read-only (impersonation)',
      { response_status: VoteResponseStatus.AWAITING_RESPONSE },
      { ...voter, ballotReadOnly: true },
      VOTE_LIST_ROW_ACTION.VIEW,
    ],
    ['an open vote with no response status', {}, voter, VOTE_LIST_ROW_ACTION.VIEW],
    ['an awaiting vote outside the Me lens', { response_status: VoteResponseStatus.AWAITING_RESPONSE }, { ...voter, meLens: false }, VOTE_LIST_ROW_ACTION.VIEW],
    ['a closed vote', { status: PollStatus.ENDED, ...responded }, voter, VOTE_LIST_ROW_ACTION.RESULTS],
    ['a closed vote in mixed case', { status: 'Ended' as PollStatus }, voter, VOTE_LIST_ROW_ACTION.RESULTS],
    ['a draft', { status: PollStatus.DISABLED }, voter, VOTE_LIST_ROW_ACTION.NONE],
    ['an unknown status', { status: 'archived' as PollStatus }, voter, VOTE_LIST_ROW_ACTION.NONE],
    ['a manager draft', { status: PollStatus.DISABLED }, manager, VOTE_LIST_ROW_ACTION.EDIT],
    ['a manager open vote', {}, manager, VOTE_LIST_ROW_ACTION.VIEW],
    ['a manager closed vote', { status: PollStatus.ENDED }, manager, VOTE_LIST_ROW_ACTION.RESULTS],
    ['a manager unknown status', { status: 'archived' as PollStatus }, manager, VOTE_LIST_ROW_ACTION.RESULTS],
  ])('%s', (_case, overrides, actionContext, expected) => {
    expect(getVoteListRowAction(vote(overrides), actionContext)).toBe(expected);
  });
});

describe('getVoteListRowRemindCount (#7201)', () => {
  const counted = { num_response_received: 3, total_voting_request_invitations: 9 };
  const remind = (overrides: Partial<Vote>, isManager = true): number | null => {
    const row = vote({ writer: true, ...overrides });
    return getVoteListRowRemindCount(row, computeVoteRowParticipation(row), isManager, NOW);
  };

  it('names the non-voters of a writer manager open vote', () => {
    expect(remind(counted)).toBe(6);
  });

  it.each<[string, Partial<Vote>, boolean]>([
    ['full turnout', { num_response_received: 9, total_voting_request_invitations: 9 }, true],
    ['a count with no total (count only)', { num_response_received: 3 }, true],
    ['unavailable counts', {}, true],
    ['no one invited', { num_response_received: 0, total_voting_request_invitations: 0 }, true],
    ['a non-writer', { ...counted, writer: false }, true],
    ['a missing writer flag', { ...counted, writer: undefined }, true],
    ['a non-manager', counted, false],
    ['a closed vote', { ...counted, status: PollStatus.ENDED }, true],
    ['a draft', { ...counted, status: PollStatus.DISABLED }, true],
    ['an open vote whose deadline has passed', { ...counted, end_time: new Date(NOW - 1).toISOString() }, true],
    ['an open vote at its deadline', { ...counted, end_time: new Date(NOW).toISOString() }, true],
    ['an open vote with an unparseable deadline', { ...counted, end_time: 'soon' }, true],
  ])('has no bell for %s', (_case, overrides, isManager) => {
    expect(remind(overrides, isManager)).toBeNull();
  });
});

describe('formatVoteListDeadlineDate (#7101)', () => {
  const ms = Date.parse('2026-12-07T22:12:00Z');

  it.each([
    ['America/New_York', 'Mon, Dec 7 · 5:12 PM'],
    ['UTC', 'Mon, Dec 7 · 10:12 PM'],
    ['Asia/Tokyo', 'Tue, Dec 8 · 7:12 AM'],
  ])('formats in %s', (zone, expected) => {
    expect(formatVoteListDeadlineDate(ms, zone)).toBe(expected);
  });

  it('is null with no instant or an unknown zone', () => {
    expect(formatVoteListDeadlineDate(null, 'UTC')).toBeNull();
    expect(formatVoteListDeadlineDate(ms, 'Not/AZone')).toBeNull();
  });
});

describe('formatVoteListBallotDate (#7101)', () => {
  it('uses the date on the viewer side of a zone boundary', () => {
    expect(formatVoteListBallotDate('2026-12-08T03:00:00Z', 'America/New_York')).toBe('Dec 7');
    expect(formatVoteListBallotDate('2026-12-08T03:00:00Z', 'UTC')).toBe('Dec 8');
  });

  it.each([undefined, '', 'not-a-date'])('is null for %s', (value) => {
    expect(formatVoteListBallotDate(value, 'UTC')).toBeNull();
  });
});

describe('getVoteListRowOutcome (#6221, #7338)', () => {
  const ended = (overrides: Partial<Vote> = {}): Vote =>
    vote({ status: PollStatus.ENDED, num_response_received: 3, total_voting_request_invitations: 9, ...overrides });
  const final: VoteListOutcomeEntry = { uid: 'synthetic-vote', state: 'final', tag: 'passed', tally: '3 Yes' };
  const held: VoteListOutcomeEntry = { uid: 'synthetic-vote', state: 'held', tag: null, tally: null };
  const unavailable: VoteListOutcomeEntry = { uid: 'synthetic-vote', state: 'unavailable', tag: null, tally: null };
  const outcome = (row: Vote, meLens: boolean, entry: VoteListOutcomeEntry | null | undefined) =>
    getVoteListRowOutcome(row, computeVoteRowParticipation(row), meLens, entry);

  it.each([
    ['a voter who voted', VoteResponseStatus.RESPONDED, '3 Yes · you voted'],
    ['a voter who did not vote', VoteResponseStatus.AWAITING_RESPONSE, "3 Yes · you didn't vote"],
    ['an unknown ballot', undefined, '3 Yes'],
  ])('appends the Me lens suffix for %s', (_case, responseStatus, line) => {
    expect(outcome(ended({ response_status: responseStatus }), true, final)).toEqual({ pendingLabel: null, line });
  });

  it.each(['passed', 'did_not_pass', 'decided'] as const)('shows no verdict for a final %s entry, only its tally (#7338)', (tag) => {
    expect(outcome(ended(), false, { ...final, tag })).toEqual({ pendingLabel: null, line: '3 Yes · 33% turnout' });
  });

  it('appends turnout in the project and foundation lenses when counts are known', () => {
    expect(outcome(ended({ response_status: VoteResponseStatus.RESPONDED }), false, final)?.line).toBe('3 Yes · 33% turnout');
  });

  it('leaves turnout out when counts are unknown', () => {
    expect(outcome(ended({ num_response_received: undefined, total_voting_request_invitations: undefined }), false, final)?.line).toBe('3 Yes');
  });

  it('shows held results as Results pending, keeping the suffix', () => {
    expect(outcome(ended({ response_status: VoteResponseStatus.RESPONDED }), true, held)).toEqual({ pendingLabel: 'Results pending', line: 'you voted' });
    expect(outcome(ended(), true, held)).toEqual({ pendingLabel: 'Results pending', line: null });
  });

  it.each([
    ['an unavailable entry', ended(), unavailable],
    ['a missing entry', ended(), undefined],
    ['an open vote', vote(), final],
    ['a draft', vote({ status: PollStatus.DISABLED }), final],
    [
      'a final entry with neither a tally nor a suffix',
      ended({ num_response_received: undefined, total_voting_request_invitations: undefined }),
      { ...final, tally: null },
    ],
  ])('keeps the middle column for %s', (_case, row, entry) => {
    expect(outcome(row, false, entry)).toBeNull();
  });
});

describe('toVoteRecentlyClosedSummary (#7445)', () => {
  it.each<[string, Partial<Vote>, number | null]>([
    ['a scheduled close', { end_time: iso(NOW - DAY) }, NOW - DAY],
    ['an early close, from the day it was closed', { early_end_time: iso(NOW - 2 * DAY), end_time: iso(NOW + 20 * DAY) }, NOW - 2 * DAY],
    ['an early close outside the window with a deadline inside it', { early_end_time: iso(NOW - 8 * DAY), end_time: iso(NOW - DAY) }, null],
    ['just inside 7 days', { end_time: iso(NOW - 7 * DAY + 1) }, NOW - 7 * DAY + 1],
    ['exactly 7 days', { end_time: iso(NOW - 7 * DAY) }, null],
    ['a future deadline and no early close', { end_time: iso(NOW + DAY) }, null],
    ['an unparseable early close', { early_end_time: 'not-a-date', end_time: iso(NOW - DAY) }, null],
    ['a mixed-case ended status', { status: 'Ended' as PollStatus, end_time: iso(NOW - DAY) }, NOW - DAY],
    ['an open vote past its deadline', { status: PollStatus.ACTIVE, end_time: iso(NOW - DAY) }, null],
    ['a draft', { status: PollStatus.DISABLED, end_time: iso(NOW - DAY) }, null],
  ])('%s', (_case, overrides, closedMs) => {
    const expected = closedMs === null ? null : { uid: 'synthetic-vote', name: 'Synthetic election', closed_at: iso(closedMs) };
    expect(toVoteRecentlyClosedSummary(vote({ status: PollStatus.ENDED, ...overrides }), NOW)).toEqual(expected);
  });
});

describe('toVoteDraftSummary (#7445)', () => {
  const saved = iso(NOW - DAY);
  const created = iso(NOW - 3 * DAY);
  it.each<[string, Partial<Vote>, string | null]>([
    ['the last save', { last_modified_time: saved, creation_time: created }, saved],
    ['the creation without a last save', { creation_time: created }, created],
    ['the creation with an unparseable last save', { last_modified_time: 'not-a-date', creation_time: created }, created],
    ['the creation with an unset (year 1) last save', { last_modified_time: '0001-01-01T00:00:00Z', creation_time: created }, created],
    ['nothing without either', {}, null],
  ])('dates a draft by %s', (_case, overrides, expected) => {
    expect(toVoteDraftSummary(vote({ status: PollStatus.DISABLED, ...overrides })).saved_at).toBe(expected);
  });
});

describe('collectVoteSummaryFollowUps (#7445)', () => {
  it('lists drafts oldest first with undated ones last, and closes newest first, breaking ties by uid', () => {
    const draft = (uid: string, days?: number): Vote =>
      vote({ uid, status: 'Disabled' as PollStatus, last_modified_time: days === undefined ? undefined : iso(NOW - days * DAY) });
    const closed = (uid: string, days: number): Vote => vote({ uid, status: PollStatus.ENDED, end_time: iso(NOW - days * DAY) });
    const { drafts, recentlyClosed } = collectVoteSummaryFollowUps(
      [
        draft('undated'),
        draft('new', 1),
        closed('older', 3),
        draft('tie-b', 6),
        closed('tie-b', 1),
        draft('tie-a', 6),
        closed('tie-a', 1),
        closed('old', 9),
        vote(),
      ],
      NOW
    );
    expect(drafts.map((entry) => entry.uid)).toEqual(['tie-a', 'tie-b', 'new', 'undated']);
    expect(recentlyClosed.map((entry) => entry.uid)).toEqual(['tie-a', 'tie-b', 'older']);
  });
});

describe('getVoteSavedLabel (#7445)', () => {
  it.each<[string, string | null, string, string | null]>([
    ['earlier today', iso(NOW - HOUR), 'UTC', 'saved today'],
    ['a clock slightly ahead', iso(NOW + HOUR), 'UTC', 'saved today'],
    ["the viewer's previous local day", iso(NOW - 11 * HOUR), 'America/Los_Angeles', 'saved 1 day ago'],
    ['one day', iso(NOW - DAY), 'UTC', 'saved 1 day ago'],
    ['six days', iso(NOW - 6 * DAY), 'UTC', 'saved 6 days ago'],
    ['an unparseable time', 'not-a-date', 'UTC', null],
    ['no time', null, 'UTC', null],
  ])('%s', (_case, savedAt, timeZone, expected) => {
    expect(getVoteSavedLabel(savedAt, NOW, timeZone)).toBe(expected);
  });
});
