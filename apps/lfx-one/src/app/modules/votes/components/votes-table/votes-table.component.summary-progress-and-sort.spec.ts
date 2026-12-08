// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus, Vote, VoteResponseStatus } from '@lfx-one/shared';
import { VoteSort } from '@lfx-one/shared/enums';
import { SendVoteSummaryResponse, VoteFilterState, VoteSummaryPreviewResponse } from '@lfx-one/shared/interfaces';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteSummarySendService } from '@services/vote-summary-send.service';
import { VoteService } from '@services/vote.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
