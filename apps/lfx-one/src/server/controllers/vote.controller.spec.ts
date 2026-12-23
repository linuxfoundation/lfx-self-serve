// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import express from 'express';
import type { Request, Response } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getVoteById,
  getVotes,
  getVotesSummary,
  getVoteStatusCounts,
  getVoteOutcomes,
  getMyVotes,
  getVoteReminderRecipients,
  getVoteSummaryPreview,
  getVoteVoters,
  getVoteResults,
  sendVoteReminders,
  getMyVoteBallot,
  getMyWouldEndVote,
  createVoteResponse,
  updateMyVoteResponse,
  updateVoteSvc,
  endVoteSvc,
  assertVoteWrite,
  hasVoteWrite,
  success,
} = vi.hoisted(() => ({
  getVoteById: vi.fn(),
  getVotes: vi.fn(),
  getVotesSummary: vi.fn(),
  getVoteStatusCounts: vi.fn(),
  getVoteOutcomes: vi.fn(),
  getMyVotes: vi.fn(),
  getVoteReminderRecipients: vi.fn(),
  getVoteSummaryPreview: vi.fn(),
  getVoteVoters: vi.fn(),
  getVoteResults: vi.fn(),
  sendVoteReminders: vi.fn(),
  getMyVoteBallot: vi.fn(),
  getMyWouldEndVote: vi.fn(),
  createVoteResponse: vi.fn(),
  updateMyVoteResponse: vi.fn(),
  updateVoteSvc: vi.fn(),
  endVoteSvc: vi.fn(),
  assertVoteWrite: vi.fn(),
  hasVoteWrite: vi.fn(),
  success: vi.fn(),
}));
vi.mock('../services/vote.service', () => ({
  VoteService: class {
    public getVoteById = getVoteById;
    public getVotes = getVotes;
    public getVotesSummary = getVotesSummary;
    public getVoteStatusCounts = getVoteStatusCounts;
    public getVoteOutcomes = getVoteOutcomes;
    public getMyVotes = getMyVotes;
    public getVoteReminderRecipients = getVoteReminderRecipients;
    public getVoteSummaryPreview = getVoteSummaryPreview;
    public getVoteVoters = getVoteVoters;
    public getVoteResults = getVoteResults;
    public sendVoteReminders = sendVoteReminders;
    public getMyVoteBallot = getMyVoteBallot;
    public getMyWouldEndVote = getMyWouldEndVote;
    public createVoteResponse = createVoteResponse;
    public updateMyVoteResponse = updateMyVoteResponse;
    public updateVote = updateVoteSvc;
    public endVote = endVoteSvc;
  },
}));
vi.mock('../helpers/vote-write-access.helper', () => ({ assertVoteWrite, hasVoteWrite }));
vi.mock('../services/logger.service', () => ({ logger: { startOperation: vi.fn(), success, sanitize: vi.fn((value: unknown) => value) } }));
vi.mock('@lfx-one/shared/utils', async () => {
  const { normalizeVoteGroupNames } = await vi.importActual<typeof import('@lfx-one/shared/utils/poll.utils')>('@lfx-one/shared/utils/poll.utils');
  const { countVoteListOutcomeStates } = await vi.importActual<typeof import('@lfx-one/shared/utils/vote-list-outcome.utils')>(
    '@lfx-one/shared/utils/vote-list-outcome.utils'
  );
  return { codePointLength: (value: string) => [...value].length, countVoteListOutcomeStates, normalizeVoteGroupNames };
});

import { VOTE_LIST_OUTCOMES_MAX, VOTE_VOTERS_DRAFT } from '@lfx-one/shared/constants';
import { VoteVoterStatus } from '@lfx-one/shared/enums';

import { ConflictError, MicroserviceError, ResourceNotFoundError, ServiceValidationError } from '../errors';
import { VoteController } from './vote.controller';

