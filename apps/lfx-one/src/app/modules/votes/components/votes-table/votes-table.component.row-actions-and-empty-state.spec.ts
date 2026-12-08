// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { GroupsIOMailingList, PollStatus, Vote, VoteResponseStatus } from '@lfx-one/shared';
import { VOTE_CLOSE_CONFIRMATION } from '@lfx-one/shared/constants';
import { PollType } from '@lfx-one/shared/enums';
import { ClipboardShareService } from '@services/clipboard-share.service';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { Confirmation, ConfirmationService, MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { NEVER, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteMailingListReminderDialogComponent } from '../vote-mailing-list-reminder-dialog/vote-mailing-list-reminder-dialog.component';
import { VoteReminderDialogComponent } from '../vote-reminder-dialog/vote-reminder-dialog.component';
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
