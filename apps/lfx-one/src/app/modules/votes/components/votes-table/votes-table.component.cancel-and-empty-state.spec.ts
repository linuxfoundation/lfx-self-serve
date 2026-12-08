// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus, Vote } from '@lfx-one/shared';
import { VOTE_DELETE_ENDED_MESSAGE } from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VotesTableComponent } from './votes-table.component';
import { NOW, vote, VOTES, ACTIVE_VOTES_CLOSING_SOONEST, GROUPS } from './votes-table.spec-helper';

describe('VotesTableComponent — Cancel vote (#5968)', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  let deleteVote: ReturnType<typeof vi.fn<VoteService['deleteVote']>>;
  let voteService: VoteService;
  let add: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;
  let refreshed: ReturnType<typeof vi.fn<() => void>>;
  const ROWS = [
    vote('active', { writer: true }),
    vote('other', { writer: false }),
    vote('unknown'),
    vote('ended', { status: PollStatus.ENDED, writer: true }),
    vote('draft', { status: PollStatus.DISABLED, writer: true }),
  ];

  const menuLabels = async (uid: string): Promise<string[]> => {
    const more = fixture.nativeElement.querySelector(`[data-testid="votes-more-${uid}"] button`) as HTMLButtonElement | null;
    if (!more) return []; // drafts have no row menu at all
    more.click();
    await settle();
    return table['rowActionMenuItems']().map((item) => item.label as string);
  };
  const cancelItem = async (uid: string) => {
    await menuLabels(uid);
    return table['rowActionMenuItems']().find((item) => item.label === 'Cancel vote');
  };
  const acceptCancel = async (): Promise<() => void> => {
    (await cancelItem('active'))!.command!({});
    const confirmation = confirm.mock.calls[0][0] as Confirmation;
    return () => confirmation.accept!();
  };
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    deleteVote = vi.fn<VoteService['deleteVote']>().mockReturnValue(of(undefined));
    add = vi.fn();
    refreshed = vi.fn<() => void>();
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        VoteService,
        { provide: HttpClient, useValue: {} },
        { provide: MessageService, useValue: { add } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    voteService = TestBed.inject(VoteService);
    vi.spyOn(voteService, 'deleteVote').mockImplementation(deleteVote);
    voteService.voteCancellationCompleted$.subscribe(() => refreshed());
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    table.refresh.subscribe(() => refreshed());
    fixture.componentRef.setInput('votes', ROWS);
    fixture.componentRef.setInput('hasPMOAccess', true);
    fixture.componentRef.setInput('canCancelVotes', true);
    fixture.detectChanges();
    confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm') as unknown as ReturnType<typeof vi.fn>;
    await settle();
  });
  afterEach(() => fixture?.destroy());

  it('tells the manager a vote that is already gone and refreshes the list', async () => {
    voteService.markVoteCreated(vote('active', { writer: true }), true);
    const evict = vi.spyOn(voteService, 'evictRecentlyCreatedVote');
    expect(voteService.mergeRecentlyCreatedVotes([], { projectUid: 'synthetic-project', statusFilter: PollStatus.ACTIVE })).toHaveLength(1);
    let votesAtRefresh: Vote[] | undefined;
    voteService.voteCancellationCompleted$.subscribe(() => {
      votesAtRefresh = voteService.mergeRecentlyCreatedVotes([], { projectUid: 'synthetic-project', statusFilter: PollStatus.ACTIVE });
    });
    deleteVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404, error: { error: 'Not found' } })));
    (await acceptCancel())();
    await settle();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'info', summary: 'Vote already removed' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(evict).toHaveBeenCalledTimes(1);
    expect(evict).toHaveBeenCalledWith('active');
    expect(votesAtRefresh).toEqual([]);
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(voteService.mergeRecentlyCreatedVotes([], { projectUid: 'synthetic-project', statusFilter: PollStatus.ACTIVE })).toEqual([]);
  });

  it('shows an actionable error on any other failure and leaves the row in place', async () => {
    voteService.markVoteCreated(vote('active', { writer: true }), true);
    const evict = vi.spyOn(voteService, 'evictRecentlyCreatedVote');
    deleteVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: {} })));
    (await acceptCancel())();
    await settle();

    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'error', summary: 'Unable to cancel the vote', detail: "We couldn't cancel the vote. Please try again." })
    );
    expect(refreshed).not.toHaveBeenCalled();
    expect(table['displayedVotes']().some((row) => row.uid === 'active')).toBe(true);
    expect(evict).not.toHaveBeenCalled();
    expect(voteService.mergeRecentlyCreatedVotes([], { projectUid: 'synthetic-project', statusFilter: PollStatus.ACTIVE })).toHaveLength(1);
  });

  it('warns and refreshes without deleting when the row ends while confirmation is open', async () => {
    const accept = await acceptCancel();
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => (row.uid === 'active' ? { ...row, status: PollStatus.ENDED } : row))
    );
    fixture.detectChanges();
    accept();

    expect(deleteVote).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Vote already ended', detail: VOTE_DELETE_ENDED_MESSAGE }));
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it.each([false, true])('ignores an unknown missing row (lazy: %s)', async (lazy) => {
    fixture.componentRef.setInput('lazy', lazy);
    fixture.detectChanges();
    const accept = await acceptCancel();
    fixture.componentRef.setInput(
      'votes',
      ROWS.filter((row) => row.uid !== 'active')
    );
    fixture.detectChanges();
    accept();

    expect(deleteVote).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
    expect(refreshed).not.toHaveBeenCalled();
  });

  it('explains a confirmed Close after a lazy Active-page refresh removes the row', async () => {
    fixture.componentRef.setInput('lazy', true);
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    fixture.detectChanges();
    const accept = await acceptCancel();
    table['closedVotes'].set(new Map([['active', { status: PollStatus.ENDED }]]));
    fixture.componentRef.setInput(
      'votes',
      ROWS.filter((row) => row.uid !== 'active')
    );
    fixture.detectChanges();
    accept();

    expect(deleteVote).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Vote already ended', detail: VOTE_DELETE_ENDED_MESSAGE }));
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it.each(['input', 'close override'])('explains an ended vote hidden by Active using the %s, reconciling its carriers', async (source) => {
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    voteService.markVoteCreated(vote('active', { writer: true }), true);
    voteService.markVoteOpened('active');
    await settle();
    const accept = await acceptCancel();
    if (source === 'input') {
      fixture.componentRef.setInput(
        'votes',
        ROWS.map((row) => (row.uid === 'active' ? { ...row, status: PollStatus.ENDED } : row))
      );
    } else {
      table['closedVotes'].set(new Map([['active', { status: PollStatus.ENDED }]]));
    }
    fixture.detectChanges();
    expect(table['displayedVotes']().some((row) => row.uid === 'active')).toBe(false);
    accept();

    expect(deleteVote).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Vote already ended' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(voteService.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ACTIVE })).toEqual([]);
    expect(voteService.mergeRecentlyCreatedVotes([], { statusFilter: PollStatus.ENDED })).toEqual([
      expect.objectContaining({ uid: 'active', status: PollStatus.ENDED }),
    ]);
    expect(voteService.mergeRecentlyOpenedVotes([vote('active', { status: PollStatus.DISABLED })])[0].status).toBe(PollStatus.ENDED);
  });

  it('retains the pending guard and notifies the surviving host after the table is destroyed and rebuilt', async () => {
    const pending = new Subject<void>();
    deleteVote.mockReturnValue(pending);
    (await acceptCancel())();
    fixture.destroy();

    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    fixture.componentRef.setInput('votes', ROWS);
    fixture.componentRef.setInput('canCancelVotes', true);
    fixture.detectChanges();
    await settle();
    expect((await cancelItem('active'))!.disabled).toBe(true);
    const rebuiltConfirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    table['onCancelVote'](ROWS[0]);
    rebuiltConfirm.mock.calls[0][0].accept!();
    expect(deleteVote).toHaveBeenCalledTimes(1);

    pending.next();
    pending.complete();
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(voteService.cancellingVoteUids().has('active')).toBe(false);
  });
});

