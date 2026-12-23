// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { GROUPS_VIEW_MODE_STORAGE_KEY } from '@lfx-one/shared/constants';
import { CommitteeMemberRole, CommitteeMemberVisibility } from '@lfx-one/shared/enums';
import { Committee, MemberImportRunSummary, MemberImportSettlement, MyCommittee } from '@lfx-one/shared/interfaces';
import { CommitteeService } from '@services/committee.service';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { ProjectContextService } from '@services/project-context.service';
import { Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GroupsHomeStore } from './groups-home.store';

const group = (uid: string, category: string, extra: Partial<MyCommittee> = {}): MyCommittee =>
  ({ uid, name: `Group ${uid}`, category, public: false, enable_voting: false, total_members: 3, my_role: 'Member', ...extra }) as MyCommittee;

describe('GroupsHomeStore', () => {
  let groups$: Observable<MyCommittee[]>;
  let getGroups: ReturnType<typeof vi.fn>;
  let summaries: ReturnType<typeof signal<ReadonlyMap<string, MemberImportRunSummary>>>;
  let settlements: Subject<MemberImportSettlement>;
  let owner: ReturnType<typeof signal<string | null>>;
  let contextUid: ReturnType<typeof signal<string>>;
  let isFoundation: ReturnType<typeof signal<boolean>>;
  let getProjectGroups: ReturnType<typeof vi.fn>;
  let getMine: ReturnType<typeof vi.fn>;
  let getMineUids: ReturnType<typeof vi.fn>;

  const create = (lens?: 'project' | 'foundation'): GroupsHomeStore => {
    TestBed.configureTestingModule({
      providers: [
        GroupsHomeStore,
        {
          provide: CommitteeService,
          useValue: {
            getMyCommitteesOrError: getGroups,
            getCommitteesByProjectOrThrow: getProjectGroups,
            getMyCommittees: getMine,
            getMyCommitteeUids: getMineUids,
          },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { pathFromRoot: [{ data: {} }, { data: lens ? { lens } : {} }] } } },
        {
          provide: ProjectContextService,
          useValue: {
            activeContextUid: contextUid,
            activeContext: () => ({ uid: contextUid(), slug: 'synthetic-prj', name: 'Synthetic Project' }),
            isFoundationContext: isFoundation,
          },
        },
        {
          provide: CommitteeMemberImportService,
          useValue: { viewerSubject: owner, getSummary: (uid: string) => summaries().get(uid), settlements$: settlements },
        },
      ],
    });
    const store = TestBed.inject(GroupsHomeStore);
    TestBed.tick();
    return store;
  };

  beforeEach(() => {
    groups$ = of([]);
    getGroups = vi.fn(() => groups$);
    summaries = signal<ReadonlyMap<string, MemberImportRunSummary>>(new Map());
    settlements = new Subject();
    owner = signal<string | null>('synthetic-manager');
    contextUid = signal('prj');
    isFoundation = signal(false);
    getProjectGroups = vi.fn(() => of([]));
    getMine = vi.fn(() => of([]));
    getMineUids = vi.fn(() => of([]));
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  function report(): MemberImportRunSummary {
    return {
      committeeUid: 'a',
      committeeName: 'Group a',
      runId: 'import-1',
      attempt: 1,
      phase: 'settled',
      batchTotal: 2,
      batchSettled: 2,
      added: 2,
      failed: 0,
      unknown: 0,
      notSubmitted: 0,
      retryable: 0,
      stopReason: null,
      manualStopRequested: false,
      baselineMemberCount: 3,
      reconciliationTarget: 5,
    };
  }

  it.each(['before mount', 'during initial loading'])('reconciles reports settled %s without hiding rows or restarting the bounded loop', (when) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    const initial = new Subject<MyCommittee[]>();
    groups$ = initial;
    if (when === 'before mount') summaries.set(new Map([['a', report()]]));
    const store = create();
    if (when === 'during initial loading') {
      summaries.set(new Map([['a', report()]]));
      settlements.next({ key: 'import-1:1', summary: report() });
    }
    expect(getGroups).toHaveBeenCalledTimes(1);
    groups$ = of([group('a', 'Board')]);
    initial.next([group('a', 'Board')]);
    initial.complete();
    TestBed.tick();
    expect(store.loading()).toBe(false);
    expect(store.groups()[0].total_members).toBe(3);
    vi.advanceTimersByTime(10_000);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(1 + 1 + 6 + 1);
    store.setSearch('Group');
    store.refresh();
    TestBed.tick();
    vi.advanceTimersByTime(10_000);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(10);
    expect(store.loading()).toBe(false);
    expect(store.groups()[0].total_members).toBe(3);
  });

  it('refreshes skipped-only recovery once without extra polling or optimistic additions', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    groups$ = of([group('a', 'Board')]);
    const store = create();
    groups$ = of([group('a', 'Board', { total_members: 5 })]);
    const skipped = { ...report(), added: 0, unknown: 0, reconciliationTarget: 3 };
    summaries.set(new Map([['a', skipped]]));
    settlements.next({ key: 'import-1:1', summary: skipped });
    TestBed.tick();
    expect(store.groups()[0].total_members).toBe(5);
    expect(getGroups).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(10_000);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(2);
  });

  it('updates indexed counts in place once the retained import target is reached', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    groups$ = of([group('a', 'Board')]);
    const store = create();
    summaries.set(new Map([['a', report()]]));
    settlements.next({ key: 'import-1:1', summary: report() });
    TestBed.tick();
    groups$ = of([group('a', 'Board', { total_members: 5 })]);
    vi.advanceTimersByTime(400);
    TestBed.tick();
    expect(store.groups()[0].total_members).toBe(5);
    expect(store.loading()).toBe(false);
    const count = getGroups.mock.calls.length;
    vi.advanceTimersByTime(10_000);
    expect(getGroups).toHaveBeenCalledTimes(count);
  });

  it('counts actual slow refetches and cancels them when the observed owner changes', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    groups$ = of([group('a', 'Board')]);
    create();
    summaries.set(new Map([['a', report()]]));
    settlements.next({ key: 'import-1:1', summary: report() });
    TestBed.tick();
    const pending = new Subject<MyCommittee[]>();
    groups$ = pending;
    vi.advanceTimersByTime(400);
    const count = getGroups.mock.calls.length;
    vi.advanceTimersByTime(4_000);
    expect(getGroups).toHaveBeenCalledTimes(count);
    expect(pending.observed).toBe(true);
    summaries.set(new Map());
    owner.set('synthetic-replacement');
    TestBed.tick();
    expect(pending.observed).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(getGroups).toHaveBeenCalledTimes(count);
  });

  it('is loading until the groups arrive', () => {
    const subject = new Subject<MyCommittee[]>();
    groups$ = subject;
    const store = create();

    expect(store.loading()).toBe(true);
    subject.next([group('a', 'Board')]);
    subject.complete();

    expect(store.loading()).toBe(false);
    expect(store.groups()).toHaveLength(1);
  });

  it('refreshes without the loading state, and keeps the list when the refresh fails', () => {
    groups$ = of([group('a', 'Board')]);
    const store = create();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const subject = new Subject<MyCommittee[]>();
    groups$ = subject;
    store.refresh();
    TestBed.tick();
    expect(store.loading()).toBe(false);
    subject.error(new Error('offline'));
    expect(store.failed()).toBe(false);
    expect(store.groups()).toHaveLength(1);

    groups$ = of([group('a', 'Board'), group('b', 'Board')]);
    store.refresh();
    TestBed.tick();
    expect(store.groups()).toHaveLength(2);
  });

  it('turns a refresh during the first load into a normal load', () => {
    groups$ = new Subject<MyCommittee[]>();
    const store = create();
    const subject = new Subject<MyCommittee[]>();
    groups$ = subject;
    store.refresh();
    TestBed.tick();

    expect(store.loading()).toBe(true);
    subject.next([group('a', 'Board')]);
    subject.complete();
    expect(store.loading()).toBe(false);
    expect(store.groups()).toHaveLength(1);
  });

  it('clears a failed first load once a refresh succeeds', () => {
    const subject = new Subject<MyCommittee[]>();
    groups$ = subject;
    const store = create();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    subject.error(new Error('offline'));
    expect(store.failed()).toBe(true);

    groups$ = of([group('a', 'Board')]);
    store.refresh();
    TestBed.tick();
    expect(store.failed()).toBe(false);
    expect(store.groups()).toHaveLength(1);
  });

  it('flags a failed load, and reloads on request', () => {
    const subject = new Subject<MyCommittee[]>();
    groups$ = subject;
    const store = create();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    subject.error(new Error('offline'));
    expect(store.failed()).toBe(true);
    expect(store.loading()).toBe(false);

    groups$ = of([group('a', 'Board')]);
    store.reload();
    TestBed.tick();
    expect(store.failed()).toBe(false);
    expect(store.groups()).toHaveLength(1);
  });

  it('sorts groups A–Z and resolves their type', () => {
    groups$ = of([group('b', 'Working Group', { name: 'Zeta' }), group('a', 'Board', { name: 'alpha' })]);
    const store = create();

    expect(store.groups().map((g) => g.name)).toEqual(['alpha', 'Zeta']);
    expect(store.groups()[0]).toEqual(
      expect.objectContaining({ behavioralClass: 'governing-board', classDisplay: expect.objectContaining({ label: 'Boards' }) })
    );
  });

  it('counts groups per type over every group, whatever the tab', () => {
    groups$ = of([group('a', 'Board'), group('b', 'Working Group'), group('c', 'Working Group'), group('d', 'Unknown thing')]);
    const store = create();
    store.setTab('governing-board');

    expect(store.classCounts()).toEqual({
      'governing-board': 1,
      'oversight-committee': 0,
      'working-group': 2,
      'special-interest-group': 0,
      'ambassador-program': 0,
      other: 1,
    });
    expect(store.filteredGroups().map((g) => g.uid)).toEqual(['a']);
  });

  it('shows 20 groups at a time and starts over on a new tab', () => {
    groups$ = of([...Array.from({ length: 45 }, (_, i) => group(`w${String(i).padStart(2, '0')}`, 'Working Group')), group('b', 'Board')]);
    const store = create();

    expect(store.visibleGroups()).toHaveLength(20);
    expect(store.hasMore()).toBe(true);
    store.loadMore();
    store.loadMore();
    expect(store.visibleGroups()).toHaveLength(46);
    expect(store.hasMore()).toBe(false);

    store.setTab('working-group');
    expect(store.visibleGroups()).toHaveLength(20);
    store.loadMore();
    store.loadMore();
    store.loadMore();
    expect(store.visibleGroups()).toHaveLength(45);
  });

  it('starts on cards, keeps the chosen view for the next visit, and starts paging over', () => {
    localStorage.removeItem(GROUPS_VIEW_MODE_STORAGE_KEY);
    groups$ = of(Array.from({ length: 25 }, (_, i) => group(`w${String(i).padStart(2, '0')}`, 'Working Group')));
    const store = create();
    expect(store.view()).toBe('card');
    store.loadMore();

    store.setView('list');
    expect(store.view()).toBe('list');
    expect(store.visibleGroups()).toHaveLength(20);
    expect(localStorage.getItem(GROUPS_VIEW_MODE_STORAGE_KEY)).toBe('list');
    localStorage.removeItem(GROUPS_VIEW_MODE_STORAGE_KEY);
  });

  it('restores the saved view after the first render', () => {
    localStorage.setItem(GROUPS_VIEW_MODE_STORAGE_KEY, 'list');
    const store = create();

    expect(store.view()).toBe('list');
    localStorage.removeItem(GROUPS_VIEW_MODE_STORAGE_KEY);
  });

  it('drops a group the viewer left from the list and tab counts', () => {
    groups$ = of([group('a', 'Board'), group('b', 'Working Group')]);
    const store = create();

    store.removeGroup('a');
    expect(store.groups().map((g) => g.uid)).toEqual(['b']);
    expect(store.classCounts()['governing-board']).toBe(0);
  });

  it('shows a left group again once the viewer rejoins it', () => {
    groups$ = of([group('a', 'Board'), group('b', 'Working Group')]);
    const store = create();

    store.removeGroup('a');
    store.restoreGroup('a');
    expect(store.groups().map((g) => g.uid)).toEqual(['a', 'b']);
  });

  it('falls back to every group when a leave empties the selected tab or scope', () => {
    groups$ = of([group('a', 'Board', { project_uid: 'fdn', is_foundation: true }), group('b', 'Working Group', { project_uid: 'prj' })]);
    const store = create();
    store.setTab('governing-board');
    store.setFilters({ scope: 'fdn', voting: null, joinMode: null });

    store.removeGroup('a');
    expect(store.tab()).toBe('all');
    expect(store.filters().scope).toBeNull();
    expect(store.filteredGroups().map((g) => g.uid)).toEqual(['b']);
  });

  it('drops a deleted group from the list and tabs, and falls back when it empties the tab', () => {
    groups$ = of([group('a', 'Board'), group('b', 'Working Group')]);
    const store = create();
    store.setTab('governing-board');

    store.deleteGroup('a');
    store.refresh();
    TestBed.tick();
    expect(store.groups().map((g) => g.uid)).toEqual(['b']);
    expect(store.tab()).toBe('all');
  });

  it('reloads after a settings save until the row shows it, then leaves a tab it emptied', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    groups$ = of([group('a', 'Board'), group('b', 'Working Group')]);
    const store = create();
    TestBed.tick();
    store.setTab('governing-board');
    getGroups.mockClear();

    store.refreshAfterUpdate('a', { category: 'Working Group', member_visibility: CommitteeMemberVisibility.BASIC_PROFILE });
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(1);
    expect(store.tab()).toBe('governing-board');

    groups$ = of([group('a', 'Working Group'), group('b', 'Working Group')]);
    vi.advanceTimersByTime(1000);
    TestBed.tick();
    vi.advanceTimersByTime(0);
    expect(getGroups).toHaveBeenCalledTimes(2);
    expect(store.tab()).toBe('all');
    vi.advanceTimersByTime(5000);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(2);
  });

  it('keeps reloading after a settings save when a reload fails', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    groups$ = of([group('a', 'Board')]);
    const store = create();
    TestBed.tick();
    getGroups.mockClear();

    groups$ = throwError(() => new HttpErrorResponse({ status: 503 }));
    store.refreshAfterUpdate('a', { name: 'Renamed' });
    TestBed.tick();
    vi.advanceTimersByTime(0);
    groups$ = of([group('a', 'Board', { name: 'Renamed' })]);
    vi.advanceTimersByTime(1000);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(2);
    expect(store.groups()[0].name).toBe('Renamed');
  });

  it('reloads once after a save of settings-only fields, which list rows never carry', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    groups$ = of([group('a', 'Board')]);
    const store = create();
    TestBed.tick();
    getGroups.mockClear();

    store.refreshAfterUpdate('a', { business_email_required: true });
    TestBed.tick();
    vi.advanceTimersByTime(6000);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(1);
  });

  it('refreshes after a join once the membership index lists the group', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    groups$ = of([group('a', 'Board')]);
    const store = create();
    store.removeGroup('a');
    getMineUids.mockReturnValueOnce(of([])).mockReturnValue(of(['a']));

    store.refreshAfterJoin('a');
    expect(store.groups().map((g) => g.uid)).toEqual(['a']);
    vi.advanceTimersByTime(400);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(400);
    TestBed.tick();
    expect(getGroups).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(4000);
    expect(getMineUids).toHaveBeenCalledTimes(2);
  });

  describe('search and filters', () => {
    const scoped = (): MyCommittee[] => [
      group('f', 'Board', { name: 'Foundation Board', project_uid: 'fdn', project_name: 'Synthetic Foundation', is_foundation: true, enable_voting: true }),
      group('p', 'Working Group', {
        name: 'Docs WG',
        project_uid: 'prj',
        project_name: 'Synthetic Project',
        parent_project_uid: 'fdn',
        description: 'Writes the docs',
      }),
      group('o', 'Working Group', {
        name: 'Other WG',
        project_uid: 'oth',
        project_name: 'Another Project',
        parent_project_uid: 'elsewhere',
        enable_voting: true,
      }),
    ];
    const uids = (store: GroupsHomeStore): string[] => store.filteredGroups().map((g) => g.uid);

    it('lists foundations A–Z, then projects A–Z', () => {
      groups$ = of(scoped());
      const store = create();

      expect(store.scopeOptions().map((o) => o.label)).toEqual(['Synthetic Foundation', 'Another Project', 'Synthetic Project']);
    });

    it("matches a foundation's own groups and its projects' groups, or one project's groups", () => {
      groups$ = of(scoped());
      const store = create();

      store.setFilters({ scope: 'fdn', voting: null, joinMode: null });
      expect(uids(store)).toEqual(['p', 'f']);
      store.setFilters({ scope: 'prj', voting: null, joinMode: null });
      expect(uids(store)).toEqual(['p']);
    });

    it('searches name, description and category, ignoring case', () => {
      groups$ = of(scoped());
      const store = create();

      store.setSearch('DOCS');
      expect(uids(store)).toEqual(['p']);
      store.setSearch('board');
      expect(uids(store)).toEqual(['f']);
    });

    it('counts voting options after the scope and search but before the tab, and filters voting after the tab', () => {
      groups$ = of(scoped());
      const store = create();
      store.setTab('working-group');

      expect(store.votingCounts()).toEqual({ enabled: 2, disabled: 1 });
      store.setFilters({ scope: null, voting: 'enabled', joinMode: null });
      expect(uids(store)).toEqual(['o']);
    });

    it('counts and filters a group without a voting flag as voting disabled', () => {
      groups$ = of([group('n', 'Board', { enable_voting: undefined })]);
      const store = create();

      expect(store.votingCounts()).toEqual({ enabled: 0, disabled: 1 });
      store.setFilters({ scope: null, voting: 'disabled', joinMode: null });
      expect(uids(store)).toEqual(['n']);
    });

    it('names each applied filter in a chip, and a chip removes its filter', () => {
      groups$ = of(scoped());
      const store = create();

      store.setFilters({ scope: 'fdn', voting: 'disabled', joinMode: null });
      expect(store.filterChips()).toEqual([
        { key: 'scope', prefix: 'Foundation:', label: 'Synthetic Foundation' },
        { key: 'voting', prefix: 'Voting:', label: 'Disabled' },
      ]);
      store.setFilters({ scope: 'prj', voting: null, joinMode: null });
      expect(store.filterChips()).toEqual([{ key: 'scope', prefix: 'Project:', label: 'Synthetic Project' }]);

      store.clearFilter('scope');
      expect(store.filterChips()).toEqual([]);
    });

    it('resets the search, tab and filters together', () => {
      groups$ = of(scoped());
      const store = create();
      store.setSearch('nothing matches');
      store.setTab('governing-board');
      store.setFilters({ scope: 'prj', voting: 'enabled', joinMode: null });
      expect(uids(store)).toEqual([]);

      store.resetFilters();
      expect(store.tab()).toBe('all');
      expect(uids(store)).toHaveLength(3);
    });
  });

  describe('on a project or foundation page', () => {
    const projectGroup = (uid: string, extra: Partial<Committee> = {}): Committee =>
      ({ uid, name: `Group ${uid}`, category: 'Working Group', public: true, enable_voting: false, total_members: 3, ...extra }) as Committee;

    it("lists every group of the project, with the viewer's role on their own", () => {
      getProjectGroups.mockReturnValue(of([projectGroup('b'), projectGroup('a')]));
      getMine.mockReturnValue(
        of([group('a', 'Working Group', { my_role: CommitteeMemberRole.CHAIR, my_member_uid: 'm-1', mailing_lists: [{ uid: 'ml-1', group_name: 'dev' }] })])
      );
      const store = create('project');

      expect(store.scope).toBe('project');
      expect(getProjectGroups).toHaveBeenCalledWith('prj');
      expect(getMine).toHaveBeenCalledWith('prj');
      expect(getGroups).not.toHaveBeenCalled();
      expect(store.groups().map((g) => [g.uid, g.my_role, g.my_member_uid])).toEqual([
        ['a', CommitteeMemberRole.CHAIR, 'm-1'],
        ['b', undefined, undefined],
      ]);
      expect(store.groups().map((g) => g.mailing_lists?.length ?? 0)).toEqual([1, 0]);
    });

    it('fills a row without tier or project metadata from the requested context', () => {
      isFoundation.set(true);
      getProjectGroups.mockReturnValue(of([projectGroup('a'), projectGroup('b', { is_foundation: false, project_slug: 'own', project_name: 'Own' })]));
      const store = create('foundation');

      expect(store.groups().map((g) => [g.uid, g.is_foundation, g.project_slug, g.project_name])).toEqual([
        ['a', true, 'synthetic-prj', 'Synthetic Project'],
        ['b', false, 'own', 'Own'],
      ]);
    });

    it("reads a foundation's memberships by foundation", () => {
      isFoundation.set(true);
      create('foundation');

      expect(getMine).toHaveBeenCalledWith(undefined, 'prj');
    });

    it('counts join modes in order, only those in use, before the tab, and filters and chips them', () => {
      getProjectGroups.mockReturnValue(
        of([
          projectGroup('a', { join_mode: 'closed' }),
          projectGroup('b', { join_mode: 'open', category: 'Board' }),
          projectGroup('c'),
          projectGroup('d', { join_mode: 'open' }),
        ])
      );
      const store = create('project');
      store.setTab('working-group');

      expect(store.joinModeOptions()).toEqual([
        { value: 'open', label: 'Open (2)' },
        { value: 'invite_only', label: 'Invite Only (1)' },
        { value: 'closed', label: 'Closed (1)' },
      ]);
      store.setFilters({ scope: null, voting: null, joinMode: 'invite_only' });
      expect(store.filteredGroups().map((g) => g.uid)).toEqual(['c']);
      expect(store.filterChips()).toEqual([{ key: 'joinMode', prefix: 'Join mode:', label: 'Invite Only' }]);
    });

    it('keeps a group the viewer left, without their role or member-only mailing lists', () => {
      getProjectGroups.mockReturnValue(of([projectGroup('a')]));
      getMine.mockReturnValue(of([group('a', 'Working Group', { mailing_lists: [{ uid: 'ml-1', group_name: 'dev' }] })]));
      const store = create('project');
      expect(store.groups()[0].mailing_lists).toHaveLength(1);

      store.removeGroup('a');
      expect(store.groups().map((g) => [g.uid, g.my_role, g.mailing_lists])).toEqual([['a', undefined, undefined]]);
    });

    it('counts the viewer out of a group they left until a fetch returns a changed count, never below 0', () => {
      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 3 }), projectGroup('b', { total_members: 0 })]));
      const store = create('project');

      store.removeGroup('a');
      store.removeGroup('a');
      store.removeGroup('b');
      expect(store.groups().map((g) => g.total_members)).toEqual([2, 0]);

      store.refresh();
      TestBed.tick();
      expect(store.groups()[0].total_members).toBe(2);

      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 2 })]));
      store.refresh();
      TestBed.tick();
      expect(store.groups()[0].total_members).toBe(2);
    });

    it('drops the saved count once a fetch changes it, so a later rejoin by someone else shows', () => {
      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 3 })]));
      const store = create('project');
      store.removeGroup('a');

      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 2 })]));
      store.refresh();
      TestBed.tick();
      expect(store.groups()[0].total_members).toBe(2);

      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 3 })]));
      store.refresh();
      TestBed.tick();
      expect(store.groups().map((g) => [g.total_members, g.my_role])).toEqual([[3, undefined]]);
    });

    it('waits for the server count plus the added members, not the count shown after a leave', () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 3 })]));
      const store = create('project');
      store.removeGroup('a');
      expect(store.groups()[0].total_members).toBe(2);

      store.refreshAfterAdd('a', 1);
      TestBed.tick();
      const calls = getProjectGroups.mock.calls.length;
      for (let i = 0; i < 3; i++) {
        vi.advanceTimersByTime(400);
        TestBed.tick();
      }
      // Still polling at 3: the shown count of 2 plus 1 would have stopped after the first poll.
      expect(getProjectGroups.mock.calls.length).toBe(calls + 3);

      getProjectGroups.mockReturnValue(of([projectGroup('a', { total_members: 4 })]));
      vi.advanceTimersByTime(400);
      TestBed.tick();
      const settled = getProjectGroups.mock.calls.length;
      vi.advanceTimersByTime(4000);
      expect(getProjectGroups.mock.calls.length).toBe(settled);
    });

    it('loads again and starts over when the active context changes', () => {
      getProjectGroups.mockReturnValue(of(Array.from({ length: 30 }, (_, i) => projectGroup(String(i).padStart(2, '0')))));
      const store = create('project');
      store.loadMore();
      expect(store.visibleGroups()).toHaveLength(30);

      contextUid.set('other');
      TestBed.tick();

      expect(getProjectGroups).toHaveBeenLastCalledWith('other');
      expect(store.visibleGroups()).toHaveLength(20);
    });

    it('clears the search when the active context changes', () => {
      const store = create('project');
      store.setSearch('docs');

      contextUid.set('other');
      TestBed.tick();

      expect(store.search()).toBe('');
    });

    it('loads a new context as a normal load even after a refresh, so a failure shows', () => {
      const store = create('project');
      store.refresh();
      TestBed.tick();
      const next = new Subject<Committee[]>();
      getProjectGroups.mockReturnValue(next);

      contextUid.set('other');
      TestBed.tick();
      expect(store.loading()).toBe(true);

      next.error(new Error('offline'));
      expect(store.failed()).toBe(true);
    });
  });
});
