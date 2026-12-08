// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MyVotesQuickFilter, PollStatus, Vote, VoteResponseStatus, VoteStatusCounts } from '@lfx-one/shared';
import { VOTE_DELETE_ENDED, VOTE_DELETE_ENDED_MESSAGE } from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
