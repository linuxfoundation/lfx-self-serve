// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { GroupsIOMailingList, MyVotesQuickFilter, PollStatus, Vote, VoteResponseStatus, VoteStatusCounts } from '@lfx-one/shared';
import { VOTE_CLOSE_CONFIRMATION, VOTE_DELETE_ENDED, VOTE_DELETE_ENDED_MESSAGE } from '@lfx-one/shared/constants';
import { PollType, VoteSort } from '@lfx-one/shared/enums';
import { SendVoteSummaryResponse, VoteFilterState, VoteSummaryPreviewResponse } from '@lfx-one/shared/interfaces';
import { ClipboardShareService } from '@services/clipboard-share.service';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteSummarySendService } from '@services/vote-summary-send.service';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteMailingListReminderDialogComponent } from '../vote-mailing-list-reminder-dialog/vote-mailing-list-reminder-dialog.component';
import { VoteReminderDialogComponent } from '../vote-reminder-dialog/vote-reminder-dialog.component';
import { VoteSummaryDialogComponent } from '../vote-summary-dialog/vote-summary-dialog.component';
import { VotesTableComponent } from './votes-table.component';

const NOW = Date.parse('2026-10-09T12:00:00Z');
const vote = (uid: string, overrides: Partial<Vote> = {}): Vote => ({
  uid,
  name: `Board ${uid}`,
  project_uid: 'synthetic-project',
  committee_name: 'Alpha Group',
  status: PollStatus.ACTIVE,
  response_status: VoteResponseStatus.AWAITING_RESPONSE,
  end_time: '2026-10-12T12:00:00Z',
  ...overrides,
});
const VOTES = [
  vote('z', { end_time: '2026-10-15T12:00:00Z' }),
  vote('a'),
  vote('responded', { response_status: VoteResponseStatus.RESPONDED }),
  vote('distant', { end_time: '2026-11-01T12:00:00Z' }),
  vote('other', { committee_name: 'Other Group' }),
  vote('unrelated', { name: 'Budget' }),
  vote('ended', { status: PollStatus.ENDED }),
];
// VOTES in the default Closing soonest order (#6568): equal deadlines break ties by uid, then later deadlines, then ended votes.
const VOTES_CLOSING_SOONEST = ['a', 'other', 'responded', 'unrelated', 'z', 'distant', 'ended'];
const ACTIVE_VOTES_CLOSING_SOONEST = VOTES_CLOSING_SOONEST.filter((uid) => uid !== 'ended');
const GROUPS = [
  { label: 'All Groups', value: null },
  { label: 'Alpha Group', value: 'Alpha Group' },
  { label: 'Other Group', value: 'Other Group' },
];

@Component({
  selector: 'lfx-summary-test-host',
  template: '',
})
class SummaryHostComponent {
  public readonly votes = VOTES;
  public readonly now = NOW;
  public readonly status = signal<string>(PollStatus.ACTIVE);
  public readonly quick = signal<MyVotesQuickFilter | null>('needs-vote');
  public readonly scoped = signal(false);
  public reset(): void {
    this.quick.set(null);
    this.scoped.set(false);
  }
}

@Component({
  selector: 'lfx-status-counts-test-host',
  template: '',
})
class StatusCountsHostComponent {
  public readonly votes = VOTES;
  public readonly showCounts = signal(true);
  public readonly counts = signal<VoteStatusCounts | null>({ all: 5, active: 3, disabled: 0, ended: 2 });
  public readonly showDraft = signal(true);
  public readonly status = signal<string>('all');
  public readonly selected: string[] = [];
}

@Component({
  selector: 'lfx-status-counts-loading-host',
  imports: [VotesTableComponent],
  template: `<lfx-votes-table [votes]="[]" [showStatusCounts]="true" [statusCounts]="counts()" />`,
})
class LoadingCountsHostComponent {
  public readonly counts = signal<VoteStatusCounts | null>(null);
}

describe('VotesTableComponent — status tab counts', () => {
  let fixture: ComponentFixture<StatusCountsHostComponent>;
  let host: StatusCountsHostComponent;

  beforeEach(async () => {
    TestBed.overrideComponent(StatusCountsHostComponent, {
      set: {
        imports: [VotesTableComponent],
        template: `<lfx-votes-table [votes]="votes" [showStatusCounts]="showCounts()" [statusCounts]="counts()"
          [showDraftTab]="showDraft()" [(statusTab)]="status" (statusTabSelected)="selected.push($event)" />`,
      },
    });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent, StatusCountsHostComponent],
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
    fixture = TestBed.createComponent(StatusCountsHostComponent);
    host = fixture.componentInstance;
    await settle();
  });
  afterEach(() => fixture?.destroy());

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }
  function pills(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('[data-testid="votes-status-tabs"] [data-testid^="filter-pill-"]'));
  }
  // Visible text with whitespace collapsed, so a pill with a count badge reads e.g. "Active 3".
  const labels = (): string[] => pills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim());
  const badges = (): (string | null)[] => pills().map((pill) => pill.querySelector('[data-testid^="filter-pills-count-"]')?.textContent?.trim() ?? null);
  const accessibleNames = (): (string | null)[] => pills().map((pill) => pill.getAttribute('aria-label'));

  it('shows positive counts as badges and leaves a confirmed zero as the plain label', () => {
    expect(labels()).toEqual(['All 5', 'Active 3', 'Draft', 'Ended 2']);
    expect(badges()).toEqual(['5', '3', null, '2']);
    expect(accessibleNames()).toEqual(['All, 5 votes', 'Active, 3 votes', 'Draft', 'Ended, 2 votes']);
  });

  it('keeps a count of exactly 1 visible beside zero totals', async () => {
    host.counts.set({ all: 1, active: 0, disabled: 1, ended: 0 });
    await settle();
    expect(labels()).toEqual(['All 1', 'Active', 'Draft 1', 'Ended']);
    expect(accessibleNames()).toEqual(['All, 1 vote', 'Active', 'Draft, 1 vote', 'Ended']);
  });

  it('omits the Draft tab when the view does not expose drafts', async () => {
    host.showDraft.set(false);
    await settle();
    expect(labels()).toEqual(['All 5', 'Active 3', 'Ended 2']);
  });

  it('renders unavailable counts as plain labels without a placeholder', async () => {
    host.counts.set(null);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(accessibleNames()).toEqual(labels());
    expect(badges()).toEqual([null, null, null, null]);
    expect(fixture.nativeElement.querySelector('[data-testid="votes-status-tabs"]').textContent).not.toMatch(/[–(\d]/);
  });

  it('follows count updates from loading to positive to zero and back to loading', async () => {
    host.counts.set(null);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);

    host.counts.set({ all: 4, active: 1, disabled: 2, ended: 1 });
    await settle();
    expect(labels()).toEqual(['All 4', 'Active 1', 'Draft 2', 'Ended 1']);
    expect(accessibleNames()).toEqual(['All, 4 votes', 'Active, 1 vote', 'Draft, 2 votes', 'Ended, 1 vote']);

    host.counts.set({ all: 0, active: 0, disabled: 0, ended: 0 });
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(accessibleNames()).toEqual(labels());

    host.counts.set(null);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(accessibleNames()).toEqual(labels());
  });

  it('renders plain labels for consumers that do not opt in', async () => {
    host.showCounts.set(false);
    await settle();
    expect(labels()).toEqual(['All', 'Active', 'Draft', 'Ended']);
  });

  it('keeps zero-count tabs selectable by their bare status id', async () => {
    expect(labels()[2]).toBe('Draft');
    (fixture.nativeElement.querySelector('[data-testid="filter-pill-disabled"]') as HTMLButtonElement).click();
    await settle();
    expect(host.selected).toEqual([PollStatus.DISABLED]);
    expect(host.status()).toBe(PollStatus.DISABLED);
  });

  it('still selects counted tabs by their bare status id', async () => {
    (fixture.nativeElement.querySelector(`[data-testid="filter-pill-${PollStatus.ENDED}"]`) as HTMLButtonElement).click();
    await settle();
    expect(host.selected).toEqual([PollStatus.ENDED]);
    expect(host.status()).toBe(PollStatus.ENDED);
    expect(fixture.nativeElement.querySelector(`[data-testid="filter-pill-${PollStatus.ENDED}"]`).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('VotesTableComponent — status tab counts on initial load', () => {
  let fixture: ComponentFixture<LoadingCountsHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoadingCountsHostComponent],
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
    fixture = TestBed.createComponent(LoadingCountsHostComponent);
  });
  afterEach(() => fixture?.destroy());

  it('renders plain labels on the first render while counts are still pending, then shows positive counts', async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    const pills = (): HTMLButtonElement[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid="votes-status-tabs"] [data-testid^="filter-pill-"]'));
    expect(pills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['All', 'Active', 'Draft', 'Ended']);
    expect(pills().map((pill) => pill.getAttribute('aria-label'))).toEqual(['All', 'Active', 'Draft', 'Ended']);

    fixture.componentInstance.counts.set({ all: 2, active: 2, disabled: 0, ended: 0 });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(pills().map((pill) => pill.textContent!.replace(/\s+/g, ' ').trim())).toEqual(['All 2', 'Active 2', 'Draft', 'Ended']);
  });
});

