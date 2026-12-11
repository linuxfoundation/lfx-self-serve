// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal, PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus, Vote, VoteResponseStatus } from '@lfx-one/shared';
import { VoteSort } from '@lfx-one/shared/enums';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, NEVER } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VotesTableComponent } from './votes-table.component';
import { NOW, vote } from './votes-table.spec-helper';
import { DOCUMENT } from '@angular/common';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { SendVoteSummaryResponse, VoteFilterState, VoteSummaryPreviewResponse } from '@lfx-one/shared/interfaces';
import { VoteSummarySendService } from '@services/vote-summary-send.service';
import { VoteSummaryDialogComponent } from '../vote-summary-dialog/vote-summary-dialog.component';

@Component({
  selector: 'lfx-votes-table-sort-state',
  template: '',
})
class SortStateVotesTableComponent extends VotesTableComponent {}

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

    it.each(['not-a-date', '2026-02-30T12:00:00Z', '2026-10-01', '2026-10-01T12:00:00', '', undefined])(
      'keeps Recently closed rows usable without a dated tooltip for an untrusted early close (%s)',
      async (earlyEndTime) => {
        await create(PollStatus.ENDED);
        fixture.componentRef.setInput('votes', [vote('unknown-close', { status: PollStatus.ENDED, early_end_time: earlyEndTime }), SORT_VOTES[1]]);

        const rows = table['displayedVotes']();
        expect(rows.map((row) => row.uid)).toContain('unknown-close');
        expect(rows).toHaveLength(2);
        expect(rows.find((row) => row.uid === 'unknown-close')?.endedEarlyTooltip).toBeNull();
      }
    );

    it.each(['2026-08-30T12:00:00Z', '2026-08-30T12:00:00+02:00', '1970-01-01T00:00:00Z'])(
      'keeps a dated tooltip for a trusted early close (%s)',
      async (earlyEndTime) => {
        await create(PollStatus.ENDED);
        fixture.componentRef.setInput('votes', [vote('known-close', { status: PollStatus.ENDED, early_end_time: earlyEndTime })]);

        expect(table['displayedVotes']()[0].endedEarlyTooltip).toMatch(/^Vote closed early on .+\.$/);
      }
    );

    it.each([
      ['all', 'Closing soonest'],
      [PollStatus.ACTIVE, 'Closing soonest'],
      [PollStatus.ENDED, 'Recently closed'],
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
      expect(table['sortLabel']()).toBe('Recently closed');
      expect(emitted).toEqual([expect.objectContaining({ status: PollStatus.ENDED, sort: VoteSort.RECENTLY_CLOSED })]);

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
      [VoteSort.RECENTLY_CLOSED, ['ended', 'soon', 'late', 'undated', 'draft']],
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

    it.each([null, 'unrelated', 'on-page'])('preserves the server cutoff with a %s override and an ahead browser clock', async (overlay) => {
      vi.setSystemTime(new Date('2026-10-12T00:00:00Z'));
      const page = [
        vote('known', { status: PollStatus.ENDED, end_time: '2026-10-01T00:00:00Z' }),
        vote('crossing', { status: PollStatus.ENDED, end_time: '2026-10-11T00:00:00Z' }),
      ];
      await create('all');
      fixture.componentRef.setInput('lazy', true);
      fixture.componentRef.setInput('sortNowMs', Date.parse('2026-10-10T00:00:00Z'));
      fixture.componentRef.setInput('votes', page);
      table['onSortSelect'](VoteSort.RECENTLY_CLOSED);
      if (overlay) table['closedVotes'].set(new Map([[overlay === 'on-page' ? 'known' : 'another-page', { status: PollStatus.ENDED }]]));
      await settle();
      expect(order()).toEqual(['known', 'crossing']);
      expect(page.map((row) => row.uid)).toEqual(['known', 'crossing']);
    });

    it('moves a just-closed row to the top of a lazy Recently closed page (#6939)', async () => {
      vi.setSystemTime(new Date('2026-10-12T00:00:00Z'));
      const page = [SORT_VOTES[1], SORT_VOTES[4], SORT_VOTES[2]]; // ended, soon, late: the server's Recently closed page
      await create('all');
      fixture.componentRef.setInput('lazy', true);
      fixture.componentRef.setInput('sortNowMs', Date.parse('2026-10-12T00:00:00Z'));
      table['onSortSelect'](VoteSort.RECENTLY_CLOSED);
      fixture.componentRef.setInput('votes', page);
      await settle();
      expect(order()).toEqual(['ended', 'soon', 'late']);

      table['closedVotes'].set(new Map([['late', { status: PollStatus.ENDED, early_end_time: '2026-10-12T00:00:00Z' }]]));
      await settle();
      expect(order()).toEqual(['late', 'ended', 'soon']);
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

      const values = Array.from(document.body.querySelectorAll<HTMLElement>('[data-testid^="votes-sort-option-"]')).map((el) =>
        el.getAttribute('data-testid')!.replace('votes-sort-option-', '')
      );
      expect(values).toEqual([VoteSort.CLOSING_SOONEST, VoteSort.CLOSING_LATEST, VoteSort.RECENTLY_CLOSED, VoteSort.CREATED_NEWEST, VoteSort.CREATED_OLDEST]);

      expect(trigger().getAttribute('aria-expanded')).toBe('true');
      const selected = option(VoteSort.CLOSING_SOONEST)!;
      expect(selected.closest('li')?.getAttribute('aria-label')).toBe('Closing soonest, selected');
      expect(selected.querySelector('.fa-check')).not.toBeNull();
      expect(option(VoteSort.RECENTLY_CLOSED)!.closest('li')?.getAttribute('aria-label')).toBe('Recently closed');
      expect(option(VoteSort.RECENTLY_CLOSED)!.querySelector('.fa-check')).toBeNull();

      option(VoteSort.RECENTLY_CLOSED)!.click();
      await settle();

      expect(trigger().getAttribute('aria-label')).toBe('Sort: Recently closed, sort votes');
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(announce).toHaveBeenCalledWith('Votes sorted by Recently closed', 'polite');

      trigger().click();
      await settle();
      expect(option(VoteSort.RECENTLY_CLOSED)!.closest('li')?.getAttribute('aria-label')).toBe('Recently closed, selected');
      expect(option(VoteSort.RECENTLY_CLOSED)!.querySelector('.fa-check')).not.toBeNull();
    });

    it('keeps the Due header plain text, not a second sort control', () => {
      const due = Array.from(fixture.nativeElement.querySelectorAll('th') as NodeListOf<HTMLElement>).find((th) => th.textContent?.trim() === 'Due')!;

      expect(due).toBeTruthy();
      expect(due.querySelector('button')).toBeNull();
      expect(due.hasAttribute('aria-sort')).toBe(false);
    });
  });
});
