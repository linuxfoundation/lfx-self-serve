// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, computed, DestroyRef, inject, Injectable, linkedSignal, PLATFORM_ID, signal, Signal, WritableSignal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import {
  BEHAVIORAL_CLASS_CONFIG,
  GROUPS_HOME_DEFAULT_FILTERS,
  GROUPS_HOME_PAGE_SIZE,
  GROUPS_JOIN_MODE_FILTER_ORDER,
  GROUPS_VIEW_MODE_STORAGE_KEY,
  JOIN_MODE_LABELS,
  MEMBER_IMPORT_RECONCILE_INTERVAL_MS,
  MEMBER_IMPORT_RECONCILE_MAX_ATTEMPTS,
} from '@lfx-one/shared/constants';
import {
  FilterOption,
  GroupBehavioralClass,
  GroupsHomeFilterChip,
  GroupsHomeFilters,
  GroupsHomeTab,
  GroupsHomeVotingCounts,
  GroupsPageGroup,
  GroupsViewMode,
  JoinMode,
  MemberImportRunSummary,
} from '@lfx-one/shared/interfaces';
import { getGroupBehavioralClass } from '@lfx-one/shared/utils';
import { CommitteeMemberImportService } from '@services/committee-member-import.service';
import { CommitteeService } from '@services/committee.service';
import { ProjectContextService } from '@services/project-context.service';
import {
  catchError,
  combineLatest,
  defaultIfEmpty,
  EMPTY,
  exhaustMap,
  filter,
  finalize,
  first,
  forkJoin,
  map,
  merge,
  Observable,
  of,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

/**
 * State of the redesigned groups page, provided by the page component.
 * @description Loads the groups once, sorted A–Z with their type resolved, then narrows them by foundation or project, search,
 * type tab, voting and join mode, in that order, and shows {@link GROUPS_HOME_PAGE_SIZE} groups at a time. The Me lens loads the
 * viewer's groups; the project and foundation lenses load every group of the active context, with the viewer's role on the
 * ones they belong to. Tab counts cover every group. The card or list view is kept in local storage, like the existing groups page.
 */
/** A loaded group with fields saved here; a saved type also updates its class. */
function withEdit(group: GroupsPageGroup, edit: Partial<GroupsPageGroup>): GroupsPageGroup {
  const next = { ...group, ...edit };
  if (edit.category === undefined) return next;
  const behavioralClass = getGroupBehavioralClass(next.category);
  return { ...next, behavioralClass, classDisplay: BEHAVIORAL_CLASS_CONFIG[behavioralClass] };
}

@Injectable()
export class GroupsHomeStore {
  private readonly committeeService = inject(CommitteeService);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly importService = inject(CommitteeMemberImportService);
  private readonly projectContext = inject(ProjectContextService);
  private readonly destroyRef = inject(DestroyRef);

  /** `project` on the project and foundation lens routes, which list every group of the active context. */
  public readonly scope: 'me' | 'project' = this.readScope();

  private readonly loadingState: WritableSignal<boolean> = signal(true);
  private readonly failedState: WritableSignal<boolean> = signal(false);
  /** Each fetch of the groups; a silent one keeps the list on screen and keeps it if the request fails. */
  private readonly reloadState: WritableSignal<{ silent: boolean }> = signal({ silent: false });
  private readonly tabState: WritableSignal<GroupsHomeTab> = signal<GroupsHomeTab>('all');
  private readonly searchState: WritableSignal<string> = signal('');
  private readonly filtersState: WritableSignal<GroupsHomeFilters> = signal(GROUPS_HOME_DEFAULT_FILTERS);
  private readonly viewState: WritableSignal<GroupsViewMode> = signal('card');
  /** Groups the viewer has left here; they stay hidden (or roleless on a project page) while the membership index catches up. */
  private readonly leftUidsState: WritableSignal<ReadonlySet<string>> = signal(new Set());
  /** Member counts of groups left on a project page, as loaded before leaving. */
  private readonly leftTotalsState: WritableSignal<ReadonlyMap<string, number>> = signal(new Map());
  /** Groups deleted here; they stay hidden while the index catches up. */
  private readonly deletedUidsState: WritableSignal<ReadonlySet<string>> = signal(new Set());
  /** Fields saved here per group; each stays over the loaded rows until a fetch returns it. */
  private readonly editsState: WritableSignal<ReadonlyMap<string, Partial<GroupsPageGroup>>> = signal(new Map());
  /** The context the groups were last requested for; `null` before the first request. */
  private contextUid: string | null = null;
  private readonly visibleCountState: WritableSignal<number> = linkedSignal({
    source: () => ({ tab: this.tabState(), search: this.searchState(), filters: this.filtersState(), view: this.viewState() }),
    computation: () => GROUPS_HOME_PAGE_SIZE,
  });

  public readonly loading: Signal<boolean> = this.loadingState.asReadonly();
  /** True when the groups failed to load. */
  public readonly failed: Signal<boolean> = this.failedState.asReadonly();
  public readonly tab: Signal<GroupsHomeTab> = this.tabState.asReadonly();
  public readonly search: Signal<string> = this.searchState.asReadonly();
  public readonly filters: Signal<GroupsHomeFilters> = this.filtersState.asReadonly();
  public readonly view: Signal<GroupsViewMode> = this.viewState.asReadonly();
  private readonly loadedGroups: Signal<GroupsPageGroup[]> = this.initGroups();
  /** Every group on the page, A–Z, with `behavioralClass` and `classDisplay` set. */
  public readonly groups: Signal<GroupsPageGroup[]> = computed(() => {
    const left = this.leftUidsState();
    const deleted = this.deletedUidsState();
    const edits = this.editsState();
    const edited = edits.size
      ? this.loadedGroups().map((group) => {
          const edit = edits.get(group.uid);
          return edit ? withEdit(group, edit) : group;
        })
      : this.loadedGroups();
    const loaded = deleted.size ? edited.filter((group) => !deleted.has(group.uid)) : edited;
    if (!left.size) return loaded;
    // A project page keeps a group the viewer left, without their role or their member-only mailing lists.
    if (this.scope === 'project') {
      const totals = this.leftTotalsState();
      return loaded.map((group) => {
        if (!left.has(group.uid)) return group;
        // Count the viewer out until a fetch returns a changed count.
        const before = totals.get(group.uid);
        const totalMembers = before !== undefined && group.total_members === before ? Math.max(0, before - 1) : group.total_members;
        return { ...group, total_members: totalMembers, my_role: undefined, my_member_uid: undefined, mailing_lists: undefined };
      });
    }
    return loaded.filter((group) => !left.has(group.uid));
  });
  /** Groups per behavioral class, over every group. */
  public readonly classCounts: Signal<Record<GroupBehavioralClass, number>> = this.initClassCounts();
  /** Foundations A–Z, then projects A–Z, from every group. */
  public readonly scopeOptions: Signal<FilterOption<string>[]> = this.initScopeOptions();
  /** Groups matching the foundation or project and the search, before the tab and voting. */
  private readonly searchedGroups: Signal<GroupsPageGroup[]> = this.initSearchedGroups();
  /** Voting enabled and disabled counts for the Voting capability options, before the tab. */
  public readonly votingCounts: Signal<GroupsHomeVotingCounts> = computed(() => {
    const enabled = this.searchedGroups().filter((group) => !!group.enable_voting).length;
    return { enabled, disabled: this.searchedGroups().length - enabled };
  });
  /** Join mode options with their counts, before the tab; only modes some group has. */
  public readonly joinModeOptions: Signal<FilterOption<string>[]> = this.initJoinModeOptions();
  /** Groups matching every filter and the tab. */
  public readonly filteredGroups: Signal<GroupsPageGroup[]> = this.initFilteredGroups();
  public readonly visibleGroups: Signal<GroupsPageGroup[]> = computed(() => this.filteredGroups().slice(0, this.visibleCountState()));
  public readonly hasMore: Signal<boolean> = computed(() => this.visibleCountState() < this.filteredGroups().length);
  public readonly filterChips: Signal<GroupsHomeFilterChip[]> = this.initFilterChips();

  public constructor() {
    // Restored after the first render so the server's card view hydrates unchanged.
    afterNextRender(() => this.viewState.set(this.readStoredView()));
    this.initImportReconciliation();
  }

  public setTab(tab: GroupsHomeTab): void {
    this.tabState.set(tab);
  }

  public setSearch(search: string): void {
    this.searchState.set(search);
  }

  public setFilters(filters: GroupsHomeFilters): void {
    this.filtersState.set(filters);
  }

  public setView(view: GroupsViewMode): void {
    this.viewState.set(view);
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      localStorage.setItem(GROUPS_VIEW_MODE_STORAGE_KEY, view);
    } catch {
      // Storage may be full or disabled; the view still changes for this visit.
    }
  }

  /** Drops a group the viewer has just left from the list and tabs; a project page only drops their role. */
  public removeGroup(uid: string): void {
    if (this.scope === 'project' && !this.leftUidsState().has(uid)) {
      const total = this.loadedGroups().find((group) => group.uid === uid)?.total_members ?? 0;
      this.leftTotalsState.update((totals) => new Map(totals).set(uid, total));
    }
    this.leftUidsState.update((left) => new Set(left).add(uid));
    if (this.scope !== 'project') this.dropEmptyTabAndScope();
  }

  /** Drops a group deleted here from the list, tabs and counts, on every page. */
  public deleteGroup(uid: string): void {
    this.deletedUidsState.update((deleted) => new Set(deleted).add(uid));
    this.dropEmptyTabAndScope();
  }

  /** Shows the fields just saved for a group at once, then refreshes the groups. */
  public updateGroup(uid: string, changes: Partial<GroupsPageGroup>): void {
    this.editsState.update((edits) => new Map(edits).set(uid, { ...edits.get(uid), ...changes }));
    this.refresh();
  }

  /** The membership index lags a join, so polls until the group is listed as the viewer's, then refreshes the groups in place. */
  public refreshAfterJoin(uid: string): void {
    this.restoreGroup(uid);
    timer(400, 400)
      .pipe(
        take(6),
        exhaustMap(() => this.committeeService.getMyCommitteeUids()),
        filter((uids) => uids.includes(uid)),
        take(1),
        defaultIfEmpty(null),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(() => this.refresh());
  }

  /** Refreshes the groups until the group's server-side member count includes `added` new members. */
  public refreshAfterAdd(uid: string, added: number): void {
    const total = this.loadedGroups().find((group) => group.uid === uid)?.total_members ?? 0;
    this.reconcileImportedTotals(new Map([[uid, total + added]]))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  /** Shows a group left earlier in this visit again, once the viewer rejoins it. */
  public restoreGroup(uid: string): void {
    if (!this.leftUidsState().has(uid)) return;
    this.leftUidsState.update((left) => {
      const next = new Set(left);
      next.delete(uid);
      return next;
    });
    this.leftTotalsState.update((totals) => {
      const next = new Map(totals);
      next.delete(uid);
      return next;
    });
  }

  public clearFilter(key: keyof GroupsHomeFilters): void {
    this.filtersState.update((filters) => ({ ...filters, [key]: null }));
  }

  /** Clears the search, tab and filters. */
  public resetFilters(): void {
    this.searchState.set('');
    this.tabState.set('all');
    this.filtersState.set(GROUPS_HOME_DEFAULT_FILTERS);
  }

  /** Fetches the groups again, after a failure or a change to the viewer's memberships. */
  public reload(): void {
    this.reloadState.set({ silent: false });
  }

  /** Fetches the groups again without the loading state, after a change the viewer just made; a failure keeps the list. */
  public refresh(): void {
    // During the first load a refresh restarts it as a normal load, which it would otherwise cancel.
    this.reloadState.set({ silent: !this.loadingState() });
  }

  public loadMore(): void {
    if (this.hasMore()) this.visibleCountState.update((count) => count + GROUPS_HOME_PAGE_SIZE);
  }

  /** The view chosen on an earlier visit; cards by default. */
  private readStoredView(): GroupsViewMode {
    try {
      return localStorage.getItem(GROUPS_VIEW_MODE_STORAGE_KEY) === 'list' ? 'list' : 'card';
    } catch {
      return 'card';
    }
  }

  private readScope(): 'me' | 'project' {
    const lens = inject(ActivatedRoute)
      .snapshot.pathFromRoot.map((route) => route.data?.['lens'])
      .find(Boolean);
    return lens === 'project' || lens === 'foundation' ? 'project' : 'me';
  }

  /** The Me lens's groups, or the active context's groups with the viewer's role on their own; errors when the groups fail. */
  private fetchGroups(): Observable<GroupsPageGroup[]> {
    if (this.scope === 'me') return this.committeeService.getMyCommitteesOrError();
    const uid = this.projectContext.activeContextUid();
    if (!uid) return of([]);
    const context = this.projectContext.activeContext();
    const isFoundation = this.projectContext.isFoundationContext();
    // A foundation's memberships carry its projects' uids, so they are fetched by foundation; a failed read lists no roles.
    const mine$ = isFoundation ? this.committeeService.getMyCommittees(undefined, uid) : this.committeeService.getMyCommittees(uid);
    return forkJoin([this.committeeService.getCommitteesByProjectOrThrow(uid), mine$]).pipe(
      map(([groups, mine]) => {
        const roles = new Map(mine.map((group) => [group.uid, group]));
        return groups.map((group) => {
          const own = roles.get(group.uid);
          // Indexed rows lack `is_foundation` and may lack project metadata; every row belongs to the requested context.
          const scoped: GroupsPageGroup = {
            ...group,
            is_foundation: group.is_foundation ?? isFoundation,
            project_slug: group.project_slug ?? context?.slug,
            project_name: group.project_name || context?.name,
          };
          // Only the viewer's own memberships carry mailing list refs; the scoped listing has the flag alone.
          return own ? { ...scoped, my_role: own.my_role, my_member_uid: own.my_member_uid, mailing_lists: own.mailing_lists } : scoped;
        });
      })
    );
  }

  private initGroups(): Signal<GroupsPageGroup[]> {
    // A project page loads again, from the top, when the active context changes.
    const context$ = this.scope === 'project' ? toObservable(this.projectContext.activeContextUid) : of('');
    return toSignal(
      combineLatest([context$, toObservable(this.reloadState)]).pipe(
        map(([uid, { silent }]) => {
          // Another project or foundation starts with no search, tab or filters, and loads as a normal load.
          const changed = this.contextUid !== null && uid !== this.contextUid;
          if (changed) {
            this.leftUidsState.set(new Set());
            this.leftTotalsState.set(new Map());
            this.deletedUidsState.set(new Set());
            this.editsState.set(new Map());
            this.resetFilters();
            this.visibleCountState.set(GROUPS_HOME_PAGE_SIZE);
          }
          this.contextUid = uid;
          return silent && !changed;
        }),
        switchMap((silent) => {
          if (!silent) {
            this.loadingState.set(true);
            this.failedState.set(false);
          }
          return this.fetchGroups().pipe(
            map((groups) =>
              groups
                .map((group) => {
                  const behavioralClass = getGroupBehavioralClass(group.category);
                  return { ...group, behavioralClass, classDisplay: BEHAVIORAL_CLASS_CONFIG[behavioralClass] };
                })
                .sort((a, b) => a.name.localeCompare(b.name))
            ),
            tap((groups) => {
              this.failedState.set(false);
              this.dropChangedLeftTotals(groups);
              this.dropSettledEdits(groups);
            }),
            catchError((error: HttpErrorResponse) => {
              console.error('Failed to load groups:', error.status, error.message);
              if (silent) return EMPTY;
              this.failedState.set(true);
              return of([]);
            }),
            finalize(() => this.loadingState.set(false))
          );
        })
      ),
      { initialValue: [] }
    );
  }

  /** A tab or scope with no groups left disappears, so the list falls back to every group. */
  private dropEmptyTabAndScope(): void {
    const tab = this.tabState();
    if (tab !== 'all' && this.classCounts()[tab] === 0) this.tabState.set('all');
    const scope = this.filtersState().scope;
    if (scope && !this.groups().some((group) => group.project_uid === scope)) this.clearFilter('scope');
  }

  /** A fetch with a new count for a left group already counts the viewer out, so its saved count is dropped for good. */
  private dropChangedLeftTotals(groups: readonly GroupsPageGroup[]): void {
    const totals = this.leftTotalsState();
    if (!totals.size) return;
    const next = new Map(totals);
    for (const group of groups) if (next.has(group.uid) && next.get(group.uid) !== group.total_members) next.delete(group.uid);
    if (next.size !== totals.size) this.leftTotalsState.set(next);
  }

  /** A fetch that returns a saved field means the index caught up, so the field stops overriding later changes. */
  private dropSettledEdits(groups: readonly GroupsPageGroup[]): void {
    const edits = this.editsState();
    if (!edits.size) return;
    const next = new Map(edits);
    for (const group of groups) {
      const edit = next.get(group.uid);
      if (!edit) continue;
      const pending = Object.entries(edit).filter(([key, value]) => (group[key as keyof GroupsPageGroup] ?? null) !== (value ?? null));
      if (pending.length) next.set(group.uid, Object.fromEntries(pending));
      else next.delete(group.uid);
    }
    this.editsState.set(next);
  }

  /** Retained reports cover settlements before the page loads; refreshes never replay notifications or restart an attempt. */
  private initImportReconciliation(): void {
    const retained = computed(() => {
      if (this.loading() || this.failed()) return [];
      return this.groups().flatMap((group) => {
        const summary = this.importService.getSummary(group.uid);
        return summary?.phase === 'settled' ? [summary] : [];
      });
    });
    const retained$ = toObservable(retained);
    toObservable(this.importService.viewerSubject)
      .pipe(
        switchMap((owner) => {
          const targets = new Map<string, number>();
          const seen = new Set<string>();
          return merge(this.importService.settlements$.pipe(map(({ summary }) => [summary])), retained$).pipe(
            map((summaries: MemberImportRunSummary[]) =>
              summaries.filter(
                (summary) =>
                  !!owner &&
                  this.importService.viewerSubject() === owner &&
                  !this.loading() &&
                  !this.failed() &&
                  this.groups().some((group) => group.uid === summary.committeeUid) &&
                  !seen.has(`${summary.runId}:${summary.attempt}`)
              )
            ),
            filter((summaries) => summaries.length > 0),
            tap((summaries) => {
              for (const summary of summaries) {
                seen.add(`${summary.runId}:${summary.attempt}`);
                targets.set(summary.committeeUid, summary.reconciliationTarget);
              }
            }),
            switchMap(() => this.reconcileImportedTotals(targets))
          );
        }),
        takeUntilDestroyed()
      )
      .subscribe();
  }

  private reconcileImportedTotals(targets: Map<string, number>): Observable<unknown> {
    const reached = (groups: readonly GroupsPageGroup[]): boolean =>
      [...targets].every(([uid, target]) => (groups.find((group) => group.uid === uid)?.total_members ?? -1) >= target);
    const alreadyReached = reached(this.groups());
    this.refresh();
    if (alreadyReached) {
      targets.clear();
      return EMPTY;
    }
    return timer(MEMBER_IMPORT_RECONCILE_INTERVAL_MS, MEMBER_IMPORT_RECONCILE_INTERVAL_MS).pipe(
      exhaustMap(() =>
        this.fetchGroups().pipe(
          catchError((error: unknown) => {
            console.error('Failed to refetch groups after CSV import', { status: error instanceof HttpErrorResponse ? error.status : 0 });
            return of(null);
          })
        )
      ),
      take(MEMBER_IMPORT_RECONCILE_MAX_ATTEMPTS),
      first((groups) => groups !== null && reached(groups), null),
      tap(() => {
        targets.clear();
        this.refresh();
      })
    );
  }

  private initClassCounts(): Signal<Record<GroupBehavioralClass, number>> {
    return computed(() => {
      const counts = Object.fromEntries(Object.keys(BEHAVIORAL_CLASS_CONFIG).map((key) => [key, 0])) as Record<GroupBehavioralClass, number>;
      for (const group of this.groups()) counts[group.behavioralClass ?? 'other']++;
      return counts;
    });
  }

  private initScopeOptions(): Signal<FilterOption<string>[]> {
    return computed(() => {
      const foundations = new Map<string, string>();
      const projects = new Map<string, string>();
      for (const group of this.groups()) {
        if (group.project_uid) (group.is_foundation ? foundations : projects).set(group.project_uid, group.project_name || group.project_uid);
      }
      const sorted = (entities: Map<string, string>): FilterOption<string>[] =>
        [...entities].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
      return [...sorted(foundations), ...sorted(projects)];
    });
  }

  private initSearchedGroups(): Signal<GroupsPageGroup[]> {
    return computed(() => {
      const scope = this.filters().scope;
      const isFoundation = !!scope && this.groups().some((group) => group.is_foundation && group.project_uid === scope);
      const search = this.search().trim().toLowerCase();
      return this.groups().filter(
        (group) =>
          (!scope || group.project_uid === scope || (isFoundation && !group.is_foundation && group.parent_project_uid === scope)) &&
          (!search || [group.name, group.description, group.category].some((text) => text?.toLowerCase().includes(search)))
      );
    });
  }

  private initJoinModeOptions(): Signal<FilterOption<string>[]> {
    return computed(() => {
      const counts = new Map<JoinMode, number>();
      for (const group of this.searchedGroups()) {
        const mode = group.join_mode ?? 'invite_only';
        counts.set(mode, (counts.get(mode) ?? 0) + 1);
      }
      return GROUPS_JOIN_MODE_FILTER_ORDER.filter((mode) => counts.has(mode)).map((mode) => ({
        value: mode,
        label: `${JOIN_MODE_LABELS[mode]} (${counts.get(mode)})`,
      }));
    });
  }

  private initFilteredGroups(): Signal<GroupsPageGroup[]> {
    return computed(() => {
      const tab = this.tab();
      const { voting, joinMode } = this.filters();
      return this.searchedGroups().filter(
        (group) =>
          (tab === 'all' || group.behavioralClass === tab) &&
          (!voting || !!group.enable_voting === (voting === 'enabled')) &&
          (!joinMode || (group.join_mode ?? 'invite_only') === joinMode)
      );
    });
  }

  private initFilterChips(): Signal<GroupsHomeFilterChip[]> {
    return computed(() => {
      const { scope, voting, joinMode } = this.filters();
      const chips: GroupsHomeFilterChip[] = [];
      if (scope) {
        const scopeGroup = this.groups().find((group) => group.project_uid === scope);
        chips.push({ key: 'scope', prefix: scopeGroup?.is_foundation ? 'Foundation:' : 'Project:', label: scopeGroup?.project_name || scope });
      }
      if (voting) chips.push({ key: 'voting', prefix: 'Voting:', label: voting === 'enabled' ? 'Enabled' : 'Disabled' });
      if (joinMode) chips.push({ key: 'joinMode', prefix: 'Join mode:', label: JOIN_MODE_LABELS[joinMode] });
      return chips;
    });
  }
}