describe('VotesTableComponent — personal summary filters', () => {
  let fixture: ComponentFixture<unknown>;
  let table: VotesTableComponent;
  beforeEach(async () => {
    // RxJS debounceTime uses intervals; leave Angular's timeout/rAF scheduler real.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    TestBed.overrideComponent(SummaryHostComponent, {
      set: {
        imports: [VotesTableComponent],
        template: `<lfx-votes-table [votes]="scoped() ? [] : votes" [(statusTab)]="status"
          [quickFilter]="quick()" [quickFilterNowMs]="now" [scopeActive]="scoped()"
          (statusTabSelected)="quick.set(null)" (filtersReset)="reset()" />`,
      },
    });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent, SummaryHostComponent],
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
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function settle(debounce = false): Promise<void> {
    if (debounce) await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await fixture.whenStable();
  }
  async function render(): Promise<void> {
    const rendered = TestBed.createComponent(VotesTableComponent);
    fixture = rendered;
    table = rendered.componentInstance;
    rendered.componentRef.setInput('votes', VOTES);
    rendered.componentRef.setInput('groupOptions', GROUPS);
    rendered.componentRef.setInput('quickFilterNowMs', NOW);
    await settle(true);
  }
  async function renderHost(): Promise<SummaryHostComponent> {
    const rendered = TestBed.createComponent(SummaryHostComponent);
    fixture = rendered;
    await settle(true);
    table = rendered.debugElement.query(By.directive(VotesTableComponent)).componentInstance;
    return rendered.componentInstance;
  }
  function rows(): string[] {
    return Array.from(fixture.nativeElement.querySelectorAll('tr[data-testid^="votes-row-"]') as NodeListOf<HTMLElement>).map((row) =>
      row.getAttribute('data-testid')!.replace('votes-row-', '')
    );
  }
  async function tab(status: string): Promise<void> {
    (fixture.nativeElement.querySelector(`[data-testid="filter-pill-${status}"]`) as HTMLButtonElement).click();
    await settle();
  }
  function emptyState(): HTMLElement | null {
    return fixture.nativeElement.querySelector('[data-testid="votes-table-empty-state"]');
  }
  async function clickReset(): Promise<void> {
    const reset = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
      (button) => button.textContent?.trim() === 'Reset filters'
    )!;
    reset.click();
    await settle(true);
  }

  it.each([
    ['closing-soon', ['a', 'responded', 'z']],
    ['needs-vote', ['a', 'z', 'distant']],
  ] as const)('intersects %s with search and group in Closing soonest order', async (filter, expected) => {
    await render();
    fixture.componentRef.setInput('quickFilter', filter);
    table.searchForm.patchValue({ search: 'bOaRd', group: 'Alpha Group' });
    await settle(true);
    expect(rows()).toEqual(expected);
  });

  it('retains autonomous tab filtering when the model is unbound', async () => {
    await render();
    // Committee Votes embeds the table unbound — its default stays All; only the voting pages bind Active.
    expect(table.statusTab()).toBe('all');
    expect(rows()).toEqual(VOTES_CLOSING_SOONEST);
    await tab(PollStatus.ENDED);
    expect(rows()).toEqual(['ended']);
    await tab(PollStatus.ACTIVE);
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);
    await tab('all');
    expect(rows()).toEqual(VOTES_CLOSING_SOONEST);
  });

  it('leaves server-returned lazy rows untouched by all client filters', async () => {
    await render();
    fixture.componentRef.setInput('lazy', true);
    fixture.componentRef.setInput('totalRecords', VOTES.length);
    fixture.componentRef.setInput('quickFilter', 'needs-vote');
    table.searchForm.patchValue({ search: 'absent', group: 'Alpha Group' });
    await tab(PollStatus.ENDED);
    await settle(true);
    expect(rows()).toEqual(VOTES.map((v) => v.uid));
  });

  it('preserves a pending search when an external model update switches Ended to Active', async () => {
    await render();
    await tab(PollStatus.ENDED);
    const search = fixture.nativeElement.querySelector('[data-testid="votes-search-input"] input') as HTMLInputElement;
    search.value = 'Board a';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    fixture.componentRef.setInput('quickFilter', 'needs-vote');
    await settle();
    expect(table.searchForm.controls.search.value).toBe('Board a');
    await settle(true);
    expect(rows()).toEqual(['a']);
  });

  it('clears a summary on repeated explicit Active selection and restores responded rows', async () => {
    const host = await renderHost();
    expect(rows()).toEqual(['a', 'other', 'unrelated', 'z', 'distant']);
    await tab(PollStatus.ACTIVE);
    expect(host.status()).toBe(PollStatus.ACTIVE);
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);
  });

  it('retains controls for scoped empty results and recovers rows through Reset filters', async () => {
    const host = await renderHost();
    host.scoped.set(true);
    host.quick.set(null);
    host.status.set('all');
    await settle(true);
    expect(emptyState()?.textContent).toContain('No votes match your filters');
    table.searchForm.controls.search.setValue('absent');
    await settle(true);
    expect(emptyState()?.textContent).toContain('No votes match your filters');
    expect(fixture.nativeElement.querySelector('[data-testid="votes-search-input"] input')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="votes-group-filter"]')).toBeTruthy();
    await clickReset();
    expect(table.searchForm.controls.search.value).toBe('');
    expect(rows()).toEqual(VOTES_CLOSING_SOONEST);
  });

  it('opts into recoverable empty lazy results without changing default consumers', async () => {
    await render();
    fixture.componentRef.setInput('lazy', true);
    fixture.componentRef.setInput('votes', []);
    await settle(true);
    expect(table['isFiltered']()).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="votes-search-input"]')).toBeNull();
    fixture.componentRef.setInput('serverFiltersActive', true);
    await settle();
    expect(emptyState()?.textContent).toContain('No votes match your filters');
    expect(fixture.nativeElement.querySelector('[data-testid="votes-search-input"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="votes-group-filter"]')).toBeTruthy();
    expect(fixture.nativeElement.textContent).toContain('Reset filters');
    table['resetFilters']();
    fixture.componentRef.setInput('serverFiltersActive', false);
    fixture.componentRef.setInput('votes', VOTES);
    await settle(true);
    expect(rows()).toEqual(VOTES.map((v) => v.uid));
  });

  it('hides pending pagination without hiding filters or loaded rows', async () => {
    await render();
    fixture.componentRef.setInput('lazy', true);
    fixture.componentRef.setInput('totalRecords', 20);
    await settle();
    expect(fixture.nativeElement.querySelector('.p-paginator')).toBeTruthy();
    fixture.componentRef.setInput('paginationLoading', true);
    await settle();
    expect(fixture.nativeElement.querySelector('.p-paginator')).toBeNull();
    expect(rows()).toEqual(VOTES.map((v) => v.uid));
    expect(fixture.nativeElement.querySelector('[data-testid="votes-search-input"]')).toBeTruthy();
    fixture.componentRef.setInput('paginationLoading', false);
    await settle();
    expect(fixture.nativeElement.querySelector('.p-paginator')).toBeTruthy();
  });

  it('clears an unavailable group only after loading, preserving search and summary', async () => {
    await render();
    fixture.componentRef.setInput('quickFilter', 'needs-vote');
    table.searchForm.patchValue({ search: 'Board', group: 'Alpha Group' });
    await settle(true);
    expect(rows()).toEqual(['a', 'z', 'distant']);
    fixture.componentRef.setInput('loading', true);
    fixture.componentRef.setInput('votes', [
      VOTES[4],
      vote('other-responded', { committee_name: 'Other Group', response_status: VoteResponseStatus.RESPONDED }),
      vote('other-budget', { committee_name: 'Other Group', name: 'Budget' }),
    ]);
    fixture.componentRef.setInput(
      'groupOptions',
      GROUPS.filter((g) => g.value !== 'Alpha Group')
    );
    await settle();
    expect(table.searchForm.controls.group.value).toBe('Alpha Group');
    fixture.componentRef.setInput('loading', false);
    await settle();
    expect(table.searchForm.controls.group.value).toBeNull();
    expect(table.searchForm.controls.search.value).toBe('Board');
    await settle(true);
    expect(rows()).toEqual(['other']);
  });

  describe('Voting Type filter (#6361)', () => {
    const TYPED_VOTES = [
      vote('legacy'),
      vote('generic', { poll_type: PollType.GENERIC }),
      vote('irv', { poll_type: PollType.INSTANT_RUNOFF_VOTE }),
      vote('irv-other', { poll_type: PollType.INSTANT_RUNOFF_VOTE, committee_name: 'Other Group' }),
      vote('irv-ended', { poll_type: PollType.INSTANT_RUNOFF_VOTE, status: PollStatus.ENDED }),
      vote('irv-budget', { poll_type: PollType.INSTANT_RUNOFF_VOTE, name: 'Budget' }),
      // @ts-expect-error An unknown indexed method intentionally violates the PollType enum.
      vote('unknown', { poll_type: 'approval' }),
    ];

    async function renderTyped(): Promise<void> {
      await render();
      fixture.componentRef.setInput('votes', TYPED_VOTES);
      await settle(true);
    }

    it('renders an accessible Voting Type dropdown right after All Groups with every recognized method', async () => {
      await render();
      const group = fixture.nativeElement.querySelector('[data-testid="votes-group-filter"]') as HTMLElement;
      const type = fixture.nativeElement.querySelector('[data-testid="votes-type-filter"]') as HTMLElement;
      expect(type).toBeTruthy();
      expect(group.parentElement!.nextElementSibling).toBe(type.parentElement);
      expect(type.querySelector('[aria-label="Voting Type"]')).toBeTruthy();
      expect(type.textContent).toContain('All Voting Types');
      expect(table['pollTypeOptions'].map((option) => [option.label, option.value])).toEqual([
        ['All Voting Types', null],
        ['Plurality vote', PollType.GENERIC],
        ['Majority vote', PollType.MAJORITY],
        ['Ranked choice (Condorcet IRV)', PollType.CONDORCET_IRV],
        ['Instant runoff vote', PollType.INSTANT_RUNOFF_VOTE],
        ['Meek STV', PollType.MEEK_STV],
      ]);
    });

    it('filters the complete client feed to Plurality, including legacy and excluding unknown methods', async () => {
      await renderTyped();
      table.searchForm.controls.pollType.setValue(PollType.GENERIC);
      await settle(true);
      expect(rows()).toEqual(['generic', 'legacy']);
    });

    it('intersects Voting Type with search, group and status', async () => {
      await renderTyped();
      table.searchForm.patchValue({ search: 'board', group: 'Alpha Group', pollType: PollType.INSTANT_RUNOFF_VOTE });
      await settle(true);
      expect(rows()).toEqual(['irv', 'irv-ended']);
      await tab(PollStatus.ENDED);
      await settle(true);
      expect(rows()).toEqual(['irv-ended']);
    });

    it('emits a type-only change once and leaves lazy server rows unfiltered', async () => {
      await renderTyped();
      const emitted: (PollType | null | undefined)[] = [];
      table.filtersChange.subscribe((state) => emitted.push(state.pollType));
      table.searchForm.controls.pollType.setValue(PollType.CONDORCET_IRV);
      await settle(true);
      table.searchForm.controls.pollType.setValue(PollType.CONDORCET_IRV);
      await settle(true);
      expect(emitted).toEqual([PollType.CONDORCET_IRV]);
      fixture.componentRef.setInput('lazy', true);
      await settle();
      expect(rows()).toEqual(TYPED_VOTES.map((v) => v.uid));
    });

    it('shows filtered-empty copy with controls and clears the type through Reset filters', async () => {
      await renderTyped();
      table.searchForm.controls.pollType.setValue(PollType.MAJORITY);
      await settle(true);
      expect(emptyState()?.textContent).toContain('No votes match your filters');
      expect(fixture.nativeElement.querySelector('[data-testid="votes-type-filter"]')).toBeTruthy();
      await clickReset();
      expect(table.searchForm.controls.pollType.value).toBeNull();
      // Closing soonest: every active vote shares a deadline, so uid breaks the tie; the ended vote follows.
      expect(rows()).toEqual(['generic', 'irv', 'irv-budget', 'irv-other', 'legacy', 'unknown', 'irv-ended']);
    });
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

describe('VotesTableComponent — row More menu', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  let copyLink: ReturnType<typeof vi.fn>;
  let openDialog: ReturnType<typeof vi.fn>;
  let messageAdd: ReturnType<typeof vi.fn>;
  let getMailingListsByCommittee: ReturnType<typeof vi.fn>;
  let location: { href: string };
  const ROWS = [vote('active'), vote('ended', { status: PollStatus.ENDED }), vote('draft', { status: PollStatus.DISABLED })];
  const moreButton = (uid: string): HTMLButtonElement | null => fixture.nativeElement.querySelector(`[data-testid="votes-more-${uid}"] button`);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    copyLink = vi.fn();
    openDialog = vi.fn();
    messageAdd = vi.fn();
    getMailingListsByCommittee = vi.fn().mockReturnValue(NEVER);
    location = { href: '' };
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: { add: messageAdd } },
        { provide: ClipboardShareService, useValue: { copyLink } },
        { provide: DialogService, useValue: { open: openDialog } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: { getMailingListsByCommittee } },
        // Only `location` is swapped: TestBed renders through DOCUMENT, and jsdom refuses a direct `document.location` assignment.
        {
          provide: DOCUMENT,
          useFactory: () =>
            new Proxy(globalThis.document, {
              get: (target, prop) => {
                if (prop === 'location') return location;
                const value = Reflect.get(target, prop);
                return typeof value === 'function' ? value.bind(target) : value;
              },
            }),
        },
      ],
    })
      // DialogService is a component-level provider (see the "deliberately not here" comment on
      // VotesTableComponent) — it must be overridden on the component itself, not the TestBed root.
      .overrideComponent(VotesTableComponent, {
        set: { providers: [ConfirmationService, { provide: DialogService, useValue: { open: openDialog } }] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    fixture.componentRef.setInput('votes', ROWS);
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await fixture.whenStable();
    // Noop animation callbacks (including the menu's onShow/onHide) arrive on the real clock.
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it.each([false, true])('shows ⋮ on active and ended rows but not drafts (manager view: %s)', async (hasPMOAccess) => {
    fixture.componentRef.setInput('hasPMOAccess', hasPMOAccess);
    await settle();

    expect(moreButton('active')).not.toBeNull();
    expect(moreButton('ended')).not.toBeNull();
    expect(moreButton('draft')).toBeNull();
  });

  it('adds a Clone item gated by hasPMOAccess, which navigates to the create form with ?clone=<uid>', async () => {
    fixture.componentRef.setInput('hasPMOAccess', true);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await settle();

    moreButton('active')!.click();
    await settle();

    const items = table['rowActionMenuItems']();
    expect(items.map((item) => item.label)).toEqual(['Copy link', 'Clone']);

    items[1].command!({});

    expect(navigate).toHaveBeenCalledWith(['/votes', 'create'], { queryParams: { clone: 'active' } });
  });

  it("carries the row's own project/committee context when cloning (dashboard rows can span projects)", async () => {
    fixture.componentRef.setInput('hasPMOAccess', true);
    fixture.componentRef.setInput('votes', [...ROWS, vote('foreign', { project_slug: 'other-project', committee_uid: 'other-committee-uid' })]);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await settle();

    moreButton('foreign')!.click();
    await settle();

    const items = table['rowActionMenuItems']();
    items[1].command!({});

    expect(navigate).toHaveBeenCalledWith(['/votes', 'create'], {
      queryParams: { project: 'other-project', committee_uid: 'other-committee-uid', clone: 'foreign' },
    });
  });

  it("tier-prefixes the clone create route from the source vote's own is_foundation", async () => {
    fixture.componentRef.setInput('hasPMOAccess', true);
    fixture.componentRef.setInput('votes', [...ROWS, vote('foundation-vote', { is_foundation: true }), vote('project-vote', { is_foundation: false })]);
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await settle();

    moreButton('foundation-vote')!.click();
    await settle();
    table['rowActionMenuItems']()[1].command!({});
    expect(navigate).toHaveBeenCalledWith(['/', 'foundation', 'votes', 'create'], { queryParams: { clone: 'foundation-vote' } });

    moreButton('project-vote')!.click();
    await settle();
    table['rowActionMenuItems']()[1].command!({});
    expect(navigate).toHaveBeenCalledWith(['/', 'project', 'votes', 'create'], { queryParams: { clone: 'project-vote' } });
  });

  it('opens the presenter in a new tab from the Present item, only for writers of an open or ended vote (#4140)', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    table['openPresenter']('vote-9');
    expect(open).toHaveBeenCalledWith('/votes/vote-9/present', '_blank', 'noopener,noreferrer');
    open.mockRestore();
  });

  it('omits Clone from the menu without hasPMOAccess', async () => {
    fixture.componentRef.setInput('hasPMOAccess', false);
    await settle();

    moreButton('active')!.click();
    await settle();

    expect(table['rowActionMenuItems']().map((item) => item.label)).toEqual(['Copy link']);
  });

  it('opens the menu without selecting the row, and Copy link copies the absolute permalink', async () => {
    await settle();
    const viewed = vi.fn();
    table.viewVote.subscribe(viewed);
    table.viewResults.subscribe(viewed);

    moreButton('active')!.click();
    await settle();

    expect(viewed).not.toHaveBeenCalled();
    const items = table['rowActionMenuItems']();
    expect(items.map((item) => item.label)).toEqual(['Copy link']);

    items[0].command!({});

    expect(copyLink).toHaveBeenCalledTimes(1);
    const [url, detail] = copyLink.mock.calls[0];
    expect(url).toBe(`${window.location.origin}/votes/active`);
    expect(detail).toBe('Vote link copied to clipboard.');
  });

  it.each([false, true])('uses per-vote writer access and opens reminders even without project write access (%s) (#3769)', async (hasPMOAccess) => {
    fixture.componentRef.setInput('hasPMOAccess', hasPMOAccess);
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => ({ ...row, writer: true }))
    );
    await settle();

    moreButton('active')!.click();
    await settle();

    // Clone rides on project access, reminders (and Extend) on per-vote writer access — the gates
    // are independent, which is the whole point of this case. Clone is appended last (#3781), so
    // the reminder stays at index 3 (after Present and Extend) whether or not Clone is there.
    const items = table['rowActionMenuItems']();
    expect(items.map((item) => item.label)).toEqual(
      hasPMOAccess
        ? ['Copy link', 'Present', 'Extend', 'Send reminder', 'Send reminder to mailing list', 'Close vote', 'Clone']
        : ['Copy link', 'Present', 'Extend', 'Send reminder', 'Send reminder to mailing list', 'Close vote']
    );

    const reminderItem = document.querySelector<HTMLElement>('[role="menuitem"][aria-label="Send reminder"]')!;
    reminderItem.dispatchEvent(new Event('mouseenter'));
    await fixture.whenStable();
    expect(document.querySelector('[role="tooltip"]')?.textContent?.trim()).toBe('Opens a dialog to send reminders to eligible voters who have not voted yet');
    expect(items[3].tooltipOptions?.tooltipPosition).toBe('left');
    reminderItem.dispatchEvent(new Event('mouseleave'));

    items[3].command!({});

    expect(openDialog).toHaveBeenCalledWith(
      VoteReminderDialogComponent,
      expect.objectContaining({
        header: 'Send vote reminder',
        width: 'min(960px, 96vw)',
        modal: true,
        data: { vote: expect.objectContaining({ uid: 'active' }) },
      })
    );
  });

  describe('Send reminder to mailing list (#3658)', () => {
    const TSC = { uid: 'ml-1', group_name: 'tsc', domain: 'lists.example.org' } as GroupsIOMailingList;
    const MAIN = { uid: 'ml-2', group_name: 'main', domain: 'lists.example.org' } as GroupsIOMailingList;
    const UNSAFE = { uid: 'ml-3', group_name: 'tsc,other@evil.example', domain: 'lists.example.org' } as GroupsIOMailingList;

    /** Opens the active row's menu as a manager and returns the mailing list reminder item. */
    async function reminderItem(overrides: Partial<Vote> = { committee_uid: 'committee-1' }) {
      fixture.componentRef.setInput(
        'votes',
        ROWS.map((row) => ({ ...row, writer: true, ...overrides }))
      );
      await settle();
      moreButton('active')!.click();
      await settle();
      return table['rowActionMenuItems']().find((item) => item.label === 'Send reminder to mailing list')!;
    }

    it('shows on manager rows with a tooltip saying it opens the mail app', async () => {
      const item = await reminderItem();

      expect(Array.from(document.querySelectorAll('[role="menuitem"]'), (element) => element.textContent?.trim())).toContain('Send reminder to mailing list');
      expect(item.icon).toBe('fa-light fa-envelopes-bulk');
      expect(item.tooltipOptions?.tooltipLabel).toBe('Opens your mail app to send a reminder email to the mailing list');
    });

    it('opens the mailto: draft straight away when the committee has one usable list', async () => {
      getMailingListsByCommittee.mockReturnValue(of([TSC, UNSAFE]));
      const item = await reminderItem();

      item.command!({});

      expect(getMailingListsByCommittee).toHaveBeenCalledWith('committee-1');
      expect(openDialog).not.toHaveBeenCalled();
      expect(location.href.startsWith('mailto:tsc@lists.example.org?subject=')).toBe(true);
      const body = decodeURIComponent(location.href.split('&body=')[1]);
      expect(body).toContain('Voting is open for "Board active"');
      expect(body).toContain(`${window.location.origin}/votes/active`);
    });

    it.each([
      { overrides: {}, expectedCommitteeUid: 'committee-fallback' },
      { overrides: { committee_uid: 'committee-1' }, expectedCommitteeUid: 'committee-1' },
    ])('resolves the mailing-list committee to $expectedCommitteeUid with a committee-tab fallback', async ({ overrides, expectedCommitteeUid }) => {
      fixture.componentRef.setInput('editQueryParamsFallback', { committee_uid: 'committee-fallback' });
      getMailingListsByCommittee.mockReturnValue(of([TSC]));
      const item = await reminderItem(overrides);

      item.command!({});

      expect(getMailingListsByCommittee).toHaveBeenCalledWith(expectedCommitteeUid);
      expect(location.href.startsWith('mailto:tsc@lists.example.org?subject=')).toBe(true);
      expect(messageAdd).not.toHaveBeenCalled();
    });

    it('asks which list when there are several, then drafts to the picked one', async () => {
      const closed = new Subject<GroupsIOMailingList | undefined>();
      openDialog.mockReturnValue({ onClose: closed });
      getMailingListsByCommittee.mockReturnValue(of([TSC, MAIN]));
      const item = await reminderItem();

      item.command!({});

      expect(openDialog).toHaveBeenCalledWith(
        VoteMailingListReminderDialogComponent,
        expect.objectContaining({
          header: 'Reminder mailing list',
          modal: true,
          data: { vote: expect.objectContaining({ uid: 'active' }), lists: [TSC, MAIN] },
        })
      );
      expect(location.href).toBe('');

      closed.next(MAIN);

      expect(location.href.startsWith('mailto:main@lists.example.org?subject=')).toBe(true);
    });

    it('ignores picker selections after the table is destroyed', async () => {
      const closed = new Subject<GroupsIOMailingList | undefined>();
      openDialog.mockReturnValue({ onClose: closed });
      getMailingListsByCommittee.mockReturnValue(of([TSC, MAIN]));
      const item = await reminderItem();

      item.command!({});
      expect(closed.observed).toBe(true);
      fixture.destroy();
      expect(closed.observed).toBe(false);
      closed.next(MAIN);

      expect(location.href).toBe('');
      expect(messageAdd).not.toHaveBeenCalled();
    });

    it('ignores duplicate clicks during a lookup and allows another reminder after success', async () => {
      const pending = new Subject<GroupsIOMailingList[]>();
      getMailingListsByCommittee.mockReturnValue(of([TSC])).mockReturnValueOnce(pending);
      const item = await reminderItem();

      item.command!({});
      item.command!({});
      expect(getMailingListsByCommittee).toHaveBeenCalledTimes(1);

      pending.next([TSC, MAIN]);
      expect(openDialog).toHaveBeenCalledTimes(1);
      item.command!({});

      expect(getMailingListsByCommittee).toHaveBeenCalledTimes(2);
      expect(location.href.startsWith('mailto:tsc@lists.example.org?subject=')).toBe(true);
    });

    it.each(['error', 'empty completion'])('allows a retry after lookup %s', async (outcome) => {
      const pending = new Subject<GroupsIOMailingList[]>();
      getMailingListsByCommittee.mockReturnValue(of([TSC])).mockReturnValueOnce(pending);
      const item = await reminderItem();

      item.command!({});
      if (outcome === 'error') {
        pending.error(new Error('boom'));
      } else {
        pending.complete();
      }
      item.command!({});

      expect(getMailingListsByCommittee).toHaveBeenCalledTimes(2);
      expect(location.href.startsWith('mailto:tsc@lists.example.org?subject=')).toBe(true);
    });

    it('cancels a pending lookup and clears its guard when the table is destroyed', async () => {
      const pending = new Subject<GroupsIOMailingList[]>();
      getMailingListsByCommittee.mockReturnValue(pending);
      const item = await reminderItem();

      item.command!({});
      expect(pending.observed).toBe(true);
      fixture.destroy();
      expect(pending.observed).toBe(false);
      pending.next([TSC, MAIN]);

      expect(openDialog).not.toHaveBeenCalled();
      expect(location.href).toBe('');
      expect(messageAdd).not.toHaveBeenCalled();
    });

    it('does nothing when the picker is cancelled', async () => {
      const closed = new Subject<GroupsIOMailingList | undefined>();
      openDialog.mockReturnValue({ onClose: closed });
      getMailingListsByCommittee.mockReturnValue(of([TSC, MAIN]));
      const item = await reminderItem();

      item.command!({});
      closed.next(undefined);

      expect(location.href).toBe('');
    });

    it.each([
      { label: 'no usable list', lists: [UNSAFE], overrides: { committee_uid: 'committee-1' } },
      { label: 'no committee', lists: [TSC], overrides: {} },
    ])('shows the no-mailing-list toast for $label', async ({ lists, overrides }) => {
      getMailingListsByCommittee.mockReturnValue(of(lists));
      const item = await reminderItem(overrides);

      item.command!({});

      expect(location.href).toBe('');
      expect(messageAdd).toHaveBeenCalledWith({
        severity: 'info',
        summary: 'No mailing list',
        detail: 'This group has no mailing list. Use Copy link or Send reminder instead.',
      });
    });

    it('shows an error toast when the lists fail to load', async () => {
      getMailingListsByCommittee.mockReturnValue(throwError(() => new Error('boom')));
      const item = await reminderItem();

      item.command!({});

      expect(location.href).toBe('');
      expect(messageAdd).toHaveBeenCalledWith(
        expect.objectContaining({ severity: 'error', detail: "Couldn't load this group's mailing lists. Please try again." })
      );
    });
  });

  it.each([
    { hasPMOAccess: true, writer: false, uid: 'active', expectedLabels: ['Copy link', 'Clone'] },
    { hasPMOAccess: true, writer: undefined, uid: 'active', expectedLabels: ['Copy link', 'Clone'] },
    { hasPMOAccess: false, writer: false, uid: 'active', expectedLabels: ['Copy link'] },
    { hasPMOAccess: true, writer: true, uid: 'ended', expectedLabels: ['Copy link', 'Present', 'Send summary', 'Clone'] },
  ])('omits reminders for $uid with project access $hasPMOAccess and vote writer $writer (#3769)', async ({ hasPMOAccess, writer, uid, expectedLabels }) => {
    fixture.componentRef.setInput('hasPMOAccess', hasPMOAccess);
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => ({ ...row, writer }))
    );
    await settle();

    moreButton(uid)!.click();
    await settle();

    // Asserting the absence of the reminder, not of Clone: Clone follows project access (#3781) and
    // is expected in every case here that has it, including the ended vote — a vote that has closed
    // can still be cloned into a new one.
    expect(table['rowActionMenuItems']().map((item) => item.label)).toEqual(expectedLabels);
  });

  it('exposes menu semantics and expands only the row whose menu is open', async () => {
    await settle();
    expect(moreButton('active')!.getAttribute('aria-haspopup')).toBe('menu');
    expect(moreButton('ended')!.getAttribute('aria-haspopup')).toBe('menu');
    expect(moreButton('active')!.getAttribute('aria-expanded')).toBe('false');
    expect(moreButton('ended')!.getAttribute('aria-expanded')).toBe('false');

    moreButton('ended')!.click();
    await settle();

    expect(moreButton('ended')!.getAttribute('aria-expanded')).toBe('true');
    expect(moreButton('active')!.getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['escape', 'outside click', 'trigger toggle', 'selection'])('clears expanded state after %s dismissal', async (dismissal) => {
    await settle();
    moreButton('active')!.click();
    await settle();
    expect(moreButton('active')!.getAttribute('aria-expanded')).toBe('true');

    const menu = document.body.querySelector('[role="menu"]') as HTMLElement;
    switch (dismissal) {
      case 'escape':
        menu.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
        break;
      case 'outside click':
        document.body.click();
        break;
      case 'trigger toggle':
        moreButton('active')!.click();
        break;
      case 'selection':
        (menu.querySelector('[role="menuitem"] a') as HTMLElement).click();
        break;
    }
    await settle();

    expect(moreButton('active')!.getAttribute('aria-expanded')).toBe('false');
    expect(moreButton('ended')!.getAttribute('aria-expanded')).toBe('false');
    expect(document.body.querySelector('[role="menu"]')).toBeNull();
  });

  it('rebuilds the menu for the clicked row', async () => {
    await settle();

    moreButton('active')!.click();
    moreButton('ended')!.click();
    await settle();
    table['rowActionMenuItems']()[0].command!({});

    expect(copyLink.mock.calls[0][0]).toMatch(/\/votes\/ended$/);
  });
});

