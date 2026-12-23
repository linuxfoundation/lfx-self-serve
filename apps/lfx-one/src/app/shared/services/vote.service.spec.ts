// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  RECENTLY_OPENED_VOTE_TTL_MS,
  VOTE_DELETE_ENDED,
  VOTE_CREATE_COMPLETED_AT_HEADER,
  VOTE_FGA_TUPLE_PROPAGATION_GRACE_MS,
  VOTE_SPECULATIVE_DELETE_RETRY_DELAY_MS,
} from '@lfx-one/shared/constants';
import { IndexedVoteResponseStatus, PollStatus, PollType, VoteSort } from '@lfx-one/shared/enums';
import { defer, finalize, of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PendingActionsService } from './pending-actions.service';
import { VoteService } from './vote.service';

import type { CreateVoteRequest, ExtendVoteRequest, Vote, VoteLinkResponseRequest } from '@lfx-one/shared/interfaces';

function buildVote(overrides: Partial<Vote> = {}): Vote {
  return {
    uid: 'vote-1',
    name: 'Board ballot',
    end_time: '2026-04-01T00:00:00Z',
    status: PollStatus.DISABLED,
    project_uid: 'project-1',
    ...overrides,
  };
}

const CREATE_STAMP = 1_750_000_000_000;

/** The BFF create response as beginSpeculativeCreate observes it: body plus the grace-hint stamp header. */
function createResponse(vote: Vote, stamp: number | null = CREATE_STAMP): HttpResponse<Vote> {
  const headers = stamp === null ? new HttpHeaders() : new HttpHeaders({ [VOTE_CREATE_COMPLETED_AT_HEADER]: String(stamp) });
  return new HttpResponse<Vote>({ body: vote, headers });
}

/** The BFF vote detail as the cached read observes it: body plus the vote's ETag header when there is one. */
function detailResponse(vote: Vote, etag?: string): HttpResponse<Vote> {
  return new HttpResponse<Vote>({ body: vote, headers: etag === undefined ? new HttpHeaders() : new HttpHeaders({ ETag: etag }) });
}

