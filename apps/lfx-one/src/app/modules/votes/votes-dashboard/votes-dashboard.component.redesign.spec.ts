// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { Component, NO_ERRORS_SCHEMA, PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import {
  VOTE_LIST_OUTCOME_STATE,
  VOTE_LIST_OUTCOME_TAG,
  VOTE_NEXT_STEP_EXTEND_SETTLE_MS,
  VOTE_NEXT_STEP_KIND,
  VOTE_NEXT_STEP_SUMMARY_REFRESH_MS,
  VOTE_STATUS_COUNT_TRACK_MAX,
} from '@lfx-one/shared/constants';
import { PollStatus, PollType, VoteResponseStatus, VoteSort } from '@lfx-one/shared/enums';
import {
  Committee,
  Lens,
  ProjectContext,
  Vote,
  VoteAwaitingVotesSummary,
  VoteDraftSummary,
  VoteListOutcomeEntry,
  VoteNextStep,
  VoteRecentlyClosedSummary,
  VoteSummary,
} from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteCastDrawerComponent } from '../components/vote-cast-drawer/vote-cast-drawer.component';
import { VotesTableComponent } from '../components/votes-table/votes-table.component';
import { VotesDashboardComponent } from './votes-dashboard.component';
import { feed, NOW, StubVoteCastDrawerComponent, vote } from './votes-dashboard.spec-helper';

/** Signals only, without rendering the dashboard (unit-test-cost.md, STATE_ONLY). */
@Component({ selector: 'lfx-votes-dashboard-state-only', template: '' })
class StateOnlyVotesDashboardComponent extends VotesDashboardComponent {}

const STATE_ONLY = true;

const DAY_MS = 86400000;
const managerSummary = (overrides: Partial<VoteSummary> = {}): VoteSummary => ({
  active_votes: 4,
  closing_soon: 1,
  as_of: new Date(NOW).toISOString(),
  below_quorum_closing_soon: [],
  closing_soon_awaiting_votes: [],
  closing_soon_unknown_counts: 0,
  closing_soon_unmanaged: 0,
  open_turnout: { responses: 6, invited: 10 },
  next_close_time: new Date(NOW + 2 * DAY_MS).toISOString(),
  draft_votes: [],
  recently_closed_votes: [],
  ...overrides,
});
const draftVote = (uid: string, daysAgo: number): VoteDraftSummary => ({
  uid,
  name: `Ballot ${uid}`,
  saved_at: new Date(NOW - daysAgo * DAY_MS).toISOString(),
});
const closedVote = (uid: string, daysAgo: number): VoteRecentlyClosedSummary => ({
  uid,
  name: `Ballot ${uid}`,
  closed_at: new Date(NOW - daysAgo * DAY_MS).toISOString(),
});
const awaiting = (uid: string, days: number): VoteAwaitingVotesSummary => ({
  uid,
  name: `Ballot ${uid}`,
  end_time: new Date(NOW + days * DAY_MS).toISOString(),
  responses: 3,
  invited: 8,
  not_responded: 5,
  votes_needed_for_quorum: null,
});