describe('VotesTableComponent — participation progress', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  const ROWS = [
    vote('active', { num_response_received: 8, total_voting_request_invitations: 12 }),
    vote('ended', { status: PollStatus.ENDED, num_response_received: 8, total_voting_request_invitations: 12 }),
    vote('draft', { status: PollStatus.DISABLED, num_response_received: 0, total_voting_request_invitations: 0 }),
    vote('empty', { num_response_received: 0, total_voting_request_invitations: 0 }),
    vote('no-total', { num_response_received: 8 }),
    vote('no-responses', { total_voting_request_invitations: 12 }),
    vote('zero', { num_response_received: 0, total_voting_request_invitations: 12 }),
    vote('counting', { num_response_received: 0, total_voting_request_invitations: 0 }),
    vote('counted', { num_response_received: 0, total_voting_request_invitations: 4 }),
  ];
  // Rows still inside the just-opened carrier window (GH-4078).
  const AWAITING = new Set(['counting', 'counted']);
  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const text = (testId: string): string => el(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: (uid: string) => AWAITING.has(uid) } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    fixture.componentRef.setInput('votes', ROWS);
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  async function render(showParticipationProgress = true): Promise<void> {
    if (showParticipationProgress) fixture.componentRef.setInput('showParticipationProgress', true);
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('summarises an active vote with an accessible progress bar', async () => {
    await render();

    expect(text('votes-participation-label-active')).toBe('8 of 12 responded · 67%');
    const bar = el('votes-participation-bar-active')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('67');
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-label')).toBe('Participation: 8 of 12 responded, 67%');
  });

  it('uses visible participation summaries without prohibited names on generic spans', async () => {
    await render();

    const summaries = fixture.nativeElement.querySelectorAll('[data-testid^="votes-participation-"] span[aria-label]');
    expect(summaries.length).toBe(0);
  });

  it('keeps the participation summary for an ended vote without a progress bar', async () => {
    await render();

    expect(text('votes-participation-label-ended')).toBe('8 of 12 responded · 67%');
    expect(el('votes-participation-bar-ended')).toBeNull();
  });

  it('shows a draft as not open, without counts or a bar', async () => {
    await render();

    expect(text('votes-participation-draft')).toBe('Not open yet');
    expect(el('votes-participation-bar-draft')).toBeNull();
  });

  it('shows a zero-person electorate without a percent or a bar', async () => {
    await render();

    expect(text('votes-participation-empty')).toBe('No one invited');
    expect(text('votes-participation-empty')).not.toMatch(/%/);
    expect(el('votes-participation-bar-empty')).toBeNull();
  });

  it('shows a just-opened vote as counting invitations instead of "No one invited"', async () => {
    await render();

    expect(text('votes-participation-counting')).toBe('Counting invitations…');
    expect(text('votes-participation-counting')).not.toMatch(/No one invited/);
    expect(el('votes-participation-bar-counting')).toBeNull();
  });

  it('shows the real participation of a just-opened vote once its invitation count arrives', async () => {
    await render();

    expect(text('votes-participation-label-counted')).toBe('0 of 4 responded · 0%');
  });

  it('shows the response count alone when the invited total is missing', async () => {
    await render();

    expect(text('votes-participation-label-no-total')).toBe('8 responded');
    expect(text('votes-participation-secondary-no-total')).toBe('Total unavailable');
    expect(el('votes-participation-bar-no-total')).toBeNull();
  });

  it('shows missing responses as unavailable, without a bar', async () => {
    await render();

    expect(text('votes-participation-no-responses')).toBe('Unavailable');
    expect(el('votes-participation-bar-no-responses')).toBeNull();
  });

  it('shows a confirmed zero as 0% with a bar, distinct from unavailable', async () => {
    await render();

    expect(text('votes-participation-label-zero')).toBe('0 of 12 responded · 0%');
    expect(el('votes-participation-bar-zero')?.getAttribute('aria-valuenow')).toBe('0');
  });

  it('labels the personal column Your vote without showing response counts', async () => {
    await render(false);

    const headers = Array.from(fixture.nativeElement.querySelectorAll('th') as NodeListOf<HTMLElement>).map((header) => header.textContent?.trim());
    expect(headers).toContain('Your vote');
    expect(headers).not.toContain('Responses');
    expect(el('votes-responses-active')).toBeNull();
    expect(el('votes-participation-active')).toBeNull();
  });

  it.each([PollStatus.ACTIVE, PollStatus.ENDED])('shows personal voting status for %s votes independently of response totals', async (status) => {
    fixture.componentRef.setInput('votes', [
      vote('voted', { status, response_status: VoteResponseStatus.RESPONDED, num_response_received: 0 }),
      vote('not-voted', { status, response_status: VoteResponseStatus.AWAITING_RESPONSE, num_response_received: 1 }),
    ]);
    await render(false);

    const voted = el('votes-your-vote-voted')!;
    expect(voted.getAttribute('role')).toBe('img');
    expect(voted.getAttribute('aria-label')).toBe('Voted');
    expect(voted.getAttribute('tabindex')).toBe('0');
    const icon = voted.querySelector('i')!;
    expect(icon.classList.contains('fa-solid')).toBe(true);
    expect(icon.classList.contains('fa-circle-check')).toBe(true);
    expect(icon.classList.contains('text-emerald-600')).toBe(true);
    expect(icon.getAttribute('aria-hidden')).toBe('true');

    const notVoted = el('votes-your-vote-not-voted')!;
    expect(notVoted.getAttribute('role')).toBe('img');
    expect(notVoted.getAttribute('aria-label')).toBe('Not voted');
    expect(notVoted.textContent?.trim()).toBe('—');
    expect(notVoted.classList.contains('text-gray-500')).toBe(true);
    expect(notVoted.querySelector('i')).toBeNull();
  });

  it.each(['mouseenter', 'focus'])('shows the Voted tooltip on %s', async (event) => {
    fixture.componentRef.setInput('votes', [vote('voted', { response_status: VoteResponseStatus.RESPONDED })]);
    await render(false);

    el('votes-your-vote-voted')!.dispatchEvent(new Event(event));
    await fixture.whenStable();

    expect(document.querySelector('[role="tooltip"]')?.textContent?.trim()).toBe('Voted');
  });

  it('retains the Responses heading and participation summary in management views', async () => {
    await render();

    const headers = Array.from(fixture.nativeElement.querySelectorAll('th') as NodeListOf<HTMLElement>).map((header) => header.textContent?.trim());
    expect(headers).toContain('Responses');
    expect(headers).not.toContain('Your vote');
    expect(fixture.nativeElement.querySelector('[data-testid^="votes-your-vote-"]')).toBeNull();
    expect(text('votes-participation-label-active')).toBe('8 of 12 responded · 67%');
  });

  it('never words participation as quorum, approval, or an outcome', async () => {
    await render();

    const cells = Array.from(fixture.nativeElement.querySelectorAll('[data-testid^="votes-participation-"]') as NodeListOf<HTMLElement>);
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      expect(`${cell.textContent} ${cell.getAttribute('aria-label') ?? ''}`).not.toMatch(/quorum|approv|winn|passed/i);
    }
  });
});

