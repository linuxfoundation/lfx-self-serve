// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

import { isPlatformBrowser } from '@angular/common';
import { Component, computed, inject, PLATFORM_ID, Signal, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { PollStatus } from '@lfx-one/shared';
import { VOTE_POLL_TYPE_FILTER_OPTIONS, VOTE_SORT_DEFAULT_BY_TAB, VOTE_SORT_OPTIONS } from '@lfx-one/shared/constants';
import { PollType, VoteSort } from '@lfx-one/shared/enums';
import { GroupListFilterChip, GroupListToolbarView, VoteFilterState, VotesListTab } from '@lfx-one/shared/interfaces';
import { matchesVotePollTypeFilter } from '@lfx-one/shared/utils';
import { VoteCreateMenuComponent } from '@app/modules/votes/components/vote-create-menu/vote-create-menu.component';
import { VotesTableComponent } from '@app/modules/votes/components/votes-table/votes-table.component';
import { UiButtonComponent } from '@shared/uikit/button/button.component';
import { UiEmptyStateComponent } from '@shared/uikit/empty-state/empty-state.component';
import { UiOptionComponent } from '@shared/uikit/select/option.component';
import { UiSelectComponent } from '@shared/uikit/select/select.component';
import { UiSkeletonComponent } from '@shared/uikit/skeleton/skeleton.component';

import { filter, interval, map, pairwise } from 'rxjs';

import { CommitteeVotesComponent } from '../../components/committee-votes/committee-votes.component';
import { GroupListToolbarComponent } from '../group-list-toolbar/group-list-toolbar.component';

/**
 * Votes tab of the redesigned group page: the list toolbar over the votes table's redesigned rows.
 * @description Inherits create, navigation and relay outputs from `CommitteeVotesComponent`; the table keeps every row action and dialog.
 */
@Component({
  selector: 'lfx-group-votes',
  imports: [
    GroupListToolbarComponent,
    UiButtonComponent,
    UiEmptyStateComponent,
    UiOptionComponent,
    UiSelectComponent,
    UiSkeletonComponent,
    VoteCreateMenuComponent,
    VotesTableComponent,
  ],
  templateUrl: './group-votes.component.html',
  host: { class: 'flex flex-col gap-[16px]', 'data-testid': 'group-votes' },
})
export class GroupVotesComponent extends CommitteeVotesComponent {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly createButton = viewChild<UiButtonComponent>('createButton');
  private readonly createMenu = viewChild<VoteCreateMenuComponent>('createMenu');

  protected readonly typeOptions = VOTE_POLL_TYPE_FILTER_OPTIONS;
  protected readonly sortOptions = VOTE_SORT_OPTIONS;
  protected readonly skeletonRows = [1, 2, 3];

  protected readonly view = signal<string>('all');
  protected readonly search = signal('');
  protected readonly pollType = signal<PollType | null>(null);
  /** The picked order; null follows the view's default, and a view change resets it as v1's Sort menu does. */
  protected readonly sortChoice = signal<VoteSort | null>(null);

  protected readonly views: Signal<GroupListToolbarView[]> = this.initViews();
  /** The picked view while it is offered; Draft falls back to All once write access is gone. */
  protected readonly activeView: Signal<VotesListTab> = computed(() =>
    this.views().some((view) => view.value === this.view()) ? (this.view() as VotesListTab) : 'all'
  );
  protected readonly sort: Signal<VoteSort> = computed(() => this.sortChoice() ?? VOTE_SORT_DEFAULT_BY_TAB[this.activeView()] ?? VoteSort.CLOSING_SOONEST);
  protected readonly filters: Signal<VoteFilterState> = computed(() => ({
    search: this.search().trim(),
    status: null,
    group: null,
    pollType: this.pollType(),
    sort: this.sort(),
  }));
  protected readonly filterChips: Signal<GroupListFilterChip[]> = this.initFilterChips();
  /** Rows left after the view, search and type, matching the table's own client-side filters. */
  protected readonly shownCount: Signal<number> = this.initShownCount();
  protected readonly showSkeleton: Signal<boolean> = computed(() => this.votesLoading() && this.votes().length === 0);
  /** Ticks the rows' deadline labels, quorum urgency and reminder bells while the tab stays open. */
  protected readonly listNowMs: Signal<number> = this.initListClock();

  public constructor() {
    super();
    this.returnFocusWhenMenuCloses();
  }

  protected onView(view: string | null): void {
    this.view.set(view ?? 'all');
    this.sortChoice.set(null);
  }

  protected onPollType(value: string | null): void {
    this.pollType.set((value || null) as PollType | null);
  }

  protected onSort(value: string | null): void {
    this.sortChoice.set((value || null) as VoteSort | null);
  }

  protected removeFilter(key: string): void {
    if (key === 'type') this.pollType.set(null);
    if (key === 'sort') this.sortChoice.set(null);
  }

  protected resetFilters(): void {
    this.pollType.set(null);
    this.sortChoice.set(null);
  }

  protected clearAll(): void {
    this.resetFilters();
    this.search.set('');
  }

  private initListClock(): Signal<number> {
    if (!isPlatformBrowser(this.platformId)) return signal(Date.now());
    return toSignal(interval(60_000).pipe(map(() => Date.now())), { initialValue: Date.now() });
  }

  /** The menu returns focus to the button's non-focusable host, so focus goes back to Create Vote unless another menu holds it. */
  private returnFocusWhenMenuCloses(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    toObservable(computed(() => this.createMenu()?.isOpen() ?? false))
      .pipe(
        pairwise(),
        filter(([wasOpen, open]) => wasOpen && !open),
        takeUntilDestroyed()
      )
      .subscribe(() => {
        const active = document.activeElement;
        if (!active || active === document.body || this.createMenu()?.contains(active)) this.createButton()?.focus();
      });
  }

  private initViews(): Signal<GroupListToolbarView[]> {
    return computed(() => {
      const votes = this.votes();
      const count = (status: PollStatus): number => votes.filter((vote) => (vote.status as string).toLowerCase() === status).length;
      const views: GroupListToolbarView[] = [
        { value: 'all', label: 'All', count: votes.length },
        { value: PollStatus.ACTIVE, label: 'Active', count: count(PollStatus.ACTIVE) },
      ];
      // Drafts are a manager view, as in v1's status tabs.
      if (this.canEdit()) views.push({ value: PollStatus.DISABLED, label: 'Draft', count: count(PollStatus.DISABLED) });
      views.push({ value: PollStatus.ENDED, label: 'Ended', count: count(PollStatus.ENDED) });
      return views;
    });
  }

  private initFilterChips(): Signal<GroupListFilterChip[]> {
    return computed(() => {
      const chips: GroupListFilterChip[] = [];
      const type = this.pollType();
      if (type) chips.push({ key: 'type', prefix: 'Type:', label: this.typeOptions.find((option) => option.value === type)?.label ?? type });
      const sort = this.sortChoice();
      if (sort && sort !== VOTE_SORT_DEFAULT_BY_TAB[this.activeView()]) {
        chips.push({ key: 'sort', prefix: 'Sort:', label: this.sortOptions.find((option) => option.value === sort)?.label ?? sort });
      }
      return chips;
    });
  }

  // shortcut: copies the table's client-side status, search and type filters. revisit: when the host sets another table filter.
  private initShownCount(): Signal<number> {
    return computed(() => {
      const view = this.activeView();
      const term = this.search().trim().toLowerCase();
      const type = this.pollType();
      return this.votes().filter(
        (vote) =>
          (view === 'all' || (vote.status as string).toLowerCase() === view) &&
          (!term || vote.name.toLowerCase().includes(term)) &&
          matchesVotePollTypeFilter(vote, type)
      ).length;
    });
  }
}
