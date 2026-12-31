// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MyVotesQuickFilter, PollStatus, VoteResponseStatus } from '@lfx-one/shared';
import { VOTE_LIST_ROWS_PER_PAGE_OPTIONS } from '@lfx-one/shared/constants';
import { PollType, VoteSort } from '@lfx-one/shared/enums';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VotesTableComponent } from './votes-table.component';
import { NOW, vote, VOTES, VOTES_CLOSING_SOONEST, ACTIVE_VOTES_CLOSING_SOONEST, GROUPS } from './votes-table.spec-helper';
import { DOCUMENT } from '@angular/common';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { SendVoteSummaryResponse, VoteSummaryPreviewResponse } from '@lfx-one/shared/interfaces';
import { VoteSummarySendService } from '@services/vote-summary-send.service';
import { VoteSummaryDialogComponent } from '../vote-summary-dialog/vote-summary-dialog.component';

@Component({ selector: 'lfx-votes-table-response-state', template: '', providers: [ConfirmationService, DialogService] })
class ResponseStateVotesTableComponent extends VotesTableComponent {}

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
      imports: [VotesTableComponent, ResponseStateVotesTableComponent, SummaryHostComponent],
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
  async function render(stateOnly = false): Promise<void> {
    const rendered = TestBed.createComponent(stateOnly ? ResponseStateVotesTableComponent : VotesTableComponent);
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

  it('offers the shared page sizes, which also cap an outcomes request, once there is more than one short page (#7344)', async () => {
    await render(true);
    fixture.componentRef.setInput('lazy', true);
    fixture.componentRef.setInput('totalRecords', 20);
    expect(table['rppOptions']()).toEqual(VOTE_LIST_ROWS_PER_PAGE_OPTIONS);
    fixture.componentRef.setInput('totalRecords', 10);
    expect(table['rppOptions']()).toBeUndefined();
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

  describe('Voted / Not Voted response tabs (#6940)', () => {
    const RESPONSE_VOTES = [
      vote('voted-active', { response_status: VoteResponseStatus.RESPONDED }),
      vote('voted-ended', { status: PollStatus.ENDED, response_status: VoteResponseStatus.RESPONDED }),
      vote('voted-other', { committee_name: 'Other Group', response_status: VoteResponseStatus.RESPONDED }),
      vote('voted-budget', { name: 'Budget', response_status: VoteResponseStatus.RESPONDED, poll_type: PollType.INSTANT_RUNOFF_VOTE }),
      vote('pending-active'),
      vote('pending-ended', { status: PollStatus.ENDED }),
      vote('unknown-active', { response_status: undefined }),
      vote('unknown-ended', { status: PollStatus.ENDED, response_status: undefined }),
    ];

    async function renderResponses(votes = RESPONSE_VOTES, stateOnly = false): Promise<void> {
      await render(stateOnly);
      fixture.componentRef.setInput('showResponseTabs', true);
      fixture.componentRef.setInput('votes', votes);
      await settle(true);
    }
    const statuses = (): string[] => table['displayedVotes']().map((row) => `${row.uid}:${row.status}`);

    it('shows voted and not-voted rows across active and ended votes, each keeping its status, and never unknown rows', async () => {
      await renderResponses();
      await tab('voted');
      expect(statuses()).toEqual(['voted-active:active', 'voted-budget:active', 'voted-other:active', 'voted-ended:ended']);
      await tab('not_voted');
      expect(statuses()).toEqual(['pending-active:active', 'pending-ended:ended']);
      await tab('all');
      expect(rows()).toEqual(expect.arrayContaining(['unknown-active', 'unknown-ended']));
    });

    it('combines response tabs with search, Group, Voting Type and sort', async () => {
      await renderResponses();
      await tab('voted');
      // Closing latest puts active and ended votes in one bucket; equal deadlines then fall back to uid order.
      table['onSortSelect'](VoteSort.CLOSING_LATEST);
      await settle();
      expect(rows()).toEqual(['voted-active', 'voted-budget', 'voted-ended', 'voted-other']);
      table.searchForm.patchValue({ search: 'board', group: 'Alpha Group' });
      await settle(true);
      expect(rows()).toEqual(['voted-active', 'voted-ended']);
      table.searchForm.patchValue({ search: '', group: null, pollType: PollType.INSTANT_RUNOFF_VOTE });
      await settle(true);
      expect(rows()).toEqual(['voted-budget']);
    });

    it('emits no lifecycle status for a response tab (state only)', async () => {
      await renderResponses(RESPONSE_VOTES, true);
      const emitted: (PollStatus | null)[] = [];
      table.filtersChange.subscribe((state) => emitted.push(state.status));
      // Response tabs carry status null, never a personal-response id as a lifecycle status.
      for (const status of [PollStatus.ENDED, 'voted', PollStatus.ACTIVE, 'not_voted']) {
        table.statusTab.set(status);
        await settle();
      }
      expect(emitted).toEqual([PollStatus.ENDED, null, PollStatus.ACTIVE, null]);
    });

    it('shows response-specific empty states, and the filters copy once another filter applies', async () => {
      await renderResponses([vote('unknown', { response_status: undefined })]);
      await tab('voted');
      expect(emptyState()?.textContent).toContain("No votes you've voted on");
      expect(emptyState()?.textContent).toContain('Votes you have voted on, including abstentions, will appear here.');
      await tab('not_voted');
      expect(emptyState()?.textContent).toContain('No votes without your vote');
      expect(emptyState()?.textContent).toContain("Votes you haven't voted on will appear here.");
      table.searchForm.controls.search.setValue('absent');
      await settle(true);
      expect(emptyState()?.textContent).toContain('No votes match your filters');
    });

    it('uses a neutral details action for unknown active responses without changing known or ended actions', async () => {
      await renderResponses();
      await tab('all');
      const viewed: string[] = [];
      table.viewVote.subscribe((uid) => viewed.push(uid));
      const button = (uid: string): HTMLButtonElement | null => fixture.nativeElement.querySelector(`[data-testid="votes-cast-${uid}"] button`);
      expect(button('pending-active')?.textContent).toContain('Vote');
      expect(button('voted-active')?.textContent).toContain('Review');
      expect(button('unknown-active')?.textContent).toContain('View details');
      button('unknown-active')!.click();
      expect(viewed).toEqual(['unknown-active']);
      expect(button('unknown-ended')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="votes-results-unknown-ended"]')?.textContent).toContain('Results');
    });

    it('keeps hidden response selections and emitted lifecycle filters valid (state only)', async () => {
      await renderResponses(RESPONSE_VOTES, true);
      table.statusTab.set('voted');
      await settle();
      const emitted: (PollStatus | null)[] = [];
      table.filtersChange.subscribe((state) => emitted.push(state.status));
      fixture.componentRef.setInput('showResponseTabs', false);
      await settle();
      expect(table.statusTab()).toBe('all');
      table.statusTab.set('not_voted');
      await settle();
      expect(table.statusTab()).toBe('all');
      // Voted, Not Voted and All share the same null lifecycle filter and default sort; identical filter states are not re-emitted.
      expect(emitted).toEqual([]);
      table.statusTab.set(PollStatus.ACTIVE);
      await settle();
      expect(emitted.at(-1)).toBe(PollStatus.ACTIVE);
    });

    it('offers only Results on an ended vote the viewer did not vote on', async () => {
      await renderResponses();
      await tab('not_voted');
      const button = (id: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
      expect(button('votes-results-pending-ended')?.textContent).toContain('Results');
      expect(button('votes-cast-pending-ended')).toBeNull();
      expect(button('votes-cast-pending-active')?.textContent).toContain('Vote');
    });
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
