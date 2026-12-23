// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { PollStatus, Vote } from '@lfx-one/shared';
import { VOTE_CLOSE_CONFIRMATION } from '@lfx-one/shared/constants';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { of, Subject, throwError, NEVER } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VotesTableComponent } from './votes-table.component';
import { vote } from './votes-table.spec-helper';
import { DOCUMENT } from '@angular/common';
import { ClipboardShareService } from '@services/clipboard-share.service';
import { VoteReminderDialogComponent } from '../vote-reminder-dialog/vote-reminder-dialog.component';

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

  it('closes a mixed-case Active vote, as the redesigned rows offer it (#7201), and keeps the row ended', async () => {
    const shouty = vote('shouty', { writer: true, status: 'Active' as PollStatus });
    fixture.componentRef.setInput('votes', [...ROWS, shouty]);
    await settle();
    table['onCloseVote'](shouty);
    (confirm.mock.calls[0][0] as Confirmation).accept!();
    await settle();

    expect(endVote).toHaveBeenCalledWith('shouty');
    expect(rowStatus('shouty')).toBe(PollStatus.ENDED);
    // A refetch that still reports the mixed-case open status keeps the confirmed close.
    fixture.componentRef.setInput('votes', [...ROWS, { ...shouty }]);
    await settle();
    expect(rowStatus('shouty')).toBe(PollStatus.ENDED);
  });
});