describe('VotesTableComponent — Extend deadline', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  let extendVote: ReturnType<typeof vi.fn>;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let onClose: Subject<{ end_time: string; end_time_timezone: string } | undefined>;
  const ROWS = [
    vote('active', { writer: true }),
    vote('ended', { status: PollStatus.ENDED, writer: true }),
    vote('draft', { status: PollStatus.DISABLED, writer: true }),
  ];
  const moreButton = (uid: string): HTMLButtonElement | null => fixture.nativeElement.querySelector(`[data-testid="votes-more-${uid}"] button`);
  /** Opens the row's "..." menu and returns its 'Extend' item, if present. */
  async function extendItem(uid: string) {
    const button = moreButton(uid);
    if (!button) return undefined;
    button.click();
    await settle();
    return table['rowActionMenuItems']().find((item) => item.label === 'Extend');
  }

  beforeEach(async () => {
    extendVote = vi.fn().mockReturnValue(of(vote('active')));
    onClose = new Subject();
    dialogOpen = vi.fn().mockReturnValue({ onClose });
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { extendVote, isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    })
      // DialogService is a component-level provider (see the "deliberately not here" comment on
      // VotesTableComponent) — it must be overridden on the component itself, not the TestBed root.
      .overrideComponent(VotesTableComponent, {
        set: { providers: [ConfirmationService, { provide: DialogService, useValue: { open: dialogOpen } }] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    fixture.componentRef.setInput('votes', ROWS);
    fixture.componentRef.setInput('hasPMOAccess', true);
  });
  afterEach(() => fixture?.destroy());

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('shows the Extend item only for a manager on an active vote', async () => {
    await settle();
    expect(await extendItem('active')).toBeDefined();
    expect(await extendItem('ended')).toBeUndefined();
    expect(moreButton('draft')).toBeNull();
  });

  it('hides the Extend item for a non-manager viewer', async () => {
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => (row.uid === 'active' ? { ...row, writer: false } : row))
    );
    await settle();
    expect(await extendItem('active')).toBeUndefined();
  });

  // GH-3823 review (PRRT_kwDOPMiRQ86uO-ES @copilot-pull-request-reviewer): the item was previously
  // gated on project-level hasPMOAccess() rather than the vote's own writer flag — a committee-only
  // writer without project access couldn't extend their own vote's deadline, even though they could
  // already "Send reminder" on the same row (toggleRowActionMenu() already used vote.writer there).
  it('shows the Extend item for a writable vote even without project access', async () => {
    fixture.componentRef.setInput('hasPMOAccess', false);
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => (row.uid === 'active' ? { ...row, writer: true } : row))
    );
    await settle();
    expect(await extendItem('active')).toBeDefined();
  });

  it('hides the Extend item for a non-writable vote even with project access', async () => {
    fixture.componentRef.setInput('hasPMOAccess', true);
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => (row.uid === 'active' ? { ...row, writer: false } : row))
    );
    await settle();
    expect(await extendItem('active')).toBeUndefined();
  });

  it('opens the dialog seeded with the vote name/current deadline and extends on confirm', async () => {
    await settle();

    const item = await extendItem('active');
    item!.command!({});
    await settle();

    expect(dialogOpen).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        data: expect.objectContaining({ voteName: 'Board active', currentEndTime: '2026-10-12T12:00:00Z' }),
      })
    );

    const result = { end_time: '2026-11-01T23:59:00.000Z', end_time_timezone: 'UTC' };
    onClose.next(result);
    await settle();

    expect(extendVote).toHaveBeenCalledWith('active', result);
  });

  it('does nothing when the dialog is dismissed without a result', async () => {
    await settle();

    const item = await extendItem('active');
    item!.command!({});
    onClose.next(undefined);
    await settle();

    expect(extendVote).not.toHaveBeenCalled();
  });

  // GH-3823 review (PRRT_kwDOPMiRQ86uAB0b @greptile-apps, PRRT_kwDOPMiRQ86uAElJ @copilot-pull-request-reviewer):
  // the eviction effect only cleared a saved override on an exact end_time match, so a second extension
  // (e.g. by another manager) landing in a refresh before the first eviction never matched and the
  // table kept showing — and reseeding the dialog from — the stale, older deadline. Pins the fix:
  // eviction now compares timestamps (>=) so a later deadline evicts the override too.
  it('evicts a stale override once a refresh shows a later deadline, not just an exact match', async () => {
    extendVote.mockReturnValue(of(vote('active', { end_time: '2026-11-01T23:59:00.000Z', end_time_timezone: 'UTC' })));
    await settle();

    let item = await extendItem('active');
    item!.command!({});
    await settle();
    onClose.next({ end_time: '2026-11-01T23:59:00.000Z', end_time_timezone: 'UTC' });
    await settle();

    // A second, later extension lands in the row before this client's own refresh ever matches exactly.
    fixture.componentRef.setInput('votes', [vote('active', { end_time: '2026-12-01T23:59:00.000Z', end_time_timezone: 'UTC', writer: true })]);
    await settle();

    item = await extendItem('active');
    item!.command!({});
    await settle();

    expect(dialogOpen).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ data: expect.objectContaining({ currentEndTime: '2026-12-01T23:59:00.000Z' }) })
    );
  });
});