describe('VotesDashboardComponent redesigned shell (#6219)', () => {
  let fixture: ComponentFixture<VotesDashboardComponent>;
  let dashboard: VotesDashboardComponent;
  let activeLens: WritableSignal<Lens>;
  let activeContext: WritableSignal<ProjectContext | null>;
  let canWrite: WritableSignal<boolean>;
  let myFeed: Vote[];
  let complete: boolean;
  let voteService: Record<string, ReturnType<typeof vi.fn> | unknown>;

  /** Private and protected members, read the way the other dashboard specs do. */
  const read = <T>(name: string): T => (dashboard as unknown as Record<string, () => T>)[name]();
  const call = (name: string, ...args: unknown[]): void => (dashboard as unknown as Record<string, (...a: unknown[]) => void>)[name](...args);
  const element = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  };
  const tabCounts = (): Record<string, number | undefined> =>
    Object.fromEntries(read<{ value: string; count?: number }[]>('redesignTabs').map((tab) => [tab.value, tab.count]));

  async function setup(options: { redesign?: boolean; stateOnly?: boolean } = {}): Promise<void> {
    TestBed.overrideComponent(VotesDashboardComponent, {
      remove: { imports: [VoteCastDrawerComponent] },
      add: { schemas: [NO_ERRORS_SCHEMA], imports: [StubVoteCastDrawerComponent] },
    });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(options.stateOnly ? StateOnlyVotesDashboardComponent : VotesDashboardComponent);
    dashboard = fixture.componentInstance;
    fixture.componentRef.setInput('redesign', options.redesign ?? true);
    await settle();
  }

  async function management(lens: Lens = 'project'): Promise<void> {
    activeContext.set({ uid: 'project-a', name: 'Synthetic Project', slug: 'synthetic-project' });
    activeLens.set(lens);
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
    activeLens = signal<Lens>('me');
    activeContext = signal<ProjectContext | null>(null);
    canWrite = signal(false);
    myFeed = feed;
    complete = true;
    voteService = {
      cancellingVoteUids: signal(new Set<string>()),
      openedVoteUids: signal<ReadonlySet<string>>(new Set()),
      voteCancellationCompleted$: of(),
      getMyVotes: vi.fn(() => of({ votes: myFeed, complete })),
      mergeRecentlyOpenedVotes: (votes: Vote[]) => votes,
      mergeRecentlyCreatedVotes: (votes: Vote[]) => votes,
      isAwaitingInvitationCount: () => false,
      hasVotesAwaitingInvitationCount: () => false,
      getVotesCountByProject: vi.fn(() => of(1)),
      getVotesSummaryByProject: vi.fn(() => of(managerSummary())),
      getVoteStatusCountsByProject: vi.fn(() => of({ all: 9, active: 4, disabled: 2, ended: 3 })),
      getVotesByProjectPaginated: vi.fn(() => of({ data: [vote('managed', 1)], page_token: undefined })),
      // Closed-row outcomes (#6221) the rows-chrome table asks for.
      getVoteOutcomes: vi.fn(() => of({ outcomes: [] })),
    };
    TestBed.configureTestingModule({
      imports: [VotesDashboardComponent, StateOnlyVotesDashboardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        MessageService,
        { provide: PLATFORM_ID, useValue: 'server' },
        { provide: VoteService, useValue: voteService },
        { provide: CommitteeService, useValue: { getCommitteesByProject: vi.fn(() => of([])) } },
        { provide: LensService, useValue: { activeLens } },
        { provide: PersonaService, useValue: { personaLoaded: signal(true), hasBoardRole: signal(true), hasProjectRole: signal(true) } },
        { provide: ProjectContextService, useValue: { activeContext, activeProject: activeContext, canWrite } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }), impersonating: signal(false) } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: MailingListService, useValue: {} },
      ],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
  });

  describe('state', () => {
    beforeEach(async () => setup({ stateOnly: STATE_ONLY }));

    it('opens the Me lens on Needs your vote, with every tab counting the rows it would show', () => {
      expect(read<string>('redesignTab')).toBe('needs-vote');
      expect(read<string>('redesignStatusTab')).toBe(PollStatus.ACTIVE);
      expect(read<string | null>('tableQuickFilter')).toBe('needs-vote');

      const counts = tabCounts();
      for (const tab of ['needs-vote', 'active', 'ended', 'all']) {
        call('onRedesignTabChange', tab);
        expect(read<Vote[]>('redesignMeRows').length).toBe(counts[tab]);
      }
      expect(counts['all']).toBe(feed.length);
      expect(read<{ value: string; highlightCount?: boolean }[]>('redesignTabs').find((tab) => tab.value === 'needs-vote')?.highlightCount).toBe(true);
    });

    it('narrows the Me lens rows and counts to any of several groups', () => {
      call('onRedesignFiltersChange', { groups: ['Alpha Group', 'Beta Group'] });
      call('onRedesignTabChange', 'all');

      const names = read<Vote[]>('redesignMeRows').map((row) => row.committee_name);
      expect(new Set(names)).toEqual(new Set(['Alpha Group', 'Beta Group']));
      expect(tabCounts()['all']).toBe(names.length);
      expect(read<boolean>('redesignFiltersActive')).toBe(true);
    });

    it('applies search and Voting Type to both the rows and the counts', () => {
      call('onRedesignFiltersChange', { search: '  soon ', pollType: PollType.GENERIC });
      call('onRedesignTabChange', 'all');

      expect(read<Vote[]>('redesignMeRows').map((row) => row.uid)).toEqual(['soon']);
      expect(tabCounts()['all']).toBe(1);
    });

    it('shows Drafts and allows Create only to vote managers in a project or foundation', async () => {
      await management();
      expect(read<string>('redesignTab')).toBe('active');
      expect(read<{ value: string }[]>('redesignTabs').map((tab) => tab.value)).toEqual(['active', 'ended', 'all']);
      expect(read<boolean>('canManageVotes')).toBe(false);

      canWrite.set(true);
      expect(read<{ value: string; count?: number }[]>('redesignTabs').map((tab) => [tab.value, tab.count])).toEqual([
        ['active', 4],
        ['disabled', 2],
        ['ended', 3],
        ['all', 9],
      ]);
      expect(read<boolean>('canManageVotes')).toBe(true);

      activeLens.set('me');
      expect(read<boolean>('canManageVotes')).toBe(false);
    });

    it("resets Lowest turnout to the new tab's default sort on a tab change", async () => {
      const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
      canWrite.set(true);
      await management();
      call('onRedesignFiltersChange', { sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      expect(list.mock.lastCall?.[6]).toBe(VoteSort.LOWEST_TURNOUT);

      call('onRedesignTabChange', 'ended');
      await settle();

      expect(read<{ sort: VoteSort }>('filters').sort).toBe(VoteSort.RECENTLY_CLOSED);
      expect(list.mock.lastCall?.[6]).toBe(VoteSort.RECENTLY_CLOSED);
    });

    it('never carries Lowest turnout into the Me lens, whose Needs your vote tab keeps the Active status', async () => {
      canWrite.set(true);
      await management();
      call('onRedesignFiltersChange', { sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      expect(read<{ sort: VoteSort }>('filters').sort).toBe(VoteSort.LOWEST_TURNOUT);

      activeLens.set('me');
      await settle();

      expect(read('filters')).toMatchObject({ status: PollStatus.ACTIVE, sort: VoteSort.CLOSING_SOONEST });
    });

    it('resets Drafts and the list filter when management access disappears', async () => {
      await management();
      canWrite.set(true);
      call('onRedesignTabChange', 'disabled');
      await settle();
      expect(read<{ status: string }>('filters').status).toBe(PollStatus.DISABLED);
      activeContext.set({ uid: 'project-b', name: 'Synthetic Read-only Project', slug: 'read-only-project' });
      canWrite.set(false);
      await settle();
      expect(read<string>('redesignTab')).toBe('active');
      expect(read<{ status: string }>('filters').status).toBe(PollStatus.ACTIVE);
      expect(read<{ value: string }[]>('redesignTabs').some((tab) => tab.value === 'disabled')).toBe(false);
    });

    it('starts Open on its first page when Drafts access disappears on the same project', async () => {
      const list = vi.fn(() => of({ data: [vote('managed', 1)], page_token: 'drafts-cursor' }));
      voteService['getVotesByProjectPaginated'] = list;
      await management();
      canWrite.set(true);
      call('onRedesignTabChange', 'disabled');
      await settle();
      call('onPageChange', { first: 10, rows: 10 });
      await settle();
      expect(read<number>('currentFirst')).toBe(10);

      canWrite.set(false);
      await settle();

      expect(read<string>('redesignTab')).toBe('active');
      expect(read<number>('currentFirst')).toBe(0);
      const [, , cursor, , filters] = list.mock.calls.at(-1) as unknown[];
      expect(cursor).toBeUndefined();
      expect(filters).toContain(`status:${PollStatus.ACTIVE}`);
    });

    for (const lens of ['project', 'foundation'] as const) {
      it(`omits stale close counts until every tracked vote is indexed as ended in ${lens}`, async () => {
        let indexedStatuses: Record<string, PollStatus | null> | undefined;
        const counts = vi.fn(() => of({ all: 9, active: 4, disabled: 2, ended: 3, indexed_statuses: indexedStatuses }));
        voteService['getVoteStatusCountsByProject'] = counts;
        await management(lens);
        expect(tabCounts()['active']).toBe(4);

        call('onVoteClosed', vote('closed-a', 1, { status: PollStatus.ENDED }));
        expect(tabCounts()['active']).toBeUndefined();
        await settle();
        expect(counts).toHaveBeenLastCalledWith('project-a', undefined, undefined, null, ['closed-a']);
        expect(tabCounts()['active']).toBeUndefined(); // mixed-version server, no metadata

        indexedStatuses = { 'closed-a': PollStatus.ACTIVE };
        call('refreshVotes');
        await settle();
        expect(tabCounts()['active']).toBeUndefined(); // stale index

        call('onVoteClosed', vote('closed-b', 1, { status: PollStatus.ENDED }));
        indexedStatuses = { 'closed-a': PollStatus.ENDED, 'closed-b': PollStatus.ACTIVE };
        call('refreshVotes');
        await settle();
        expect(tabCounts()['ended']).toBeUndefined();

        indexedStatuses = { 'closed-a': PollStatus.ENDED, 'closed-b': PollStatus.ENDED };
        call('refreshVotes');
        await settle();
        expect(tabCounts()['active']).toBe(4);
        expect(tabCounts()['ended']).toBe(3); // no guessed adjustments

        activeContext.set({ uid: 'project-b', name: 'Synthetic Other Project', slug: 'other-project' });
        await settle();
        expect(counts).toHaveBeenLastCalledWith('project-b', undefined, undefined, null);
        expect(tabCounts()['active']).toBe(4);
      });

      for (const excludedBy of [{ groups: ['Beta Group'] }, { pollType: PollType.INSTANT_RUNOFF_VOTE }]) {
        it(`keeps unrelated filtered counts visible after a close in ${lens}: ${JSON.stringify(excludedBy)}`, async () => {
          let indexedStatus: PollStatus | null = PollStatus.ACTIVE;
          const counts = vi.fn(() => of({ all: 9, active: 4, disabled: 2, ended: 3, indexed_statuses: { 'closed-a': indexedStatus } }));
          voteService['getVoteStatusCountsByProject'] = counts;
          await management(lens);
          call('onVoteClosed', vote('closed-a', 1, { status: PollStatus.ENDED, name: 'Alpha ballot', poll_type: PollType.GENERIC }));
          await settle();
          expect(tabCounts()['active']).toBeUndefined();

          // A successful narrowed drain cannot provide reconciliation evidence for Alpha.
          indexedStatus = null;
          call('onRedesignFiltersChange', excludedBy);
          await settle();
          expect(tabCounts()['active']).toBe(4);
          expect(counts.mock.lastCall).toHaveLength(4); // no unrelated closed ID requested
          call('refreshVotes');
          await settle();
          expect(tabCounts()['all']).toBe(9);

          // Exclusion is not retirement: returning must still reject the stale Alpha index.
          indexedStatus = PollStatus.ACTIVE;
          call('onRedesignFiltersChange', { groups: [], search: '', pollType: null });
          await settle();
          expect(tabCounts()['active']).toBeUndefined();
          expect(counts).toHaveBeenLastCalledWith('project-a', undefined, undefined, null, ['closed-a']);

          indexedStatus = PollStatus.ENDED;
          call('refreshVotes');
          await settle();
          expect(tabCounts()['active']).toBe(4);
          expect(tabCounts()['ended']).toBe(3);
          call('refreshVotes');
          await settle();
          expect(counts).toHaveBeenLastCalledWith('project-a', undefined, undefined, null);
        });
      }

      for (const search of ['budget alpha', 'Alpha bud', 'unrelated']) {
        it(`retains search-filtered close reconciliation in ${lens}: ${search}`, async () => {
          let indexedStatus: PollStatus | null = PollStatus.ACTIVE;
          const counts = vi.fn(() => of({ all: 9, active: 4, disabled: 2, ended: 3, indexed_statuses: { 'closed-a': indexedStatus } }));
          voteService['getVoteStatusCountsByProject'] = counts;
          await management(lens);
          call('onVoteClosed', vote('closed-a', 1, { status: PollStatus.ENDED, name: 'Alpha budget' }));
          await settle();
          call('onRedesignFiltersChange', { search });
          await settle();
          expect(counts.mock.lastCall?.at(-1)).toEqual(['closed-a']);
          expect(tabCounts()['active']).toBeUndefined();

          indexedStatus = null;
          call('refreshVotes');
          await settle();
          expect(tabCounts()['active']).toBeUndefined();

          indexedStatus = PollStatus.ENDED;
          call('refreshVotes');
          await settle();
          expect(tabCounts()['active']).toBe(4);
        });
      }

      for (const filter of [{ groups: ['Alpha Group'] }, { pollType: PollType.INSTANT_RUNOFF_VOTE }]) {
        it(`keeps counts unavailable when close membership is unknown in ${lens}: ${JSON.stringify(filter)}`, async () => {
          let indexedStatus: PollStatus | null = null;
          const counts = vi.fn(() => of({ all: 9, active: 4, disabled: 2, ended: 3, indexed_statuses: { 'closed-a': indexedStatus } }));
          voteService['getVoteStatusCountsByProject'] = counts;
          await management(lens);
          call('onRedesignFiltersChange', filter);
          await settle();
          call('onVoteClosed', vote('closed-a', 1, { status: PollStatus.ENDED, committee_name: undefined, poll_type: undefined }));
          await settle();

          expect(counts.mock.lastCall?.at(-1)).toEqual(['closed-a']);
          expect(tabCounts()['active']).toBeUndefined(); // null could mean unknown, not exclusion
          indexedStatus = PollStatus.ACTIVE;
          call('refreshVotes');
          await settle();
          expect(tabCounts()['active']).toBeUndefined();

          indexedStatus = PollStatus.ENDED;
          call('refreshVotes');
          await settle();
          expect(tabCounts()['active']).toBe(4);
        });
      }
    }

    it("tracks a close that finishes after a project switch under the vote's own project", async () => {
      const counts = vi.fn((_uid: string, _search?: string, _group?: string, _pollType?: unknown, closed?: string[]) =>
        of({ all: 9, active: 4, disabled: 2, ended: 3, ...(closed && { indexed_statuses: Object.fromEntries(closed.map((uid) => [uid, PollStatus.ACTIVE])) }) })
      );
      voteService['getVoteStatusCountsByProject'] = counts;
      await management();
      activeContext.set({ uid: 'project-b', name: 'Synthetic Other Project', slug: 'other-project' });
      await settle();

      call('onVoteClosed', vote('closed-a', 1, { status: PollStatus.ENDED })); // started in project-a
      await settle();
      expect(counts).toHaveBeenLastCalledWith('project-b', undefined, undefined, null);
      expect(tabCounts()['active']).toBe(4);

      activeContext.set({ uid: 'project-a', name: 'Synthetic Project', slug: 'synthetic-project' });
      await settle();
      expect(counts).toHaveBeenLastCalledWith('project-a', undefined, undefined, null, ['closed-a']);
      expect(tabCounts()['active']).toBeUndefined(); // project-a's index still reports it open
    });

    it('retires confirmed closes so sequential closes past the tracking limit keep their badges', async () => {
      const counts = vi.fn((_uid: string, _search?: string, _group?: string, _pollType?: unknown, closed?: string[]) =>
        of({ all: 9, active: 4, disabled: 2, ended: 3, ...(closed && { indexed_statuses: Object.fromEntries(closed.map((uid) => [uid, PollStatus.ENDED])) }) })
      );
      voteService['getVoteStatusCountsByProject'] = counts;
      await management();

      for (let index = 0; index <= VOTE_STATUS_COUNT_TRACK_MAX; index++) {
        call('onVoteClosed', vote(`closed-${index}`, 1, { status: PollStatus.ENDED }));
        await settle();
        expect(counts).toHaveBeenLastCalledWith('project-a', undefined, undefined, null, [`closed-${index}`]);
        expect(tabCounts()['active']).toBe(4);
      }
    });

    it('does not change the legacy close-count request or badges', async () => {
      fixture.componentRef.setInput('redesign', false);
      await management();
      call('onVoteClosed', vote('closed-a', 1, { status: PollStatus.ENDED }));
      await settle();

      expect(tabCounts()['active']).toBe(4);
      expect(voteService['getVoteStatusCountsByProject']).toHaveBeenLastCalledWith('project-a', undefined, undefined, null);
    });

    it('sends several groups as filters_or clauses to the list, total and tab counts', async () => {
      await management();
      call('onRedesignFiltersChange', { groups: ['Alpha Group', 'Beta Group'] });
      await settle();

      const orClauses = ['committee_name:Alpha Group', 'committee_name:Beta Group'];
      expect((voteService['getVotesByProjectPaginated'] as ReturnType<typeof vi.fn>).mock.lastCall?.[7]).toEqual(orClauses);
      expect((voteService['getVotesCountByProject'] as ReturnType<typeof vi.fn>).mock.lastCall?.[3]).toEqual(orClauses);
      expect((voteService['getVoteStatusCountsByProject'] as ReturnType<typeof vi.fn>).mock.lastCall?.[2]).toEqual(['Alpha Group', 'Beta Group']);
    });

    it('keeps one group as a single filters clause', async () => {
      await management();
      call('onRedesignFiltersChange', { groups: ['Alpha Group'] });
      await settle();

      const lastCall = (voteService['getVotesByProjectPaginated'] as ReturnType<typeof vi.fn>).mock.lastCall;
      expect(lastCall?.[4]).toEqual([`status:${PollStatus.ACTIVE}`, 'committee_name:Alpha Group']);
      expect(lastCall?.[7]).toBeUndefined();
    });

    it('asks for the summary only for a project writer, with the selected groups as repeated params (#6223)', async () => {
      await management();
      expect(read<boolean>('managesVotesInScope')).toBe(false);
      expect(voteService['getVotesSummaryByProject']).not.toHaveBeenCalled();
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();

      canWrite.set(true);
      await settle();
      expect(voteService['getVotesSummaryByProject']).toHaveBeenLastCalledWith('project-a', undefined);
      expect(read<VoteNextStep | null>('nextStep')).toEqual({
        kind: VOTE_NEXT_STEP_KIND.ALL_QUIET,
        openCount: 4,
        turnout: { responses: 6, invited: 10 },
        nextCloseTime: new Date(NOW + 2 * DAY_MS).toISOString(),
      });

      call('onRedesignFiltersChange', { groups: ['Alpha Group', 'Beta Group'] });
      await settle();
      expect(voteService['getVotesSummaryByProject']).toHaveBeenLastCalledWith('project-a', ['Alpha Group', 'Beta Group']);
    });

    it('asks for the summary for a writer of a group in scope (#6223)', async () => {
      vi.mocked(TestBed.inject(CommitteeService).getCommitteesByProject).mockReturnValue(
        of([{ uid: 'group-a', name: 'Alpha Group', writer: true } as Committee])
      );
      await management('foundation');

      expect(read<boolean>('managesVotesInScope')).toBe(true);
      expect(voteService['getVotesSummaryByProject']).toHaveBeenCalledWith('project-a', undefined);
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.ALL_QUIET);
    });

    it('hides the manager banner while the summary loads, and offers a retry when it fails (#6223)', async () => {
      canWrite.set(true);
      voteService['getVotesSummaryByProject'] = vi.fn(() => NEVER);
      await management();
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();

      voteService['getVotesSummaryByProject'] = vi.fn(() => throwError(() => new Error('summary failed')));
      call('retryManagementSummary');
      await settle();
      expect(read<VoteNextStep | null>('nextStep')).toEqual({ kind: VOTE_NEXT_STEP_KIND.SUMMARY_ERROR });
      expect(read<Vote[]>('votes').map((row) => row.uid)).toEqual(['managed']);

      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: [awaiting('soon', 1)] })));
      call('retryManagementSummary');
      await settle();
      expect(voteService['getVotesSummaryByProject']).toHaveBeenCalledTimes(1);
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.CLOSING_SOON);
    });

    it('keeps an extended vote out of the closing-soon banner until the summary agrees (#6223)', async () => {
      canWrite.set(true);
      const listed = [awaiting('extended', 1), awaiting('other', 2)];
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: listed })));
      await management();
      const closingUids = (): string[] => {
        const step = read<VoteNextStep | null>('nextStep');
        return step?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON ? step.votes.map((entry) => entry.uid) : [];
      };
      expect(closingUids()).toEqual(['extended', 'other']);

      call('onVoteExtended', vote('extended', 10));
      await settle();
      // The refreshed summary still lags with the old deadline; the override keeps the vote out.
      expect(closingUids()).toEqual(['other']);

      // A summary that omits the vote (e.g. a Group selection that excludes it) proves nothing: the override stays.
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: [listed[1]] })));
      call('retryManagementSummary');
      await settle();
      expect(read<ReadonlyMap<string, string>>('extendedEndTimes').size).toBe(1);
      expect(closingUids()).toEqual(['other']);

      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: listed })));
      call('retryManagementSummary');
      await settle();
      expect(closingUids()).toEqual(['other']);

      // Once the summary lists the new deadline it agrees, and the override is dropped.
      const caughtUp = { ...listed[0], end_time: vote('extended', 10).end_time };
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: [caughtUp, listed[1]] })));
      call('retryManagementSummary');
      await settle();
      expect(read<ReadonlyMap<string, string>>('extendedEndTimes').size).toBe(0);
    });

    it('drops an extend override once the summary lists a later deadline, e.g. another manager extended further (#6223)', async () => {
      canWrite.set(true);
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: [awaiting('extended', 1)] })));
      await management();

      call('onVoteExtended', vote('extended', 2));
      await settle();
      expect(read<ReadonlyMap<string, string>>('extendedEndTimes').size).toBe(1);

      // The index has caught up with a later extend than ours: the saved, older deadline must not replace it.
      const later = awaiting('extended', 2.5);
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: [later] })));
      call('retryManagementSummary');
      await settle();
      expect(read<ReadonlyMap<string, string>>('extendedEndTimes').size).toBe(0);
      const step = read<VoteNextStep | null>('nextStep');
      expect(step?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON ? step.votes.map((entry) => entry.end_time) : []).toEqual([later.end_time]);
    });

    it('drops a vote closed here from the banner while the summary still lists it as open (#6223)', async () => {
      canWrite.set(true);
      const listed = [awaiting('closing', 1), awaiting('other', 2)];
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: listed })));
      await management();

      call('onVoteClosed', vote('closing', 1, { status: PollStatus.ENDED }));
      await settle();
      const step = read<VoteNextStep | null>('nextStep');
      expect(step?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON && step.votes.map((entry) => entry.uid)).toEqual(['other']);
    });

    it('keeps the manager banner through the summary reload an extend or close starts, but not across a Group change (#6223)', async () => {
      canWrite.set(true);
      const listed = [awaiting('extended', 1), awaiting('closing', 2), awaiting('other', 2.5)];
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: listed })));
      await management();
      const closingUids = (): string[] | null => {
        const step = read<VoteNextStep | null>('nextStep');
        return step?.kind === VOTE_NEXT_STEP_KIND.CLOSING_SOON ? step.votes.map((entry) => entry.uid) : null;
      };

      // The reloads never answer: the banner stays on the last summary, with each change applied at once.
      voteService['getVotesSummaryByProject'] = vi.fn(() => NEVER);
      call('onVoteExtended', vote('extended', 10));
      await settle();
      expect(read<boolean>('managementSummaryLoading')).toBe(true);
      expect(closingUids()).toEqual(['closing', 'other']);

      call('onVoteClosed', vote('closing', 2, { status: PollStatus.ENDED }));
      await settle();
      expect(closingUids()).toEqual(['other']);

      // Another Group selection is another summary: nothing is shown until it loads.
      call('onRedesignFiltersChange', { groups: ['Alpha Group'] });
      await settle();
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();
    });

    it("hides an unconfirmed close's deadline as the next close, and restores it once the index confirms the close (#6223)", async () => {
      canWrite.set(true);
      await management();
      const nextClose = (): string | null | false => {
        const step = read<VoteNextStep | null>('nextStep');
        return step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && step.nextCloseTime;
      };
      // managerSummary's next close is two days out, the same instant as this closed vote's deadline.
      expect(nextClose()).toBe(vote('shared', 2).end_time);

      call('onVoteClosed', vote('shared', 2, { status: PollStatus.ENDED, poll_type: PollType.GENERIC }));
      await settle();
      expect(nextClose()).toBeNull();

      // The summary ignores Voting Type, so a type that excludes the close keeps its deadline out too.
      call('onRedesignFiltersChange', { pollType: PollType.MAJORITY });
      await settle();
      expect(nextClose()).toBeNull();
      call('onRedesignFiltersChange', { pollType: null });
      await settle();

      voteService['getVoteStatusCountsByProject'] = vi.fn(() =>
        of({ all: 9, active: 4, disabled: 2, ended: 3, indexed_statuses: { shared: PollStatus.ENDED } })
      );
      (dashboard as unknown as { refresh$: { next(): void } }).refresh$.next();
      await settle();
      expect(nextClose()).toBe(vote('shared', 2).end_time);
    });

    it("keeps a closed vote's deadline out of a held summary after the index confirms the close, until the summary reloads (#6223)", async () => {
      canWrite.set(true);
      await management();
      const nextClose = (): string | null | false => {
        const step = read<VoteNextStep | null>('nextStep');
        return step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && step.nextCloseTime;
      };
      expect(nextClose()).toBe(vote('shared', 2).end_time);

      // The status counts confirm the close at once, while the summary reload never answers.
      voteService['getVotesSummaryByProject'] = vi.fn(() => NEVER);
      // A close in another project (finishing after a project switch) cannot stale this summary, even at the same instant.
      call('onVoteClosed', vote('elsewhere', 2, { status: PollStatus.ENDED, project_uid: 'project-b' }));
      await settle();
      expect(nextClose()).toBe(vote('shared', 2).end_time);

      voteService['getVoteStatusCountsByProject'] = vi.fn(() =>
        of({ all: 9, active: 4, disabled: 2, ended: 3, indexed_statuses: { shared: PollStatus.ENDED } })
      );
      call('onVoteClosed', vote('shared', 2, { status: PollStatus.ENDED }));
      await settle();
      expect(read<boolean>('managementSummaryLoading')).toBe(true);
      expect(nextClose()).toBeNull();

      // A summary read after the close is trusted again.
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary()));
      (dashboard as unknown as { refresh$: { next(): void } }).refresh$.next();
      await settle();
      expect(nextClose()).toBe(vote('shared', 2).end_time);
    });

    it('leaves the next close out after an extend until the settle re-read lands (#6223)', async () => {
      canWrite.set(true);
      await management();
      const nextClose = (): string | null | false => {
        const step = read<VoteNextStep | null>('nextStep');
        return step?.kind === VOTE_NEXT_STEP_KIND.ALL_QUIET && step.nextCloseTime;
      };
      // managerSummary's next close is two days out; the extended vote is not in the closing-soon list.
      expect(nextClose()).toBe(vote('far', 2).end_time);

      // The reload the extend starts still reports the old deadline, so the time is left out.
      call('onVoteExtended', vote('far', 10));
      await settle();
      expect(nextClose()).toBeNull();

      const summaryCalls = vi.mocked(voteService['getVotesSummaryByProject'] as ReturnType<typeof vi.fn>);
      const before = summaryCalls.mock.calls.length;
      summaryCalls.mockImplementation(() => of(managerSummary({ next_close_time: vote('far', 10).end_time })));
      await vi.advanceTimersByTimeAsync(VOTE_NEXT_STEP_EXTEND_SETTLE_MS);
      await settle();
      expect(summaryCalls.mock.calls.length).toBe(before + 1);
      expect(nextClose()).toBe(vote('far', 10).end_time);
    });

    it('waits for a foreground summary load before the settle re-read (#6223)', async () => {
      canWrite.set(true);
      await management();
      call('onVoteExtended', vote('far', 10));
      await settle();

      // A Group change starts a foreground load that is still running when the settle window ends.
      const foreground = new Subject<VoteSummary>();
      const summaryCalls = vi.mocked(voteService['getVotesSummaryByProject'] as ReturnType<typeof vi.fn>);
      summaryCalls.mockImplementation(() => foreground);
      call('onRedesignFiltersChange', { groups: ['Alpha Group'] });
      await settle();
      const before = summaryCalls.mock.calls.length;
      await vi.advanceTimersByTimeAsync(VOTE_NEXT_STEP_EXTEND_SETTLE_MS);
      await settle();
      expect(summaryCalls.mock.calls.length).toBe(before);
      expect(read<boolean>('managementSummaryLoading')).toBe(true);

      // Its failure still offers a retry; only then does the settle re-read run, and a silent failure leaves the retry up.
      summaryCalls.mockImplementation(() => throwError(() => new Error('settle read failed')));
      foreground.error(new Error('summary failed'));
      await settle();
      expect(summaryCalls.mock.calls.length).toBe(before + 1);
      expect(read<VoteNextStep | null>('nextStep')).toEqual({ kind: VOTE_NEXT_STEP_KIND.SUMMARY_ERROR });
    });

    it('leaves the legacy summary request unchanged for every viewer (#6223)', async () => {
      fixture.componentRef.setInput('redesign', false);
      await management();
      expect(voteService['getVotesSummaryByProject']).toHaveBeenLastCalledWith('project-a', undefined);
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();
    });

    for (const lens of ['project', 'foundation'] as const) {
      for (const total of [0, 2, undefined]) {
        it(`classifies filtered empty ${lens} tabs with total ${total}`, async () => {
          voteService['getVotesByProjectPaginated'] = vi.fn(() => of({ data: [], page_token: undefined }));
          voteService['getVoteStatusCountsByProject'] = vi.fn(() =>
            total === undefined ? throwError(() => new Error('Synthetic count failure')) : of({ all: total, active: 0, disabled: 0, ended: total })
          );
          await management(lens);
          call('onRedesignFiltersChange', { groups: ['Alpha Group'], search: 'budget', pollType: PollType.GENERIC });
          await settle();
          expect(read<string | null>('redesignEmptyState')).toBe(total === 0 ? 'no-matches' : 'tab-empty');
        });
      }
    }

    it('picks the empty state from the filters, the tab and the feed', () => {
      call('onRedesignFiltersChange', { search: 'no such vote' });
      expect(read<string | null>('redesignEmptyState')).toBe('no-matches');

      call('clearRedesignFilters');
      expect(read<string | null>('redesignEmptyState')).toBeNull();
    });
  });

  describe('state, manager summary refresh (#6223)', () => {
    beforeEach(async () => {
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'browser' });
      await setup({ stateOnly: STATE_ONLY });
    });

    it('silently re-reads the summary on a timer so a vote entering the window reaches the banner', async () => {
      canWrite.set(true);
      await management();
      const summaryCalls = vi.mocked(voteService['getVotesSummaryByProject'] as ReturnType<typeof vi.fn>);
      const before = summaryCalls.mock.calls.length;
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.ALL_QUIET);

      summaryCalls.mockImplementation(() => of(managerSummary({ closing_soon_awaiting_votes: [awaiting('entered', 2)] })));
      await vi.advanceTimersByTimeAsync(VOTE_NEXT_STEP_SUMMARY_REFRESH_MS);
      await settle();

      expect(summaryCalls.mock.calls.length).toBe(before + 1);
      expect(read<boolean>('managementSummaryLoading')).toBe(false);
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.CLOSING_SOON);
    });

    it('does not poll the summary for a viewer who cannot manage votes', async () => {
      await management();
      await vi.advanceTimersByTimeAsync(2 * VOTE_NEXT_STEP_SUMMARY_REFRESH_MS);
      expect(voteService['getVotesSummaryByProject']).not.toHaveBeenCalled();
    });
  });

  describe('state, drafts and results next steps (#7445)', () => {
    const nextStep = (): VoteNextStep | null => read<VoteNextStep | null>('nextStep');
    const resultUids = (): string[] | null => {
      const step = nextStep();
      return step?.kind === VOTE_NEXT_STEP_KIND.RESULTS_READY ? step.votes.map((entry) => entry.uid) : null;
    };
    const summaryOf = (overrides: Partial<VoteSummary>): void => {
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary(overrides)));
    };

    describe('on the server', () => {
      beforeEach(async () => setup({ stateOnly: STATE_ONLY }));

      it('shows drafts to a project writer, and goes straight to results for a writer of a group only', async () => {
        vi.mocked(TestBed.inject(CommitteeService).getCommitteesByProject).mockReturnValue(
          of([{ uid: 'group-a', name: 'Alpha Group', writer: true } as Committee])
        );
        summaryOf({ draft_votes: [draftVote('old', 6), draftVote('new', 1)], recently_closed_votes: [closedVote('done', 1)] });
        await management();
        expect(resultUids()).toEqual(['done']);

        canWrite.set(true);
        await settle();
        expect(nextStep()).toEqual({ kind: VOTE_NEXT_STEP_KIND.DRAFTS, count: 2, oldest: draftVote('old', 6) });
      });

      it('stops calling a vote opened in this session a draft while the summary still lists it', async () => {
        summaryOf({ draft_votes: [draftVote('sent', 6), draftVote('unsent', 1)] });
        canWrite.set(true);
        await management();
        expect(nextStep()).toMatchObject({ count: 2, oldest: { uid: 'sent' } });

        (voteService['openedVoteUids'] as WritableSignal<ReadonlySet<string>>).set(new Set(['sent']));
        expect(nextStep()).toEqual({ kind: VOTE_NEXT_STEP_KIND.DRAFTS, count: 1, oldest: draftVote('unsent', 1) });
      });

      it('never asks for outcomes', async () => {
        summaryOf({ recently_closed_votes: [closedVote('done', 1)] });
        canWrite.set(true);
        await management();
        expect(resultUids()).toEqual(['done']);
        expect(voteService['getVoteOutcomes']).not.toHaveBeenCalled();
      });

      it.each([
        ['onNextStepReviewDrafts', 'disabled'],
        ['onNextStepSeeResults', 'ended'],
      ])('%s opens the %s tab with search and Voting Type cleared and Group kept', async (handler, tab) => {
        canWrite.set(true);
        await management();
        call('onRedesignFiltersChange', { groups: ['Alpha Group'], search: 'budget', pollType: PollType.GENERIC });
        await settle();

        call(handler, null);
        await settle();

        expect(read<string>('redesignTab')).toBe(tab);
        expect(read('filters')).toMatchObject({ status: tab, search: '', pollType: null, groups: ['Alpha Group'] });
      });

      it.each([
        ['onNextStepReviewDrafts', 'disabled'],
        ['onNextStepSeeResults', 'ended'],
      ])('%s reloads the first page when the %s tab is already open on a later one', async (handler, tab) => {
        const list = vi.fn(() => of({ data: [vote('managed', 1)], page_token: 'page-2-cursor' }));
        voteService['getVotesByProjectPaginated'] = list;
        canWrite.set(true);
        await management();
        call('onRedesignTabChange', tab);
        await settle();
        call('onPageChange', { first: 10, rows: 10 });
        await settle();
        expect((list.mock.lastCall as unknown[] | undefined)?.[2]).toBe('page-2-cursor');
        list.mockClear();

        call(handler, null);
        await settle();

        expect(read<number>('currentFirst')).toBe(0);
        expect(list).toHaveBeenCalledTimes(1);
        const [, , cursor, , filters] = list.mock.lastCall as unknown as unknown[];
        expect(cursor).toBeUndefined();
        expect(filters).toContain(`status:${tab}`);
      });

      it('requests the list once when Review drafts leaves a later page of another tab', async () => {
        const list = vi.fn(() => of({ data: [vote('managed', 1)], page_token: 'page-2-cursor' }));
        voteService['getVotesByProjectPaginated'] = list;
        canWrite.set(true);
        await management();
        call('onPageChange', { first: 10, rows: 10 });
        await settle();
        list.mockClear();

        call('onNextStepReviewDrafts');
        await settle();

        expect(list).toHaveBeenCalledTimes(1);
        expect((list.mock.lastCall as unknown as unknown[])[2]).toBeUndefined();
      });

      it("opens the vote's results when only one vote closed, leaving the list alone", async () => {
        const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
        canWrite.set(true);
        await management();
        call('onNextStepSeeResults', 'done');
        expect(navigate).toHaveBeenCalledWith(['/votes', 'done'], { queryParams: { tab: 'results' } });
        expect(read<string>('redesignTab')).toBe('active');
      });

      it("adds a vote closed here at once, only in the summary's project and Group", async () => {
        const early = { status: PollStatus.ENDED, early_end_time: new Date(NOW).toISOString() };
        summaryOf({ recently_closed_votes: [closedVote('done', 1)] });
        canWrite.set(true);
        await management();
        call('onRedesignFiltersChange', { groups: ['Alpha Group'] });
        await settle();

        call('onVoteClosed', vote('here', 5, early));
        call('onVoteClosed', vote('other-group', 5, { ...early, committee_name: 'Beta Group' }));
        call('onVoteClosed', vote('other-project', 5, { ...early, project_uid: 'project-b' }));
        // A close response may omit the group, which is no proof the vote belongs to the selected one.
        call('onVoteClosed', vote('no-group', 5, { ...early, committee_name: undefined }));
        await settle();
        expect(resultUids()).toEqual(['here', 'done']);

        call('onRedesignFiltersChange', { groups: [] });
        await settle();
        expect(resultUids()).toEqual(['here', 'no-group', 'other-group', 'done']);
      });
    });

    describe('outcomes in the browser', () => {
      const outcome = (uid: string, state: VoteListOutcomeEntry['state']): VoteListOutcomeEntry => ({
        uid,
        state,
        tag: state === VOTE_LIST_OUTCOME_STATE.FINAL ? VOTE_LIST_OUTCOME_TAG.PASSED : null,
        tally: null,
      });
      const outcomeCalls = (): unknown[][] => (voteService['getVoteOutcomes'] as ReturnType<typeof vi.fn>).mock.calls;

      beforeEach(async () => {
        TestBed.overrideProvider(PLATFORM_ID, { useValue: 'browser' });
        canWrite.set(true);
      });

      it('asks once per summary read for the two named votes, and never again for a final one', async () => {
        voteService['getVoteOutcomes'] = vi.fn(() =>
          of({ outcomes: [outcome('a', VOTE_LIST_OUTCOME_STATE.FINAL), outcome('b', VOTE_LIST_OUTCOME_STATE.HELD)] })
        );
        // A new summary object per read, as over HTTP.
        summaryOf({ recently_closed_votes: [closedVote('a', 1), closedVote('b', 2), closedVote('c', 3)] });
        await setup({ stateOnly: STATE_ONLY });
        await management();
        expect(outcomeCalls()).toEqual([[['a', 'b']]]);
        expect(read<ReadonlyMap<string, VoteListOutcomeEntry>>('nextStepOutcomes').get('a')?.tag).toBe(VOTE_LIST_OUTCOME_TAG.PASSED);

        // The list's minute clock moves on without a new request.
        await vi.advanceTimersByTimeAsync(2 * 60_000);
        await settle();
        expect(outcomeCalls()).toHaveLength(1);

        call('retryManagementSummary');
        await settle();
        expect(outcomeCalls()).toEqual([[['a', 'b']], [['b']]]);
      });

      it('keeps naming the votes when the request fails, and asks again with the next summary', async () => {
        voteService['getVoteOutcomes'] = vi.fn(() => throwError(() => new Error('outcomes failed')));
        summaryOf({ recently_closed_votes: [closedVote('a', 1)] });
        await setup({ stateOnly: STATE_ONLY });
        await management();
        expect(resultUids()).toEqual(['a']);
        expect(read<ReadonlyMap<string, VoteListOutcomeEntry>>('nextStepOutcomes').size).toBe(0);

        call('retryManagementSummary');
        await settle();
        expect(outcomeCalls()).toHaveLength(2);
      });

      it.each([
        ['another state shows', true, { draft_votes: [draftVote('old', 6)] }],
        ['the redesign is off', false, {}],
      ])('asks for nothing while %s', async (_case, redesign, overrides) => {
        summaryOf({ recently_closed_votes: [closedVote('a', 1)], ...overrides });
        await setup({ stateOnly: STATE_ONLY, redesign });
        await management();
        expect(voteService['getVotesSummaryByProject']).toHaveBeenCalled();
        expect(outcomeCalls()).toHaveLength(0);
      });
    });
  });

  describe('state, Me lens next-step banner (#6223)', () => {
    it('counts N and M exactly as the Needs your vote and Open badges, naming the vote that closes soonest', async () => {
      await setup({ stateOnly: STATE_ONLY });
      const step = read<VoteNextStep | null>('nextStep');

      expect(step).toMatchObject({ kind: VOTE_NEXT_STEP_KIND.ME_PENDING, needsVote: tabCounts()['needs-vote'], openCount: tabCounts()['active'] });
      expect(step?.kind === VOTE_NEXT_STEP_KIND.ME_PENDING && step.nextVote?.uid).toBe('beta');
    });

    it('opens the cast drawer for the named vote, and drops N with the badge once the ballot is cast', async () => {
      await setup({ stateOnly: STATE_ONLY });
      const before = tabCounts()['needs-vote'] ?? 0;

      call('onNextStepStartVoting', 'beta');
      expect(read<boolean>('castDrawerVisible')).toBe(true);
      expect(read<string | null>('castDrawerVoteId')).toBe('beta');

      call('onCastVoteSubmitted', 'beta');
      await settle();
      const step = read<VoteNextStep | null>('nextStep');
      expect(tabCounts()['needs-vote']).toBe(before - 1);
      expect(step?.kind === VOTE_NEXT_STEP_KIND.ME_PENDING && step.needsVote).toBe(before - 1);
      expect(step?.kind === VOTE_NEXT_STEP_KIND.ME_PENDING && step.nextVote?.uid).toBe('outside');
    });

    it('is caught up only when every open vote is confirmed responded', async () => {
      myFeed = [vote('done', 2, { response_status: VoteResponseStatus.RESPONDED })];
      await setup({ stateOnly: STATE_ONLY });
      expect(read<VoteNextStep | null>('nextStep')).toEqual({ kind: VOTE_NEXT_STEP_KIND.ME_CAUGHT_UP, openCount: 1 });
    });

    it('claims no caught-up state while filters hide a vote that still needs the ballot', async () => {
      await setup({ stateOnly: STATE_ONLY });
      expect(tabCounts()['needs-vote']).toBeGreaterThan(0);

      call('onRedesignFiltersChange', { search: 'no such vote' });
      expect(read<string | null>('redesignEmptyState')).toBe('no-matches');
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();

      call('clearRedesignFilters');
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.ME_PENDING);
    });

    it('claims no caught-up state while filters show only responded open votes and hide one that needs the ballot', async () => {
      myFeed = [vote('budget', 2, { name: 'Alpha budget', response_status: VoteResponseStatus.RESPONDED }), vote('charter', 3, { name: 'Beta charter' })];
      await setup({ stateOnly: STATE_ONLY });
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.ME_PENDING);

      call('onRedesignFiltersChange', { search: 'budget' });
      expect(tabCounts()['active']).toBe(1);
      expect(tabCounts()['needs-vote']).toBe(0);
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();

      call('clearRedesignFilters');
      expect(read<VoteNextStep | null>('nextStep')?.kind).toBe(VOTE_NEXT_STEP_KIND.ME_PENDING);
    });

    it('shows no banner with an unknown open response', async () => {
      myFeed = [vote('unknown', 2, { response_status: undefined })];
      await setup({ stateOnly: STATE_ONLY });
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();
    });

    it('shows no banner while the feed is incomplete', async () => {
      complete = false;
      await setup({ stateOnly: STATE_ONLY });
      expect(read<VoteNextStep | null>('nextStep')).toBeNull();
    });
  });

  describe('state, Me lens feed edge cases', () => {
    for (const filters of [{ groups: ['Alpha Group'] }, { search: 'budget' }, { pollType: PollType.GENERIC }]) {
      it(`keeps other-tab matches distinct from no matches: ${JSON.stringify(filters)}`, async () => {
        myFeed = [vote('closed', 2, { name: 'Alpha budget', status: PollStatus.ENDED, poll_type: PollType.GENERIC })];
        await setup({ stateOnly: STATE_ONLY });
        call('onRedesignTabChange', 'active');
        call('onRedesignFiltersChange', filters);
        expect(tabCounts()['all']).toBe(1);
        expect(read<string | null>('redesignEmptyState')).toBe('tab-empty');
        call('onRedesignTabChange', 'needs-vote');
        expect(read<string | null>('redesignEmptyState')).toBe('tab-empty');
        expect(read<Vote[]>('redesignMeRows')).toEqual([]);
      });
    }

    it('uses fully filtered Me totals, not summary tiles, for no matches', async () => {
      myFeed = [vote('closed', 2, { name: 'Alpha budget', status: PollStatus.ENDED, poll_type: PollType.GENERIC })];
      await setup({ stateOnly: STATE_ONLY });
      call('onRedesignFiltersChange', { pollType: PollType.INSTANT_RUNOFF_VOTE });
      expect(read<Vote[]>('myVotesSummaryScope')).toHaveLength(1);
      expect(read<string | null>('redesignEmptyState')).toBe('no-matches');
    });

    it('is caught up when nothing awaits a ballot', async () => {
      myFeed = [vote('done', 2, { response_status: VoteResponseStatus.RESPONDED })];
      await setup({ stateOnly: STATE_ONLY });

      expect(read<string | null>('redesignEmptyState')).toBe('caught-up');
      expect(read<{ value: string; highlightCount?: boolean }[]>('redesignTabs')[0].highlightCount).toBe(false);
    });

    it('is caught up on Needs your vote when the unfiltered feed contains only closed votes', async () => {
      myFeed = [vote('closed', -2, { status: PollStatus.ENDED, response_status: undefined })];
      await setup({ stateOnly: STATE_ONLY });

      expect(read<boolean>('redesignFiltersActive')).toBe(false);
      expect(read<Vote[]>('redesignMeRows')).toEqual([]);
      expect(tabCounts()['all']).toBe(1);
      expect(tabCounts()['needs-vote']).toBe(0);
      expect(read<string | null>('redesignEmptyState')).toBe('caught-up');
    });

    for (const withSubmittedVote of [false, true]) {
      it(`does not claim caught up with an unknown open response (submitted companion: ${withSubmittedVote})`, async () => {
        myFeed = [vote('unknown', 2, { response_status: undefined })];
        if (withSubmittedVote) myFeed.push(vote('submitted', 3, { response_status: VoteResponseStatus.RESPONDED }));
        await setup({ stateOnly: STATE_ONLY });

        expect(read<string | null>('redesignEmptyState')).toBe('tab-empty');
        expect(read<Vote[]>('redesignMeRows')).toEqual([]);
        expect(tabCounts()['needs-vote']).toBe(0);
      });
    }

    it('does not let an unknown closed response prevent confirmed open ballots from being caught up', async () => {
      myFeed = [
        vote('submitted', 2, { response_status: VoteResponseStatus.RESPONDED }),
        vote('closed', -2, { status: PollStatus.ENDED, response_status: undefined }),
      ];
      await setup({ stateOnly: STATE_ONLY });

      expect(read<string | null>('redesignEmptyState')).toBe('caught-up');
    });

    it('has no votes yet on an empty feed', async () => {
      myFeed = [];
      await setup({ stateOnly: STATE_ONLY });

      expect(read<string | null>('redesignEmptyState')).toBe('no-votes');
    });

    it('shows an empty tab, not "no votes", when only other tabs have votes', async () => {
      myFeed = [vote('closed', -2, { status: PollStatus.ENDED })];
      await setup({ stateOnly: STATE_ONLY });

      call('onRedesignTabChange', 'active');
      expect(read<string | null>('redesignEmptyState')).toBe('tab-empty');
      expect(read<{ heading: string; description: string }>('tabEmptyCopy')).toEqual({
        heading: 'No open votes',
        description: 'Votes open for voting appear here. Select All to see the rest.',
      });
    });

    it('says the list is incomplete instead of claiming there are no votes', async () => {
      myFeed = [];
      complete = false;
      await setup({ stateOnly: STATE_ONLY });

      expect(read<string | null>('redesignEmptyState')).toBe('incomplete');
    });
  });

  it('renders neutral unknown-response copy and opens the votes for inspection', async () => {
    myFeed = [vote('unknown', 2, { response_status: undefined })];
    await setup();

    expect(element('votes-empty-caught-up')).toBeNull();
    expect(element('votes-empty-tab')?.textContent).toContain("We couldn't confirm your response to every open vote");
    element('votes-empty-view-open')!.querySelector('button')!.click();
    await settle();

    expect(read<string>('redesignTab')).toBe('active');
    expect(read<Vote[]>('redesignMeRows').map((row) => row.uid)).toEqual(['unknown']);
    expect(element('votes-redesign-table')).not.toBeNull();
  });

  describe('state, management empty list', () => {
    beforeEach(() => {
      voteService['getVotesByProjectPaginated'] = vi.fn(() => of({ data: [], page_token: undefined }));
      voteService['getVotesCountByProject'] = vi.fn(() => of(0));
    });

    it('keeps the skeleton, not an empty-tab claim, while the tab counts load', async () => {
      voteService['getVoteStatusCountsByProject'] = vi.fn(() => NEVER);
      await setup({ stateOnly: STATE_ONLY });
      await management();

      expect(read<boolean>('redesignShowSkeleton')).toBe(true);
      expect(read<string | null>('redesignEmptyState')).toBeNull();
    });

    it('has no votes yet once the counts show none', async () => {
      voteService['getVoteStatusCountsByProject'] = vi.fn(() => of({ all: 0, active: 0, disabled: 0, ended: 0 }));
      await setup({ stateOnly: STATE_ONLY });
      await management();

      expect(read<boolean>('redesignShowSkeleton')).toBe(false);
      expect(read<string | null>('redesignEmptyState')).toBe('no-votes');
    });

    it('does not point to other tabs when the counts fail, and has no votes yet on an empty All tab', async () => {
      voteService['getVoteStatusCountsByProject'] = vi.fn(() => throwError(() => new Error('status counts failed')));
      await setup({ stateOnly: STATE_ONLY });
      await management();

      expect(read<boolean>('redesignShowSkeleton')).toBe(false);
      expect(read<string | null>('redesignEmptyState')).toBe('tab-empty');
      expect(read<{ description: string }>('tabEmptyCopy').description).toBe('Votes open for voting appear here.');

      call('onRedesignTabChange', 'all');
      expect(read<string | null>('redesignEmptyState')).toBe('no-votes');
    });
    it.each(['project', 'foundation'] as const)('does not claim an empty %s list when fetching fails, and recovers on Retry', async (lens) => {
      const fetch = vi.fn(() => of({ data: [], page_token: undefined }));
      fetch.mockReturnValueOnce(throwError(() => new Error('list failed')));
      voteService['getVotesByProjectPaginated'] = fetch;
      await setup({ stateOnly: STATE_ONLY });
      await management(lens);
      expect(read<boolean>('managementListError')).toBe(true);
      expect(read<string | null>('redesignEmptyState')).toBeNull();
      fetch.mockReturnValue(of({ data: [], page_token: undefined }));
      call('refreshVotes');
      await settle();
      expect(read<boolean>('managementListError')).toBe(false);
      expect(read<string | null>('redesignEmptyState')).toBe('tab-empty');
    });
  });

  describe('rendered', () => {
    it('renders the new header, toolbar and row-only table with the flag on, and no stat cards', async () => {
      await setup();

      expect(element('votes-page-title')?.textContent?.trim()).toBe('Votes');
      expect(element('votes-toolbar')).not.toBeNull();
      expect(element('votes-me-stats')).toBeNull();
      expect(element('votes-status-tabs')).toBeNull();
      const table = fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance as VotesTableComponent;
      expect(table.chrome()).toBe('rows');
      expect(element('votes-redesign-panel')?.getAttribute('role')).toBe('tabpanel');
      expect(element('votes-redesign-panel')?.id).toBe('votes-list-panel-needs-vote');
    });

    it('shows each tab count equal to the rows the table renders', async () => {
      await setup();
      const counts = tabCounts();

      for (const tab of ['needs-vote', 'active', 'ended', 'all']) {
        call('onRedesignTabChange', tab);
        await settle();
        const table = fixture.debugElement.query(By.directive(VotesTableComponent))?.componentInstance as VotesTableComponent | undefined;
        const shown = table ? (table as unknown as { displayedVotes: () => unknown[] }).displayedVotes().length : 0;
        expect(shown).toBe(counts[tab]);
      }
    });

    it('counts the real Me lens table input after search and Voting Type filters', async () => {
      await setup();
      call('onRedesignTabChange', 'all');
      call('onRedesignFiltersChange', { search: 'soon', pollType: PollType.GENERIC });
      await settle();

      const table = fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance as VotesTableComponent;
      expect(table.votes().map((row) => row.uid)).toEqual(['soon']);
      expect(element('votes-list-footer-count')?.textContent?.trim()).toBe('Showing 1 of 1 vote');
    });

    it.each(['close', 'extend'] as const)('preserves a confirmed %s across an empty management tab', async (action) => {
      voteService['getVotesByProjectPaginated'] = vi.fn(
        (_uid: string, _rows: number, _token: string | undefined, _search: string | undefined, filters: string[] = []) =>
          of({ data: filters.includes(`status:${PollStatus.ENDED}`) ? [] : [vote('managed', 1)], page_token: undefined })
      );
      await setup();
      await management();
      const table = fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance as VotesTableComponent;
      const state = table as unknown as {
        closedVotes: WritableSignal<Map<string, Pick<Vote, 'status' | 'early_end_time'>>>;
        extendedDeadlines: WritableSignal<Map<string, Pick<Vote, 'end_time' | 'end_time_timezone'>>>;
        displayedVotes: () => Vote[];
      };
      const confirmed = vote('managed', 4, { status: action === 'close' ? PollStatus.ENDED : PollStatus.ACTIVE });
      // Simulate the confirmed mutation response at the table's existing overlay/output boundary.
      if (action === 'close') {
        state.closedVotes.set(new Map([[confirmed.uid, { status: confirmed.status }]]));
        table.voteClosed.emit(confirmed);
      } else {
        state.extendedDeadlines.set(new Map([[confirmed.uid, { end_time: confirmed.end_time, end_time_timezone: confirmed.end_time_timezone }]]));
        table.voteExtended.emit(confirmed);
      }
      await settle();
      call('onRedesignTabChange', 'ended');
      await settle();
      expect(element('votes-empty-tab')).not.toBeNull();
      expect(element('votes-redesign-table')?.parentElement?.hidden).toBe(true);
      expect(fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance).toBe(table);

      call('onRedesignTabChange', 'all');
      await settle();
      expect(element('votes-redesign-table')?.parentElement?.hidden).toBe(false);
      expect(fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance).toBe(table);
      const row = state.displayedVotes().find((item) => item.uid === confirmed.uid)!;
      expect(row.status).toBe(confirmed.status);
      expect(row.end_time).toBe(action === 'extend' ? confirmed.end_time : vote('managed', 1).end_time);
    });

    it('renders the next-step banner above the toolbar, and no banner for a viewer who cannot manage votes (#6223)', async () => {
      await setup();
      const panel = element('votes-redesign-panel');
      expect(panel?.firstElementChild?.getAttribute('data-testid')).toBe('votes-next-step-banner');
      expect(element('votes-next-step-heading')?.textContent).toContain('need your vote');

      await management();
      expect(element('votes-next-step-banner')).toBeNull();
    });

    it("reaches the hidden table's reminder and extend dialogs from the banner (#6223)", async () => {
      voteService['getVotesByProjectPaginated'] = vi.fn(() => of({ data: [], page_token: undefined }));
      voteService['getVoteStatusCountsByProject'] = vi.fn(() => of({ all: 0, active: 0, disabled: 0, ended: 0 }));
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ closing_soon_awaiting_votes: [awaiting('soon', 1)] })));
      canWrite.set(true);
      await setup();
      await management();
      expect(element('votes-redesign-empty')).not.toBeNull();
      const table = fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance as VotesTableComponent;
      const remind = vi.spyOn(table, 'openReminderDialog').mockImplementation(() => undefined);
      const extend = vi.spyOn(table, 'onExtendDeadline').mockImplementation(() => undefined);

      (element('votes-next-step-remind') as HTMLElement).click();
      (element('votes-next-step-extend') as HTMLElement).click();

      expect(remind).toHaveBeenCalledWith({ uid: 'soon' });
      expect(extend).toHaveBeenCalledWith(awaiting('soon', 1));
    });

    it('opens the Drafts tab from the banner and empties the search field (#7445)', async () => {
      voteService['getVotesSummaryByProject'] = vi.fn(() => of(managerSummary({ draft_votes: [draftVote('old', 6)] })));
      canWrite.set(true);
      await setup();
      await management();
      call('onRedesignFiltersChange', { search: 'budget' });
      await settle();
      const search = (): string | undefined => (fixture.nativeElement.querySelector('lfx-votes-toolbar input') as HTMLInputElement | null)?.value;
      expect(search()).toBe('budget');

      (element('votes-next-step-review-drafts') as HTMLElement).click();
      await settle();

      expect(read<string>('redesignTab')).toBe('disabled');
      expect(search()).toBe('');
    });

    it('keeps the rows when the summary fails, with Retry on the banner (#6223)', async () => {
      voteService['getVotesSummaryByProject'] = vi.fn(() => throwError(() => new Error('summary failed')));
      canWrite.set(true);
      await setup();
      await management();

      expect(element('votes-next-step-retry')).not.toBeNull();
      expect(element('votes-redesign-error')).toBeNull();
      expect(element('votes-redesign-table')?.parentElement?.hidden).toBe(false);
    });

    it('keeps the existing page unchanged with the flag off', async () => {
      await setup({ redesign: false });

      expect(element('votes-dashboard-title')).not.toBeNull();
      expect(element('votes-me-stats')).not.toBeNull();
      expect(element('votes-status-tabs')).not.toBeNull();
      expect(element('votes-redesign')).toBeNull();
      expect(element('votes-next-step-banner')).toBeNull();
    });

    it('mounts a single cast drawer in the Me lens with the flag on or off', async () => {
      await setup({ redesign: false });
      expect(fixture.nativeElement.querySelectorAll('[data-testid="votes-dashboard-cast-drawer"]').length).toBe(1);

      fixture.componentRef.setInput('redesign', true);
      await settle();
      expect(fixture.nativeElement.querySelectorAll('[data-testid="votes-dashboard-cast-drawer"]').length).toBe(1);
    });

    it('offers Create vote to a manager and hides it from other viewers', async () => {
      await setup();
      await management();
      expect(element('votes-page-create')).toBeNull();
      expect(element('ui-tab-disabled')).toBeNull();

      canWrite.set(true);
      await settle();
      expect(element('votes-page-create')).not.toBeNull();
      expect(element('ui-tab-disabled')).not.toBeNull();
    });

    it('offers Create vote in the no-votes state of an empty project once the counts show none', async () => {
      voteService['getVotesByProjectPaginated'] = vi.fn(() => of({ data: [], page_token: undefined }));
      voteService['getVotesCountByProject'] = vi.fn(() => of(0));
      voteService['getVoteStatusCountsByProject'] = vi.fn(() => of({ all: 0, active: 0, disabled: 0, ended: 0 }));
      canWrite.set(true);
      await setup();
      await management();

      expect(element('votes-empty-no-votes')).not.toBeNull();
      expect(element('votes-empty-create')?.textContent?.trim()).toBe('Create vote');
      expect(element('votes-empty-tab')).toBeNull();
    });

    it('renders an alert and Retry rather than an empty management list', async () => {
      voteService['getVotesByProjectPaginated'] = vi.fn(() => throwError(() => new Error('list failed')));
      await setup();
      await management();
      expect(element('votes-redesign-error')?.getAttribute('role')).toBe('alert');
      expect(element('votes-redesign-retry')).not.toBeNull();
      expect(element('votes-redesign-empty')).toBeNull();
    });

    it('clears the filters from the no-matches state', async () => {
      await setup();
      call('onRedesignFiltersChange', { search: 'no such vote' });
      await settle();

      const clear = element('votes-empty-clear-filters')?.querySelector('button') as HTMLButtonElement;
      expect(element('votes-empty-no-matches')).not.toBeNull();
      clear.focus();
      clear.click();
      await settle();

      expect(element('votes-empty-no-matches')).toBeNull();
      expect(read<{ search: string }>('filters').search).toBe('');
      expect(document.activeElement).toBe(element('votes-toolbar-search')!.querySelector('input'));
    });

    it.each(['votes-toolbar-clear-all', 'votes-empty-clear-filters'])(
      'drops pending search through %s and restores rows/counts without changing tab/sort',
      async (action) => {
        await setup();
        call('onRedesignTabChange', 'all');
        call('onRedesignFiltersChange', { sort: VoteSort.CREATED_OLDEST });
        await settle();
        const originalRows = read<Vote[]>('redesignMeRows').map((row) => row.uid);
        const originalCounts = tabCounts();
        call('onRedesignFiltersChange', { groups: ['No matching group'], pollType: PollType.MAJORITY });
        await settle();
        expect(read<Vote[]>('redesignMeRows')).toEqual([]);

        const search = element('votes-toolbar-search')!.querySelector('input') as HTMLInputElement;
        search.value = 'budget';
        search.dispatchEvent(new Event('input', { bubbles: true }));
        fixture.detectChanges();
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(299);

        (element(action)!.querySelector('button') as HTMLButtonElement).click();
        await settle();
        await settle();

        expect(search.value).toBe('');
        expect(read('filters')).toMatchObject({ search: '', groups: [], pollType: null, sort: VoteSort.CREATED_OLDEST });
        expect(read<string>('redesignTab')).toBe('all');
        expect(read<Vote[]>('redesignMeRows').map((row) => row.uid)).toEqual(originalRows);
        expect(tabCounts()).toEqual(originalCounts);
        expect(element('votes-empty-no-matches')).toBeNull();
      }
    );

    it('shows skeleton rows while the feed loads', async () => {
      (voteService['getMyVotes'] as ReturnType<typeof vi.fn>).mockReturnValue(NEVER);
      await setup();

      expect(element('votes-redesign-skeleton')?.getAttribute('aria-busy')).toBe('true');
      expect(element('votes-redesign-empty')).toBeNull();
    });
  });

  describe('grouped rows clock and tab (#7101)', () => {
    it('keeps one list instant on the server', async () => {
      await setup({ stateOnly: STATE_ONLY });

      await vi.advanceTimersByTimeAsync(60_000);
      expect(read<number>('listNowMs')).toBe(NOW);
    });

    it('ticks the list clock every minute in the browser, leaving the Me filtering clock alone', async () => {
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'browser' });
      await setup({ stateOnly: STATE_ONLY });
      const myVotesNowMs = read<number>('myVotesNowMs');
      expect(read<number>('listNowMs')).toBe(NOW);

      await vi.advanceTimersByTimeAsync(60_000);
      expect(read<number>('listNowMs')).toBe(NOW + 60_000);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(read<number>('listNowMs')).toBe(NOW + 120_000);
      expect(read<number>('myVotesNowMs')).toBe(myVotesNowMs);
    });

    it('passes the selected redesign tab and the list clock to the rows table, in Me and management', async () => {
      await setup();
      const table = (): VotesTableComponent => fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance as VotesTableComponent;

      expect(table().listTab()).toBe('needs-vote');
      expect(table().listNowMs()).toBe(read<number>('listNowMs'));
      call('onRedesignTabChange', 'all');
      await settle();
      expect(table().listTab()).toBe('all');

      await management();
      expect(table().listTab()).toBe('active');
      call('onRedesignTabChange', 'ended');
      await settle();
      expect(table().listTab()).toBe('ended');
      expect(table().listNowMs()).toBe(read<number>('listNowMs'));
    });
  });
});
