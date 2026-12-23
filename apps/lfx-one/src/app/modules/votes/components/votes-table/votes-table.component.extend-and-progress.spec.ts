// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus, VoteResponseStatus } from '@lfx-one/shared';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VotesTableComponent } from './votes-table.component';
import { vote } from './votes-table.spec-helper';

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