describe('VoteController management reads', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const request = (query: Record<string, unknown>) => ({ query }) as unknown as Request;
  beforeEach(() => vi.resetAllMocks());

  it.each([true, false])('returns personal-feed completeness when explicitly requested: %s', async (complete) => {
    const result = { votes: [{ uid: 'synthetic-vote' }], complete };
    getMyVotes.mockResolvedValue(result);
    const req = request({ include_status: 'true' });

    await controller.getMyVotes(req, res, next);

    expect(getMyVotes).toHaveBeenCalledWith(req);
    expect(json).toHaveBeenCalledWith(result);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([true, false])('preserves the default array response even for an incomplete feed: %s', async (complete) => {
    const result = { votes: [{ uid: 'synthetic-vote' }], complete };
    getMyVotes.mockResolvedValue(result);

    await controller.getMyVotes(request({}), res, next);

    expect(json).toHaveBeenCalledExactlyOnceWith(result.votes);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['false', 'TRUE', '', ['true'], { value: 'true' }])('does not opt into the envelope for a noncanonical flag: %j', async (includeStatus) => {
    const result = { votes: [], complete: false };
    getMyVotes.mockResolvedValue(result);

    await controller.getMyVotes(request({ include_status: includeStatus }), res, next);

    expect(json).toHaveBeenCalledExactlyOnceWith([]);
    expect(next).not.toHaveBeenCalled();
  });

  it('propagates a first-page personal-feed failure instead of sending a confirmed empty response', async () => {
    const error = new Error('Personal feed unavailable');
    getMyVotes.mockRejectedValue(error);

    await controller.getMyVotes(request({}), res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(json).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { parent: '' },
    { parent: 'project:' },
    { parent: 'committee:synthetic' },
    { parent: 'project:a:b' },
    { parent: 'project: ' },
    { parent: ['project:a', 'project:b'] },
    { parent: { uid: 'a' } },
    { parent: 'project:a', group: '' },
    { parent: 'project:a', group: ' ' },
    { parent: 'project:a', group: [] },
    { parent: 'project:a', group: ['A', ' '] },
    { parent: 'project:a', group: ['A', { name: 'B' }] },
    { parent: 'project:a', group: { name: 'A' } },
    { parent: 'project:a', group: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(i), `Synthetic Group ${i}`])) },
    { parent: 'project:a', group: Array.from({ length: 21 }, (_, i) => `Synthetic Group ${i}`) },
    ...['name', 'filters', 'status', 'page_token', 'page_size', 'type', 'closing_soon'].map((key) => ({ parent: 'project:a', [key]: 'anything' })),
  ])('rejects malformed or unsupported summary queries %j', async (query) => {
    await controller.getVotesSummary(request(query), res, next);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getVotesSummary).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, []],
    ['Synthetic Board', ['Synthetic Board']],
    [' Synthetic Board ', ['Synthetic Board']],
    [
      ['Board A', ' Board B ', 'Board A'],
      ['Board A', 'Board B'],
    ],
    [Array.from({ length: 20 }, (_, i) => `Synthetic Group ${i}`), Array.from({ length: 20 }, (_, i) => `Synthetic Group ${i}`)],
  ])('forwards only the validated scope and summary: %j', async (group, groups) => {
    const summary = {
      active_votes: 3,
      closing_soon: 1,
      as_of: '2026-10-09T12:00:00Z',
      below_quorum_closing_soon: [],
      closing_soon_awaiting_votes: [],
      closing_soon_unknown_counts: 0,
      closing_soon_unmanaged: 0,
      open_turnout: { responses: 0, invited: 0 },
      next_close_time: null,
      draft_votes: [],
      recently_closed_votes: [],
    };
    getVotesSummary.mockResolvedValue(summary);
    const req = request({ parent: 'project:synthetic', ...(group && { group }) });
    await controller.getVotesSummary(req, res, next);
    expect(getVotesSummary).toHaveBeenCalledWith(req, 'project:synthetic', groups);
    expect(json).toHaveBeenCalledWith(summary);
    expect(next).not.toHaveBeenCalled();
  });

  it('logs how many votes each list names, never the names (#6781, #6223, #7445)', async () => {
    const summary = {
      active_votes: 3,
      closing_soon: 1,
      as_of: '2026-10-09T12:00:00Z',
      below_quorum_closing_soon: [
        { uid: 'v1', name: 'Synthetic vote', end_time: '2026-10-10T12:00:00Z', quorum_percentage: 50, votes_needed: 2, not_responded: 4 },
      ],
      closing_soon_awaiting_votes: [
        { uid: 'v1', name: 'Synthetic vote', end_time: '2026-10-10T12:00:00Z', responses: 6, invited: 10, not_responded: 4, votes_needed_for_quorum: 2 },
        {
          uid: 'v2',
          name: 'Synthetic ranked vote',
          end_time: '2026-10-11T12:00:00Z',
          responses: 1,
          invited: 3,
          not_responded: 2,
          votes_needed_for_quorum: null,
        },
      ],
      closing_soon_unknown_counts: 0,
      closing_soon_unmanaged: 0,
      open_turnout: { responses: 7, invited: 13 },
      next_close_time: '2026-10-10T12:00:00Z',
      draft_votes: [{ uid: 'draft', name: 'Synthetic draft', saved_at: null }],
      recently_closed_votes: [
        { uid: 'closed-a', name: 'Synthetic result A', closed_at: '2026-10-08T12:00:00Z' },
        { uid: 'closed-b', name: 'Synthetic result B', closed_at: '2026-10-07T12:00:00Z' },
      ],
    };
    getVotesSummary.mockResolvedValue(summary);
    const req = request({ parent: 'project:synthetic' });
    await controller.getVotesSummary(req, res, next);
    expect(success).toHaveBeenCalledWith(req, 'get_votes_summary', undefined, {
      active_votes: 3,
      closing_soon: 1,
      below_quorum_closing_soon: 1,
      closing_soon_awaiting_votes: 2,
      draft_votes: 1,
      recently_closed_votes: 2,
    });
  });

  it('propagates summary failure via next(error)', async () => {
    const error = new Error('scope failed');
    getVotesSummary.mockRejectedValue(error);
    await controller.getVotesSummary(request({ parent: 'project:synthetic' }), res, next);
    expect(next).toHaveBeenCalledWith(error);
    expect(json).not.toHaveBeenCalled();
  });

  it.each([
    {},
    { parent: '' },
    { parent: 'project:' },
    { parent: 'committee:synthetic' },
    { parent: 'project:a:b' },
    { parent: ['project:a', 'project:b'] },
    { parent: 'project:a', name: '' },
    { parent: 'project:a', name: ' ' },
    { parent: 'project:a', name: ['A'] },
    { parent: 'project:a', group: '' },
    { parent: 'project:a', group: [] },
    { parent: 'project:a', group: ['A', ' '] },
    { parent: 'project:a', group: ['A', ''] },
    { parent: 'project:a', group: ['A', { name: 'B' }] },
    { parent: 'project:a', group: { name: 'A' } },
    // An index-keyed object `group` and 21 repeated keys (an array since Express 4.22.2) are both rejected (#6971).
    { parent: 'project:a', group: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [String(i), `Synthetic Group ${i}`])) },
    { parent: 'project:a', group: Array.from({ length: 21 }, (_, i) => `Synthetic Group ${i}`) },
    { parent: 'project:a', poll_type: '' },
    { parent: 'project:a', poll_type: 'approval' },
    { parent: 'project:a', poll_type: 'GENERIC' },
    { parent: 'project:a', poll_type: ' generic' },
    { parent: 'project:a', poll_type: ['generic', 'majority'] },
    { parent: 'project:a', poll_type: { value: 'generic' } },
    ...['', ' ', 'bad:uid', 'x'.repeat(129), [], ['valid', ' '], { 0: 'valid' }, Array.from({ length: 21 }, (_, i) => `vote-${i}`)].map((closedVoteUid) => ({
      parent: 'project:a',
      closed_vote_uid: closedVoteUid,
    })),
    ...['filters', 'status', 'page_token', 'page_size', 'type', 'closing_soon'].map((key) => ({ parent: 'project:a', [key]: 'anything' })),
  ])('rejects malformed or unsupported status-counts queries %j', async (query) => {
    await controller.getVoteStatusCounts(request(query), res, next);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getVoteStatusCounts).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it('parses 21 repeated group keys as an array with the real Express query parser (#6971)', () => {
    const parse = express().get('query parser fn') as (query: string) => Record<string, unknown>;
    const groups = Array.from({ length: 21 }, (_, i) => `Synthetic Group ${i}`);
    expect(parse(groups.map((group) => `group=${encodeURIComponent(group)}`).join('&'))['group']).toEqual(groups);
  });

  it.each([
    { name: undefined, group: undefined, pollType: undefined },
    { name: 'Steering', group: 'Synthetic Board', pollType: undefined },
    { name: ' Steering ', group: ' Synthetic Board ', pollType: 'condorcet_irv' },
    ...['generic', 'majority', 'instant_runoff_vote', 'meek_stv'].map((pollType) => ({ name: undefined, group: undefined, pollType })),
  ])('forwards only the validated status-counts scope: %j', async ({ name, group, pollType }) => {
    const counts = { all: 5, active: 2, disabled: 0, ended: 3 };
    getVoteStatusCounts.mockResolvedValue(counts);
    const req = request({ parent: 'project:synthetic', ...(name && { name }), ...(group && { group }), ...(pollType && { poll_type: pollType }) });
    await controller.getVoteStatusCounts(req, res, next);
    expect(getVoteStatusCounts).toHaveBeenCalledWith(req, 'project:synthetic', name?.trim(), group ? [group.trim()] : [], pollType);
    expect(json).toHaveBeenCalledWith(counts);
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['closed-a', ['closed-a', 'closed-b', 'closed-a'], Array.from({ length: 20 }, (_, i) => `closed-${i}`)].map((closedVoteUid) => ({ closedVoteUid })))(
    'forwards bounded reconciliation IDs without changing the count scope: %j',
    async ({ closedVoteUid }) => {
      const counts = { all: 1, active: 1, disabled: 0, ended: 0, indexed_statuses: { 'closed-a': 'active' } };
      getVoteStatusCounts.mockResolvedValue(counts);
      const req = request({ parent: 'project:synthetic', closed_vote_uid: closedVoteUid });
      await controller.getVoteStatusCounts(req, res, next);
      expect(getVoteStatusCounts).toHaveBeenCalledWith(req, 'project:synthetic', undefined, [], undefined, [
        ...new Set(typeof closedVoteUid === 'string' ? [closedVoteUid] : closedVoteUid),
      ]);
      expect(json).toHaveBeenCalledWith(counts);
      expect(next).not.toHaveBeenCalled();
    }
  );

  const twentyGroups = Array.from({ length: 20 }, (_, i) => `Synthetic Group ${i}`);
  it.each([
    { group: ['Synthetic Board'], groups: ['Synthetic Board'] },
    { group: ['Synthetic Board', 'Synthetic TSC'], groups: ['Synthetic Board', 'Synthetic TSC'] },
    { group: [' Synthetic Board', 'Synthetic Board ', 'Synthetic TSC'], groups: ['Synthetic Board', 'Synthetic TSC'] },
    { group: ['Synthetic: Board', 'Synthetic TSC'], groups: ['Synthetic: Board', 'Synthetic TSC'] },
    { group: twentyGroups, groups: twentyGroups },
  ])('forwards one or several trimmed, de-duplicated groups (#6971): %j', async ({ group, groups }) => {
    getVoteStatusCounts.mockResolvedValue({ all: 0, active: 0, disabled: 0, ended: 0 });
    const req = request({ parent: 'project:synthetic', group });
    await controller.getVoteStatusCounts(req, res, next);
    expect(getVoteStatusCounts).toHaveBeenCalledWith(req, 'project:synthetic', undefined, groups, undefined);
    expect(next).not.toHaveBeenCalled();
  });

  it('propagates status-counts failure via next(error)', async () => {
    const error = new Error('scope failed');
    getVoteStatusCounts.mockRejectedValue(error);
    await controller.getVoteStatusCounts(request({ parent: 'project:synthetic' }), res, next);
    expect(next).toHaveBeenCalledWith(error);
    expect(json).not.toHaveBeenCalled();
  });

  it('propagates closing flag validation errors from the service', async () => {
    const req = request({ closing_soon: 'invalid' });
    const error = ServiceValidationError.forField('closing_soon', 'Expected a single true or false value', { operation: 'get_votes', service: 'vote_service' });
    getVotes.mockRejectedValueOnce(error);
    await controller.getVotes(req, res, next);
    expect(getVotes).toHaveBeenCalledWith(req, req.query);
    expect(next).toHaveBeenCalledWith(error);
    expect(json).not.toHaveBeenCalled();
  });

  it.each([undefined, 0, 25])('forwards optional total_records without changing ordinary responses: %s', async (totalRecords) => {
    const result = { data: [], page_token: undefined, ...(totalRecords !== undefined && { total_records: totalRecords }) };
    getVotes.mockResolvedValue(result);
    await controller.getVotes(request({}), res, next);
    expect(json).toHaveBeenCalledWith(result);
  });

  it.each([undefined, 0, Date.parse('2026-06-15T12:00:00Z')])('forwards optional sort_as_of without changing ordinary responses: %s', async (sortAsOf) => {
    const result = {
      data: [{ uid: 'synthetic-vote' }],
      page_token: 'offset:1',
      total_records: 2,
      ...(sortAsOf !== undefined && { sort_as_of: sortAsOf }),
    };
    getVotes.mockResolvedValue(result);
    const req = request({ sort: 'recently_closed' });

    await controller.getVotes(req, res, next);

    expect(getVotes).toHaveBeenCalledWith(req, req.query);
    expect(json).toHaveBeenCalledExactlyOnceWith(result);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('VoteController list outcomes (#6221)', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const request = (query: Record<string, unknown>) => ({ query }) as unknown as Request;
  beforeEach(() => vi.resetAllMocks());

  it.each([
    {},
    { uid: '' },
    { uid: 'bad:uid' },
    { uid: 'x'.repeat(129) },
    { uid: [] },
    { uid: ['valid', ' '] },
    { uid: { 0: 'valid' } },
    { uid: Array.from({ length: VOTE_LIST_OUTCOMES_MAX + 1 }, (_, i) => `vote-${i}`) },
    { uid: 'valid', status: 'ended' },
    { uids: 'valid' },
  ])('rejects a malformed or unsupported outcomes query %j', async (query) => {
    await controller.getVoteOutcomes(request(query), res, next);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(getVoteOutcomes).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it.each([
    ['one id', 'vote-a', ['vote-a']],
    ['repeated ids, deduplicated in order', ['vote-b', 'vote-a', 'vote-b'], ['vote-b', 'vote-a']],
    [
      'the most ids allowed',
      Array.from({ length: VOTE_LIST_OUTCOMES_MAX }, (_, i) => `vote-${i}`),
      Array.from({ length: VOTE_LIST_OUTCOMES_MAX }, (_, i) => `vote-${i}`),
    ],
  ])('forwards %s and returns the outcomes', async (_case, uid, expected) => {
    const response = { outcomes: [{ uid: 'vote-a', state: 'final', tag: 'passed', tally: '3 Yes' }] };
    getVoteOutcomes.mockResolvedValue(response);
    const req = request({ uid });

    await controller.getVoteOutcomes(req, res, next);

    expect(getVoteOutcomes).toHaveBeenCalledWith(req, expected);
    expect(json).toHaveBeenCalledWith(response);
    expect(success).toHaveBeenCalledWith(req, 'get_vote_outcomes', undefined, {
      vote_count: expected.length,
      state_counts: { final: 1, held: 0, unavailable: 0 },
    });
    expect(next).not.toHaveBeenCalled();
  });

  it.each([21, 25, VOTE_LIST_OUTCOMES_MAX])('accepts %i repeated uid keys as parsed by the real Express query parser', async (count) => {
    const ids = Array.from({ length: count }, (_, i) => `vote-${i}`);
    getVoteOutcomes.mockResolvedValue({ outcomes: [] });
    const app = express();
    app.get('/outcomes', (req, response, nextFn) => controller.getVoteOutcomes(req, response, nextFn));
    const server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    try {
      const { port } = server.address() as AddressInfo;
      const response = await fetch(`http://127.0.0.1:${port}/outcomes?${ids.map((id) => `uid=${id}`).join('&')}`);
      expect(response.status).toBe(200);
      expect(getVoteOutcomes).toHaveBeenCalledWith(expect.anything(), ids);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('propagates a service failure via next(error)', async () => {
    const error = new MicroserviceError("Couldn't verify your access", 503, 'ACCESS_CHECK_UNAVAILABLE', { operation: 'get_vote_outcomes' });
    getVoteOutcomes.mockRejectedValue(error);

    await controller.getVoteOutcomes(request({ uid: 'vote-a' }), res, next);

    expect(next).toHaveBeenCalledWith(error);
    expect(json).not.toHaveBeenCalled();
  });
});

describe('VoteController reminders (#3769)', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const request = (params: Record<string, unknown>, body?: unknown) => ({ params, body, path: '/votes/vote-1/reminders' }) as unknown as Request;
  beforeEach(() => vi.resetAllMocks());

  describe('getVoteReminderRecipients', () => {
    it('rejects a missing uid without checking access or reading', async () => {
      await controller.getVoteReminderRecipients(request({ uid: ' ' }), res, next);
      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(assertVoteWrite).not.toHaveBeenCalled();
      expect(getVoteReminderRecipients).not.toHaveBeenCalled();
    });

    it('passes a write-gate rejection to next(error) without reading recipients', async () => {
      const forbidden = new MicroserviceError('You do not have access to manage this vote.', 403, 'FORBIDDEN', {});
      assertVoteWrite.mockRejectedValue(forbidden);
      await controller.getVoteReminderRecipients(request({ uid: 'vote-1' }), res, next);
      expect(next).toHaveBeenCalledWith(forbidden);
      expect(getVoteReminderRecipients).not.toHaveBeenCalled();
      expect(json).not.toHaveBeenCalled();
    });

    it('checks vote write access, then returns the recipient projection', async () => {
      const recipients = [{ uid: 'r-1', user_name: 'Avery Example' }];
      assertVoteWrite.mockResolvedValue(undefined);
      getVoteReminderRecipients.mockResolvedValue(recipients);
      const req = request({ uid: 'vote-1' });
      await controller.getVoteReminderRecipients(req, res, next);
      expect(assertVoteWrite).toHaveBeenCalledWith(req, 'vote-1', 'get_vote_reminder_recipients');
      expect(getVoteReminderRecipients).toHaveBeenCalledWith(req, 'vote-1');
      expect(json).toHaveBeenCalledWith(recipients);
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('getVoteSummaryPreview (#4830)', () => {
    it('rejects a missing uid without checking access or reading', async () => {
      await controller.getVoteSummaryPreview(request({ uid: ' ' }), res, next);
      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(assertVoteWrite).not.toHaveBeenCalled();
      expect(getVoteSummaryPreview).not.toHaveBeenCalled();
    });

    it('passes a write-gate rejection to next(error) without reading recipients', async () => {
      const forbidden = new MicroserviceError('You do not have access to manage this vote.', 403, 'FORBIDDEN', {});
      assertVoteWrite.mockRejectedValue(forbidden);
      await controller.getVoteSummaryPreview(request({ uid: 'vote-1' }), res, next);
      expect(next).toHaveBeenCalledWith(forbidden);
      expect(getVoteSummaryPreview).not.toHaveBeenCalled();
      expect(json).not.toHaveBeenCalled();
    });

    it('checks vote write access, then returns the preview and logs counts only', async () => {
      const preview = {
        ready: [{ uid: 'r-1', user_name: 'Avery Example', user_email: 'avery@acme-motors.example' }],
        missing_email: [{ uid: 'r-2', user_name: 'Blake Example' }],
        unique_email_count: 1,
        shared_email_voter_count: 0,
      };
      assertVoteWrite.mockResolvedValue(undefined);
      getVoteSummaryPreview.mockResolvedValue(preview);
      const req = request({ uid: 'vote-1' });
      await controller.getVoteSummaryPreview(req, res, next);
      expect(assertVoteWrite).toHaveBeenCalledWith(req, 'vote-1', 'get_vote_summary_preview');
      expect(getVoteSummaryPreview).toHaveBeenCalledWith(req, 'vote-1');
      expect(json).toHaveBeenCalledWith(preview);
      expect(success).toHaveBeenCalledWith(req, 'get_vote_summary_preview', undefined, {
        vote_uid: 'vote-1',
        ready_count: 1,
        missing_email_count: 1,
        unique_email_count: 1,
      });
      expect(JSON.stringify(success.mock.calls)).not.toContain('@acme-motors.example');
      expect(next).not.toHaveBeenCalled();
    });

    it('passes a not-ended conflict from the service to next(error)', async () => {
      const conflict = new ConflictError('This vote has not closed yet.', 'VOTE_SUMMARY_NOT_ENDED', {});
      assertVoteWrite.mockResolvedValue(undefined);
      getVoteSummaryPreview.mockRejectedValue(conflict);
      await controller.getVoteSummaryPreview(request({ uid: 'vote-1' }), res, next);
      expect(next).toHaveBeenCalledWith(conflict);
      expect(json).not.toHaveBeenCalled();
    });
  });

  describe('sendVoteReminders', () => {
    it.each([
      undefined,
      {},
      { recipient_ids: [] },
      { recipient_ids: 'r-1' },
      { recipient_ids: ['r-1', ''] },
      { recipient_ids: ['r-1', ' '] },
      { recipient_ids: [42] },
    ])('rejects an invalid body %j without proxying', async (body) => {
      await controller.sendVoteReminders(request({ uid: 'vote-1' }, body), res, next);
      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(sendVoteReminders).not.toHaveBeenCalled();
      expect(json).not.toHaveBeenCalled();
    });

    it('rejects a missing uid', async () => {
      await controller.sendVoteReminders(request({ uid: '' }, { recipient_ids: ['r-1'] }), res, next);
      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(sendVoteReminders).not.toHaveBeenCalled();
    });

    it('deduplicates the recipient IDs and returns the recipient count', async () => {
      sendVoteReminders.mockResolvedValue({ recipient_count: 2 });
      const req = request({ uid: 'vote-1' }, { recipient_ids: ['r-1', 'r-2', 'r-1'] });
      await controller.sendVoteReminders(req, res, next);
      expect(sendVoteReminders).toHaveBeenCalledWith(req, 'vote-1', ['r-1', 'r-2']);
      expect(json).toHaveBeenCalledWith({ recipient_count: 2 });
      expect(next).not.toHaveBeenCalled();
    });

    it('propagates an upstream failure via next(error)', async () => {
      const upstream = new MicroserviceError('poll is not active', 400, 'BAD_REQUEST', {});
      sendVoteReminders.mockRejectedValue(upstream);
      await controller.sendVoteReminders(request({ uid: 'vote-1' }, { recipient_ids: ['r-1'] }), res, next);
      expect(next).toHaveBeenCalledWith(upstream);
      expect(json).not.toHaveBeenCalled();
    });
  });
});

describe('VoteController voters (#3911)', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const request = (params: Record<string, unknown>) => ({ params, path: '/votes/vote-1/voters' }) as unknown as Request;
  beforeEach(() => vi.resetAllMocks());

  it.each([' ', '', undefined])('rejects an invalid uid (%j) without checking access or reading', async (uid) => {
    await controller.getVoteVoters(request({ uid }), res, next);
    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(assertVoteWrite).not.toHaveBeenCalled();
    expect(getVoteVoters).not.toHaveBeenCalled();
  });

  it('passes a 403 write-gate rejection to next(error) without reading voters — voters without writer included (AC-3)', async () => {
    const forbidden = new MicroserviceError('You do not have access to manage this vote.', 403, 'FORBIDDEN', {});
    assertVoteWrite.mockRejectedValue(forbidden);
    await controller.getVoteVoters(request({ uid: 'vote-1' }), res, next);
    expect(next).toHaveBeenCalledWith(forbidden);
    expect(getVoteVoters).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it('passes a 503 access-check failure to next(error) without reading voters', async () => {
    const unavailable = new MicroserviceError('Access check unavailable', 503, 'ACCESS_CHECK_UNAVAILABLE', {});
    assertVoteWrite.mockRejectedValue(unavailable);
    await controller.getVoteVoters(request({ uid: 'vote-1' }), res, next);
    expect(next).toHaveBeenCalledWith(unavailable);
    expect(getVoteVoters).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it('checks vote write access, then returns the voter list and logs the count only (AC-1)', async () => {
    const voters = [{ uid: 'b-1', user_name: 'Avery Example', user_email: 'avery@acme-motors.example', status: VoteVoterStatus.VOTED }];
    assertVoteWrite.mockResolvedValue(undefined);
    getVoteVoters.mockResolvedValue(voters);
    const req = request({ uid: 'vote-1' });
    await controller.getVoteVoters(req, res, next);
    expect(assertVoteWrite).toHaveBeenCalledWith(req, 'vote-1', 'get_vote_voters');
    expect(assertVoteWrite.mock.invocationCallOrder[0]).toBeLessThan(getVoteVoters.mock.invocationCallOrder[0]);
    expect(getVoteVoters).toHaveBeenCalledWith(req, 'vote-1');
    expect(json).toHaveBeenCalledWith(voters);
    expect(success).toHaveBeenCalledWith(req, 'get_vote_voters', undefined, { vote_uid: 'vote-1', voter_count: 1 });
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 200 with the participation-only rows of a pseudo-anonymous vote (#3916)', async () => {
    const voters = [
      { user_name: 'Avery Example', user_org_name: 'Acme Motors', status: 'pending' },
      { user_name: 'Blake Example', user_org_name: 'Acme Motors', status: 'responded' },
    ];
    assertVoteWrite.mockResolvedValue(undefined);
    getVoteVoters.mockResolvedValue(voters);
    const req = request({ uid: 'vote-1' });
    await controller.getVoteVoters(req, res, next);
    expect(assertVoteWrite.mock.invocationCallOrder[0]).toBeLessThan(getVoteVoters.mock.invocationCallOrder[0]);
    expect(json).toHaveBeenCalledWith(voters);
    expect(success).toHaveBeenCalledWith(req, 'get_vote_voters', undefined, { vote_uid: 'vote-1', voter_count: 2 });
    expect(next).not.toHaveBeenCalled();
  });

  it('passes the service draft refusal to next(error) unchanged (AC-2)', async () => {
    const refusal = new ConflictError('This vote is still a draft.', VOTE_VOTERS_DRAFT, {});
    assertVoteWrite.mockResolvedValue(undefined);
    getVoteVoters.mockRejectedValue(refusal);
    await controller.getVoteVoters(request({ uid: 'vote-1' }), res, next);
    expect(next).toHaveBeenCalledWith(refusal);
    expect(json).not.toHaveBeenCalled();
  });
});

describe('VoteController results (#4330)', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const request = (params: Record<string, unknown>) => ({ params, path: '/votes/vote-1/results' }) as unknown as Request;
  beforeEach(() => vi.resetAllMocks());

  it.each([true, false])('resolves vote write access first and passes canWrite=%s to the service', async (canWrite) => {
    const results = { poll_results: [], comment_results: [], num_votes_cast: 0 };
    hasVoteWrite.mockResolvedValue(canWrite);
    getVoteResults.mockResolvedValue(results);
    const req = request({ uid: 'vote-1' });

    await controller.getVoteResults(req, res, next);

    expect(hasVoteWrite).toHaveBeenCalledWith(req, 'vote-1', 'get_vote_results');
    expect(hasVoteWrite.mock.invocationCallOrder[0]).toBeLessThan(getVoteResults.mock.invocationCallOrder[0]);
    expect(getVoteResults).toHaveBeenCalledWith(req, 'vote-1', { canWrite });
    expect(json).toHaveBeenCalledWith(results);
    expect(success).toHaveBeenCalledWith(req, 'get_vote_results', undefined, expect.objectContaining({ vote_uid: 'vote-1', can_write: canWrite }));
    expect(next).not.toHaveBeenCalled();
  });

  it('passes an access-check outage to next(error) without reading results', async () => {
    const unavailable = new MicroserviceError("Couldn't verify your access to this vote right now. Please try again.", 503, 'ACCESS_CHECK_UNAVAILABLE', {});
    hasVoteWrite.mockRejectedValue(unavailable);

    await controller.getVoteResults(request({ uid: 'vote-1' }), res, next);

    expect(next).toHaveBeenCalledWith(unavailable);
    expect(getVoteResults).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it("passes the service's non-writer 403 to next(error) unchanged", async () => {
    const forbidden = new MicroserviceError('Results are available after the vote closes.', 403, 'FORBIDDEN', {});
    hasVoteWrite.mockResolvedValue(false);
    getVoteResults.mockRejectedValue(forbidden);

    await controller.getVoteResults(request({ uid: 'vote-1' }), res, next);

    expect(next).toHaveBeenCalledWith(forbidden);
    expect(json).not.toHaveBeenCalled();
  });
});

describe('VoteController own ballot (#4331)', () => {
  const controller = new VoteController();
  const VOTE_UID = 'v0000000-0000-0000-0000-00000000c401';
  const RESPONSE_UID = 'vr000000-0000-0000-0000-00000000c401';
  const answers = [{ question_id: 'q-1', choice_ids: ['c-yes'] }];
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn(() => ({ send }));
  const set = vi.fn();
  const res = { json, status, set } as unknown as Response;
  const next = vi.fn();
  beforeEach(() => vi.resetAllMocks());

  describe('getMyVoteBallot', () => {
    it("returns the caller's ballot", async () => {
      const ballot = { vote_response_uid: RESPONSE_UID, vote_uid: VOTE_UID, abstained: false, poll_answers: [], comment_responses: [] };
      getMyVoteBallot.mockResolvedValue(ballot);
      const req = { params: { uid: VOTE_UID } } as unknown as Request;

      await controller.getMyVoteBallot(req, res, next);

      expect(getMyVoteBallot).toHaveBeenCalledWith(req, VOTE_UID, { onEtag: expect.any(Function) });
      expect(json).toHaveBeenCalledWith(ballot);
      expect(next).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled();
    });

    it("returns the ballot's revision as the ETag and refuses browser caching of the body", async () => {
      const ballot = { vote_response_uid: RESPONSE_UID, vote_uid: VOTE_UID, abstained: false, poll_answers: [], comment_responses: [] };
      getMyVoteBallot.mockImplementation(async (_req: Request, _uid: string, options: { onEtag: (etag: string) => void }) => {
        options.onEtag('0');
        return ballot;
      });

      await controller.getMyVoteBallot({ params: { uid: VOTE_UID } } as unknown as Request, res, next);

      expect(set).toHaveBeenCalledWith('ETag', '0');
      expect(set).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(json).toHaveBeenCalledWith(ballot);
    });

    it('responds 404 when the caller has no submitted ballot', async () => {
      getMyVoteBallot.mockResolvedValue(null);

      await controller.getMyVoteBallot({ params: { uid: VOTE_UID } } as unknown as Request, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ResourceNotFoundError));
      expect(json).not.toHaveBeenCalled();
    });

    it('rejects a blank vote uid without reading the ballot', async () => {
      await controller.getMyVoteBallot({ params: { uid: ' ' }, path: '/votes/%20/my-ballot' } as unknown as Request, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(getMyVoteBallot).not.toHaveBeenCalled();
    });
  });

  describe('getMyWouldEndVote', () => {
    it.each([true, false])('returns { would_end_vote: %s }', async (wouldEndVote) => {
      getMyWouldEndVote.mockResolvedValue(wouldEndVote);
      const req = { params: { uid: VOTE_UID } } as unknown as Request;

      await controller.getMyWouldEndVote(req, res, next);

      expect(getMyWouldEndVote).toHaveBeenCalledWith(req, VOTE_UID);
      expect(json).toHaveBeenCalledWith({ would_end_vote: wouldEndVote });
      expect(next).not.toHaveBeenCalled();
    });

    it('rejects a blank vote uid without reading upstream', async () => {
      await controller.getMyWouldEndVote({ params: { uid: ' ' }, path: '/votes/%20/my-response/would-end-vote' } as unknown as Request, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(getMyWouldEndVote).not.toHaveBeenCalled();
    });

    it('forwards service errors to next', async () => {
      const error = new MicroserviceError('synthetic upstream failure', 502, 'UPSTREAM_ERROR', {});
      getMyWouldEndVote.mockRejectedValue(error);

      await controller.getMyWouldEndVote({ params: { uid: VOTE_UID } } as unknown as Request, res, next);

      expect(next).toHaveBeenCalledWith(error);
      expect(json).not.toHaveBeenCalled();
    });
  });

  describe('createVoteResponse (shared validation unchanged)', () => {
    const request = (body: unknown) => ({ params: {}, body }) as unknown as Request;

    it('forwards the ballot without inventing comment_responses', async () => {
      const req = request({ vote_uid: VOTE_UID, vote_response_uid: RESPONSE_UID, abstain: false, user_vote_content: answers });

      await controller.createVoteResponse(req, res, next);

      expect(createVoteResponse).toHaveBeenCalledWith(req, {
        vote_uid: VOTE_UID,
        vote_response_uid: RESPONSE_UID,
        abstain: false,
        user_vote_content: answers,
        comment_responses: undefined,
      });
      expect(status).toHaveBeenCalledWith(204);
    });

    it('rejects an answer with no choices', async () => {
      await controller.createVoteResponse(
        request({ vote_uid: VOTE_UID, vote_response_uid: RESPONSE_UID, abstain: false, user_vote_content: [{ question_id: 'q-1' }] }),
        res,
        next
      );

      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(createVoteResponse).not.toHaveBeenCalled();
    });
  });

  describe('updateMyVoteResponse (#4723)', () => {
    const request = (body: unknown, uid = VOTE_UID, headers: Record<string, string> = {}) =>
      ({ params: { uid }, body, get: (name: string) => headers[name] }) as unknown as Request;
    const comments = [{ prompt_id: 'p-1', comment_text: 'Changed my mind' }];

    it('forwards the validated ballot for the route vote and responds 204', async () => {
      const req = request({ abstain: false, user_vote_content: answers, comment_responses: comments, vote_response_uid: 'someone-else' });

      await controller.updateMyVoteResponse(req, res, next);

      // Only allowlisted fields cross the boundary: a client-sent response uid is dropped.
      expect(updateMyVoteResponse).toHaveBeenCalledWith(req, VOTE_UID, { abstain: false, user_vote_content: answers, comment_responses: comments }, undefined);
      expect(status).toHaveBeenCalledWith(204);
      expect(next).not.toHaveBeenCalled();
    });

    it('drops answers when abstaining and keeps an empty comment list so stored comments are cleared', async () => {
      const req = request({ abstain: true, user_vote_content: answers, comment_responses: [] });

      await controller.updateMyVoteResponse(req, res, next);

      expect(updateMyVoteResponse).toHaveBeenCalledWith(req, VOTE_UID, { abstain: true, comment_responses: [] }, undefined);
    });

    it('forwards the caller If-Match so a ballot changed since it was read is refused upstream', async () => {
      const req = request({ abstain: true }, VOTE_UID, { 'If-Match': '3' });

      await controller.updateMyVoteResponse(req, res, next);

      expect(updateMyVoteResponse).toHaveBeenCalledWith(req, VOTE_UID, { abstain: true, comment_responses: undefined }, '3');
    });

    it.each([undefined, 'true', 1])('rejects a non-boolean abstain (%s) without calling the service', async (abstain) => {
      await controller.updateMyVoteResponse(request({ abstain, user_vote_content: answers }), res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(updateMyVoteResponse).not.toHaveBeenCalled();
    });

    it('rejects a blank vote uid without calling the service', async () => {
      await controller.updateMyVoteResponse({ params: { uid: ' ' }, body: { abstain: true }, path: '/votes/%20/my-response' } as unknown as Request, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
      expect(updateMyVoteResponse).not.toHaveBeenCalled();
    });

    it('forwards an upstream 409 to the error handler unchanged', async () => {
      const conflict = new MicroserviceError('this poll does not allow changing a submitted vote', 409, 'CONFLICT', {});
      updateMyVoteResponse.mockRejectedValue(conflict);

      await controller.updateMyVoteResponse(request({ abstain: false, user_vote_content: answers }), res, next);

      expect(next).toHaveBeenCalledWith(conflict);
      expect(status).not.toHaveBeenCalled();
    });
  });
});

describe('VoteController getVoteById writer decoration (#4140)', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const set = vi.fn();
  const res = { json, set } as unknown as Response;
  const next = vi.fn();
  const request = (query: Record<string, unknown>) => ({ params: { uid: 'vote-1' }, query }) as unknown as Request;

  beforeEach(() => {
    vi.clearAllMocks();
    getVoteById.mockResolvedValue({ uid: 'vote-1', name: 'Budget', project_uid: 'p1' });
  });

  it('asks for vote#writer only when include_writer=true', async () => {
    await controller.getVoteById(request({ include_writer: 'true' }), res, next);
    expect(getVoteById).toHaveBeenCalledWith(expect.anything(), 'vote-1', { includeProject: true, includeWriter: true, onEtag: expect.any(Function) });
  });

  it('skips the writer lookup by default so polling and existing callers pay nothing extra', async () => {
    await controller.getVoteById(request({}), res, next);
    expect(getVoteById).toHaveBeenCalledWith(expect.anything(), 'vote-1', { includeProject: true, includeWriter: false, onEtag: expect.any(Function) });
    expect(json).toHaveBeenCalledWith(expect.objectContaining({ uid: 'vote-1' }));
    expect(set).not.toHaveBeenCalled();
  });

  it("returns the vote's revision as the ETag and refuses browser caching of the body", async () => {
    getVoteById.mockImplementationOnce(async (_req: Request, _uid: string, options: { onEtag: (etag: string) => void }) => {
      options.onEtag('7');
      return { uid: 'vote-1', name: 'Budget', project_uid: 'p1' };
    });

    await controller.getVoteById(request({}), res, next);

    expect(set).toHaveBeenCalledWith('ETag', '7');
    expect(set).toHaveBeenCalledWith('Cache-Control', 'no-store');
  });
});

describe('VoteController updateVote If-Match', () => {
  const controller = new VoteController();
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const request = (headers: Record<string, string> = {}) =>
    ({ params: { uid: 'vote-1' }, body: { name: 'Budget' }, get: (name: string) => headers[name] }) as unknown as Request;

  beforeEach(() => {
    vi.clearAllMocks();
    updateVoteSvc.mockResolvedValue({ uid: 'vote-1', name: 'Budget', project_uid: 'p1' });
  });

  it('forwards the caller If-Match so a vote changed since it was read is refused upstream', async () => {
    const req = request({ 'If-Match': '0' });

    await controller.updateVote(req, res, next);

    expect(updateVoteSvc).toHaveBeenCalledWith(req, 'vote-1', expect.objectContaining({ name: 'Budget' }), '0');
  });

  it('sends no If-Match when the caller sent none, so the update stays unconditional', async () => {
    const req = request();

    await controller.updateVote(req, res, next);

    expect(updateVoteSvc).toHaveBeenCalledWith(req, 'vote-1', expect.objectContaining({ name: 'Budget' }), undefined);
  });
});

describe('VoteController endVote (#4143)', () => {
  const json = vi.fn();
  const res = { json } as unknown as Response;
  const next = vi.fn();
  const controller = new VoteController();
  const req = (uid: string): Request =>
    ({ params: { uid }, oidc: { user: { sub: 'auth0|synthetic', email: 'avery@acme-motors.example' } } }) as unknown as Request;

  beforeEach(() => vi.clearAllMocks());

  it('ends the vote and returns the upstream vote', async () => {
    endVoteSvc.mockResolvedValue({ uid: 'vote-1', status: 'ended' });
    const request = req('vote-1');

    await controller.endVote(request, res, next);

    expect(endVoteSvc).toHaveBeenCalledWith(request, 'vote-1');
    expect(json).toHaveBeenCalledWith({ uid: 'vote-1', status: 'ended' });
    expect(next).not.toHaveBeenCalled();
  });

  it('logs the vote uid only, never the caller subject, name or email', async () => {
    endVoteSvc.mockResolvedValue({ uid: 'vote-1', status: 'ended' });

    await controller.endVote(req('vote-1'), res, next);

    expect(success).toHaveBeenCalledWith(expect.anything(), 'end_vote', undefined, { vote_uid: 'vote-1' });
    // The first argument is the request itself (which the real logger whitelists); only the logged metadata matters here.
    expect(JSON.stringify(success.mock.calls.map(([, , , metadata]) => metadata))).not.toContain('acme-motors');
    expect(JSON.stringify(success.mock.calls.map(([, , , metadata]) => metadata))).not.toContain('synthetic');
  });

  it('rejects a missing uid without calling the service', async () => {
    await controller.endVote(req(''), res, next);

    expect(next).toHaveBeenCalledWith(expect.any(ServiceValidationError));
    expect(endVoteSvc).not.toHaveBeenCalled();
  });

  it.each([
    ['writer gate', new MicroserviceError('You do not have access to manage this vote.', 403, 'FORBIDDEN', {})],
    ['vote not started', new MicroserviceError('poll has not started', 409, 'CONFLICT', {})],
    ['past its end time', new MicroserviceError('poll is already past its scheduled end time', 400, 'BAD_REQUEST', {})],
  ])('passes the %s failure through via next(error)', async (_label, upstream) => {
    endVoteSvc.mockRejectedValue(upstream);

    await controller.endVote(req('vote-1'), res, next);

    expect(next).toHaveBeenCalledWith(upstream);
    expect(json).not.toHaveBeenCalled();
  });
});
