// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// vote-list.utils.ts imports vote.utils.ts, which imports @angular/forms; load the JIT compiler first (same shim as vote.utils.spec.ts).
import '@angular/compiler';

import { describe, expect, it } from 'vitest';

import { VOTE_DEADLINE_GROUP, VOTE_DEADLINE_TONE, VOTE_LIST_OPEN_VOTED_LABEL, VOTE_STATUS_GROUP } from '../constants/vote.constants';
import { PollStatus, VoteResponseStatus, VoteSort } from '../enums/poll.enum';
import type { Vote, VoteListGroupingContext, VotesListTab } from '../interfaces/poll.interface';
import { getVoteDeadlineGroup, getVoteDeadlineLabel, groupVotesForList, isVoteNew } from './vote-list.utils';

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