describe('VoteService', () => {
  let service: VoteService;
  let http: { get: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };

  let invalidatePendingActions: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    http = { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() };
    invalidatePendingActions = vi.fn();

    TestBed.configureTestingModule({
      providers: [VoteService, { provide: HttpClient, useValue: http }, { provide: PendingActionsService, useValue: { invalidate: invalidatePendingActions } }],
    });

    service = TestBed.inject(VoteService);
  });

  it('serves an uncached vote read per subscription, never touching the detail cache', () => {
    http.get.mockImplementation(() => of({ uid: 'v1' }));

    service.getVoteDetail('v1', { uncached: true }).subscribe();
    service.getVoteDetail('v1', { uncached: true }).subscribe();

    expect(http.get).toHaveBeenCalledTimes(2);
    service.getVoteDetail('v1').subscribe();
    service.getVoteDetail('v1').subscribe();
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('cancels an uncached vote read when its subscriber leaves', () => {
    const teardown = vi.fn();
    http.get.mockImplementation(() => defer(() => new Subject<Vote>().pipe(finalize(teardown))));

    service.getVoteDetail('v1', { uncached: true }).subscribe().unsubscribe();

    expect(teardown).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'Synthetic Board'])('requests only parent/group summary parameters and preserves the response: %s', (group) => {
    const result = { active_votes: 30, closing_soon: 4, as_of: '2026-10-09T12:00:00Z' };
    http.get.mockReturnValue(of(result));
    const next = vi.fn();
    service.getVotesSummaryByProject('synthetic-project', group).subscribe(next);
    const [url, options] = http.get.mock.calls[0];
    expect(url).toBe('/api/votes/summary');
    expect(options.params.keys().sort()).toEqual(group ? ['group', 'parent'] : ['parent']);
    expect(options.params.get('parent')).toBe('project:synthetic-project');
    expect(options.params.get('group')).toBe(group ?? null);
    expect(next).toHaveBeenCalledWith(result);
  });

  it.each([
    [
      ['Board A', ' Board B ', 'Board A'],
      ['Board A', 'Board B'],
    ],
    [[' ', ''], []],
    [' Synthetic Board ', ['Synthetic Board']],
  ])('sends one repeated summary group param per normalized name (#6781): %j', (group, expected) => {
    http.get.mockReturnValue(of({ active_votes: 0, closing_soon: 0, as_of: '2026-10-09T12:00:00Z', below_quorum_closing_soon: [] }));
    service.getVotesSummaryByProject('synthetic-project', group).subscribe();
    const [, options] = http.get.mock.calls[0];
    expect(options.params.getAll('group') ?? []).toEqual(expected);
    expect(options.params.get('parent')).toBe('project:synthetic-project');
  });

  it.each([new HttpErrorResponse({ status: 503, error: { message: 'Synthetic private upstream detail' } }), new Error('Synthetic network failure')])(
    'logs only the summary failure status once and propagates the original error: %s',
    (failure) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        http.get.mockReturnValue(throwError(() => failure));
        const error = vi.fn();
        const next = vi.fn();
        service.getVotesSummaryByProject('synthetic-project').subscribe({ next, error });
        expect(next).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledExactlyOnceWith(failure);
        expect(log).toHaveBeenCalledExactlyOnceWith('Failed to load vote summary', {
          status: failure instanceof HttpErrorResponse ? failure.status : undefined,
        });
      } finally {
        log.mockRestore();
      }
    }
  );

  it.each([
    { search: undefined, group: undefined, pollType: undefined, keys: ['parent'] },
    { search: ' ', group: '', pollType: null, keys: ['parent'] },
    { search: ' Steering ', group: 'Synthetic Board', pollType: undefined, keys: ['group', 'name', 'parent'] },
    { search: undefined, group: 'Synthetic Board', pollType: PollType.CONDORCET_IRV, keys: ['group', 'parent', 'poll_type'] },
  ])('requests only parent/name/group/poll_type status-count parameters and preserves the response: %j', ({ search, group, pollType, keys }) => {
    const result = { all: 5, active: 2, disabled: 0, ended: 3 };
    http.get.mockReturnValue(of(result));
    const next = vi.fn();
    service.getVoteStatusCountsByProject('synthetic-project', search, group, pollType).subscribe(next);
    const [url, options] = http.get.mock.calls[0];
    expect(url).toBe('/api/votes/status-counts');
    expect(options.params.keys().sort()).toEqual(keys);
    expect(options.params.get('parent')).toBe('project:synthetic-project');
    expect(options.params.get('name')).toBe(search?.trim() || null);
    expect(options.params.get('group')).toBe(group || null);
    expect(options.params.get('poll_type')).toBe(pollType ?? null);
    expect(next).toHaveBeenCalledWith(result);
  });

  it('requests reconciliation metadata only for explicitly supplied close IDs and preserves it', () => {
    const result = { all: 1, active: 1, disabled: 0, ended: 0, indexed_statuses: { 'closed-a': PollStatus.ACTIVE } };
    http.get.mockReturnValue(of(result));
    const next = vi.fn();
    service.getVoteStatusCountsByProject('synthetic-project', undefined, undefined, undefined, ['closed-a', 'closed-b']).subscribe(next);
    expect(http.get.mock.calls[0][1].params.getAll('closed_vote_uid')).toEqual(['closed-a', 'closed-b']);
    expect(next).toHaveBeenCalledWith(result);
  });

  it.each([
    { group: ['Synthetic Board'], expected: ['Synthetic Board'] },
    { group: ['Synthetic Board', ' Synthetic TSC ', 'Synthetic Board', ' '], expected: ['Synthetic Board', 'Synthetic TSC'] },
    { group: [] as string[], expected: [] },
  ])('sends one group param per normalized status-count group (#6971): %j', ({ group, expected }) => {
    http.get.mockReturnValue(of({ all: 0, active: 0, disabled: 0, ended: 0 }));
    service.getVoteStatusCountsByProject('synthetic-project', undefined, group).subscribe();
    const [, options] = http.get.mock.calls[0];
    expect(options.params.getAll('group') ?? []).toEqual(expected);
    expect(options.params.get('parent')).toBe('project:synthetic-project');
  });

  it.each([new HttpErrorResponse({ status: 503, error: { message: 'Synthetic private upstream detail' } }), new Error('Synthetic network failure')])(
    'logs only the status-count failure status once and propagates the original error: %s',
    (failure) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      try {
        http.get.mockReturnValue(throwError(() => failure));
        const error = vi.fn();
        const next = vi.fn();
        service.getVoteStatusCountsByProject('synthetic-project').subscribe({ next, error });
        expect(next).not.toHaveBeenCalled();
        expect(error).toHaveBeenCalledExactlyOnceWith(failure);
        expect(log).toHaveBeenCalledExactlyOnceWith('Failed to load vote status counts', {
          status: failure instanceof HttpErrorResponse ? failure.status : undefined,
        });
      } finally {
        log.mockRestore();
      }
    }
  );

  it('sends one uid param per vote for list outcomes (#6221)', () => {
    const result = { outcomes: [{ uid: 'closed-a', state: 'final', tag: 'passed', tally: '3 Yes' }] };
    http.get.mockReturnValue(of(result));
    const next = vi.fn();
    service.getVoteOutcomes(['closed-a', 'closed-b']).subscribe(next);
    const [url, options] = http.get.mock.calls[0];
    expect(url).toBe('/api/votes/outcomes');
    expect(options.params.keys()).toEqual(['uid']);
    expect(options.params.getAll('uid')).toEqual(['closed-a', 'closed-b']);
    expect(next).toHaveBeenCalledWith(result);
  });

  it('logs only the list-outcome failure status and propagates the original error (#6221)', () => {
    const failure = new HttpErrorResponse({ status: 503, error: { message: 'Synthetic private upstream detail' } });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      http.get.mockReturnValue(throwError(() => failure));
      const error = vi.fn();
      service.getVoteOutcomes(['closed-a']).subscribe({ error });
      expect(error).toHaveBeenCalledExactlyOnceWith(failure);
      expect(log).toHaveBeenCalledExactlyOnceWith('Failed to load vote outcomes', { status: 503 });
    } finally {
      log.mockRestore();
    }
  });

  it.each([undefined, false, true])('adds only the optional closing flag and forwards authoritative totals: %s', (closingOnly) => {
    const result = { data: [], total_records: 0 };
    http.get.mockReturnValue(of(result));
    const next = vi.fn();
    service
      .getVotesByProjectPaginated('synthetic-project', 25, 'offset:25', 'Board', ['status:active', 'committee_name:Synthetic Board'], closingOnly)
      .subscribe(next);
    const [url, options] = http.get.mock.calls[0];
    expect(url).toBe('/api/votes');
    expect(options.params.get('closing_soon')).toBe(closingOnly === undefined ? null : String(closingOnly));
    expect(options.params.get('parent')).toBe('project:synthetic-project');
    expect(options.params.get('page_size')).toBe('25');
    expect(options.params.get('page_token')).toBe('offset:25');
    expect(options.params.get('name')).toBe('Board');
    expect(options.params.getAll('filters')).toEqual(['status:active', 'committee_name:Synthetic Board']);
    expect(options.params.has('sort')).toBe(false);
    expect(next).toHaveBeenCalledWith(result);
  });

  it.each([undefined, VoteSort.CLOSING_LATEST])('sends the sort param only when one is given: %s', (sort) => {
    http.get.mockReturnValue(of({ data: [] }));

    service.getVotesByProjectPaginated('synthetic-project', 10, undefined, undefined, undefined, undefined, sort).subscribe();

    const [, options] = http.get.mock.calls[0];
    expect(options.params.get('sort')).toBe(sort ?? null);
  });

  it.each([undefined, [], ['committee_name:Synthetic Board', 'committee_name:Synthetic TSC']])(
    'appends each filters_or clause on the list and count requests only when given (#6971): %j',
    (filtersOr) => {
      http.get.mockReturnValue(of({ data: [], count: 0 }));
      service.getVotesByProjectPaginated('synthetic-project', 10, undefined, undefined, ['status:active'], undefined, undefined, filtersOr).subscribe();
      service.getVotesCountByProject('synthetic-project', undefined, ['status:active'], filtersOr).subscribe();
      for (const [url, options] of http.get.mock.calls) {
        expect(['/api/votes', '/api/votes/count']).toContain(url);
        expect(options.params.getAll('filters')).toEqual(['status:active']);
        expect(options.params.getAll('filters_or') ?? []).toEqual(filtersOr ?? []);
      }
      expect(http.get).toHaveBeenCalledTimes(2);
    }
  );

  it.each([true, false])('requests the opt-in envelope and preserves personal-feed completeness: %s', (complete) => {
    const result = { votes: [buildVote()], complete };
    http.get.mockReturnValue(of(result));
    const next = vi.fn();

    service.getMyVotes().subscribe(next);

    const [url, options] = http.get.mock.calls[0];
    expect(url).toBe('/api/votes/my-votes');
    expect(options.params.keys()).toEqual(['include_status']);
    expect(options.params.get('include_status')).toBe('true');
    expect(next).toHaveBeenCalledExactlyOnceWith(result);
  });

  it.each([false, true])('keeps legacy array rows without treating their totals as complete (empty: %s)', (empty) => {
    const votes = empty ? [] : [buildVote()];
    http.get.mockReturnValue(of(votes));
    const next = vi.fn();

    service.getMyVotes().subscribe(next);

    expect(next).toHaveBeenCalledExactlyOnceWith({ votes, complete: false });
  });

  it('propagates personal-feed HTTP failures instead of reporting confirmed empty success', () => {
    const failure = new Error('Personal feed unavailable');
    http.get.mockReturnValue(throwError(() => failure));
    const next = vi.fn();
    const error = vi.fn();
    service.getMyVotes().subscribe({ next, error });
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(failure);
  });

  it('propagates vote-count HTTP failures instead of reporting a zero total (GH-4078)', () => {
    const failure = new HttpErrorResponse({ status: 503 });
    http.get.mockReturnValue(throwError(() => failure));
    const next = vi.fn();
    const error = vi.fn();
    service.getVotesCountByProject('p1').subscribe({ next, error });
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(failure);
  });

  // GH-2730: the carrier overlays a just-opened vote's known-active status over stale index rows
  // while the search index catches up. It must self-heal — evict on convergence, prune at the
  // TTL — or it would pin a stale 'active' over the fetched server value indefinitely.
  describe('recently-opened vote carrier', () => {
    it('passes rows through untouched (same array) when nothing was marked', () => {
      const votes = [buildVote({ uid: 'v1' }), buildVote({ uid: 'v2' })];

      expect(service.mergeRecentlyOpenedVotes(votes)).toBe(votes);
    });

    it('substitutes the known-active status for a marked vote whose index row is still stale', () => {
      service.markVoteOpened('v1');

      const votes = [buildVote({ uid: 'v1', status: PollStatus.DISABLED }), buildVote({ uid: 'v2' })];
      const merged = service.mergeRecentlyOpenedVotes(votes);

      expect(merged[0]).toMatchObject({ uid: 'v1', status: PollStatus.ACTIVE });
      // Rows the carrier does not cover keep their reference — the merge must not rebuild them.
      expect(merged[1]).toBe(votes[1]);
    });

    it('evicts the carried uid once a fetched row comes back active — the server value has converged', () => {
      service.markVoteOpened('v1');

      service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.ACTIVE, total_voting_request_invitations: 4 })]);

      // After eviction the carrier no longer overlays — a stale row would flow through unchanged.
      const merged = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.DISABLED })]);
      expect(merged[0].status).toBe(PollStatus.DISABLED);
    });

    it('keeps the uid in openedVoteUids after the carry is evicted (#7445)', () => {
      service.markVoteOpened('v1');
      service.evictRecentlyOpenedVote('v1');

      expect(service.getLiveRecentlyOpenedVotes().size).toBe(0);
      expect([...service.openedVoteUids()]).toEqual(['v1']);
    });

    it('lets a converged non-disabled row flow through and evicts the carry', () => {
      service.markVoteOpened('v1');

      // A just-opened vote can end early inside the TTL (ITX's EndPollIfAllResponded), so any
      // converged non-disabled status — not just `active` — is the server's truth and must not be
      // overlaid back to active.
      const converged = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.ENDED, total_voting_request_invitations: 4 })]);
      expect(converged[0].status).toBe(PollStatus.ENDED);

      // The carry was evicted on convergence — a subsequent stale row flows through unchanged.
      const after = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.DISABLED })]);
      expect(after[0].status).toBe(PollStatus.DISABLED);
    });

    it('keeps overlaying inside the TTL window', () => {
      vi.useFakeTimers();
      try {
        service.markVoteOpened('v1');
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS - 1);

        const merged = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.DISABLED })]);
        expect(merged[0].status).toBe(PollStatus.ACTIVE);
      } finally {
        vi.useRealTimers();
      }
    });

    it('prunes entries older than the TTL so an unconverged carrier cannot pin status indefinitely', () => {
      vi.useFakeTimers();
      try {
        service.markVoteOpened('v1');
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS + 1);

        const merged = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.DISABLED })]);
        expect(merged[0].status).toBe(PollStatus.DISABLED);
      } finally {
        vi.useRealTimers();
      }
    });

    it('getLiveRecentlyOpenedVotes returns only live entries and persists the prune', () => {
      vi.useFakeTimers();
      try {
        service.markVoteOpened('expired');
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS + 1);
        service.markVoteOpened('live');

        const live = service.getLiveRecentlyOpenedVotes();

        expect([...live.keys()]).toEqual(['live']);
        // The prune was written back — a second read does not resurrect the expired entry.
        expect(service.getLiveRecentlyOpenedVotes().size).toBe(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('evictRecentlyOpenedVote is a no-op for uids that are not carried', () => {
      expect(() => service.evictRecentlyOpenedVote('never-marked')).not.toThrow();
    });
  });

  // GH-4078: a vote inside either carrier window can't be trusted to report its electorate yet.
  describe('awaiting invitation count (GH-4078)', () => {
    it('reports nothing awaiting when no vote was marked', () => {
      expect(service.isAwaitingInvitationCount('v1')).toBe(false);
      expect(service.hasVotesAwaitingInvitationCount([buildVote({ uid: 'v1', status: PollStatus.ACTIVE })])).toBe(false);
    });

    it('treats a just-opened vote as awaiting until its carrier expires', () => {
      vi.useFakeTimers();
      try {
        service.markVoteOpened('v1');
        expect(service.isAwaitingInvitationCount('v1')).toBe(true);

        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS + 1);
        expect(service.isAwaitingInvitationCount('v1')).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('treats a just-created open vote as awaiting, but not a just-created draft', () => {
      service.markVoteCreated(buildVote({ uid: 'opened' }), true);
      service.markVoteCreated(buildVote({ uid: 'draft' }), false);

      expect(service.isAwaitingInvitationCount('opened')).toBe(true);
      expect(service.isAwaitingInvitationCount('draft')).toBe(false);
    });

    it('stops awaiting once a fetched row converges and evicts the carrier', () => {
      service.markVoteOpened('v1');
      service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.ACTIVE, total_voting_request_invitations: 4 })]);

      expect(service.isAwaitingInvitationCount('v1')).toBe(false);
    });

    it('does not reopen a just-opened vote as Active from a stale draft row after it was seen as Ended', () => {
      service.markVoteOpened('v1');
      service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.ENDED, total_voting_request_invitations: 0 })]);

      const merged = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.DISABLED })]);

      expect(merged[0].status).toBe(PollStatus.ENDED);
      expect(service.isAwaitingInvitationCount('v1')).toBe(true);

      // Re-opening the vote restarts the carrier, so a stale draft row is overlaid as Active again.
      service.markVoteOpened('v1');
      expect(service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.DISABLED })])[0].status).toBe(PollStatus.ACTIVE);
    });

    it('keeps the just-opened carrier while the index reports a non-draft status before its electorate', () => {
      service.markVoteOpened('v1');
      const merged = service.mergeRecentlyOpenedVotes([buildVote({ uid: 'v1', status: PollStatus.ENDED, total_voting_request_invitations: 0 })]);

      // The server status still wins; only eviction waits for the count.
      expect(merged[0].status).toBe(PollStatus.ENDED);
      expect(service.isAwaitingInvitationCount('v1')).toBe(true);
    });

    it('keeps the just-created carrier while the indexed row is open but has no electorate yet', () => {
      service.markVoteCreated(buildVote({ uid: 'new-vote' }), true);
      const serverRow = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE });

      expect(service.mergeRecentlyCreatedVotes([serverRow])).toEqual([serverRow]);
      expect(service.isAwaitingInvitationCount('new-vote')).toBe(true);
    });

    it('adopts a fetched Ended status so the retained carrier is not re-inserted as Active', () => {
      service.markVoteCreated(buildVote({ uid: 'new-vote', project_uid: 'p1' }), true);

      // All tab: the index already reports Ended, but no electorate yet — the carrier is retained.
      const ended = buildVote({ uid: 'new-vote', project_uid: 'p1', status: PollStatus.ENDED, total_voting_request_invitations: 0 });
      expect(service.mergeRecentlyCreatedVotes([ended], { projectUid: 'p1', statusFilter: null })).toEqual([ended]);
      expect(service.isAwaitingInvitationCount('new-vote')).toBe(true);

      // Active tab: the server no longer returns the ended vote, and the carrier must not put it back.
      expect(service.mergeRecentlyCreatedVotes([], { projectUid: 'p1', statusFilter: PollStatus.ACTIVE })).toEqual([]);
      // Ended tab: the carrier now inserts under the status the server reported.
      const endedTab = service.mergeRecentlyCreatedVotes([], { projectUid: 'p1', statusFilter: PollStatus.ENDED });
      expect(endedTab.map((vote) => [vote.uid, vote.status])).toEqual([['new-vote', PollStatus.ENDED]]);
    });

    it('counts a list as awaiting only for open rows still missing a positive electorate', () => {
      service.markVoteOpened('v1');

      expect(service.hasVotesAwaitingInvitationCount([buildVote({ uid: 'v1', status: PollStatus.ACTIVE, total_voting_request_invitations: 0 })])).toBe(true);
      expect(service.hasVotesAwaitingInvitationCount([buildVote({ uid: 'v1', status: PollStatus.ACTIVE, total_voting_request_invitations: 4 })])).toBe(false);
      expect(service.hasVotesAwaitingInvitationCount([buildVote({ uid: 'v1', status: PollStatus.DISABLED })])).toBe(false);
    });
  });

  // GH-4007: a just-created (including cloned) vote can be missing entirely from a fetched page
  // until the search index catches up — unlike the GH-2730 carrier above, there is no row to patch,
  // so the carrier must insert one. Self-heals the same way: evict on convergence, prune at the TTL.
  describe('recently-created vote carrier (GH-4007)', () => {
    it('passes rows through untouched (same array) when nothing was marked', () => {
      const votes = [buildVote({ uid: 'v1' }), buildVote({ uid: 'v2' })];

      expect(service.mergeRecentlyCreatedVotes(votes)).toBe(votes);
    });

    it('prepends a marked vote missing from the fetched page', () => {
      const created = buildVote({ uid: 'new-vote', name: 'Cloned ballot' });
      service.markVoteCreated(created, false);

      const votes = [buildVote({ uid: 'v1' })];
      const merged = service.mergeRecentlyCreatedVotes(votes);

      expect(merged).toEqual([created, votes[0]]);
    });

    it('evicts the carried uid once a fetched row reports a converged (non-disabled) status — the server row wins', () => {
      const created = buildVote({ uid: 'new-vote' });
      service.markVoteCreated(created, false);

      const serverRow = buildVote({ uid: 'new-vote', name: 'Indexed name', status: PollStatus.ACTIVE, total_voting_request_invitations: 4 });
      const merged = service.mergeRecentlyCreatedVotes([serverRow]);

      expect(merged).toEqual([serverRow]);
      // The carry was evicted on convergence — a later fetch missing the row does not re-insert it.
      const after = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
      expect(after.map((v) => v.uid)).toEqual(['other']);
    });

    it('keeps the carried (known-open) status when a fetched row on another tab/page is still stale Disabled', () => {
      // Regression: a present row no longer unconditionally evicted the carrier — a stale Disabled
      // row on a different tab (e.g. Draft) must not discard a known-open creation before the index
      // has actually converged, or returning to Active loses the vote.
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, true);

      const staleServerRow = buildVote({ uid: 'new-vote', name: 'Stale indexed name', status: PollStatus.DISABLED });
      const merged = service.mergeRecentlyCreatedVotes([staleServerRow]);

      expect(merged).toEqual([{ ...staleServerRow, status: PollStatus.ACTIVE }]);

      // Carrier is still live — a later fetch missing the row still re-inserts it.
      const after = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
      expect(after.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });

    // GH-4007 round 3 (Copilot/dealako/greptile-apps/cursor[bot]): the overlay above must not
    // re-badge a stale Disabled row outside the tab its carried status belongs to — a Draft-tab
    // fetch (statusFilter: DISABLED) can still return this uid's stale index row, and the lazy
    // table never re-filters returned rows, so overlaying Active here would violate the Draft tab.
    it('does not re-badge a present stale Disabled row to the carried status when it conflicts with the active status filter', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, true);

      const staleServerRow = buildVote({ uid: 'new-vote', name: 'Stale indexed name', status: PollStatus.DISABLED });
      const merged = service.mergeRecentlyCreatedVotes([staleServerRow], { statusFilter: PollStatus.DISABLED });

      expect(merged).toEqual([staleServerRow]);
    });

    it('still re-badges a present stale Disabled row when it matches the active status filter', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, true);

      const staleServerRow = buildVote({ uid: 'new-vote', name: 'Stale indexed name', status: PollStatus.DISABLED });
      const merged = service.mergeRecentlyCreatedVotes([staleServerRow], { statusFilter: PollStatus.ACTIVE });

      expect(merged).toEqual([{ ...staleServerRow, status: PollStatus.ACTIVE }]);
    });

    // GH-4007 round 4 (Copilot/dealako): mergeRecentlyCreatedVotes must run on the RAW fetched rows,
    // not on a row the opened-overlay has already rebadged to Active — otherwise the eviction check
    // (`vote.status !== DISABLED`) fires on the optimistic status while the index is still actually
    // lagging, discarding the carrier before it ever converges for real.
    it('does not evict the created carrier when the raw row is still Disabled, even if an opened-overlay would rebadge it first', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, true);
      service.markVoteOpened('new-vote');

      const staleServerRow = buildVote({ uid: 'new-vote', name: 'Stale indexed name', status: PollStatus.DISABLED });

      // Correct order: created-merge sees the raw Disabled row and keeps the carrier; the
      // opened-overlay runs after, on the already-correct Active result.
      const correctOrder = service.mergeRecentlyOpenedVotes(service.mergeRecentlyCreatedVotes([staleServerRow]));
      expect(correctOrder).toEqual([{ ...staleServerRow, status: PollStatus.ACTIVE }]);

      // The carrier is still live afterward — a later fetch missing the row still re-inserts it.
      const after = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
      expect(after.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });

    it('keeps inserting inside the TTL window', () => {
      vi.useFakeTimers();
      try {
        const created = buildVote({ uid: 'new-vote' });
        service.markVoteCreated(created, false);
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS - 1);

        const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
        expect(merged.map((v) => v.uid)).toEqual(['new-vote', 'other']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('prunes entries older than the TTL so a never-indexed vote cannot be pinned into the list forever', () => {
      vi.useFakeTimers();
      try {
        const created = buildVote({ uid: 'new-vote' });
        service.markVoteCreated(created, false);
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS + 1);

        const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
        expect(merged.map((v) => v.uid)).toEqual(['other']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('evictRecentlyCreatedVote is a no-op for uids that are not carried', () => {
      expect(() => service.evictRecentlyCreatedVote('never-marked')).not.toThrow();
    });

    it('normalizes the carried status to Active when the vote was successfully opened', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, true);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);

      expect(merged.find((v) => v.uid === 'new-vote')?.status).toBe(PollStatus.ACTIVE);
    });

    it('keeps the carried status as-is when the vote was not opened', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);

      expect(merged.find((v) => v.uid === 'new-vote')?.status).toBe(PollStatus.DISABLED);
    });

    it('does not insert a carried vote scoped to a different project', () => {
      const created = buildVote({ uid: 'new-vote', project_uid: 'project-a' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { projectUid: 'project-b' });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    it('inserts a carried vote scoped to the matching project', () => {
      const created = buildVote({ uid: 'new-vote', project_uid: 'project-a' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { projectUid: 'project-a' });

      expect(merged.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });

    it('does not insert a carried vote scoped to a different committee', () => {
      const created = buildVote({ uid: 'new-vote', committee_uid: 'committee-a' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { committeeUid: 'committee-b' });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    // GH-4007 round 2 (dealako): inserted rows previously ignored the free-text search box and the
    // Group dropdown, so a carried vote could appear on a page the user had filtered away from.
    it('does not insert a carried vote whose name does not match the active search term', () => {
      const created = buildVote({ uid: 'new-vote', name: 'Board decision' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { searchName: 'budget' });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    it('inserts a carried vote whose name matches the active search term, case-insensitively', () => {
      const created = buildVote({ uid: 'new-vote', name: 'Approve the Budget' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { searchName: 'budget' });

      expect(merged.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });

    it('does not insert a carried vote scoped to a different Group', () => {
      const created = buildVote({ uid: 'new-vote', committee_name: 'Technical Steering Committee' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { group: 'Marketing Committee' });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    it('inserts a carried vote scoped to the matching Group', () => {
      const created = buildVote({ uid: 'new-vote', committee_name: 'Technical Steering Committee' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { group: 'Technical Steering Committee' });

      expect(merged.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });

    it.each([
      { group: ['Marketing Committee', 'Technical Steering Committee'], inserted: true },
      { group: ['Marketing Committee', 'Outreach Committee'], inserted: false },
      { group: [] as string[], inserted: true },
    ])('inserts a carried vote only when it matches one of several Groups (#6971): %j', ({ group, inserted }) => {
      service.markVoteCreated(buildVote({ uid: 'new-vote', committee_name: 'Technical Steering Committee' }), false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { group });

      expect(merged.map((v) => v.uid)).toEqual(inserted ? ['new-vote', 'other'] : ['other']);
    });

    it.each([
      { carried: PollType.CONDORCET_IRV, filter: PollType.GENERIC, inserted: false },
      { carried: PollType.CONDORCET_IRV, filter: PollType.CONDORCET_IRV, inserted: true },
      { carried: undefined, filter: PollType.GENERIC, inserted: true },
      { carried: undefined, filter: PollType.INSTANT_RUNOFF_VOTE, inserted: false },
      { carried: PollType.MEEK_STV, filter: null, inserted: true },
    ])('applies the Voting Type filter to a carried vote (#6361): %j', ({ carried, filter, inserted }) => {
      service.markVoteCreated(buildVote({ uid: 'new-vote', ...(carried && { poll_type: carried }) }), false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { pollType: filter });

      expect(merged.map((v) => v.uid)).toEqual(inserted ? ['new-vote', 'other'] : ['other']);
    });

    it('does not insert a carried vote whose status does not match the active status filter', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { statusFilter: PollStatus.ACTIVE });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    it('inserts a carried vote whose status matches the active status filter', () => {
      const created = buildVote({ uid: 'new-vote', status: PollStatus.DISABLED });
      service.markVoteCreated(created, true);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { statusFilter: PollStatus.ACTIVE });

      expect(merged.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });

    it('does not insert on a page other than the first, to avoid duplicating the row across pagination', () => {
      const created = buildVote({ uid: 'new-vote' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { isFirstPage: false });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    it('still evicts a converged carried uid even on a non-first page', () => {
      const created = buildVote({ uid: 'new-vote' });
      service.markVoteCreated(created, false);

      const serverRow = buildVote({ uid: 'new-vote', name: 'Indexed name', status: PollStatus.ACTIVE, total_voting_request_invitations: 4 });
      const merged = service.mergeRecentlyCreatedVotes([serverRow], { isFirstPage: false });

      expect(merged).toEqual([serverRow]);
      const after = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { isFirstPage: false });
      expect(after.map((v) => v.uid)).toEqual(['other']);
    });

    it('does not insert a carried vote outside the Closing Soon rolling window', () => {
      const nowMs = Date.parse('2026-01-01T00:00:00Z');
      const created = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE, end_time: '2026-02-01T00:00:00Z' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { closingOnly: true, nowMs });

      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });

    it('inserts a carried vote that falls inside the Closing Soon rolling window', () => {
      const nowMs = Date.parse('2026-01-01T00:00:00Z');
      const created = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE, end_time: '2026-01-03T00:00:00Z' });
      service.markVoteCreated(created, false);

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })], { closingOnly: true, nowMs });

      expect(merged.map((v) => v.uid)).toEqual(['new-vote', 'other']);
    });
  });

  describe('vote ETag (If-Match on edit)', () => {
    const body = { name: 'Updated ballot' } as never;

    it('sends the ETag it is handed as If-Match on the update, 0 included, and drops the remembered one once the update lands', () => {
      http.get.mockReturnValue(of(detailResponse(buildVote(), '0')));
      http.put.mockReturnValue(of(buildVote()));

      service.getVote('vote-1').subscribe();
      expect(service.getVoteEtag('vote-1')).toBe('0');
      service.updateVote('vote-1', body, '0').subscribe();

      expect(http.put.mock.calls[0][2].headers.get('If-Match')).toBe('0');
      expect(service.getVoteEtag('vote-1')).toBeNull();
    });

    it('keeps the remembered ETag after a refused update, but drops the cached body', () => {
      http.get.mockReturnValue(of(detailResponse(buildVote(), '4')));
      http.put.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 412 })));

      service.getVote('vote-1').subscribe();
      service.updateVote('vote-1', body, '4').subscribe({ error: () => undefined });

      expect(http.put.mock.calls[0][2].headers.get('If-Match')).toBe('4');
      expect(service.getVoteEtag('vote-1')).toBe('4');
      service.getVote('vote-1').subscribe();
      expect(http.get).toHaveBeenCalledTimes(2);
    });

    it('sends no If-Match when no ETag is handed over, or a weak or blank one', () => {
      http.put.mockReturnValue(of(buildVote()));

      service.updateVote('a', body).subscribe();
      service.updateVote('b', body, null).subscribe();
      service.updateVote('c', body, 'W/"abc"').subscribe();
      service.updateVote('d', body, '  ').subscribe();

      for (const call of http.put.mock.calls) {
        expect(call[2].headers).toBeUndefined();
      }
    });

    it('does not take a weak ETag from the shared read', () => {
      http.get.mockReturnValue(of(detailResponse(buildVote({ uid: 'weak' }), 'W/"abc"')));

      service.getVote('weak').subscribe();

      expect(service.getVoteEtag('weak')).toBeNull();
    });

    it('replays the ETag that belongs to the cached body even when a superseded read resolves later', () => {
      const first = new Subject<HttpResponse<Vote>>();
      const second = new Subject<HttpResponse<Vote>>();
      http.get.mockReturnValueOnce(first).mockReturnValueOnce(second);

      service.getVoteDetail('vote-1').subscribe();
      service.getVoteDetail('vote-1', { skipCache: true }).subscribe();
      second.next(detailResponse(buildVote({ name: 'newer' }), '5'));
      first.next(detailResponse(buildVote({ name: 'older' }), '4'));

      let replayed: Vote | undefined;
      service.getVoteDetail('vote-1').subscribe((vote) => (replayed = vote));

      expect(replayed?.name).toBe('newer');
      expect(service.getVoteEtag('vote-1')).toBe('5');
    });

    it('does not take an ETag from the uncached or writer reads, so a poll cannot change what an open edit sends', () => {
      http.get.mockReturnValue(of(detailResponse(buildVote(), '1')));
      service.getVote('vote-1').subscribe();
      http.get.mockReturnValue(of(buildVote()));

      service.getVoteDetail('vote-1', { uncached: true }).subscribe();
      service.getVoteDetail('vote-1', { includeWriter: true }).subscribe();

      expect(service.getVoteEtag('vote-1')).toBe('1');
    });
  });

  describe('cancelVote lifecycle', () => {
    it('keeps the write and duplicate guard after the initiating observer unsubscribes', () => {
      const pending = new Subject<void>();
      http.delete.mockReturnValue(pending);
      const completed = vi.fn();
      service.voteCancellationCompleted$.subscribe(completed);
      const observer = service.cancelVote('new-vote').subscribe();
      observer.unsubscribe();
      service.cancelVote('new-vote').subscribe();
      expect(http.delete).toHaveBeenCalledTimes(1);
      expect(service.cancellingVoteUids().has('new-vote')).toBe(true);

      pending.next();
      pending.complete();
      expect(completed).toHaveBeenCalledTimes(1);
      expect(service.cancellingVoteUids().has('new-vote')).toBe(false);
    });

    it.each([404, 409, 500])('reconciles only stale-state cancellation errors before notifying hosts (%s)', (status) => {
      const created = buildVote({ uid: 'new-vote' });
      service.markVoteCreated(created, true);
      service.markVoteOpened('new-vote');
      const failure = new HttpErrorResponse({ status, error: { code: VOTE_DELETE_ENDED } });
      http.delete.mockReturnValue(throwError(() => failure));
      const errors = vi.fn();
      const activeAtRefresh: Vote[][] = [];
      service.voteCancellationCompleted$.subscribe(() => activeAtRefresh.push(service.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ACTIVE })));
      service.cancelVote('new-vote').subscribe({ error: errors });
      expect(errors).toHaveBeenCalledWith(failure);
      expect(service.cancellingVoteUids().has('new-vote')).toBe(false);
      if (status === 500) {
        expect(activeAtRefresh).toEqual([]);
        expect(service.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ACTIVE })).toHaveLength(1);
      } else {
        expect(activeAtRefresh).toEqual([[]]);
        expect(service.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ACTIVE })).toEqual([]);
      }
      if (status === 409) {
        expect(service.mergeRecentlyCreatedVotes([])).toEqual([expect.objectContaining({ uid: 'new-vote', status: PollStatus.ENDED })]);
        expect(service.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ENDED })).toHaveLength(1);
        expect(service.mergeRecentlyOpenedVotes([created])[0].status).toBe(PollStatus.ENDED);
      }
      if (status === 404) {
        expect(service.mergeRecentlyCreatedVotes([])).toEqual([]);
        expect(service.getLiveRecentlyOpenedVotes().has('new-vote')).toBe(false);
      }
    });

    it('leaves carriers and hosts untouched for an unrelated 409', () => {
      service.markVoteCreated(buildVote({ uid: 'new-vote' }), true);
      http.delete.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'OTHER_CONFLICT' } })));
      const completed = vi.fn();
      service.voteCancellationCompleted$.subscribe(completed);
      service.cancelVote('new-vote').subscribe({ error: vi.fn() });
      expect(completed).not.toHaveBeenCalled();
      expect(service.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ACTIVE })).toHaveLength(1);
    });

    it.each([404, 409])('invalidates cached detail before notifying hosts of definitive cancellation state (%s)', (status) => {
      const active = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE });
      http.get.mockReturnValue(of(detailResponse(active)));
      service.fetchVote('new-vote').subscribe();
      expect(http.get).toHaveBeenCalledTimes(1);
      const failure = new HttpErrorResponse({ status, error: { code: VOTE_DELETE_ENDED } });
      http.delete.mockReturnValue(throwError(() => failure));
      const next = vi.fn();
      const detailError = vi.fn();
      service.voteCancellationCompleted$.subscribe(() => {
        http.get.mockReturnValue(
          status === 404 ? throwError(() => new HttpErrorResponse({ status: 404 })) : of(detailResponse({ ...active, status: PollStatus.ENDED }))
        );
        service.fetchVote('new-vote').subscribe({ next, error: detailError });
      });
      const cancelError = vi.fn();
      service.cancelVote('new-vote').subscribe({ error: cancelError });

      expect(cancelError).toHaveBeenCalledWith(failure);
      expect(http.get).toHaveBeenCalledTimes(2);
      if (status === 404) {
        expect(next).not.toHaveBeenCalled();
        expect(detailError).toHaveBeenCalledWith(expect.objectContaining({ status: 404 }));
      } else {
        expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: PollStatus.ENDED }));
        expect(detailError).not.toHaveBeenCalled();
      }
    });

    it.each([403, 409, 500])('keeps cached detail after an unrelated cancellation failure (%s)', (status) => {
      const active = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE });
      http.get.mockReturnValue(of(detailResponse(active)));
      service.fetchVote('new-vote').subscribe();
      http.delete.mockReturnValue(throwError(() => new HttpErrorResponse({ status, error: { code: 'OTHER_ERROR' } })));
      service.cancelVote('new-vote').subscribe({ error: vi.fn() });
      http.get.mockReturnValue(of(detailResponse({ ...active, status: PollStatus.ENDED })));
      const read = vi.fn();
      service.fetchVote('new-vote').subscribe(read);
      expect(http.get).toHaveBeenCalledTimes(1);
      expect(read).toHaveBeenCalledWith(active);
    });

    it('invalidates cached detail when a local confirmation already knows the vote ended', () => {
      const active = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE });
      http.get.mockReturnValue(of(detailResponse(active)));
      service.fetchVote('new-vote').subscribe();
      service.markVoteEnded('new-vote');
      http.get.mockReturnValue(of(detailResponse({ ...active, status: PollStatus.ENDED })));
      const read = vi.fn();
      service.fetchVote('new-vote').subscribe(read);
      expect(http.get).toHaveBeenCalledTimes(2);
      expect(read).toHaveBeenCalledWith(expect.objectContaining({ status: PollStatus.ENDED }));
    });

    it.each([false, true])('preserves confirmed-ended state through stale ACTIVE refreshes (recent carrier: %s)', (recent) => {
      const active = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE, total_voting_request_invitations: 4 });
      if (recent) {
        service.markVoteCreated(active, true);
        service.markVoteOpened('new-vote');
      }
      http.delete.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: VOTE_DELETE_ENDED } })));
      service.cancelVote('new-vote').subscribe({ error: vi.fn() });
      // The composed All-tab pipeline must not mistake its own overlay for index convergence.
      const all = service.mergeRecentlyOpenedVotes(service.mergeRecentlyCreatedVotes([active]));
      expect(all[0].status).toBe(PollStatus.ENDED);
      expect(service.mergeRecentlyCreatedVotes([active], { statusFilter: PollStatus.ACTIVE })).toEqual([]);
      expect(service.mergeRecentlyCreatedVotes([active], { statusFilter: PollStatus.ENDED })[0].status).toBe(PollStatus.ENDED);
      expect(service.mergeRecentlyOpenedVotes([active])[0].status).toBe(PollStatus.ENDED);
      // A real indexed ENDED row retires the override; later reads use the server's actual state.
      service.mergeRecentlyOpenedVotes(service.mergeRecentlyCreatedVotes([{ ...active, status: PollStatus.ENDED }]));
      expect(service.mergeRecentlyCreatedVotes([active])[0].status).toBe(PollStatus.ACTIVE);
    });

    it.each([false, true])('preserves a locally ended carrier after an empty composed refresh (recently opened: %s)', (opened) => {
      const active = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE, total_voting_request_invitations: 0 });
      service.markVoteCreated(active, true);
      if (opened) service.markVoteOpened('new-vote');
      http.delete.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: VOTE_DELETE_ENDED } })));
      service.cancelVote('new-vote').subscribe({ error: vi.fn() });

      const emptyRefresh = service.mergeRecentlyOpenedVotes(service.mergeRecentlyCreatedVotes([]));
      expect(emptyRefresh).toEqual([expect.objectContaining({ uid: 'new-vote', status: PollStatus.ENDED })]);
      expect(service.mergeRecentlyCreatedVotes([active], { statusFilter: PollStatus.ACTIVE })).toEqual([]);
      expect(service.mergeRecentlyOpenedVotes(service.mergeRecentlyCreatedVotes([active]))[0].status).toBe(PollStatus.ENDED);

      const indexedEnded = { ...active, status: PollStatus.ENDED, total_voting_request_invitations: 4 };
      service.mergeRecentlyOpenedVotes(service.mergeRecentlyCreatedVotes([indexedEnded]));
      expect(service.mergeRecentlyCreatedVotes([active])[0].status).toBe(PollStatus.ACTIVE);
    });

    it('retains confirmed-ended state after the optimistic windows expire', () => {
      vi.useFakeTimers();
      try {
        const active = buildVote({ uid: 'new-vote', status: PollStatus.ACTIVE });
        service.markVoteCreated(active, true);
        service.markVoteOpened('new-vote');
        service.markVoteEnded('new-vote');
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS + 1);
        expect(service.mergeRecentlyCreatedVotes([active], { statusFilter: PollStatus.ACTIVE })).toEqual([]);
        expect(service.mergeRecentlyOpenedVotes([active])[0].status).toBe(PollStatus.ENDED);
      } finally {
        vi.useRealTimers();
      }
    });

    it('records ended state without restarting either carrier TTL', () => {
      vi.useFakeTimers();
      try {
        service.markVoteCreated(buildVote({ uid: 'new-vote' }), true);
        service.markVoteOpened('new-vote');
        vi.advanceTimersByTime(RECENTLY_OPENED_VOTE_TTL_MS - 1);
        service.markVoteEnded('new-vote');
        expect(service.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ENDED })).toHaveLength(1);
        vi.advanceTimersByTime(2);
        expect(service.mergeRecentlyCreatedVotes([])).toEqual([]);
        expect(service.getLiveRecentlyOpenedVotes().size).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('deleteVote', () => {
    it('evicts the recently-created carrier so a deleted synthesized draft cannot reappear in the list', () => {
      const created = buildVote({ uid: 'new-vote' });
      service.markVoteCreated(created, false);
      http.delete.mockReturnValue(of(undefined));

      service.deleteVote('new-vote').subscribe();

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
      expect(merged.map((v) => v.uid)).toEqual(['other']);
    });
  });

  it('createVote posts a plain create — no params, no options (GH-2826 removed the fused open flag)', () => {
    http.post.mockReturnValue(of(buildVote()));

    const data = { name: 'New ballot' } as unknown as CreateVoteRequest;
    service.createVote(data).subscribe();

    expect(http.post).toHaveBeenCalledWith('/api/votes', data);
  });

  it('enableVote sends an empty body without the grace hint — the edit-flow shape (GH-2826)', () => {
    http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

    service.enableVote('vote-1').subscribe();

    expect(http.put).toHaveBeenCalledWith('/api/votes/vote-1/enable', {});
  });

  describe('reminders (#3769)', () => {
    it('getReminderRecipients GETs the encoded reminder-recipients URL', () => {
      const recipients = [{ uid: 'r-1' }];
      http.get.mockReturnValue(of(recipients));
      const next = vi.fn();

      service.getReminderRecipients('vote/1').subscribe(next);

      expect(http.get).toHaveBeenCalledWith('/api/votes/vote%2F1/reminder-recipients');
      expect(next).toHaveBeenCalledWith(recipients);
    });

    it('sendReminders POSTs the recipient IDs to the encoded reminders URL', () => {
      http.post.mockReturnValue(of({ recipient_count: 2 }));
      const next = vi.fn();

      service.sendReminders('vote/1', ['r-1', 'r-2']).subscribe(next);

      expect(http.post).toHaveBeenCalledWith('/api/votes/vote%2F1/reminders', { recipient_ids: ['r-1', 'r-2'] });
      expect(next).toHaveBeenCalledWith({ recipient_count: 2 });
    });
  });

  describe('own ballot (#4331)', () => {
    const answers = [{ question_id: 'q-1', choice_ids: ['c-yes'] }];

    it('getMyVoteBallot GETs the encoded my-ballot URL', () => {
      const ballot = { vote_response_uid: 'vr-1', vote_uid: 'vote/1', abstained: false, poll_answers: [], comment_responses: [] };
      http.get.mockReturnValue(of(new HttpResponse({ body: ballot })));
      const next = vi.fn();

      service.getMyVoteBallot('vote/1').subscribe(next);

      expect(http.get).toHaveBeenCalledWith('/api/votes/vote%2F1/my-ballot', { observe: 'response' });
      expect(next).toHaveBeenCalledWith(ballot);
    });

    it('exposes the ballot ETag read for the editor, 0 included, and sends the one it is handed as If-Match on the change', () => {
      const ballot = { vote_response_uid: 'vr-1', vote_uid: 'vote-1', abstained: false, poll_answers: [], comment_responses: [] };
      http.get.mockReturnValue(of(new HttpResponse({ body: ballot, headers: new HttpHeaders({ ETag: '0' }) })));
      http.put.mockReturnValue(of(undefined));
      const body = { abstain: false, user_vote_content: answers, comment_responses: [] };

      service.getMyVoteBallot('vote-1').subscribe();
      expect(service.getBallotEtag('vote-1')).toBe('0');
      service.updateMyResponse('vote-1', body, '0').subscribe();

      expect(http.put.mock.calls[0][2].headers.get('If-Match')).toBe('0');
    });

    it('sends no If-Match on the change when no ETag, a weak one or a blank one is handed over', () => {
      http.put.mockReturnValue(of(undefined));
      const body = { abstain: true, comment_responses: [] };

      service.updateMyResponse('vote-1', body).subscribe();
      service.updateMyResponse('vote-1', body, null).subscribe();
      service.updateMyResponse('vote-1', body, 'W/"abc"').subscribe();

      for (const call of http.put.mock.calls) {
        expect(call[2].headers).toBeUndefined();
      }
    });

    it('does not remember a weak or missing ballot ETag', () => {
      http.get.mockReturnValue(of(new HttpResponse({ body: {}, headers: new HttpHeaders({ ETag: 'W/"abc"' }) })));
      service.getMyVoteBallot('vote-1').subscribe();
      expect(service.getBallotEtag('vote-1')).toBeNull();

      http.get.mockReturnValue(of(new HttpResponse({ body: {} })));
      service.getMyVoteBallot('vote-1').subscribe();
      expect(service.getBallotEtag('vote-1')).toBeNull();
    });

    it('returns the accepted ballot when a bounded 404 retry observes index convergence', async () => {
      vi.useFakeTimers();
      try {
        const ballot = { vote_response_uid: 'vr-1', vote_uid: 'vote-1', abstained: false, poll_answers: [], comment_responses: [] };
        const read = vi
          .fn()
          .mockImplementationOnce(() => {
            throw new HttpErrorResponse({ status: 404 });
          })
          .mockImplementationOnce(() => {
            throw new HttpErrorResponse({ status: 404 });
          })
          .mockImplementationOnce(() => {
            throw new HttpErrorResponse({ status: 404 });
          })
          .mockReturnValue(ballot);
        http.get.mockReturnValue(defer(() => of(new HttpResponse({ body: read() }))));
        const next = vi.fn();
        service.getMyVoteBallot('vote-1').subscribe(next);

        await vi.advanceTimersByTimeAsync(999);
        expect(read).toHaveBeenCalledTimes(1);
        expect(next).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(2001);
        expect(read).toHaveBeenCalledTimes(4);
        expect(next).toHaveBeenCalledExactlyOnceWith(ballot);
        await vi.advanceTimersByTimeAsync(1000);
        expect(read).toHaveBeenCalledTimes(4);
      } finally {
        vi.useRealTimers();
      }
    });

    it('maps a persistent 404 to null after exactly three additional attempts', async () => {
      vi.useFakeTimers();
      try {
        const read = vi.fn(() => {
          throw new HttpErrorResponse({ status: 404 });
        });
        http.get.mockReturnValue(defer(() => of(new HttpResponse({ body: read() }))));
        const next = vi.fn();
        service.getMyVoteBallot('vote-1').subscribe(next);

        await vi.advanceTimersByTimeAsync(2999);
        expect(next).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(next).toHaveBeenCalledExactlyOnceWith(null);
        expect(read).toHaveBeenCalledTimes(4);
      } finally {
        vi.useRealTimers();
      }
    });

    it('cancels pending ballot retries on unsubscribe', async () => {
      vi.useFakeTimers();
      try {
        const read = vi.fn(() => {
          throw new HttpErrorResponse({ status: 404 });
        });
        http.get.mockReturnValue(defer(() => of(new HttpResponse({ body: read() }))));
        const next = vi.fn();
        const subscription = service.getMyVoteBallot('vote-1').subscribe(next);
        subscription.unsubscribe();
        await vi.advanceTimersByTimeAsync(3000);

        expect(read).toHaveBeenCalledTimes(1);
        expect(next).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([0, 401, 403, 500])('getMyVoteBallot immediately rethrows non-404 status %s', (status) => {
      const failure = new HttpErrorResponse({ status });
      http.get.mockReturnValue(throwError(() => failure));
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const error = vi.fn();

      service.getMyVoteBallot('vote-1').subscribe({ error });

      expect(error).toHaveBeenCalledWith(failure);
    });

    it('never silently replaces a recorded ballot when submitting from a stale first-vote form', () => {
      http.get.mockReturnValue(of({ uid: 'vr-1', vote_uid: 'vote-1', vote_status: IndexedVoteResponseStatus.RESPONDED }));
      http.post.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      http.put.mockReturnValue(of(undefined));
      const error = vi.fn();

      service.submitMyResponse('vote-1', { abstain: false, userVoteContent: answers }).subscribe({ error });

      expect(http.post).toHaveBeenCalledWith('/api/votes/responses', expect.objectContaining({ vote_response_uid: 'vr-1' }));
      expect(http.put).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 409 }));
    });

    it('submitMyResponse creates the ballot for a row still awaiting a response', () => {
      http.get.mockReturnValue(of({ uid: 'vr-1', vote_uid: 'vote-1', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }));
      http.post.mockReturnValue(of(undefined));

      service.submitMyResponse('vote-1', { abstain: false, userVoteContent: answers }).subscribe();

      expect(http.post).toHaveBeenCalledWith('/api/votes/responses', {
        vote_response_uid: 'vr-1',
        vote_uid: 'vote-1',
        abstain: false,
        user_vote_content: answers,
        comment_responses: undefined,
      });
      expect(http.put).not.toHaveBeenCalled();
    });

    it('updateMyResponse PUTs the encoded my-response URL with the body as given (#4723)', () => {
      http.put.mockReturnValue(of(undefined));
      const body = { abstain: false, user_vote_content: answers, comment_responses: [] };

      service.updateMyResponse('vote/1', body).subscribe();

      expect(http.put).toHaveBeenCalledExactlyOnceWith('/api/votes/vote%2F1/my-response', body, { headers: undefined });
      expect(http.post).not.toHaveBeenCalled();
    });
  });

  describe('pending-actions invalidation (#6983)', () => {
    const answers = [{ question_id: 'q-1', choice_ids: ['c-yes'] }];
    const linkBody: VoteLinkResponseRequest = { vote_token: 'synthetic-token', abstain: false, user_vote_content: answers };

    it.each([
      ['submitMyResponse', () => service.submitMyResponse('vote-1', { abstain: false, userVoteContent: answers })],
      ['updateMyResponse', () => service.updateMyResponse('vote-1', { abstain: true, comment_responses: [] })],
      ['submitLinkResponse (create)', () => service.submitLinkResponse(linkBody, false)],
      ['submitLinkResponse (update)', () => service.submitLinkResponse(linkBody, true)],
    ])('%s clears the cached pending actions once the ballot is saved', (_name, write) => {
      http.get.mockReturnValue(of({ uid: 'vr-1', vote_uid: 'vote-1', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }));
      http.post.mockReturnValue(of(undefined));
      http.put.mockReturnValue(of(undefined));

      write().subscribe();

      expect(invalidatePendingActions).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['submitMyResponse', () => service.submitMyResponse('vote-1', { abstain: false, userVoteContent: answers })],
      ['updateMyResponse', () => service.updateMyResponse('vote-1', { abstain: true, comment_responses: [] })],
      ['submitLinkResponse', () => service.submitLinkResponse(linkBody, false)],
    ])('%s keeps the cached pending actions when the ballot is not saved', (_name, write) => {
      http.get.mockReturnValue(of({ uid: 'vr-1', vote_uid: 'vote-1', vote_status: IndexedVoteResponseStatus.AWAITING_RESPONSE }));
      http.post.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      http.put.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

      write().subscribe({ error: vi.fn() });

      expect(invalidatePendingActions).not.toHaveBeenCalled();
    });
  });

  describe('vote summary (#3662)', () => {
    it('sendVoteSummary POSTs an empty body to the encoded summary URL and passes through the response', () => {
      http.post.mockReturnValue(of({ recipient_count: 3, failed_count: 0, skipped_count: 1, uncertain_count: 2 }));
      const next = vi.fn();

      service.sendVoteSummary('vote/1').subscribe(next);

      expect(http.post).toHaveBeenCalledWith('/api/votes/vote%2F1/summary', {});
      expect(next).toHaveBeenCalledWith({ recipient_count: 3, failed_count: 0, skipped_count: 1, uncertain_count: 2 });
    });

    it('getVoteSummaryPreview GETs the encoded summary-recipients URL and passes through the preview (#4830)', () => {
      const preview = {
        ready: [{ uid: 'r-1', user_email: 'avery@acme-motors.example' }],
        missing_email: [],
        unique_email_count: 1,
        shared_email_voter_count: 0,
      };
      http.get.mockReturnValue(of(preview));
      const next = vi.fn();

      service.getVoteSummaryPreview('vote/1').subscribe(next);

      expect(http.get).toHaveBeenCalledWith('/api/votes/vote%2F1/summary-recipients');
      expect(next).toHaveBeenCalledWith(preview);
    });
  });

  it('extendVote posts the new end_time/end_time_timezone to the dedicated extend endpoint', () => {
    const data: ExtendVoteRequest = { end_time: '2026-09-01T23:59:00.000Z', end_time_timezone: 'America/New_York' };
    http.post.mockReturnValue(of(buildVote({ end_time: data.end_time })));

    service.extendVote('vote-1', data).subscribe();

    expect(http.post).toHaveBeenCalledWith('/api/votes/vote-1/extend', data);
  });

  // GH-2826 Design A: dialog-open fires the speculative create; accept chains the enable onto it. The
  // lifecycle lives on this root service so cancel/navigation cleanup and a confirmed open outlive the component.
  describe('speculative create lifecycle', () => {
    const request = { name: 'New ballot' } as unknown as CreateVoteRequest;

    it('begin fires the plain create immediately (observe: response, no open param) and parks a pending record', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));

      service.beginSpeculativeCreate(request);

      expect(http.post).toHaveBeenCalledTimes(1);
      const [url, body, options] = http.post.mock.calls[0];
      expect(url).toBe('/api/votes');
      expect(body).toBe(request);
      expect(options).toMatchObject({ observe: 'response' });
      expect(options?.params).toBeUndefined();
      expect(service.hasPendingSpeculativeCreate()).toBe(true);
    });

    it('confirm after the create resolves enables immediately with the echoed create-completion stamp', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

      service.beginSpeculativeCreate(request);
      const outcomes: { vote: Vote; opened: boolean }[] = [];
      service.confirmSpeculativeVote(request).subscribe((outcome) => outcomes.push(outcome));

      expect(http.put).toHaveBeenCalledWith('/api/votes/vote-1/enable', { create_completed_at: CREATE_STAMP });
      expect(outcomes).toEqual([{ vote: buildVote(), opened: true }]);
      // The service (not the component) marks the vote opened so the carrier survives navigation.
      expect(service.getLiveRecentlyOpenedVotes().has('vote-1')).toBe(true);
      expect(service.hasPendingSpeculativeCreate()).toBe(false);
    });

    // GH-4007 round 2 (dealako): markVoteCreated previously fired from the component's own `next`
    // handler, so a user navigating away before confirm$ settled dropped the carrier. Moved into this
    // same service-subscribed tap as markVoteOpened so both survive navigation identically.
    it('marks the vote created inside the service-owned confirm chain, not just opened', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

      service.beginSpeculativeCreate(request);
      service.confirmSpeculativeVote(request).subscribe();

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
      expect(merged.map((v) => v.uid)).toEqual(['vote-1', 'other']);
      expect(merged[0].status).toBe(PollStatus.ACTIVE);
    });

    it('marks the vote created with its pre-enable status when the enable call fails (opened: false)', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(throwError(() => new Error('enable failed')));

      service.beginSpeculativeCreate(request);
      service.confirmSpeculativeVote(request).subscribe();

      const merged = service.mergeRecentlyCreatedVotes([buildVote({ uid: 'other' })]);
      expect(merged.map((v) => v.uid)).toEqual(['vote-1', 'other']);
      expect(merged[0].status).toBe(buildVote().status);
    });

    it('confirm before the create resolves waits for the uid, then enables — one PUT, no duplicate POST', () => {
      const pending = new Subject<HttpResponse<Vote>>();
      http.post.mockReturnValue(pending.asObservable());
      http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

      service.beginSpeculativeCreate(request);
      const outcomes: { vote: Vote; opened: boolean }[] = [];
      service.confirmSpeculativeVote(request).subscribe((outcome) => outcomes.push(outcome));

      // Fast clicker: the create is still in flight — no enable PUT may fire yet.
      expect(http.put).not.toHaveBeenCalled();
      expect(http.post).toHaveBeenCalledTimes(1);

      pending.next(createResponse(buildVote()));
      pending.complete();

      expect(http.put).toHaveBeenCalledWith('/api/votes/vote-1/enable', { create_completed_at: CREATE_STAMP });
      expect(outcomes).toEqual([{ vote: buildVote(), opened: true }]);
    });

    it('confirm with no pending record begins fresh from the fallback request', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

      const outcomes: { vote: Vote; opened: boolean }[] = [];
      service.confirmSpeculativeVote(request).subscribe((outcome) => outcomes.push(outcome));

      expect(http.post).toHaveBeenCalledTimes(1);
      expect(http.put).toHaveBeenCalledWith('/api/votes/vote-1/enable', { create_completed_at: CREATE_STAMP });
      expect(outcomes).toEqual([{ vote: buildVote(), opened: true }]);
    });

    it('confirm after the speculative create failed rethrows the stored error — no second POST, no PUT', () => {
      const failure = new Error('create exploded');
      http.post.mockReturnValue(throwError(() => failure));

      service.beginSpeculativeCreate(request);
      const errors: unknown[] = [];
      service.confirmSpeculativeVote(request).subscribe({ error: (error) => errors.push(error) });

      expect(errors).toEqual([failure]);
      expect(http.post).toHaveBeenCalledTimes(1);
      expect(http.put).not.toHaveBeenCalled();
    });

    it('sends no grace hint when the create response carried no stamp header (deploy-skew guard)', () => {
      http.post.mockReturnValue(of(createResponse(buildVote(), null)));
      http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

      service.beginSpeculativeCreate(request);
      service.confirmSpeculativeVote(request).subscribe();

      expect(http.put).toHaveBeenCalledWith('/api/votes/vote-1/enable', {});
    });

    it('discard after the grace has elapsed issues the compensating delete immediately (slow reader)', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.delete.mockReturnValue(of(undefined));

      service.beginSpeculativeCreate(request);
      service.discardSpeculativeVote();

      expect(http.delete).toHaveBeenCalledWith('/api/votes/vote-1');
      expect(http.put).not.toHaveBeenCalled();
      expect(service.hasPendingSpeculativeCreate()).toBe(false);
    });

    it('discard while the create is in flight deletes once the uid lands — the server write is not aborted', () => {
      const pending = new Subject<HttpResponse<Vote>>();
      http.post.mockReturnValue(pending.asObservable());
      http.delete.mockReturnValue(of(undefined));

      service.beginSpeculativeCreate(request);
      service.discardSpeculativeVote();

      // Cancel felt instant: no delete could fire before the uid exists.
      expect(http.delete).not.toHaveBeenCalled();

      pending.next(createResponse(buildVote()));
      pending.complete();

      expect(http.delete).toHaveBeenCalledWith('/api/votes/vote-1');
      expect(service.hasPendingSpeculativeCreate()).toBe(false);
    });

    it('discard after the create errored clears the record without deleting (nothing was created)', () => {
      http.post.mockReturnValue(throwError(() => new Error('create exploded')));

      service.beginSpeculativeCreate(request);
      service.discardSpeculativeVote();

      expect(http.delete).not.toHaveBeenCalled();
      expect(service.hasPendingSpeculativeCreate()).toBe(false);
    });

    it('a fast cancel waits out the grace remainder so the compensating DELETE does not fire pre-tuple', async () => {
      vi.useFakeTimers();
      try {
        http.post.mockReturnValue(of(createResponse(buildVote(), Date.now())));
        http.delete.mockReturnValue(of(undefined));

        service.beginSpeculativeCreate(request);
        service.discardSpeculativeVote();

        // The DELETE route is writer-gated on vote:{uid} at the gateway — pre-tuple would cache a denial.
        expect(http.delete).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(VOTE_FGA_TUPLE_PROPAGATION_GRACE_MS - 1);
        expect(http.delete).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(http.delete).toHaveBeenCalledWith('/api/votes/vote-1');
        expect(service.hasPendingSpeculativeCreate()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('a discard without the create-completion stamp pays the full grace (deploy-skew guard)', async () => {
      vi.useFakeTimers();
      try {
        http.post.mockReturnValue(of(createResponse(buildVote(), null)));
        http.delete.mockReturnValue(of(undefined));

        service.beginSpeculativeCreate(request);
        service.discardSpeculativeVote();

        expect(http.delete).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(VOTE_FGA_TUPLE_PROPAGATION_GRACE_MS);
        expect(http.delete).toHaveBeenCalledWith('/api/votes/vote-1');
      } finally {
        vi.useRealTimers();
      }
    });

    it('retries the compensating delete once past the check-cache TTL, then warns (orphan draft is accepted residue)', async () => {
      vi.useFakeTimers();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      try {
        http.post.mockReturnValue(of(createResponse(buildVote())));
        // Count subscriptions, not mock calls: retry resubscribes to the ONE observable the mock
        // returned, so only a defer factory sees each attempt (the real HttpClient is cold — each
        // resubscription refires the request).
        let attempts = 0;
        http.delete.mockReturnValue(
          defer(() => {
            attempts++;
            return throwError(() => new Error('delete exploded'));
          })
        );

        service.beginSpeculativeCreate(request);
        service.discardSpeculativeVote();

        expect(attempts).toBe(1);
        await vi.advanceTimersByTimeAsync(VOTE_SPECULATIVE_DELETE_RETRY_DELAY_MS - 1);
        expect(attempts).toBe(1); // still waiting — the retry delay spans the check-cache TTL
        await vi.advanceTimersByTimeAsync(1);
        expect(attempts).toBe(2);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(attempts).toBe(2); // count: 1 exhausted — no third attempt
        expect(warn).toHaveBeenCalledOnce();
        expect(service.hasPendingSpeculativeCreate()).toBe(false);
      } finally {
        warn.mockRestore();
        vi.useRealTimers();
      }
    });

    it('discard is a no-op after confirm — an accepted vote is never compensated', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(of({ uid: 'vote-1', status: PollStatus.ACTIVE }));

      service.beginSpeculativeCreate(request);
      service.confirmSpeculativeVote(request).subscribe();
      service.discardSpeculativeVote();

      expect(http.delete).not.toHaveBeenCalled();
    });

    it('a new begin discards the still-pending prior record and cleans it up independently', () => {
      const first = new Subject<HttpResponse<Vote>>();
      http.post.mockReturnValueOnce(first.asObservable()).mockReturnValue(of(createResponse(buildVote({ uid: 'vote-2' }))));
      http.delete.mockReturnValue(of(undefined));

      service.beginSpeculativeCreate(request); // first record, in flight
      service.beginSpeculativeCreate(request); // supersedes it — the slot now tracks the second
      expect(http.post).toHaveBeenCalledTimes(2);

      first.next(createResponse(buildVote({ uid: 'vote-1' })));
      first.complete();

      expect(http.delete).toHaveBeenCalledWith('/api/votes/vote-1');
      expect(service.hasPendingSpeculativeCreate()).toBe(true); // the second record is unaffected
    });

    it('an enable failure resolves opened: false and keeps the draft — no compensating delete on the accept path', () => {
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(throwError(() => new Error('enable exploded')));

      service.beginSpeculativeCreate(request);
      const outcomes: { vote: Vote; opened: boolean }[] = [];
      service.confirmSpeculativeVote(request).subscribe((outcome) => outcomes.push(outcome));

      expect(outcomes).toEqual([{ vote: buildVote(), opened: false }]);
      expect(http.delete).not.toHaveBeenCalled();
      expect(service.getLiveRecentlyOpenedVotes().has('vote-1')).toBe(false);
      expect(service.hasPendingSpeculativeCreate()).toBe(false);
    });

    it('the service-owned confirm chain completes after the component unsubscribes (post-Yes navigation)', () => {
      const pendingPut = new Subject<{ uid: string; status: PollStatus }>();
      http.post.mockReturnValue(of(createResponse(buildVote())));
      http.put.mockReturnValue(pendingPut.asObservable());

      service.beginSpeculativeCreate(request);
      const subscription = service.confirmSpeculativeVote(request).subscribe();
      subscription.unsubscribe(); // the component is destroyed mid-enable…
      expect(service.getLiveRecentlyOpenedVotes().has('vote-1')).toBe(false); // nothing completed yet

      pendingPut.next({ uid: 'vote-1', status: PollStatus.ACTIVE });
      pendingPut.complete();

      // …and the service-side subscription still ran the enable to completion and marked the vote.
      expect(service.getLiveRecentlyOpenedVotes().has('vote-1')).toBe(true);
      expect(service.hasPendingSpeculativeCreate()).toBe(false);
    });
  });

  describe('getPublicProjectSummary (#4692)', () => {
    const summary = { name: 'Synthetic Project', slug: 'synthetic', logo_url: null, is_foundation: false };

    it('requests the encoded identifier from the public summary route', () => {
      http.get.mockReturnValue(of(summary));
      let result: unknown;
      service.getPublicProjectSummary('a/b').subscribe((value) => (result = value));

      expect(http.get).toHaveBeenCalledWith('/public/api/projects/a%2Fb/summary');
      expect(result).toEqual(summary);
    });

    it('maps a 404 (hidden or unknown project) to null without a warning', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      http.get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      let result: unknown = 'unset';
      service.getPublicProjectSummary('p-1').subscribe((value) => (result = value));

      expect(result).toBeNull();
      expect(warn).not.toHaveBeenCalled();
      warn.mockRestore();
    });

    it('maps any other failure to null and logs only the status', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      http.get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
      let result: unknown = 'unset';
      service.getPublicProjectSummary('p-1').subscribe((value) => (result = value));

      expect(result).toBeNull();
      expect(warn).toHaveBeenCalledWith(expect.any(String), 503);
      warn.mockRestore();
    });
  });

  describe('last-voter check (#4726)', () => {
    describe('getMyWouldEndVote', () => {
      it.each([
        [{ would_end_vote: true }, true],
        [{ would_end_vote: false }, false],
        [{}, false],
        [null, false],
      ])('reads the encoded would-end-vote route and maps %j to %s', (body, expected) => {
        http.get.mockReturnValue(of(body));
        let result: boolean | undefined;
        service.getMyWouldEndVote('a/b').subscribe((value) => (result = value));

        expect(http.get).toHaveBeenCalledWith('/api/votes/a%2Fb/my-response/would-end-vote');
        expect(result).toBe(expected);
      });

      it('fails open: emits false and logs only the status when the check fails', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        http.get.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        let result: boolean | undefined;
        service.getMyWouldEndVote('vote-1').subscribe((value) => (result = value));

        expect(result).toBe(false);
        expect(warn).toHaveBeenCalledWith(expect.any(String), 500);
        warn.mockRestore();
      });
    });

    describe('getLinkWouldEndVote', () => {
      const TOKEN = 'synthetic-vote-token';

      it.each([
        [{ vote_uid: 'vote-1', ballot: { vote_status: 'awaiting_response', already_voted: false, voter_removed: false, would_end_vote: true } }, true],
        [{ vote_uid: 'vote-1', ballot: { vote_status: 'awaiting_response', already_voted: false, voter_removed: false } }, false],
      ])('re-reads the link ballot with the token only in the body and maps %j to %s', (ballot, expected) => {
        http.post.mockReturnValue(of(ballot));
        let result: boolean | undefined;
        service.getLinkWouldEndVote(TOKEN).subscribe((value) => (result = value));

        expect(http.post).toHaveBeenCalledWith('/public/api/votes/link-ballot', { vote_token: TOKEN });
        expect(http.post.mock.calls[0][0]).not.toContain(TOKEN);
        expect(result).toBe(expected);
      });

      it('fails open: emits false and logs only the status, never the token', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        http.post.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 502 })));
        let result: boolean | undefined;
        service.getLinkWouldEndVote(TOKEN).subscribe((value) => (result = value));

        expect(result).toBe(false);
        expect(warn).toHaveBeenCalledWith(expect.any(String), 502);
        expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
        warn.mockRestore();
      });
    });
  });
});