// #3662 / #4830: review and results live in the dialog; #4831 row progress follows the session-owned send.
describe('VotesTableComponent — Send summary (#3662)', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  let sendVoteSummary: ReturnType<typeof vi.fn>;
  let dialogOpen: ReturnType<typeof vi.fn>;
  let announce: ReturnType<typeof vi.fn>;
  let service: VoteSummarySendService;
  let pending: Subject<SendVoteSummaryResponse>;
  const PREVIEW: VoteSummaryPreviewResponse = {
    ready: [{ uid: 'synthetic-voter', user_email: 'avery@acme-motors.example' }],
    missing_email: [],
    unique_email_count: 1,
    shared_email_voter_count: 0,
  };
  const RESULT: SendVoteSummaryResponse = {
    recipient_count: 1,
    failed_count: 0,
    skipped_count: 0,
    uncertain_count: 0,
    recipients: [{ ...PREVIEW.ready[0]!, outcome: 'sent' }],
  };
  const ROWS = [
    vote('active', { writer: true }),
    vote('ended', { status: PollStatus.ENDED, writer: true }),
    vote('ended-reader', { status: PollStatus.ENDED, writer: false }),
    vote('ended-second', { status: PollStatus.ENDED, writer: true }),
  ];
  const moreButton = (uid: string): HTMLButtonElement => fixture.nativeElement.querySelector(`[data-testid="votes-more-${uid}"] button`);
  const indicator = (uid: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="votes-sending-summary-${uid}"]`);
  async function menuItemsFor(uid: string) {
    moreButton(uid).click();
    await settle();
    return table['rowActionMenuItems']();
  }
  async function sendSummaryItem(uid: string) {
    return (await menuItemsFor(uid)).find((item) => item.label === 'Send summary');
  }
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();
    await fixture.whenStable();
  }
  async function startSend(uid = 'ended'): Promise<void> {
    await settle();
    service.send(uid, PREVIEW);
    await settle();
  }

  beforeEach(async () => {
    pending = new Subject<SendVoteSummaryResponse>();
    sendVoteSummary = vi.fn().mockReturnValue(pending);
    dialogOpen = vi.fn();
    announce = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { sendVoteSummary, isAwaitingInvitationCount: () => false } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MessageService, useValue: { add: vi.fn() } },
        { provide: MailingListService, useValue: {} },
        { provide: LiveAnnouncer, useValue: { announce } },
      ],
    })
      .overrideComponent(VotesTableComponent, {
        set: { providers: [ConfirmationService, { provide: DialogService, useValue: { open: dialogOpen } }] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    service = TestBed.inject(VoteSummarySendService);
    fixture.componentRef.setInput('votes', ROWS);
    fixture.componentRef.setInput('hasPMOAccess', true);
  });
  afterEach(() => {
    pending.complete();
    fixture?.destroy();
  });

  it('shows Send summary only for a writer on an ended vote', async () => {
    await settle();
    expect(await sendSummaryItem('ended')).toBeDefined();
    expect(await sendSummaryItem('active')).toBeUndefined();
    expect(await sendSummaryItem('ended-reader')).toBeUndefined();
  });

  it('opens the summary dialog without confirming or sending from the table (#4830)', async () => {
    const confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm');
    await settle();
    const item = await sendSummaryItem('ended');
    expect(item!.tooltipOptions?.tooltipLabel).toBe('Review recipients and send the results summary');
    expect(item!.disabled).toBeUndefined();
    item!.command!({});
    expect(dialogOpen).toHaveBeenCalledWith(
      VoteSummaryDialogComponent,
      expect.objectContaining({ header: 'Send summary', modal: true, closable: true, data: { vote: expect.objectContaining({ uid: 'ended' }) } })
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(sendVoteSummary).not.toHaveBeenCalled();
  });

  it('shows progress only on the sending row, with the spinner hidden from assistive technology (#4831)', async () => {
    await startSend();
    const status = indicator('ended');
    expect(status?.textContent).toContain('Sending summary…');
    expect(status?.querySelector('lfx-ui-spinner')?.parentElement?.getAttribute('aria-hidden')).toBe('true');
    expect(fixture.nativeElement.querySelector('[data-testid="votes-row-ended"]')?.contains(status)).toBe(true);
    expect(indicator('ended-second')).toBeNull();
    expect(indicator('active')).toBeNull();
  });

  it('reopens a pending send for inspection without sending again, leaving other actions and votes available', async () => {
    await startSend();
    const items = await menuItemsFor('ended');
    const sendingItem = items.find((item) => item.label === 'Sending summary…');
    expect(sendingItem).toMatchObject({ icon: expect.stringContaining('animate-spin') });
    expect(sendingItem?.disabled).toBeFalsy();
    for (const label of ['Copy link', 'Present', 'Clone']) {
      expect(items.find((item) => item.label === label)?.disabled).toBeFalsy();
    }
    sendingItem!.command!({});
    expect(dialogOpen).toHaveBeenCalledWith(VoteSummaryDialogComponent, expect.objectContaining({ data: { vote: expect.objectContaining({ uid: 'ended' }) } }));
    expect(service.send('ended', PREVIEW)).toBe(false);
    expect(sendVoteSummary).toHaveBeenCalledTimes(1);
    expect(await sendSummaryItem('ended-second')).toBeDefined();
  });

  it.each(['success', 'error'])('clears row progress and updates an already-open menu after %s without dismissing the retained result', async (outcome) => {
    await startSend();
    await menuItemsFor('ended');
    const panel = TestBed.inject(DOCUMENT).querySelector('[role="menu"]');
    expect(panel?.querySelector('[role="menuitem"][aria-label="Sending summary…"]')).toBeTruthy();
    if (outcome === 'success') pending.next(RESULT);
    else pending.error(new HttpErrorResponse({ status: 0 }));
    await settle();
    expect(indicator('ended')).toBeNull();
    expect(panel?.isConnected).toBe(true);
    expect(panel?.querySelector('[role="menuitem"][aria-label="Send summary"]')).toBeTruthy();
    expect(service.getAttempt('ended')?.status).toBe(outcome);
    expect(service.send('ended', PREVIEW)).toBe(false);
  });

  it("does not rewrite another pending vote's menu or remove its progress when a different send settles", async () => {
    await startSend();
    const secondPending = new Subject<SendVoteSummaryResponse>();
    sendVoteSummary.mockReturnValue(secondPending);
    await startSend('ended-second');
    const otherItems = await menuItemsFor('ended-second');
    pending.next(RESULT);
    await settle();
    expect(indicator('ended')).toBeNull();
    expect(indicator('ended-second')).toBeTruthy();
    expect(table['rowActionMenuItems']()).toBe(otherItems);
    expect(otherItems.find((item) => item.label === 'Sending summary…')).toBeDefined();
    secondPending.next(RESULT);
    await settle();
    expect(table['rowActionMenuItems']().find((item) => item.label === 'Send summary')).toBeDefined();
  });

  it('preserves an unrelated row and keyboard focus when a send settles', async () => {
    await startSend();
    const other = fixture.nativeElement.querySelector('[data-testid="votes-name-ended-second"]') as HTMLButtonElement;
    other.focus();
    pending.next(RESULT);
    await settle();
    expect(other.isConnected).toBe(true);
    expect(TestBed.inject(DOCUMENT).activeElement).toBe(other);
  });

  it('restores row progress from the session when the table is recreated after navigation', async () => {
    await startSend();
    fixture.destroy();
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    fixture.componentRef.setInput('votes', ROWS);
    await settle();
    expect(indicator('ended')).toBeTruthy();
    expect(sendVoteSummary).toHaveBeenCalledTimes(1);
    pending.next(RESULT);
    await settle();
    expect(indicator('ended')).toBeNull();
  });

  it('retains both concurrent completions in the real live region without claiming delivery', async () => {
    const realAnnouncer = TestBed.runInInjectionContext(() => new LiveAnnouncer());
    announce.mockImplementation((message, politeness) => realAnnouncer.announce(message, politeness));
    const secondPending = new Subject<SendVoteSummaryResponse>();
    sendVoteSummary.mockImplementation((uid: string) => (uid === 'ended' ? pending : secondPending));
    try {
      await startSend();
      await startSend('ended-second');
      secondPending.next(RESULT);
      pending.error(new HttpErrorResponse({ status: 0 }));
      await settle();
      const liveText = TestBed.inject(DOCUMENT).querySelector('.cdk-live-announcer-element')?.textContent;
      expect(liveText).toContain('The summary send for "Board ended-second" has finished.');
      expect(liveText).toContain('The summary send for "Board ended" has finished.');
      expect(liveText).not.toContain('sent to');
    } finally {
      realAnnouncer.ngOnDestroy();
    }
  });

  it('announces the start and a neutral finish pointing to retained results rather than a toast', async () => {
    await startSend();
    expect(announce).toHaveBeenLastCalledWith('Sending the summary for "Board ended"…', 'polite');
    pending.error(new HttpErrorResponse({ status: 0 }));
    await settle();
    expect(announce).toHaveBeenLastCalledWith('The summary send for "Board ended" has finished. Open Send summary to review the result.', 'polite');
  });

  it('clears progress on sign-out without announcing another user’s retained attempt', async () => {
    await startSend();
    announce.mockClear();
    TestBed.inject(UserService).user.set(null);
    await settle();
    expect(indicator('ended')).toBeNull();
    expect(announce).not.toHaveBeenCalled();
  });
});

/**
 * #4148: below the sm breakpoint the table rows render as cards. jsdom has no matchMedia, so the
 * BreakpointObserver is mocked; the same rows keep their `votes-row-*` hooks, so the card and the
 * table row are the same data and the same actions in a different layout.
 */
describe('VotesTableComponent — mobile cards (#4148)', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  const MOBILE_VOTES = [
    vote('cast'),
    vote('done', { response_status: VoteResponseStatus.RESPONDED }),
    vote('closed', { status: PollStatus.ENDED, end_time: '2026-09-01T12:00:00Z' }),
  ];

  async function render(matches: boolean, platform: 'browser' | 'server' = 'browser', votes: Vote[] = MOBILE_VOTES): Promise<void> {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: PLATFORM_ID, useValue: platform },
        { provide: BreakpointObserver, useValue: { observe: () => of({ matches, breakpoints: {} }), isMatched: () => matches } },
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    fixture.componentRef.setInput('votes', votes);
    fixture.componentRef.setInput('quickFilterNowMs', NOW);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  afterEach(() => fixture?.destroy());

  const q = (selector: string): HTMLElement | null => fixture.nativeElement.querySelector(selector);

  it('switches between the table header and cards at the breakpoint', async () => {
    await render(true);
    expect(q('[data-testid="votes-card-cast"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('thead th').length).toBe(0);

    await render(false);
    expect(q('[data-testid="votes-card-cast"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('thead th').length).toBeGreaterThan(0);
  });

  it('renders every row as a card with name, group, status, deadline and one primary action', async () => {
    await render(true);
    for (const row of MOBILE_VOTES) {
      const card = q(`[data-testid="votes-card-${row.uid}"]`) as HTMLElement;
      expect(card).toBeTruthy();
      expect(card.textContent).toContain(row.name);
      expect(card.textContent).toContain('Alpha Group');
      expect(card.textContent).toContain('Due');
    }
    expect(q('[data-testid="votes-card-cast"] [data-testid="votes-cast-cast"]')?.textContent).toContain('Vote');
    expect(q('[data-testid="votes-card-done"] [data-testid="votes-cast-done"]')?.textContent).toContain('Review');
    expect(q('[data-testid="votes-card-closed"] [data-testid="votes-results-closed"]')?.textContent).toContain('Results');
  });

  it('keeps the row hooks, action test ids and 44px touch targets identical to the table', async () => {
    await render(true);
    const mobileIds = Array.from(fixture.nativeElement.querySelectorAll('[data-testid]') as NodeListOf<HTMLElement>)
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => /^votes-(row|cast|results|more|name)-/.test(id!));
    expect(q('[data-testid="votes-cast-cast"] button, button[data-testid="votes-cast-cast"]')?.className).toContain('min-h-[44px]');
    expect(q('[data-testid="votes-more-cast"] button, button[data-testid="votes-more-cast"]')?.className).toContain('min-w-[44px]');

    await render(false);
    const desktopIds = Array.from(fixture.nativeElement.querySelectorAll('[data-testid]') as NodeListOf<HTMLElement>)
      .map((el) => el.getAttribute('data-testid'))
      .filter((id) => /^votes-(row|cast|results|more|name)-/.test(id!));
    expect(mobileIds.sort()).toEqual(desktopIds.sort());
  });

  it('hides the "Showing x to y" page report on phones to avoid overflow', async () => {
    await render(true);
    expect(fixture.nativeElement.textContent).not.toContain('Showing');
  });

  // The server renders the desktop table and the client's FIRST render must equal it, or Angular throws NG0500
  // during hydration. The viewport is therefore not read until afterNextRender, and never on the server platform.
  it('renders the desktop table on the server even when the viewport matches the phone query', async () => {
    await render(true, 'server');

    expect(q('[data-testid="votes-card-cast"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('thead th').length).toBeGreaterThan(0);
  });

  it('starts as the desktop table on the client (matching the server HTML), then swaps to cards after the first render', async () => {
    await render(true, 'browser');
    const firstRenderIsMobile = TestBed.createComponent(VotesTableComponent).componentInstance['isMobile']();

    expect(firstRenderIsMobile).toBe(false);
    expect(q('[data-testid="votes-card-cast"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('thead th').length).toBe(0);
  });

  it('gives the ended-early info button a 44px phone target on the card', async () => {
    await render(true, 'browser', [vote('closed', { status: PollStatus.ENDED, end_time: '2026-09-01T12:00:00Z', early_end_time: '2026-08-30T12:00:00Z' })]);

    const info = q('[data-testid="votes-ended-early-info-closed"]');
    expect(info).toBeTruthy();
    expect(info!.className).toContain('max-sm:min-w-[44px]');
    expect(info!.className).toContain('max-sm:min-h-[44px]');
  });

  it('shows the sending-summary indicator on the card, below the name and status row (#4831)', async () => {
    await render(true, 'browser', [vote('closed', { status: PollStatus.ENDED, writer: true })]);
    // Drive the card from the same session-owned state as the dialog.
    Object.assign(TestBed.inject(VoteService), { sendVoteSummary: () => NEVER });
    TestBed.inject(VoteSummarySendService).send('closed', { ready: [], missing_email: [], unique_email_count: 0, shared_email_voter_count: 0 });
    fixture.detectChanges();
    await fixture.whenStable();

    const card = q('[data-testid="votes-card-closed"]');
    const status = q('[data-testid="votes-card-closed"] [data-testid="votes-sending-summary-closed"]');
    expect(status?.textContent).toContain('Sending summary…');
    expect(status?.previousElementSibling?.contains(q('[data-testid="votes-name-closed"]'))).toBe(true);
    expect(card?.contains(status)).toBe(true);
  });
});

describe('VotesTableComponent — Close vote (#4740)', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  let table: VotesTableComponent;
  let endVote: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;
  let confirm: ReturnType<typeof vi.fn>;
  const ROWS = [
    vote('active', { writer: true }),
    vote('other', { writer: false }),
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
  const closeItem = async (uid: string) => {
    await menuLabels(uid);
    return table['rowActionMenuItems']().find((item) => item.label === 'Close vote');
  };
  const rowStatus = (uid: string) => table['displayedVotes']().find((row) => row.uid === uid)?.status;
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 350));
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    endVote = vi.fn().mockReturnValue(of(vote('active', { status: PollStatus.ENDED, early_end_time: '2026-10-12T10:00:00Z' })));
    add = vi.fn();
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { endVote, isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: { add } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(VotesTableComponent);
    table = fixture.componentInstance;
    fixture.componentRef.setInput('votes', ROWS);
    fixture.componentRef.setInput('hasPMOAccess', true);
    fixture.detectChanges();
    confirm = vi.spyOn(fixture.debugElement.injector.get(ConfirmationService), 'confirm') as unknown as ReturnType<typeof vi.fn>;
    await settle();
  });
  afterEach(() => fixture?.destroy());

  it('offers Close only on a writer row whose vote is active', async () => {
    expect(await menuLabels('active')).toContain('Close vote');
    expect(await menuLabels('other')).not.toContain('Close vote');
    expect(await menuLabels('ended')).not.toContain('Close vote');
    expect(await menuLabels('draft')).not.toContain('Close vote');
  });

  it('asks with the shared Close copy and sends nothing until it is accepted', async () => {
    (await closeItem('active'))!.command!({});

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining(VOTE_CLOSE_CONFIRMATION));
    expect(endVote).not.toHaveBeenCalled();
  });

  it('closes once on accept, flips the row to ended, tells the host and toasts', async () => {
    const closed = vi.fn();
    table.voteClosed.subscribe(closed);
    (await closeItem('active'))!.command!({});
    const accept = (confirm.mock.calls[0][0] as Confirmation).accept!;
    accept();
    await settle();

    expect(endVote).toHaveBeenCalledTimes(1);
    expect(endVote).toHaveBeenCalledWith('active');
    expect(rowStatus('active')).toBe(PollStatus.ENDED);
    expect(closed).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Vote closed' }));
  });

  it('toasts the upstream message on failure and leaves the row as it was', async () => {
    endVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: 'Vote has not started' } })));
    const closed = vi.fn();
    table.voteClosed.subscribe(closed);
    (await closeItem('active'))!.command!({});
    (confirm.mock.calls[0][0] as Confirmation).accept!();
    await settle();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'error', detail: 'Vote has not started' }));
    expect(rowStatus('active')).toBe(PollStatus.ACTIVE);
    expect(closed).not.toHaveBeenCalled();
  });

  it('ignores a second accept while the first close is in flight, and one for a vote that is already closed', async () => {
    const pending = new Subject<Vote>();
    endVote.mockReturnValue(pending);
    (await closeItem('active'))!.command!({});
    const accept = (confirm.mock.calls[0][0] as Confirmation).accept!;
    accept();
    accept();
    expect(endVote).toHaveBeenCalledTimes(1);

    pending.next(vote('active', { status: PollStatus.ENDED }));
    pending.complete();
    await settle();
    accept();
    expect(endVote).toHaveBeenCalledTimes(1);
  });

  it('ignores an accept for a row that has left the list', async () => {
    (await closeItem('active'))!.command!({});
    fixture.componentRef.setInput(
      'votes',
      ROWS.filter((row) => row.uid !== 'active')
    );
    fixture.detectChanges();
    (confirm.mock.calls[0][0] as Confirmation).accept!();

    expect(endVote).not.toHaveBeenCalled();
    expect(add).not.toHaveBeenCalled();
  });
});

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

  it('offers Cancel vote beside Close vote on an active row the viewer can manage, even without project write access', async () => {
    expect(await menuLabels('active')).toEqual(expect.arrayContaining(['Close vote', 'Cancel vote']));

    fixture.componentRef.setInput('hasPMOAccess', false);
    await settle();
    expect(await menuLabels('active')).toContain('Cancel vote');
  });

  it('hides Cancel vote from non-managers, ended and draft votes, and hosts that do not opt in', async () => {
    expect(await menuLabels('other')).not.toContain('Cancel vote');
    expect(await menuLabels('unknown')).not.toContain('Cancel vote');
    expect(await menuLabels('ended')).not.toContain('Cancel vote');
    expect(await menuLabels('draft')).toEqual([]);
    expect(fixture.nativeElement.querySelector('[data-testid="votes-delete-draft"]')).not.toBeNull();

    fixture.componentRef.setInput('canCancelVotes', false);
    await settle();
    expect(await menuLabels('active')).not.toContain('Cancel vote');
    expect(await menuLabels('active')).toContain('Close vote');
  });

  it('asks first, naming the vote and the permanent deletion, and sends nothing when the manager keeps the vote', async () => {
    (await cancelItem('active'))!.command!({});

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ header: 'Cancel vote', acceptLabel: 'Cancel vote', rejectLabel: 'Keep vote' }));
    const message = (confirm.mock.calls[0][0] as Confirmation).message!;
    expect(message).toContain('"Board active"');
    expect(message).toContain('permanently deleted');
    expect(message).toContain("can't be undone");
    (confirm.mock.calls[0][0] as Confirmation).reject?.();
    expect(deleteVote).not.toHaveBeenCalled();
  });

  it('escapes the vote name, since the dialog renders its message as HTML', async () => {
    fixture.componentRef.setInput('votes', [vote('active', { writer: true, name: 'Approve <Q3> & "draft"' })]);
    await settle();
    (await cancelItem('active'))!.command!({});

    const message = (confirm.mock.calls[0][0] as Confirmation).message!;
    expect(message).toContain('"Approve &lt;Q3&gt; &amp; &quot;draft&quot;"');
    expect(message).not.toContain('<Q3>');
  });

  it('deletes once on accept, toasts and refreshes the list', async () => {
    (await acceptCancel())();
    await settle();

    expect(deleteVote).toHaveBeenCalledTimes(1);
    expect(deleteVote).toHaveBeenCalledWith('active');
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'success', detail: 'Vote cancelled' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it('ignores a second accept while the first cancel is in flight', async () => {
    const pending = new Subject<void>();
    deleteVote.mockReturnValue(pending);
    const accept = await acceptCancel();
    accept();
    accept();
    expect(deleteVote).toHaveBeenCalledTimes(1);
    expect((await cancelItem('active'))!.disabled).toBe(true);
    fixture.componentRef.setInput(
      'votes',
      ROWS.map((row) => (row.uid === 'active' ? { ...row, status: PollStatus.ENDED } : row))
    );
    fixture.detectChanges();
    accept();
    expect(deleteVote).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
    expect(refreshed).not.toHaveBeenCalled();

    pending.next();
    pending.complete();
    await settle();
    expect(refreshed).toHaveBeenCalledTimes(1);
  });

  it('explains a vote that ended first and refreshes the list without reporting success', async () => {
    const evict = vi.spyOn(voteService, 'evictRecentlyCreatedVote');
    deleteVote.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { error: VOTE_DELETE_ENDED_MESSAGE, code: VOTE_DELETE_ENDED } })));
    (await acceptCancel())();
    await settle();

    expect(add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', summary: 'Vote already ended', detail: VOTE_DELETE_ENDED_MESSAGE }));
    expect(add).not.toHaveBeenCalledWith(expect.objectContaining({ severity: 'success' }));
    expect(refreshed).toHaveBeenCalledTimes(1);
    expect(evict).not.toHaveBeenCalled();
  });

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

describe('VotesTableComponent — group links', () => {
  let fixture: ComponentFixture<VotesTableComponent>;

  beforeEach(async () => {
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
  });
  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  async function render(votes: Vote[], inputs: Record<string, unknown> = {}): Promise<void> {
    fixture = TestBed.createComponent(VotesTableComponent);
    fixture.componentRef.setInput('votes', votes);
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);

  it('links the group name to the group details page without a bordered chip', async () => {
    await render([vote('v1', { committee_uid: 'committee-1', project_slug: 'proj', is_foundation: false })]);

    const link = el('votes-group-link-v1') as HTMLAnchorElement;
    expect(link.textContent?.trim()).toBe('Alpha Group');
    expect(link.getAttribute('href')).toContain('/committee-1');
    expect(link.getAttribute('href')).toContain('project=proj');
    expect(fixture.nativeElement.querySelector('.border-gray-300.rounded')).toBeNull();
  });

  it('shows plain text, not a link, when the vote has no group uid', async () => {
    await render([vote('v1')]);

    expect(el('votes-group-link-v1')).toBeNull();
    expect(el('votes-group-text-v1')?.textContent?.trim()).toBe('Alpha Group');
  });

  it('shows a dash when the vote has no group at all', async () => {
    await render([vote('v1', { committee_name: undefined })]);

    expect(el('votes-group-text-v1')?.textContent?.trim()).toBe('-');
  });

  it('does not link back to the group whose page the table is on', async () => {
    await render([vote('v1', { committee_uid: 'committee-1' })], { editQueryParamsFallback: { committee_uid: 'committee-1' } });

    expect(el('votes-group-link-v1')).toBeNull();
    expect(el('votes-group-text-v1')?.textContent?.trim()).toBe('Alpha Group');
  });

  it('sends Me lens navigation state so the group page returns to Votes and restores Me', async () => {
    await render([vote('v1', { committee_uid: 'committee-1' })], { isMeLens: true });

    expect(fixture.componentInstance['groupLinkState']()).toEqual({ backLabel: 'Votes', backPath: '/votes', fromMeLens: true });
  });

  it('still returns to Votes, without switching lens, outside the Me lens', async () => {
    await render([vote('v1', { committee_uid: 'committee-1' })]);

    expect(fixture.componentInstance['groupLinkState']()).toEqual({ backLabel: 'Votes', backPath: '/votes', fromMeLens: false });
  });
});

@Component({
  selector: 'lfx-votes-table-sort-state',
  template: '',
})
class SortStateVotesTableComponent extends VotesTableComponent {}

describe('VotesTableComponent — Sort menu (#6568)', () => {
  let announce: ReturnType<typeof vi.fn>;
  const SORT_VOTES = [
    vote('draft', { status: PollStatus.DISABLED, end_time: '2026-10-10T12:00:00Z', creation_time: '2026-10-05T00:00:00Z' }),
    vote('ended', { status: PollStatus.ENDED, end_time: '2026-10-01T12:00:00Z', creation_time: '2026-09-01T00:00:00Z' }),
    vote('late', { end_time: '2026-10-20T12:00:00Z', creation_time: '2026-09-10T00:00:00Z' }),
    vote('undated', { end_time: '', creation_time: '2026-10-08T00:00:00Z' }),
    vote('soon', { end_time: '2026-10-11T12:00:00Z', creation_time: '2026-09-20T00:00:00Z' }),
  ];

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    announce = vi.fn().mockResolvedValue(undefined);
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent, SortStateVotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ConfirmationService,
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false } },
        { provide: MessageService, useValue: {} },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }) } },
        { provide: MailingListService, useValue: {} },
        { provide: LiveAnnouncer, useValue: { announce } },
      ],
    }).compileComponents();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  describe('state', () => {
    let fixture: ComponentFixture<SortStateVotesTableComponent>;
    let table: SortStateVotesTableComponent;
    let emitted: VoteFilterState[];

    async function settle(): Promise<void> {
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
      await fixture.whenStable();
    }
    async function create(statusTab?: string): Promise<void> {
      fixture = TestBed.createComponent(SortStateVotesTableComponent);
      table = fixture.componentInstance;
      emitted = [];
      table.filtersChange.subscribe((state) => emitted.push(state));
      fixture.componentRef.setInput('votes', SORT_VOTES);
      if (statusTab) fixture.componentRef.setInput('statusTab', statusTab);
      await settle();
    }
    const order = (): string[] => table['displayedVotes']().map((row) => row.uid);

    afterEach(() => fixture?.destroy());

    it.each([
      ['all', 'Closing soonest'],
      [PollStatus.ACTIVE, 'Closing soonest'],
      [PollStatus.ENDED, 'Closing latest'],
      [PollStatus.DISABLED, 'Newest created'],
    ])('opens the %s tab on its default sort, %s, and emits it', async (statusTab, label) => {
      await create(statusTab);

      expect(table['sortLabel']()).toBe(label);
      expect(emitted.at(-1)?.sort).toBe(table['sort']());
    });

    it('emits the selected sort through filtersChange', async () => {
      await create();
      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      await settle();

      expect(emitted.at(-1)).toEqual({ search: '', status: null, group: null, pollType: null, sort: VoteSort.CREATED_OLDEST });
      expect(announce).toHaveBeenCalledWith('Votes sorted by Oldest created', 'polite');
    });

    it('resets to the new tab default on a tab click or a host model write, in one emission with the new status', async () => {
      await create(PollStatus.ACTIVE);
      table['onSortSelect'](VoteSort.CREATED_NEWEST);
      await settle();
      emitted.length = 0;

      table['onStatusTabChange'](PollStatus.ENDED);
      await settle();
      expect(table['sortLabel']()).toBe('Closing latest');
      expect(emitted).toEqual([expect.objectContaining({ status: PollStatus.ENDED, sort: VoteSort.CLOSING_LATEST })]);

      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      await settle();
      // A host write: setInput skips a value equal to its previous write (Active above), so write a different tab.
      fixture.componentRef.setInput('statusTab', PollStatus.DISABLED);
      await settle();
      expect(table['sort']()).toBe(VoteSort.CREATED_NEWEST);
    });

    it('restores the All default on Reset filters, even when All is already selected', async () => {
      await create('all');
      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      await settle();

      table['resetFilters']();
      await settle();

      expect(table['sort']()).toBe(VoteSort.CLOSING_SOONEST);
      expect(emitted.at(-1)?.sort).toBe(VoteSort.CLOSING_SOONEST);
    });

    it.each([
      [VoteSort.CLOSING_SOONEST, ['soon', 'late', 'ended', 'undated', 'draft']],
      [VoteSort.CLOSING_LATEST, ['late', 'soon', 'ended', 'undated', 'draft']],
      [VoteSort.CREATED_NEWEST, ['undated', 'draft', 'soon', 'late', 'ended']],
      [VoteSort.CREATED_OLDEST, ['ended', 'late', 'soon', 'draft', 'undated']],
    ])('orders client-side rows by %s, with drafts and undated votes last under closing sorts', async (sort, expected) => {
      await create('all');
      table['onSortSelect'](sort);
      await settle();

      expect(order()).toEqual(expected);
      // The input array itself is never reordered.
      expect(SORT_VOTES.map((row) => row.uid)).toEqual(['draft', 'ended', 'late', 'undated', 'soon']);
    });

    it('keeps the server order of lazy rows', async () => {
      await create('all');
      fixture.componentRef.setInput('lazy', true);
      table['onSortSelect'](VoteSort.CREATED_OLDEST);
      await settle();

      expect(order()).toEqual(SORT_VOTES.map((row) => row.uid));
    });

    it('re-sorts a lazy page when a confirmed extension or close moves a row before the index catches up', async () => {
      const page = [SORT_VOTES[4], SORT_VOTES[2], SORT_VOTES[1]]; // soon, late, ended: the server's Closing soonest page
      await create('all');
      fixture.componentRef.setInput('lazy', true);
      fixture.componentRef.setInput('votes', page);
      await settle();
      expect(order()).toEqual(['soon', 'late', 'ended']);

      table['extendedDeadlines'].set(new Map([['soon', { end_time: '2026-10-25T12:00:00Z', end_time_timezone: 'UTC' }]]));
      await settle();
      expect(order()).toEqual(['late', 'soon', 'ended']);

      table['closedVotes'].set(new Map([['late', { status: PollStatus.ENDED }]]));
      await settle();
      expect(order()).toEqual(['soon', 'late', 'ended']);
      // The page itself is never reordered.
      expect(page.map((row) => row.uid)).toEqual(['soon', 'late', 'ended']);
    });
  });

  describe('render', () => {
    let fixture: ComponentFixture<VotesTableComponent>;

    async function settle(): Promise<void> {
      await vi.advanceTimersByTimeAsync(300);
      fixture.detectChanges();
      await fixture.whenStable();
      // Noop animation callbacks (including the menu's onShow/onHide) arrive on the real clock.
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();
      await fixture.whenStable();
    }
    const trigger = (): HTMLButtonElement => fixture.nativeElement.querySelector('[data-testid="votes-sort-button"]');
    const option = (value: VoteSort): HTMLButtonElement | null => document.body.querySelector(`[data-testid="votes-sort-option-${value}"]`);

    beforeEach(async () => {
      fixture = TestBed.createComponent(VotesTableComponent);
      fixture.componentRef.setInput('votes', SORT_VOTES);
      await settle();
    });
    afterEach(() => fixture?.destroy());

    it('renders a labelled menu trigger after the Voting Type filter', () => {
      const button = trigger();
      const typeFilter = fixture.nativeElement.querySelector('[data-testid="votes-type-filter"]') as HTMLElement;

      expect(button.textContent?.replace(/\s+/g, ' ').trim()).toBe('Sort: Closing soonest');
      expect(button.getAttribute('aria-haspopup')).toBe('menu');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.getAttribute('aria-label')).toBe('Sort: Closing soonest, sort votes');
      expect(typeFilter.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('marks the selected option for sight and screen readers, and applies a choice', async () => {
      trigger().click();
      await settle();

      expect(trigger().getAttribute('aria-expanded')).toBe('true');
      const selected = option(VoteSort.CLOSING_SOONEST)!;
      expect(selected.closest('li')?.getAttribute('aria-label')).toBe('Closing soonest, selected');
      expect(selected.querySelector('.fa-check')).not.toBeNull();
      expect(option(VoteSort.CREATED_NEWEST)!.closest('li')?.getAttribute('aria-label')).toBe('Newest created');
      expect(option(VoteSort.CREATED_NEWEST)!.querySelector('.fa-check')).toBeNull();

      option(VoteSort.CREATED_NEWEST)!.click();
      await settle();

      expect(trigger().getAttribute('aria-label')).toBe('Sort: Newest created, sort votes');
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(announce).toHaveBeenCalledWith('Votes sorted by Newest created', 'polite');
    });

    it('keeps the Due header plain text, not a second sort control', () => {
      const due = Array.from(fixture.nativeElement.querySelectorAll('th') as NodeListOf<HTMLElement>).find((th) => th.textContent?.trim() === 'Due')!;

      expect(due).toBeTruthy();
      expect(due.querySelector('button')).toBeNull();
      expect(due.hasAttribute('aria-sort')).toBe(false);
    });
  });
});
