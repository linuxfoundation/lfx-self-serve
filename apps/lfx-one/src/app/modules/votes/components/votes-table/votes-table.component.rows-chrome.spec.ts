// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { BreakpointObserver } from '@angular/cdk/layout';
import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { PollStatus, VoteResponseStatus } from '@lfx-one/shared';
import { PollType, VoteSort } from '@lfx-one/shared/enums';
import { Vote, VoteFilterState, VoteListOutcomeEntry, VoteListOutcomesResponse } from '@lfx-one/shared/interfaces';
import { getTimezoneAbbreviation, getUserTimezone } from '@lfx-one/shared/utils';
import { MailingListService } from '@services/mailing-list.service';
import { UserService } from '@services/user.service';
import { VoteService } from '@services/vote.service';
import { MessageService } from 'primeng/api';
import { DialogService } from 'primeng/dynamicdialog';
import { defer, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VoteReminderDialogComponent } from '../vote-reminder-dialog/vote-reminder-dialog.component';
import { VotesTableComponent } from './votes-table.component';
import { ACTIVE_VOTES_CLOSING_SOONEST, DAY, DEADLINE_VOTES, groupedVote, GROUPS, HOUR, MINUTE, NOW, vote, VOTES } from './votes-table.spec-helper';

/** The redesign's `rows` chrome (#6219): the host owns tabs, toolbar, loading and empty states; the table renders rows only. */
describe('VotesTableComponent — rows chrome', () => {
  let fixture: ComponentFixture<VotesTableComponent>;
  // jsdom has no matchMedia, so the phone breakpoint is mocked; a test sets this before rendering (#7201 touch targets).
  let phoneViewport = false;
  // Closed-row outcomes (#6221): every rows-chrome render with ended rows asks for them.
  const getVoteOutcomes = vi.fn();
  const addToast = vi.fn();

  const filters = (overrides: Partial<VoteFilterState> = {}): VoteFilterState => ({
    search: '',
    status: PollStatus.ACTIVE,
    group: null,
    pollType: null,
    ...overrides,
  });

  beforeEach(async () => {
    // RxJS debounceTime uses intervals; leave Angular's timeout/rAF scheduler real.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(NOW);
    getVoteOutcomes.mockReset().mockReturnValue(of({ outcomes: [] }));
    addToast.mockReset();
    await TestBed.configureTestingModule({
      imports: [VotesTableComponent],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: VoteService, useValue: { isAwaitingInvitationCount: () => false, cancellingVoteUids: signal(new Set<string>()), getVoteOutcomes } },
        { provide: MessageService, useValue: { add: addToast } },
        { provide: DialogService, useValue: { open: vi.fn() } },
        { provide: UserService, useValue: { user: signal({ sub: 'synthetic-manager' }), impersonating: signal(false) } },
        { provide: MailingListService, useValue: {} },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: phoneViewport, breakpoints: {} }), isMatched: () => phoneViewport },
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    phoneViewport = false;
  });

  async function render(inputs: Record<string, unknown>): Promise<void> {
    fixture = TestBed.createComponent(VotesTableComponent);
    fixture.componentRef.setInput('votes', VOTES);
    fixture.componentRef.setInput('groupOptions', GROUPS);
    fixture.componentRef.setInput('quickFilterNowMs', NOW);
    fixture.componentRef.setInput('statusTab', PollStatus.ACTIVE);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function rows(): string[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('[data-testid^="votes-row-"]:not([data-testid="votes-row-action-menu"])') as NodeListOf<HTMLElement>
    ).map((row) => row.getAttribute('data-testid')!.replace('votes-row-', ''));
  }

  const has = (testId: string): boolean => !!fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  it('hides its own tabs and toolbar and follows the host filters', async () => {
    await render({ chrome: 'rows', externalFilters: filters({ groups: ['Other Group'] }) });

    expect(has('votes-status-tabs')).toBe(false);
    expect(has('votes-search-input')).toBe(false);
    expect(rows()).toEqual(['other']);
  });

  it('drops the viewed group from the meta line and keeps other groups', async () => {
    const votes = [vote('mine', { committee_uid: 'group-1' }), vote('theirs', { committee_uid: 'group-2', committee_name: 'Other Group' })];
    await render({
      chrome: 'rows',
      votes,
      statusTab: 'all',
      externalFilters: filters({ status: null }),
      editQueryParamsFallback: { committee_uid: 'group-1' },
    });

    expect(has('votes-group-text-mine')).toBe(false);
    expect(has('votes-group-link-theirs')).toBe(true);
  });

  it('matches any of several groups', async () => {
    const votes = [...VOTES, vote('third', { committee_name: 'Third Group' })];
    await render({ chrome: 'rows', votes, externalFilters: filters({ groups: ['Other Group', 'Third Group'] }) });

    expect(rows().sort()).toEqual(['other', 'third']);
  });

  it('orders the rows by the host sort', async () => {
    await render({ chrome: 'rows', externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }) });
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);

    fixture.componentRef.setInput('externalFilters', filters({ sort: VoteSort.CLOSING_LATEST }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(rows()[0]).toBe('distant');
  });

  it('renders no empty state of its own when nothing matches', async () => {
    await render({ chrome: 'rows', externalFilters: filters({ search: 'no such vote' }) });

    expect(rows()).toEqual([]);
    expect(has('votes-table-empty-state')).toBe(false);
  });

  it('keeps its tabs, toolbar and form-driven filters in the default full chrome, ignoring external filters', async () => {
    await render({ externalFilters: filters({ groups: ['Other Group'] }) });

    expect(has('votes-status-tabs')).toBe(true);
    expect(has('votes-search-input')).toBe(true);
    expect(rows()).toEqual(ACTIVE_VOTES_CLOSING_SOONEST);
    // The table rows stay `tr`s, and the redesigned list is not rendered (#7101).
    expect(fixture.nativeElement.querySelectorAll('tr[data-testid^="votes-row-"]')).toHaveLength(ACTIVE_VOTES_CLOSING_SOONEST.length);
    expect(has('votes-list')).toBe(false);
  });

  describe('grouped rows (#7101)', () => {
    const sections = (): { key: string; label: string | null; urgent: boolean; rows: string[] }[] =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid="votes-list"] > section') as NodeListOf<HTMLElement>).map((section) => {
        const heading = section.querySelector('h2');
        return {
          key: section.getAttribute('data-testid')!,
          label: heading?.textContent?.trim() ?? null,
          urgent: !!heading?.classList.contains('text-red-700'),
          rows: Array.from(section.querySelectorAll('[data-testid^="votes-row-"]')).map((row) => row.getAttribute('data-testid')!.replace('votes-row-', '')),
        };
      });

    const meLens = (inputs: Record<string, unknown> = {}): Record<string, unknown> => ({
      chrome: 'rows',
      isMeLens: true,
      votes: DEADLINE_VOTES,
      listNowMs: NOW,
      externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
      ...inputs,
    });

    it('replaces existing rows and actions with loading feedback until the reload settles', async () => {
      await render(meLens({ listTab: 'active' }));
      const component = fixture.componentInstance;
      const before = rows();
      expect(before.length).toBeGreaterThan(0);

      fixture.componentRef.setInput('loading', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(has('votes-list-loading')).toBe(true);
      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-loading"]').getAttribute('aria-busy')).toBe('true');
      expect(has('votes-list')).toBe(false);
      expect(rows()).toEqual([]);
      expect(fixture.componentInstance).toBe(component);

      fixture.componentRef.setInput('loading', false);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(has('votes-list-loading')).toBe(false);
      expect(rows()).toEqual(before);
    });

    it('drops "you can change it" when Admin Mode impersonation starts', async () => {
      const responded = groupedVote('responded', DAY, {
        response_status: VoteResponseStatus.RESPONDED,
        response_submitted_at: '2026-05-30T15:00:00Z',
        allow_vote_change: true,
        response_can_change: true,
      });
      await render(meLens({ votes: [responded], listTab: 'active' }));
      expect(fixture.nativeElement.textContent).toContain('you can change it');

      TestBed.inject(UserService).impersonating.set(true);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.nativeElement.textContent).toContain('You voted');
      expect(fixture.nativeElement.textContent).not.toContain('you can change it');
    });

    it.each([PollStatus.ACTIVE, PollStatus.DISABLED, PollStatus.ENDED])('shows early-close information only for ended votes (%s)', async (status) => {
      const early = groupedVote('early', DAY, { status, early_end_time: '2026-05-30T15:00:00Z' });
      await render({
        chrome: 'rows',
        lazy: true,
        votes: [early],
        statusTab: status,
        listTab: 'all',
        listNowMs: NOW,
      });
      expect(has('votes-ended-early-info-early')).toBe(status === PollStatus.ENDED);
    });

    it.each(['needs-vote', 'active'])('groups the %s tab by deadline, soonest first, with an urgent Closes today header', async (listTab) => {
      await render(meLens({ listTab }));

      expect(sections()).toEqual([
        { key: 'votes-list-group-closes-today', label: 'Closes today', urgent: true, rows: ['today'] },
        { key: 'votes-list-group-this-week', label: 'This week', urgent: false, rows: ['week'] },
        { key: 'votes-list-group-later', label: 'Later', urgent: false, rows: ['later'] },
      ]);
      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-group-count-this-week"]').textContent.trim()).toBe('1 vote');
      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-group-closes-today"]').getAttribute('aria-labelledby')).toBe(
        'votes-list-group-label-closes-today'
      );
    });

    it('groups the Me lens All tab by status', async () => {
      const votes = [
        groupedVote('closed', -DAY, { status: PollStatus.ENDED }),
        groupedVote('voted', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED }),
        groupedVote('waiting', 3 * DAY),
      ];
      await render(meLens({ votes, listTab: 'all', statusTab: 'all' }));

      expect(sections().map(({ label, rows }) => [label, rows])).toEqual([
        ['Needs your vote', ['waiting']],
        ['Open · voted', ['voted']],
        ['Closed', ['closed']],
      ]);
    });

    it('groups the managers All tab by status', async () => {
      const votes = [
        groupedVote('open', 2 * DAY, { response_status: undefined }),
        groupedVote('draft', 5 * DAY, { status: PollStatus.DISABLED, response_status: undefined }),
        groupedVote('closed', -DAY, { status: PollStatus.ENDED, response_status: undefined }),
      ];
      await render({
        chrome: 'rows',
        lazy: true,
        totalRecords: 3,
        votes,
        listTab: 'all',
        listNowMs: NOW,
        externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
      });

      expect(sections().map(({ label, rows }) => [label, rows])).toEqual([
        ['Open', ['open']],
        ['Drafts', ['draft']],
        ['Closed', ['closed']],
      ]);
      // A draft shows its planned close as the date line only; an open vote also has its relative label.
      expect(has('votes-deadline-label-open')).toBe(true);
      expect(has('votes-deadline-label-draft')).toBe(false);
      expect(has('votes-deadline-date-draft')).toBe(true);
    });

    it.each([
      ['a search', { externalFilters: filters({ search: 'Board', sort: VoteSort.CLOSING_SOONEST }) }],
      ['another sort', { externalFilters: filters({ sort: VoteSort.CLOSING_LATEST }) }],
      ['the Closed tab', { listTab: 'ended' }],
      ['the Drafts tab', { listTab: 'disabled' }],
    ])('shows a flat list for %s', async (_case, inputs: Record<string, unknown>) => {
      await render(meLens({ listTab: 'needs-vote', ...inputs }));

      expect(fixture.nativeElement.querySelector('[data-testid="votes-list"] h2')).toBeNull();
      expect(sections()).toHaveLength(1);
      expect(sections()[0].key).toBe('votes-list-flat');
      expect(sections()[0].rows.sort()).toEqual(['later', 'today', 'week']);
    });

    it('moves a row into Closes today as the clock passes midnight, without new votes', async () => {
      // 36h 7m out: This week at NOW in every zone; one minute before it closes, Closes today (no zone has a midnight in that minute).
      const endOffsetMs = 36 * HOUR + 7 * MINUTE;
      await render(meLens({ votes: [groupedVote('tomorrow', endOffsetMs)], listTab: 'needs-vote' }));
      expect(sections().map((section) => section.label)).toEqual(['This week']);

      fixture.componentRef.setInput('listNowMs', NOW + endOffsetMs - MINUTE);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(sections().map((section) => section.label)).toEqual(['Closes today']);
      expect(fixture.nativeElement.querySelector('[data-testid="votes-deadline-label-tomorrow"]').textContent.trim()).toBe('Closes in 1h');
    });

    it("ends with the shown and total counts and the viewer's time zone", async () => {
      await render(meLens({ listTab: 'needs-vote', externalFilters: filters({ search: 'Board', sort: VoteSort.CLOSING_SOONEST }) }));

      const zone = getTimezoneAbbreviation(new Date(NOW).toISOString(), getUserTimezone());
      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-footer-count"]').textContent.trim()).toBe('Showing 3 of 3 votes');
      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-footer-zone"]').textContent.trim()).toBe(`Times in your time zone (${zone})`);
    });

    it('counts the supplied Me lens tab rows after the dashboard search in the footer total', async () => {
      await render(
        meLens({
          votes: DEADLINE_VOTES.filter((vote) => vote.name.toLowerCase().includes('today')),
          listTab: 'needs-vote',
          externalFilters: filters({ search: 'today', sort: VoteSort.CLOSING_SOONEST }),
        })
      );

      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-footer-count"]').textContent.trim()).toBe('Showing 1 of 1 vote');
    });

    it('does not claim a total for an incomplete personal feed but keeps its rows and time zone', async () => {
      await render(meLens({ listTab: 'needs-vote', resultsComplete: false }));

      expect(rows()).toHaveLength(3);
      expect(has('votes-list-footer-count')).toBe(false);
      expect(has('votes-list-footer-zone')).toBe(true);
    });

    it('keeps the footer count on a server-paged list that fits one page', async () => {
      await render({
        chrome: 'rows',
        lazy: true,
        totalRecords: 3,
        rowsPerPage: 10,
        votes: DEADLINE_VOTES,
        listTab: 'active',
        listNowMs: NOW,
        externalFilters: filters(),
      });

      expect(fixture.nativeElement.querySelector('[data-testid="votes-list-footer-count"]').textContent.trim()).toBe('Showing 3 of 3 votes');
      expect(fixture.nativeElement.querySelector('[data-testid="ui-pagination"]').classList).toContain('hidden');
    });

    it("names the time zone at an early closure's instant, not at the scheduled end", async () => {
      try {
        // Pin the viewer's zone so the DST difference is real on every machine, including UTC CI runners.
        vi.stubEnv('TZ', 'America/New_York');
        // Closed early on Oct 5 (EDT); the scheduled end_time of Nov 10 is after the DST change (EST).
        const closedEarly = groupedVote('early', 32 * DAY, {
          status: PollStatus.ENDED,
          end_time: '2026-11-10T20:00:00Z',
          early_end_time: '2026-10-05T19:00:00Z',
          response_status: undefined,
        });
        await render({
          chrome: 'rows',
          lazy: true,
          totalRecords: 1,
          votes: [closedEarly],
          listTab: 'ended',
          listNowMs: NOW,
          statusTab: PollStatus.ENDED,
          externalFilters: filters({ status: PollStatus.ENDED }),
        });

        const date = fixture.nativeElement.querySelector('[data-testid="votes-deadline-date-early"]') as HTMLElement;
        expect(date.textContent?.trim()).toBe('Mon, Oct 5 · 3:00 PM');
        expect(date.getAttribute('aria-label')).toBe('Mon, Oct 5 · 3:00 PM (Eastern Daylight Time)');
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('pages a server-paged list and emits the computed first row', async () => {
      await render({
        chrome: 'rows',
        lazy: true,
        totalRecords: 25,
        rowsPerPage: 10,
        first: 0,
        votes: DEADLINE_VOTES,
        listTab: 'active',
        listNowMs: NOW,
        externalFilters: filters(),
      });
      const pages: { first: number; rows: number }[] = [];
      fixture.componentInstance.pageChange.subscribe((event) => pages.push(event));

      // One count line: the visible pager's own replaces the footer count; the time-zone line stays.
      const pager = fixture.nativeElement.querySelector('[data-testid="ui-pagination"]') as HTMLElement;
      expect(pager.querySelector('[data-testid="ui-pagination-info"]')!.textContent!.trim()).toBe('Showing 1 to 10 of 25');
      expect(has('votes-list-footer-count')).toBe(false);
      expect(has('votes-list-footer-zone')).toBe(true);
      (pager.querySelectorAll('[data-testid="ui-pagination-page"] button')[1] as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(pages).toEqual([{ first: 10, rows: 10 }]);
    });

    it('preserves the focused pager through a management reload and ignores repeat requests', async () => {
      await render({ chrome: 'rows', lazy: true, totalRecords: 35, rowsPerPage: 10, votes: DEADLINE_VOTES, externalFilters: filters() });
      const pager = fixture.nativeElement.querySelector('[data-testid="ui-pagination"]') as HTMLElement;
      expect(pager.classList).toContain('px-5');
      expect(pager.classList).toContain('pb-5');
      const buttons = pager.querySelectorAll<HTMLButtonElement>('[data-testid="ui-pagination-page"] button');
      const selected = buttons[1];
      const pages: number[] = [];
      fixture.componentInstance.pageChange.subscribe((event) => pages.push(event.first));
      selected.focus();
      selected.click();
      fixture.componentRef.setInput('first', 10);
      fixture.componentRef.setInput('loading', true);
      fixture.componentRef.setInput('paginationLoading', true);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fixture.nativeElement.querySelector('[data-testid="ui-pagination"]')).toBe(pager);
      expect(document.activeElement).toBe(selected);
      expect(has('votes-list-loading')).toBe(true);
      expect(pager.querySelector('[data-testid="ui-pagination-info"]')).toBeNull();
      buttons[2].click();
      fixture.detectChanges();
      expect(pages).toEqual([10]);

      fixture.componentRef.setInput('loading', false);
      fixture.componentRef.setInput('paginationLoading', false);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(selected);
      expect(pager.querySelector('button[aria-current="page"]')).toBe(selected);
      expect(has('votes-list')).toBe(true);
    });

    it('hides the old scope total after rows settle while a replacement count is pending', async () => {
      await render({ chrome: 'rows', lazy: true, totalRecords: 35, rowsPerPage: 10, votes: DEADLINE_VOTES, externalFilters: filters() });
      const pager = fixture.nativeElement.querySelector('[data-testid="ui-pagination"]') as HTMLElement;
      fixture.componentRef.setInput('paginationLoading', true);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(has('votes-list')).toBe(true);
      expect(pager.querySelector('[data-testid="ui-pagination-info"]')).toBeNull();

      fixture.componentRef.setInput('totalRecords', 25);
      fixture.componentRef.setInput('paginationLoading', false);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.nativeElement.querySelector('[data-testid="ui-pagination"]')).toBe(pager);
      expect(pager.querySelector('[data-testid="ui-pagination-info"]')?.textContent).toContain('of 25');
    });

    it('renders no pager for an unpaged Me lens list', async () => {
      await render(meLens({ listTab: 'needs-vote' }));

      expect(fixture.nativeElement.querySelector('[data-testid="ui-pagination"]')).toBeNull();
    });

    describe('quorum progress (#6781)', () => {
      // 9 of 14 at a 67% quorum: one more response reaches it.
      const majority = (uid: string, endOffsetMs: number, overrides: Partial<Vote> = {}): Vote =>
        groupedVote(uid, endOffsetMs, {
          poll_type: PollType.MAJORITY,
          quorum_percentage: 67,
          num_response_received: 9,
          total_voting_request_invitations: 14,
          writer: true,
          response_status: undefined,
          ...overrides,
        });
      const managers = (votes: Vote[]): Record<string, unknown> => ({
        chrome: 'rows',
        lazy: true,
        totalRecords: votes.length,
        votes,
        listTab: 'active',
        listNowMs: NOW,
        externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
      });
      const quorumLabel = (uid: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="votes-quorum-label-${uid}"]`);

      it('shows quorum progress on a Majority row the viewer manages, and not on one they cannot', async () => {
        await render(managers([majority('managed', 5 * DAY), majority('viewer', 5 * DAY, { writer: false })]));

        expect(quorumLabel('managed')?.textContent?.trim()).toBe('1 more for quorum');
        expect(has('votes-quorum-marker-managed')).toBe(true);
        expect(quorumLabel('viewer')).toBeNull();
        expect(has('votes-quorum-marker-viewer')).toBe(false);
        expect(has('votes-participation-bar-viewer')).toBe(true);
      });

      it('never shows quorum progress in the Me lens', async () => {
        await render({
          chrome: 'rows',
          isMeLens: true,
          votes: [
            majority('mine', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED }),
            majority('waiting', 2 * DAY, { response_status: VoteResponseStatus.AWAITING_RESPONSE }),
          ],
          listTab: 'active',
          listNowMs: NOW,
          externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
        });

        expect(rows().sort()).toEqual(['mine', 'waiting']);
        expect(fixture.nativeElement.querySelector('[data-testid^="votes-quorum-"]')).toBeNull();
      });

      it('turns the label amber when a clock tick brings the deadline under three days', async () => {
        await render(managers([majority('edge', 3 * DAY + MINUTE)]));
        expect(quorumLabel('edge')!.classList).not.toContain('text-amber-700');

        fixture.componentRef.setInput('listNowMs', NOW + 2 * MINUTE);
        fixture.detectChanges();
        await fixture.whenStable();

        expect(quorumLabel('edge')!.classList).toContain('text-amber-700');
        expect((fixture.nativeElement.querySelector('[data-testid="votes-participation-bar-edge"]').firstElementChild as HTMLElement).classList).toContain(
          'bg-amber-500'
        );
      });
    });

    it("keeps today's ⋮ menu on each row, with Send reminder for the vote's writers", async () => {
      await render({
        chrome: 'rows',
        lazy: true,
        totalRecords: 1,
        votes: [groupedVote('managed', 3 * DAY, { writer: true, response_status: undefined })],
        listTab: 'active',
        listNowMs: NOW,
        externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
      });
      const table = fixture.componentInstance as unknown as Record<string, () => { label?: string }[]>;
      const toggle = vi.spyOn(fixture.componentInstance as unknown as { toggleRowActionMenu: () => void }, 'toggleRowActionMenu');

      (fixture.nativeElement.querySelector('[data-testid="votes-row-managed"] [data-testid="votes-more-managed"] button') as HTMLButtonElement).click();

      expect(toggle).toHaveBeenCalledTimes(1);
      expect(table['rowActionMenuItems']().map((item) => item.label)).toContain('Send reminder');
    });
  });

  describe('persona actions (#7201)', () => {
    const counted = { num_response_received: 3, total_voting_request_invitations: 9 };
    const ACTION_KINDS = ['remind', 'cast', 'change-vote', 'review', 'view', 'edit', 'delete', 'results', 'more'];
    /** The row's own action controls, in order, by test-id kind. */
    const actions = (uid: string): string[] => ACTION_KINDS.filter((kind) => has(`votes-${kind}-${uid}`));
    const control = (testId: string): HTMLElement => fixture.nativeElement.querySelector(`[data-testid="${testId}"] button, [data-testid="${testId}"] a`);
    const label = (testId: string): string => control(testId).textContent?.trim() ?? '';

    const voterRows = (votes: Vote[]): Promise<void> =>
      render({
        chrome: 'rows',
        isMeLens: true,
        votes,
        listTab: 'all',
        statusTab: 'all',
        listNowMs: NOW,
        externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
      });
    const managerRows = (votes: Vote[]): Promise<void> =>
      render({
        chrome: 'rows',
        lazy: true,
        totalRecords: votes.length,
        hasPMOAccess: true,
        votes,
        listTab: 'all',
        listNowMs: NOW,
        externalFilters: filters({ sort: VoteSort.CLOSING_SOONEST }),
      });
    const managed = (uid: string, overrides: Partial<Vote> = {}): Vote =>
      groupedVote(uid, 2 * DAY, { writer: true, response_status: undefined, ...counted, ...overrides });

    it('opens the ballot from Vote, Change vote or Review and opens Results for ended votes', async () => {
      await voterRows([
        groupedVote('waiting', 3 * DAY),
        groupedVote('changeable', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED, allow_vote_change: true, response_can_change: true }),
        groupedVote('unconfirmed', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED, allow_vote_change: true }),
        groupedVote('locked', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED, allow_vote_change: false }),
        groupedVote('closed', -DAY, { status: PollStatus.ENDED, response_status: VoteResponseStatus.RESPONDED }),
      ]);

      expect(actions('waiting')).toEqual(['cast', 'more']);
      expect(label('votes-cast-waiting')).toBe('Vote');
      expect(actions('changeable')).toEqual(['change-vote', 'more']);
      expect(label('votes-change-vote-changeable')).toBe('Change vote');
      expect(actions('unconfirmed')).toEqual(['review', 'more']);
      expect(label('votes-review-unconfirmed')).toBe('Review');
      expect(actions('locked')).toEqual(['review', 'more']);
      expect(label('votes-review-locked')).toBe('Review');
      expect(actions('closed')).toEqual(['results', 'more']);

      const viewed: string[] = [];
      const results: string[] = [];
      fixture.componentInstance.viewVote.subscribe((uid) => viewed.push(uid));
      fixture.componentInstance.viewResults.subscribe((uid) => results.push(uid));
      control('votes-cast-waiting').click();
      control('votes-change-vote-changeable').click();
      control('votes-review-unconfirmed').click();
      control('votes-review-locked').click();
      control('votes-results-closed').click();

      expect(viewed).toEqual(['waiting', 'changeable', 'unconfirmed', 'locked']);
      expect(results).toEqual(['closed']);
    });

    it('offers View or Review, never Vote or Change vote, while impersonating in Admin Mode', async () => {
      TestBed.inject(UserService).impersonating.set(true);
      await voterRows([
        groupedVote('waiting', 3 * DAY),
        groupedVote('changeable', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED, allow_vote_change: true, response_can_change: true }),
      ]);

      expect(actions('waiting')).toEqual(['view', 'more']);
      expect(actions('changeable')).toEqual(['review', 'more']);
    });

    it('turns Change vote into Review when the deadline passes while the page is open', async () => {
      await voterRows([groupedVote('expiring', MINUTE, { response_status: VoteResponseStatus.RESPONDED, allow_vote_change: true, response_can_change: true })]);
      expect(actions('expiring')).toEqual(['change-vote', 'more']);

      fixture.componentRef.setInput('listNowMs', NOW + MINUTE);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(actions('expiring')).toEqual(['review', 'more']);
    });

    it('marks only rows awaiting the ballot with the blue accent', async () => {
      await voterRows([groupedVote('waiting', 3 * DAY), groupedVote('voted', 2 * DAY, { response_status: VoteResponseStatus.RESPONDED })]);

      const accent = (uid: string): boolean => fixture.nativeElement.querySelector(`[data-testid="votes-row-${uid}"]`).classList.contains('before:bg-blue-500');
      expect(accent('waiting')).toBe(true);
      expect(accent('voted')).toBe(false);
    });

    it('gives managers Edit and Delete on a draft, View on an open vote and Results on a closed one', async () => {
      await managerRows([
        managed('open', { writer: false }),
        managed('draft', { status: PollStatus.DISABLED }),
        managed('closed', { status: PollStatus.ENDED, end_time: new Date(NOW - DAY).toISOString() }),
      ]);

      expect(actions('draft')).toEqual(['edit', 'delete']);
      expect(control('votes-edit-draft').getAttribute('href')).toContain('/draft/edit');
      expect(actions('open')).toEqual(['view', 'more']);
      expect(actions('closed')).toEqual(['results', 'more']);

      // Delete asks for confirmation through onDeleteVote and never opens the draft as well.
      const remove = vi.spyOn(fixture.componentInstance as unknown as { onDeleteVote: () => void }, 'onDeleteVote').mockImplementation(() => undefined);
      const viewed: string[] = [];
      fixture.componentInstance.viewVote.subscribe((uid) => viewed.push(uid));
      control('votes-delete-draft').click();

      expect(remove).toHaveBeenCalledTimes(1);
      expect(remove).toHaveBeenCalledWith(expect.objectContaining({ uid: 'draft' }));
      expect(viewed).toEqual([]);
    });

    it('gives mixed-case statuses the same controls and ⋮ menu as lowercase ones', async () => {
      await managerRows([managed('draft', { status: 'Disabled' as PollStatus }), managed('open', { status: 'Active' as PollStatus })]);

      expect(actions('draft')).toEqual(['edit', 'delete']);
      expect(actions('open')).toEqual(['remind', 'view', 'more']);
      control('votes-more-open').click();
      const table = fixture.componentInstance as unknown as Record<string, () => { label?: string }[]>;
      expect(table['rowActionMenuItems']().map((item) => item.label)).toContain('Send reminder');
    });

    it.each([
      ['six non-voters', counted, 'Remind 6 voters'],
      ['one non-voter', { num_response_received: 8, total_voting_request_invitations: 9 }, 'Remind 1 voter'],
    ])('rings the bell for a writer open vote with %s and opens the reminder dialog', async (_case, counts, expected) => {
      await managerRows([managed('managed', counts)]);
      const open = vi.spyOn(fixture.debugElement.injector.get(DialogService), 'open').mockReturnValue(null);
      const opened: string[] = [];
      fixture.componentInstance.viewVote.subscribe((uid) => opened.push(uid));

      expect(actions('managed')).toEqual(['remind', 'view', 'more']);
      const bell = control('votes-remind-managed');
      expect(bell.getAttribute('aria-label')).toBe(expected);
      expect(bell.textContent?.trim()).toBe(String(counts.total_voting_request_invitations - counts.num_response_received));
      expect(bell.classList).toContain('focus-visible:![outline:2px_solid_currentColor]');
      bell.click();

      expect(open).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenCalledWith(VoteReminderDialogComponent, expect.objectContaining({ data: { vote: expect.objectContaining({ uid: 'managed' }) } }));
      expect(opened).toEqual([]);
    });

    it('does not open the reminder dialog when the deadline passes between list clock ticks', async () => {
      await managerRows([managed('expiring', { end_time: new Date(NOW + MINUTE).toISOString() })]);
      const open = vi.spyOn(fixture.debugElement.injector.get(DialogService), 'open').mockReturnValue(null);
      const messages = TestBed.inject(MessageService);
      const bell = control('votes-remind-expiring');

      vi.setSystemTime(NOW + MINUTE);
      bell.click();

      expect(open).not.toHaveBeenCalled();
      expect(messages.add).toHaveBeenCalledWith(expect.objectContaining({ severity: 'warn', detail: 'The vote deadline has passed.' }));
    });

    it.each(['remind', 'more'])('moves focus to View on expiry only when the bell has focus (%s)', async (focusedAction) => {
      await managerRows([managed('expiring', { end_time: new Date(NOW + MINUTE).toISOString() })]);
      const focused = control(`votes-${focusedAction}-expiring`);
      focused.focus();
      expect(document.activeElement).toBe(focused);

      fixture.componentRef.setInput('listNowMs', NOW + MINUTE);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(has('votes-remind-expiring')).toBe(false);
      expect(document.activeElement).toBe(focusedAction === 'remind' ? control('votes-view-expiring') : focused);
    });

    it('renders no bell when the shared reminder rule returns null for a non-writer or a passed deadline', async () => {
      await managerRows([managed('managed', { writer: false }), managed('expired', { end_time: new Date(NOW - 1).toISOString() })]);

      expect(actions('managed')).toEqual(['view', 'more']);
      expect(actions('expired')).toEqual(['view', 'more']);
    });

    it('opens an ended row on its results and any other row on the vote from a click outside its controls', async () => {
      await managerRows([
        managed('open'),
        managed('closed', { status: PollStatus.ENDED, end_time: new Date(NOW - DAY).toISOString() }),
        managed('mixed', { status: 'Ended' as PollStatus, end_time: new Date(NOW - DAY).toISOString() }),
      ]);
      const viewed: string[] = [];
      const results: string[] = [];
      fixture.componentInstance.viewVote.subscribe((uid) => viewed.push(uid));
      fixture.componentInstance.viewResults.subscribe((uid) => results.push(uid));

      (fixture.nativeElement.querySelector('[data-testid="votes-participation-open"]') as HTMLElement).click();
      (fixture.nativeElement.querySelector('[data-testid="votes-participation-closed"]') as HTMLElement).click();
      (fixture.nativeElement.querySelector('[data-testid="votes-name-closed"]') as HTMLElement).click();
      // A mixed-case `Ended` opens the same tab as its Results button, from both the row and the title.
      expect(actions('mixed')).toEqual(['results', 'more']);
      (fixture.nativeElement.querySelector('[data-testid="votes-participation-mixed"]') as HTMLElement).click();
      (fixture.nativeElement.querySelector('[data-testid="votes-name-mixed"]') as HTMLElement).click();

      expect(viewed).toEqual(['open']);
      expect(results).toEqual(['closed', 'closed', 'mixed', 'mixed']);
    });

    it('lets the action buttons and ⋮ do only their own thing, without also opening the row', async () => {
      await managerRows([managed('open'), managed('closed', { status: PollStatus.ENDED, end_time: new Date(NOW - DAY).toISOString() })]);
      vi.spyOn(fixture.debugElement.injector.get(DialogService), 'open').mockReturnValue(null);
      const toggle = vi.spyOn(fixture.componentInstance as unknown as { toggleRowActionMenu: () => void }, 'toggleRowActionMenu');
      const viewed: string[] = [];
      const results: string[] = [];
      fixture.componentInstance.viewVote.subscribe((uid) => viewed.push(uid));
      fixture.componentInstance.viewResults.subscribe((uid) => results.push(uid));

      control('votes-view-open').click();
      control('votes-results-closed').click();
      control('votes-remind-open').click();
      control('votes-more-open').click();

      expect(viewed).toEqual(['open']);
      expect(results).toEqual(['closed']);
      expect(toggle).toHaveBeenCalledTimes(1);
    });

    it('keeps 44px touch targets on the action, bell and ⋮ buttons at phone width', async () => {
      phoneViewport = true;
      await managerRows([managed('managed')]);
      fixture.detectChanges();
      await fixture.whenStable();

      for (const testId of ['votes-view-managed', 'votes-remind-managed', 'votes-more-managed']) {
        expect(control(testId).className).toContain('min-w-[44px]');
        expect(control(testId).className).toContain('min-h-[44px]');
      }
    });
  });

  describe('closed-row outcomes (#6221)', () => {
    const counted = { num_response_received: 11, total_voting_request_invitations: 12 };
    const closed = (uid: string, overrides: Partial<Vote> = {}): Vote => groupedVote(uid, -DAY, { status: PollStatus.ENDED, ...counted, ...overrides });
    const entry = (uid: string, overrides: Partial<VoteListOutcomeEntry> = {}): VoteListOutcomeEntry => ({
      uid,
      state: 'final',
      tag: 'passed',
      tally: '11 Yes · 1 abstain',
      ...overrides,
    });
    const text = (testId: string): string | null =>
      (fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLElement | null)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    const requested = (): string[][] => getVoteOutcomes.mock.calls.map(([uids]) => [...uids]);
    const page = (votes: Vote[], inputs: Record<string, unknown> = {}) =>
      render({ chrome: 'rows', lazy: true, totalRecords: votes.length, votes, listNowMs: NOW, externalFilters: filters({ status: null }), ...inputs });

    async function settle(): Promise<void> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    it('asks once for the rendered ended rows only and shows the tally with turnout in the project lens', async () => {
      getVoteOutcomes.mockReturnValue(of({ outcomes: [entry('closed-b'), entry('closed-a', { state: 'unavailable', tag: null, tally: null })] }));
      await page([groupedVote('open', DAY, counted), closed('closed-b'), closed('closed-a')]);
      await settle();

      expect(requested()).toEqual([['closed-a', 'closed-b']]);
      // The tally replaces turnout with no verdict pill (#7338).
      expect(text('votes-outcome-pending-closed-b')).toBeNull();
      expect(text('votes-outcome-line-closed-b')).toBe('11 Yes · 1 abstain · 92% turnout');
      expect(fixture.nativeElement.textContent).not.toContain('Passed');
      // Unavailable and open rows keep their turnout line.
      expect(text('votes-outcome-line-closed-a')).toBeNull();
      expect(text('votes-participation-label-closed-a')).toBe('11 of 12 voted');
      expect(text('votes-outcome-line-open')).toBeNull();
    });

    it("shows the viewer's own ballot in the Me lens, and Results pending while results are held", async () => {
      getVoteOutcomes.mockReturnValue(
        of({
          outcomes: [
            entry('voted', { tag: 'did_not_pass', tally: '2 Yes · 8 No' }),
            entry('missed', { tag: 'decided', tally: 'Winner: Option B' }),
            entry('held', { state: 'held', tag: null, tally: null }),
          ],
        })
      );
      await page(
        [
          closed('voted', { response_status: VoteResponseStatus.RESPONDED }),
          closed('missed', { response_status: VoteResponseStatus.AWAITING_RESPONSE }),
          closed('held', { response_status: VoteResponseStatus.RESPONDED }),
        ],
        { isMeLens: true }
      );
      await settle();

      expect(text('votes-outcome-pending-voted')).toBeNull();
      expect(text('votes-outcome-line-voted')).toBe('2 Yes · 8 No · you voted');
      expect(fixture.nativeElement.textContent).not.toContain('Did not pass');
      expect(text('votes-outcome-line-missed')).toBe("Winner: Option B · you didn't vote");
      expect(text('votes-outcome-pending-held')).toBe('Results pending');
      expect(text('votes-outcome-line-held')).toBe('you voted');
    });

    it('keeps the turnout line without a toast when the request fails', async () => {
      getVoteOutcomes.mockReturnValue(throwError(() => new Error('Synthetic outage')));
      await page([closed('closed-a')]);
      await settle();

      expect(text('votes-outcome-line-closed-a')).toBeNull();
      expect(text('votes-participation-label-closed-a')).toBe('11 of 12 voted');
      expect(addToast).not.toHaveBeenCalled();
    });

    it('does not ask again for a final outcome when its page comes back, but does for a held one', async () => {
      getVoteOutcomes.mockImplementation((uids: string[]) =>
        of({ outcomes: uids.map((uid) => (uid === 'held' ? entry(uid, { state: 'held', tag: null, tally: null }) : entry(uid))) })
      );
      await page([closed('closed-a'), closed('held')]);
      await settle();

      fixture.componentRef.setInput('votes', [closed('closed-c')]);
      await settle();
      fixture.componentRef.setInput('votes', [closed('closed-a'), closed('held')]);
      await settle();

      expect(requested()).toEqual([['closed-a', 'held'], ['closed-c'], ['held']]);
      expect(text('votes-outcome-line-closed-a')).toBe('11 Yes · 1 abstain · 92% turnout');
    });

    it('splits a long list into batches of at most 50', async () => {
      const votes = Array.from({ length: 51 }, (_, i) => closed(`closed-${String(i).padStart(2, '0')}`));
      await page(votes, { rowsPerPage: 100 });
      await settle();

      expect(requested().map((uids) => uids.length)).toEqual([50, 1]);
    });

    it('asks again for a held outcome when the same rows reload, but not when the host only recomputes them', async () => {
      let released = false;
      getVoteOutcomes.mockImplementation((uids: string[]) =>
        of({ outcomes: uids.map((uid) => (uid === 'held' && !released ? entry(uid, { state: 'held', tag: null, tally: null }) : entry(uid))) })
      );
      const votes = [closed('closed-a'), closed('held')];
      await page(votes);
      await settle();
      expect(text('votes-outcome-pending-held')).toBe('Results pending');

      // The same vote objects in a new array (a clock tick or a host filter): nothing to ask.
      fixture.componentRef.setInput('votes', [...votes]);
      await settle();
      // A reload hands in new objects for the same uids: only the held one is asked again.
      released = true;
      fixture.componentRef.setInput('votes', [closed('closed-a'), closed('held')]);
      await settle();

      expect(requested()).toEqual([['closed-a', 'held'], ['held']]);
      expect(text('votes-outcome-pending-held')).toBeNull();
      expect(text('votes-outcome-line-held')).toBe('11 Yes · 1 abstain · 92% turnout');
    });

    it('keeps at most two batches in flight on a long list', async () => {
      const replies: Subject<VoteListOutcomesResponse>[] = [];
      const started: number[] = [];
      getVoteOutcomes.mockImplementation((uids: string[]) =>
        defer(() => {
          started.push(uids.length);
          const reply = new Subject<VoteListOutcomesResponse>();
          replies.push(reply);
          return reply;
        })
      );
      const votes = Array.from({ length: 101 }, (_, i) => closed(`closed-${String(i).padStart(3, '0')}`));
      await page(votes, { rowsPerPage: 100 });
      await settle();

      expect(started).toEqual([50, 50]);

      replies[0].next({ outcomes: [] });
      replies[0].complete();
      await settle();

      expect(started).toEqual([50, 50, 1]);
    });

    it('does not ask on the server platform', async () => {
      TestBed.overrideProvider(PLATFORM_ID, { useValue: 'server' });
      await page([closed('closed-a')]);
      await settle();

      expect(getVoteOutcomes).not.toHaveBeenCalled();
      expect(text('votes-participation-label-closed-a')).toBe('11 of 12 voted');
    });

    it('never asks in the default full chrome', async () => {
      await render({ votes: [closed('closed-a')], statusTab: PollStatus.ENDED });

      expect(getVoteOutcomes).not.toHaveBeenCalled();
    });
  });
});
