// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, PLATFORM_ID, signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { PollStatus, PollType, VoteResponseStatus, VoteSort } from '@lfx-one/shared';
import { RECENTLY_OPENED_VOTE_TTL_MS, VOTE_SORT_DEFAULT_BY_TAB } from '@lfx-one/shared/constants';
import { Committee, Lens, MyVotesResponse, ProjectContext, Vote, VoteStatusCounts } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { LensService } from '@services/lens.service';
import { MailingListService } from '@services/mailing-list.service';
import { PersonaService } from '@services/persona.service';
import { ProjectContextService } from '@services/project-context.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, MockInstance, vi } from 'vitest';

import { VoteCastDrawerComponent } from '../components/vote-cast-drawer/vote-cast-drawer.component';
import { VotesTableComponent } from '../components/votes-table/votes-table.component';
import { VotesToolbarComponent } from '../components/votes-toolbar/votes-toolbar.component';
import { VotesDashboardComponent } from './votes-dashboard.component';
import { StubVoteCastDrawerComponent, NOW, vote, feed } from './votes-dashboard.spec-helper';

describe('VotesDashboardComponent personal summary', () => {
  let fixture: ComponentFixture<VotesDashboardComponent>;
  let dashboard: VotesDashboardComponent;
  let table: VotesTableComponent;
  let activeLens: WritableSignal<Lens>;
  let activeContext: WritableSignal<ProjectContext | null>;
  let activeProject: WritableSignal<ProjectContext | null>;
  let canWrite: WritableSignal<boolean>;
  let getMyVotes: ReturnType<typeof vi.fn>;
  let hasVotesAwaitingInvitationCount: ReturnType<typeof vi.fn>;
  let cancellationCompleted: Subject<void>;
  const cards = () => dashboard['myVoteStatCards']();
  const rows = () => table['displayedVotes']().map((row) => row.uid);
  const tabPills = () =>
    Array.from(fixture.nativeElement.querySelectorAll('[data-testid="votes-status-tabs"] [data-testid^="filter-pill-"]') as NodeListOf<HTMLElement>);
  const tabLabels = () => tabPills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim());
  const tabAccessibleNames = () => tabPills().map((pill) => pill.getAttribute('aria-label'));
  const element = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
  const settle = async () => {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  };
  const selectSummary = async (action: string) => {
    element(`stat-card-${action}`)!.click();
    await settle();
  };

  beforeEach(async () => {
    // Leave Angular's change-detection scheduling real; only RxJS debounce and the viewer clock are controlled.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
    activeLens = signal<Lens>('me');
    activeContext = signal<ProjectContext | null>(null);
    activeProject = signal<ProjectContext | null>(null);
    canWrite = signal(false);
    getMyVotes = vi.fn(() => of({ votes: feed, complete: true }));
    hasVotesAwaitingInvitationCount = vi.fn(() => false);
    cancellationCompleted = new Subject<void>();
    TestBed.configureTestingModule({
      imports: [VotesDashboardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        MessageService,
        { provide: PLATFORM_ID, useValue: 'server' },
        {
          provide: VoteService,
          useValue: {
            cancellingVoteUids: signal(new Set<string>()),
            openedVoteUids: signal<ReadonlySet<string>>(new Set()),
            voteCancellationCompleted$: cancellationCompleted,
            getMyVotes,
            mergeRecentlyOpenedVotes: (votes: Vote[]) => votes,
            mergeRecentlyCreatedVotes: (votes: Vote[]) => votes,
            isAwaitingInvitationCount: () => false,
            hasVotesAwaitingInvitationCount,
            getVotesCountByProject: vi.fn(() => of(20)),
            getVotesSummaryByProject: vi.fn(() =>
              of({
                active_votes: 20,
                closing_soon: 3,
                as_of: new Date(NOW).toISOString(),
                below_quorum_closing_soon: [],
                closing_soon_awaiting_votes: [],
                closing_soon_unknown_counts: 0,
                closing_soon_unmanaged: 0,
                open_turnout: { responses: 0, invited: 0 },
                next_close_time: null,
                draft_votes: [],
                recently_closed_votes: [],
              })
            ),
            getVoteStatusCountsByProject: vi.fn(() => of({ all: 9, active: 4, disabled: 2, ended: 3 })),
            getVotesByProjectPaginated: vi.fn(
              (_uid: string, _rows: number, pageToken?: string, _search?: string, filters?: string[], closingOnly?: boolean) => {
                const pageUid = pageToken ? 'second-page' : 'first-page';
                const uid = filters?.includes(`status:${PollStatus.ENDED}`) ? 'ended-first-page' : pageUid;
                if (closingOnly) return of({ data: [vote('closing', 1)], total_records: 1, page_token: undefined });
                return of({ data: [vote(uid, 1)], page_token: pageToken ? undefined : 'page-two' });
              }
            ),
          },
        },
        { provide: CommitteeService, useValue: { getCommitteesByProject: vi.fn(() => of([])) } },
        { provide: LensService, useValue: { activeLens } },
        { provide: PersonaService, useValue: { personaLoaded: signal(true), hasBoardRole: signal(true), hasProjectRole: signal(true) } },
        { provide: ProjectContextService, useValue: { activeContext, activeProject, canWrite } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }), impersonating: signal(false) } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: MailingListService, useValue: {} },
      ],
    });
    // Keep the real dashboard, summary and table; only the cast drawer is stubbed.
    TestBed.overrideComponent(VotesDashboardComponent, {
      remove: { imports: [VoteCastDrawerComponent] },
      add: { schemas: [NO_ERRORS_SCHEMA], imports: [StubVoteCastDrawerComponent] },
    });
    await TestBed.compileComponents();
    fixture = TestBed.createComponent(VotesDashboardComponent);
    dashboard = fixture.componentInstance;
    await settle();
    table = fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance;
  });

  afterEach(() => {
    fixture?.destroy();
    vi.useRealTimers();
  });

  async function management(lens: Lens = 'project'): Promise<void> {
    activeContext.set({ uid: 'project-a', name: 'Synthetic Project', slug: 'synthetic-project' });
    activeProject.set(activeContext());
    activeLens.set(lens);
    await settle();
    table = fixture.debugElement.query(By.directive(VotesTableComponent)).componentInstance;
  }

  it.each<Lens>(['project', 'foundation'])('falls back visibly to Closing latest on a legacy %s sort rejection from a later page', async (lens) => {
    await management(lens);
    table['onStatusTabChange'](PollStatus.ENDED);
    await settle();
    const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
    list.mockClear();
    list.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] },
          })
      )
    );
    const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();
    dashboard['onPageChange']({ first: 10, rows: 10 });
    await settle();
    await settle();

    expect(list).toHaveBeenNthCalledWith(1, 'project-a', 10, 'page-two', undefined, ['status:ended'], undefined, VoteSort.RECENTLY_CLOSED, undefined);
    expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, undefined, ['status:ended'], undefined, VoteSort.CLOSING_LATEST, undefined);
    expect(list).toHaveBeenCalledTimes(2);
    expect(dashboard['currentFirst']()).toBe(0);
    expect(table.first()).toBe(0);
    expect(element('votes-sort-button')?.textContent).toContain('Closing latest');
    expect(rows()).toEqual(['ended-first-page']);
    expect(announce).toHaveBeenCalledExactlyOnceWith('Recently closed is unavailable. Votes sorted by Closing latest.', 'polite');
  });

  for (const lens of ['project', 'foundation'] as const) {
    it.each([VoteSort.CREATED_NEWEST, VoteSort.CLOSING_LATEST])(
      `preserves a newer %s selection when a pending ${lens} Recently closed request rejects immediately`,
      async (sort) => {
        await management(lens);
        table['onStatusTabChange'](PollStatus.ENDED);
        await settle();
        const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
        const pending = new Subject<{ data: Vote[] }>();
        list.mockClear();
        list.mockReturnValueOnce(pending.asObservable());
        dashboard['onPageChange']({ first: 10, rows: 10 });
        await settle();
        expect(list).toHaveBeenCalledOnce();
        const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();

        table['onSortSelect'](sort);
        announce.mockClear();
        // Deliberately do not run change detection: the old error wins the toObservable race.
        pending.error(
          new HttpErrorResponse({
            status: 400,
            error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] },
          })
        );

        expect(dashboard['filters']().sort).toBe(sort);
        expect(announce).not.toHaveBeenCalled();
        await settle();
        await settle();
        expect(table['sort']()).toBe(sort);
        expect(list).toHaveBeenCalledTimes(2);
        expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, undefined, ['status:ended'], undefined, sort, undefined);
        expect(rows()).toEqual(['ended-first-page']);
      }
    );

    it.each([
      { tab: 'all', sort: VoteSort.CLOSING_SOONEST, filters: undefined },
      { tab: PollStatus.ACTIVE, sort: VoteSort.CLOSING_SOONEST, filters: ['status:active'] },
      { tab: PollStatus.DISABLED, sort: VoteSort.CREATED_NEWEST, filters: ['status:disabled'] },
    ])(`ignores a pending ${lens} Ended rejection after switching to $tab`, async ({ tab, sort, filters }) => {
      await management(lens);
      table['onStatusTabChange'](PollStatus.ENDED);
      await settle();
      const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
      const pending = new Subject<{ data: Vote[] }>();
      list.mockClear();
      list.mockReturnValueOnce(pending.asObservable());
      dashboard['onPageChange']({ first: 10, rows: 10 });
      await settle();
      expect(list).toHaveBeenCalledOnce();
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();

      table['onStatusTabChange'](tab);
      // Do not settle: the tab binding updates before the table emits its new filters.
      pending.error(
        new HttpErrorResponse({
          status: 400,
          error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] },
        })
      );

      expect(dashboard['myVotesStatusTab']()).toBe(tab);
      expect(dashboard['filters']().sort).toBe(VoteSort.RECENTLY_CLOSED);
      expect(announce).not.toHaveBeenCalled();
      await settle();
      await settle();
      expect(table['sort']()).toBe(sort);
      expect(element('votes-sort-button')?.textContent).not.toContain('Closing latest');
      expect(list).toHaveBeenCalledTimes(2);
      expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, undefined, filters, undefined, sort, undefined);
      expect(rows()).toEqual(['first-page']);
      expect(announce).not.toHaveBeenCalled();
    });

    it.each([
      { change: 'project', expectedUid: 'project-b' },
      { change: 'lens', expectedUid: 'project-a' },
    ])(`ignores a pending ${lens} Recently closed rejection after a $change switch`, async ({ change, expectedUid }) => {
      await management(lens);
      table['onStatusTabChange'](PollStatus.ENDED);
      await settle();
      const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
      const pending = new Subject<{ data: Vote[] }>();
      list.mockClear();
      list.mockReturnValueOnce(pending.asObservable());
      dashboard['onPageChange']({ first: 10, rows: 10 });
      await settle();
      expect(list).toHaveBeenCalledOnce();
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();

      if (change === 'project') activeContext.set({ uid: 'project-b', name: 'Synthetic Project B', slug: 'synthetic-project-b' });
      else activeLens.set(lens === 'project' ? 'foundation' : 'project');
      // Do not settle: the context signal changes before toObservable cancels the old request.
      pending.error(
        new HttpErrorResponse({
          status: 400,
          error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] },
        })
      );

      expect(dashboard['filters']().sort).toBe(VoteSort.RECENTLY_CLOSED);
      await settle();
      await settle();
      expect(table['sort']()).toBe(VoteSort.RECENTLY_CLOSED);
      expect(list).toHaveBeenLastCalledWith(expectedUid, 10, undefined, undefined, ['status:ended'], undefined, VoteSort.RECENTLY_CLOSED, undefined);
      expect(announce).not.toHaveBeenCalled();
    });

    it(`keeps the ${lens} Closing latest fallback when a pending search update arrives before the next render`, async () => {
      await management(lens);
      table['onStatusTabChange'](PollStatus.ENDED);
      await settle();
      const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
      const pending = new Subject<{ data: Vote[] }>();
      list.mockClear();
      list.mockReturnValueOnce(pending.asObservable());
      dashboard['onPageChange']({ first: 10, rows: 10 });
      await settle();
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();

      table.searchForm.controls.search.setValue('budget');
      vi.advanceTimersByTime(290);
      pending.error(
        new HttpErrorResponse({
          status: 400,
          error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] },
        })
      );
      // jsdom renders on a ~16.7 ms faked interval started by the rejection; the debounce lands first, while the table still holds Recently closed.
      vi.advanceTimersByTime(10);

      expect(dashboard['filters']()).toMatchObject({ search: 'budget', sort: VoteSort.CLOSING_LATEST });
      await settle();
      await settle();
      expect(table['sort']()).toBe(VoteSort.CLOSING_LATEST);
      expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, 'budget', ['status:ended'], undefined, VoteSort.CLOSING_LATEST, undefined);
      expect(list.mock.calls.some((call) => call[3] === 'budget' && call[6] === VoteSort.RECENTLY_CLOSED)).toBe(false);
      expect(announce).toHaveBeenCalledExactlyOnceWith('Recently closed is unavailable. Votes sorted by Closing latest.', 'polite');
    });
  }

  it.each([
    { status: 503, error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] } },
    { status: 400, error: { code: 'VALIDATION_ERROR', errors: [{ field: 'page_token', code: 'FIELD_VALIDATION_ERROR' }] } },
    { status: 400, error: { code: 'OTHER_ERROR' } },
  ])('does not switch sort for an unrelated error: %j', async (response) => {
    await management();
    const list = vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
    list.mockClear();
    list.mockReturnValueOnce(throwError(() => new HttpErrorResponse(response)));
    table['onStatusTabChange'](PollStatus.ENDED);
    await settle();
    expect(list).toHaveBeenCalledOnce();
    expect(table['sort']()).toBe(VoteSort.RECENTLY_CLOSED);
    expect(rows()).toEqual([]);
  });

  it('preserves plain status labels in the Org lens where counts are not sourced', async () => {
    await management('org');
    const service = TestBed.inject(VoteService);

    expect(rows()).toEqual(['first-page']);
    expect(tabLabels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(table.showStatusCounts()).toBe(false);
    expect(service.getVoteStatusCountsByProject).not.toHaveBeenCalled();
  });

  for (const lens of ['project', 'foundation'] as const) {
    it.each([
      { search: ' Steering ', expected: 'Steering' },
      { search: '   ', expected: undefined },
    ])(`uses the same normalized search for the ${lens} list, paginator and tab counts: %j`, async ({ search, expected }) => {
      await management(lens);
      table.searchForm.controls.search.setValue('Initial');
      await settle();
      const service = TestBed.inject(VoteService);
      const list = vi.mocked(service.getVotesByProjectPaginated);
      const count = vi.mocked(service.getVotesCountByProject);
      const statusCounts = vi.mocked(service.getVoteStatusCountsByProject);
      list.mockClear();
      count.mockClear();
      statusCounts.mockClear();

      table.searchForm.controls.search.setValue(search);
      await settle();

      expect(list).toHaveBeenCalledExactlyOnceWith('project-a', 10, undefined, expected, ['status:active'], undefined, VoteSort.CLOSING_SOONEST, undefined);
      expect(count).toHaveBeenCalledExactlyOnceWith('project-a', expected, ['status:active'], undefined);
      expect(statusCounts).toHaveBeenCalledExactlyOnceWith('project-a', expected, undefined, null);
      expect(table.searchForm.controls.search.value).toBe(search);
    });
  }

  it.each<Lens>(['project', 'foundation'])('requests %s tab counts by scope, search, Group and type; shows failures as plain labels', async (lens) => {
    const service = TestBed.inject(VoteService);
    const counts = vi.mocked(service.getVoteStatusCountsByProject);
    await management(lens);
    expect(counts).toHaveBeenLastCalledWith('project-a', undefined, undefined, null);
    expect(tabLabels()).toEqual(['All 9', 'Active 4', 'Draft 2', 'Ended 3']);

    counts.mockClear();
    counts.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    dashboard['refreshVotes']();
    await settle();
    expect(counts).toHaveBeenCalledOnce();
    expect(dashboard['tabStatusCounts']()).toBeNull();
    expect(tabLabels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(tabAccessibleNames()).toEqual(tabLabels());
    expect(rows()).toEqual(['first-page']);
    dashboard['refreshVotes']();
    await settle();
    expect(tabLabels()).toEqual(['All 9', 'Active 4', 'Draft 2', 'Ended 3']);
    expect(tabAccessibleNames()).toEqual(['All, 9 votes', 'Active, 4 votes', 'Draft, 2 votes', 'Ended, 3 votes']);

    counts.mockClear();
    table['onStatusTabChange'](PollStatus.ENDED);
    await settle();
    await selectSummary('closing-soon');
    dashboard['onPageChange']({ first: 10, rows: 10 });
    await settle();
    expect(counts).not.toHaveBeenCalled();
    table.searchForm.patchValue({ search: ' Ballot ', group: 'Synthetic Board' });
    await settle();
    expect(counts).toHaveBeenCalledExactlyOnceWith('project-a', 'Ballot', 'Synthetic Board', null);
    counts.mockClear();
    table.searchForm.controls.pollType.setValue(PollType.MEEK_STV);
    await settle();
    expect(counts).toHaveBeenCalledExactlyOnceWith('project-a', 'Ballot', 'Synthetic Board', PollType.MEEK_STV);
  });

  describe('Voting Type filter (#6361)', () => {
    it.each<Lens>(['project', 'foundation'])(
      'returns the %s list to page 1 and sends the type to the list, total and tab counts but not the summary',
      async (lens) => {
        const service = TestBed.inject(VoteService);
        await management(lens);
        dashboard['onPageChange']({ first: 10, rows: 10 });
        await settle();
        expect(rows()).toEqual(['second-page']);
        const list = vi.mocked(service.getVotesByProjectPaginated);
        const total = vi.mocked(service.getVotesCountByProject);
        const counts = vi.mocked(service.getVoteStatusCountsByProject);
        const summary = vi.mocked(service.getVotesSummaryByProject);
        list.mockClear();
        total.mockClear();
        counts.mockClear();
        summary.mockClear();

        table.searchForm.patchValue({ group: 'Synthetic Board', pollType: PollType.CONDORCET_IRV });
        await settle();

        const filters = ['status:active', 'committee_name:Synthetic Board', 'poll_type:condorcet_irv'];
        expect(dashboard['currentFirst']()).toBe(0);
        expect(table.first()).toBe(0);
        expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, undefined, filters, undefined, VoteSort.CLOSING_SOONEST, undefined);
        expect(total).toHaveBeenLastCalledWith('project-a', undefined, filters, undefined);
        expect(counts).toHaveBeenLastCalledWith('project-a', undefined, 'Synthetic Board', PollType.CONDORCET_IRV);
        // Summary tiles follow the Group scope only; Voting Type never changes their meaning.
        expect(summary).toHaveBeenCalledTimes(1);
        expect(summary).toHaveBeenLastCalledWith('project-a', 'Synthetic Board');

        summary.mockClear();
        table.searchForm.controls.pollType.setValue(PollType.GENERIC);
        await settle();
        expect(total).toHaveBeenLastCalledWith('project-a', undefined, ['status:active', 'committee_name:Synthetic Board', 'poll_type:generic'], undefined);
        expect(summary).not.toHaveBeenCalled();
      }
    );

    it('keeps a type-only filter as an active server filter and preserves it through a summary shortcut', async () => {
      const service = TestBed.inject(VoteService);
      await management();
      table['onStatusTabChange']('all');
      await settle();
      expect(dashboard['hasActiveFilters']()).toBe(false);
      table.searchForm.controls.pollType.setValue(PollType.MAJORITY);
      await settle();
      expect(dashboard['hasActiveFilters']()).toBe(true);
      expect(table.serverFiltersActive()).toBe(true);

      await selectSummary('active');
      expect(dashboard['filters']()).toMatchObject({ status: PollStatus.ACTIVE, pollType: PollType.MAJORITY });
      expect(vi.mocked(service.getVotesCountByProject)).toHaveBeenLastCalledWith('project-a', undefined, ['status:active', 'poll_type:majority'], undefined);

      table['resetFilters']();
      await settle();
      expect(table.searchForm.controls.pollType.value).toBeNull();
      expect(dashboard['filters']().pollType).toBeNull();
    });

    it('narrows personal rows and tab counts by Voting Type while summary tiles keep their totals', async () => {
      getMyVotes.mockReturnValue(
        of({
          votes: feed.map((item) => (item.uid === 'soon' || item.uid === 'ended' ? { ...item, poll_type: PollType.INSTANT_RUNOFF_VOTE } : item)),
          complete: true,
        })
      );
      dashboard['refreshVotes']();
      await settle();
      const cardsBefore = cards().map((card) => card.value);
      table['onStatusTabChange']('all');
      table.searchForm.controls.pollType.setValue(PollType.INSTANT_RUNOFF_VOTE);
      await settle();
      expect(rows()).toEqual(['soon', 'ended']);
      expect(dashboard['tabStatusCounts']()).toEqual({ all: 2, active: 1, disabled: 0, ended: 1, voted: 0, not_voted: 2 });
      expect(cards().map((card) => card.value)).toEqual(cardsBefore);

      table.searchForm.controls.pollType.setValue(PollType.GENERIC);
      await settle();
      // Votes without a stored method count as Plurality.
      expect(rows()).toEqual(['beta', 'outside', 'responded', 'blank', 'later']);
      expect(dashboard['tabStatusCounts']()).toEqual({ all: 5, active: 5, disabled: 0, ended: 0, voted: 1, not_voted: 4 });

      await selectSummary('needs-vote');
      expect(table.searchForm.controls.pollType.value).toBe(PollType.GENERIC);
      expect(rows().every((uid) => uid !== 'soon')).toBe(true);
    });
  });

  it.each<Lens>(['project', 'foundation'])('shows plain %s tab labels while counts are pending, then only positive counts', async (lens) => {
    const service = TestBed.inject(VoteService);
    const counts = vi.mocked(service.getVoteStatusCountsByProject);
    await management(lens);
    const request = new Subject<VoteStatusCounts>();
    counts.mockReturnValueOnce(request);
    dashboard['refreshVotes']();
    await settle();
    expect(dashboard['tabStatusCounts']()).toBeNull();
    expect(tabLabels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(tabAccessibleNames()).toEqual(tabLabels());
    expect(rows()).toEqual(['first-page']);

    request.next({ all: 5, active: 1, disabled: 0, ended: 4 });
    request.complete();
    await settle();
    expect(dashboard['tabStatusCounts']()).toEqual({ all: 5, active: 1, disabled: 0, ended: 4 });
    expect(tabLabels()).toEqual(['All 5', 'Active 1', 'Draft', 'Ended 4']);
    expect(tabAccessibleNames()).toEqual(['All, 5 votes', 'Active, 1 vote', 'Draft', 'Ended, 4 votes']);
    expect(element(`filter-pill-${PollStatus.DISABLED}`)).not.toBeNull();
  });

  it('counts the personal list by foundation/project/Group/search, ignoring quick filters and the status tab', async () => {
    const counts = () => dashboard['tabStatusCounts']();
    expect(counts()).toEqual({ all: 7, active: 6, disabled: 0, ended: 1, voted: 1, not_voted: 6 });
    expect(tabLabels()).toEqual(['All 7', 'Active 6', 'Ended 1', 'Voted 1', 'Not Voted 6']);
    await selectSummary('needs-vote');
    expect(counts()).toEqual({ all: 7, active: 6, disabled: 0, ended: 1, voted: 1, not_voted: 6 });
    table['onStatusTabChange'](PollStatus.ENDED);
    await settle();
    expect(counts()).toEqual({ all: 7, active: 6, disabled: 0, ended: 1, voted: 1, not_voted: 6 });

    dashboard['onFoundationFilterChange']('foundation-a');
    await settle();
    expect(counts()).toEqual({ all: 6, active: 5, disabled: 0, ended: 1, voted: 1, not_voted: 5 });
    dashboard['onProjectFilterChange']('project-a');
    table.searchForm.patchValue({ group: 'Alpha Group', search: 'ballot ' });
    await settle();
    expect(counts()).toEqual({ all: 4, active: 3, disabled: 0, ended: 1, voted: 1, not_voted: 3 });
    for (const [tab, key] of [
      ['all', 'all'],
      [PollStatus.ACTIVE, 'active'],
      [PollStatus.ENDED, 'ended'],
      ['voted', 'voted'],
      ['not_voted', 'not_voted'],
    ] as const) {
      table['onStatusTabChange'](tab);
      await settle();
      expect(rows(), tab).toHaveLength(counts()![key] ?? -1);
    }
  });

  it('withholds personal tab counts while loading or after a failure, then shows confirmed zeros', async () => {
    const request = new Subject<MyVotesResponse>();
    getMyVotes.mockReturnValueOnce(request);
    dashboard['refreshVotes']();
    await settle();
    expect(dashboard['tabStatusCounts']()).toBeNull();
    expect(tabLabels()).toEqual(['All', 'Active', 'Ended', 'Voted', 'Not Voted']);
    expect(tabAccessibleNames()).toEqual(tabLabels());
    request.error(new HttpErrorResponse({ status: 503 }));
    await settle();
    expect(dashboard['tabStatusCounts']()).toBeNull();
    expect(tabLabels()).toEqual(['All', 'Active', 'Ended', 'Voted', 'Not Voted']);
    getMyVotes.mockReturnValueOnce(of({ votes: [], complete: true }));
    dashboard['refreshVotes']();
    await settle();
    expect(dashboard['tabStatusCounts']()).toEqual({ all: 0, active: 0, disabled: 0, ended: 0, voted: 0, not_voted: 0 });
    expect(tabLabels()).toEqual(['All', 'Active', 'Ended', 'Voted', 'Not Voted']);
    expect(tabAccessibleNames()).toEqual(tabLabels());
  });

  it.each([false, true])('keeps partial personal rows usable without reporting exact tab totals (empty: %s)', async (empty) => {
    const votes = empty ? [] : [feed[0]];
    getMyVotes.mockReturnValueOnce(of({ votes, complete: false }));
    dashboard['refreshVotes']();
    await settle();

    expect(dashboard['myVotesError']()).toBe(false);
    expect(dashboard['tabStatusCounts']()).toBeNull();
    expect(tabLabels()).toEqual(['All', 'Active', 'Ended', 'Voted', 'Not Voted']);
    expect(rows()).toEqual(votes.map((vote) => vote.uid));
    expect(element('votes-load-error')).toBeNull();
    expect(table.resultsComplete()).toBe(false);
    expect(element('votes-table-empty-state')?.textContent ?? '').not.toContain('No active votes');
    expect(!!element('votes-table-empty-state')).toBe(empty);
    expect(tabAccessibleNames()).toEqual(['All', 'Active', 'Ended', 'Voted', 'Not Voted']);

    // Filtering the usable rows cannot turn an unknown scope into a confirmed zero.
    table.searchForm.patchValue({ search: 'no matching vote' });
    await settle();
    expect(dashboard['tabStatusCounts']()).toBeNull();
    expect(element('votes-table-empty-state')?.textContent).toContain('Some votes could not be loaded');
    const beforeRetry = getMyVotes.mock.calls.length;
    element('votes-table-empty-state')!.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(getMyVotes).toHaveBeenCalledTimes(beforeRetry + 1);
    expect(table.resultsComplete()).toBe(true);
    expect(table.searchForm.controls.search.value).toBe('no matching vote');
    expect(table.statusTab()).toBe(PollStatus.ACTIVE);
    expect(element('votes-table-empty-state')?.textContent).toContain('No votes match your filters');
    table.searchForm.patchValue({ search: '' });
    await settle();
    expect(dashboard['tabStatusCounts']()).toEqual({ all: 7, active: 6, disabled: 0, ended: 1, voted: 1, not_voted: 6 });
    expect(tabLabels()).toEqual(['All 7', 'Active 6', 'Ended 1', 'Voted 1', 'Not Voted 6']);
  });

  describe('Voted / Not Voted response tabs (#6940)', () => {
    it('counts an unknown response in neither tab while keeping it in the lifecycle counts', async () => {
      getMyVotes.mockReturnValueOnce(
        of({ votes: feed.map((item) => (item.uid === 'later' ? { ...item, response_status: undefined } : item)), complete: true })
      );
      dashboard['refreshVotes']();
      await settle();
      expect(dashboard['tabStatusCounts']()).toEqual({ all: 7, active: 6, disabled: 0, ended: 1, voted: 1, not_voted: 5 });
      table['onStatusTabChange']('not_voted');
      await settle();
      expect(rows()).not.toContain('later');
      expect(rows()).toHaveLength(5);
      // Response tabs keep each row's lifecycle status: the ended vote stays ended.
      expect(table['displayedVotes']().find((row) => row.uid === 'ended')?.status).toBe(PollStatus.ENDED);
    });

    it('clears a summary shortcut, returns to page 1 and sends no status filter when a response tab is selected', async () => {
      await selectSummary('needs-vote');
      expect(dashboard['myVotesQuickFilter']()).toBe('needs-vote');
      dashboard['currentFirst'].set(10);
      element('filter-pill-voted')!.click();
      await settle();
      expect(dashboard['myVotesQuickFilter']()).toBeNull();
      expect(dashboard['currentFirst']()).toBe(0);
      expect(dashboard['myVotesStatusTab']()).toBe('voted');
      expect(dashboard['filters']().status).toBeNull();
      expect(rows()).toEqual(['responded']);
    });

    it('returns to Active when a summary card is selected from a response tab', async () => {
      table['onStatusTabChange']('not_voted');
      await settle();
      await selectSummary('needs-vote');
      expect(table.statusTab()).toBe(PollStatus.ACTIVE);
      expect(dashboard['myVotesQuickFilter']()).toBe('needs-vote');
      expect(rows()).not.toContain('ended');
    });

    it.each<Lens>(['project', 'foundation'])('keeps the %s management tabs and counts free of response tabs', async (lens) => {
      await management(lens);
      expect(table.showResponseTabs()).toBe(false);
      expect(tabLabels()).toEqual(['All 9', 'Active 4', 'Draft 2', 'Ended 3']);
      expect(dashboard['tabStatusCounts']()).toEqual({ all: 9, active: 4, disabled: 2, ended: 3 });
    });
  });

  it('does not infer an empty Active status from an incomplete feed containing only ended votes', async () => {
    const ended = feed.find((item) => item.status === PollStatus.ENDED)!;
    getMyVotes.mockReturnValueOnce(of({ votes: [ended], complete: false }));
    dashboard['refreshVotes']();
    await settle();
    expect(rows()).toEqual([]);
    expect(element('votes-table-empty-state')?.textContent).toContain('Some votes could not be loaded');

    table['onStatusTabChange'](PollStatus.ENDED);
    await settle();
    expect(rows()).toEqual([ended.uid]);
    expect(element('votes-table-empty-state')).toBeNull();
  });

  for (const lens of ['project', 'foundation'] as const) {
    it.each([false, true])(`keeps the personal feed pending when returning from ${lens} until a response arrives (complete: %s)`, async (complete) => {
      await management(lens);
      expect(table.loading()).toBe(false);
      expect(table.resultsComplete()).toBe(true);
      const request = new Subject<MyVotesResponse>();
      getMyVotes.mockReturnValueOnce(request);
      const callsBeforeReturn = getMyVotes.mock.calls.length;

      activeLens.set('me');
      // The lens changes synchronously, before toObservable starts the personal request.
      expect(getMyVotes).toHaveBeenCalledTimes(callsBeforeReturn);
      expect(dashboard['myVotesLoading']()).toBe(true);
      fixture.changeDetectorRef.detectChanges();
      expect(table.loading()).toBe(true);
      expect(element('votes-table-empty-state')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Some votes could not be loaded');

      await settle();
      expect(getMyVotes).toHaveBeenCalledTimes(callsBeforeReturn + 1);
      expect(table.loading()).toBe(true);
      expect(element('votes-table-empty-state')).toBeNull();
      request.next({ votes: [], complete });
      request.complete();
      await settle();

      expect(table.loading()).toBe(false);
      expect(table.resultsComplete()).toBe(complete);
      expect(element('votes-table-empty-state')?.textContent).toContain(complete ? 'No active votes' : 'Some votes could not be loaded');
    });
  }

  it('retries an incomplete empty All feed without showing a false no-invitations message', async () => {
    getMyVotes.mockReturnValueOnce(of({ votes: [], complete: false }));
    table['onStatusTabChange']('all');
    dashboard['refreshVotes']();
    await settle();
    expect(element('votes-table-empty-state')?.textContent).toContain('Some votes could not be loaded');
    expect(fixture.nativeElement.textContent).not.toContain("Votes you've been invited to participate in will appear here.");

    const request = new Subject<MyVotesResponse>();
    getMyVotes.mockReturnValueOnce(request);
    element('votes-table-empty-state')!.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    expect(dashboard['myVotesLoading']()).toBe(true);
    expect(element('votes-table-empty-state')).toBeNull();
    request.next({ votes: [], complete: true });
    request.complete();
    await settle();
    expect(table.statusTab()).toBe('all');
    expect(table.resultsComplete()).toBe(true);
    expect(element('votes-table-empty-state')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Votes you've been invited to participate in will appear here.");
  });

  describe('Sort (#6568)', () => {
    it.each([
      { lens: 'project', sort: VoteSort.CREATED_OLDEST, label: 'Oldest created' },
      { lens: 'foundation', sort: VoteSort.CREATED_OLDEST, label: 'Oldest created' },
      { lens: 'project', sort: VoteSort.CLOSING_SOONEST, label: 'Closing soonest' },
      { lens: 'foundation', sort: VoteSort.CLOSING_SOONEST, label: 'Closing soonest' },
    ] as const)('orders real creation carriers with $sort in the $lens lens through convergence', async ({ lens, sort, label }) => {
      const service = TestBed.inject(VoteService);
      const carriers = TestBed.runInInjectionContext(() => new VoteService());
      vi.spyOn(service, 'mergeRecentlyCreatedVotes').mockImplementation(carriers.mergeRecentlyCreatedVotes.bind(carriers));
      vi.spyOn(service, 'mergeRecentlyOpenedVotes').mockImplementation(carriers.mergeRecentlyOpenedVotes.bind(carriers));
      const older = vote('older', 1, { creation_time: '2025-01-01T00:00:00Z' });
      const newer = vote('newer', 5, { creation_time: new Date(NOW).toISOString() });
      const indexed = [older];
      vi.mocked(service.getVotesByProjectPaginated).mockImplementation(() => of({ data: indexed }));
      carriers.markVoteCreated(newer, true);
      await management(lens);
      table['onSortSelect'](sort);
      await settle();
      expect(element('votes-sort-button')?.textContent).toContain(label);
      expect(rows()).toEqual(['older', 'newer']);
      expect(indexed).toEqual([older]); // The fetched page is not mutated.

      indexed.push({ ...newer, total_voting_request_invitations: 2 });
      dashboard['refreshVotes']();
      await settle();
      expect(rows()).toEqual(['older', 'newer']); // Convergence must not duplicate the carrier.
      indexed.pop();
      dashboard['refreshVotes']();
      await settle();
      expect(rows()).toEqual(['older']); // A converged carrier was evicted, not reinserted.
    });

    it('keeps creation carriers off later pages and expires them without changing indexed page membership', async () => {
      const service = TestBed.inject(VoteService);
      const carriers = TestBed.runInInjectionContext(() => new VoteService());
      vi.spyOn(service, 'mergeRecentlyCreatedVotes').mockImplementation(carriers.mergeRecentlyCreatedVotes.bind(carriers));
      const older = vote('older', 1, { creation_time: '2025-01-01T00:00:00Z' });
      const second = vote('second', 2, { creation_time: '2025-02-01T00:00:00Z' });
      const newer = vote('newer', 5, { creation_time: new Date(NOW).toISOString() });
      vi.mocked(service.getVotesByProjectPaginated).mockImplementation((_uid, _rows, token) =>
        of(token ? { data: [second] } : { data: [older], page_token: 'page-two' })
      );
      carriers.markVoteCreated(newer, true);
      await management();
      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      await settle();
      expect(rows()).toEqual(['older', 'newer']);
      dashboard['onPageChange']({ first: 10, rows: 10 });
      await settle();
      expect(rows()).toEqual(['second']);
      dashboard['onPageChange']({ first: 0, rows: 10 });
      await settle();
      expect(rows()).toEqual(['older', 'newer']);
      // Setup/settling already advanced Date beyond NOW before the carrier was marked.
      vi.setSystemTime(Date.now() + RECENTLY_OPENED_VOTE_TTL_MS + 1);
      dashboard['refreshVotes']();
      await settle();
      expect(rows()).toEqual(['older']);
    });

    it.each([false, true])('preserves server cutoff ordering with changed carrier sort fields: %s', async (changed) => {
      const service = TestBed.inject(VoteService);
      const cutoff = NOW - 2 * 86400000;
      const page = [vote('known', -4, { status: PollStatus.ENDED }), vote('crossing', -1, { status: PollStatus.ENDED })];
      vi.mocked(service.getVotesByProjectPaginated).mockReturnValue(of({ data: page, sort_as_of: cutoff }));
      // A fresh array alone is not a changed page; a changed sort field does require re-sorting.
      vi.spyOn(service, 'mergeRecentlyCreatedVotes').mockImplementation((votes) =>
        votes.map((row) => (changed ? { ...row, creation_time: '2025-01-01T00:00:00Z' } : row))
      );
      await management();
      table['onStatusTabChange'](PollStatus.ENDED);
      await settle();
      expect(rows()).toEqual(['known', 'crossing']);
      expect(table.sortNowMs()).toBe(cutoff);
      expect(page.map((row) => row.uid)).toEqual(['known', 'crossing']);
    });

    it.each<Lens>(['project', 'foundation'])('sends the %s Active default sort, then returns to page 1 with a new sort', async (lens) => {
      const service = TestBed.inject(VoteService);
      await management(lens);
      const list = vi.mocked(service.getVotesByProjectPaginated);
      expect(list.mock.calls.every((call) => call[6] === VoteSort.CLOSING_SOONEST)).toBe(true);
      dashboard['onPageChange']({ first: 10, rows: 10 });
      await settle();
      expect(rows()).toEqual(['second-page']);
      list.mockClear();
      const count = vi.mocked(service.getVotesCountByProject);
      count.mockClear();

      table['onSortSelect'](VoteSort.RECENTLY_CLOSED);
      await settle();

      expect(dashboard['currentFirst']()).toBe(0);
      expect(table.first()).toBe(0);
      expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, undefined, ['status:active'], undefined, VoteSort.RECENTLY_CLOSED, undefined);
      expect(count).not.toHaveBeenCalled();
      expect(dashboard['totalCountReady']()).toBe(true);
      expect(rows()).toEqual(['first-page']);
    });

    it('restores the All default sort on Reset filters when the All tab is already selected', async () => {
      const service = TestBed.inject(VoteService);
      await management();
      table['onStatusTabChange']('all');
      await settle();
      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      await settle();
      const list = vi.mocked(service.getVotesByProjectPaginated);
      list.mockClear();

      table['resetFilters']();
      await settle();
      await settle();

      const allDefault = VOTE_SORT_DEFAULT_BY_TAB['all'];
      expect(allDefault).not.toBe(VoteSort.CREATED_OLDEST);
      expect(dashboard['filters']().sort).toBe(allDefault);
      expect(table['sort']()).toBe(allDefault);
      expect(list).toHaveBeenLastCalledWith('project-a', 10, undefined, undefined, undefined, undefined, allDefault, undefined);
    });

    it('keeps a newer sort selection when a pending search update arrives before the next render', async () => {
      await management();
      table.searchForm.controls.search.setValue('budget');
      vi.advanceTimersByTime(290);
      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      // jsdom renders on a ~16.7 ms faked interval; the debounce lands first, while the table's filter stream holds the previous sort.
      vi.advanceTimersByTime(10);

      expect(dashboard['filters']()).toMatchObject({ search: 'budget', sort: VoteSort.CREATED_OLDEST });
      await settle();
      expect(table['sort']()).toBe(VoteSort.CREATED_OLDEST);
    });

    it("switches the sort to the Ended tab's default with the tab, in the same request", async () => {
      const service = TestBed.inject(VoteService);
      await management();
      const list = vi.mocked(service.getVotesByProjectPaginated);
      list.mockClear();

      table['onStatusTabChange'](PollStatus.ENDED);
      await settle();

      expect(list.mock.calls.map((call) => [call[4], call[6]])).toEqual([[['status:ended'], VoteSort.RECENTLY_CLOSED]]);
    });
  });

  describe('Lowest turnout (#6781)', () => {
    const list = () => vi.mocked(TestBed.inject(VoteService).getVotesByProjectPaginated);
    const toolbar = (): VotesToolbarComponent => fixture.debugElement.query(By.directive(VotesToolbarComponent)).componentInstance;
    const offersLowestTurnout = (): boolean =>
      (toolbar() as unknown as { sortOptions: () => { value: VoteSort }[] }).sortOptions().some((option) => option.value === VoteSort.LOWEST_TURNOUT);

    async function redesignedManagement(lens: Lens = 'project'): Promise<void> {
      fixture.componentRef.setInput('redesign', true);
      canWrite.set(true);
      await management(lens);
    }

    it('is offered to project writers in the Project and Foundation lenses, but not in Me or without a grant', async () => {
      fixture.componentRef.setInput('redesign', true);
      await settle();
      expect(offersLowestTurnout()).toBe(false);

      for (const lens of ['project', 'foundation'] as const) {
        await redesignedManagement(lens);
        expect(offersLowestTurnout()).toBe(true);
      }

      canWrite.set(false);
      await settle();
      expect(offersLowestTurnout()).toBe(false);
    });

    it('does not re-use the old project writer grant while the destination is loading', async () => {
      await redesignedManagement();
      dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      expect(toolbar().sort()).toBe(VoteSort.LOWEST_TURNOUT);
      list().mockClear();

      activeContext.set({ uid: 'project-b', name: 'Other Synthetic Project', slug: 'other-synthetic-project' });
      await settle();

      expect(canWrite()).toBe(true);
      expect(activeProject()?.uid).toBe('project-a');
      expect(offersLowestTurnout()).toBe(false);
      expect(list().mock.calls.map((call) => [call[0], call[2], call[6]])).toEqual([['project-b', undefined, VoteSort.CLOSING_SOONEST]]);
    });

    it('returns to page one when the selected sort resets after access is lost', async () => {
      await redesignedManagement();
      dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      dashboard['onPageChange']({ first: 10, rows: 10 });
      await settle();
      expect(list().mock.lastCall?.[2]).toBe('page-two');
      list().mockClear();

      canWrite.set(false);
      await settle();

      expect(dashboard['currentFirst']()).toBe(0);
      expect(list().mock.calls.map((call) => [call[2], call[6]])).toEqual([[undefined, VoteSort.CLOSING_SOONEST]]);
    });

    it.each<Lens>(['project', 'foundation'])('lets a scoped group writer sort in %s without granting Create or Draft access', async (lens) => {
      const getGroups = vi.mocked(TestBed.inject(CommitteeService).getCommitteesByProject);
      getGroups.mockReturnValueOnce(of([{ uid: 'group-a', name: 'Synthetic Group', writer: true } as Committee]));
      fixture.componentRef.setInput('redesign', true);
      await management(lens);

      expect(getGroups).toHaveBeenCalledExactlyOnceWith('project-a');
      expect(offersLowestTurnout()).toBe(true);
      expect(element('votes-page-create')).toBeNull();
      expect(dashboard['redesignTabs']().map(({ value }) => value)).toEqual(['active', 'ended', 'all']);

      dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      expect(list().mock.lastCall?.[6]).toBe(VoteSort.LOWEST_TURNOUT);

      const nextGroups = new Subject<Committee[]>();
      getGroups.mockReturnValueOnce(nextGroups);
      list().mockClear();
      activeContext.set({ uid: 'project-b', name: 'Other Synthetic Project', slug: 'other-synthetic-project' });
      await settle();
      expect(getGroups).toHaveBeenLastCalledWith('project-b');
      expect(offersLowestTurnout()).toBe(false);
      expect(toolbar().sort()).toBe(VoteSort.CLOSING_SOONEST);
      expect(list().mock.calls.map((call) => [call[0], call[6]])).toEqual([['project-b', VoteSort.CLOSING_SOONEST]]);

      nextGroups.next([{ uid: 'group-b', name: 'Other Synthetic Group', writer: false } as Committee]);
      await settle();
      expect(offersLowestTurnout()).toBe(false);
    });

    it('offers Lowest turnout on Active and All but not Ended or Draft', async () => {
      await redesignedManagement();
      expect(offersLowestTurnout()).toBe(true);

      dashboard['onRedesignTabChange']('all');
      await settle();
      expect(offersLowestTurnout()).toBe(true);
      dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      expect(toolbar().sort()).toBe(VoteSort.LOWEST_TURNOUT);

      for (const [tab, defaultSort] of [
        ['ended', VoteSort.RECENTLY_CLOSED],
        ['disabled', VoteSort.CREATED_NEWEST],
      ] as const) {
        dashboard['onRedesignTabChange'](tab);
        await settle();
        expect(offersLowestTurnout()).toBe(false);
        expect(toolbar().sort()).toBe(defaultSort);
        dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
        await settle();
        expect(list().mock.lastCall?.[6]).toBe(defaultSort);
      }
    });

    it('requests sort=lowest_turnout when picked', async () => {
      await redesignedManagement();
      list().mockClear();

      dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
      await settle();

      expect(list()).toHaveBeenCalled();
      expect(list().mock.lastCall?.[6]).toBe(VoteSort.LOWEST_TURNOUT);
      expect(toolbar().sort()).toBe(VoteSort.LOWEST_TURNOUT);
    });

    it('falls back visibly to Closing soonest when an older server rejects the sort', async () => {
      await redesignedManagement();
      list().mockClear();
      list().mockReturnValueOnce(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 400,
              error: { code: 'VALIDATION_ERROR', errors: [{ field: 'sort', code: 'FIELD_VALIDATION_ERROR' }] },
            })
        )
      );
      const announce = vi.spyOn(TestBed.inject(LiveAnnouncer), 'announce').mockResolvedValue();

      dashboard['onRedesignFiltersChange']({ sort: VoteSort.LOWEST_TURNOUT });
      await settle();
      await settle();

      expect(list().mock.calls[0][6]).toBe(VoteSort.LOWEST_TURNOUT);
      expect(list().mock.lastCall?.[6]).toBe(VoteSort.CLOSING_SOONEST);
      expect(dashboard['filters']().sort).toBe(VoteSort.CLOSING_SOONEST);
      expect(toolbar().sort()).toBe(VoteSort.CLOSING_SOONEST);
      expect(announce).toHaveBeenCalledExactlyOnceWith('Lowest turnout is unavailable. Votes sorted by Closing soonest.', 'polite');
    });
  });

  describe('opening a vote', () => {
    let navigate: MockInstance<Router['navigate']>;
    const drawer = (): StubVoteCastDrawerComponent | null => fixture.debugElement.query(By.directive(StubVoteCastDrawerComponent))?.componentInstance ?? null;

    beforeEach(() => {
      navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    });

    it("opens the cast drawer in place for an active vote awaiting the viewer's ballot (#4330)", async () => {
      table.viewVote.emit('soon');
      await settle();

      expect(navigate).not.toHaveBeenCalled();
      expect(drawer()?.visible()).toBe(true);
      expect(drawer()?.voteId()).toBe('soon');
      expect(drawer()?.listVote()?.uid).toBe('soon');
      expect(drawer()?.changeMode()).toBe(false);
    });

    it('opens the cast drawer in change-review mode for an active vote the viewer already voted on (#4723)', async () => {
      table.viewVote.emit('responded');
      await settle();

      expect(navigate).not.toHaveBeenCalled();
      expect(drawer()?.visible()).toBe(true);
      expect(drawer()?.voteId()).toBe('responded');
      expect(drawer()?.changeMode()).toBe(true);
    });

    it.each(['missing row', 'failed refresh'])('keeps the recorded-ballot mode after a %s', async (scenario) => {
      table.viewVote.emit('responded');
      await settle();
      getMyVotes.mockReturnValueOnce(
        scenario === 'missing row' ? of({ votes: feed.filter((item) => item.uid !== 'responded'), complete: true }) : throwError(() => new Error('503'))
      );
      dashboard['refreshVotes']();
      await settle();

      expect(drawer()?.visible()).toBe(true);
      expect(drawer()?.voteId()).toBe('responded');
      expect(drawer()?.listVote()).toBeNull();
      expect(drawer()?.changeMode()).toBe(true);
    });

    it('clears review mode on close and opens a first ballot editable', async () => {
      table.viewVote.emit('responded');
      await settle();
      drawer()!.visible.set(false);
      await settle();
      expect(dashboard['castDrawerReviewMode']()).toBe(false);

      table.viewVote.emit('soon');
      await settle();
      expect(drawer()?.visible()).toBe(true);
      expect(drawer()?.voteId()).toBe('soon');
      expect(drawer()?.changeMode()).toBe(false);
    });

    it('keeps a submitted ballot voted when reviewed (#4331)', async () => {
      const loadsBeforeReview = getMyVotes.mock.calls.length;
      table.viewVote.emit('responded');
      await settle();
      expect(getMyVotes).toHaveBeenCalledTimes(loadsBeforeReview);
      expect(drawer()?.changeMode()).toBe(true);

      expect(element('votes-your-vote-responded')?.getAttribute('aria-label')).toBe('Voted');
      expect(element('votes-cast-responded')?.textContent).toContain('Review');
    });

    it('opens the vote page for an ended vote from a row, and its Results on the results tab', async () => {
      table.viewVote.emit('ended');
      expect(navigate).toHaveBeenLastCalledWith(['/votes', 'ended']);

      table.viewResults.emit('ended');
      expect(navigate).toHaveBeenLastCalledWith(['/votes', 'ended'], { queryParams: { tab: 'results' } });
      await settle();
      expect(drawer()?.visible()).toBe(false);
    });

    it('shows a successful ballot as voted even when the refreshed feed still awaits it', async () => {
      table.viewVote.emit('soon');
      await settle();
      const callsBeforeSubmit = getMyVotes.mock.calls.length;
      const neededBefore = cards()[1].value as number;

      drawer()!.voteSubmitted.emit('soon');
      await settle();

      expect(getMyVotes).toHaveBeenCalledTimes(callsBeforeSubmit + 1);
      expect(element('votes-your-vote-soon')?.getAttribute('aria-label')).toBe('Voted');
      expect(element('votes-cast-soon')?.textContent).toContain('Review');
      expect(cards()[1].value).toBe(neededBefore - 1);
      await selectSummary('needs-vote');
      expect(rows()).not.toContain('soon');
      await selectSummary('needs-vote');
      // The real drawer closes itself on submit; the stub doesn't, so close it before Review.
      drawer()!.visible.set(false);
      await settle();
      element('votes-cast-soon')!.querySelector<HTMLButtonElement>('button')!.click();
      await settle();
      // Review on the just-voted row reopens the drawer to review or update the recorded ballot (#4723), rather than navigating.
      expect(navigate).not.toHaveBeenCalled();
      expect(drawer()?.visible()).toBe(true);
      expect(drawer()?.changeMode()).toBe(true);
      expect(feed.find((item) => item.uid === 'soon')?.response_status).toBe(VoteResponseStatus.AWAITING_RESPONSE);
    });

    it('keeps accepted ballot state through a failed refresh and a stale retry', async () => {
      table.viewVote.emit('soon');
      await settle();
      getMyVotes.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
      drawer()!.voteSubmitted.emit('soon');
      await settle();
      expect(element('votes-load-error')).not.toBeNull();

      element('votes-retry')!.querySelector<HTMLButtonElement>('button')!.click();
      await settle();
      expect(element('votes-load-error')).toBeNull();
      expect(element('votes-your-vote-soon')?.getAttribute('aria-label')).toBe('Voted');
      expect(element('votes-cast-soon')?.textContent).toContain('Review');
    });

    it('refreshes the list without marking the vote voted when an update is rejected (#5964)', async () => {
      table.viewVote.emit('soon');
      await settle();
      const callsBefore = getMyVotes.mock.calls.length;

      drawer()!.ballotUnavailable.emit('soon');
      await settle();

      expect(getMyVotes).toHaveBeenCalledTimes(callsBefore + 1);
      expect(element('votes-your-vote-soon')?.getAttribute('aria-label')).not.toBe('Voted');
      expect(element('votes-cast-soon')?.textContent?.trim()).toBe('Vote');
      expect(dashboard['submittedVoteIds']().has('soon')).toBe(false);
    });

    it('marks the emitted vote UID, never another selected ballot, and retains multiple submissions', async () => {
      table.viewVote.emit('soon');
      await settle();
      table.viewVote.emit('later');
      await settle();
      drawer()!.voteSubmitted.emit('soon');
      await settle();
      expect(element('votes-cast-soon')?.textContent).toContain('Review');
      expect(element('votes-cast-later')?.textContent?.trim()).toBe('Vote');

      drawer()!.voteSubmitted.emit('later');
      await settle();
      expect(element('votes-cast-soon')?.textContent).toContain('Review');
      expect(element('votes-cast-later')?.textContent).toContain('Review');
    });

    it("navigates in the Project lens even for a row awaiting the viewer's ballot", async () => {
      await management();
      table.viewVote.emit('first-page');

      expect(navigate).toHaveBeenLastCalledWith(['/votes', 'first-page']);
      expect(drawer()).toBeNull();
    });

    it.each(['later', 'vote/invalid', 'vote?invalid', 'vote#invalid'])('opens Results with %s as one vote-id segment', (uid) => {
      dashboard['onViewResults'](uid);

      expect(navigate).toHaveBeenLastCalledWith(['/votes', uid], { queryParams: { tab: 'results' } });
    });

    it.each(['vote/invalid', 'vote?invalid', 'vote#invalid'])('opens a row with %s as one vote-id segment', (uid) => {
      table.viewVote.emit(uid);

      expect(navigate).toHaveBeenLastCalledWith(['/votes', uid]);
    });
  });
});