describe('VotesTableComponent — empty-state copy', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  const STATUS_COPY = [
    [PollStatus.ACTIVE, 'No active votes', 'There are no votes open for voting in this view. Select All to see votes with other statuses.'],
    [PollStatus.DISABLED, 'No draft votes', 'Votes saved as drafts will appear here before they are opened for voting.'],
    [PollStatus.ENDED, 'No ended votes yet', 'Votes will appear here after voting ends.'],
  ] as const;
  const NO_MATCH = ['No votes match your filters', 'Try changing your search or filters, or reset filters to see all votes.'];

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    fixture.componentRef.setInput('groupOptions', GROUPS);
    fixture.componentRef.setInput('quickFilterNowMs', NOW);
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function settle(debounce = true): Promise<void> {
    if (debounce) await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await fixture.whenStable();
  }
  function rows(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('tr[data-testid^="votes-row-"]') as NodeListOf<HTMLElement>).map((row) =>
      row.getAttribute('data-testid')!.replace('votes-row-', '')
    );
  }
  function copy(): [string, string] | null {
    const empty = fixture.nativeElement.querySelector('[data-testid="votes-table-empty-state"]') as HTMLElement | null;
    if (!empty) return null;
    return [empty.querySelector('h3')!.textContent!.trim(), empty.querySelector('p')!.textContent!.trim()];
  }
  /** Renders an empty result for `status`: client mode filters out that status locally; lazy mode receives no server rows. */
  async function renderEmpty(status: string, lazy: boolean): Promise<void> {
    fixture.componentRef.setInput('lazy', lazy);
    fixture.componentRef.setInput('serverFiltersActive', lazy);
    fixture.componentRef.setInput('votes', lazy ? [] : VOTES.filter((v) => v.status !== status));
    fixture.componentRef.setInput('statusTab', status);
    await settle();
  }

  for (const lazy of [false, true]) {
    it.each(STATUS_COPY)(`names the empty %s status (lazy: ${lazy})`, async (status, title, subtitle) => {
      await renderEmpty(status, lazy);
      expect(copy()).toEqual([title, subtitle]);
      expect(fixture.nativeElement.querySelector('[data-testid="votes-search-input"]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('[data-testid="votes-status-tabs"]')).toBeTruthy();
    });

    it.each(['search', 'group', 'voting type', 'quick filter', 'scope'])(`prefers no-match copy over status copy for %s (lazy: ${lazy})`, async (kind) => {
      await renderEmpty(PollStatus.ACTIVE, lazy);
      if (kind === 'search') table.searchForm.controls.search.setValue('absent');
      if (kind === 'group') table.searchForm.controls.group.setValue('Alpha Group');
      if (kind === 'voting type') table.searchForm.controls.pollType.setValue(PollType.MEEK_STV);
      if (kind === 'quick filter') fixture.componentRef.setInput('quickFilter', 'closing-soon');
      if (kind === 'scope') fixture.componentRef.setInput('scopeActive', true);
      await settle();
      expect(copy()).toEqual(NO_MATCH);
    });
  }

  it.each(['all', PollStatus.ACTIVE, PollStatus.ENDED])('offers Retry instead of definitive empty copy for an incomplete %s feed', async (status) => {
    fixture.componentRef.setInput('votes', []);
    fixture.componentRef.setInput('statusTab', status);
    fixture.componentRef.setInput('resultsComplete', false);
    const refresh = vi.fn();
    const reset = vi.fn();
    table.refresh.subscribe(refresh);
    table.filtersReset.subscribe(reset);
    await settle();

    expect(copy()).toEqual(['Some votes could not be loaded', 'Your vote list is incomplete. Retry to check for votes in this view.']);
    expect(fixture.nativeElement.querySelector('[data-testid="votes-search-input"]')).toBeTruthy();
    const retry = fixture.nativeElement.querySelector('[data-testid="votes-table-empty-state"] button') as HTMLButtonElement;
    expect(retry.textContent?.trim()).toBe('Retry');
    retry.click();
    expect(refresh).toHaveBeenCalledOnce();
    expect(reset).not.toHaveBeenCalled();
    expect(table.statusTab()).toBe(status);
  });

  it.each(['search', 'group', 'quick filter', 'scope'])('prefers incomplete copy over no-match advice with %s', async (kind) => {
    fixture.componentRef.setInput('resultsComplete', false);
    await renderEmpty(PollStatus.ACTIVE, false);
    if (kind === 'search') table.searchForm.controls.search.setValue('absent');
    if (kind === 'group') table.searchForm.controls.group.setValue('Alpha Group');
    if (kind === 'quick filter') fixture.componentRef.setInput('quickFilter', 'closing-soon');
    if (kind === 'scope') fixture.componentRef.setInput('scopeActive', true);
    await settle();
    expect(copy()?.[0]).toBe('Some votes could not be loaded');
  });

  it('keeps usable partial rows and suppresses incomplete copy while loading, then restores confirmed empty copy', async () => {
    fixture.componentRef.setInput('votes', [vote('active')]);
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    fixture.componentRef.setInput('resultsComplete', false);
    await settle();
    expect(rows()).toEqual(['active']);
    expect(copy()).toBeNull();

    fixture.componentRef.setInput('votes', []);
    fixture.componentRef.setInput('loading', true);
    await settle(false);
    expect(copy()).toBeNull();
    fixture.componentRef.setInput('loading', false);
    await settle(false);
    expect(copy()?.[0]).toBe('Some votes could not be loaded');
    fixture.componentRef.setInput('resultsComplete', true);
    await settle(false);
    expect(copy()?.[0]).toBe('No active votes');
    expect(fixture.nativeElement.querySelector('[data-testid="votes-table-empty-state"] button').textContent.trim()).toBe('Reset filters');
  });

  it('keeps invitation copy on unfiltered client All', async () => {
    fixture.componentRef.setInput('votes', []);
    await settle();
    expect(copy()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain("Votes you've been invited to participate in will appear here.");
  });

  it('keeps status wording neutral for writers', async () => {
    fixture.componentRef.setInput('hasPMOAccess', true);
    await renderEmpty(PollStatus.DISABLED, true);
    expect(copy()).toEqual(['No draft votes', 'Votes saved as drafts will appear here before they are opened for voting.']);
  });

  it('treats whitespace-only search as no search, keeping populated Active rows and the typed text', async () => {
    const emitted: string[] = [];
    table.filtersChange.subscribe((state) => emitted.push(state.search));
    fixture.componentRef.setInput('votes', VOTES);
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    await settle();
    emitted.length = 0;
    table.searchForm.controls.search.setValue('   ');
    await settle();
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);
    expect(copy()).toBeNull();
    expect(table.searchForm.controls.search.value).toBe('   ');
    expect(emitted).toEqual([]);
    table.searchForm.controls.search.setValue('  budget  ');
    await settle();
    expect(rows()).toEqual(['unrelated']);
    expect(emitted).toEqual(['budget']);
  });

  it('suppresses the empty state while loading', async () => {
    fixture.componentRef.setInput('loading', true);
    await renderEmpty(PollStatus.ACTIVE, true);
    expect(copy()).toBeNull();
    fixture.componentRef.setInput('loading', false);
    await settle(false);
    expect(copy()?.[0]).toBe('No active votes');
  });

  it('hides Draft when the Draft tab is disabled and falls back to All', async () => {
    fixture.componentRef.setInput('showDraftTab', false);
    fixture.componentRef.setInput('votes', VOTES);
    fixture.componentRef.setInput('statusTab', PollStatus.DISABLED);
    await settle();
    expect(fixture.nativeElement.querySelector(`[data-testid="filter-pill-${PollStatus.DISABLED}"]`)).toBeNull();
    expect(table.statusTab()).toBe('all');
  });

  it('recovers from an empty Active view through Reset filters to All', async () => {
    await renderEmpty(PollStatus.ACTIVE, false);
    expect(copy()?.[0]).toBe('No active votes');
    table.searchForm.controls.search.setValue('Board');
    await settle();
    expect(copy()).toEqual(NO_MATCH);
    const reset = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
      (button) => button.textContent?.trim() === 'Reset filters'
    )!;
    reset.click();
    await settle();
    expect(table.statusTab()).toBe('all');
    expect(table.searchForm.controls.search.value).toBe('');
    expect(rows()).toEqual(['ended']);
  });
});
